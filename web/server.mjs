import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import sql from "mssql";

const scrypt = promisify(scryptCallback);
const ROOT = path.dirname(fileURLToPath(import.meta.url));
let dbPassword = process.env.DB_PASSWORD;
if (process.env.DB_PASSWORD_FILE) {
  try { dbPassword = (await readFile(process.env.DB_PASSWORD_FILE, "utf8")).replace(/(?:\r\n|\n|\r)$/, ""); }
  catch { throw new Error("Unable to read the SQL password secret file configured by DB_PASSWORD_FILE."); }
}
const PORT = Number(process.env.APP_PORT || 4173);
const SESSION_COOKIE = "hana_session";
const SESSION_DAYS = 7;
const MAX_BODY_BYTES = 64 * 1024;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_KEYS = 10000;
const DUMMY_LOGIN_SALT = Buffer.from("a5f81c3d9e204b77c10a62d4f38e5190", "hex");
const isProduction = process.env.NODE_ENV === "production";
const hasDbConfig = Boolean(process.env.DB_SERVER && process.env.DB_USER && dbPassword);
const loginAttempts = new Map();
let poolPromise;
let nextRateLimitSweep = 0;

const dbConfig = {
  server: process.env.DB_SERVER || "localhost",
  port: Number(process.env.DB_PORT || 1433),
  database: process.env.DB_NAME || "QuanLyNhaHang",
  user: process.env.DB_USER,
  password: dbPassword,
  options: {
    encrypt: process.env.DB_ENCRYPT !== "false",
    trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE === "true",
    enableArithAbort: true
  },
  pool: { max: 12, min: 0, idleTimeoutMillis: 30000 },
  connectionTimeout: 15000,
  requestTimeout: 30000
};

function validateRuntimeConfig() {
  if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    throw new Error("Invalid APP_PORT: expected an integer from 1 to 65535.");
  }
  if (!isProduction) return;

  const issues = [];
  let origin;
  try { origin = new URL(process.env.APP_ORIGIN || ""); }
  catch { issues.push("APP_ORIGIN must be an HTTPS origin"); }
  if (origin && (origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash)) {
    issues.push("APP_ORIGIN must be an HTTPS origin without a path or credentials");
  }
  if (!process.env.DB_SERVER || !process.env.DB_NAME || !process.env.DB_USER || !dbPassword) {
    issues.push("DB_SERVER, DB_NAME, DB_USER, and DB_PASSWORD are required");
  }
  const databasePort = Number(process.env.DB_PORT || 1433);
  if (!Number.isInteger(databasePort) || databasePort < 1 || databasePort > 65535) issues.push("DB_PORT must be an integer from 1 to 65535");
  if (["sa", "dbo"].includes(String(process.env.DB_USER || "").toLowerCase())) {
    issues.push("DB_USER must be a dedicated least-privilege application login");
  }
  if (dbPassword === "change-this-outside-source-control") issues.push("DB_PASSWORD must be replaced with a private production secret");
  if (process.env.DB_ENCRYPT === "false") issues.push("DB_ENCRYPT must remain enabled");
  if (process.env.DB_TRUST_SERVER_CERTIFICATE === "true") issues.push("DB_TRUST_SERVER_CERTIFICATE must be false");
  if (issues.length) throw new Error(`Unsafe production configuration: ${issues.join("; ")}.`);
}

validateRuntimeConfig();

class HttpError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

function getPool() {
  if (!hasDbConfig) throw new HttpError(503, "DATABASE_NOT_CONFIGURED");
  if (!poolPromise) {
    poolPromise = new sql.ConnectionPool(dbConfig).connect().then(async (pool) => {
      if (isProduction) {
        try {
          const result = await pool.request().query(`
            SELECT IS_SRVROLEMEMBER(N'sysadmin') AS isSysadmin,
                   IS_SRVROLEMEMBER(N'securityadmin') AS isSecurityAdmin,
                   IS_MEMBER(N'db_owner') AS isDbOwner,
                   IS_MEMBER(N'db_ddladmin') AS isDdlAdmin,
                   IS_MEMBER(N'db_securityadmin') AS isDbSecurityAdmin,
                   IS_MEMBER(N'hana_web_role') AS isHanaWebRole,
                   HAS_PERMS_BY_NAME(N'dbo', N'SCHEMA', N'ALTER') AS canAlterDbo,
                   HAS_PERMS_BY_NAME(N'dbo', N'SCHEMA', N'CONTROL') AS canControlDbo`);
          const access = result.recordset[0] || {};
          if (access.isSysadmin !== 0 || access.isSecurityAdmin !== 0 || access.isDbOwner !== 0 || access.isDdlAdmin !== 0 || access.isDbSecurityAdmin !== 0 || access.isHanaWebRole !== 1 || access.canAlterDbo !== 0 || access.canControlDbo !== 0) {
            throw new HttpError(503, "DATABASE_ROLE_MISCONFIGURED");
          }
        } catch (error) {
          try { await pool.close(); } catch { /* The pool may already be closed. */ }
          throw error;
        }
      }
      return pool;
    }).catch((error) => {
      poolPromise = undefined;
      console.error("SQL Server connection failed:", error.code || error.name);
      if (error instanceof HttpError) throw error;
      throw new HttpError(503, "DATABASE_UNAVAILABLE");
    });
  }
  return poolPromise;
}

function send(res, status, data, code) {
  const payload = code ? { error: true, code } : { data };
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    ...(isProduction ? { "Strict-Transport-Security": "max-age=31536000; includeSubDomains" } : {})
  });
  res.end(JSON.stringify(payload));
}

function setCookie(res, token, maxAge = SESSION_DAYS * 86400) {
  const parts = [`${SESSION_COOKIE}=${token}`, "Path=/", "HttpOnly", "SameSite=Strict", `Max-Age=${maxAge}`];
  if (isProduction) parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

function readCookie(req, name) {
  const cookies = String(req.headers.cookie || "").split(";");
  for (const cookie of cookies) {
    const separator = cookie.indexOf("=");
    if (separator > -1 && cookie.slice(0, separator).trim() === name) return decodeURIComponent(cookie.slice(separator + 1).trim());
  }
  return "";
}

function tokenHash(token) { return createHash("sha256").update(token).digest(); }

async function readJson(req) {
  const type = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") throw new HttpError(415, "JSON_REQUIRED");
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > MAX_BODY_BYTES) throw new HttpError(413, "REQUEST_TOO_LARGE");
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new HttpError(400, "INVALID_JSON"); }
}

function validateMutationOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) {
    if (req.headers["sec-fetch-site"] === "cross-site") throw new HttpError(403, "CROSS_SITE_REQUEST");
    return;
  }
  let originUrl;
  try { originUrl = new URL(origin); } catch { throw new HttpError(403, "INVALID_ORIGIN"); }
  const allowed = process.env.APP_ORIGIN ? new URL(process.env.APP_ORIGIN).origin : "";
  if (allowed && originUrl.origin !== allowed) throw new HttpError(403, "INVALID_ORIGIN");
  if (!allowed && originUrl.host !== req.headers.host) throw new HttpError(403, "INVALID_ORIGIN");
}

function rateLimit(req, bucket, max = 8) {
  const now = Date.now();
  if (now >= nextRateLimitSweep) {
    nextRateLimitSweep = now + 60 * 1000;
    for (const [key, entry] of loginAttempts) {
      if (now - entry.start >= RATE_LIMIT_WINDOW_MS) loginAttempts.delete(key);
    }
    while (loginAttempts.size > RATE_LIMIT_MAX_KEYS) {
      loginAttempts.delete(loginAttempts.keys().next().value);
    }
  }
  const key = `${bucket}:${req.socket.remoteAddress || "unknown"}`;
  const previous = loginAttempts.get(key) || { count: 0, start: now };
  if (now - previous.start >= RATE_LIMIT_WINDOW_MS) { previous.count = 0; previous.start = now; }
  previous.count += 1;
  loginAttempts.delete(key);
  loginAttempts.set(key, previous);
  while (loginAttempts.size > RATE_LIMIT_MAX_KEYS) {
    loginAttempts.delete(loginAttempts.keys().next().value);
  }
  if (previous.count > max) throw new HttpError(429, "RATE_LIMITED");
}

function cleanEmail(value) {
  const email = String(value || "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "VALIDATION_ERROR");
  return email;
}

function validatePassword(value, min = 10) {
  const password = String(value || "");
  if (password.length < min || password.length > 128) throw new HttpError(400, "VALIDATION_ERROR");
  return password;
}

async function passwordHash(password, salt) {
  return Buffer.from(await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }));
}

async function createSession(res, accountId) {
  const pool = await getPool();
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86400 * 1000);
  await pool.request()
    .input("tokenHash", sql.VarBinary(32), tokenHash(token))
    .input("accountId", sql.UniqueIdentifier, accountId)
    .input("expires", sql.DateTime2(0), expires)
    .query("INSERT INTO dbo.APP_SESSION (TOKEN_HASH, ACCOUNT_ID, EXPIRES_UTC) VALUES (@tokenHash, @accountId, @expires)");
  setCookie(res, token);
}

async function currentAccount(req) {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token || token.length > 100) return null;
  const pool = await getPool();
  const result = await pool.request().input("tokenHash", sql.VarBinary(32), tokenHash(token)).query(`
    SELECT A.ACCOUNT_ID AS accountId, A.EMAIL AS email, A.ROLE AS role,
           A.MA_KH AS customerId, A.MA_NV AS staffId,
           COALESCE(K.HOTEN, N.HOTEN) AS name,
           K.DIACHI AS address,
           N.MA_CHINHANH AS branchId,
           C.TEN_CHINHANH AS branchName
    FROM dbo.APP_SESSION S
    INNER JOIN dbo.APP_ACCOUNT A ON A.ACCOUNT_ID = S.ACCOUNT_ID
    LEFT JOIN dbo.KHACH_HANG K ON K.MA_KH = A.MA_KH
    LEFT JOIN dbo.NHAN_VIEN N ON N.MA_NV = A.MA_NV
    LEFT JOIN dbo.CHI_NHANH C ON C.MA_CHINHANH = N.MA_CHINHANH
    WHERE S.TOKEN_HASH = @tokenHash AND S.REVOKED_UTC IS NULL
      AND S.EXPIRES_UTC > SYSUTCDATETIME() AND A.HOAT_DONG = 1`);
  return result.recordset[0] || null;
}

function accountJson(row) {
  if (!row) return null;
  return {
    id: row.accountId,
    email: row.email,
    name: row.name,
    role: row.role,
    customerId: row.customerId?.trim() || null,
    staffId: row.staffId?.trim() || null,
    branchId: row.branchId?.trim() || null,
    branchName: row.branchName || null,
    address: row.address || ""
  };
}

async function requireAccount(req) {
  const row = await currentAccount(req);
  if (!row) throw new HttpError(401, "UNAUTHENTICATED");
  return accountJson(row);
}

function requireStaff(account) {
  if (!account || !["STAFF", "MANAGER"].includes(account.role)) throw new HttpError(403, "FORBIDDEN");
}

function requireGlobalCatalogManager(account) {
  if (!account || account.role !== "MANAGER" || account.branchId) throw new HttpError(403, "GLOBAL_MANAGER_REQUIRED");
}

function resolveBranch(account, branchId) {
  const requested = String(branchId || "").trim();
  const assigned = String(account.branchId || "").trim();
  if (account.role === "STAFF") {
    if (!assigned) throw new HttpError(403, "BRANCH_UNASSIGNED");
    if (requested && requested !== assigned) throw new HttpError(403, "BRANCH_FORBIDDEN");
    return assigned;
  }
  if (account.role === "MANAGER" && assigned && requested && requested !== assigned)
    throw new HttpError(403, "BRANCH_FORBIDDEN");
  return requested || assigned || null;
}

function orderStatus(value) {
  const map = { PROCESSING: "Đang xử lý", DELIVERING: "Đang giao", DELIVERED: "Đã giao", CANCELLED: "Đã hủy" };
  if (!map[value]) throw new HttpError(400, "VALIDATION_ERROR");
  return map[value];
}

function bookingStatus(value) {
  const map = { PENDING: "PENDING", CONFIRMED: "CONFIRMED", CANCELLED: "CANCELLED" };
  if (!map[value]) throw new HttpError(400, "VALIDATION_ERROR");
  return map[value];
}

async function getOrders(account, branchId, limit = 100) {
  const pool = await getPool();
  const request = pool.request()
    .input("customerId", sql.Char(10), account.role === "CUSTOMER" ? account.customerId : null)
    .input("branchId", sql.Char(10), account.role === "CUSTOMER" ? null : branchId)
    .input("limit", sql.Int, limit);
  const result = await request.query(`
    ;WITH OrderPage AS (
      SELECT TOP (@limit) O.MA_DONHANG, O.MA_KH, O.NGAY_DAT, O.TRANGTHAI,
             O.TONG_TIEN, O.MA_CHINHANH, O.DIA_CHI_GIAO
      FROM dbo.DON_HANG_ONLINE O
      WHERE (@customerId IS NULL OR O.MA_KH = @customerId)
        AND (@branchId IS NULL OR O.MA_CHINHANH = @branchId)
      ORDER BY O.NGAY_DAT DESC, O.MA_DONHANG DESC
    )
    SELECT O.MA_DONHANG AS orderId, O.MA_KH AS customerId,
           K.HOTEN AS customerName, O.NGAY_DAT AS orderedOn, O.TRANGTHAI AS status,
           O.TONG_TIEN AS total, O.MA_CHINHANH AS branchId, O.DIA_CHI_GIAO AS address,
           C.MA_MON AS dishId, M.TEN_MON AS dishName, C.SO_LUONG AS quantity,
           C.DON_GIA_TAI_DAT AS unitPrice
    FROM OrderPage O
    INNER JOIN dbo.KHACH_HANG K ON K.MA_KH = O.MA_KH
    LEFT JOIN dbo.CHI_TIET_DON_HANG_ONLINE C ON C.MA_DONHANG = O.MA_DONHANG
    LEFT JOIN dbo.MON_AN M ON M.MA_MON = C.MA_MON
    WHERE (@customerId IS NULL OR O.MA_KH = @customerId)
      AND (@branchId IS NULL OR O.MA_CHINHANH = @branchId)
    ORDER BY O.NGAY_DAT DESC, O.MA_DONHANG DESC`);
  const grouped = new Map();
  for (const row of result.recordset) {
    let order = grouped.get(row.orderId.trim());
    if (!order) {
      order = { id: row.orderId.trim(), customerId: row.customerId.trim(), customerName: row.customerName, createdAt: row.orderedOn, status: row.status, total: Number(row.total) || 0, branchId: row.branchId?.trim() || null, address: row.address || "", items: [] };
      grouped.set(order.id, order);
    }
    if (row.dishId) order.items.push({ dishId: row.dishId.trim(), name: row.dishName, quantity: row.quantity, price: Number(row.unitPrice) || 0 });
  }
  return [...grouped.values()];
}

async function getBookings(account, branchId) {
  const pool = await getPool();
  const request = pool.request()
    .input("customerId", sql.Char(10), account.role === "CUSTOMER" ? account.customerId : null)
    .input("branchId", sql.Char(10), account.role === "CUSTOMER" ? null : branchId);
  const result = await request.query(`
    SELECT P.MA_PHIEU AS bookingId, P.MA_KH AS customerId, K.HOTEN AS customerName,
           P.MA_CHINHANH AS branchId, C.TEN_CHINHANH AS branchName,
           P.NGAY_DAT AS bookingDate, CONVERT(VARCHAR(5), P.GIO_DAT, 108) AS bookingTime,
           P.SO_KHACH AS guests, P.GHI_CHU AS note, P.TRANGTHAI AS status
    FROM dbo.PHIEU_DAT P
    INNER JOIN dbo.KHACH_HANG K ON K.MA_KH = P.MA_KH
    LEFT JOIN dbo.CHI_NHANH C ON C.MA_CHINHANH = P.MA_CHINHANH
    WHERE (@customerId IS NULL OR P.MA_KH = @customerId)
      AND (@branchId IS NULL OR P.MA_CHINHANH = @branchId)
    ORDER BY P.NGAY_DAT DESC, P.GIO_DAT DESC, P.MA_PHIEU DESC`);
  return result.recordset.map((row) => ({
    id: row.bookingId.trim(), customerId: row.customerId.trim(), customerName: row.customerName,
    branchId: row.branchId?.trim() || null, branchName: row.branchName || "",
    date: row.bookingDate, time: row.bookingTime || "",
    guests: Number(row.guests) || 1, note: row.note || "", status: row.status
  }));
}

async function getRevenue(period, branchId) {
  const pool = await getPool();
  const selectedPeriod = ["week", "month", "all"].includes(period) ? period : "week";
  const reportRequest = () => pool.request()
    .input("branchId", sql.Char(10), branchId)
    .input("period", sql.VarChar(8), selectedPeriod);
  const seriesQuery = selectedPeriod === "all" ? `;WITH Bounds AS (
        SELECT MIN(DATEFROMPARTS(YEAR(H.NGAY_LAP), MONTH(H.NGAY_LAP), 1)) AS firstMonth,
               MAX(DATEFROMPARTS(YEAR(H.NGAY_LAP), MONTH(H.NGAY_LAP), 1)) AS lastMonth
        FROM dbo.HOA_DON H
        WHERE (@branchId IS NULL OR H.MA_CHINHANH = @branchId)
      ), Calendar AS (
        SELECT firstMonth AS revenueDate FROM Bounds WHERE firstMonth IS NOT NULL
        UNION ALL
        SELECT DATEADD(month, 1, C.revenueDate)
        FROM Calendar C CROSS JOIN Bounds B
        WHERE C.revenueDate < B.lastMonth
      )
      SELECT C.revenueDate,
        COALESCE(SUM(COALESCE(H.TONG_TIEN, 0) - COALESCE(H.GIAM_GIA, 0)), 0) AS amount
      FROM Calendar C
      LEFT JOIN dbo.HOA_DON H ON H.NGAY_LAP >= C.revenueDate
        AND H.NGAY_LAP < DATEADD(month, 1, C.revenueDate)
        AND (@branchId IS NULL OR H.MA_CHINHANH = @branchId)
      GROUP BY C.revenueDate
      ORDER BY C.revenueDate
      OPTION (MAXRECURSION 1000)` : `;WITH Calendar AS (
        SELECT CONVERT(date, CASE WHEN @period = 'month'
          THEN DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1)
          ELSE DATEADD(day, -6, CONVERT(date, GETDATE())) END) AS revenueDate
        UNION ALL
        SELECT DATEADD(day, 1, revenueDate)
        FROM Calendar
        WHERE revenueDate < CONVERT(date, GETDATE())
      )
      SELECT C.revenueDate,
        COALESCE(SUM(COALESCE(H.TONG_TIEN, 0) - COALESCE(H.GIAM_GIA, 0)), 0) AS amount
      FROM Calendar C
      LEFT JOIN dbo.HOA_DON H ON H.NGAY_LAP = C.revenueDate
        AND (@branchId IS NULL OR H.MA_CHINHANH = @branchId)
      GROUP BY C.revenueDate
      ORDER BY C.revenueDate
      OPTION (MAXRECURSION 32)`;
  const [seriesResult, invoiceResult, topResult, branchResult, orderResult] = await Promise.all([
    reportRequest().query(seriesQuery),
    reportRequest().query(`SELECT COUNT(*) AS invoiceCount,
      COALESCE(SUM(COALESCE(TONG_TIEN, 0) - COALESCE(GIAM_GIA, 0)), 0) AS total,
      COALESCE(AVG(COALESCE(TONG_TIEN, 0) - COALESCE(GIAM_GIA, 0)), 0) AS average
      FROM dbo.HOA_DON
      WHERE (@period = 'all' OR (NGAY_LAP >= CASE WHEN @period = 'month' THEN DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1) ELSE DATEADD(day, -6, CONVERT(date, GETDATE())) END
        AND NGAY_LAP < DATEADD(day, 1, CONVERT(date, GETDATE()))))
        AND (@branchId IS NULL OR MA_CHINHANH = @branchId)`),
    reportRequest().query(`WITH InvoiceLines AS (
        SELECT HD.NGAY_LAP, HD.MA_CHINHANH, CTP.MA_MON, CTP.SO_LUONG, CTP.DON_GIA_TAI_DAT
        FROM dbo.HOA_DON HD
        INNER JOIN dbo.CHI_TIET_PHIEU CTP ON CTP.MA_PHIEU = HD.MA_PHIEU
        WHERE (@period = 'all' OR (HD.NGAY_LAP >= CASE WHEN @period = 'month' THEN DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1) ELSE DATEADD(day, -6, CONVERT(date, GETDATE())) END
          AND HD.NGAY_LAP < DATEADD(day, 1, CONVERT(date, GETDATE()))))
          AND (@branchId IS NULL OR HD.MA_CHINHANH = @branchId)
        UNION ALL
        SELECT HD.NGAY_LAP, HD.MA_CHINHANH, CTD.MA_MON, CTD.SO_LUONG, CTD.DON_GIA_TAI_DAT
        FROM dbo.HOA_DON HD
        INNER JOIN dbo.CHI_TIET_DON_HANG_ONLINE CTD ON CTD.MA_DONHANG = HD.MA_DONHANG
        WHERE (@period = 'all' OR (HD.NGAY_LAP >= CASE WHEN @period = 'month' THEN DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1) ELSE DATEADD(day, -6, CONVERT(date, GETDATE())) END
          AND HD.NGAY_LAP < DATEADD(day, 1, CONVERT(date, GETDATE()))))
          AND (@branchId IS NULL OR HD.MA_CHINHANH = @branchId)
      )
      SELECT TOP (8) M.TEN_MON AS name, M.NHOM_MON AS category,
        SUM(L.SO_LUONG) AS quantity,
        SUM(L.SO_LUONG * L.DON_GIA_TAI_DAT) AS revenue
      FROM InvoiceLines L
      INNER JOIN dbo.MON_AN M ON M.MA_MON = L.MA_MON
      GROUP BY M.TEN_MON, M.NHOM_MON
      ORDER BY SUM(L.SO_LUONG) DESC, M.TEN_MON`),
    reportRequest().query(`SELECT C.MA_CHINHANH AS id, C.TEN_CHINHANH AS name,
        COALESCE(SUM(COALESCE(H.TONG_TIEN, 0) - COALESCE(H.GIAM_GIA, 0)), 0) AS revenue
      FROM dbo.CHI_NHANH C
      LEFT JOIN dbo.HOA_DON H ON H.MA_CHINHANH = C.MA_CHINHANH
        AND (@period = 'all' OR (H.NGAY_LAP >= CASE WHEN @period = 'month' THEN DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1) ELSE DATEADD(day, -6, CONVERT(date, GETDATE())) END
        AND H.NGAY_LAP < DATEADD(day, 1, CONVERT(date, GETDATE()))))
      WHERE @branchId IS NULL OR C.MA_CHINHANH = @branchId
      GROUP BY C.MA_CHINHANH, C.TEN_CHINHANH ORDER BY revenue DESC`),
    reportRequest().query(`SELECT COUNT(*) AS orderCount
      FROM dbo.DON_HANG_ONLINE
      WHERE (@period = 'all' OR (NGAY_DAT >= CASE WHEN @period = 'month' THEN DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1) ELSE DATEADD(day, -6, CONVERT(date, GETDATE())) END
        AND NGAY_DAT < DATEADD(day, 1, CONVERT(date, GETDATE()))))
        AND (@branchId IS NULL OR MA_CHINHANH = @branchId)`)
  ]);
  const revenueSeries = seriesResult.recordset.map((row) => ({
    date: new Date(row.revenueDate).toISOString().slice(0, 10),
    amount: Number(row.amount) || 0
  }));
  const invoice = invoiceResult.recordset[0] || {};
  return { period: selectedPeriod, invoiceTotal: Number(invoice.total) || 0, invoiceCount: invoice.invoiceCount || 0, averageInvoice: Number(invoice.average) || 0, onlineOrderCount: orderResult.recordset[0]?.orderCount || 0, revenueSeries, topDishes: topResult.recordset.map((row) => ({ name: row.name, category: row.category, quantity: row.quantity, revenue: Number(row.revenue) || 0 })), branches: branchResult.recordset.map((row) => ({ id: row.id.trim(), name: row.name, revenue: Number(row.revenue) || 0 })) };
}

async function getDashboard(account, branchId, period = "week") {
  const pool = await getPool();
  const [metricsResult, statusResult, revenue, topResult, orders] = await Promise.all([
    pool.request().input("branchId", sql.Char(10), branchId).query(`SELECT
      COALESCE((SELECT SUM(COALESCE(H.TONG_TIEN, 0) - COALESCE(H.GIAM_GIA, 0)) FROM dbo.HOA_DON H WHERE H.NGAY_LAP = CONVERT(date, GETDATE()) AND (@branchId IS NULL OR H.MA_CHINHANH = @branchId)), 0) AS revenueToday,
      COALESCE((SELECT SUM(COALESCE(H.TONG_TIEN, 0) - COALESCE(H.GIAM_GIA, 0)) FROM dbo.HOA_DON H WHERE H.NGAY_LAP = DATEADD(day, -1, CONVERT(date, GETDATE())) AND (@branchId IS NULL OR H.MA_CHINHANH = @branchId)), 0) AS revenueYesterday,
      (SELECT COUNT(*) FROM dbo.DON_HANG_ONLINE O WHERE O.NGAY_DAT = CONVERT(date, GETDATE()) AND (@branchId IS NULL OR O.MA_CHINHANH = @branchId)) AS onlineOrders,
      (SELECT COUNT(*) FROM dbo.DON_HANG_ONLINE O WHERE O.TRANGTHAI IN (N'Đang xử lý', N'Đang giao') AND (@branchId IS NULL OR O.MA_CHINHANH = @branchId)) AS ordersInProgress,
      (SELECT COALESCE(AVG(O.TONG_TIEN), 0) FROM dbo.DON_HANG_ONLINE O WHERE O.NGAY_DAT >= DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1) AND (@branchId IS NULL OR O.MA_CHINHANH = @branchId)) AS averageOrderValue,
      (SELECT COUNT(DISTINCT A.MA_KH)
       FROM dbo.APP_ACCOUNT A
       WHERE A.ROLE = 'CUSTOMER'
         AND A.NGAY_TAO >= DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1)
         AND (@branchId IS NULL OR EXISTS (
           SELECT 1 FROM dbo.DON_HANG_ONLINE O
           WHERE O.MA_KH = A.MA_KH AND O.MA_CHINHANH = @branchId
             AND O.NGAY_DAT >= DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1)
           UNION ALL
           SELECT 1 FROM dbo.PHIEU_DAT P
           WHERE P.MA_KH = A.MA_KH AND P.MA_CHINHANH = @branchId
             AND P.NGAY_DAT >= DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1)
         ))) AS newCustomers,
      (SELECT MAX(ActivityDate)
       FROM (
         SELECT H.NGAY_LAP AS ActivityDate FROM dbo.HOA_DON H WHERE @branchId IS NULL OR H.MA_CHINHANH = @branchId
         UNION ALL
         SELECT O.NGAY_DAT FROM dbo.DON_HANG_ONLINE O WHERE @branchId IS NULL OR O.MA_CHINHANH = @branchId
         UNION ALL
         SELECT P.NGAY_DAT FROM dbo.PHIEU_DAT P WHERE @branchId IS NULL OR P.MA_CHINHANH = @branchId
       ) AS Activity) AS lastActivityDate`),
    pool.request().input("branchId", sql.Char(10), branchId).query(`SELECT
      SUM(CASE WHEN TRANGTHAI IN (N'Đã giao', N'DELIVERED') THEN 1 ELSE 0 END) AS delivered,
      SUM(CASE WHEN TRANGTHAI IN (N'Đang giao', N'DELIVERING') THEN 1 ELSE 0 END) AS delivering,
      SUM(CASE WHEN TRANGTHAI IN (N'Đang xử lý', N'PROCESSING') THEN 1 ELSE 0 END) AS processing,
      SUM(CASE WHEN TRANGTHAI IN (N'Đã hủy', N'CANCELLED') THEN 1 ELSE 0 END) AS cancelled
      FROM dbo.DON_HANG_ONLINE WHERE NGAY_DAT = CONVERT(date, GETDATE()) AND (@branchId IS NULL OR MA_CHINHANH = @branchId)`),
    getRevenue(period, branchId),
    pool.request().input("branchId", sql.Char(10), branchId).query(`SELECT TOP (4) M.TEN_MON AS name, M.GIA AS price, SUM(C.SO_LUONG) AS quantity FROM dbo.CHI_TIET_DON_HANG_ONLINE C INNER JOIN dbo.DON_HANG_ONLINE O ON O.MA_DONHANG=C.MA_DONHANG INNER JOIN dbo.MON_AN M ON M.MA_MON=C.MA_MON WHERE (@branchId IS NULL OR O.MA_CHINHANH=@branchId) GROUP BY M.TEN_MON, M.GIA ORDER BY SUM(C.SO_LUONG) DESC`),
    getOrders(account, branchId, 5)
  ]);
  const metrics = metricsResult.recordset[0] || {};
  const statuses = statusResult.recordset[0] || {};
  const yesterday = Number(metrics.revenueYesterday) || 0;
  const today = Number(metrics.revenueToday) || 0;
  const change = yesterday ? ((today - yesterday) / yesterday) * 100 : 0;
  const orderCount = await pool.request().input("branchId", sql.Char(10), branchId).query(`SELECT COUNT(*) AS count FROM dbo.DON_HANG_ONLINE WHERE NGAY_DAT >= DATEADD(day,-6,CONVERT(date,GETDATE())) AND (@branchId IS NULL OR MA_CHINHANH=@branchId)`);
  return {
    revenueToday: today, revenueChange: Math.round(change * 10) / 10,
    ordersInProgress: metrics.ordersInProgress || 0, onlineOrders: metrics.onlineOrders || 0,
    averageOrderValue: Number(metrics.averageOrderValue) || 0, newCustomers: metrics.newCustomers || 0,
    lastActivityDate: metrics.lastActivityDate || null,
    orderStatuses: { delivered: statuses.delivered || 0, delivering: statuses.delivering || 0, processing: statuses.processing || 0, cancelled: statuses.cancelled || 0 },
    revenueSeries: revenue.revenueSeries, topDishes: topResult.recordset.map((row) => ({ name: row.name, price: Number(row.price), quantity: row.quantity })),
    recentOrders: orders, ordersCount: orderCount.recordset[0]?.count || 0
  };
}

async function apiRoute(req, res, url) {
  const { pathname, searchParams } = url;
  if (req.method === "GET" && pathname === "/api/v1/public/home") {
    const requestedBranch = String(searchParams.get("branchId") || "").trim();
    if (requestedBranch && !/^[A-Za-z0-9_-]{1,10}$/.test(requestedBranch)) throw new HttpError(400, "VALIDATION_ERROR");
    const branchId = requestedBranch || null;
    const pool = await getPool();
    const [branchResult, dishResult] = await Promise.all([
      pool.request().query(`SELECT MA_CHINHANH AS id, TEN_CHINHANH AS name, DIACHI AS address, SDT AS phone,
        CONVERT(VARCHAR(5), TG_MO, 108) AS opensAt, CONVERT(VARCHAR(5), TG_DONG, 108) AS closesAt
        FROM dbo.CHI_NHANH ORDER BY TEN_CHINHANH`),
      pool.request().input("branchId", sql.Char(10), branchId).query(`SELECT TOP (6) M.MA_MON AS id, M.TEN_MON AS name,
        M.NHOM_MON AS category, M.MO_TA AS description, M.GIA AS price
        FROM dbo.MON_AN M
        WHERE M.TRANGTHAI_PHUCVU = 1
          AND (@branchId IS NULL OR EXISTS (
            SELECT 1 FROM dbo.CHI_TIET_THUC_DON D
            INNER JOIN dbo.THUC_DON T ON T.MA_THUCDON = D.MA_THUCDON
            WHERE D.MA_MON = M.MA_MON AND T.MA_CHINHANH = @branchId
          ))
        ORDER BY M.NHOM_MON, M.TEN_MON`)
    ]);
    return send(res, 200, {
      branches: branchResult.recordset.map((row) => ({
        id: row.id.trim(), name: row.name, address: row.address || "", phone: row.phone?.trim() || "",
        opensAt: row.opensAt || "", closesAt: row.closesAt || ""
      })),
      dishes: dishResult.recordset.map((row) => ({
        id: row.id.trim(), name: row.name, category: row.category || "", description: row.description || "", price: Number(row.price) || 0
      }))
    });
  }
  if (req.method === "GET" && pathname === "/api/v1/health") {
    if (!hasDbConfig) return send(res, 503, null, "DATABASE_NOT_CONFIGURED");
    try { const pool = await getPool(); await pool.request().query("SELECT 1 AS ok"); return send(res, 200, { status: "ready" }); }
    catch (error) { return send(res, error.status || 503, null, error.code || "DATABASE_UNAVAILABLE"); }
  }
  if (req.method === "POST" || req.method === "PATCH" || req.method === "PUT" || req.method === "DELETE") validateMutationOrigin(req);

  if (req.method === "POST" && pathname === "/api/v1/auth/login") {
    rateLimit(req, "login", 8);
    const body = await readJson(req);
    const email = cleanEmail(body.email);
    const password = validatePassword(body.password, 8);
    const pool = await getPool();
    const result = await pool.request().input("email", sql.NVarChar(254), email).query(`
      SELECT ACCOUNT_ID AS accountId, EMAIL AS email, PASSWORD_SALT AS salt, PASSWORD_HASH AS passwordHash
      FROM dbo.APP_ACCOUNT WHERE EMAIL_NORMALIZED = LOWER(@email) AND HOAT_DONG = 1`);
    const account = result.recordset[0];
    if (!account) {
      await passwordHash(password, DUMMY_LOGIN_SALT);
      throw new HttpError(401, "INVALID_CREDENTIALS");
    }
    const actual = await passwordHash(password, account.salt);
    if (account.passwordHash.length !== actual.length || !timingSafeEqual(account.passwordHash, actual)) throw new HttpError(401, "INVALID_CREDENTIALS");
    await createSession(res, account.accountId);
    const fresh = await pool.request().input("accountId", sql.UniqueIdentifier, account.accountId).query(`
      SELECT A.ACCOUNT_ID AS accountId, A.EMAIL AS email, A.ROLE AS role, A.MA_KH AS customerId, A.MA_NV AS staffId,
             COALESCE(K.HOTEN,N.HOTEN) AS name, K.DIACHI AS address, N.MA_CHINHANH AS branchId, C.TEN_CHINHANH AS branchName
      FROM dbo.APP_ACCOUNT A LEFT JOIN dbo.KHACH_HANG K ON K.MA_KH=A.MA_KH LEFT JOIN dbo.NHAN_VIEN N ON N.MA_NV=A.MA_NV
      LEFT JOIN dbo.CHI_NHANH C ON C.MA_CHINHANH=N.MA_CHINHANH WHERE A.ACCOUNT_ID=@accountId`);
    return send(res, 200, { account: accountJson(fresh.recordset[0]) });
  }

  if (req.method === "POST" && pathname === "/api/v1/auth/register") {
    rateLimit(req, "register", 5);
    const body = await readJson(req);
    const name = String(body.name || "").trim();
    const email = cleanEmail(body.email);
    const password = validatePassword(body.password, 10);
    const address = String(body.address || "").trim();
    const phoneRaw = String(body.phone || "").replace(/[\s()-]/g, "");
    const phone = phoneRaw.startsWith("+84") ? `0${phoneRaw.slice(3)}` : phoneRaw;
    if (!name || name.length > 100 || address.length < 5 || address.length > 255 || !/^0\d{9}$/.test(phone)) throw new HttpError(400, "VALIDATION_ERROR");
    const salt = randomBytes(16);
    const hash = await passwordHash(password, salt);
    const pool = await getPool();
    const transaction = new sql.Transaction(pool);
    try {
      await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
      const next = await new sql.Request(transaction).query(`SELECT 'KH' + RIGHT('00000000' + CONVERT(VARCHAR(8), NEXT VALUE FOR dbo.SeqAppCustomer), 8) AS id`);
      const customerId = next.recordset[0].id;
      await new sql.Request(transaction)
        .input("id", sql.Char(10), customerId).input("name", sql.NVarChar(100), name)
        .input("phone", sql.Char(10), phone).input("email", sql.VarChar(254), email)
        .input("address", sql.NVarChar(255), address).input("salt", sql.VarBinary(16), salt)
        .input("hash", sql.VarBinary(64), hash).input("role", sql.VarChar(12), "CUSTOMER")
        .query(`INSERT INTO dbo.KHACH_HANG(MA_KH,HOTEN,SDT,EMAIL,DIACHI) VALUES(@id,@name,@phone,@email,@address);
                INSERT INTO dbo.APP_ACCOUNT(EMAIL,PASSWORD_SALT,PASSWORD_HASH,ROLE,MA_KH) VALUES(@email,@salt,@hash,@role,@id);`);
      await transaction.commit();
      return send(res, 201, { created: true });
    } catch (error) {
      try { await transaction.rollback(); } catch { /* Ignore an already rolled back transaction. */ }
      if (error.number === 2601 || error.number === 2627) throw new HttpError(409, "EMAIL_IN_USE");
      if (error.number === 547) throw new HttpError(409, "PHONE_IN_USE");
      throw error;
    }
  }

  if (req.method === "GET" && pathname === "/api/v1/auth/session") {
    const account = await requireAccount(req);
    return send(res, 200, { account });
  }
  if (req.method === "POST" && pathname === "/api/v1/auth/logout") {
    const token = readCookie(req, SESSION_COOKIE);
    try {
      if (token) {
        const pool = await getPool();
        await pool.request().input("tokenHash", sql.VarBinary(32), tokenHash(token)).query("UPDATE dbo.APP_SESSION SET REVOKED_UTC=SYSUTCDATETIME() WHERE TOKEN_HASH=@tokenHash AND REVOKED_UTC IS NULL");
      }
    } catch (error) {
      setCookie(res, "", 0);
      throw error;
    }
    setCookie(res, "", 0);
    return send(res, 200, { signedOut: true });
  }

  const account = await requireAccount(req);
  if (req.method === "GET" && pathname === "/api/v1/branches") {
    const pool = await getPool();
    const branchId = resolveBranch(account, account.branchId);
    const request = pool.request().input("branchId", sql.Char(10), branchId);
    const result = await request.query(`SELECT MA_CHINHANH AS id, TEN_CHINHANH AS name, DIACHI AS address FROM dbo.CHI_NHANH WHERE (@branchId IS NULL OR MA_CHINHANH=@branchId) ORDER BY TEN_CHINHANH`);
    return send(res, 200, result.recordset.map((row) => ({ id: row.id.trim(), name: row.name, address: row.address || "" })));
  }

  if (req.method === "GET" && pathname === "/api/v1/menu") {
    const branchId = resolveBranch(account, searchParams.get("branchId"));
    const includeUnavailable = searchParams.get("includeUnavailable") === "true" && ["STAFF", "MANAGER"].includes(account.role);
    const pool = await getPool();
    const result = await pool.request().input("branchId", sql.Char(10), branchId).input("includeUnavailable", sql.Bit, includeUnavailable).query(`
      SELECT M.MA_MON AS id, M.TEN_MON AS name, M.NHOM_MON AS category, M.MO_TA AS description, M.GIA AS price, M.TRANGTHAI_PHUCVU AS available, M.HINH_ANH_URL AS imageUrl
      FROM dbo.MON_AN M
      WHERE (@includeUnavailable=1 OR M.TRANGTHAI_PHUCVU=1)
        AND (@branchId IS NULL OR EXISTS (SELECT 1 FROM dbo.CHI_TIET_THUC_DON D INNER JOIN dbo.THUC_DON T ON T.MA_THUCDON=D.MA_THUCDON WHERE D.MA_MON=M.MA_MON AND T.MA_CHINHANH=@branchId))
      ORDER BY M.NHOM_MON, M.TEN_MON`);
    return send(res, 200, result.recordset.map((row) => ({ id: row.id.trim(), name: row.name, category: row.category, description: row.description || "", price: Number(row.price), available: Boolean(row.available), imageUrl: row.imageUrl || null })));
  }

  if (req.method === "POST" && pathname === "/api/v1/menu") {
    requireGlobalCatalogManager(account);
    const body = await readJson(req);
    const branchId = resolveBranch(account, body.branchId);
    const name = String(body.name || "").trim(); const category = String(body.category || "").trim();
    const description = String(body.description || "").trim(); const price = Number(body.price);
    if (!branchId || !name || name.length > 100 || !["Sushi", "Sashimi", "Món nóng", "Tráng miệng"].includes(category) || !Number.isFinite(price) || price <= 0 || description.length > 500) throw new HttpError(400, "VALIDATION_ERROR");
    const pool = await getPool();
    const transaction = new sql.Transaction(pool);
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    let id;
    try {
      const next = await new sql.Request(transaction).query(`SELECT 'MON' + RIGHT('0000000' + CONVERT(VARCHAR(7), NEXT VALUE FOR dbo.SeqAppDish), 7) AS id`);
      id = next.recordset[0].id;
      await new sql.Request(transaction).input("id", sql.Char(10), id).input("name", sql.NVarChar(100), name).input("category", sql.NVarChar(50), category).input("description", sql.NVarChar(500), description).input("price", sql.Decimal(19, 2), price).query("INSERT INTO dbo.MON_AN(MA_MON,TEN_MON,GIA,TRANGTHAI_PHUCVU,NHOM_MON,MO_TA) VALUES(@id,@name,@price,1,@category,@description)");
      const menus = await new sql.Request(transaction).input("branchId", sql.Char(10), branchId).query("SELECT MA_THUCDON AS id FROM dbo.THUC_DON WITH (UPDLOCK,HOLDLOCK) WHERE MA_CHINHANH=@branchId");
      if (menus.recordset.length) {
        for (const menu of menus.recordset) await new sql.Request(transaction).input("menuId", sql.Char(10), menu.id).input("dishId", sql.Char(10), id).query("INSERT INTO dbo.CHI_TIET_THUC_DON(MA_THUCDON,MA_MON) VALUES(@menuId,@dishId)");
      } else {
        const menuCode = await new sql.Request(transaction).query(`SELECT 'MN' + RIGHT('00000000' + CONVERT(VARCHAR(8), NEXT VALUE FOR dbo.SeqAppMenu), 8) AS id`);
        const menuId = menuCode.recordset[0].id;
        await new sql.Request(transaction).input("menuId", sql.Char(10), menuId).input("branchId", sql.Char(10), branchId).query("INSERT INTO dbo.THUC_DON(MA_THUCDON,TEN_THUCDON,MA_CHINHANH) VALUES(@menuId,N'Thực đơn Hana',@branchId)");
        await new sql.Request(transaction).input("menuId", sql.Char(10), menuId).input("dishId", sql.Char(10), id).query("INSERT INTO dbo.CHI_TIET_THUC_DON(MA_THUCDON,MA_MON) VALUES(@menuId,@dishId)");
      }
      await transaction.commit();
    } catch (error) {
      try { await transaction.rollback(); } catch { /* Ignore completed transactions. */ }
      throw error;
    }
    return send(res, 201, { id: id.trim() });
  }

  const dishMatch = pathname.match(/^\/api\/v1\/menu\/([A-Za-z0-9_-]+)$/);
  if (dishMatch && ["PUT", "PATCH", "DELETE"].includes(req.method)) {
    requireGlobalCatalogManager(account);
    const id = decodeURIComponent(dishMatch[1]);
    const branchId = resolveBranch(account, account.branchId);
    const pool = await getPool();
    if (req.method === "DELETE") {
      try { await pool.request().input("id", sql.Char(10), id).input("branchId", sql.Char(10), branchId).query("DELETE FROM dbo.MON_AN WHERE MA_MON=@id AND (@branchId IS NULL OR EXISTS (SELECT 1 FROM dbo.CHI_TIET_THUC_DON D INNER JOIN dbo.THUC_DON T ON T.MA_THUCDON=D.MA_THUCDON WHERE D.MA_MON=MON_AN.MA_MON AND T.MA_CHINHANH=@branchId))"); }
      catch (error) { if (error.number === 547) throw new HttpError(409, "DISH_IN_USE"); throw error; }
      return send(res, 200, { deleted: true });
    }
    const body = await readJson(req);
    if (req.method === "PATCH") {
      if (typeof body.available !== "boolean") throw new HttpError(400, "VALIDATION_ERROR");
      await pool.request().input("id", sql.Char(10), id).input("available", sql.Bit, body.available).input("branchId", sql.Char(10), branchId).query("UPDATE dbo.MON_AN SET TRANGTHAI_PHUCVU=@available WHERE MA_MON=@id AND (@branchId IS NULL OR EXISTS (SELECT 1 FROM dbo.CHI_TIET_THUC_DON D INNER JOIN dbo.THUC_DON T ON T.MA_THUCDON=D.MA_THUCDON WHERE D.MA_MON=MON_AN.MA_MON AND T.MA_CHINHANH=@branchId))");
    } else {
      const name = String(body.name || "").trim(); const category = String(body.category || "").trim(); const description = String(body.description || "").trim(); const price = Number(body.price);
      if (!name || name.length > 100 || !["Sushi", "Sashimi", "Món nóng", "Tráng miệng"].includes(category) || !Number.isFinite(price) || price <= 0 || description.length > 500) throw new HttpError(400, "VALIDATION_ERROR");
      await pool.request().input("id", sql.Char(10), id).input("name", sql.NVarChar(100), name).input("category", sql.NVarChar(50), category).input("description", sql.NVarChar(500), description).input("price", sql.Decimal(19, 2), price).input("branchId", sql.Char(10), branchId).query("UPDATE dbo.MON_AN SET TEN_MON=@name,NHOM_MON=@category,MO_TA=@description,GIA=@price WHERE MA_MON=@id AND (@branchId IS NULL OR EXISTS (SELECT 1 FROM dbo.CHI_TIET_THUC_DON D INNER JOIN dbo.THUC_DON T ON T.MA_THUCDON=D.MA_THUCDON WHERE D.MA_MON=MON_AN.MA_MON AND T.MA_CHINHANH=@branchId))");
    }
    return send(res, 200, { saved: true });
  }

  if (req.method === "GET" && pathname === "/api/v1/orders") {
    const branchId = resolveBranch(account, searchParams.get("branchId"));
    return send(res, 200, await getOrders(account, branchId));
  }
  if (req.method === "POST" && pathname === "/api/v1/orders") {
    if (account.role !== "CUSTOMER") throw new HttpError(403, "FORBIDDEN");
    const body = await readJson(req);
    const branchId = resolveBranch(account, body.branchId);
    const address = String(body.address || "").trim();
    const items = Array.isArray(body.items) ? body.items : [];
    if (!branchId || address.length < 5 || address.length > 255 || !items.length || items.length > 30) throw new HttpError(400, "VALIDATION_ERROR");
    const normalized = new Map();
    for (const item of items) {
      const id = String(item.dishId || "").trim(); const quantity = Number(item.quantity);
      if (!/^MON[A-Za-z0-9]{1,7}$/.test(id) || !Number.isInteger(quantity) || quantity < 1 || quantity > 50) throw new HttpError(400, "VALIDATION_ERROR");
      const combinedQuantity = (normalized.get(id) || 0) + quantity;
      if (combinedQuantity > 50) throw new HttpError(400, "VALIDATION_ERROR");
      normalized.set(id, combinedQuantity);
    }
    const pool = await getPool(); const transaction = new sql.Transaction(pool);
    try {
      await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
      const branchCheck = await new sql.Request(transaction).input("branchId", sql.Char(10), branchId).query("SELECT 1 AS ok FROM dbo.CHI_NHANH WHERE MA_CHINHANH=@branchId");
      if (!branchCheck.recordset.length) throw new HttpError(404, "BRANCH_NOT_FOUND");
      const priceRequest = new sql.Request(transaction);
      const idParams = [...normalized.keys()].map((id, index) => { priceRequest.input(`dish${index}`, sql.Char(10), id); return `@dish${index}`; });
      priceRequest.input("branchId", sql.Char(10), branchId);
      const prices = await priceRequest.query(`SELECT M.MA_MON AS id,M.GIA AS price FROM dbo.MON_AN M WITH (UPDLOCK,HOLDLOCK) WHERE M.TRANGTHAI_PHUCVU=1 AND M.MA_MON IN (${idParams.join(",")}) AND EXISTS (SELECT 1 FROM dbo.CHI_TIET_THUC_DON D INNER JOIN dbo.THUC_DON T ON T.MA_THUCDON=D.MA_THUCDON WHERE D.MA_MON=M.MA_MON AND T.MA_CHINHANH=@branchId)`);
      if (prices.recordset.length !== normalized.size) throw new HttpError(409, "MENU_CHANGED");
      const priceMap = new Map(prices.recordset.map((row) => [row.id.trim(), Number(row.price)]));
      const total = [...normalized].reduce((sum, [id, quantity]) => sum + priceMap.get(id) * quantity, 0);
      const next = await new sql.Request(transaction).query(`SELECT 'DH' + RIGHT('00000000' + CONVERT(VARCHAR(8), NEXT VALUE FOR dbo.SeqAppOnlineOrder), 8) AS id`);
      const orderId = next.recordset[0].id;
      await new sql.Request(transaction).input("id", sql.Char(10), orderId).input("customerId", sql.Char(10), account.customerId).input("branchId", sql.Char(10), branchId).input("address", sql.NVarChar(255), address).input("total", sql.Decimal(19, 2), total).query(`INSERT INTO dbo.DON_HANG_ONLINE(MA_DONHANG,MA_KH,MA_CHINHANH,DIA_CHI_GIAO,TONG_TIEN,NGAY_DAT,TRANGTHAI) VALUES(@id,@customerId,@branchId,@address,@total,CONVERT(date,GETDATE()),N'Đang xử lý')`);
      for (const [id, quantity] of normalized) {
        await new sql.Request(transaction).input("orderId", sql.Char(10), orderId).input("dishId", sql.Char(10), id).input("quantity", sql.Int, quantity).input("price", sql.Decimal(19, 2), priceMap.get(id)).query("INSERT INTO dbo.CHI_TIET_DON_HANG_ONLINE(MA_DONHANG,MA_MON,SO_LUONG,DON_GIA_TAI_DAT) VALUES(@orderId,@dishId,@quantity,@price)");
      }
      await transaction.commit();
      return send(res, 201, { id: orderId.trim(), total });
    } catch (error) {
      try { await transaction.rollback(); } catch { /* Ignore a completed transaction. */ }
      throw error;
    }
  }
  const orderMatch = pathname.match(/^\/api\/v1\/orders\/([A-Za-z0-9_-]+)\/status$/);
  if (req.method === "PATCH" && orderMatch) {
    requireStaff(account);
    const body = await readJson(req); const status = orderStatus(body.status); const branchId = resolveBranch(account, account.branchId);
    const pool = await getPool();
    const result = await pool.request().input("id", sql.Char(10), decodeURIComponent(orderMatch[1])).input("status", sql.NVarChar(50), status).input("branchId", sql.Char(10), branchId).query("UPDATE dbo.DON_HANG_ONLINE SET TRANGTHAI=@status WHERE MA_DONHANG=@id AND (@branchId IS NULL OR MA_CHINHANH=@branchId); SELECT @@ROWCOUNT AS changed");
    if (!result.recordset[0]?.changed) throw new HttpError(404, "ORDER_NOT_FOUND");
    return send(res, 200, { updated: true });
  }

  if (req.method === "GET" && pathname === "/api/v1/bookings") {
    const branchId = resolveBranch(account, searchParams.get("branchId"));
    return send(res, 200, await getBookings(account, branchId));
  }
  if (req.method === "POST" && pathname === "/api/v1/bookings") {
    if (account.role !== "CUSTOMER") throw new HttpError(403, "FORBIDDEN");
    const body = await readJson(req); const branchId = String(body.branchId || "").trim();
    const date = String(body.date || ""); const time = String(body.time || ""); const guests = Number(body.guests); const note = String(body.note || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time) || !Number.isInteger(guests) || guests < 1 || guests > 30 || note.length > 500 || !branchId) throw new HttpError(400, "VALIDATION_ERROR");
    const requestedDate = new Date(`${date}T00:00:00.000Z`);
    if (Number(date.slice(0, 4)) < 1 || Number.isNaN(requestedDate.getTime()) || requestedDate.toISOString().slice(0, 10) !== date) throw new HttpError(400, "BOOKING_DATE_INVALID");
    const [hour, minute] = time.split(":").map(Number);
    if (hour > 23 || minute > 59) throw new HttpError(400, "BOOKING_TIME_INVALID");
    const pool = await getPool();
    const branch = await pool.request().input("branchId", sql.Char(10), branchId).input("date", sql.VarChar(10), date).input("time", sql.VarChar(5), time).query(`
      SELECT C.TG_MO AS opensAt, C.TG_DONG AS closesAt,
             CASE WHEN CONVERT(date, @date, 23) < CONVERT(date, GETDATE()) THEN 1 ELSE 0 END AS isPast,
             CASE WHEN CONVERT(time(0),@time) < C.TG_MO OR CONVERT(time(0),@time) > C.TG_DONG THEN 1 ELSE 0 END AS outsideHours
      FROM dbo.CHI_NHANH C WHERE C.MA_CHINHANH=@branchId`);
    if (!branch.recordset.length) throw new HttpError(404, "BRANCH_NOT_FOUND");
    if (branch.recordset[0].isPast) throw new HttpError(400, "BOOKING_DATE_PAST");
    if (branch.recordset[0].outsideHours) throw new HttpError(400, "BOOKING_OUTSIDE_HOURS");
    const next = await pool.request().query(`SELECT 'PD' + RIGHT('00000000' + CONVERT(VARCHAR(8), NEXT VALUE FOR dbo.SeqAppBooking), 8) AS id`);
    const bookingId = next.recordset[0].id;
    await pool.request().input("id", sql.Char(10), bookingId).input("customerId", sql.Char(10), account.customerId).input("branchId", sql.Char(10), branchId).input("date", sql.VarChar(10), date).input("time", sql.VarChar(5), time).input("guests", sql.SmallInt, guests).input("note", sql.NVarChar(500), note).query(`INSERT INTO dbo.PHIEU_DAT(MA_PHIEU,MA_KH,MA_CHINHANH,NGAY_DAT,GIO_DAT,SO_KHACH,GHI_CHU,TRANGTHAI) VALUES(@id,@customerId,@branchId,CONVERT(date,@date,23),CONVERT(time(0),@time),@guests,@note,N'PENDING')`);
    return send(res, 201, { id: bookingId.trim() });
  }
  const bookingMatch = pathname.match(/^\/api\/v1\/bookings\/([A-Za-z0-9_-]+)\/status$/);
  if (req.method === "PATCH" && bookingMatch) {
    requireStaff(account);
    const body = await readJson(req); const status = bookingStatus(body.status); const branchId = resolveBranch(account, account.branchId); const pool = await getPool();
    const result = await pool.request().input("id", sql.Char(10), decodeURIComponent(bookingMatch[1])).input("status", sql.NVarChar(20), status).input("branchId", sql.Char(10), branchId).query("UPDATE dbo.PHIEU_DAT SET TRANGTHAI=@status WHERE MA_PHIEU=@id AND (@branchId IS NULL OR MA_CHINHANH=@branchId); SELECT @@ROWCOUNT AS changed");
    if (!result.recordset[0]?.changed) throw new HttpError(404, "BOOKING_NOT_FOUND");
    return send(res, 200, { updated: true });
  }

  if (req.method === "GET" && pathname === "/api/v1/dashboard") {
    requireStaff(account); const branchId = resolveBranch(account, searchParams.get("branchId"));
    return send(res, 200, await getDashboard(account, branchId, searchParams.get("period") || "week"));
  }
  if (req.method === "GET" && pathname === "/api/v1/reports/revenue") {
    requireStaff(account); const branchId = resolveBranch(account, searchParams.get("branchId"));
    return send(res, 200, await getRevenue(searchParams.get("period") || "week", branchId));
  }
  throw new HttpError(404, "NOT_FOUND");
}

const mime = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".webmanifest": "application/manifest+json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };
const publicFiles = new Set(["index.html", "styles.css", "app.js", "public-home.js", "locale-vi.js", "locale-en.js", "locale-ja.js", "i18n.js", "brand.svg", "sushi-hero.svg", "manifest.webmanifest", "service-worker.js", "offline.html"]);

async function staticRoute(req, res, url) {
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  const requested = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const filename = path.basename(requested);
  if (!publicFiles.has(filename) || requested.includes("..")) return false;
  const filePath = path.resolve(ROOT, filename);
  if (!filePath.startsWith(`${ROOT}${path.sep}`)) return false;
  try {
    const info = await stat(filePath);
    if (!info.isFile()) return false;
    const content = await readFile(filePath);
    res.writeHead(200, {
      "Content-Type": mime[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": ["index.html", "app.js", "public-home.js", "locale-vi.js", "locale-en.js", "locale-ja.js", "i18n.js", "styles.css", "manifest.webmanifest", "service-worker.js", "offline.html"].includes(filename) ? "no-cache" : "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      ...(isProduction ? { "Strict-Transport-Security": "max-age=31536000; includeSubDomains" } : {})
    });
    res.end(req.method === "HEAD" ? undefined : content);
    return true;
  } catch { return false; }
}

const server = http.createServer(async (req, res) => {
  let requestUrl;
  try {
    requestUrl = new URL(req.url || "/", "http://localhost");
    if (requestUrl.pathname.startsWith("/api/")) {
      if (!requestUrl.pathname.startsWith("/api/v1/")) throw new HttpError(404, "NOT_FOUND");
      await apiRoute(req, res, requestUrl);
      return;
    }
    if (await staticRoute(req, res, requestUrl)) return;
    send(res, 404, null, "NOT_FOUND");
  } catch (error) {
    const invalidRequest = error instanceof TypeError || error instanceof URIError;
    const status = error instanceof HttpError ? error.status : invalidRequest ? 400 : 500;
    const code = error instanceof HttpError ? error.code : invalidRequest ? "BAD_REQUEST" : "INTERNAL_ERROR";
    if (!(error instanceof HttpError) && !invalidRequest) console.error("Request failed:", req.method, requestUrl?.pathname || "<invalid-url>", error.code || error.name);
    if (!res.headersSent) send(res, status, null, code);
    else res.destroy();
  }
});

server.listen(PORT, process.env.APP_HOST || (isProduction ? "0.0.0.0" : "127.0.0.1"), () => {
  console.log(`Hana Sushi is listening on port ${PORT}.`);
  if (!hasDbConfig) console.warn("SQL Server is not configured. Add a private .env file before signing in.");
});

process.on("SIGTERM", async () => { server.close(); if (poolPromise) { try { (await poolPromise).close(); } catch { /* Nothing to close. */ } } process.exit(0); });
process.on("SIGINT", async () => { server.close(); if (poolPromise) { try { (await poolPromise).close(); } catch { /* Nothing to close. */ } } process.exit(0); });

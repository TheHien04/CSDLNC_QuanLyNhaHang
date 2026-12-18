import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { promisify } from "node:util";
import sql from "mssql";

const scrypt = promisify(scryptCallback);
const rl = readline.createInterface({ input: stdin, output: stdout });
const ask = (question) => rl.question(question);

async function askHidden(question) {
  if (!stdin.isTTY || !stdin.setRawMode) throw new Error("Run this command in an interactive terminal so the password can stay hidden.");
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.resume();
  return new Promise((resolve, reject) => {
    let value = "";
    const onData = (chunk) => {
      for (const byte of chunk) {
        if (byte === 3) { stdin.setRawMode(false); stdin.off("data", onData); reject(new Error("Cancelled.")); return; }
        if (byte === 13 || byte === 10) { stdin.setRawMode(false); stdin.off("data", onData); stdout.write("\n"); resolve(value); return; }
        if (byte === 127 || byte === 8) value = value.slice(0, -1);
        else if (byte >= 32 && byte <= 126) value += String.fromCharCode(byte);
      }
    };
    stdin.on("data", onData);
  });
}

if (!process.env.DB_SERVER || !process.env.DB_USER || !process.env.DB_PASSWORD) {
  console.error("Configure DB_SERVER, DB_USER and DB_PASSWORD in the private web/.env file first.");
  process.exit(1);
}

const config = {
  server: process.env.DB_SERVER,
  port: Number(process.env.DB_PORT || 1433),
  database: process.env.DB_NAME || "QuanLyNhaHang",
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  options: { encrypt: process.env.DB_ENCRYPT !== "false", trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE === "true" }
};

let pool;
try {
  const email = (await ask("Staff email: ")).trim().toLowerCase();
  const employeeId = (await ask("Existing employee ID (MA_NV): ")).trim();
  const roleInput = (await ask("Role [STAFF/MANAGER] (STAFF): ")).trim().toUpperCase();
  const role = roleInput || "STAFF";
  rl.close();
  const password = await askHidden("Password (minimum 12 characters, input hidden): ");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^[\w-]{1,10}$/.test(employeeId) || !["STAFF", "MANAGER"].includes(role) || password.length < 12 || password.length > 128) {
    throw new Error("Email, employee ID, role or password does not meet the requirements.");
  }
  const salt = randomBytes(16);
  const hash = Buffer.from(await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }));
  pool = await new sql.ConnectionPool(config).connect();
  const result = await pool.request().input("employeeId", sql.Char(10), employeeId).query("SELECT MA_NV, MA_CHINHANH FROM dbo.NHAN_VIEN WHERE MA_NV=@employeeId");
  if (!result.recordset.length) throw new Error("No employee with that MA_NV exists in NHAN_VIEN.");
  if (role === "STAFF" && !String(result.recordset[0].MA_CHINHANH || "").trim()) {
    throw new Error("Assign this employee to a branch before creating a STAFF account. Unassigned MANAGER accounts can access every branch.");
  }
  await pool.request().input("email", sql.NVarChar(254), email).input("salt", sql.VarBinary(16), salt).input("hash", sql.VarBinary(64), hash).input("role", sql.VarChar(12), role).input("employeeId", sql.Char(10), employeeId).query("INSERT INTO dbo.APP_ACCOUNT(EMAIL,PASSWORD_SALT,PASSWORD_HASH,ROLE,MA_NV) VALUES(@email,@salt,@hash,@role,@employeeId)");
  console.log("Staff account created. Sign in with the email and password you entered.");
} catch (error) {
  console.error(error.message || "Staff account could not be created.");
  process.exitCode = 1;
} finally {
  rl.close();
  if (pool) await pool.close();
}

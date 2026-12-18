const t = (key, values) => window.HanaI18n.t(key, values);
const localContent = (kind, value) => window.HanaI18n.localizeContent(kind, value);
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const state = {
  account: null,
  view: "overview",
  branchId: null,
  branches: [],
  publicBranches: [],
  publicDishes: [],
  publicBranchId: "",
  publicHomeLoading: false,
  publicHomeRequestId: 0,
  publicMenuUnavailable: false,
  publicRetryAllowed: false,
  publicHomeLoaded: false,
  connectionNoticeKey: null,
  connectionNoticeRetry: true,
  period: "all",
  pageData: null,
  search: "",
  category: "all",
  cart: new Map(),
  authErrorKey: null,
  modalRenderer: null,
  toastTimer: null,
  installPrompt: null,
  sidebarTrigger: null
};

const iconPaths = {
  overview: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="11" width="7" height="10" rx="2"/><rect x="3" y="13" width="7" height="8" rx="2"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="7" cy="6" r="1"/><circle cx="14" cy="12" r="1"/>',
  orders: '<path d="M5 4h14l1 17H4L5 4Z"/><path d="M9 8h6M8 12h8M8 16h5"/><path d="M9 4a3 3 0 0 1 6 0"/>',
  booking: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M7 14h3M7 17h6"/>',
  analytics: '<path d="M4 20V9M10 20V4M16 20v-7M22 20H2"/><path d="m3 7 5-3 5 4 7-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="m4 16.5-.8 4.3 4.3-.8L19 8.5 15.5 5 4 16.5Z"/><path d="m13.5 7 3.5 3.5"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M5 7l1 14h12l1-14M9 7V4h6v3"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
  cart: '<path d="M3 4h2l2.2 11.3a2 2 0 0 0 2 1.7h8.5a2 2 0 0 0 1.9-1.4L21 9H7"/><circle cx="10" cy="20" r="1"/><circle cx="18" cy="20" r="1"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  logout: '<path d="M10 17l5-5-5-5M15 12H3M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.7"/><path d="m16 16 4.1 4.1"/>'
};

class ApiError extends Error {
  constructor(code, status) { super(code); this.code = code; this.status = status; }
}

async function api(path, options = {}) {
  const headers = { Accept: "application/json", ...(options.headers || {}) };
  const init = { method: options.method || "GET", credentials: "same-origin", headers, signal: options.signal };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }
  let response;
  try { response = await fetch(`/api/v1${path}`, init); }
  catch { throw new ApiError("SERVER_UNREACHABLE", 0); }
  let payload = {};
  try { payload = await response.json(); } catch { /* The API always returns JSON; handle proxy errors safely. */ }
  if (!response.ok) throw new ApiError(payload.code || "REQUEST_FAILED", response.status);
  return payload.data;
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function icon(name, cls = "") {
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${iconPaths[name] || ""}</svg>`;
}

function money(value) {
  const currency = window.HanaI18n.getCurrency();
  // VCB transfer-buy/sell midpoint reference, 2026-12-16; display conversion only.
  const vndPerUnit = { VND: 1, EUR: 28150.085, JPY: 161.01 }[currency];
  const increment = { VND: 1000, EUR: 0.01, JPY: 10 }[currency];
  const amount = (Number(value) || 0) / vndPerUnit;
  const rounded = Math.round(amount / increment) * increment;
  const fractionDigits = currency === "EUR" ? 2 : 0;
  return new Intl.NumberFormat(window.HanaI18n.getLocale(), { style: "currency", currency, minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits }).format(rounded);
}

function dateTime(value, opts = {}) {
  if (!value) return "—";
  const raw = value instanceof Date ? value.toISOString() : String(value);
  const dateOnly = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  const date = new Date(dateOnly ? `${dateOnly[1]}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return esc(value);
  return new Intl.DateTimeFormat(window.HanaI18n.getLocale(), dateOnly ? { ...opts, timeZone: "UTC" } : opts).format(date);
}

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function statusKey(status) {
  const value = String(status || "").toLowerCase();
  if (value.includes("confirm") || value.includes("xác nhận") || value.includes("確定")) return "confirmed";
  if (value.includes("cancel") || value.includes("hủy") || value.includes("キャンセル")) return "cancelled";
  if (value.includes("deliver") || value.includes("giao") || value.includes("配達")) return value.includes("đã giao") || value.includes("delivered") ? "delivered" : "delivering";
  if (value.includes("process") || value.includes("xử lý") || value.includes("準備")) return "processing";
  return "pending";
}

function statusText(status) {
  const key = statusKey(status);
  return t(`common.${key}`);
}

function roleText(role) {
  return t(role === "CUSTOMER" || role === "customer" ? "role.customer" : role === "MANAGER" || role === "manager" ? "role.manager" : "role.staff");
}

function initials(name) {
  return String(name || "Hana").trim().split(/\s+/).slice(-2).map((part) => part[0] || "").join("").toUpperCase();
}

function showToast(message, kind = "success") {
  const region = $("#toastRegion");
  region.innerHTML = `<div class="toast ${kind === "error" ? "error" : ""}"><span class="toast-mark">${kind === "error" ? "!" : "✓"}</span><span>${esc(message)}</span></div>`;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { region.innerHTML = ""; }, 3200);
}

function apiErrorKey(error) {
  if (error.code === "DATABASE_NOT_CONFIGURED") return "system.databaseNotConfigured";
  if (error.code === "DATABASE_UNAVAILABLE") return "system.databaseUnavailable";
  if (error.status === 401 || error.code === "INVALID_CREDENTIALS") return "auth.invalid";
  if (error.code === "SERVER_UNREACHABLE" || error.status === 503) return "auth.offline";
  if (["EMAIL_IN_USE", "PHONE_IN_USE"].includes(error.code)) return "auth.emailInUse";
  if (error.code === "DISH_IN_USE") return "menu.dishInUse";
  if (error.code === "GLOBAL_MANAGER_REQUIRED") return "menu.centralManaged";
  if (error.code === "MENU_CHANGED") return "orders.menuChanged";
  if (error.code === "BOOKING_OUTSIDE_HOURS") return "booking.outsideHours";
  if (error.code === "BOOKING_DATE_PAST") return "booking.datePast";
  if (error.code === "BOOKING_DATE_INVALID") return "booking.invalidDate";
  if (error.code === "BOOKING_TIME_INVALID") return "booking.invalidTime";
  if (error.code === "BRANCH_UNASSIGNED") return "auth.staffBranchUnassigned";
  if (error.code === "VALIDATION_ERROR") return "auth.required";
  return "toast.failed";
}

function explainApiError(error) {
  return t(apiErrorKey(error));
}

function setAuthError(message) {
  const node = $("#authError");
  if (!node) return;
  if (!message) state.authErrorKey = null;
  node.textContent = message;
  node.hidden = !message;
}

function displayConnectionNotice(message, { retry = true, key = null } = {}) {
  const node = $("#connectionNotice");
  state.connectionNoticeKey = message ? key : null;
  state.connectionNoticeRetry = retry;
  node.replaceChildren();
  node.hidden = !message;
  if (!message) return;
  const text = document.createElement("span");
  text.textContent = message;
  if (!retry) {
    node.append(text);
    return;
  }
  const retryButton = document.createElement("button");
  retryButton.type = "button";
  retryButton.dataset.action = "reload-page";
  retryButton.textContent = t("pwa.reload");
  node.append(text, retryButton);
}

function renderNav() {
  const customer = state.account?.role === "CUSTOMER";
  const items = customer ? [
    { id: "browse", label: "nav.menu", icon: "menu", group: "nav.customer" },
    { id: "my-orders", label: "nav.myOrders", icon: "orders", group: "nav.customer" },
    { id: "bookings", label: "nav.myBookings", icon: "booking", group: "nav.customer" }
  ] : [
    { id: "overview", label: "nav.overview", icon: "overview", group: "nav.operations" },
    { id: "menu", label: "nav.menu", icon: "menu", group: "nav.operations" },
    { id: "orders", label: "nav.orders", icon: "orders", group: "nav.operations" },
    { id: "reservations", label: "nav.bookings", icon: "booking", group: "nav.operations" },
    { id: "analytics", label: "nav.analytics", icon: "analytics", group: "nav.insights" }
  ];
  let previousGroup = "";
  $("#sideNav").innerHTML = items.map((item) => {
    const group = previousGroup !== item.group ? `<p class="nav-label">${t(item.group)}</p>` : "";
    previousGroup = item.group;
    return `${group}<button class="nav-item ${state.view === item.id ? "active" : ""}" type="button" data-action="navigate" data-view="${item.id}" ${state.view === item.id ? 'aria-current="page"' : ""}>${icon(item.icon)}<span>${t(item.label)}</span></button>`;
  }).join("");
}

function setHeader() {
  const section = { overview: "nav.overview", menu: "nav.menu", orders: "nav.orders", reservations: "nav.bookings", analytics: "nav.analytics", browse: "nav.menu", "my-orders": "nav.myOrders", bookings: "nav.myBookings" };
  $("#currentSection").textContent = t(section[state.view] || "nav.overview");
  $("#profileName").textContent = state.account?.name || "—";
  $("#profileRole").textContent = roleText(state.account?.role);
  $("#profileAvatar").textContent = initials(state.account?.name);
  $("#accountInitials").textContent = initials(state.account?.name);
  $("#accountDisplayName").textContent = state.account?.name || "—";
  $("#branchName").textContent = localContent("branch", state.account?.branchName || state.branches.find((item) => item.id === state.branchId)?.name || "—");
  const search = $("#globalSearch");
  search.placeholder = t("common.search");
}

async function boot() {
  bindEvents();
  updateNetworkStatus();
  registerServiceWorker();
  window.HanaI18n.setLocale(window.HanaI18n.getLocale());
  try {
    const payload = await api("/auth/session");
    state.account = payload.account;
    state.branchId = payload.account.branchId || null;
    state.view = requestedViewForAccount(payload.account) || defaultViewForAccount(payload.account);
    setAppRoute(state.view, true);
    $("#publicHome").hidden = true;
    $("#authScreen").hidden = true;
    $("#appShell").hidden = false;
    await fetchBranches();
    renderShell();
    await loadView();
  } catch {
    $("#publicHome").hidden = false;
    $("#authScreen").hidden = true;
    $("#appShell").hidden = true;
    displayConnectionNotice("");
    await loadPublicHome();
  }
}

function showLoginScreen() {
  $("#publicHome").hidden = true;
  $("#appShell").hidden = true;
  $("#authScreen").hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
  setTimeout(() => $("#loginEmail")?.focus(), 30);
}

function showPublicSite() {
  clearAppRoute();
  displayConnectionNotice("");
  $("#appShell").hidden = true;
  $("#authScreen").hidden = true;
  $("#publicHome").hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
  loadPublicHome();
}

const staffViews = ["overview", "menu", "orders", "reservations", "analytics"];
const customerViews = ["browse", "my-orders", "bookings"];

function defaultViewForAccount(account) {
  return account?.role === "CUSTOMER" ? "browse" : "overview";
}

function routeFromHash() {
  const match = location.hash.match(/^#app\/([a-z-]+)$/);
  return match?.[1] || null;
}

function restoreRouteFromLocation() {
  if (!state.account) return;
  const allowed = state.account.role === "CUSTOMER" ? customerViews : staffViews;
  const requested = routeFromHash();
  const view = allowed.includes(requested) ? requested : defaultViewForAccount(state.account);
  if (view !== state.view) navigateToView(view, { historyMode: "none" });
}

function requestedViewForAccount(account) {
  const requested = routeFromHash();
  const allowed = account?.role === "CUSTOMER" ? customerViews : staffViews;
  return allowed.includes(requested) ? requested : null;
}

function setAppRoute(view, replace = false) {
  const route = `#app/${view}`;
  if (location.hash === route) return;
  const url = `${location.pathname}${location.search}${route}`;
  if (replace) history.replaceState({ hanaView: view }, "", url);
  else history.pushState({ hanaView: view }, "", url);
}

function clearAppRoute() {
  if (!routeFromHash()) return;
  history.replaceState({}, "", `${location.pathname}${location.search}`);
}

async function navigateToView(view, { historyMode = "push", focusHeading = true } = {}) {
  const allowed = state.account?.role === "CUSTOMER" ? customerViews : staffViews;
  if (!allowed.includes(view)) return;
  state.view = view;
  state.search = "";
  state.category = "all";
  $("#globalSearch").value = "";
  if (historyMode === "push") setAppRoute(view);
  else if (historyMode === "replace") setAppRoute(view, true);
  closeSidebar();
  await loadView({ focusHeading });
}

function updateNetworkStatus() {
  const status = $("#networkStatus");
  if (status) status.hidden = navigator.onLine !== false;
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.register("/service-worker.js").catch(() => {});
}

function transitionPage(update) {
  if (typeof document.startViewTransition !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    update();
    return Promise.resolve();
  }
  try {
    return document.startViewTransition(update).finished.catch(() => {});
  } catch {
    update();
    return Promise.resolve();
  }
}

function focusPageHeading() {
  const heading = $("#pageContent h1");
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

const { renderPublicDishes, renderPublicLocations, loadPublicHome } = window.HanaPublicHome.create({
  state,
  t,
  localContent,
  $,
  esc,
  money,
  categoryLabel,
  api,
  displayConnectionNotice
});

async function fetchBranches() {
  try {
    state.branches = await api("/branches");
    if (!state.branchId && state.branches.length) state.branchId = state.branches[0].id;
  } catch { state.branches = []; }
}

function renderShell() {
  $("#authScreen").hidden = true;
  $("#appShell").hidden = false;
  renderNav();
  setHeader();
}

async function loadView({ focusHeading = false } = {}) {
  renderShell();
  $("#pageContent").innerHTML = `<div class="loading-state">${t("common.loading")}</div>`;
  const routes = {
    overview: async () => api(`/dashboard?branchId=${encodeURIComponent(state.branchId || "")}&period=${encodeURIComponent(state.period)}`),
    menu: async () => api(`/menu?branchId=${encodeURIComponent(state.branchId || "")}&includeUnavailable=true`),
    browse: async () => api(`/menu?branchId=${encodeURIComponent(state.branchId || "")}`),
    orders: async () => api(`/orders?branchId=${encodeURIComponent(state.branchId || "")}`),
    "my-orders": async () => api("/orders"),
    reservations: async () => api(`/bookings?branchId=${encodeURIComponent(state.branchId || "")}`),
    bookings: async () => api("/bookings"),
    analytics: async () => api(`/reports/revenue?branchId=${encodeURIComponent(state.branchId || "")}&period=${encodeURIComponent(state.period)}`)
  };
  try {
    state.pageData = await (routes[state.view] || routes.overview)();
    displayConnectionNotice("");
    await transitionPage(renderPage);
    if (focusHeading) focusPageHeading();
  } catch (error) {
    if (error.code === "SERVER_UNREACHABLE" || error.status === 503) {
      const key = apiErrorKey(error);
      displayConnectionNotice(t(key), { retry: error.code !== "DATABASE_NOT_CONFIGURED", key });
    }
    await transitionPage(() => {
      const retryAction = error.code === "DATABASE_NOT_CONFIGURED" ? "" : `<br /><button class="button button-secondary" type="button" data-action="retry">${t("common.retry")}</button>`;
      $("#pageContent").innerHTML = `<section class="panel"><div class="empty-state">${esc(explainApiError(error))}${retryAction}</div></section>`;
    });
    if (focusHeading) $("#pageContent button[data-action=retry]")?.focus();
  }
}

function renderPage() {
  const renderers = {
    overview: renderOverview,
    menu: () => renderMenu(false),
    browse: () => renderMenu(true),
    orders: () => renderOrders(false),
    "my-orders": () => renderOrders(true),
    reservations: () => renderBookings(false),
    bookings: () => renderBookings(true),
    analytics: renderAnalytics
  };
  $("#pageContent").innerHTML = (renderers[state.view] || renderOverview)(state.pageData || {});
}

function heading(kicker, title, subtitle, actions = "") {
  return `<div class="page-heading"><div><p class="eyebrow">${t(kicker)}</p><h1>${title}</h1><p>${t(subtitle)}</p></div>${actions ? `<div class="heading-actions">${actions}</div>` : ""}</div>`;
}

function metricCard(label, value, foot, emoji) {
  return `<article class="metric-card"><div class="metric-label"><span>${t(label)}</span><span class="metric-emoji" aria-hidden="true">${emoji}</span></div><div class="metric-value">${value}</div><div class="metric-foot">${foot}</div></article>`;
}

function revenueChart(series = [], period = "week") {
  if (!series.length || series.every((item) => !(Number(item.amount) > 0))) return `<div class="empty-state">${t("dashboard.noRevenue")}</div>`;
  const max = Math.max(...series.map((item) => Number(item.amount) || 0), 1);
  const width = 620, height = 218, left = 36, top = 12, bottom = 178;
  const step = (width - left - 14) / series.length;
  const bars = series.map((item, index) => {
    const amount = Number(item.amount) || 0;
    const barHeight = Math.max(5, (amount / max) * (bottom - top));
    const x = left + index * step + step * .25;
    const y = bottom - barHeight;
    const date = dateTime(item.date, period === "all"
      ? { month: "short", year: "2-digit" }
      : period === "month" ? { day: "numeric" } : { weekday: "short" });
    return `<rect class="${index === series.length - 1 ? "bar-main" : "bar-soft"}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(step * .5).toFixed(1)}" height="${barHeight.toFixed(1)}" rx="7"><title>${esc(date)} · ${esc(money(amount))}</title></rect><text x="${(x + step * .25).toFixed(1)}" y="202" text-anchor="middle">${esc(date)}</text>`;
  }).join("");
  return `<div class="chart-frame"><svg class="bar-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${t("dashboard.revenueChart")}"><line class="grid-line" x1="34" y1="38" x2="610" y2="38"/><line class="grid-line" x1="34" y1="82" x2="610" y2="82"/><line class="grid-line" x1="34" y1="126" x2="610" y2="126"/><line class="grid-line" x1="34" y1="178" x2="610" y2="178"/><text x="0" y="41">${esc(money(max))}</text><text x="0" y="181">0</text>${bars}</svg></div>`;
}

function renderOverview(payload) {
  const accountName = esc(state.account?.name || "");
  const actions = `<select class="date-select" data-action="period"><option value="all" ${state.period === "all" ? "selected" : ""}>${t("common.allTime")}</option><option value="week" ${state.period === "week" ? "selected" : ""}>${t("common.week")}</option><option value="month" ${state.period === "month" ? "selected" : ""}>${t("common.month")}</option></select><button class="button button-secondary" type="button" data-action="export-orders">${icon("download")} ${t("common.export")}</button>`;
  const metrics = `<div class="metric-grid">${metricCard("dashboard.revenue", money(payload.revenueToday), `<strong>${Number(payload.revenueChange || 0).toLocaleString(window.HanaI18n.getLocale())}%</strong> ${t("dashboard.vsYesterday")}`, "🪙")}${metricCard("dashboard.orders", payload.ordersInProgress ?? 0, `${payload.onlineOrders ?? 0} ${t("orders.channel.online")}`, "📦")}${metricCard("dashboard.average", money(payload.averageOrderValue), t("dashboard.thisMonth"), "🍡")}${metricCard("dashboard.customers", payload.newCustomers ?? 0, t("dashboard.thisMonth"), "🌷")}</div>`;
  const freshness = payload.lastActivityDate
    ? t("dashboard.dataAsOf", { date: dateTime(payload.lastActivityDate, { dateStyle: "medium" }) })
    : t("dashboard.noActivity");
  const statuses = payload.orderStatuses || {};
  const statusMarkup = [
    ["common.delivered", statuses.delivered || 0, ""], ["common.delivering", statuses.delivering || 0, "blue"], ["common.processing", statuses.processing || 0, "mint"], ["common.cancelled", statuses.cancelled || 0, "gray"]
  ].map(([key, count, color]) => `<div class="status-row"><span class="status-swatch ${color}"></span><span>${t(key)}</span><strong>${count}</strong></div>`).join("");
  const top = (payload.topDishes || []).slice(0, 4).map((dish, index) => `<div class="top-dish"><span class="top-dish-art" aria-hidden="true">${["🍣", "🍜", "🍤", "🍮"][index % 4]}</span><span class="top-dish-copy"><strong>${esc(localContent("dish", dish.name))}</strong><small>${Number(dish.quantity || 0)} ${t("common.quantity").toLowerCase()}</small></span><strong class="top-dish-price">${esc(money(dish.price))}</strong></div>`).join("") || `<div class="empty-state">${t("common.noResults")}</div>`;
  const orders = (payload.recentOrders || []).slice(0, 5);
  return `${heading("dashboard.kicker", t("dashboard.title", { name: accountName }), "dashboard.subtitle", actions)}<p class="data-freshness" role="note">${esc(freshness)}</p>${metrics}
    <div class="dashboard-grid"><section class="panel"><div class="panel-head"><div><h2>${t("dashboard.revenueChart")}</h2><p>${t(state.period === "all" ? "common.allTime" : state.period === "month" ? "common.month" : "common.week")}</p></div><div class="chart-caption"><span><i class="legend-dot"></i>${t("analytics.revenue")}</span></div></div>${revenueChart(payload.revenueSeries || [], state.period)}</section>
    <div class="side-stack"><section class="panel"><div class="panel-head"><div><h2>${t("dashboard.orderStatus")}</h2><p>${t("common.today")}</p></div></div><div class="status-list">${statusMarkup}</div></section><section class="panel"><div class="panel-head"><div><h2>${t("dashboard.topDishes")}</h2></div><button class="text-link" data-action="navigate" data-view="menu">${t("dashboard.seeAll")} →</button></div><div class="top-dishes">${top}</div></section></div></div>
    <section class="panel table-panel"><div class="panel-head"><div><h2>${t("dashboard.recentOrders")}</h2><p>${t("orders.subtitle")}</p></div><button class="text-link" data-action="navigate" data-view="orders">${t("dashboard.seeAll")} →</button></div>${ordersTable(orders, false)}</section>`;
}

function ordersTable(orders, customerMode) {
  if (!orders.length) return `<div class="empty-state">${t(customerMode ? "common.noOrders" : "common.noResults")}</div>`;
  const headers = ["orders.orderId", "common.customer", "orders.items", "orders.placedAt", "common.total", "common.status"];
  const rows = orders.map((order) => `<tr><td><span class="table-id">${esc(order.id)}</span></td><td><span class="person-cell"><span class="person-dot">${esc(initials(order.customerName || state.account?.name))}</span><strong>${esc(order.customerName || state.account?.name || "—")}</strong></span></td><td>${esc((order.items || []).map((item) => `${localContent("dish", item.name)} × ${item.quantity}`).join(", "))}</td><td>${esc(dateTime(order.createdAt, { day: "2-digit", month: "2-digit", year: "numeric" }))}</td><td><strong>${esc(money(order.total))}</strong></td><td>${statusPill(order.status)}</td></tr>`).join("");
  return `<div class="data-table-wrap"><table class="data-table"><thead><tr>${headers.map((key) => `<th>${t(key).toUpperCase()}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function statusPill(status) {
  const key = statusKey(status);
  const style = key === "pending" ? "pending" : key === "delivering" ? "delivering" : key === "cancelled" ? "cancelled" : key === "confirmed" || key === "delivered" ? "confirmed" : "";
  return `<span class="status-pill ${style}">${statusText(status)}</span>`;
}

function dishTone(index) { return ["coral", "mint", "yellow", "blue", "lavender"][index % 5]; }
function dishEmoji(category, index) {
  const byCategory = { sushi: ["🍣", "🍙"], sashimi: ["🐟", "🍣"], "món nóng": ["🍜", "🍤"], dessert: ["🍮", "🍡"], "tráng miệng": ["🍮", "🍡"] };
  const values = byCategory[String(category || "").toLowerCase()] || ["🍱", "🍘"];
  return values[index % values.length];
}

function categoryLabel(category) {
  const normalized = String(category || "").toLowerCase();
  if (normalized.includes("sashimi")) return t("menu.category.sashimi");
  if (normalized.includes("nóng") || normalized.includes("hot")) return t("menu.category.hot");
  if (normalized.includes("tráng") || normalized.includes("dessert")) return t("menu.category.dessert");
  if (normalized.includes("sushi")) return t("menu.category.sushi");
  return esc(category || t("menu.category"));
}

function renderMenu(customerMode) {
  const dishes = state.pageData || [];
  const title = customerMode ? "menu.customerTitle" : "menu.title";
  const subtitle = customerMode ? "menu.customerSubtitle" : "menu.subtitle";
  const canManageCatalog = state.account?.role === "MANAGER" && !state.account?.branchId;
  const actions = customerMode || !canManageCatalog ? "" : `<button class="button button-primary" type="button" data-action="add-dish">${icon("plus")} ${t("menu.addDish")}</button>`;
  const headingMarkup = heading("menu.kicker", t(title), subtitle, actions);
  const categories = ["all", ...new Set(dishes.map((dish) => dish.category).filter(Boolean))];
  const categoryButtons = categories.map((category) => {
    const label = category === "all" ? t("common.all") : categoryLabel(category);
    return `<button class="category-tab ${state.category === category ? "active" : ""}" type="button" data-action="category" data-category="${esc(category)}">${label}</button>`;
  }).join("");
  const filtered = dishes.filter((dish) => {
    const matchesCategory = state.category === "all" || dish.category === state.category;
  const matchesSearch = `${dish.name} ${localContent("dish", dish.name)} ${dish.category} ${dish.description || ""} ${localContent("dishDescription", dish.description || "")}`.toLowerCase().includes(state.search.toLowerCase());
    return matchesCategory && matchesSearch;
  });
  const cards = filtered.map((dish, index) => `<article class="dish-card"><div class="dish-visual" data-tone="${dishTone(index)}"><span class="dish-ribbon">${dish.available ? t("common.available") : t("menu.inactive")}</span><span class="dish-emoji" aria-hidden="true">${dishEmoji(dish.category, index)}</span></div><div class="dish-info"><div class="dish-card-top"><span class="dish-id">${esc(dish.id)}</span></div><h3>${esc(localContent("dish", dish.name))}</h3><p class="dish-desc">${esc(localContent("dishDescription", dish.description || ""))}</p><div class="dish-footer"><strong class="dish-price">${esc(money(dish.price))}</strong><div class="dish-actions">${customerMode ? `<button class="button-add-cart" type="button" data-action="add-to-cart" data-id="${esc(dish.id)}" aria-label="${t("menu.addToCart")}" ${dish.available ? "" : "disabled"}>+</button>` : canManageCatalog ? `<button class="icon-small" type="button" data-action="edit-dish" data-id="${esc(dish.id)}" aria-label="${t("common.edit")}">${icon("edit")}</button><button class="icon-small" type="button" data-action="toggle-dish" data-id="${esc(dish.id)}" aria-label="${dish.available ? t("common.unavailable") : t("common.available")}">${dish.available ? "Ⅱ" : "▶"}</button><button class="icon-small" type="button" data-action="delete-dish" data-id="${esc(dish.id)}" aria-label="${t("common.delete")}">${icon("trash")}</button>` : ""}</div></div></div></article>`).join("");
  const toolbar = `<div class="catalog-toolbar"><div class="category-tabs">${categoryButtons}</div><label class="catalog-search">${icon("search")}<input id="catalogSearch" type="search" value="${esc(state.search)}" placeholder="${t("common.searchMenu")}" /></label></div>`;
  if (!customerMode) return `${headingMarkup}${canManageCatalog ? "" : `<p class="catalog-readonly">${t("menu.centralManaged")}</p>`}${toolbar}<div class="dish-grid">${cards || `<div class="empty-state">${t("common.noItems")}</div>`}</div>`;
  return `${headingMarkup}<div class="customer-layout"><section>${toolbar}<div class="dish-grid">${cards || `<div class="empty-state">${t("common.noItems")}</div>`}</div></section>${renderCart(dishes)}</div>`;
}

function renderCart(dishes) {
  const rows = [...state.cart.entries()].map(([id, quantity]) => ({ dish: dishes.find((item) => item.id === id), quantity })).filter((row) => row.dish);
  const total = rows.reduce((sum, row) => sum + Number(row.dish.price) * row.quantity, 0);
  const items = rows.length ? rows.map(({ dish, quantity }) => `<div class="cart-item"><span><strong>${esc(localContent("dish", dish.name))}</strong><small>${esc(money(dish.price))}</small></span><span class="cart-item-actions"><button class="quantity-button" data-action="quantity" data-id="${esc(dish.id)}" data-delta="-1" aria-label="−">−</button>${quantity}<button class="quantity-button" data-action="quantity" data-id="${esc(dish.id)}" data-delta="1" aria-label="+" ${quantity >= 50 ? "disabled" : ""}>+</button></span></div>`).join("") : `<div class="cart-empty">🍡<br />${t("orders.cartEmpty")}</div>`;
  return `<aside class="cart-card"><div class="cart-head"><h2>${t("orders.cart")}</h2><span class="cart-badge">${rows.reduce((sum, row) => sum + row.quantity, 0)}</span></div><div class="cart-items">${items}</div><div class="cart-total"><span>${t("orders.subtotal")}</span><strong>${esc(money(total))}</strong></div><small class="currency-note">${t("currency.notice")}</small><button class="button button-primary button-wide" type="button" data-action="checkout" ${rows.length ? "" : "disabled"}>${icon("cart")} ${t("orders.checkout")}</button></aside>`;
}

function renderOrders(customerMode) {
  const orders = state.pageData || [];
  const query = state.search.trim().toLocaleLowerCase(window.HanaI18n.getLocale());
  const visibleOrders = query ? orders.filter((order) => `${order.id} ${order.customerName || ""} ${(order.items || []).map((item) => `${item.name} ${localContent("dish", item.name)}`).join(" ")} ${statusText(order.status)}`.toLocaleLowerCase(window.HanaI18n.getLocale()).includes(query)) : orders;
  const title = customerMode ? "orders.myTitle" : "orders.title";
  const subtitle = customerMode ? "orders.mySubtitle" : "orders.subtitle";
  const head = heading("orders.kicker", t(title), subtitle, customerMode ? `<button class="button button-primary" data-action="navigate" data-view="browse">${t("orders.checkout")}</button>` : `<button class="button button-secondary" data-action="export-orders">${icon("download")} ${t("common.export")}</button>`);
  const cards = visibleOrders.map((order) => `<article class="order-card"><div class="order-main"><div class="order-title"><strong>${esc(order.id)}</strong><span>${esc(dateTime(order.createdAt, { dateStyle: "medium" }))}</span></div><div class="order-meta"><span>${esc(order.customerName || "")}</span><span>${esc((order.items || []).map((item) => `${localContent("dish", item.name)} × ${item.quantity}`).join(", "))}</span></div></div><strong class="order-total">${esc(money(order.total))}</strong>${customerMode ? statusPill(order.status) : `<select class="filter-select status-control" data-action="order-status" data-id="${esc(order.id)}"><option value="PROCESSING" ${statusKey(order.status) === "processing" ? "selected" : ""}>${t("common.processing")}</option><option value="DELIVERING" ${statusKey(order.status) === "delivering" ? "selected" : ""}>${t("common.delivering")}</option><option value="DELIVERED" ${statusKey(order.status) === "delivered" ? "selected" : ""}>${t("common.delivered")}</option><option value="CANCELLED" ${statusKey(order.status) === "cancelled" ? "selected" : ""}>${t("common.cancelled")}</option></select>`}</article>`).join("");
  const emptyMessage = query ? t("common.noResults") : t(customerMode ? "common.noOrders" : "common.noResults");
  return `${head}<div class="order-list">${cards || `<div class="empty-state">${emptyMessage}</div>`}</div>`;
}

function renderBookings(customerMode) {
  const bookings = state.pageData?.bookings || state.pageData || [];
  const query = state.search.trim().toLocaleLowerCase(window.HanaI18n.getLocale());
  const visibleBookings = query ? bookings.filter((booking) => `${booking.id} ${booking.customerName || state.account?.name || ""} ${localContent("branch", booking.branchName || "")} ${localContent("bookingNote", booking.note || "")} ${booking.date || ""} ${booking.time || ""} ${statusText(booking.status)}`.toLocaleLowerCase(window.HanaI18n.getLocale()).includes(query)) : bookings;
  const branches = state.branches;
  const title = customerMode ? "booking.myTitle" : "booking.manage";
  const titleMarkup = heading("booking.kicker", t(title), "booking.subtitle");
  const rows = visibleBookings.map((booking) => `<article class="booking-row"><div><strong>${esc(booking.id)} · ${esc(booking.customerName || state.account?.name || "")}</strong><small>${esc(dateTime(booking.date, { dateStyle: "medium" }))} · ${esc(booking.time || "")} · ${t("booking.guestCount", { count: booking.guests || 1 })} · ${esc(localContent("branch", booking.branchName || ""))}</small>${booking.note ? `<small>${esc(localContent("bookingNote", booking.note))}</small>` : ""}</div><span>${statusPill(booking.status)}</span>${!customerMode && statusKey(booking.status) === "pending" ? `<button class="button button-secondary" data-action="booking-confirm" data-id="${esc(booking.id)}">${t("booking.confirmAction")}</button>` : ""}</article>`).join("");
  const emptyMessage = query ? t("common.noResults") : t("common.noBookings");
  if (!customerMode) return `${titleMarkup}<section class="panel"><div class="panel-head"><div><h2>${t("booking.manage")}</h2><p>${bookings.length}</p></div></div><div class="booking-list">${rows || `<div class="empty-state">${emptyMessage}</div>`}</div></section>`;
  const branchOptions = branches.map((branch) => `<option value="${esc(branch.id)}" ${branch.id === state.branchId ? "selected" : ""}>${esc(localContent("branch", branch.name))}</option>`).join("");
  const guestOptions = Array.from({ length: 12 }, (_, index) => `<option value="${index + 1}" ${index === 1 ? "selected" : ""}>${index + 1}</option>`).join("");
  return `${titleMarkup}<div class="two-column"><section class="booking-card"><h2>${t("booking.newTitle")}</h2><p>${t("booking.subtitle")}</p><form id="bookingForm" class="booking-form-grid">
    <div class="form-field"><label for="bookingBranch">${t("common.branch")}</label><select class="filter-select" id="bookingBranch" name="branchId" required>${branchOptions}</select></div>
    <div class="form-field"><label for="bookingDate">${t("booking.date")}</label><input id="bookingDate" name="date" type="date" min="${localDateKey()}" required /></div>
    <div class="form-field"><label for="bookingTime">${t("booking.time")}</label><input id="bookingTime" name="time" type="time" required /></div>
    <div class="form-field"><label for="bookingGuests">${t("booking.guests")}</label><select class="filter-select" id="bookingGuests" name="guests">${guestOptions}</select></div>
    <div class="form-field full"><label for="bookingNote">${t("common.note")}</label><textarea id="bookingNote" name="note" maxlength="500" placeholder="${t("booking.notePlaceholder")}"></textarea></div>
    <div class="form-field full"><button class="button button-primary" type="submit">${t("booking.submit")} ↗</button></div>
  </form></section><section class="panel"><div class="panel-head"><div><h2>${t("booking.myTitle")}</h2></div></div><div class="booking-list">${rows || `<div class="empty-state">${emptyMessage}</div>`}</div></section></div>`;
}

function renderAnalytics(payload) {
  const dishes = payload.topDishes || [];
  const periodLabel = t(payload.period === "all" ? "common.allTime" : payload.period === "month" ? "common.month" : "common.week");
  const metrics = `<div class="metric-grid">${metricCard("analytics.invoiceTotal", money(payload.invoiceTotal), periodLabel, "🪙")}${metricCard("analytics.invoiceCount", payload.invoiceCount || 0, periodLabel, "🧾")}${metricCard("analytics.averageInvoice", money(payload.averageInvoice), periodLabel, "🍡")}${metricCard("analytics.onlineOrders", payload.onlineOrderCount || 0, periodLabel, "📦")}</div>`;
  const table = dishes.length ? `<div class="data-table-wrap"><table class="data-table"><thead><tr><th>${t("menu.dishName")}</th><th>${t("menu.category")}</th><th>${t("common.quantity")}</th><th>${t("analytics.revenue")}</th></tr></thead><tbody>${dishes.map((dish) => `<tr><td><strong>${esc(localContent("dish", dish.name))}</strong></td><td>${categoryLabel(dish.category)}</td><td>${dish.quantity || 0}</td><td><strong>${esc(money(dish.revenue || 0))}</strong></td></tr>`).join("")}</tbody></table></div>` : `<div class="empty-state">${t("common.noResults")}</div>`;
  const exportAction = `<select class="date-select" data-action="period"><option value="all" ${state.period === "all" ? "selected" : ""}>${t("common.allTime")}</option><option value="week" ${state.period === "week" ? "selected" : ""}>${t("common.week")}</option><option value="month" ${state.period === "month" ? "selected" : ""}>${t("common.month")}</option></select><button class="button button-secondary" data-action="export-report">${icon("download")} ${t("common.export")}</button>`;
  return `${heading("analytics.kicker", t("analytics.title"), "analytics.subtitle", exportAction)}${metrics}<div class="analytics-grid"><section class="panel"><div class="panel-head"><div><h2>${t("dashboard.revenueChart")}</h2><p>${periodLabel}</p></div></div>${revenueChart(payload.revenueSeries || [], state.period)}</section><section class="panel"><div class="panel-head"><div><h2>${t("analytics.branchRevenue")}</h2></div></div>${(payload.branches || []).map((branch) => `<div class="booking-row"><strong>${esc(localContent("branch", branch.name))}</strong><b>${esc(money(branch.revenue))}</b></div>`).join("") || `<div class="empty-state">${t("common.noResults")}</div>`}</section></div><section class="panel table-panel"><div class="panel-head"><div><h2>${t("analytics.topItems")}</h2></div></div>${table}</section>`;
}

function openModal(title, subtitle, html, renderAgain = null) {
  state.modalRenderer = renderAgain;
  $("#modalContent").innerHTML = `<div class="modal-body"><h2 class="modal-title">${title}</h2><p class="modal-subtitle">${subtitle}</p>${html}</div>`;
  if (!$("#modal").open) $("#modal").showModal();
}

function openCommandPalette(query = "") {
  if (!state.account) return;
  const isCustomer = state.account.role === "CUSTOMER";
  const items = isCustomer ? [
    { view: "browse", label: "nav.menu", icon: "menu", group: "nav.customer" },
    { view: "my-orders", label: "nav.myOrders", icon: "orders", group: "nav.customer" },
    { view: "bookings", label: "nav.myBookings", icon: "booking", group: "nav.customer" }
  ] : [
    { view: "overview", label: "nav.overview", icon: "overview", group: "nav.operations" },
    { view: "menu", label: "nav.menu", icon: "menu", group: "nav.operations" },
    { view: "orders", label: "nav.orders", icon: "orders", group: "nav.operations" },
    { view: "reservations", label: "nav.bookings", icon: "booking", group: "nav.operations" },
    { view: "analytics", label: "nav.analytics", icon: "analytics", group: "nav.insights" }
  ];
  const normalizedQuery = query.trim().toLocaleLowerCase(window.HanaI18n.getLocale());
  const matches = items.filter((item) => (t(item.label) + " " + item.view + " " + t(item.group)).toLocaleLowerCase(window.HanaI18n.getLocale()).includes(normalizedQuery));
  const results = matches.map((item) => '<button class="command-option" type="button" role="listitem" data-action="command-navigate" data-view="' + item.view + '" ' + (state.view === item.view ? 'aria-current="page"' : "") + '>' + icon(item.icon) + '<span class="command-option-copy"><strong>' + t(item.label) + '</strong><small>' + t(item.group) + '</small></span><kbd>↵</kbd></button>').join("");
  const createDish = !isCustomer && state.account.role === "MANAGER" && !state.account.branchId && (!normalizedQuery || (t("quick.createDish") + " menu " + t("nav.menu")).toLocaleLowerCase(window.HanaI18n.getLocale()).includes(normalizedQuery));
  const createOption = createDish ? '<button class="command-option" type="button" role="listitem" data-action="command-add-dish">' + icon("plus") + '<span class="command-option-copy"><strong>' + t("quick.createDish") + '</strong><small>' + t("nav.operations") + '</small></span><kbd>↵</kbd></button>' : "";
  const content = '<label class="command-search"><span aria-hidden="true">⌕</span><input id="commandQuery" name="quickQuery" type="search" value="' + esc(query) + '" placeholder="' + t("quick.search") + '" autocomplete="off" aria-label="' + t("quick.search") + '" /></label><div class="command-results" role="list" aria-live="polite" aria-label="' + t("quick.title") + '">' + results + createOption + (!results && !createOption ? '<p class="command-empty">' + t("quick.noResults") + '</p>' : "") + '</div><p class="command-hint"><kbd>↑</kbd><kbd>↓</kbd> ' + t("quick.keys") + '</p>';
  openModal(t("quick.title"), t("quick.subtitle"), content, () => openCommandPalette($("#commandQuery")?.value || ""));
  const input = $("#commandQuery");
  input?.focus();
  input?.setSelectionRange(input.value.length, input.value.length);
}

function refreshOpenModal() {
  const dialog = $("#modal");
  if (!dialog?.open || !state.modalRenderer) return;
  const values = [...dialog.querySelectorAll("input[name], select[name], textarea[name]")].map((field) => ({
    name: field.name,
    value: field.value,
    checked: field.type === "checkbox" || field.type === "radio" ? field.checked : undefined
  }));
  state.modalRenderer();
  for (const saved of values) {
    const field = [...dialog.querySelectorAll("input[name], select[name], textarea[name]")].find((item) => item.name === saved.name);
    if (!field) continue;
    if (saved.checked !== undefined) field.checked = saved.checked;
    else field.value = saved.value;
  }
}

function openRegister() {
  openModal(t("modal.register"), t("auth.registrationSubtitle"), `<form id="registerForm" class="modal-form"><div class="form-field"><label for="registerName">${t("auth.fullName")}</label><input id="registerName" name="name" autocomplete="name" maxlength="100" required /></div><div class="form-field"><label for="registerEmail">${t("auth.email")}</label><input id="registerEmail" name="email" type="email" autocomplete="email" maxlength="254" required /></div><div class="form-field"><label for="registerPhone">${t("auth.phone")}</label><input id="registerPhone" name="phone" type="tel" autocomplete="tel" maxlength="10" required /></div><div class="form-field"><label for="registerAddress">${t("auth.address")}</label><input id="registerAddress" name="address" autocomplete="street-address" maxlength="255" required /></div><div class="form-field"><label for="registerPassword">${t("auth.password")}</label><input id="registerPassword" name="password" type="password" autocomplete="new-password" minlength="10" maxlength="128" required /></div><p id="registerError" class="form-message" role="alert" hidden></p><div class="modal-actions"><button class="button button-outline" type="button" data-action="close-modal">${t("common.cancel")}</button><button class="button button-primary" type="submit">${t("auth.register")}</button></div></form>`, openRegister);
}

function openDishModal(dish = null) {
  const editing = Boolean(dish);
  const categories = ["Sushi", "Sashimi", "Món nóng", "Tráng miệng"];
  const options = categories.map((category) => `<option value="${esc(category)}" ${dish?.category === category ? "selected" : ""}>${categoryLabel(category)}</option>`).join("");
  openModal(t(editing ? "menu.editDish" : "menu.newDish"), t("menu.subtitle"), `<form id="dishForm" class="modal-form" data-id="${esc(dish?.id || "")}"><div class="form-field"><label for="dishName">${t("menu.dishName")}</label><input id="dishName" name="name" value="${esc(dish?.name || "")}" placeholder="${t("menu.dishNamePlaceholder")}" required maxlength="100" /></div><div class="booking-form-grid"><div class="form-field"><label for="dishCategory">${t("menu.category")}</label><select class="filter-select" id="dishCategory" name="category">${options}</select></div><div class="form-field"><label for="dishPrice">${t("menu.price")}</label><input id="dishPrice" name="price" type="number" min="1000" step="1000" value="${dish ? Number(dish.price) : ""}" required /></div></div><div class="form-field"><label for="dishDescription">${t("menu.description")}</label><textarea id="dishDescription" name="description" maxlength="500" placeholder="${t("menu.descriptionPlaceholder")}">${esc(dish?.description || "")}</textarea></div><div class="modal-actions"><button class="button button-outline" type="button" data-action="close-modal">${t("common.cancel")}</button><button class="button button-primary" type="submit">${t("menu.saveDish")}</button></div></form>`, () => openDishModal(dish));
}

function openCheckoutModal() {
  openModal(t("orders.checkoutTitle"), t("orders.mySubtitle"), `<form id="checkoutForm" class="modal-form"><div class="form-field"><label for="deliveryAddress">${t("orders.deliveryAddress")}</label><input id="deliveryAddress" name="address" value="${esc(state.account?.address || "")}" maxlength="255" required autocomplete="street-address" /></div><p class="small-muted">${t("orders.subtotal")}: <strong>${esc(money([...state.cart.entries()].reduce((sum, [id, q]) => sum + Number((state.pageData || []).find((dish) => dish.id === id)?.price || 0) * q, 0)))}</strong></p><small class="currency-note">${t("currency.notice")}</small><div class="modal-actions"><button class="button button-outline" type="button" data-action="close-modal">${t("common.cancel")}</button><button class="button button-primary" type="submit">${t("orders.placeOrder")}</button></div></form>`, openCheckoutModal);
}

function openAccountMenu() {
  openModal(t("modal.account"), `${esc(state.account?.name || "")} · ${roleText(state.account?.role)}`, `<div class="modal-actions"><button class="button button-outline" type="button" data-action="close-modal">${t("common.close")}</button><button class="button button-primary" type="button" data-action="logout">${icon("logout")} ${t("auth.logout")}</button></div>`, openAccountMenu);
}

async function installApp() {
  if (!state.installPrompt) return;
  const prompt = state.installPrompt;
  try {
    await prompt.prompt();
    await prompt.userChoice;
  } catch {
    // The browser may dismiss the install surface or deny it for this visit.
  } finally {
    state.installPrompt = null;
    $("#installAppButton").hidden = true;
  }
}

async function onLogin(form) {
  if (form.dataset.pending === "true") return;
  form.dataset.pending = "true";
  setAuthError("");
  const values = new FormData(form);
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const result = await api("/auth/login", { method: "POST", body: { email: values.get("email").trim(), password: values.get("password") } });
    state.account = result.account;
    state.branchId = result.account.branchId || (result.account.role === "CUSTOMER" ? state.publicBranchId : null);
    state.view = requestedViewForAccount(result.account) || defaultViewForAccount(result.account);
    setAppRoute(state.view, true);
    displayConnectionNotice("");
    $("#publicHome").hidden = true;
    $("#authScreen").hidden = true;
    $("#appShell").hidden = false;
    await fetchBranches();
    renderShell();
    await loadView({ focusHeading: true });
  } catch (error) { state.authErrorKey = apiErrorKey(error); setAuthError(t(state.authErrorKey)); }
  finally { delete form.dataset.pending; button.disabled = false; }
}

async function onRegister(form) {
  if (form.dataset.pending === "true") return;
  form.dataset.pending = "true";
  const values = new FormData(form);
  const errorNode = $("#registerError");
  errorNode.hidden = true;
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await api("/auth/register", { method: "POST", body: { name: values.get("name").trim(), email: values.get("email").trim(), phone: values.get("phone").trim(), address: values.get("address").trim(), password: values.get("password") } });
    $("#modal").close();
    showToast(t("auth.registered"));
    $("#loginEmail").value = values.get("email");
    $("#loginPassword").focus();
  } catch (error) { errorNode.textContent = explainApiError(error); errorNode.hidden = false; }
  finally { delete form.dataset.pending; button.disabled = false; }
}

async function onLogout() {
  try { await api("/auth/logout", { method: "POST", body: {} }); } catch { /* Clear local view even if session already expired. */ }
  state.account = null; state.pageData = null; state.cart.clear(); state.view = "overview"; state.search = ""; state.category = "all";
  clearAppRoute();
  $("#modal").close();
  displayConnectionNotice("");
  $("#appShell").hidden = true; $("#authScreen").hidden = true; $("#publicHome").hidden = false;
  $("#loginPassword").value = "";
  loadPublicHome();
  showToast(t("toast.loggedOut"));
}

async function saveDish(form) {
  if (form.dataset.pending === "true") return;
  form.dataset.pending = "true";
  const values = new FormData(form);
  const id = form.dataset.id;
  const body = { name: values.get("name").trim(), category: values.get("category"), price: Number(values.get("price")), description: values.get("description").trim(), branchId: state.branchId };
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    if (id) await api(`/menu/${encodeURIComponent(id)}`, { method: "PUT", body });
    else await api("/menu", { method: "POST", body });
    $("#modal").close(); showToast(t("menu.dishSaved")); await loadView();
  } catch (error) { showToast(explainApiError(error), "error"); }
  finally { delete form.dataset.pending; if (button.isConnected) button.disabled = false; }
}

async function changeOrderStatus(id, status, control) {
  if (control?.dataset.pending === "true") return;
  if (control) { control.dataset.pending = "true"; control.disabled = true; }
  try { await api(`/orders/${encodeURIComponent(id)}/status`, { method: "PATCH", body: { status } }); showToast(t("orders.statusSaved")); await loadView(); }
  catch (error) { showToast(explainApiError(error), "error"); await loadView(); }
  finally { if (control) { delete control.dataset.pending; if (control.isConnected) control.disabled = false; } }
}

async function createBooking(form) {
  if (form.dataset.pending === "true") return;
  form.dataset.pending = "true";
  const values = new FormData(form);
  const body = { branchId: values.get("branchId"), date: values.get("date"), time: values.get("time"), guests: Number(values.get("guests")), note: values.get("note").trim() };
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try { await api("/bookings", { method: "POST", body }); showToast(t("booking.created")); await loadView(); }
  catch (error) { showToast(explainApiError(error), "error"); }
  finally { delete form.dataset.pending; if (button.isConnected) button.disabled = false; }
}

async function placeOrder(form) {
  if (form.dataset.pending === "true") return;
  form.dataset.pending = "true";
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  const values = new FormData(form);
  const items = [...state.cart.entries()].map(([dishId, quantity]) => ({ dishId, quantity }));
  try {
    await api("/orders", { method: "POST", body: { branchId: state.branchId, address: values.get("address").trim(), items } });
    state.cart.clear(); $("#modal").close(); state.view = "my-orders"; showToast(t("orders.created")); await loadView();
  } catch (error) { showToast(explainApiError(error), "error"); }
  finally { delete form.dataset.pending; if (button.isConnected) button.disabled = false; }
}

async function confirmBooking(id, control) {
  if (control?.dataset.pending === "true") return;
  if (control) { control.dataset.pending = "true"; control.disabled = true; }
  try { await api(`/bookings/${encodeURIComponent(id)}/status`, { method: "PATCH", body: { status: "CONFIRMED" } }); showToast(t("toast.saved")); await loadView(); }
  catch (error) { showToast(explainApiError(error), "error"); await loadView(); }
  finally { if (control) { delete control.dataset.pending; if (control.isConnected) control.disabled = false; } }
}

function downloadCsv(rows, filename) {
  if (!rows.length) return showToast(t("common.noResults"), "error");
  const csv = rows.map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
  const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a"); link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function bindEvents() {
  syncSidebarAccessibility();
  window.addEventListener("resize", syncSidebarAccessibility);
  ["#languageSelect", "#appLanguageSelect", "#publicLanguageSelect"].forEach((selector) => $(selector).addEventListener("change", (event) => window.HanaI18n.setLocale(event.target.value)));
  ["#currencySelect", "#appCurrencySelect", "#publicCurrencySelect"].forEach((selector) => $(selector).addEventListener("change", (event) => window.HanaI18n.setCurrency(event.target.value)));
  window.addEventListener("hana-language-changed", () => {
    if (state.authErrorKey) setAuthError(t(state.authErrorKey));
    if (state.connectionNoticeKey) displayConnectionNotice(t(state.connectionNoticeKey), { retry: state.connectionNoticeRetry, key: state.connectionNoticeKey });
    refreshOpenModal();
    if (state.account) { renderShell(); renderPage(); }
    if (!$("#publicHome").hidden && (state.publicHomeLoaded || state.publicHomeLoading)) { renderPublicDishes(); renderPublicLocations(); }
  });
  window.addEventListener("hana-currency-changed", () => {
    refreshOpenModal();
    if (state.account) { renderShell(); renderPage(); }
    if (!$("#publicHome").hidden && (state.publicHomeLoaded || state.publicHomeLoading)) { renderPublicDishes(); renderPublicLocations(); }
  });
  window.addEventListener("offline", updateNetworkStatus);
  window.addEventListener("online", () => {
    updateNetworkStatus();
    if (state.account) loadView();
    else if (!$("#publicHome").hidden) loadPublicHome();
  });
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    state.installPrompt = event;
    $("#installAppButton").hidden = false;
  });
  window.addEventListener("appinstalled", () => {
    state.installPrompt = null;
    $("#installAppButton").hidden = true;
  });
  window.addEventListener("hashchange", restoreRouteFromLocation);
  window.addEventListener("popstate", restoreRouteFromLocation);
  $("#loginForm").addEventListener("submit", (event) => { event.preventDefault(); onLogin(event.currentTarget); });
  $("#togglePassword").addEventListener("click", (event) => {
    const input = $("#loginPassword"); const visible = input.type === "password";
    input.type = visible ? "text" : "password"; event.currentTarget.textContent = t(visible ? "auth.hide" : "auth.show");
    event.currentTarget.dataset.i18nAria = visible ? "auth.hide" : "auth.show";
    event.currentTarget.setAttribute("aria-label", t(event.currentTarget.dataset.i18nAria));
  });
  $("#openRegister").addEventListener("click", openRegister);
  $("#forgotPassword").addEventListener("click", (event) => { event.preventDefault(); showToast(t("auth.resetHint"), "error"); });
  $("#publicBranchSelect").addEventListener("change", (event) => { state.publicBranchId = event.target.value; loadPublicHome(); });
  $(".public-nav").addEventListener("click", (event) => { if (event.target.closest("a")) closePublicNav(); });
  $("#globalSearch").addEventListener("input", (event) => {
    state.search = event.target.value;
    if (["menu", "browse", "orders", "my-orders", "reservations", "bookings"].includes(state.view)) renderPage();
  });
  $("#branchSwitcher").addEventListener("click", openBranchPicker);
  $("#modal").addEventListener("close", () => { state.modalRenderer = null; $("#modalContent").innerHTML = ""; });
  document.addEventListener("submit", (event) => {
    if (event.target.id === "registerForm") { event.preventDefault(); onRegister(event.target); }
    if (event.target.id === "dishForm") { event.preventDefault(); saveDish(event.target); }
    if (event.target.id === "bookingForm") { event.preventDefault(); createBooking(event.target); }
    if (event.target.id === "checkoutForm") { event.preventDefault(); placeOrder(event.target); }
  });
  document.addEventListener("input", (event) => {
    if (event.target.id === "commandQuery") {
      openCommandPalette(event.target.value);
      return;
    }
    if (event.target.id === "catalogSearch") {
      state.search = event.target.value;
      $("#globalSearch").value = state.search;
      const pos = event.target.selectionStart;
      renderPage();
      const input = $("#catalogSearch"); input?.focus(); input?.setSelectionRange(pos, pos);
    }
  });
  document.addEventListener("change", (event) => {
    if (event.target.dataset.action === "order-status") changeOrderStatus(event.target.dataset.id, event.target.value, event.target);
    if (event.target.dataset.action === "period") {
      state.period = ["month", "all"].includes(event.target.value) ? event.target.value : "week";
      const route = state.view === "analytics" ? "/reports/revenue" : "/dashboard";
      api(`${route}?branchId=${encodeURIComponent(state.branchId || "")}&period=${encodeURIComponent(state.period)}`)
        .then((data) => { state.pageData = data; renderPage(); })
        .catch((error) => showToast(explainApiError(error), "error"));
    }
  });
  document.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const { action, id } = button.dataset;
    if (action === "show-login") showLoginScreen();
    else if (action === "public-register") { showLoginScreen(); openRegister(); }
    else if (action === "back-home") showPublicSite();
    else if (action === "cookie-info") openCookieInfo();
    else if (action === "dismiss-announcement") button.closest(".announcement-bar").hidden = true;
    else if (action === "toggle-public-nav") {
      const nav = $(".public-nav"); const isOpen = nav.classList.toggle("open"); button.setAttribute("aria-expanded", String(isOpen));
    }
    else if (action === "select-public-branch") { state.publicBranchId = id; $("#publicBranchSelect").value = id; await loadPublicHome(); document.querySelector("#public-menu").scrollIntoView({ behavior: "smooth" }); }
    else if (action === "retry-public-home") await loadPublicHome();
    else if (action === "navigate") { event.preventDefault(); await navigateToView(button.dataset.view); }
    else if (action === "command-navigate") { const view = button.dataset.view; $("#modal").close(); await navigateToView(view); }
    else if (action === "command-add-dish") { $("#modal").close(); openDishModal(); }
    else if (action === "retry") await loadView();
    else if (action === "reload-page") location.reload();
    else if (action === "install-app") await installApp();
    else if (action === "add-dish") openDishModal();
    else if (action === "edit-dish") { const dish = (state.pageData || []).find((item) => item.id === id); if (dish) openDishModal(dish); }
    else if (action === "toggle-dish") { const dish = (state.pageData || []).find((item) => item.id === id); if (dish) { try { await api(`/menu/${encodeURIComponent(id)}`, { method: "PATCH", body: { available: !dish.available } }); showToast(t("toast.saved")); await loadView(); } catch (error) { showToast(explainApiError(error), "error"); } } }
    else if (action === "delete-dish") { if (window.confirm(t("menu.deleteConfirm"))) { try { await api(`/menu/${encodeURIComponent(id)}`, { method: "DELETE" }); showToast(t("menu.dishDeleted")); await loadView(); } catch (error) { showToast(explainApiError(error), "error"); } } }
    else if (action === "category") { state.category = button.dataset.category; renderPage(); }
    else if (action === "add-to-cart") {
      const quantity = state.cart.get(id) || 0;
      if (quantity >= 50) return;
      if (quantity === 0 && state.cart.size >= 30) return showToast(t("orders.cartLimit"), "error");
      state.cart.set(id, quantity + 1); renderPage(); showToast(t("orders.added"));
    }
    else if (action === "quantity") { const next = (state.cart.get(id) || 0) + Number(button.dataset.delta); if (next < 1) state.cart.delete(id); else state.cart.set(id, next); renderPage(); }
    else if (action === "checkout") openCheckoutModal();
    else if (action === "booking-confirm") await confirmBooking(id, button);
    else if (action === "export-orders") {
      const rows = [[t("orders.orderId"), t("common.customer"), t("orders.placedAt"), t("orders.items"), t("common.total"), t("common.status")], ...(state.pageData || []).map((order) => [order.id, order.customerName, order.createdAt, (order.items || []).map((item) => `${localContent("dish", item.name)} × ${item.quantity}`).join(", "), money(order.total), statusText(order.status)])];
      downloadCsv(rows, `hana-orders-${localDateKey()}.csv`);
    }
    else if (action === "export-report") {
      const payload = state.pageData || {};
      const rows = [[t("common.date"), t("analytics.revenue")], ...(payload.revenueSeries || []).map((item) => [item.date, money(item.amount)])];
      downloadCsv(rows, `hana-revenue-${localDateKey()}.csv`);
      showToast(t("analytics.exported"));
    }
    else if (action === "account-menu") openAccountMenu();
    else if (action === "logout") await onLogout();
    else if (action === "close-modal") $("#modal").close();
    else if (action === "open-sidebar") openSidebar();
    else if (action === "close-sidebar") closeSidebar();
  });
  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && state.account && !$("#modal").open) {
      event.preventDefault();
      openCommandPalette();
      return;
    }
    if ($("#modal").open && $("#commandQuery")) {
      const options = $$(".command-option", $("#modal"));
      if (event.target.id === "commandQuery" && event.key === "ArrowDown" && options.length) {
        event.preventDefault();
        options[0].focus();
      } else if (event.target.id === "commandQuery" && event.key === "Enter" && options.length) {
        event.preventDefault();
        options[0].click();
      } else if (event.target.closest(".command-option") && ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) && options.length) {
        event.preventDefault();
        const current = options.indexOf(event.target.closest(".command-option"));
        const next = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1 : (current + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
        options[next].focus();
      } else if (event.target.id === "commandQuery" && event.key === "ArrowUp") {
        event.preventDefault();
      }
    }
    if (event.key === "Escape" && !$("#modal").open) closeSidebar();
    if (event.key === "Tab") trapSidebarTab(event);
  });
}

function closePublicNav() {
  const nav = $(".public-nav");
  const toggle = $(".public-menu-toggle");
  nav?.classList.remove("open");
  toggle?.setAttribute("aria-expanded", "false");
}

function openCookieInfo() {
  openModal(t("site.cookieTitle"), t("site.cookieSubtitle"), `<div class="cookie-info-card"><strong>${t("site.cookieNecessaryTitle")}</strong><p>${t("site.cookieNecessaryBody")}</p><span class="cookie-status">${t("site.cookieStatusRequired")}</span></div><div class="cookie-info-card"><strong>${t("site.cookieOptionalTitle")}</strong><p>${t("site.cookieOptionalBody")}</p><span class="cookie-status">${t("site.cookieStatusOff")}</span></div><div class="modal-actions"><button class="button button-outline" type="button" data-action="close-modal">${t("site.cookieClose")}</button></div>`, openCookieInfo);
}

async function openBranchPicker() {
  if (!state.branches.length) await fetchBranches();
  const options = state.branches.map((branch) => `<button class="booking-row" type="button" data-action="select-branch" data-id="${esc(branch.id)}"><strong>${esc(localContent("branch", branch.name))}</strong><small>${esc(branch.address || "")}</small></button>`).join("");
  openModal(t("common.branch"), t("booking.selectBranch"), `<div class="booking-list">${options || `<div class="empty-state">${t("common.noResults")}</div>`}</div>`, openBranchPicker);
}

async function selectBranch(id) {
  state.branchId = id;
  const branch = state.branches.find((item) => item.id === id);
  if (branch) state.account.branchName = branch.name;
  $("#modal").close();
  setHeader();
  await loadView();
}

function syncSidebarAccessibility() {
  const sidebar = $("#sidebar");
  if (!sidebar) return;
  const mobile = window.matchMedia("(max-width: 820px)").matches;
  if (!mobile && sidebar.classList.contains("open")) {
    sidebar.classList.remove("open");
    $("#sidebarScrim").classList.remove("visible");
  }
  const open = sidebar.classList.contains("open");
  $("#mainContent").inert = mobile && open;
  if (mobile && !open) {
    sidebar.inert = true;
    sidebar.setAttribute("aria-hidden", "true");
  } else {
    sidebar.inert = false;
    sidebar.removeAttribute("aria-hidden");
  }
  $(".menu-toggle")?.setAttribute("aria-expanded", String(mobile && open));
}

function openSidebar() {
  state.sidebarTrigger = document.activeElement;
  $("#sidebar").classList.add("open");
  $("#sidebarScrim").classList.add("visible");
  syncSidebarAccessibility();
  if (window.matchMedia("(max-width: 820px)").matches) $("#sidebar .mobile-close")?.focus();
}

function closeSidebar() {
  const wasOpen = $("#sidebar").classList.contains("open");
  $("#sidebar").classList.remove("open");
  $("#sidebarScrim").classList.remove("visible");
  syncSidebarAccessibility();
  if (wasOpen && window.matchMedia("(max-width: 820px)").matches) {
    (state.sidebarTrigger || $(".menu-toggle"))?.focus();
  }
}

function trapSidebarTab(event) {
  if ($("#modal").open || !window.matchMedia("(max-width: 820px)").matches || !$("#sidebar").classList.contains("open")) return;
  const focusable = [...$("#sidebar").querySelectorAll('a[href], button:not(:disabled), select:not(:disabled), input:not(:disabled)')]
    .filter((node) => !node.hidden && node.getClientRects().length);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && (document.activeElement === first || !$("#sidebar").contains(document.activeElement))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (document.activeElement === last || !$("#sidebar").contains(document.activeElement))) {
    event.preventDefault();
    first.focus();
  }
}

document.addEventListener("click", (event) => {
  const button = event.target.closest('[data-action="select-branch"]');
  if (button) selectBranch(button.dataset.id);
});

boot();

const CACHE_NAME = "hana-shell-v4";
const SHELL_PATHS = new Set([
  "/index.html",
  "/styles.css",
  "/app.js",
  "/public-home.js",
  "/locale-vi.js",
  "/locale-en.js",
  "/locale-ja.js",
  "/i18n.js",
  "/brand.svg",
  "/sushi-hero.svg",
  "/manifest.webmanifest",
  "/offline.html"
]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll([...SHELL_PATHS]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith("hana-shell-") && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request, { cache: "no-cache" }).catch(async () => {
        const cachedApp = await caches.match("/index.html");
        return cachedApp || await caches.match("/offline.html") || new Response("Hana is offline.", { status: 503 });
      })
    );
    return;
  }

  if (!SHELL_PATHS.has(url.pathname)) return;
  event.respondWith(
    fetch(request, { cache: "no-cache" }).then(async (response) => {
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    }).catch(async () => {
      const cached = await caches.match(request, { ignoreSearch: true });
      return cached || new Response("Hana resource unavailable offline.", { status: 503 });
    })
  );
});

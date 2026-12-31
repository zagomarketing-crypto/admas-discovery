const SHELL_CACHE = "admas-discovery-pwa-v2";
const VAULT_CACHE = "admas-discovery-vault-v2";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png"
];

function canonicalKey(url) {
  return `${url.origin}${url.pathname}`;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== VAULT_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isVaultJson = url.pathname.includes("/vault/") && url.pathname.endsWith(".json");
  const key = canonicalKey(url);

  if (isVaultJson) {
    // Online: ALWAYS bypass browser HTTP cache (no-store) so latest encrypted snapshot is read immediately.
    // Offline: match canonical pathname (ignoring ?t= cache-buster) and NEVER return index.html for JSON.
    event.respondWith(
      fetch(new Request(req.url, { method: "GET", cache: "no-store", credentials: "same-origin" }))
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(VAULT_CACHE).then((cache) => cache.put(key, clone));
          }
          return res;
        })
        .catch(() =>
          caches.open(VAULT_CACHE).then((cache) =>
            cache.match(key).then((cached) => {
              if (cached) {
                const headers = new Headers(cached.headers);
                headers.set("X-ADMAS-From-Cache", "1");
                return new Response(cached.body, {
                  status: cached.status,
                  statusText: cached.statusText,
                  headers,
                });
              }
              return new Response(JSON.stringify({ error: "offline_no_cached_vault" }), {
                status: 503,
                headers: { "Content-Type": "application/json" },
              });
            })
          )
        )
    );
    return;
  }

  // App shell: network-first (revalidating with server), falling back to canonical cached shell when offline
  event.respondWith(
    fetch(new Request(req.url, { method: "GET", cache: "no-cache", credentials: "same-origin" }))
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(key, clone));
        }
        return res;
      })
      .catch(() =>
        caches.open(SHELL_CACHE).then((cache) =>
          cache.match(key).then((cached) => cached || cache.match("./index.html"))
        )
      )
  );
});

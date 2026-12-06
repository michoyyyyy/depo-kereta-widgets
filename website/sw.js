const CACHE_PREFIX = "depo-kereta-";
const CACHE_NAME = "depo-kereta-offline-v54";
const ASSETS = ["./", "./index.html", "./manifest.json", "./notifications.html", "./status.html", "./monitoring.html", "./icon-192.svg", "./icon-512.svg", "./badge.svg", "./push-client.js"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Never store API responses in the PWA cache. This avoids stale admin data,
  // cached error responses, and accidental persistence of authenticated responses.
  const apiPath = new URL("api/", self.registration.scope).pathname;
  if (url.pathname.startsWith(apiPath)) {
    event.respondWith(fetch(event.request));
    return;
  }

  const isNavigation = event.request.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith("index.html");
  const isLiveData = url.pathname.endsWith("live-data.json");

  if (isNavigation || isLiveData) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.open(CACHE_NAME).then((cache) =>
          cache.match(event.request).then((cached) => cached || cache.match("./index.html"))
        ))
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) => cache.match(event.request).then((cached) => {
      const fetched = fetch(event.request)
        .then((response) => {
          if (response && response.status === 200 && response.type === "basic") {
            const copy = response.clone();
            cache.put(event.request, copy);
          }
          return response;
        })
        .catch(() => cached);
      return cached || fetched;
    }))
  );
});


self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (_) { payload = { body: event.data ? event.data.text() : "Ada informasi baru dari Depo Kereta." }; }
  const title = String(payload.title || "Depo Kereta").slice(0, 80);
  const body = String(payload.body || "Ada informasi baru.").slice(0, 220);
  let target = "/";
  try {
    const parsed = new URL(String(payload.url || "/"), self.location.origin);
    if (parsed.origin === self.location.origin) target = parsed.pathname + parsed.search + parsed.hash;
  } catch (_) {}
  const options = {
    body,
    icon: "./icon-192.svg",
    badge: "./badge.svg",
    tag: String(payload.tag || "depo-kereta-notification").slice(0, 64),
    renotify: false,
    timestamp: Number(payload.timestamp) || Date.now(),
    data: { url: target }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let target = new URL("./", self.registration.scope).href;
  try {
    const candidate = new URL(String(event.notification.data && event.notification.data.url || "/"), self.location.origin);
    if (candidate.origin === self.location.origin) target = candidate.href;
  } catch (_) {}
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
    for (const client of clients) {
      if (client.url.startsWith(self.location.origin) && "focus" in client) {
        if ("navigate" in client && client.url !== target) client.navigate(target);
        return client.focus();
      }
    }
    return self.clients.openWindow ? self.clients.openWindow(target) : undefined;
  }));
});

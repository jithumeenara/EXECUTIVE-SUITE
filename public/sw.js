// Executive Suite service worker. It caches ONE static page (/offline.html) and nothing else:
// no app pages, no data, no API responses. When a page cannot be loaded because the device is
// offline, that page is shown; it reads today's saved copy from this device (src/lib/offline-day.ts).
// It also shows phone alerts (web push, Settings → Alerts): a title and a link into the app only.
const CACHE = "es-offline-v3";
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(OFFLINE_URL, { cache: "reload" }))));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.mode !== "navigate" || request.method !== "GET") return;
  event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL).then((r) => r || Response.error())));
});

/** Only a path inside this app is ever opened from an alert. */
const safePath = (u) => (typeof u === "string" && u.startsWith("/") && !u.startsWith("//") && !u.includes("\\") ? u : "/notifications");

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title.slice(0, 160) : "Executive Suite";
  event.waitUntil(
    self.registration.showNotification(title, {
      tag: typeof data.tag === "string" ? data.tag.slice(0, 64) : undefined,
      data: { url: safePath(data.url) },
      icon: "/icon-192.png",
      badge: "/icon-192.png",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(safePath(event.notification.data && event.notification.data.url), self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).origin === self.location.origin && "focus" in c) {
          c.navigate(url).catch(() => undefined);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});

/* Megalos Charis Inn service worker.
   Deliberately tiny: it exists so the app is installable and shows a friendly page when the
   phone has no internet. It NEVER caches app data, scripts, Supabase or /api responses, so money
   and room state can never be stale. Only page navigations are touched: network first, and the
   offline page is shown only if the network fails. */
const CACHE = "mci-offline-v1";
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add(OFFLINE_URL)).then(() => self.skipWaiting()));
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
  const req = event.request;
  // Only top-level page loads. Everything else (data, scripts, other origins) goes straight to the network.
  if (req.mode !== "navigate" || req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api")) return;
  event.respondWith(
    fetch(req).catch(() => caches.open(CACHE).then((c) => c.match(OFFLINE_URL))),
  );
});

// Keeps the app opening without a connection. Fresh files win when the network
// answers quickly; calls to other servers (your Supabase) are never touched.
const CACHE = "vinco-app-v1";
const SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./icons.js",
  "./pwa_bridge.js",
  "./manifest.json",
  "./app-icon-180.png",
  "./app-icon-192.png",
  "./app-icon-512.png",
  "./textures/paper.jpg",
  "./textures/crumpled.jpg",
  "./textures/linen.jpg",
];
const SLOW_NETWORK_MS = 2500;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(answer(event, request));
});

async function answer(event, request) {
  const cache = await caches.open(CACHE);
  const stored = await cache.match(request, { ignoreSearch: true });
  const fresh = fetch(request).then((response) => {
    if (response.ok) event.waitUntil(cache.put(request, response.clone()));
    return response;
  });
  if (!stored) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  const slow = new Promise((resolve) => setTimeout(() => resolve(stored), SLOW_NETWORK_MS));
  return Promise.race([fresh.then((response) => (response.ok ? response : stored)), slow]).catch(() => stored);
}

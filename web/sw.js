// GitHub Pages projects share an origin and its CacheStorage. Only manage our own builds.
const PREFIX = "rapid-recall-";
const CACHE = PREFIX + "__BUILD__";
const ROOT = self.registration.scope;
const INDEX = new URL("index.html", ROOT).href;
const FILES = [INDEX, "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png"]
  .map(path => new URL(path, ROOT).href);

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || !req.url.startsWith(ROOT)) return;
  // Both entry points open the same app. Keep a single offline copy, including for bookmarked queries.
  const path = req.url.split(/[?#]/, 1)[0];
  if (path.endsWith("/oauth.html") || path.endsWith("/privacy.html")) return;
  const key = path === ROOT ? INDEX : path;
  const known = FILES.includes(key);
  if (!known && req.mode !== "navigate") return;

  const network = fetch(req);
  if (known && path === req.url) {
    e.waitUntil(network.then(res => {
      if (res.status !== 200 || res.redirected) return;
      const copy = res.clone();
      return caches.open(CACHE).then(cache => cache.put(key, copy));
    }).catch(() => {})); // An offline request or a full cache must not break the network response.
  }
  e.respondWith(network.catch(async err => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(known ? key : INDEX);
    if (!saved) throw err;
    return saved;
  }));
});

const CACHE = 'evm-v13';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-512.png'];

self.addEventListener('install', (event) => {
  // cache: 'reload' skips the browser's own web cache (GitHub Pages keeps pages for 10 minutes), so a new version
  // always stores fresh copies and a device cannot get stuck on the old one.
  const fresh = ASSETS.map((url) => new Request(url, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
});

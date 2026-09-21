// LifeOS service worker — network-first for the app shell, cache-first for the
// content-hashed build output, and one cache per build so old ones are deleted
// rather than kept forever.
//
// `__BUILD_ID__` is replaced at build time with the bundle's content hash
// (scripts/pwaHtml.mjs). Left unreplaced — serving public/ directly in dev —
// it is simply a constant, and everything below still works.
const BUILD_ID = '__BUILD_ID__';
const CACHE = `lifeos-${BUILD_ID}`;

/** Paths whose contents can never change, because their name contains a hash. */
const IMMUTABLE = /^\/(_expo\/static|assets)\//;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      // Every previous build's cache, including the old fixed-name 'lifeos-v1'.
      // Without this each deploy added a new hashed bundle to the same cache and
      // removed nothing: the device kept every version of the app it had ever
      // seen, and the only way out was clearing site data.
      const names = await caches.keys();
      await Promise.all(
        names.filter((n) => n.startsWith('lifeos-') && n !== CACHE).map((n) => caches.delete(n)),
      );
      await self.clients.claim();
    })(),
  ),
);

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);

      // Hashed assets: serve from the cache and skip the network entirely. The
      // name changes when the contents do, so a stale answer is not possible.
      if (IMMUTABLE.test(url.pathname)) {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }

      // Everything else — the HTML shell, the manifest, icons — has a stable
      // URL, so the network is the only way to learn it changed.
      try {
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      } catch {
        const cached = await cache.match(req);
        if (cached) return cached;
        if (req.mode === 'navigate') {
          const shell = await cache.match('/index.html');
          if (shell) return shell;
        }
        throw new Error('offline');
      }
    })(),
  );
});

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

// ── Reminders (Web Push) ─────────────────────────────────────────────────────
// The server sends `{ title, body, url, tag }`, encrypted to this browser
// (supabase/functions/send-reminders). The tag is the reminder's own id, so a
// reminder that somehow arrives twice replaces itself rather than stacking.
self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    message = { body: event.data ? event.data.text() : '' };
  }
  // With the badge on, the count for this moment — so the icon is never left
  // showing yesterday's. Best effort: a browser without badging ignores it.
  if (typeof message.badge === 'number' && self.navigator.setAppBadge) {
    const badge =
      message.badge > 0 ? self.navigator.setAppBadge(message.badge) : self.navigator.clearAppBadge();
    badge.catch(() => {});
  }
  event.waitUntil(
    self.registration.showNotification(message.title || 'LifeOS', {
      body: message.body || '',
      tag: message.tag,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: message.url || '/' },
    }),
  );
});

// A tap opens the app at what the reminder is about — a routine's reminder
// carries `/?routine=<id>`. A window already open is focused and handed the
// link (useReminderLinks), rather than reloaded; otherwise the app opens at it.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((w) => new URL(w.url).origin === target.origin);
      if (open) {
        await open.focus();
        open.postMessage({ type: 'lifeos:open', url: target.href });
        return;
      }
      await self.clients.openWindow(target.href);
    })(),
  );
});

'use strict';

// Larder service worker — exists to satisfy "Add to Home Screen" installability
// criteria and to survive a brief LAN blip, not to make the app work offline.
// Actual inventory data always needs the API; that stays a known gap (see
// README). Bump CACHE_NAME whenever the shell files below change meaningfully
// so old clients pick up the new version instead of serving stale assets.

const CACHE_NAME = 'larder-shell-v1';

const SHELL_FILES = [
  '/',
  '/index.html',
  '/style.css',
  '/app.js',
  '/i18n.js',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES)),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
    ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Never intercept the API — it must always be live data, and caching it
  // here would risk serving stale stock counts with no way to tell.
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

  // Network-first, falling back to the cached shell only when the network
  // genuinely fails. Prioritising the network over the cache means a normal
  // page load always gets the latest deploy — no "stuck on an old version
  // until you clear site data" surprise, which matters more here than
  // shaving a few milliseconds off a load on a home LAN.
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request)),
  );
});

// The export step replaces these two strings. Only app files are cached.
const cacheName = 'iln-web-BUILD_ID';
const files = 'ASSET_LIST';
const assets = new Set(files);

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(files.map((path) => new Request(path, { cache: 'reload' })));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      for (const key of await caches.keys()) {
        if (key.startsWith('iln-web-') && key !== cacheName) await caches.delete(key);
      }
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const path = url.pathname.replace(/%5B/gi, '[').replace(/%5D/gi, ']');
  const app = request.mode === 'navigate' && /^\/(?:settings\/?|editor\/[^/]+\/?)?$/.test(path);
  if (!app && !assets.has(path)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      const cached = await cache.match(app ? '/' : path);
      if (cached && !app && path !== '/privacy.html') return cached;
      try {
        const response = await fetch(request);
        if (response.status >= 500 && cached) return cached;
        return response;
      } catch (error) {
        if (cached) return cached;
        throw error;
      }
    })(),
  );
});

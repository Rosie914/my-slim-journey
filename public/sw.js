// Cache only the app shell and Vite's versioned static assets, never account/API data.
const CACHE_PREFIX = 'my-slim-journey-shell-';
const CACHE = CACHE_PREFIX + 'v80-rc1';
const SHELL = ['/', '/manifest.webmanifest', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png', '/boot-croissant.png'];
const isAsset = path => /^\/assets\/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{6,}\.(?:js|css|png|webp|svg|woff2?)$/.test(path);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('Authorization')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.search) return;
  const navigation = request.mode === 'navigate' && url.pathname === '/';
  const asset = isAsset(url.pathname);
  if (!navigation && !asset && !SHELL.includes(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (asset) { const cached = await cache.match(request); if (cached) return cached; }
    try {
      const response = await fetch(request, { cache: navigation ? 'no-cache' : 'default' });
      if (response.ok && !response.redirected && !/no-store|private/i.test(response.headers.get('Cache-Control') || '')) {
        try { await cache.put(request, response.clone()); } catch {}
      }
      return response;
    } catch {
      const cached = await cache.match(request);
      // A missing JS/CSS/image must not receive cached HTML.
      return cached || new Response(navigation ? '目前離線，請連線後重試。' : 'Offline resource unavailable', { status: 503, headers: { 'Content-Type': 'text/plain;charset=utf-8' } });
    }
  })());
});

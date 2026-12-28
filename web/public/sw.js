// Lets the app open without a connection. Footage and API answers are never stored here.
const CACHE = 'shell-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add('/')).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

async function pageFromNetwork(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) {
      const previous = await cache.match('/').then((page) => page?.text());
      const html = await response.clone().text();
      // A new release has new asset names, so the old ones are no longer needed.
      if (previous !== html) await Promise.all((await cache.keys()).map((key) => cache.delete(key)));
      await cache.put('/', new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
    }
    return response;
  } catch (error) {
    const stored = await cache.match('/');
    if (stored) return stored;
    throw error;
  }
}

async function assetFromCache(request) {
  const cache = await caches.open(CACHE);
  const stored = await cache.match(request);
  if (stored) return stored;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { pathname, origin } = new URL(event.request.url);
  if (event.request.method !== 'GET' || origin !== self.location.origin) return;
  if (event.request.mode === 'navigate' && pathname === '/') event.respondWith(pageFromNetwork(event.request));
  else if (pathname.startsWith('/assets/')) event.respondWith(assetFromCache(event.request));
});

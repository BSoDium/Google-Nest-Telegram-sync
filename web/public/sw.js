// Lets the app open without a connection. Footage and API answers are never stored here.
const CACHE = 'shell-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add('/')).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// With Tailscale off the request usually hangs rather than fails, and the page would stay blank until it gives up.
const PAGE_TIMEOUT_MS = 3000;
// What Tailscale Serve answers when it is up but the app behind it is not.
const GATEWAY_STATUSES = [502, 503, 504];

// The timeout covers the wait for headers only: aborting later would cut a slow page off halfway.
async function fetchPage(request) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PAGE_TIMEOUT_MS);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function pageFromNetwork(request) {
  const cache = await caches.open(CACHE);
  const stored = await cache.match('/');
  if (!stored) {
    const response = await fetch(request);
    // A full storage must not keep the page from opening.
    if (response.ok) await cache.put('/', response.clone()).catch(() => {});
    return response;
  }
  try {
    const response = await fetchPage(request);
    if (GATEWAY_STATUSES.includes(response.status)) return stored;
    if (response.ok) {
      const previous = await stored.clone().text();
      const html = await response.clone().text();
      // A new release has new asset names, so the old ones are no longer needed.
      if (previous !== html) await Promise.all((await cache.keys()).map((key) => cache.delete(key)));
      await cache.put('/', new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': response.headers.get('Content-Security-Policy') ?? '' } }));
    }
    return response;
  } catch {
    return stored;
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

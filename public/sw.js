// Increment CACHE_VERSION for each deployed change to an app shell file or the content.
const CACHE_VERSION = '1.7.1-1';
const scope = self.registration.scope;
const prefix = `daymark:${scope}:`;
const cacheName = prefix + CACHE_VERSION;
const shell = [
  '', 'legacy.html', 'offline.html', 'manifest.webmanifest', 'css/app.css',
  'assets/icons/newleaf-favicon-64.png', 'assets/icons/newleaf-192.png', 'assets/icons/newleaf-512.png',
  'assets/icons/newleaf-maskable-512.png', 'assets/icons/newleaf-apple-180.png', 'assets/images/daybreak.jpg',
  'assets/images/steponeart-logo.webp', 'assets/images/steponeart-artwork.webp', 'assets/images/grain.svg',
  'assets/images/newleaf-qr.png',
  'assets/fonts/fraunces-latin-full-normal.woff2', 'assets/fonts/fraunces-latin-full-italic.woff2',
  'js/theme.js', 'js/config.js', 'js/app.js', 'js/registry.js',
  'js/core/content.js', 'js/core/dates.js', 'js/core/growth.js', 'js/core/storage.js', 'js/core/backup.js', 'js/core/ui.js',
  'js/modules/today.js', 'js/modules/prayers.js', 'js/modules/recovery.js',
  'js/modules/toolkit.js', 'js/modules/settings.js', 'js/modules/meeting-spark.js',
  'js/modules/share-timer.js', 'js/modules/breathe.js', 'js/modules/journal.js', 'js/modules/milestone-card.js',
  'js/modules/step-four.js',
  'content/library.json',
];
const assetURLs = new Set(shell.map(path => new URL(path, scope).href));
const legacyURL = new URL('legacy.html', scope);
const navigationURLs = new Map([
  [new URL(scope).pathname, scope],
  [new URL('index.html', scope).pathname, scope],
  [legacyURL.pathname, legacyURL.href],
  [new URL('legacy', scope).pathname, legacyURL.href],
]);
const offlineURL = new URL('offline.html', scope).href;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...assetURLs].map(url => new Request(url, { cache: 'reload' })));
    // Retire the old start screen as soon as the move page and backup tools are available.
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
});

async function cachedNavigation(cache, url) {
  const response = await cache.match(url);
  // Pages redirects .html URLs. A navigation can't reuse a followed redirect response.
  return response?.redirected ? new Response(response.body, {
    status: response.status, statusText: response.statusText, headers: response.headers,
  }) : response;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      const entry = navigationURLs.get(new URL(request.url).pathname);
      if (entry) {
        const cached = await cachedNavigation(cache, entry);
        if (cached) return cached;
      }
      try { return await fetch(request); }
      catch {
        return (await cachedNavigation(cache, offlineURL)) ?? Response.error();
      }
    })());
    return;
  }
  if (assetURLs.has(request.url)) {
    event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(request)) || fetch(request)));
  }
});

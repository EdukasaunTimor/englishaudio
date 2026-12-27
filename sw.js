const APP_CACHE = 'edukasaun-pwa-v6';
const AUDIO_CACHE = 'edukasaun-audio-v4';

const CORE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './catalog.json',
  './manifest.json',
  './images/logo.png',
  './images/icon-192.png',
  './images/icon-512.png'
];

const AUDIO_FILE_PATTERN = /\.(m4a|mp4|mp3|ogg|wav)$/i;

// Install: pre-cache fresh core app files so the UI works offline immediately
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then((cache) =>
      cache.addAll(
        CORE_ASSETS.map((url) => new Request(url, { cache: 'no-cache' }))
      )
    )
  );
  self.skipWaiting();
});

// Activate: remove outdated app caches while preserving AUDIO_CACHE
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== APP_CACHE && key !== AUDIO_CACHE)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// Network-First helper: try network, update cache on 200 OK, fall back to cache offline
function networkFirst(request, cacheName, cacheKey = request, revalidate = false) {
  const fetchPromise = revalidate
    ? fetch(request, { cache: 'no-cache' })
    : fetch(request);

  return fetchPromise
    .then((networkResponse) => {
      // Only cache full 200 responses (skip 206 Partial Content from audio range requests)
      if (networkResponse && networkResponse.status === 200) {
        const responseClone = networkResponse.clone();
        caches.open(cacheName).then((cache) => {
          cache.put(cacheKey, responseClone);
        });
      }
      return networkResponse;
    })
    .catch(() =>
      caches.open(cacheName).then((cache) =>
        cache.match(cacheKey).then((cachedResponse) => {
          if (cachedResponse) return cachedResponse;
          if (request.mode === 'navigate') {
            return caches.match('./index.html');
          }
        })
      )
    );
}

// Fetch: apply Network-First to same-origin GET requests, routing audio to AUDIO_CACHE
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) return;

  if (AUDIO_FILE_PATTERN.test(requestUrl.pathname)) {
    event.respondWith(
      networkFirst(event.request, AUDIO_CACHE, requestUrl.href, false)
    );
    return;
  }

  event.respondWith(networkFirst(event.request, APP_CACHE, event.request, true));
});

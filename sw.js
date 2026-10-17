const CACHE = 'metropuzzle-shell-v14';
const SHELL = ['/', '/index.html', '/src/app.js', '/src/styles.css', '/src/travel-theme.css', '/src/home.css', '/src/api.js', '/src/offline.js', '/src/map.js', '/src/street-map.js', '/src/walking-route.js', '/src/locations.js', '/src/street-map.css', '/public/map-config.js', '/public/vendor/leaflet/leaflet.js', '/public/vendor/leaflet/leaflet.css', '/src/engine.js', '/src/adventure.js', '/src/catalog.js', '/src/data.js', '/src/icons.js', '/src/storage.js', '/src/community.js', '/public/favicon.svg', '/public/covers/skyline.jpg', '/public/covers/home-riverside.jpg', '/public/covers/history.jpg', '/public/covers/red.jpg', '/public/covers/local.jpg'];
self.addEventListener('install', (event) => { event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', (event) => { event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('metropuzzle-shell-') && key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('/index.html'))); return;
  }
  if (!SHELL.includes(url.pathname)) return;
  event.respondWith(fetch(event.request).then((response) => {
    if (response.ok) { const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put(event.request, copy)); }
    return response;
  }).catch(() => caches.match(event.request)));
});

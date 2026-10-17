const CACHE = 'metropuzzle-shell-v16';
const SHELL = ['/', '/index.html', '/src/app.js', '/src/identity.js', '/src/styles.css', '/src/travel-theme.css', '/src/home.css', '/src/api.js', '/src/offline.js', '/src/map.js', '/src/street-map.js', '/src/walking-route.js', '/src/locations.js', '/src/place-image.js', '/src/place-photos.js', '/src/place-image.css', '/src/street-map.css', '/public/map-config.js', '/public/vendor/leaflet/leaflet.js', '/public/vendor/leaflet/leaflet.css', '/src/engine.js', '/src/adventure.js', '/src/catalog.js', '/src/data.js', '/src/icons.js', '/src/storage.js', '/src/community.js', '/public/favicon.svg', '/public/covers/skyline.jpg', '/public/covers/home-riverside.jpg', '/public/covers/history.jpg', '/public/covers/red.jpg', '/public/covers/local.jpg'];
self.addEventListener('install', (event) => { event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', (event) => { event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('metropuzzle-shell-') && key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('/index.html'))); return;
  }
  // 地点照片按实际浏览缓存，不在启动时下载全部图片。
  const placePhoto = /^\/public\/places\/[a-z-]+\.webp$/.test(url.pathname);
  if (!SHELL.includes(url.pathname) && !placePhoto) return;
  event.respondWith(fetch(event.request).then((response) => {
    if (response.ok) { const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put(event.request, copy)); }
    return response;
  }).catch(() => caches.match(event.request)));
});

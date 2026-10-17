// 极简 Service Worker：让 H5 可安装，并让带哈希的静态资源与地图瓦片离线可用。
// 页面与 API 一律走网络，避免演示时看到过期数据。
const CACHE = 'mp-static-v1'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return
  // PMTiles 走 Range 请求，交给浏览器 HTTP 缓存处理，SW 不介入
  if (e.request.headers.has('range')) return
  if (!url.pathname.startsWith('/assets/') && !url.pathname.startsWith('/map/') && !url.pathname.startsWith('/icons/')) return
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(e.request)
      if (hit) return hit
      const res = await fetch(e.request)
      if (res.ok && res.status === 200) cache.put(e.request, res.clone())
      return res
    }),
  )
})

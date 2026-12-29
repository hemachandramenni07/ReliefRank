// Immutable release cache. Bump on every client/data change.
const version = 'rr-shell-17-' + self.registration.scope
const assets = [
  '/',
  '/index.html',
  '/app.js',
  '/earth.js',
  '/earth.css',
  '/earth-data.js',
  '/dome.js',
  '/nearby.js',
  '/near-plan.js',
  '/near-worker.js',
  '/near-store.js',
  '/landscape.js',
  '/surfaces.js',
  '/vendor/earcut.js',
  '/pmtiles.js',
  '/earth-files.json',
  '/atlas.js',
  '/world.rr',
  '/india.rr',
  '/cartography.js',
  '/packs.js',
  '/streets.css',
  '/map.js',
  '/signal.js',
  '/ui.js',
  '/desk.js',
  '/suggest.js',
  '/style.css',
  '/contacts.json',
  '/manifest.webmanifest',
  '/icon192.png',
  '/icon512.png',
  '/kochi.rr',
  '/munnar.rr',
  '/coimbatore.rr',
  ...[
    'maplibre.js',
    'maplibre.css',
    'leaflet/leaflet.js',
    'leaflet/leaflet.css',
    '0-255.pbf',
    '1024-1279.pbf',
    '1280-1535.pbf',
    '1536-1791.pbf',
    '2304-2559.pbf',
    '256-511.pbf',
    '3072-3327.pbf',
    '3328-3583.pbf',
    '512-767.pbf',
    '768-1023.pbf',
    '7680-7935.pbf',
    '7936-8191.pbf',
    '8192-8447.pbf',
    '8448-8703.pbf',
    '8704-8959.pbf',
    'qr.js',
    'icons.js',
    'scan.js',
    'vt.js',
    'pbf.js',
    'earth.jpg',

    'font.woff2',
  ].map((k) => '/vendor/' + k),
].map((k) => new URL(k.slice(1), self.registration.scope).href)
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(version)
      const res = await fetch('./earth-files.json', { cache: 'reload' })
      if (!res.ok) throw Error('Missing runtime')
      const files = Object.keys(await res.json())
      await cache.addAll(assets)
      for (let i = 0; i < files.length; i += 12) await cache.addAll(files.slice(i, i + 12))
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) {
        if (
          k.startsWith('rr-shell-') &&
          k !== version &&
          (k.endsWith(self.registration.scope) ||
            (k === 'rr-shell-07' && new URL(self.registration.scope).pathname === '/'))
        )
          await caches.delete(k)
      }
      await clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || !u.href.startsWith(self.registration.scope)) return
  const name = u.href.slice(self.registration.scope.length)
  if (
    !assets.includes(u.href) &&
    !name.startsWith('cesium/') &&
    !name.startsWith('cover/') &&
    !name.startsWith('rr-detail/')
  )
    return
  e.respondWith(
    (async () => {
      const cache = await caches.open(version)
      const hit = await cache.match(u.href, { ignoreSearch: true })
      if (!hit) return fetch(e.request)
      const range = /^bytes=(\d+)-(\d*)$/.exec(e.request.headers.get('Range') || '')
      if (!range) return hit
      const blob = await hit.blob(),
        start = +range[1],
        end = Math.min(blob.size - 1, range[2] ? +range[2] : blob.size - 1)
      if (start > end) return new Response(null, { status: 416 })
      return new Response(blob.slice(start, end + 1), {
        status: 206,
        headers: {
          'Content-Range': 'bytes ' + start + '-' + end + '/' + blob.size,
          'Content-Length': String(end + 1 - start),
          'Accept-Ranges': 'bytes',
        },
      })
    })(),
  )
})

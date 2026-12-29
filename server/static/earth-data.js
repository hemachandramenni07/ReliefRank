import { PMTiles } from './pmtiles.js'
import { VectorTile } from './vendor/vt.js'
import Pbf from './vendor/pbf.js'
import { localTile } from './packs.js'
import { nearbyTile } from './nearby.js'
import { tiles, art } from './atlas.js'

const url = (path) => new URL(path, import.meta.url).href
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const empty = () => art(256).canvas
// Promise coalescing and LRU eviction. Installed files are immutable.
class LRU extends Map {
  getOr(key, make, limit) {
    const value =
      this.get(key) ||
      make().catch((e) => {
        this.delete(key)
        throw e
      })
    this.delete(key)
    this.set(key, value)
    while (this.size > limit) this.delete(this.keys().next().value)
    return value
  }
}
import { createLandscape } from './landscape.js'
export async function resources(C, options) {
  const index = await (await fetch('./rr-detail/index.json')).json()
  const blocks = new LRU(),
    elevation = new LRU(),
    vectors = new LRU(),
    life = new AbortController()
  let budget = 96
  const archive = options.layers.find((x) => x.kind === 'vector')
  const world = index.overview ? new PMTiles(url('rr-detail/overview.pmtiles')) : null
  const extra = archive ? new PMTiles(url('earth-data/' + archive.id + '/map.pmtiles')) : null
  const stats = { hits: 0, requests: 0, pending: 0, ms: 100, errors: 0, world: 0 }
  const landscape = await createLandscape(life.signal)
  function local(k, z, x, y) {
    return localTile(k === 'height' ? 'dem' : z === 14 ? 'detail' : 'area', z, x, y)
  }
  const key = (k, z, x, y) =>
    [k, z, x, y].join('/') + { height: '.png', roads: '.pbf', marble: '.jpg' }[k]
  const has = (k, z, x, y) => !!(index[key(k, z, x, y)] || (k !== 'marble' && local(k, z, x, y)))
  async function read(k, z, x, y) {
    const dynamic =
      k !== 'marble' &&
      nearbyTile([k === 'height' ? 'dem' : z === 14 ? 'detail' : 'area', z, x, y].join('/'))
    if (dynamic) return local(k, z, x, y)
    const entry = index[key(k, z, x, y)]
    if (!entry) return local(k, z, x, y)
    const [part, off, len] = entry
    if (blocks.has(part)) stats.hits++
    const data = await blocks.getOr(
      part,
      async () => {
        const start = performance.now()
        stats.requests++
        stats.pending++
        try {
          const response = await fetch('./rr-detail/' + part + '.bin', { signal: life.signal })
          if (!response.ok) throw Error('Area unavailable')
          const bytes = await response.arrayBuffer()
          stats.ms = 0.8 * stats.ms + 0.2 * (performance.now() - start)
          return bytes
        } finally {
          stats.pending--
        }
      },
      Math.max(3, Math.floor(budget / 12)),
    )
    return new Uint8Array(data, off, len)
  }
  const geo = new C.GeographicTilingScheme()
  function provider(scheme, level, fn, credit) {
    const p = new C.UrlTemplateImageryProvider({
      url: url('rr-detail/{z}/{x}/{y}'),
      tilingScheme: scheme,
      maximumLevel: level,
      credit,
    })
    p.requestImage = (x, y, z) =>
      fn(x, y, z).catch(() => {
        stats.errors++
        return empty()
      })
    return p
  }
  function satellite() {
    if (!index['marble/0/0/0.jpg']) return
    return provider(
      geo,
      5,
      async (x, y, z) => {
        const part = await read('marble', z, x, y)
        return createImageBitmap(new Blob([part], { type: 'image/jpeg' }), { imageOrientation: 'flipY' })
      },
      'NASA Earth Observatory / Reto Stöckli',
    )
  }
  function dem(z, x, y) {
    return elevation.getOr(
      [z, x, y].join('/'),
      async () => {
        const bytes = await read('height', z, x, y)
        const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), {
          colorSpaceConversion: 'none',
        })
        const ctx = art(256)
        ctx.drawImage(image, 0, 0, 256, 256)
        image.close()
        const a = ctx.getImageData(0, 0, 256, 256).data,
          out = new Float32Array(65536)
        for (let i = 0; i < out.length; i++)
          out[i] = a[i * 4] * 256 + a[i * 4 + 1] + a[i * 4 + 2] / 256 - 32768
        return out
      },
      Math.max(10, budget / 3),
    )
  }
  // Sample the same geographic vertices on both sides of tile seams. Fade a
  // regional height grid into its parent over the last 12% of a boundary tile.
  function samples(lat, lon, max) {
    const [mx, my] = tiles({ lat: clamp(lat, -85.05112, 85.05112), lon }, 0),
      result = []
    for (const z of [10, 7, 3, 2, 1, 0]) {
      if (z > max) continue
      const n = 2 ** z,
        u = (mx * n + n) % n,
        v = clamp(my * n, 0, n - 1e-7),
        x = Math.floor(u),
        y = Math.floor(v)
      if (!has('height', z, x, y)) continue
      const a = u - x,
        b = v - y
      const edge =
        z <= 3
          ? 1
          : clamp(
              8 *
                Math.min(
                  has('height', z, x - 1, y) ? 1 : a,
                  has('height', z, x + 1, y) ? 1 : 1 - a,
                  has('height', z, x, y - 1) ? 1 : b,
                  has('height', z, x, y + 1) ? 1 : 1 - b,
                ),
              0,
              1,
            )
      result.push({ z, x, y, a, b, edge, key: z + '/' + x + '/' + y })
      if (edge === 1) break
    }
    return result
  }
  async function grid(points, depth) {
    const needed = new Map()
    for (const group of points)
      for (const s of group)
        if (!needed.has(s.key))
          needed.set(
            s.key,
            dem(s.z, s.x, s.y).catch(() => null),
          )
    const images = new Map(await Promise.all([...needed].map(async ([k, v]) => [k, await v])))
    return Float32Array.from(points, (group) => {
      let h = 0
      for (let i = group.length - 1; i >= 0; i--) {
        const s = group[i],
          img = images.get(s.key)
        if (!img) continue
        const x = s.a * 255,
          y = s.b * 255,
          j = Math.min(254, Math.floor(x)),
          k = Math.min(254, Math.floor(y))
        const line = (r) => img[r * 256 + j] * (1 - x + j) + img[r * 256 + j + 1] * (x - j)
        h += (line(k) * (1 - y + k) + line(k + 1) * (y - k) - h) * s.edge
      }
      return depth ? h : Math.max(0, h)
    })
  }
  async function height(p) {
    return (await grid([samples(p.lat, p.lon, 10)], false))[0]
  }
  function terrain(depth = false) {
    const size = 33
    const p = new C.CustomHeightmapTerrainProvider({
      width: size,
      height: size,
      tilingScheme: geo,
      credit: 'Mapzen Terrain Tiles / USGS / NOAA',
      callback: async (x, y, z) => {
        const step = 180 / 2 ** z,
          pts = []
        for (let j = 0; j < size; j++)
          for (let i = 0; i < size; i++)
            pts.push(samples(90 - (y + j / (size - 1)) * step, (x + i / (size - 1)) * step - 180, z + 1))
        return grid(pts, depth)
      },
    })
    p.getTileDataAvailable = (_x, _y, z) => z <= 15
    return p
  }
  function vector(z, x, y) {
    return vectors.getOr(
      [z, x, y].join('/'),
      async () => {
        let bytes = await read('roads', z, x, y)
        if (!bytes && extra) {
          try {
            bytes = (await extra.getZxy(z, x, y, life.signal))?.data
          } catch {
            stats.errors++
          }
        }
        if (!bytes && world && z <= 5) {
          bytes = (await world.getZxy(z, x, y, life.signal))?.data
          if (bytes) stats.world++
        }
        return bytes ? new VectorTile(new Pbf(new Uint8Array(bytes))).layers : null
      },
      Math.max(12, Math.floor(budget / 2)),
    )
  }
  function drape(mode) {
    return provider(
      new C.WebMercatorTilingScheme(),
      17,
      async (x, y, z) => {
        if (mode === 'satellite' && z < 9) return empty()
        let level = z,
          layers,
          scale
        while (level >= 0) {
          scale = 2 ** (z - level)
          if (level < 6 && z > 8) break
          layers = await vector(level, Math.floor(x / scale), Math.floor(y / scale))
          if (layers || z - level >= 3) break
          level--
        }
        if (z >= 9 && mode !== 'road') return landscape.paint(x, y, z, layers, scale, mode)
        if (!layers) return empty()
        return paint(layers, x % scale, y % scale, scale, mode, z)
      },
      '© OpenStreetMap contributors · OpenFreeMap · OpenMapTiles · Protomaps · ESA WorldCover 2021',
    )
  }
  // Terrain shading from measured elevation derivatives. Edges without neighbours
  // fade into the underlying satellite imagery, never into an empty rectangle.
  function relief() {
    return provider(
      new C.WebMercatorTilingScheme(),
      10,
      async (x, y, z) => {
        if (!has('height', z, x, y) || z < 7) return empty()
        const h = await dem(z, x, y),
          ctx = art(256),
          im = ctx.createImageData(256, 256),
          a = im.data
        const step =
          (40075016 * Math.cos(Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / 2 ** z))))) /
          256 /
          2 ** z
        const edges = [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ].map(([i, j]) => has('height', z, x + i, y + j))
        for (let i = 0; i < 65536; i++) {
          const u = i % 256,
            v = i >> 8,
            H = h[i]
          const dx = (h[i + (u === 255 ? 0 : 1)] - h[i - (u === 0 ? 0 : 1)]) / step
          const dy = (h[i + (v === 255 ? 0 : 256)] - h[i - (v === 0 ? 0 : 256)]) / step
          const light = (0.68 + 0.52 * dx + 0.52 * dy) / Math.sqrt(1 + dx * dx + dy * dy)
          const snow = clamp((H - 4550) / 1250, 0, 1),
            rock = clamp((H - 1700) / 2000, 0, 1)
          const base =
            H < 1
              ? [28, 87, 126]
              : [102 + rock * 50 + snow * 95, 136 + rock * 5 + snow * 110, 92 + rock * 38 + snow * 125]
          const shade = 0.51 + light * 0.63
          a[i * 4] = base[0] * shade
          a[i * 4 + 1] = base[1] * shade
          a[i * 4 + 2] = base[2] * shade + (1 - light) * 22
          const fade = Math.min(
            1,
            edges[0] ? 1 : u / 32,
            edges[1] ? 1 : (255 - u) / 32,
            edges[2] ? 1 : v / 32,
            edges[3] ? 1 : (255 - v) / 32,
          )
          a[i * 4 + 3] = fade * (H > 2500 ? 244 : 110)
        }
        ctx.putImageData(im, 0, 0)
        return ctx.canvas
      },
      'Mapzen / USGS · elevation shading',
    )
  }
  return {
    satellite,
    terrain,
    relief,
    height,
    landscape,
    heights: (points) =>
      grid(
        points.map((p) => samples(p.lat, p.lon, 10)),
        false,
      ),
    vector,
    drape,
    stats,
    has,
    archive,
    count: () => [blocks.size, elevation.size, vectors.size],
    limit: (mb) => {
      budget = mb
    },
    refresh() {
      vectors.clear()
      elevation.clear()
      landscape.refresh()
    },
    dispose() {
      life.abort()
      landscape.dispose()
      blocks.clear()
      vectors.clear()
      elevation.clear()
    },
  }
}

function paint(layers, col, row, scale, mode, z) {
  const c = art(512),
    night = mode === 'night',
    roads = mode === 'road'
  c.scale(2, 2)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  if (roads && z >= 9) {
    c.fillStyle = 'rgba(239,233,209,.65)'
    c.fillRect(0, 0, 256, 256)
  }
  const labels = []
  for (const type of [
    'landcover',
    'landuse',
    'water',
    'waterway',
    'building',
    'buildings',
    'boundary',
    'boundaries',
    'transportation',
    'roads',
    'transportation_name',
    'place',
    'places',
  ]) {
    const layer = layers[type]
    if (!layer) continue
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i),
        p = f.properties,
        k = p.class || p.kind
      if (scale > 1) {
        const [l, t, r, b] = f.bbox(),
          w = f.extent / scale
        if (l > (col + 1) * w || t > (row + 1) * w || r < col * w || b < row * w) continue
      }
      const factor = (256 * scale) / f.extent,
        X = (a) => a * factor - col * 256,
        Y = (a) => a * factor - row * 256
      const name = p['name:en'] || p.name
      if (type === 'place' || type === 'places' || type === 'transportation_name') {
        if (
          z < 4 ||
          (type === 'transportation_name' && z < 16) ||
          !name ||
          labels.length > 50 ||
          scale > 8
        )
          continue
        const line = f.loadGeometry()[0],
          q = line?.[Math.floor(line.length / 2)]
        if (q) labels.push([name, X(q.x), Y(q.y)])
        continue
      }
      const path = new Path2D()
      for (const line of f.loadGeometry()) {
        for (let j = 0; j < line.length; j++) {
          const q = line[j]
          if (j) path.lineTo(X(q.x), Y(q.y))
          else path.moveTo(X(q.x), Y(q.y))
        }
      }
      if (type === 'roads' || type === 'transportation') {
        if (z < 6 || (z < 8 && !['highway', 'major_road', 'motorway', 'trunk', 'primary'].includes(k)))
          continue
        const main = ['motorway', 'trunk', 'primary', 'secondary', 'highway', 'major_road'].includes(k)
        c.strokeStyle = night ? '#714e29' : '#202d3588'
        c.lineWidth = main ? 3 : 1.65
        c.stroke(path)
        c.strokeStyle = main ? '#ffc765' : night ? '#ffdb8a' : '#fffaf1'
        c.lineWidth = main ? 1.85 : 0.9
        c.stroke(path)
      } else if (type.startsWith('bound') && z >= 4) {
        c.strokeStyle = '#fef6e099'
        c.lineWidth = 0.85
        c.stroke(path)
      } else if (type === 'waterway') {
        c.strokeStyle = '#6ab7ec'
        c.lineWidth = 1.4
        c.stroke(path)
      } else if (z >= 8 && f.type === 3) {
        if (k === 'ice' || k === 'glacier' || k === 'bare_rock') continue
        const green = [
          'forest',
          'wood',
          'park',
          'grass',
          'grassland',
          'scrub',
          'meadow',
          'nature_reserve',
        ].includes(k)
        c.fillStyle =
          type === 'water'
            ? '#2874a8'
            : type.startsWith('building')
              ? '#e0d8c888'
              : green
                ? '#3c894fa8'
                : roads
                  ? '#e9e3d6a8'
                  : '#d5c7a63b'
        c.fill(path, 'evenodd')
      }
    }
  }
  const used = []
  c.font = 'bold 11px Arial'
  c.textAlign = 'center'
  c.lineWidth = 3
  for (const [name, x, y] of labels) {
    const w = c.measureText(name).width / 2
    if (
      x < w ||
      x > 256 - w ||
      y < 12 ||
      y > 252 ||
      used.some(([a, b]) => Math.abs(a - x) < 85 && Math.abs(b - y) < 16)
    )
      continue
    used.push([x, y])
    c.strokeStyle = '#152438da'
    c.fillStyle = 'white'
    c.strokeText(name, x, y)
    c.fillText(name, x, y)
  }
  return c.canvas
}

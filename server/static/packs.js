import { byName, nearbyTile, restored, setCoverageCheck } from './nearby.js'
import { VectorTile } from './vendor/vt.js'
import Pbf from './vendor/pbf.js'
import { coords, tiles } from './atlas.js'

const glyphRanges = new Set([
  0, 256, 512, 768, 1024, 1280, 1536, 2304, 3072, 3328, 7680, 7936, 8192, 8448, 8704,
])
const index = new Map(),
  custom = new Map()
const footprint = Uint8Array.from([
  26, 37, 10, 9, 102, 111, 111, 116, 112, 114, 105, 110, 116, 18, 19, 24, 3, 34, 15, 9, 0, 128, 64, 26, 0,
  255, 63, 128, 64, 0, 0, 128, 64, 15, 40, 128, 32, 120, 2,
])
async function decompress(response) {
  if (!response?.ok) throw Error('Missing offline map. Reopen while connected to ReliefRank.')
  const reader = response.body.pipeThrough(new DecompressionStream('gzip')).getReader()
  const buffers = []
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > 56000000) {
      await reader.cancel()
      throw Error('Map exceeds size limit')
    }
    buffers.push(value)
  }
  return new Uint8Array(await new Blob(buffers).arrayBuffer())
}
export async function unpack(response, extra = false, regional = false) {
  const bytes = await decompress(response)
  let offset = bytes.indexOf(10)
  if (offset < 0 || offset > 30000) throw Error('Invalid map pack')
  const meta = JSON.parse(new TextDecoder().decode(bytes.subarray(0, offset++)))
  if (
    !Array.isArray(meta.tiles) ||
    meta.tiles.length > 512 ||
    (extra &&
      (!Number.isFinite(meta.lat) ||
        !Number.isFinite(meta.lon) ||
        Math.abs(meta.lat) > 84 ||
        Math.abs(meta.lon) > 179))
  )
    throw Error('Invalid region')
  const entries = new Map()
  for (const [z, x, y, n] of meta.tiles) {
    if (
      ![z, x, y, n].every(Number.isInteger) ||
      z < 5 ||
      z > 14 ||
      Math.min(x, y, n) < 0 ||
      Math.max(x, y) >= 2 ** z ||
      n > 5000000 ||
      offset + n > bytes.length
    )
      throw Error('Invalid tile')
    const key = [z === 10 && !regional ? 'dem' : z === 14 ? 'detail' : 'area', z, x, y].join('/')
    const part = bytes.subarray(offset, (offset += n))
    if (n) entries.set(key, part)
  }
  if (offset !== bytes.length) throw Error('Incomplete pack')
  return { meta, entries }
}
export function localTile(type, z, x, y) {
  const key = [type, z, x, y].join('/')
  return custom.get(key) || nearbyTile(key) || index.get(key)
}
function catalog(pack) {
  const search = [],
    seen = new Set(),
    places = []
  for (const [key, part] of pack.entries) {
    const [, z, x, y] = key.split('/').map(Number)
    if (z !== 12 && z !== 14) continue
    const layers = new VectorTile(new Pbf(part)).layers
    for (const type of z === 14 ? ['poi', 'transportation_name'] : ['place', 'water_name']) {
      const layer = layers[type]
      if (!layer) continue
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i),
          p = f.properties
        const name = p['name:en'] || p['name:latin'] || p.name
        if (typeof name !== 'string' || !name.trim()) continue
        const kind = p.class,
          facility = type === 'poi' && ['hospital', 'police', 'fire_station'].includes(kind)
        if (
          type === 'poi' &&
          !facility &&
          ![
            'pharmacy',
            'school',
            'bus',
            'railway',
            'ferry_terminal',
            'airport',
            'town_hall',
            'park',
            'place_of_worship',
            'fuel',
            'library',
          ].includes(kind)
        )
          continue
        if (
          facility &&
          kind === 'hospital' &&
          ((p.subclass && p.subclass !== 'hospital') ||
            /ayurved|dental|veterinary|homeopath|homoeopath|eye hospital/i.test(name))
        )
          continue
        const line = f.loadGeometry()[0],
          pt = line?.[Math.floor(line.length / 2)]
        if (!pt || pt.x < 0 || pt.y < 0 || pt.x >= f.extent || pt.y >= f.extent) continue
        const v = { name, kind, ...coords(x + pt.x / f.extent, y + pt.y / f.extent, z) }
        const id = kind + ':' + name + (facility ? ':' + v.lat.toFixed(3) : '')
        if (seen.has(id)) continue
        seen.add(id)
        if (facility) places.push(v)
        search.push({
          ...v,
          category:
            type === 'transportation_name' ? 'Street' : String(kind || 'Place').replaceAll('_', ' '),
          facility,
        })
      }
    }
  }
  return { meta: pack.meta, places, search, labels: [] }
}
// Already installed city packs cover these fixes without a new transfer.
setCoverageCheck((p) => {
  const [x, y] = tiles(p, 14).map(Math.floor)
  for (let i = x - 1; i <= x + 1; i++)
    for (let j = y - 1; j <= y + 1; j++) {
      if (!index.has('detail/14/' + i + '/' + j)) return false
    }
  return (
    index.has('area/12/' + (x >> 2) + '/' + (y >> 2)) && index.has('dem/10/' + (x >> 4) + '/' + (y >> 4))
  )
})
let worldTask
const saved = new Map()
export function loadCatalog(name) {
  const gps = byName(name)
  if (gps) return Promise.resolve(catalog(gps))
  if (!saved.has(name))
    saved.set(
      name,
      (async () => {
        const response =
          name === 'My area'
            ? await (await caches.open('rr-custom')).match('./area.rr')
            : await fetch('./' + name.toLowerCase() + '.rr')
        const pack = await unpack(response, name === 'My area')
        const result = catalog(pack)
        for (const [key, value] of pack.entries) (name === 'My area' ? custom : index).set(key, value)
        return result
      })().catch((e) => {
        saved.delete(name)
        throw e
      }),
    )
  return saved.get(name)
}
export async function importArea(file) {
  if (!file || file.size > 50000000) throw Error('Choose a valid .rr file below 50 MB')
  const pack = await unpack(new Response(file), true)
  if (!pack.entries.size || !pack.meta.tiles.some((t) => t[0] === 12))
    throw Error('Choose a regional map file')
  catalog(pack)
  const meta = { name: 'My area', lat: pack.meta.lat, lon: pack.meta.lon, date: Date.now() }
  const cache = await caches.open('rr-custom')
  await cache.put('./area.rr', new Response(file))
  localStorage.area = JSON.stringify(meta)
  return meta
}
export function prepare() {
  if (!worldTask)
    worldTask = Promise.all([
      fetch('./world.rr')
        .then(decompress)
        .then((b) => JSON.parse(new TextDecoder().decode(b))),
      fetch('./india.rr')
        .then((r) => unpack(r, false, true))
        .then((pack) => {
          for (const [k, v] of pack.entries) index.set(k, v)
        }),
      restored,
      ...['Kochi', 'Munnar', 'Coimbatore'].map(loadCatalog),
      localStorage.area ? loadCatalog('My area').catch(() => {}) : null,
    ]).then(([data]) => data)
  return worldTask
}
export function coverage(p, z) {
  const level = z < 5 ? 0 : Math.min(12, Math.floor(z))
  if (level === 0) return 'World overview'
  const [x, y] = tiles(p, level).map(Math.floor)
  const k = ['area', level, x, y].join('/')
  if (!custom.has(k) && !index.has(k) && !nearbyTile(k)) return 'Overview only · No local streets'
  if (z >= 14) {
    const [dx, dy] = tiles(p, 14).map(Math.floor),
      d = 'detail/14/' + dx + '/' + dy
    if (!custom.has(d) && !index.has(d) && !nearbyTile(d)) return 'Limited street detail'
  }
  return ''
}
function surface(w = 256, h = 256) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas.getContext('2d')
}
const png = (ctx) => new Promise((resolve) => ctx.canvas.toBlob((blob) => resolve(blob.arrayBuffer())))
let globeImage, flatDEM
// Reproject the local equirectangular overview once, avoiding partially painted
// quadrants when the camera crosses between street and globe zoom levels.
async function earth() {
  const im = await createImageBitmap(await (await fetch('./vendor/earth.jpg')).blob())
  const size = 2048,
    c = surface(size, size)
  const row = (j) => ((90 - coords(0, j / size, 0).lat) / 180) * im.height
  for (let j = 0; j < size; j++)
    c.drawImage(im, 0, row(j), im.width, Math.max(0.5, row(j + 1) - row(j)), 0, j, size, 1)
  im.close()
  return new Promise((resolve) =>
    c.canvas.toBlob((blob) => resolve(blob.arrayBuffer()), 'image/jpeg', 0.92),
  )
}
export function installProtocols(gl) {
  setTimeout(() => {
    globeImage ??= earth()
  }, 900)
  gl.addProtocol('rrfont', async ({ url }) => {
    const file = url.split('/').pop()
    if (!glyphRanges.has(parseInt(file))) return { data: new ArrayBuffer(0) }
    return { data: await (await fetch('./vendor/' + file)).arrayBuffer() }
  })
  gl.addProtocol('rrmap', async ({ url }) => {
    const key = url.slice('rrmap://'.length)
    const [type] = key.split('/')
    if (type === 'earth') {
      globeImage ??= earth()
      return { data: (await globeImage).slice(0) }
    }
    const raw = custom.get(key) || nearbyTile(key) || index.get(key)
    if (!raw && type === 'dem') {
      if (!flatDEM) {
        const c = surface()
        c.fillStyle = '#800000'
        c.fillRect(0, 0, 256, 256)
        flatDEM = png(c)
      }
      return { data: (await flatDEM).slice(0) }
    }
    if (!raw) return { data: new ArrayBuffer(0) }
    if (type !== 'area') return { data: raw.slice().buffer }
    const bytes = new Uint8Array(raw.length + footprint.length)
    bytes.set(raw)
    bytes.set(footprint, raw.length)
    return { data: bytes.buffer }
  })
}

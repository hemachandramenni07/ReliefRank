import { VectorTile } from './vendor/vt.js'
import Pbf from './vendor/pbf.js'

const rad = Math.PI / 180
export const tiles = ({ lat, lon }, z = 12) => [
  ((lon + 180) / 360) * 2 ** z,
  ((1 - Math.asinh(Math.tan(lat * rad)) / Math.PI) / 2) * 2 ** z,
]
export const coords = (x, y, z = 12) => ({
  lon: (x / 2 ** z) * 360 - 180,
  lat: Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / rad,
})
export function km(a, b) {
  const h =
    Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((a.lon - b.lon) * rad) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)))
}
export const packs = [
  { name: 'Kochi', lat: 9.9525, lon: 76.271 },
  { name: 'Munnar', lat: 10.087, lon: 77.061 },
  { name: 'Coimbatore', lat: 11.008, lon: 76.961 },
]
export const art = (s) => {
  const c = document.createElement('canvas')
  c.width = c.height = s
  return c.getContext('2d', { willReadFrequently: true })
}

export async function readPack(name, near) {
  let r
  if (near) {
    const tiles = [],
      blocks = []
    for (const [key, value] of near.entries) {
      const [type, z, x, y] = key.split('/')
      if (type === 'cover' || (type === 'area' && Number(z) < 11)) continue
      tiles.push([Number(z), Number(x), Number(y), value.length])
      blocks.push(value)
    }
    r = new Response(
      new Blob([JSON.stringify({ ...near.meta, tiles }) + '\n', ...blocks])
        .stream()
        .pipeThrough(new CompressionStream('gzip')),
    )
  } else
    r =
      name === 'My area'
        ? await (await caches.open('rr-custom')).match('./area.rr')
        : await fetch('./' + name.toLowerCase() + '.rr')
  if (!r?.ok) throw Error('Area unavailable. Open Maps to choose a saved region.')
  const bytes = new Uint8Array(
    await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
  )
  let i = bytes.indexOf(10)
  const meta = JSON.parse(new TextDecoder().decode(bytes.subarray(0, i++)))
  const [cx, cy] = tiles(meta),
    units = (40075 * Math.cos(meta.lat * rad)) / 4096
  const base = art(innerWidth < 700 ? 2048 : 3072),
    size = base.canvas.width,
    span = 3.8,
    px = size / span
  const ox = cx - span / 2,
    oy = cy - span / 2,
    dem = art(768),
    [dx, dy] = meta.tiles.find((t) => t[0] === 10)?.slice(1) || [0, 0]
  const places = [],
    labels = [],
    terrain = [],
    fine = []
  for (const [z, x, y, len] of meta.tiles) {
    const part = bytes.subarray(i, (i += len))
    if (!len) continue
    if (z === 10) {
      const bitmap = await createImageBitmap(new Blob([part], { type: 'image/png' }), {
        colorSpaceConversion: 'none',
      })
      dem.drawImage(bitmap, (x - dx) * 256, (y - dy) * 256)
      bitmap.close()
      continue
    }
    const layers = new VectorTile(new Pbf(part)).layers
    const scale = 2 ** (12 - z),
      sx = (x * scale - ox) * px,
      sy = (y * scale - oy) * px,
      w = px * scale
    function each(key, fn) {
      const layer = layers[key]
      if (layer) for (let j = 0; j < layer.length; j++) fn(layer.feature(j))
    }
    if (z === 14 || z === 12)
      each(z === 14 ? 'poi' : 'place', (f) => {
        const p = f.properties,
          kind = p.class,
          name = p['name:en'] || p['name:latin'] || p.name
        if (/ayurved|dental|veterinary|homeopath|homoeopath|eye hospital/i.test(name)) return
        if (
          !name ||
          !(
            z === 14
              ? ['hospital', 'fire_station', 'police']
              : ['town', 'suburb', 'village', 'city', 'neighbourhood']
          ).includes(kind)
        )
          return
        if (
          kind === 'hospital' &&
          ((p.subclass && p.subclass !== 'hospital') ||
            (!p.subclass &&
              !/hospital|medical cent|health cent|hôpital|krankenhaus|ospedale|hospitál|病院|医院/i.test(
                name,
              )))
        )
          return
        const pt = f.loadGeometry()[0][0]
        if (pt.x < 0 || pt.y < 0 || pt.x >= f.extent || pt.y >= f.extent) return
        const place = { name, kind, ...coords(x + pt.x / f.extent, y + pt.y / f.extent, z) }
        const arr = z === 14 ? places : labels
        if (!arr.some((a) => a.name === name && km(a, place) < 0.2)) arr.push(place)
      })
    if (sx > size || sy > size || sx + w < 0 || sy + w < 0) continue
    const draw = (key, style) => {
      base.save()
      base.beginPath()
      base.rect(sx - 0.5, sy - 0.5, w + 1, w + 1)
      base.clip()
      each(key, (f) => {
        const [color, stroke] = style(f.properties.class, f.properties) || []
        if (!color) return
        base.beginPath()
        for (const line of f.loadGeometry()) {
          let first = true
          for (const p of line) {
            const a = sx + (p.x / f.extent) * w,
              b = sy + (p.y / f.extent) * w
            if (first) base.moveTo(a, b)
            else base.lineTo(a, b)
            first = false
          }
        }
        if (stroke) {
          base.strokeStyle = color
          base.lineWidth = (stroke * size) / 3072
          base.stroke()
        } else {
          base.fillStyle = color
          base.fill('evenodd')
        }
      })
      base.restore()
    }
    ;(z === 14 ? fine : terrain).push({ draw, z })
  }
  base.fillStyle = '#f6f4f0'
  base.fillRect(0, 0, size, size)
  for (const { draw, z } of terrain) {
    if (z === 11) {
      draw('water', () => ['#a2daf5'])
      continue
    }
    draw('landcover', (k) => [
      { wood: '#bbe2be', grass: '#cfebcc', farmland: '#dcebc9', wetland: '#c1ded9' }[k] || '#d8ecd6',
    ])
    draw('landuse', (k) => [
      {
        residential: '#eeefed',
        industrial: '#e5e3ea',
        commercial: '#eee6d8',
        hospital: '#ffe4df',
        park: '#b4e8bc',
      }[k] || '#efede8',
    ])
    draw('water', () => ['#a2daf5'])
    draw('waterway', (k) => ['#a2daf5', k === 'river' ? 4 : 1.4])
  }
  for (const { draw } of fine) {
    draw('water', () => ['#a2daf5'])
    draw('waterway', (k) => ['#a2daf5', k === 'river' ? 3 : 1])
    draw('building', () => ['#d8d6d3'])
    draw('transportation', (k) => (['minor', 'service', 'tertiary'].includes(k) ? ['#ffffff', 0.65] : []))
  }
  for (const { draw, z } of terrain)
    if (z === 12) {
      draw(
        'transportation',
        (k) =>
          ({
            motorway: ['#ffcb62', 2.6],
            trunk: ['#f6cd72', 2.3],
            primary: ['#ffd47f', 2],
            secondary: ['#fff', 1.6],
            tertiary: ['#fff', 1],
            minor: ['#fff', 0.6],
            rail: ['#758790', 1],
          })[k],
      )
    }
  const heights = dem.getImageData(0, 0, 768, 768).data
  function height(u, v) {
    const x = Math.floor(((ox + u * span) / 4 - dx) * 256),
      y = Math.floor(((oy + v * span) / 4 - dy) * 256)
    const k = 4 * (x + y * 768)
    return (
      Math.min(
        name === 'Kochi' ? 35 : 9000,
        Math.max(0, heights[k] * 256 + heights[k + 1] + heights[k + 2] / 256 - 32768 || 0),
      ) * 0.0021
    )
  }
  function xy(p) {
    const [x, y] = tiles(p)
    return [(x - cx) * units, (y - cy) * units]
  }
  function geo(x, z) {
    return coords(cx + x / units, cy + z / units)
  }
  return { meta, xy, geo, places, labels, height, base, span: span * units, ox, oy, px, units }
}

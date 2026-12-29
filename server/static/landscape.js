import { imagery, restored } from './nearby.js'
// Local Sentinel-2 composites, shaded surfaces, and a repeatable canopy mask.
// Coordinates are XYZ. Geographic satellite strips are sampled in latitude.
import { art, coords } from './atlas.js'

export function random(seed) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const widthFor = (k) =>
  ({
    motorway: 17,
    trunk: 12,
    highway: 11,
    major_road: 10,
    primary: 9,
    secondary: 8,
    tertiary: 7,
    minor: 5,
    residential: 5,
    service: 4.7,
    path: 1.9,
    track: 3,
    pedestrian: 3.5,
    rail: 3.5,
  })[k] || 4
function noiseMap() {
  const c = art(512),
    rand = random(2026),
    tex = c.createImageData(512, 512)
  const octaves = [8, 16, 32, 64, 128, 256, 512].map((n) => [
    n,
    Float32Array.from({ length: n * n }, () => rand() - 0.5),
  ])
  for (let y = 0; y < 512; y++)
    for (let x = 0; x < 512; x++) {
      let n = 0
      for (const [size, buf] of octaves) {
        const u = (x * size) / 512,
          v = (y * size) / 512,
          i = u | 0,
          j = v | 0
        const line = (r) => buf[r * size + i] * (1 - u + i) + buf[r * size + ((i + 1) % size)] * (u - i)
        n += line(j) * (1 - v + j) + line((j + 1) % size) * (v - j)
      }
      const p = 4 * (y * 512 + x)
      tex.data[p] = 128 + n * 33
      tex.data[p + 1] = 127 + n * 32
      tex.data[p + 2] = 123 + n * 29
      tex.data[p + 3] = 255
    }
  c.putImageData(tex, 0, 0)
  return c.canvas
}
let noise
function grain(c, strength) {
  noise ??= noiseMap()
  c.save()
  c.globalAlpha = strength
  c.globalCompositeOperation = 'overlay'
  c.drawImage(noise, 0, 0, c.canvas.width, c.canvas.height)
  c.restore()
}
function pathOf(f, w, col, row, scale) {
  const path = new Path2D()
  for (const line of f.loadGeometry()) {
    for (let i = 0; i < line.length; i++) {
      const q = line[i],
        x = ((q.x * scale) / f.extent - col) * w,
        y = ((q.y * scale) / f.extent - row) * w
      if (i) path.lineTo(x, y)
      else path.moveTo(x, y)
    }
  }
  return path
}
function features(layers, names, w, col, row, scale, fn) {
  for (const name of names) {
    const l = layers?.[name]
    if (!l) continue
    for (let i = 0; i < l.length; i++) {
      const f = l.feature(i),
        p = f.properties,
        k = p.class || p.kind
      if (scale > 1) {
        const [a, b, c, d] = f.bbox(),
          unit = f.extent / scale
        if (
          a > (col + 1.03) * unit ||
          b > (row + 1.03) * unit ||
          c < (col - 0.03) * unit ||
          d < (row - 0.03) * unit
        )
          continue
      }
      fn(f, k, pathOf(f, w, col, row, scale), name)
    }
  }
}
function tileMeters(y, z) {
  return (40075016.69 * Math.cos(Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / 2 ** z))))) / 2 ** z
}
const green = [
  'park',
  'garden',
  'wood',
  'forest',
  'grass',
  'grassland',
  'orchard',
  'meadow',
  'nature_reserve',
  'scrub',
]
const clear = [
  'sand',
  'pitch',
  'stadium',
  'parking',
  'industrial',
  'farmland',
  'runway',
  'railway',
  'rock',
  'bare_rock',
  'ice',
  'glacier',
]
const roads = ['transportation', 'roads']
const water = ['water', 'waterway']
const bldg = ['building', 'buildings']

export async function createLandscape(signal) {
  await restored
  const bundled = await fetch('./cover/index.json', { signal })
    .then((r) => r.json())
    .catch(() => [])
  let sheet = [...bundled, ...imagery()]
  const images = new Map(),
    canopies = new Map()
  const sourceAt = (p) =>
    sheet.find(
      (a) =>
        a.west <= p.lon &&
        p.lon < a.west + a.width / 12000 &&
        a.north >= p.lat &&
        p.lat > a.north - a.height / 12000,
    )
  function colorMap(a, band) {
    const key = a.name + '-' + band
    if (images.has(key)) return images.get(key)
    const result = a[band]
      ? createImageBitmap(a[band])
      : fetch('./cover/' + key + '.webp', { signal })
          .then((r) => {
            if (!r.ok) throw Error('Local raster unavailable')
            return r.blob()
          })
          .then((blob) => createImageBitmap(blob))
    images.set(key, result)
    while (images.size > 9) {
      const id = images.keys().next().value,
        old = images.get(id)
      images.delete(id)
      old.then((b) => setTimeout(() => b.close(), 5000)).catch(() => {})
    }
    return result
  }
  async function raster(ctx, x, y, z, band) {
    const tl = coords(x, y, z),
      br = coords(x + 1, y + 1, z)
    const size = ctx.canvas.width
    const sheets = sheet.filter(
      (a) =>
        a.west < br.lon &&
        a.west + a.width / 12000 > tl.lon &&
        a.north > br.lat &&
        a.north - a.height / 12000 < tl.lat,
    )
    if (z < 9 || !sheets.length) return false
    for (const a of sheets) {
      const src = await colorMap(a, band)
      const sx = (tl.lon - a.west) * 12000,
        sw = (br.lon - tl.lon) * 12000
      for (let row = 0; row < size; row += 64) {
        const top = coords(x, y + row / size, z).lat,
          bottom = coords(x, y + (row + 64) / size, z).lat
        ctx.drawImage(src, sx, (a.north - top) * 12000, sw, (top - bottom) * 12000, 0, row, size, 64)
      }
    }
    // Taper the imagery into the global context at the edge of a composite.
    if (sheets.length === 1 && band === 'rgb' && !sheets[0].rgb) {
      const a = sheets[0],
        du = 12000 * (br.lon - tl.lon),
        dv = 12000 * (tl.lat - br.lat)
      const edges = [
        (tl.lon - a.west) * 12000,
        a.width - (br.lon - a.west) * 12000,
        (a.north - tl.lat) * 12000,
        a.height - (a.north - br.lat) * 12000,
      ]
      ctx.save()
      ctx.globalCompositeOperation = 'destination-in'
      for (let j = 0; j < 4; j++) {
        if (edges[j] >= 55) continue
        const offset = j % 2 ? size : 0,
          end = j % 2 ? 0 : size
        const ramp =
          j < 2
            ? ctx.createLinearGradient(offset, 0, end, 0)
            : ctx.createLinearGradient(0, offset, 0, end)
        const span = j < 2 ? du : dv
        const stops = [0, clamp(-edges[j] / span), clamp((55 - edges[j]) / span), 1]
        for (const t of stops)
          ramp.addColorStop(t, 'rgba(0,0,0,' + clamp((edges[j] + span * t) / 55) + ')')
        ctx.fillStyle = ramp
        ctx.fillRect(0, 0, size, size)
      }
      ctx.restore()
    }
    return true
  }
  async function trees(x, y, layers) {
    const key = x + '/' + y
    if (canopies.has(key)) return canopies.get(key)
    const task = (async () => {
      const mask = art(512),
        w = 512,
        span = tileMeters(y, 14)
      const actual = await raster(mask, x, y, 14, 'ndvi')
      mask.lineJoin = mask.lineCap = 'round'
      function cover(f, k, path) {
        if (green.includes(k)) {
          mask.fillStyle = ['wood', 'forest', 'orchard'].includes(k)
            ? '#e6e6e6'
            : actual
              ? '#77777740'
              : '#888888'
          mask.fill(path, 'evenodd')
        } else if (clear.includes(k)) {
          mask.fillStyle = '#000'
          mask.fill(path, 'evenodd')
        }
      }
      features(layers, ['landcover', 'landuse', 'park'], w, 0, 0, 1, cover)
      features(layers, [...water, ...bldg, ...roads, 'aeroway'], w, 0, 0, 1, (f, k, path, type) => {
        mask.strokeStyle = mask.fillStyle = '#000'
        if (f.type === 3) mask.fill(path, 'evenodd')
        mask.lineWidth =
          ((roads.includes(type) ? widthFor(k) + 8 : type === 'aeroway' ? 45 : 11) * w) / span
        mask.stroke(path)
      })
      const pixels = mask.getImageData(0, 0, w, w).data
      const rand = random(Math.imul(x, 1471637) ^ Math.imul(y, 487593))
      const points = []
      const n = clamp(Math.floor(span / 9.5), 12, 258)
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const u = (i + 0.1 + 0.8 * rand()) / n,
            v = (j + 0.1 + 0.8 * rand()) / n
          const k = (((v * w) | 0) * w + ((u * w) | 0)) * 4
          const strength = ((pixels[k] / 255) * pixels[k + 3]) / 255
          if (strength < 0.14 || rand() > 0.67 * strength ** 1.8) continue
          points.push([u, v, rand(), rand()])
        }
      return points
    })()
    canopies.set(key, task)
    while (canopies.size > 11) canopies.delete(canopies.keys().next().value)
    return task
  }
  async function paint(x, y, z, layers, scale, mode) {
    const size = 512,
      c = art(size),
      m = size / tileMeters(y, z),
      col = x % scale,
      row = y % scale
    c.lineJoin = c.lineCap = 'round'
    const actual = await raster(c, x, y, z, 'rgb')
    if (!actual && !layers) return art(2).canvas
    if (mode === 'satellite') return c.canvas
    const night = mode === 'night'
    const stroke = (path, color, width) => {
      c.strokeStyle = color
      c.lineWidth = width
      c.stroke(path)
    }
    if (!actual && layers) {
      c.fillStyle = night ? '#101b23a0' : '#766e4e45'
      c.fillRect(0, 0, size, size)
    }
    features(layers, ['landcover', 'landuse', 'park'], size, col, row, scale, (f, k, path) => {
      if (f.type !== 3 || ['glacier', 'ice', 'bare_rock'].includes(k)) return
      const forest = green.includes(k)
      c.fillStyle = forest
        ? actual
          ? '#234b2445'
          : '#37532bea'
        : actual
          ? '#c1a36f18'
          : k === 'residential'
            ? '#9987688a'
            : '#aa905534'
      c.fill(path, 'evenodd')
    })
    features(layers, water, size, col, row, scale, (f, k, path) => {
      if (f.type === 3) {
        c.fillStyle = '#305962'
        c.fill(path, 'evenodd')
        stroke(path, '#657768', 0.8)
      } else stroke(path, '#477884', Math.max(0.8, m * 2))
    })
    const routes = []
    features(layers, roads, size, col, row, scale, (f, k, path) => {
      if (f.properties.brunnel === 'tunnel') return
      const wide = widthFor(k),
        asphalt = wide >= 4
      const px = Math.max(asphalt ? 1.35 : 0.8, wide * m)
      routes.push({ path, px, wide, asphalt, k })
      stroke(path, '#3936288a', px + Math.max(1.4, m * 2.8))
      stroke(path, asphalt ? '#b1a18c' : '#c6af8a', px + Math.max(0.65, m * 1.4))
    })
    for (const { path, px, asphalt, k } of routes) {
      stroke(
        path,
        night ? '#a76f3f' : asphalt ? (k === 'service' ? '#79756e' : '#5a5958') : '#a7957a',
        px,
      )
    }
    for (const { path, px, wide } of routes) {
      if (wide >= 4.5 && px > 6) {
        // Warm concrete edging and shaded verge outside the asphalt.
        stroke(path, '#c6baa083', px)
        stroke(path, night ? '#a76f3f' : '#686561', px - 0.52 * m)
      }
      if (wide < 7 || px < 5) continue
      c.setLineDash([Math.max(2, m * 3), Math.max(3, m * 5)])
      stroke(path, '#f8edc9c0', Math.max(0.6, m * 0.18))
      c.setLineDash([])
    }
    // Cast soft plan-view shadows from the same features used by the mesh.
    features(layers, bldg, size, col, row, scale, (f, k, path) => {
      const h = estimate(f.properties),
        d = m * Math.min(h, 100)
      c.save()
      for (let i = 1; i <= 3; i++) {
        c.translate(d * 0.14, d * 0.095)
        c.fillStyle = '#131a2280'
        c.fill(path, 'evenodd')
      }
      c.restore()
      c.fillStyle = '#958a78'
      c.fill(path, 'evenodd')
    })
    grain(c, clamp((z - 9) * 0.095, 0.15, 0.77))
    if (z >= 14 && z - Math.log2(scale) === 14) {
      const pts = await trees(Math.floor(x / scale), Math.floor(y / scale), layers)
      for (const [u, v, s, r] of pts) {
        const px = (u * scale - col) * size,
          py = (v * scale - row) * size
        if (px < -25 || py < -25 || px > size + 25 || py > size + 25) continue
        const w = (2.2 + 3.6 * s) * m
        for (let i = 0; i < 4; i++) {
          const width = w * (1.65 - i * 0.18)
          c.fillStyle = '#111e231c'
          c.beginPath()
          c.ellipse(px + w * 0.61, py + w * 0.42, width, width * 0.73, 0.52, 0, 6.3)
          c.fill()
        }
        if (z <= 17) {
          const tone = 31 + 31 * r
          c.fillStyle = 'rgba(' + tone + ',' + (tone + 28) + ',' + tone * 0.6 + ',.56)'
          c.beginPath()
          c.arc(px, py, w, 0, 6.3)
          c.fill()
          c.fillStyle = '#94aa4930'
          c.beginPath()
          c.arc(px - w * 0.21, py - w * 0.17, w * 0.72, 0, 6.3)
          c.fill()
        }
      }
    }
    if (night) {
      c.globalCompositeOperation = 'source-atop'
      c.fillStyle = '#08132799'
      c.fillRect(0, 0, size, size)
    }
    return c.canvas
  }
  return {
    paint,
    trees,
    sourceAt,
    refresh() {
      sheet = [...bundled, ...imagery()]
      canopies.clear()
      for (const [key, b] of images)
        if (key.startsWith('s2-')) {
          b.then((v) => setTimeout(() => v.close(), 5000)).catch(() => {})
          images.delete(key)
        }
    },
    dispose() {
      for (const b of images.values()) b.then((v) => v.close()).catch(() => {})
      images.clear()
      canopies.clear()
    },
  }
}

export function estimate(p) {
  const explicit = Number(p.height || p['building:levels'] * 3.25)
  if (explicit > 0 && explicit < 1200) return explicit
  const h = Number(p.render_height)
  return h > 0 && h < 1200 ? h : 9
}

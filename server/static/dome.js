import { tileMesh } from './surfaces.js'
import { estimate } from './landscape.js'
import { tiles, coords, km } from './atlas.js'
import { classifyRings } from './vendor/vt.js'

export const defaults = [200, 500, 2000, 5000, 20000]
export function priorities(
  distance,
  altitude,
  speed,
  fov,
  quality,
  memory,
  previous = -1,
  bands = defaults,
) {
  const scale = Math.max(
    0.62,
    Math.min(
      24,
      Math.sqrt(Math.max(1, altitude / 600)) *
        Math.tan(fov / 2) *
        1.73 *
        Math.sqrt(Math.min(1.5, memory / 128)) *
        (0.8 + quality * 0.12) *
        (1 + Math.min(0.5, speed / 160)),
    ),
  )
  const band = bands.findIndex(
    (end, i) => distance < end * scale * (previous >= 0 && previous <= i ? 1.18 : 1),
  )
  return band < 0 ? 5 : band
}
export const longitudeDelta = (a, b) => ((a - b + 540) % 360) - 180
const yieldFrame = () => new Promise((resolve) => setTimeout(resolve, 0))
// Build one batched primitive per geographic tile. Keep the previous batch
// visible during asynchronous worker compilation and cancel obsolete plans.
export function dome(C, viewer, data) {
  const scene = viewer.scene,
    cache = new Map(),
    active = new Map(),
    next = new Map()
  let last,
    stamp = 0,
    previous,
    revision = 0,
    controller,
    disposed = false,
    enabled = true
  const stats = { band: 5, trees: 0, models: 0, tiles: 0, speed: 0, cancelled: 0 }
  function drop(key) {
    for (const set of [active, next]) {
      const batch = set.get(key)
      if (batch) scene.primitives.remove(batch.primitive)
      set.delete(key)
    }
  }
  function clear() {
    controller?.abort()
    revision++
    for (const key of [...active.keys(), ...next.keys()]) drop(key)
    cache.clear()
    previous = null
    stats.trees = stats.tiles = stats.models = 0
  }
  async function candidates(t, signal) {
    if (cache.has(t.id)) return cache.get(t.id)
    const layers = await data.vector(14, t.x, t.y)
    const layer = layers?.building || layers?.buildings
    const out = []
    for (let i = 0; i < (layer?.length || 0); i++) {
      if (i % 300 === 299) await yieldFrame()
      if (signal.aborted) return []
      const f = layer.feature(i)
      if (f.type !== 3) continue
      const h = estimate(f.properties)
      for (const polygon of classifyRings(f.loadGeometry())) {
        const ring = polygon[0]
        let x = Infinity,
          y = Infinity,
          X = -Infinity,
          Y = -Infinity
        for (const a of ring) {
          x = Math.min(x, a.x)
          y = Math.min(y, a.y)
          X = Math.max(X, a.x)
          Y = Math.max(Y, a.y)
        }
        const u = (x + X) / 2 / f.extent,
          v = (y + Y) / 2 / f.extent
        if (u < 0 || u >= 1 || v < 0 || v >= 1 || ring.length < 4 || X <= x || Y <= y) continue
        out.push({
          ...coords(t.x + u, t.y + v, 14),
          h:
            h === 5 &&
            !f.properties.height &&
            !f.properties['building:levels'] &&
            (X - x) * (Y - y) * ((2446 * Math.cos((t.p.lat * Math.PI) / 180)) / f.extent) ** 2 > 310
              ? 9 + 3 * (i % 3)
              : h,
          i: out.length,
          area: (X - x) * (Y - y),
          extent: f.extent,
          ring,
          holes: polygon.slice(1),
          box: [x, y, X, Y],
        })
      }
    }
    if (cache.size >= 12) cache.delete(cache.keys().next().value)
    cache.set(t.id, out)
    return out
  }
  async function batch(t, center, params, signal) {
    if (signal.aborted) return
    const entries = await candidates(t, signal)
    if (signal.aborted) return
    const { alt, speed, fov, quality, mb, bands } = params,
      old = active.get(t.id)
    const list = []
    for (const b of entries) {
      const d = km(center, b) * 1000,
        band = priorities(d, alt, speed, fov, quality, mb, old?.bands.get(b.i), bands)
      if (band === 5 || (band === 4 && b.h < 60) || (band === 3 && b.h < 16 && b.area < 3500)) continue
      const weight = (d / (1 + Math.min(4, b.h / 40))) * (old?.bands.has(b.i) ? 0.8 : 1)
      list.push({ b, band, weight })
    }
    const target = Math.max(22, Math.min([100, 290, 500, 750][quality], mb * 3))
    const selected = list
      .sort((a, b) => a.weight - b.weight)
      .slice(0, Math.ceil(target / (1 + t.d / 2200)))
    const signature =
      selected
        .map((a) => a.b.i + '-' + Math.min(2, a.band))
        .sort()
        .join(',') +
      ':' +
      (alt < 5000 && t.d < 3850
        ? [quality, Math.round(center.lat * 350), Math.round(center.lon * 350)].join('/')
        : '-')
    if (old?.signature === signature || next.get(t.id)?.signature === signature) return
    const result = await tileMesh(C, data, t, selected, center, params, signal)
    if (signal.aborted || disposed) return
    if (!result?.primitive) {
      drop(t.id)
      return
    }
    if (next.has(t.id)) scene.primitives.remove(next.get(t.id).primitive)
    const primitive = scene.primitives.add(result.primitive)
    next.set(t.id, {
      primitive,
      signature,
      bands: new Map(selected.map(({ b, band }) => [b.i, band])),
      count: selected.length,
      trees: result.trees,
    })
    scene.requestRender()
  }
  function swap() {
    for (const [id, value] of next) {
      if (!value.primitive.ready) continue
      if (active.has(id)) scene.primitives.remove(active.get(id).primitive)
      next.delete(id)
      active.set(id, value)
    }
    stats.models = [...active.values()].reduce((n, b) => n + b.count, 0)
    stats.trees = [...active.values()].reduce((n, b) => n + b.trees, 0)
    stats.tiles = active.size
  }
  function update(center, params) {
    if (disposed || !enabled || !center) return
    swap()
    const now = performance.now(),
      dt = Math.max(0.1, (now - stamp) / 1000)
    const speed = last ? Math.min(5000, (1000 * km(last, center)) / dt) : 0
    const lead = Math.min(1.8, 0.25 + data.stats.ms / 1000)
    const k = last && speed < 1200 ? Math.min(lead / dt, 2, 900 / Math.max(1, speed * dt)) : 0
    const ahead = {
      lat: center.lat + (center.lat - (last?.lat ?? center.lat)) * k,
      lon: ((center.lon + longitudeDelta(center.lon, last?.lon ?? center.lon) * k + 540) % 360) - 180,
    }
    stamp = now
    last = center
    stats.speed = speed
    const { alt, quality } = params
    stats.band = params.bands.findIndex((d) => alt <= d)
    if (stats.band < 0) stats.band = 5
    if (alt > 27000 || Math.abs(center.lat) > 85) {
      if (previous) clear()
      return
    }
    if (
      previous &&
      km(previous, center) < Math.max(0.065, alt / 17000) &&
      previous.band === stats.band &&
      previous.quality === quality
    )
      return
    previous = { ...center, band: stats.band, quality }
    if (controller) {
      controller.abort()
      stats.cancelled++
    }
    controller = new AbortController()
    const signal = controller.signal,
      run = ++revision
    const [u, v] = tiles(ahead, 14),
      tasks = []
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) {
        const x = (Math.floor(u) + i + 16384) % 16384,
          y = Math.floor(v) + j
        if (y < 0 || y >= 16384 || (!data.archive && !data.has('roads', 14, x, y))) continue
        const p = coords(x + 0.5, y + 0.5, 14)
        tasks.push({ x, y, d: km(ahead, p) * 1000, id: x + '/' + y, p })
      }
    const shortlist = tasks.sort((a, b) => a.d - b.d).slice(0, [3, 5, 7, 9][quality])
    for (const key of new Set([...next.keys(), ...active.keys()])) {
      if (!tasks.slice(0, shortlist.length + 2).some((t) => t.id === key)) drop(key)
    }
    // Only prefetch explicitly installed packages. Never run for Google or ion.
    const load = async () => {
      for (const t of shortlist) {
        if (run !== revision) return
        await batch(t, center, { ...params, speed }, signal)
      }
    }
    load().catch(() => {
      if (!signal.aborted) data.stats.errors++
    })
  }
  return {
    stats,
    update,
    clear,
    set(on) {
      enabled = on
      clear()
    },
    dispose() {
      disposed = true
      clear()
    },
  }
}

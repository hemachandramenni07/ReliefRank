import { coords, tiles } from './atlas.js'
export const maxBytes = 75000000
const wrap = (x, n) => ((x % n) + n) % n
export function cell(p) {
  if (
    !Number.isFinite(p?.lat) ||
    !Number.isFinite(p.lon) ||
    Math.abs(p.lat) > 85.05112 ||
    Math.abs(p.lon) > 180
  )
    return null
  const [x, y] = tiles(p, 14).map(Math.floor)
  return { x: wrap(x, 16384), y, id: wrap(x, 16384) + '-' + y }
}
export const inside = (a, p, margin = 1.5) => {
  if (!cell(p)) return false
  const [x, y] = tiles(p, 14)
  return Math.abs(wrap(x - a.x - 0.5 + 8192, 16384) - 8192) < margin && Math.abs(y - a.y - 0.5) < margin
}
export function patch(x, y) {
  const dx = x % 12,
    dy = y % 12
  return {
    name: 's2-' + x + '-' + y,
    west: Math.floor(x / 12) - 180 + (dx * 1024) / 12000,
    north: 90 - Math.floor(y / 12) - (dy * 1024) / 12000,
    width: dx === 11 ? 736 : 1024,
    height: dy === 11 ? 736 : 1024,
  }
}
// Cover the 3 × 3 street tiles and their ancestors. Sentinel sheets restart
// at each whole degree, with a shorter final row and column.
export function plan({ x, y }) {
  const list = new Map()
  function add(layer, z, x, y) {
    if (y < 0 || y >= (layer === 'cover' ? 2160 : 2 ** z)) return
    x = wrap(x, layer === 'cover' ? 4320 : 2 ** z)
    const key = [layer, z, x, y].join('/')
    list.set(key, { key, layer, z, x, y })
  }
  const blocks = (a, b) => {
    const ids = []
    for (let i = Math.floor(a); i <= Math.floor(b); i++) {
      const first = Math.max(0, Math.floor(((a - i) * 12000) / 1024))
      const last = Math.min(11, Math.floor(((b - i) * 12000) / 1024))
      for (let k = first; k <= last; k++) ids.push(i * 12 + k)
    }
    return ids
  }
  add('detail', 14, x, y)
  add('area', 12, x >> 2, y >> 2)
  add('dem', 10, x >> 4, y >> 4)
  for (let i = x - 1; i <= x + 1; i++)
    for (let j = Math.max(0, y - 1); j <= Math.min(y + 1, 16383); j++) {
      add('detail', 14, i, j)
      for (let z = 12; z >= 5; z--) add('area', z, i >> (14 - z), j >> (14 - z))
      const a = coords(i, j, 14),
        b = coords(i + 1, j + 1, 14)
      for (const u of blocks(180 + a.lon, 180 + b.lon - 1e-9))
        for (const v of blocks(90 - a.lat, 90 - b.lat - 1e-9)) add('cover', 0, u, v)
    }
  // Include elevation neighbours in the renderer's edge blending zone.
  for (let i = (x - 3) >> 4; i <= (x + 3) >> 4; i++)
    for (let j = (y - 3) >> 4; j <= (y + 3) >> 4; j++) add('dem', 10, i, j)
  return [...list.values()]
}
export function retain(items, area) {
  if (area.bytes > maxBytes) throw Error('Area exceeds storage limit')
  const result = [area]
  let size = area.bytes
  for (const item of items.filter((v) => v.id !== area.id).sort((a, b) => b.date - a.date)) {
    if (result.length < 3 && size + item.bytes <= maxBytes) {
      result.push(item)
      size += item.bytes
    }
  }
  return result
}

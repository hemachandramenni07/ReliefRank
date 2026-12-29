import { plan, patch } from './near-plan.js'
import { VectorTile } from './vendor/vt.js'
import Pbf from './vendor/pbf.js'

// Convert one ESA RGBNIR block independently. No GeoTIFF or raw infrared
// arrays are retained by the offline application.
async function decode(bytes, t) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
  const buffer = new Uint8Array(8388608)
  let count = 0
  for (;;) {
    const { value, done } = await stream.read()
    if (done) break
    if (count + value.length > buffer.length) {
      await stream.cancel()
      throw Error('Oversized raster')
    }
    buffer.set(value, count)
    count += value.length
  }
  if (count !== buffer.length) throw Error('Incomplete raster')
  const pixels = new Uint16Array(buffer.buffer)
  const a = patch(t.x, t.y)
  const canvas = new OffscreenCanvas(a.width, a.height),
    ctx = canvas.getContext('2d')
  const rgb = ctx.createImageData(a.width, a.height),
    mask = ctx.createImageData(a.width, a.height)
  const tone = (v) => 255 * Math.pow(Math.min(1, Math.max(0, v) / 3400), 0.72)
  for (let j = 0; j < a.height; j++)
    for (let i = 0; i < a.width; i++) {
      const k = (j * 1024 + i) * 4,
        m = (j * a.width + i) * 4
      if (i) for (let h = 0; h < 4; h++) pixels[k + h] += pixels[k + h - 4]
      const r = pixels[k],
        nir = pixels[k + 3]
      const ndvi = (nir - r) / (nir + r + 1)
      mask.data[m] = mask.data[m + 1] = mask.data[m + 2] = (ndvi - 0.27) * 450
      const R = tone(r - 165),
        G = tone(pixels[k + 1] - 160),
        B = tone(pixels[k + 2] - 160)
      const grey = ((R + G + B) * 0.26) / 3
      rgb.data[m] = R * 1.26 - grey
      rgb.data[m + 1] = G * 1.26 - grey + Math.max(0, Math.min(15, (ndvi - 0.25) * 30))
      rgb.data[m + 2] = B * 1.26 - grey
      mask.data[m + 3] = rgb.data[m + 3] = 255
    }
  for (const [band, image] of [
    ['rgb', rgb],
    ['ndvi', mask],
  ]) {
    ctx.putImageData(image, 0, 0)
    a[band] = await canvas.convertToBlob({ type: 'image/webp', quality: 0.86 })
  }
  return a
}
async function acquire(tile) {
  for (let i = 0; i < 3; i++) {
    try {
      return await getTile(tile)
    } catch (e) {
      if (e.message === 'No coverage' || i === 2) throw e
      await new Promise((resolve) => setTimeout(resolve, 1000 * (i + 1)))
    }
  }
}
async function getTile({ layer, z, x, y }) {
  const r = await fetch('./api/nearby-tile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ layer, z, x, y }),
    cache: 'no-store',
    signal: AbortSignal.timeout(65000),
  })
  if (!r.ok) {
    if (r.status === 403) {
      self.postMessage({ disabled: true })
      throw Error('No coverage')
    }
    if ([404, 422].includes(r.status)) throw Error('No coverage')
    throw Error('Tile unavailable')
  }
  const compressed = r.headers.get('Content-Type') === 'application/gzip'
  const blob = compressed ? await r.blob() : null
  const v = new Uint8Array(
    compressed
      ? await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      : await r.arrayBuffer(),
  )
  if (!v.length || v.byteLength > 9000000) throw Error('Invalid size')
  if (layer === 'cover') return { value: await decode(v, { x, y }) }
  if (layer === 'dem') {
    const img = await createImageBitmap(new Blob([v]))
    const valid = img.width === 256 && img.height === 256
    img.close()
    if (!valid) throw Error('Invalid elevation')
  } else {
    if (v[0] !== 26 || !Object.keys(new VectorTile(new Pbf(v)).layers).length)
      throw Error('Invalid vector tile')
  }
  return { value: v, blob }
}
self.onmessage = async ({ data: { target, existing } }) => {
  const all = plan(target)
  const queue = all
    .filter((t) => !existing.includes(t.key))
    .sort((a, b) => Number(a.layer === 'cover') - Number(b.layer === 'cover'))
  let done = all.length - queue.length,
    bytes = 0,
    missed = 0,
    requests = 0
  async function run() {
    while (queue.length) {
      const tile = queue.shift()
      try {
        if (++requests > 60 || bytes > 35000000) throw Error('Download limit reached')
        const { value, blob } = await acquire(tile)
        if (tile.layer !== 'cover') bytes += value.byteLength
        self.postMessage(
          { key: tile.key, value, blob },
          value instanceof Uint8Array ? [value.buffer] : [],
        )
      } catch {
        missed++
      }
      self.postMessage({ done: ++done, total: all.length })
    }
  }
  await Promise.all([run(), run(), run()])
  self.postMessage({ finished: true, missed })
}

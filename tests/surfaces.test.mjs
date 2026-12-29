import test from 'node:test'
import assert from 'node:assert/strict'
import * as C from 'cesium'
import { coords } from '../server/static/atlas.js'
import { estimate, random } from '../server/static/landscape.js'
import { tileMesh } from '../server/static/surfaces.js'

test('explicit heights and valid floor counts take precedence over display defaults', () => {
  assert.equal(estimate({ height: 30, render_height: 5 }), 30)
  assert.equal(estimate({ 'building:levels': 4, render_height: 5 }), 13)
  assert.equal(estimate({ render_height: -1 }), 9)
  const a = random(32),
    b = random(32)
  for (let i = 0; i < 10; i++) assert.equal(a(), b())
})

const t = { x: 11691, y: 7692, d: 0 }
const center = coords(t.x + 0.5, t.y + 0.5, 14)
const params = { quality: 2, alt: 200, mb: 100 }
const data = {
  heights: async (pts) => pts.map(() => 325),
  vector: async () => ({}),
  landscape: {
    trees: async () => [
      [0.5, 0.5, 0.1, 0.5],
      [0, 0, 0.9, 0.2],
    ],
  },
}

test('nearby canopy is deterministic, range limited, altitude limited and cancellable', async () => {
  const ctl = new AbortController()
  const draw = (alt) => tileMesh(C, data, t, [], center, { ...params, alt }, ctl.signal)
  const a = await draw(110),
    b = await draw(110)
  assert.equal(a.trees, 1)
  assert.deepEqual(
    a.primitive.geometryInstances.geometry.attributes.position.values,
    b.primitive.geometryInstances.geometry.attributes.position.values,
  )
  assert.equal((await draw(7000)).primitive, null)
  ctl.abort()
  assert.equal(await draw(120), undefined)
})

test('roof panels cover the entire footprint at different headings and do not fill courtyards', async () => {
  const loop = (a, b) =>
    [
      [a, a],
      [b, a],
      [b, b],
      [a, b],
      [a, a],
    ].map(([x, y]) => ({ x, y }))
  const extent = 4096
  const scale = (40075016.69 * Math.cos((center.lat * Math.PI) / 180)) / 16384 / extent
  const frame = C.Matrix4.inverseTransformation(
    C.Transforms.eastNorthUpToFixedFrame(C.Cartesian3.fromDegrees(center.lon, center.lat, 325)),
    new C.Matrix4(),
  )
  for (let i = 0; i < 12; i++) {
    const hole = i % 3 === 0
    const b = {
      ...center,
      h: 12,
      i,
      extent,
      box: [2028, 2028, 2068, 2068],
      ring: loop(2028, 2068),
      holes: hole ? [loop(2041, 2055).reverse()] : [],
    }
    const { primitive } = await tileMesh(
      C,
      data,
      t,
      [{ b, band: 0 }],
      center,
      { ...params, alt: 6000 },
      new AbortController().signal,
    )
    const { attributes, indices } = primitive.geometryInstances.geometry
    const pos = attributes.position.values
    assert.ok(pos.every(Number.isFinite))
    const pt = (id) =>
      C.Matrix4.multiplyByPoint(frame, C.Cartesian3.fromArray(pos, id * 3), new C.Cartesian3())
    let area = 0
    for (let j = 0; j < indices.length; j += 3) {
      if (attributes.surface.values[4 * indices[j] + 3] !== 1) continue
      const [a, b, c] = Array.from(indices.slice(j, j + 3), pt)
      if (Math.min(a.z, b.z, c.z) > 12.5) continue
      area += Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2
    }
    assert.ok(Math.abs(area / (scale * scale) - (1600 - (hole ? 196 : 0))) < 0.001)
  }
})

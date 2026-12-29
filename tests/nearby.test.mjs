import test from 'node:test'
import assert from 'node:assert/strict'
import { cell, plan, patch, inside, retain } from '../server/static/near-plan.js'

test('small geographic saves wrap across the antimeridian and clip at the polar limit', () => {
  const p = { lat: 12.97, lon: 77.59 }
  assert.equal(plan(cell(p)).length, 25)
  for (const [lat, lon] of [
    [0, 0],
    [85.05112, -180],
    [-85.05112, 179.999],
    [10.9, 76.89],
    [12.97, 77.59],
    [-33.86, 151.21],
    [19.3, -99.15],
    [0, 180],
  ]) {
    const region = cell({ lat, lon }),
      list = plan(region)
    assert.ok(inside(region, { lat, lon }))
    assert.equal(new Set(list.map((t) => t.key)).size, list.length)
    assert.ok(list.length < 60)
    for (const t of list) {
      assert.ok(t.x >= 0 && t.y >= 0)
      if (t.layer === 'cover') assert.ok(t.x < 4320 && t.y < 2160)
      else assert.ok(t.x < 2 ** t.z && t.y < 2 ** t.z)
    }
    assert.ok(
      list.some((t) => {
        if (t.layer !== 'cover') return false
        const a = patch(t.x, t.y),
          d = lon === 180 ? -180 : lon
        return (
          a.west <= d &&
          a.west + a.width / 12000 > d &&
          a.north >= lat &&
          a.north - a.height / 12000 < lat
        )
      }),
    )
  }
  assert.ok(inside(cell({ lat: 10, lon: 179.999 }), { lat: 10, lon: -179.999 }))
  for (const lat of [Infinity, NaN, 86, -90]) assert.equal(cell({ lat, lon: 4 }), null)
})
test('overlap shares tile keys and keeps fixes near a boundary from causing jitter', () => {
  const p = { lat: 12.97, lon: 77.59 },
    a = cell(p)
  const b = cell({ ...p, lon: 77.612 })
  const keys = new Set(plan(a).map((t) => t.key))
  assert.equal(plan(b).filter((t) => t.layer === 'detail' && keys.has(t.key)).length, 6)
  assert.ok(inside(a, { ...p, lon: 77.612 }, 0.95))
  assert.ok(!inside(a, { ...p, lon: 77.8 }, 0.95))
})
test('retention enforces size, age order, three areas and replacement', () => {
  const row = (id, bytes = 1000000) => ({ id, bytes, date: id })
  const prior = [row(1), row(3), row(2)]
  assert.deepEqual(
    retain(prior, row(4)).map((x) => x.id),
    [4, 3, 2],
  )
  assert.deepEqual(
    retain(prior, row(2, 74000000)).map((x) => x.id),
    [2, 3],
  )
  assert.throws(() => retain(prior, row(4, 75000001)))
  assert.equal(prior.length, 3)
})

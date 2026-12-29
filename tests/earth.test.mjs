import test from 'node:test'
import assert from 'node:assert/strict'
import { priorities, longitudeDelta, defaults } from '../server/static/dome.js'
import { km } from '../server/static/atlas.js'
test('move across all bands in both directions at walking and vehicle speeds', () => {
  for (const speed of [1, 7, 25, 120]) {
    const seen = new Set()
    let band = -1
    for (const sign of [1, -1])
      for (let i = 0; i <= 45000; i += speed) {
        const d = sign > 0 ? i : 45000 - i
        band = priorities(d, 150, speed, Math.PI / 3, 2, 128, band)
        seen.add(band)
      }
    assert.deepEqual([...seen], [0, 1, 2, 3, 4, 5])
  }
  assert.deepEqual(defaults, [200, 500, 2000, 5000, 20000])
})
test('hysteresis, altitude, memory and dateline', () => {
  const at = (d, h, m, b = -1) => priorities(d, h, 0, Math.PI / 3, 2, m, b)
  assert.equal(at(220, 200, 128), 1)
  assert.equal(at(220, 200, 128, 0), 0)
  assert.ok(at(2500, 9000, 256) < at(2500, 100, 64))
  assert.ok(Math.abs(longitudeDelta(-179.99, 179.99) - 0.02) < 1e-8)
  assert.ok(km({ lat: 0, lon: 179.99 }, { lat: 0, lon: -179.99 }) < 2.3)
})

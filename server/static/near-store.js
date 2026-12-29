// Keep one copy of shared tiles. The current area list and its tile set are
// committed atomically. An interrupted download has a separate staging store.
import { retain } from './near-plan.js'
const day = 86400000
const packed = new WeakMap()
export function storageBytes(v) {
  return packed.get(v)?.size ?? v.byteLength ?? v.rgb.size + v.ndvi.size
}
export function database(scope) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('reliefrank-offline-' + scope, 2)
    req.onupgradeneeded = () => {
      for (const id of ['live', 'stage']) req.result.createObjectStore(id)
    }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
  })
}
function request(req) {
  return new Promise((resolve, reject) => {
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
  })
}
function completed(tx, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => {
      try {
        tx.abort()
      } catch {}
    }
    signal?.addEventListener('abort', abort, { once: true })
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error || Error('interrupted'))
  })
}
async function expand(value) {
  if (!(value instanceof Blob)) return value
  const bytes = new Uint8Array(
    await new Response(value.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
  )
  packed.set(bytes, value)
  return bytes
}
export async function read(db) {
  const live = await request(db.transaction('live').objectStore('live').get(0))
  if (!live) return []
  const tiles = new Map()
  for (const [k, v] of live.tiles) tiles.set(k, await expand(v))
  return live.list.map(({ keys, ...a }) => ({
    ...a,
    entries: new Map(keys.map((k) => [k, tiles.get(k)])),
  }))
}
export async function checkpoint(db, key, value, blob, signal) {
  if (signal.aborted) throw Error('cancelled')
  if (blob) packed.set(value, blob)
  const tx = db.transaction('stage', 'readwrite')
  tx.objectStore('stage').put({ key, value: blob || value, date: Date.now() }, key)
  await completed(tx, signal)
}
export async function resume(db, wanted, entries, signal) {
  const tx = db.transaction('stage', 'readwrite'),
    store = tx.objectStore('stage')
  const records = await request(store.getAll())
  const keep = []
  for (const item of records) {
    if (!wanted.has(item.key) || Date.now() - item.date > day || entries.has(item.key))
      store.delete(item.key)
    else keep.push(item)
  }
  await completed(tx, signal)
  for (const item of keep) entries.set(item.key, await expand(item.value))
}
export async function commit(db, areas, area, signal) {
  if (signal?.aborted) throw Error('cancelled')
  const result = area ? retain(areas, area) : []
  const tiles = new Map()
  const list = result.map(({ entries, ...meta }) => {
    for (const [k, v] of entries) if (!tiles.has(k)) tiles.set(k, packed.get(v) || v)
    return { ...meta, keys: [...entries.keys()] }
  })
  const tx = db.transaction(['live', 'stage'], 'readwrite')
  tx.objectStore('stage').clear()
  const live = tx.objectStore('live')
  if (area) live.put({ list, tiles }, 0)
  else live.clear()
  await completed(tx, signal)
  return result
}

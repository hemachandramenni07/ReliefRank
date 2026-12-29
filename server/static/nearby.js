import { coords } from './atlas.js'
import { cell, inside, plan } from './near-plan.js'

import { checkpoint, commit, database, read, resume, storageBytes } from './near-store.js'
const scope = new URL('.', import.meta.url).pathname
const key = 'rr-near-' + scope
const day = 86400000
let areas = [],
  db,
  job,
  last,
  queued,
  nextTry = 0,
  status = '',
  online = globalThis.navigator?.onLine
export const enabled = () => localStorage.getItem(key) !== 'off'
export const savedRegions = () => areas.map((a) => a.meta)
export const byName = (name) => areas.find((a) => a.meta.name === name)
export const nearbyTile = (k) => areas.find((a) => a.entries.has(k))?.entries.get(k)
export const imagery = () => [
  ...new Map(areas.flatMap((a) => [...a.entries].filter(([k]) => k.startsWith('cover/')))).values(),
]
export const bestArea = (p) => areas.find((a) => inside(a, p))?.meta
export const downloadStatus = () => status
export const hasFix = () => !!last
export const isSaving = () => !!job
export function usedBytes() {
  const unique = new Map()
  for (const a of areas) for (const [k, v] of a.entries) if (!unique.has(k)) unique.set(k, v)
  return [...unique.values()].reduce((n, v) => n + storageBytes(v), 0)
}
export async function onOpen() {
  await restored
  if (!db || !navigator.onLine || document.hidden || localStorage.getItem(key) !== 'on') return
  // Never prompt on load. Only resume a previously used map location feature.
  try {
    const state = await navigator.permissions.query({ name: 'geolocation' })
    if (state.state !== 'granted' || !enabled() || job) return
    navigator.geolocation.getCurrentPosition(
      (r) => {
        if (!enabled() || job || document.hidden) return
        saveLocation({
          lat: r.coords.latitude,
          lon: r.coords.longitude,
          accuracy: r.coords.accuracy,
          fix: new Date(r.timestamp).toISOString(),
        })
      },
      () => {},
      { timeout: 14000, maximumAge: 60000 },
    )
  } catch {}
}
const stamp = (t) => new Date(t).toLocaleDateString()
const label = (a) => {
  if (!a.partial) return 'Saved for offline use · ' + stamp(a.date)
  const missing = new Set(
    plan(a)
      .filter((t) => !a.entries.has(t.key))
      .map((t) => ({ cover: 'imagery', area: 'roads', detail: 'streets', dem: 'elevation' })[t.layer]),
  )
  return 'Partial map · Missing ' + [...missing].join(', ')
}
let prepared = () => false
export function setCoverageCheck(check) {
  prepared = check
}
function announce(s) {
  status = s
  window.dispatchEvent(new Event('rr-save-progress'))
}
function changed() {
  window.dispatchEvent(new Event('rr-area-change'))
}
export const restored = (async () => {
  if (typeof window === 'undefined') return
  try {
    db = await database(scope)
    areas = await read(db)
    announce(
      !enabled() ? 'Automatic saving off' : areas.length ? label(areas[0]) : 'Ready to save with GPS',
    )
  } catch {
    announce('Storage unavailable · Check browser settings')
  }
})()
function workerTask(j, target, entries) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./near-worker.js', import.meta.url), { type: 'module' })
    const pending = []
    j.control.signal.onabort = () => {
      worker.terminate()
      reject(Error('Stopped'))
    }
    worker.onerror = () => {
      worker.terminate()
      reject(Error('Worker failed'))
    }
    worker.onmessage = ({ data: m }) => {
      if (m.disabled) {
        worker.terminate()
        reject(Error('Disabled'))
      } else if (m.key) {
        entries.set(m.key, m.value)
        pending.push(
          checkpoint(db, m.key, m.value, m.blob, j.control.signal).catch((e) => {
            worker.terminate()
            reject(e)
          }),
        )
      } else if (m.finished) {
        worker.terminate()
        Promise.all(pending).then(() => resolve(m.missed))
      } else announce('Saving nearby map · ' + m.done + ' / ' + m.total)
    }
    worker.postMessage({ target, existing: [...entries.keys()] })
  })
}
const size = (v) => v?.byteLength ?? v.rgb.size + v.ndvi.size
async function fetchArea(j) {
  const { target, control, force } = j
  const signal = control.signal
  const old = areas.find((a) => a.id === target.id)
  const entries = new Map()
  if (!force || old?.partial)
    for (const { key: k } of plan(target)) {
      const hit = areas.find((a) => Date.now() - a.date < 7 * day && a.entries.has(k))
      if (hit) entries.set(k, hit.entries.get(k))
    }
  await resume(db, new Set(plan(target).map((t) => t.key)), entries, signal)
  if (signal.aborted) return
  const before = old?.entries.size || 0
  const missed = await workerTask(j, target, entries)
  if (signal.aborted) return
  const { x, y, id } = target
  if (
    !entries.has('detail/14/' + x + '/' + y) ||
    !entries.has('area/12/' + (x >> 2) + '/' + (y >> 2)) ||
    (missed && old && (!old.partial || before >= entries.size))
  ) {
    nextTry = Date.now() + 120000
    queued = true
    announce(old ? 'Update incomplete · Kept previous map' : 'Map incomplete · Will retry online')
    return
  }
  const bytes = [...entries.values()].reduce((n, v) => n + size(v), 0)
  if (bytes > 75000000) throw Error('Size limit')
  const date = Date.now(),
    stored = [...entries.values()].reduce((n, v) => n + storageBytes(v), 0)
  const center = coords(x + 0.5, y + 0.5, 14)
  const a = {
    x,
    y,
    id,
    entries,
    bytes,
    date,
    partial: missed > 0,
    meta: {
      ...center,
      date,
      name: 'Nearby ' + center.lat.toFixed(3) + ', ' + center.lon.toFixed(3),
      nearby: true,
      bytes: stored,
      partial: missed > 0,
    },
  }
  areas = await commit(db, areas, a, signal)
  queued = a.partial
  nextTry = date + (a.partial ? 120000 : 0)
  changed()
  announce(label(a))
}
function cancel() {
  job?.control.abort()
  job = null
  queued = false
}
export function auto(on) {
  localStorage.setItem(key, on ? 'on' : 'off')
  if (!on) {
    cancel()
    announce('Automatic saving off')
  } else {
    announce('Ready to save with GPS')
    if (last) saveLocation(last)
  }
}
export async function clearNearby() {
  await restored
  auto(false)
  if (!db) return
  const remove = async () => {
    areas = await commit(db, areas, null)
  }
  if (navigator.locks) await navigator.locks.request(key, remove)
  else await remove()
  changed()
  announce('Saved GPS areas removed · Automatic saving off')
}
export async function saveLocation(p, force = false) {
  await restored
  if (
    !p?.fix ||
    !Number.isFinite(Date.parse(p.fix)) ||
    Math.abs(Date.now() - Date.parse(p.fix)) > 120000
  ) {
    if (force) announce('Use my location for a new fix')
    return
  }
  last = p
  if (!enabled() || !db) return
  localStorage.setItem(key, 'on')
  if (p.accuracy > 1000 || !Number.isFinite(p.accuracy)) {
    announce('Waiting for more accurate GPS')
    return
  }
  const target = cell(p)
  if (!target) {
    announce('Outside street map coverage')
    return
  }
  if (job && !inside(job.target, p)) cancel()
  const found = areas.find((a) => inside(a, p, 0.95))
  if (!force && !found && prepared(p)) {
    if (!job) announce('Included offline map available')
    queued = false
    return
  }
  if (!force && found && !found.partial && Date.now() - found.date < 7 * day) {
    queued = false
    if (!job) announce(label(found))
    return
  }
  if (job) {
    if (!force && inside(job.target, p)) return
    cancel()
  }
  queued = true
  if (!navigator.onLine) {
    announce(bestArea(p) ? 'Offline · Using saved map' : 'Waiting for connection')
    return
  }
  if (!force && Date.now() < nextTry) return
  const j = (job = { target, control: new AbortController(), force })
  queued = false
  announce('Preparing nearby map…')
  try {
    const save = async () => {
      if (j.control.signal.aborted) return
      if (navigator.locks) {
        areas = await read(db)
        if (
          !force &&
          areas.some((a) => a.id === target.id && !a.partial && Date.now() - a.date < 7 * day)
        ) {
          changed()
          announce(label(areas.find((a) => a.id === target.id)))
          return
        }
      }
      if (enabled() && !j.control.signal.aborted) await fetchArea(j)
    }
    if (navigator.locks) await navigator.locks.request(key, { signal: j.control.signal }, save)
    else await save()
  } catch (e) {
    if (!j.control.signal.aborted) {
      if (e.message === 'Disabled') {
        queued = false
        announce('Map downloads disabled on this server')
        return
      }
      queued = e.name !== 'QuotaExceededError'
      nextTry = Date.now() + 120000
      announce(!queued ? 'Storage full · Clear saved GPS areas' : 'Save interrupted · Previous maps kept')
    }
  } finally {
    if (job === j) job = null
  }
}
export function retry() {
  return saveLocation(last, true)
}
export function connection(ok) {
  if (ok && !online) {
    nextTry = 0
    if (!last) onOpen()
  }
  online = ok
  if (!ok || !queued || job || !last || document.hidden || Date.now() < nextTry) return
  if (Date.now() - Date.parse(last.fix) > 120000) {
    queued = false
    announce('Use my location for a new fix')
    onOpen()
    return
  }
  saveLocation(last)
}
globalThis.addEventListener?.('storage', (e) => {
  if (e.key === key && e.newValue === 'off') {
    cancel()
    announce('Automatic saving off')
  }
})
globalThis.addEventListener?.('offline', () => {
  online = false
  if (job) {
    cancel()
    queued = true
    announce('Paused · Will retry online')
  }
})
globalThis.addEventListener?.('online', () => connection(true))

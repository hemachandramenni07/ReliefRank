import * as near from './nearby.js'
import {
  $,
  actions as A,
  state as S,
  esc,
  icon,
  icons,
  button as btn,
  pos,
  clock,
  modal,
  body,
  show,
  notify,
  close,
  api,
  readJSON,
  bind,
} from './ui.js'
import * as map from './map.js'
import { importArea } from './packs.js'
import { packs, km } from './atlas.js'
import './signal.js'
import './desk.js'

let data,
  point = packs[0],
  region = point,
  filter = 'all',
  picked,
  allArcs = false,
  visible = [],
  places = [],
  roads = [],
  dropped = null,
  links = false
const types = {
  hospital: ['Hospital', 'cross'],
  police: ['Police', 'shield'],
  fire_station: ['Fire & rescue', 'flame'],
  origin: ['', ''],
  incident: ['Request', 'radio'],
  road: ['Road', 'triangle-alert'],
  region: ['Map', 'map-pin'],
  pin: ['Selected point', 'map-pin'],
}
const regions = () => [
  ...near.savedRegions(),
  ...packs,
  ...(localStorage.area ? [JSON.parse(localStorage.area)] : []),
]
const nearest = (p) =>
  near.bestArea(p) ||
  regions()
    .filter((r) => !r.nearby)
    .sort((a, b) => km(a, p) - km(b, p))[0]
const dist = (p) =>
  p.distance < 1 ? Math.round(p.distance * 1000) + ' m' : p.distance.toFixed(1) + ' km'
const service = (p, i) =>
  '<button class="service ' +
  p.kind +
  '" data-do="pick" data-arg="' +
  i +
  '"><span class="badge">' +
  icon(types[p.kind][1]) +
  '</span><div><strong>' +
  esc(p.name) +
  '</strong><small>' +
  types[p.kind][0] +
  ' &nbsp;·&nbsp; ' +
  dist(p) +
  '</small></div>' +
  icon('chevron-right') +
  '</button>'
let sample = true,
  incident,
  changing = 0
function draw() {
  if (!data) return
  const list = places.filter((p) => filter === 'all' || filter === p.kind)
  visible = []
  if (filter === 'all')
    for (const k of ['hospital', 'fire_station', 'police']) {
      const matches = list.filter((v) => v.kind === k)
      const p = matches.find((v) => v.distance < 3 && visible.every((x) => km(x, v) > 0.75)) || matches[0]
      if (p) visible.push(p)
    }
  for (const p of list)
    if (visible.length < 4 && !visible.includes(p) && visible.every((x) => km(x, p) > 0.85))
      visible.push(p)
  visible.sort((a, b) => a.distance - b.distance)
  if (picked && places.includes(picked) && !visible.includes(picked))
    visible = [picked, ...visible.slice(0, 3)]
  $('#services').innerHTML =
    visible.map((p) => service(p, places.indexOf(p))).join('') ||
    '<p>No matching places in this map. Try Contacts.</p>'
  $('#filters').innerHTML = Object.entries({
    all: 'All',
    hospital: 'Medical',
    police: 'Police',
    fire_station: 'Fire',
  })
    .map(([k, v]) => btn('filter', v, '', filter === k ? 'selected' : '', k))
    .join('')
  $('#ref').textContent = incident
    ? 'SOS location'
    : sample
      ? 'Preview point'
      : point.fix
        ? 'GPS fix'
        : 'Selected point'
  const labels = data.labels
    .sort((a, b) => km(point, a) - km(point, b))
    .slice(0, 180)
    .map((p) => ({ ...p, kind: 'label' }))
  const target = {
    ...point,
    name: sample ? 'Preview' : point.fix ? 'GPS fix' : 'Selected',
    kind: 'origin',
  }
  map.markers(
    [
      ...(dropped ? [{ ...dropped, kind: 'pin', name: dropped.name || 'Dropped pin' }] : []),
      incident || target,
      ...roads.filter((r) => !r.service),
      ...(allArcs ? list : visible).map((p) => ({
        ...p,
        source: p,
        arc: true,
        compact: allArcs,
        selected: p === picked,
      })),
      ...regions()
        .filter((p) => km(point, p) > 10)
        .map((p) => ({ ...p, kind: 'region' })),
      ...labels,
    ],
    (p) => {
      if (p.kind === 'origin') A.regions()
      else if (p.kind === 'pin') A.drop(p)
      else if (p.kind === 'region') A.area(p.name)
      else if (p.kind === 'incident') A.detail(p.id)
      else if (p.kind === 'road') A.traffic()
      else A.pick(places.indexOf(p.source))
    },
    (p) => (types[p.kind]?.[1] ? icon(types[p.kind][1]) : ''),
  )
  icons()
}
async function openRegion(reg, p = reg, preview = true) {
  const id = ++changing
  $('#loading').hidden = false
  $('#loading').textContent = 'Opening offline map…'
  try {
    dropped = null
    if (reg !== region || !data || reg.name === 'My area' || reg.nearby)
      data = await map.loadArea(reg.name)
    if (id !== changing) return
    if (!p.fix && watchId != null) stopWatch()
    region = reg
    point = p
    sample = preview
    filter = 'all'
    allArcs = false
    picked = null
    incident = null
    $('#spot').hidden = true
    places = data.places
      .map((v) => ({ ...v, distance: km(p, v) }))
      .sort((a, b) => a.distance - b.distance)
    $('#region').textContent =
      reg.name +
      (['Kochi', 'Munnar'].includes(reg.name)
        ? ', Kerala'
        : reg.name === 'Coimbatore'
          ? ', Tamil Nadu'
          : '')
    $('#where').textContent = sample ? 'Preview · Saved map' : pos(p)
    S.selected = !preview && !p.fix ? p : null
    map.center(p)
    draw()
  } catch (e) {
    notify(e.message)
  } finally {
    if (id === changing) $('#loading').hidden = true
  }
}
function setMode(on) {
  map.mode(on)
}
const collapse = () => $('#sheet').classList.remove('expanded')
A.expand = () => $('#sheet').classList.toggle('expanded')
$('.near .row h2').onclick = A.expand
A.home = () => {
  earth?.dispose()
  close()
  collapse()
  A.hideSpot()
  if (incident) {
    openRegion(region)
    return
  }
  map.center()
  draw()
}
let earth
A.globe = async () => {
  if (!map.hasGL) return notify('3D requires WebGL 2. Your saved 2D map is available.')
  if (earth) return
  stopWatch()
  const host = $('#earth')
  host.hidden = false
  host.textContent = 'Opening Earth…'
  try {
    const { mount } = await import('./earth.js')
    earth = await mount(host, {
      point: incident || S.gps || point,
      preview: sample && !incident && !S.gps,
      saved: pins(),
      places,
      roads,
      select: (p) => A.focus(p),
      onClose: () => {
        earth = null
      },
    })
  } catch {
    host.hidden = true
    host.replaceChildren()
    setMode(true)
    notify('Earth unavailable. Showing the saved map overview.')
  }
}
window.addEventListener('pagehide', () => {
  earth?.dispose()
  stopWatch()
})
A.terrain = () => (km(region, point) > 15 ? A.regions() : setMode(false))
A.plus = () => map.step(0.76)
A.minus = () => map.step(1.32)
A.north = map.north
A.tilt = () => (map.hasGL ? map.tilt() : notify('2D mode · WebGL unavailable'))
A.rotate = () => (map.hasGL ? map.rotate(-Math.PI / 6) : notify('2D map is north up'))
A.filter = (k) => {
  filter = k
  picked = null
  $('#spot').hidden = true
  draw()
}
A.all = () =>
  show(
    'Saved services',
    '<p>By direct distance from ' +
      (sample ? 'the preview point' : 'your point') +
      '. Availability is unverified.</p>' +
      btn('arcs', allArcs ? 'Show a short list on the map' : 'Show all connections on the map', 'route') +
      places.map(service).join(''),
  )
A.arcs = () => {
  close()
  collapse()
  allArcs = !allArcs
  filter = 'all'
  if (places.length) setMode(false)
  if (allArcs) map.step(2)
  draw()
}
A.pick = (i) => {
  const p = places[Number(i)]
  if (!p) return
  close()
  collapse()
  setMode(false)
  allArcs = false
  filter = 'all'
  dropped = null
  picked = p
  map.select(p)
  draw()
  $('#spot').hidden = false
  $('#spot').innerHTML =
    '<div class="row"><h3>' +
    esc(p.name) +
    '</h3>' +
    btn('hideSpot', icon('x'), '', '', '') +
    '</div><p>' +
    dist(p) +
    ' · ' +
    pos(p) +
    '</p><small id="facility"></small><div class="row">' +
    btn('contacts', 'Emergency numbers', '', 'link') +
    btn('copy', 'Copy location', '', 'link', pos(p)) +
    '</div>' +
    btn('saveFacility', 'Save place', 'bookmark', 'link') +
    (S.key ? btn('facility', 'Publish status', 'radio', 'link') : '')
  facilityStatus()
  icons()
}
function facilityStatus() {
  if (!picked || !$('#facility')) return
  const r = roads.findLast((r) => r.service && km(picked, r) < 0.01 && r.until > Date.now())
  $('#facility').textContent = r
    ? 'Desk report · ' + r.status + ' · ' + clock(r.until - 900000) + ' · Confirm access'
    : 'Saved facility · Access unverified'
}
A.facility = () => A.road(picked)
A.saveFacility = () => A.savePin(picked)
A.hideSpot = () => {
  dropped = null
  $('#spot').hidden = true
  picked = null
  draw()
}
A.area = async (name) => {
  close()
  collapse()
  const area = regions().find((r) => r.name === name)
  if (!area) return
  if (earth) return earth.visit(area)
  await openRegion(area)
}
function offlinePanel() {
  const on = near.enabled()
  const usage = (near.usedBytes() / 1e6).toFixed(1)
  return (
    '<section class="box" id="autosave"><div class="row"><h3>Save maps near me</h3>' +
    '<button type="button" data-do="autoMaps" role="switch" aria-label="Automatically save nearby maps" aria-checked="' +
    on +
    '">' +
    (on ? 'On' : 'Off') +
    '</button></div>' +
    '<p id="save-state" role="status">' +
    esc(near.downloadStatus()) +
    '</p>' +
    '<small>Use my location saves an area while online. With permission, the app checks again when opened. Map providers and this server receive approximate tile locations. Mobile data may apply.</small>' +
    '<div class="row"><strong>' +
    usage +
    ' MB saved</strong><span>' +
    near.savedRegions().length +
    ' of 3 areas</span></div>' +
    '<meter min="0" max="75" value="' +
    usage +
    '" aria-label="GPS map storage in MB"></meter>' +
    '<small>75 MB limit. Older areas are replaced first.</small>' +
    '<div class="row">' +
    (on && near.hasFix() ? btn('retryMap', 'Refresh', 'refresh-cw', 'link') : '') +
    btn('removeAuto', 'Clear & turn off', 'trash-2', 'link') +
    '</div></section>'
  )
}
A.autoMaps = () => {
  near.auto(!near.enabled())
  A.regions()
}
A.retryMap = () => near.retry()
A.removeAuto = () =>
  show(
    'Clear GPS maps?',
    '<p>This removes saved GPS areas and unfinished downloads from this browser and turns off automatic saving. Included maps, imported maps, pins and SOS requests stay on the device.</p>' +
      btn('confirmClear', 'Clear GPS maps', 'trash-2') +
      btn('regions', 'Cancel'),
  )
A.confirmClear = async () => {
  await near.clearNearby()
  A.regions()
}
function progress() {
  const state = near.downloadStatus()
  if ($('#save-state')) $('#save-state').textContent = state
  if (
    point.fix &&
    !incident &&
    state &&
    (near.isSaving() || $('#region').textContent === 'Outside saved area' || region.nearby)
  )
    $('#where').textContent = state
}
window.addEventListener('rr-save-progress', progress)
window.addEventListener('rr-area-change', async () => {
  map.refreshLocal()
  const reg = near.bestArea(point)
  if (!incident && !S.selected && reg && (point.fix || region.nearby))
    await openRegion(reg, point, sample)
  else if (region.nearby && !near.byName(region.name) && !incident && !S.selected)
    await openRegion(packs[0])
  if (modal.open && $('#save-state')) A.regions()
  if (!modal.open && near.savedRegions().length)
    notify(
      near.savedRegions()[0].partial
        ? 'Partial map saved · Check Maps & location'
        : 'Nearby map saved on this device',
    )
})
A.earthGPS = () => {
  close()
  if (!$('#e-gps')?.classList.contains('e-on')) $('#e-gps')?.click()
}
A.regions = () => {
  const m = !earth && data && map.mapCenter()
  show(
    'Maps & location',
    '<p>Choose a preview area or locate your device. Map geometry and services are saved snapshots.</p>' +
      (earth
        ? btn('earthGPS', 'Locate on globe', 'locate-fixed', 'btn primary')
        : btn('gps', 'Use my location', 'locate-fixed', 'btn primary') +
          btn(
            'track',
            watchId == null ? 'Follow my location on this device' : 'Stop following my location',
            'navigation',
          )) +
      offlinePanel() +
      regions()
        .map((r) =>
          btn(
            'area',
            esc(r.name) +
              (r.nearby
                ? ' · ' + (r.bytes / 1e6).toFixed(1) + ' MB' + (r.partial ? ' · Partial' : '')
                : '') +
              ' · ' +
              (r.date ? new Date(r.date).toLocaleDateString() : 'Included'),
            'map',
            'btn',
            r.name,
          ),
        )
        .join('') +
      (m ? btn('pin', 'Select map center · ' + pos(m), 'map-pin') : '') +
      '<form id="custom"><label>Import a local ReliefRank area (.rr)<input type="file" name="area" required accept=".rr"></label><small>Replaces My area. Use a trusted map pack. Includes no live conditions.</small><button class="btn">Import offline area</button></form>' +
      btn('credits', 'Map sources and limitations', '', 'link'),
  )
  bind('#custom', async (f) => {
    await importArea(f.get('area'))
    sessionStorage.openCustom = '1'
    location.reload()
  })
}
A.pin = () => {
  const p = map.mapCenter()
  close()
  A.drop(p)
}
A.links = () => {
  links = !links
  map.setConnections(links)
  $('#links').classList.toggle('selected', links)
}
const pins = () => JSON.parse(localStorage.mapPins || '[]')
A.drop = (p) => {
  if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return
  close()
  collapse()
  picked = null
  dropped = { lat: p.lat, lon: p.lon, name: p.name || 'Dropped pin' }
  draw()
  $('#spot').hidden = false
  $('#spot').innerHTML =
    '<div class="row"><h3>' +
    esc(dropped.name) +
    '</h3>' +
    btn('hideSpot', icon('x'), '', '', '') +
    '</div><p>' +
    pos(p) +
    ' · ' +
    km(point, p).toFixed(2) +
    ' km direct</p><div class="row">' +
    btn('anchor', 'Use point', 'map-pin', 'link') +
    btn('savePin', 'Save', 'bookmark', 'link') +
    btn('copy', 'Copy', 'copy', 'link', pos(p)) +
    '</div>'
  icons()
}
A.anchor = async () => {
  const p = dropped,
    reg = nearest(p)
  if (!reg || km(p, reg) > 13)
    return notify('Outside the saved region. You can still copy these coordinates.')
  await openRegion(reg, p, false)
  notify('Selected point · Check the location before sending SOS.')
}
A.savePin = (item) => {
  const p = item?.name ? { name: item.name, lat: item.lat, lon: item.lon } : dropped
  show(
    'Save on this device',
    '<form id="save"><label>Place name<input name="name" required maxlength="75" value="' +
      esc(p.name) +
      '"></label><small>' +
      pos(p) +
      '</small><button class="btn primary">Save place</button></form>',
  )
  bind('#save', (f) => {
    localStorage.mapPins = JSON.stringify([{ ...p, name: f.get('name') }, ...pins()].slice(0, 100))
    close()
    notify('Saved on this device')
  })
}
A.pins = () =>
  show(
    'Saved places',
    pins()
      .map(
        (p, i) =>
          '<div class="row">' +
          btn('viewPin', esc(p.name) + ' · ' + pos(p), 'map-pin', 'btn', i) +
          btn('deletePin', 'Remove', '', 'link', i) +
          '</div>',
      )
      .join('') ||
      '<p>Right-click or long-press the map to save a point. You can also drop a pin at the center.</p>',
  )
A.deletePin = (i) => {
  const list = pins()
  list.splice(Number(i), 1)
  localStorage.mapPins = JSON.stringify(list)
  A.pins()
}
A.viewPin = (i) => A.focus(pins()[i])
A.focus = async (p) => {
  close()
  const reg = nearest(p)
  if (reg.name !== region.name && km(reg, p) < 13) await openRegion(reg)
  if (!map.hasGL && km(p, reg) > 14) return notify('No saved local map here.')
  map.select(p, km(p, reg) < 14 ? 15 : 5)
  A.drop(p)
}
let results = []
A.result = (i) => {
  const v = results[i]
  if (!v) return
  if (v.pack) return A.area(v.name)
  if (v.facility && places.includes(v)) return A.pick(places.indexOf(v))
  return A.focus(v)
}
A.search = () => {
  if (!data) return
  show(
    'Search offline',
    '<input id="query" type="search" autocomplete="off" placeholder="Hospital, street, area or lat, lon"><small>Search in ' +
      esc(region.name) +
      ' or choose a saved region.</small><div id="results"></div>',
  )
  const q = $('#query')
  q.focus()
  const all = [
    ...regions().map((r) => ({ ...r, category: 'Saved region', pack: true })),
    ...pins().map((p) => ({ ...p, category: 'Saved pin' })),
    ...places,
    ...data.search.filter((p) => !p.facility && !places.some((v) => v.name === p.name && km(v, p) < 0.1)),
  ]
  q.oninput = () => {
    const value = q.value.trim().toLowerCase(),
      parts = value.split(',').map((v) => Number(v.trim()))
    const coord =
      /^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/.test(value) &&
      Math.abs(parts[0]) <= 85 &&
      Math.abs(parts[1]) <= 180
    results = coord
      ? [{ lat: parts[0], lon: parts[1], name: q.value, category: 'Coordinates' }]
      : all
          .filter((p) =>
            value.split(/\s+/).every((w) => (p.name + ' ' + p.category).toLowerCase().includes(w)),
          )
          .slice(0, 35)
    $('#results').innerHTML =
      results
        .map(
          (r, i) =>
            '<button class="service" data-do="result" data-arg="' +
            i +
            '">' +
            icon(r.pack ? 'map' : 'map-pin') +
            '<div><strong>' +
            esc(r.name) +
            '</strong><small>' +
            esc(r.category) +
            ' · ' +
            km(point, r).toFixed(1) +
            ' km</small></div></button>',
        )
        .join('') || '<p>No saved matches. Try another region.</p>'
    icons()
  }
  q.onkeydown = (e) => {
    if (e.key === 'Enter' && results.length) A.result(0)
  }
  q.oninput()
}
let startRegion = sessionStorage.openCustom && localStorage.area ? JSON.parse(localStorage.area) : region
delete sessionStorage.openCustom
let watchId = null
function stopWatch() {
  if (watchId != null) navigator.geolocation.clearWatch(watchId)
  watchId = null
  $('#gpsText').textContent = 'Use my location'
}
A.track = () => {
  close()
  if (watchId != null) {
    stopWatch()
    return
  }
  if (!navigator.geolocation) return notify('Location needs HTTPS or localhost')
  watchId = navigator.geolocation.watchPosition(
    (r) => {
      if (modal.open || document.hidden) return
      const p = {
        lat: r.coords.latitude,
        lon: r.coords.longitude,
        accuracy: Math.ceil(r.coords.accuracy),
        fix: new Date(r.timestamp).toISOString(),
      }
      S.gps = p
      near.saveLocation(p)
      $('#gpsText').textContent = 'Following ±' + p.accuracy + ' m · ' + clock(p.fix)
      const reg = nearest(p)
      if (km(reg, p) > 13) {
        if (!near.enabled()) stopWatch()
        if ($('#region').textContent !== 'Outside saved area') outside(p)
        else {
          point = p
          $('#where').textContent = pos(p)
          draw()
        }
        return
      }
      if (reg.name !== region.name || sample || !point.fix) {
        openRegion(reg, p, false)
        return
      }
      point = p
      map.center(p)
      $('#where').textContent = pos(p)
      places.forEach((v) => (v.distance = km(p, v)))
      places.sort((a, b) => a.distance - b.distance)
      draw()
    },
    () => {
      stopWatch()
      notify('Location tracking unavailable.')
    },
    { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 },
  )
}
function outside(p) {
  dropped = null
  picked = null
  $('#spot').hidden = true
  point = p
  sample = false
  places = []
  incident = null
  S.selected = null
  map.center(p)
  setMode(true)
  draw()
  $('#region').textContent = 'Outside saved area'
  $('#where').textContent = pos(p)
  if (!near.enabled()) notify('No saved local map. Enable GPS map saving in Maps & location.')
}
setInterval(() => {
  if (
    point.fix &&
    Date.now() - Date.parse(point.fix) > 120000 &&
    $('#where').textContent === pos(point)
  ) {
    $('#where').textContent = 'Old fix · ' + clock(point.fix)
    $('#gpsText').textContent = 'Old location · Refresh GPS'
  }
}, 5000)
A.gps = () => {
  stopWatch()
  if (!navigator.geolocation)
    return notify('Location requires HTTPS or localhost. Enter a landmark in Send SOS.')
  $('#gpsText').textContent = 'Finding location…'
  navigator.geolocation.getCurrentPosition(
    async (r) => {
      const p = {
        lat: r.coords.latitude,
        lon: r.coords.longitude,
        accuracy: Math.ceil(r.coords.accuracy),
        fix: new Date(r.timestamp).toISOString(),
      }
      S.gps = p
      $('#gpsText').textContent = 'GPS ±' + p.accuracy + ' m · ' + clock(p.fix)
      if (modal.open && modal.dataset.view === 'sos') {
        A.setGPS()
        return
      }
      if (modal.open && $('#custom') === null) return
      near.saveLocation(p)
      close()
      const reg = nearest(p)
      if (km(reg, p) < 13) await openRegion(reg, p, false)
      else outside(p)
    },
    () => {
      $('#gpsText').textContent = 'Retry location'
      notify('No GPS fix. You can type a landmark in Send SOS.')
    },
    { enableHighAccuracy: true, timeout: 11000, maximumAge: 0 },
  )
}
A.caseMap = async (c) => {
  close()
  collapse()
  const p = { lat: c.lat, lon: c.lon },
    reg = nearest(p)
  if (km(reg, p) > 14) {
    notify('Outside saved areas · ' + pos(p))
    return
  }
  await openRegion(reg, p, false)
  S.selected = null
  incident = {
    ...p,
    kind: 'incident',
    name: c.area ? 'Approx. town center' : 'SOS location',
    id: c.case_id,
  }
  draw()
  map.select(p)
}
let orient, watchTimer
A.compass = () => {
  show(
    'Device compass',
    '<div class="box"><h1 id="heading">—</h1><p id="headingNote">Tap Enable to request orientation access.</p></div><p>Hold the phone flat. A sensor reading may be affected by magnetic interference. The map compass resets the map to north.</p>' +
      btn('enableHeading', 'Enable compass', 'compass', 'btn primary'),
    'compass',
  )
}
const stopOrientation = () => {
  clearTimeout(watchTimer)
  if (orient)
    for (const event of ['deviceorientationabsolute', 'deviceorientation'])
      removeEventListener(event, orient)
}
modal.addEventListener('close', stopOrientation)
A.enableHeading = async () => {
  stopOrientation()
  const d = window.DeviceOrientationEvent
  if (!d || (d.requestPermission && (await d.requestPermission(true)) !== 'granted'))
    return notify('Compass permission or sensor unavailable.')
  const lost = () => {
    if ($('#heading')) {
      $('#heading').textContent = '—'
      $('#headingNote').textContent = 'No current heading. Use the map north indicator.'
    }
  }
  watchTimer = setTimeout(lost, 3500)
  orient = (e) => {
    if (!$('#heading')) return stopOrientation()
    const v = Number.isFinite(e.webkitCompassHeading)
      ? e.webkitCompassHeading
      : e.absolute && Number.isFinite(e.alpha)
        ? 360 - e.alpha
        : null
    if (v === null) return
    clearTimeout(watchTimer)
    watchTimer = setTimeout(lost, 3500)
    const n = (Math.round(v) + (screen.orientation?.angle || 0) + 360) % 360
    $('#heading').textContent =
      n + '° ' + ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(n / 45) % 8]
    $('#headingNote').textContent = 'Device heading · ' + clock(Date.now())
  }
  for (const event of ['deviceorientationabsolute', 'deviceorientation']) addEventListener(event, orient)
}
A.traffic = () => {
  show(
    'Local traffic & access',
    '<p>Time-limited reports from this ReliefRank desk. No public traffic feed. A blank road has unknown conditions.</p><small>' +
      (S.online ? 'Checked ' + clock(S.checked) : 'Desk offline · Live reports unavailable') +
      '</small><div id="roadlist" class="stack"></div>',
    'traffic',
  )
  roadList()
}
function roadList() {
  if ($('#roadlist'))
    $('#roadlist').innerHTML =
      roads
        .map(
          (r) =>
            '<div class="box">' +
            esc(r.name) +
            '<small>' +
            km(point, r).toFixed(1) +
            ' km · expires ' +
            clock(r.until) +
            '</small></div>',
        )
        .join('') || '<small>No current reports available. Road status unknown.</small>'
}
async function health() {
  let d
  try {
    d = await api('health', 'GET', null, {}, 4000)
  } catch {}
  S.online = !!d
  near.connection(!!d)

  $('#network').innerHTML = '<b></b>' + (d ? 'Connected' : 'Offline')
  $('#network').classList.toggle('online', !!d)
  const prior = roads.map((r) => r.id).join()
  roads = (d?.roads || []).map((r) => ({
    ...r,
    kind: 'road',
    service: ['Receiving patients', 'Service available', 'Service interrupted'].includes(r.kind),
    status: r.kind,
    name: r.kind + ' · ' + r.name,
    until: Date.now() + 1000 * (r.expires - d.time),
  }))
  facilityStatus()
  S.roads = roads
  S.checked = Date.now()
  if (prior !== roads.map((r) => r.id).join()) {
    draw()
    roadList()
  }
  A.sync?.()
}
A.network = async () =>
  show(
    'Connection & storage',
    '<div class="box"><h3>' +
      (S.online ? 'ReliefRank server connected' : 'Server unavailable') +
      '</h3><p>' +
      esc(location.host) +
      ' · Checked ' +
      clock(S.checked || Date.now()) +
      '</p><small>Connection to this server does not indicate police coverage or internet access.</small></div><p>' +
      ('caches' in window && (await caches.match('./kochi.rr'))
        ? 'Offline resources installed.'
        : 'Offline installation incomplete. Use HTTPS or localhost and reopen online.') +
      '</p>' +
      btn('regions', 'Manage saved maps', 'map') +
      btn('guide', 'Install & quick guide', 'book-open') +
      btn('compass', 'Device compass', 'compass'),
  )
A.credits = () =>
  show(
    'Data sources',
    '<p>Saved map data from © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL), <a href="https://openfreemap.org">OpenFreeMap</a> and OpenMapTiles. Included regions were saved on 28 Dec 2026.</p><p>Elevation from <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Mapzen terrain tiles</a> via AWS. 3D elevation is exaggerated. Water shapes show mapped waterways, not flood extent.</p><p>MapLibre GL JS · Natural Earth · NASA Blue Marble. CesiumJS uses Natural Earth II, NASA imagery, Protomaps and Mapzen terrain. Heights, roof and façade details, road widths and individual trees may be inferred.</p><p>Regional imagery and vegetation masks derived from <a href="https://esa-worldcover.org/en/data-access">ESA WorldCover annual composites</a> under CC BY 4.0. © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium.</p><p>Facilities are directory entries. Confirm emergency capability, opening and road access by phone.</p>',
  )
window.addEventListener('online', health)
window.addEventListener('offline', () => {
  health()
})
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    health()
  }
})
setInterval(() => {
  if (!document.hidden) health()
}, 10000)
if ('serviceWorker' in navigator)
  navigator.serviceWorker
    .register('./sw.js')
    .catch(() => notify('Offline setup failed. Open the guide for help.'))
for (const k of ['globe', 'terrain', 'traffic']) $('#' + k).setAttribute('aria-label', k)
icons()
near.restored.then(async () => {
  const initial =
    startRegion.name === 'My area' || !near.enabled()
      ? startRegion
      : near.savedRegions()[0] || startRegion
  await openRegion(initial)
  near.onOpen()
})
health()

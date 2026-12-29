import { byName } from './nearby.js'
import { km, readPack, packs } from './atlas.js'
import { style } from './cartography.js'
import { installProtocols, prepare, loadCatalog, coverage } from './packs.js'
import { $, actions, notify } from './ui.js'

const host = $('#viewport'),
  overlay = $('#overlay'),
  world = $('#world'),
  gl = window.maplibregl
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const duration = (n) => (reduced ? 0 : n)
const ll = (p) => [p.lon, p.lat]
const from = (p) => ({ lat: p.lat, lon: p.lng })
const streetZoom = () => (innerWidth <= 900 ? 12.45 : 13.35)
let view,
  point = packs[0],
  data,
  markersList = [],
  flat,
  hill = false,
  pinTimer,
  initialized,
  offset
let planet = false,
  connections = false
export const hasGL = !!(gl && document.createElement('canvas').getContext('webgl2'))
const zoom = () => view?.getZoom() ?? flat?.getZoom() ?? 12
const pad = () => (innerWidth > 900 ? Math.min(360, innerWidth * 0.36) : 0)
function updateCamera() {
  if (!flat && !view) return
  const z = zoom(),
    bearing = view?.getBearing() ?? 0
  $('#needle').style.transform = 'rotate(' + -bearing + 'deg)'
  $('#bearing').textContent = (Math.round((bearing + 360) % 360) % 360) + '°'
  planet = z < 5
  world.classList.toggle('planet', planet)
  $('#globe').classList.toggle('selected', planet)
  $('#terrain').classList.toggle('selected', !planet)
  const hint = $('#coverage')
  const text = view ? coverage(mapCenter(), z) : 'Basic map · WebGL unavailable'
  hint.hidden = !text || planet
  hint.textContent = text
  if (hill && z < 9) terrain(false)
  layout()
}
async function init() {
  if (!hasGL) {
    flat = L.map(host, {
      zoomControl: false,
      attributionControl: false,
      zoomSnap: 0,
      zoomDelta: 0.75,
      maxZoom: 18,
      minZoom: 10,
    })
    flat.setView([point.lat, point.lon], streetZoom()).on('move zoom resize', updateCamera)
    flat.on('contextmenu', (e) => actions.drop?.(from(e.latlng)))
    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(flat)
    return
  }
  installProtocols(gl)
  const worldData = await prepare()
  offset = pad()
  view = new gl.Map({
    container: host,
    style: style(worldData),
    center: ll(point),
    zoom: streetZoom(),
    minZoom: -1,
    maxZoom: 19,
    maxPitch: 70,
    attributionControl: false,
    renderWorldCopies: false,
    dragRotate: true,
    pitchWithRotate: true,
    touchZoomRotate: true,
    doubleClickZoom: true,
    fadeDuration: 150,
    canvasContextAttributes: { antialias: true },
    pixelRatio: Math.min(2, devicePixelRatio),
  })
  view.setPadding({ left: offset, right: 0, top: 0, bottom: 0 })
  view.on('error', (e) => console.error('Local map:', e.error?.message || e))
  view.addControl(new gl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-right')
  view.on('move', updateCamera)
  view.on('resize', () => {
    offset = pad()
    view.setPadding({ left: offset })
    updateCamera()
  })
  view.on('contextmenu', (e) => {
    e.preventDefault()
    actions.drop?.(from(e.lngLat))
  })
  const cancel = () => clearTimeout(pinTimer)
  view.on('touchstart', (e) => {
    cancel()
    if (e.points.length === 1) pinTimer = setTimeout(() => actions.drop?.(from(e.lngLat)), 650)
  })
  for (const event of ['touchmove', 'touchend', 'touchcancel', 'dragstart']) view.on(event, cancel)
  view.on('click', (e) => {
    const f = view.queryRenderedFeatures(e.point, {
      layers: ['poi', 'district', 'towns', 'street-name', 'side-street', 'cities'],
    })[0]
    if (f) {
      const p = f.properties
      const [lon, lat] = f.geometry.type === 'Point' ? f.geometry.coordinates : ll(from(e.lngLat))
      actions.drop?.({ lat, lon, name: p['name:en'] || p['name:latin'] || p.name })
    }
  })
  await new Promise((resolve) => view.once('load', resolve))
  updateCamera()
}
export function refreshLocal() {
  if (!view || !view.getSource('area')) return
  for (const id of ['area', 'detail', 'dem']) {
    view.getSource(id)?.setTiles?.(['rrmap://' + id + '/{z}/{x}/{y}'])
  }
  updateCamera()
}
export async function loadArea(name) {
  initialized ??= init()
  await initialized
  data = await loadCatalog(name)
  if (flat) {
    const pack = await readPack(name, byName(name))
    if (flat.art) flat.removeLayer(flat.art)
    const edge = pack.span / 2,
      sw = pack.geo(-edge, edge),
      ne = pack.geo(edge, -edge)
    flat.art = L.imageOverlay(pack.base.canvas.toDataURL(), [
      [sw.lat, sw.lon],
      [ne.lat, ne.lon],
    ]).addTo(flat)
    data.labels = pack.labels
  }
  return data
}
export function center(p = point) {
  point = p
  if (flat) {
    flat.setView([p.lat, p.lon], streetZoom(), { animate: false })
    flat.panBy([-pad() / 2, 0], { animate: false })
    updateCamera()
  } else if (view) {
    if (km(p, data.meta) > 24) return
    const options = { center: ll(p), zoom: streetZoom(), pitch: hill ? 52 : 0, bearing: 0 }
    if (km(mapCenter(), p) > 25) view.flyTo({ ...options, duration: duration(1050) })
    else view.easeTo({ ...options, duration: duration(440) })
  }
}
export function mode(globe) {
  if (!view) return false
  if (globe) {
    terrain(false)
    view.flyTo({
      center: ll(point),
      zoom: Math.log2(Math.min(host.clientHeight, host.clientWidth - pad()) / 180),
      pitch: 0,
      bearing: 0,
      duration: duration(1750),
    })
  } else if (zoom() < 10 || (view.isMoving() && planet))
    view.flyTo({ center: ll(point), zoom: streetZoom(), duration: duration(1500), pitch: 0, bearing: 0 })
  return globe
}
export function north() {
  view?.resetNorth({ duration: duration(380) })
}
export function rotate(n) {
  view?.rotateTo(view.getBearing() - (n * 180) / Math.PI, { duration: duration(340) })
}
export function step(n) {
  const change = n === 2 ? -1.6 : n < 1 ? 1 : -1
  if (view) view.zoomTo(zoom() + change, { duration: duration(310) })
  else flat?.setZoom(zoom() + change)
}
function terrain(enable) {
  if (!view || hill === enable) return
  hill = enable
  $('#tilt').classList.toggle('selected', enable)
  for (const k of ['shading', 'towers'])
    view.setLayoutProperty(k, 'visibility', enable ? 'visible' : 'none')
  view.setTerrain(enable ? { source: 'dem', exaggeration: 1.35 } : null)
}
export function tilt() {
  if (!view) return
  if (zoom() < 9) return notify('Zoom into a saved area first.')
  terrain(!hill)
  const center = view.getCenter()
  view.easeTo({ center, pitch: hill ? 55 : 0, bearing: hill ? -16 : 0, duration: duration(650) })
}
export function select(p, level = 15.25) {
  if (flat) {
    flat.setView([p.lat, p.lon], level)
    flat.panBy([-pad() / 2, 0], { animate: false })
    return
  }
  view?.flyTo({ center: ll(p), zoom: level, duration: duration(780) })
}
export function mapCenter() {
  if (view) return from(view.getCenter())
  if (flat)
    return from(flat.containerPointToLatLng([host.clientWidth / 2 + pad() / 2, host.clientHeight / 2]))
  return point
}
export function setConnections(value) {
  connections = value
  layout()
}
function project(p) {
  if (!flat && !view) return
  if (planet && km(mapCenter(), p) > 9200) return
  const v = view ? view.project(ll(p)) : flat.latLngToContainerPoint([p.lat, p.lon])
  return [v.x, v.y]
}
export function markers(list, click, icon) {
  overlay.replaceChildren()
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  overlay.append(svg)
  markersList = []
  for (const p of list) {
    if (p.kind === 'label' && !flat) continue
    const el = document.createElement(p.kind === 'label' ? 'span' : 'button')
    el.className = 'marker ' + p.kind + (p.selected ? ' picked' : '') + (p.compact ? ' compact' : '')
    el.title = p.name
    el.setAttribute('aria-label', p.name)
    if (p.kind !== 'label') {
      el.innerHTML = icon(p)
      el.onclick = () => click(p)
    }
    const name = document.createElement('span')
    name.textContent = p.name
    el.append(name)
    overlay.append(el)
    let path
    if (p.arc) {
      path = document.createElementNS(svg.namespaceURI, 'path')
      path.setAttribute('class', p.kind + (p.compact ? ' compact' : ''))
      svg.append(path)
    }
    markersList.push({ p, el, path })
  }
  layout()
}
function layout() {
  const W = host.clientWidth,
    H = host.clientHeight,
    z = zoom()
  const origin = project(point),
    blocks = []
  for (const { p, el, path } of markersList) {
    const [x, y] = project(p) || [-500, -500]
    const key = ['origin', 'incident', 'pin', 'road'].includes(p.kind)
    const label = p.kind === 'label',
      region = p.kind === 'region'
    const hidden =
      x < 0 ||
      y < 0 ||
      x > W ||
      y > H ||
      (!key && (region ? z > 10.5 : z < 10.5)) ||
      (!key &&
        !p.selected &&
        blocks.some(
          ([a, b]) =>
            Math.abs(a - x) < (region || label ? 115 : 24) &&
            Math.abs(b - y) < (region || label ? 50 : 23),
        ))
    el.hidden = hidden
    if (path)
      path.style.display = hidden || !origin || !(connections || p.selected || p.compact) ? 'none' : ''
    if (hidden) continue
    blocks.push([x, y])
    el.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-50%)'
    el.classList.toggle('west', x > W - 190)
    if (path && origin) {
      const [a, b] = origin,
        h = Math.min(170, Math.hypot(a - x, b - y) * 0.46)
      path.setAttribute(
        'd',
        'M' + a + ' ' + b + ' Q' + (a + x) / 2 + ' ' + ((b + y) / 2 - h) + ' ' + x + ' ' + y,
      )
    }
  }
}

import { saveLocation, savedRegions, downloadStatus, enabled } from './nearby.js'
import { esc, icon, icons, notify, pos, actions, state } from './ui.js'
import { resources } from './earth-data.js'
import { prepare, loadCatalog } from './packs.js'
import { km, packs, tiles } from './atlas.js'
import { dome, defaults } from './dome.js'

const base = new URL('./cesium/', import.meta.url).href
const home = [
  ['Amrita Vishwa Vidyapeetham, Coimbatore', 10.90364, 76.89966, 1350],
  ['Hyderabad, India', 17.385, 78.4867, 3200],
  ['New York, Midtown Manhattan', 40.7527, -73.9772, 1150],
  ['Mount Everest, Himalayas', 27.9881, 86.925, 7800],
  ['Tokyo, Japan', 35.6762, 139.6503, 7200],
  ['Antimeridian, Pacific', 0, 180, 600000],
].map(([name, lat, lon, range]) => ({ name, lat, lon, range, category: 'Landmark' }))
const presets = [
  [0.66, 4, 65, 64],
  [1, 2.4, 115, 128],
  [1.12, 1.8, 190, 256],
  [1.2, 1.25, 280, 512],
]
const option = (v, s, disabled = false) =>
  '<option value="' + esc(v) + '" ' + (disabled ? 'disabled' : '') + '>' + esc(s) + '</option>'
const key = (id, label, symbol, cls = 'e-key') =>
  '<button class="' +
  cls +
  '" id="e-' +
  id +
  '" title="' +
  label +
  '" aria-label="' +
  label +
  '">' +
  icon(symbol) +
  '<span>' +
  label +
  '</span></button>'
const markup = () => `
<div id="earth-view"></div>
<div class="e-head e-pane">${icon('search')}<input id="e-query" placeholder="Fly to a place or lat, lon" type="search" autocomplete="off" aria-label="Search Earth"/><div id="e-results" hidden class="e-results e-pane"></div></div>
<div class="e-tools">${key('layers', 'Layers', 'layers')}${key('home', 'Earth', 'earth')}${key('back', 'Map', 'map')}</div>
<div class="e-tool">
<button id="e-north" title="Face north"><b id="e-needle"></b><span>N</span></button>
<button id="e-plus" title="Zoom in (+)">${icon('plus')}</button>
<button id="e-minus" title="Zoom out (−)">${icon('minus')}</button>
<button id="e-tilt" title="Tilt view (T)">${icon('box')}</button>
<button id="e-orbit" title="Orbit (O)">${icon('rotate-cw')}</button>
<button id="e-pin" title="Inspect center (P)">${icon('map-pin')}</button>
</div>
<div class="e-options e-pane" hidden>
<div class="e-title">${icon('layers')} Earth layers <button id="e-close" aria-label="Close layers">${icon('x')}</button></div>
<label>Surface<select id="e-mode"></select></label>
<small id="e-summary"></small>
<small id="e-offline-area" role="status"></small>
<button class="link" data-do="regions">Manage offline maps</button>
<label id="e-pack-label" hidden>Installed models & terrain<select id="e-pack"></select></label>
<div class="row"><label>Quality<select id="e-quality">${['Low', 'Medium', 'High', 'Ultra'].map((x, i) => option(i, x)).join('')}</select></label>
<label>Cache target, MB<input type="number" min="48" max="768" step="16" id="e-mb"></label></div>
<label>Sun time · <span id="e-utc"></span><input id="e-time" type="range" min="0" max="23" step="1"></label>
<label><input type="checkbox" id="e-light"> Sunlight and shadows</label>
<label><input type="checkbox" id="e-detail" checked> Nearby buildings and trees</label>
<label><input type="checkbox" id="e-stats"> Performance diagnostics</label>
<details><summary>Detail distances & controls</summary><label>Priority bands in metres<input id="e-bands" value="200,500,2000,5000,20000"></label><small>Drag to move. Ctrl-drag or use two fingers to tilt and turn. Use arrows, + / −, T for tilt, O for orbit and Home for Earth. Right-click to inspect.</small></details>
<small>Historical imagery and terrain. Building shapes and heights may be approximate. Roofs, façades, road materials and individual trees are illustrative.</small>
<button class="link" data-do="credits">Sources and credits</button>
</div>
<div class="e-info e-pane" hidden></div>
<div class="e-foot">${key('sos', 'Send SOS', 'radio-tower', 'sos')}${key('gps', 'Use my location', 'locate-fixed')}${key('explore', 'Explore', 'compass')}</div>
<div class="e-source" role="status"><strong id="e-source">Offline Earth</strong><small id="e-status">Loading local terrain…</small></div>
<output class="e-diag" hidden></output>`
async function runtime() {
  if (!window.Cesium) {
    window.CESIUM_BASE_URL = base
    await new Promise((resolve, reject) => {
      const tag = document.createElement('script')
      tag.src = base + 'Cesium.js'
      tag.onload = resolve
      tag.onerror = reject
      document.head.append(tag)
    })
  }
  return window.Cesium
}
export async function mount(host, bridge) {
  const C = await runtime()
  const settings = await fetch('./api/earth', { cache: 'no-store', signal: AbortSignal.timeout(2500) })
    .then((r) => r.json())
    .catch(() => ({ layers: [] }))
  const [data, natural, world] = await Promise.all([
    resources(C, settings),
    C.TileMapServiceImageryProvider.fromUrl(base + 'Assets/Textures/NaturalEarthII/', {
      credit: 'Natural Earth II',
    }),
    prepare(),
  ])
  host.innerHTML = markup()
  const q = (s) => host.querySelector(s),
    el = (id) => q('#e-' + id),
    options = q('.e-options'),
    info = q('.e-info'),
    diag = q('.e-diag')
  const viewer = new C.Viewer(q('#earth-view'), {
    baseLayer: new C.ImageryLayer(natural),
    baseLayerPicker: false,
    geocoder: false,
    sceneModePicker: false,
    scene3DOnly: true,
    animation: false,
    timeline: false,
    homeButton: false,
    navigationHelpButton: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    requestRenderMode: true,
    maximumRenderTimeChange: Infinity,
    shouldAnimate: false,
    msaaSamples: 2,
    showRenderLoopErrors: false,
    contextOptions: { webgl: { alpha: false, powerPreference: 'high-performance' } },
  })
  const scene = viewer.scene,
    cam = viewer.camera,
    globe = scene.globe,
    controller = scene.screenSpaceCameraController
  const rad = C.Math.toRadians,
    deg = C.Math.toDegrees,
    origin = C.Cartesian3.fromDegrees,
    scheme = new C.GeographicTilingScheme()
  const life = new AbortController(),
    listen = (obj, name, fn) => obj.addEventListener(name, fn, { signal: life.signal })
  const cleanup = [],
    on = (event, fn) => cleanup.push(event.addEventListener(fn))
  const request = () => {
    if (!dead) scene.requestRender()
  }
  let dead = false,
    watch = null,
    follow = false,
    travel = false,
    orbit = false,
    active,
    marker,
    gpsMark,
    generation = 0,
    move = 0,
    loaded = 0,
    pending = 0,
    shown = 0
  let mode = 'offline',
    source = 'Natural Earth II',
    quality = innerWidth < 800 || navigator.deviceMemory <= 4 ? 0 : 1,
    mb = presets[quality][3],
    bands = defaults
  let remote,
    overlay,
    custom,
    xyz,
    night = false,
    lastFocus,
    failMsg = '',
    session = 0,
    frame = 0,
    avg = 0,
    frameStart = 0,
    adjust = 1
  const imagery = viewer.imageryLayers,
    satellite = data.satellite()
  const nasa = satellite ? imagery.addImageryProvider(satellite) : null
  let shade = imagery.addImageryProvider(data.relief())
  let localTerrain = data.terrain()
  const earth = dome(C, viewer, data)
  viewer.terrainProvider = localTerrain
  const controls = viewer.screenSpaceEventHandler
  controls.removeInputAction(C.ScreenSpaceEventType.LEFT_DOUBLE_CLICK)
  controller.minimumZoomDistance = 12
  controller.maximumZoomDistance = 45000000
  controller.enableCollisionDetection = true
  controller.inertiaZoom = 0.71
  controller.inertiaSpin = 0.78
  globe.showGroundAtmosphere = true
  globe.showWaterEffect = true
  globe.depthTestAgainstTerrain = true
  globe.preloadAncestors = true
  globe.preloadSiblings = false
  scene.fog.enabled = true
  scene.fog.density = 0.000085
  if (scene.skyAtmosphere) scene.skyAtmosphere.show = true
  scene.postProcessStages.fxaa.enabled = true
  if (settings.ion) C.Ion.defaultAccessToken = settings.ion
  function light() {
    const t = Number(el('time').value),
      date = new Date()
    date.setUTCHours(t, 0, 0, 0)
    el('utc').textContent = String(t).padStart(2, '0') + ':00 UTC'
    viewer.clock.currentTime = C.JulianDate.fromDate(date)
    globe.enableLighting = night || el('light').checked
    viewer.shadows = globe.enableLighting && quality >= 2 && !night
    globe.dynamicAtmosphereLighting = true
    globe.dynamicAtmosphereLightingFromSun = globe.enableLighting
    for (const layer of [imagery.get(0), nasa])
      if (layer) {
        layer.brightness = night ? 0.36 : 1.05
        layer.saturation = night ? 0.45 : 1.08
      }
    request()
  }
  function tune() {
    quality = Number(el('quality').value)
    mb = Math.min(768, Math.max(48, Number(el('mb').value) || 128))
    el('mb').value = mb
    const [res, sse, cache] = presets[quality]
    globe.tileCacheSize = Math.min(cache, Math.round(mb * 1.4))
    globe.maximumScreenSpaceError = sse
    viewer.resolutionScale = res * adjust
    data.limit(mb)
    if (remote) {
      remote.cacheBytes = mb * 1048576
      remote.maximumScreenSpaceError = sse * 5
    }
    if (custom?.cacheBytes !== undefined) custom.cacheBytes = mb * 1048576
    earth.clear()
    light()
  }
  el('quality').value = quality
  el('mb').value = mb
  el('time').value = new Date().getUTCHours()
  el('quality').onchange = () => {
    adjust = 1
    el('mb').value = presets[Number(el('quality').value)][3]
    tune()
  }
  el('mb').onchange = tune
  el('time').oninput = () => {
    el('light').checked = true
    light()
  }
  el('light').onchange = light
  el('stats').onchange = () => {
    diag.hidden = !el('stats').checked
  }
  el('bands').onchange = () => {
    const b = el('bands').value.split(',').map(Number)
    if (b.length === 5 && b.every((n, i) => Number.isFinite(n) && n > (b[i - 1] || 0) && n <= 200000)) {
      bands = b
      earth.clear()
    } else {
      el('bands').value = bands.join(',')
      notify('Enter five increasing distances in metres.')
    }
  }
  tune()
  function label(p, name, color = '#63f2d3') {
    return viewer.entities.add({
      position: origin(p.lon, p.lat, p.h || 0),
      point: {
        pixelSize: 12,
        color: C.Color.fromCssColorString(color),
        outlineColor: C.Color.WHITE,
        outlineWidth: 2,
        heightReference: C.HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: 50000000,
      },
      label: {
        text: name,
        font: 'bold 14px Arial',
        fillColor: C.Color.WHITE,
        showBackground: true,
        backgroundColor: C.Color.fromCssColorString('#102030dd'),
        pixelOffset: new C.Cartesian2(0, -29),
        heightReference: C.HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: 50000000,
      },
    })
  }
  const emergency = []
  for (const place of [...bridge.places.slice(0, 8), ...bridge.roads.filter((x) => !x.service)].filter(
    (p) => Number.isFinite(p.lat) && Number.isFinite(p.lon),
  )) {
    const m = label(place, place.name || 'Road report', '#ff746b')
    m.label.distanceDisplayCondition = m.point.distanceDisplayCondition = new C.DistanceDisplayCondition(
      0,
      10000,
    )
    emergency.push({ m, place })
  }
  function cleanupMode() {
    if (overlay) imagery.remove(overlay)
    if (xyz) imagery.remove(xyz)
    xyz = null
    if (remote) scene.primitives.remove(remote)
    if (custom) scene.primitives.remove(custom)
    remote = overlay = custom = null
    globe.show = true
    viewer.entities.show = true
    imagery.get(0).show = true
    if (nasa) nasa.show = true
    viewer.terrainProvider = localTerrain
    earth.set(false)
  }
  function layerMenu() {
    const offline = !navigator.onLine || !settings.ion
    el('mode').innerHTML = [
      option('offline', 'Offline · Natural Earth II'),
      option('satellite', 'Satellite · NASA + Sentinel-2', !nasa),
      option('terrain', 'Terrain · local elevations'),
      option('road', 'Roads · local vectors'),
      option('hybrid', 'Hybrid · satellite + roads', !nasa),
      option('night', 'Night · simulated lighting'),
      option('depth', 'Bathymetry · local relief'),
      option('ion', 'Cesium · satellite + 3D', offline),
      option('ocean', 'Cesium · world bathymetry', offline),
      option('google', 'Google · photorealistic 3D', !navigator.onLine || !settings.google),
    ].join('')
    el('mode').value = mode
    el('summary').textContent = !navigator.onLine
      ? 'Offline · installed maps available.'
      : !settings.google || !settings.ion
        ? 'Streaming needs restricted client keys. Unavailable layers are dimmed.'
        : 'Streaming sends map requests to the selected provider.'
  }
  const installed = settings.layers.filter((x) => x.kind !== 'vector')
  el('pack-label').hidden = !installed.length
  el('pack').innerHTML =
    option('', 'Bundled layers') + installed.map((p) => option(p.id, p.id + ' · ' + p.kind)).join('')
  function fallback(id, message) {
    if (dead || generation !== id) return
    setLayer('offline', message)
  }
  async function setLayer(value, message = '') {
    tour = false
    const id = ++generation
    const isStream = ['ion', 'ocean', 'google'].includes(value)
    if (isStream && (!navigator.onLine || !(value === 'google' ? settings.google : settings.ion)))
      return fallback(id, 'Stream unavailable · local globe')
    mode = value
    failMsg = message
    night = value === 'night'
    el('mode').value = value
    el('query').value = ''
    el('results').hidden = true
    el('query').placeholder = value === 'google' ? 'Enter lat, lon' : 'Fly to a place or lat, lon'
    el('pack').disabled = isStream
    el('detail').disabled = isStream
    cleanupMode()
    if (nasa) nasa.show = value !== 'offline'
    if (night) el('time').value = (24 - Math.round(ground().lon / 15)) % 24
    shade.show = ['hybrid', 'terrain', 'road', 'night'].includes(value)
    if (value === 'depth') viewer.terrainProvider = data.terrain(true)
    source =
      {
        offline: 'Natural Earth II',
        satellite: 'NASA Blue Marble',
        road: 'Roads',
        terrain: 'Relief · Mapzen',
        hybrid: 'Hybrid · NASA + OSM',
        depth: 'Seafloor · Mapzen',
        night: 'Night · simulated',
      }[value] || 'Connecting…'
    if (['hybrid', 'road', 'night', 'satellite'].includes(value)) {
      overlay = imagery.addImageryProvider(data.drape(value))
      overlay.alpha = value === 'road' ? 1 : 0.97
    }
    if (value === 'google') {
      info.hidden = true
      if (marker) viewer.entities.remove(marker)
      marker = null
      active = null
      viewer.entities.show = false
      searchResults = []
    }
    light()
    const opts = {
      cacheBytes: mb * 1048576,
      maximumCacheOverflowBytes: mb * 262144,
      maximumScreenSpaceError: presets[quality][1] * 5,
      preloadFlightDestinations: false,
      preloadWhenHidden: false,
      showCreditsOnScreen: true,
    }
    const error = () => fallback(id, 'Coverage unavailable · local globe')
    const mountTiles = (t) => {
      if (id !== generation || dead) {
        t.destroy()
        return false
      }
      t.tileFailed.addEventListener(error)
      remote = scene.primitives.add(t)
      return true
    }
    try {
      if (value === 'google') {
        const t = await C.createGooglePhotorealistic3DTileset(
          { onlyUsingWithGoogleGeocoder: true, key: settings.google },
          opts,
        )
        if (!mountTiles(t)) return
        globe.show = false
        source = 'Google Photorealistic 3D Tiles'
      } else if (value === 'ion' || value === 'ocean') {
        const terrain = await (value === 'ocean'
          ? C.createWorldBathymetryAsync({ requestVertexNormals: true })
          : C.createWorldTerrainAsync({ requestVertexNormals: true, requestWaterMask: true }))
        if (id !== generation || dead) return
        terrain.errorEvent.addEventListener(error)
        viewer.terrainProvider = terrain
        if (value === 'ion') {
          const im = await C.createWorldImageryAsync({
            style: C.IonWorldImageryStyle.AERIAL_WITH_LABELS,
          })
          if (id !== generation || dead) return
          im.errorEvent.addEventListener(error)
          overlay = imagery.addImageryProvider(im)
          if (!mountTiles(await C.createOsmBuildingsAsync(opts))) return
          source = 'Cesium · World Terrain + OSM'
        } else source = 'Cesium World Bathymetry'
      } else {
        const pack = installed.find((x) => x.id === el('pack').value)
        if (pack) {
          const root = new URL('./earth-data/' + pack.id + '/', import.meta.url).href
          if (pack.kind === 'terrain') {
            const t = await C.CesiumTerrainProvider.fromUrl(root + 'content/', {
              requestVertexNormals: true,
              requestWaterMask: true,
            })
            if (id !== generation || dead) return
            viewer.terrainProvider = t
          } else if (pack.kind === 'tiles') {
            if (!mountTiles(await C.Cesium3DTileset.fromUrl(root + 'content/tileset.json', opts))) return
          } else if (pack.kind === 'model') {
            const matrix = C.Transforms.headingPitchRollToFixedFrame(
              origin(pack.lon, pack.lat, pack.altitude || 0),
              new C.HeadingPitchRoll(rad(pack.heading || 0), 0, 0),
            )
            const m = await C.Model.fromGltfAsync({
              url: root + 'model.glb',
              modelMatrix: matrix,
              scale: pack.scale || 1,
              credit: pack.attribution,
            })
            if (id !== generation || dead) {
              m.destroy()
              return
            }
            custom = scene.primitives.add(m)
          } else if (pack.kind === 'xyz') {
            xyz = imagery.addImageryProvider(
              new C.UrlTemplateImageryProvider({
                url: root + 'content/{z}/{x}/{y}.png',
                maximumLevel: pack.maxzoom ?? 12,
                credit: pack.attribution,
              }),
              nasa ? 2 : 1,
            )
          }
          source += ' · ' + pack.attribution
        }
        earth.set(el('detail').checked && !remote && !custom && !['depth', 'satellite'].includes(mode))
      }
      request()
    } catch {
      if (id === generation) el('pack').value = ''
      error()
    }
  }
  el('detail').onchange = () => setLayer(mode)
  el('mode').onchange = () => setLayer(el('mode').value)
  el('pack').onchange = () => setLayer(mode)
  listen(window, 'offline', () => {
    if (['ion', 'google', 'ocean'].includes(mode)) setLayer('offline', 'Connection lost · local globe')
    layerMenu()
  })
  listen(window, 'online', layerMenu)
  const input = el('query'),
    results = el('results')
  let searchResults = []
  const directory = [
    ...home,
    ...bridge.saved,
    ...packs,
    ...bridge.places,
    ...world.features
      .filter((f) => f.geometry.type === 'Point')
      .map((f) => ({
        name: f.properties.name,
        lon: f.geometry.coordinates[0],
        lat: f.geometry.coordinates[1],
        category: f.properties.kind,
      })),
  ]
  let localSearch = []
  async function refreshDirectory() {
    const items = savedRegions()
    const catalogs = await Promise.all(items.map((v) => loadCatalog(v.name)))
    if (!dead) localSearch = [...items, ...catalogs.flatMap((v) => v.search)]
  }
  refreshDirectory()
  listen(window, 'rr-area-change', async () => {
    refreshDirectory()
    data.refresh()
    earth.clear()
    localTerrain = data.terrain()
    const visible = shade.show
    const idx = imagery.indexOf(shade)
    imagery.remove(shade)
    shade = imagery.addImageryProvider(data.relief(), Math.max(1, idx))
    shade.show = visible
    if (!['google', 'ocean', 'ion'].includes(mode) && !el('pack').value) {
      await setLayer(mode)
      if (follow && state.gps && !dead) fly({ ...state.gps, range: 1550 }, true)
    }
    request()
  })
  for (const region of packs) loadCatalog(region.name).then((x) => directory.push(...x.search))
  function search() {
    const text = input.value.toLowerCase().trim(),
      [lat, lon] = text.split(',').map(Number)
    const numeric = /^[-+.\d]/.test(text)
    const valid =
      /^[+-]?(?:\d+\.?\d*|\.\d+)\s*,\s*[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lon) <= 180
    searchResults = valid
      ? [{ name: 'Coordinates', lat, lon }]
      : numeric || mode === 'google'
        ? []
        : directory
            .concat(localSearch)
            .filter((p) => text.split(/\s+/).every((v) => p.name?.toLowerCase().includes(v)))
            .slice(0, 10)
    results.innerHTML =
      searchResults
        .map(
          (p, i) =>
            '<button data-choice="' +
            i +
            '">' +
            esc(p.name) +
            '<small>' +
            esc(p.category || 'Local point') +
            ' · ' +
            pos(p) +
            '</small></button>',
        )
        .join('') ||
      '<p style="padding:12px">' +
        (numeric || mode === 'google'
          ? 'Enter latitude (±90), longitude (±180).'
          : 'No local matches. Try coordinates.') +
        '</p>'
    results.hidden = false
    options.hidden = true
  }
  input.oninput = input.onfocus = search
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && searchResults[0]) choose(searchResults[0])
    if (e.key === 'Escape') results.hidden = true
  }
  results.onclick = (e) => {
    const b = e.target.closest('button')
    if (b) choose(searchResults[Number(b.dataset.choice)])
  }
  el('layers').onclick = () => {
    results.hidden = true
    options.hidden = !options.hidden
  }
  el('close').onclick = () => {
    options.hidden = true
  }
  const centerPixel = () => new C.Cartesian2(scene.canvas.clientWidth / 2, scene.canvas.clientHeight / 2)
  function ground(pixel = centerPixel()) {
    const ray = cam.getPickRay(pixel)
    const spot = ray && globe.show ? globe.pick(ray, scene) : null
    const point = spot || cam.pickEllipsoid(pixel)
    const c = point ? C.Cartographic.fromCartesian(point) : cam.positionCartographic
    return { lon: deg(c.longitude), lat: deg(c.latitude), h: point ? c.height : 0 }
  }
  function distance(p) {
    return C.Cartesian3.distance(cam.positionWC, origin(p.lon, p.lat, p.h || 0))
  }
  function orient(p, pitch, heading, range, seconds = 0.8) {
    tour = false
    const at = origin(p.lon, p.lat, p.h || 0)
    const offset = new C.HeadingPitchRange(heading, rad(pitch), Math.max(35, range))
    cam.cancelFlight()
    travel = true
    const done = () => {
      travel = false
      request()
    }
    cam.flyToBoundingSphere(new C.BoundingSphere(at, 1), {
      offset,
      duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : seconds,
      complete: done,
      cancel: done,
    })
  }
  function orbiting(on) {
    orbit = on
    el('orbit').classList.toggle('e-on', on)
    request()
  }
  function stop() {
    session++
    if (watch !== null) navigator.geolocation?.clearWatch(watch)
    watch = null
    follow = false
    el('gps').querySelector('span').textContent = 'Use my location'
    el('gps').classList.remove('e-on')
    el('explore').classList.add('e-on')
  }
  function explore() {
    tour = false
    stop()
    move++
    cam.cancelFlight()
    orbiting(false)
    travel = false
  }
  async function fly(p, tracking = false) {
    const seq = ++move
    const h = mode === 'google' ? 0 : await data.height(p).catch(() => 0)
    if (dead || seq !== move) return
    p = { ...p, h }
    const dist = distance(p)
    const target = p.range || (p.category === 'country' ? 1400000 : 2100)
    orient(
      p,
      target > 50000 ? -89 : p.range === 7800 ? -29 : p.range === 1150 ? -31 : -48,
      tracking ? cam.heading : rad(15),
      target,
      tracking && dist < 50000 ? 0.45 : dist > 200000 ? 3.1 : 1.35,
    )
  }
  // Revisit the campus from its mapped centre. The same gesture controls
  // used for exploring the globe can interrupt the low-altitude orbit.
  let tour = false
  async function campus(p) {
    explore()
    const seq = move
    info.firstChild.click()
    const h = await data.height(p)
    if (dead || move !== seq) return
    const center = origin(p.lon, p.lat, h)
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    tour = true
    const start = performance.now()
    function advance(now) {
      if (dead || !tour || move !== seq) return
      const v = reduced ? 1 : Math.min(1, Math.max(0, (now - start) / 15500))
      const ease = (x) => x * x * (3 - 2 * x)
      const t = ease(Math.min(1, v * 1.72)),
        s = ease(v),
        w = ease(Math.max(0, (v - 0.64) / 0.36))
      cam.lookAt(
        center,
        new C.HeadingPitchRange(rad(15 - 83 * s), rad(-48 + 38 * t - 4 * w), 1350 - 963 * t + 495 * w),
      )
      cam.lookAtTransform(C.Matrix4.IDENTITY)
      request()
      if (v < 1) requestAnimationFrame(advance)
      else tour = false
    }
    requestAnimationFrame(advance)
  }
  function details(p) {
    active = p
    if (marker) viewer.entities.remove(marker)
    marker = label(p, p.name || 'Selected point')
    if (mode === 'google') marker.show = false
    info.innerHTML =
      '<button title="Dismiss">' +
      icon('x') +
      '</button><h2>' +
      esc(p.name) +
      '</h2><small>' +
      pos(p) +
      ' · ' +
      esc(p.category || 'Selected point') +
      '</small>' +
      (p.range === 1350 && p.name?.startsWith('Amrita') && !['ion', 'ocean', 'google'].includes(mode)
        ? '<button class="link" id="e-campus">Campus flyover</button><br>'
        : '') +
      '<button class="link" id="e-open">Open on emergency map ' +
      icon('arrow-right') +
      '</button>'
    info.hidden = false
    info.firstChild.onclick = () => {
      info.hidden = true
      if (marker) viewer.entities.remove(marker)
      marker = null
    }
    if (el('campus')) el('campus').onclick = () => campus(p)
    el('open').onclick = () => {
      dispose()
      bridge.select(p)
    }
    icons()
    request()
  }
  function choose(p) {
    explore()
    results.hidden = true
    input.blur()
    input.value = ''
    details(p)
    fly(p)
  }
  el('gps').onclick = () => {
    if (follow) {
      stop()
      return
    }
    if (!navigator.geolocation) return notify('GPS needs a secure connection. Try coordinates.')
    explore()
    follow = true
    failMsg = ''
    const token = ++session
    el('gps').querySelector('span').textContent = 'Stop following'
    el('gps').classList.add('e-on')
    el('explore').classList.remove('e-on')
    const failed = () => {
      if (token !== session) return
      stop()
      failMsg = 'GPS unavailable · search or enter coordinates'
    }
    watch = navigator.geolocation.watchPosition(
      (r) => {
        if (token !== session || dead || !follow) return
        const p = {
          lat: r.coords.latitude,
          lon: r.coords.longitude,
          accuracy: Math.ceil(r.coords.accuracy),
          fix: new Date(r.timestamp).toISOString(),
        }
        const old = state.gps
        state.gps = p
        saveLocation(p)
        state.selected = null
        if (gpsMark) viewer.entities.remove(gpsMark)
        gpsMark = label(p, 'GPS ±' + p.accuracy + ' m', '#338dff')
        el('gps').querySelector('span').textContent = 'Stop · ±' + p.accuracy + ' m'
        if (!old || km(old, p) > 0.004 || !travel)
          fly({ ...p, range: Math.min(3000, Math.max(400, distance(ground()))) }, true)
      },
      failed,
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 18000 },
    )
  }
  el('explore').onclick = explore
  el('back').onclick = () => dispose()
  el('sos').onclick = () => {
    stop()
    actions.sos()
  }
  function zoom(direction) {
    tour = false
    const d = distance(ground())
    if (direction > 0) cam.zoomIn(Math.max(0, Math.min(d * 0.44, cam.positionCartographic.height - 20)))
    else cam.zoomOut(d * 0.58)
    request()
  }
  el('plus').onclick = () => zoom(1)
  el('minus').onclick = () => zoom(-1)
  function reset(first = false) {
    explore()
    info.hidden = true
    const target = mode === 'google' ? { lon: 0, lat: 15 } : bridge.point
    cam.flyTo({
      destination: origin(
        target.lon,
        Math.max(-82, Math.min(82, target.lat)),
        innerWidth < 720 ? 22500000 : 18700000,
      ),
      orientation: { heading: 0, pitch: -Math.PI / 2, roll: 0 },
      duration: first ? 0 : 2,
    })
    request()
  }
  el('home').onclick = () => reset()
  el('north').onclick = () => {
    const p = ground()
    orient(p, deg(cam.pitch), 0, distance(p))
  }
  el('tilt').onclick = () => {
    const p = ground()
    orient(p, cam.pitch < rad(-60) ? -39 : -89, cam.heading, distance(p))
  }
  el('orbit').onclick = () => {
    tour = false
    stop()
    orbiting(!orbit)
    lastFocus = ground()
  }
  el('pin').onclick = () => details({ ...ground(), name: 'Center point' })
  controls.setInputAction((e) => {
    if (mode === 'google') return
    const m = scene.pick(e.position)?.id
    const hit = emergency.find((a) => a.m === m)
    if (hit) details(hit.place)
    else if (m === marker && active) details(active)
  }, C.ScreenSpaceEventType.LEFT_CLICK)
  controls.setInputAction((e) => {
    if (mode !== 'google') details({ ...ground(e.position), name: 'Dropped pin' })
  }, C.ScreenSpaceEventType.RIGHT_CLICK)
  listen(scene.canvas, 'pointerdown', () => {
    explore()
    options.hidden = results.hidden = true
    input.blur()
  })
  listen(scene.canvas, 'wheel', () => {
    tour = false
    if (orbit) orbiting(false)
  })
  listen(window, 'keydown', (e) => {
    if (
      e.target.matches('input,select,textarea') ||
      document.querySelector('dialog[open]') ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return
    const action = {
      '+': 'plus',
      '=': 'plus',
      '-': 'minus',
      Home: 'home',
      t: 'tilt',
      o: 'orbit',
      p: 'pin',
      Escape: 'back',
    }[e.key]
    if (action) {
      el(action).click()
      e.preventDefault()
      return
    }
    const dir = {
      ArrowLeft: 'moveLeft',
      ArrowRight: 'moveRight',
      ArrowUp: 'moveUp',
      ArrowDown: 'moveDown',
    }[e.key]
    if (dir) {
      explore()
      cam[dir](distance(ground()) * 0.055)
      request()
      e.preventDefault()
    }
  })
  on(globe.tileLoadProgressEvent, (n) => {
    pending = n
  })

  on(scene.renderError, () => {
    if (!dead) {
      dispose()
      notify('3D renderer stopped. The emergency map is available.')
    }
  })
  on(scene.preRender, () => {
    const now = performance.now()
    if (frameStart && now - frameStart < 350)
      avg = avg ? avg * 0.85 + (now - frameStart) * 0.15 : now - frameStart
    frameStart = now
    frame++
    if (orbit && lastFocus) {
      const p = lastFocus
      if (cam.positionCartographic.height > 3000000) cam.rotateRight(0.0025)
      else {
        cam.lookAt(
          origin(p.lon, p.lat, p.h || 0),
          new C.HeadingPitchRange(cam.heading + 0.004, Math.max(rad(-78), cam.pitch), distance(p)),
        )
        cam.lookAtTransform(C.Matrix4.IDENTITY)
      }
      request()
    }
  })
  function pulse() {
    if (dead || document.hidden) return
    if (diag.hidden === false || orbit) request()
    const p = ground(),
      h = Math.max(0, cam.positionCartographic.height - (p.h || 0))
    const center = follow && state.gps ? state.gps : p
    const alt = Math.max(0, h)
    if (!travel)
      earth.update(center, { night, alt, quality, speed: 0, mb, fov: cam.frustum.fov || 1, bands })
    const [tx, ty] = tiles(p, 14).map(Math.floor)
    const local = data.has('roads', 14, tx, ty)
    const status =
      failMsg ||
      (follow
        ? 'Following GPS'
        : mode === 'google' || mode === 'ion' || mode === 'ocean'
          ? 'Streaming'
          : alt > 200000
            ? 'World overview'
            : local
              ? el('detail').checked && mode !== 'satellite' && mode !== 'depth'
                ? 'Illustrative buildings & trees'
                : 'Regional coverage'
              : data.archive
                ? 'Installed vector archive'
                : 'Overview only · no local streets')
    el('source').textContent =
      (alt < 30000 && data.landscape.sourceAt(p) && ['hybrid', 'satellite'].includes(mode)
        ? mode === 'hybrid'
          ? 'Sentinel-2 + OSM'
          : 'Sentinel-2 · 2021'
        : source) +
      '  ·  ' +
      (alt > 1000
        ? (alt / 1000).toLocaleString('en', { maximumFractionDigits: 1 }) + ' km'
        : Math.round(alt) + ' m')
    el('status').textContent = follow && enabled() && !failMsg ? downloadStatus() : status
    el('offline-area').textContent = downloadStatus()
    el('needle').style.transform = 'rotate(' + -deg(cam.heading) + 'deg)'
    const s = earth.stats
    loaded = globe._surface?._tileReplacementQueue?.count || 0
    shown = globe._surface?._tilesToRender?.length || 0
    const metrics = {
      frame,
      ms: Math.round(avg * 10) / 10,
      loaded,
      shown,
      pending: pending + data.stats.pending,
      source: el('source').textContent.split('  ·  ')[0],
      band: s.band,
      models: s.models,
      trees: s.trees,
      active: s.tiles,
      blocks: data.count(),
      errors: data.stats.errors,
      world: data.stats.world,
      quality,
      mode,
      follow,
      alt: Math.round(alt),
      scale: viewer.resolutionScale,
    }
    diag.dataset.metrics = JSON.stringify(metrics)
    if (!diag.hidden)
      diag.textContent = [
        source,
        Math.round(1000 / (avg || 1000)) + ' FPS · ' + avg.toFixed(1) + ' ms',
        loaded + ' cached · ' + shown + ' drawn · ' + metrics.pending + ' pending',
        'Band ' + (s.band + 1) + ' · ' + s.models + ' buildings · ' + s.trees + ' trees',
        data.count().join('/') + ' blocks / DEM / vectors',
        mb + ' MB target · ' + viewer.resolutionScale.toFixed(2) + '×',
      ].join('\n')
  }
  let lastFrames = 0
  const auto = setInterval(() => {
    if (frame - lastFrames > 5 && avg) {
      adjust = avg > 30 ? Math.max(0.89, adjust - 0.06) : avg < 18 ? Math.min(1, adjust + 0.035) : adjust
      viewer.resolutionScale = presets[quality][0] * adjust
    }
    lastFrames = frame
  }, 1800)
  const timer = setInterval(pulse, 260)
  listen(document, 'visibilitychange', () => {
    if (document.hidden) {
      stop()
      orbiting(false)
    }
  })
  function dispose() {
    if (dead) return
    dead = true
    generation++
    move++
    stop()
    clearInterval(timer)
    clearInterval(auto)
    life.abort()
    for (const unsubscribe of cleanup) unsubscribe()
    earth.dispose()
    data.dispose()
    const gl = scene.canvas.getContext('webgl2')
    const contextId = scene.context?.id
    if (!viewer.isDestroyed()) {
      viewer.entities.removeAll()
      viewer.destroy()
    }
    // 1.148.1's widget leaves the input handler and shared grid buffers
    // referencing the destroyed canvas. Only unlink this context's buffers.
    if (!controls.isDestroyed()) controls.destroy()
    if (contextId) {
      for (const size of [16, 33, 65]) {
        for (const grid of [
          C.TerrainProvider.getRegularGridAndSkirtIndicesAndEdgeIndices?.(size, size),
          C.TerrainProvider.getRegularGridIndicesAndEdgeIndices?.(size, size),
        ]) {
          if (grid?.indices.indexBuffers) delete grid.indices.indexBuffers[contextId]
        }
      }
    }
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    directory.length = 0
    searchResults.length = 0
    host.replaceChildren()
    host.hidden = true
    bridge.onClose()
  }
  icons()
  layerMenu()
  reset(true)
  if (bridge.preview) marker = label(bridge.point, 'Preview · ' + bridge.point.name)
  else marker = label(bridge.point, bridge.point.fix ? 'Last GPS fix' : 'Map location')
  if (bridge.preview) marker.label.distanceDisplayCondition = new C.DistanceDisplayCondition(0, 6000000)
  await setLayer(nasa ? 'hybrid' : 'offline')
  return { dispose, visit: (p) => choose({ ...p, range: 1500, category: 'Saved area' }) }
}

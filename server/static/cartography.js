// ReliefRank's street style, based on the OpenMapTiles vector schema.
const water = '#9ed9f6'
const land = '#f5f3ee'
const lookup = ['get', 'class']
const name = ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']]
const ramp = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops]
const classes = (...k) => ['in', lookup, ['literal', k]]
const kind = (k) => ['==', ['get', 'kind'], k]
const rounded = { 'line-join': 'round', 'line-cap': 'round' }
function words(size, other = {}) {
  return {
    'text-field': name,
    'text-font': ['Noto Sans Regular'],
    'text-size': size,
    'text-padding': 4,
    'text-max-width': 10,
    ...other,
  }
}
function ink(color, halo = 1.6) {
  return { 'text-color': color, 'text-halo-color': 'rgba(255,255,255,.94)', 'text-halo-width': halo }
}
export function style(world) {
  const layers = []
  function add(id, type, src, paint, more = {}) {
    const [source, sl] = src.split('/')
    if (!more.filter) delete more.filter
    layers.push({
      id,
      type,
      ...(source ? { source } : {}),
      ...(sl ? { 'source-layer': sl } : {}),
      paint,
      ...more,
    })
  }
  const fill = (id, src, color, filter, minzoom = 0) =>
    add(id, 'fill', src, { 'fill-color': color }, { filter, minzoom })
  const line = (id, src, color, width, filter, minzoom = 0, extra = {}) =>
    add(
      id,
      'line',
      src,
      { 'line-color': color, 'line-width': width, ...extra },
      { filter, minzoom, layout: rounded },
    )
  const text = (id, src, size, color, minzoom, filter, layout = {}, other = {}) =>
    add(id, 'symbol', src, ink(color), { minzoom, filter, layout: words(size, layout), ...other })
  add('sea', 'background', '', { 'background-color': water })
  fill('land', 'world', land, kind('countries'))
  fill('lakes', 'world', water, kind('lakes'), 3)
  line('rivers', 'world', water, 1.2, kind('rivers'), 4)
  line('borders', 'world', '#abb2b7', 0.8, kind('countries'))
  add(
    'earth',
    'raster',
    'earth',
    { 'raster-opacity': ramp(2.5, 1, 4.8, 0), 'raster-fade-duration': 0 },
    { maxzoom: 4.8 },
  )
  // An opaque tile footprint replaces the coarser world coastline inside a saved region.
  fill('saved-land', 'area/footprint', land, undefined, 5)
  fill(
    'natural',
    'area/landcover',
    [
      'match',
      lookup,
      'wood',
      '#b9e4c4',
      'grass',
      '#ccebc9',
      'wetland',
      '#c0dfd2',
      'farmland',
      '#e7edce',
      '#deebd8',
    ],
    undefined,
    5,
  )
  fill(
    'town',
    'area/landuse',
    [
      'match',
      lookup,
      'residential',
      '#f1f2ee',
      'industrial',
      '#e7e6eb',
      'commercial',
      '#f5e9da',
      'retail',
      '#f6ebd7',
      'hospital',
      '#fce3df',
      'school',
      '#f3ebdc',
      'cemetery',
      '#cce4cb',
      'park',
      '#c5eaca',
      land,
    ],
    undefined,
    6,
  )
  fill('park', 'area/park', '#bde9be', undefined, 8)
  add(
    'shading',
    'hillshade',
    'dem',
    {
      'hillshade-shadow-color': '#487460',
      'hillshade-highlight-color': '#fff9dc',
      'hillshade-exaggeration': 0.42,
    },
    { minzoom: 9, layout: { visibility: 'none' } },
  )
  fill('waters', 'area/water', water, undefined, 5)
  line('streams', 'area/waterway', water, ramp(8, 0.5, 12, 2, 16, 9), undefined, 7)
  fill('fine-water', 'detail/water', water, undefined, 14)
  line('channels', 'detail/waterway', water, ramp(14, 1.3, 17, 5), undefined, 14)
  const major = classes('motorway', 'trunk', 'primary')
  const mid = classes('secondary', 'tertiary')
  const minor = classes('minor', 'service', 'residential', 'unclassified', 'living_street')
  const foot = classes('path', 'track', 'pedestrian', 'footway', 'cycleway')
  const minorWidth = ramp(11, 0.2, 12, 0.9, 13, 1.8, 14, 3.3, 16, 7, 19, 17)
  const mainWidth = ramp(5, 0.4, 8, 1.4, 11, 2.5, 13, 4.7, 15, 8, 18, 18)
  const midWidth = ramp(8, 0.35, 11, 1.1, 13, 3.2, 16, 8.5, 19, 21)
  const roads = 'area/transportation'
  const fine = 'detail/transportation'
  fill('buildings', 'detail/building', '#e2dfda', undefined, 14.4)
  line('building-edge', 'detail/building', '#d3d1ce', 0.65, undefined, 16)
  line('paths', fine, '#bbbab7', 1.2, foot, 15, { 'line-dasharray': [2, 2] })
  line('rail', roads, '#b9b9bf', ramp(10, 0.6, 15, 2.5), classes('rail', 'transit'), 10, {
    'line-dasharray': [4, 1.5],
  })
  for (const [id, source, width, filter, min] of [
    ['street', roads, minorWidth, minor, 11.5],
    ['lanes', fine, minorWidth, minor, 14],
    ['avenue', roads, midWidth, mid, 8],
    ['artery', roads, mainWidth, major, 5],
  ]) {
    const border = width.map((v, i) => (i >= 4 && i % 2 === 0 ? v + 1.25 : v))
    line(id + '-edge', source, id === 'artery' ? '#c9a564' : '#d2d3cf', border, filter, min)
    line(id, source, id === 'artery' ? '#ffe18c' : '#ffffff', width, filter, min)
  }
  line('boundaries', 'area/boundary', '#a69fab', 1.1, ['<=', ['get', 'admin_level'], 4], 5, {
    'line-dasharray': [6, 3],
  })
  add(
    'towers',
    'fill-extrusion',
    'detail/building',
    {
      'fill-extrusion-color': '#dedad4',
      'fill-extrusion-opacity': 0.87,
      'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6],
      'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
    },
    { minzoom: 14.5, layout: { visibility: 'none' } },
  )
  const street = {
    'symbol-placement': 'line',
    'symbol-spacing': 320,
    'text-max-angle': 28,
    'text-rotation-alignment': 'map',
  }
  text(
    'side-street',
    'detail/transportation_name',
    ramp(14, 10, 17, 13),
    '#646b75',
    14.5,
    ['!', major],
    street,
  )
  text(
    'street-name',
    'area/transportation_name',
    ramp(10, 10, 15, 13),
    '#545960',
    10,
    ['has', 'name'],
    street,
  )
  text('water-name', 'area/water_name', 14, '#327bab', 9, ['has', 'name'], { 'text-letter-spacing': 0.06 })
  text(
    'poi',
    'detail/poi',
    12,
    '#6f6574',
    15,
    classes(
      'park',
      'school',
      'railway',
      'bus',
      'ferry_terminal',
      'place_of_worship',
      'town_hall',
      'pharmacy',
    ),
    { 'text-padding': 10 },
  )
  text(
    'district',
    'area/place',
    ramp(11, 11, 14, 13, 17, 16),
    '#606b74',
    11.5,
    classes('neighbourhood', 'suburb', 'quarter', 'hamlet'),
    { 'text-transform': 'uppercase', 'text-letter-spacing': 0.08, 'text-padding': 16 },
  )
  text('towns', 'area/place', ramp(7, 11, 13, 16), '#495761', 7, classes('village', 'town', 'island'), {
    'text-padding': 12,
  })
  text(
    'cities',
    'area/place',
    ramp(5, 12, 10, 17, 14, 23),
    '#263f4a',
    5,
    classes('city', 'state'),
    { 'text-padding': 14 },
    { maxzoom: 14 },
  )
  text(
    'world-cities',
    'world',
    ramp(3, 10, 7, 14),
    '#405460',
    3.9,
    kind('city'),
    { 'symbol-sort-key': ['get', 'rank'], 'text-padding': 14 },
    { maxzoom: 7 },
  )
  text(
    'countries',
    'world',
    ramp(3, 11, 6, 15),
    '#495863',
    3.9,
    kind('country'),
    { 'text-letter-spacing': 0.08, 'symbol-sort-key': ['get', 'rank'], 'text-transform': 'uppercase' },
    { maxzoom: 7 },
  )
  return {
    version: 8,
    projection: { type: 'globe' },
    sky: {
      'atmosphere-blend': ramp(0, 1, 4, 0),
      'sky-color': '#7bb4ed',
      'horizon-color': '#e2f4ff',
      'fog-color': '#ffffff',
      'fog-ground-blend': 0.3,
    },
    glyphs: 'rrfont://glyphs/{fontstack}/{range}.pbf',
    sources: {
      world: { type: 'geojson', data: world, maxzoom: 6, tolerance: 0.45 },
      earth: { type: 'raster', tiles: ['rrmap://earth/{z}/{x}/{y}'], tileSize: 512, maxzoom: 0 },
      area: { type: 'vector', tiles: ['rrmap://area/{z}/{x}/{y}'], minzoom: 5, maxzoom: 12 },
      detail: { type: 'vector', tiles: ['rrmap://detail/{z}/{x}/{y}'], minzoom: 14, maxzoom: 14 },
      dem: {
        type: 'raster-dem',
        tiles: ['rrmap://dem/{z}/{x}/{y}'],
        encoding: 'terrarium',
        minzoom: 10,
        maxzoom: 10,
        tileSize: 256,
      },
    },
    layers,
  }
}

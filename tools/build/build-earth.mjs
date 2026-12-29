import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  statSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { join, relative } from 'node:path'
const root = 'server/static',
  dest = join(root, 'cesium'),
  packs = join(root, 'rr-detail')
const data = process.env.RR_EARTH_DATA || 'data/earth'
mkdirSync(dest, { recursive: true })
mkdirSync(packs, { recursive: true })
for (const dir of ['Workers', 'Assets', 'Widgets', 'ThirdParty', 'Cesium.js']) {
  cpSync('node_modules/cesium/Build/Cesium/' + dir, join(dest, dir), { recursive: true })
}
cpSync('node_modules/cesium/LICENSE.md', join(dest, 'LICENSE.md'))
writeFileSync(
  join(root, 'pmtiles.js'),
  readFileSync('node_modules/pmtiles/dist/pmtiles.js', 'utf8') + '\nexport const { PMTiles } = pmtiles\n',
)
const sha = (b) => createHash('sha256').update(b).digest('hex')
const index = {}
let buffers = [],
  total = 0,
  part = 0
function flush() {
  if (!buffers.length) return
  writeFileSync(join(packs, String(part++) + '.bin'), Buffer.concat(buffers))
  total = 0
  buffers = []
}
function push(key, file, sum) {
  const buf = readFileSync(file)
  if (sha(buf) !== sum) throw Error('Checksum mismatch ' + key)
  if (total + buf.length > 2097152) flush()
  index[key] = [part, total, buf.length]
  total += buf.length
  buffers.push(buf)
}
const json = (file) => JSON.parse(readFileSync(file, 'utf8'))
if (
  existsSync(join(packs, 'index.json')) &&
  !['detail/index.json', 'marble/record.json', 'overview/record.json'].some((p) =>
    existsSync(join(data, p)),
  )
) {
  Object.assign(index, json(join(packs, 'index.json')))
  part =
    1 +
    Math.max(
      -1,
      ...Object.values(index)
        .filter(Array.isArray)
        .map((x) => x[0]),
    )
}
if (existsSync(join(data, 'detail/index.json'))) {
  const manifest = json(join(data, 'detail/index.json'))
  for (const [key, , sum] of manifest.tiles) push(key, join(data, 'detail', key), sum)
  writeFileSync(join(packs, 'detail.json'), JSON.stringify(manifest))
}
if (existsSync(join(data, 'marble/record.json'))) {
  const record = json(join(data, 'marble/record.json'))
  for (const [key, sum] of Object.entries(record.files))
    if (key !== 'source.jpg') push('marble/' + key, join(data, 'marble', key), sum)
  writeFileSync(join(packs, 'marble.json'), JSON.stringify(record))
}
flush()
if (existsSync(join(data, 'overview/record.json'))) {
  const rec = json(join(data, 'overview/record.json'))
  const file = join(data, 'overview/map.pmtiles')
  if (sha(readFileSync(file)) !== rec.sha256) throw Error('Corrupt overview')
  cpSync(file, join(packs, 'overview.pmtiles'))
  index.overview = true
  rec.source = rec.origin
  writeFileSync(join(packs, 'overview.json'), JSON.stringify(rec))
}
writeFileSync(join(packs, 'index.json'), JSON.stringify(index))
const assets = {}
const coverIndex = join(root, 'cover', 'index.json')
if (existsSync(coverIndex)) {
  for (const area of json(coverIndex)) {
    for (const band of ['rgb', 'ndvi']) {
      const key = area.name + '-' + band + '.webp'
      if (sha(readFileSync(join(root, 'cover', key))) !== area.files[key])
        throw Error('Invalid Sentinel-2 composite ' + key)
    }
  }
}
for (const folder of [dest, packs, join(root, 'cover')].filter(existsSync))
  for (const key of readdirSync(folder, { recursive: true })) {
    const p = join(folder, key)
    if (
      statSync(p).isFile() &&
      (folder !== packs || !key.endsWith('.bin') || parseInt(key) < part) &&
      (key !== 'overview.pmtiles' || index.overview)
    ) {
      assets[relative(root, p).replaceAll('\\', '/')] = sha(readFileSync(p))
    }
  }
if (Object.keys(assets).filter((k) => k.includes('NaturalEarthII/') && k.endsWith('.jpg')).length !== 42)
  throw Error('Incomplete globe')
writeFileSync(join(root, 'earth-files.json'), JSON.stringify(assets))
console.log(
  'Local runtime',
  Object.keys(assets).length,
  'assets,',
  Object.keys(index).length,
  'map entries',
)

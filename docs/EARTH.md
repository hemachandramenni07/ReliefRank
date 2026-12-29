# ReliefRank Earth

## Open the globe

Run ReliefRank-Earth.exe in a writable Windows folder or start run.py. Open **Globe** from the map. Try **Amrita Vishwa Vidyapeetham**, **Hyderabad**, **New York**, **Mount Everest** or **0, 179.98**. Pick a result to fly there. Enter latitude first, from –90 to 90, then longitude from –180 to 180. The geographic camera uses WGS84.

- Drag to explore. Use the wheel, double-click or pinch to zoom. Use Ctrl-drag or two fingers for tilt and rotation. **N** levels the compass heading. **Earth** returns to orbit and **Map** restores the emergency map.
- The keyboard supports arrows, + and −, T for tilt, O for orbit, P to inspect, Home and Escape. The center pin and right-click open a place card. **Open on emergency map** passes the point to the existing pin workflow. The emergency map retains its own area limits.
- Use **Use my location** to start a GPS watch. Accuracy is shown in metres. Press Stop or Explore, drag, leave the view or hide the page to end the watch. A location requires permission and HTTPS or localhost. ReliefRank does not log GPS coordinates to the console. An explicitly submitted SOS can store a location on the desk.
- Search for **Amrita Vishwa Vidyapeetham** in **Hybrid** and press Enter. The **Campus flyover** button on the place card descends toward the buildings and looks toward the foothills. Drag to interrupt. The reduced-motion preference jumps directly to the final view.
- **Layers** controls imagery, elevation, buildings and trees, simulated lighting, quality, cache target, diagnostics and five adjustable distances. High quality draws more trees and buildings at the cost of more GPU memory. Start with Low on a phone.
- Mapped footprints anchor the 3D walls and roofs. The app generates windows, parapets, roof materials, rooftop equipment and some heights. Ground textures and road edges follow the elevation mesh. Road widths, surfaces and lane markings are visual estimates. Tree clusters are sampled from vegetation and mapped land cover, excluding known buildings, roads and water. The models are illustrative. Do not infer current damage, access, road safety or the position of an individual tree from this display.
- This is a field-testing build. Elevation, apparent building heights and roads are approximate. None of the imagery is live. Verify facility availability independently. An SOS needs a reachable desk or another communications channel. No emergency authority monitors this installation by default.

## Run the delivered source ZIP

The ZIP includes the generated runtime, offline data, licenses and lockfile. In Windows PowerShell, from the extracted ReliefRank directory, use Python 3.12.

```powershell
py -3.12 -m venv .venv
$py = ".\.venv\Scripts\python.exe"
& $py -m pip install -r requirements.txt
& $py run.py
```

Run on the same machine at http://127.0.0.1:8000/ or place the server behind trusted HTTPS for phone installation. Use a trailing slash for a mounted deployment. The test harness mounts the app at /pilot/. WebGL 2 is required for Cesium. A flat emergency map remains available on unsupported devices. See [README](../README.md) for installation, storage checks, SMS, QR relay, the responder desk and security considerations.

## Build from a checkout

Run the commands in this guide from the repository root. This project uses pnpm and Python. The tested versions are Node 24.24, pnpm 12.15, CesiumJS 1.148.1 and Python 3.12.3. The official reference checkout is tag 1.148.1, commit 04544f78de646f72e4c1420523e7d79d7a8888fa, outside the project. It is unnecessary at runtime.

Set the data directory in the build shell. Choose a writable folder with space for the downloads. Git excludes the raw packages and generated assets. The Node build reads its data directory from the process environment.

```powershell
$py = ".\.venv\Scripts\python.exe"
$env:RR_EARTH_DATA = Join-Path $PWD "data\earth"
& $py -m pip install -r tools/earth-requirements.txt
pnpm install --frozen-lockfile --ignore-scripts
$env:RR_INSTALL = "marble"
& $py tools/maps/earth_install.py
$env:RR_INSTALL = "overview"
& $py tools/maps/earth_install.py
& $py tools/maps/fetch_detail.py
& $py tools/maps/earth_cover.py
pnpm build
& $py tools/build/build_windows.py
```

The final command is Windows only. It writes work/release/dist/ReliefRank-Earth.exe. For a core Natural Earth II build without optional downloads, run pnpm build after installing the locked dependencies in a clean checkout. All runtime paths are relative. A fresh build of the optional datasets can differ as upstream data changes. Bump the cache version in server/static/sw.js when deploying changed assets to existing clients.

## Installed data

| Layer | Coverage and resolution | Storage and provenance |
|---|---|---|
| Natural Earth II | Entire planet, geographic levels 0–2, 42 JPEGs including poles | 475,959 bytes including metadata. Bundled with CesiumJS |
| NASA Blue Marble | January 2004, 21,600 × 10,800, about 2 km at equator | 23,716,627 source bytes. Bundled 2,730 geographic JPEG tiles through level 5 |
| ESA WorldCover Sentinel-2 | 2021 annual composite at about 10 m, regional patches near Amrita, Coimbatore city, Kochi, Munnar, Hyderabad, New York and Everest | Local RGB and vegetation masks. See server/static/cover/index.json for dimensions, sources and hashes |
| Protomaps overview | Worldwide OSM vector PMTiles levels 0–5, snapshot 20261228 | 15,071,820 bytes. Read through PMTiles v3 Range requests |
| Terrain and vectors | Global Mercator elevation z0–3 plus selected z7 and z10. OpenMapTiles z7, 9, 11, 12, 14 in selected areas | 385 tiles, 27,556,029 bytes. Terrarium RGB PNGs and OpenFreeMap PBF |
| Regional detail | Coimbatore campus, central Hyderabad, Midtown Manhattan, Everest and a narrow sampled flight strip from campus toward Hyderabad | Continuous coarse imagery. Street, elevation and building detail varies with coverage. The strip has no routing meaning |
| Existing ReliefRank packs | Kochi, Munnar, Coimbatore, southern India regional context and simplified global place index | Five .rr files remain available to the emergency map. The globe reuses saved tiles, places and pins |

The static directory contains about 106 MB. Initial mobile setup needs this transfer over the local server or internet, plus browser cache overhead. Optional packages added later through the installer are served locally and separately. They require access to the serving computer. The PWA does not automatically copy those packages to phones. Browser storage eviction can remove the offline cache.

Check server/static/earth-files.json for SHA-256 digests of built runtime and map assets. See rr-detail/marble.json, overview.json and detail.json under server/static for source records, component checksums and exact tile lists. The regional list includes zoom 7 roads along the flight path. The legacy city packs retain [their original credits](SOURCES.md). Source and license information is also in [TERRAIN.md](TERRAIN.md).

## Automatic nearby areas

The same globe renderer and street map now consume new GPS areas through the local tile reader. Use **Maps & location** on the main map or **Layers → Manage offline maps** on the globe. **Save maps near me** starts enabled. Select **Use my location** to start. A previously authorized browser can check location on later online launches. The app makes no location prompt at launch. If geolocation is denied, search, imported areas and saved maps remain available.

Each save covers a 3 × 3 grid of zoom 14 street tiles around the GPS tile, about 7.3 km across at the equator and smaller toward the poles. It includes intersecting zoom 5–12 overview tiles, zoom 10 elevation and adjacent samples for slope continuity, and the relevant blocks of 2021 RGBNIR satellite imagery. The browser converts those blocks to WebP colour and vegetation masks in a worker. Polar areas beyond ±85.05112° are limited to the global overview. Coverage varies with mapped footprints, imagery availability and elevation data. Tree positions, road finishes, façades and roof detail are estimates.

The phone or computer must reach the app server during the download. The server uses HTTPS to obtain data from OpenFreeMap, AWS Terrain Tiles and ESA WorldCover. It accepts fixed tile indices in a POST body. Exact GPS, identity, phone and SOS text are unnecessary for map downloads. Tile IDs reveal the approximate location. The server keeps a short in-memory cache of satellite file directories. Browser storage contains area centers and maps. Account for any request logs retained by a hosting proxy. Set RR_NEARBY=0 to disable new tile fetches server-wide. Use a trusted network and add per-client quotas before exposing the relay to the public.

One worker uses up to three parallel requests. The server limits concurrency to four. Interrupted downloads keep completed tiles in a staging store. The next attempt reuses matching staged items up to a day old. Area changes reuse recent overlapping tiles, which are stored only once. Successful saves replace the previous set in one IndexedDB transaction. A failed refresh keeps the previous complete copy. After seven days a new eligible fix can refresh the area. The timestamp records the save date. It cannot certify current conditions. Missing source layers are reported as partial.

The app keeps the three newest automatic areas, subject to a conservative 75 MB budget measured before vector compression. The storage meter shows compressed tile payloads. Temporary staging, database overhead, the initial app cache and manual imports take additional space. Browser eviction or deleting site data can remove offline maps. Use the same origin, port and browser profile each time.

The automatic downloader uses server/nearby.py and server/static/near-plan.js, near-worker.js, near-store.js and nearby.js. Run `node --test tests/*.test.mjs` and `python -m unittest discover` for local checks. For a live download test, start the server and run `python tests/browser/verify_nearby.py`. CHECKPORT defaults to 8000. It uses a simulated public Bengaluru fix, real public map data and an isolated Chrome profile. It interrupts the connection, reconnects, reloads offline and checks mobile controls and deletion. It sends no emergency messages.

## Optional larger and custom data

The same renderer runs across the globe. Detailed structures require mapped footprints, and accurate slopes require local elevation data. The 2021 satellite patches add ground colour and vegetation estimates. They cannot resolve architectural detail. No Google imagery or photogrammetric buildings are included. The following build-time options are independent of the automatic GPS cache.

To add a region during a source build, use the following command with an area name, latitude and longitude. The importer reads only nearby blocks from the one-degree Sentinel-2 composite containing that point. Adjacent sheets require separate calls. Each call preserves entries with other names. Rebuild the assets and change the service worker cache version before redistributing the app.

```powershell
& $py tools/maps/earth_cover.py --site amrita 10.90364 76.89966 --pad 1
pnpm build
```

The full [Protomaps planet snapshot](https://build.protomaps.com/20261228.pmtiles) is 140,628,144,500 bytes. The optional overview provides global coverage through zoom 5. To install the full vector archive, choose a drive with enough space. The dated URL can expire. Confirm provider availability and version before starting. The archive streams directly to disk without ZIP extraction.

```powershell
$env:RR_EARTH_DATA = "E:\ReliefRank-data"
$env:RR_INSTALL = "world"
& $py tools/maps/earth_install.py
& $py run.py
```

For another licensed package, create a manifest with the required size and SHA-256 from a trusted source. The following example generates the manifest from an existing local GLB. Replace the example file path, coordinates, altitude in metres above the WGS84 ellipsoid, attribution and license. The model is a user-supplied asset.

```powershell
$file = Get-Item -LiteralPath "D:\LicensedMaps\site.glb"
@{
  id="site-1"; kind="model"; source=$file.FullName; size=$file.Length
  sha256=(Get-FileHash $file.FullName -Algorithm SHA256).Hash.ToLower()
  version="1"; coverage="Coimbatore"; resolution="Site model"
  license="Your actual license"; attribution="Your actual credit"
  lat=10.90364; lon=76.89966; altitude=450; heading=0; scale=1
} | ConvertTo-Json | Set-Content -Encoding ascii site.json
$env:RR_INSTALL = (Resolve-Path site.json).Path
& $py tools/maps/earth_install.py
& $py run.py
```

Change the kind and source file for the following supported formats. Use unique lowercase IDs and a new ID for each update. The source can also be an HTTPS URL with a known size and SHA-256. Do not use credentials in a URL. Use data you have permission to redistribute to clients.

| Kind | Required layout |
|---|---|
| model | Self-contained glTF 2.0 binary (.glb) with lat, lon, altitude, heading and scale in the manifest |
| terrain | ZIP rooted at layer.json with Cesium terrain tiles, including required geographic parent levels |
| tiles | ZIP rooted at tileset.json with local georeferenced 3D Tiles and relative dependencies |
| xyz | ZIP rooted at 0/0/0.png, Web Mercator, XYZ order. Set maxzoom in the manifest |
| vector | A PMTiles v3 vector archive using Protomaps or OpenMapTiles layer names. One supplemental archive is read at a time |

Restart the server and choose an installed model, terrain, imagery or tileset in Layers. Navigate to its geographic location. Extra vectors are consulted automatically. To resume, run the same installer command again. A hidden staging directory holds partial bytes until checksum verification and extraction complete. Interrupted range downloads resume where supported. A server that ignores Range restarts the transfer. Checksum failures are quarantined. Repeating the command verifies an existing package. The NASA digest is pinned. The fixed Protomaps snapshot validates range offsets, file length and PMTiles format, and records the local digest. A third-party reference hash was unavailable for the full archive.

## Optional streaming

The app starts with local data. To enable hosted layers, copy .env.example to .env beside run.py or the executable. Use RR_PUBLIC_MAP_KEYS=1 **only for browser-exposable keys** restricted to your deployment origin, specific assets or APIs and minimal permissions. Only these two designated public values are returned by the no-store /api/earth route. Never put a server secret in either field. Restart after changes.

- CESIUM_ION_ACCESS_TOKEN can enable world terrain, aerial imagery with labels, OSM Buildings and separate world bathymetry, subject to entitlements.
- GOOGLE_MAPS_API_KEY can enable Google Photorealistic 3D Tiles. This mode uses coordinate entry only, hides the other globe and models, preserves Cesium's Google credit and provider credits and disables flight preloading. No Google map data enters the installer or service worker. See [Google policies](https://developers.google.com/maps/documentation/tile/policies).
- Missing tokens disable the corresponding options. Stream failures return to local imagery. The local directory, offline SOS queue and saved areas remain independent of these accounts. No billing, subscription or deployment changes were made.

## Verification

After installing tools/earth-requirements.txt, use Google Chrome and the following commands.

```powershell
& $py -m unittest discover
node --test tests/earth.test.mjs tests/nearby.test.mjs tests/surfaces.test.mjs
& $py tests/browser/verify_browser.py
& $py tests/browser/verify_earth.py
& $py tests/browser/verify_packages.py
```

To check a running executable instead of the default /pilot/ test server, set the loopback URL below. Use a test instance with streaming disabled. The tests use simulated locations. They never send a real emergency request.

```powershell
$env:RR_TEST_URL = "http://127.0.0.1:8000/"
& $py tests/browser/verify_earth.py
Remove-Item Env:RR_TEST_URL
```

Browser screenshots and metrics go to `work/earth-review` or `work/production`. The package test uses temporary synthetic data.

<details>
<summary>What the automatic nearby maps release verified</summary>

The packaged Windows server returned byte-identical copies of all 462 static files in that build. Tests covered the emergency workflow, offline globe reload, location tracking, layer changes and repeated opening and closing of the globe.

In an isolated Chrome profile with a simulated Bengaluru position, the download stopped after two responses. After reconnecting, it finished all 25 items in 25 successful responses total. Vector compression reduced stored tile payloads from 7,676,221 to 5,741,164 bytes. These measurements exclude temporary storage, database overhead and the initial application cache.

After an offline reload the saved map opened in both views. The sampled globe view showed 787 building models and 1,145 estimated trees with zero renderer resource errors. Counts depend on coverage and camera position. Clearing nearby maps at a simulated 390 × 844 viewport preserved the three included street maps. This exercise used simulated positioning and a desktop browser. Physical phone behaviour and live emergency dispatch remain unverified.

</details>

## Architecture

- package.json, pnpm-lock.yaml and tools/build/build-earth.mjs pin and stage the browser runtime, all workers, assets, third-party files, widgets, CSS and data blocks. tools/build/build_windows.py checks outputs and packages the executable.
- tools/maps/earth_install.py, tools/maps/world_extract.py and tools/maps/fetch_detail.py provide resumable transfers, locally generated geographic imagery levels, range extraction, storage checks and an installed manifest. server/earth.py exposes registered files with byte-range support. server/api.py registers the endpoints and adjusts the browser policy for the local Cesium bundle and optional streaming hosts. Cesium requires dynamic code generation and blob workers in this build. Review this policy and token restrictions before hosting.
- server/static/earth.js and earth.css implement the viewer, controls, provider selection, local search, diagnostics, and teardown. earth-data.js decodes imagery, vector geometry and terrain separately. dome.js batches buildings and prioritizes nearby detail. The default priority distances are 200, 500, 2,000, 5,000 and 20,000 metres. They scale with altitude, field of view, speed, quality and memory. Retained objects have an 18 percent distance margin. The globe remains continuous outside detailed coverage.
- app.js, packs.js, atlas.js, index.html, style.css, ui.js, signal.js, manifest.webmanifest and sw.js connect the original map, GPS and SOS workflows, support mounted paths, cache bundled files and handle offline ranges. The server uses the existing FastAPI and SQLite stack.
- tools/maps/earth_cover.py imports satellite blocks. landscape.js builds ground textures and vegetation masks. surfaces.js creates a batched mesh in a local east, north and up frame for each mapped site. The GPU shades windows, roofs, trees and equipment. The scene uses one primitive per tile.
- The [test suite](../tests/) covers transfers, caching, roof geometry and vegetation. The browser checks above exercise the emergency workflow, location tracking, layers, flight and local packages.

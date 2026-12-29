# ReliefRank Earth · verification

## Automatic nearby maps release

The 105,980,863-byte unsigned Windows executable started on loopback. The packaged server returned byte-identical copies of all 462 static files. All 43 Python tests and eight JavaScript tests passed. The emergency browser regression and the mounted globe checks for offline use, location tracking, layers, mobile viewport and repeated open and close cycles passed.

The packaged app was also tested separately with live map sources, Chrome on Windows and a simulated Bengaluru fix outside the included areas. The browser went offline after two successful responses and then reconnected. All 25 required items arrived with 25 successful responses in total. On-device tile payloads used 5,741,164 bytes after vector compression, compared with 7,676,221 bytes before it. These figures exclude browser overhead, initial app installation and temporary data. They do not measure network transfer.

With the browser offline after reload, the street map opened the saved region. The globe reported Sentinel-2 and OSM, 787 active building models, 1,145 estimated trees and zero renderer resource errors at the sampled view. Counts depend on the view and device. At a simulated 390 × 844 viewport, clearing automatic maps removed the GPS area and preserved the three included street maps. The test used no physical phone, real GPS or real SOS. Data quality outside the tested locations remains provider-dependent.

The sections below describe earlier releases.

## Offline landscape release

The unsigned Windows build is 105,965,416 bytes. The packaged server returned exact copies of all 458 static files. The build verified the seven RGB and vegetation pairs. The source archive includes the local runtime, 389 hashed assets, the map data and their credits.

Chrome on Windows loaded the app and its offline cache, then went offline and reloaded. From orbit, the Amrita search and the Campus flyover button produced the recorded descent without external requests. At the close pass, High quality reported 111 building models and 3,885 estimated trees in the active tiles. Counts include objects outside the camera frame. Fine terrain tiles and textures continue refining as the camera moves. Brief pauses and lower-detail patches can appear during the descent.

The source build at /pilot/ passed the offline globe, layer switching, simulated GPS, antimeridian, mobile viewport and five remount checks with zero unexpected external requests or browser errors. The desktop five-second orbit averaged 56.22 rendered frames per second in that run. Flight performance is lower. The medium quality campus sample showed 105 buildings and 2,619 trees. The New York sample showed 871 buildings and 76 trees.

All 39 Python tests and 5 Node tests passed, including checks on canopy range, repeatability, cancellation, footprint coverage and courtyard openings. The emergency workflow browser regression passed separately. No physical phone or live emergency dispatch was tested.

The terrain and satellite data are historical. Individual trees, roof forms, façades, building heights and road finishes can be inaccurate. This build includes a global overview and regional close-ups. A planet-scale detailed archive exceeded available storage. See [Earth installation and inventory](EARTH.md) and [credits](SOURCES.md).

---

## Earlier globe release · archived results

The remaining measurements and file sizes apply to the earlier build, before the landscape changes.

### Packaged Windows run

The final unsigned executable started on loopback without browser tokens or an external data directory. The browser used a clean Chrome context on Windows with software WebGL fallback permitted. Desktop viewport 1120 × 740. Mobile viewport 390 × 844. No physical phone or GPU model was verified.

The five-second moving orbit averaged **46.79 rendered frames per second** on this run. The target was 60. Performance varies with hardware, zoom, shader compilation and cache state. The table reports sampled smoothed frame intervals. These include loading and idle gaps and are not sustained benchmarks. The diagnostics tile counters read internal fields of the pinned Cesium version.

| View | Frame interval in ms | Globe tiles drawn | Local building instances | Pending at capture |
|---|---:|---:|---:|---:|
| globe | 49 | 19 | 0 | 0 |
| natural | 38.1 | 21 | 0 | 0 |
| campus | 20.4 | 36 | 105 | 0 |
| hyderabad | 25.2 | 40 | 785 | 0 |
| new-york | 26.1 | 82 | 871 | 0 |
| everest | 28.9 | 103 | 0 | 0 |
| terrain | 43.8 | 103 | 0 | 0 |
| satellite | 69.5 | 103 | 0 | 0 |
| night | 20.8 | 103 | 0 | 0 |
| depth | 24.1 | 103 | 0 | 0 |
| road | 29.7 | 103 | 0 | 0 |
| hybrid | 19.8 | 103 | 0 | 0 |
| dateline | 143.8 | 41 | 0 | 0 |
| mobile | 22.4 | 5 | 0 | 0 |

Post-close JavaScript heap in MB after requesting garbage collection was 67.71, 67.89, 67.77, 68.03, 67.15. The short run checks for retained viewer growth. It cannot prove long-term memory stability or measure total graphics memory. An additional seven-cycle development probe held at 99 JS listeners after disposal. This corrected a reproducible buildup of 31 listeners per mount. A single most-recent viewer reference remained in the engine in that probe.

The Windows executable is 100,064,644 bytes, the static web directory is 100,290,650 bytes and the compressed regional and global Earth asset folder is 64,797,179 bytes. Staging source files and range cache on D used about 123 MB, separate from the reference checkout, build work and installed dependencies.

### Checks completed

- Baseline passed 33 Python tests and the existing browser workflow before the integration. The revised Python suite passed 39 tests, including download interruption, restart, hash rejection, storage checks, extraction path checks and default client-key isolation. Both Node tests passed. The priority test crosses all distance bands forward and backward at four simulated speeds.
- The emergency browser regression passed with simulated GPS, compass, offline reload, a selected pin, queued synthetic SOS, QR relay, reconnection and authenticated responder review. No real messages were sent.
- The development app with a /pilot/ prefix and the packaged app at the root both loaded the textured globe with external browser requests blocked. The final Windows browser run reported zero external requests and zero uncaught page errors. Offline reload used the service worker. Local health polling fails as expected while the browser is offline.
- The browser test exercised Amrita campus search and flight, synthetic GPS denial, movement toward Hyderabad with speed changes and a direction reversal, ending Follow, Manhattan, Everest, valid and invalid coordinates, both sides of the antimeridian, missing street data, switching modes, network recovery, repeated mounts and a narrow viewport. All four quality options were selected on Windows. The route strip is sampled. There is no claim of full commercial street detail along the flight.
- Local synthetic files were installed and loaded through the server in Chrome. These consisted of a glTF 2.0 GLB, a 3D Tiles 1.1 tileset with GLB content, a PNG XYZ layer and a heightmap terrain layer. Worldwide detailed terrain, worldwide street-level data and a city-scale licensed photogrammetry archive were not installed.
- The release assembly verified the digests for 374 generated runtime and geography files, including the complete 42-tile Natural Earth II set. All 439 static files served by the executable matched their source bytes. Source ZIP integrity was checked during packaging.

### Remaining limits

The planet PMTiles file exceeds the available storage. Google Photorealistic 3D Tiles and Cesium ion layers have no configured browser credentials. Their real provider credits, permissions, loss of coverage, paid data, water masks and live rendering remain unverified. No external subscriptions were enabled. There was no physical GPS or touch hardware test, extended GPU soak, guaranteed frame rate, or independent check of every location, terrain seam, building height or facility. The phone version requires initial installation from a trusted origin. Desk reports are the only traffic updates shown. Local emergency authorities are not connected.

See [Earth installation and inventory](EARTH.md) and [credits](SOURCES.md). Screenshots and metrics in the delivery folder are from the local build with synthetic location input.

# ReliefRank

An offline-capable rescue request and flood triage app for people seeking help and the local teams reviewing their messages.

**Explore the offline globe.** Open **Globe**, search for **Amrita Vishwa Vidyapeetham**, press Enter and choose **Campus flyover**. Drag to stop the camera. The global overview uses local data. Close-up detail depends on the installed region. The [Earth guide](EARTH.md) lists the seven satellite patches and explains how to extend coverage. Roofs, windows and trees are illustrations generated on the device. The flight and surface renderer were developed with Codex assistance after the hackathon.

**Field-testing build.** In an emergency, use the official emergency service for your location. Running ReliefRank starts your own inbox. No agency is monitoring it by default. A receipt means a system accepted data. It does not mean a team is coming.

## Save an area automatically

1. While connected, choose **Use my location** on the map or globe and allow GPS. No manual region file or map API key is needed. Map saving is on by default. A GPS fix requested from the SOS form alone does not start a map download.
2. Keep ReliefRank open. In **Maps & location**, check **Save maps near me** for progress and the date of the last save. A partial save lists missing layers. Reconnect to retry. If necessary, get a fresh fix and select **Refresh**. Verify offline resources have finished installing before disconnecting.
3. Return to the same browser, profile and server address. With automatic saving enabled, the most recent area opens as a **preview**. The saved area center is approximate. Choose **Use my location** for an actual fix. Both **Map** and **Globe** use the saved area.

With previously granted permission, the app checks the location again when opened online after first using the map GPS feature. It also responds to fixes while following the user. It cannot keep downloading when the browser is closed. Turning the switch off stops new GPS map downloads. **Clear & turn off** removes automatic areas and partial downloads after confirmation. Existing .rr imports, included regions, pins and SOS requests are separate.

New areas require a connection to the ReliefRank server and public data sources. Only map tile indices are sent for this feature. They disclose the approximate area to the server and providers. See the [coverage and privacy notes](EARTH.md#automatic-nearby-areas). Download volume can exceed the final saved size.

## Start on Windows

1. Place the supplied ReliefRank-Earth.exe in a writable folder. It includes the Python runtime, application and maps. The executable is unsigned.
2. Launch it and keep the console open. The page opens at http://127.0.0.1:8000. If the port is occupied, set RR_PORT in .env and restart.
3. Use **Quick guide**. Confirm your country in **Contacts**. Kochi opens as a preview. A preview point is never included in an SOS.
4. **Responder desk** takes the private session key printed in the console. Keep the key private. Use **Lock desk** before leaving a shared computer.
5. To stop the server, press Ctrl+C in the console. Browser storage and the SQLite database persist.

## Run from source

For a GitHub checkout, use Python 3.12, Node.js 24, pnpm 12 and a modern browser. These Windows PowerShell commands build the core globe using the locked dependencies. For the higher-resolution offline layers, follow the [Earth build guide](EARTH.md#build-from-a-checkout) before starting the server.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
pnpm install --frozen-lockfile --ignore-scripts
pnpm build
.\.venv\Scripts\python.exe run.py
```

On macOS or Linux use python3.12 -m venv .venv and .venv/bin/python in place of the Windows interpreter. The separately packaged source ZIP includes built assets and can skip both pnpm commands. Optional configuration belongs in .env next to run.py, or next to the Windows executable. Copy .env.example for the supported values. The server uses a random key on every start unless RR_DESK_KEY is set.

## Install on a phone or desktop

Serve the app at a trusted **HTTPS** origin reachable from the phone. A mounted path such as /pilot/ needs its trailing slash and all app and API routes under the same prefix. The loopback address on the laptop works on the laptop only. For a field network, a local HTTPS reverse proxy can connect to the loopback server even without public internet. Phones must trust the certificate and resolve that hostname. Use one server process. For a development phone connected via Android Debug Bridge, USB port forwarding with `adb reverse tcp:8000 tcp:8000` allows Chrome on the phone to open http://localhost:8000 while connected.

- On Android or desktop Chrome/Edge, open the browser menu and choose Install app.
- On iPhone or iPad, open the HTTPS site in Safari, tap Share and choose Add to Home Screen.
- Open the installed app while connected and finish the guide. Check the connection badge for **Offline resources installed**. Test a reload in airplane mode before relying on the cache. Device storage eviction, private browsing or clearing site data can remove resources and queued reports.
- This mobile release is an installable web app. It has no app-store listing and no hosted public server.

## When someone needs help

1. **Contacts** includes a saved directory for 209 countries and territories, with source links. Confirm the country manually. Set a trusted SMS recipient if desired. The service list varies by jurisdiction and may be incomplete.
2. Choose **Use my location** for a single GPS fix. Open the region selector to follow the device while the map is visible. The compass resets north. The compass tool requests a hardware heading on compatible phones. GPS and heading access depend on hardware, permission and a secure origin.
3. **Send SOS** accepts a recent GPS fix, a point you explicitly selected, or a typed location. Add a callback number, people, water level and risks. The on-device example matcher suggests tags for review. Only selected tags enter the report. Structured reports bypass the language model entirely.
4. **My SOS** shows device storage, last receipt and desk status. Unconfirmed requests retry automatically while open and connected for 30 minutes from creation or manual retry. Reopen the same origin to continue. Stop retries to prevent future attempts. This cannot recall a sent request. Removing the local copy leaves any server copy intact.
5. Without data service, **Text SOS** prepares an SMS draft. Check the recipient and press send. Calls and SMS require appropriate phone service. **Show QR** lets a trusted person scan the report nearby with **My SOS → Read a shared SOS QR**. They must relay the details themselves. With no communication path the app cannot signal a distant server.

## Explore Earth

Open **Globe** on the map. Type **Amrita Vishwa Vidyapeetham** or coordinates such as **10.90364, 76.89966**, then press Enter. Zoom, tilt, orbit or inspect the view center. Choose **Layers** for satellite imagery, terrain, roads, hybrid, night, bathymetry, quality and diagnostics. **Earth** returns to orbit. **Map** returns to the emergency map.

Choose **Use my location** to start following a GPS fix and see its accuracy. Choose **Explore** or drag to stop tracking. Selecting a search result never changes the reported GPS fix. Review the attached location in Send SOS before submission. The map, terrain and inferred heights are references. Check conditions locally.

See [3D Earth installation, inventory and verification](EARTH.md). The offline globe uses CesiumJS and bundled geographic datasets. Additional installed packages need the local server. Optional online imagery and 3D services require appropriately restricted browser tokens and an active connection.

## Map and live conditions

- Use the wheel, double-click, pinch or the zoom buttons. Drag to pan. Right-drag to rotate or tilt. Choose **Globe** for the world overview, **Map** to return, or **3D** for terrain and nearby building shapes where available. The compass resets north. Without WebGL 2 the basic flat map has fewer controls.
- The map runs locally using bundled software, imagery and vector data. The worldwide overview is available offline. Nearby GPS areas extend street and building coverage beyond the included regions. Detail depends on available map data.
- Search locally for a place, street or latitude and longitude. Long-press, right-click or choose **Drop pin**. Save a pin for later or choose **Use point** to set a manual location. Confirm the coordinates before submitting a request.
- **View all** lists mapped facilities by direct distance. **Links** draws connections. These lines omit road geometry, obstructions and flood hazards. Confirm access and availability independently. Mapped water and shaded terrain do not indicate current flood extent. Heights are approximate.
- **Traffic** displays observations from the connected ReliefRank responder desk. The app checks for updates every 10 seconds while connected. Road reports expire after 15 minutes. Unmarked roads have unknown conditions. There is no public congestion feed in this interface.
- Bundled maps and the directory are snapshots assembled on 28 December 2026. GPS area dates show when the data was saved. Source records and imagery can be much older. Live updates need a connection to your server.

### Add a local map

The area selector accepts one custom .rr file. Importing a new area replaces the previous custom map on that device. Use a trusted file and check coverage before going offline.

To build one, set CENTER in make_region.py to latitude and longitude. Put licensed OpenMapTiles-compatible XYZ data in `tiles/streets/{z}/{x}/{y}.pbf` for zooms 11, 12 and 14 near that point. Include at least one zoom 12 tile. Add Terrarium PNGs at `tiles/elevation/10/{x}/{y}.png` for terrain. Missing elevation defaults to flat and missing streets remain blank. Run `python make_region.py` to produce region.rr and transfer the file to the device. The builder reads local files only. Preserve the data provider's credits when sharing a map.

## Responder workflow and architecture

The original project addresses high volumes of incomplete, repeated flood messages during unreliable connectivity, inspired by volunteer operations during the 2018 Kerala floods. The app separates reading messages from assigning an urgency score.

- FastAPI/Uvicorn serves the interface and JSON API. SQLite holds cases, message history and partner acknowledgements. A client UUID deduplicates retries of a direct SOS. The desk can assign or resolve it. Free-text ingestion is separate, so an approximate text match cannot overwrite a direct SOS.
- For pasted messages, the local Ollama backend in reliefrank/extract.py can extract structured fields. Install Ollama and pull the desired model separately, for example `ollama pull gemma4:e4b`. Choose RR_MODEL to select an installed alternative. The pre-existing optional Gemini development backend sends messages off-device if explicitly selected in config.py. Keep the Ollama default for private data.
- When Ollama is absent or fails, a limited English parser identifies explicit details. The legacy free-text validator and area aliases focus on Indian numbers and Kerala locations. Unknown fields prompt follow-up. Review the original text for missing information, negation, duplicated reports and changing circumstances.
- Scoring uses visible rules for trapped people, high water, medical needs, vulnerability, group size, repeated messages and waiting time. The weights are provisional. Fire and police tags are visible in the original request and require manual review. Do not rely on rank alone. The app has no validated rescue or medical decision model.
- Browser code uses MapLibre GL JS, CesiumJS, local vector tiles and a service worker. The server never needs to call a model for location sharing or direct SOS submission. Update the service worker cache version after editing bundled assets.

## Agency integration and operational limits

There are **no preconfigured police, ambulance, hospital or fire endpoints**. An operator with a formal partner agreement can configure RR_AGENCIES as one line of JSON in .env. The example uses a reserved, unreachable domain. Replace it only with a contracted test or production endpoint implementing this exact protocol.

```dotenv
RR_AGENCIES=[{"name":"Authorized test desk","lat":9.97,"lon":76.28,"radius_km":15,"url":"https://example.invalid/intake","token_env":"PARTNER_TOKEN"}]
PARTNER_TOKEN=
```

For a direct SOS with coordinates, the desk lists configured partners in range, nearest first. The operator verifies jurisdiction, selects a partner and confirms disclosure. The server posts the full case JSON without message_ids over HTTPS, with a Bearer token and Idempotency-Key equal to case_id. The receiver must deduplicate that ID and return HTTP 2xx with `{"accepted":true,"case_id":"<same ID>"}`. Acknowledgements are stored and visible to the sender. An ambiguous result needs independent confirmation. No automated public emergency dialing occurs.

Keep this pilot on trusted devices and networks. Database and browser data contain sensitive details in plain storage. Use encrypted devices and control physical access. The application uses a shared operator key, a public intake and local storage. Before public deployment add individual operator accounts, access auditing, abuse controls, traffic quotas, backups, retention and erasure procedures, a privacy review, an incident escalation process and acceptance tests with local emergency authorities. No operational service, guaranteed uptime or production validation is included.

## Verify

```powershell
.\.venv\Scripts\python.exe -m unittest discover
.\.venv\Scripts\python.exe eval/evaluate.py
.\.venv\Scripts\python.exe -m pip install playwright
.\.venv\Scripts\python.exe verify_browser.py
```

The optional browser test uses installed Google Chrome, simulated GPS, temporary storage, synthetic input and loopback only. It checks map and compass controls, offline reload, QR relay, retry, authenticated desk updates and region changes. The evaluation uses the 20 original synthetic messages and reports parser fallback use in eval/results.md. This is a development dataset, not independent validation.

## Team and project history

Team Repohunterz built the initial flood-triage project during Hacktoberfest Hack Day in Coimbatore on 8 October 2026. The original team credits are preserved below.

| Member | Original contribution |
| --- | --- |
| Hemachandra | Gemma extraction, prompt examples, backend adapters and validation |
| Ramakrishnayya | Case schema, scoring, duplicate merging, storage and pipeline |
| Shivaji | Server and original browser interface |
| Radhakrishnan, team lead | Demo data, area lookup, call scripts, evaluation and documentation |

The installable public SOS interface, 3D maps, operator workflow, traffic and partner adapters, local fallback, tests and Windows build are subsequent development with Codex assistance. The original demo data remains synthetic. No live rescue messages were used in testing.

## Credits

Project code is under [Apache 2.0](LICENSE). See [third-party sources and licenses](SOURCES.md) for map data, libraries, model and emergency directory credits.

<h1 align="center"><img src="docs/images/reliefrank.svg" width="100%" alt="ReliefRank — Offline maps, SOS relay and responder desk"></h1>

<p align="center"><strong>Prepare a flood rescue request offline. Track who received it. Help volunteers spot urgent cases.</strong></p>

<p align="center">
  <a href="#quick-start"><strong>Quick&nbsp;start</strong></a> &nbsp;·&nbsp;
  <a href="#try-the-map">Try&nbsp;the&nbsp;map</a> &nbsp;·&nbsp;
  <a href="#offline-guide">Go&nbsp;offline</a> &nbsp;·&nbsp;
  <a href="#sos-receipts">SOS&nbsp;receipts</a> &nbsp;·&nbsp;
  <a href="#responder-desk">Responder&nbsp;desk</a> &nbsp;·&nbsp;
  <a href="#development">Developers</a> &nbsp;·&nbsp;
  <a href="#team-and-history">Team</a> &nbsp;·&nbsp;
  <a href="#licenses">Licenses</a>
</p>

> [!WARNING]
> **Field-testing build.** In an emergency, contact your local emergency service directly. No agency monitors your ReliefRank inbox by default. A receipt confirms that a system accepted the request. Dispatch requires separate confirmation.

[![Kochi preview showing nearby hospitals, police and fire services connected to a preview point by dashed lines](docs/images/kochi.jpg)](#try-the-map)

*Kochi, Kerala · Built-in preview · Dashed lines show direct distances. Road access and facility availability need separate confirmation.*

## Quick start

**From GitHub** · Install Git, Python 3.12, Node.js 24 and pnpm 12. Choose your operating system below. The first build downloads dependencies. The core globe runs without an API key.

<details open>
<summary><strong>Windows</strong> · PowerShell</summary>

```powershell
git clone https://github.com/hemachandramenni07/ReliefRank.git
cd ReliefRank
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
pnpm install --frozen-lockfile --ignore-scripts
pnpm build
.\.venv\Scripts\python.exe run.py
```

If you already have a packaged `ReliefRank-Earth.exe`, launch it from a writable folder instead. This unsigned build includes Python and the prepared maps. Keep the console open. A separately prepared source ZIP with built assets can skip both pnpm commands.

</details>

<details>
<summary><strong>macOS or Linux</strong> · Terminal</summary>

```sh
git clone https://github.com/hemachandramenni07/ReliefRank.git
cd ReliefRank
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
pnpm install --frozen-lockfile --ignore-scripts
pnpm build
.venv/bin/python run.py
```

</details>

<details>
<summary><strong>Phone or desktop</strong> · Install the app from a running server</summary>

Use a trusted HTTPS address reachable from the phone. The laptop's loopback address works only on that laptop. A local HTTPS reverse proxy can serve a field network if devices trust its certificate. Use one server process and keep the app and API under the same path, including the trailing slash for a prefix such as `/pilot/`.

- **Android or desktop** — In Chrome or Edge, choose **Install app**.
- **iPhone or iPad** — In Safari, choose **Share → Add to Home Screen**.
- **Android development** — With USB debugging already configured, `adb reverse tcp:8000 tcp:8000` lets the phone open `http://localhost:8000` while connected.

This is an installable web app. You supply the server. Complete the **Quick guide** and [check offline access](#offline-guide) before leaving coverage.

</details>

Open [ReliefRank on this computer](http://127.0.0.1:8000/) after startup. Choose **Quick guide**, then confirm the country in **Contacts**. Keep the printed desk key private. Stop the server with <kbd>Ctrl</kbd> + <kbd>C</kbd>.

## Try the map

| Try this | What to look for |
| --- | --- |
| **Kochi → Links → View all** | Compare medical, police and fire services from a sample point without sharing your location. |
| **Globe → Amrita Vishwa Vidyapeetham → Enter → Campus flyover** | Watch the descent. Drag to stop. **Earth** returns to orbit and **Map** returns to the emergency map. |
| **Drop pin → Use point** | Select a location manually. Check the attached location before sending a request. A preview point is never attached automatically. |
| **Traffic** | See road reports from your connected desk. Reports expire after 15 minutes. A blank road has unknown conditions. |

<details>
<summary><strong>Explore 3D Earth</strong> · Open the offline New York preview and camera controls</summary>

![Offline view of Midtown Manhattan with illustrative buildings in ReliefRank](docs/images/globe.jpg)

The screenshot uses the [extended map build](docs/EARTH.md#build-from-a-checkout). A fresh core build includes a global overview. Street detail, terrain and building coverage vary by area. Satellite imagery is historical. Roofs, windows, tree positions and some heights are estimates. Mapped water does not show current flood extent.

| Control | Action |
| --- | --- |
| Wheel, pinch or double-click | Zoom |
| Drag or <kbd>Ctrl</kbd> + drag | Move or change the camera angle |
| <kbd>T</kbd> · <kbd>O</kbd> · <kbd>Home</kbd> | Tilt, orbit or return to the global view |
| **N** on the compass | Face north |
| **Layers** | Change imagery, adjust detail or inspect performance |
| **Use my location** → **Explore** | Follow the device on the globe, then stop tracking |

The globe requires WebGL 2. A simpler flat map remains available on unsupported devices. The device compass needs compatible hardware and permission.

</details>

## Offline guide

1. **Install the app resources.** Open the connection badge and wait for **Offline resources installed**.
2. **Save the area.** While online, select **Use my location** on the map or globe. Allow location access and keep the app open. Using GPS only in the SOS form does not start a map download.
3. **Check the save.** Open **Maps & location → Save maps near me**. Look for the save date or an included map. For a partial save, reconnect and choose **Refresh**.
4. **Test it.** Turn off data and Wi-Fi, then reopen the app in the same browser profile at the same address and port. Try both **Map** and **Globe**. A saved area's center is a preview. Request a fresh location to find yourself.

| Available offline after setup | Requires a connection |
| --- | --- |
| Saved maps, pins and the contacts directory | New map downloads and live desk road reports |
| Prepare an SOS, keep it on the device or show its QR | Deliver to a remote desk or refresh a receipt |
| Look up saved numbers and prepare an SMS draft | Place a call or send a text over a supported service |

<details>
<summary><strong>Storage and privacy</strong> · Three recent areas, a 75 MB budget and a separate app cache</summary>

Automatic saving starts enabled. After permission is granted, the app can check your position again when opened online. Downloads stop when the app closes. Map requests send tile indices that reveal the approximate area to the server and providers. Set `RR_NEARBY=0` on the server to disable new nearby downloads.

The newest three automatic areas share a 75 MB budget measured before vector compression. The initial cache, temporary files and manual imports take additional space. A save date records the download time. The underlying imagery can be much older.

Turning saving off stops future downloads. **Clear & turn off** removes automatic areas and partial saves after confirmation. Imported maps, pins and SOS records are separate. Clearing browser data or storage eviction can remove maps and queued requests. [How nearby storage works](docs/EARTH.md#automatic-nearby-areas)

</details>

<details>
<summary><strong>Bring your own map</strong> · Build and import a local .rr area</summary>

Set `CENTER` in [make_region.py](tools/maps/make_region.py) to the target latitude and longitude. Supply licensed OpenMapTiles-compatible tiles under `tiles/streets/{z}/{x}/{y}.pbf` at zooms 11, 12 and 14, including at least one zoom 12 tile. Add Terrarium PNGs under `tiles/elevation/10/{x}/{y}.png`. Missing terrain appears flat and missing streets remain blank.

Run `python tools/maps/make_region.py` with the project environment active. Import the resulting `region.rr` from the area selector. The new import replaces the previous custom area. Use trusted files and retain the provider credits.

</details>

## SOS receipts

Open **Send SOS**. Review a recent GPS fix, a point you selected or a typed location. Add the number of people, callback details, water level and immediate risks. Review suggested tags before submitting. Then open **My SOS**.

| Message you see | What it means | What you can do |
| --- | --- | --- |
| **Saved here · Unconfirmed** | This device has a copy. The desk has not confirmed receipt. | Keep the app open. It retries when connected for up to 30 minutes from creation or manual retry. |
| **Expired · Unconfirmed** | The automatic retry period ended. | Check the details and retry manually if appropriate. |
| **Desk received** | The server stored the report. | Check the case status in **My SOS**. |
| **Receipt from a partner** | A configured partner acknowledged the case. | Confirm the response separately. |

**No data connection?** **Text SOS** prepares a draft for you to review and send. **Show QR** shares the report with a trusted person nearby. They can open **My SOS → Read a shared SOS QR** and relay the details. A remote desk needs a working communication path.

Stopping retries cannot recall a sent request. Deleting a local copy leaves any server copy intact. **Contacts** includes a saved directory for 209 countries and territories. Confirm the country and check the linked local sources.

## Responder desk

During floods, volunteers can receive several versions of one request while another family sends only a partial location. Inspired by volunteer coordination during the 2018 Kerala floods, ReliefRank keeps the original messages, highlights missing details and shows why a case ranks where it does.

1. Open **Responder desk** and enter the private key printed at startup.
2. Review direct reports or use **Add messages** to process pasted text. Check the original wording, duplicates, missing details and changing conditions.
3. Review the score reasons and follow-up questions before assigning or resolving a case. Fire and police tags need manual attention. Use **Road report** for observed public road conditions.
4. Choose **Lock desk** before leaving a shared machine.

<details>
<summary><strong>Try a synthetic message</strong> · See how a volunteer would review a case</summary>

In a private test instance, paste this fictional message into **Add messages**.

> Synthetic exercise — Four people trapped near the Kochi ferry landing. Water is waist high. One child. Our phone battery is low.

Compare the extracted fields with the original. Did the parser capture the group size and child? Is there a callback number? Is the location precise enough? Inspect the score reasons before deciding what to ask next. The English fallback can miss details, particularly negation and unfamiliar place names.

</details>

<details>
<summary><strong>Connect an authorized response partner</strong> · Operator configuration and privacy</summary>

The default partner list is empty. An operator with an agreement can configure `RR_AGENCIES` in a private `.env` file. The reserved example domain below cannot receive reports.

```dotenv
RR_AGENCIES=[{"name":"Authorized test desk","lat":9.97,"lon":76.28,"radius_km":15,"url":"https://example.invalid/intake","token_env":"PARTNER_TOKEN"}]
PARTNER_TOKEN=
```

For a direct SOS with coordinates, the desk lists eligible partners by distance. The operator verifies jurisdiction, selects the partner and confirms disclosure. The [relay](server/relay.py) sends the case without `message_ids` over HTTPS using a Bearer token and the case ID as the `Idempotency-Key`. The receiver must deduplicate this ID and return HTTP 2xx with `{"accepted":true,"case_id":"<same ID>"}`. Verify ambiguous results independently.

The browser and SQLite database store sensitive details in plain storage. Use trusted, encrypted devices and restrict access. Public deployment would require individual operator accounts, auditing, abuse controls, quotas, retention and erasure procedures, backups, privacy review, escalation procedures and agency acceptance testing.

</details>

## Development

`Python 3.12` · `FastAPI` · `SQLite` · `MapLibre GL JS` · `CesiumJS` · `PWA`

<details>
<summary><strong>Where to find things</strong> · Repository guide</summary>

Start with [run.py](run.py) and [config.py](config.py). Run commands from the repository root.

| If you want to… | Open |
| --- | --- |
| Change the SOS form, emergency map or globe | [server/static](server/static/) |
| Work on the API, offline downloads or partner relay | [server](server/) |
| Inspect extraction, scoring or duplicate handling | [reliefrank](reliefrank/) |
| Add a language or improve the examples | [packs](packs/) · [Contribution guide](docs/CONTRIBUTING.md) |
| Evaluate synthetic examples | [data](data/) · [eval](eval/) |
| Build map data or package the app | [Map tools](tools/maps/) · [Build tools](tools/build/) · [Earth guide](docs/EARTH.md) |
| Run unit tests or browser checks | [tests](tests/) · [tests/browser](tests/browser/) |
| Find guides, screenshots and attributions | [docs](docs/) |

</details>

| Path through the app | How it works |
| --- | --- |
| [Direct SOS](server/static/signal.js) → [intake](server/relay.py) | A device-generated ID lets the server recognize retries. Structured requests bypass the language model. |
| [Free text](reliefrank/extract.py) → [pipeline](reliefrank/pipeline.py) | Gemma 4 through local Ollama extracts fields. Validation, location lookup and duplicate handling run in code. A limited English parser handles model failures. |
| [Scoring](reliefrank/score.py) → [desk](server/static/desk.js) | Rules weigh trapping, water level, vulnerability, medical needs, group size, repeats and waiting time. Operators review the reasons. Weights are provisional. |
| [Map storage](server/static/near-store.js) → [globe](server/static/earth.js) | The service worker caches the app. IndexedDB stores nearby tiles for both views. MapLibre and CesiumJS render locally. |

<details>
<summary><strong>Configuration and AI</strong> · Optional models, keys and traffic</summary>

Copy [.env.example](.env.example) to `.env` next to `run.py` or the executable. Keep it out of Git. Restart after changes.

- **Server** — `RR_PORT` changes the port. `RR_BROWSER=0` suppresses automatic browser launch. Without `RR_DESK_KEY`, the server generates a private key each time it starts.
- **Extraction** — Install Ollama separately and run `ollama pull gemma4:e4b` if desired. Select an installed model with `RR_MODEL`. The optional Gemini development backend sends text off the device if explicitly selected in [config.py](config.py). The original validator and area aliases focus on Indian phone numbers and Kerala locations.
- **Maps** — The [Earth guide](docs/EARTH.md#optional-streaming) explains optional hosted layers. Only use restricted, browser-safe values with `RR_PUBLIC_MAP_KEYS=1`. The optional TomTom server adapter is separate from the **Traffic** panel, which checks desk reports every 10 seconds while connected.
- **Releases** — When changing bundled assets, update the cache version in [sw.js](server/static/sw.js). [Build the Windows package and extended maps](docs/EARTH.md#build-from-a-checkout).

</details>

<details>
<summary><strong>Tests and evaluation</strong> · Run locally with the virtual environment active</summary>

```sh
python -m unittest discover
node --test tests/earth.test.mjs tests/nearby.test.mjs tests/surfaces.test.mjs
python eval/evaluate.py
```

The [evaluation](eval/evaluate.py) uses synthetic development data and writes `eval/results.md`. It cannot establish real-world rescue accuracy. For the offline workflow, install Playwright in the environment and use an installed copy of Google Chrome.

```sh
python -m pip install playwright
python tests/browser/verify_browser.py
```

The browser test uses temporary storage and simulated GPS to exercise a queued request, QR handoff, reconnect and desk updates. See [globe and package checks](docs/EARTH.md#verification) and the [live nearby download test](docs/EARTH.md#automatic-nearby-areas).

</details>

## Team and history

### Hemachandra Menni · Product vision and lead development

**[Hemachandra Menni](https://www.linkedin.com/in/hemachandra-menni-398416379/)** led the redesign and carried out most of the development of ReliefRank. Drawing on his experience with the original flood-triage tool, he shaped the app around the person asking for help. His vision was for someone with an unreliable connection to find nearby services, prepare a request and see whether it reached a responder.

Hemachandra used **prompt engineering** in two parts of the project.

- **Reading rescue messages.** He wrote [worked examples](packs/en/examples.json) and a [structured prompt](reliefrank/extract.py) for Gemma 4. His [validation checks](reliefrank/validate.py) flag details that volunteers need to confirm.
- **Redesigning the app.** He translated his ideas into prompts, reviewed working builds and refined the experience on desktop and mobile. For example, his requirement to keep nearby maps available without downloading the whole planet led to [automatic area saving and a shared 3D map cache](docs/EARTH.md#automatic-nearby-areas).

Hemachandra credits **ChatGPT Astra 6.3** and **Codex** for assistance with the redesign, implementation and testing. He directed the [post-Hack Day release](https://github.com/hemachandramenni07/ReliefRank/commit/8afff63a12245d5596d43f36c1d21757f0405004), including the offline SOS queue, interactive globe, responder desk, partner and traffic integrations, and Windows packaging.

**[Connect with Hemachandra on LinkedIn ↗](https://www.linkedin.com/in/hemachandra-menni-398416379/)**

### Hack Day · Team Repohunterz

The team built the initial flood-triage pipeline and browser interface at Hacktoberfest Hack Day in Coimbatore on 8 October 2026.

| Team member | Hack Day contribution |
| --- | --- |
| Hemachandra Menni | Gemma extraction, prompt engineering, backend adapters and validation |
| Ramakrishnayya | Case schema, scoring, duplicate handling, storage and pipeline |
| Shivaji | Server and original browser interface |
| Radhakrishnan · Team lead | Synthetic data, area lookup, call scripts, evaluation and documentation |

**What we learned** — Unreliable connections make a saved request easy to mistake for a delivered one. Separate receipts make the difference visible. Detailed global maps also exceed typical device storage, so the app pairs a broad overview with a small set of local areas.

## Licenses

| Component | License and credits |
| --- | --- |
| ReliefRank source code | [Apache License 2.0](LICENSE) |
| Bundled libraries, icons and fonts | [Individual software licenses](docs/SOURCES.md#bundled-software-licenses) |
| OpenStreetMap vector data | [© OpenStreetMap contributors · ODbL 1.0](https://www.openstreetmap.org/copyright) |
| Satellite imagery and terrain | [ESA WorldCover · CC BY 4.0, NASA and other imagery credits](docs/SOURCES.md#earth-integration) · [Terrain notices](docs/TERRAIN.md) |
| Emergency directory | [Source acknowledgements and reuse terms](docs/SOURCES.md) |

[Contribute a language pack](docs/CONTRIBUTING.md) · [Explore the Earth architecture](docs/EARTH.md#architecture) · [Back to quick start ↑](#quick-start)

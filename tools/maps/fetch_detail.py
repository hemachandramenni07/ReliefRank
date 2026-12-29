"""Build small, reusable offline layers for the globe. Runs independently of the app."""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sys
import hashlib, math, time, json, os, shutil
import requests

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import config

ROOT = Path(os.getenv("RR_EARTH_DATA") or config.DATA_DIR / "earth") / "detail"
POINTS = [
    (10.90364, 76.89966),
    (17.385, 78.4867),
    (40.7527, -73.9772),
    (27.9881, 86.925),
]
SOURCES = {
    "roads": "https://tiles.openfreemap.org/planet/latest/{z}/{x}/{y}.pbf",
    "height": "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
}


def files():
    # Sample the requested camera flight. This strip is not a travel route.
    for step in range(501):
        lat, lon = (a + (b - a) * step / 500 for a, b in zip(*POINTS[:2]))
        for kind, z in [
            ("roads", 7),
            ("roads", 9),
            ("roads", 11),
            ("roads", 12),
            ("height", 7),
            ("height", 10),
        ]:
            x = (lon + 180) / 360 * 2**z
            y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * 2 ** (z - 1)
            yield kind, z, int(x), int(y)
    for z in range(4):
        for x in range(2**z):
            for y in range(2**z):
                yield "height", z, x, y
    for lat, lon in POINTS:
        for kind, levels in [("height", [7, 10]), ("roads", [9, 11, 12, 14])]:
            for z in levels:
                cx = (lon + 180) / 360 * 2**z
                cy = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * 2 ** (
                    z - 1
                )
                width = 3 if z in (10, 14) else 2
                for x in range(round(cx - width / 2), round(cx - width / 2) + width):
                    for y in range(
                        round(cy - width / 2), round(cy - width / 2) + width
                    ):
                        yield kind, z, x, y


def get(task):
    kind, z, x, y = task
    url = SOURCES[kind].format(z=z, x=x, y=y)
    file = ROOT / f"{kind}/{z}/{x}/{y}.{url.split('.')[-1]}"
    file.parent.mkdir(parents=True, exist_ok=True)
    for attempt in range(3):
        try:
            if file.exists():
                data = file.read_bytes()
            else:
                with requests.get(
                    url,
                    headers={
                        "User-Agent": "ReliefRank/3 github.com/hemachandramenni07/ReliefRank"
                    },
                    timeout=22,
                    stream=True,
                ) as r:
                    if r.status_code == 404:
                        return None
                    r.raise_for_status()
                    if int(r.headers.get("Content-Length", 0)) > 5000000:
                        raise ValueError()
                    data = r.content
                if (
                    not data
                    or len(data) > 5000000
                    or (kind == "height" and not data.startswith(b"\x89PNG"))
                    or (kind == "roads" and data[0] != 26)
                ):
                    raise ValueError()
                tmp = file.with_suffix(".part")
                tmp.write_bytes(data)
                tmp.replace(file)
            return [
                file.relative_to(ROOT).as_posix(),
                len(data),
                hashlib.sha256(data).hexdigest(),
            ]
        except (requests.RequestException, ValueError):
            time.sleep(1 + attempt)
    print("Unavailable", url, flush=True)


def main():
    ROOT.mkdir(parents=True, exist_ok=True)
    tasks = sorted(set(files()))
    if shutil.disk_usage(ROOT).free < len(tasks) * 5000000 + 300000000:
        raise OSError("Not enough free storage")
    result = []
    with ThreadPoolExecutor(4) as pool:
        for i, row in enumerate(pool.map(get, tasks)):
            if row:
                result.append(row)
            if i % 15 == 0:
                print(i, len(tasks), flush=True)
    print(len(result), sum(r[1] for r in result), flush=True)
    index = dict(
        tiles=result,
        sources=SOURCES,
        created=time.strftime("%Y-%m-%d"),
        coverage=POINTS,
        resolution="XYZ, 256px Terrarium z0–3,7,10. OpenMapTiles PBF z7,9,11,12,14",
        license="© OpenStreetMap contributors ODbL via OpenFreeMap, OpenMapTiles. Mapzen terrain via AWS, see docs/TERRAIN.md",
    )
    (ROOT / "index.json").write_text(json.dumps(index), encoding="utf8")


if __name__ == "__main__":
    main()

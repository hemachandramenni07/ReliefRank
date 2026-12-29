"""Optional local ingestion of 2021 ESA WorldCover Sentinel-2 RGBNIR.
Read only COG blocks that cover each area. Keep intermediate bytes outside Git.
"""

import argparse
import hashlib
import json
import math
import os
import re
import sys
import time
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import requests
import tifffile
from PIL import Image

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import config

CACHE = Path(os.getenv("RR_EARTH_DATA") or config.DATA_DIR / "earth") / "s2"
OUT = config.ROOT_DIR / "server/static/cover"
AREAS = [
    ("amrita", 10.90364, 76.89966, 1),
    ("hyderabad", 17.385, 78.4867, 0),
    ("new-york", 40.7527, -73.9772, 0),
    ("kochi", 9.9525, 76.271, 0),
    ("munnar", 10.087, 77.061, 0),
    ("coimbatore", 11.008, 76.961, 0),
    ("everest", 27.9881, 86.925, 0),
]


def block(url, start, length):
    file = CACHE / (url.split("/")[-1] + "." + str(start))
    if file.exists() and file.stat().st_size == length:
        return file.read_bytes()
    for attempt in range(5):
        try:
            with requests.get(
                url,
                headers={"Range": f"bytes={start}-{start + length - 1}"},
                stream=True,
                timeout=32,
            ) as r:
                if r.status_code != 206 or not r.headers.get(
                    "Content-Range", ""
                ).startswith(f"bytes {start}-{start + length - 1}/"):
                    raise IOError(str(r.status_code))
                data = r.content
                if len(data) != length:
                    raise IOError("short transfer")
                file.write_bytes(data)
                return data
        except (requests.RequestException, OSError):
            if attempt == 4:
                raise
            time.sleep(1 + attempt)


def area(name, lat, lon, pad):
    south, west = math.floor(lat), math.floor(lon)
    ycode = ("N" if south >= 0 else "S") + f"{abs(south):02d}"
    xcode = ("E" if west >= 0 else "W") + f"{abs(west):03d}"
    url = f"https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021/{ycode}/ESA_WorldCover_10m_2021_v200_{ycode}{xcode}_S2RGBNIR.tif"
    import io

    with tifffile.TiffFile(io.BytesIO(block(url, 0, 65536))) as tif:
        page = tif.pages[0]
        assert (
            page.shape == (12000, 12000, 4)
            and page.tilewidth == 1024
            and page.tilelength == 1024
            and page.compression == 8
            and page.predictor == 2
        )
        offsets, sizes = page.dataoffsets, page.databytecounts
    tx = int((lon - west) * 12000) // 1024
    ty = int((south + 1 - lat) * 12000) // 1024
    x0, x1 = max(0, tx - pad), min(12, tx + pad + 1)
    y0, y1 = max(0, ty - pad), min(12, ty + pad + 1)
    arr = np.zeros(((y1 - y0) * 1024, (x1 - x0) * 1024, 4), dtype=np.uint16)

    def read(pair):
        x, y = pair
        i = y * 12 + x
        tile = block(url, offsets[i], sizes[i])
        raw = np.frombuffer(zlib.decompress(tile), dtype="<u2").reshape(1024, 1024, 4)
        j, k = (y - y0) * 1024, (x - x0) * 1024
        np.cumsum(raw, axis=1, dtype=np.uint16, out=arr[j : j + 1024, k : k + 1024])

    with ThreadPoolExecutor(3) as pool:
        list(pool.map(read, [(x, y) for y in range(y0, y1) for x in range(x0, x1)]))
    arr = arr[: 12000 - y0 * 1024, : 12000 - x0 * 1024]
    h, w = arr.shape[:2]
    vis = np.empty((h, w, 3), np.uint8)
    forest = np.empty((h, w), np.uint8)
    for i in range(0, h, 128):
        sl = slice(i, i + 128)
        a = arr[sl].astype("f")
        r, g, b, nir = a.transpose(2, 0, 1)
        ndvi = (nir - r) / (nir + r + 1)
        forest[sl] = np.clip((ndvi - 0.27) * 450, 0, 255)
        color = np.maximum(0, a[:, :, :3] - np.array([165, 160, 160], dtype="f"))
        color = 255 * np.power(np.minimum(1, color / 3400), 0.72)
        color = color * 1.26 - color.mean(axis=2, keepdims=True) * 0.26
        color[:, :, 1] += np.clip((ndvi - 0.25) * 30, 0, 15)
        vis[sl] = np.clip(color, 0, 255)
    result = dict(
        name=name,
        west=west + x0 * 1024 / 12000,
        north=south + 1 - y0 * 1024 / 12000,
        width=w,
        height=h,
        url=url,
        files={},
    )
    for code, pix in [("rgb", vis), ("ndvi", forest)]:
        path = OUT / f"{name}-{code}.webp"
        Image.fromarray(pix).save(path, quality=88 if code == "rgb" else 69, method=3)
        result["files"][path.name] = hashlib.sha256(path.read_bytes()).hexdigest()
    print("Saved", name, w, h, flush=True)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--site",
        nargs=3,
        metavar=("NAME", "LAT", "LON"),
        help="Add or refresh one area in the offline globe",
    )
    parser.add_argument(
        "--pad",
        type=int,
        choices=(0, 1, 2),
        default=1,
        help="Number of adjacent 1024 pixel blocks on each side inside the same one-degree source",
    )
    args = parser.parse_args()
    sites = AREAS
    if args.site:
        name, lat, lon = args.site
        if not re.fullmatch("[a-z0-9][a-z0-9-]{0,49}", name):
            parser.error("Use lowercase letters, digits and hyphens for the site name")
        lat, lon = float(lat), float(lon)
        if not (-85 <= lat <= 85 and -180 <= lon < 180):
            parser.error("Coordinates are outside the map projection")
        sites = [(name, lat, lon, args.pad)]
    CACHE.mkdir(exist_ok=True, parents=True)
    OUT.mkdir(exist_ok=True)
    manifest = OUT / "index.json"
    entries = (
        {r["name"]: r for r in json.loads(manifest.read_text(encoding="utf8"))}
        if manifest.exists()
        else {}
    )
    failed = []
    for spec in sites:
        try:
            entries[spec[0]] = area(*spec)
        except Exception as err:
            failed.append(spec[0])
            print("Skipped", spec[0], err, flush=True)
            continue
        temp = manifest.with_suffix(".tmp")
        temp.write_text(json.dumps(list(entries.values()), indent=1), encoding="utf8")
        temp.replace(manifest)
    if failed:
        raise SystemExit("Incomplete coverage for " + ", ".join(failed))


if __name__ == "__main__":
    main()

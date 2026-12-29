"""Install licensed local Earth datasets. Without settings, install NASA imagery.
Set RR_INSTALL to world, overview or a path to a JSON manifest. Re-run to resume.
"""

import hashlib
import json
import os
import re
import shutil
import sys
import time
import zipfile
from pathlib import Path
from urllib.parse import urlsplit
import requests

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import config

BASE = Path(os.getenv("RR_EARTH_DATA") or config.DATA_DIR / "earth").resolve()
PLANET = dict(
    id="planet",
    kind="vector",
    version="20261228",
    source="https://build.protomaps.com/20261228.pmtiles",
    size=140628144500,
    attribution="© OpenStreetMap contributors, Protomaps",
    license="ODbL 1.0",
    coverage="world",
    resolution="PMTiles vector z0–15",
)
NASA = dict(
    id="marble",
    kind="imagery",
    version="200401",
    sha256="c2f2c80a352518cfea23d462dad6f6e778375ddd74bbec5786bcfc85cc49c61d",
    source="https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-base/january/world.200401.3x21600x10800.jpg",
    size=23716627,
    attribution="NASA Earth Observatory / Reto Stöckli",
    license="NASA Earth Observatory image use guidelines",
    coverage="world",
    resolution="21600 × 10800, ~2 km at equator",
    maxzoom=5,
)
KINDS = {
    "vector": "map.pmtiles",
    "terrain": "layer.json",
    "tiles": "tileset.json",
    "model": "model.glb",
    "imagery": "source.jpg",
    "xyz": "0/0/0.png",
}


def sha(p):
    with p.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def space(root, n):
    if shutil.disk_usage(root).free < n + 256000000:
        raise OSError(f"Need {n:,} bytes plus 256 MB free space on {root.anchor}")


def fetch(meta, path):
    """Resume a single immutable artifact with Range and identity transport."""
    size = meta["size"]
    src = meta["source"]
    if path.exists() and path.stat().st_size > size:
        raise ValueError("Partial file exceeds manifest size")
    for attempt in range(5):
        offset = path.stat().st_size if path.exists() else 0
        if offset == size:
            break
        space(path.parent, size - offset)
        try:
            if urlsplit(src).scheme == "https":
                h = {"Accept-Encoding": "identity"}
                if offset:
                    h["Range"] = f"bytes={offset}-"
                with requests.get(src, stream=True, timeout=(12, 65), headers=h) as r:
                    r.raise_for_status()
                    if r.status_code == 200:
                        offset = 0
                        space(path.parent, size)
                    elif (
                        r.status_code != 206
                        or r.headers.get("Content-Range")
                        != f"bytes {offset}-{size - 1}/{size}"
                    ):
                        raise ValueError("Unexpected partial response")
                    if (
                        int(r.headers.get("Content-Length", size - offset))
                        != size - offset
                    ):
                        raise ValueError("Source changed. Check size and version")
                    with path.open("ab" if offset else "wb") as f:
                        for block in r.iter_content(512 * 1024):
                            if f.tell() + len(block) > size:
                                raise ValueError("Transfer too large")
                            f.write(block)
                            if (
                                f.tell() % (8 * 1024 * 1024) < len(block)
                                or f.tell() == size
                            ):
                                print(
                                    meta["id"], f"{f.tell():,} / {size:,}", flush=True
                                )
            else:
                with Path(src).open("rb") as f, path.open("ab") as g:
                    if os.fstat(f.fileno()).st_size != size:
                        raise ValueError("Size mismatch")
                    f.seek(offset)
                    shutil.copyfileobj(f, g)
        except requests.RequestException:
            if attempt == 4:
                raise
            time.sleep(2**attempt)
    if path.stat().st_size != size:
        raise OSError("Incomplete file, retry")
    digest = sha(path)
    if meta.get("sha256") and digest != meta["sha256"].lower():
        path.replace(path.with_suffix(".rejected"))
        raise ValueError("Checksum mismatch, quarantined")
    return digest


def pyramid(source, out, levels):
    from PIL import Image

    Image.MAX_IMAGE_PIXELS = 250000000
    with Image.open(source) as src:
        if src.size != (21600, 10800):
            raise ValueError("Expected full NASA globe")
        for z in range(levels + 1):
            n = 2**z
            print("Imagery level", z, flush=True)
            # Strip processing bounds peak memory at the original decoded image plus one row.
            for y in range(n):
                band = src.resize(
                    (512 * n, 256),
                    Image.Resampling.LANCZOS,
                    box=(0, y * src.height / n, src.width, (y + 1) * src.height / n),
                )
                for x in range(2 * n):
                    p = out / f"{z}/{x}/{y}.jpg"
                    if p.exists():
                        continue
                    p.parent.mkdir(exist_ok=True, parents=True)
                    t = p.with_suffix(".part")
                    band.crop((256 * x, 0, 256 * x + 256, 256)).save(
                        t, "JPEG", quality=90
                    )
                    t.replace(p)


def unpack_zip(file, root):
    root.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(file) as z:
        space(root, sum(v.file_size for v in z.infolist()))
        for item in z.infolist():
            p = (root / item.filename).resolve()
            if (
                root.resolve() not in p.parents
                or ":" in item.filename
                or "\\" in item.filename
            ):
                raise ValueError("Invalid archive path")
            if item.is_dir():
                continue
            p.parent.mkdir(parents=True, exist_ok=True)
            with z.open(item) as src, p.open("wb") as dst:
                shutil.copyfileobj(src, dst)


def install(meta, base=BASE):
    kind = meta["kind"]
    if kind not in KINDS or not re.fullmatch("[a-z0-9-]{1,48}", meta["id"]):
        raise ValueError("Invalid manifest")
    if not all(
        meta.get(k)
        for k in (
            "size",
            "source",
            "version",
            "license",
            "attribution",
            "coverage",
            "resolution",
        )
    ):
        raise ValueError("Incomplete manifest")
    name = meta["id"]
    dest = base / name
    stage = base / ("." + name)
    stage.mkdir(parents=True, exist_ok=True)
    if dest.exists():
        record = json.loads((dest / "record.json").read_text("utf8"))
        if record["version"] != meta["version"] or record["source"] != meta["source"]:
            raise ValueError("Use a distinct id for each version")
        print("Verifying", name)
        for key, digest in record["files"].items():
            if sha(dest / key) != digest:
                raise ValueError("Corrupt installation: " + key)
        if meta.get("sha256") and meta["sha256"] != record["sha256"]:
            raise ValueError("Incorrect installed checksum")
        return record
    is_zip = kind in ("terrain", "tiles", "xyz")
    file = stage / ("package.zip" if is_zip else KINDS[kind])
    part = file.with_suffix(".part")
    if file.exists():
        file.replace(part)
    if kind == "imagery":
        space(stage, 200000000)
    digest = fetch(meta, part)
    part.replace(file)
    if kind == "imagery":
        pyramid(file, stage, meta["maxzoom"])
    if is_zip:
        unpack_zip(file, stage / "content")
        if not (stage / "content" / KINDS[kind]).is_file():
            raise ValueError("Wrong archive layout")
    if kind in ("model", "vector"):
        magic = b"glTF" if kind == "model" else b"PMTiles\x03"
        with file.open("rb") as stream:
            if stream.read(len(magic)) != magic:
                raise ValueError("Wrong file type")
    files = [p for p in stage.rglob("*") if p.is_file() and p.name != "record.json"]
    record = dict(
        meta,
        sha256=digest,
        installedBytes=sum(p.stat().st_size for p in files),
        files={
            p.relative_to(stage).as_posix(): sha(p) if p != file else digest
            for p in files
        },
    )
    (stage / "record.json").write_text(json.dumps(record), encoding="utf8")
    stage.rename(dest)
    print("Installed", name, record["installedBytes"], digest)
    return record


if __name__ == "__main__":
    opt = os.getenv("RR_INSTALL") or "marble"
    if opt == "overview":
        from tools.maps.world_extract import overview

        overview(BASE, PLANET)
    elif opt in ("marble", "world"):
        install(NASA if opt == "marble" else PLANET)
    else:
        spec = json.loads(Path(opt).read_text("utf8"))
        if not re.fullmatch("[a-fA-F0-9]{64}", spec.get("sha256", "")):
            raise ValueError("Expected SHA-256 required")
        install(spec)

"""Exercise local glTF, raster and 3D Tiles using synthetic, temporary fixtures."""

import json
import os
import struct
import sys
import tempfile
import zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from tools.maps.earth_install import install, sha
from tests.browser.verify_earth import deployment


def triangle():
    vertices = struct.pack("<9f", -125, 0, 0, 125, 0, 0, 0, 250, 0)
    model = {
        "asset": {"version": "2.0"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "material": 0}]}],
        "materials": [
            {
                "doubleSided": True,
                "pbrMetallicRoughness": {
                    "baseColorFactor": [1, 0.1, 0.05, 1],
                    "metallicFactor": 0,
                },
            }
        ],
        "buffers": [{"byteLength": len(vertices)}],
        "bufferViews": [{"buffer": 0, "byteLength": len(vertices)}],
        "accessors": [
            {
                "bufferView": 0,
                "componentType": 5126,
                "type": "VEC3",
                "count": 3,
                "min": [-125, 0, 0],
                "max": [125, 250, 0],
            }
        ],
    }
    meta = json.dumps(model).encode()
    meta += b" " * (-len(meta) % 4)
    return (
        struct.pack(
            "<4sIIII", b"glTF", 2, len(meta) + len(vertices) + 28, len(meta), 0x4E4F534A
        )
        + meta
        + struct.pack("<II", len(vertices), 0x004E4942)
        + vertices
    )


def fixtures(root):
    from PIL import Image

    model = triangle()
    (root / "model.glb").write_bytes(model)
    # At longitude and latitude zero, ENU columns are +Y, +Z and +X.
    transform = [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 6378237, 0, 0, 1]
    tileset = {
        "asset": {"version": "1.1"},
        "geometricError": 200,
        "root": {
            "transform": transform,
            "boundingVolume": {"sphere": [0, 0, 125, 250]},
            "geometricError": 0,
            "refine": "REPLACE",
            "content": {"uri": "marker.glb"},
        },
    }
    with zipfile.ZipFile(root / "tiles.zip", "w") as z:
        z.writestr("tileset.json", json.dumps(tileset))
        z.writestr("marker.glb", model)
    Image.new("RGB", (256, 256), (36, 69, 90)).save(root / "test.png")
    with zipfile.ZipFile(root / "xyz.zip", "w") as z:
        z.write(root / "test.png", "0/0/0.png")
    with zipfile.ZipFile(root / "terrain.zip", "w") as z:
        z.writestr(
            "layer.json",
            json.dumps(
                {
                    "format": "heightmap-1.0",
                    "version": "1.0.0",
                    "scheme": "tms",
                    "tiles": ["{z}/{x}/{y}.terrain"],
                    "maxzoom": 0,
                    "available": [[{"startX": 0, "startY": 0, "endX": 1, "endY": 0}]],
                }
            ),
        )
        for x in range(2):
            z.writestr(
                f"0/{x}/0.terrain", struct.pack("<H", 5050) * (65 * 65) + bytes([0, 0])
            )
    for key in ["model", "tiles", "xyz", "terrain"]:
        file = root / (key + (".glb" if key == "model" else ".zip"))
        install(
            dict(
                id=key,
                kind=key,
                source=str(file),
                size=file.stat().st_size,
                sha256=sha(file),
                license="Synthetic",
                attribution="Test " + key,
                coverage="Synthetic",
                resolution="Test",
                version="1",
                lat=0,
                lon=0,
                altitude=100,
                maxzoom=0,
            ),
            root,
        )


def main():
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        os.environ["RR_EARTH_DATA"] = str(root)
        fixtures(root)
        with deployment() as base, sync_playwright() as w:
            b = w.chromium.launch(
                channel="chrome", args=["--enable-unsafe-swiftshader"]
            )
            p = b.new_page(viewport={"width": 820, "height": 700})
            p.set_default_timeout(60000)
            errors = []
            used = []
            p.on("pageerror", lambda error: errors.append(str(error)))
            p.on(
                "response",
                lambda r: (
                    used.append(r.url.split("earth-data/")[-1])
                    if "/earth-data/" in r.url and r.status == 200
                    else None
                ),
            )
            p.goto(base)
            p.locator(".marker.origin").first.wait_for()
            p.click("#globe")
            p.fill("#e-query", "0, 0")
            p.press("#e-query", "Enter")
            p.wait_for_timeout(5000)
            Path("work/fixture-review").mkdir(exist_ok=True, parents=True)
            for k in ("model", "tiles", "xyz", "terrain"):
                p.eval_on_selector(
                    "#e-pack",
                    '(e,k)=>{e.value=k;e.dispatchEvent(new Event("change"))}',
                    k,
                )
                p.locator('#e-source:has-text("Test ' + k + '")').wait_for()
                p.wait_for_timeout(3500)
                p.screenshot(path=f"work/fixture-review/{k}.jpg")
            print("Loaded", sorted(set(used))[:10], flush=True)
            assert {
                "model/model.glb",
                "tiles/content/marker.glb",
                "xyz/content/0/0/0.png",
                "terrain/content/0/0/0.terrain",
            } <= set(used)
            assert not errors, errors
            b.close()


if __name__ == "__main__":
    main()

"""Expose explicitly installed datasets and browser-restricted client keys only."""

import json
import os
import re
from pathlib import Path
from fastapi import HTTPException
from fastapi.responses import FileResponse
import config

BASE = Path(os.getenv("RR_EARTH_DATA") or config.DATA_DIR / "earth").resolve()


def register(app):
    files = {}
    layers = []
    for record in BASE.glob("*/record.json"):
        name = record.parent.name
        if not re.fullmatch("[a-z0-9-]{1,48}", name) or name in ("overview", "marble"):
            continue
        try:
            data = json.loads(record.read_text("utf8"))
            layer = {
                k: data[k]
                for k in ("id", "kind", "attribution", "coverage", "resolution")
            }
            if layer["id"] != name:
                continue
            layer.update(
                {
                    k: data[k]
                    for k in ("lat", "lon", "altitude", "heading", "scale", "maxzoom")
                    if k in data
                }
            )
            for rel in data["files"]:
                path = (record.parent / rel).resolve()
                safe = path.suffix.lower() in (
                    ".json",
                    ".gltf",
                    ".glb",
                    ".b3dm",
                    ".cmpt",
                    ".i3dm",
                    ".pnts",
                    ".subtree",
                    ".bin",
                    ".webp",
                    ".png",
                    ".jpg",
                    ".jpeg",
                    ".ktx2",
                    ".terrain",
                    ".pmtiles",
                )
                if (
                    safe
                    and (
                        rel.startswith("content/")
                        or rel in ("model.glb", "map.pmtiles")
                    )
                    and record.parent in path.parents
                ):
                    files[name + "/" + rel] = path
            layers.append(layer)
        except (OSError, ValueError, KeyError):
            continue

    @app.get("/api/earth")
    def settings():
        public = os.getenv("RR_PUBLIC_MAP_KEYS") == "1"
        return {
            "ion": os.getenv("CESIUM_ION_ACCESS_TOKEN", "") if public else "",
            "google": os.getenv("GOOGLE_MAPS_API_KEY", "") if public else "",
            "layers": layers,
        }

    @app.get("/earth-data/{key:path}")
    async def dataset(key: str):
        file = files.get(key)
        if not file or not file.is_file():
            raise HTTPException(404)
        with file.open("rb") as f:
            gz = f.read(2) == b"\x1f\x8b"
        return FileResponse(file, headers={"Content-Encoding": "gzip"} if gz else {})

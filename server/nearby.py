"""Bounded, stateless fetches for a GPS-triggered area. No coordinate logs or disk cache."""

import gzip
import os
import struct
from functools import lru_cache
from threading import BoundedSemaphore
from typing import Literal

import requests
from fastapi import HTTPException, Response
from pydantic import BaseModel, ConfigDict

slots = BoundedSemaphore(4)
UA = "ReliefRank-Nearby/1.0 (+https://github.com/hemachandramenni07/ReliefRank)"


class Tile(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    layer: Literal["area", "detail", "dem", "cover"]
    z: int
    x: int
    y: int


def download(url, limit, start=None):
    headers = {"User-Agent": UA}
    if start is not None:
        headers.update(
            {
                "Range": f"bytes={start}-{start + limit - 1}",
                "Accept-Encoding": "identity",
            }
        )
    with requests.get(
        url, timeout=(6, 18), headers=headers, stream=True, allow_redirects=False
    ) as r:
        if r.status_code in (204, 404):
            raise HTTPException(404, "Tile unavailable")
        if start is not None:
            if r.status_code != 206 or not r.headers.get(
                "Content-Range", ""
            ).startswith(f"bytes {start}-{start + limit - 1}/"):
                raise ValueError("Invalid range")
        elif r.status_code != 200:
            raise ValueError("Provider unavailable")
        if int(r.headers.get("Content-Length", 0)) > limit:
            raise ValueError("Oversized tile")
        data = bytearray()
        for part in r.iter_content(65536):
            if len(data) + len(part) > limit:
                raise ValueError("Oversized tile")
            data.extend(part)
        if not data or (start is not None and len(data) != limit):
            raise ValueError("Incomplete tile")
        return bytes(data)


@lru_cache(maxsize=32)
def directory(url):
    # ESA's tiled, little-endian RGBNIR GeoTIFFs. Only accept their published
    # layout. Send one deflated block for decoding in the device's worker.
    buf = download(url, 65536, 0)
    if buf[:4] != b"II*\0":
        raise ValueError()
    pos = struct.unpack_from("<I", buf, 4)[0]
    tags = {}
    for i in range(struct.unpack_from("<H", buf, pos)[0]):
        off = pos + 2 + 12 * i
        key, kind, count, ptr = struct.unpack_from("<HHII", buf, off)
        if key not in (256, 257, 258, 259, 277, 284, 317, 322, 323, 324, 325):
            continue
        if kind not in (3, 4) or count > 144:
            raise ValueError()
        if count * (2 if kind == 3 else 4) <= 4:
            ptr = off + 8
        tags[key] = struct.unpack_from(
            "<" + ("H" if kind == 3 else "I") * count, buf, ptr
        )
    for tag, want in {
        256: 12000,
        257: 12000,
        259: 8,
        277: 4,
        317: 2,
        322: 1024,
        323: 1024,
    }.items():
        if tags.get(tag) != (want,):
            raise ValueError()
    if (
        tags.get(258) != (16,) * 4
        or tags.get(284, (1,)) != (1,)
        or any(len(tags.get(k, ())) != 144 for k in [324, 325])
    ):
        raise ValueError()
    return tags[324], tags[325]


def tile_bytes(tile):
    layer, z, x, y = tile.layer, tile.z, tile.x, tile.y
    if layer == "cover":
        if z != 0 or not 0 <= x < 360 * 12 or not 0 <= y < 180 * 12:
            raise HTTPException(422, "Invalid block")
        west, u = divmod(x, 12)
        north, v = divmod(y, 12)
        west -= 180
        south = 89 - north
        lat = ("N" if south >= 0 else "S") + f"{abs(south):02d}"
        lon = ("E" if west >= 0 else "W") + f"{abs(west):03d}"
        url = f"https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021/{lat}/ESA_WorldCover_10m_2021_v200_{lat}{lon}_S2RGBNIR.tif"
        offsets, sizes = directory(url)
        idx = v * 12 + u
        if not 0 < sizes[idx] <= 9000000:
            raise ValueError()
        return download(url, sizes[idx], offsets[idx])
    if (
        z not in {"detail": (14,), "dem": (10,), "area": range(5, 13)}[layer]
        or min(x, y) < 0
        or max(x, y) >= 2**z
    ):
        raise HTTPException(422, "Invalid tile")
    if layer == "dem":
        data = download(
            f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
            600000,
        )
        if data[:8] != b"\x89PNG\r\n\x1a\n" or struct.unpack_from(">II", data, 16) != (
            256,
            256,
        ):
            raise ValueError()
    else:
        data = download(
            f"https://tiles.openfreemap.org/planet/latest/{z}/{x}/{y}.pbf", 5000000
        )
        if data[0] != 26:
            raise ValueError()
    return data


def register_nearby(app):
    @app.post("/api/nearby-tile")
    def nearby(tile: Tile):
        if os.getenv("RR_NEARBY", "1") == "0":
            raise HTTPException(403, "Nearby downloads disabled")
        if not slots.acquire(timeout=3):
            raise HTTPException(429, "Map fetch busy")
        try:
            data = tile_bytes(tile)
            if tile.layer in ("detail", "area"):
                return Response(
                    gzip.compress(data, compresslevel=5), media_type="application/gzip"
                )
            return Response(data, media_type="application/octet-stream")
        except (requests.RequestException, ValueError, struct.error, OverflowError):
            raise HTTPException(503, "Map tile unavailable") from None
        finally:
            slots.release()

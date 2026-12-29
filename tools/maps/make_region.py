"""Build an offline map from your existing local XYZ files. No network calls.

Use OpenMapTiles-compatible PBF under tiles/streets/z/x/y.pbf and optionally
Terrarium elevation PNG under tiles/elevation/10/x/y.png. Edit CENTER first.
"""
from pathlib import Path
import gzip
import json
import math
import struct
import zlib

ROOT = Path(__file__).resolve().parents[2]
CENTER = (9.971, 76.287)
SOURCE = ROOT / "tiles"
OUTPUT = ROOT / "region.rr"


def flat_tile():
    def chunk(kind, payload):
        return struct.pack(">I", len(payload)) + kind + payload + struct.pack(">I", zlib.crc32(kind + payload))
    header = struct.pack(">IIBBBBB", 256, 256, 8, 2, 0, 0, 0)
    rows = (b"\x00" + bytes((128, 0, 0)) * 256) * 256
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) +
            chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


def build(center, directory, output):
    lat, lon = center
    if abs(lat) > 84 or abs(lon) > 179:
        raise ValueError("Center outside supported bounds")
    parts, entries, size = [], [], 0
    for z, width in ((10, 3), (11, 4), (12, 4), (14, 6)):
        cx = (lon + 180) / 360 * 2**z
        cy = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2**z
        x0, y0 = round(cx - width / 2), round(cy - width / 2)
        for x in range(x0, x0 + width):
            for y in range(y0, y0 + width):
                if z == 10:
                    path = directory / "elevation" / "10" / str(x) / f"{y}.png"
                    data = path.read_bytes() if path.exists() else flat_tile()
                else:
                    path = directory / "streets" / str(z) / str(x) / f"{y}.pbf"
                    data = path.read_bytes() if path.exists() else b""
                    if data.startswith(b"\x1f\x8b"):
                        data = gzip.decompress(data)
                size += len(data)
                if len(data) > 5_000_000 or size > 49_000_000:
                    raise ValueError("Map exceeds size limit")
                parts.append(data)
                entries.append([z, x, y, len(data)])
    if not any(n for z, x, y, n in entries if z == 12):
        raise ValueError("Missing zoom 12 street data near this center")
    meta = dict(name="My area", lat=lat, lon=lon, tiles=entries)
    blob = gzip.compress(json.dumps(meta).encode() + b"\n" + b"".join(parts), 6)
    with output.open("xb") as file:
        file.write(blob)
    print(f"Created {output} with {sum(bool(p) for p in parts)} tiles")


if __name__ == "__main__":
    build(CENTER, SOURCE, OUTPUT)

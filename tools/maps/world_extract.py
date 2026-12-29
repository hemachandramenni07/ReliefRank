"""Small whole-world PMTiles v3 overview using the provider's public Range endpoint."""

import gzip
import time
import tempfile
import requests
from pmtiles.reader import Reader
from pmtiles.writer import Writer
from pmtiles.tile import tileid_to_zxy
from .earth_install import install, sha, space


def overview(base, planet):
    root = base / ".ranges"
    root.mkdir(parents=True, exist_ok=True)
    space(root, 500000000)
    tempfile.tempdir = str(root)
    session = requests.Session()
    memory = {}

    def read(start, length):
        if start < 16384:
            at, n = 0, 16384
        elif start >= 140273149478:
            at, n = start, length
        else:
            n = 2097152
            at = 16384 + (start - 16384) // n * n
            if start + length > at + n:
                split = at + n - start
                return read(start, split) + read(at + n, length - split)
        file = root / f"{at}-{n}"
        if at not in memory:
            if not file.exists():
                print("Range", at, n, flush=True)
                for i in range(4):
                    try:
                        with session.get(
                            planet["source"],
                            headers={
                                "Range": f"bytes={at}-{at + n - 1}",
                                "Accept-Encoding": "identity",
                            },
                            timeout=28,
                            stream=True,
                        ) as r:
                            if (
                                r.status_code != 206
                                or r.headers.get("Content-Range")
                                != f"bytes {at}-{at + n - 1}/{planet['size']}"
                            ):
                                raise ValueError("Range mismatch")
                            data = r.content
                            if len(data) != n:
                                raise ValueError("Incomplete block")
                        part = file.with_suffix(".part")
                        part.write_bytes(data)
                        part.replace(file)
                        break
                    except (ValueError, requests.RequestException):
                        if i == 3:
                            raise
                        time.sleep(1 + i)
            if len(memory) > 12:
                memory.clear()
            memory[at] = file.read_bytes()
        return memory[at][start - at : start - at + length]

    remote = Reader(read)
    header = remote.header()
    meta = remote.metadata()
    out = root / "overview.pmtiles"
    with out.open("wb") as f:
        writer = Writer(f)
        for i in range((4**6 - 1) // 3):
            tile = remote.get(*tileid_to_zxy(i))
            if tile:
                gzip.decompress(tile)
                writer.write_tile(i, tile)
        meta["maxzoom"] = 5
        writer.finalize(header, meta)
    install(
        dict(
            planet,
            id="overview",
            source=str(out),
            origin=planet["source"],
            resolution="PMTiles z0–5 worldwide",
            size=out.stat().st_size,
            sha256=sha(out),
        ),
        base,
    )

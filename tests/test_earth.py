import io
import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch
import zipfile
from tools.maps import earth_install as installer


class Transfer:
    def __init__(self, payload, start):
        self.data = payload[start:]
        self.status_code = 206 if start else 200
        self.headers = {
            "Content-Range": f"bytes {start}-{len(payload) - 1}/{len(payload)}",
            "Content-Length": str(len(self.data)),
        }

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass

    def raise_for_status(self):
        pass

    def iter_content(self, chunk):
        yield self.data


class EarthTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.part = self.root / "test.part"
        self.data = b"PMTiles\x03" + bytes(range(128))
        self.meta = dict(installer.PLANET, id="trial", size=len(self.data))

    def test_resume_and_recheck(self):
        stage = self.root / ".trial"
        stage.mkdir()
        (stage / "map.part").write_bytes(self.data[:32])
        with patch.object(
            installer.requests, "get", return_value=Transfer(self.data, 32)
        ) as get:
            installed = installer.install(self.meta, self.root)
            self.assertEqual(get.call_args.kwargs["headers"]["Range"], "bytes=32-")
            self.assertEqual(installer.install(self.meta, self.root), installed)
            get.assert_called_once()
        (self.root / "trial/map.pmtiles").write_bytes(b"bad")
        with self.assertRaises(ValueError):
            installer.install(self.meta, self.root)

    def test_ignored_range_restarts(self):
        self.part.write_bytes(b"wrong")
        with patch.object(
            installer.requests, "get", return_value=Transfer(self.data, 0)
        ):
            installer.fetch(self.meta, self.part)
        self.assertEqual(self.part.read_bytes(), self.data)

    def test_bad_digest_is_quarantined(self):
        self.meta["sha256"] = "0" * 64
        with (
            patch.object(
                installer.requests, "get", return_value=Transfer(self.data, 0)
            ),
            self.assertRaises(ValueError),
        ):
            installer.fetch(self.meta, self.part)
        self.assertFalse(self.part.exists())
        self.assertTrue(self.part.with_suffix(".rejected").exists())

    def test_extraction_rejects_parent(self):
        file = io.BytesIO()
        with zipfile.ZipFile(file, "w") as z:
            z.writestr("../outside", b"no")
        with self.assertRaises(ValueError):
            installer.unpack_zip(file, self.root)

    def test_planet_size_guard(self):
        with patch.object(installer.shutil, "disk_usage") as usage:
            usage.return_value.free = 1024**3
            with self.assertRaises(OSError):
                installer.install(installer.PLANET, self.root)

    def test_server_keys_opt_in(self):
        import os
        from server.earth import register
        from fastapi import FastAPI
        from fastapi.testclient import TestClient

        app = FastAPI()
        register(app)
        with patch.dict(
            os.environ,
            {
                "CESIUM_ION_ACCESS_TOKEN": "test",
                "GOOGLE_MAPS_API_KEY": "test",
                "RR_PUBLIC_MAP_KEYS": "0",
            },
        ):
            data = TestClient(app).get("/api/earth").json()
            self.assertEqual((data["ion"], data["google"]), ("", ""))

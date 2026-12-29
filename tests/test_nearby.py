import gzip
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from server import nearby


class NearbyTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        nearby.register_nearby(app)
        self.client = TestClient(app)
        self.url = "/api/nearby-tile"
        self.tile = dict(layer="detail", z=14, x=11723, y=7596)

    @patch.dict("os.environ", RR_NEARBY="1")
    @patch("server.nearby.download")
    def test_compact_and_bounded(self, fetch):
        fetch.return_value = b"\x1a" + b"x" * 5000
        r = self.client.post(self.url, json=self.tile)
        self.assertEqual(r.status_code, 200)
        self.assertLess(len(r.content), 100)
        self.assertEqual(gzip.decompress(r.content), fetch.return_value)
        fetch.assert_called_once_with(
            "https://tiles.openfreemap.org/planet/latest/14/11723/7596.pbf", 5000000
        )
        for bad in [
            {"x": -1},
            {"y": 16384},
            {"z": 99},
            {"z": True},
            {"url": "unused"},
            {"layer": "invalid"},
            {"layer": "cover", "x": 4320, "z": 0},
        ]:
            self.assertEqual(
                self.client.post(self.url, json=self.tile | bad).status_code, 422
            )
        self.assertEqual(fetch.call_count, 1)

    @patch.dict("os.environ", RR_NEARBY="1")
    @patch("server.nearby.download", return_value=b"invalid")
    def test_malformed(self, fetch):
        self.assertEqual(self.client.post(self.url, json=self.tile).status_code, 503)
        self.assertEqual(
            self.client.post(
                self.url, json=dict(layer="dem", x=0, y=0, z=10)
            ).status_code,
            503,
        )
        self.assertEqual(
            self.client.post(
                self.url, json=dict(layer="cover", x=0, y=0, z=0)
            ).status_code,
            503,
        )

    @patch.dict("os.environ", RR_NEARBY="0")
    @patch("server.nearby.download")
    def test_disabled(self, fetch):
        self.assertEqual(self.client.post(self.url, json=self.tile).status_code, 403)
        fetch.assert_not_called()

    @patch.dict("os.environ", RR_NEARBY="1")
    @patch("server.nearby.directory", return_value=([65536] * 144, [111] * 144))
    @patch("server.nearby.download", return_value=b"data")
    def test_west_south(self, fetch, directory):
        r = self.client.post(
            self.url,
            json=dict(layer="cover", x=12 * (180 - 74) + 1, y=12 * (89 + 34) + 2, z=0),
        )
        self.assertEqual(r.status_code, 200)
        self.assertIn("S34W074", directory.call_args.args[0])
        self.assertEqual(fetch.call_args.args[1:], (111, 65536))

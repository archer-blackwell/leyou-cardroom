import base64
from pathlib import Path
import tempfile
import threading
import unittest
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from support import pattern_png
import preview_server


class SafeTargetTests(unittest.TestCase):
    def test_accepts_png_inside_kit(self):
        out = Path("/tmp/kit")
        self.assertEqual(preview_server.safe_target(out, "2-小游戏备案/1-场景/相关截图", "1-首页.png"),
                         (out / "2-小游戏备案/1-场景/相关截图/1-首页.png").resolve())

    def test_rejects_escape_and_other_types(self):
        out = Path("/tmp/kit")
        self.assertIsNone(preview_server.safe_target(out, "../x", "a.png"))
        self.assertIsNone(preview_server.safe_target(out, "/etc", "a.png"))
        self.assertIsNone(preview_server.safe_target(out, "", "a.js"))
        self.assertIsNone(preview_server.safe_target(out, "", "../a.png"))


class ServerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        root = Path(self.temp.name)
        self.project = root / "game"
        self.project.mkdir()
        (self.project / "game.js").write_text("// entry", encoding="utf-8")
        self.out = root / "kit"
        self.server = preview_server.make_server(self.project, self.out, 0)
        self.base = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.temp.cleanup()

    def post(self, query: dict, body: bytes):
        return urlopen(Request(f"{self.base}/__kit__/save?{urlencode(query)}", data=body, method="POST"), timeout=10)

    def test_serves_harness_and_project_files(self):
        harness = urlopen(f"{self.base}/__kit__/harness.html", timeout=10).read().decode("utf-8")
        self.assertIn("__snap", harness)
        self.assertIn("clock=manual", harness)
        self.assertEqual(urlopen(f"{self.base}/game.js", timeout=10).read(), b"// entry")

    def test_saves_png_into_kit_folder(self):
        data = pattern_png(1, 1, width=20, height=20)
        body = b"data:image/png;base64," + base64.b64encode(data)
        reply = self.post({"name": "1-首页.png", "dir": "2-小游戏备案/1-场景/相关截图"}, body).read().decode("utf-8")
        self.assertIn("saved", reply)
        self.assertEqual((self.out / "2-小游戏备案/1-场景/相关截图/1-首页.png").read_bytes(), data)

    def test_rejects_escape_and_non_png(self):
        body = b"data:image/png;base64," + base64.b64encode(pattern_png(1, 1, width=20, height=20))
        with self.assertRaises(HTTPError) as caught:
            self.post({"name": "x.png", "dir": "../.."}, body)
        self.assertEqual(caught.exception.code, 400)
        with self.assertRaises(HTTPError) as caught:
            self.post({"name": "x.png"}, b"data:image/png;base64," + base64.b64encode(b"not png"))
        self.assertEqual(caught.exception.code, 400)
        self.assertFalse(any(self.out.rglob("*.png")))


if __name__ == "__main__":
    unittest.main()

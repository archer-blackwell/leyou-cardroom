import json
from pathlib import Path
import tempfile
import unittest

import support  # noqa: F401  (adds scripts/ to sys.path)
import scan_project


def write(root: Path, relative: str, text: str) -> None:
    path = root / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


class ScanProjectTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def test_game_capabilities_strings_and_ignored_folders(self):
        write(self.root, "project.config.json", json.dumps({
            "compileType": "game", "appid": "touristappid", "projectname": "demo",
            "packOptions": {"ignore": [{"type": "folder", "value": "tools"}]},
        }))
        write(self.root, "game.json", json.dumps({"deviceOrientation": "portrait"}))
        write(self.root, "game.js", "require('./js/main');")
        write(self.root, "js/main.js", "\n".join([
            "const SHARE = { title: '把不开心，粉碎成星星' };",
            "wx.shareAppMessage(SHARE); wx.getLocation({});",
            "const platform = wx; platform.createInnerAudioContext();",
            "const label = \"开始游戏\"; ctx.fillStyle = '#7054F6';",
            "const shop = '金币商城';",
        ]))
        write(self.root, "tools/preview.js", "wx.requestPayment({}); const t = '不应出现';")
        write(self.root, "node_modules/x/index.js", "wx.createRewardedVideoAd();")
        facts = scan_project.scan(self.root)
        self.assertEqual(facts["kind"], "game")
        self.assertTrue(facts["appid_is_placeholder"])
        self.assertEqual(facts["orientation"], "portrait")
        self.assertEqual(facts["capabilities"]["share"], ["shareAppMessage"])
        self.assertEqual(facts["capabilities"]["audio"], ["createInnerAudioContext"])
        self.assertNotIn("payment", facts["capabilities"])
        self.assertNotIn("ads", facts["capabilities"])
        self.assertEqual(facts["privacy_apis"], ["位置信息（wx.getLocation）"])
        self.assertIn("把不开心，粉碎成星星", facts["ui_strings"])
        self.assertIn("开始游戏", facts["ui_strings"])
        self.assertNotIn("不应出现", facts["ui_strings"])
        self.assertIn("金币", facts["currency_words"])
        self.assertEqual(facts["colors"][0], "#7054f6")

    def test_miniprogram_pages_and_markup_text(self):
        write(self.root, "project.config.json", json.dumps({"compileType": "miniprogram", "appid": "wx1234567890abcdef", "miniprogramRoot": "miniprogram/"}))
        write(self.root, "miniprogram/app.json", json.dumps({
            "pages": ["pages/index/index"],
            "subpackages": [{"root": "pkg/", "pages": ["pages/detail/detail"]}],
        }))
        write(self.root, "miniprogram/pages/index/index.wxml", "<view>今日待办</view><text>{{count}}</text>")
        write(self.root, "miniprogram/pages/index/index.js", "Page({ onShareAppMessage() { return {}; } })")
        facts = scan_project.scan(self.root)
        self.assertEqual(facts["kind"], "miniprogram")
        self.assertFalse(facts["appid_is_placeholder"])
        self.assertEqual(facts["pages"], ["pages/index/index", "pkg/pages/detail/detail"])
        self.assertIn("今日待办", facts["ui_strings"])
        self.assertEqual(facts["capabilities"]["share"], ["onShareAppMessage"])

    def test_package_network_privacy_and_risks(self):
        write(self.root, "project.config.json", json.dumps({"compileType": "game", "appid": "wx1234567890abcdef"}))
        write(self.root, "game.json", json.dumps({"deviceOrientation": "sideways", "subpackages": [{"name": "stage", "root": "stage/"}]}))
        write(self.root, "game.js", "\n".join([
            "wx.request({ url: 'https://api.example.com/score' });",
            "wx.connectSocket({ url: 'ws://192.168.1.2:8080/live' });",
            "wx.getLocation({}); wx.createRewardedVideoAd({});",
            "const run = new Function('return 1');",
        ]))
        write(self.root, "stage/level.js", "x" * 5000)
        facts = scan_project.scan(self.root)
        self.assertEqual(facts["monetization"], "IAA")
        self.assertEqual(facts["package"]["subpackages"], {"stage": 5000})
        self.assertEqual(facts["package"]["issues"], [])
        self.assertEqual(facts["network"]["hosts"]["api.example.com"], ["https"])
        issues = "\n".join(facts["network"]["issues"])
        self.assertIn("ws://192.168.1.2 不是 HTTPS/WSS", issues)
        self.assertIn("是 IP 或 localhost", issues)
        self.assertIn("带端口", issues)
        risks = "\n".join(facts["risks"])
        self.assertIn("deviceOrientation", risks)
        self.assertIn("onNeedPrivacyAuthorization", risks)
        self.assertIn("eval / new Function", risks)
        self.assertEqual(facts["dynamic_code_files"], ["game.js"])

    def test_main_package_over_limit_is_reported(self):
        write(self.root, "project.config.json", json.dumps({"compileType": "game"}))
        write(self.root, "game.json", "{}")
        (self.root / "big.bin").write_bytes(b"0" * (4 * 1024 * 1024 + 1))
        facts = scan_project.scan(self.root)
        self.assertTrue(any("超过 4MB" in issue for issue in facts["package"]["issues"]))
        self.assertEqual(facts["orientation"], "portrait")
        self.assertEqual(facts["monetization"], "none")

    def test_cli_rejects_missing_folder(self):
        self.assertEqual(scan_project.main([str(self.root / "missing")]), 1)


if __name__ == "__main__":
    unittest.main()

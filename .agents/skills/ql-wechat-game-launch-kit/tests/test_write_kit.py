import json
from pathlib import Path
import tempfile
import unittest

from support import valid_content
import write_kit


class ValidationTests(unittest.TestCase):
    def errors(self, content):
        return write_kit.validate(content).errors

    def test_valid_content_has_no_errors(self):
        self.assertEqual(self.errors(valid_content()), [])

    def test_requires_ten_unique_names(self):
        content = valid_content()
        content["account"]["names"] = content["account"]["names"][:9]
        self.assertTrue(any("至少 10" in e for e in self.errors(content)))
        content = valid_content()
        content["account"]["names"][1] = content["account"]["names"][0]
        self.assertTrue(any("重复" in e for e in self.errors(content)))

    def test_name_width_counts_chinese_as_two(self):
        content = valid_content()
        content["account"]["names"][0] = "碎"
        self.assertTrue(any("占 2 个字符" in e for e in self.errors(content)))
        content["account"]["names"][0] = "情" * 16
        self.assertTrue(any("占 32 个字符" in e for e in self.errors(content)))

    def test_forbidden_word_is_error_and_risky_word_is_warning(self):
        content = valid_content()
        content["account"]["names"][0] = "微信情绪粉碎机"
        self.assertTrue(any("禁用词" in e for e in self.errors(content)))
        content = valid_content()
        content["account"]["intro"] = "一款疗愈小游戏，写下烦恼后把它粉碎。"
        report = write_kit.validate(content)
        self.assertEqual(report.errors, [])
        self.assertTrue(any("疗愈" in w for w in report.warnings))

    def test_short_name_must_follow_name_order(self):
        content = valid_content()
        content["account"]["short_names"] = ["平安碎碎"]
        self.assertTrue(any("简称" in e for e in self.errors(content)))

    def test_intro_length_limit(self):
        content = valid_content()
        content["account"]["intro"] = "长" * 121
        self.assertTrue(any("介绍 需要 4–120" in e for e in self.errors(content)))

    def test_filing_prefixes_and_minimum_lengths(self):
        content = valid_content()
        content["filing"]["scene"] = "浅紫网格背景，中央是情绪球，下方是标题与开始按钮，整体为贴纸风格插画。"
        content["filing"]["gameplay"] = "具体玩法为：点击情绪球。"
        errors = self.errors(content)
        self.assertTrue(any("游戏主界面风格：" in e for e in errors))
        self.assertTrue(any("具体玩法 需要 50–800" in e for e in errors))

    def test_system_description_minimum(self):
        content = valid_content()
        content["filing"]["systems"][0]["description"] = "计分系统。"
        self.assertTrue(any("系统1「计分与连击」说明" in e for e in self.errors(content)))

    def test_currency_system_gets_warning(self):
        content = valid_content()
        content["filing"]["systems"][0]["name"] = "金币商城"
        self.assertTrue(any("金币" in w for w in write_kit.validate(content).warnings))

    def test_optional_field_names_are_fixed(self):
        content = valid_content()
        content["filing"]["optional"] = {"世界观": "……"}
        self.assertTrue(any("选填字段" in e for e in self.errors(content)))

    def test_screenshot_states_must_be_unique(self):
        content = valid_content()
        content["screenshots"][4]["state"] = content["screenshots"][0]["state"]
        self.assertTrue(any("state 相同" in e for e in self.errors(content)))

    def test_screenshot_minimums_per_module(self):
        content = valid_content()
        content["screenshots"] = [s for s in content["screenshots"] if s["module"] != "系统2"][:-1]
        errors = self.errors(content)
        self.assertTrue(any("「系统2」至少 1 张" in e for e in errors))
        self.assertTrue(any("「系统1」至少 1 张" in e for e in errors))

    def test_screenshot_module_must_match_a_system(self):
        content = valid_content()
        content["screenshots"].append({"module": "系统3", "file": "x.png", "state": "多余"})
        self.assertTrue(any("module「系统3」无效" in e for e in self.errors(content)))

    def test_logo_count_range(self):
        content = valid_content()
        content["logos"] = content["logos"][:3]
        self.assertTrue(any("头像候选" in e for e in self.errors(content)))

    def test_extra_file_paths_stay_inside_kit(self):
        content = valid_content()
        content["extra_files"] = [{"path": "../outside.txt", "text": "x"}]
        self.assertTrue(any("相对 .txt" in e for e in self.errors(content)))

    def test_miniprogram_skips_game_filing(self):
        content = valid_content()
        content["kind"] = "miniprogram"
        content.pop("filing")
        content.pop("screenshots")
        self.assertEqual(self.errors(content), [])


class WriteTests(unittest.TestCase):
    def test_writes_paste_ready_files(self):
        with tempfile.TemporaryDirectory() as temp:
            out = Path(temp) / "kit"
            write_kit.write_kit(valid_content(), out)
            names = (out / "1-注册" / "03-名称与简称" / "名称候选.txt").read_text(encoding="utf-8")
            self.assertEqual(len(names.splitlines()), 10)
            scene = (out / "2-小游戏备案" / "1-场景" / "各主要场景描述.txt").read_text(encoding="utf-8")
            self.assertTrue(scene.startswith("游戏主界面风格："))
            self.assertFalse(scene.endswith("\n"))
            system = out / "2-小游戏备案" / "3-系统功能" / "系统2-分享"
            self.assertTrue((system / "说明.txt").is_file())
            self.assertTrue((system / "截图").is_dir())
            self.assertTrue((out / "1-注册" / "04-头像" / "候选").is_dir())
            self.assertTrue((out / "2-小游戏备案" / "4-选填内容" / "主要特点.txt").is_file())
            self.assertIn("系统2 · 分享", (out / "00-先看我.md").read_text(encoding="utf-8"))
            self.assertEqual(json.loads((out / "kit.json").read_text(encoding="utf-8"))["kind"], "game")

    def test_rewrite_keeps_existing_screenshots(self):
        with tempfile.TemporaryDirectory() as temp:
            out = Path(temp) / "kit"
            write_kit.write_kit(valid_content(), out)
            shot = out / "2-小游戏备案" / "1-场景" / "相关截图" / "1-首页.png"
            shot.write_bytes(b"keep")
            write_kit.write_kit(valid_content(), out)
            self.assertEqual(shot.read_bytes(), b"keep")

    def test_cli_refuses_invalid_content(self):
        with tempfile.TemporaryDirectory() as temp:
            content = valid_content()
            content["account"]["names"] = []
            source = Path(temp) / "content.json"
            source.write_text(json.dumps(content, ensure_ascii=False), encoding="utf-8")
            out = Path(temp) / "kit"
            self.assertEqual(write_kit.main([str(source), "--out", str(out)]), 1)
            self.assertFalse(out.exists())


if __name__ == "__main__":
    unittest.main()

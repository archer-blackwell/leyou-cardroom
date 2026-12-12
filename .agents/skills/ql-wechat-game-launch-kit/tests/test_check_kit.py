from pathlib import Path
import shutil
import tempfile
import unittest

from support import pattern_png, valid_content, write_png
import check_kit
import write_kit


def build_kit(root: Path) -> tuple[Path, dict]:
    content = valid_content()
    kit = root / "kit"
    write_kit.write_kit(content, kit)
    systems = content["filing"]["systems"]
    for seed, item in enumerate(content["screenshots"], 1):
        write_png(kit / write_kit.shot_dir(item["module"], systems) / item["file"], pattern_png(seed * 7, seed))
    for seed, logo in enumerate(content["logos"], 100):
        write_png(kit / "1-注册" / "04-头像" / "候选" / f"{logo['id']}.png", pattern_png(seed, seed, width=160, height=160))
    return kit, content


def shot_path(kit: Path, content: dict, index: int) -> Path:
    item = content["screenshots"][index]
    return kit / write_kit.shot_dir(item["module"], content["filing"]["systems"]) / item["file"]


class CheckKitTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.kit, self.content = build_kit(Path(self.temp.name))

    def tearDown(self):
        self.temp.cleanup()

    def test_complete_kit_passes(self):
        report, summary = check_kit.check(self.kit)
        self.assertEqual(report.errors, [])
        self.assertEqual(summary["screenshots"]["场景"], 3)
        self.assertEqual(summary["logos"], 4)

    def test_same_file_in_two_modules_fails(self):
        shutil.copy(shot_path(self.kit, self.content, 7), shot_path(self.kit, self.content, 4))
        report, _ = check_kit.check(self.kit)
        self.assertTrue(any("完全相同的图片" in e for e in report.errors))

    def test_resaved_screen_with_new_noise_fails_as_near_duplicate(self):
        write_png(shot_path(self.kit, self.content, 6), pattern_png(7, 999))
        report, _ = check_kit.check(self.kit)
        self.assertTrue(any("几乎相同的图片" in e for e in report.errors), report.errors)

    def test_similar_screens_across_modules_warn_or_fail_in_strict_mode(self):
        # 系统1 gets the 玩法 combo screen's layout with two block rows changed: same layout, new state.
        write_png(shot_path(self.kit, self.content, 6), pattern_png(5 * 7, 77, tweak=2))
        report, _ = check_kit.check(self.kit)
        self.assertEqual(report.errors, [])
        self.assertTrue(any("不同模块的相似图片" in w for w in report.warnings))
        strict, _ = check_kit.check(self.kit, strict=True)
        self.assertTrue(any("不同模块的相似图片" in e for e in strict.errors))

    def test_similar_screens_inside_one_module_are_allowed(self):
        write_png(shot_path(self.kit, self.content, 1), pattern_png(1 * 7, 77, tweak=2))
        report, _ = check_kit.check(self.kit, strict=True)
        self.assertEqual(report.errors, [])

    def test_recoloured_logo_is_not_a_new_design(self):
        # Same composition, different pixels: what a colour-only variant looks like to the grayscale hash.
        write_png(self.kit / "1-注册" / "04-头像" / "候选" / "A.png", pattern_png(100, 1, width=160, height=160, noise=4))
        write_png(self.kit / "1-注册" / "04-头像" / "候选" / "B.png", pattern_png(100, 2, width=160, height=160, noise=4))
        report, _ = check_kit.check(self.kit)
        self.assertTrue(any("头像构图" in e for e in report.errors))

    def test_small_file_fails(self):
        write_png(shot_path(self.kit, self.content, 0), pattern_png(7, 1, width=40, height=40))
        report, _ = check_kit.check(self.kit)
        self.assertTrue(any("需要 60KB–5MB" in e for e in report.errors))

    def test_missing_planned_shot_fails(self):
        shot_path(self.kit, self.content, 5).unlink()
        report, _ = check_kit.check(self.kit)
        self.assertTrue(any("缺少截图" in e for e in report.errors))
        self.assertTrue(any("「玩法」至少 3 张" in e for e in report.errors))

    def test_unplanned_image_is_reported(self):
        write_png(shot_path(self.kit, self.content, 0).with_name("旧图.png"), pattern_png(555, 5))
        report, _ = check_kit.check(self.kit)
        self.assertTrue(any("截图清单外" in w for w in report.warnings))

    def test_non_png_jpeg_file_fails(self):
        shot_path(self.kit, self.content, 1).write_bytes(b"not an image" * 10000)
        report, _ = check_kit.check(self.kit)
        self.assertTrue(any("neither PNG nor JPEG" in e for e in report.errors))

    def test_logo_rules(self):
        write_png(self.kit / "1-注册" / "04-头像" / "候选" / "A.png", pattern_png(100, 1, width=160, height=120))
        (self.kit / "1-注册" / "04-头像" / "候选" / "B.png").unlink()
        (self.kit / "1-注册" / "04-头像" / "候选" / "C.png").unlink()
        report, _ = check_kit.check(self.kit)
        self.assertTrue(any("正方形" in e for e in report.errors))
        self.assertTrue(any("头像候选需要 4–6 张" in e for e in report.errors))

    def test_empty_text_fails(self):
        (self.kit / "1-注册" / "05-介绍" / "介绍.txt").write_text("  ", encoding="utf-8")
        report, _ = check_kit.check(self.kit)
        self.assertTrue(any("空文本" in e for e in report.errors))

    def test_folder_without_manifest_fails(self):
        report, _ = check_kit.check(Path(self.temp.name))
        self.assertTrue(any("kit.json" in e for e in report.errors))

    def test_cli_exit_codes(self):
        self.assertEqual(check_kit.main([str(self.kit), "--json"]), 0)
        shot_path(self.kit, self.content, 2).unlink()
        self.assertEqual(check_kit.main([str(self.kit)]), 1)


if __name__ == "__main__":
    unittest.main()

import json
from pathlib import Path
import tempfile
import unittest

from support import valid_content
import guide
import registration
import write_kit


class RegistrationValidationTests(unittest.TestCase):
    def errors(self, content):
        return write_kit.validate(content).errors

    def test_subject_type_is_required_and_fixed(self):
        content = valid_content()
        content["registration"]["subject"]["type"] = "公司"
        self.assertTrue(any("subject.type" in e for e in self.errors(content)))

    def test_personal_subject_cannot_pick_blocked_game_categories(self):
        content = valid_content()
        content["account"]["category"] = "游戏 > 角色扮演"
        self.assertTrue(any("个人主体不能选 角色" in e for e in self.errors(content)))
        content["registration"]["subject"]["type"] = "企业"
        self.assertEqual(self.errors(content), [])

    def test_personal_names_cannot_carry_company_words(self):
        content = valid_content()
        content["account"]["names"][9] = "星星粉碎工作室"
        self.assertTrue(any("个人/个体户备案" in e for e in self.errors(content)))

    def test_game_needs_monetization_and_age_rating(self):
        content = valid_content()
        content["registration"]["monetization"] = "内购"
        content["registration"]["age_rating"]["level"] = "18+"
        errors = self.errors(content)
        self.assertTrue(any("monetization" in e for e in errors))
        self.assertTrue(any("age_rating.level" in e for e in errors))

    def test_personal_iap_is_a_warning(self):
        content = valid_content()
        content["registration"]["monetization"] = "IAP"
        report = write_kit.validate(content)
        self.assertEqual(report.errors, [])
        self.assertTrue(any("版号" in w for w in report.warnings))

    def test_icp_texts_and_privacy_items_are_required(self):
        content = valid_content()
        content["registration"]["icp"]["remark"] = " "
        content["registration"]["privacy"]["items"] = [{"info": "位置信息", "purpose": ""}]
        errors = self.errors(content)
        self.assertTrue(any("备注" in e for e in errors))
        self.assertTrue(any("隐私指引第 1 项" in e for e in errors))

    def test_domains_must_be_bare_hosts(self):
        content = valid_content()
        for bad in ("https://api.example.com", "api.example.com:8443", "10.0.0.1", "api.weixin.qq.com"):
            content["release"]["domains"] = [bad]
            self.assertTrue(any("服务器域名" in e for e in self.errors(content)), bad)
        content["release"]["domains"] = ["api.example.com"]
        self.assertEqual(self.errors(content), [])

    def test_miniprogram_skips_game_only_steps(self):
        ids = [step.id for step in registration.steps_for("miniprogram")]
        self.assertNotIn("age", ids)
        self.assertNotIn("game_filing", ids)
        self.assertIn("icp", ids)


class RegistrationWriteTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.kit = Path(self.temp.name) / "kit"
        self.content = valid_content()
        self.content["registration"]["privacy"]["items"] = [{"info": "位置信息", "purpose": "显示附近排行"}]
        self.content["release"]["domains"] = ["api.example.com"]
        write_kit.write_kit(self.content, self.kit)

    def tearDown(self):
        self.temp.cleanup()

    def test_every_step_folder_has_instructions(self):
        for step in registration.steps_for("game"):
            self.assertTrue((self.kit / step.folder / "怎么填.md").is_file(), step.folder)

    def test_paste_files_hold_registration_answers(self):
        reg = self.kit / "1-注册"
        self.assertTrue((reg / "02-主体信息" / "主体类型建议.txt").read_text(encoding="utf-8").startswith("个人"))
        self.assertIn("情况二", (reg / "10-资质审核" / "资质路径.txt").read_text(encoding="utf-8"))
        self.assertEqual((reg / "11-用户隐私保护指引" / "用户隐私保护指引.txt").read_text(encoding="utf-8"), "位置信息：显示附近排行")
        self.assertEqual((reg / "12-小程序备案" / "前置审批.txt").read_text(encoding="utf-8"), "无")
        self.assertEqual((self.kit / "3-提审与发布" / "1-开发设置" / "服务器域名.txt").read_text(encoding="utf-8"), "api.example.com")

    def test_instructions_follow_subject_type(self):
        icp = (self.kit / "1-注册" / "12-小程序备案" / "怎么填.md").read_text(encoding="utf-8")
        self.assertIn("个人/个体户主体", icp)
        self.assertNotIn("个体工商户无公章", icp)
        category = (self.kit / "1-注册" / "06-服务类目" / "怎么填.md").read_text(encoding="utf-8")
        self.assertIn("个人主体不能选", category)

    def test_guide_marks_steps_and_keeps_progress_on_rewrite(self):
        self.assertEqual(guide.main([str(self.kit), "--done", "account"]), 0)
        self.assertEqual(guide.main([str(self.kit), "--done", "name", "--note", "用了第 3 个"]), 0)
        state = json.loads((self.kit / "进度.json").read_text(encoding="utf-8"))
        self.assertEqual(state["name"]["note"], "用了第 3 个")
        self.assertEqual(guide.next_step(self.content, state).id, "subject")
        write_kit.write_kit(self.content, self.kit)
        progress = (self.kit / "进度.md").read_text(encoding="utf-8")
        self.assertIn("- [x] 1. 注册账号", progress)
        self.assertIn("用了第 3 个", progress)
        self.assertIn("下一步：主体信息登记", progress)

    def test_guide_rejects_unknown_step_and_skip_without_reason(self):
        self.assertEqual(guide.main([str(self.kit), "--done", "nope"]), 1)
        self.assertEqual(guide.main([str(self.kit), "--skip", "region"]), 1)
        self.assertEqual(guide.main([str(self.kit), "--skip", "region", "--note", "后台没有这一项"]), 0)
        self.assertEqual(guide.main([str(self.kit), "--reset", "region"]), 0)
        self.assertNotIn("region", guide.load_state(self.kit))

    def test_guide_needs_a_written_kit(self):
        self.assertEqual(guide.main([str(Path(self.temp.name))]), 1)


if __name__ == "__main__":
    unittest.main()

#!/usr/bin/env python3
"""Validate launch-kit copy (names, intro, filing texts, screenshot plan) and write the paste-ready folder."""

from __future__ import annotations

from pathlib import Path, PurePosixPath
import argparse
import json
import re
import sys

import guide
import kit_rules as R
import registration as G

SYSTEM_MODULE = re.compile(r"^系统(\d+)$")
HOST = re.compile(r"^(?=.{1,253}$)[a-z0-9-]+(?:\.[a-z0-9-]+)+$")
IPV4 = re.compile(r"^\d{1,3}(?:\.\d{1,3}){3}$")


class Report:
    def __init__(self) -> None:
        self.errors: list[str] = []
        self.warnings: list[str] = []

    def error(self, message: str) -> None:
        self.errors.append(message)

    def warn(self, message: str) -> None:
        self.warnings.append(message)


def _text(value: object) -> str:
    return value.strip() if isinstance(value, str) else ""


def _check_range(report: Report, label: str, text: str, low: int, high: int) -> None:
    if not low <= len(text) <= high:
        report.error(f"{label} 需要 {low}–{high} 个字，当前 {len(text)} 个")


def _check_words(report: Report, label: str, text: str) -> None:
    forbidden = R.words_in(text, R.FORBIDDEN_WORDS)
    if forbidden:
        report.error(f"{label} 含禁用词：{'、'.join(forbidden)}")
    risky = R.words_in(text, R.RISKY_WORDS)
    if risky:
        report.warn(f"{label} 含审核风险词：{'、'.join(risky)}")


def validate_account(report: Report, account: dict) -> None:
    names = [_text(name) for name in account.get("names", [])]
    if len(names) < R.NAME_COUNT:
        report.error(f"名称候选至少 {R.NAME_COUNT} 个，当前 {len(names)} 个")
    if len(set(names)) != len(names):
        report.error("名称候选有重复")
    for name in names:
        width = R.display_width(name)
        if not R.NAME_WIDTH[0] <= width <= R.NAME_WIDTH[1]:
            report.error(f"名称「{name}」占 {width} 个字符，需要 {R.NAME_WIDTH[0]}–{R.NAME_WIDTH[1]}（中文算 2 个）")
        _check_words(report, f"名称「{name}」", name)
    for short in [_text(item) for item in account.get("short_names", [])]:
        if not any(R.is_ordered_subsequence(short, name) and short != name for name in names):
            report.error(f"简称「{short}」必须按顺序取自某个名称候选里的字")
    intro = _text(account.get("intro"))
    _check_range(report, "介绍", intro, *R.INTRO_RANGE)
    _check_words(report, "介绍", intro)
    for index, alternative in enumerate(account.get("intro_alternatives", []), 1):
        _check_range(report, f"介绍备选 {index}", _text(alternative), *R.INTRO_RANGE)
        _check_words(report, f"介绍备选 {index}", _text(alternative))
    if not _text(account.get("category")):
        report.error("缺少服务类目建议 account.category")


def validate_filing(report: Report, filing: dict) -> None:
    scene = _text(filing.get("scene"))
    if not scene.startswith(R.SCENE_PREFIX):
        report.error(f"场景描述必须以「{R.SCENE_PREFIX}」开头（表单里自带的前缀）")
    _check_range(report, "场景描述", scene, *R.SCENE_RANGE)
    gameplay = _text(filing.get("gameplay"))
    if not gameplay.startswith(R.GAMEPLAY_PREFIX):
        report.error(f"具体玩法必须以「{R.GAMEPLAY_PREFIX}」开头（表单里自带的前缀）")
    _check_range(report, "具体玩法", gameplay, *R.GAMEPLAY_RANGE)
    systems = filing.get("systems", [])
    if not systems:
        report.error("系统功能至少 1 个")
    seen = set()
    for index, system in enumerate(systems, 1):
        name = _text(system.get("name"))
        if not name or "/" in name or name in seen:
            report.error(f"系统{index} 的 name 为空、重复或含 /")
        seen.add(name)
        if not _text(system.get("dropdown")):
            report.error(f"系统{index} 缺少下拉选择说明 dropdown")
        _check_range(report, f"系统{index}「{name}」说明", _text(system.get("description")), *R.SYSTEM_RANGE)
        currency = R.words_in(name, R.CURRENCY_WORDS)
        if currency:
            report.warn(f"系统{index}「{name}」涉及 {'、'.join(currency)}：确认代码里真的有，并写清规则")
    for key, value in filing.get("optional", {}).items():
        if key not in R.OPTIONAL_FIELDS:
            report.error(f"选填字段只能是 {'、'.join(R.OPTIONAL_FIELDS)}，收到「{key}」")
        elif len(_text(value)) > R.OPTIONAL_MAX:
            report.error(f"选填「{key}」超过 {R.OPTIONAL_MAX} 字")


def validate_registration(report: Report, content: dict) -> None:
    registration = content.get("registration", {})
    subject = registration.get("subject", {})
    kind = _text(subject.get("type"))
    if kind not in R.SUBJECT_TYPES:
        report.error(f"registration.subject.type 只能是 {'、'.join(R.SUBJECT_TYPES)}")
    if not _text(subject.get("reason")):
        report.error("缺少主体类型的理由 registration.subject.reason")
    personal = kind in ("个人", "个体工商户")
    category = _text(content.get("account", {}).get("category"))
    if kind == "个人":
        blocked = R.words_in(category, R.PERSONAL_BLOCKED_CATEGORIES)
        if blocked and content.get("kind") == "game":
            report.error(f"个人主体不能选 {'、'.join(blocked)} 类目，当前类目：{category}")
    if personal:
        for name in content.get("account", {}).get("names", []):
            words = R.words_in(_text(name), R.PERSONAL_NAME_WORDS)
            if words:
                report.error(f"名称「{_text(name)}」含 {'、'.join(words)}：个人/个体户备案不能用企业属性或前置审批词")
    if content.get("kind") == "game":
        monetization = registration.get("monetization")
        if monetization not in R.MONETIZATION:
            report.error(f"registration.monetization 只能是 {'、'.join(R.MONETIZATION)}（IAP=虚拟支付内购，IAA=只有广告）")
        elif monetization == "IAP" and kind == "个人":
            report.warn("个人主体走 IAP 需要版号，个人一般申请不到；确认后再选，否则改为 IAA")
        age = registration.get("age_rating", {})
        if _text(age.get("level")) not in R.AGE_RATINGS:
            report.error(f"registration.age_rating.level 只能是 {'、'.join(R.AGE_RATINGS)}")
        if not _text(age.get("reason")):
            report.error("缺少适龄提示的理由 registration.age_rating.reason")
    if not _text(registration.get("certification")):
        report.error("缺少微信认证建议 registration.certification")
    for index, item in enumerate(registration.get("privacy", {}).get("items", []), 1):
        if not _text(item.get("info")) or not _text(item.get("purpose")):
            report.error(f"隐私指引第 {index} 项需要 info（信息类型）和 purpose（用途）")
    icp = registration.get("icp", {})
    for key, label in (("service_content", "服务内容"), ("remark", "备注")):
        if not _text(icp.get(key)):
            report.error(f"缺少小程序备案的{label} registration.icp.{key}")
        _check_words(report, f"备案{label}", _text(icp.get(key)))
    if personal and R.words_in(_text(icp.get("service_content")), ("经营", "企业", "政务", "交易")):
        report.warn("个人主体的备案服务内容不能是经营性、企业性质或政务类，确认措辞")
    for host in content.get("release", {}).get("domains", []):
        host = _text(host)
        if not HOST.match(host) or IPV4.match(host) or host == "api.weixin.qq.com":
            report.error(f"服务器域名「{host}」需为不带协议、端口和路径的域名，不能是 IP 或 api.weixin.qq.com")


def shot_dir(module: str, systems: list[dict]) -> str | None:
    if module == "场景":
        return f"{R.FILING_DIR}/{R.SCENE_DIR}/{R.SCENE_SHOTS}"
    if module == "玩法":
        return f"{R.FILING_DIR}/{R.GAMEPLAY_DIR}/{R.SCENE_SHOTS}"
    match = SYSTEM_MODULE.match(module)
    if match and 1 <= int(match.group(1)) <= len(systems):
        index = int(match.group(1))
        return f"{R.FILING_DIR}/{R.SYSTEMS_DIR}/{system_folder(index, systems[index - 1])}/{R.SYSTEM_SHOTS}"
    return None


def system_folder(index: int, system: dict) -> str:
    return f"系统{index}-{_text(system.get('name'))}"


def validate_screenshots(report: Report, plan: list[dict], systems: list[dict]) -> None:
    counts: dict[str, int] = {}
    states: dict[str, str] = {}
    paths = set()
    for item in plan:
        module = _text(item.get("module"))
        file_name = _text(item.get("file"))
        state = _text(item.get("state"))
        folder = shot_dir(module, systems)
        if folder is None:
            report.error(f"截图计划的 module「{module}」无效，只能是 场景、玩法 或 系统1…系统{len(systems)}")
            continue
        if not re.fullmatch(r"[^/\\]+\.(png|jpg|jpeg)", file_name, re.IGNORECASE):
            report.error(f"截图文件名「{file_name}」需为 .png/.jpg 且不含路径")
        if not state:
            report.error(f"截图「{file_name}」缺少 state（这张图拍的是哪个画面、什么状态）")
        elif state in states:
            report.error(f"截图「{file_name}」和「{states[state]}」的 state 相同：每张图必须是不同的画面")
        states[state] = file_name
        path = f"{folder}/{file_name}"
        if path in paths:
            report.error(f"截图路径重复：{path}")
        paths.add(path)
        counts[module] = counts.get(module, 0) + 1
    minimums = {"场景": R.MIN_SCENE_SHOTS, "玩法": R.MIN_GAMEPLAY_SHOTS}
    minimums.update({f"系统{i}": R.MIN_SYSTEM_SHOTS for i in range(1, len(systems) + 1)})
    for module, minimum in minimums.items():
        if counts.get(module, 0) < minimum:
            report.error(f"截图计划里「{module}」至少 {minimum} 张，当前 {counts.get(module, 0)} 张")


def validate_extra(report: Report, extra: list[dict]) -> None:
    for item in extra:
        raw = _text(item.get("path"))
        path = PurePosixPath(raw)
        if not raw or path.is_absolute() or ".." in path.parts or path.suffix != ".txt":
            report.error(f"extra_files 路径「{raw}」必须是 kit 内的相对 .txt 路径")
        text = _text(item.get("text"))
        low, high = int(item.get("min", 1)), int(item.get("max", 10000))
        _check_range(report, f"{raw}", text, low, high)


def validate(content: dict) -> Report:
    report = Report()
    kind = content.get("kind")
    if kind not in ("game", "miniprogram"):
        report.error("kind 必须是 game 或 miniprogram")
    validate_account(report, content.get("account", {}))
    validate_registration(report, content)
    systems = content.get("filing", {}).get("systems", [])
    if kind == "game":
        validate_filing(report, content.get("filing", {}))
        validate_screenshots(report, content.get("screenshots", []), systems)
    logos = content.get("logos", [])
    if not R.LOGO_COUNT[0] <= len(logos) <= R.LOGO_COUNT[1]:
        report.error(f"头像候选需要 {R.LOGO_COUNT[0]}–{R.LOGO_COUNT[1]} 个，当前 {len(logos)} 个")
    for logo in logos:
        if not re.fullmatch(r"[A-Z]", _text(logo.get("id"))) or not _text(logo.get("concept")):
            report.error("每个头像候选需要单个大写字母 id 和 concept 说明")
    validate_extra(report, content.get("extra_files", []))
    return report


def _write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text.strip(), encoding="utf-8")


def write_kit(content: dict, out: Path) -> list[Path]:
    account = content["account"]
    written = []

    def put(relative: str, text: str) -> None:
        _write(out / relative, text)
        written.append(out / relative)

    registration = content.get("registration", {})
    put(f"{R.NAME_DIR}/名称候选.txt", "\n".join(_text(n) for n in account["names"]))
    if account.get("short_names"):
        put(f"{R.NAME_DIR}/简称候选.txt", "\n".join(_text(n) for n in account["short_names"]))
    put(f"{R.INTRO_DIR}/介绍.txt", account["intro"])
    for index, alternative in enumerate(account.get("intro_alternatives", []), 1):
        put(f"{R.INTRO_DIR}/介绍-备选{index}.txt", alternative)
    put(f"{R.CATEGORY_DIR}/服务类目.txt", account["category"])
    folder = {step.id: step.folder for step in G.STEPS}
    subject = registration["subject"]
    put(f"{folder['subject']}/主体类型建议.txt", f"{subject['type']}\n\n{_text(subject['reason'])}")
    if _text(registration.get("region")):
        put(f"{folder['region']}/运营地区.txt", registration["region"])
    put(f"{folder['certification']}/认证建议.txt", registration["certification"])
    if content["kind"] == "game":
        age = registration["age_rating"]
        put(f"{folder['age']}/适龄提示.txt", f"{age['level']}\n\n{_text(age['reason'])}")
        path = "情况一：需要开通虚拟支付（IAP）" if registration["monetization"] == "IAP" else "情况二：当前及未来均不需要开通虚拟支付"
        put(f"{folder['qualification']}/资质路径.txt", path)
    items = registration.get("privacy", {}).get("items", [])
    privacy = "\n".join(f"{item['info']}：{_text(item['purpose'])}" for item in items) or "无处理承诺：本小程序不处理任何用户信息。"
    put(f"{folder['privacy']}/用户隐私保护指引.txt", privacy)
    icp = registration["icp"]
    put(f"{folder['icp']}/服务内容.txt", icp["service_content"])
    put(f"{folder['icp']}/备注.txt", icp["remark"])
    put(f"{folder['icp']}/前置审批.txt", _text(icp.get("pre_approval")) or "无")
    release = content.get("release", {})
    put(f"{folder['dev']}/服务器域名.txt", "\n".join(_text(h) for h in release.get("domains", [])) or "无：代码里没有网络请求，不需要配置。")
    if _text(release.get("version_notes")):
        put(f"{folder['review']}/版本更新说明.txt", release["version_notes"])
    for step in G.steps_for(content["kind"]):
        put(f"{step.folder}/怎么填.md", G.how_to(step, content))
    (out / R.LOGO_DIR / "候选").mkdir(parents=True, exist_ok=True)
    if content["kind"] == "game":
        filing = content["filing"]
        base = R.FILING_DIR
        put(f"{base}/{R.SCENE_DIR}/各主要场景描述.txt", filing["scene"])
        put(f"{base}/{R.GAMEPLAY_DIR}/具体玩法.txt", filing["gameplay"])
        for index, system in enumerate(filing["systems"], 1):
            folder = f"{base}/{R.SYSTEMS_DIR}/{system_folder(index, system)}"
            put(f"{folder}/下拉怎么选.txt", system["dropdown"])
            put(f"{folder}/说明.txt", system["description"])
        for key, value in filing.get("optional", {}).items():
            put(f"{base}/{R.OPTIONAL_DIR}/{key}.txt", value)
        for item in content["screenshots"]:
            (out / shot_dir(item["module"], filing["systems"])).mkdir(parents=True, exist_ok=True)
    for item in content.get("extra_files", []):
        put(item["path"], item["text"])
    put("截图清单.md", shot_list(content))
    put("00-先看我.md", overview(content))
    (out / "kit.json").write_text(json.dumps(content, ensure_ascii=False, indent=2), encoding="utf-8")
    guide.save_state(out, content, guide.load_state(out))
    return written


def shot_list(content: dict) -> str:
    lines = ["# 截图清单", "", "每一行是一张必须单独截的图：画面和状态都不能与其他行相同，也不能把同一张图复制到别的模块。", "",
             "| 模块 | 文件 | 画面与状态 |", "| --- | --- | --- |"]
    systems = content.get("filing", {}).get("systems", [])
    for item in content.get("screenshots", []):
        lines.append(f"| {item['module']} | `{shot_dir(item['module'], systems)}/{item['file']}` | {item['state']} |")
    if not content.get("screenshots"):
        lines.append("| — | — | 普通小程序：按后台表单要求补充 |")
    return "\n".join(lines)


def overview(content: dict) -> str:
    account = content["account"]
    lines = [f"# {content.get('project') or account['names'][0]} · 上线材料", "",
             "每个 .txt 只有要粘贴的正文，打开后全选复制；每个目录里的 `怎么填.md` 说明在后台哪里填、注意什么。",
             "按下表顺序做，做完一步告诉我（或运行 `guide.py <本目录> --done <步骤>`），进度记在 `进度.md`。", "",
             "| 顺序 | 步骤 | 目录 | 后台位置 |", "| --- | --- | --- | --- |"]
    for index, step in enumerate(G.steps_for(content["kind"]), 1):
        lines.append(f"| {index} | {step.title}（`{step.id}`） | `{step.folder}/` | {step.where} |")
    lines += ["", f"- 名称：共 {len(account['names'])} 个，按推荐顺序排列；被占用就换下一个。",
              "- 主体信息、证件号、手机号由你本人填写，本目录不保存个人信息。",
              "- 提交审核、备案、认证付费和发布都由你本人操作。", ""]
    if content["kind"] == "game":
        lines += ["## 小游戏备案 · 填写游戏内容", "",
                  f"- 场景描述和具体玩法的输入框自带前缀「{R.SCENE_PREFIX}」「{R.GAMEPLAY_PREFIX}」，正文已包含，**先清空输入框再粘贴**。",
                  "- 默认的「系统1 = 货币系统」要改成实际存在的系统；没有的系统（货币、商城、抽奖等）不要选。",
                  "- **所有截图互不相同**：上传前先删掉页面上已上传或已保存的旧图，再按 `截图清单.md` 上传。",
                  "  后台报「请勿重复提交相同截图」时，先换掉 `check_kit.py` 标出的相似图。", "",
                  "| 表单项 | 文件 |", "| --- | --- |",
                  f"| 场景 · 各主要场景描述 | `{R.FILING_DIR}/{R.SCENE_DIR}/各主要场景描述.txt` |",
                  f"| 场景 · 相关截图 | `{R.FILING_DIR}/{R.SCENE_DIR}/{R.SCENE_SHOTS}/` |",
                  f"| 玩法 · 具体玩法 | `{R.FILING_DIR}/{R.GAMEPLAY_DIR}/具体玩法.txt` |",
                  f"| 玩法 · 相关截图 | `{R.FILING_DIR}/{R.GAMEPLAY_DIR}/{R.SCENE_SHOTS}/` |"]
        for index, system in enumerate(content["filing"]["systems"], 1):
            lines.append(f"| 系统{index} · {system['name']} | `{R.FILING_DIR}/{R.SYSTEMS_DIR}/{system_folder(index, system)}/` |")
        if content["filing"].get("optional"):
            lines.append(f"| 选填内容 | `{R.FILING_DIR}/{R.OPTIONAL_DIR}/` |")
    for item in content.get("extra_files", []):
        lines.append(f"- 其他：`{item['path']}`")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("content", type=Path, help="kit content JSON")
    parser.add_argument("--out", type=Path, required=True, help="output folder, e.g. <project>/store/上线材料")
    parser.add_argument("--check-only", action="store_true", help="validate without writing")
    args = parser.parse_args(argv)
    content = json.loads(args.content.read_text(encoding="utf-8"))
    report = validate(content)
    for warning in report.warnings:
        print(f"warning: {warning}", file=sys.stderr)
    if report.errors:
        for error in report.errors:
            print(f"error: {error}", file=sys.stderr)
        return 1
    if args.check_only:
        print("valid")
        return 0
    written = write_kit(content, args.out)
    print(f"wrote {len(written)} files to {args.out.resolve()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

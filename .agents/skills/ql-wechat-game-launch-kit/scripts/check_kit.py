#!/usr/bin/env python3
"""Check a written launch kit: screenshot counts, sizes, exact and near duplicates, and logo candidates."""

from __future__ import annotations

from itertools import combinations
from pathlib import Path
import argparse
import json
import sys

import kit_rules as R
from png_tools import ImageError, difference_hash, hamming, image_info
from write_kit import Report, shot_dir

IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg"}


def _images(folder: Path) -> list[Path]:
    if not folder.is_dir():
        return []
    return sorted(p for p in folder.iterdir() if p.suffix.lower() in IMAGE_SUFFIXES)


def collect_shots(kit: Path, content: dict) -> dict[str, list[Path]]:
    systems = content.get("filing", {}).get("systems", [])
    modules = ["场景", "玩法"] + [f"系统{i}" for i in range(1, len(systems) + 1)]
    return {module: _images(kit / shot_dir(module, systems)) for module in modules}


def check_shots(report: Report, kit: Path, content: dict, strict: bool = False) -> dict[str, list[Path]]:
    shots = collect_shots(kit, content)
    systems = content.get("filing", {}).get("systems", [])
    planned = {kit / shot_dir(item["module"], systems) / item["file"] for item in content.get("screenshots", [])}
    for path in sorted(planned):
        if not path.is_file():
            report.error(f"缺少截图：{path.relative_to(kit)}")
    minimums = {"场景": R.MIN_SCENE_SHOTS, "玩法": R.MIN_GAMEPLAY_SHOTS}
    for module, files in shots.items():
        minimum = minimums.get(module, R.MIN_SYSTEM_SHOTS)
        if len(files) < minimum:
            report.error(f"「{module}」至少 {minimum} 张截图，当前 {len(files)} 张")
        for path in files:
            if path not in planned:
                report.warn(f"截图清单外的图片：{path.relative_to(kit)}（旧图？确认后删除或补进清单）")
            try:
                info = image_info(path)
            except ImageError as error:
                report.error(str(error))
                continue
            if not R.SHOT_BYTES[0] <= info.size <= R.SHOT_BYTES[1]:
                report.error(f"{path.relative_to(kit)} 大小 {info.size // 1024}KB，需要 60KB–5MB")
    _check_duplicates(report, kit, [(module, path) for module, files in shots.items() for path in files], cross_module_only=True, strict=strict)
    return shots


def _check_duplicates(report: Report, kit: Path, items: list[tuple[str, Path]], cross_module_only: bool, strict: bool = False, what: str = "图片") -> None:
    infos = {}
    hashes = {}
    for module, path in items:
        try:
            infos[path] = image_info(path)
        except ImageError:
            continue
        if infos[path].kind == "png":
            try:
                hashes[path] = difference_hash(path)
            except ImageError as error:
                report.warn(f"{path.relative_to(kit)} 无法做相似度比对：{error}")
        else:
            report.warn(f"{path.relative_to(kit)} 是 JPEG，只做了完全相同比对；建议改用 PNG 以便检查相似图")
    for (module_a, a), (module_b, b) in combinations(items, 2):
        if a not in infos or b not in infos:
            continue
        pair = f"{a.relative_to(kit)} ↔ {b.relative_to(kit)}"
        if infos[a].sha256 == infos[b].sha256:
            report.error(f"完全相同的{what}：{pair}")
            continue
        if a not in hashes or b not in hashes:
            continue
        distance = hamming(hashes[a], hashes[b])
        if distance <= R.IDENTICAL_DISTANCE:
            report.error(f"几乎相同的{what}（差异 {distance}/256）：{pair}")
        elif distance <= R.SIMILAR_DISTANCE and (module_a != module_b or not cross_module_only):
            message = f"不同模块的相似{what}（差异 {distance}/256）：{pair}；换掉其中一张，改用版式不同的画面"
            if strict:
                report.error(message)
            else:
                report.warn(message)


def check_logos(report: Report, kit: Path) -> list[Path]:
    folder = kit / R.LOGO_DIR / "候选"
    logos = _images(folder)
    if not R.LOGO_COUNT[0] <= len(logos) <= R.LOGO_COUNT[1]:
        report.error(f"头像候选需要 {R.LOGO_COUNT[0]}–{R.LOGO_COUNT[1]} 张，当前 {len(logos)} 张")
    for path in logos:
        try:
            info = image_info(path)
        except ImageError as error:
            report.error(str(error))
            continue
        if info.width != info.height or info.width < R.LOGO_MIN_SIDE:
            report.error(f"{path.relative_to(kit)} 是 {info.width}×{info.height}，头像需为正方形且不小于 144")
        if info.size > R.LOGO_MAX_BYTES:
            report.error(f"{path.relative_to(kit)} 超过 2MB")
    _check_duplicates(report, kit, [("头像", path) for path in logos], cross_module_only=False, what="头像构图（只换了颜色？）")
    return logos


def check_texts(report: Report, kit: Path) -> None:
    for path in sorted(kit.rglob("*.txt")):
        if not path.read_text(encoding="utf-8").strip():
            report.error(f"空文本：{path.relative_to(kit)}")


def check(kit: Path, strict: bool = False) -> tuple[Report, dict]:
    report = Report()
    manifest = kit / "kit.json"
    if not manifest.is_file():
        report.error(f"{kit} 下没有 kit.json，请先运行 write_kit.py")
        return report, {}
    content = json.loads(manifest.read_text(encoding="utf-8"))
    summary: dict = {}
    check_texts(report, kit)
    summary["logos"] = len(check_logos(report, kit))
    if content.get("kind") == "game":
        summary["screenshots"] = {module: len(files) for module, files in check_shots(report, kit, content, strict).items()}
    return report, summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kit", type=Path, help="folder written by write_kit.py")
    parser.add_argument("--json", action="store_true", help="print a JSON report")
    parser.add_argument("--strict", action="store_true", help="treat similar screenshots in different modules as errors")
    args = parser.parse_args(argv)
    report, summary = check(args.kit, args.strict)
    if args.json:
        print(json.dumps({"errors": report.errors, "warnings": report.warnings, "summary": summary}, ensure_ascii=False, indent=2))
    else:
        for warning in report.warnings:
            print(f"warning: {warning}")
        for error in report.errors:
            print(f"error: {error}")
        print(f"{'FAILED' if report.errors else 'OK'}: {json.dumps(summary, ensure_ascii=False)}")
    return 1 if report.errors else 0


if __name__ == "__main__":
    raise SystemExit(main())

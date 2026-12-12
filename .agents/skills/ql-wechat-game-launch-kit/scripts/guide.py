#!/usr/bin/env python3
"""Walk the user through registration-to-release one step at a time and record progress in the kit."""

from __future__ import annotations

from datetime import date
from pathlib import Path
import argparse
import json
import sys

import kit_rules as R
import registration as G

STATUS_MARK = {"done": "x", "skipped": "-"}


def load_state(kit: Path) -> dict:
    path = kit / R.PROGRESS_FILE
    if not path.is_file():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def save_state(kit: Path, content: dict, state: dict) -> None:
    (kit / R.PROGRESS_FILE).write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    (kit / "进度.md").write_text(render(content, state), encoding="utf-8")


def next_step(content: dict, state: dict) -> G.Step | None:
    return next((step for step in G.steps_for(content["kind"]) if step.id not in state), None)


def render(content: dict, state: dict) -> str:
    lines = ["# 进度", "", "`[x]` 已完成，`[-]` 已跳过，`[ ]` 未开始。", ""]
    for index, step in enumerate(G.steps_for(content["kind"]), 1):
        entry = state.get(step.id, {})
        mark = STATUS_MARK.get(entry.get("status", ""), " ")
        note = f" — {entry['note']}" if entry.get("note") else ""
        lines.append(f"- [{mark}] {index}. {step.title}（`{step.id}`，`{step.folder}/`）{note}")
    upcoming = next_step(content, state)
    lines += ["", f"下一步：{upcoming.title}（`{upcoming.folder}/怎么填.md`）" if upcoming else "全部完成。"]
    return "\n".join(lines)


def describe(kit: Path, step: G.Step) -> str:
    folder = kit / step.folder
    files = sorted(p.relative_to(kit).as_posix() for p in folder.rglob("*.txt")) if folder.is_dir() else []
    lines = [f"下一步：{step.title}（{step.id}）", f"后台位置：{step.where}", f"说明：{step.folder}/怎么填.md"]
    if files:
        lines.append("要粘贴的文件：")
        lines += [f"  - {name}" for name in files]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kit", type=Path, help="folder written by write_kit.py")
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--done", metavar="STEP", help="mark a step finished")
    action.add_argument("--skip", metavar="STEP", help="mark a step not needed (give the reason with --note)")
    action.add_argument("--reset", metavar="STEP", help="mark a step not started again")
    parser.add_argument("--note", default="", help="what was used or why it was skipped, e.g. 名称用了第 3 个")
    args = parser.parse_args(argv)
    manifest = args.kit / "kit.json"
    if not manifest.is_file():
        print(f"error: {args.kit} 下没有 kit.json，请先运行 write_kit.py", file=sys.stderr)
        return 1
    content = json.loads(manifest.read_text(encoding="utf-8"))
    state = load_state(args.kit)
    target = args.done or args.skip or args.reset
    if target:
        valid = [step.id for step in G.steps_for(content["kind"])]
        if target not in valid:
            print(f"error: 步骤只能是 {', '.join(valid)}", file=sys.stderr)
            return 1
        if args.skip and not args.note:
            print("error: 跳过步骤时用 --note 写明原因", file=sys.stderr)
            return 1
        if args.reset:
            state.pop(target, None)
        else:
            state[target] = {"status": "done" if args.done else "skipped", "note": args.note, "date": date.today().isoformat()}
    save_state(args.kit, content, state)
    upcoming = next_step(content, state)
    print(describe(args.kit, upcoming) if upcoming else "全部完成。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

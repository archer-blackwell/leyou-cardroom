#!/usr/bin/env python3
"""Render a square SVG logo to an exact-size PNG with the first available local renderer."""

from __future__ import annotations

from pathlib import Path
import argparse
import shutil
import subprocess
import sys
import tempfile

from png_tools import ImageError, image_info

CHROME_PATHS = (
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
)
RENDERERS = ("rsvg-convert", "magick", "inkscape", "chrome", "qlmanage")


def find_renderer(preferred: str | None = None) -> tuple[str, str]:
    """Return (renderer, executable) in RENDERERS order, or the preferred one when it exists."""
    for name in (preferred,) if preferred else RENDERERS:
        executable = _locate(name)
        if executable:
            return name, executable
    wanted = preferred or "、".join(RENDERERS)
    raise FileNotFoundError(f"找不到 SVG 渲染器（{wanted}）；安装 librsvg（brew install librsvg）或 Chrome")


def _locate(name: str) -> str | None:
    if name == "chrome":
        for candidate in ("google-chrome", "chromium", "chromium-browser", "chrome"):
            if shutil.which(candidate):
                return shutil.which(candidate)
        return next((path for path in CHROME_PATHS if Path(path).exists()), None)
    return shutil.which(name)


def command_for(renderer: str, executable: str, source: Path, target: Path, size: int, work: Path) -> list[str]:
    if renderer == "rsvg-convert":
        return [executable, "-w", str(size), "-h", str(size), "-o", str(target), str(source)]
    if renderer == "magick":
        return [executable, "-background", "none", "-density", "384", str(source), "-resize", f"{size}x{size}!", str(target)]
    if renderer == "inkscape":
        return [executable, str(source), "--export-type=png", f"--export-filename={target}", "-w", str(size), "-h", str(size)]
    if renderer == "chrome":
        page = work / "logo.html"
        page.write_text(f'<html><body style="margin:0"><img src="{source.resolve().as_uri()}" width="{size}" height="{size}" style="display:block"></body></html>', encoding="utf-8")
        return [executable, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--default-background-color=00000000",
                f"--window-size={size},{size}", f"--screenshot={target}", page.as_uri()]
    if renderer == "qlmanage":
        return [executable, "-t", "-s", str(size), "-o", str(work), str(source)]
    raise ValueError(f"unknown renderer {renderer}")


def render(source: Path, target: Path, size: int, preferred: str | None = None) -> str:
    renderer, executable = find_renderer(preferred)
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        work = Path(temp)
        result = subprocess.run(command_for(renderer, executable, source, target, size, work), capture_output=True, text=True, timeout=120)
        if renderer == "qlmanage":
            produced = work / f"{source.name}.png"
            if produced.exists():
                shutil.move(str(produced), str(target))
        if result.returncode != 0 or not target.exists():
            raise RuntimeError(f"{renderer} 渲染失败：{result.stderr.strip() or result.stdout.strip()}")
    try:
        info = image_info(target)
    except ImageError as error:
        raise RuntimeError(f"{renderer} 输出的不是图片：{error}") from error
    if (info.width, info.height) != (size, size):
        raise RuntimeError(f"{renderer} 输出 {info.width}×{info.height}，不是 {size}×{size}；换一个渲染器（--renderer）")
    return renderer


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("svg", type=Path)
    parser.add_argument("png", type=Path)
    parser.add_argument("--size", type=int, default=512)
    parser.add_argument("--renderer", choices=RENDERERS)
    args = parser.parse_args(argv)
    try:
        used = render(args.svg, args.png, args.size, args.renderer)
    except (FileNotFoundError, RuntimeError, subprocess.TimeoutExpired) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    print(f"rendered {args.png} ({args.size}×{args.size}) with {used}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

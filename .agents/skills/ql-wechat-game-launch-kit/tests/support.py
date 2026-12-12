"""Shared helpers for ql-wechat-game-launch-kit tests: script imports, PNG fixtures and a valid kit content."""

from __future__ import annotations

from copy import deepcopy
from pathlib import Path
import random
import struct
import sys
import zlib

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))


def _chunk(kind: bytes, body: bytes) -> bytes:
    return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)


def _filter(kind: int, line: bytes, previous: bytes, bpp: int) -> bytes:
    out = bytearray(len(line))
    for i, value in enumerate(line):
        a = line[i - bpp] if i >= bpp else 0
        b = previous[i]
        c = previous[i - bpp] if i >= bpp else 0
        if kind == 0:
            predictor = 0
        elif kind == 1:
            predictor = a
        elif kind == 2:
            predictor = b
        elif kind == 3:
            predictor = (a + b) >> 1
        else:
            p = a + b - c
            pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
            predictor = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
        out[i] = (value - predictor) & 0xFF
    return bytes(out)


def encode_png(rows: list[bytes], width: int, color: int = 2, filters: tuple[int, ...] = (0,)) -> bytes:
    """Encode raw rows (RGB for color 2, gray for color 0), cycling through the given filter types."""
    bpp = 3 if color == 2 else 1
    previous = bytes(width * bpp)
    raw = bytearray()
    for index, line in enumerate(rows):
        kind = filters[index % len(filters)]
        raw.append(kind)
        raw += _filter(kind, line, previous, bpp)
        previous = line
    header = struct.pack(">IIBBBBB", width, len(rows), 8, color, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", header) + _chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + _chunk(b"IEND", b"")


def pattern_png(layout_seed: int, noise_seed: int, width: int = 240, height: int = 420, noise: int = 24, tweak: int = 0) -> bytes:
    """A screen-like image: random light/dark blocks from layout_seed plus pixel noise from noise_seed.

    The same layout with different noise is a near-duplicate; different layouts are clearly different.
    `tweak` redraws that many block rows, giving a similar-but-different screen (same layout, new state).
    The noise keeps files above the 60KB filing minimum.
    """
    layout = random.Random(layout_seed)
    blocks = [[layout.choice((40, 120, 210)) for _ in range(6)] for _ in range(10)]
    variant = random.Random(layout_seed * 1000 + tweak)
    for row in range(tweak):
        blocks[row] = [variant.choice((40, 120, 210)) for _ in range(6)]
    grain = random.Random(noise_seed)
    rows = []
    for y in range(height):
        line = bytearray()
        for x in range(width):
            base = blocks[y * 10 // height][x * 6 // width]
            value = max(0, min(255, base + grain.randint(-noise, noise)))
            line += bytes((value, value, (value + 30) % 256))
        rows.append(bytes(line))
    return encode_png(rows, width)


def write_png(path: Path, data: bytes) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return path


VALID_CONTENT = {
    "kind": "game",
    "project": "测试小游戏",
    "account": {
        "names": [
            "碎碎平安情绪机", "情绪粉碎星球", "把烦恼粉碎成星星", "烦恼回收站", "十秒解压舱",
            "情绪黑洞清空站", "一键粉碎坏心情", "坏心情碎碎机", "今日烦恼粉碎局", "星星情绪粉碎所",
        ],
        "short_names": ["碎碎平安"],
        "intro": "一款 10 秒解压小游戏：写下心烦的小事，点击把它粉碎，再长按黑洞清空。",
        "intro_alternatives": ["写下烦恼，10 秒粉碎，长按黑洞清空，收获一张清空卡。"],
        "category": "游戏 > 休闲",
    },
    "registration": {
        "subject": {"type": "个人", "reason": "独立开发、只有广告变现，个人主体即可。"},
        "monetization": "IAA",
        "region": "浙江省 杭州市 西湖区",
        "certification": "暂不认证：不开通支付，名称次数够用；需要改名或开通支付时再认证。",
        "age_rating": {"level": "8+", "reason": "卡通画风，没有聊天功能。"},
        "privacy": {"items": []},
        "icp": {"service_content": "休闲游戏：单机点击解压小游戏", "remark": "个人开发的单机休闲小游戏，无用户注册、无支付、无用户发布内容。", "pre_approval": "无"},
    },
    "release": {"version_notes": "首个版本：写下烦恼、10 秒粉碎、长按黑洞清空，获得结果卡。", "domains": []},
    "logos": [{"id": letter, "concept": f"方案 {letter}"} for letter in "ABCD"],
    "filing": {
        "scene": "游戏主界面风格：浅紫网格背景，中央是黄绿渐变的情绪球，下方是标题与开始按钮，整体为明亮圆润的贴纸风格插画。",
        "gameplay": "具体玩法为：写下一句烦恼并选择强度，开始 10 秒限时挑战，快速点击或滑动情绪球形成连击并累积粉碎值，时间到后长按黑洞 3 秒清空碎片，最后获得结果卡与称号。",
        "systems": [
            {"name": "计分与连击", "dropdown": "优先选积分相关的一项，没有就选其他", "description": "计分与连击系统：每次命中得 7 分，0.62 秒内连续命中算连击，每 8 连击倍率加 1，最高 5 倍，不保存不排名。"},
            {"name": "分享", "dropdown": "优先选分享相关的一项，没有就选其他", "description": "分享系统：结果页按钮主动分享，内容固定为标题与封面，不含玩家文字，没有分享奖励和裂变玩法。"},
        ],
        "optional": {"主要特点": "一局约 20 秒，操作只有点击、滑动和长按。"},
    },
    "screenshots": [
        {"module": "场景", "file": "1-首页.png", "state": "首页静止"},
        {"module": "场景", "file": "2-开局.png", "state": "开局提示"},
        {"module": "场景", "file": "3-黑洞.png", "state": "黑洞静止"},
        {"module": "玩法", "file": "1-输入.png", "state": "输入页"},
        {"module": "玩法", "file": "2-连击.png", "state": "10 连击"},
        {"module": "玩法", "file": "3-长按.png", "state": "长按中"},
        {"module": "系统1", "file": "1-高连击.png", "state": "30 连击"},
        {"module": "系统2", "file": "1-结果页.png", "state": "结果页分享按钮"},
    ],
}


def valid_content() -> dict:
    return deepcopy(VALID_CONTENT)

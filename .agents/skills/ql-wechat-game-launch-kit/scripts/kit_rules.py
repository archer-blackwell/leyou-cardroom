#!/usr/bin/env python3
"""Shared layout and limits for the WeChat launch kit, as observed in the MP backend forms."""

from __future__ import annotations

import unicodedata

REG_DIR = "1-注册"
NAME_DIR = f"{REG_DIR}/03-名称与简称"
LOGO_DIR = f"{REG_DIR}/04-头像"
INTRO_DIR = f"{REG_DIR}/05-介绍"
CATEGORY_DIR = f"{REG_DIR}/06-服务类目"
FILING_DIR = "2-小游戏备案"
RELEASE_DIR = "3-提审与发布"
PROGRESS_FILE = "进度.json"
SCENE_DIR = "1-场景"
GAMEPLAY_DIR = "2-玩法"
SYSTEMS_DIR = "3-系统功能"
OPTIONAL_DIR = "4-选填内容"
SCENE_SHOTS = "相关截图"
SYSTEM_SHOTS = "截图"

SCENE_PREFIX = "游戏主界面风格："
GAMEPLAY_PREFIX = "具体玩法为："
SCENE_RANGE = (30, 800)
GAMEPLAY_RANGE = (50, 800)
SYSTEM_RANGE = (30, 800)
OPTIONAL_MAX = 800
OPTIONAL_FIELDS = ("游戏背景", "扮演角色", "游戏角色NPC", "主要情节", "主要特点")
MIN_SCENE_SHOTS = 3
MIN_GAMEPLAY_SHOTS = 3
MIN_SYSTEM_SHOTS = 1
SHOT_BYTES = (60 * 1024, 5 * 1024 * 1024)

NAME_COUNT = 10
NAME_WIDTH = (4, 30)
INTRO_RANGE = (4, 120)
LOGO_COUNT = (4, 6)
LOGO_MAX_BYTES = 2 * 1024 * 1024
LOGO_MIN_SIDE = 144

# Near-identical images fail; similar layouts across modules are reported so they can be swapped first.
IDENTICAL_DISTANCE = 12
SIMILAR_DISTANCE = 40

SUBJECT_TYPES = ("个人", "企业", "个体工商户", "政府", "媒体", "其他组织")
# Official: 个人主体暂不支持选择文化互动、角色类和牌类三种类目 (minigame/introduction/guide/type.html).
PERSONAL_BLOCKED_CATEGORIES = ("文化互动", "角色", "牌类", "棋牌")
# Official ICP FAQ: 个人备案的小程序名称不能带企业属性或前置审批领域的词.
PERSONAL_NAME_WORDS = ("公司", "集团", "企业", "有限", "工作室", "政府", "医院", "银行", "学校", "新闻")
MONETIZATION = ("IAA", "IAP", "none")
AGE_RATINGS = ("8+", "12+", "16+")

FORBIDDEN_WORDS = ("微信", "WeChat", "wechat", "腾讯", "官方")
RISKY_WORDS = ("小程序", "第一", "最好", "最强", "顶级", "国家", "中国", "治疗", "疗愈", "治愈", "诊断", "医疗", "药")
CURRENCY_WORDS = ("金币", "钻石", "元宝", "点券", "商城", "充值", "抽奖", "兑换码", "会员", "VIP", "红包", "礼包")


def display_width(text: str) -> int:
    """Width as the MP name field counts it: full-width (CJK) characters count as two."""
    return sum(2 if unicodedata.east_asian_width(ch) in ("W", "F") else 1 for ch in text)


def is_ordered_subsequence(short: str, name: str) -> bool:
    remaining = iter(name)
    return all(ch in remaining for ch in short)


def words_in(text: str, words: tuple[str, ...]) -> list[str]:
    lowered = text.lower()
    return [word for word in words if word.lower() in lowered]

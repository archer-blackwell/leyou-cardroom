#!/usr/bin/env python3
"""Registration-to-release steps of the MP backend: folders, where each form lives, and the 怎么填.md text."""

from __future__ import annotations

from dataclasses import dataclass

import kit_rules as R


@dataclass(frozen=True)
class Step:
    id: str
    folder: str
    title: str
    where: str
    game_only: bool = False


# Guide order follows the official IAA/IAP flow (minigame/introduction/guide/iaa.html, iap.html):
# 注册 → 名称/头像/介绍 → 类目 → 认证 + 适龄 + 资质 → 版本审核 → 小游戏备案 → 小程序备案 → 发布.
STEPS = (
    Step("account", f"{R.REG_DIR}/01-账号注册", "注册账号", "mp.weixin.qq.com → 立即注册 → 小程序"),
    Step("subject", f"{R.REG_DIR}/02-主体信息", "主体信息登记", "注册流程第 3 步「信息登记」"),
    Step("name", R.NAME_DIR, "名称与简称", "首页 → 小程序信息 → 填写"),
    Step("logo", R.LOGO_DIR, "头像", "首页 → 小程序信息 → 填写"),
    Step("intro", R.INTRO_DIR, "介绍", "首页 → 小程序信息 → 填写"),
    Step("category", R.CATEGORY_DIR, "服务类目", "首页 → 小程序类目 → 填写（小游戏在「资质管理」选三级类目）"),
    Step("region", f"{R.REG_DIR}/07-运营地区", "运营地区与通讯地址", "备案「主体信息」的地区；后台另有「运营地区」时同样按此填写"),
    Step("certification", f"{R.REG_DIR}/08-微信认证", "微信认证", "设置 → 基本设置 → 微信认证 → 详情"),
    Step("age", f"{R.REG_DIR}/09-适龄提示", "适龄提示", "设置 → 基础设置 → 基本信息 → 适龄提示", game_only=True),
    Step("qualification", f"{R.REG_DIR}/10-资质审核", "游戏资质审核", "设置 → 资质管理", game_only=True),
    Step("privacy", f"{R.REG_DIR}/11-用户隐私保护指引", "用户隐私保护指引", "设置 → 服务内容声明 → 用户隐私保护指引"),
    Step("dev", f"{R.RELEASE_DIR}/1-开发设置", "开发设置", "开发 → 开发管理 → 开发设置；成员管理"),
    Step("review", f"{R.RELEASE_DIR}/2-提交审核", "提交版本审核", "管理 → 版本管理 → 开发版本 → 提交审核"),
    Step("game_filing", R.FILING_DIR, "小游戏备案（填写游戏内容）", "设置 → 小程序备案 → 去完善 → 小游戏备案「前往提交」", game_only=True),
    Step("icp", f"{R.REG_DIR}/12-小程序备案", "小程序备案（ICP）", "设置 → 小程序备案 → 去完善"),
    Step("publish", f"{R.RELEASE_DIR}/3-发布", "发布上线", "管理 → 版本管理 → 审核版本 → 发布"),
)


def steps_for(kind: str) -> list[Step]:
    return [step for step in STEPS if kind == "game" or not step.game_only]


def step_by_id(step_id: str) -> Step:
    for step in STEPS:
        if step.id == step_id:
            return step
    raise KeyError(step_id)


def _subject(content: dict) -> str:
    return content.get("registration", {}).get("subject", {}).get("type", "")


def _monetization(content: dict) -> str:
    return content.get("registration", {}).get("monetization", "none")


def how_to(step: Step, content: dict) -> str:
    """User-facing 怎么填.md for one step. Facts carry their source; unverified ones say so."""
    personal = _subject(content) in ("个人", "个体工商户")
    game = content.get("kind") == "game"
    lines = [f"# {step.title}", "", f"后台位置：{step.where}", ""]
    body = _BODIES[step.id](content, personal, game)
    lines += body
    lines += ["", "> 规则整理于 2026-11，后台提示与此不同时以后台为准。"]
    return "\n".join(lines)


def _account(content: dict, personal: bool, game: bool) -> list[str]:
    lines = [
        "1. 准备一个邮箱：没有注册过公众平台、开放平台、企业号，也没有绑定过个人微信。",
        "2. 打开 mp.weixin.qq.com →「立即注册」→「小程序」，填邮箱和密码，到邮箱点激活链接。",
        "3. 激活后进入「信息登记」，见 `02-主体信息/`。",
    ]
    if game:
        lines += ["", "**小游戏注意**：小游戏的一级类目「游戏」选定后不能更换或删除；选成普通小程序只能重新注册。"]
    lines += ["", "上限：个人、个体工商户各 5 个，企业等 50 个（个人备案上限 5 个为官方 FAQ；注册上限来自二手资料）。"]
    return lines


def _subject_step(content: dict, personal: bool, game: bool) -> list[str]:
    subject = content.get("registration", {}).get("subject", {})
    lines = [f"建议主体类型：**{subject.get('type', '')}**（理由见 `主体类型建议.txt`）。", "",
             "**主体信息提交后不能修改，也不能迁移**，换主体只能重新注册。", "",
             "| 主体 | 需要准备 | 验证方式 |", "| --- | --- | --- |",
             "| 个人 | 本人身份证（境内、年满 18、微信已实名）、管理员手机号、管理员微信扫码 | 扫码即完成 |",
             "| 个体工商户 / 企业 | 主体名称、统一社会信用代码、营业执照照片、管理员身份证与手机号 | 对公打款（10 天内打款）或微信认证（法人扫码） |",
             "| 政府 / 媒体 / 其他组织 | 组织代码证件、管理员信息 | 只能微信认证 |", "",
             "证件号、手机号由你本人在后台填写，本目录不保存任何个人信息。"]
    if personal and game:
        lines += ["", "个人主体做小游戏：不能选文化互动、角色、牌类类目；内购（IAP）需要版号，个人一般只能走广告变现（IAA）。"]
    return lines


def _name(content: dict, personal: bool, game: bool) -> list[str]:
    lines = ["- 打开 `名称候选.txt`，从第 1 个开始试，提示被占用就换下一个。",
             "- 名称 4–30 个字符（中文算 2 个），全微信唯一；命中保护词要交版号、商标或授权，审 1–3 个工作日。",
             "- 发布前可改名 2 次，发布后每年 2 次；因备案驳回改名不占次数。",
             "- 简称选填，只能按顺序取名称里的字，见 `简称候选.txt`。",
             "- 定下名称后告诉我用了哪一个，我会同步游戏内显示的名称和截图。"]
    if personal:
        lines.append("- 个人主体：名称不能带「公司」「集团」等企业属性词或前置审批领域词，否则备案会被驳回。")
    return lines


def _logo(content: dict, personal: bool, game: bool) -> list[str]:
    return ["- `候选/` 里有 4–6 个方案，选定后上传 `头像-512.png`（正方形、≤2MB，后台显示时裁成圆形）。",
            "- 不能使用微信、腾讯相关标识，分辨率过低会被驳回。"]


def _intro(content: dict, personal: bool, game: bool) -> list[str]:
    return ["- 粘贴 `介绍.txt`（4–120 字），不满意换 `介绍-备选N.txt`。",
            "- 介绍必须和实际功能一致，不写「最」「第一」「国家级」，健康类不写「治疗」「疗愈」。"]


def _category(content: dict, personal: bool, game: bool) -> list[str]:
    if not game:
        return ["- 按 `服务类目.txt` 选择；最多可选 5 个类目，涉及资质的类目要上传对应证件。",
                "- 类目必须与实际功能一致，审核时会对照。"]
    lines = ["- 一级类目只有「游戏」；二级类目（如休闲、动作、益智、角色…）发布前可改，发布后不能改。",
             "- 三级类目在「资质管理」里随时可改，要过资质审核并发新版本才生效。",
             "- 二级类目和实际玩法不符，提审时会被驳回。按 `服务类目.txt` 选择。",
             "- 「文化互动」只能首次选，且不支持虚拟支付。"]
    if personal:
        lines.append("- **个人主体不能选文化互动、角色类、牌类。**")
    return lines


def _region(content: dict, personal: bool, game: bool) -> list[str]:
    return ["- 官方文档没有单独的「运营地区」字段说明；备案的「主体信息」要选省/市/区并填详细通讯地址。",
            "- 按主体**实际所在地**选（决定由哪个省的通信管理局审核），不是用户分布地区；开发区按实际行政区划选；浙江、广西不要选「市辖区」。",
            "- 后台出现其他「运营地区」选项时，把截图发给我，我按截图补充。",
            "- `运营地区.txt` 是建议填写的省市区，详细地址由你本人填写。"]


def _certification(content: dict, personal: bool, game: bool) -> list[str]:
    return ["- 办结 1–3 个工作日，有效期 1 年，需年审；到期未年审会影响新版本发布、搜索和分享。",
            "- 费用：企业 300 元/年；个人与个体户的现行价格各来源不一致（常见 30 元），以后台为准。",
            "- **必须认证**的情况：政府/媒体/其他组织；开通微信支付或虚拟支付；改名次数用完需要通过认证改名。",
            "- 二手资料称新注册小程序要先认证再备案；官方未写明，按后台「去完善」时的提示走。",
            "- 是否建议现在认证，见 `认证建议.txt`。"]


def _age(content: dict, personal: bool, game: bool) -> list[str]:
    return ["- 三档：8+（卡通画风、无陌生人自由聊天）、12+（非写实、可与陌生人聊天）、16+（3D 写实、大型团队竞技）。",
            "- 设置后要提交审核；平台会在启动页《健康游戏忠告》右侧展示。",
            "- 游戏内如果自己也展示适龄标识，必须与后台设置一致。",
            "- 建议档位和理由见 `适龄提示.txt`。"]


def _qualification(content: dict, personal: bool, game: bool) -> list[str]:
    if _monetization(content) == "IAP":
        return ["- 选「情况一：需要开通虚拟支付」。",
                "- 必须有《网络游戏出版物号核发单》（版号）和《计算机软件著作权登记证书》，必要时附运营授权书、著作权授权书。",
                "- 发布后还要开通虚拟支付，并在「设置 → 游戏设置」接入中宣部实名认证系统（填 ISBN、备案识别码）。",
                "- 游戏开始画面要显著标明批准文号。"]
    return ["- 选「情况二：当前及未来均不需要开通虚拟支付」（只有广告或完全免费）。",
            "- 名称含英文、「软件」二字，或涉及品牌、公众人物时，要交《计算机软件著作权登记证书》或授权书。",
            "- 资质审核 1–3 个自然日，可与版本审核并行（文化互动类目除外）。",
            "- 常见驳回：材料里名称或主体对不上（同时出现「个人」和「我司」）、公章模糊、签名不规范、缺日期。"]


def _privacy(content: dict, personal: bool, game: bool) -> list[str]:
    items = content.get("registration", {}).get("privacy", {}).get("items", [])
    if not items:
        return ["- 代码里没有调用需要声明的隐私接口，勾选「无处理承诺」（确认承诺未处理用户任何信息）。",
                "- 以后新增位置、相册、好友关系等接口时，要先改指引再发版，否则接口会报 112 错误。"]
    return ["- 按 `用户隐私保护指引.txt` 逐项添加：信息类型 → 用途。非 wx 接口收集的信息用「增加其他自定义信息类型」。",
            "- 代码里还要有授权弹窗：后台开启官方「隐私授权弹窗」（开启后不能关闭），或用 `wx.onNeedPrivacyAuthorization` 自己实现，",
            "  协议链接用 `wx.openPrivacyContract` 打开；用户拒绝后不能阻断主流程。",
            "- 未声明就调用会报 112，声明了但没做弹窗会报 1025/1026。"]


def _dev(content: dict, personal: bool, game: bool) -> list[str]:
    lines = ["1. 复制「开发设置」里的 AppID，替换项目 `project.config.json` 的 `appid`（不要把 AppSecret 写进前端代码或仓库）。",
             "2. 服务器域名：按 `服务器域名.txt` 填写。只能是 HTTPS/WSS、已 ICP 备案的域名，不能用 IP、localhost；配置了端口就必须带同一个端口。",
             "3. 成员管理：添加开发者和体验成员（个人主体各 15 人）。",
             "4. 发布前关掉开发者工具里的「不校验合法域名」，在真机体验版上走一遍。"]
    if game:
        lines.append("5. 小游戏主包 ≤4MB，全部分包合计 ≤30MB。")
    return lines


def _review(content: dict, personal: bool, game: bool) -> list[str]:
    return ["- 提审前确认：用户隐私保护指引已完善" + ("、适龄提示已设置、已选开发引擎" if game else "") + "。",
            "- 「版本更新说明」粘贴 `版本更新说明.txt`。需要登录的功能要提供测试账号。",
            "- 审核一般 1 个自然日；首个版本不能申请加急。",
            "- 常见驳回：诱导分享或分享后奖励、名称/介绍与内容不符、无法返回或退出、弹窗无法关闭、自动播放音视频、未经同意收集信息、加载远程代码。"]


def _game_filing(content: dict, personal: bool, game: bool) -> list[str]:
    return ["- 已有版号（IAP）可免做小游戏备案；IAA 需要先做小游戏备案，再做小程序备案。",
            "- 平台审 1–2 个工作日，主管部门审 10–20 个工作日；审核期间不能改名称和主体。",
            "- 文字和截图见本目录下的 `1-场景/` `2-玩法/` `3-系统功能/` `4-选填内容/`，截图要求见 `截图清单.md`。"]


def _icp(content: dict, personal: bool, game: bool) -> list[str]:
    lines = ["流程：填写主体信息 → 主体负责人 → 小程序信息 → 小程序负责人 → 人脸核身 → 平台初审（1–2 个工作日，会来电）",
             "→ 工信部 12381 短信核验（**24 小时内**完成，超时驳回）→ 通信管理局审核（1–20 个工作日）→ 获得备案号。", "",
             "- **未备案不能发布**（发布报错 86369）。",
             "- 证件有效期需大于 1 个月；上传彩色照片或扫描件。",
             "- 负责人手机号必须是本人的，不同人不能共用同一个手机号或邮箱。",
             "- 人脸核身：浅色背景，不戴帽子、口罩、耳机。",
             "- 「服务内容」「前置审批」「备注」见本目录的 txt 文件；字段标签以后台为准，不一致时截图发给我。"]
    if personal:
        lines.append("- 个人/个体户主体：服务内容不能选经营性、企业性质或需审批的项，不能选「政务民生」；备注写清实际内容。")
    if _subject(content) == "个体工商户":
        lines += ["- 个体户没有公章时可备注「个体工商户无公章」，并签名、写日期、按指印、写身份证号（上海、江苏、宁夏、福建仍要求盖章）。"]
    return lines


def _publish(content: dict, personal: bool, game: bool) -> list[str]:
    return ["- 前提：版本审核通过、小程序备案拿到备案号" + ("、小游戏备案或版号已完成" if game else "") + "。",
            "- 在「版本管理 → 审核版本」点发布；发布由你本人操作。",
            "- 发布后：认证年审到期前会提醒；需要流量主（广告）时累计用户达 1000 后申请。"]


_BODIES = {
    "account": _account, "subject": _subject_step, "name": _name, "logo": _logo, "intro": _intro,
    "category": _category, "region": _region, "certification": _certification, "age": _age,
    "qualification": _qualification, "privacy": _privacy, "dev": _dev, "review": _review,
    "game_filing": _game_filing, "icp": _icp, "publish": _publish,
}

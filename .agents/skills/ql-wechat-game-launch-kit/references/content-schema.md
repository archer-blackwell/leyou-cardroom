# kit-content.json

`write_kit.py` 的输入。把它放在临时目录里，写出后会复制成材料目录里的 `kit.json`，供 `check_kit.py` 读取。

```json
{
  "kind": "game",
  "project": "碎碎平安情绪机",
  "account": {
    "names": ["碎碎平安情绪机", "情绪粉碎星球", "把烦恼粉碎成星星", "…共 10 个"],
    "short_names": ["碎碎平安"],
    "intro": "一款 10 秒解压小游戏：……",
    "intro_alternatives": ["……"],
    "category": "游戏 > 休闲：单机点击解压，无联网对战"
  },
  "registration": {
    "subject": {"type": "个人", "reason": "独立开发、只有广告变现，个人主体即可"},
    "monetization": "IAA",
    "region": "浙江省 杭州市 西湖区",
    "certification": "暂不认证：不开通支付、名称次数够用；需要改名或开通支付时再认证",
    "age_rating": {"level": "8+", "reason": "卡通画风，没有聊天功能"},
    "privacy": {"items": [{"info": "位置信息", "purpose": "……"}]},
    "icp": {"service_content": "休闲游戏：……", "remark": "个人开发的单机休闲小游戏，……", "pre_approval": "无"}
  },
  "release": {"version_notes": "首个版本：……", "domains": ["api.example.com"]},
  "logos": [
    {"id": "A", "concept": "裂开的「碎」字"},
    {"id": "B", "concept": "裂成两半的情绪球"},
    {"id": "C", "concept": "情绪黑洞"},
    {"id": "D", "concept": "碎成星星"}
  ],
  "filing": {
    "scene": "游戏主界面风格：……",
    "gameplay": "具体玩法为：……",
    "systems": [
      {"name": "计分与连击", "dropdown": "优先选积分/计分相关的一项，没有就选「其他」", "description": "计分与连击系统：……"},
      {"name": "分享", "dropdown": "优先选分享/社交相关的一项，没有就选「其他」", "description": "分享系统：……"},
      {"name": "设置", "dropdown": "优先选设置相关的一项，没有就选「其他」", "description": "设置系统：……"}
    ],
    "optional": {
      "游戏背景": "……", "扮演角色": "……", "游戏角色NPC": "……", "主要情节": "……", "主要特点": "……"
    }
  },
  "screenshots": [
    {"module": "场景", "file": "1-首页.png", "state": "首页，情绪球与漂浮字卡，入场动画结束"},
    {"module": "场景", "file": "2-粉碎舱.png", "state": "开局 0 分，「连续点击，别停！」提示，烦恼「计划又被打乱了」"},
    {"module": "场景", "file": "3-情绪黑洞.png", "state": "黑洞静止，字块环绕，未按下"},
    {"module": "玩法", "file": "1-写下烦恼.png", "state": "输入页，「气死了」强度，烦恼「睡不着」"},
    {"module": "玩法", "file": "2-连击粉碎.png", "state": "10 连击「太解气了！」，烦恼「被催进度」"},
    {"module": "玩法", "file": "3-长按黑洞.png", "state": "长按 1.6 秒，「快清空了」"},
    {"module": "系统1", "file": "1-30连击.png", "state": "30 连击「内耗退散！」，粉碎值 525"},
    {"module": "系统2", "file": "1-结果页.png", "state": "结算卡 728 分「情绪清道夫」，带分享按钮"},
    {"module": "系统3", "file": "1-暂停.png", "state": "声音关闭，切后台后自动暂停"}
  ],
  "extra_files": [
    {"path": "1-注册/07-运营地区/后台运营地区选项.txt", "text": "……"}
  ]
}
```

## 字段

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `kind` | 是 | `game` 时校验并写出备案目录；`miniprogram` 时备案内容只通过 `extra_files` 生成 |
| `account.names` | 是 | 至少 10 个，按推荐顺序排列 |
| `account.short_names` | 否 | 每个都必须按顺序取自某个名称 |
| `account.intro` / `intro_alternatives` | 是 / 否 | 4–120 字 |
| `account.category` | 是 | 类目建议及理由 |
| `registration.subject` | 是 | `type` 为 个人/企业/个体工商户/政府/媒体/其他组织 之一，`reason` 写理由。个人主体不能选文化互动、角色、牌类类目；个人和个体户的名称不能带「公司」「集团」等词 |
| `registration.monetization` | game 必填 | `IAA`、`IAP` 或 `none`，取扫描结果；决定资质审核路径 |
| `registration.region` | 否 | 主体所在省市区（不写详细地址） |
| `registration.certification` | 是 | 认证建议与理由 |
| `registration.age_rating` | game 必填 | `level` 为 8+/12+/16+，`reason` 写依据 |
| `registration.privacy.items` | 否 | 每项 `info`、`purpose`；为空表示无处理承诺 |
| `registration.icp` | 是 | `service_content`、`remark` 必填，`pre_approval` 默认「无」 |
| `release.domains` | 否 | 纯域名，不带协议、端口、路径，不能是 IP |
| `release.version_notes` | 否 | 版本更新说明 |
| `logos` | 是 | 4–6 个，`id` 为单个大写字母，与 `1-注册/04-头像/候选/` 里的文件名前缀对应 |
| `filing` | game 必填 | 前缀和字数见 [小游戏备案](game-filing.md) |
| `screenshots` | game 必填 | `module` 只能是 `场景`、`玩法`、`系统N`（N 对应 `systems` 的顺序）；`state` 全部互不相同 |
| `extra_files` | 否 | kit 内的相对 `.txt` 路径，可带 `min`/`max` 字数限制；用于普通小程序的备案字段，或按用户截图补充后台新出现的字段 |

## 写出的目录

```
上线材料/
├── 00-先看我.md          步骤顺序、目录、后台位置
├── 进度.md / 进度.json    guide.py 记录的进度（重写材料不会清掉）
├── 截图清单.md           每张截图拍什么
├── kit.json
├── 1-注册/                每个子目录都有 怎么填.md
│   ├── 01-账号注册/
│   ├── 02-主体信息/        主体类型建议.txt
│   ├── 03-名称与简称/      名称候选.txt、简称候选.txt
│   ├── 04-头像/候选/       A-*.svg / A-*.png …（选定后在 04-头像/ 下放 头像-512.png、头像-144.png）
│   ├── 05-介绍/            介绍.txt、介绍-备选N.txt
│   ├── 06-服务类目/        服务类目.txt
│   ├── 07-运营地区/        运营地区.txt
│   ├── 08-微信认证/        认证建议.txt
│   ├── 09-适龄提示/        适龄提示.txt（小游戏）
│   ├── 10-资质审核/        资质路径.txt（小游戏）
│   ├── 11-用户隐私保护指引/ 用户隐私保护指引.txt
│   └── 12-小程序备案/      服务内容.txt、前置审批.txt、备注.txt
├── 2-小游戏备案/           怎么填.md
│   ├── 1-场景/            各主要场景描述.txt、相关截图/
│   ├── 2-玩法/            具体玩法.txt、相关截图/
│   ├── 3-系统功能/系统N-名称/  下拉怎么选.txt、说明.txt、截图/
│   └── 4-选填内容/        游戏背景.txt 等
└── 3-提审与发布/
    ├── 1-开发设置/        服务器域名.txt
    ├── 2-提交审核/        版本更新说明.txt
    └── 3-发布/
```

`.txt` 文件只包含要粘贴的正文，末尾不带空行。重复运行 `write_kit.py` 会覆盖文字文件，不会删除已有的截图和头像。

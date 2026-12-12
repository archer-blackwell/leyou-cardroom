#!/usr/bin/env python3
"""Collect facts from a WeChat mini program / mini game codebase for writing launch materials."""

from __future__ import annotations

from collections import Counter
from pathlib import Path
import argparse
import json
import re
import sys

import kit_rules as R

SKIP_DIRS = {"node_modules", "miniprogram_npm", ".git", ".svn", "unpackage", "__pycache__"}
CODE_SUFFIXES = {".js", ".ts", ".mjs", ".cjs"}
MARKUP_SUFFIXES = {".wxml", ".html"}
STYLE_SUFFIXES = {".wxss", ".css", ".less", ".scss"}
IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"}
MAX_STRINGS = 300

WX_CALL = re.compile(r"\bwx\.([A-Za-z_]\w*)")
PAGE_HOOK = re.compile(r"\b(onShareAppMessage|onShareTimeline|onAddToFavorites)\s*[(:]")
METHOD_CALL = re.compile(r"\.([A-Za-z_]\w*)\s*\(")
QUOTED_CJK = re.compile(r"([\"'`])((?:(?!\1)[^\n\\]|\\.)*?[㐀-鿿](?:(?!\1)[^\n\\]|\\.)*?)\1")
MARKUP_CJK = re.compile(r">([^<>{}]*[㐀-鿿][^<>{}]*)<")
HEX_COLOR = re.compile(r"#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b")

CAPABILITIES = {
    "share": {"shareAppMessage", "showShareMenu", "onShareAppMessage", "onShareTimeline", "updateShareMenu", "showShareImageMenu"},
    "storage": {"setStorage", "setStorageSync", "getStorage", "getStorageSync", "removeStorage", "removeStorageSync", "clearStorage", "clearStorageSync"},
    "network": {"request", "uploadFile", "downloadFile", "connectSocket"},
    "cloud": {"cloud"},
    "login": {"login", "getUserProfile", "getUserInfo", "checkSession"},
    "payment": {"requestPayment", "requestMidasPayment", "requestVirtualPayment", "requestOrderPayment"},
    "ads": {"createRewardedVideoAd", "createBannerAd", "createInterstitialAd", "createCustomAd", "createGridAd"},
    "ranking": {"getFriendCloudStorage", "setUserCloudStorage", "getOpenDataContext", "getGroupCloudStorage"},
    "subscribe": {"requestSubscribeMessage", "requestSubscribeSystemMessage"},
    "audio": {"createInnerAudioContext", "getBackgroundAudioManager", "playVoice"},
    "vibrate": {"vibrateShort", "vibrateLong"},
    "keyboard": {"showKeyboard", "updateKeyboard", "hideKeyboard"},
    "game_club": {"createGameClubButton"},
}
PRIVACY_APIS = {
    "getLocation": "位置信息", "getFuzzyLocation": "位置信息", "chooseLocation": "位置信息", "startLocationUpdate": "位置信息",
    "chooseImage": "相册/相机", "chooseMedia": "相册/相机", "chooseVideo": "相册/相机", "saveImageToPhotosAlbum": "相册（仅写入）",
    "getUserProfile": "用户信息（昵称、头像）", "getUserInfo": "用户信息（昵称、头像）", "getPhoneNumber": "手机号",
    "chooseAddress": "收货地址", "chooseInvoiceTitle": "发票信息", "getWeRunData": "微信运动步数",
    "getClipboardData": "剪切板", "setClipboardData": "剪切板", "getRecorderManager": "麦克风", "startRecord": "麦克风",
    "createCameraContext": "摄像头", "openBluetoothAdapter": "蓝牙", "chooseMessageFile": "微信聊天文件",
    "createUserInfoButton": "用户信息（昵称、头像）", "joinVoIPChat": "麦克风", "createCamera": "摄像头", "createVKSession": "摄像头",
    "getFriendCloudStorage": "微信朋友关系", "getGroupCloudStorage": "微信朋友关系", "getGameClubData": "游戏圈数据",
    "getChannelsLiveInfo": "视频号信息", "startAccelerometer": "加速度传感器", "startCompass": "罗盘",
    "startDeviceMotionListening": "设备方向", "startGyroscope": "陀螺仪",
}
PRIVACY_CONSENT = {"onNeedPrivacyAuthorization", "requirePrivacyAuthorize", "openPrivacyContract", "getPrivacySetting"}
ORIENTATIONS = {"portrait", "landscape", "landscapeLeft", "landscapeRight"}
MAIN_PACKAGE_LIMIT = 4 * 1024 * 1024
TOTAL_PACKAGE_LIMIT = 30 * 1024 * 1024
URL = re.compile(r"\b(https?|wss?)://([A-Za-z0-9.-]+)(:\d+)?")
IPV4 = re.compile(r"^\d{1,3}(?:\.\d{1,3}){3}$")
DYNAMIC_CODE = re.compile(r"\beval\s*\(|\bnew\s+Function\s*\(")

KNOWN_APIS = set().union(*CAPABILITIES.values(), PRIVACY_APIS, PRIVACY_CONSENT)


def _ignored(project: Path) -> set[str]:
    config = _read_json(project / "project.config.json")
    entries = config.get("packOptions", {}).get("ignore", [])
    return {entry.get("value", "").strip("/") for entry in entries if entry.get("type") == "folder"}


def _read_json(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _files(root: Path, skip: set[str]) -> list[Path]:
    found = []
    for path in sorted(root.rglob("*")):
        relative = path.relative_to(root).parts
        if any(part in SKIP_DIRS for part in relative) or (relative and relative[0] in skip):
            continue
        if path.is_file():
            found.append(path)
    return found


def _subpackage_roots(config: dict) -> list[str]:
    packages = config.get("subpackages", config.get("subPackages", []))
    return [str(package.get("root", "")).strip("/") for package in packages if package.get("root")]


def package_sizes(code_root: Path, files: list[Path], roots: list[str]) -> dict:
    """Main/subpackage byte totals as the upload would count them (ignored folders already excluded)."""
    sizes = {root: 0 for root in roots}
    main = 0
    for path in files:
        relative = path.relative_to(code_root).as_posix()
        owner = next((root for root in roots if relative == root or relative.startswith(root + "/")), None)
        size = path.stat().st_size
        if owner is None:
            main += size
        else:
            sizes[owner] += size
    total = main + sum(sizes.values())
    issues = []
    if main > MAIN_PACKAGE_LIMIT:
        issues.append(f"主包 {main / 1048576:.1f}MB，超过 4MB：把资源移到分包或 CDN")
    if total > TOTAL_PACKAGE_LIMIT:
        issues.append(f"全部包 {total / 1048576:.1f}MB，超过 30MB")
    return {"main_bytes": main, "subpackages": sizes, "total_bytes": total, "issues": issues}


def network_hosts(urls: set[tuple[str, str, str]]) -> dict:
    """Hosts the 服务器域名 settings must list, plus the ones the platform will refuse."""
    hosts: dict[str, set[str]] = {}
    issues = []
    for scheme, host, port in sorted(urls):
        host = host.lower().rstrip(".")
        if host in ("www.w3.org",) or "." not in host and host != "localhost":
            continue
        hosts.setdefault(host, set()).add(scheme)
        if scheme in ("http", "ws"):
            issues.append(f"{scheme}://{host} 不是 HTTPS/WSS，正式版会被拦截")
        if host == "localhost" or IPV4.match(host):
            issues.append(f"{host} 是 IP 或 localhost，不能配置为合法域名")
        if port:
            issues.append(f"{host}{port} 带端口：后台配置的域名必须带同一个端口，否则去掉端口")
        if host == "api.weixin.qq.com":
            issues.append("api.weixin.qq.com 不能在前端直接调用，要放到自己的服务器上")
    return {"hosts": {host: sorted(schemes) for host, schemes in sorted(hosts.items())}, "issues": sorted(set(issues))}


def scan(project: Path) -> dict:
    project = project.resolve()
    config = _read_json(project / "project.config.json")
    code_root = project / config.get("miniprogramRoot", "") if config.get("miniprogramRoot") else project
    is_game = config.get("compileType") == "game" or (code_root / "game.json").is_file()
    skip = _ignored(project)
    files = _files(code_root, skip)

    apis: Counter = Counter()
    strings: list[str] = []
    seen_strings = set()
    colors: Counter = Counter()
    images = []
    urls: set[tuple[str, str, str]] = set()
    dynamic_code = []
    for path in files:
        suffix = path.suffix.lower()
        if suffix in IMAGE_SUFFIXES:
            images.append(str(path.relative_to(project)))
            continue
        if suffix not in CODE_SUFFIXES | MARKUP_SUFFIXES | STYLE_SUFFIXES | {".json"}:
            continue
        text = path.read_text(encoding="utf-8", errors="replace")
        if suffix in CODE_SUFFIXES:
            apis.update(WX_CALL.findall(text))
            apis.update(PAGE_HOOK.findall(text))
            # Code often aliases wx (e.g. `const platform = wx`), so also count known API names called as methods.
            apis.update(name for name in METHOD_CALL.findall(text) if name in KNOWN_APIS and f"wx.{name}" not in text)
            found = [match[1] for match in QUOTED_CJK.findall(text)]
            urls.update(URL.findall(text))
            if DYNAMIC_CODE.search(text):
                dynamic_code.append(str(path.relative_to(project)))
        elif suffix in MARKUP_SUFFIXES:
            found = MARKUP_CJK.findall(text)
        else:
            found = []
        for value in found:
            value = " ".join(value.split())
            if value and value not in seen_strings and len(strings) < MAX_STRINGS:
                seen_strings.add(value)
                strings.append(value)
        if suffix in STYLE_SUFFIXES | CODE_SUFFIXES:
            colors.update(color.lower() for color in HEX_COLOR.findall(text))

    capabilities = {name: sorted(calls & set(apis)) for name, calls in CAPABILITIES.items() if calls & set(apis)}
    privacy = sorted({f"{label}（wx.{api}）" for api, label in PRIVACY_APIS.items() if api in apis})
    app = _read_json(code_root / "app.json")
    pages = list(app.get("pages", []))
    for package in app.get("subpackages", app.get("subPackages", [])):
        pages += [f"{package.get('root', '').rstrip('/')}/{page}" for page in package.get("pages", [])]
    appid = config.get("appid", "")
    game_config = _read_json(code_root / "game.json") if is_game else {}
    orientation = game_config.get("deviceOrientation", "portrait") if is_game else ""
    roots = _subpackage_roots(game_config if is_game else app)
    privacy_consent = sorted(PRIVACY_CONSENT & set(apis))
    risks = []
    if is_game and orientation not in ORIENTATIONS:
        risks.append(f"game.json 的 deviceOrientation「{orientation}」无效")
    if privacy and not ({"onNeedPrivacyAuthorization", "requirePrivacyAuthorize"} & set(apis)):
        risks.append("用了隐私接口，但没有 wx.onNeedPrivacyAuthorization / requirePrivacyAuthorize：需在后台开启官方隐私弹窗或自己实现")
    if dynamic_code:
        risks.append("出现 eval / new Function：动态执行代码会被审核驳回，确认不是加载远程脚本")
    joined = "\n".join(strings)
    return {
        "project": str(project),
        "kind": "game" if is_game else "miniprogram",
        "appid": appid,
        "appid_is_placeholder": appid in ("", "touristappid") or appid.startswith("wx0000"),
        "projectname": config.get("projectname", ""),
        "description": config.get("description", ""),
        "entry": "game.js" if is_game else "app.js",
        "orientation": orientation,
        "pages": pages,
        "ignored_folders": sorted(skip),
        "wx_apis": dict(sorted(apis.items())),
        "capabilities": capabilities,
        "privacy_apis": privacy,
        "privacy_consent_apis": privacy_consent,
        "monetization": "IAP" if "payment" in capabilities else ("IAA" if "ads" in capabilities else "none"),
        "package": package_sizes(code_root, files, roots),
        "network": network_hosts(urls),
        "dynamic_code_files": dynamic_code,
        "risks": risks,
        "currency_words": R.words_in(joined, R.CURRENCY_WORDS),
        "ui_strings": strings,
        "colors": [color for color, _ in colors.most_common(10)],
        "images": images[:50],
        "file_count": len(files),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", type=Path, help="project folder that contains project.config.json")
    args = parser.parse_args(argv)
    if not args.project.is_dir():
        print(f"error: {args.project} is not a folder", file=sys.stderr)
        return 1
    print(json.dumps(scan(args.project), ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

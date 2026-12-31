"""Cookie 文件读写（扫码登录保存的 JSON 数组）"""

import json
import logging
import re

from config import COOKIE_FILE

logger = logging.getLogger(__name__)

# 合法的 Cookie 名称字符（RFC 6265 token），用于过滤从浏览器误复制的其他请求头
_COOKIE_NAME_RE = re.compile(r"^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$")


def parse_cookie_string(cookie_text):
    """解析用户粘贴的 Cookie 文本为 [{name, value}, ...]。

    兼容：
    - 标准请求头 Cookie 串：`a=1; b=2`
    - 带 `Cookie:` 前缀 / 多行粘贴
    - JSON 数组：`[{"name": "a", "value": "1"}, ...]`（本应用导出的 cookies.json、浏览器扩展导出）
    - JSON 对象：`{"cookies": [...]}`、`{"cookie": "a=1; b=2"}` 或单个 `{"name": "a", "value": "1"}`
    """
    if not cookie_text or not isinstance(cookie_text, str):
        return []
    text = cookie_text.strip().lstrip("\ufeff").strip()
    if not text:
        return []

    # 先尝试 JSON（数组或对象；兼容本应用导出的 cookies.json 与常见浏览器扩展格式）
    if text[0] in "[{":
        try:
            data = json.loads(text)
        except Exception:
            data = None
        if isinstance(data, list):
            items = data
        elif isinstance(data, dict):
            if isinstance(data.get("cookies"), list):
                items = data["cookies"]
            elif isinstance(data.get("cookie"), str) and data["cookie"].strip():
                # {"cookie": "a=1; b=2"} 形式：递归解析其中的 Cookie 串（含 JSON 数组）
                inner = data["cookie"].strip()
                if not inner.startswith("{"):
                    return parse_cookie_string(inner)
                items = []
            elif "name" in data and "value" in data:
                items = [data]
            else:
                items = []
        else:
            items = []
        if items:
            parsed = {}
            for item in items:
                if not isinstance(item, dict):
                    continue
                name = str(item.get("name", "")).strip()
                value = str(item.get("value", ""))
                if name and _COOKIE_NAME_RE.match(name):
                    parsed[name] = value
            if parsed:
                return [{"name": k, "value": v} for k, v in parsed.items()]

    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if lines and lines[0].lower().startswith("cookie:"):
        lines[0] = lines[0][len("cookie:"):].strip()

    parsed = {}
    for chunk in ";".join(lines).split(";"):
        chunk = chunk.strip()
        if not chunk or "=" not in chunk:
            continue
        name, value = chunk.split("=", 1)
        name = name.strip()
        value = value.strip()
        if not name or not _COOKIE_NAME_RE.match(name):
            continue
        if len(value) >= 2 and value[0] == '"' and value[-1] == '"':
            value = value[1:-1]
        parsed[name] = value
    return [{"name": k, "value": v} for k, v in parsed.items()]


def save_cookies(cookies):
    """保存 Selenium 获取的 Cookie 列表，返回可用的 Cookie 请求头字符串"""
    cookie_str = "; ".join(
        "{}={}".format(c.get("name", ""), c.get("value", ""))
        for c in cookies
        if c.get("name")
    )
    try:
        with open(COOKIE_FILE, "w", encoding="utf-8") as f:
            json.dump(cookies, f, ensure_ascii=False)
        logger.info("Cookie saved to {} ({} cookies)".format(COOKIE_FILE, len(cookies)))
    except Exception as e:
        logger.warning("Failed to save cookies.json: {}".format(e))
        with open(COOKIE_FILE, "w", encoding="utf-8") as f:
            f.write(cookie_str)
    return cookie_str


def load_cookies():
    if not COOKIE_FILE.exists():
        return ""
    try:
        with open(COOKIE_FILE, "r", encoding="utf-8") as f:
            content = f.read().strip()
        if not content:
            return ""
        cookies = {}
        for item in json.loads(content):
            name = item.get("name", "")
            value = item.get("value", "")
            if name:
                cookies[name] = value
        return "; ".join("{}={}".format(k, v) for k, v in cookies.items())
    except Exception as e:
        logger.warning("Failed to load cookies: {}".format(e))
        return ""


def load_cookies_dict():
    """将 cookies.txt 解析为字典（用于取 uifid 等单值字段）"""
    if not COOKIE_FILE.exists():
        return {}
    try:
        with open(COOKIE_FILE, "r", encoding="utf-8") as f:
            content = f.read().strip()
        if not content:
            return {}
        items = json.loads(content)
        return {
            it.get("name", ""): it.get("value", "")
            for it in items
            if isinstance(it, dict)
        }
    except Exception:
        return {}


def delete_cookies():
    if COOKIE_FILE.exists():
        COOKIE_FILE.unlink()

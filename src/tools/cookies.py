"""Cookie 文件读写（扫码登录保存的 JSON 数组）"""

import json
import logging

from config import COOKIE_FILE

logger = logging.getLogger(__name__)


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

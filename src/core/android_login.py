"""Android 端登录：通过应用内 WebView 打开抖音登录页并抓取 Cookie（替代 Selenium）。"""

import json
import logging
import time

from config import DOUYIN_LOGIN_TIMEOUT, DOUYIN_LOGIN_URL
from tools.cookies import save_cookies

logger = logging.getLogger(__name__)

# 只有 sessionid / sessionid_ss 才是真正登录成功后才生成的 Cookie
LOGIN_COOKIE_KEYS = ("sessionid", "sessionid_ss")

# 轮询原生层的间隔（秒）：及时响应取消登录
POLL_INTERVAL = 0.2


def login_with_webview(cancel_event=None):
    """打开原生登录 WebView（LoginActivity），等待其回传 Cookie 并保存。

    返回 (success, cookie_str, message)，与 Selenium 登录保持一致的返回值约定。
    """
    try:
        import android_bridge
    except Exception as e:
        return False, "", "原生桥接不可用: {}".format(e)

    try:
        android_bridge.start_login(DOUYIN_LOGIN_URL)
    except Exception as e:
        logger.error("Failed to open login webview: {}".format(e))
        return False, "", "无法打开登录页面: {}".format(e)

    deadline = time.time() + DOUYIN_LOGIN_TIMEOUT
    while time.time() < deadline:
        if cancel_event is not None and cancel_event.is_set():
            logger.info("Login cancelled by user.")
            android_bridge.cancel_login()
            return False, "", "登录已取消"

        raw = android_bridge.poll_login_result()
        if raw:
            return _handle_login_result(raw)

        time.sleep(POLL_INTERVAL)

    try:
        android_bridge.cancel_login()
    except Exception:
        pass
    minutes = max(1, DOUYIN_LOGIN_TIMEOUT // 60)
    return False, "", "登录超时（{}分钟内未检测到登录状态），请重试".format(minutes)


def _handle_login_result(raw):
    """解析原生层回传的 JSON，成功时保存 Cookie 并关闭登录页。"""
    try:
        data = json.loads(raw)
    except Exception as e:
        logger.error("Bad login result from webview: {}".format(e))
        return False, "", "登录结果解析失败，请重试"

    status = data.get("status")
    if status == "cancelled":
        return False, "", "登录已取消"

    if status != "ok":
        return False, "", "登录失败，请重试"

    cookies = data.get("cookies") or []
    cookies = [c for c in cookies if isinstance(c, dict) and c.get("name")]
    names = {c.get("name", "") for c in cookies}
    if not any(k in names for k in LOGIN_COOKIE_KEYS):
        return False, "", "未检测到登录成功，请完成登录后再试"

    cookie_str = "; ".join("{}={}".format(c.get("name", ""), c.get("value", "")) for c in cookies)
    save_cookies(cookies)
    return True, cookie_str, "登录成功，已自动保存 Cookie"

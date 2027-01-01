"""抖音登录：Selenium 扫码登录、登录状态管理与 Cookie 保存"""

import logging
import threading
import time
import traceback

from config import CHROMEDRIVER_PATH, DOUYIN_LOGIN_TIMEOUT, DOUYIN_LOGIN_URL, IS_ANDROID
from tools.cookies import delete_cookies, parse_cookie_string, save_cookies

logger = logging.getLogger(__name__)

# 防止并发登录
login_lock = threading.Lock()
login_in_progress = {"active": False}
login_cancel_event = threading.Event()

# 只有 sessionid / sessionid_ss 才是真正登录成功后才生成的 Cookie。
# sid_tt、uid_tt、passport_csrf_token 等在未登录访问首页时也会被种下，不能作为登录标志。
LOGIN_COOKIE_KEYS = ("sessionid", "sessionid_ss")

# 用户手动关闭浏览器后，Selenium 通常会抛出带这些关键字的异常（窗口 / 会话 / 进程已不存在）
_BROWSER_CLOSED_HINTS = (
    "no such window",
    "target window already closed",
    "chrome not reachable",
    "invalid session id",
    "not connected to devtools",
    "disconnected",
    "browsing context has been discarded",
    "session deleted",
)


def _browser_closed(driver, error=None):
    """判断用户是否已关闭打开登录用的浏览器：先看异常信息，再兜底检查窗口句柄"""
    message = str(error or "").lower()
    if any(hint in message for hint in _BROWSER_CLOSED_HINTS):
        return True
    if driver is None:
        return False
    try:
        return not driver.window_handles
    except Exception:
        return True


def get_login_cookie_from_selenium(cancel_event=None):
    """通过 Selenium 打开抖音官网，让用户扫码登录，登录成功后自动保存 Cookie。

    cancel_event: 可选的 threading.Event，置位后立即中止等待并关闭浏览器。
    返回 (success, cookie_str, message)
    """
    if IS_ANDROID:
        # Android 上没有桌面 Chrome / chromedriver，改用应用内 WebView 登录并抓取 Cookie
        from core.android_login import login_with_webview

        return login_with_webview(cancel_event)

    try:
        from selenium import webdriver
        from selenium.webdriver.chrome.options import Options
    except ImportError:
        return False, "", "未安装 selenium，请先执行: pip install selenium"

    chrome_options = Options()
    # 关闭自动化标志，降低被反爬检测的概率
    chrome_options.add_argument("--disable-blink-features=AutomationControlled")
    chrome_options.add_experimental_option("excludeSwitches", ["enable-automation"])
    chrome_options.add_experimental_option("useAutomationExtension", False)
    chrome_options.add_argument("--window-size=1000,720")

    driver = None
    try:
        logger.info("Starting Chrome for Douyin login...")

        # 优先使用项目内自带的 chromedriver（避免 Selenium Manager 下载卡住）
        if CHROMEDRIVER_PATH.exists():
            logger.info("Using bundled chromedriver: {}".format(CHROMEDRIVER_PATH))
            from selenium.webdriver.chrome.service import Service

            service = Service(executable_path=str(CHROMEDRIVER_PATH))
            driver = webdriver.Chrome(service=service, options=chrome_options)
        else:
            logger.info("Bundled chromedriver not found, falling back to Selenium Manager...")
            driver = webdriver.Chrome(options=chrome_options)

        driver.set_page_load_timeout(30)
        driver.get(DOUYIN_LOGIN_URL)

        # 等待用户扫码登录
        deadline = time.time() + DOUYIN_LOGIN_TIMEOUT
        logged_in = False
        stable_count = 0  # 连续检测到登录态的次数（需连续 2 次确认，避免误判）
        while time.time() < deadline:
            # 每秒检查一次是否已取消登录（wait 会在取消时立即返回）
            if cancel_event is not None and cancel_event.wait(1):
                logger.info("Login cancelled by user.")
                return False, "", "登录已取消"
            if cancel_event is None:
                time.sleep(1)
            try:
                cookies = driver.get_cookies()
                names = {c.get("name", "") for c in cookies}
                if any(k in names for k in LOGIN_COOKIE_KEYS):
                    stable_count += 1
                    if stable_count >= 2:
                        logged_in = True
                        break
                else:
                    stable_count = 0
            except Exception as e:
                # 用户关闭了登录浏览器：立即中止本次登录，前端回到上一步
                if _browser_closed(driver, e):
                    logger.info("Browser closed by user, aborting login.")
                    return False, "", "浏览器已关闭，已取消登录"
                # 页面切换/加载过程中读取失败，继续等待
                continue

        if not logged_in:
            minutes = max(1, DOUYIN_LOGIN_TIMEOUT // 60)
            return False, "", "登录超时（{}分钟内未检测到登录状态），请重试".format(minutes)

        cookies = driver.get_cookies()
        cookie_str = "; ".join(
            "{}={}".format(c.get("name", ""), c.get("value", ""))
            for c in cookies
            if c.get("name")
        )
        if not cookie_str:
            return False, "", "已登录但未获取到有效 Cookie，请重试"

        # 最终校验：必须真正包含 sessionid 才算登录成功，避免保存未登录态
        final_names = {c.get("name", "") for c in cookies}
        if not any(k in final_names for k in LOGIN_COOKIE_KEYS):
            return False, "", "未检测到登录成功，请完成网页登录后再试"

        save_cookies(cookies)
        return True, cookie_str, "登录成功，已自动保存 Cookie"

    except Exception as e:
        if _browser_closed(driver, e):
            logger.info("Browser closed by user, aborting login.")
            return False, "", "浏览器已关闭，已取消登录"
        logger.error("Auto login failed: {}".format(traceback.format_exc()))
        msg = str(e)
        if "chromedriver" in msg.lower() or "session not created" in msg.lower():
            msg = "无法启动浏览器，请确认已安装 Chrome 浏览器: " + msg
        return False, "", "自动登录失败: {}".format(msg)
    finally:
        if driver is not None:
            try:
                driver.quit()
                logger.info("Chrome closed after login.")
            except Exception:
                pass


def auto_login():
    """自动打开浏览器扫码登录抖音，成功后自动保存 Cookie"""
    if login_in_progress["active"]:
        # 上一次登录刚被取消、浏览器还在关闭中：稍等它收尾后直接开始新的登录
        if login_cancel_event.is_set():
            wait_deadline = time.time() + 5
            while login_in_progress["active"] and time.time() < wait_deadline:
                time.sleep(0.05)
        if login_in_progress["active"]:
            return {"success": False, "message": "已有登录窗口正在进行，请完成登录或关闭浏览器后重试"}

    with login_lock:
        if login_in_progress["active"]:
            return {"success": False, "message": "已有登录窗口正在进行，请完成登录或关闭浏览器后重试"}
        login_in_progress["active"] = True
        login_cancel_event.clear()

    try:
        success, _cookie_str, message = get_login_cookie_from_selenium(login_cancel_event)
        return {"success": success, "message": message, "cookie_saved": success}
    finally:
        login_in_progress["active"] = False


def cancel_login():
    """取消正在进行的扫码登录：停止等待并关闭浏览器"""
    if not login_in_progress["active"]:
        return {"success": True, "message": "当前没有进行中的登录"}
    login_cancel_event.set()
    # 等待后台登录线程收尾（关闭浏览器），最多等待 5 秒
    deadline = time.time() + 5
    while login_in_progress["active"] and time.time() < deadline:
        time.sleep(0.05)
    return {"success": True, "message": "已取消登录"}


def import_cookies(cookie_text):
    """导入用户粘贴的 Cookie：解析、校验 sessionid、保存并验证登录态。"""
    if login_in_progress["active"]:
        # 有扫码登录正在进行时先取消，避免旧流程完成后覆盖刚导入的 Cookie
        login_cancel_event.set()
        deadline = time.time() + 5
        while login_in_progress["active"] and time.time() < deadline:
            time.sleep(0.05)
        if login_in_progress["active"]:
            return {"success": False, "message": "正在网页登录，请先取消后再导入 Cookie"}

    cookies = parse_cookie_string(cookie_text)
    if not cookies:
        return {"success": False, "message": "未识别到有效的 Cookie，请粘贴包含 name=value 的完整 Cookie 字符串"}

    names = {c.get("name", "") for c in cookies}
    if not any(k in names for k in LOGIN_COOKIE_KEYS):
        return {"success": False, "message": "Cookie 中缺少 sessionid，请确认已登录抖音后复制完整的 Cookie"}

    save_cookies(cookies)

    # 用接口实际校验一次，避免保存过期/不完整的 Cookie
    try:
        from api.douyin import get_self_profile

        profile = get_self_profile()
        nickname = profile.get("nickname", "")
    except Exception as e:
        try:
            delete_cookies()
        except Exception:
            pass
        logger.warning("Imported cookie verification failed: {}".format(e))
        return {"success": False, "message": "Cookie 校验失败，可能已过期或不完整：{}".format(e)}

    message = "Cookie 导入成功"
    if nickname:
        message += "，当前账号：{}".format(nickname)
    return {
        "success": True,
        "message": message,
        "cookie_count": len(cookies),
        "nickname": nickname,
    }


def logout():
    """退出登录：删除本地 Cookie 文件"""
    try:
        delete_cookies()
        return {"success": True, "message": "已退出登录"}
    except Exception as e:
        return {"success": False, "message": "退出失败: " + str(e)}

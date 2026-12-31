"""登录与账号相关路由"""

import logging

from fastapi import APIRouter, Request

from api.douyin import get_self_profile
from config import IS_ANDROID
from core.auth import auto_login as core_auto_login
from core.auth import cancel_login as core_cancel_login
from core.auth import import_cookies as core_import_cookies
from core.auth import logout as core_logout
from tools.cookies import load_cookies, load_cookies_dict

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/api/platform")
def platform():
    """当前运行平台，前端据此适配 Android 端功能"""
    return {
        "platform": "android" if IS_ANDROID else "desktop",
    }


@router.post("/api/import_cookies")
async def import_cookies(request: Request):
    """导入 Cookie 登录（PC / Android 通用）：支持手动粘贴 Cookie 串或 cookies.json 内容"""
    try:
        data = await request.json()
    except Exception:
        data = {}
    cookie_text = data.get("cookie", "") if isinstance(data, dict) else ""
    return core_import_cookies(cookie_text)


@router.post("/api/clipboard")
def read_clipboard():
    """Android 端读取系统剪贴板文本，供「从剪贴板粘贴」按钮使用"""
    if not IS_ANDROID:
        return {"success": False, "message": "仅 Android 端支持读取系统剪贴板"}
    try:
        import android_bridge

        return {"success": True, "text": android_bridge.get_clipboard()}
    except Exception as e:
        return {"success": False, "message": str(e)}


@router.get("/api/export_cookies")
def export_cookies():
    """导出当前登录 Cookie，供用户复制或导出为 JSON 文件"""
    cookie = load_cookies()
    if not cookie:
        return {"success": False, "message": "未登录，暂无 Cookie 可导出"}
    cookies = [
        {"name": name, "value": value}
        for name, value in load_cookies_dict().items()
        if name
    ]
    return {"success": True, "cookie": cookie, "cookies": cookies}


@router.get("/api/user_info")
def user_info():
    """获取当前登录用户信息（头像、昵称、主页链接）"""
    try:
        user = get_self_profile()
        avatar = ""
        for key in ("avatar_thumb", "avatar_medium", "avatar_large"):
            av = user.get(key, {})
            url_list = av.get("url_list", []) if isinstance(av, dict) else []
            if url_list:
                avatar = url_list[0]
                break
        nickname = user.get("nickname", "") or "抖音用户"
        sec_uid = user.get("sec_uid", "")
        unique_id = user.get("unique_id", "")
        return {
            "success": True,
            "nickname": nickname,
            "avatar": avatar,
            "sec_uid": sec_uid,
            "uid": str(user.get("uid") or ""),
            "unique_id": unique_id,
            "homepage": "https://www.douyin.com/user/{}".format(sec_uid) if sec_uid else "",
            "signature": user.get("signature", ""),
        }
    except Exception as e:
        logger.error("Get user info failed: {}".format(e))
        return {"success": False, "message": str(e)}


@router.post("/api/auto_login")
def auto_login():
    """自动打开浏览器扫码登录抖音，成功后自动保存 Cookie"""
    return core_auto_login()


@router.post("/api/cancel_login")
def cancel_login():
    """取消正在进行的扫码登录：停止等待并关闭浏览器"""
    return core_cancel_login()


@router.post("/api/logout")
def logout():
    """退出登录：删除本地 Cookie 文件"""
    return core_logout()

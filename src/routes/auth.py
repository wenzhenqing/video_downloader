"""登录与账号相关路由"""

import logging

from fastapi import APIRouter

from api.douyin import get_self_profile
from core.auth import auto_login as core_auto_login
from core.auth import cancel_login as core_cancel_login
from core.auth import logout as core_logout

logger = logging.getLogger(__name__)
router = APIRouter()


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

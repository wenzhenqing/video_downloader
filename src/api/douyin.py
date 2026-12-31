"""抖音 Web 接口封装：调用 api.client 发起请求并校验业务状态码"""

import logging

from config import (
    DOUYIN_AWEME_DETAIL_API,
    DOUYIN_AWEME_LIST_API,
    DOUYIN_COLLECT_LIST_API,
    DOUYIN_COLLECT_REFERER,
    DOUYIN_FAVORITE_LIST_API,
    DOUYIN_FOLLOWING_LIST_API,
    DOUYIN_SELF_PROFILE_API,
)
from api.client import make_request

logger = logging.getLogger(__name__)


def _check_status(data, action):
    if data.get("status_code") != 0:
        raise Exception(
            "{}失败: {} (code: {})".format(
                action, data.get("status_msg", "未知错误"), data.get("status_code")
            )
        )
    return data


def get_self_profile():
    """获取当前登录用户信息（头像、昵称、sec_uid 等）"""
    params = {"device_platform": "webapp", "aid": "6383", "dytk": ""}
    data = make_request(DOUYIN_SELF_PROFILE_API, params=params)
    _check_status(data, "获取用户信息")
    user = data.get("user", {})
    if not user:
        raise Exception("未获取到用户信息，请确认已登录")
    return user


def get_self_sec_uid():
    """获取当前登录用户的 sec_uid（供喜欢/关注列表接口使用）"""
    sec_uid = get_self_profile().get("sec_uid", "")
    if not sec_uid:
        raise Exception("无法获取用户 sec_uid")
    return sec_uid


def get_self_collect_count():
    """获取当前登录用户的收藏视频总数（个人资料顶层 user_collect_count，item_type=2 为视频）"""
    params = {"device_platform": "webapp", "aid": "6383", "dytk": ""}
    data = make_request(DOUYIN_SELF_PROFILE_API, params=params)
    _check_status(data, "获取用户信息")
    cc = data.get("user_collect_count") or {}
    for item in cc.get("collect_count_list") or []:
        if item.get("item_type") == 2:
            return int(item.get("collect_count") or 0)
    return 0


def fetch_user_posts_page(sec_uid, cursor=0, count=30, browser_params=False):
    """用户主页作品列表（单页原始数据）

    抖音 Web 端需要 channel/source/publish_video_strategy_type 与
    version_code/version_name 等参数，首页 aweme_list 才会包含 is_top=1 的置顶作品；
    缺少这些参数时置顶作品会被服务端过滤掉，导致获取数量比主页展示少。
    """
    params = {
        "sec_user_id": sec_uid,
        "count": count,
        "max_cursor": cursor,
        "aid": "6383",
        "channel": "channel_pc_web",
        "source": "channel_pc_web",
        "publish_video_strategy_type": 2,
        "version_code": "160100",
        "version_name": "16.1.0",
        "dytk": "",
        "device_platform": "webapp",
    }
    if browser_params:
        # 兜底：尽量与浏览器真实请求一致，用于补取被风控策略省略的置顶作品
        params.update({
            "locate_query": "false",
            "show_live_replay_strategy": 1,
            "need_time_list": 1,
            "time_list_query": 0,
            "cut_version": 1,
            "pc_client_type": 1,
            "cookie_enabled": "true",
            "browser_language": "zh-CN",
            "browser_platform": "Win32",
            "browser_name": "Chrome",
            "browser_version": "120.0.0.0",
            "browser_online": "true",
            "engine_name": "Blink",
            "os_name": "Windows",
            "platform": "PC",
        })
    try:
        data = make_request(DOUYIN_AWEME_LIST_API, params=params)
    except Exception:
        try:
            data = make_request(DOUYIN_AWEME_LIST_API, params=params, extra_headers={"Accept": "*/*"})
        except Exception as e2:
            raise Exception("API 请求失败: {}".format(str(e2)))
    return _check_status(data, "API 返回")


def fetch_favorite_page(sec_uid, cursor=0, count=18):
    """当前登录用户的「喜欢」列表（单页原始数据）"""
    params = {
        "sec_user_id": sec_uid,
        "max_cursor": cursor,
        "min_cursor": 0,
        "count": count,
        "publish_video_strategy_type": 2,
        "aid": "6383",
        "dytk": "",
        "device_platform": "webapp",
    }
    data = make_request(DOUYIN_FAVORITE_LIST_API, params=params)
    return _check_status(data, "获取喜欢列表")


def fetch_collect_page(cursor=0, count=18):
    """当前登录用户的「收藏」视频列表（POST，游标在请求体中）"""
    params = {
        "device_platform": "webapp",
        "aid": "6383",
        "channel": "channel_pc_web",
        "publish_video_strategy_type": 2,
        "version_code": "170400",
        "version_name": "17.4.0",
    }
    data = make_request(
        DOUYIN_COLLECT_LIST_API,
        params=params,
        method="POST",
        data={"count": count, "cursor": cursor},
        referer=DOUYIN_COLLECT_REFERER,
    )
    return _check_status(data, "获取收藏列表")


def fetch_following_page(sec_uid, max_time=0, count=20):
    """当前登录用户的「关注」列表（单页原始数据）"""
    params = {
        "sec_user_id": sec_uid,
        "count": count,
        "offset": 0,
        "aid": "6383",
        "dytk": "",
        "device_platform": "webapp",
    }
    if max_time:
        params["max_time"] = max_time
    data = make_request(DOUYIN_FOLLOWING_LIST_API, params=params)
    return _check_status(data, "获取关注列表")


def fetch_video_detail_item(aweme_id):
    """获取单个视频详情 aweme item（失败返回 None）"""
    params = {"aweme_id": aweme_id, "aid": "6383", "dytk": "", "device_platform": "webapp"}
    try:
        data = make_request(DOUYIN_AWEME_DETAIL_API, params=params)
        if data.get("status_code") == 0:
            detail = data.get("aweme_detail", {})
            if detail:
                return detail
        else:
            logger.warning(
                "Get video detail failed: {} (code: {})".format(
                    data.get("status_msg", "unknown"), data.get("status_code")
                )
            )
    except Exception as e:
        logger.warning("Failed to get video detail: {}".format(e))
    return None

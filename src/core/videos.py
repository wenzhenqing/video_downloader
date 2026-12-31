"""视频列表获取与解析：主页作品、喜欢、收藏、关注、单个视频"""

import logging
import re
import time
import urllib.parse

from api.client import resolve_share_url
from api.douyin import (
    fetch_collect_page,
    fetch_favorite_page,
    fetch_following_page,
    fetch_user_posts_page,
    fetch_video_detail_item,
    get_self_collect_count,
    get_self_profile,
    get_self_sec_uid,
)
from tools.storage import load_history

logger = logging.getLogger(__name__)


def extract_sec_uid(url):
    m = re.search(r"/user/([A-Za-z0-9_-]+)", url)
    if m:
        return m.group(1)
    parsed = urllib.parse.urlparse(url)
    params = urllib.parse.parse_qs(parsed.query)
    if "sec_user_id" in params:
        return params["sec_user_id"][0]
    if "sec_uid" in params:
        return params["sec_uid"][0]
    return None


def extract_best_video_url(video_data):
    bit_rate_list = video_data.get("bit_rate", [])
    if bit_rate_list:
        best = sorted(bit_rate_list, key=lambda x: x.get("bit_rate", 0), reverse=True)[0]
        play_addr = best.get("play_addr", {})
        url_list = play_addr.get("url_list", [])
        if url_list:
            for u in url_list:
                if "playwm" not in u:
                    return u
            return url_list[0]
    play_addr = video_data.get("play_addr", {})
    url_list = play_addr.get("url_list", [])
    if url_list:
        for u in url_list:
            if "playwm" not in u:
                return u
        return url_list[0]
    download_addr = video_data.get("download_addr", {})
    url_list = download_addr.get("url_list", [])
    if url_list:
        return url_list[0]
    return None


def extract_play_url(video_data):
    play_addr = video_data.get("play_addr", {})
    url_list = play_addr.get("url_list", [])
    if url_list:
        for u in url_list:
            if "playwm" in u:
                return u
        return url_list[0]
    bit_rate_list = video_data.get("bit_rate", [])
    if bit_rate_list:
        best = sorted(bit_rate_list, key=lambda x: x.get("bit_rate", 0), reverse=True)[0]
        play_addr = best.get("play_addr", {})
        url_list = play_addr.get("url_list", [])
        if url_list:
            for u in url_list:
                if "playwm" in u:
                    return u
            return url_list[0]
    return None


def extract_author_info(item):
    """从 aweme item 中提取作者昵称与作者标识（抖音号_UID）"""
    author = item.get("author") or {}
    nickname = (author.get("nickname") or "").strip()
    unique_id = (author.get("unique_id") or "").strip()
    if not unique_id:
        short_id = str(author.get("short_id") or "").strip()
        if short_id and short_id != "0":
            unique_id = short_id
    uid = str(author.get("uid") or "").strip()
    if unique_id and uid:
        author_id = "{}_{}".format(unique_id, uid)
    elif uid:
        author_id = uid
    elif unique_id:
        author_id = unique_id
    else:
        author_id = (author.get("sec_uid") or "").strip()
    return nickname, author_id


def is_complete_author_id(author_id):
    """判断作者标识是否包含 抖音号_UID 两段（列表接口不返回抖音号，需详情补全）"""
    key = (author_id or "").strip()
    return 0 < len(key) <= 40 and "_" in key


def extract_author_uid(author_id):
    """从作者标识（抖音号_UID 或纯 UID）中取出 UID"""
    key = (author_id or "").strip()
    return key.split("_", 1)[1] if "_" in key else key


def build_author_folder_name(nickname, author_id):
    """生成作者文件夹名：@用户名_#抖音号_#UID（过滤 Windows 非法字符）"""
    nickname = (nickname or "").strip() or "未知用户"
    key = (author_id or "").strip()
    if "_" in key:
        douyin_id, uid = key.split("_", 1)
    else:
        douyin_id, uid = "", key
    suffix_parts = []
    if douyin_id:
        suffix_parts.append("#" + douyin_id)
    if uid:
        suffix_parts.append("#" + uid)
    suffix = "_" + "_".join(suffix_parts) if suffix_parts else ""
    # 名称过长时只截断用户名，保留抖音号与 UID 供唯一识别
    nickname_part = "@" + nickname
    max_prefix = 100 - len(suffix)
    if len(nickname_part) > max_prefix:
        nickname_part = nickname_part[:max(1, max_prefix)].rstrip(" .")
    raw_name = nickname_part + suffix
    safe_name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", raw_name).strip(" .")
    return safe_name[:100] or "未知用户"


def author_folder_uid(folder_name):
    """从作者文件夹名中取出 UID（最后一段 _#UID），取不到返回空串"""
    name = folder_name or ""
    marker = name.rfind("_#")
    if marker == -1:
        return ""
    return name[marker + 2:]


def parse_video_item(item, history):
    """将抖音 aweme item 解析为前端所需的视频结构"""
    try:
        aweme_id = str(item.get("aweme_id", item.get("id", "")))
        if not aweme_id:
            return None
        desc = item.get("desc", "") or "无标题"
        if len(desc) > 80:
            desc = desc[:80] + "..."
        video = item.get("video", {})
        cover = ""
        if video.get("cover") and video["cover"].get("url_list"):
            cover = video["cover"]["url_list"][0]
        if not cover and video.get("origin_cover") and video["origin_cover"].get("url_list"):
            cover = video["origin_cover"]["url_list"][0]
        duration = video.get("duration", 0)
        duration_str = (
            "{:02d}:{:02d}".format(int(duration) // 1000 // 60, int(duration) // 1000 % 60)
            if duration
            else ""
        )
        video_download_url = extract_best_video_url(video)
        video_play_url = extract_play_url(video)
        video_page_url = "https://www.douyin.com/video/{}".format(aweme_id)
        author_nickname, author_id = extract_author_info(item)
        author = item.get("author") or {}
        author_sec_uid = (author.get("sec_uid") or "").strip()
        author_homepage = (
            "https://www.douyin.com/user/{}".format(author_sec_uid)
            if author_sec_uid
            else ""
        )
        author_avatar = ""
        for key in ("avatar_thumb", "avatar_medium", "avatar_large"):
            av = author.get(key) or {}
            url_list = av.get("url_list", []) if isinstance(av, dict) else []
            if url_list:
                author_avatar = url_list[0]
                break
        return {
            "id": aweme_id,
            "title": desc,
            "thumbnail": cover,
            "url": video_page_url,
            "download_url": video_download_url or "",
            "play_url": video_play_url or "",
            "duration": duration_str,
            "author_nickname": author_nickname,
            "author_id": author_id,
            "author_homepage": author_homepage,
            "author_avatar": author_avatar,
            "is_top": bool(item.get("is_top")),
            "downloaded": aweme_id in history,
            "download_time": history.get(aweme_id, {}).get("download_time", ""),
            "local_path": history.get(aweme_id, {}).get("local_path", ""),
        }
    except Exception as e:
        logger.warning("Failed to parse video item: {}".format(e))
        return None


def _parse_page(aweme_list):
    history = load_history()
    videos = []
    for item in aweme_list or []:
        v = parse_video_item(item, history)
        if v:
            videos.append(v)
    return videos


def get_favorite_videos(cursor=0, count=18):
    """获取当前登录用户的「喜欢」列表"""
    profile = get_self_profile()
    sec_uid = profile.get("sec_uid", "")
    if not sec_uid:
        raise Exception("无法获取用户 sec_uid")
    data = fetch_favorite_page(sec_uid, cursor=cursor, count=count)
    videos = _parse_page(data.get("aweme_list", []))
    total = int(profile.get("favoriting_count") or 0)
    return videos, data.get("has_more", 0) == 1, data.get("max_cursor", 0), total


def get_collect_videos(cursor=0, count=18):
    """获取当前登录用户的「收藏」视频列表"""
    data = fetch_collect_page(cursor=cursor, count=count)
    videos = _parse_page(data.get("aweme_list"))
    total = get_self_collect_count() if cursor == 0 else 0
    return videos, bool(data.get("has_more")), data.get("cursor", 0), total


def get_following_list(max_time=0, count=20):
    """获取当前登录用户的「关注」列表，使用 max_time 时间游标翻页"""
    sec_uid = get_self_sec_uid()
    data = fetch_following_page(sec_uid, max_time=max_time, count=count)

    # 关注列表返回结构可能是 followings 或 user_list，兼容多种字段
    followings = data.get("followings", data.get("user_list", []))
    users = []
    for item in followings:
        u = item.get("user", item) if isinstance(item, dict) else {}
        avatar = ""
        for key in ("avatar_thumb", "avatar_medium", "avatar_large"):
            av = u.get(key, {})
            url_list = av.get("url_list", []) if isinstance(av, dict) else []
            if url_list:
                avatar = url_list[0]
                break
        nickname = u.get("nickname", "") or "未知用户"
        user_sec_uid = u.get("sec_uid", "")
        unique_id = u.get("unique_id", "")
        users.append({
            "nickname": nickname,
            "avatar": avatar,
            "sec_uid": user_sec_uid,
            "unique_id": unique_id,
            "homepage": "https://www.douyin.com/user/{}".format(user_sec_uid) if user_sec_uid else "",
        })
    has_more = bool(data.get("has_more"))
    next_max_time = int(data.get("min_time") or 0) if has_more else 0
    total = int(data.get("total") or 0)
    return users, has_more, next_max_time, total


def get_user_videos(profile_url):
    logger.info("Fetching user videos from: {}".format(profile_url))
    if "v.douyin.com" in profile_url:
        profile_url = resolve_share_url(profile_url)
    sec_uid = extract_sec_uid(profile_url)
    if not sec_uid:
        raise Exception(
            "无法从链接中提取用户ID，请确认链接格式正确。\n"
            "正确格式: https://www.douyin.com/user/MS4wLjABAAAA..."
        )

    all_videos = []
    cursor = 0
    for page in range(10):
        try:
            videos, has_more, next_cursor = get_user_videos_from_api(sec_uid, cursor=cursor)
        except Exception:
            if page == 0:
                raise
            break
        all_videos.extend(videos)
        if not has_more or not videos:
            break
        cursor = next_cursor
        time.sleep(0.5)
    logger.info("Total videos fetched: {}".format(len(all_videos)))
    return all_videos


def _fetch_first_page_with_pinned(sec_uid):
    """获取首页作品，确保包含置顶作品（is_top=1）。

    抖音作品接口偶尔会因风控策略省略置顶项；若首页没有 is_top 作品，
    再用更完整的浏览器参数补取一次，把缺失的置顶作品合并到列表最前。
    翻页游标仍以主请求为准，避免影响后续分页。
    """
    data = fetch_user_posts_page(sec_uid, cursor=0)
    items = list(data.get("aweme_list") or [])
    if not any(item.get("is_top") for item in items):
        try:
            fallback = fetch_user_posts_page(sec_uid, cursor=0, browser_params=True)
            fallback_items = list(fallback.get("aweme_list") or [])
            existing_ids = {str(item.get("aweme_id")) for item in items}
            missing_pinned = [
                item
                for item in fallback_items
                if item.get("is_top") and str(item.get("aweme_id")) not in existing_ids
            ]
            if missing_pinned:
                items = missing_pinned + items
                logger.info("Recovered {} pinned post(s) for {}".format(len(missing_pinned), sec_uid))
            if not data.get("aweme_list"):
                data = fallback
        except Exception as e:
            logger.warning("Failed to recover pinned posts for {}: {}".format(sec_uid, e))
    return items, data


def get_user_videos_from_api(url_or_sec_uid, cursor=0):
    if "douyin.com" in url_or_sec_uid:
        if "v.douyin.com" in url_or_sec_uid:
            url_or_sec_uid = resolve_share_url(url_or_sec_uid)
        sec_uid = extract_sec_uid(url_or_sec_uid)
        if not sec_uid:
            raise Exception("无法从链接中提取用户ID")
    else:
        sec_uid = url_or_sec_uid

    if cursor == 0:
        aweme_list, data = _fetch_first_page_with_pinned(sec_uid)
    else:
        data = fetch_user_posts_page(sec_uid, cursor=cursor)
        aweme_list = data.get("aweme_list", [])
    videos = _parse_page(aweme_list)
    has_more = data.get("has_more", 0) == 1
    next_cursor = data.get("max_cursor", 0)
    return videos, has_more, next_cursor


def extract_aweme_id(url):
    """从视频链接或分享文本中提取 aweme_id"""
    text = (url or "").strip()
    m = re.search(r"https?://[^\s]+", text)
    if m:
        text = m.group(0)
    if "v.douyin.com" in text:
        text = resolve_share_url(text)
    m = re.search(r"/(?:video|note|slides)/(\d+)", text)
    if m:
        return m.group(1)
    parsed = urllib.parse.urlparse(text)
    params = urllib.parse.parse_qs(parsed.query)
    for key in ("modal_id", "aweme_id", "vid"):
        if key in params and params[key][0].isdigit():
            return params[key][0]
    return None


def get_video_detail_item(aweme_id):
    return fetch_video_detail_item(aweme_id)


def get_video_detail(aweme_id):
    detail = get_video_detail_item(aweme_id)
    if detail:
        return extract_best_video_url(detail.get("video", {}))
    return None


def get_single_video(video_url):
    """获取单个视频的信息"""
    aweme_id = extract_aweme_id(video_url)
    if not aweme_id:
        raise Exception(
            "无法从链接中提取视频ID，请确认链接格式正确。\n"
            "正确格式: https://www.douyin.com/video/..."
        )
    item = get_video_detail_item(aweme_id)
    if not item:
        raise Exception("获取视频详情失败，请确认链接有效或登录状态正常")
    video = parse_video_item(item, load_history())
    if not video:
        raise Exception("解析视频信息失败")
    return [video]

"""视频列表获取与解析：主页作品、喜欢、收藏、关注、单个视频"""

import logging
import os
import re
import time
import urllib.parse
from datetime import datetime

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


_HEVC_CODEC_TAGS = (b"hvc1", b"hev1")
_H264_CODEC_TAGS = (b"avc1", b"avc3")


def is_hevc_file(path):
    """判断本地 mp4 是否为 H.265/HEVC（Chromium 只能解码音轨，画面会黑屏）"""
    try:
        size = os.path.getsize(path)
        with open(path, "rb") as f:
            chunks = [f.read(4 * 1024 * 1024)]
            if size > 8 * 1024 * 1024:
                f.seek(max(0, size - 4 * 1024 * 1024))
                chunks.append(f.read(4 * 1024 * 1024))
    except OSError:
        return False
    data = b"".join(chunks)
    hevc_pos = [pos for tag in _HEVC_CODEC_TAGS if (pos := data.find(tag)) != -1]
    if not hevc_pos:
        return False
    h264_pos = [pos for tag in _H264_CODEC_TAGS if (pos := data.find(tag)) != -1]
    if not h264_pos:
        return True
    return min(hevc_pos) < min(h264_pos)


def _entry_is_h265(entry):
    """判断清晰度条目是否为 H.265/HEVC（Chromium 无法硬解播放，优先避开）"""
    if not isinstance(entry, dict):
        return False
    if entry.get("is_h265") in (1, True, "1"):
        return True
    if entry.get("is_bytevc1") in (1, True, "1"):
        return True
    url_list = ((entry.get("play_addr") or {}).get("url_list") or []) if isinstance(
        entry.get("play_addr"), dict
    ) else []
    for url in url_list:
        lower = str(url).lower()
        if "bytevc1" in lower or "h265" in lower:
            return True
    return False


def _video_url_candidates(video_data):
    """收集所有可选播放地址，附带码率与是否 H.265 标记"""
    candidates = []
    for entry in video_data.get("bit_rate") or []:
        if not isinstance(entry, dict):
            continue
        play_addr = entry.get("play_addr") or {}
        is_h265 = _entry_is_h265(entry)
        bit_rate = entry.get("bit_rate") or 0
        for url in play_addr.get("url_list", []) if isinstance(play_addr, dict) else []:
            if url:
                candidates.append({
                    "url": url,
                    "bit_rate": bit_rate,
                    "is_h265": is_h265,
                    "watermarked": "playwm" in url,
                })
    # 详情顶层的 play_addr_h264 是明确的 H.264 源，作为补充候选
    h264_addr = video_data.get("play_addr_h264") or {}
    if isinstance(h264_addr, dict):
        for url in h264_addr.get("url_list", []):
            if url:
                candidates.append({
                    "url": url,
                    "bit_rate": 0,
                    "is_h265": False,
                    "watermarked": "playwm" in url,
                })
    top_is_h265 = _entry_is_h265(video_data)
    for key in ("play_addr", "download_addr", "download_suffix_logo_addr"):
        addr = video_data.get(key) or {}
        if not isinstance(addr, dict):
            continue
        for url in addr.get("url_list", []):
            if url:
                candidates.append({
                    "url": url,
                    "bit_rate": 0,
                    "is_h265": top_is_h265,
                    "watermarked": "playwm" in url,
                })
    return candidates


def extract_best_video_url(video_data):
    """选择最佳下载地址：优先 H.264（保证浏览器/Electron 可播放），同编码取最高码率"""
    candidates = _video_url_candidates(video_data or {})
    if not candidates:
        return None
    h264 = [c for c in candidates if not c["is_h265"]]
    pool = h264 or candidates
    non_watermarked = [c for c in pool if not c["watermarked"]]
    pool = non_watermarked or pool
    best = max(pool, key=lambda c: c["bit_rate"])
    return best["url"]


def extract_play_url(video_data):
    """选择预览播放地址：优先 H.264 的水印播放源（playwm）"""
    candidates = _video_url_candidates(video_data or {})
    if not candidates:
        return None
    h264 = [c for c in candidates if not c["is_h265"]]
    pool = h264 or candidates
    watermarked = [c for c in pool if c["watermarked"]]
    pool = watermarked or pool
    return max(pool, key=lambda c: c["bit_rate"])["url"]


def _first_nonempty_url(url_list):
    for url in url_list or []:
        if url:
            return url
    return ""


def extract_images(item):
    """提取图文/动图作品的图片列表，兼容图集与实况动图（live photo）"""
    raw_images = item.get("images") or []
    if not raw_images:
        image_post = item.get("image_post_info") or {}
        raw_images = image_post.get("images") or item.get("image_list") or []

    images = []
    for raw in raw_images:
        if not isinstance(raw, dict):
            continue
        image_video = raw.get("video") if isinstance(raw.get("video"), dict) else {}
        video_url = extract_best_video_url(image_video) if image_video else None
        url = _first_nonempty_url(raw.get("url_list")) or _first_nonempty_url(
            raw.get("download_url_list")
        )
        if not url and image_video:
            cover = image_video.get("cover") or image_video.get("origin_cover") or {}
            if isinstance(cover, dict):
                url = _first_nonempty_url(cover.get("url_list"))
        if not url and not video_url:
            continue
        images.append({
            "url": url or "",
            # url_list 通常是无水印原图；download_url_list 可能带水印，仅作兜底
            "download_url": url or "",
            "video_url": video_url or "",
            "is_live": bool(video_url),
            "width": raw.get("width") or image_video.get("width") or 0,
            "height": raw.get("height") or image_video.get("height") or 0,
        })
    return images


def format_publish_time(value):
    """把抖音 create_time（Unix 秒/毫秒时间戳）转为本地时间 YYYY-MM-DD HH:MM:SS"""
    if value in (None, ""):
        return ""
    try:
        ts = int(float(value))
    except (TypeError, ValueError):
        return ""
    if ts <= 0:
        return ""
    if ts > 10 ** 12:
        # 毫秒级时间戳
        ts //= 1000
    try:
        return datetime.fromtimestamp(ts).strftime("%Y-%m-%d %H:%M:%S")
    except (OSError, OverflowError, ValueError):
        return ""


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
        desc = item.get("desc", "") or ""
        if len(desc) > 80:
            desc = desc[:80] + "..."
        video = item.get("video", {})
        images = extract_images(item)
        is_image_post = bool(images)
        cover = ""
        if is_image_post:
            cover = images[0].get("url", "")
        if not cover and video.get("cover") and video["cover"].get("url_list"):
            cover = video["cover"]["url_list"][0]
        if not cover and video.get("origin_cover") and video["origin_cover"].get("url_list"):
            cover = video["origin_cover"]["url_list"][0]
        duration = video.get("duration", 0)
        duration_str = (
            "{:02d}:{:02d}".format(int(duration) // 1000 // 60, int(duration) // 1000 % 60)
            if duration and not is_image_post
            else ""
        )
        video_download_url = extract_best_video_url(video) if not is_image_post else None
        video_play_url = extract_play_url(video) if not is_image_post else None
        video_page_url = "https://www.douyin.com/{}/{}".format(
            "note" if is_image_post else "video", aweme_id
        )
        author_nickname, author_id = extract_author_info(item)
        publish_time = format_publish_time(item.get("create_time"))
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
            "media_type": "images" if is_image_post else "video",
            "images": images,
            "duration": duration_str,
            "author_nickname": author_nickname,
            "author_id": author_id,
            "author_uid": str(author.get("uid") or ""),
            "author_homepage": author_homepage,
            "author_avatar": author_avatar,
            "is_top": bool(item.get("is_top")),
            "publish_time": publish_time,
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
            "uid": str(u.get("uid") or ""),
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
        # 抖音分页接口在频率过快或风控时会返回空列表 + has_more=0，
        # 直接当成「没有更多」会导致前端误判已获取全部作品；这里重试几次再判定结束。
        data = {}
        aweme_list = []
        for attempt in range(3):
            data = fetch_user_posts_page(sec_uid, cursor=cursor)
            aweme_list = data.get("aweme_list") or []
            if aweme_list or data.get("has_more", 0) == 1:
                break
            if attempt < 2:
                time.sleep(0.8 * (attempt + 1))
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

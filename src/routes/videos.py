"""视频列表与播放相关路由"""

import logging
import mimetypes

from fastapi import APIRouter, Request
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse

from api.client import open_upstream_stream
from api.douyin import fetch_video_detail_item
from core.videos import (
    extract_best_video_url,
    extract_images,
    get_collect_videos,
    get_favorite_videos,
    get_following_list,
    get_single_video,
    get_user_videos_from_api,
    is_hevc_file,
)
from tools.storage import get_downloaded_path

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/api/favorite_videos")
def favorite_videos(cursor: int = 0, count: int = 18):
    """获取当前登录用户的「喜欢」列表"""
    try:
        videos, has_more, next_cursor, total = get_favorite_videos(cursor=cursor, count=count)
        return {
            "success": True,
            "videos": videos,
            "has_more": has_more,
            "cursor": next_cursor,
            "total": total,
        }
    except Exception as e:
        logger.error("Get favorite videos failed: {}".format(e))
        return {"success": False, "message": str(e)}


@router.get("/api/collect_videos")
def collect_videos(cursor: int = 0, count: int = 18):
    """获取当前登录用户的「收藏」列表"""
    try:
        videos, has_more, next_cursor, total = get_collect_videos(cursor=cursor, count=count)
        return {
            "success": True,
            "videos": videos,
            "has_more": has_more,
            "cursor": next_cursor,
            "total": total,
        }
    except Exception as e:
        logger.error("Get collect videos failed: {}".format(e))
        return {"success": False, "message": str(e)}


@router.get("/api/following_list")
def following_list(max_time: int = 0, count: int = 20):
    """获取当前登录用户的「关注」列表（max_time 为上一页返回的翻页游标）"""
    try:
        users, has_more, next_max_time, total = get_following_list(max_time=max_time, count=count)
        return {
            "success": True,
            "users": users,
            "has_more": has_more,
            "max_time": next_max_time,
            "total": total,
        }
    except Exception as e:
        logger.error("Get following list failed: {}".format(e))
        return {"success": False, "message": str(e)}


@router.post("/api/fetch_videos")
async def fetch_videos(request: Request):
    data = await request.json()
    url = data.get("url", "").strip()
    cursor = data.get("cursor", 0)
    mode = data.get("mode", "user")

    if not url:
        return {"success": False, "message": "请输入视频链接" if mode == "single" else "请输入博主主页链接"}
    if "douyin.com" not in url:
        return {"success": False, "message": "请输入有效的抖音链接"}

    try:
        if mode == "single":
            videos = get_single_video(url)
            return {
                "success": True,
                "videos": videos,
                "total": len(videos),
                "has_more": False,
                "cursor": 0,
                "downloaded_count": sum(1 for v in videos if v["downloaded"]),
            }
        if cursor == 0:
            videos, has_more, next_cursor = get_user_videos_from_api(url)
            if not videos:
                return {
                    "success": False,
                    "message": "未找到视频。可能原因:\n1. 链接格式不正确\n2. 登录已失效，请重新登录\n3. 该账号为私密账号",
                }
            return {
                "success": True,
                "videos": videos,
                "total": -1,
                "has_more": has_more,
                "cursor": next_cursor,
                "downloaded_count": sum(1 for v in videos if v["downloaded"]),
            }
        videos, has_more, next_cursor = get_user_videos_from_api(url, cursor=cursor)
        return {
            "success": True,
            "videos": videos,
            "has_more": has_more,
            "cursor": next_cursor,
            "downloaded_count": sum(1 for v in videos if v["downloaded"]),
        }
    except Exception as e:
        return {"success": False, "message": str(e)}


@router.get("/api/video_author/{video_id}")
def video_author(video_id: str):
    """从视频详情补取作者昵称与抖音号（列表接口不含抖音号）"""
    item = fetch_video_detail_item(video_id)
    if not item:
        return {"success": False, "message": "获取视频详情失败"}
    author = item.get("author") or {}
    nickname = (author.get("nickname") or "").strip()
    unique_id = (author.get("unique_id") or "").strip()
    if not unique_id:
        short_id = str(author.get("short_id") or "").strip()
        if short_id and short_id != "0":
            unique_id = short_id
    uid = str(author.get("uid") or "").strip()
    sec_uid = (author.get("sec_uid") or "").strip()
    homepage = "https://www.douyin.com/user/{}".format(sec_uid) if sec_uid else ""
    avatar = ""
    for key in ("avatar_thumb", "avatar_medium", "avatar_larger", "avatar_large"):
        av = author.get(key) or {}
        url_list = av.get("url_list", []) if isinstance(av, dict) else []
        if url_list:
            avatar = url_list[0]
            break
    return {
        "success": True,
        "nickname": nickname,
        "unique_id": unique_id,
        "uid": uid,
        "homepage": homepage,
        "avatar": avatar,
    }


def _resolve_remote_media_url(video_id, index=0):
    """从作品详情中解析指定序号的图片/动图/视频地址"""
    item = fetch_video_detail_item(video_id)
    if not item:
        return ""
    images = extract_images(item)
    if images:
        if 0 <= index < len(images):
            image = images[index]
            return image.get("video_url") or image.get("url") or ""
        return ""
    return extract_best_video_url(item.get("video") or {}) or ""


@router.get("/api/play/{video_id}")
def proxy_play(video_id: str, request: Request, url: str = "", index: int = 0):
    local_path = get_downloaded_path(video_id, index)
    # 本地已下载文件若是 H.265/HEVC，Electron(Chromium) 只能播声音、画面黑屏，
    # 此时改走远程 H.264 播放源；只有解析不到远程地址时才退回本地文件。
    local_hevc = bool(local_path) and is_hevc_file(local_path)
    if local_path and not local_hevc:
        media_type = mimetypes.guess_type(local_path)[0] or "application/octet-stream"
        return FileResponse(local_path, media_type=media_type)
    if local_hevc:
        logger.info("Local file is HEVC, falling back to remote H.264 stream: {}".format(video_id))
        fresh_url = _resolve_remote_media_url(video_id, index)
        url = fresh_url or url
        if not url:
            media_type = mimetypes.guess_type(local_path)[0] or "application/octet-stream"
            return FileResponse(local_path, media_type=media_type)
    elif not url:
        url = _resolve_remote_media_url(video_id, index)
    if not url:
        return JSONResponse({"error": "缺少播放地址"}, status_code=400)

    range_header = request.headers.get("range")
    try:
        upstream = open_upstream_stream(url, range_header)
    except Exception as e:
        logger.warning("Media proxy first attempt failed, refreshing url: {}".format(e))
        fresh_url = _resolve_remote_media_url(video_id, index)
        if not fresh_url or fresh_url == url:
            logger.error("Media proxy play failed: {}".format(e))
            return JSONResponse({"error": str(e)}, status_code=502)
        try:
            upstream = open_upstream_stream(fresh_url, range_header)
        except Exception as e2:
            logger.error("Media proxy play failed after refresh: {}".format(e2))
            return JSONResponse({"error": str(e2)}, status_code=502)

    status = getattr(upstream, "status", 200)
    content_type = (
        upstream.headers.get("Content-Type")
        or mimetypes.guess_type(url)[0]
        or "application/octet-stream"
    )
    cache_control = "private, max-age=600" if content_type.startswith("image/") else "no-store"
    headers = {
        "Accept-Ranges": upstream.headers.get("Accept-Ranges", "bytes"),
        "Cache-Control": cache_control,
    }
    if upstream.headers.get("Content-Range"):
        headers["Content-Range"] = upstream.headers["Content-Range"]
    if upstream.headers.get("Content-Length"):
        headers["Content-Length"] = upstream.headers["Content-Length"]

    def generate():
        try:
            while True:
                chunk = upstream.read(65536)
                if not chunk:
                    break
                yield chunk
        finally:
            upstream.close()

    return StreamingResponse(generate(), status_code=status, media_type=content_type, headers=headers)

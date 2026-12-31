"""视频列表与播放相关路由"""

import logging

from fastapi import APIRouter, Request
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse

from api.client import open_upstream_stream
from api.douyin import fetch_video_detail_item
from core.videos import (
    get_collect_videos,
    get_favorite_videos,
    get_following_list,
    get_single_video,
    get_user_videos_from_api,
    get_video_detail,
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
                    "message": "未找到视频。可能原因:\n1. 链接格式不正确\n2. 登录已失效，请重新扫码登录\n3. 该账号为私密账号",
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
    return {
        "success": True,
        "nickname": nickname,
        "unique_id": unique_id,
        "uid": uid,
        "homepage": homepage,
    }


@router.get("/api/play/{video_id}")
def proxy_play(video_id: str, request: Request, url: str = ""):
    local_path = get_downloaded_path(video_id)
    if local_path:
        return FileResponse(local_path, media_type="video/mp4")
    if not url:
        url = get_video_detail(video_id) or ""
    if not url:
        return JSONResponse({"error": "缺少视频地址"}, status_code=400)

    range_header = request.headers.get("range")
    try:
        upstream = open_upstream_stream(url, range_header)
    except Exception as e:
        logger.warning("Video proxy first attempt failed, refreshing url: {}".format(e))
        fresh_url = get_video_detail(video_id)
        if not fresh_url or fresh_url == url:
            logger.error("Video proxy play failed: {}".format(e))
            return JSONResponse({"error": str(e)}, status_code=502)
        try:
            upstream = open_upstream_stream(fresh_url, range_header)
        except Exception as e2:
            logger.error("Video proxy play failed after refresh: {}".format(e2))
            return JSONResponse({"error": str(e2)}, status_code=502)

    status = getattr(upstream, "status", 200)
    content_type = upstream.headers.get("Content-Type", "video/mp4")
    headers = {"Accept-Ranges": upstream.headers.get("Accept-Ranges", "bytes"), "Cache-Control": "no-store"}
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

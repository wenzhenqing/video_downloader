"""下载任务与下载历史相关路由"""

import os

from fastapi import APIRouter, Request
from fastapi.responses import FileResponse

from core.downloader import download_tasks, download_video, lock, register_download_batch
from tools.storage import get_downloaded_path, load_history, save_history

router = APIRouter()


@router.post("/api/download")
async def download(request: Request):
    data = await request.json()
    videos = data.get("videos", [])
    if not videos:
        return {"success": False, "message": "请选择要下载的视频"}
    task_ids = []
    for video in videos:
        video_id = video["id"]
        video_title = video["title"]
        video_url = video.get("url", "")
        download_url = video.get("download_url", "")
        images = video.get("images") or []
        media_type = video.get("media_type") or ("images" if images else "video")
        author_nickname = video.get("author_nickname", "")
        author_id = video.get("author_id", "")
        publish_time = video.get("publish_time", "")
        task_id = download_video(
            video_id,
            video_title,
            download_url=download_url,
            video_page_url=video_url,
            author_nickname=author_nickname,
            author_id=author_id,
            images=images,
            media_type=media_type,
            publish_time=publish_time,
        )
        task_ids.append({"task_id": task_id, "video_id": video_id, "video_title": video_title})
    # 整批任务交给通知模块聚合：Android 通知栏只显示总进度，全部结束后汇总成功/失败数量
    register_download_batch([t["task_id"] for t in task_ids])
    return {"success": True, "message": "已开始下载 {} 个视频".format(len(task_ids)), "tasks": task_ids}


@router.post("/api/download_status")
async def download_status(request: Request):
    data = await request.json()
    task_ids = data.get("task_ids", [])
    statuses = {}
    with lock:
        for tid in task_ids:
            if tid in download_tasks:
                statuses[tid] = download_tasks[tid]
    return {"success": True, "statuses": statuses}


@router.get("/api/downloaded_file/{video_id}")
def get_downloaded_file(video_id: str):
    path = get_downloaded_path(video_id)
    if path and os.path.exists(path):
        return FileResponse(path, filename=os.path.basename(path))
    return {"success": False, "message": "文件不存在"}


@router.get("/api/history")
def get_history():
    return {"success": True, "history": load_history()}


@router.post("/api/clear_history")
def clear_history():
    save_history({})
    return {"success": True, "message": "历史记录已清除"}

"""视频链接下载（M3U8 合并转 MP4）相关路由"""

from fastapi import APIRouter, Request

from core.m3u8 import M3u8Error, get_task, probe_url, start_url_download

router = APIRouter()


def _clean(value):
    return value.strip() if isinstance(value, str) else ""


@router.post("/api/url_probe")
async def url_probe(request: Request):
    """解析 M3U8 链接，返回标题、时长、清晰度等预览信息（不下载）"""
    data = await request.json()
    url = _clean(data.get("url"))
    if not url:
        return {"success": False, "message": "请输入 M3U8 视频链接"}
    try:
        info = probe_url(
            url,
            referer=_clean(data.get("referer")),
            cookie=_clean(data.get("cookie")),
        )
    except M3u8Error as e:
        return {"success": False, "message": str(e)}
    except Exception as e:
        return {"success": False, "message": "解析失败：{}".format(e)}
    result = {"success": True}
    result.update(info)
    return result


@router.post("/api/url_download")
async def url_download(request: Request):
    """创建 M3U8 下载任务（后台下载分片 → 合并 → 转 MP4）"""
    data = await request.json()
    url = _clean(data.get("url"))
    if not url:
        return {"success": False, "message": "请输入 M3U8 视频链接"}
    try:
        task = start_url_download(
            url,
            filename=_clean(data.get("filename")),
            referer=_clean(data.get("referer")),
            cookie=_clean(data.get("cookie")),
        )
    except M3u8Error as e:
        return {"success": False, "message": str(e)}
    except Exception as e:
        return {"success": False, "message": "创建下载任务失败：{}".format(e)}
    return {"success": True, "task": task}


@router.post("/api/url_download_status")
async def url_download_status(request: Request):
    data = await request.json()
    task_ids = data.get("task_ids") or []
    tasks = {}
    for task_id in task_ids:
        task = get_task(str(task_id))
        if task:
            tasks[task["task_id"]] = task
    return {"success": True, "tasks": tasks}

"""设置、目录选择与打开下载目录相关路由"""

import os
import subprocess
import tempfile
from pathlib import Path

from fastapi import APIRouter, Request

from config import IS_ANDROID
from tools.storage import (
    VALID_THEMES,
    get_download_dir,
    get_theme,
    load_settings,
    save_history,
    save_settings,
    test_dir_write_permission,
)

router = APIRouter()


@router.get("/api/settings")
def get_settings():
    settings = load_settings()
    download_dir = get_download_dir()
    can_write, error_msg = test_dir_write_permission(download_dir)
    return {
        "download_dir": settings.get("download_dir", ""),
        "current_dir": str(download_dir),
        "has_write_permission": can_write,
        "permission_error": error_msg if not can_write else None,
        "is_android": IS_ANDROID,
        "theme": get_theme(),
    }


@router.post("/api/settings")
async def update_settings(request: Request):
    data = await request.json()
    settings = load_settings()
    if "download_dir" in data:
        dir_path = data["download_dir"].strip()
        if dir_path:
            p = Path(dir_path)
            if not p.exists():
                try:
                    p.mkdir(parents=True, exist_ok=True)
                except Exception as e:
                    return {"success": False, "message": "无法创建目录: {}".format(e)}

            can_write, _error_msg = test_dir_write_permission(p)
            if not can_write:
                return {
                    "success": False,
                    "message": "该目录没有写入权限！\n\n可能原因：\n1. 目录在系统保护区域（如桌面、文档）\n2. 需要管理员权限\n3. 目录被其他程序占用\n\n建议：\n- 使用程序目录下的文件夹\n- 或创建一个新文件夹（如 D:\\MyVideos）",
                }

            settings["download_dir"] = dir_path
        else:
            settings.pop("download_dir", None)
    if "theme" in data:
        theme = data["theme"]
        if theme not in VALID_THEMES:
            return {"success": False, "message": "无效的主题设置"}
        settings["theme"] = theme
    save_settings(settings)
    return {"success": True, "current_dir": str(get_download_dir())}


@router.post("/api/browse_folder")
def browse_folder():
    if IS_ANDROID:
        # Android 使用固定公共下载目录，系统目录选择器返回的是 SAF URI，Python 无法直接写入
        return {"success": False, "message": "Android 端下载目录固定为系统「下载/DouyinDownloader」"}
    try:
        import tkinter as tk
        from tkinter import filedialog

        root = tk.Tk()
        root.withdraw()
        root.attributes("-topmost", True)

        folder_path = filedialog.askdirectory(
            title="选择下载目录",
            initialdir=str(get_download_dir()),
        )

        root.destroy()

        if folder_path:
            return {"success": True, "path": folder_path}
        return {"success": False, "message": "未选择目录"}
    except Exception as e:
        return {"success": False, "message": str(e)}


@router.post("/api/open_downloads")
def open_downloads():
    if IS_ANDROID:
        try:
            import android_bridge

            return android_bridge.open_downloads(str(get_download_dir()))
        except Exception as e:
            return {"success": False, "message": str(e)}
    try:
        path = str(get_download_dir())
        if not os.path.exists(path):
            path = os.path.dirname(path)
        subprocess.Popen('explorer "{}"'.format(path))
        return {"success": True}
    except Exception as e:
        return {"success": False, "message": str(e)}


@router.post("/api/open_path")
async def open_path(request: Request):
    """打开文件所在位置：桌面端在资源管理器中选中该文件，Android 端在文件管理中定位到文件所在文件夹"""
    try:
        data = await request.json()
    except Exception:
        data = {}
    raw_path = str(data.get("path") or "").strip()
    if not raw_path:
        return {"success": False, "message": "缺少文件路径"}
    target = Path(raw_path)
    if not target.exists():
        return {"success": False, "message": "文件不存在或已被移动"}
    folder = target if target.is_dir() else target.parent
    if IS_ANDROID:
        try:
            import android_bridge

            return android_bridge.open_folder(str(folder))
        except Exception as e:
            return {"success": False, "message": str(e)}
    try:
        if target.is_file():
            subprocess.Popen('explorer /select,"{}"'.format(str(target)))
        else:
            subprocess.Popen('explorer "{}"'.format(str(folder)))
        return {"success": True}
    except Exception as e:
        return {"success": False, "message": str(e)}


@router.post("/api/clear_cache")
def clear_cache():
    """清除下载历史与残留的临时下载文件（不删除已下载的视频）"""
    save_history({})
    removed = 0
    for item in Path(tempfile.gettempdir()).glob("douyin_dl_*.mp4"):
        try:
            item.unlink()
            removed += 1
        except OSError:
            pass
    return {"success": True, "message": "缓存已清除", "removed_temp_files": removed}

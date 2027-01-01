"""设置、目录选择与打开下载目录相关路由"""

import asyncio
import os
import subprocess
import sys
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


def _windows_reveal_file(target: Path) -> bool:
    """用 Windows Shell API 打开资源管理器并选中 target 文件。

    相比 `explorer /select,"path"` 命令：文件所在文件夹已经打开时会复用现有窗口并把选中项
    切到目标文件，不会再出现“只激活旧窗口、没选中文件”的情况；路径包含 #、@、中文、全角
    符号时也能准确定位。返回 False 表示调用失败，由调用方回退 explorer 命令。
    """
    try:
        import ctypes
        from ctypes import wintypes

        ole32 = ctypes.windll.ole32
        shell32 = ctypes.windll.shell32
        shell32.ILCreateFromPathW.restype = ctypes.c_void_p
        shell32.ILCreateFromPathW.argtypes = [wintypes.LPCWSTR]
        shell32.ILFree.argtypes = [ctypes.c_void_p]
        shell32.SHOpenFolderAndSelectItems.restype = ctypes.c_long
        shell32.SHOpenFolderAndSelectItems.argtypes = [
            ctypes.c_void_p,
            wintypes.UINT,
            ctypes.c_void_p,
            wintypes.DWORD,
        ]

        # SHOpenFolderAndSelectItems 要求调用线程初始化 COM；已初始化过会返回 S_FALSE，可忽略
        coinit = ole32.CoInitializeEx(None, 0x2)  # COINIT_APARTMENTTHREADED
        try:
            pidl = shell32.ILCreateFromPathW(str(target))
            if not pidl:
                return False
            try:
                # cidl=0 时 pidl 指向要选中的项目本身，系统会打开其所在文件夹并高亮该文件
                return shell32.SHOpenFolderAndSelectItems(pidl, 0, None, 0) >= 0
            finally:
                shell32.ILFree(pidl)
        finally:
            if coinit in (0, 1):  # S_OK / S_FALSE：与 CoInitializeEx 配对释放
                ole32.CoUninitialize()
    except Exception:
        return False


def _reveal_on_desktop(target: Path) -> None:
    """桌面端在系统文件管理器中定位 target：目标是文件时选中它，是文件夹时直接打开。"""
    if sys.platform == "win32":
        if target.is_file():
            if _windows_reveal_file(target):
                return
            subprocess.Popen('explorer /select,"{}"'.format(str(target)))
        else:
            subprocess.Popen('explorer "{}"'.format(str(target)))
        return
    if sys.platform == "darwin":
        subprocess.Popen(["open", "-R", str(target)] if target.is_file() else ["open", str(target)])
        return
    # Linux 等桌面环境没有统一的“定位并选中文件”接口，打开所在目录
    folder = target.parent if target.is_file() else target
    subprocess.Popen(["xdg-open", str(folder)])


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
        _reveal_on_desktop(Path(path))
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
        # Shell API / 打开文件管理器都会阻塞调用线程，放到工作线程执行，避免卡住事件循环
        await asyncio.to_thread(_reveal_on_desktop, target)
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

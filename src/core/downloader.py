"""视频下载：并发控制、任务状态、临时文件与按作者归档"""

import logging
import os
import random
import re
import shutil
import tempfile
import threading
import time
import traceback
import urllib.request
from datetime import datetime
from pathlib import Path

from api.douyin import fetch_video_detail_item
from config import (
    DOUYIN_REFERER,
    DOUYIN_USER_AGENT,
    DOWNLOAD_CHUNK_SIZE,
    DOWNLOAD_MAX_CONCURRENCY,
    DOWNLOAD_TIMEOUT,
)
from core.videos import (
    author_folder_uid,
    build_author_folder_name,
    extract_author_info,
    extract_author_uid,
    get_video_detail,
    is_complete_author_id,
)
from tools.cookies import load_cookies
from tools.storage import get_download_dir, load_history, save_history

logger = logging.getLogger(__name__)

# 下载状态
download_tasks = {}
lock = threading.Lock()
download_semaphore = threading.Semaphore(DOWNLOAD_MAX_CONCURRENCY)


def download_file(url, filepath, task_id):
    headers = {
        "User-Agent": DOUYIN_USER_AGENT,
        "Referer": DOUYIN_REFERER,
    }
    cookie_str = load_cookies()
    if cookie_str:
        headers["Cookie"] = cookie_str
    req = urllib.request.Request(url, headers=headers)
    try:
        resp = urllib.request.urlopen(req, timeout=DOWNLOAD_TIMEOUT)
    except Exception:
        req2 = urllib.request.Request(
            url, headers={"User-Agent": headers["User-Agent"], "Referer": DOUYIN_REFERER}
        )
        resp = urllib.request.urlopen(req2, timeout=DOWNLOAD_TIMEOUT)
    file_size = int(resp.headers.get("Content-Length", 0))
    downloaded = 0
    with open(filepath, "wb") as f:
        while True:
            chunk = resp.read(DOWNLOAD_CHUNK_SIZE)
            if not chunk:
                break
            f.write(chunk)
            downloaded += len(chunk)
            progress = (downloaded / file_size) * 100 if file_size > 0 else 0
            with lock:
                download_tasks[task_id]["progress"] = progress
                if file_size > 0:
                    download_tasks[task_id]["message"] = "下载中... {:.1f}% ({:.1f}MB/{:.1f}MB)".format(
                        progress, downloaded / 1024 / 1024, file_size / 1024 / 1024
                    )
                else:
                    download_tasks[task_id]["message"] = "下载中... {:.1f}MB".format(downloaded / 1024 / 1024)
    return downloaded


def _record_history(video_id, video_title, video_page_url, author_nickname, author_id, final_filepath):
    history = load_history()
    history[video_id] = {
        "title": video_title,
        "url": video_page_url or "",
        "author_nickname": author_nickname or "",
        "author_id": author_id or "",
        "local_path": str(final_filepath),
        "download_time": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "file_size": final_filepath.stat().st_size,
    }
    save_history(history)


def download_video(video_id, video_title, download_url=None, video_page_url=None,
                  author_nickname=None, author_id=None):
    task_id = "task_{}_{}".format(video_id, int(time.time()))
    with lock:
        download_tasks[task_id] = {
            "status": "queued",
            "progress": 0,
            "message": "排队中... (最多同时下载{}个)".format(DOWNLOAD_MAX_CONCURRENCY),
            "video_id": video_id,
            "video_path": None,
        }

    def _download():
        nonlocal author_nickname, author_id

        try:
            download_semaphore.acquire()

            with lock:
                download_tasks[task_id]["status"] = "downloading"
                download_tasks[task_id]["message"] = "准备下载..."

            download_dir = get_download_dir()
            logger.info("Download dir: {}".format(download_dir))
            logger.info("Dir exists: {}".format(download_dir.exists()))

            if not download_dir.exists():
                logger.error("Directory not found: {}".format(download_dir))
                with lock:
                    download_tasks[task_id].update({"status": "error", "message": "下载目录不存在"})
                return

            safe_title = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", video_title)[:100]
            if not safe_title or safe_title == "_":
                safe_title = "video"

            # 列表数据缺少抖音号时，从视频详情接口补取完整作者标识
            if not author_nickname or not is_complete_author_id(author_id):
                detail_item = fetch_video_detail_item(video_id)
                if detail_item:
                    detail_nickname, detail_id = extract_author_info(detail_item)
                    author_nickname = author_nickname or detail_nickname
                    if detail_id and not is_complete_author_id(author_id):
                        author_id = detail_id

            # 在下载目录下按作者创建文件夹：@用户名_#抖音号_#UID
            # 用 UID 判断作者是否已存在；用户名或抖音号变化时同步重命名文件夹
            author_folder = build_author_folder_name(author_nickname, author_id)
            author_uid = extract_author_uid(author_id)
            target_dir = download_dir / author_folder
            if author_uid:
                try:
                    for existing in download_dir.iterdir():
                        if not existing.is_dir() or existing.name == author_folder:
                            continue
                        if author_folder_uid(existing.name) != author_uid:
                            continue
                        if target_dir.exists():
                            logger.info(
                                "Author folder already exists, keep it: {}".format(target_dir)
                            )
                            break
                        existing.rename(target_dir)
                        logger.info(
                            "Renamed author folder: {} -> {}".format(existing.name, author_folder)
                        )
                        break
                except Exception as rename_err:
                    logger.warning("Rename author folder failed: {}".format(rename_err))
            try:
                if target_dir.is_dir():
                    logger.info("Using existing author folder: {}".format(target_dir))
                else:
                    target_dir.mkdir(parents=True, exist_ok=True)
                    logger.info("Created author folder: {}".format(target_dir))
            except Exception as mkdir_err:
                logger.warning("Create author folder failed: {}, fallback to download dir".format(mkdir_err))
                target_dir = download_dir
            logger.info("Author folder: {}".format(target_dir))

            # 文件命名规则：标题_视频ID
            final_filepath = target_dir / "{}_{}.mp4".format(safe_title, video_id)

            # 同名文件已存在时直接跳过，不重复下载
            if final_filepath.exists() and final_filepath.stat().st_size > 0:
                logger.info("File already exists, skip download: {}".format(final_filepath))
                with lock:
                    download_tasks[task_id].update({
                        "status": "completed",
                        "progress": 100,
                        "message": "文件已存在，跳过下载",
                        "video_path": str(final_filepath),
                    })
                _record_history(video_id, video_title, video_page_url, author_nickname, author_id, final_filepath)
                return

            system_temp = Path(tempfile.gettempdir())
            temp_suffix = random.randint(10000, 99999)
            temp_filepath = system_temp / "douyin_dl_{}_{}.mp4".format(video_id, temp_suffix)

            logger.info("Final path: {}".format(final_filepath))
            logger.info("Temp path (system): {}".format(temp_filepath))

            if temp_filepath.exists():
                try:
                    temp_filepath.unlink()
                except Exception:
                    pass

            url = download_url
            if not url and video_page_url:
                with lock:
                    download_tasks[task_id]["message"] = "获取视频地址..."
                url = get_video_detail(video_id)
            if not url:
                with lock:
                    download_tasks[task_id].update({"status": "error", "message": "无法获取视频下载地址"})
                return

            logger.info("Downloading: {}".format(video_title))

            try:
                downloaded = download_file(url, str(temp_filepath), task_id)
                logger.info("Downloaded to temp, size: {} bytes".format(downloaded))
            except Exception as dl_err:
                logger.error("Download to temp failed: {}".format(dl_err))
                with lock:
                    download_tasks[task_id].update({
                        "status": "error",
                        "message": "下载失败: {}".format(str(dl_err)),
                    })
                return

            if not temp_filepath.exists() or temp_filepath.stat().st_size == 0:
                logger.error("Temp file invalid or empty")
                with lock:
                    download_tasks[task_id].update({"status": "error", "message": "下载失败，文件无效或为空"})
                return

            logger.info("Temp file size: {} bytes".format(temp_filepath.stat().st_size))

            try:
                shutil.move(str(temp_filepath), str(final_filepath))
                logger.info("Moved to final location successfully")
            except Exception as move_err:
                logger.warning("Move failed: {}, trying copy...".format(move_err))
                try:
                    shutil.copy2(str(temp_filepath), str(final_filepath))
                    temp_filepath.unlink()
                    logger.info("Copied to final location successfully")
                except Exception as copy_err:
                    logger.error("Copy also failed: {}, keeping temp file".format(copy_err))
                    final_filepath = temp_filepath

            if final_filepath.exists() and final_filepath.stat().st_size > 0:
                logger.info("Final file verified, size: {} bytes".format(final_filepath.stat().st_size))
                with lock:
                    download_tasks[task_id].update({
                        "status": "completed",
                        "progress": 100,
                        "message": "下载完成！({:.1f}MB)".format(downloaded / 1024 / 1024),
                        "video_path": str(final_filepath),
                    })
                _record_history(video_id, video_title, video_page_url, author_nickname, author_id, final_filepath)
            else:
                logger.error("Final file verification failed")
                if final_filepath.exists():
                    try:
                        final_filepath.unlink()
                    except Exception:
                        pass
                with lock:
                    download_tasks[task_id].update({"status": "error", "message": "下载失败，文件验证失败"})

        except Exception as e:
            logger.error("Download exception: {}".format(traceback.format_exc()))
            with lock:
                download_tasks[task_id].update({"status": "error", "message": "下载失败: {}".format(str(e))})
        finally:
            download_semaphore.release()

    threading.Thread(target=_download, daemon=True).start()
    return task_id

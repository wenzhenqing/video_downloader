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
import urllib.parse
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
    format_publish_time,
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

# Android 端通知栏进度：android_bridge 仅在打包进 APK 时可用，桌面端导入失败自动禁用
try:
    import android_bridge
except ImportError:
    android_bridge = None

NOTIFY_MIN_INTERVAL = 0.5

# Android 系统通知按「整批任务」聚合展示总进度：
# 单个任务的进度更新只用于重算批次总进度，不再单独展示某个视频的进度；
# 批次内全部任务结束后再发一条汇总结果（全部完成 / 部分失败 / 全部失败）
_notify_state_lock = threading.Lock()
_notify_seq = 0
_notify_current_batch = None  # (batch_id, [task_id, ...])，通知栏只展示最新一批
_notify_task_batch = {}  # task_id -> batch_id
_notify_finalized = set()  # 已发送汇总结果的 batch_id
_notify_last_progress_ts = 0.0


def register_download_batch(task_ids):
    """下载接口创建完一批任务后调用：通知栏展示整批任务的总进度与最终汇总结果"""
    global _notify_seq, _notify_current_batch
    if android_bridge is None or not task_ids:
        return
    with _notify_state_lock:
        _notify_seq += 1
        batch_id = _notify_seq
        # 只保留最新批次的映射，旧批次（可能仍在后台收尾）不再影响通知栏
        _notify_task_batch.clear()
        for tid in task_ids:
            _notify_task_batch[tid] = batch_id
        _notify_current_batch = (batch_id, list(task_ids))
        _notify_finalized.discard(batch_id)
    _refresh_download_notification(force=True)


def _summarize_batch(task_ids):
    """统计批次：返回 (总数, 成功数, 失败数, 总进度百分比)"""
    with lock:
        tasks = [dict(download_tasks.get(tid, {})) for tid in task_ids]
    total = len(task_ids)
    completed = 0
    failed = 0
    progress_sum = 0.0
    for task in tasks:
        status = task.get("status")
        if status == "completed":
            completed += 1
            progress_sum += 100.0
        elif status == "error":
            failed += 1
            # 已结束（失败）的任务不再占用剩余进度，避免总进度永远到不了 100%
            progress_sum += 100.0
        else:
            try:
                progress_sum += max(0.0, min(100.0, float(task.get("progress") or 0.0)))
            except (TypeError, ValueError):
                pass
    percent = progress_sum / total if total else 0.0
    return total, completed, failed, percent


def _build_batch_result_text(total, completed, failed):
    """批次结束后的通知标题与正文：区分全部完成 / 部分失败 / 全部失败"""
    if failed == 0:
        return "全部下载完成", "共 {} 个视频，全部下载成功".format(total)
    if completed == 0:
        return "全部下载失败", "共 {} 个视频，全部下载失败".format(total)
    return (
        "部分下载失败",
        "成功 {} 个，失败 {} 个（共 {} 个）".format(completed, failed, total),
    )


def _refresh_download_notification(force=False):
    """按当前批次聚合状态刷新/结束系统通知（进度刷新带节流）"""
    global _notify_last_progress_ts
    if android_bridge is None:
        return
    with _notify_state_lock:
        current = _notify_current_batch
    if current is None:
        return
    batch_id, task_ids = current
    total, completed, failed, percent = _summarize_batch(task_ids)
    if total <= 0:
        return

    if completed + failed >= total:
        with _notify_state_lock:
            if batch_id in _notify_finalized:
                return
            _notify_finalized.add(batch_id)
        title, text = _build_batch_result_text(total, completed, failed)
        try:
            android_bridge.notify_download_finished(title, text)
        except Exception:
            pass
        return

    now = time.time()
    with _notify_state_lock:
        if not force and now - _notify_last_progress_ts < NOTIFY_MIN_INTERVAL:
            return
        _notify_last_progress_ts = now
    text = "总进度 {}%｜已完成 {}/{}".format(int(percent), completed, total)
    if failed:
        text += "｜失败 {} 个".format(failed)
    # 尚未产生有效进度时显示不定进度条，有进度后显示总进度百分比
    progress_value = round(percent, 1) if percent > 0 else -1.0
    try:
        android_bridge.notify_download_progress(text, progress_value)
    except Exception:
        pass


def _notify_progress(task_id, message=None, progress=None):
    """单个任务进度变化：折算进所在批次的总进度后刷新通知栏（批次内节流）"""
    if android_bridge is None:
        return
    with _notify_state_lock:
        batch_id = _notify_task_batch.get(task_id)
        current = _notify_current_batch
    if current is None or batch_id != current[0]:
        return
    _refresh_download_notification()


def _notify_finished(task_id, message=None, success=True):
    """单个任务结束：刷新整批总进度；批次内全部结束时发出汇总通知"""
    if android_bridge is None:
        return
    with _notify_state_lock:
        batch_id = _notify_task_batch.get(task_id)
        current = _notify_current_batch
    if current is None or batch_id != current[0]:
        return
    _refresh_download_notification(force=True)


def download_file(url, filepath, task_id, message_prefix="下载中", progress_base_pct=0.0, progress_span_pct=100.0):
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
            progress = (
                progress_base_pct + (downloaded / file_size) * progress_span_pct
                if file_size > 0
                else progress_base_pct
            )
            with lock:
                download_tasks[task_id]["progress"] = progress
                if file_size > 0:
                    download_tasks[task_id]["message"] = "{}... {:.1f}% ({:.1f}MB/{:.1f}MB)".format(
                        message_prefix,
                        (downloaded / file_size) * 100,
                        downloaded / 1024 / 1024,
                        file_size / 1024 / 1024,
                    )
                else:
                    download_tasks[task_id]["message"] = "{}... {:.1f}MB".format(
                        message_prefix, downloaded / 1024 / 1024
                    )
            # Android 端：按批次汇总总进度刷新系统通知栏（内部节流）
            _notify_progress(task_id)
    return downloaded


def _record_history(video_id, video_title, video_page_url, author_nickname, author_id, final_paths, media_type="video", publish_time=""):
    if not isinstance(final_paths, (list, tuple)):
        final_paths = [final_paths]
    paths = [Path(p) for p in final_paths]
    existing = [p for p in paths if p.exists()]
    history = load_history()
    history[video_id] = {
        "title": video_title,
        "url": video_page_url or "",
        "author_nickname": author_nickname or "",
        "author_id": author_id or "",
        "local_path": str(paths[0]),
        "local_paths": [str(p) for p in paths],
        "media_type": media_type,
        "publish_time": publish_time or "",
        "download_time": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "file_size": sum(p.stat().st_size for p in existing),
    }
    save_history(history)


def _guess_media_ext(url, default=".jpg"):
    suffix = Path(urllib.parse.urlparse(url).path).suffix.lower()
    if suffix in (".mp4", ".webp", ".jpg", ".jpeg", ".png", ".gif", ".avif", ".mov"):
        return suffix
    return default


def _normalize_publish_time(value):
    """统一发布时间格式为 YYYY-MM-DD HH:MM:SS（兼容时间戳与已格式化字符串）"""
    text = str(value or "").strip()
    if not text:
        return ""
    if re.match(r"^\d{4}-\d{2}-\d{2}", text):
        return text
    return format_publish_time(text)


def _build_media_base_name(author_nickname, safe_title, video_id, publish_date=""):
    """生成下载文件名：视频标题_#发布日期_#@用户名_#视频唯一ID（无发布日期时省略日期段）"""
    author = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", (author_nickname or "").strip())
    author = author.lstrip("@").strip(" .")[:40] or "未知用户"
    date_part = "{}_#".format(publish_date) if publish_date else ""
    return "{}_#{}{}_#{}".format(safe_title, date_part, "@" + author, video_id)


def _name_contains_video_id(name, video_id):
    """判断文件/文件夹名是否包含独立的视频唯一ID标记"""
    pattern = r"(?:^|[^0-9]){}(?:$|[^0-9])".format(re.escape(str(video_id)))
    return re.search(pattern, name) is not None


def _find_existing_download(video_id, target_dir, min_count=1):
    """通过视频唯一ID查找已下载资源：优先查历史记录，再扫描作者目录中的文件/文件夹"""
    history_entry = load_history().get(video_id)
    if isinstance(history_entry, dict):
        raw_paths = history_entry.get("local_paths")
        if not raw_paths:
            raw_paths = [history_entry.get("local_path", "")]
        existing_paths = []
        for raw in raw_paths or []:
            if not raw:
                continue
            try:
                p = Path(raw)
                if p.is_file() and p.stat().st_size > 0:
                    existing_paths.append(p)
            except OSError:
                continue
        if len(existing_paths) >= min_count:
            return existing_paths

    if not target_dir or not target_dir.is_dir():
        return []

    direct_files = []
    folder_files = []
    try:
        entries = sorted(target_dir.iterdir(), key=lambda p: p.name)
    except OSError:
        return []
    for entry in entries:
        if not _name_contains_video_id(entry.name, video_id):
            continue
        try:
            if entry.is_file():
                if entry.stat().st_size > 0:
                    direct_files.append(entry)
            elif entry.is_dir():
                nested = sorted(
                    (p for p in entry.rglob("*") if p.is_file() and p.stat().st_size > 0),
                    key=lambda p: p.name,
                )
                if len(nested) >= min_count:
                    folder_files.extend(nested)
        except OSError:
            continue
    if len(folder_files) >= min_count:
        return folder_files
    if len(direct_files) >= min_count:
        return direct_files
    return []


def download_video(video_id, video_title, download_url=None, video_page_url=None,
                  author_nickname=None, author_id=None, images=None, media_type=None,
                  publish_time=None):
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
        nonlocal author_nickname, author_id, publish_time

        try:
            download_semaphore.acquire()

            with lock:
                download_tasks[task_id]["status"] = "downloading"
                download_tasks[task_id]["message"] = "准备下载..."
            _notify_progress(task_id)

            download_dir = get_download_dir()
            logger.info("Download dir: {}".format(download_dir))
            logger.info("Dir exists: {}".format(download_dir.exists()))

            if not download_dir.exists():
                logger.error("Directory not found: {}".format(download_dir))
                with lock:
                    download_tasks[task_id].update({"status": "error", "message": "下载目录不存在"})
                _notify_finished(task_id, "下载目录不存在", False)
                return

            publish_time = _normalize_publish_time(publish_time)
            safe_title = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", video_title)[:60]
            if not safe_title or safe_title == "_":
                safe_title = "video"

            # 列表数据缺少抖音号或发布时间时，从视频详情接口补取完整作者标识与发布时间
            if not author_nickname or not is_complete_author_id(author_id) or not publish_time:
                detail_item = fetch_video_detail_item(video_id)
                if detail_item:
                    detail_nickname, detail_id = extract_author_info(detail_item)
                    author_nickname = author_nickname or detail_nickname
                    if detail_id and not is_complete_author_id(author_id):
                        author_id = detail_id
                    if not publish_time:
                        publish_time = format_publish_time(detail_item.get("create_time"))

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
            publish_date = publish_time[:10] if publish_time else ""
            base_name = _build_media_base_name(author_nickname, safe_title, video_id, publish_date)

            if images:
                # 图文 / 图集 / 实况动图：逐张下载，实况动图下载其视频流
                targets = []
                for img in images:
                    if not isinstance(img, dict):
                        continue
                    live_url = (img.get("video_url") or "").strip() if img.get("is_live") or img.get("video_url") else ""
                    image_url = (img.get("download_url") or img.get("url") or "").strip()
                    item_url = live_url or image_url
                    if not item_url:
                        continue
                    is_live = bool(live_url)
                    suffix = _guess_media_ext(item_url, ".mp4" if is_live else ".jpg")
                    targets.append((item_url, suffix, is_live))
                if not targets:
                    with lock:
                        download_tasks[task_id].update({"status": "error", "message": "无法获取图片下载地址"})
                    _notify_finished(task_id, "无法获取图片下载地址", False)
                    return

                total_files = len(targets)
                # 通过视频唯一ID判断是否已经下载，已下载则直接跳过
                existing_paths = _find_existing_download(video_id, target_dir, min_count=total_files)
                if existing_paths:
                    logger.info("Media already downloaded by video ID, skip: {}".format(video_id))
                    with lock:
                        download_tasks[task_id].update({
                            "status": "completed",
                            "progress": 100,
                            "message": "已下载，跳过当前作品",
                            "video_path": str(existing_paths[0]),
                        })
                    _notify_finished(task_id, "已下载，跳过当前作品", True)
                    _record_history(
                        video_id, video_title, video_page_url, author_nickname, author_id,
                        existing_paths, "images", publish_time,
                    )
                    return

                media_dir = target_dir
                if total_files > 1:
                    # 多图作品：在作者目录下创建作品文件夹，再统一放入其中
                    media_dir = target_dir / base_name
                    try:
                        media_dir.mkdir(parents=True, exist_ok=True)
                    except Exception as mkdir_err:
                        logger.warning(
                            "Create media folder failed: {}, fallback to author dir".format(mkdir_err)
                        )
                        media_dir = target_dir
                final_paths = []
                for idx, (_, suffix, _) in enumerate(targets):
                    if total_files > 1:
                        name = "{}_{:02d}{}".format(base_name, idx + 1, suffix)
                        final_paths.append(media_dir / name)
                    else:
                        final_paths.append(media_dir / "{}{}".format(base_name, suffix))

                total_downloaded = 0
                system_temp = Path(tempfile.gettempdir())
                for idx, (item_url, suffix, is_live) in enumerate(targets):
                    final_filepath = final_paths[idx]
                    if final_filepath.exists() and final_filepath.stat().st_size > 0:
                        total_downloaded += final_filepath.stat().st_size
                        continue

                    temp_suffix = random.randint(10000, 99999)
                    temp_filepath = system_temp / "douyin_dl_{}_{}_{}{}".format(
                        video_id, idx, temp_suffix, suffix
                    )
                    if temp_filepath.exists():
                        try:
                            temp_filepath.unlink()
                        except Exception:
                            pass

                    label = "下载动图" if is_live else "下载图片"
                    if total_files > 1:
                        label = "{} {}/{}".format(label, idx + 1, total_files)
                    with lock:
                        download_tasks[task_id]["message"] = label + "..."
                    try:
                        downloaded = download_file(
                            item_url,
                            str(temp_filepath),
                            task_id,
                            message_prefix=label,
                            progress_base_pct=(idx / total_files) * 100.0,
                            progress_span_pct=100.0 / total_files,
                        )
                    except Exception as dl_err:
                        logger.error("Download image failed: {}".format(dl_err))
                        with lock:
                            download_tasks[task_id].update({
                                "status": "error",
                                "message": "下载失败: {}".format(str(dl_err)),
                            })
                        _notify_finished(task_id, "下载失败: {}".format(str(dl_err)), False)
                        return

                    if not temp_filepath.exists() or temp_filepath.stat().st_size == 0:
                        with lock:
                            download_tasks[task_id].update({"status": "error", "message": "下载失败，文件无效或为空"})
                        _notify_finished(task_id, "下载失败，文件无效或为空", False)
                        return
                    try:
                        shutil.move(str(temp_filepath), str(final_filepath))
                    except Exception as move_err:
                        logger.warning("Move failed: {}, trying copy...".format(move_err))
                        try:
                            shutil.copy2(str(temp_filepath), str(final_filepath))
                            temp_filepath.unlink()
                        except Exception:
                            final_filepath = temp_filepath
                    final_paths[idx] = final_filepath
                    total_downloaded += downloaded

                with lock:
                    download_tasks[task_id].update({
                        "status": "completed",
                        "progress": 100,
                        "message": "下载完成！(共 {} 个文件, {:.1f}MB)".format(
                            total_files, total_downloaded / 1024 / 1024
                        ),
                        "video_path": str(final_paths[0]),
                    })
                _notify_finished(
                    task_id,
                    "下载完成！(共 {} 个文件, {:.1f}MB)".format(
                        total_files, total_downloaded / 1024 / 1024
                    ),
                    True,
                )
                _record_history(
                    video_id, video_title, video_page_url, author_nickname, author_id,
                    final_paths, "images", publish_time,
                )
                return

            # 通过视频唯一ID判断是否已经下载，已下载则直接跳过（不再依赖旧文件名判断）
            existing_paths = _find_existing_download(video_id, target_dir)
            if existing_paths:
                logger.info("Video already downloaded by video ID, skip: {}".format(video_id))
                with lock:
                    download_tasks[task_id].update({
                        "status": "completed",
                        "progress": 100,
                        "message": "已下载，跳过当前作品",
                        "video_path": str(existing_paths[0]),
                    })
                _notify_finished(task_id, "已下载，跳过当前作品", True)
                _record_history(
                    video_id, video_title, video_page_url, author_nickname, author_id,
                    existing_paths, media_type or "video", publish_time,
                )
                return

            # 文件命名规则：@用户名_#视频标题_#视频唯一ID
            final_filepath = target_dir / "{}.mp4".format(base_name)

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
                _notify_progress(task_id)
                url = get_video_detail(video_id)
            if not url:
                with lock:
                    download_tasks[task_id].update({"status": "error", "message": "无法获取视频下载地址"})
                _notify_finished(task_id, "无法获取视频下载地址", False)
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
                _notify_finished(task_id, "下载失败: {}".format(str(dl_err)), False)
                return

            if not temp_filepath.exists() or temp_filepath.stat().st_size == 0:
                logger.error("Temp file invalid or empty")
                with lock:
                    download_tasks[task_id].update({"status": "error", "message": "下载失败，文件无效或为空"})
                _notify_finished(task_id, "下载失败，文件无效或为空", False)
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
                done_msg = "下载完成！({:.1f}MB)".format(downloaded / 1024 / 1024)
                with lock:
                    download_tasks[task_id].update({
                        "status": "completed",
                        "progress": 100,
                        "message": done_msg,
                        "video_path": str(final_filepath),
                    })
                _notify_finished(task_id, done_msg, True)
                _record_history(video_id, video_title, video_page_url, author_nickname, author_id, final_filepath, media_type or "video", publish_time)
            else:
                logger.error("Final file verification failed")
                if final_filepath.exists():
                    try:
                        final_filepath.unlink()
                    except Exception:
                        pass
                with lock:
                    download_tasks[task_id].update({"status": "error", "message": "下载失败，文件验证失败"})
                _notify_finished(task_id, "下载失败，文件验证失败", False)

        except Exception as e:
            logger.error("Download exception: {}".format(traceback.format_exc()))
            with lock:
                download_tasks[task_id].update({"status": "error", "message": "下载失败: {}".format(str(e))})
            _notify_finished(task_id, "下载失败: {}".format(str(e)), False)
        finally:
            download_semaphore.release()

    threading.Thread(target=_download, daemon=True).start()
    return task_id

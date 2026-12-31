"""视频链接下载（HLS / M3U8）：解析播放列表、并发下载分片、AES-128 解密，并用 ffmpeg 合并为 MP4"""

import logging
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field
from pathlib import Path

from config import (
    BASE_DIR,
    M3U8_MAX_CONCURRENT_TASKS,
    M3U8_MAX_RETRIES,
    M3U8_REQUEST_TIMEOUT,
    M3U8_SEGMENT_CONCURRENCY,
    RESOURCE_DIR,
)
from tools.storage import get_download_dir, load_history, save_history

# 链接下载（M3U8）保存的独立子目录名（位于下载目录下）
URL_DOWNLOAD_SUBDIR = "链接下载"

logger = logging.getLogger(__name__)

DEFAULT_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
)

# 常见“无意义”的播放列表文件名，遇到时改用时间戳命名
_GENERIC_NAMES = {
    "index",
    "playlist",
    "master",
    "chunklist",
    "chunklist_w",
    "out",
    "video",
    "media",
    "stream",
    "main",
    "m",
    "hls",
    "prog_index",
    "manifest",
}

_ILLEGAL_FILENAME_RE = re.compile(r'[<>:"/\\|?*\x00-\x1f]')

_ffmpeg_path = None
_ffmpeg_checked = False
_ffmpeg_lock = threading.Lock()

# 同时进行的 M3U8 任务数限制
_task_semaphore = threading.Semaphore(max(1, M3U8_MAX_CONCURRENT_TASKS))

# 任务表：task_id -> dict
url_tasks = {}
url_tasks_lock = threading.Lock()

# 分片解密用密钥缓存：key_url -> bytes
_key_cache = {}
_key_cache_lock = threading.Lock()


class M3u8Error(Exception):
    """面向用户的 M3U8 下载错误"""


@dataclass
class KeyInfo:
    method: str
    uri: str = ""
    iv: bytes = None


@dataclass
class Segment:
    url: str
    sequence: int
    duration: float = 0.0
    byte_range: tuple = None  # (offset, length)
    key: KeyInfo = None
    map_url: str = ""


@dataclass
class MediaPlaylist:
    url: str
    segments: list = field(default_factory=list)
    duration: float = 0.0
    encrypted: bool = False
    encryption: str = ""
    ended: bool = True
    resolution: str = ""
    title: str = ""
    map_url: str = ""


def find_ffmpeg():
    """定位可用的 ffmpeg：环境变量 / 程序内置目录 / 系统 PATH / imageio-ffmpeg 内置二进制"""
    global _ffmpeg_path, _ffmpeg_checked
    if _ffmpeg_checked:
        return _ffmpeg_path
    with _ffmpeg_lock:
        if _ffmpeg_checked:
            return _ffmpeg_path
        candidates = []
        env_path = os.getenv("FFMPEG_PATH", "").strip()
        if env_path:
            candidates.append(env_path)
        for base in (RESOURCE_DIR, BASE_DIR):
            candidates.append(str(base / "ffmpeg" / "ffmpeg.exe"))
            candidates.append(str(base / "ffmpeg" / "ffmpeg"))
            candidates.append(str(base / "ffmpeg.exe"))
        for name in ("ffmpeg", "ffmpeg.exe"):
            found = shutil.which(name)
            if found:
                candidates.append(found)
        try:
            import imageio_ffmpeg

            candidates.append(imageio_ffmpeg.get_ffmpeg_exe())
        except Exception:
            pass
        for candidate in candidates:
            if candidate and os.path.isfile(candidate):
                _ffmpeg_path = candidate
                break
        _ffmpeg_checked = True
        return _ffmpeg_path


def _build_headers(referer="", cookie="", extra=None):
    headers = {
        "User-Agent": DEFAULT_USER_AGENT,
        "Accept": "*/*",
        "Accept-Encoding": "identity",
    }
    if referer:
        headers["Referer"] = referer
    if cookie:
        headers["Cookie"] = cookie
    if extra:
        for key, value in extra.items():
            if value:
                headers[key] = value
    return headers


def _decode_text(data, content_type=""):
    charset = ""
    match = re.search(r"charset=([\w-]+)", content_type or "", re.I)
    if match:
        charset = match.group(1)
    if not charset:
        match = re.search(rb'encoding=["\']([\w-]+)["\']', data[:200])
        if match:
            charset = match.group(1).decode("ascii", "ignore")
    for encoding in filter(None, [charset, "utf-8"]):
        try:
            return data.decode(encoding)
        except (UnicodeDecodeError, LookupError):
            continue
    return data.decode("utf-8", "ignore")


def _http_get(url, headers, timeout=None, byte_range=None):
    """单次 HTTP GET，返回 (body_bytes, response_headers, final_url)"""
    request_headers = dict(headers)
    if byte_range:
        offset, length = byte_range
        request_headers["Range"] = "bytes={}-{}".format(offset, offset + length - 1)
    req = urllib.request.Request(url, headers=request_headers)
    with urllib.request.urlopen(req, timeout=timeout or M3U8_REQUEST_TIMEOUT) as resp:
        status = getattr(resp, "status", 200)
        if status and status >= 400:
            raise M3u8Error("HTTP {}".format(status))
        body = resp.read()
        resp_headers = {k.lower(): v for k, v in resp.headers.items()}
        return body, resp_headers, resp.geturl() or url


def _http_get_with_retry(url, headers, timeout=None, byte_range=None, retries=None):
    attempts = retries or M3U8_MAX_RETRIES
    last_error = None
    for attempt in range(1, attempts + 1):
        try:
            return _http_get(url, headers, timeout=timeout, byte_range=byte_range)
        except urllib.error.HTTPError as e:
            last_error = "HTTP {}".format(e.code)
            # 4xx（除 408/429）重试无意义
            if 400 <= e.code < 500 and e.code not in (408, 429):
                break
        except Exception as e:  # URLError / 超时 / 连接重置等
            last_error = str(getattr(e, "reason", None) or e)
        if attempt < attempts:
            time.sleep(0.4 * attempt)
    raise M3u8Error("请求失败（{}）".format(last_error or "未知错误"))


def _parse_attributes(text):
    """解析 #EXT-X-KEY / #EXT-X-MAP / #EXT-X-STREAM-INF 的 KEY=VALUE,KEY="VALUE" 属性"""
    attrs = {}
    for match in re.finditer(r'([A-Z0-9-]+)=("[^"]*"|[^,]*)', text or ""):
        key = match.group(1).strip()
        value = match.group(2).strip().strip('"')
        attrs[key] = value
    return attrs


def _parse_byterange(value, previous_end):
    """解析 EXT-X-BYTERANGE: length[@offset]，返回 (offset, length)"""
    value = (value or "").strip()
    if "@" in value:
        length_str, offset_str = value.split("@", 1)
        length = int(length_str)
        offset = int(offset_str)
    else:
        length = int(value)
        offset = previous_end
    return offset, length


def _parse_iv(value):
    if not value:
        return None
    hex_str = value.strip()
    if hex_str.lower().startswith("0x"):
        hex_str = hex_str[2:]
    try:
        raw = bytes.fromhex(hex_str)
    except ValueError:
        return None
    if len(raw) < 16:
        raw = raw.rjust(16, b"\x00")
    return raw[-16:]


def _strip_ext(name):
    return re.sub(r"\.(m3u8|m3u|mp4|ts)$", "", name, flags=re.I)


def _looks_generic(name):
    lowered = (name or "").strip().lower()
    if not lowered or len(lowered) < 2:
        return True
    if lowered in _GENERIC_NAMES:
        return True
    if lowered.isdigit():
        return True
    # 纯十六进制 / 长随机串（如 CDN 路径中的 hash 文件名）
    if re.fullmatch(r"[0-9a-f]{8,}", lowered):
        return True
    return False


def _guess_title(url, content_disposition, response_url=""):
    candidate = ""
    cd = content_disposition or ""
    if cd:
        match = re.search(r"filename\*\s*=\s*(?:UTF-8'')?([^;]+)", cd, re.I)
        if match:
            candidate = urllib.parse.unquote(match.group(1).strip().strip('"'))
        if not candidate:
            match = re.search(r'filename\s*=\s*"?([^";]+)"?', cd, re.I)
            if match:
                candidate = urllib.parse.unquote(match.group(1).strip())
    candidate = _strip_ext(candidate).strip()

    path = urllib.parse.urlparse(response_url or url).path
    parts = [p for p in urllib.parse.unquote(path).split("/") if p]
    if not candidate and parts:
        candidate = _strip_ext(parts[-1]).strip()

    if _looks_generic(candidate):
        candidate = ""
        # 从文件名上一级目录开始往前找有意义的目录名
        for part in reversed(parts[:-1]):
            name = _strip_ext(part).strip()
            if not _looks_generic(name) and len(name) <= 80:
                candidate = name
                break
    if _looks_generic(candidate):
        candidate = "M3U8视频_{}".format(time.strftime("%Y%m%d_%H%M%S"))
    return candidate


def _parse_master_variants(text, base_url):
    """解析主播放列表，返回 [(bandwidth, height, url, resolution)]"""
    variants = []
    lines = [line.strip() for line in text.splitlines()]
    pending = None
    for line in lines:
        if line.startswith("#EXT-X-STREAM-INF:"):
            pending = _parse_attributes(line.split(":", 1)[1])
            continue
        if not line or line.startswith("#"):
            continue
        if pending is not None:
            bandwidth = 0
            try:
                bandwidth = int(pending.get("BANDWIDTH", "0") or 0)
            except ValueError:
                bandwidth = 0
            resolution = pending.get("RESOLUTION", "")
            height = 0
            if "x" in resolution.lower():
                try:
                    height = int(resolution.lower().split("x")[1])
                except ValueError:
                    height = 0
            variants.append((bandwidth, height, urllib.parse.urljoin(base_url, line), resolution))
            pending = None
    return variants


def _parse_media_playlist(text, base_url):
    """解析媒体播放列表，返回 MediaPlaylist"""
    playlist = MediaPlaylist(url=base_url)
    lines = [line.strip() for line in text.splitlines()]
    media_sequence = 0
    current_key = None
    current_map = ""
    pending_duration = 0.0
    pending_range = None
    previous_range_end = 0
    ended = False
    encryption_methods = []

    for line in lines:
        if not line:
            continue
        if line.startswith("#"):
            tag, _, value = line.partition(":")
            if tag == "#EXT-X-MEDIA-SEQUENCE":
                try:
                    media_sequence = int(value.strip())
                except ValueError:
                    media_sequence = 0
            elif tag == "#EXT-X-KEY":
                attrs = _parse_attributes(value)
                method = (attrs.get("METHOD") or "NONE").upper()
                if method == "NONE":
                    current_key = None
                else:
                    uri = attrs.get("URI", "")
                    if method != "AES-128":
                        current_key = KeyInfo(method=method, uri=uri)
                    elif not uri:
                        raise M3u8Error("播放列表的加密信息缺少密钥地址（URI）")
                    else:
                        current_key = KeyInfo(
                            method=method,
                            uri=urllib.parse.urljoin(base_url, uri),
                            iv=_parse_iv(attrs.get("IV", "")),
                        )
                    if method not in encryption_methods:
                        encryption_methods.append(method)
            elif tag == "#EXT-X-MAP":
                attrs = _parse_attributes(value)
                uri = attrs.get("URI", "")
                if uri:
                    current_map = urllib.parse.urljoin(base_url, uri)
            elif tag == "#EXT-X-BYTERANGE":
                try:
                    pending_range = _parse_byterange(value, previous_range_end)
                except ValueError:
                    pending_range = None
            elif tag == "#EXTINF":
                try:
                    pending_duration = float(value.split(",")[0].strip())
                except (ValueError, IndexError):
                    pending_duration = 0.0
            elif tag == "#EXT-X-ENDLIST":
                ended = True
            continue

        sequence = media_sequence + len(playlist.segments)
        segment = Segment(
            url=urllib.parse.urljoin(base_url, line),
            sequence=sequence,
            duration=pending_duration,
            byte_range=pending_range,
            key=current_key,
            map_url=current_map,
        )
        playlist.segments.append(segment)
        playlist.duration += pending_duration
        if pending_range:
            previous_range_end = pending_range[0] + pending_range[1]
        pending_duration = 0.0
        pending_range = None

    playlist.ended = ended
    playlist.encryption = encryption_methods[0] if encryption_methods else ""
    playlist.encrypted = bool(encryption_methods)
    playlist.map_url = current_map
    if not playlist.segments:
        raise M3u8Error("播放列表中没有可下载的视频分片")
    return playlist


def load_playlist(url, referer="", cookie="", depth=0, preferred_title=""):
    """拉取并解析 M3U8（自动展开主播放列表），返回 MediaPlaylist"""
    url = (url or "").strip()
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise M3u8Error("请输入以 http:// 或 https:// 开头的 M3U8 链接")

    headers = _build_headers(referer=referer, cookie=cookie)
    body, resp_headers, final_url = _http_get_with_retry(url, headers)
    text = _decode_text(body, resp_headers.get("content-type", ""))

    stripped = text.lstrip("\ufeff \t\r\n")
    if not stripped.startswith("#EXTM3U"):
        content_type = resp_headers.get("content-type", "")
        if "html" in content_type.lower() or stripped.lower().startswith(("<!doctype", "<html")):
            raise M3u8Error("该链接返回的是网页而不是 M3U8 播放列表，请粘贴以 .m3u8 结尾的直链")
        raise M3u8Error("该链接不是有效的 M3U8 播放列表（缺少 #EXTM3U 标记）")

    title = _guess_title(url, resp_headers.get("content-disposition", ""), final_url)

    if "#EXT-X-STREAM-INF" in text:
        if depth >= 3:
            raise M3u8Error("播放列表嵌套层级过深，无法解析")
        variants = _parse_master_variants(stripped, final_url)
        if not variants:
            raise M3u8Error("主播放列表中没有找到可用的清晰度")
        # 优先最高分辨率，其次最高码率
        variants.sort(key=lambda item: (item[1], item[0]), reverse=True)
        _bandwidth, _height, variant_url, resolution = variants[0]
        variant_title = preferred_title
        if not variant_title and not title.startswith("M3U8视频_"):
            variant_title = title
        playlist = load_playlist(
            variant_url,
            referer=referer,
            cookie=cookie,
            depth=depth + 1,
            preferred_title=variant_title,
        )
        if resolution and not playlist.resolution:
            playlist.resolution = resolution
        return playlist

    playlist = _parse_media_playlist(stripped, final_url)
    playlist.title = preferred_title or title
    playlist.url = final_url
    return playlist


def probe_url(url, referer="", cookie=""):
    """解析链接并返回元信息（不下载）"""
    playlist = load_playlist(url, referer=referer, cookie=cookie)
    return {
        "title": playlist.title,
        "duration": playlist.duration,
        "segment_count": len(playlist.segments),
        "encrypted": playlist.encrypted,
        "encryption": playlist.encryption,
        "resolution": playlist.resolution,
        "is_live": not playlist.ended,
        "ffmpeg_ready": bool(find_ffmpeg()),
    }


def _fetch_key(key_url, headers):
    with _key_cache_lock:
        cached = _key_cache.get(key_url)
    if cached:
        return cached
    body, _resp_headers, _final = _http_get_with_retry(key_url, headers)
    if len(body) != 16:
        raise M3u8Error("AES-128 密钥长度异常（{} 字节）".format(len(body)))
    with _key_cache_lock:
        _key_cache[key_url] = body
    return body


def _decrypt_aes128(data, key, iv):
    from cryptography.hazmat.primitives import padding
    from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

    if len(data) % 16 != 0:
        # 个别站点分片末尾可能有填充残留，截断到 16 字节对齐再解
        data = data[: len(data) - (len(data) % 16)]
    decryptor = Cipher(algorithms.AES(key), modes.CBC(iv)).decryptor()
    decrypted = decryptor.update(data) + decryptor.finalize()
    unpadder = padding.PKCS7(128).unpadder()
    try:
        return unpadder.update(decrypted) + unpadder.finalize()
    except ValueError:
        return decrypted


def _download_segment(index, segment, seg_dir, headers, referer, cookie):
    """下载单个分片（含重试与解密），返回写入的字节数"""
    if segment.key and segment.key.method not in ("AES-128",):
        raise M3u8Error("暂不支持的加密方式：{}".format(segment.key.method))
    request_headers = dict(headers)
    if segment.key and segment.key.method == "AES-128":
        # 密钥与分片同源时也要带上 Cookie
        key_headers = _build_headers(referer=referer, cookie=cookie)
        key = _fetch_key(segment.key.uri, key_headers)
        iv = segment.key.iv or segment.sequence.to_bytes(16, "big")
    else:
        key = None
        iv = None

    last_error = None
    data = None
    for attempt in range(1, M3U8_MAX_RETRIES + 1):
        try:
            data, _resp_headers, _final = _http_get(
                segment.url, request_headers, byte_range=segment.byte_range
            )
            if not data:
                raise M3u8Error("分片内容为空")
            break
        except Exception as e:
            last_error = str(getattr(e, "reason", None) or e)
            data = None
            if attempt < M3U8_MAX_RETRIES:
                time.sleep(0.4 * attempt)
    if data is None:
        raise M3u8Error("第 {} 个分片下载失败（{}）".format(index + 1, last_error or "未知错误"))

    if key is not None:
        data = _decrypt_aes128(data, key, iv)

    (Path(seg_dir) / "{:06d}.seg".format(index)).write_bytes(data)
    return len(data)


def _run_ffmpeg(ffmpeg, src, dst, duration, on_progress):
    """调用 ffmpeg 把分片合集转为 MP4；先尝试无损封装，失败时逐级降级转码"""

    def build_args(mode):
        args = [
            ffmpeg,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-nostdin",
            "-i",
            str(src),
            "-map",
            "0:v?",
            "-map",
            "0:a?",
            "-sn",
            "-dn",
        ]
        if mode == "copy":
            args += ["-c", "copy"]
        elif mode == "copy_audio":
            args += ["-c:v", "copy", "-c:a", "aac", "-b:a", "192k"]
        else:
            args += [
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "21",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
            ]
        args += ["-movflags", "+faststart", "-progress", "pipe:1", "-nostats", str(dst)]
        return args

    creation_flags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if os.name == "nt" else 0
    errors = []
    for mode in ("copy", "copy_audio", "transcode"):
        try:
            if os.path.exists(dst):
                os.remove(dst)
        except OSError:
            pass
        args = build_args(mode)
        logger.info("ffmpeg merge (%s): %s", mode, " ".join(args))
        proc = subprocess.Popen(
            args,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL,
            text=True,
            encoding="utf-8",
            errors="replace",
            creationflags=creation_flags,
        )
        tail = []
        try:
            for raw_line in proc.stdout:
                line = raw_line.strip()
                if not line:
                    continue
                if line.startswith("out_time_us=") or line.startswith("out_time_ms="):
                    try:
                        out_us = int(line.split("=", 1)[1])
                    except ValueError:
                        continue
                    if duration and duration > 0 and out_us > 0:
                        percent = min(99.0, out_us / 1_000_000.0 / duration * 100.0)
                        on_progress(percent)
                elif "=" not in line:
                    tail.append(line)
                    if len(tail) > 12:
                        tail.pop(0)
            proc.wait()
        finally:
            if proc.poll() is None:
                proc.kill()
        if proc.returncode == 0 and os.path.exists(dst) and os.path.getsize(dst) > 0:
            return
        errors.append("[{}] {}".format(mode, " | ".join(tail[-3:]) or "ffmpeg 返回码 {}".format(proc.returncode)))
        logger.warning("ffmpeg merge failed (%s): %s", mode, tail[-3:])

    raise M3u8Error("ffmpeg 合并转码失败：{}".format(errors[-1] if errors else "未知错误"))


def _sanitize_filename(name):
    name = (name or "").strip()
    name = re.sub(r"\.mp4$", "", name, flags=re.I)
    name = _ILLEGAL_FILENAME_RE.sub("_", name)
    name = re.sub(r"\s+", " ", name).strip(" .")
    if not name:
        name = "M3U8视频_{}".format(time.strftime("%Y%m%d_%H%M%S"))
    return name[:120]


def _unique_path(directory, base_name):
    directory = Path(directory)
    candidate = directory / "{}.mp4".format(base_name)
    counter = 1
    while candidate.exists():
        candidate = directory / "{} ({}).mp4".format(base_name, counter)
        counter += 1
    return candidate


def _record_history(task_id, url, title, final_path, resolution):
    try:
        history = load_history()
        history["m3u8_{}".format(task_id)] = {
            "title": title,
            "url": url,
            "author_nickname": "",
            "author_id": "",
            "local_path": str(final_path),
            "local_paths": [str(final_path)],
            "media_type": "video",
            "publish_time": "",
            "download_time": time.strftime("%Y-%m-%d %H:%M:%S"),
            "file_size": final_path.stat().st_size,
            "source": "m3u8",
            "resolution": resolution or "",
        }
        save_history(history)
    except Exception:
        logger.exception("Failed to record m3u8 download history")


def _update_task(task_id, **fields):
    with url_tasks_lock:
        task = url_tasks.get(task_id)
        if task is None:
            return None
        task.update(fields)
        return dict(task)


def get_task(task_id):
    with url_tasks_lock:
        task = url_tasks.get(task_id)
        return dict(task) if task else None


def _prune_tasks():
    with url_tasks_lock:
        finished = [t for t in url_tasks.values() if t.get("finished_at")]
        if len(finished) <= 40:
            return
        finished.sort(key=lambda t: t.get("finished_at", 0))
        for task in finished[: len(finished) - 40]:
            url_tasks.pop(task["task_id"], None)


def _run_task(task_id, url, filename, referer, cookie):
    tmpdir = None
    try:
        with _task_semaphore:
            ffmpeg = find_ffmpeg()
            if not ffmpeg:
                raise M3u8Error(
                    "未找到 ffmpeg，无法合并转码为 MP4。请重新安装完整程序，或将 ffmpeg.exe 放到程序的 ffmpeg 目录"
                )

            _update_task(task_id, status="parsing", progress=1, message="正在解析播放列表...")
            try:
                playlist = load_playlist(url, referer=referer, cookie=cookie)
            except M3u8Error:
                raise
            except Exception as e:
                raise M3u8Error("解析播放列表失败：{}".format(e))

            for segment in playlist.segments:
                if segment.key and segment.key.method not in ("AES-128",):
                    raise M3u8Error("暂不支持的加密方式：{}".format(segment.key.method))

            display_title = _sanitize_filename(filename or playlist.title)
            total = len(playlist.segments)
            _update_task(
                task_id,
                title=display_title,
                duration=playlist.duration,
                resolution=playlist.resolution,
                segment_count=total,
                status="downloading",
                progress=2,
                message="发现 {} 个分片，开始下载...".format(total),
            )

            tmpdir = Path(tempfile.mkdtemp(prefix="douyin_m3u8_"))
            seg_dir = tmpdir / "segments"
            seg_dir.mkdir(parents=True, exist_ok=True)

            headers = _build_headers(referer=referer, cookie=cookie)

            # fMP4 格式的初始化分片（EXT-X-MAP）
            map_files = []
            seen_maps = []
            for segment in playlist.segments:
                if segment.map_url and segment.map_url not in seen_maps:
                    seen_maps.append(segment.map_url)
            for index, map_url in enumerate(seen_maps):
                map_body, _h, _u = _http_get_with_retry(map_url, headers)
                map_file = tmpdir / "init_{}.mp4".format(index)
                map_file.write_bytes(map_body)
                map_files.append(map_file)

            done = 0
            downloaded_bytes = 0
            counter_lock = threading.Lock()

            def on_segment_done(size):
                nonlocal done, downloaded_bytes
                with counter_lock:
                    done += 1
                    downloaded_bytes += size
                    progress = 2 + (done / total) * 88.0
                    message = "下载分片 {}/{} · {:.1f}MB".format(
                        done, total, downloaded_bytes / 1024 / 1024
                    )
                fields = {"progress": progress, "message": message, "done_segments": done}
                if done >= total:
                    fields.update(status="merging", progress=91, message="分片下载完成，正在合并...")
                _update_task(task_id, **fields)

            workers = max(1, min(M3U8_SEGMENT_CONCURRENCY, total))
            with ThreadPoolExecutor(max_workers=workers) as pool:
                futures = {
                    pool.submit(
                        _download_segment, index, segment, seg_dir, headers, referer, cookie
                    ): index
                    for index, segment in enumerate(playlist.segments)
                }
                try:
                    for future in as_completed(futures):
                        on_segment_done(future.result())
                except Exception:
                    for pending in futures:
                        pending.cancel()
                    raise

            _update_task(task_id, status="merging", progress=91, message="正在合并分片...")
            is_fmp4 = bool(map_files) or (playlist.segments[0].url.split("?")[0].lower().endswith(".m4s"))
            concat_file = tmpdir / ("concat.mp4" if is_fmp4 else "concat.ts")
            with open(concat_file, "wb") as dst:
                for map_file in map_files:
                    with open(map_file, "rb") as src:
                        shutil.copyfileobj(src, dst, 1024 * 1024)
                for index in range(total):
                    seg_file = seg_dir / "{:06d}.seg".format(index)
                    with open(seg_file, "rb") as src:
                        shutil.copyfileobj(src, dst, 1024 * 1024)
                    try:
                        seg_file.unlink()
                    except OSError:
                        pass

            output_file = tmpdir / "output.mp4"
            last_reported = [-1]

            def on_ffmpeg_progress(percent):
                overall = 92 + percent * 0.07
                rounded = int(percent)
                if rounded == last_reported[0]:
                    return
                last_reported[0] = rounded
                _update_task(
                    task_id,
                    status="merging",
                    progress=overall,
                    message="正在转为 MP4... {}%".format(rounded),
                )

            _run_ffmpeg(ffmpeg, concat_file, output_file, playlist.duration, on_ffmpeg_progress)

            if not output_file.exists() or output_file.stat().st_size == 0:
                raise M3u8Error("ffmpeg 未生成有效的 MP4 文件")

            # 链接下载的视频统一放到下载目录下的独立文件夹中，与抖音作品分开
            final_dir = get_download_dir() / URL_DOWNLOAD_SUBDIR
            final_dir.mkdir(parents=True, exist_ok=True)
            base_name = display_title
            final_path = _unique_path(final_dir, base_name)
            shutil.move(str(output_file), str(final_path))

            file_size = final_path.stat().st_size
            _record_history(task_id, url, display_title, final_path, playlist.resolution)
            _update_task(
                task_id,
                status="completed",
                progress=100,
                message="下载完成 · {:.1f}MB".format(file_size / 1024 / 1024),
                file_path=str(final_path),
                file_name=final_path.name,
                file_size=file_size,
                finished_at=time.time(),
            )
            logger.info("M3U8 download completed: %s (%.1f MB)", final_path, file_size / 1024 / 1024)
    except M3u8Error as e:
        logger.warning("M3U8 download failed (%s): %s", url, e)
        _update_task(
            task_id,
            status="error",
            message=str(e),
            error=str(e),
            finished_at=time.time(),
        )
    except Exception as e:
        logger.exception("M3U8 download crashed: %s", url)
        message = "下载失败：{}".format(e)
        _update_task(
            task_id,
            status="error",
            message=message,
            error=message,
            finished_at=time.time(),
        )
    finally:
        if tmpdir is not None:
            shutil.rmtree(str(tmpdir), ignore_errors=True)


def start_url_download(url, filename="", referer="", cookie=""):
    """创建并启动一个 M3U8 下载任务，立即返回任务快照"""
    url = (url or "").strip()
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise M3u8Error("请输入以 http:// 或 https:// 开头的 M3U8 链接")

    _prune_tasks()
    task_id = uuid.uuid4().hex[:12]
    task = {
        "task_id": task_id,
        "url": url,
        "title": (filename or "").strip() or "解析中...",
        "status": "parsing",
        "progress": 0,
        "message": "排队中...",
        "file_path": "",
        "file_name": "",
        "file_size": 0,
        "duration": 0.0,
        "resolution": "",
        "segment_count": 0,
        "done_segments": 0,
        "error": "",
        "created_at": time.time(),
        "finished_at": 0,
    }
    with url_tasks_lock:
        url_tasks[task_id] = task

    thread = threading.Thread(
        target=_run_task,
        args=(task_id, url, (filename or "").strip(), (referer or "").strip(), (cookie or "").strip()),
        daemon=True,
        name="m3u8-{}".format(task_id),
    )
    thread.start()
    return dict(task)

"""应用配置：加载 .env 并提供路径与环境变量常量"""

import os
import sys
from pathlib import Path

from dotenv import load_dotenv

# Nuitka 打包后（--mode=standalone / onefile）：
#   RESOURCE_DIR      内置资源目录（standalone 为 exe 同目录，onefile 为解包临时目录），
#                     用于读取前端静态资源和内置 chromedriver
#   BASE_DIR          可写数据目录，用于存放 .env / 日志 / 下载等；
#                     Electron 桌面端通过 DOUYIN_DATA_DIR 指向用户数据目录，
#                     直接运行 exe 时回退到 exe 所在目录
_compiled = globals().get("__compiled__")
IS_FROZEN = _compiled is not None or getattr(sys, "frozen", False)
if _compiled is not None:
    # Nuitka 不会设置 sys.frozen / sys._MEIPASS；
    # 编译后模块的 __file__ 位于运行时资源目录（standalone exe 目录 / onefile 解包目录）
    RESOURCE_DIR = Path(__file__).resolve().parent
    if _compiled.onefile:
        # onefile 下 sys.executable 指向解包目录内的子进程，原始 exe 路径保存在 original_argv0
        _exe_dir = Path(_compiled.original_argv0).resolve().parent
    else:
        _exe_dir = RESOURCE_DIR
else:
    RESOURCE_DIR = Path(__file__).resolve().parent.parent
    _exe_dir = RESOURCE_DIR

_data_dir = os.getenv("DOUYIN_DATA_DIR", "").strip()
if _data_dir:
    BASE_DIR = Path(_data_dir).expanduser().resolve()
    try:
        BASE_DIR.mkdir(parents=True, exist_ok=True)
    except OSError:
        pass
else:
    BASE_DIR = _exe_dir

# 加载 .env（不存在时忽略，全部走默认值）
load_dotenv(BASE_DIR / ".env")


def _env(key, default=""):
    value = os.getenv(key)
    return value if value not in (None, "") else default


def _env_int(key, default):
    try:
        return int(os.getenv(key, default))
    except (TypeError, ValueError):
        return default


# 运行平台：桌面端默认 desktop；Android（Chaquopy）入口在导入前设置 DOUYIN_PLATFORM=android
IS_ANDROID = _env("DOUYIN_PLATFORM", "").strip().lower() == "android"


# ============ 数据文件 ============
LOG_FILE = BASE_DIR / _env("LOG_FILE", "downloader.log")
SETTINGS_FILE = BASE_DIR / "settings.json"
HISTORY_FILE = BASE_DIR / "download_history.json"
FAVORITES_FILE = BASE_DIR / "favorites.json"
COOKIE_FILE = BASE_DIR / "cookies.txt"
DEFAULT_DOWNLOAD_DIR = BASE_DIR / _env("DEFAULT_DOWNLOAD_DIR", "downloads")
try:
    DEFAULT_DOWNLOAD_DIR.mkdir(exist_ok=True)
except OSError:
    # exe 放在只读目录（如 Program Files）时，由用户通过设置页指定可写下载目录
    pass

# 前端构建产物目录（Vite + React）；打包后从解包资源目录读取
# Android 端由原生层把 assets 解包到应用私有目录后通过 DOUYIN_FRONTEND_DIST 指定
_frontend_dist = _env("DOUYIN_FRONTEND_DIST", "").strip()
FRONTEND_DIST = (
    Path(_frontend_dist).expanduser() if _frontend_dist else RESOURCE_DIR / "frontend" / "dist"
)

# 内置 chromedriver（避免 Selenium Manager 下载卡住）
_chromedriver_rel = _env("CHROMEDRIVER_PATH", "drivers/chromedriver-win64/chromedriver.exe")
_driver_candidate = RESOURCE_DIR / _chromedriver_rel
CHROMEDRIVER_PATH = (
    _driver_candidate if IS_FROZEN and _driver_candidate.exists() else BASE_DIR / _chromedriver_rel
)

# ============ 服务 ============
APP_HOST = _env("APP_HOST", "0.0.0.0")
APP_PORT = _env_int("APP_PORT", 5001)
APP_URL = _env("APP_URL", "http://127.0.0.1:{}".format(APP_PORT))

# ============ 抖音 Web 接口 ============
DOUYIN_ORIGIN = _env("DOUYIN_ORIGIN", "https://www.douyin.com").rstrip("/")
DOUYIN_AWEME_LIST_API = _env(
    "DOUYIN_AWEME_LIST_API", DOUYIN_ORIGIN + "/aweme/v1/web/aweme/post/"
)
DOUYIN_AWEME_DETAIL_API = _env(
    "DOUYIN_AWEME_DETAIL_API", DOUYIN_ORIGIN + "/aweme/v1/web/aweme/detail/"
)
DOUYIN_SELF_PROFILE_API = _env(
    "DOUYIN_SELF_PROFILE_API", DOUYIN_ORIGIN + "/aweme/v1/web/user/profile/self/"
)
DOUYIN_FAVORITE_LIST_API = _env(
    "DOUYIN_FAVORITE_LIST_API", DOUYIN_ORIGIN + "/aweme/v1/web/aweme/favorite/"
)
DOUYIN_COLLECT_LIST_API = _env(
    "DOUYIN_COLLECT_LIST_API", DOUYIN_ORIGIN + "/aweme/v1/web/aweme/listcollection/"
)
DOUYIN_FOLLOWING_LIST_API = _env(
    "DOUYIN_FOLLOWING_LIST_API", DOUYIN_ORIGIN + "/aweme/v1/web/user/following/list/"
)
DOUYIN_LOGIN_URL = _env("DOUYIN_LOGIN_URL", DOUYIN_ORIGIN + "/")
DOUYIN_REFERER = _env("DOUYIN_REFERER", DOUYIN_ORIGIN + "/")
DOUYIN_COLLECT_REFERER = _env(
    "DOUYIN_COLLECT_REFERER", DOUYIN_ORIGIN + "/user/self?showTab=favorite_collection"
)

# Argus 风控签名（x-secsdk-web-signature）
DOUYIN_WEBSIGN_SALT = _env("DOUYIN_WEBSIGN_SALT", "A96D855A08C0A9707F8BEF0D9A527E4E")
DOUYIN_ARGUS_HEADER_VALUE = _env("DOUYIN_ARGUS_HEADER_VALUE", "1")

DOUYIN_USER_AGENT = _env(
    "DOUYIN_USER_AGENT",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
)
DOUYIN_REQUEST_TIMEOUT = _env_int("DOUYIN_REQUEST_TIMEOUT", 30)
DOUYIN_LOGIN_TIMEOUT = _env_int("DOUYIN_LOGIN_TIMEOUT", 180)

# ============ 下载 ============
DOWNLOAD_MAX_CONCURRENCY = _env_int("DOWNLOAD_MAX_CONCURRENCY", 5)
DOWNLOAD_CHUNK_SIZE = _env_int("DOWNLOAD_CHUNK_SIZE", 1024 * 512)
DOWNLOAD_TIMEOUT = _env_int("DOWNLOAD_TIMEOUT", 30)

# ============ 视频链接（M3U8）下载 ============
M3U8_SEGMENT_CONCURRENCY = _env_int("M3U8_SEGMENT_CONCURRENCY", 8)
M3U8_MAX_RETRIES = _env_int("M3U8_MAX_RETRIES", 3)
M3U8_REQUEST_TIMEOUT = _env_int("M3U8_REQUEST_TIMEOUT", 30)
M3U8_MAX_CONCURRENT_TASKS = _env_int("M3U8_MAX_CONCURRENT_TASKS", 2)


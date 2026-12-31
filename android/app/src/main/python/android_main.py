"""Android 端 Python 入口（Chaquopy）。

由 MainActivity 在后台线程调用 start -> serve()：把环境变量指向应用私有数据目录、
前端资源目录与下载目录后，启动打包进 APK 的 FastAPI 后端（uvicorn）。

桌面端入口仍然是 src/app.py，本文件只在 APK 内使用。
"""

import logging
import os
import threading

_server = None
_server_lock = threading.Lock()
_logger = logging.getLogger("android_main")


def _apply_env(data_dir, frontend_dir, download_dir):
    """必须在导入 config / app 之前设置（config 在导入期读取这些值）。"""
    os.environ["DOUYIN_PLATFORM"] = "android"
    os.environ["DOUYIN_NO_BROWSER"] = "1"
    os.environ["DOUYIN_DATA_DIR"] = str(data_dir)
    os.environ["DOUYIN_FRONTEND_DIST"] = str(frontend_dir)
    os.environ["APP_HOST"] = "127.0.0.1"
    if download_dir:
        os.environ["DEFAULT_DOWNLOAD_DIR"] = str(download_dir)
    # 不沿用外部可能残留的端口/地址配置
    for key in ("APP_PORT", "APP_URL"):
        os.environ.pop(key, None)


def serve(port, data_dir, frontend_dir, download_dir, ffmpeg_path=""):
    """阻塞运行 uvicorn（由 Kotlin 在后台线程调用）。"""
    global _server
    _apply_env(data_dir, frontend_dir, download_dir)
    if ffmpeg_path:
        # 指向 APK 内置的 Android 版 ffmpeg（解包在 nativeLibraryDir 中，可直接执行）
        os.environ["FFMPEG_PATH"] = str(ffmpeg_path)
    try:
        import config  # noqa: F401  确保环境变量先生效
        import uvicorn
        from app import app

        cfg = uvicorn.Config(
            app,
            host="127.0.0.1",
            port=int(port),
            log_level="info",
            # 显式指定纯 Python 实现：Android 上没有 uvloop / httptools
            loop="asyncio",
            http="h11",
        )
        server = uvicorn.Server(cfg)
        with _server_lock:
            _server = server
        _logger.info("Android backend listening on 127.0.0.1:%s", port)
        server.run()
    except BaseException:
        _logger.exception("Android backend crashed")
        raise
    finally:
        with _server_lock:
            _server = None


def stop():
    """请求 uvicorn 退出（Activity 销毁时由 Kotlin 调用）。"""
    with _server_lock:
        server = _server
    if server is not None:
        server.should_exit = True


def set_download_dir(path):
    """运行时切换下载目录（原生端申请到存储权限后调用），写入 settings.json。"""
    from tools.storage import load_settings, save_settings

    os.makedirs(str(path), exist_ok=True)
    settings = load_settings()
    settings["download_dir"] = str(path)
    save_settings(settings)
    return str(path)

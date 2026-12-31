#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
抖音短视频下载工具 - Windows 版本
无水印最高清晰度下载，支持博主主页批量下载

分层结构：
  config.py        配置（.env 加载、路径、接口地址等常量）
  api/             抖音接口请求层（签名、HTTP 客户端、接口封装）
  core/            核心业务层（视频解析、下载、登录）
  tools/           通用工具层（日志、本地存储、Cookie 读写）
  routes/          Web 路由层（按业务域拆分的 APIRouter）
  app.py           应用入口（装配路由、启动服务）
"""

import os
import sys
import threading
import time
from pathlib import Path

# 确保以 `python src/app.py` 或 `uvicorn src.app:app` 启动时都能导入同目录下的包
SRC_DIR = Path(__file__).resolve().parent
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

# Nuitka --windows-console-mode=disable 打包后没有控制台，sys.stdout / sys.stderr 可能为 None，
# uvicorn 默认日志格式会调用 stream.isatty() 导致启动崩溃，这里重定向到空设备
if sys.stdout is None:
    sys.stdout = open(os.devnull, "w", encoding="utf-8")
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w", encoding="utf-8")

from fastapi import FastAPI

from config import APP_HOST, APP_PORT, APP_URL, LOG_FILE
from routes import ROUTERS
from tools.logger import setup_logging
from tools.storage import get_download_dir

logger = setup_logging()

app = FastAPI()

for router in ROUTERS:
    app.include_router(router)


def open_browser():
    time.sleep(1.5)
    try:
        os.startfile(APP_URL)
    except Exception as e:
        logger.error("Failed to open browser: {}".format(e))


def _env_flag_enabled(name):
    return os.getenv(name, "").strip().lower() in ("1", "true", "yes", "on")


if __name__ == "__main__":
    logger.info("=" * 50)
    logger.info("Douyin Downloader - Windows Version")
    logger.info("No watermark - HD Quality - Batch Download")
    logger.info("=" * 50)
    logger.info("Download dir: {}".format(get_download_dir()))
    logger.info("Open browser: {}".format(APP_URL))
    logger.info("Log file: {}".format(LOG_FILE))
    logger.info("=" * 50)

    # 独立运行（浏览器模式）时后台自动打开浏览器；
    # Electron 桌面端设置 DOUYIN_NO_BROWSER=1，由桌面窗口加载页面
    if not _env_flag_enabled("DOUYIN_NO_BROWSER"):
        threading.Thread(target=open_browser, daemon=True).start()

    import uvicorn

    uvicorn.run(app, host=APP_HOST, port=APP_PORT, log_level="info")

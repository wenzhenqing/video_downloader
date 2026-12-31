# 抖音下载工具 - 项目命令入口
# 技术栈：React + Vite、FastAPI、Nuitka、Electron、electron-builder、Chaquopy
# 依赖用 uv / npm 管理，命令由 Make 统一入口
#
# 【开发测试】
#   make install   安装全部依赖（Python + 前端 + Electron）
#   make dev       浏览器开发模式（热重载）
#   make run       浏览器生产模式
#   make app       Electron 桌面开发模式
#   make build     仅构建前端
#   make clean     清理构建产物
#
# 【构建打包】
#   make backend   仅打包后端（Nuitka standalone）
#   make installer 打包 Windows 安装包（Nuitka + Electron + NSIS）
#   make dir       打包免安装目录（跳过 NSIS 压缩）
#   make apk       打包 Android 调试 APK

PYTHON := .venv/Scripts/python
UV := uv
# Android 构建使用的 JDK 17（Gradle 8.9 / AGP 8.7 需要 17+）；可用环境变量 ANDROID_JAVA_HOME 覆盖
ANDROID_JAVA_HOME ?= C:/Users/Q/.workbuddy/tools/jdk17/jdk-17.0.21.1+2
# 各平台图标（可选，缺失时用 Nuitka 默认图标）
ICON_FLAG := $(if $(wildcard icon.ico),--windows-icon-from-ico=icon.ico,)
# ffmpeg（合并 M3U8 用）：连同后端一起打包
FFMPEG_EXE := $(firstword $(wildcard .venv/Lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-*.exe))
FFMPEG_FLAG := $(if $(FFMPEG_EXE),--include-data-files=$(FFMPEG_EXE)=ffmpeg/ffmpeg.exe,)
# 排除运行时用不到的大模块，减少 Nuitka 编译量（约省 1/4 C 代码）：
# pydantic.v1/mypy：FastAPI 仅尝试导入，未使用
# yaml / watchfiles / websockets / wsproto：项目未使用
NUITKA_EXCLUDES := \
	--nofollow-import-to=pydantic.v1 \
	--nofollow-import-to=pydantic.mypy \
	--nofollow-import-to=yaml \
	--nofollow-import-to=watchfiles \
	--nofollow-import-to=websockets \
	--nofollow-import-to=wsproto \
	--nofollow-import-to=uvicorn.protocols.websockets.websockets_sansio_impl \
	--nofollow-import-to=uvicorn.protocols.websockets.websockets_impl \
	--nofollow-import-to=uvicorn.protocols.websockets.wsproto_impl \
	--nofollow-import-to=uvicorn.supervisors.watchfilesreload
# chromedriver 需用 --include-data-files 显式包含（--include-data-dir 会忽略 .exe）
# --lto=no 缩短链接耗时，--python-flag=no_docstrings 减少生成代码
# 不传 --remove-output：保留 app.build，二次打包可增量编译
NUITKA_FLAGS := --mode=standalone --windows-console-mode=disable --assume-yes-for-downloads --lto=no --python-flag=no_docstrings --output-dir=dist/backend --output-filename=douyin-backend.exe --include-data-dir=frontend/dist=frontend/dist --include-data-dir=drivers=drivers --include-data-files=drivers/chromedriver-win64/chromedriver.exe=drivers/chromedriver-win64/chromedriver.exe $(FFMPEG_FLAG) $(NUITKA_EXCLUDES)

.PHONY: help install dev run build backend app installer dir apk clean lint

## 默认：显示帮助
help:
	@echo "【开发测试】"
	@echo "  make install   安装依赖（Python + 前端 + Electron）"
	@echo "  make dev       浏览器开发模式（热重载）"
	@echo "  make run       浏览器生产模式"
	@echo "  make app       Electron 桌面开发模式"
	@echo "  make build     仅构建前端 (Vite)"
	@echo "  make clean     清理构建产物"
	@echo "【构建打包】"
	@echo "  make backend   仅打包后端 (Nuitka standalone)"
	@echo "  make installer 打包 Windows 安装包"
	@echo "  make dir       打包免安装目录 (release/win-unpacked)"
	@echo "  make apk       打包 Android 调试 APK"

## 开发测试：安装依赖（uv + npm）
install:
	$(UV) sync
	cd frontend && npm install
	npm install

## 开发测试：浏览器热重载模式
dev: build
	cmd /c "start /min cmd /c \"timeout /t 2 /nobreak >nul & start http://127.0.0.1:5001\"" & \
	$(UV) run uvicorn src.app:app --host 0.0.0.0 --port 5001 --reload

## 开发测试：浏览器生产模式（先构建前端）
run: build
	$(UV) run python src/app.py

## 开发测试：构建前端（Vite + React）
build:
	cd frontend && npm run build

## 构建打包：后端（Nuitka standalone，先构建前端）
backend: build
	$(UV) run nuitka $(NUITKA_FLAGS) $(ICON_FLAG) src/app.py

## 开发测试：Electron 桌面模式（后端用本地 Python，不打包）
app: build
	npm start

## 构建打包：Windows 安装包（Nuitka 后端 + Electron + NSIS）
installer: backend
	npm run dist

## 构建打包：免安装目录（跳过 NSIS 压缩，输出 release/win-unpacked）
dir: backend
	npm run dist:dir

## 构建打包：Android 调试 APK（Chaquopy 内嵌后端，独立于桌面端）
## 前置：JDK 17（ANDROID_JAVA_HOME）+ Android SDK（android/local.properties 的 sdk.dir）
apk: build
	cd android && "$(ANDROID_JAVA_HOME)/bin/java" -classpath gradle/wrapper/gradle-wrapper.jar org.gradle.wrapper.GradleWrapperMain releaseDebugApk
	@echo APK: release/DouyinDownloader-Android-debug.apk
	

## 开发测试：清理构建产物与缓存
clean:
	rm -rf dist release build frontend/dist
	rm -rf __pycache__
	find . -name "__pycache__" -type d -prune -exec rm -rf {} +

# 抖音下载工具 - 项目命令入口
# 使用 uv 管理 Python 与依赖，Make 管理执行命令
#
# 常用命令：
#   make install   安装依赖（Python + 前端）
#   make dev       开发模式启动（热重载）
#   make run       生产模式启动
#   make build     构建前端（Vite）
#   make exe       打包成 Windows exe（Nuitka）
#   make clean     清理缓存/构建产物

PYTHON := .venv/Scripts/python
UV := uv
# 图标为可选资源：存在时附带，不存在则使用 Nuitka 默认图标
ICON_FLAG := $(if $(wildcard icon.ico),--windows-icon-from-ico=icon.ico,)
NUITKA_FLAGS := --mode=onefile --windows-console-mode=disable --assume-yes-for-downloads --remove-output --output-dir=dist --output-filename=douyin.exe --include-data-dir=frontend/dist=frontend/dist --include-data-dir=drivers=drivers

.PHONY: help install dev run build exe clean lint

## 默认：显示帮助
help:
	@echo "可用命令："
	@echo "  make install   安装依赖（Python + 前端）"
	@echo "  make dev       开发模式启动（热重载）"
	@echo "  make run       生产模式启动"
	@echo "  make build     构建前端 (Vite)"
	@echo "  make exe       打包成 Windows exe"
	@echo "  make clean     清理构建产物"

## 安装/同步依赖（Python 用 uv + 前端用 npm）
install:
	$(UV) sync
	cd frontend && npm install

## 开发模式启动（--reload 热重载，先自动构建前端）
dev: build
	cmd /c "start /min cmd /c \"timeout /t 2 /nobreak >nul & start http://127.0.0.1:5001\"" & \
	$(UV) run uvicorn src.app:app --host 0.0.0.0 --port 5001 --reload

## 生产模式启动（先自动构建前端）
run: build
	$(UV) run python src/app.py

## 构建前端（Vite + React）
build:
	cd frontend && npm run build

## 打包成 Windows exe（Nuitka，先自动构建前端）
exe: build
	$(UV) run nuitka $(NUITKA_FLAGS) $(ICON_FLAG) src/app.py

## 清理缓存与构建产物
clean:
	rm -rf build dist
	rm -rf frontend/dist
	rm -rf __pycache__
	find . -name "__pycache__" -type d -prune -exec rm -rf {} +

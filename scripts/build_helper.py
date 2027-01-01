"""打包流程辅助脚本（跨 cmd / PowerShell / Git Bash，不依赖 shell 命令）。

用法：
  python scripts/build_helper.py snapshot-frontend   把 frontend/dist 快照到 build/frontend-dist
  python scripts/build_helper.py verify-backend      校验 Nuitka 后端产物完整性
  python scripts/build_helper.py clean-release       清理 release 下 electron-builder 的临时/解包目录
  python scripts/build_helper.py clean               清理构建产物与 __pycache__
"""

import os
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIST = ROOT / "frontend" / "dist"
FRONTEND_STAGE = ROOT / "build" / "frontend-dist"
BACKEND_DIST = ROOT / "dist" / "backend" / "app.dist"
ELECTRON_DIRS = [
    ROOT / "release" / "win-unpacked",
    ROOT / "release" / "win-unpacked.tmp",
]


def snapshot_frontend() -> int:
    """Nuitka 链接完成后才逐个复制 --include-data-dir 里的文件，
    若期间另一个 vite build 清空了 frontend/dist/assets，
    已列出的带 hash 文件名会消失并报 FileNotFoundError(WinError 2)。
    因此打包后端前先把前端产物拷一份稳定快照。"""
    if not (FRONTEND_DIST / "index.html").is_file():
        print("[ERROR] 未找到 frontend/dist，请先构建前端")
        return 1
    shutil.rmtree(FRONTEND_STAGE, ignore_errors=True)
    shutil.copytree(FRONTEND_DIST, FRONTEND_STAGE)
    return 0


def verify_backend() -> int:
    required_files = [
        "douyin-backend.exe",
        "frontend/dist/index.html",
        "drivers/chromedriver-win64/chromedriver.exe",
    ]
    missing = [name for name in required_files if not (BACKEND_DIST / name).is_file()]
    assets_dir = BACKEND_DIST / "frontend" / "dist" / "assets"
    if not (assets_dir.is_dir() and any(assets_dir.iterdir())):
        missing.append("frontend/dist/assets/*")
    if missing:
        print("[ERROR] 后端产物不完整，缺少：" + "、".join(missing) + "，打包中止")
        return 1
    if not (BACKEND_DIST / "ffmpeg" / "ffmpeg.exe").is_file():
        print("[WARN] 后端产物缺少 ffmpeg.exe，链接下载(合并 M3U8)功能将不可用")
    return 0


def clean_release() -> int:
    """上次打包被中断（或编辑器/资源管理器占用其中的 default_app.asar）时，
    残留的 win-unpacked(.tmp) 会让 electron-builder 报 EBUSY unlink 失败。"""
    for path in ELECTRON_DIRS:
        shutil.rmtree(path, ignore_errors=True)
    locked = [path for path in ELECTRON_DIRS if path.exists()]
    if locked:
        names = "、".join(str(path.relative_to(ROOT)) for path in locked)
        print(
            f"[ERROR] {names} 正被其他程序占用，无法清理。"
            "请关闭 VS Code / 资源管理器预览等占用程序后重试"
        )
        return 1
    return 0


def clean() -> int:
    for name in ("dist", "release", "build", "frontend/dist", "__pycache__"):
        shutil.rmtree(ROOT / name, ignore_errors=True)
    skip_dirs = {".venv", "node_modules", ".git", ".gradle"}
    for current, dirs, _ in os.walk(ROOT, topdown=True):
        dirs[:] = [d for d in dirs if d not in skip_dirs]
        for name in list(dirs):
            if name == "__pycache__":
                shutil.rmtree(Path(current) / name, ignore_errors=True)
                dirs.remove(name)
    return 0


COMMANDS = {
    "snapshot-frontend": snapshot_frontend,
    "verify-backend": verify_backend,
    "clean-release": clean_release,
    "clean": clean,
}


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in COMMANDS:
        print("用法: python scripts/build_helper.py <" + "|".join(COMMANDS) + ">")
        sys.exit(2)
    sys.exit(COMMANDS[sys.argv[1]]())

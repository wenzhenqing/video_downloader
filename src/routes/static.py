"""前端静态资源与本地下载文件托管路由"""

import mimetypes

from fastapi import APIRouter
from fastapi.responses import FileResponse, HTMLResponse

from config import FRONTEND_DIST
from tools.storage import get_download_dir, get_theme

# Windows 注册表未登记 .woff2 时 FileResponse 会退回 application/octet-stream，
# 显式声明字体 MIME，保证 MiSans 在各端 WebView 中稳定加载
mimetypes.add_type("font/woff2", ".woff2")

router = APIRouter()


@router.get("/", response_class=HTMLResponse)
def index():
    # 托管前端构建产物（Vite + React）
    index_file = FRONTEND_DIST / "index.html"
    if index_file.exists():
        # 把持久化的主题注入入口 HTML，Android 每次启动端口不同也能在首帧就应用正确主题；
        # 同时禁止缓存入口 HTML，确保重新构建后浏览器能加载到新的资源哈希
        html = index_file.read_text(encoding="utf-8")
        theme = get_theme()
        html = html.replace(
            "<head>",
            '<head><meta name="app-theme" content="{}">'.format(theme),
            1,
        )
        return HTMLResponse(
            content=html,
            headers={"Cache-Control": "no-cache, no-store, must-revalidate"},
        )
    return HTMLResponse("<h1>前端未构建，请先执行 make build</h1>", status_code=404)


@router.get("/assets/{filename:path}")
def serve_frontend_assets(filename: str):
    """托管 Vite 构建产物中的静态资源（JS/CSS 等）"""
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        target = assets_dir / filename
        if target.exists():
            return FileResponse(str(target))
    return HTMLResponse("Not Found", status_code=404)


@router.get("/favicon.svg")
def serve_favicon():
    favicon = FRONTEND_DIST / "favicon.svg"
    if favicon.exists():
        return FileResponse(str(favicon))
    return HTMLResponse("", status_code=404)


@router.get("/downloads/{filename:path}")
def serve_download(filename: str):
    return FileResponse(str(get_download_dir() / filename))

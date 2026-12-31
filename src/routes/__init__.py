"""API 路由层：按业务域拆分的 FastAPI APIRouter 模块"""

from routes.auth import router as auth_router
from routes.downloads import router as downloads_router
from routes.favorites import router as favorites_router
from routes.settings import router as settings_router
from routes.static import router as static_router
from routes.url_download import router as url_download_router
from routes.videos import router as videos_router

ROUTERS = (
    auth_router,
    videos_router,
    downloads_router,
    favorites_router,
    settings_router,
    url_download_router,
    static_router,
)

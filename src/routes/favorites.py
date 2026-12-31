"""收藏博主相关路由"""

from datetime import datetime

from fastapi import APIRouter, Request

from tools.storage import load_favorites, save_favorites

router = APIRouter()


@router.get("/api/favorites")
def get_favorites():
    return {"success": True, "favorites": load_favorites()}


@router.post("/api/favorites")
async def add_favorite(request: Request):
    data = await request.json()
    url = data.get("url", "").strip()
    name = data.get("name", "").strip()
    if not url:
        return {"success": False, "message": "链接不能为空"}
    if not name:
        name = "博主"
    favs = load_favorites()
    for f in favs:
        if f.get("url") == url:
            return {"success": False, "message": "已收藏过该链接"}
    favs.append({"url": url, "name": name, "added_time": datetime.now().strftime("%Y-%m-%d %H:%M:%S")})
    save_favorites(favs)
    return {"success": True, "message": "收藏成功"}


@router.delete("/api/favorites/{index}")
def remove_favorite(index: int):
    favs = load_favorites()
    if 0 <= index < len(favs):
        favs.pop(index)
        save_favorites(favs)
        return {"success": True, "message": "已取消收藏"}
    return {"success": False, "message": "收藏不存在"}

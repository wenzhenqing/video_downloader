"""本地数据持久化：设置、下载历史、收藏博主、下载目录"""

import json
import logging
import os
import random
from pathlib import Path

from config import (
    DEFAULT_DOWNLOAD_DIR,
    FAVORITES_FILE,
    HISTORY_FILE,
    SETTINGS_FILE,
)

logger = logging.getLogger(__name__)


def load_json(filepath, default=None):
    if default is None:
        default = {}
    if filepath.exists():
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return default
    return default


def save_json(filepath, data):
    with open(filepath, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def load_history():
    return load_json(HISTORY_FILE, {})


def save_history(history):
    save_json(HISTORY_FILE, history)


def load_favorites():
    return load_json(FAVORITES_FILE, [])


def save_favorites(favs):
    save_json(FAVORITES_FILE, favs)


def load_settings():
    return load_json(SETTINGS_FILE, {})


def save_settings(settings):
    save_json(SETTINGS_FILE, settings)


THEME_DEFAULT = "dark"
VALID_THEMES = ("light", "dark")


def get_theme():
    """读取持久化的界面主题，非法/缺失时回退为深色"""
    theme = load_settings().get("theme")
    return theme if theme in VALID_THEMES else THEME_DEFAULT


def get_downloaded_path(video_id, index=0):
    history = load_history()
    if video_id in history:
        item = history[video_id]
        paths = item.get("local_paths")
        if isinstance(paths, list) and paths:
            path = paths[index] if 0 <= index < len(paths) else ""
        else:
            path = item.get("local_path", "") if index == 0 else ""
        if path and os.path.exists(path):
            return path
    return None


def test_dir_write_permission(dir_path):
    """测试目录是否可写（创建并删除临时文件）"""
    try:
        test_name = "perm_test_{}_{}.tmp".format(os.getpid(), random.randint(10000, 99999))
        test_file = Path(dir_path) / test_name

        try:
            with open(test_file, "wb") as f:
                f.write(b"permission_test")
        except PermissionError:
            return False, "无法创建文件，权限被拒绝"
        except Exception as e:
            return False, "无法创建文件: {}".format(str(e))

        try:
            os.unlink(test_file)
        except Exception:
            pass
        return True, None
    except Exception as e:
        return False, "权限测试失败: {}".format(str(e))


def get_download_dir():
    """获取当前下载目录（自定义目录不可写时回退到默认目录）"""
    settings = load_settings()
    custom_dir = settings.get("download_dir", "")
    if custom_dir:
        p = Path(custom_dir)
        if p.exists() and p.is_dir():
            can_write, error_msg = test_dir_write_permission(p)
            if can_write:
                return p.resolve()
            logger.warning(
                "Custom dir has no write permission: {}, error: {}".format(custom_dir, error_msg)
            )
    DEFAULT_DOWNLOAD_DIR.mkdir(exist_ok=True)
    return DEFAULT_DOWNLOAD_DIR

"""Python -> Android 原生层的轻量桥接。

宿主对象（com.wen.douyin.downloader.AndroidHost）由 MainActivity 在启动时注入；
方法调用会跨 Chaquopy 转到 Java 侧执行。
"""

_host = None


def set_host(host):
    global _host
    _host = host


def start_login(url):
    if _host is None:
        raise RuntimeError("原生宿主尚未初始化")
    return str(_host.startLogin(url))


def poll_login_result():
    if _host is None:
        return ""
    return str(_host.pollLoginResult())


def cancel_login():
    if _host is not None:
        _host.cancelLogin()


def open_downloads(path):
    if _host is None:
        return {"success": False, "message": "原生宿主尚未初始化"}
    _host.openDownloads(str(path))
    return {"success": True}


def open_folder(path):
    """在系统文件管理中定位到指定文件夹（点击已完成下载任务时使用）"""
    if _host is None:
        return {"success": False, "message": "原生宿主尚未初始化"}
    _host.openFolder(str(path))
    return {"success": True}


def get_clipboard():
    if _host is None:
        return ""
    try:
        return str(_host.getClipboardText() or "")
    except Exception:
        return ""

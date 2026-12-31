"""一键启动 Pixel 7 模拟器，并把窗口约束到屏幕可见区域内。

背景：本机为 1920x1080 + 125% DPI 缩放，模拟器自动缩放算出的窗口高度超过屏幕高度，
窗口顶部会被顶到屏幕上方（y 为负）。这里在窗口出现后按屏幕尺寸等比调整并居中。
"""

import ctypes
import ctypes.wintypes as wt
import subprocess
import time
from pathlib import Path

EMULATOR = Path(r"C:\Users\Q\.workbuddy\tools\android-sdk\emulator\emulator.exe")
AVD_NAME = "pixel7_api35"
WINDOW_PREFIX = "Android Emulator"

user32 = ctypes.windll.user32
user32.SetProcessDPIAware()

SWP_NOZORDER = 0x0004
SWP_NOACTIVATE = 0x0010
SWP_SHOWWINDOW = 0x0040


def find_emulator_window():
    found = []

    @ctypes.WINFUNCTYPE(ctypes.c_bool, wt.HWND, wt.LPARAM)
    def _cb(hwnd, _lparam):
        if user32.IsWindowVisible(hwnd):
            n = user32.GetWindowTextLengthW(hwnd)
            if n:
                buf = ctypes.create_unicode_buffer(n + 1)
                user32.GetWindowTextW(hwnd, buf, n + 1)
                if buf.value.startswith(WINDOW_PREFIX):
                    found.append(hwnd)
        return True

    user32.EnumWindows(_cb, 0)
    return found[0] if found else None


def work_area():
    rect = wt.RECT()
    if user32.SystemParametersInfoW(0x0030, 0, ctypes.byref(rect), 0):
        return rect.left, rect.top, rect.right, rect.bottom
    return 0, 0, user32.GetSystemMetrics(0), user32.GetSystemMetrics(1)


def fit_window(hwnd):
    screen_w = user32.GetSystemMetrics(0)
    screen_h = user32.GetSystemMetrics(1)
    _, _, area_w, area_h = work_area()

    rect = wt.RECT()
    user32.GetWindowRect(hwnd, ctypes.byref(rect))
    w, h = rect.right - rect.left, rect.bottom - rect.top
    if w <= 0 or h <= 0:
        return

    max_w = max(area_w - 160, 200)
    max_h = max(area_h - 40, 300)

    scale = min(1.0, max_w / w, max_h / h)
    new_w = max(160, int(w * scale))
    new_h = max(240, int(h * scale))
    x = max(0, (area_w - new_w) // 2)
    y = max(0, (area_h - new_h) // 2)

    user32.SetWindowPos(hwnd, 0, x, y, new_w, new_h,
                        SWP_NOZORDER | SWP_NOACTIVATE | SWP_SHOWWINDOW)


def main():
    hwnd = find_emulator_window()
    if hwnd is None:
        subprocess.Popen(
            [str(EMULATOR), "-avd", AVD_NAME],
            cwd=str(EMULATOR.parent),
            creationflags=0x00000008 | 0x00000200,  # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
            close_fds=True,
        )
        deadline = time.time() + 60
        while time.time() < deadline:
            time.sleep(0.5)
            hwnd = find_emulator_window()
            if hwnd:
                break
    if not hwnd:
        return

    # 窗口刚出现时布局还在变，连续摆正几次求稳
    for _ in range(10):
        fit_window(hwnd)
        time.sleep(0.4)


if __name__ == "__main__":
    main()

package com.wen.douyin.downloader

import android.app.Application

/**
 * 自定义 Application（替代 Chaquopy 的 PyApplication）。
 *
 * PyApplication.onCreate() 会在主线程同步执行 Python.start()：Chaquo 运行时首次加载要解包
 * Python 标准库与依赖，常常耗时数秒。这段时间 Activity 还没创建，屏幕只能显示主题背景色的
 * 启动窗口（无任何内容）→ 表现为启动时先长时间黑屏，然后才出现加载动画。
 *
 * 这里保持 Application 轻量，把 Python 运行时的启动交给 MainActivity 在后台线程完成
 * （见 MainActivity.startBackend），让首帧加载动画尽快画出来。
 */
class App : Application()

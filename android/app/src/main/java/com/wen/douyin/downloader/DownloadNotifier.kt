package com.wen.douyin.downloader

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build

/**
 * 下载进度系统通知。
 *
 * 由 Python 下载线程通过 AndroidHost 桥接调用（任意线程均可安全调用 notify）：
 * - 进行中：展示整批下载任务的总进度（拿到有效进度时为确定进度，否则为不定进度），常驻不可滑动清除；
 *   走低重要性静默渠道，不会反复弹出横幅打扰用户；
 * - 结束：展示整批汇总结果（全部下载完成 / 部分下载失败 / 全部下载失败），走高重要性渠道，
 *   触发系统悬浮通知（Heads-up）并响铃/震动提醒，可自动清除，点击回到应用。
 *
 * 整个应用只使用一个通知 ID：整批任务共用一个通知，不再展示单个视频的进度。
 */
class DownloadNotifier(private val context: Context) {
    companion object {
        /** 进行中：静默进度渠道（低重要性，不响铃不震动） */
        private const val CHANNEL_PROGRESS = "download_progress"
        /** 结束汇总：高重要性渠道，触发系统悬浮通知 */
        private const val CHANNEL_RESULT = "download_result"
        private const val NOTIFICATION_ID = 2001
    }

    private val manager =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    private var channelsReady = false

    private fun ensureChannels() {
        if (channelsReady) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            // IMPORTANCE_LOW：进度刷新时不响铃/震动，只在通知栏静默更新
            val progressChannel = NotificationChannel(
                CHANNEL_PROGRESS,
                context.getString(R.string.notification_channel_downloads),
                NotificationManager.IMPORTANCE_LOW,
            )
            manager.createNotificationChannel(progressChannel)

            // IMPORTANCE_HIGH：下载结束后弹出系统悬浮通知（Heads-up），并响铃/震动提醒
            val resultChannel = NotificationChannel(
                CHANNEL_RESULT,
                context.getString(R.string.notification_channel_download_result),
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = context.getString(R.string.notification_channel_download_result_desc)
                enableVibration(true)
            }
            manager.createNotificationChannel(resultChannel)
        }
        channelsReady = true
    }

    /** Android 13+ 需要运行时通知权限，未授权时直接跳过，避免抛异常 */
    private fun canNotify(): Boolean {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
    }

    private fun baseBuilder(
        title: String,
        text: String,
        channelId: String,
    ): Notification.Builder {
        ensureChannels()
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(context, channelId)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(context)
        }
        builder
            .setContentTitle(title)
            .setContentText(text)
            // 结果文案可能较长，收起时截断，展开时完整显示
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setContentIntent(launchAppIntent())
            // 通知小图标规范要求白描边 + 透明底，彩色整图会被系统压成灰块
            .setSmallIcon(R.drawable.app_icon_fg)
        return builder
    }

    /** 点击通知回到应用并跳转到下载页 */
    private fun launchAppIntent(): PendingIntent? {
        return try {
            val intent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                // 带上目标页面：应用已存活时走 onNewIntent，冷启动时走 onCreate，均会跳到下载页
                putExtra(MainActivity.EXTRA_NAVIGATE, MainActivity.NAVIGATE_DOWNLOADS)
            }
            PendingIntent.getActivity(
                context,
                0,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
        } catch (_: Throwable) {
            null
        }
    }

    private fun post(builder: Notification.Builder) {
        if (!canNotify()) return
        try {
            manager.notify(NOTIFICATION_ID, builder.build())
        } catch (_: Throwable) {
        }
    }

    /** 下载进行中：progress 取 0~100 时为确定进度条，其他值显示不定进度条 */
    fun progress(text: String, progress: Double) {
        val builder = baseBuilder(
            context.getString(R.string.notification_downloading),
            text,
            CHANNEL_PROGRESS,
        )
            .setOngoing(true)
            // 静默渠道 + 仅提醒一次，避免每次刷新进度都打扰用户
            .setOnlyAlertOnce(true)
        if (progress in 0.0..100.0) {
            builder.setProgress(100, progress.toInt(), false)
        } else {
            builder.setProgress(0, 0, true)
        }
        post(builder)
    }

    /** 下载结束（整批汇总）：标题与正文由调用方给出，高重要性渠道弹出悬浮通知，可被用户划掉 */
    fun finished(title: String, text: String) {
        val builder = baseBuilder(title, text, CHANNEL_RESULT)
            .setOngoing(false)
            .setAutoCancel(true)
            .setOnlyAlertOnce(false)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            @Suppress("DEPRECATION")
            builder.setPriority(Notification.PRIORITY_HIGH)
            @Suppress("DEPRECATION")
            builder.setDefaults(Notification.DEFAULT_ALL)
        }
        // 先清除进行中的进度通知，再按高重要性渠道发布全新通知，确保系统弹出悬浮横幅
        try {
            manager.cancel(NOTIFICATION_ID)
        } catch (_: Throwable) {
        }
        post(builder)
    }
}

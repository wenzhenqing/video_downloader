package com.wen.douyin.downloader

import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.widget.Toast
import org.json.JSONObject
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/**
 * 暴露给 Python 的原生能力宿主（应用内 WebView 登录、打开下载目录等）。
 *
 * Python 侧通过 `android_bridge.py` 调用这里的方法；
 * 所有会触碰 UI 的动作都 post 回主线程执行，Python 线程只读写线程安全状态。
 */
class AndroidHost(private val activity: MainActivity) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val loginResult = AtomicReference("")
    @Volatile
    private var activeRequestId = 0

    /** 打开登录 WebView，返回本次请求 id；结果由 [pollLoginResult] 轮询获取 */
    fun startLogin(url: String): String {
        val requestId = activeRequestId + 1
        activeRequestId = requestId
        loginResult.set("")
        mainHandler.post { activity.startLoginActivity(url, requestId) }
        return requestId.toString()
    }

    /** 返回空串表示仍在等待；否则为 JSON：{"status":"ok","cookies":[...]} 或 {"status":"cancelled"} */
    fun pollLoginResult(): String = loginResult.get()

    fun cancelLogin() {
        activeRequestId = 0
        loginResult.set(JSONObject().put("status", "cancelled").toString())
        mainHandler.post { LoginActivity.current?.finish() }
    }

    internal fun onLoginCookies(requestId: Int, cookieJson: String) {
        if (requestId == activeRequestId) loginResult.set(cookieJson)
    }

    internal fun onLoginCancelled(requestId: Int) {
        if (requestId == activeRequestId) {
            loginResult.set(JSONObject().put("status", "cancelled").toString())
        }
    }

    /** 读取系统剪贴板文本（前端「从剪贴板粘贴」按钮使用），需在主线程读取 */
    fun getClipboardText(): String {
        val latch = CountDownLatch(1)
        val result = AtomicReference("")
        mainHandler.post {
            try {
                val cm = activity.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                val clip = cm?.primaryClip
                if (clip != null && clip.itemCount > 0) {
                    val text = clip.getItemAt(0).coerceToText(activity)?.toString() ?: ""
                    result.set(text)
                }
            } catch (_: Exception) {
            } finally {
                latch.countDown()
            }
        }
        try {
            latch.await(1500, TimeUnit.MILLISECONDS)
        } catch (_: InterruptedException) {
        }
        return result.get()
    }

    /** 尝试用系统文档界面打开「下载」目录，失败时用 Toast 提示保存路径 */
    fun openDownloads(path: String) {
        mainHandler.post {
            val opened = try {
                val uri = Uri.parse("content://com.android.externalstorage.documents/document/primary%3ADownload")
                val intent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, "vnd.android.document/directory")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                activity.startActivity(intent)
                true
            } catch (e: Exception) {
                false
            }
            if (!opened) {
                Toast.makeText(activity, "文件已保存到：$path", Toast.LENGTH_LONG).show()
            }
        }
    }
}

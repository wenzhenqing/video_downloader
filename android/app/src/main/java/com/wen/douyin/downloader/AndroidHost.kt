package com.wen.douyin.downloader

import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.DocumentsContract
import android.widget.Toast
import org.json.JSONObject
import java.io.File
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
    private val notifier by lazy { DownloadNotifier(activity) }
    @Volatile
    private var activeRequestId = 0

    /** 下载进行中：把 Python 侧的整批总进度同步到系统通知栏（progress<0 表示不定进度） */
    fun notifyDownloadProgress(text: String, progress: Double) {
        notifier.progress(text, progress)
    }

    /** 下载结束（整批汇总）：通知栏展示全部完成 / 部分失败 / 全部失败的结果 */
    fun notifyDownloadFinished(title: String, text: String) {
        notifier.finished(title, text)
    }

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

    /**
     * 打开系统文件管理并直接定位到下载目录（如「下载/DouyinDownloader」）。
     *
     * 通过 externalstorage 文档提供者构造目录文档 URI，系统文件管理会直接进入该文件夹；
     * 若目标目录尚不存在 / 位于应用私有目录（未授存储权限时的兜底目录）无法用文档 URI 定位，
     * 则退回到公共「下载」根目录；仍失败时用 Toast 提示保存路径。
     */
    fun openDownloads(path: String) {
        mainHandler.post {
            val target = File(path)
            if (!target.exists()) {
                try {
                    target.mkdirs()
                } catch (_: Exception) {
                }
            }
            // 优先定位到实际下载目录，其次回退到最近的已存在父目录，最后是公共「下载」根目录
            val candidates = buildList {
                nearestExistingDir(target)?.let { add(it) }
                val publicDownloads = publicDownloadDir()
                if (none { it.absolutePath == publicDownloads.absolutePath }) add(publicDownloads)
            }
            if (!openDirectoriesInFileManager(candidates)) {
                Toast.makeText(activity, "文件已保存到：$path", Toast.LENGTH_LONG).show()
            }
        }
    }

    /** 打开系统文件管理并定位到指定文件夹（点击已完成下载任务时跳转到文件所在目录） */
    fun openFolder(path: String) {
        mainHandler.post {
            val dir = nearestExistingDir(File(path))
            if (dir == null || !openDirectoriesInFileManager(listOf(dir))) {
                Toast.makeText(activity, "无法打开文件夹：$path", Toast.LENGTH_LONG).show()
            }
        }
    }

    /** 返回自身或最近的已存在目录；都不存在时返回 null */
    private fun nearestExistingDir(dir: File?): File? {
        var current = dir
        while (current != null && !current.isDirectory) current = current.parentFile
        return current
    }

    private fun publicDownloadDir(): File =
        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)

    /** 依次尝试用系统文件管理打开候选目录，任一成功即返回 true */
    private fun openDirectoriesInFileManager(candidates: List<File>): Boolean {
        for (candidate in candidates) {
            val uri = buildDirectoryDocumentUri(candidate) ?: continue
            try {
                val intent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, DocumentsContract.Document.MIME_TYPE_DIR)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                activity.startActivity(intent)
                return true
            } catch (_: Exception) {
                // 当前设备没有能处理该目录 URI 的文件管理，继续尝试下一个候选
            }
        }
        return false
    }

    /** 把本地目录路径（如 /storage/emulated/0/Download/DouyinDownloader）映射为系统文档 URI */
    private fun buildDirectoryDocumentUri(dir: File): Uri? {
        val abs = dir.absolutePath.replace('\\', '/').trimEnd('/')
        val volume: String
        var relative: String
        when {
            abs == "/sdcard" || abs.startsWith("/sdcard/") -> {
                volume = "primary"
                relative = abs.removePrefix("/sdcard")
            }
            abs == "/storage/self/primary" || abs.startsWith("/storage/self/primary/") -> {
                volume = "primary"
                relative = abs.removePrefix("/storage/self/primary")
            }
            Regex("^/storage/emulated/\\d+").containsMatchIn(abs) -> {
                volume = "primary"
                relative = abs.replaceFirst(Regex("^/storage/emulated/\\d+"), "")
            }
            else -> {
                val match = Regex("^/storage/([^/]+)(/.*)?$").find(abs) ?: return null
                volume = match.groupValues[1]
                relative = match.groupValues[2]
            }
        }
        relative = relative.trim('/')
        val documentId = if (relative.isEmpty()) "$volume:" else "$volume:$relative"
        return DocumentsContract.buildDocumentUri(
            "com.android.externalstorage.documents",
            documentId,
        )
    }
}

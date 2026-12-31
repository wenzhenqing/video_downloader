package com.wen.douyin.downloader

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Message
import android.provider.Settings
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import com.chaquo.python.PyObject
import com.chaquo.python.Python
import com.chaquo.python.android.AndroidPlatform
import java.io.File
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.ServerSocket
import java.net.URL

/**
 * Android 端主界面：启动 Chaquopy 内置的 Python 后端（uvicorn + FastAPI），
 * 用 WebView 加载 http://127.0.0.1:port 的前端页面，与 Electron 桌面壳的职责一致。
 */
class MainActivity : Activity() {
    companion object {
        private const val TAG = "DouyinDownloader"
        private const val REQ_LOGIN = 1001
        private const val REQ_STORAGE = 1002
        private const val REQ_FILE_CHOOSER = 1003
        // 抖音 App 包名与深链 scheme
        private const val DOUYIN_PACKAGE = "com.ss.android.ugc.aweme"
        private const val DOUYIN_SCHEME = "snssdk1128"
        private const val BACKEND_TIMEOUT_MS = 60_000L
        private const val MATCH = ViewGroup.LayoutParams.MATCH_PARENT
        private const val WRAP = ViewGroup.LayoutParams.WRAP_CONTENT
    }

    private var webView: WebView? = null
    private var loadingText: TextView? = null
    private var loadingSpinner: StartupSpinnerView? = null
    private var host: AndroidHost? = null
    private var pythonModule: PyObject? = null
    private var pendingFileChooser: ValueCallback<Array<Uri>>? = null
    private var port: Int = 5001
    private var storageRequested = false
    @Volatile
    private var currentDownloadDir: File? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (!Python.isStarted()) {
            Python.start(AndroidPlatform(this))
        }
        host = AndroidHost(this)
        port = findFreePort()

        val root = FrameLayout(this)
        // Android 15 强制全面屏（edge-to-edge），需要自己避开状态栏/刘海，否则页面顶部会被状态栏遮挡
        root.setOnApplyWindowInsetsListener { view, insets ->
            val left: Int
            val top: Int
            val right: Int
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val bars = insets.getInsets(
                    WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()
                )
                left = bars.left
                top = bars.top
                right = bars.right
            } else {
                @Suppress("DEPRECATION")
                left = insets.systemWindowInsetLeft
                @Suppress("DEPRECATION")
                top = insets.systemWindowInsetTop
                @Suppress("DEPRECATION")
                right = insets.systemWindowInsetRight
            }
            // 底部不在这里加内边距：前端已用 env(safe-area-inset-bottom) 预留导航栏空间
            view.setPadding(left, top, right, 0)
            insets
        }
        val web = WebView(this).apply { setBackgroundColor(Color.parseColor("#0B1220")) }
        root.addView(web, FrameLayout.LayoutParams(MATCH, MATCH))
        val loading = buildLoadingView()
        root.addView(loading, FrameLayout.LayoutParams(MATCH, MATCH))
        setContentView(root)
        root.requestApplyInsets()
        webView = web

        // 提前绑定 Python 桥接，供登录/设置等接口调用原生能力
        try {
            Python.getInstance().getModule("android_bridge").callAttr("set_host", host)
        } catch (t: Throwable) {
            Log.e(TAG, "bind android_bridge failed", t)
        }

        // 未授权时申请「所有文件访问权限」，以便把视频保存到公共「下载」目录
        if (!hasStorageAccess()) {
            requestStorageAccess()
        }

        val downloadDir = if (hasStorageAccess()) publicDownloadDir() else fallbackDownloadDir()
        currentDownloadDir = downloadDir

        Thread({
            try {
                downloadDir.mkdirs()
                dataDir().mkdirs()
                copyAssets("frontend/dist", frontendDir())
                val module = Python.getInstance().getModule("android_main")
                pythonModule = module
                module.callAttr(
                    "serve",
                    port,
                    dataDir().absolutePath,
                    frontendDir().absolutePath,
                    downloadDir.absolutePath,
                )
            } catch (t: Throwable) {
                Log.e(TAG, "failed to start python backend", t)
            }
        }, "backend-startup").start()

        Thread({
            val ready = waitForBackend(port, BACKEND_TIMEOUT_MS)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                if (ready) {
                    setupWebView(web)
                    web.loadUrl("http://127.0.0.1:$port/")
                    loading.visibility = View.GONE
                } else {
                    loadingSpinner?.visibility = View.GONE
                    // 启动阶段不显示文案，仅失败时展示错误信息
                    loadingText?.apply {
                        text = "本地服务启动失败，请重新打开应用。\n日志：${File(dataDir(), "downloader.log").absolutePath}"
                        visibility = View.VISIBLE
                    }
                }
            }
        }, "backend-wait").start()
    }

    private fun buildLoadingView(): View {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#0B1220"))
        }
        // 与 PC 端启动页一致的 12 叶片旋转图标，加载时不显示任何文案
        val spinner = StartupSpinnerView(this)
        box.addView(
            spinner,
            LinearLayout.LayoutParams(
                TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, 28f, resources.displayMetrics).toInt(),
                TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, 28f, resources.displayMetrics).toInt(),
            ),
        )
        val text = TextView(this).apply {
            this.text = "正在启动本地服务…"
            setTextColor(Color.parseColor("#E2E8F0"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            gravity = Gravity.CENTER
            setPadding(48, 32, 48, 0)
            visibility = View.GONE
        }
        box.addView(text)
        loadingSpinner = spinner
        loadingText = text
        return box
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView(web: WebView) {
        val settings = web.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.allowFileAccess = false
        settings.setSupportMultipleWindows(true)
        settings.javaScriptCanOpenWindowsAutomatically = true
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE

        web.webChromeClient = object : WebChromeClient() {
            // 支持页面里的 <input type="file">（登录页「导入 JSON」选择 cookies.json）
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?,
            ): Boolean {
                pendingFileChooser?.onReceiveValue(null)
                pendingFileChooser = filePathCallback
                if (filePathCallback == null) return false
                // 统一用系统文件选择器并放开类型，避免部分机型把 cookies.json 过滤掉
                val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                    if (fileChooserParams?.mode == FileChooserParams.MODE_OPEN_MULTIPLE) {
                        putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                    }
                }
                return try {
                    @Suppress("DEPRECATION")
                    startActivityForResult(intent, REQ_FILE_CHOOSER)
                    true
                } catch (t: Throwable) {
                    pendingFileChooser = null
                    filePathCallback.onReceiveValue(null)
                    Toast.makeText(this@MainActivity, "无法打开文件选择器", Toast.LENGTH_SHORT).show()
                    false
                }
            }

            // 前端 target="_blank" / window.open 打开外链时，转交系统浏览器
            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?,
            ): Boolean {
                if (view == null || resultMsg == null) return false
                val transport = resultMsg.obj as? WebView.WebViewTransport ?: return false
                val popup = WebView(this@MainActivity)
                popup.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(v: WebView?, request: WebResourceRequest?): Boolean {
                        request?.url?.let { openExternal(it) }
                        return true
                    }
                }
                transport.webView = popup
                resultMsg.sendToTarget()
                return true
            }
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return false
                if (isLocal(uri)) return false
                openExternal(uri)
                return true
            }
        }
    }

    private fun isLocal(uri: Uri): Boolean {
        val host = uri.host ?: return false
        return host == "127.0.0.1" || host == "localhost" || host == "::1"
    }

    private fun openExternal(uri: Uri) {
        // 抖音相关链接：已安装抖音 App 时优先直接跳转 App，失败再回退系统浏览器
        if (isDouyinUri(uri) && openWithDouyinApp(uri)) return
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (t: Throwable) {
            Toast.makeText(this, "无法打开链接：$uri", Toast.LENGTH_SHORT).show()
        }
    }

    /** 判断是否抖音 App 可处理的链接：douyin.com / iesdouyin.com 网页或 snssdk1128:// 深链 */
    private fun isDouyinUri(uri: Uri): Boolean {
        if (uri.scheme?.lowercase() == DOUYIN_SCHEME) return true
        val scheme = uri.scheme?.lowercase() ?: return false
        if (scheme != "http" && scheme != "https") return false
        val host = uri.host?.lowercase() ?: return false
        return host == "douyin.com" ||
            host.endsWith(".douyin.com") ||
            host == "iesdouyin.com" ||
            host.endsWith(".iesdouyin.com")
    }

    private fun isDouyinInstalled(): Boolean {
        return try {
            @Suppress("DEPRECATION")
            packageManager.getPackageInfo(DOUYIN_PACKAGE, 0)
            true
        } catch (t: Throwable) {
            false
        }
    }

    /**
     * 把抖音网页链接转换为 App 深链：
     * - /video/{id}、/note/{id}（含 /share/ 前缀）→ snssdk1128://aweme/detail/{id}
     * - /user/{sec_uid}（含 /share/ 前缀）→ snssdk1128://user/profile/{sec_uid}
     * 短链（v.douyin.com）或其他页面无法解析出深链时返回 null，由调用方回退。
     */
    private fun buildDouyinDeeplink(uri: Uri): String? {
        if (uri.scheme?.lowercase() == DOUYIN_SCHEME) return uri.toString()
        // discover?modal_id=xxx 等带作品 id 的页面
        val modalId = uri.getQueryParameter("modal_id")
        if (!modalId.isNullOrBlank() && modalId.all { it.isDigit() }) {
            return "$DOUYIN_SCHEME://aweme/detail/$modalId?refer=web"
        }
        val segments = uri.pathSegments.filter { it.isNotBlank() }
        var i = 0
        while (i < segments.size) {
            when (segments[i].lowercase()) {
                "video", "note" -> {
                    val id = segments.getOrNull(i + 1)
                    if (!id.isNullOrBlank() && id.all { it.isDigit() }) {
                        return "$DOUYIN_SCHEME://aweme/detail/$id?refer=web"
                    }
                }
                "user" -> {
                    val secUid = segments.getOrNull(i + 1)
                    if (!secUid.isNullOrBlank()) {
                        return "$DOUYIN_SCHEME://user/profile/$secUid?refer=web"
                    }
                }
            }
            i++
        }
        return null
    }

    /** 优先用抖音 App 打开链接（先试深链，再试让抖音 App 接管原网页链接）；成功返回 true */
    private fun openWithDouyinApp(uri: Uri): Boolean {
        if (!isDouyinInstalled()) return false
        val intents = ArrayList<Intent>(2)
        buildDouyinDeeplink(uri)?.let { link ->
            intents.add(Intent(Intent.ACTION_VIEW, Uri.parse(link)).setPackage(DOUYIN_PACKAGE))
        }
        // 短链/直播等无法拼深链时，交给抖音 App 自己处理该 https 链接
        intents.add(Intent(Intent.ACTION_VIEW, uri).setPackage(DOUYIN_PACKAGE))
        for (intent in intents) {
            try {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                startActivity(intent)
                return true
            } catch (t: Throwable) {
                // 当前方案失败则尝试下一个，最终由调用方回退系统浏览器
            }
        }
        return false
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        val web = webView
        if (web != null && web.canGoBack()) {
            web.goBack()
        } else {
            super.onBackPressed()
        }
    }

    // ---------- 登录 WebView 回调 ----------

    fun startLoginActivity(url: String, requestId: Int) {
        val intent = Intent(this, LoginActivity::class.java).apply {
            putExtra(LoginActivity.EXTRA_URL, url)
            putExtra(LoginActivity.EXTRA_REQUEST_ID, requestId)
        }
        startActivityForResult(intent, REQ_LOGIN)
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        when (requestCode) {
            REQ_LOGIN -> {
                val requestId = data?.getIntExtra(LoginActivity.EXTRA_REQUEST_ID, 0) ?: 0
                if (resultCode == RESULT_OK) {
                    host?.onLoginCookies(requestId, data?.getStringExtra(LoginActivity.EXTRA_COOKIES) ?: "")
                } else {
                    host?.onLoginCancelled(requestId)
                }
            }
            REQ_STORAGE -> {
                if (hasStorageAccess()) {
                    switchToPublicDownloadDir()
                }
            }
            REQ_FILE_CHOOSER -> {
                val callback = pendingFileChooser
                pendingFileChooser = null
                if (callback != null) {
                    val result = if (resultCode == RESULT_OK) {
                        WebChromeClient.FileChooserParams.parseResult(resultCode, data)
                            ?.takeIf { it.isNotEmpty() }
                            ?: data?.data?.let { arrayOf(it) }
                    } else {
                        null
                    }
                    callback.onReceiveValue(result)
                }
            }
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_STORAGE) {
            if (hasStorageAccess()) {
                switchToPublicDownloadDir()
            }
        }
    }

    // ---------- 存储权限与下载目录 ----------

    private fun hasStorageAccess(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Environment.isExternalStorageManager()
        } else {
            checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
        }
    }

    private fun requestStorageAccess() {
        if (storageRequested) return
        storageRequested = true
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Toast.makeText(this, "请允许「所有文件访问」，以便把视频保存到系统「下载」目录", Toast.LENGTH_LONG).show()
                val intent = Intent(
                    Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                    Uri.parse("package:$packageName"),
                )
                startActivityForResult(intent, REQ_STORAGE)
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                requestPermissions(
                    arrayOf(android.Manifest.permission.WRITE_EXTERNAL_STORAGE),
                    REQ_STORAGE,
                )
            }
        } catch (t: Throwable) {
            Log.w(TAG, "request storage access failed", t)
        }
    }

    /** 授权成功后把下载目录从应用私有目录切到公共「下载/DouyinDownloader」 */
    private fun switchToPublicDownloadDir() {
        val target = publicDownloadDir()
        if (currentDownloadDir?.absolutePath == target.absolutePath) return
        Thread({
            try {
                target.mkdirs()
                val module = pythonModule ?: return@Thread
                val applied = module.callAttr("set_download_dir", target.absolutePath).toString()
                currentDownloadDir = target
                runOnUiThread {
                    Toast.makeText(this, "下载目录已切换为：$applied", Toast.LENGTH_LONG).show()
                }
            } catch (t: Throwable) {
                Log.e(TAG, "switch download dir failed", t)
            }
        }, "switch-download-dir").start()
    }

    private fun dataDir(): File = File(filesDir, "data")

    private fun frontendDir(): File = File(filesDir, "frontend/dist")

    private fun publicDownloadDir(): File = File(
        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
        "DouyinDownloader",
    )

    private fun fallbackDownloadDir(): File {
        val base = getExternalFilesDir(null) ?: filesDir
        return File(base, "downloads")
    }

    // ---------- 资源拷贝 / 后端探活 ----------

    /** 把 APK assets 中的前端产物拷贝到应用私有目录，供 Python 的 FileResponse 读取 */
    private fun copyAssets(src: String, dst: File) {
        val children = try {
            assets.list(src)
        } catch (t: Throwable) {
            null
        }
        if (children != null && children.isNotEmpty()) {
            dst.mkdirs()
            for (child in children) {
                copyAssets("$src/$child", File(dst, child))
            }
            return
        }
        try {
            dst.parentFile?.mkdirs()
            assets.open(src).use { input ->
                dst.outputStream().use { output -> input.copyTo(output) }
            }
        } catch (t: Throwable) {
            Log.w(TAG, "skip asset $src: ${t.message}")
        }
    }

    private fun findFreePort(): Int {
        return try {
            ServerSocket(0, 1, InetAddress.getByName("127.0.0.1")).use { it.localPort }
        } catch (t: Throwable) {
            Log.w(TAG, "findFreePort failed, fallback 5001", t)
            5001
        }
    }

    private fun waitForBackend(port: Int, timeoutMs: Long): Boolean {
        val deadline = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < deadline) {
            try {
                val conn = URL("http://127.0.0.1:$port/").openConnection() as HttpURLConnection
                conn.connectTimeout = 1500
                conn.readTimeout = 1500
                conn.requestMethod = "GET"
                val code = conn.responseCode
                conn.disconnect()
                if (code in 200..499) return true
            } catch (t: Throwable) {
                // 后端尚未监听，继续重试
            }
            try {
                Thread.sleep(300)
            } catch (e: InterruptedException) {
                return false
            }
        }
        return false
    }

    override fun onDestroy() {
        pendingFileChooser?.onReceiveValue(null)
        pendingFileChooser = null
        try {
            pythonModule?.callAttr("stop")
        } catch (t: Throwable) {
            Log.w(TAG, "stop python server failed", t)
        }
        webView?.destroy()
        super.onDestroy()
    }
}

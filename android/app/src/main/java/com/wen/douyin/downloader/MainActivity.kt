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
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.JavascriptInterface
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
        private const val REQ_NOTIFICATIONS = 1004
        // 抖音 App 包名与深链 scheme
        private const val DOUYIN_PACKAGE = "com.ss.android.ugc.aweme"
        private const val DOUYIN_SCHEME = "snssdk1128"
        private const val BACKEND_TIMEOUT_MS = 60_000L
        private const val MATCH = ViewGroup.LayoutParams.MATCH_PARENT
        private const val WRAP = ViewGroup.LayoutParams.WRAP_CONTENT
        // 本地记录主题，启动加载页 / WebView 首帧背景与上次主题保持一致，避免浅色主题启动闪黑
        private const val PREFS_NAME = "app_settings"
        private const val KEY_DARK_MODE = "dark_mode"
        private const val COLOR_DARK_BG = "#0A0A0A"
        private const val COLOR_LIGHT_BG = "#FAFAFA"
        // 系统通知点击跳转：Intent extra 携带 H5 目标页面 key，前端通过 window.__navigateTo 切换
        const val EXTRA_NAVIGATE = "extra_navigate"
        const val NAVIGATE_DOWNLOADS = "downloads"
    }

    private var webView: WebView? = null
    private var rootView: FrameLayout? = null
    // 状态栏高度（CSS px），由 WindowInsets 更新，通过 JS 桥接交给网页侧做上边距
    private var statusBarHeightCss: Float = 0f
    // 已推送给当前 WebView 的状态栏高度，避免 insets 重复回调时反复执行 JS
    private var webStatusBarHeightCss: Float = -1f
    // 最近一次 insets 回调拿到的状态栏高度（px），WebView 延迟创建后用它补推送
    private var statusBarTopPx: Int = 0
    // 后台启动 Python / 后端失败标记：让等待线程立即结束，不必干等超时
    @Volatile
    private var backendFailed = false
    private var loadingView: View? = null
    private var loadingDismissed = false
    private var loadingText: TextView? = null
    private var loadingSpinner: StartupSpinnerView? = null
    private var host: AndroidHost? = null
    private var pythonModule: PyObject? = null
    private var pendingFileChooser: ValueCallback<Array<Uri>>? = null
    private var port: Int = 5001
    private var storageRequested = false
    private var initialDarkMode: Boolean = true
    @Volatile
    private var currentDownloadDir: File? = null
    // 通知点击跳转的目标页面（H5 菜单 key）：等前端就绪后再分发给网页侧
    @Volatile
    private var pendingNavigate: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        initialDarkMode = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
            .getBoolean(KEY_DARK_MODE, true)
        // 内容铺满整个屏幕（含状态栏后面的区域），顶部留白交给网页侧按状态栏高度预留
        applyEdgeToEdge()

        // 启动阶段主线程只做轻量的 UI 构建就立刻返回，让首帧（加载动画）尽快画出来；
        // Python 运行时、WebView 初始化与后端服务全部挪到后台/之后执行（见 startBackend）。
        // 注意：Application 已改为轻量的 App，不再由 PyApplication 在 Application.onCreate
        // 里同步 Python.start()，否则主线程会在首帧前被堵住数秒，只剩主题背景色的空窗口。
        val root = FrameLayout(this)
        rootView = root
        // 顶部不再由原生加内边距：WebView 直接铺到状态栏后面，页面顶栏的玻璃背景可以延伸过去；
        // 状态栏高度通过 JS 桥接同步给网页，由页面自己给顶部内容加上边距，避免被状态栏遮挡
        root.setOnApplyWindowInsetsListener { view, insets ->
            val left: Int
            val top: Int
            val right: Int
            val bottom: Int
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val bars = insets.getInsets(
                    WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()
                )
                left = bars.left
                top = bars.top
                right = bars.right
                bottom = bars.bottom
            } else {
                @Suppress("DEPRECATION")
                left = insets.systemWindowInsetLeft
                @Suppress("DEPRECATION")
                top = insets.systemWindowInsetTop
                @Suppress("DEPRECATION")
                right = insets.systemWindowInsetRight
                @Suppress("DEPRECATION")
                bottom = insets.systemWindowInsetBottom
            }
            // 左右留给刘海/挖孔；Android 15 起底部导航栏由前端 env(safe-area-inset-bottom) 预留，
            // 低版本仍在原生侧预留底部导航栏，避免底部 Tab 被系统手势条/按键栏压住
            val bottomPad = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) 0 else bottom
            view.setPadding(left, 0, right, bottomPad)
            statusBarTopPx = top
            updateStatusBarHeight(top)
            insets
        }
        val loading = buildLoadingView()
        loadingView = loading
        root.addView(loading, FrameLayout.LayoutParams(MATCH, MATCH))
        setContentView(root)
        applyStatusBarStyle(initialDarkMode)
        root.requestApplyInsets()

        host = AndroidHost(this)
        port = findFreePort()

        // 从通知点进来：带上目标页面，等前端首帧就绪后跳转到对应页面（如下载页）
        intent?.getStringExtra(EXTRA_NAVIGATE)?.let { pendingNavigate = it }

        // 未授权时申请「所有文件访问权限」，以便把视频保存到公共「下载」目录
        if (!hasStorageAccess()) {
            requestStorageAccess()
        }

        // Android 13+ 申请通知权限：下载进度需要展示在系统通知栏
        requestNotificationPermissionIfNeeded()

        val downloadDir = if (hasStorageAccess()) publicDownloadDir() else fallbackDownloadDir()
        currentDownloadDir = downloadDir
        // 内置的 Android 版 ffmpeg 以原生库形式打包，安装时解包到 nativeLibraryDir，可直接执行
        val ffmpegPath = File(applicationInfo.nativeLibraryDir, "libffmpeg_exec.so")
            .takeIf { it.isFile }
            ?.absolutePath
            ?: ""

        startBackend(downloadDir, ffmpegPath)
    }

    /** Android 13+ 需要运行时申请通知权限，下载进度才能显示在通知栏 */
    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        val granted = checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
        if (!granted) {
            try {
                requestPermissions(
                    arrayOf(android.Manifest.permission.POST_NOTIFICATIONS),
                    REQ_NOTIFICATIONS,
                )
            } catch (t: Throwable) {
                Log.w(TAG, "request notification permission failed", t)
            }
        }
    }

    /**
     * 在后台线程启动 Python 运行时与内置 FastAPI 后端，端口探活成功后再创建 WebView 加载前端。
     * 这些工作都耗时较长，全部移出 onCreate，保证加载动画先显示出来。
     */
    private fun startBackend(downloadDir: File, ffmpegPath: String) {
        Thread({
            try {
                // Chaquopy 运行时首次加载要解包标准库与依赖，耗时可达数秒，必须放在后台线程
                if (!Python.isStarted()) {
                    Python.start(AndroidPlatform(applicationContext))
                }
                // 提前绑定 Python 桥接，供登录/设置等接口调用原生能力
                Python.getInstance().getModule("android_bridge").callAttr("set_host", host)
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
                    ffmpegPath,
                )
            } catch (t: Throwable) {
                Log.e(TAG, "failed to start python backend", t)
                backendFailed = true
            }
        }, "backend-startup").start()

        Thread({
            val ready = waitForBackend(port, BACKEND_TIMEOUT_MS)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                if (ready) {
                    val web = ensureWebView()
                    setupWebView(web)
                    web.loadUrl("http://127.0.0.1:$port/")
                    // 加载页不在这里立即隐藏：此时 WebView 还没完成首帧绘制，
                    // 提前隐藏会露出空白/浅色底色；等前端首帧就绪后通过 AndroidBridge.notifyReady() 关闭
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

    /**
     * 延迟创建 WebView：WebView 首次初始化（加载系统 WebView 实现）本身也要几百毫秒，
     * 放到加载页已经显示出来之后再做，避免拖慢首帧。
     * 创建后插在容器最底层，加载页继续盖在它上面，直到前端首帧就绪。
     */
    private fun ensureWebView(): WebView {
        webView?.let { return it }
        val web = WebView(this).apply { setBackgroundColor(pageBackgroundColor()) }
        rootView?.addView(web, 0, FrameLayout.LayoutParams(MATCH, MATCH))
        webView = web
        // WebView 里还没写过状态栏高度：用最近一次 insets 的值补推给网页
        webStatusBarHeightCss = -1f
        updateStatusBarHeight(statusBarTopPx)
        return web
    }

    private fun pageBackgroundColor(): Int =
        Color.parseColor(if (initialDarkMode) COLOR_DARK_BG else COLOR_LIGHT_BG)

    private fun buildLoadingView(): View {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(pageBackgroundColor())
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
            setTextColor(Color.parseColor(if (initialDarkMode) "#E2E8F0" else "#334155"))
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

    /** 隐藏启动加载页（只执行一次），等前端首帧绘制完成后再调用 */
    private fun hideLoading() {
        if (loadingDismissed) return
        val view = loadingView ?: return
        loadingDismissed = true
        view.animate().alpha(0f).setDuration(180L).withEndAction {
            view.visibility = View.GONE
        }.start()
        // 冷启动从通知进入：前端首帧已就绪，此时再跳转目标页面
        dispatchPendingNavigate()
    }

    /**
     * 应用已在前台/后台存活时点击通知（singleTask 会走 onNewIntent）：
     * 记录目标页面并立即分发给 H5；若 WebView 还没就绪（仍在启动加载页），
     * 只先记录，等 hideLoading 后统一分发。
     */
    @Deprecated("Deprecated in Java")
    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        val target = intent?.getStringExtra(EXTRA_NAVIGATE) ?: return
        pendingNavigate = target
        if (loadingDismissed && !isFinishing && !isDestroyed) dispatchPendingNavigate()
    }

    /** 把待跳转的目标页面交给 H5 侧切换（前端已注册 window.__navigateTo） */
    private fun dispatchPendingNavigate() {
        val target = pendingNavigate ?: return
        val web = webView ?: return
        pendingNavigate = null
        val escaped = target.replace("\\", "\\\\").replace("'", "\\'")
        web.evaluateJavascript(
            "(function(){try{return window.__navigateTo?window.__navigateTo('$escaped'):null}catch(e){return null}})()",
            null,
        )
    }

    /** 开启全面屏：页面内容可以绘制到状态栏/导航栏后面（Android 15 起系统强制如此，低版本主动开启） */
    @Suppress("DEPRECATION")
    private fun applyEdgeToEdge() {
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
        } else {
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                )
        }
        // 状态栏透明，让页面内容在状态栏后面可见
        window.statusBarColor = Color.TRANSPARENT
    }

    /** 跟随前端主题切换状态栏图标明暗：深色主题用浅色图标，浅色主题用深色图标 */
    private fun applyStatusBarStyle(dark: Boolean) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val controller: WindowInsetsController = window.insetsController ?: return
            val light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
            controller.setSystemBarsAppearance(if (dark) 0 else light, light)
        } else {
            @Suppress("DEPRECATION")
            val current = window.decorView.systemUiVisibility
            @Suppress("DEPRECATION")
            val light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = if (dark) current and light.inv() else current or light
        }
    }

    /**
     * 把状态栏高度（CSS px）同步给网页：页面顶栏会延伸到状态栏后面，
     * 再用 --status-bar-height 作为上边距，避免标题/按钮被状态栏遮挡。
     */
    private fun updateStatusBarHeight(topPx: Int) {
        val cssPx = topPx / resources.displayMetrics.density
        statusBarHeightCss = cssPx
        val web = webView ?: return
        if (cssPx == webStatusBarHeightCss) return
        webStatusBarHeightCss = cssPx
        val js = "document.documentElement.style.setProperty('--status-bar-height','${cssPx}px')"
        web.post {
            if (!isFinishing && !isDestroyed) web.evaluateJavascript(js, null)
        }
    }

    /** 供网页侧调用的原生桥接：首帧就绪通知、状态栏高度与主题联动 */
    private inner class AppBridge {
        @JavascriptInterface
        fun notifyReady() {
            runOnUiThread { hideLoading() }
        }

        /** 状态栏高度（CSS px），网页侧用于给顶部内容预留上边距 */
        @JavascriptInterface
        fun getStatusBarHeight(): Float = statusBarHeightCss

        /** 同步前端主题：dark=true 表示深色主题，状态栏图标用浅色；同时本地持久化供下次启动使用 */
        @JavascriptInterface
        fun setDarkMode(dark: Boolean) {
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putBoolean(KEY_DARK_MODE, dark)
                .apply()
            runOnUiThread { applyStatusBarStyle(dark) }
        }

        /** H5 退出确认框里点了「确认」：退出应用回到桌面 */
        @JavascriptInterface
        fun confirmExit() {
            runOnUiThread {
                if (!isFinishing && !isDestroyed) performExit()
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView(web: WebView) {
        web.addJavascriptInterface(AppBridge(), "AndroidBridge")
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
        // 禁用 WebView 的缩放（双击 / 捏合 / 缩放按钮），移动端布局由页面自身控制
        settings.setSupportZoom(false)
        settings.builtInZoomControls = false
        settings.displayZoomControls = false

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

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                // 兜底：前端若因脚本异常没上报就绪，页面加载完成后也关闭加载页，避免一直转圈
                view?.postDelayed({
                    if (!isFinishing && !isDestroyed) hideLoading()
                }, 1500L)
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
     * - /user/{sec_uid}：主页深链需要数字 uid，网页链接只有 sec_uid，前端会在链接后附加
     *   ?uid=xxx，据此拼出 snssdk1128://user/profile/{uid}；缺少 uid 时返回 null，由调用方
     *   把原始 https 主页链接交给抖音 App（App Links），失败再回退系统浏览器。
     * 短链（v.douyin.com）或其他页面无法解析出深链时也返回 null，由调用方回退。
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
                    // 主页深链参数是数字 uid（传 sec_uid 只会停在空白主页），优先取前端附加的 ?uid=
                    val uidParam = uri.getQueryParameter("uid")?.trim().orEmpty()
                    val uid = if (uidParam.isNotEmpty()) uidParam else segments.getOrNull(i + 1)?.trim().orEmpty()
                    if (uid.isNotEmpty() && uid.all { it.isDigit() }) {
                        return "$DOUYIN_SCHEME://user/profile/$uid?refer=web&needlaunchlog=1"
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
        if (web == null) {
            exitFromBack()
            return
        }
        // 先交给网页侧处理：关闭播放页 / 应用内返回上一页；返回 false 表示已在最外层，退出 App
        web.evaluateJavascript(
            "(function(){try{return window.__handleAndroidBack?window.__handleAndroidBack():null}catch(e){return null}})()"
        ) { result ->
            if (isFinishing || isDestroyed) return@evaluateJavascript
            when (result) {
                "true" -> Unit
                "false" -> exitFromBack()
                else -> {
                    if (web.canGoBack()) web.goBack() else exitFromBack()
                }
            }
        }
    }

    /**
     * 已在最外层页面按返回键：通知 H5 页面弹出退出确认框（确认/取消都在网页侧渲染）。
     * 网页未就绪（如还在加载页）时 WebView 为空，直接退出。
     */
    private fun exitFromBack() {
        if (isFinishing || isDestroyed) return
        val web = webView
        if (web == null) {
            performExit()
            return
        }
        web.evaluateJavascript(
            "(function(){try{return window.__requestExitConfirm?window.__requestExitConfirm():null}catch(e){return null}})()"
        ) { result ->
            // 网页侧没有注册退出确认回调（理论不会发生，兜底）：直接退出
            if (result == "null" && !isFinishing && !isDestroyed) performExit()
        }
    }

    private fun performExit() {
        @Suppress("DEPRECATION")
        super.onBackPressed()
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
            // 后台启动已失败时无需继续等（否则要空等满 60 秒才提示错误）
            if (backendFailed) return false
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

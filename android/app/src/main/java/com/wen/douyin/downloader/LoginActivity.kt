package com.wen.douyin.downloader

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.ViewGroup
import android.view.WindowInsets
import android.webkit.ConsoleMessage
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener

/**
 * 应用内抖音登录页（替代桌面端的 Selenium + Chrome）。
 *
 * 加载 www.douyin.com，用户完成扫码/手机号登录后，
 * 轮询 CookieManager 检测到 sessionid 即回传 Cookie JSON 并关闭。
 */
class LoginActivity : Activity() {
    companion object {
        const val EXTRA_URL = "url"
        const val EXTRA_REQUEST_ID = "request_id"
        const val EXTRA_COOKIES = "cookies"
        private const val POLL_INTERVAL_MS = 500L
        private const val LOGIN_COOKIE_URL = "https://www.douyin.com"
        private val LOGIN_COOKIE_KEYS = setOf("sessionid", "sessionid_ss")

        // 强制桌面端 UA：抖音会按 UA / 视口把移动端 WebView 重定向到 m.douyin.com，
        // 移动页不提供扫码登录，只有 PC 网页版才有二维码。
        private const val DESKTOP_UA =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

        // 桌面版布局基准宽度：取 WebView 宽视口默认的 980px（桌面 UA 下仍是 PC 版页面），
        // 这样页面按 980 排版后由 WebView 整体缩放到屏幕宽度，不会被最小缩放比钳制导致右侧被截断
        private const val DESKTOP_VIEWPORT_WIDTH = 980

        @Volatile
        var current: LoginActivity? = null
    }

    private var requestId = 0
    private var finished = false
    private var stableCount = 0
    private lateinit var webView: WebView
    private val handler = Handler(Looper.getMainLooper())

    private val pollRunnable = object : Runnable {
        override fun run() {
            if (finished) return
            val cookieStr = CookieManager.getInstance().getCookie(LOGIN_COOKIE_URL)
            if (hasLoginCookie(cookieStr)) {
                stableCount++
                if (stableCount >= 2) {
                    deliverCookies(cookieStr!!)
                    return
                }
            } else {
                stableCount = 0
            }
            handler.postDelayed(this, POLL_INTERVAL_MS)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        current = this
        requestId = intent.getIntExtra(EXTRA_REQUEST_ID, 0)
        val url = intent.getStringExtra(EXTRA_URL) ?: "https://www.douyin.com/"

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0B1220"))
        }
        // Android 15 强制全面屏（edge-to-edge），需要自己避开状态栏/导航栏，否则标题栏会压在状态栏下面
        root.setOnApplyWindowInsetsListener { view, insets ->
            val top: Int
            val bottom: Int
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val bars = insets.getInsets(
                    WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()
                )
                top = bars.top
                bottom = bars.bottom
            } else {
                @Suppress("DEPRECATION")
                top = insets.systemWindowInsetTop
                @Suppress("DEPRECATION")
                bottom = insets.systemWindowInsetBottom
            }
            view.setPadding(0, top, 0, bottom)
            insets
        }
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(16), dp(8), dp(8), dp(8))
        }
        val title = TextView(this).apply {
            text = "登录抖音（桌面版 · 完成后自动返回）"
            setTextColor(Color.parseColor("#E2E8F0"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val cancel = Button(this).apply {
            text = "取消"
            setOnClickListener { cancelAndFinish() }
        }
        bar.addView(title)
        bar.addView(cancel)
        root.addView(bar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

        webView = WebView(this)
        WebView.setWebContentsDebuggingEnabled(true)
        root.addView(webView, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        setContentView(root)
        root.requestApplyInsets()

        setupWebView()
        // 每次登录都从干净的 Cookie 开始，避免残留旧账号登录态
        CookieManager.getInstance().removeAllCookies(null)
        CookieManager.getInstance().flush()
        handler.postDelayed({
            if (!finished) webView.loadUrl(url)
        }, 150L)
        handler.postDelayed(pollRunnable, 1500L)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView() {
        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        settings.javaScriptCanOpenWindowsAutomatically = true
        // 关键：伪装成桌面 Chrome，避免抖音把登录页重定向到移动版
        settings.userAgentString = DESKTOP_UA
        // 桌面站没有移动端 viewport，按桌面宽度排版并缩放适配屏幕，同时允许双指缩放查看二维码
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.setSupportZoom(true)
        settings.builtInZoomControls = true
        settings.displayZoomControls = false
        settings.setSupportMultipleWindows(false)

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)
        webView.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(consoleMessage: ConsoleMessage): Boolean {
                Log.i("DyLogin", consoleMessage.message())
                return true
            }
        }
        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                // 兜底：若仍被跳转到移动域名，改回桌面域名
                val desktop = toDesktopUrl(request?.url) ?: return false
                view?.loadUrl(desktop)
                return true
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                // 尽早伪装成桌面浏览器，避免页面首屏把 WebView 识别成 Android 设备
                // （识别为移动设备时，登录弹窗只给「验证码登录/密码登录」，不提供扫码登录）
                view?.evaluateJavascript(SPOOF_DESKTOP_JS, null)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                // 再次改写环境特征，保证 SPA 初始化时看到的是桌面端
                view?.evaluateJavascript(SPOOF_DESKTOP_JS, null)
                // 桌面站没有 viewport meta，WebView 默认按 980px 宽排版；
                // 注入桌面宽度并持续守卫（抖音 SPA 路由切换时会改写/删除 viewport），
                // 保证页面始终按 980px PC 布局整体缩放到屏幕宽度（含右上角「登录」按钮与二维码弹窗）
                view?.evaluateJavascript(DESKTOP_VIEWPORT_JS, null)
                // 自动点开顶部「登录」入口，直接弹出扫码登录窗口（弹窗已弹出/已登录则不动）
                startAutoOpenLogin()
            }
        }
    }

    /** 980px 桌面布局完整显示到屏幕宽度所需的缩放比（屏幕宽(px)/密度/980） */
    private fun fitScale(): Float {
        val metrics = resources.displayMetrics
        return metrics.widthPixels / metrics.density / DESKTOP_VIEWPORT_WIDTH
    }

    /**
     * 把 WebView 的 JS 环境伪装成桌面 Chrome：
     * 只改 UA 字符串不够，navigator.userAgentData / platform / maxTouchPoints 仍会暴露 Android，
     * 抖音据此把登录弹窗渲染成“验证码登录/密码登录”，不显示扫码登录入口。
     */
    private val SPOOF_DESKTOP_JS: String
        get() = "(function(){try{" +
            "var brands=[{brand:'Chromium',version:'131'},{brand:'Google Chrome',version:'131'},{brand:'Not_A Brand',version:'24'}];" +
            "var full=[{brand:'Chromium',version:'131.0.0.0'},{brand:'Google Chrome',version:'131.0.0.0'},{brand:'Not_A Brand',version:'24.0.0.0'}];" +
            "var uad={brands:brands,mobile:false,platform:'Windows'," +
            "getHighEntropyValues:function(){return Promise.resolve({brands:brands,fullVersionList:full,mobile:false,platform:'Windows'," +
            "platformVersion:'10.0.0',architecture:'x86',bitness:'64',model:'',uaFullVersion:'131.0.0.0',wow64:false});}," +
            "toJSON:function(){return {brands:brands,mobile:false,platform:'Windows'};}};" +
            "Object.defineProperty(Navigator.prototype,'userAgentData',{get:function(){return uad;},configurable:true});" +
            "Object.defineProperty(Navigator.prototype,'platform',{get:function(){return 'Win32';},configurable:true});" +
            "Object.defineProperty(Navigator.prototype,'maxTouchPoints',{get:function(){return 0;},configurable:true});" +
            "}catch(e){}})()"

    /** 把 viewport meta 固定为 width=980；用 MutationObserver + 定时器防止被页面脚本覆盖 */
    private val DESKTOP_VIEWPORT_JS: String
        get() {
            val scaleStr = String.format(java.util.Locale.US, "%.4f", fitScale())
            return "(function(){var W=$DESKTOP_VIEWPORT_WIDTH,FIT=$scaleStr;" +
                "var C='width='+W+', initial-scale='+FIT;" +
                "function apply(){var m=document.querySelector('meta[name=viewport]');" +
                "if(!m){m=document.createElement('meta');m.name='viewport';" +
                "(document.head||document.documentElement).appendChild(m);}" +
                "if(m.getAttribute('content')!==C){m.setAttribute('content',C);}}" +
                "apply();" +
                "if(!window.__dyViewportGuard){window.__dyViewportGuard=true;" +
                "try{new MutationObserver(apply).observe(document.head||document.documentElement," +
                "{childList:true,subtree:true,attributes:true,attributeFilter:['content']});}catch(e){}" +
                "setInterval(apply,1000);}})()"
        }

    /**
     * 自动点开登录弹窗：轮询页面探测「登录弹窗是否已打开」以及顶部「登录」入口的可见坐标。
     * 不用 JS click —— 抖音最终渲染出的登录入口是 DIV，脚本 click 不触发它的 React 处理逻辑，
     * 只有真实触摸事件才有效，所以这里由原生侧向 WebView 注入触摸事件。
     * 检测到弹窗打开就停止；用户手动关掉后也不会再弹回。每个页面生命周期最多尝试约 90 秒、点击 30 次
     * （页面首屏/水合可能很慢，期间入口点击无效，需要等它真正可交互）。
     */
    private var autoOpenRunnable: Runnable? = null
    private var autoOpenToken = 0

    private fun stopAutoOpenLogin() {
        autoOpenToken++
        autoOpenRunnable?.let { handler.removeCallbacks(it) }
        autoOpenRunnable = null
    }

    private fun startAutoOpenLogin() {
        stopAutoOpenLogin()
        val token = autoOpenToken
        var tries = 0
        var taps = 0
        var lastTapAt = 0L
        val runnable = object : Runnable {
            override fun run() {
                if (finished || token != autoOpenToken) return
                if (tries >= 100) {
                    Log.i("DyLogin", "[dyAutoLogin] give up, taps=$taps")
                    return
                }
                tries++
                try {
                    webView.evaluateJavascript(AUTO_OPEN_PROBE_JS) { raw ->
                        if (finished || token != autoOpenToken) return@evaluateJavascript
                        val payload = decodeJsString(raw) ?: return@evaluateJavascript
                        try {
                            val obj = JSONObject(payload)
                            if (obj.optBoolean("modal", false)) {
                                Log.i("DyLogin", "[dyAutoLogin] modal open, stop, tries=$tries")
                                stopAutoOpenLogin()
                                return@evaluateJavascript
                            }
                            val tap = obj.optJSONArray("tap")
                            val now = SystemClock.uptimeMillis()
                            if (tap != null && taps < 30 && now - lastTapAt > 1800L) {
                                taps++
                                lastTapAt = now
                                val scale = obj.optDouble("scale", 1.0).toFloat()
                                val density = resources.displayMetrics.density
                                val x = (tap.optDouble(0, 0.0) * scale * density).toFloat()
                                val y = (tap.optDouble(1, 0.0) * scale * density).toFloat()
                                tapWebView(x, y)
                                Log.i("DyLogin", "[dyAutoLogin] tap #$taps at ($x, $y) scale=$scale")
                            }
                        } catch (e: Exception) {
                            Log.i("DyLogin", "[dyAutoLogin] probe parse error: ${e.message}")
                        }
                    }
                } catch (e: Exception) {
                    Log.i("DyLogin", "[dyAutoLogin] probe failed: ${e.message}")
                }
                if (autoOpenRunnable === this && token == autoOpenToken) handler.postDelayed(this, 900L)
            }
        }
        autoOpenRunnable = runnable
        handler.postDelayed(runnable, 1400L)
    }

    /** 向 WebView 注入一次真实触摸点击（DOWN + 60ms 后 UP），坐标是 WebView 视图坐标 */
    private fun tapWebView(x: Float, y: Float) {
        try {
            val downTime = SystemClock.uptimeMillis()
            val down = MotionEvent.obtain(downTime, downTime, MotionEvent.ACTION_DOWN, x, y, 0)
            webView.dispatchTouchEvent(down)
            down.recycle()
            handler.postDelayed({
                if (finished) return@postDelayed
                val up = MotionEvent.obtain(downTime, SystemClock.uptimeMillis(), MotionEvent.ACTION_UP, x, y, 0)
                webView.dispatchTouchEvent(up)
                up.recycle()
            }, 60L)
        } catch (e: Exception) {
            Log.i("DyLogin", "[dyAutoLogin] tap failed: ${e.message}")
        }
    }

    /** evaluateJavascript 回调拿到的是 JSON 字符串字面量，这里还原成 JS 返回的字符串 */
    private fun decodeJsString(raw: String?): String? {
        if (raw.isNullOrBlank() || raw == "null") return null
        return try {
            JSONTokener(raw).nextValue() as? String
        } catch (e: Exception) {
            null
        }
    }

    /**
     * 探测脚本：返回 { modal: 登录弹窗是否已打开, tap: [x, y] 登录入口中心点(相对可视视口的 CSS 像素), scale: 可视视口缩放 }。
     * 只在入口位于可视区域内、未被其他元素遮挡时才返回坐标。
     */
    private val AUTO_OPEN_PROBE_JS: String
        get() = "(function(){try{" +
            "var vv=window.visualViewport;" +
            "var t=(document.body&&document.body.innerText)||'';" +
            "var modal=t.indexOf('扫码登录')>=0||t.indexOf('验证码登录')>=0||" +
            "t.indexOf('密码登录')>=0||t.indexOf('手机号登录')>=0;" +
            "var out={modal:modal,tap:null,scale:vv?vv.scale:1};" +
            "if(!modal&&document.body){" +
            "var ox=vv?vv.offsetLeft:0,oy=vv?vv.offsetTop:0;" +
            "var sw=vv?vv.width:window.innerWidth,sh=vv?vv.height:window.innerHeight;" +
            "var groups=['button','[role=\"button\"],a','div,span'];" +
            "for(var g=0;g<groups.length&&!out.tap;g++){" +
            "var list=document.querySelectorAll(groups[g]);" +
            "for(var i=0;i<list.length;i++){var el=list[i];" +
            "var x=(el.innerText||el.textContent||'').replace(/[\\s\\n\\r]+/g,'');" +
            "if(x!=='登录'&&x!=='登录/注册'&&x!=='立即登录')continue;" +
            "var r=el.getBoundingClientRect();if(r.width<8||r.height<8)continue;" +
            "var cx=r.left+r.width/2-ox,cy=r.top+r.height/2-oy;" +
            "if(cx<0||cy<0||cx>sw||cy>sh)continue;if(cy>180)continue;" +
            "var top=document.elementFromPoint(cx,cy);" +
            "if(!top||!(el.contains(top)||top.contains(el)))continue;" +
            "out.tap=[Math.round(cx*10)/10,Math.round(cy*10)/10];break;}" +
            "}" +
            "}" +
            "return JSON.stringify(out);}catch(e){return JSON.stringify({modal:false,tap:null,scale:1,err:String(e)});}})()"

    /** 把 m.douyin.com 等移动域名改写为 www.douyin.com，其他地址返回 null 不处理 */
    private fun toDesktopUrl(uri: Uri?): String? {
        val host = uri?.host?.lowercase() ?: return null
        if (host != "m.douyin.com" && host != "m.iesdouyin.com") return null
        val builder = uri.buildUpon().authority("www.douyin.com")
        return builder.toString()
    }

    private fun hasLoginCookie(cookieStr: String?): Boolean {
        if (cookieStr.isNullOrEmpty()) return false
        for (item in cookieStr.split(";")) {
            val idx = item.indexOf('=')
            if (idx <= 0) continue
            val name = item.substring(0, idx).trim()
            if (name in LOGIN_COOKIE_KEYS) return true
        }
        return false
    }

    private fun deliverCookies(cookieStr: String) {
        if (finished) return
        finished = true
        handler.removeCallbacks(pollRunnable)
        stopAutoOpenLogin()
        val cookies = JSONArray()
        for (item in cookieStr.split(";")) {
            val idx = item.indexOf('=')
            if (idx <= 0) continue
            val name = item.substring(0, idx).trim()
            val value = item.substring(idx + 1).trim()
            if (name.isNotEmpty()) {
                cookies.put(JSONObject().put("name", name).put("value", value))
            }
        }
        val payload = JSONObject().put("status", "ok").put("cookies", cookies).toString()
        val data = Intent().apply {
            putExtra(EXTRA_REQUEST_ID, requestId)
            putExtra(EXTRA_COOKIES, payload)
        }
        setResult(RESULT_OK, data)
        finish()
    }

    private fun cancelAndFinish() {
        if (finished) return
        finished = true
        handler.removeCallbacks(pollRunnable)
        stopAutoOpenLogin()
        setResult(RESULT_CANCELED, Intent().putExtra(EXTRA_REQUEST_ID, requestId))
        finish()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        cancelAndFinish()
    }

    override fun onDestroy() {
        stopAutoOpenLogin()
        handler.removeCallbacksAndMessages(null)
        try {
            CookieManager.getInstance().flush()
        } catch (_: Exception) {
        }
        if (::webView.isInitialized) {
            webView.destroy()
        }
        if (current === this) current = null
        super.onDestroy()
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density + 0.5f).toInt()
}

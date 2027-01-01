import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import type { Swiper as SwiperClass } from "swiper"

import { Header } from "@/components/Header"
import { HeaderSlotProvider } from "@/components/HeaderSlot"
import { Sidebar, type MenuKey } from "@/components/Sidebar"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { FetchPage } from "@/components/FetchPage"
import { FavoritesPage } from "@/components/FavoritesPage"
import { SettingsPage } from "@/components/SettingsPage"
import { UrlDownloadPage } from "@/components/UrlDownloadPage"
import { LikesPage } from "@/components/LikesPage"
import { FollowingPage } from "@/components/FollowingPage"
import { DownloadPanel } from "@/components/DownloadPanel"
import { DownloadsPage } from "@/components/DownloadsPage"
import { MobileTabBar } from "@/components/MobileTabBar"
import { MobileRootCarousel } from "@/components/MobileRootCarousel"
import { MorePage } from "@/components/MorePage"
import { VideoPreview } from "@/components/VideoPreview"
import { LoadingOverlay } from "@/components/LoadingOverlay"
import { BackToTopButton } from "@/components/BackToTopButton"
import { Toaster, toast } from "@/components/ui/toast"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { LoginModal } from "@/components/LoginModal"

import { useTheme } from "@/hooks/useTheme"
import { useIsMobile } from "@/hooks/use-mobile"
import { api } from "@/lib/api"
import { getPageScrollEl } from "@/lib/page-scroll"
import { cn } from "@/lib/utils"
import type { Favorite, FetchMode, FollowingUser, UserInfo, Video } from "@/lib/types"

interface Task {
  task_id: string
  video: Video
  status: string
  progress: number
  message: string
  /** 下载完成后的文件绝对路径（由后端任务状态返回） */
  video_path?: string | null
}

const MENU_KEYS: MenuKey[] = [
  "fetch",
  "favorites",
  "downloads",
  "settings",
  "likes",
  "following",
  "link",
  "more",
]

// 最外层页面（底部 Tab / 侧边栏顶层入口），在这些页面按返回键才退出 App
const ROOT_MENUS: MenuKey[] = ["more", "downloads", "settings"]

const ACTIVE_MENU_STORAGE_KEY = "active-menu"
const SIDEBAR_COLLAPSED_STORAGE_KEY = "sidebar-collapsed"
const MOBILE_MEDIA_QUERY = "(max-width: 767px)"

function readSidebarOpen(): boolean {
  if (typeof window === "undefined") return true
  return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) !== "true"
}

// 比较用户主页链接时忽略首尾空格与末尾斜杠
const normalizeUserUrl = (value: string) => value.trim().replace(/\/+$/, "")

function readInitialMenu(): MenuKey {
  if (typeof window === "undefined") return "more"
  const fromHash = window.location.hash.replace(/^#\/?/, "")
  const saved = window.localStorage.getItem(ACTIVE_MENU_STORAGE_KEY)
  const validHash = (MENU_KEYS as string[]).includes(fromHash) ? (fromHash as MenuKey) : null
  const validSaved = saved && (MENU_KEYS as string[]).includes(saved) ? (saved as MenuKey) : null

  // 移动端保持原逻辑：首页是「更多」入口页，fetch 属于内层页面
  if (window.matchMedia(MOBILE_MEDIA_QUERY).matches) {
    if (fromHash === "fetch") return "more"
    if (validHash) return validHash
    if (saved === "fetch") return "more"
    if (validSaved) return validSaved
    return "more"
  }

  // PC 端：首次打开（无 hash 记录）直接进入 #fetch 首页；地址栏 #fetch 也直接进入获取作品页
  if (validHash) return validHash
  if (validSaved) return validSaved === "more" ? "fetch" : validSaved
  return "fetch"
}

export default function App() {
  const { theme, toggleTheme } = useTheme()
  const isMobile = useIsMobile()

  const [activeMenu, setActiveMenu] = useState<MenuKey>(readInitialMenu)
  const [sidebarOpen, setSidebarOpen] = useState(readSidebarOpen)
  const [headerSlot, setHeaderSlot] = useState<HTMLDivElement | null>(null)
  const [headerSubSlot, setHeaderSubSlot] = useState<HTMLDivElement | null>(null)

  useEffect(() => {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(!sidebarOpen))
  }, [sidebarOpen])
  // 页面缓存：访问过的菜单保持挂载，切换时只隐藏不卸载
  const [visitedMenus, setVisitedMenus] = useState<Set<MenuKey>>(
    () => new Set<MenuKey>([readInitialMenu()])
  )
  const [cacheVersion, setCacheVersion] = useState(0)
  const scrollPositions = useRef<Partial<Record<MenuKey, number>>>({})
  const pendingScrollTop = useRef<number | null>(null)

  // 将当前菜单写入地址栏 hash 与 localStorage，刷新后仍停留在当前页面
  useEffect(() => {
    window.localStorage.setItem(ACTIVE_MENU_STORAGE_KEY, activeMenu)
    const targetHash = `#${activeMenu}`
    if (window.location.hash !== targetHash) {
      window.history.replaceState(null, "", targetHash)
    }
  }, [activeMenu])

  const activeMenuRef = useRef(activeMenu)
  activeMenuRef.current = activeMenu
  const navStackRef = useRef<MenuKey[]>([activeMenu])
  const navTransitionTokenRef = useRef(0)
  const rootSwiperRef = useRef<SwiperClass | null>(null)

  type NavDirection = "forward" | "back" | "tab"

  function commitMenu(key: MenuKey) {
    if (key !== activeMenuRef.current) {
      scrollPositions.current[activeMenuRef.current] = window.scrollY
      pendingScrollTop.current = scrollPositions.current[key] ?? 0
      setActiveMenu(key)
    }
    setVisitedMenus((prev) => (prev.has(key) ? prev : new Set(prev).add(key)))
  }

  // 启动一次 View Transition，并记录 token 用于并发切换时只清理最新一次过渡的标记属性
  function startNavTransition(
    commit: () => void,
    direction: NavDirection
  ): { token: number; finished: Promise<void> } | null {
    const startViewTransition = (
      document as Document & {
        startViewTransition?: (callback: () => void) => { finished: Promise<void> }
      }
    ).startViewTransition
    if (typeof startViewTransition !== "function") return null
    const token = ++navTransitionTokenRef.current
    const root = document.documentElement
    root.dataset.navDirection = direction
    const transition = startViewTransition.call(document, () => {
      flushSync(commit)
    })
    const finished = transition.finished
      .catch(() => {})
      .finally(() => {
        if (navTransitionTokenRef.current === token) {
          delete root.dataset.navDirection
        }
      })
    return { token, finished }
  }

  function goToMenu(key: MenuKey, direction: NavDirection = "forward") {
    if (key === activeMenuRef.current) {
      commitMenu(key)
      return
    }
    const isMobileViewport = window.matchMedia("(max-width: 767px)").matches
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (!isMobileViewport || reduceMotion) {
      commitMenu(key)
      return
    }
    // 移动端页面切换：优先用 View Transitions 实现原生式的进入/退出滑动过渡
    if (startNavTransition(() => commitMenu(key), direction)) return
    // 旧 WebView 不支持 View Transitions 时，对主内容区做进入动画兜底
    commitMenu(key)
    const main = document.querySelector("main")
    if (main && typeof main.animate === "function") {
      const frames: Keyframe[] =
        direction === "forward"
          ? [{ transform: "translateX(100%)" }, { transform: "translateX(0)" }]
          : direction === "back"
            ? [
                { transform: "translateX(-25%)", opacity: 0.85 },
                { transform: "translateX(0)", opacity: 1 },
              ]
            : [{ opacity: 0 }, { opacity: 1 }]
      main.animate(frames, {
        duration: 280,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      })
    }
  }

  // 普通页面跳转：压入页面栈，返回键时回到上一页
  function switchMenu(key: MenuKey) {
    if (key !== activeMenuRef.current) {
      const stack = navStackRef.current
      if (stack[stack.length - 1] !== key) stack.push(key)
    }
    goToMenu(key, "forward")
  }

  // 切换最外层页面：重置页面栈，避免返回键在 Tab 之间来回跳
  function switchRootMenu(key: MenuKey, direction: NavDirection = "tab") {
    navStackRef.current = [key]
    goToMenu(key, direction)
  }

  // 轮播翻页（手势拖动或点击 Tab）：只切换激活页与页面挂载状态。
  // 移动端轮播内每页各自独立滚动，不需要也不应改动窗口滚动位置
  function handleCarouselSlideChange(key: MenuKey) {
    navStackRef.current = [key]
    if (key === activeMenuRef.current) return
    pendingScrollTop.current = null
    activeMenuRef.current = key
    setActiveMenu(key)
    setVisitedMenus((prev) => (prev.has(key) ? prev : new Set(prev).add(key)))
  }

  // 底部 Tab 切换：移动端由根页面轮播接管，点击后像轮播图一样滑到目标页
  // （跨多个 Tab 时会连续滑过中间的页面）
  function switchTab(key: MenuKey) {
    if (key === activeMenuRef.current) return
    const toIdx = ROOT_MENUS.indexOf(key)
    const swiper = rootSwiperRef.current
    const isMobileViewport = window.matchMedia("(max-width: 767px)").matches
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (
      isMobileViewport &&
      ROOT_MENUS.includes(activeMenuRef.current) &&
      toIdx >= 0 &&
      swiper
    ) {
      navStackRef.current = [key]
      const distance = Math.max(1, Math.abs(toIdx - swiper.activeIndex))
      // 每多跨一页多给一点时间，整体仍像一次连续滑动
      swiper.slideTo(toIdx, reduceMotion ? 0 : 300 + Math.min(distance - 1, 1) * 140)
      return
    }
    const fromIdx = ROOT_MENUS.indexOf(activeMenuRef.current)
    const dir: NavDirection =
      fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx
        ? toIdx > fromIdx
          ? "forward"
          : "back"
        : "tab"
    navStackRef.current = [key]
    goToMenu(key, dir)
  }

  // 当前页面的容器类名：非当前页隐藏
  const pageClass = (key: MenuKey, extra?: string) => {
    if (activeMenu !== key) return "hidden"
    return cn(extra)
  }

  // 切换菜单后恢复该页面之前的滚动位置
  useLayoutEffect(() => {
    if (pendingScrollTop.current === null) return
    const top = pendingScrollTop.current
    pendingScrollTop.current = null
    window.scrollTo(0, top)
  }, [activeMenu])

  const [url, setUrl] = useState("")
  const [fetchMode, setFetchMode] = useState<FetchMode>("user")
  const [videos, setVideos] = useState<Video[]>([])
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [favorites, setFavorites] = useState<Favorite[]>([])

  const [currentCursor, setCurrentCursor] = useState(0)
  const [currentUrl, setCurrentUrl] = useState("")
  const [hasMore, setHasMore] = useState(false)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const loadingMoreRef = useRef(false)
  const [fetchingAll, setFetchingAll] = useState(false)
  // 获取全部中途取消/失败后保留断点，按钮显示「继续获取」
  const [fetchAllPaused, setFetchAllPaused] = useState(false)
  const fetchAllResumeRef = useRef<{
    url: string
    cursor: number
    seen: Set<string>
    collected: Video[]
  } | null>(null)
  const fetchAllCancelRef = useRef(false)
  // 每次开始获取新用户作品时递增，用于丢弃上一个用户尚未返回的旧请求结果
  const fetchTokenRef = useRef(0)

  const [tasks, setTasks] = useState<Record<string, Task>>({})
  const [downloadPanelOpen, setDownloadPanelOpen] = useState(false)
  const statusTimer = useRef<number | null>(null)
  // 当前正在轮询的任务 ID 集合（重试失败任务时会把新任务追加进来）
  const pollIdsRef = useRef<Set<string>>(new Set())
  const taskVideoRef = useRef<Record<string, Video>>({})
  const [downloadedMap, setDownloadedMap] = useState<Record<string, string>>({})

  const [loading, setLoading] = useState(false)
  const [loadingText, setLoadingText] = useState("")
  // 增量刷新（只检查新增作品）：不显示全屏加载层、不清空当前列表
  const [refreshing, setRefreshing] = useState(false)
  const refreshingRef = useRef(false)

  const [previewVideo, setPreviewVideo] = useState<Video | null>(null)
  const previewVideoRef = useRef<Video | null>(null)
  previewVideoRef.current = previewVideo

  // Android 实体返回键：优先关闭播放页 / 应用内返回上一页，最外层才交给原生退出
  useEffect(() => {
    window.__handleAndroidBack = () => {
      if (window.history.state?.mobilePlayer) {
        window.history.back()
        return true
      }
      if (previewVideoRef.current) {
        setPreviewVideo(null)
        return true
      }
      const stack = navStackRef.current
      if (stack.length > 1) {
        stack.pop()
        goToMenu(stack[stack.length - 1], "back")
        return true
      }
      if (!ROOT_MENUS.includes(activeMenuRef.current)) {
        navStackRef.current = ["more"]
        goToMenu("more", "back")
        return true
      }
      return false
    }
    return () => {
      delete window.__handleAndroidBack
    }
  }, [])

  // Android 最外层按返回键：原生层不再用系统弹窗，改为通知 H5 弹出退出确认框
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false)
  useEffect(() => {
    window.__requestExitConfirm = () => {
      setExitConfirmOpen(true)
      return true
    }
    return () => {
      delete window.__requestExitConfirm
    }
  }, [])

  // Android 系统通知点击跳转：原生层等前端就绪后把目标菜单传进来，切换到对应页面
  useEffect(() => {
    window.__navigateTo = (menu: string) => {
      const key = menu as MenuKey
      if (key === activeMenuRef.current) return
      // 底部 Tab 页像点击 Tab 一样滑过去；子页面则压入页面栈（返回键可回原页面）
      if (ROOT_MENUS.includes(key)) switchTab(key)
      else switchMenu(key)
    }
    return () => {
      delete window.__navigateTo
    }
  }, [])

  // 用户登录态
  const [user, setUser] = useState<UserInfo | null>(null)
  const [loggedIn, setLoggedIn] = useState(false)
  const [authChecking, setAuthChecking] = useState(true)
  const [loginOpen, setLoginOpen] = useState(false)
  const [loggingIn, setLoggingIn] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [isAndroid, setIsAndroid] = useState(false)
  const loginCancelledRef = useRef(false)
  const loginAttemptRef = useRef(0)

  const showToast = useCallback(
    (message: string, type: "info" | "success" | "error" = "info") => {
      const id = toast.add({ title: message, type, timeout: 3000 })
      // 兜底：确保弹窗 3 秒后自动关闭
      window.setTimeout(() => toast.close(id), 3000)
    },
    []
  )

  const loadFavorites = useCallback(async () => {
    try {
      const data = await api.getFavorites()
      if (data.success) setFavorites(data.favorites)
    } catch {
      /* ignore */
    }
  }, [])

  const handleCacheCleared = useCallback(() => {
    setDownloadedMap({})
    setVideos([])
    fetchAllResumeRef.current = null
    setFetchAllPaused(false)
    setSelectedIds(new Set())
    setCurrentUrl("")
    setCurrentCursor(0)
    setHasMore(false)
    setPreviewVideo(null)
    scrollPositions.current = {}
    pendingScrollTop.current = null
    setVisitedMenus(new Set<MenuKey>([activeMenu]))
    setCacheVersion((v) => v + 1)
    loadFavorites()
  }, [activeMenu, loadFavorites])

  // ===== 登录态检查（首次打开）=====
  const checkAuth = useCallback(async () => {
    setAuthChecking(true)
    try {
      const data = await api.getUserInfo()
      if (data.success) {
        setUser(data)
        setLoggedIn(true)
        setLoginOpen(false)
      } else {
        setLoggedIn(false)
        setUser(null)
        setLoginOpen(true)
      }
    } catch {
      setLoggedIn(false)
      setUser(null)
      setLoginOpen(true)
    } finally {
      setAuthChecking(false)
    }
  }, [])

  useEffect(() => {
    checkAuth()
  }, [checkAuth])

  // 识别运行平台：Android 端显示“粘贴 Cookie 导入”兜底入口
  useEffect(() => {
    api
      .getPlatform()
      .then((data) => {
        const android = data.platform === "android"
        setIsAndroid(android)
        // 在根节点标记平台，供 CSS 针对 Android WebView 做样式适配（如 toast 高度）
        document.documentElement.classList.toggle("platform-android", android)
      })
      .catch(() => {
        /* ignore */
      })
  }, [])

  // 登录成功后将网页标题与图标改为用户昵称和头像
  useEffect(() => {
    document.title = user?.nickname || "抖音视频下载器"
    const oldLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    const newLink = document.createElement("link")
    newLink.rel = "icon"
    if (user?.avatar) {
      newLink.href = user.avatar
    } else {
      newLink.type = "image/svg+xml"
      newLink.href = "/favicon.svg"
    }
    if (oldLink) oldLink.replaceWith(newLink)
    else document.head.appendChild(newLink)
  }, [user])

  // 登录成功后加载收藏
  useEffect(() => {
    if (loggedIn) loadFavorites()
  }, [loggedIn, loadFavorites])

  // 清理轮询
  useEffect(() => {
    return () => {
      if (statusTimer.current) clearInterval(statusTimer.current)
    }
  }, [])

  // ===== 登录操作 =====
  async function handleAutoLogin() {
    if (loggingIn) return
    const attempt = ++loginAttemptRef.current
    loginCancelledRef.current = false
    setLoggingIn(true)
    try {
      const data = await api.autoLogin()
      if (attempt !== loginAttemptRef.current) return
      if (data.success) {
        showToast("登录成功！", "success")
        await checkAuth()
      } else if (!loginCancelledRef.current) {
        showToast(data.message || "登录失败", "error")
      }
    } catch {
      if (attempt === loginAttemptRef.current && !loginCancelledRef.current) {
        showToast("自动登录请求失败", "error")
      }
    } finally {
      if (attempt === loginAttemptRef.current) setLoggingIn(false)
    }
  }

  // 取消登录：立即回到“扫码登录”上一步（弹窗保持打开），并让后端停止等待、关闭浏览器
  async function handleCancelLogin() {
    const attempt = loginAttemptRef.current
    loginCancelledRef.current = true
    if (attempt === loginAttemptRef.current) {
      setLoggingIn(false)
    }
    try {
      await api.cancelLogin()
    } catch {
      /* ignore */
    }
  }

  // 关闭登录弹窗（切换用户时点「取消」）：作废进行中的登录尝试并通知后端停止扫码
  async function handleDismissLogin() {
    loginCancelledRef.current = true
    loginAttemptRef.current += 1
    setLoggingIn(false)
    setLoginOpen(false)
    try {
      await api.cancelLogin()
    } catch {
      /* ignore */
    }
  }

  // 粘贴 Cookie 导入（Android 端兜底登录）：成功后刷新登录态，失败由弹窗展示原因
  async function handleImportCookies(cookieText: string) {
    try {
      const data = await api.importCookies(cookieText)
      if (data.success) {
        showToast(data.message || "Cookie 导入成功！", "success")
        await checkAuth()
      }
      return { success: data.success, message: data.message || "" }
    } catch {
      return { success: false, message: "导入请求失败，请重试" }
    }
  }

  async function handleReadClipboard() {
    try {
      return await api.readClipboard()
    } catch {
      return { success: false, message: "读取剪贴板失败" }
    }
  }

  // ===== 退出登录 / 切换用户 =====
  async function handleLogout() {
    if (loggingOut) return
    setLoggingOut(true)
    try {
      const data = await api.logout()
      if (data.success) {
        showToast("已退出登录", "success")
        fetchTokenRef.current += 1
        fetchAllCancelRef.current = true
        fetchAllResumeRef.current = null
        setFetchAllPaused(false)
        setUser(null)
        setLoggedIn(false)
        setFavorites([])
        setVideos([])
        setSelectedIds(new Set())
        // 清除页面缓存，避免切换账号后看到上一个账号的数据
        scrollPositions.current = {}
        pendingScrollTop.current = null
        setVisitedMenus(new Set<MenuKey>(["more"]))
        setCacheVersion((v) => v + 1)
        switchRootMenu("more", "back")
        window.scrollTo(0, 0)
        setLoginOpen(true)
      } else {
        showToast(data.message || "退出失败", "error")
      }
    } catch {
      showToast("退出登录失败", "error")
    } finally {
      setLoggingOut(false)
    }
  }

  function handleSwitchUser() {
    // 切换用户 = 退出登录后重新弹登录框
    setLoginOpen(true)
    switchRootMenu("settings")
  }

  // ===== 核心获取逻辑 =====
  // 清空当前获取结果并作废所有未完成的请求，避免切换用户 / 模式时旧数据残留
  const resetFetchResults = useCallback(() => {
    fetchTokenRef.current += 1
    fetchAllCancelRef.current = true
    fetchAllResumeRef.current = null
    setFetchingAll(false)
    setFetchAllPaused(false)
    setVideos([])
    setSelectedIds(new Set())
    setCurrentUrl("")
    setCurrentCursor(0)
    setHasMore(false)
  }, [])

  const doFetch = useCallback(
    async (fetchUrl: string, cursor: number, mode: FetchMode) => {
      // 新的一次获取（cursor=0）时作废旧请求，并立即清空上一个用户的作品
      if (cursor === 0) resetFetchResults()
      const token = fetchTokenRef.current
      setLoading(true)
      setLoadingText(
        mode === "single"
          ? "正在解析视频，请稍候..."
          : cursor === 0
            ? "正在获取视频列表，请稍候..."
            : "正在加载更多视频..."
      )
      try {
        const data = await api.fetchVideos(fetchUrl, cursor, mode)
        // 期间已切换到其他用户，丢弃该旧结果，避免视频混在一起
        if (token !== fetchTokenRef.current) return
        if (data.success && data.videos) {
          if (cursor === 0) {
            setVideos(data.videos)
            setSelectedIds(new Set())
            setCurrentUrl(fetchUrl)
          } else {
            setVideos((prev) => {
              const seen = new Set(prev.map((v) => v.id))
              const fresh = data.videos!.filter((v) => !seen.has(v.id))
              return fresh.length > 0 ? [...prev, ...fresh] : prev
            })
            // 暂停期间滚动加载了更多：同步进断点，保证继续获取时不丢数据
            if (fetchAllResumeRef.current) {
              const r = fetchAllResumeRef.current
              const fresh = data.videos.filter((v) => !r.seen.has(v.id))
              fresh.forEach((v) => r.seen.add(v.id))
              r.collected = [...r.collected, ...fresh]
              r.cursor = data.cursor || 0
            }
          }
          setCurrentCursor(data.cursor || 0)
          setHasMore(data.has_more || false)
        } else {
          showToast(data.message || "获取失败", "error")
        }
      } catch {
        if (token === fetchTokenRef.current) showToast("网络请求失败", "error")
      } finally {
        if (token === fetchTokenRef.current) setLoading(false)
      }
    },
    [resetFetchResults, showToast]
  )

  // 增量刷新：只拉取第一页，检查是否有新增作品。
  // 有新增则插到列表最前面，已有作品（含下载状态/顺序）保留，不清空列表、不弹全屏加载层。
  async function refreshIncremental(targetUrl: string): Promise<void> {
    if (refreshingRef.current) return
    if (!loggedIn) {
      showToast("请先登录", "error")
      setLoginOpen(true)
      return
    }
    refreshingRef.current = true
    setRefreshing(true)
    const token = fetchTokenRef.current
    const requestUrl = normalizeUserUrl(targetUrl)
    try {
      const data = await api.fetchVideos(targetUrl, 0, "user")
      // 期间已切换到其他用户 / 清空了列表，丢弃本次结果
      if (token !== fetchTokenRef.current || normalizeUserUrl(currentUrl) !== requestUrl) return
      if (!data.success || !data.videos) {
        showToast(data.message || "刷新失败", "error")
        return
      }
      const existingIds = new Set(videos.map((v) => v.id))
      const fresh = data.videos.filter((v) => !existingIds.has(v.id))
      if (fresh.length === 0) {
        showToast("已是最新，没有新增作品", "success")
        return
      }
      setVideos((prev) => {
        const seen = new Set(prev.map((v) => v.id))
        const add = fresh.filter((v) => !seen.has(v.id))
        if (add.length === 0) return prev
        return [...add, ...prev]
      })
      showToast(`发现 ${fresh.length} 个新作品`, "success")
    } catch {
      if (token === fetchTokenRef.current) showToast("网络请求失败", "error")
    } finally {
      refreshingRef.current = false
      setRefreshing(false)
    }
  }

  async function fetchVideos() {
    if (!loggedIn) {
      showToast("请先登录", "error")
      setLoginOpen(true)
      return
    }
    if (!url.trim()) {
      showToast(fetchMode === "single" ? "请输入视频链接" : "请输入博主主页链接", "error")
      return
    }
    const targetUrl = url.trim()
    // 当前列表就是这个用户：只做增量检查，不重新获取全部
    const sameUserLoaded =
      fetchMode === "user" &&
      videos.length > 0 &&
      currentUrl !== "" &&
      normalizeUserUrl(currentUrl) === normalizeUserUrl(targetUrl)
    if (sameUserLoaded) {
      await refreshIncremental(targetUrl)
      return
    }
    await doFetch(targetUrl, 0, fetchMode)
  }

  async function loadMoreVideos() {
    // 用 ref 立即加锁，避免连续滚动事件在 state 更新前重复发起同一游标请求
    if (loadingMoreRef.current || fetchingAll || !hasMore || !currentUrl) return
    loadingMoreRef.current = true
    setIsLoadingMore(true)
    try {
      await doFetch(currentUrl, currentCursor, "user")
    } finally {
      loadingMoreRef.current = false
      setIsLoadingMore(false)
    }
  }

  // 一键顺序拉取全部分页，默认仍保留滚动分页加载
  async function fetchAllVideos() {
    if (!loggedIn) {
      showToast("请先登录", "error")
      setLoginOpen(true)
      return
    }
    const targetUrl = url.trim()
    if (!targetUrl) {
      showToast("请输入博主主页链接", "error")
      return
    }
    if (fetchMode === "single" || fetchingAll) return

    // 同一链接上次中断过，或页面已有该链接的数据：保留已获取的作品，从当前进度继续往下获取
    const pausedResume =
      fetchAllPaused && fetchAllResumeRef.current?.url === targetUrl
        ? fetchAllResumeRef.current
        : null
    const pageResume =
      !pausedResume && videos.length > 0 && currentUrl === targetUrl
        ? {
            url: targetUrl,
            cursor: currentCursor,
            seen: new Set(videos.map((v) => v.id)),
            collected: videos,
          }
        : null
    const resume = pausedResume || pageResume

    // 没有可继续的数据时才清空上一个用户的作品
    const token = ++fetchTokenRef.current
    fetchAllCancelRef.current = false
    setFetchAllPaused(false)
    if (!resume) {
      fetchAllResumeRef.current = null
      setVideos([])
      setSelectedIds(new Set())
      setCurrentUrl("")
      setCurrentCursor(0)
      setHasMore(false)
    }
    setFetchingAll(true)
    setLoading(true)
    setLoadingText("正在获取全部作品，请稍候...")
    let cursor = resume ? resume.cursor : 0
    let collected: Video[] = resume ? resume.collected : []
    const seen = resume ? resume.seen : new Set<string>()
    try {
      let more = true
      let failedMessage = ""
      let cancelled = false
      let emptyPages = 0
      if (resume) {
        setVideos(collected)
        setCurrentUrl(targetUrl)
        setLoadingText(`正在继续获取，已获取 ${collected.length} 个...`)
      }
      while (more && !fetchAllCancelRef.current && token === fetchTokenRef.current) {
        const data = await api.fetchVideos(targetUrl, cursor, "user")
        if (fetchAllCancelRef.current || token !== fetchTokenRef.current) {
          cancelled = true
          break
        }
        if (!data.success || !data.videos) {
          failedMessage = data.message || "获取失败"
          break
        }
        const fresh = data.videos.filter((v) => !seen.has(v.id))
        fresh.forEach((v) => seen.add(v.id))
        collected = [...collected, ...fresh]
        if (collected.length > 0) setVideos(collected)
        if (cursor === 0 && !resume) {
          setVideos(collected)
          setCurrentUrl(targetUrl)
          setSelectedIds(new Set())
        }
        setCurrentCursor(data.cursor || 0)
        // 空页 + has_more 仍为 true 时继续用新游标翻页，但限制连续空页次数避免死循环
        if (data.videos.length === 0 && data.has_more) {
          emptyPages += 1
        } else {
          emptyPages = 0
        }
        const nextMore =
          Boolean(data.has_more) &&
          Boolean(data.cursor) &&
          data.cursor !== cursor &&
          (!data.videos.length ? emptyPages < 3 : true)
        setHasMore(nextMore)
        more = nextMore
        cursor = data.cursor || 0
        if (more) {
          setLoadingText(`正在获取全部作品，已获取 ${collected.length} 个...`)
          await new Promise((resolve) => window.setTimeout(resolve, 200))
        }
      }
      if (token !== fetchTokenRef.current) {
        // 已切换到其他用户的获取，静默结束，不覆盖新结果
      } else if (cancelled || fetchAllCancelRef.current) {
        // 保存断点：已获取的作品和游标都保留，按钮变为「继续获取」
        fetchAllResumeRef.current = { url: targetUrl, cursor, seen, collected }
        setFetchAllPaused(true)
        showToast(`已取消获取，当前共加载 ${collected.length} 个作品`)
      } else if (failedMessage) {
        // 失败也保留断点，可点击继续获取
        fetchAllResumeRef.current = { url: targetUrl, cursor, seen, collected }
        setFetchAllPaused(true)
        if (collected.length === 0) {
          showToast(failedMessage, "error")
        } else {
          showToast(`已获取 ${collected.length} 个作品，后续获取失败：${failedMessage}`, "error")
        }
      } else {
        fetchAllResumeRef.current = null
        setFetchAllPaused(false)
      }
    } catch {
      if (token === fetchTokenRef.current) {
        fetchAllResumeRef.current = { url: targetUrl, cursor, seen, collected }
        setFetchAllPaused(true)
        showToast("网络请求失败", "error")
      }
    } finally {
      if (token === fetchTokenRef.current) {
        fetchAllCancelRef.current = false
        setLoading(false)
        setFetchingAll(false)
      }
    }
  }

  function cancelFetchAll() {
    fetchAllCancelRef.current = true
  }

  function handleModeChange(mode: FetchMode) {
    if (mode === fetchMode) return
    setFetchMode(mode)
    // 切换识别模式时清空上一模式的结果，并作废旧请求
    resetFetchResults()
  }

  // 仅把当前获取结果恢复为默认（未获取用户链接）状态，不动任何缓存
  function clearVideos() {
    resetFetchResults()
    setUrl("")
  }

  // 滚动加载监听：移动端监听轮播内获取作品页自己的滚动容器，桌面端监听窗口滚动
  useEffect(() => {
    if (!hasMore || fetchingAll || activeMenu !== "fetch") return
    const scrollEl = getPageScrollEl("fetch")
    const onScroll = () => {
      const scrollTop = scrollEl
        ? scrollEl.scrollTop
        : window.scrollY || document.documentElement.scrollTop
      const viewportHeight = scrollEl ? scrollEl.clientHeight : window.innerHeight
      const contentHeight = scrollEl ? scrollEl.scrollHeight : document.documentElement.scrollHeight
      if (scrollTop + viewportHeight >= contentHeight - 800) {
        loadMoreVideos()
      }
    }
    if (scrollEl) scrollEl.addEventListener("scroll", onScroll, { passive: true })
    else window.addEventListener("scroll", onScroll)
    return () => {
      if (scrollEl) scrollEl.removeEventListener("scroll", onScroll)
      else window.removeEventListener("scroll", onScroll)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasMore, currentCursor, currentUrl, isLoadingMore, fetchingAll, activeMenu, isMobile])

  function toggleSelect(video: Video) {
    if (video.downloaded) return
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(video.id)) next.delete(video.id)
      else next.add(video.id)
      return next
    })
  }

  function selectAll() {
    setSelectedIds(new Set(videos.filter((v) => !v.downloaded).map((v) => v.id)))
  }

  function deselectAll() {
    setSelectedIds(new Set())
  }

  function markDownloaded(ids: string[]) {
    if (ids.length === 0) return
    const d = new Date()
    const pad = (n: number) => String(n).padStart(2, "0")
    const now = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    setVideos((prev) =>
      prev.map((v) => (ids.includes(v.id) && !v.downloaded ? { ...v, downloaded: true, download_time: now } : v))
    )
    setSelectedIds((prev) => {
      const next = new Set(prev)
      ids.forEach((id) => next.delete(id))
      return next.size === prev.size ? prev : next
    })
    setDownloadedMap((prev) => {
      const next = { ...prev }
      ids.forEach((id) => {
        if (!next[id]) next[id] = now
      })
      return next
    })
  }

  // ===== 下载 =====
  // openPanel=false：仅后台创建任务并轮询进度，不弹出下载进度面板（用于播放弹窗内下载，避免遮挡播放）
  async function startDownloads(list: Video[], options: { openPanel?: boolean } = {}): Promise<boolean> {
    const { openPanel = true } = options
    if (!loggedIn) {
      showToast("请先登录", "error")
      setLoginOpen(true)
      return false
    }
    if (list.length === 0) return false
    try {
      const data = await api.download(list)
      if (data.success) {
        showToast(data.message, "success")
        const newTasks: Record<string, Task> = {}
        const videoByTask: Record<string, Video> = {}
        data.tasks.forEach((t) => {
          const v = list.find((v) => v.id === t.video_id)
          if (v) {
            newTasks[t.task_id] = {
              task_id: t.task_id,
              video: v,
              status: "pending",
              progress: 0,
              message: "准备中...",
            }
            videoByTask[t.task_id] = v
          }
        })
        taskVideoRef.current = videoByTask
        setTasks(newTasks)
        if (openPanel) setDownloadPanelOpen(true)
        pollDownloadStatus(data.tasks.map((t) => t.task_id), true)
        return true
      }
      showToast(data.message || "下载失败", "error")
      return false
    } catch {
      showToast("下载请求失败", "error")
      return false
    }
  }

  // 重新下载失败的抖音任务：保留已完成的任务，仅替换失败的任务记录
  async function retryDownloads(taskIds: string[]): Promise<boolean> {
    const failed = taskIds
      .map((id) => tasks[id])
      .filter((task): task is Task => Boolean(task) && task.status === "error")
    if (failed.length === 0) {
      showToast("没有需要重试的失败任务", "error")
      return false
    }
    if (!loggedIn) {
      showToast("请先登录", "error")
      setLoginOpen(true)
      return false
    }
    try {
      const data = await api.download(failed.map((task) => task.video))
      if (!data.success) {
        showToast(data.message || "重试失败", "error")
        return false
      }
      const newTasks: Record<string, Task> = {}
      const newVideos: Record<string, Video> = {}
      const replacedOldIds = new Set<string>()
      data.tasks.forEach((t) => {
        const source = failed.find((task) => task.video.id === t.video_id)
        if (source) {
          newTasks[t.task_id] = {
            task_id: t.task_id,
            video: source.video,
            status: "pending",
            progress: 0,
            message: "准备中...",
          }
          newVideos[t.task_id] = source.video
          replacedOldIds.add(source.task_id)
        }
      })
      if (Object.keys(newTasks).length === 0) {
        showToast("重试失败", "error")
        return false
      }
      taskVideoRef.current = { ...taskVideoRef.current, ...newVideos }
      setTasks((prev) => {
        const next = { ...prev }
        replacedOldIds.forEach((id) => delete next[id])
        return { ...next, ...newTasks }
      })
      showToast(`已重新开始下载 ${Object.keys(newTasks).length} 个失败视频`, "success")
      pollDownloadStatus(Object.keys(newTasks))
      return true
    } catch {
      showToast("重试请求失败", "error")
      return false
    }
  }

  async function downloadSelected() {
    if (selectedIds.size === 0) {
      showToast("请先选择要下载的视频", "error")
      return
    }
    const selectedVideos = videos.filter((v) => selectedIds.has(v.id) && !v.downloaded)
    await startDownloads(selectedVideos)
  }

  // 预览弹窗里的单个视频下载：与批量下载走同一接口，目录按 @用户名_#抖音号_#UID 复用/创建
  // 下载在后台进行：播放弹窗保持打开、视频继续播放，不弹出下载进度面板遮挡画面
  async function downloadSingle(video: Video): Promise<boolean> {
    return startDownloads([video], { openPanel: false })
  }

  async function syncDownloadStatus(taskIds: string[]): Promise<boolean> {
    try {
      const data = await api.downloadStatus(taskIds)
      if (!data.success) return false
      let allDone = true
      setTasks((prev) => {
        const next = { ...prev }
        Object.keys(data.statuses).forEach((tid) => {
          if (next[tid]) {
            next[tid] = {
              ...next[tid],
              status: data.statuses[tid].status,
              progress: data.statuses[tid].progress,
              message: data.statuses[tid].message,
              video_path: data.statuses[tid].video_path ?? next[tid].video_path ?? null,
            }
          }
        })
        return next
      })
      const completedIds: string[] = []
      Object.entries(data.statuses).forEach(([tid, s]) => {
        if (s.status === "completed") {
          const v = taskVideoRef.current[tid]
          if (v) completedIds.push(v.id)
        } else if (s.status !== "error") {
          allDone = false
        }
      })
      markDownloaded(completedIds)
      return allDone
    } catch {
      return false
    }
  }

  function pollDownloadStatus(taskIds: string[], reset = false) {
    if (reset) {
      pollIdsRef.current = new Set(taskIds)
    } else {
      taskIds.forEach((id) => pollIdsRef.current.add(id))
    }
    // 已在轮询中：下一个 tick 会自动带上新增的任务 ID
    if (statusTimer.current) return
    statusTimer.current = window.setInterval(async () => {
      const ids = Array.from(pollIdsRef.current)
      if (ids.length === 0) return
      const allDone = await syncDownloadStatus(ids)
      if (allDone) {
        if (statusTimer.current) {
          clearInterval(statusTimer.current)
          statusTimer.current = null
        }
        pollIdsRef.current.clear()
        setSelectedIds(new Set())
      }
    }, 1000)
  }

  function closeDownloadPanel() {
    setDownloadPanelOpen(false)
  }

  // ===== 其他操作 =====
  async function openDownloads() {
    try {
      await api.openDownloads()
    } catch {
      showToast("打开目录失败", "error")
    }
  }

  // 点击已完成的下载任务：跳转到文件所在位置（桌面端在资源管理器中选中文件，Android 端打开文件所在文件夹）
  async function openFileLocation(path?: string | null) {
    if (!path) {
      showToast("未找到文件路径", "error")
      return
    }
    try {
      const data = await api.openPath(path)
      if (!data.success) {
        showToast(data.message || "打开文件位置失败", "error")
      }
    } catch {
      showToast("打开文件位置失败", "error")
    }
  }

  async function removeFavorite(index: number) {
    try {
      const data = await api.removeFavorite(index)
      if (data.success) {
        showToast("已取消收藏", "success")
        await loadFavorites()
      }
    } catch {
      /* ignore */
    }
  }

  function handleSelectFavorite(fav: Favorite) {
    setUrl(fav.url)
    if (fetchMode !== "user") setFetchMode("user")
    // 先同步清空上一个用户的作品，再切页加载，避免加载期间旧数据残留
    resetFetchResults()
    switchMenu("fetch")
    doFetch(fav.url, 0, "user")
  }

  function handleOpenUserWorks(user: FollowingUser) {
    const profileUrl =
      user.homepage || (user.sec_uid ? `https://www.douyin.com/user/${user.sec_uid}` : "")
    if (!profileUrl) {
      showToast("该用户没有主页链接", "error")
      return
    }
    openAuthorWorks(profileUrl)
  }

  function openAuthorWorks(homepage: string) {
    const targetUrl = homepage.trim()
    setUrl(targetUrl)
    const sameUser =
      fetchMode === "user" &&
      videos.length > 0 &&
      currentUrl !== "" &&
      normalizeUserUrl(currentUrl) === normalizeUserUrl(targetUrl)
    if (sameUser) {
      // 相同用户：保留已获取的数据回到获取作品页，只增量检查有没有新增作品
      switchMenu("fetch")
      void refreshIncremental(targetUrl)
      return
    }
    if (fetchMode !== "user") setFetchMode("user")
    // 不同用户：先同步清空旧用户数据并作废未完成请求，再回到获取作品页，避免加载前旧数据残留
    resetFetchResults()
    scrollPositions.current.fetch = 0
    pendingScrollTop.current = 0
    switchMenu("fetch")
    window.scrollTo(0, 0)
    getPageScrollEl("fetch")?.scrollTo({ top: 0 })
    doFetch(targetUrl, 0, "user")
  }

  function handleOpenAuthorWorks(video: Video) {
    if (!video.author_homepage) {
      showToast("该作者没有主页链接", "error")
      return
    }
    openAuthorWorks(video.author_homepage)
  }

  // 底部悬浮 Tab 栏只在这几个最外层页面显示
  const showMobileTabBar = ROOT_MENUS.includes(activeMenu)
  // 移动端处于最外层页面时由轮播承载，外部 Header 不再渲染
  const mobileCarouselActive = isMobile && showMobileTabBar
  const activeHeaderSlot = mobileCarouselActive ? null : headerSlot
  const activeHeaderSubSlot = mobileCarouselActive ? null : headerSubSlot

  const fetchPageContent = (
    <FetchPage
      active={activeMenu === "fetch"}
      url={url}
      mode={fetchMode}
      onModeChange={handleModeChange}
      onUrlChange={setUrl}
      onFetch={fetchVideos}
      onFetchAll={fetchAllVideos}
      fetchingAll={fetchingAll}
      refreshing={refreshing}
      showFetchAll={hasMore || fetchingAll || fetchAllPaused}
      fetchAllPaused={fetchAllPaused}
      onSelectAll={selectAll}
      onDeselectAll={deselectAll}
      onClear={clearVideos}
      onDownload={downloadSelected}
      selectedCount={selectedIds.size}
      hasMore={hasMore}
      loadingMore={isLoadingMore}
      favorites={favorites}
      onSelectFavorite={handleSelectFavorite}
      onRemoveFavorite={removeFavorite}
      videos={videos}
      selectedIds={selectedIds}
      onToggle={toggleSelect}
      onPreview={setPreviewVideo}
      onDownloadSingle={downloadSingle}
      onAuthorClick={handleOpenAuthorWorks}
    />
  )

  const sidebarUser = user
    ? {
        nickname: user.nickname || "",
        avatar: user.avatar || "",
        homepage: user.homepage || "",
        uid: user.uid || "",
        unique_id: user.unique_id || "",
      }
    : null

  return (
    <div
      className={cn(
        "bg-background text-foreground",
        mobileCarouselActive ? "h-[100dvh] overflow-hidden" : "min-h-screen"
      )}
    >
      <SidebarProvider
        open={sidebarOpen}
        onOpenChange={setSidebarOpen}
        className={cn(
          mobileCarouselActive ? "h-full min-h-0 overflow-hidden" : "min-h-screen"
        )}
      >
        <Sidebar
          active={activeMenu}
          onSelect={switchMenu}
          user={sidebarUser}
        />

        <SidebarInset className="min-w-0">
          {/* 设置页不显示头部导航，相关操作已收进设置页；移动端最外层页面由轮播承载头部/页面自身布局 */}
          {activeMenu !== "settings" && !mobileCarouselActive && (
            <Header
              onOpenDownloads={openDownloads}
              theme={theme}
              onToggleTheme={toggleTheme}
              slotRef={setHeaderSlot}
              subSlotRef={setHeaderSubSlot}
              showBack={!ROOT_MENUS.includes(activeMenu)}
              onBack={() => switchRootMenu("more", "back")}
            />
          )}

          {/* 有底部 Tab 栏的页面为它预留高度，其余页面只保留安全区，避免底部出现大块空白 */}
          <main
            className={cn(
              "min-w-0 flex-1 md:pb-[calc(2.5rem+env(safe-area-inset-bottom))]",
              mobileCarouselActive
                ? "max-md:pb-0"
                : "pb-[env(safe-area-inset-bottom)]"
            )}
          >
            <HeaderSlotProvider slot={activeHeaderSlot} subSlot={activeHeaderSubSlot}>
            {/* 各页面保持挂载以缓存数据与状态，非当前页面仅隐藏 */}
            <div key={cacheVersion}>
            {visitedMenus.has("fetch") && (
              <div className={pageClass("fetch")}>
                {fetchPageContent}
              </div>
            )}

            {!isMobile && visitedMenus.has("more") && (
              <div className={pageClass("more")}>
                <MorePage onSelect={switchMenu} />
              </div>
            )}

            {visitedMenus.has("likes") && (
              <div className={pageClass("likes")}>
                <LikesPage
                  active={activeMenu === "likes"}
                  onToast={showToast}
                  onPreview={setPreviewVideo}
                  onDownloadVideos={startDownloads}
                  downloadedMap={downloadedMap}
                  onAuthorClick={handleOpenAuthorWorks}
                />
              </div>
            )}

            {visitedMenus.has("following") && (
              <div className={pageClass("following")}>
                <FollowingPage
                  active={activeMenu === "following"}
                  onToast={showToast}
                  onOpenWorks={handleOpenUserWorks}
                />
              </div>
            )}

            {visitedMenus.has("favorites") && (
              <div className={pageClass("favorites")}>
                <FavoritesPage
                  active={activeMenu === "favorites"}
                  onToast={showToast}
                  onPreview={setPreviewVideo}
                  onDownloadVideos={startDownloads}
                  downloadedMap={downloadedMap}
                  onAuthorClick={handleOpenAuthorWorks}
                />
              </div>
            )}

            {/* 移动端：最外层三页（首页更多入口 / 下载 / 设置）由 Swiper 轮播承载，支持跟手左右滑动 */}
            {isMobile && (
              <MobileRootCarousel
                visible={showMobileTabBar}
                activeKey={activeMenu}
                slides={[
                  {
                    key: "more",
                    content: <MorePage onSelect={switchMenu} />,
                  },
                  {
                    key: "downloads",
                    scrollClassName: "mobile-page-scroll-full",
                    content: (
                      <DownloadsPage
                        active={activeMenu === "downloads"}
                        tasks={tasks}
                        onOpenLocation={openFileLocation}
                        onRetryTasks={retryDownloads}
                        onPreview={setPreviewVideo}
                      />
                    ),
                  },
                  {
                    key: "settings",
                    content: (
                      <div className="pt-[calc(var(--status-bar-height)+1rem)] sm:pt-[calc(var(--status-bar-height)+1.25rem)]">
                        <SettingsPage
                          user={user}
                          loggingOut={loggingOut}
                          onToast={showToast}
                          onLogout={handleLogout}
                          onSwitchUser={handleSwitchUser}
                          onCacheCleared={handleCacheCleared}
                          theme={theme}
                          onToggleTheme={toggleTheme}
                          onOpenDownloads={openDownloads}
                        />
                      </div>
                    ),
                  },
                ]}
                onActiveKeyChange={(key) => handleCarouselSlideChange(key as MenuKey)}
                onSwiper={(swiper) => {
                  rootSwiperRef.current = swiper
                }}
              />
            )}

            {!isMobile && visitedMenus.has("downloads") && (
              <div className={pageClass("downloads")}>
                <DownloadsPage
                  active={activeMenu === "downloads"}
                  tasks={tasks}
                  onOpenLocation={openFileLocation}
                  onRetryTasks={retryDownloads}
                  onPreview={setPreviewVideo}
                />
              </div>
            )}

            {!isMobile && visitedMenus.has("settings") && (
              <div
                className={pageClass(
                  "settings",
                  "pt-[calc(var(--status-bar-height)+1rem)] sm:pt-[calc(var(--status-bar-height)+1.25rem)]"
                )}
              >
                <SettingsPage
                  user={user}
                  loggingOut={loggingOut}
                  onToast={showToast}
                  onLogout={handleLogout}
                  onSwitchUser={handleSwitchUser}
                  onCacheCleared={handleCacheCleared}
                  theme={theme}
                  onToggleTheme={toggleTheme}
                  onOpenDownloads={openDownloads}
                />
              </div>
            )}

            {visitedMenus.has("link") && (
              <div className={pageClass("link")}>
                <UrlDownloadPage
                  active={activeMenu === "link"}
                  onToast={showToast}
                  onOpenDownloads={openDownloads}
                />
              </div>
            )}

            </div>
            </HeaderSlotProvider>
          </main>
        </SidebarInset>

        {showMobileTabBar && (
          <MobileTabBar active={activeMenu} onSelect={switchTab} />
        )}

        <DownloadPanel
          open={downloadPanelOpen}
          tasks={tasks}
          onClose={closeDownloadPanel}
          onGoToDownloads={() => {
            closeDownloadPanel()
            switchTab("downloads")
          }}
        />

      {/* 移动端仅在下载页显示回到顶部按钮，切换到其他页面隐藏；桌面端保持原有行为 */}
      <BackToTopButton
        active={!isMobile || activeMenu === "downloads"}
        pageKey={isMobile ? "downloads" : undefined}
      />

      <VideoPreview
        video={previewVideo}
        downloaded={Boolean(
          previewVideo &&
            (previewVideo.downloaded ||
              downloadedMap[previewVideo.id] ||
              Object.values(tasks).some(
                (task) => task.video.id === previewVideo.id && task.status === "completed"
              ))
        )}
        onClose={() => setPreviewVideo(null)}
        onDownload={downloadSingle}
      />

      <LoadingOverlay
        open={loading}
        text={loadingText}
        onCancel={fetchingAll ? cancelFetchAll : undefined}
      />

      {/* 登录弹窗：未登录时弹出，扫码等待时可取消后重新扫码 */}
      <LoginModal
        open={loginOpen}
        loading={loggingIn}
        checking={authChecking}
        canDismiss={loggedIn}
        onAutoLogin={handleAutoLogin}
        onCancel={handleCancelLogin}
        onDismiss={handleDismissLogin}
        onImportCookie={handleImportCookies}
        onReadClipboard={isAndroid ? handleReadClipboard : undefined}
      />

      {/* 退出应用确认框：Android 端最外层按返回键时由原生层触发，确认后走桥接退出 */}
      <ConfirmDialog
        open={exitConfirmOpen}
        onOpenChange={setExitConfirmOpen}
        title="退出应用"
        description="确定要退出抖音下载器吗？"
        confirmText="确认"
        onConfirm={() => {
          setExitConfirmOpen(false)
          window.AndroidBridge?.confirmExit?.()
        }}
      />

      <Toaster timeout={3000} />
      </SidebarProvider>
    </div>
  )
}

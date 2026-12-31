import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"

import { Header } from "@/components/Header"
import { HeaderSlotProvider } from "@/components/HeaderSlot"
import { Sidebar, type MenuKey } from "@/components/Sidebar"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { FetchPage } from "@/components/FetchPage"
import { FavoritesPage } from "@/components/FavoritesPage"
import { HistoryPage } from "@/components/HistoryPage"
import { SettingsPage } from "@/components/SettingsPage"
import { LikesPage } from "@/components/LikesPage"
import { FollowingPage } from "@/components/FollowingPage"
import { DownloadPanel } from "@/components/DownloadPanel"
import { DownloadsPage } from "@/components/DownloadsPage"
import { VideoPreview } from "@/components/VideoPreview"
import { LoadingOverlay } from "@/components/LoadingOverlay"
import { Toaster, toast } from "@/components/ui/toast"
import { LoginModal } from "@/components/LoginModal"

import { useTheme } from "@/hooks/useTheme"
import { api } from "@/lib/api"
import type { Favorite, FetchMode, FollowingUser, UserInfo, Video } from "@/lib/types"

interface Task {
  task_id: string
  video: Video
  status: string
  progress: number
  message: string
}

const MENU_KEYS: MenuKey[] = [
  "fetch",
  "favorites",
  "downloads",
  "history",
  "settings",
  "likes",
  "following",
]

const ACTIVE_MENU_STORAGE_KEY = "active-menu"
const SIDEBAR_COLLAPSED_STORAGE_KEY = "sidebar-collapsed"
const authorHomepageCache = new Map<string, string>()

function readSidebarOpen(): boolean {
  if (typeof window === "undefined") return true
  return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) !== "true"
}

function readInitialMenu(): MenuKey {
  if (typeof window === "undefined") return "fetch"
  const fromHash = window.location.hash.replace(/^#\/?/, "")
  if ((MENU_KEYS as string[]).includes(fromHash)) return fromHash as MenuKey
  const saved = window.localStorage.getItem(ACTIVE_MENU_STORAGE_KEY)
  if (saved && (MENU_KEYS as string[]).includes(saved)) return saved as MenuKey
  return "fetch"
}

export default function App() {
  const { theme, toggleTheme } = useTheme()

  const [activeMenu, setActiveMenu] = useState<MenuKey>(readInitialMenu)
  const [sidebarOpen, setSidebarOpen] = useState(readSidebarOpen)
  const [headerSlot, setHeaderSlot] = useState<HTMLDivElement | null>(null)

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

  function switchMenu(key: MenuKey) {
    if (key !== activeMenu) {
      scrollPositions.current[activeMenu] = window.scrollY
      pendingScrollTop.current = scrollPositions.current[key] ?? 0
      setActiveMenu(key)
    }
    setVisitedMenus((prev) => (prev.has(key) ? prev : new Set(prev).add(key)))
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
  const [fetchingAll, setFetchingAll] = useState(false)
  const fetchAllCancelRef = useRef(false)
  // 每次开始获取新用户作品时递增，用于丢弃上一个用户尚未返回的旧请求结果
  const fetchTokenRef = useRef(0)

  const [tasks, setTasks] = useState<Record<string, Task>>({})
  const [downloadPanelOpen, setDownloadPanelOpen] = useState(false)
  const statusTimer = useRef<number | null>(null)
  const taskVideoRef = useRef<Record<string, Video>>({})
  const [downloadedMap, setDownloadedMap] = useState<Record<string, string>>({})

  const [loading, setLoading] = useState(false)
  const [loadingText, setLoadingText] = useState("")

  const [previewVideo, setPreviewVideo] = useState<Video | null>(null)

  // 用户登录态
  const [user, setUser] = useState<UserInfo | null>(null)
  const [loggedIn, setLoggedIn] = useState(false)
  const [authChecking, setAuthChecking] = useState(true)
  const [loginOpen, setLoginOpen] = useState(false)
  const [loggingIn, setLoggingIn] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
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
        setUser(null)
        setLoggedIn(false)
        setFavorites([])
        setVideos([])
        setSelectedIds(new Set())
        // 清除页面缓存，避免切换账号后看到上一个账号的数据
        scrollPositions.current = {}
        pendingScrollTop.current = null
        setVisitedMenus(new Set<MenuKey>(["fetch"]))
        setCacheVersion((v) => v + 1)
        switchMenu("fetch")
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
    switchMenu("settings")
  }

  // ===== 核心获取逻辑 =====
  const doFetch = useCallback(
    async (fetchUrl: string, cursor: number, mode: FetchMode) => {
      // 新的一次获取（cursor=0）时作废旧请求，并立即清空上一个用户的作品
      const token = cursor === 0 ? ++fetchTokenRef.current : fetchTokenRef.current
      if (cursor === 0) {
        fetchAllCancelRef.current = true
        setVideos([])
        setSelectedIds(new Set())
        setCurrentUrl("")
        setCurrentCursor(0)
        setHasMore(false)
      }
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
            setVideos((prev) => [...prev, ...data.videos!])
          }
          setCurrentCursor(data.cursor || 0)
          setHasMore(data.has_more || false)
          if (cursor !== 0 && !data.has_more) {
            showToast("已加载全部作品", "success")
          }
        } else {
          showToast(data.message || "获取失败", "error")
        }
      } catch {
        if (token === fetchTokenRef.current) showToast("网络请求失败", "error")
      } finally {
        if (token === fetchTokenRef.current) setLoading(false)
      }
    },
    [showToast]
  )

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
    await doFetch(url.trim(), 0, fetchMode)
  }

  async function loadMoreVideos() {
    if (isLoadingMore || fetchingAll || !hasMore || !currentUrl) return
    setIsLoadingMore(true)
    await doFetch(currentUrl, currentCursor, "user")
    setIsLoadingMore(false)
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

    // 新的一次「获取全部」：作废旧请求并清空上一个用户的作品
    const token = ++fetchTokenRef.current
    fetchAllCancelRef.current = false
    setVideos([])
    setSelectedIds(new Set())
    setCurrentUrl("")
    setCurrentCursor(0)
    setHasMore(false)
    setFetchingAll(true)
    setLoading(true)
    setLoadingText("正在获取全部作品，请稍候...")
    try {
      let cursor = 0
      let collected: Video[] = []
      const seen = new Set<string>()
      let more = true
      let failedMessage = ""
      let cancelled = false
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
        if (cursor === 0) {
          setVideos(collected)
          setCurrentUrl(targetUrl)
          setSelectedIds(new Set())
        }
        setCurrentCursor(data.cursor || 0)
        const nextMore =
          Boolean(data.has_more) &&
          Boolean(data.cursor) &&
          data.cursor !== cursor &&
          data.videos.length > 0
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
        showToast(`已取消获取，当前共加载 ${collected.length} 个作品`)
      } else if (failedMessage && collected.length === 0) {
        showToast(failedMessage, "error")
      } else if (failedMessage) {
        showToast(`已获取 ${collected.length} 个作品，后续获取失败：${failedMessage}`, "error")
      } else {
        showToast(`已获取全部 ${collected.length} 个作品`, "success")
      }
    } catch {
      if (token === fetchTokenRef.current) showToast("网络请求失败", "error")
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
    fetchTokenRef.current += 1
    fetchAllCancelRef.current = true
    setVideos([])
    setSelectedIds(new Set())
    setCurrentUrl("")
    setCurrentCursor(0)
    setHasMore(false)
  }

  // 仅把当前获取结果恢复为默认（未获取用户链接）状态，不动任何缓存
  function clearVideos() {
    fetchTokenRef.current += 1
    fetchAllCancelRef.current = true
    setVideos([])
    setSelectedIds(new Set())
    setCurrentUrl("")
    setCurrentCursor(0)
    setHasMore(false)
    setUrl("")
  }

  // 滚动加载监听
  useEffect(() => {
    if (!hasMore || fetchingAll || activeMenu !== "fetch") return
    const onScroll = () => {
      const scrollTop = window.scrollY || document.documentElement.scrollTop
      const windowHeight = window.innerHeight
      const docHeight = document.documentElement.scrollHeight
      if (scrollTop + windowHeight >= docHeight - 800) {
        loadMoreVideos()
      }
    }
    window.addEventListener("scroll", onScroll)
    return () => window.removeEventListener("scroll", onScroll)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasMore, currentCursor, currentUrl, isLoadingMore, fetchingAll, activeMenu])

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

  function selectUndownloaded() {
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
  async function startDownloads(list: Video[]): Promise<boolean> {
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
        setDownloadPanelOpen(true)
        pollDownloadStatus(data.tasks.map((t) => t.task_id))
        return true
      }
      showToast(data.message || "下载失败", "error")
      return false
    } catch {
      showToast("下载请求失败", "error")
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
  async function downloadSingle(video: Video): Promise<boolean> {
    const ok = await startDownloads([video])
    if (ok) setPreviewVideo(null)
    return ok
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

  async function refreshDownloads() {
    const ids = Object.keys(tasks)
    if (ids.length === 0) return
    await syncDownloadStatus(ids)
  }

  function pollDownloadStatus(taskIds: string[]) {
    if (statusTimer.current) clearInterval(statusTimer.current)
    statusTimer.current = window.setInterval(async () => {
      const allDone = await syncDownloadStatus(taskIds)
      if (allDone) {
        if (statusTimer.current) clearInterval(statusTimer.current)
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
    if (fetchMode !== "user") handleModeChange("user")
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
    setUrl(profileUrl)
    if (fetchMode !== "user") handleModeChange("user")
    switchMenu("fetch")
    doFetch(profileUrl, 0, "user")
  }

  function openAuthorWorks(homepage: string) {
    setUrl(homepage)
    if (fetchMode !== "user") handleModeChange("user")
    switchMenu("fetch")
    doFetch(homepage, 0, "user")
  }

  function handleOpenAuthorWorks(video: Video) {
    if (!video.author_homepage) {
      showToast("该作者没有主页链接", "error")
      return
    }
    openAuthorWorks(video.author_homepage)
  }

  async function handleOpenHistoryAuthor(videoId: string) {
    let homepage = authorHomepageCache.get(videoId)
    if (!homepage) {
      try {
        const res = await api.getVideoAuthor(videoId)
        homepage = res.homepage || ""
        if (homepage) authorHomepageCache.set(videoId, homepage)
      } catch {
        showToast("获取作者主页失败", "error")
        return
      }
    }
    if (!homepage) {
      showToast("该作者没有主页链接", "error")
      return
    }
    openAuthorWorks(homepage)
  }

  const sidebarUser = user
    ? {
        nickname: user.nickname || "",
        avatar: user.avatar || "",
        homepage: user.homepage || "",
        unique_id: user.unique_id || "",
      }
    : null

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SidebarProvider
        open={sidebarOpen}
        onOpenChange={setSidebarOpen}
        className="min-h-screen"
      >
        <Sidebar active={activeMenu} onSelect={switchMenu} user={sidebarUser} />

        <SidebarInset className="min-w-0">
          <Header
            onOpenDownloads={openDownloads}
            theme={theme}
            onToggleTheme={toggleTheme}
            slotRef={setHeaderSlot}
          />

          <main className="min-w-0 flex-1 pb-10">
            <HeaderSlotProvider value={headerSlot}>
            {/* 各页面保持挂载以缓存数据与状态，非当前页面仅隐藏 */}
            <div key={cacheVersion}>
            {visitedMenus.has("fetch") && (
              <div className={activeMenu === "fetch" ? undefined : "hidden"}>
                <FetchPage
                  active={activeMenu === "fetch"}
                  url={url}
                  mode={fetchMode}
                  onModeChange={handleModeChange}
                  onUrlChange={setUrl}
                  onFetch={fetchVideos}
                  onFetchAll={fetchAllVideos}
                  fetchingAll={fetchingAll}
                  showFetchAll={hasMore || fetchingAll}
                  onSelectAll={selectAll}
                  onSelectUndownloaded={selectUndownloaded}
                  onDeselectAll={deselectAll}
                  onClear={clearVideos}
                  onDownload={downloadSelected}
                  selectedCount={selectedIds.size}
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
              </div>
            )}

            {visitedMenus.has("likes") && (
              <div className={activeMenu === "likes" ? undefined : "hidden"}>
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
              <div className={activeMenu === "following" ? undefined : "hidden"}>
                <FollowingPage
                  active={activeMenu === "following"}
                  onToast={showToast}
                  onOpenWorks={handleOpenUserWorks}
                />
              </div>
            )}

            {visitedMenus.has("favorites") && (
              <div className={activeMenu === "favorites" ? undefined : "hidden"}>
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

            {visitedMenus.has("downloads") && (
              <div className={activeMenu === "downloads" ? undefined : "hidden"}>
                <DownloadsPage
                  active={activeMenu === "downloads"}
                  tasks={tasks}
                  onRefresh={refreshDownloads}
                />
              </div>
            )}

            {visitedMenus.has("history") && (
              <div className={activeMenu === "history" ? undefined : "hidden"}>
                <HistoryPage
                  active={activeMenu === "history"}
                  onToast={showToast}
                  onAuthorClick={handleOpenHistoryAuthor}
                />
              </div>
            )}

            {visitedMenus.has("settings") && (
              <div className={activeMenu === "settings" ? "pt-5" : "hidden"}>
                <SettingsPage
                  user={user}
                  loggingOut={loggingOut}
                  onToast={showToast}
                  onLogout={handleLogout}
                  onSwitchUser={handleSwitchUser}
                  onCacheCleared={handleCacheCleared}
                />
              </div>
            )}
            </div>
            </HeaderSlotProvider>
          </main>
        </SidebarInset>

        <DownloadPanel
          open={downloadPanelOpen}
          tasks={tasks}
          onClose={closeDownloadPanel}
          onGoToDownloads={() => {
            closeDownloadPanel()
            switchMenu("downloads")
          }}
        />

      <VideoPreview
        video={previewVideo}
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
        onAutoLogin={handleAutoLogin}
        onCancel={handleCancelLogin}
      />

      <Toaster timeout={3000} />
      </SidebarProvider>
    </div>
  )
}

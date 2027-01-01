import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react"
import { motion } from "motion/react"
import {
  ArrowDownToLine,
  CheckCircle2,
  ChevronUp,
  FolderOpen,
  Link2,
  Loader2,
  Play,
  RefreshCw,
  UserRound,
  XCircle,
} from "lucide-react"

import { HeaderSlot } from "@/components/HeaderSlot"
import { ListSearch, SearchEmpty } from "@/components/ListSearch"
import { Progress } from "@/components/ui/progress"

import { api } from "@/lib/api"
import { matchesKeyword } from "@/lib/search"
import type { UrlDownloadTask, Video } from "@/lib/types"
import { cn, withDouyinUid } from "@/lib/utils"

export interface DownloadTask {
  task_id: string
  video: Video
  status: string
  progress: number
  message: string
  /** 下载完成后的文件绝对路径 */
  video_path?: string | null
}

type DownloadCategory = "douyin" | "url"

const URL_TASKS_STORAGE_KEY = "url-download-tasks"

const CATEGORY_TABS: { key: DownloadCategory; label: string; icon: typeof ArrowDownToLine }[] = [
  { key: "douyin", label: "抖音下载", icon: ArrowDownToLine },
  { key: "url", label: "链接下载", icon: Link2 },
]

const URL_STATUS_LABEL: Record<string, string> = {
  parsing: "解析中",
  downloading: "下载中",
  merging: "合并转码中",
  completed: "已完成",
  error: "失败",
}

function readStoredTaskIds(storageKey: string): string[] {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((item) => (item && typeof item.task_id === "string" ? item.task_id : ""))
      .filter(Boolean)
      .slice(0, 30)
  } catch {
    return []
  }
}

interface StoredUrlTaskRef {
  task_id: string
  url?: string
  title?: string
  created_at?: number
}

/** 用新创建的任务替换本地存储里被重试的失败任务记录 */
function replaceStoredUrlTasks(oldIds: string[], created: StoredUrlTaskRef[]) {
  if (typeof window === "undefined") return
  if (oldIds.length === 0 && created.length === 0) return
  try {
    const raw = window.localStorage.getItem(URL_TASKS_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    const list: StoredUrlTaskRef[] = Array.isArray(parsed)
      ? parsed.filter((item) => item && typeof item.task_id === "string")
      : []
    const removed = new Set(oldIds)
    const existingIds = new Set(list.map((item) => item.task_id))
    const merged = [
      ...created.filter((item) => !existingIds.has(item.task_id)),
      ...list.filter((item) => !removed.has(item.task_id)),
    ]
    window.localStorage.setItem(URL_TASKS_STORAGE_KEY, JSON.stringify(merged.slice(0, 30)))
  } catch {
    /* ignore */
  }
}

function StatusIcon({ status }: { status: string }) {
  if (status === "completed") return <CheckCircle2 className="size-3.5 shrink-0 text-success" />
  if (status === "error") return <XCircle className="size-3.5 shrink-0 text-destructive" />
  return <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
}

function StatusLine({
  status,
  message,
  percent,
}: {
  status: string
  message: string
  /** 已完成的任务不再展示进度百分比 */
  percent?: number
}) {
  return (
    <div className="mt-1.5 flex items-center gap-1.5 text-[11px]">
      <StatusIcon status={status} />
      <span
        className={
          status === "completed"
            ? "truncate text-success"
            : status === "error"
              ? "truncate text-destructive"
              : "truncate text-muted-foreground"
        }
      >
        {message}
      </span>
      {percent !== undefined && (
        <span className="ml-auto shrink-0 tabular-nums text-muted-foreground">{percent}%</span>
      )}
    </div>
  )
}

interface DownloadsPageProps {
  active: boolean
  tasks: Record<string, DownloadTask>
  /** 点击已下载完成的任务时跳转到对应文件位置（传入文件路径） */
  onOpenLocation?: (path?: string | null) => void
  /** 点击缩略图播放已下载的本地视频 */
  onPreview?: (video: Video) => void
  /** 重新下载失败的抖音任务（传入需要重试的 task_id 列表） */
  onRetryTasks?: (taskIds: string[]) => void | Promise<unknown>
}

export function DownloadsPage({
  active,
  tasks,
  onOpenLocation,
  onPreview,
  onRetryTasks,
}: DownloadsPageProps) {
  const [keyword, setKeyword] = useState("")
  const [category, setCategory] = useState<DownloadCategory>("douyin")
  const [urlTasks, setUrlTasks] = useState<UrlDownloadTask[]>([])
  // 正在重试的按钮标识："all" 表示重试全部，task_id 表示单个任务
  const [retryingKey, setRetryingKey] = useState<string | null>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  // 移动端头部绝对定位脱离文档流，这里测量其高度作为内容顶部占位，保证首屏与头部不重叠
  const [headerHeight, setHeaderHeight] = useState(0)
  // 桌面端：折叠筛选栏后仅显示总进度条
  const [headerCollapsed, setHeaderCollapsed] = useState(false)

  useLayoutEffect(() => {
    const el = headerRef.current
    if (!el) return
    const update = () => setHeaderHeight(Math.ceil(el.getBoundingClientRect().height))
    update()
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update)
      return () => window.removeEventListener("resize", update)
    }
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const keywordText = keyword.trim()
  const taskList = Object.values(tasks)

  // 链接下载任务记录保存在 localStorage，这里按任务 ID 向后台同步状态
  const refreshExternal = useCallback(async () => {
    const urlIds = readStoredTaskIds(URL_TASKS_STORAGE_KEY)
    const urlIncoming = await (
      urlIds.length > 0
        ? api
            .urlDownloadStatus(urlIds)
            .then((data) => Object.values(data.tasks || {}))
            .catch(() => null)
        : Promise.resolve<UrlDownloadTask[]>([])
    )
    if (urlIncoming) {
      setUrlTasks(
        [...urlIncoming].sort((a, b) => (b.created_at || 0) - (a.created_at || 0))
      )
    }
  }, [])

  // 进入下载页 / 刷新时同步外部任务
  useEffect(() => {
    if (active) refreshExternal()
  }, [active, refreshExternal])

  const hasActiveUrlTasks = urlTasks.some(
    (task) => task.status !== "completed" && task.status !== "error"
  )
  // 有进行中的链接下载任务时轮询进度
  useEffect(() => {
    if (!active || !hasActiveUrlTasks) return
    const timer = window.setInterval(() => {
      refreshExternal()
    }, 1000)
    return () => window.clearInterval(timer)
  }, [active, hasActiveUrlTasks, refreshExternal])

  // 重新下载失败的抖音任务
  async function retryDouyinTasks(taskIds: string[], key: string) {
    if (!onRetryTasks || retryingKey || taskIds.length === 0) return
    setRetryingKey(key)
    try {
      await onRetryTasks(taskIds)
    } finally {
      setRetryingKey(null)
    }
  }

  // 重新下载失败的链接任务：重新创建任务并替换本地存储里的失败记录
  async function retryUrlTasks(taskIds: string[], key: string) {
    if (retryingKey || taskIds.length === 0) return
    const targets = urlTasks.filter(
      (task) => taskIds.includes(task.task_id) && task.status === "error"
    )
    if (targets.length === 0) return
    setRetryingKey(key)
    try {
      const created: StoredUrlTaskRef[] = []
      const replacedOldIds: string[] = []
      for (const task of targets) {
        try {
          const data = await api.startUrlDownload({
            url: task.url,
            filename: task.file_name || task.title || "",
          })
          if (data.success && data.task) {
            created.push({
              task_id: data.task.task_id,
              url: data.task.url || task.url,
              title: data.task.title || task.title || "",
              created_at: data.task.created_at || 0,
            })
            replacedOldIds.push(task.task_id)
          }
        } catch {
          /* 单个任务创建失败时继续处理其余任务 */
        }
      }
      // 仅移除已成功重建的失败任务，创建失败的保留以便再次重试
      replaceStoredUrlTasks(replacedOldIds, created)
      await refreshExternal()
    } finally {
      setRetryingKey(null)
    }
  }

  // 当前分类的任务统计
  const currentTasks = category === "douyin" ? taskList : urlTasks
  const currentTotal = currentTasks.length
  const completedCount = currentTasks.filter((task) => task.status === "completed").length
  const failedCount = currentTasks.filter((task) => task.status === "error").length
  const activeCount = currentTotal - completedCount - failedCount
  const allFinished = currentTotal > 0 && activeCount === 0
  const failedIds = currentTasks
    .filter((task) => task.status === "error")
    .map((task) => task.task_id)
  const canRetryAll =
    allFinished &&
    failedCount > 0 &&
    (category === "douyin" ? Boolean(onRetryTasks) : true)

  function retryTasks(taskIds: string[], key: string) {
    if (category === "douyin") void retryDouyinTasks(taskIds, key)
    else void retryUrlTasks(taskIds, key)
  }
  // 总进度：已完成 / 失败的任务按 100% 计，进行中的任务按各自进度累加后取平均
  const overallPercent = (() => {
    if (currentTotal === 0) return 0
    const sum = currentTasks.reduce((acc, task) => {
      if (task.status === "completed" || task.status === "error") return acc + 100
      const value = Number(task.progress) || 0
      return acc + Math.min(100, Math.max(0, value))
    }, 0)
    return Math.round(sum / currentTotal)
  })()
  const allCompleted = currentTotal > 0 && completedCount === currentTotal
  // 仅在桌面端且存在任务时才允许折叠为进度条
  const collapsed = headerCollapsed && currentTotal > 0
  const counts: Record<DownloadCategory, number> = {
    douyin: taskList.length,
    url: urlTasks.length,
  }

  const filteredDouyin = keywordText
    ? taskList.filter((task) =>
        matchesKeyword(keywordText, [
          task.video.title,
          task.video.author_nickname,
          task.video.id,
          task.message,
          task.status,
        ])
      )
    : taskList
  const filteredUrl = keywordText
    ? urlTasks.filter((task) =>
        matchesKeyword(keywordText, [
          task.file_name,
          task.title,
          task.url,
          task.message,
          task.status,
          URL_STATUS_LABEL[task.status],
        ])
      )
    : urlTasks
  const filteredCount =
    category === "douyin"
      ? filteredDouyin.length
      : category === "url"
        ? filteredUrl.length
        : 0

  const searchPlaceholder =
    category === "douyin"
      ? "搜索任务标题 / 作者 / 状态"
      : category === "url"
        ? "搜索文件名 / 链接 / 状态"
        : "搜索文件名 / 链接 / 状态"

  const emptyState =
    category === "douyin"
      ? {
          icon: ArrowDownToLine,
          title: "暂无下载任务",
          desc: "开始下载后，正在下载的视频会显示在这里",
        }
      : category === "url"
        ? {
            icon: Link2,
            title: "暂无链接下载任务",
            desc: "在「链接下载」粘贴 M3U8 链接开始下载后，任务会显示在这里",
          }
        : {
            icon: Link2,
            title: "暂无链接下载任务",
            desc: "在「链接下载」粘贴 M3U8 链接开始下载后，任务会显示在这里",
          }

  const EmptyIcon = emptyState.icon

  return (
    <div
      className="relative flex h-full min-h-0 flex-col overflow-hidden md:block md:h-auto md:overflow-visible"
      style={{ "--downloads-header-height": `${headerHeight}px` } as CSSProperties}
    >
      {active && (
        <HeaderSlot>
          <div className="flex w-full min-w-0 items-center gap-2">
            <h2 className="shrink-0 text-base font-semibold">下载</h2>
            {currentTotal > 0 && (
              <span className="truncate text-xs text-muted-foreground">
                {activeCount > 0
                  ? `正在下载 ${activeCount} 个`
                  : `已完成 ${completedCount}/${currentTotal}`}
                {failedCount > 0 ? ` · 失败 ${failedCount} 个` : ""}
              </span>
            )}
          </div>
        </HeaderSlot>
      )}

      {/* 下载分类 / 总进度 / 搜索：移动端绝对定位悬浮在页面顶部（半透明毛玻璃），
          列表撑满整屏、内容从玻璃条下方滚过；桌面端吸顶在全局头部下方；
          折叠后头部整体收起，仅保留一个悬浮的展开按钮 */}
      <motion.div
        ref={headerRef}
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        className="group/downloads relative z-20 w-full shrink-0 bg-background/60 px-3 backdrop-blur-md backdrop-saturate-150 max-md:absolute max-md:inset-x-0 max-md:top-0 max-md:pt-[calc(var(--status-bar-height)+1rem)] sm:px-5 md:sticky md:top-14"
      >
        {/* 展开态：分类切换 / 总进度 / 搜索（折叠时高度收拢为 0） */}
        <motion.div
          initial={false}
          animate={{ height: collapsed ? 0 : "auto", opacity: collapsed ? 0 : 1 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="overflow-hidden"
          aria-hidden={collapsed || undefined}
          inert={collapsed ? true : undefined}
        >
          <div className="pt-4 pb-3">
        <div
          role="tablist"
          aria-label="下载分类"
          className="flex items-center gap-1 rounded-xl border border-border bg-card p-1 md:mx-auto md:w-[560px] md:rounded-lg md:border-border/50 md:bg-background/20"
        >
          {CATEGORY_TABS.map((tab) => {
            const Icon = tab.icon
            const selected = category === tab.key
            const count = counts[tab.key]
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setCategory(tab.key)}
                className={cn(
                  "relative flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-lg px-3 text-[14px] font-medium transition-[color,transform] duration-200 active:scale-[0.98] sm:text-[15px] md:h-8 md:gap-1.5 md:rounded-md md:px-2 md:text-[13px]",
                  selected
                    ? "text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent/70 hover:text-foreground"
                )}
              >
                {selected && (
                  <motion.span
                    layoutId="downloads-category-pill"
                    className="absolute inset-0 rounded-lg bg-primary shadow-sm md:rounded-md"
                    transition={{ type: "spring", stiffness: 520, damping: 38 }}
                  />
                )}
                <span className="relative z-10 flex min-w-0 items-center justify-center gap-2 md:gap-1.5">
                  <Icon className="size-5 shrink-0 md:size-4" />
                  <span className="truncate">{tab.label}</span>
                  {count > 0 && (
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-[11px] leading-none tabular-nums transition-colors duration-200",
                        selected
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-muted text-muted-foreground"
                      )}
                    >
                      {count}
                    </span>
                  )}
                </span>
              </button>
            )
          })}
        </div>

        {currentTotal > 0 && (
          <div className="mt-3" role="group" aria-label="总进度">
            <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground sm:text-xs">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="shrink-0">总进度</span>
                <span className="truncate tabular-nums">
                  已完成 {completedCount}/{currentTotal}
                  {failedCount > 0 ? ` · 失败 ${failedCount} 个` : ""}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {canRetryAll && (
                  <button
                    type="button"
                    onClick={() => retryTasks(failedIds, "all")}
                    disabled={retryingKey !== null}
                    title="重新下载所有失败的视频"
                    className="flex h-7 cursor-pointer items-center gap-1 rounded-md border border-destructive/40 bg-destructive/10 px-2 text-[11px] font-medium text-destructive transition-colors hover:bg-destructive/20 active:bg-destructive/30 disabled:cursor-not-allowed disabled:opacity-60 sm:text-xs"
                  >
                    <RefreshCw
                      className={cn("size-3 shrink-0", retryingKey === "all" && "animate-spin")}
                    />
                    重试失败 {failedCount} 个
                  </button>
                )}
                <span className="font-medium tabular-nums text-foreground">
                  {overallPercent}%
                </span>
              </span>
            </div>
            <Progress
              value={overallPercent}
              className={cn(
                "mt-1.5 h-1.5",
                allCompleted && "bg-success/20 [&_[data-slot=progress-indicator]]:bg-success"
              )}
            />
          </div>
        )}

        {currentTotal > 0 && (
          <ListSearch
            value={keyword}
            onChange={setKeyword}
            placeholder={searchPlaceholder}
            countText={keywordText ? `匹配 ${filteredCount} / ${currentTotal} 个` : undefined}
            className="pt-3"
          />
        )}
          </div>
        </motion.div>

        {/* 折叠态：仅保留一条悬浮的总进度（无底色横条），展开按钮在行尾常显 */}
        {currentTotal > 0 && (
          <motion.div
            initial={false}
            animate={{ height: collapsed ? "auto" : 0, opacity: collapsed ? 1 : 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
            aria-hidden={!collapsed || undefined}
            inert={!collapsed ? true : undefined}
          >
            <div
              role="group"
              aria-label="总进度"
              className="flex items-center gap-3 pt-1.5 pb-1.5 md:pt-1 md:pb-2"
            >
              <Progress
                value={overallPercent}
                aria-label={`总进度 ${overallPercent}%`}
                className={cn(
                  "h-1.5 min-w-0 flex-1",
                  allCompleted && "bg-success/20 [&_[data-slot=progress-indicator]]:bg-success"
                )}
              />
              <span className="shrink-0 text-xs font-medium tabular-nums text-foreground">
                {overallPercent}%
              </span>
              {canRetryAll && (
                <button
                  type="button"
                  onClick={() => retryTasks(failedIds, "all")}
                  disabled={retryingKey !== null}
                  title="重新下载所有失败的视频"
                  className="flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-destructive/40 bg-destructive/10 px-2 text-xs font-medium text-destructive transition-colors hover:bg-destructive/20 active:bg-destructive/30 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <RefreshCw
                    className={cn("size-3 shrink-0", retryingKey === "all" && "animate-spin")}
                  />
                  重试失败 {failedCount} 个
                </button>
              )}
            </div>
          </motion.div>
        )}

        {/* 折叠 / 展开按钮：悬浮在头部色条下方居中、默认常显，不占头部空间（PC / 移动端通用） */}
        {currentTotal > 0 && (
          <button
            type="button"
            onClick={() => setHeaderCollapsed((prev) => !prev)}
            aria-label={collapsed ? "展开下载筛选栏" : "折叠下载筛选栏"}
            aria-expanded={!collapsed}
            title={collapsed ? "展开" : "折叠"}
            className="absolute top-full left-1/2 z-30 mt-0.5 flex h-6 w-14 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full border border-border bg-card/85 text-muted-foreground shadow-sm backdrop-blur-md transition-colors duration-200 hover:bg-accent hover:text-foreground active:scale-95 md:mt-1.5 md:h-5 md:w-12"
          >
            <ChevronUp
              className={cn(
                "size-3.5 transition-transform duration-300 ease-out",
                collapsed && "rotate-180"
              )}
            />
          </button>
        )}
      </motion.div>

      {/* 内容区：移动端撑满整屏（头部玻璃条悬浮其上，内容从下方滚过，顶部留出头部高度的起始空隙） */}
      <div
        data-page-scroll-inner
        className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:overflow-visible"
      >
      {currentTotal === 0 ? (
        <div className="flex min-h-full flex-col items-center justify-center px-3 py-16 text-center max-md:pt-[calc(var(--downloads-header-height)+1rem)] sm:px-5">
          <div className="mb-3 opacity-30">
            <EmptyIcon className="size-12" />
          </div>
          <h2 className="mb-2 text-base font-medium text-muted-foreground sm:text-lg">
            {emptyState.title}
          </h2>
          <p className="text-xs text-muted-foreground/70 sm:text-sm">{emptyState.desc}</p>
        </div>
      ) : filteredCount === 0 ? (
        <SearchEmpty
          keyword={keyword}
          label="任务"
          className="min-h-full justify-center py-0 max-md:pt-[calc(var(--downloads-header-height)+1rem)]"
        />
      ) : (
        <div className="flex flex-col gap-2 px-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))] max-md:pt-[calc(var(--downloads-header-height)+0.5rem)] sm:px-5 md:pb-2">
          {category === "douyin" &&
            filteredDouyin.map((task) => {
              const isCompleted = task.status === "completed"
              const isError = task.status === "error"
              const percent = Math.min(100, Math.round(isError ? 100 : task.progress || 0))
              const filePath =
                isCompleted && task.video_path ? task.video_path : null
              const clickable = Boolean(filePath && onOpenLocation)
              // 已下载完成的任务：点击左侧缩略图直接播放本地视频
              const playable = isCompleted && Boolean(onPreview)
              return (
                <div
                  key={task.task_id}
                  role={clickable ? "button" : undefined}
                  tabIndex={clickable ? 0 : undefined}
                  title={clickable ? "点击打开文件所在位置" : undefined}
                  onClick={clickable ? () => onOpenLocation?.(filePath) : undefined}
                  onKeyDown={
                    clickable
                      ? (e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault()
                            onOpenLocation?.(filePath)
                          }
                        }
                      : undefined
                  }
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg border border-border bg-card p-2.5 sm:gap-3 sm:p-3",
                    clickable &&
                      "cursor-pointer transition-colors hover:border-success/40 hover:bg-accent/40 active:bg-accent"
                  )}
                >
                  {playable ? (
                    <button
                      type="button"
                      aria-label="播放已下载的视频"
                      title="播放已下载的视频"
                      onClick={(e) => {
                        e.stopPropagation()
                        onPreview?.(task.video)
                      }}
                      className="group/thumb relative h-14 w-10 shrink-0 cursor-pointer overflow-hidden rounded-md border border-border focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:h-[72px] sm:w-12"
                    >
                      {task.video.thumbnail ? (
                        <>
                          <img
                            src={task.video.thumbnail}
                            alt={task.video.title}
                            draggable={false}
                            className="size-full object-cover"
                          />
                          <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover/thumb:bg-black/25 group-active/thumb:bg-black/35">
                            <span className="flex size-5 items-center justify-center rounded-full bg-black/55 text-white sm:size-6">
                              <Play className="size-3 fill-current sm:size-3.5" />
                            </span>
                          </span>
                        </>
                      ) : (
                        <span className="flex size-full items-center justify-center bg-muted text-muted-foreground">
                          <Play className="size-4 fill-current" />
                        </span>
                      )}
                    </button>
                  ) : task.video.thumbnail ? (
                    <img
                      src={task.video.thumbnail}
                      alt={task.video.title}
                      className="h-14 w-10 shrink-0 rounded-md border border-border object-cover sm:h-[72px] sm:w-12"
                    />
                  ) : (
                    <div className="h-14 w-10 shrink-0 rounded-md bg-muted sm:h-[72px] sm:w-12" />
                  )}
                  <div className="min-w-0 flex-1">
                    {(task.video.author_nickname || task.video.author_homepage) && (
                      <div className="mb-0.5 flex items-center gap-1 text-xs leading-4 text-muted-foreground">
                        <UserRound className="size-3.5 shrink-0" />
                        {task.video.author_homepage ? (
                          <a
                            href={withDouyinUid(task.video.author_homepage, task.video.author_uid)}
                            target="_blank"
                            rel="noreferrer"
                            title="打开用户主页"
                            onClick={(e) => e.stopPropagation()}
                            className="min-w-0 truncate transition-colors hover:text-primary hover:underline"
                          >
                            {task.video.author_nickname || "查看主页"}
                          </a>
                        ) : (
                          <span className="min-w-0 truncate">
                            {task.video.author_nickname || "未知用户"}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="mb-1.5 truncate text-[11px] font-medium text-foreground">
                      {task.video.title || "无标题"}
                    </div>
                    {/* 已完成的任务不再显示进度条，仅保留完成状态与文件大小信息 */}
                    {!isCompleted && (
                      <Progress
                        value={percent}
                        className={
                          isError
                            ? "h-1.5 bg-destructive/20 [&_[data-slot=progress-indicator]]:bg-destructive"
                            : "h-1.5"
                        }
                      />
                    )}
                    <StatusLine
                      status={task.status}
                      message={task.message || "准备中..."}
                      percent={isCompleted ? undefined : percent}
                    />
                  </div>
                  {isError && onRetryTasks && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        retryTasks([task.task_id], task.task_id)
                      }}
                      disabled={retryingKey !== null}
                      title="重新下载"
                      className="flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1.5 text-[11px] font-medium text-destructive transition-colors hover:bg-destructive/20 active:bg-destructive/30 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <RefreshCw
                        className={cn(
                          "size-3.5 shrink-0",
                          retryingKey === task.task_id && "animate-spin"
                        )}
                      />
                      重新下载
                    </button>
                  )}
                  {clickable && (
                    <span
                      title="打开文件所在位置"
                      aria-hidden="true"
                      className="flex shrink-0 items-center justify-center text-success"
                    >
                      <FolderOpen className="size-4 md:size-6" />
                    </span>
                  )}
                </div>
              )
            })}

          {category === "url" &&
            filteredUrl.map((task) => {
              const isCompleted = task.status === "completed"
              const isError = task.status === "error"
              const percent = Math.min(100, Math.round(task.progress || 0))
              const filePath = isCompleted && task.file_path ? task.file_path : null
              const clickable = Boolean(filePath && onOpenLocation)
              return (
                <div
                  key={task.task_id}
                  role={clickable ? "button" : undefined}
                  tabIndex={clickable ? 0 : undefined}
                  title={clickable ? "点击打开文件所在位置" : undefined}
                  onClick={clickable ? () => onOpenLocation?.(filePath) : undefined}
                  onKeyDown={
                    clickable
                      ? (e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault()
                            onOpenLocation?.(filePath)
                          }
                        }
                      : undefined
                  }
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg border border-border bg-card p-2.5 sm:gap-3 sm:p-3",
                    clickable &&
                      "cursor-pointer transition-colors hover:border-success/40 hover:bg-accent/40 active:bg-accent"
                  )}
                >
                  <div className="flex h-14 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-muted text-muted-foreground">
                    <Link2 className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1.5 truncate text-xs font-medium text-foreground">
                      {task.file_name || task.title || "解析中..."}
                    </div>
                    {/* 已完成的任务不再显示进度条，仅保留完成状态与文件大小信息 */}
                    {!isCompleted && (
                      <Progress
                        value={percent}
                        className={
                          isError
                            ? "h-1.5 bg-destructive/20 [&_[data-slot=progress-indicator]]:bg-destructive"
                            : "h-1.5"
                        }
                      />
                    )}
                    <StatusLine
                      status={task.status}
                      message={
                        isCompleted
                          ? task.message || "下载完成"
                          : task.message || URL_STATUS_LABEL[task.status] || task.status
                      }
                      percent={isCompleted ? undefined : percent}
                    />
                  </div>
                  {isError && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        retryTasks([task.task_id], task.task_id)
                      }}
                      disabled={retryingKey !== null}
                      title="重新下载"
                      className="flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1.5 text-[11px] font-medium text-destructive transition-colors hover:bg-destructive/20 active:bg-destructive/30 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <RefreshCw
                        className={cn(
                          "size-3.5 shrink-0",
                          retryingKey === task.task_id && "animate-spin"
                        )}
                      />
                      重新下载
                    </button>
                  )}
                  {clickable && (
                    <span
                      title="打开文件所在位置"
                      aria-hidden="true"
                      className="flex shrink-0 items-center justify-center text-success"
                    >
                      <FolderOpen className="size-4 md:size-6" />
                    </span>
                  )}
                </div>
              )
            })}

        </div>
      )}
      </div>
    </div>
  )
}

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react"
import {
  ArrowDownToLine,
  CheckCircle2,
  FolderOpen,
  Link2,
  Loader2,
  XCircle,
} from "lucide-react"

import { HeaderSlot } from "@/components/HeaderSlot"
import { ListSearch, SearchEmpty } from "@/components/ListSearch"
import { Progress } from "@/components/ui/progress"

import { api } from "@/lib/api"
import { matchesKeyword } from "@/lib/search"
import type { UrlDownloadTask, Video } from "@/lib/types"
import { cn } from "@/lib/utils"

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
  percent: number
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
      <span className="ml-auto shrink-0 tabular-nums text-muted-foreground">{percent}%</span>
    </div>
  )
}

interface DownloadsPageProps {
  active: boolean
  tasks: Record<string, DownloadTask>
  /** 点击已下载完成的任务时跳转到对应文件位置（传入文件路径） */
  onOpenLocation?: (path?: string | null) => void
}

export function DownloadsPage({
  active,
  tasks,
  onOpenLocation,
}: DownloadsPageProps) {
  const [keyword, setKeyword] = useState("")
  const [category, setCategory] = useState<DownloadCategory>("douyin")
  const [urlTasks, setUrlTasks] = useState<UrlDownloadTask[]>([])
  const headerRef = useRef<HTMLDivElement>(null)
  // 移动端头部绝对定位脱离文档流，这里测量其高度作为内容顶部占位，保证首屏与头部不重叠
  const [headerHeight, setHeaderHeight] = useState(0)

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

  // 当前分类的任务统计
  const currentTasks = category === "douyin" ? taskList : urlTasks
  const currentTotal = currentTasks.length
  const completedCount = currentTasks.filter((task) => task.status === "completed").length
  const failedCount = currentTasks.filter((task) => task.status === "error").length
  const activeCount = currentTotal - completedCount - failedCount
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

      {/* 下载分类与搜索：移动端绝对定位在页面顶部，不随内部列表滚动 */}
      <div
        ref={headerRef}
        className="z-20 w-full shrink-0 bg-background px-3 pt-4 pb-3 max-md:absolute max-md:inset-x-0 max-md:top-0 sm:px-5 max-md:pt-[calc(var(--status-bar-height)+1rem)]"
      >
        <div
          role="tablist"
          aria-label="下载分类"
          className="flex items-center gap-1 rounded-xl border border-border bg-card p-1 md:mx-auto md:w-[560px] md:rounded-lg"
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
                  "flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-3 text-[14px] font-medium transition-colors sm:text-[15px] md:h-8 md:gap-1.5 md:rounded-md md:px-2 md:text-[13px]",
                  selected
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                )}
              >
                <Icon className="size-5 shrink-0 md:size-4" />
                <span className="truncate">{tab.label}</span>
                {count > 0 && (
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-[11px] leading-none tabular-nums",
                      selected
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {count}
                  </span>
                )}
              </button>
            )
          })}
        </div>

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

      {/* 内容区：移动端独立滚动且从绝对定位头部下方开始，内容一直上滑也不会被头部遮挡 */}
      <div
        data-page-scroll-inner
        className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden max-md:mt-[var(--downloads-header-height)] md:mt-0 md:overflow-visible"
      >
      {currentTotal === 0 ? (
        <div className="flex flex-col items-center px-3 py-16 text-center sm:px-5">
          <div className="mb-3 opacity-30">
            <EmptyIcon className="size-12" />
          </div>
          <h2 className="mb-2 text-base font-medium text-muted-foreground sm:text-lg">
            {emptyState.title}
          </h2>
          <p className="text-xs text-muted-foreground/70 sm:text-sm">{emptyState.desc}</p>
        </div>
      ) : filteredCount === 0 ? (
        <SearchEmpty keyword={keyword} label="任务" />
      ) : (
        <div className="flex flex-col gap-2 px-3 pb-2 sm:px-5">
          {category === "douyin" &&
            filteredDouyin.map((task) => {
              const isError = task.status === "error"
              const percent = Math.min(100, Math.round(isError ? 100 : task.progress || 0))
              const filePath =
                task.status === "completed" && task.video_path ? task.video_path : null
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
                  {task.video.thumbnail ? (
                    <img
                      src={task.video.thumbnail}
                      alt={task.video.title}
                      className="h-14 w-10 shrink-0 rounded-md border border-border object-cover"
                    />
                  ) : (
                    <div className="h-14 w-10 shrink-0 rounded-md bg-muted" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="mb-1.5 truncate text-xs font-medium text-foreground">
                      {task.video.title || "无标题"}
                    </div>
                    <Progress
                      value={percent}
                      className={
                        isError
                          ? "h-1.5 bg-destructive/20 [&_[data-slot=progress-indicator]]:bg-destructive"
                          : "h-1.5"
                      }
                    />
                    <StatusLine
                      status={task.status}
                      message={task.message || "准备中..."}
                      percent={percent}
                    />
                  </div>
                  {clickable && (
                    <span className="flex shrink-0 flex-col items-center gap-0.5 text-[10px] leading-none text-success">
                      <FolderOpen className="size-4" />
                      打开位置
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
                    <Progress
                      value={percent}
                      className={
                        isError
                          ? "h-1.5 bg-destructive/20 [&_[data-slot=progress-indicator]]:bg-destructive"
                          : "h-1.5"
                      }
                    />
                    <StatusLine
                      status={task.status}
                      message={
                        isCompleted
                          ? task.message || "下载完成"
                          : task.message || URL_STATUS_LABEL[task.status] || task.status
                      }
                      percent={percent}
                    />
                  </div>
                  {clickable && (
                    <span className="flex shrink-0 flex-col items-center gap-0.5 text-[10px] leading-none text-success">
                      <FolderOpen className="size-4" />
                      打开位置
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

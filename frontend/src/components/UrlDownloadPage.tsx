import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Film,
  FolderOpen,
  Info,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  Trash2,
  X,
  XCircle,
} from "lucide-react"

import { HeaderSlot, HeaderSubSlot } from "@/components/HeaderSlot"
import { ListSearch, SearchEmpty } from "@/components/ListSearch"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ClearableInput } from "@/components/ui/clearable-input"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"

import { api } from "@/lib/api"
import { matchesKeyword } from "@/lib/search"
import type { UrlDownloadTask, UrlProbeResult } from "@/lib/types"
import { cn } from "@/lib/utils"

interface UrlDownloadPageProps {
  active: boolean
  onToast: (msg: string, type?: "info" | "success" | "error") => void
  onOpenDownloads: () => void
}

interface StoredTaskRef {
  task_id: string
  url: string
  title: string
  created_at: number
}

const STORAGE_KEY = "url-download-tasks"
const POLL_INTERVAL = 800

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return "-"
  const total = Math.round(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, "0")
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

function formatSize(bytes: number): string {
  if (!bytes) return "-"
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

const STATUS_LABEL: Record<string, string> = {
  parsing: "解析中",
  downloading: "下载中",
  merging: "合并转码中",
  completed: "已完成",
  error: "失败",
}

function readStoredTasks(): StoredTaskRef[] {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item) => item && typeof item.task_id === "string")
      .slice(0, 30)
  } catch {
    return []
  }
}

function writeStoredTasks(tasks: UrlDownloadTask[]) {
  try {
    const refs: StoredTaskRef[] = tasks.slice(0, 30).map((task) => ({
      task_id: task.task_id,
      url: task.url,
      title: task.title,
      created_at: task.created_at,
    }))
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(refs))
  } catch {
    /* ignore */
  }
}

export function UrlDownloadPage({ active, onToast, onOpenDownloads }: UrlDownloadPageProps) {
  const [url, setUrl] = useState("")
  const [filename, setFilename] = useState("")
  const [referer, setReferer] = useState("")
  const [cookie, setCookie] = useState("")
  const [showAdvanced, setShowAdvanced] = useState(false)

  const [probing, setProbing] = useState(false)
  const [probe, setProbe] = useState<UrlProbeResult | null>(null)
  const [starting, setStarting] = useState(false)

  const [tasks, setTasks] = useState<UrlDownloadTask[]>([])
  const [restoring, setRestoring] = useState(true)
  const [keyword, setKeyword] = useState("")
  const keywordText = keyword.trim()
  const filteredTasks = keywordText
    ? tasks.filter((task) =>
        matchesKeyword(keywordText, [
          task.file_name,
          task.title,
          task.url,
          task.message,
          task.status,
          STATUS_LABEL[task.status],
        ])
      )
    : tasks

  const urlInputRef = useRef<HTMLInputElement>(null)
  const tasksRef = useRef<UrlDownloadTask[]>([])
  tasksRef.current = tasks
  const notifiedRef = useRef<Set<string>>(new Set())

  const sortTasks = (list: UrlDownloadTask[]) =>
    [...list].sort((a, b) => (b.created_at || 0) - (a.created_at || 0))

  const mergeTasks = useCallback((incoming: UrlDownloadTask[]) => {
    if (incoming.length === 0) return
    setTasks((prev) => {
      const map = new Map(prev.map((task) => [task.task_id, task]))
      let changed = false
      for (const task of incoming) {
        const existing = map.get(task.task_id)
        // 服务端快照总是更新，除非本地已有更新的完成态
        if (!existing || existing.status !== "completed" || task.status === "completed") {
          map.set(task.task_id, { ...existing, ...task })
          changed = true
        }
      }
      if (!changed) return prev
      return sortTasks(Array.from(map.values()))
    })
  }, [])

  // 任务列表变化时同步写入本地存储，刷新页面后可恢复
  useEffect(() => {
    if (restoring) return
    writeStoredTasks(tasks)
  }, [tasks, restoring])

  // 页面挂载时从后端恢复上一次的下载任务（刷新页面/重启后仍可看到进度）
  useEffect(() => {
    let cancelled = false
    const stored = readStoredTasks()
    if (stored.length === 0) {
      setRestoring(false)
      return
    }
    ;(async () => {
      try {
        const data = await api.urlDownloadStatus(stored.map((item) => item.task_id))
        if (cancelled) return
        const restored: UrlDownloadTask[] = Object.values(data.tasks || {})
        if (restored.length > 0) {
          // 已完成的旧任务不重复弹提示
          restored.forEach((task) => {
            if (task.status === "completed" || task.status === "error") {
              notifiedRef.current.add(task.task_id)
            }
          })
          mergeTasks(restored)
        } else {
          writeStoredTasks([])
        }
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setRestoring(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [mergeTasks])

  const activeIds = useMemo(
    () =>
      tasks
        .filter((task) => task.status !== "completed" && task.status !== "error")
        .map((task) => task.task_id),
    [tasks]
  )
  const activeKey = activeIds.join(",")

  // 轮询进行中的任务
  useEffect(() => {
    if (!activeKey) return
    const ids = activeKey.split(",")
    let stopped = false
    let timer = 0

    const poll = async () => {
      try {
        const data = await api.urlDownloadStatus(ids)
        if (stopped) return
        const incoming = Object.values(data.tasks || {})
        mergeTasks(incoming)
        incoming.forEach((task) => {
          if (task.status === "completed" && !notifiedRef.current.has(task.task_id)) {
            notifiedRef.current.add(task.task_id)
            const name = task.file_name || task.title || "视频"
            onToast(`「${name}」下载完成`, "success")
          }
          if (task.status === "error" && !notifiedRef.current.has(task.task_id)) {
            notifiedRef.current.add(task.task_id)
            onToast(task.message || "下载失败", "error")
          }
        })
      } catch {
        /* 网络抖动时等待下一次轮询 */
      }
      if (!stopped) {
        timer = window.setTimeout(poll, POLL_INTERVAL)
      }
    }

    timer = window.setTimeout(poll, POLL_INTERVAL)
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [activeKey, mergeTasks, onToast])

  async function handleProbe() {
    const target = url.trim()
    if (!target) {
      onToast("请先粘贴 M3U8 视频链接", "error")
      return
    }
    if (probing) return
    setProbing(true)
    setProbe(null)
    try {
      const data = await api.probeUrl({ url: target, referer: referer.trim(), cookie: cookie.trim() })
      if (data.success) {
        setProbe(data)
      } else {
        onToast(data.message || "解析失败", "error")
      }
    } catch {
      onToast("解析请求失败，请检查后端服务是否正常运行", "error")
    } finally {
      setProbing(false)
    }
  }

  async function handleStartDownload(sourceUrl?: string, sourceName?: string) {
    const target = (sourceUrl ?? url).trim()
    if (!target) {
      onToast("请先粘贴 M3U8 视频链接", "error")
      return
    }
    if (starting) return
    setStarting(true)
    try {
      const data = await api.startUrlDownload({
        url: target,
        filename: (sourceName ?? filename).trim(),
        referer: referer.trim(),
        cookie: cookie.trim(),
      })
      if (!data.success || !data.task) {
        onToast(data.message || "创建下载任务失败", "error")
        return
      }
      mergeTasks([data.task])
      onToast("已开始下载，合并完成后会自动转为 MP4", "success")
      if (!sourceUrl) {
        setProbe(null)
      }
    } catch {
      onToast("下载请求失败，请检查后端服务是否正常运行", "error")
    } finally {
      setStarting(false)
    }
  }

  function handleRemoveTask(taskId: string) {
    setTasks(tasksRef.current.filter((task) => task.task_id !== taskId))
  }

  function handleClearFinished() {
    setTasks(
      tasksRef.current.filter(
        (task) => task.status !== "completed" && task.status !== "error"
      )
    )
  }

  const finishedCount = tasks.filter(
    (task) => task.status === "completed" || task.status === "error"
  ).length
  const runningCount = tasks.length - finishedCount

  return (
    <div className="list-bottom-safe mx-auto w-full max-w-2xl px-3 pt-4 sm:px-5 sm:pt-5">
      {active && (
        <HeaderSlot>
          <div className="flex h-11 w-full min-w-0 items-center justify-center pr-[3.25rem] md:hidden">
            <h2 className="truncate text-base font-semibold">链接下载</h2>
          </div>
          <div className="hidden w-full min-w-0 items-center gap-2 md:flex">
            <h2 className="shrink-0 text-base font-semibold">链接下载</h2>
            {tasks.length > 0 && (
              <span className="truncate text-xs text-muted-foreground">
                {runningCount > 0
                  ? `正在处理 ${runningCount} 个`
                  : `共 ${tasks.length} 个任务`}
                {finishedCount > 0 ? ` · 已结束 ${finishedCount} 个` : ""}
              </span>
            )}
          </div>
        </HeaderSlot>
      )}

      {active && tasks.length > 0 && (
        <HeaderSubSlot>
          <div className="flex min-w-0 items-center justify-center px-2 pb-2 md:hidden">
            <span className="truncate text-center text-sm text-foreground">
              {runningCount > 0
                ? `正在处理 ${runningCount} 个`
                : `共 ${tasks.length} 个任务`}
              {finishedCount > 0 ? ` · 已结束 ${finishedCount} 个` : ""}
            </span>
          </div>
        </HeaderSubSlot>
      )}

      {/* 链接输入 */}
      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold">
          <Link2 className="size-4 text-primary" />
          通过视频链接下载
        </h3>
        <p className="mt-2 mb-4 text-xs text-muted-foreground">
          粘贴 M3U8（HLS）视频链接，自动下载全部分片，合并并转换为 MP4 视频保存到下载目录下的「链接下载」文件夹。
        </p>

        <div className="flex flex-col gap-2.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative w-full min-w-0 sm:flex-1">
              <Input
                ref={urlInputRef}
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value)
                  setProbe(null)
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleStartDownload()
                }}
                placeholder="粘贴 M3U8 视频链接，例如 https://example.com/video/index.m3u8"
                className="h-10 w-full pr-10 text-[13px]"
                spellCheck={false}
              />
              {url && (
                <button
                  type="button"
                  aria-label="清空链接"
                  title="清空链接"
                  onClick={() => {
                    setUrl("")
                    setProbe(null)
                    urlInputRef.current?.focus()
                  }}
                  className="absolute top-1/2 right-1.5 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
            <Button
              variant="outline"
              onClick={handleProbe}
              disabled={probing || !url.trim()}
              className="h-10 w-full shrink-0 px-3 sm:w-auto"
              title="解析链接，查看标题、时长与清晰度"
            >
              {probing ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
              解析
            </Button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <ClearableInput
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleStartDownload()
              }}
              placeholder="保存文件名（可选，默认自动识别，无需填写 .mp4）"
              wrapperClassName="w-full min-w-0 sm:flex-1"
              className="h-10 w-full text-[13px]"
              spellCheck={false}
            />
            <Button
              onClick={() => handleStartDownload()}
              disabled={starting || !url.trim()}
              className="h-10 w-full shrink-0 px-4 sm:w-auto"
            >
              {starting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              开始下载
            </Button>
          </div>

          {/* 高级选项 */}
          <div>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              <ChevronDown
                className={cn("size-3.5 transition-transform", showAdvanced && "rotate-180")}
              />
              高级选项（部分站点需要）
            </button>
            {showAdvanced && (
              <div className="mt-2.5 flex flex-col gap-2.5 rounded-lg border border-border bg-muted/30 p-3">
                <div>
                  <label className="mb-1 block text-[11px] text-muted-foreground">
                    Referer（来源页地址，遇到 403 时填写）
                  </label>
                  <ClearableInput
                    value={referer}
                    onChange={(e) => setReferer(e.target.value)}
                    placeholder="例如 https://www.example.com/"
                    wrapperClassName="w-full"
                    className="h-9 text-xs sm:h-8"
                    spellCheck={false}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-muted-foreground">
                    Cookie（需要登录/鉴权的视频可填写）
                  </label>
                  <ClearableInput
                    value={cookie}
                    onChange={(e) => setCookie(e.target.value)}
                    placeholder="从浏览器开发者工具复制 Cookie"
                    wrapperClassName="w-full"
                    className="h-9 text-xs sm:h-8"
                    spellCheck={false}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 解析结果 */}
        {probe?.success && (
          <div className="mt-3 rounded-lg border border-border bg-muted/30 p-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
              <Info className="size-3.5 text-primary" />
              <span className="truncate">{probe.title || "未识别到标题"}</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {probe.resolution && (
                <Badge variant="secondary" className="gap-1 font-normal">
                  <Film className="size-3" />
                  {probe.resolution}
                </Badge>
              )}
              <Badge variant="secondary" className="gap-1 font-normal">
                <Clock className="size-3" />
                {formatDuration(probe.duration || 0)}
              </Badge>
              <Badge variant="secondary" className="font-normal">
                {probe.segment_count || 0} 个分片
              </Badge>
              {probe.encrypted ? (
                <Badge variant="warning" className="gap-1 font-normal">
                  <Lock className="size-3" />
                  {probe.encryption || "加密"}
                </Badge>
              ) : (
                <Badge variant="success" className="font-normal">
                  未加密
                </Badge>
              )}
              {probe.is_live && (
                <Badge variant="warning" className="font-normal">
                  直播流
                </Badge>
              )}
            </div>
            {probe.is_live && (
              <p className="mt-2 text-[11px] text-muted-foreground">
                该链接是直播/实时流，只会保存当前列表中的分片内容。
              </p>
            )}
            {probe.ffmpeg_ready === false && (
              <p className="mt-2 text-[11px] text-destructive">
                当前环境未检测到 ffmpeg，暂时无法合并转 MP4，请重新安装完整程序。
              </p>
            )}
          </div>
        )}
      </section>

      {/* 任务列表 */}
      <section className="mt-4 rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Film className="size-4 text-primary" />
            下载任务
          </h3>
          {finishedCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleClearFinished}
              className="h-8 gap-1 px-2 text-xs text-muted-foreground sm:h-7"
            >
              <Trash2 className="size-3.5" />
              清除已结束
            </Button>
          )}
        </div>

        {tasks.length > 0 && (
          <ListSearch
            value={keyword}
            onChange={setKeyword}
            placeholder="搜索文件名 / 链接 / 状态"
            countText={keywordText ? `匹配 ${filteredTasks.length} / ${tasks.length} 个` : undefined}
            className="mb-3"
          />
        )}

        {restoring && tasks.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            正在恢复任务...
          </div>
        ) : tasks.length === 0 ? (
          <div className="flex flex-col items-center py-8 text-center">
            <div className="mb-2 opacity-30">
              <Link2 className="size-9" />
            </div>
            <p className="text-sm text-muted-foreground">暂无链接下载任务</p>
            <p className="mt-1 text-xs text-muted-foreground/70">
              在上方粘贴 M3U8 链接，点击「开始下载」即可
            </p>
          </div>
        ) : filteredTasks.length === 0 ? (
          <SearchEmpty keyword={keyword} label="任务" className="py-8" />
        ) : (
          <div className="flex flex-col gap-2.5">
            {filteredTasks.map((task) => {
              const isCompleted = task.status === "completed"
              const isError = task.status === "error"
              const percent = isError
                ? Math.max(0, Math.min(100, Math.round(task.progress || 0)))
                : Math.min(100, Math.round(task.progress || 0))
              return (
                <div
                  key={task.task_id}
                  className="rounded-lg border border-border bg-background/40 p-3"
                >
                  <div className="flex items-start gap-2">
                    <div className="mt-0.5 shrink-0">
                      {isCompleted ? (
                        <CheckCircle2 className="size-4 text-success" />
                      ) : isError ? (
                        <XCircle className="size-4 text-destructive" />
                      ) : (
                        <Loader2 className="size-4 animate-spin text-primary" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <div className="min-w-0 flex-1 truncate text-[13px] font-medium">
                          {task.file_name || task.title || "解析中..."}
                        </div>
                        <Badge
                          variant={
                            isCompleted ? "success" : isError ? "destructive" : "secondary"
                          }
                          className="shrink-0 font-normal"
                        >
                          {STATUS_LABEL[task.status] || task.status}
                        </Badge>
                      </div>
                      <div
                        className="mt-1 truncate text-[11px] text-muted-foreground"
                        title={task.url}
                      >
                        {isError ? task.message : task.url}
                      </div>

                      {!isCompleted && !isError && (
                        <div className="mt-2">
                          <Progress value={percent} className="h-1.5" />
                          <div className="mt-1.5 text-[11px] text-muted-foreground">
                            {task.message}
                          </div>
                        </div>
                      )}

                      {isCompleted && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <span className="text-[11px] text-muted-foreground">
                            {task.message}
                            {task.resolution ? ` · ${task.resolution}` : ""}
                            {task.file_size ? ` · ${formatSize(task.file_size)}` : ""}
                          </span>
                          <div className="flex items-center gap-1">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={onOpenDownloads}
                              className="h-8 gap-1 px-2.5 text-xs sm:h-7 sm:px-2"
                            >
                              <FolderOpen className="size-3.5" />
                              打开目录
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => handleRemoveTask(task.task_id)}
                              title="移除记录"
                              className="size-8 text-muted-foreground sm:size-7"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </div>
                      )}

                      {isError && (
                        <div className="mt-2 flex items-center gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleStartDownload(task.url, task.title)}
                            disabled={starting}
                            className="h-8 gap-1 px-2.5 text-xs sm:h-7 sm:px-2"
                          >
                            <RefreshCw className="size-3.5" />
                            重试
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => handleRemoveTask(task.task_id)}
                            title="移除记录"
                            className="size-8 text-muted-foreground sm:size-7"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

    </div>
  )
}

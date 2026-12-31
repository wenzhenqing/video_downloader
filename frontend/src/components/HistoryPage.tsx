import { useCallback, useEffect, useRef, useState } from "react"
import { motion } from "motion/react"
import {
  History,
  Trash2,
  ExternalLink,
  RefreshCw,
  Play,
  ChevronDown,
} from "lucide-react"

import { HeaderSlot } from "@/components/HeaderSlot"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

import { api } from "@/lib/api"
import { cn } from "@/lib/utils"

interface HistoryItem {
  id: string
  title: string
  url: string
  author_nickname?: string
  local_path: string
  download_time: string
  file_size: number
}

interface HistoryPageProps {
  active: boolean
  onToast: (msg: string, type?: "success" | "error") => void
  onAuthorClick: (videoId: string) => void
}

const PAGE_SIZE = 20

function formatSize(bytes: number): string {
  if (!bytes) return "-"
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

export function HistoryPage({ active, onToast, onAuthorClick }: HistoryPageProps) {
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [loading, setLoading] = useState(false)
  const [playing, setPlaying] = useState<HistoryItem | null>(null)
  const loadingRef = useRef(false)

  const hasMore = visibleCount < history.length
  const visibleItems = history.slice(0, visibleCount)

  const loadHistory = useCallback(async () => {
    if (loadingRef.current) return
    loadingRef.current = true
    setLoading(true)
    try {
      const data = await api.getHistory()
      if (data.success) {
        const items = Object.entries(data.history).map(([id, item]) => ({
          ...item,
          id,
        })) as HistoryItem[]
        items.sort((a, b) => (b.download_time || "").localeCompare(a.download_time || ""))
        setHistory(items)
        setVisibleCount(PAGE_SIZE)
      }
    } catch {
      /* ignore */
    } finally {
      loadingRef.current = false
      setLoading(false)
    }
  }, [])

  const loadMore = useCallback(() => {
    setVisibleCount((count) => Math.min(count + PAGE_SIZE, history.length))
  }, [history.length])

  // 每次进入「获取记录」页重新拉取，并回到第一页
  useEffect(() => {
    if (active) loadHistory()
  }, [active, loadHistory])

  // 滚动到底部自动加载下一页（仅在页面可见且有更多记录时生效）
  useEffect(() => {
    if (!active || !hasMore) return
    const onScroll = () => {
      const scrollTop = window.scrollY || document.documentElement.scrollTop
      const docHeight = document.documentElement.scrollHeight
      if (scrollTop + window.innerHeight >= docHeight - 800) {
        loadMore()
      }
    }
    window.addEventListener("scroll", onScroll)
    return () => window.removeEventListener("scroll", onScroll)
  }, [active, hasMore, loadMore])

  // 首屏内容不足一屏时自动继续加载，避免无法滚动触发下一页
  useEffect(() => {
    if (!active || !hasMore || loading) return
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 800) {
      loadMore()
    }
  }, [active, hasMore, loading, visibleCount, loadMore])

  async function handleClear() {
    if (!window.confirm("确定要清除所有历史记录吗？")) return
    try {
      const data = await api.clearHistory()
      if (data.success) {
        onToast("历史记录已清除", "success")
        setHistory([])
        setVisibleCount(PAGE_SIZE)
      }
    } catch {
      onToast("清除失败", "error")
    }
  }

  return (
    <div>
      {active && (
        <HeaderSlot>
          <div className="flex w-full min-w-0 items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="shrink-0 text-base font-semibold">获取记录</h2>
              {history.length > 0 && (
                <span className="shrink-0 text-xs text-muted-foreground">
                  共 {history.length} 条
                </span>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title="刷新"
                aria-label="刷新"
                onClick={loadHistory}
                disabled={loading}
                className="shrink-0"
              >
                <RefreshCw className={cn("size-4", loading && "animate-spin")} />
              </Button>
            </div>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleClear}
              className="shrink-0"
            >
              <Trash2 className="size-4" />
              清除记录
            </Button>
          </div>
        </HeaderSlot>
      )}

      <div className="px-5 pt-4">
      {loading && history.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <RefreshCw className="size-4 animate-spin" />
          加载中...
        </div>
      ) : history.length === 0 ? (
        <div className="flex flex-col items-center px-5 py-16 text-center">
          <div className="mb-3 opacity-30">
            <History className="size-12" />
          </div>
          <h2 className="mb-2 text-lg font-medium text-muted-foreground">暂无下载记录</h2>
          <p className="text-sm text-muted-foreground/70">下载视频后，记录会显示在这里</p>
        </div>
      ) : (
        <div className="space-y-2">
        {visibleItems.map((item, i) => (
          <motion.div
            key={item.id || i}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: (i % PAGE_SIZE) * 0.03 }}
            role="button"
            tabIndex={0}
            onClick={() => setPlaying(item)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault()
                setPlaying(item)
              }
            }}
            className="flex cursor-pointer items-center gap-3 rounded-lg border border-border bg-card p-3 transition-colors hover:border-primary/40 hover:bg-accent/50"
          >
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
              <Play className="size-4 fill-current" />
            </div>
            <div className="min-w-0 flex-1">
              {item.author_nickname && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onAuthorClick(item.id)
                  }}
                  title="获取该作者作品"
                  className="max-w-full cursor-pointer truncate text-left text-[11px] text-muted-foreground transition-colors hover:text-primary hover:underline"
                >
                  {item.author_nickname}
                </button>
              )}
              <div className="truncate text-[13px] font-medium text-foreground">
                {item.title || "无标题"}
              </div>
              <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                <span>{item.download_time || "-"}</span>
                <span>·</span>
                <span>{formatSize(item.file_size)}</span>
              </div>
            </div>
            <Badge variant="success" className="shrink-0">
              已下载
            </Badge>
            {item.url && (
              <a
                href={item.url}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-muted-foreground transition-colors hover:text-primary"
                title="查看原视频"
              >
                <ExternalLink className="size-4" />
              </a>
            )}
          </motion.div>
        ))}
        </div>
      )}
      {history.length > 0 && (
        <div className="flex flex-col items-center gap-2 py-6">
          {hasMore ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={loadMore}
                className="gap-1.5"
              >
                <ChevronDown className="size-4" />
                加载更多
              </Button>
              <span className="text-xs text-muted-foreground">
                已显示 {visibleItems.length} / {history.length} 条
              </span>
            </>
          ) : (
            <span className="text-xs text-muted-foreground">
              没有更多了 · 共 {history.length} 条
            </span>
          )}
        </div>
      )}
      </div>

      <Dialog
        open={Boolean(playing)}
        onOpenChange={(open) => {
          if (!open) setPlaying(null)
        }}
      >
        <DialogContent className="flex max-h-[calc(100dvh-24px)] w-[min(92vw,420px)] max-w-none flex-col gap-0 overflow-hidden rounded-2xl border-0 bg-black p-0 text-white shadow-[0_20px_60px_rgba(0,0,0,0.7)] ring-1 ring-white/10 sm:max-w-none [&_[data-slot=dialog-close]]:top-2.5 [&_[data-slot=dialog-close]]:right-2.5 [&_[data-slot=dialog-close]]:z-10 [&_[data-slot=dialog-close]]:bg-black/50 [&_[data-slot=dialog-close]]:text-white [&_[data-slot=dialog-close]]:backdrop-blur-sm [&_[data-slot=dialog-close]]:hover:bg-white/20 [&_[data-slot=dialog-close]]:hover:text-white">
          {playing && (
            <>
              <video
                key={playing.id}
                src={`/api/play/${encodeURIComponent(playing.id)}`}
                controls
                autoPlay
                playsInline
                preload="metadata"
                onError={() => onToast("播放失败，本地视频文件可能已被移动或删除", "error")}
                className="block max-h-[72dvh] min-h-[180px] w-full bg-black object-contain"
              />
              <DialogHeader className="shrink-0 gap-1 px-3 py-2.5">
                <DialogTitle className="line-clamp-2 text-xs leading-snug font-medium text-white">
                  {playing.title || "无标题"}
                </DialogTitle>
                <DialogDescription className="text-[11px] text-white/60">
                  {[
                    playing.author_nickname,
                    playing.download_time,
                    formatSize(playing.file_size),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </DialogDescription>
              </DialogHeader>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

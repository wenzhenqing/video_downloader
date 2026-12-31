import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { Download, Loader2, RefreshCw } from "lucide-react"

import { FetchAllButton } from "@/components/FetchAllButton"
import { HeaderSlot } from "@/components/HeaderSlot"
import { VideoCard } from "@/components/VideoCard"
import { Button } from "@/components/ui/button"

import type { Video } from "@/lib/types"
import { cn } from "@/lib/utils"

interface VideoFeedProps {
  active: boolean
  title: string
  loadingText: string
  errorText: string
  emptyIcon: ReactNode
  emptyTitle: string
  emptyText: string
  fetchPage: (
    cursor: number,
    count: number
  ) => Promise<{
    success: boolean
    message?: string
    videos?: Video[]
    has_more?: boolean
    cursor?: number
    total?: number
  }>
  onToast: (msg: string, type?: "success" | "error") => void
  onPreview: (video: Video) => void
  onDownloadVideos: (videos: Video[]) => Promise<boolean>
  downloadedMap: Record<string, string>
  onAuthorClick: (video: Video) => void
  allPageSize?: number
}

export function VideoFeed({
  active,
  title,
  loadingText,
  errorText,
  emptyIcon,
  emptyTitle,
  emptyText,
  fetchPage,
  onToast,
  onPreview,
  onDownloadVideos,
  downloadedMap,
  onAuthorClick,
  allPageSize = 50,
}: VideoFeedProps) {
  const [videos, setVideos] = useState<Video[]>([])
  const [loading, setLoading] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [total, setTotal] = useState(0)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [fetchingAll, setFetchingAll] = useState(false)
  const [allProgress, setAllProgress] = useState({ loaded: 0, total: 0 })
  const [allDone, setAllDone] = useState(false)
  // 中途取消/失败后保留进度，按钮显示「继续获取」并从断点续拉
  const [allPaused, setAllPaused] = useState(false)
  const loaded = useRef(false)
  const loadingRef = useRef(false)
  const cursorRef = useRef(0)
  const fetchingAllRef = useRef(false)
  const cancelAllRef = useRef(false)
  const allSeenRef = useRef<Set<string>>(new Set())

  const load = useCallback(
    async (reset: boolean) => {
      if (loadingRef.current || fetchingAllRef.current) return
      loadingRef.current = true
      setLoading(true)
      try {
        const data = await fetchPage(reset ? 0 : cursorRef.current, 18)
        if (data.success && data.videos) {
          if (reset) {
            allSeenRef.current = new Set(data.videos.map((v) => v.id))
            setAllPaused(false)
            setAllDone(false)
            setVideos(data.videos)
          } else {
            const fresh = data.videos.filter((v) => !allSeenRef.current.has(v.id))
            fresh.forEach((v) => allSeenRef.current.add(v.id))
            if (fresh.length > 0) setVideos((prev) => [...prev, ...fresh])
          }
          cursorRef.current = data.cursor || 0
          setHasMore(data.has_more || false)
          if (data.total) setTotal(data.total)
        } else {
          onToast(data.message || errorText, "error")
        }
      } catch {
        onToast("网络请求失败", "error")
      } finally {
        loadingRef.current = false
        setLoading(false)
      }
    },
    [fetchPage, errorText, onToast]
  )

  useEffect(() => {
    if (!loaded.current) {
      loaded.current = true
      load(true)
    }
  }, [load])

  // 滚动到底部自动加载更多（仅在页面可见时生效）
  useEffect(() => {
    if (!active || !hasMore) return
    const onScroll = () => {
      const scrollTop = window.scrollY || document.documentElement.scrollTop
      const windowHeight = window.innerHeight
      const docHeight = document.documentElement.scrollHeight
      if (scrollTop + windowHeight >= docHeight - 800) {
        load(false)
      }
    }
    window.addEventListener("scroll", onScroll)
    return () => window.removeEventListener("scroll", onScroll)
  }, [active, hasMore, load])

  function toggleSelect(video: Video) {
    if (video.downloaded || downloadedMap[video.id]) return
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(video.id)) next.delete(video.id)
      else next.add(video.id)
      return next
    })
  }

  useEffect(() => {
    if (Object.keys(downloadedMap).length === 0) return
    setSelectedIds((prev) => {
      const next = new Set(prev)
      videos.forEach((v) => {
        if ((v.downloaded || downloadedMap[v.id]) && next.has(v.id)) next.delete(v.id)
      })
      return next.size === prev.size ? prev : next
    })
  }, [videos, downloadedMap])

  async function downloadSelected() {
    const selectable = videos.filter((v) => selectedIds.has(v.id) && !v.downloaded && !downloadedMap[v.id])
    if (selectable.length === 0) {
      onToast("请先选择要下载的视频", "error")
      return
    }
    await onDownloadVideos(selectable)
  }

  function handleRefresh() {
    if (fetchingAllRef.current) return
    setSelectedIds(new Set())
    setAllDone(false)
    setAllPaused(false)
    setAllProgress({ loaded: 0, total: 0 })
    cursorRef.current = 0
    load(true)
  }

  async function fetchAll() {
    if (fetchingAllRef.current) {
      cancelAllRef.current = true
      return
    }
    // 上次中断过，或页面已有数据：保留已加载数据，从当前进度继续往下获取
    const resuming = !allDone && (allPaused || videos.length > 0)
    fetchingAllRef.current = true
    cancelAllRef.current = false
    setFetchingAll(true)
    setAllDone(false)
    setAllPaused(false)
    setLoading(true)
    if (!resuming) {
      setSelectedIds(new Set())
      setVideos([])
      setAllProgress({ loaded: 0, total })
      allSeenRef.current = new Set()
      cursorRef.current = 0
    }

    let cursor = resuming ? cursorRef.current : 0
    let more = true
    let guard = 0
    let finalTotal = 0
    let firstBatch = !resuming
    let failed = false
    const seen = allSeenRef.current
    if (resuming) {
      // 确保已有数据都在去重集合里，避免继续获取时重复追加
      videos.forEach((v) => seen.add(v.id))
      setAllProgress({ loaded: seen.size, total: total || 0 })
    }

    try {
      while (more && !cancelAllRef.current && guard < 1000) {
        guard++
        const data = await fetchPage(cursor, allPageSize)
        if (!data.success || !data.videos) {
          failed = true
          onToast(data.message || errorText, "error")
          break
        }
        const fresh = data.videos.filter((v) => {
          if (seen.has(v.id)) return false
          seen.add(v.id)
          return true
        })
        if (fresh.length > 0) {
          setVideos((prev) => (firstBatch ? fresh : [...prev, ...fresh]))
          firstBatch = false
        }
        if (data.total) finalTotal = data.total
        setAllProgress({ loaded: seen.size, total: finalTotal || total })
        const nextCursor = data.cursor || 0
        more = !!data.has_more && fresh.length > 0 && nextCursor > 0 && nextCursor !== cursor
        cursor = nextCursor
        cursorRef.current = cursor
        setHasMore(more)
      }
      if (cancelAllRef.current) {
        // 取消后保留已获取的数据与游标，下次点击可继续获取
        setAllPaused(true)
        onToast(`已停止获取，当前共 ${seen.size} 个视频`)
      } else if (failed) {
        // 获取失败也保留断点，允许继续获取
        setAllPaused(true)
      } else {
        setAllPaused(false)
        setAllDone(true)
        onToast(`已获取全部 ${seen.size} 个视频`, "success")
      }
    } catch {
      setAllPaused(true)
      onToast("网络请求失败", "error")
    } finally {
      fetchingAllRef.current = false
      cancelAllRef.current = false
      setFetchingAll(false)
      setLoading(false)
    }
  }

  return (
    <div>
      {active && (
        <HeaderSlot>
          <div className="flex w-max min-w-full items-center justify-between gap-2 md:w-full">
            <div className="flex shrink-0 items-center gap-2">
              <h2 className="shrink-0 text-base font-semibold">{title}</h2>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title="刷新"
                aria-label="刷新"
                onClick={handleRefresh}
                disabled={loading || fetchingAll}
                className="shrink-0"
              >
                <RefreshCw className={cn("size-4", loading && !fetchingAll && "animate-spin")} />
              </Button>
              <span className="truncate text-xs text-muted-foreground">
                {fetchingAll
                  ? `正在获取 ${allProgress.loaded}${allProgress.total ? ` / ${allProgress.total}` : ""} 个`
                  : total > 0
                    ? `已加载 ${videos.length} / 共 ${total} 个`
                    : `已加载 ${videos.length} 个`}
              </span>
              <FetchAllButton
                fetching={fetchingAll}
                done={allDone}
                resumable={allPaused}
                progressText={
                  allProgress.total
                    ? `(${allProgress.loaded}/${allProgress.total})`
                    : `(${allProgress.loaded})`
                }
                onClick={fetchAll}
                title={
                  fetchingAll
                    ? "点击停止获取全部"
                    : allPaused || (videos.length > 0 && !allDone)
                      ? "从当前已加载的数据继续往下获取，不会清除已有数据"
                      : "自动翻页获取全部视频"
                }
              />
            </div>
            {selectedIds.size > 0 && (
              <Button
                size="sm"
                variant="success"
                onClick={downloadSelected}
                disabled={fetchingAll}
                className="hidden shrink-0 md:inline-flex"
              >
                <Download className="size-4" />
                下载选中 ({selectedIds.size})
              </Button>
            )}
          </div>
        </HeaderSlot>
      )}

      {/* 移动端：选中后在底部悬浮展示下载按钮 */}
      {selectedIds.size > 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:hidden">
          <Button
            size="lg"
            variant="success"
            onClick={downloadSelected}
            disabled={fetchingAll}
            className="pointer-events-auto h-11 w-full max-w-xs gap-1.5 rounded-full text-sm shadow-lg shadow-black/30"
          >
            <Download className="size-4" />
            下载选中 ({selectedIds.size})
          </Button>
        </div>
      )}

      {videos.length === 0 && loading ? (
        <div className="flex flex-col items-center px-3 py-16 text-center text-muted-foreground sm:px-5">
          <Loader2 className="mb-3 size-8 animate-spin text-primary" />
          <p className="text-sm">{loadingText}</p>
        </div>
      ) : videos.length === 0 ? (
        <div className="flex flex-col items-center px-3 py-16 text-center sm:px-5">
          <div className="mb-3 opacity-30">{emptyIcon}</div>
          <h2 className="mb-2 text-base font-medium text-muted-foreground sm:text-lg">{emptyTitle}</h2>
          <p className="text-xs text-muted-foreground/70 sm:text-sm">{emptyText}</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-1.5 px-3 pt-4 sm:grid-cols-3 sm:px-5 md:grid-cols-4 lg:grid-cols-5">
          {videos.map((raw) => {
            const video =
              !raw.downloaded && downloadedMap[raw.id]
                ? { ...raw, downloaded: true, download_time: downloadedMap[raw.id] }
                : raw
            return (
              <VideoCard
                key={video.id}
                video={video}
                selected={selectedIds.has(video.id) && !video.downloaded}
                onToggle={() => toggleSelect(video)}
                onPreview={() => onPreview(video)}
                onDownload={() => onDownloadVideos([video])}
                onAuthorClick={() => onAuthorClick(video)}
              />
            )
          })}
        </div>
      )}

      {loading && videos.length > 0 && (
        <div className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          {fetchingAll
            ? `正在获取全部 ${allProgress.loaded}${allProgress.total ? ` / ${allProgress.total}` : ""} 个...`
            : "加载中..."}
        </div>
      )}

      {!loading && !hasMore && videos.length > 0 && (
        <div className="py-6 text-center text-xs text-muted-foreground">
          没有更多了
        </div>
      )}
    </div>
  )
}

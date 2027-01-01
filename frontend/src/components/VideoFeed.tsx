import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { Download, Loader2 } from "lucide-react"

import { FeedHeader } from "@/components/FeedHeader"
import { SearchEmpty } from "@/components/ListSearch"
import { VideoCard } from "@/components/VideoCard"
import { Button } from "@/components/ui/button"

import { matchesKeyword } from "@/lib/search"
import type { Video } from "@/lib/types"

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
  // 增量刷新（只检查新增视频）：不清空已有列表
  const [refreshing, setRefreshing] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [total, setTotal] = useState(0)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [fetchingAll, setFetchingAll] = useState(false)
  const [allProgress, setAllProgress] = useState({ loaded: 0, total: 0 })
  const [allDone, setAllDone] = useState(false)
  // 中途取消/失败后保留进度，按钮显示「继续获取」并从断点续拉
  const [allPaused, setAllPaused] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [keyword, setKeyword] = useState("")
  const searchInputRef = useRef<HTMLInputElement>(null)
  const keywordText = keyword.trim()
  const filteredVideos = keywordText
    ? videos.filter((v) =>
        matchesKeyword(keywordText, [v.title, v.author_nickname, v.id, v.publish_time])
      )
    : videos
  const loaded = useRef(false)
  const loadingRef = useRef(false)
  const refreshingRef = useRef(false)
  const cursorRef = useRef(0)
  const fetchingAllRef = useRef(false)
  const cancelAllRef = useRef(false)
  const allSeenRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus()
  }, [searchOpen])

  function toggleSearch() {
    if (searchOpen) {
      setKeyword("")
      setSearchOpen(false)
    } else {
      setSearchOpen(true)
    }
  }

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

  // 刷新：只拉取第一页检查有没有新增视频。有新增则插到最前面，已有数据和顺序保留
  async function handleRefresh() {
    if (fetchingAllRef.current || loadingRef.current || refreshingRef.current) return
    if (videos.length === 0) {
      cursorRef.current = 0
      load(true)
      return
    }
    refreshingRef.current = true
    setRefreshing(true)
    try {
      const data = await fetchPage(0, 18)
      if (!data.success || !data.videos) {
        onToast(data.message || errorText, "error")
        return
      }
      const existingIds = new Set(videos.map((v) => v.id))
      const fresh = data.videos.filter((v) => !existingIds.has(v.id))
      if (fresh.length === 0) {
        onToast("已是最新，没有新增视频", "success")
        return
      }
      fresh.forEach((v) => allSeenRef.current.add(v.id))
      setVideos((prev) => {
        const seen = new Set(prev.map((v) => v.id))
        const add = fresh.filter((v) => !seen.has(v.id))
        return add.length > 0 ? [...add, ...prev] : prev
      })
      onToast(`发现 ${fresh.length} 个新视频`, "success")
    } catch {
      onToast("网络请求失败", "error")
    } finally {
      refreshingRef.current = false
      setRefreshing(false)
    }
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

  const countText = fetchingAll
    ? `正在获取 ${allProgress.loaded}${allProgress.total ? ` / ${allProgress.total}` : ""} 个`
    : total > 0
      ? `已加载 ${videos.length} / 共 ${total} 个`
      : `已加载 ${videos.length} 个`

  return (
    <div>
      <FeedHeader
        active={active}
        title={title}
        placeholder={`搜索${title}作品标题 / 作者 / 日期`}
        keyword={keyword}
        onKeywordChange={setKeyword}
        searchOpen={searchOpen}
        onToggleSearch={toggleSearch}
        searchInputRef={searchInputRef}
        refreshing={refreshing || (loading && !fetchingAll)}
        refreshDisabled={loading || refreshing || fetchingAll}
        onRefresh={handleRefresh}
        countText={countText}
        fetchAll={{
          fetching: fetchingAll,
          done: allDone,
          resumable: allPaused,
          progressText: allProgress.total
            ? `(${allProgress.loaded}/${allProgress.total})`
            : `(${allProgress.loaded})`,
          onClick: fetchAll,
          title: fetchingAll
            ? "点击停止获取全部"
            : allPaused || (videos.length > 0 && !allDone)
              ? "从当前已加载的数据继续往下获取，不会清除已有数据"
              : "自动翻页获取全部视频",
        }}
        extraDesktopAction={
          selectedIds.size > 0 ? (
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
          ) : null
        }
      />

      {/* 移动端：选中后在底部悬浮展示下载按钮 */}
      {selectedIds.size > 0 && (
        <div className="pointer-events-none fixed inset-0 z-30 md:hidden">
          <div className="absolute inset-x-0 bottom-[calc(0.25rem+env(safe-area-inset-bottom))] flex justify-center px-4">
            <Button
              size="lg"
              variant="success"
              onClick={downloadSelected}
              disabled={fetchingAll}
              className="pointer-events-auto h-11 w-full max-w-xs gap-1.5 rounded-full text-sm"
            >
              <Download className="size-4" />
              下载选中 ({selectedIds.size})
            </Button>
          </div>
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
      ) : filteredVideos.length === 0 ? (
        <SearchEmpty keyword={keyword} label="作品" />
      ) : (
        <div
          className={
            "list-bottom-safe grid grid-cols-2 gap-1.5 px-3 pt-3 sm:grid-cols-3 sm:px-5 md:grid-cols-4 lg:grid-cols-5" +
            (selectedIds.size > 0 ? " has-floating-action" : "")
          }
        >
          {filteredVideos.map((raw) => {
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

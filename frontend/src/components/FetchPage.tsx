import { useState } from "react"

import { Toolbar } from "@/components/Toolbar"
import { FavoritesBar } from "@/components/FavoritesBar"
import { StatsBar } from "@/components/StatsBar"
import { VideoGrid } from "@/components/VideoGrid"
import { SearchEmpty } from "@/components/ListSearch"

import { matchesKeyword } from "@/lib/search"
import type { Favorite, FetchMode, Video } from "@/lib/types"

interface FetchPageProps {
  active: boolean
  url: string
  mode: FetchMode
  onModeChange: (mode: FetchMode) => void
  onUrlChange: (v: string) => void
  onFetch: () => void
  onFetchAll: () => void
  fetchingAll: boolean
  refreshing: boolean
  showFetchAll: boolean
  fetchAllPaused: boolean
  onSelectAll: () => void
  onDeselectAll: () => void
  onClear: () => void
  onDownload: () => void
  selectedCount: number
  /** 是否还有下一页（用于滚动到底部时显示「没有更多数据了」） */
  hasMore: boolean
  /** 是否正在加载更多 */
  loadingMore?: boolean

  favorites: Favorite[]
  onSelectFavorite: (fav: Favorite) => void
  onRemoveFavorite: (index: number) => void

  videos: Video[]
  selectedIds: Set<string>
  onToggle: (video: Video) => void
  onPreview: (video: Video) => void
  onDownloadSingle: (video: Video) => void
  onAuthorClick: (video: Video) => void
}

export function FetchPage({
  active,
  url,
  mode,
  onUrlChange,
  onFetch,
  onFetchAll,
  fetchingAll,
  refreshing,
  showFetchAll,
  fetchAllPaused,
  onSelectAll,
  onDeselectAll,
  onClear,
  onDownload,
  selectedCount,
  hasMore,
  loadingMore = false,
  favorites,
  onSelectFavorite,
  onRemoveFavorite,
  videos,
  selectedIds,
  onToggle,
  onPreview,
  onDownloadSingle,
  onAuthorClick,
}: FetchPageProps) {
  const [keyword, setKeyword] = useState("")
  const keywordText = keyword.trim()
  const filteredVideos = keywordText
    ? videos.filter((v) =>
        matchesKeyword(keywordText, [v.title, v.author_nickname, v.id, v.publish_time])
      )
    : videos

  const downloadedCount = videos.filter((v) => v.downloaded).length
  const authorName = videos.find((v) => v.author_nickname)?.author_nickname
  const authorAvatar = videos.find((v) => v.author_avatar)?.author_avatar
  const authorVideo = videos.find((v) => v.author_homepage) || videos.find((v) => v.author_uid)
  const authorHomepage = authorVideo?.author_homepage
  // 与主页链接一起传给 Android 端，用于拼出可直接打开抖音 App 的用户主页深链
  const authorUid = authorVideo?.author_uid

  return (
    // 最小高度按真实可用视口计算：动态视口高度 - 顶栏(移动端 44px+状态栏 / 桌面 56px) - 底部内边距，
    // 移动端轮播内底部还需扣除悬浮 Tab 栏占位（5.5rem），避免内容未撑满时多出滚动条
    <div className="flex min-h-[calc(100dvh_-_44px_-_var(--status-bar-height)_-_5.5rem_-_env(safe-area-inset-bottom))] flex-col md:min-h-[calc(100dvh_-_56px_-_2.5rem)]">
      <FavoritesBar
        favorites={favorites}
        onSelect={(i) => {
          const fav = favorites[i]
          if (fav) onSelectFavorite(fav)
        }}
        onRemove={onRemoveFavorite}
      />

      <StatsBar
        active={active}
        total={videos.length}
        downloaded={downloadedCount}
        selected={selectedIds.size}
        authorName={authorName}
        authorAvatar={authorAvatar}
        authorHomepage={authorHomepage}
        authorUid={authorUid}
        fetchingAll={fetchingAll}
        refreshing={refreshing}
        showFetchAll={showFetchAll}
        fetchAllPaused={fetchAllPaused}
        singleMode={mode === "single"}
        onFetchAll={onFetchAll}
        onRefresh={onFetch}
        onDownload={onDownload}
        onSelectAll={onSelectAll}
        onDeselectAll={onDeselectAll}
        onClear={onClear}
        selectedCount={selectedCount}
        keyword={keyword}
        onKeywordChange={setKeyword}
      />

      {videos.length > 0 && filteredVideos.length === 0 ? (
        <SearchEmpty keyword={keyword} label="作品" />
      ) : (
        <VideoGrid
          mode={mode}
          videos={filteredVideos}
          selectedIds={selectedIds}
          onToggle={onToggle}
          onPreview={onPreview}
          onDownload={onDownloadSingle}
          onAuthorClick={onAuthorClick}
          emptySlot={
            videos.length === 0 ? (
              <Toolbar url={url} onUrlChange={onUrlChange} onFetch={onFetch} />
            ) : undefined
          }
        />
      )}

      {/* 已加载全部作品后，滚动到底部显示结束提示 */}
      {videos.length > 0 &&
        mode !== "single" &&
        !hasMore &&
        !fetchingAll &&
        !loadingMore && (
          <div className="py-6 text-center text-xs text-muted-foreground">
            没有更多数据了
          </div>
        )}
    </div>
  )
}

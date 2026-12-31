import { Toolbar } from "@/components/Toolbar"
import { FavoritesBar } from "@/components/FavoritesBar"
import { StatsBar } from "@/components/StatsBar"
import { VideoGrid } from "@/components/VideoGrid"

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
  showFetchAll: boolean
  fetchAllPaused: boolean
  onSelectAll: () => void
  onSelectUndownloaded: () => void
  onDeselectAll: () => void
  onClear: () => void
  onDownload: () => void
  selectedCount: number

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
  showFetchAll,
  fetchAllPaused,
  onSelectAll,
  onSelectUndownloaded,
  onDeselectAll,
  onClear,
  onDownload,
  selectedCount,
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
  const downloadedCount = videos.filter((v) => v.downloaded).length
  const authorName = videos.find((v) => v.author_nickname)?.author_nickname
  const authorAvatar = videos.find((v) => v.author_avatar)?.author_avatar
  const authorHomepage = videos.find((v) => v.author_homepage)?.author_homepage

  return (
    <div className="flex min-h-[calc(100vh-92px)] flex-col">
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
        fetchingAll={fetchingAll}
        showFetchAll={showFetchAll}
        fetchAllPaused={fetchAllPaused}
        singleMode={mode === "single"}
        onFetchAll={onFetchAll}
        onRefresh={onFetch}
        onDownload={onDownload}
        onSelectAll={onSelectAll}
        onSelectUndownloaded={onSelectUndownloaded}
        onDeselectAll={onDeselectAll}
        onClear={onClear}
        selectedCount={selectedCount}
      />

      <VideoGrid
        mode={mode}
        videos={videos}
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
    </div>
  )
}

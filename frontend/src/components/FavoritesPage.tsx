import { Star } from "lucide-react"

import { VideoFeed } from "@/components/VideoFeed"

import { api } from "@/lib/api"
import type { Video } from "@/lib/types"

interface FavoritesPageProps {
  active: boolean
  onToast: (msg: string, type?: "success" | "error") => void
  onPreview: (video: Video) => void
  onDownloadVideos: (videos: Video[]) => Promise<boolean>
  downloadedMap: Record<string, string>
  onAuthorClick: (video: Video) => void
}

export function FavoritesPage({
  active,
  onToast,
  onPreview,
  onDownloadVideos,
  downloadedMap,
  onAuthorClick,
}: FavoritesPageProps) {
  return (
    <VideoFeed
      active={active}
      title="收藏"
      loadingText="正在加载收藏列表..."
      errorText="获取收藏列表失败"
      emptyIcon={<Star className="size-12" />}
      emptyTitle="暂无收藏的内容"
      emptyText="你在抖音收藏的视频会显示在这里"
      fetchPage={api.getCollectVideos}
      onToast={onToast}
      onPreview={onPreview}
      onDownloadVideos={onDownloadVideos}
      downloadedMap={downloadedMap}
      onAuthorClick={onAuthorClick}
      allPageSize={30}
    />
  )
}

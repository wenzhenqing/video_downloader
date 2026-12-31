import { Heart } from "lucide-react"

import { VideoFeed } from "@/components/VideoFeed"

import { api } from "@/lib/api"
import type { Video } from "@/lib/types"

interface LikesPageProps {
  active: boolean
  onToast: (msg: string, type?: "success" | "error") => void
  onPreview: (video: Video) => void
  onDownloadVideos: (videos: Video[]) => Promise<boolean>
  downloadedMap: Record<string, string>
  onAuthorClick: (video: Video) => void
}

export function LikesPage({ active, onToast, onPreview, onDownloadVideos, downloadedMap, onAuthorClick }: LikesPageProps) {
  return (
    <VideoFeed
      active={active}
      title="喜欢"
      loadingText="正在加载喜欢列表..."
      errorText="获取喜欢列表失败"
      emptyIcon={<Heart className="size-12" />}
      emptyTitle="暂无喜欢的内容"
      emptyText="你喜欢的视频会显示在这里"
      fetchPage={api.getFavoriteVideos}
      onToast={onToast}
      onPreview={onPreview}
      onDownloadVideos={onDownloadVideos}
      downloadedMap={downloadedMap}
      onAuthorClick={onAuthorClick}
    />
  )
}

import type { ReactNode } from "react"
import { Clapperboard } from "lucide-react"

import type { FetchMode, Video } from "@/lib/types"
import { VideoCard } from "@/components/VideoCard"

interface VideoGridProps {
  mode: FetchMode
  videos: Video[]
  selectedIds: Set<string>
  onToggle: (video: Video) => void
  onPreview: (video: Video) => void
  onDownload: (video: Video) => void
  onAuthorClick: (video: Video) => void
  emptySlot?: ReactNode
}

export function VideoGrid({ mode, videos, selectedIds, onToggle, onPreview, onDownload, onAuthorClick, emptySlot }: VideoGridProps) {
  if (videos.length === 0) {
    const isSingle = mode === "single"
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-3 pb-10 text-center sm:px-5">
        {emptySlot}
        <div className="flex flex-col items-center px-2">
          <div className="mb-3 opacity-30">
            <Clapperboard className="size-12" />
          </div>
          <h2 className="mb-2 text-base font-medium text-muted-foreground sm:text-lg">
            {isSingle ? "粘贴单个视频链接开始" : "粘贴博主主页链接开始"}
          </h2>
          <p className="text-xs text-muted-foreground/70 sm:text-sm">
            {isSingle
              ? "支持抖音视频链接或分享链接，自动解析单个视频"
              : "支持抖音博主主页链接，自动获取全部作品列表"}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div
      className={
        "list-bottom-safe grid grid-cols-2 gap-1.5 px-3 sm:grid-cols-3 sm:px-5 md:grid-cols-4 lg:grid-cols-5" +
        (selectedIds.size > 0 ? " has-floating-action" : "")
      }
    >
      {videos.map((video) => (
        <VideoCard
          key={video.id}
          video={video}
          selected={selectedIds.has(video.id)}
          onToggle={() => onToggle(video)}
          onPreview={() => onPreview(video)}
          onDownload={() => onDownload(video)}
          onAuthorClick={() => onAuthorClick(video)}
          hideAuthor
        />
      ))}
    </div>
  )
}

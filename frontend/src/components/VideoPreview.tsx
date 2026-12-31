import { useEffect, useRef, useState } from "react"
import { Download, ExternalLink, Loader2 } from "lucide-react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"
import { Button } from "@/components/ui/button"

import { api } from "@/lib/api"
import type { Video } from "@/lib/types"

interface VideoPreviewProps {
  video: Video | null
  onClose: () => void
  onDownload: (video: Video) => Promise<boolean>
}

interface AuthorInfo {
  nickname: string
  uniqueId: string
  homepage: string
}

const authorCache = new Map<string, AuthorInfo>()

export function VideoPreview({ video, onClose, onDownload }: VideoPreviewProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [titleTruncated, setTitleTruncated] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [author, setAuthor] = useState<AuthorInfo & { videoId: string }>({
    videoId: "",
    nickname: "",
    uniqueId: "",
    homepage: "",
  })

  const fallbackNickname = video?.author_nickname || ""
  const cached = video ? authorCache.get(video.id) : undefined
  const matchedAuthor = video && author.videoId === video.id ? author : null
  const displayNickname = matchedAuthor?.nickname || cached?.nickname || fallbackNickname
  const displayUniqueId = matchedAuthor?.uniqueId || cached?.uniqueId || ""
  const displayHomepage = matchedAuthor?.homepage || cached?.homepage || ""
  const sourceUrl = video ? video.download_url || video.play_url || "" : ""
  const videoSrc = video
    ? `/api/play/${encodeURIComponent(video.id)}${sourceUrl ? `?url=${encodeURIComponent(sourceUrl)}` : ""}`
    : ""

  useEffect(() => {
    const player = videoRef.current
    if (!player || !video) return

    player.load()
    player.play().catch(() => {})

    return () => {
      player.pause()
    }
  }, [video])

  useEffect(() => {
    setDownloading(false)
  }, [video])

  useEffect(() => {
    if (!video) return
    const cachedAuthor = authorCache.get(video.id)
    if (cachedAuthor) {
      setAuthor({ videoId: video.id, ...cachedAuthor })
      return
    }
    let cancelled = false
    api
      .getVideoAuthor(video.id)
      .then((res) => {
        if (!res.success || cancelled) return
        const data: AuthorInfo = {
          nickname: res.nickname || video.author_nickname || "",
          uniqueId: res.unique_id || "",
          homepage: res.homepage || "",
        }
        authorCache.set(video.id, data)
        setAuthor({ videoId: video.id, ...data })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [video])

  async function handleDownload() {
    if (!video || downloading) return
    setDownloading(true)
    try {
      await onDownload(video)
    } finally {
      setDownloading(false)
    }
  }

  useEffect(() => {
    const el = titleRef.current
    if (!el) return
    const check = () => setTitleTruncated(el.scrollHeight > el.clientHeight + 1)
    check()
    const observer = new ResizeObserver(check)
    observer.observe(el)
    return () => observer.disconnect()
  }, [video?.id, video?.title])

  return (
    <Dialog
      open={Boolean(video)}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="flex max-h-[calc(100dvh-24px)] w-[min(92vw,380px)] max-w-none flex-col gap-0 overflow-hidden rounded-2xl border-0 bg-black p-0 text-white shadow-[0_20px_60px_rgba(0,0,0,0.7)] ring-1 ring-white/10 sm:max-w-none [&_[data-slot=dialog-close]]:top-2.5 [&_[data-slot=dialog-close]]:right-2.5 [&_[data-slot=dialog-close]]:z-10 [&_[data-slot=dialog-close]]:bg-black/50 [&_[data-slot=dialog-close]]:text-white [&_[data-slot=dialog-close]]:backdrop-blur-sm [&_[data-slot=dialog-close]]:hover:bg-white/20 [&_[data-slot=dialog-close]]:hover:text-white">
        {video && (
          <>
            <div className="flex shrink-0 flex-col items-center gap-0.5 px-10 py-2 text-center text-xs">
              {displayHomepage ? (
                <a
                  href={displayHomepage}
                  target="_blank"
                  rel="noreferrer"
                  className="max-w-full truncate font-medium text-white transition-colors hover:text-primary"
                  title="打开抖音主页"
                >
                  {displayNickname || "未知用户"}
                </a>
              ) : (
                <span className="max-w-full truncate font-medium text-white">
                  {displayNickname || "未知用户"}
                </span>
              )}
              {displayUniqueId &&
                (displayHomepage ? (
                  <a
                    href={displayHomepage}
                    target="_blank"
                    rel="noreferrer"
                    className="max-w-full truncate text-white/60 transition-colors hover:text-primary"
                    title="打开抖音主页"
                  >
                    抖音号：{displayUniqueId}
                  </a>
                ) : (
                  <span className="max-w-full truncate text-white/60">抖音号：{displayUniqueId}</span>
                ))}
            </div>
            <video
              key={video.id}
              ref={videoRef}
              src={videoSrc}
              controls
              autoPlay
              playsInline
              preload="metadata"
              className="block min-h-0 w-full flex-1 bg-black object-contain"
            />
            <DialogHeader className="shrink-0 gap-1 px-3 py-2.5">
              <HoverCard>
                <HoverCardTrigger
                  delay={100}
                  closeDelay={100}
                  render={<div />}
                  className="block w-full text-left"
                >
                  <DialogTitle
                    ref={titleRef}
                    className="line-clamp-2 text-xs leading-snug font-medium text-white"
                  >
                    {video.title || "视频播放"}
                  </DialogTitle>
                </HoverCardTrigger>
                {titleTruncated && (
                  <HoverCardContent
                    side="top"
                    align="start"
                    positionerClassName="z-500"
                    className="w-[min(88vw,340px)] p-3 text-xs leading-relaxed"
                  >
                    {video.title || "视频播放"}
                  </HoverCardContent>
                )}
              </HoverCard>
              <DialogDescription className="sr-only">
                {video.author_nickname ? `${video.author_nickname} 的视频` : "视频播放预览"}
              </DialogDescription>
            </DialogHeader>
            <div className="grid shrink-0 grid-cols-2 gap-2 px-3 pb-3">
              {video.url ? (
                <Button
                  asChild
                  variant="secondary"
                  size="sm"
                  className="h-9 rounded-lg bg-white/10 text-xs text-white hover:bg-white/20"
                >
                  <a href={video.url} target="_blank" rel="noreferrer">
                    <ExternalLink className="size-3.5" />
                    跳转原视频链接
                  </a>
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled
                  className="h-9 rounded-lg bg-white/10 text-xs text-white"
                >
                  <ExternalLink className="size-3.5" />
                  跳转原视频链接
                </Button>
              )}
              <Button
                variant="success"
                size="sm"
                onClick={handleDownload}
                disabled={downloading}
                className="h-9 rounded-lg text-xs"
              >
                {downloading ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Download className="size-3.5" />
                )}
                下载视频
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

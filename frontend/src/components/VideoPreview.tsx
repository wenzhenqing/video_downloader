import { useEffect, useRef, useState } from "react"
import { Download, ExternalLink, Loader2, UserRound } from "lucide-react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"
import { Button } from "@/components/ui/button"
import { MediaGallery, type GalleryItem } from "@/components/MediaGallery"
import { MobilePlayerPage } from "@/components/MobilePlayerPage"

import { api } from "@/lib/api"
import { useIsMobile } from "@/hooks/use-mobile"
import { useViewportSize } from "@/hooks/use-viewport-size"
import { withDouyinUid } from "@/lib/utils"
import type { Video } from "@/lib/types"

interface VideoPreviewProps {
  video: Video | null
  onClose: () => void
  onDownload: (video: Video) => Promise<boolean>
}

interface AuthorInfo {
  nickname: string
  uniqueId: string
  uid: string
  homepage: string
}

const authorCache = new Map<string, AuthorInfo>()

export function VideoPreview({ video, onClose, onDownload }: VideoPreviewProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const isMobile = useIsMobile()
  const { width: viewportWidth, height: viewportHeight } = useViewportSize()
  // 宽高均使用页面首次加载时记录的视口尺寸计算，加载后固定不再变化
  const dialogWidth = Math.min(Math.round(viewportWidth * 0.92), 380)
  const dialogHeight = Math.max(0, viewportHeight - 24)
  const galleryMaxHeight = Math.max(0, viewportHeight - 252)
  const [titleTruncated, setTitleTruncated] = useState(false)
  const [downloading, setDownloading] = useState(false)
  // 记录已经画出首帧（或至少加载出首帧数据）的视频 id，避免切换视频时沿用上一个的就绪状态
  const [readyVideoId, setReadyVideoId] = useState<string | null>(null)
  const [author, setAuthor] = useState<AuthorInfo & { videoId: string }>({
    videoId: "",
    nickname: "",
    uniqueId: "",
    uid: "",
    homepage: "",
  })

  const fallbackNickname = video?.author_nickname || ""
  const cached = video ? authorCache.get(video.id) : undefined
  const matchedAuthor = video && author.videoId === video.id ? author : null
  const displayNickname = matchedAuthor?.nickname || cached?.nickname || fallbackNickname
  const displayUniqueId = matchedAuthor?.uniqueId || cached?.uniqueId || ""
  const displayUid = matchedAuthor?.uid || cached?.uid || ""
  const displayHomepage = matchedAuthor?.homepage || cached?.homepage || ""
  // 作者信息接口可能未返回/缺失 uid，统一用视频自带的作者主页与 uid 兜底
  const resolvedHomepage = displayHomepage || video?.author_homepage || ""
  const resolvedUid = displayUid || video?.author_uid || ""
  const authorHref = withDouyinUid(resolvedHomepage, resolvedUid)
  // 移动端右上角快捷入口
  const mobileAuthorHref = authorHref
  const sourceUrl = video ? video.download_url || video.play_url || "" : ""
  const videoSrc = video
    ? `/api/play/${encodeURIComponent(video.id)}${sourceUrl ? `?url=${encodeURIComponent(sourceUrl)}` : ""}`
    : ""
  const images = video?.images ?? []
  const isImagePost = Boolean(video && (video.media_type === "images" || images.length > 0))
  const galleryItems: GalleryItem[] = video && isImagePost
    ? images.map((img, index) => {
        const isLive = Boolean(img.is_live && img.video_url)
        const remoteUrl = isLive ? img.video_url || "" : img.url || img.download_url || ""
        const query = new URLSearchParams({ index: String(index) })
        if (remoteUrl) query.set("url", remoteUrl)
        return {
          src: `/api/play/${encodeURIComponent(video.id)}?${query.toString()}`,
          kind: isLive ? "video" : "image",
          thumbnail: img.url || undefined,
        }
      })
    : []
  const titleText = video?.title?.trim() || ""

  useEffect(() => {
    const player = videoRef.current
    if (!player || !video || isImagePost) return

    // 不再调用 player.load()：元素带 key 挂载时已按 src 开始加载，
    // 再 load() 会中断已开始的请求并重新拉流，导致首帧出现更慢、空白更久
    player.play().catch(() => {})

    return () => {
      player.pause()
    }
  }, [video, isImagePost])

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
          uid: res.uid || "",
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

  const authorLinks = video ? (
    <>
      {resolvedHomepage ? (
        <a
          href={authorHref}
          target="_blank"
          rel="noreferrer"
          className="max-w-full truncate text-sm font-medium text-white transition-colors hover:text-primary sm:text-xs"
          title="打开抖音主页"
        >
          {displayNickname || "未知用户"}
        </a>
      ) : (
        <span className="max-w-full truncate text-sm font-medium text-white sm:text-xs">
          {displayNickname || "未知用户"}
        </span>
      )}
      {displayUniqueId &&
        (resolvedHomepage ? (
          <a
            href={authorHref}
            target="_blank"
            rel="noreferrer"
            className="max-w-full truncate text-xs text-white/60 transition-colors hover:text-primary"
            title="打开抖音主页"
          >
            抖音号：{displayUniqueId}
          </a>
        ) : (
          <span className="max-w-full truncate text-xs text-white/60">抖音号：{displayUniqueId}</span>
        ))}
    </>
  ) : null

  const mediaNode = video ? (
    isImagePost ? (
      galleryItems.length > 0 ? (
        <MediaGallery
          key={video.id}
          items={galleryItems}
          className="min-h-0 flex-1"
          mediaClassName="max-h-full"
          mediaStyle={isMobile ? undefined : { maxHeight: galleryMaxHeight }}
        />
      ) : (
        <div className="flex min-h-[180px] w-full flex-1 items-center justify-center px-4 text-xs text-white/60">
          暂无图片可预览
        </div>
      )
    ) : (
      <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-black">
        <video
          key={video.id}
          ref={videoRef}
          src={videoSrc}
          poster={video.thumbnail || undefined}
          controls
          controlsList="nodownload"
          autoPlay
          playsInline
          preload="auto"
          onLoadedData={() => setReadyVideoId(video.id)}
          onPlaying={() => setReadyVideoId(video.id)}
          className="absolute inset-0 size-full bg-black object-contain"
        />
        {readyVideoId !== video.id && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black">
            {video.thumbnail && (
              <img
                src={video.thumbnail}
                alt=""
                draggable={false}
                className="absolute inset-0 size-full object-contain opacity-70"
              />
            )}
            <span className="relative flex size-10 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm">
              <Loader2 className="size-5 animate-spin" />
            </span>
          </div>
        )}
      </div>
    )
  ) : null

  const actionButtons = video ? (
    <>
      {video.url ? (
        <Button
          asChild
          variant="secondary"
          size="sm"
          className="h-9 rounded-lg bg-white/10 text-xs text-white hover:bg-white/20"
        >
          <a href={video.url} target="_blank" rel="noreferrer">
            <ExternalLink className="size-3.5" />
            {isImagePost ? "跳转原作品链接" : "跳转原视频链接"}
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
          {isImagePost ? "跳转原作品链接" : "跳转原视频链接"}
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
        {isImagePost
          ? images.length > 1
            ? "下载图集"
            : images[0]?.is_live
              ? "下载动图"
              : "下载图片"
          : "下载视频"}
      </Button>
    </>
  ) : null

  // 移动端：整页打开，不再使用居中弹窗，返回按钮固定在左上角
  // 关闭时保持组件挂载，由 MobilePlayerPage 内部播完退出动画后再卸载
  if (isMobile) {
    return (
      <MobilePlayerPage
        open={Boolean(video)}
        onClose={onClose}
        poster={video?.thumbnail || null}
        header={authorLinks}
        headerRight={
          mobileAuthorHref ? (
            <a
              href={mobileAuthorHref}
              target="_blank"
              rel="noreferrer"
              aria-label="打开抖音用户主页"
              title="打开抖音用户主页"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition-colors active:bg-white/25"
            >
              <UserRound className="size-5" />
            </a>
          ) : null
        }
        footer={
          <div className="flex flex-col gap-2 px-3 pt-2">
            {titleText && (
              <p className="line-clamp-2 text-xs leading-snug font-medium text-white">{titleText}</p>
            )}
            <div className="grid grid-cols-2 gap-2">{actionButtons}</div>
          </div>
        }
      >
        {mediaNode}
      </MobilePlayerPage>
    )
  }

  return (
    <Dialog
      open={Boolean(video)}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        style={{ width: dialogWidth, height: dialogHeight }}
        className="flex max-w-none flex-col gap-0 overflow-hidden rounded-2xl border-0 bg-black p-0 text-white shadow-[0_20px_60px_rgba(0,0,0,0.7)] ring-1 ring-white/10 sm:max-w-none [&_[data-slot=dialog-close]]:top-2 [&_[data-slot=dialog-close]]:right-2 [&_[data-slot=dialog-close]]:z-10 [&_[data-slot=dialog-close]]:size-11 [&_[data-slot=dialog-close]]:rounded-full [&_[data-slot=dialog-close]]:bg-black/50 [&_[data-slot=dialog-close]]:text-white [&_[data-slot=dialog-close]]:backdrop-blur-sm [&_[data-slot=dialog-close]]:hover:bg-white/20 [&_[data-slot=dialog-close]]:hover:text-white [&_[data-slot=dialog-close]_svg]:size-6 sm:[&_[data-slot=dialog-close]]:size-8 sm:[&_[data-slot=dialog-close]_svg]:size-4">
        {video && (
          <>
            <div className="flex shrink-0 flex-col items-center gap-0.5 px-14 py-2 text-center text-[13px] sm:px-10 sm:text-xs">
              {authorLinks}
            </div>
            {mediaNode}
            <DialogHeader className="shrink-0 gap-1 px-3 py-2.5">
              {titleText && (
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
                      {titleText}
                    </DialogTitle>
                  </HoverCardTrigger>
                  {titleTruncated && (
                    <HoverCardContent
                      side="top"
                      align="start"
                      positionerClassName="z-500"
                      className="w-[min(88vw,340px)] p-3 text-xs leading-relaxed"
                    >
                      {titleText}
                    </HoverCardContent>
                  )}
                </HoverCard>
              )}
              <DialogDescription className="sr-only">
                {video.author_nickname
                  ? `${video.author_nickname} 的${isImagePost ? "图片作品" : "视频"}`
                  : isImagePost
                    ? "图片预览"
                    : "视频播放预览"}
              </DialogDescription>
            </DialogHeader>
            <div className="grid shrink-0 grid-cols-2 gap-2 px-3 pb-3">{actionButtons}</div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

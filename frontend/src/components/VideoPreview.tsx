import { useEffect, useRef, useState } from "react"
import { ChevronDown, Download, ExternalLink, Loader2, UserRound } from "lucide-react"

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
import { cn, withDouyinUid } from "@/lib/utils"
import type { Video } from "@/lib/types"

interface VideoPreviewProps {
  video: Video | null
  /** 该视频是否已下载完成（已下载则隐藏下载按钮） */
  downloaded?: boolean
  onClose: () => void
  onDownload: (video: Video) => Promise<boolean>
}

interface AuthorInfo {
  nickname: string
  uniqueId: string
  uid: string
  homepage: string
  avatar: string
}

const authorCache = new Map<string, AuthorInfo>()

export function VideoPreview({ video, downloaded = false, onClose, onDownload }: VideoPreviewProps) {
  const isDownloaded = downloaded || Boolean(video?.downloaded)
  const videoRef = useRef<HTMLVideoElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const isMobile = useIsMobile()
  const { width: viewportWidth, height: viewportHeight } = useViewportSize()
  // 宽高均使用页面首次加载时记录的视口尺寸计算，加载后固定不再变化
  const dialogWidth = Math.min(Math.round(viewportWidth * 0.92), 380)
  const dialogHeight = Math.max(0, viewportHeight - 24)
  const galleryMaxHeight = Math.max(0, viewportHeight - 204)
  const [titleTruncated, setTitleTruncated] = useState(false)
  // 移动端播放页底部文案：超过两行被截断时可展开 / 收起
  const mobileTitleRef = useRef<HTMLParagraphElement>(null)
  const [mobileTitleTruncated, setMobileTitleTruncated] = useState(false)
  const [mobileTitleExpanded, setMobileTitleExpanded] = useState(false)
  const [downloading, setDownloading] = useState(false)
  // 记录已经画出首帧（或至少加载出首帧数据）的视频 id，避免切换视频时沿用上一个的就绪状态
  const [readyVideoId, setReadyVideoId] = useState<string | null>(null)
  const [author, setAuthor] = useState<AuthorInfo & { videoId: string }>({
    videoId: "",
    nickname: "",
    uniqueId: "",
    uid: "",
    homepage: "",
    avatar: "",
  })
  const [avatarFailed, setAvatarFailed] = useState(false)

  const fallbackNickname = video?.author_nickname || ""
  const cached = video ? authorCache.get(video.id) : undefined
  const matchedAuthor = video && author.videoId === video.id ? author : null
  const displayNickname = matchedAuthor?.nickname || cached?.nickname || fallbackNickname
  const displayUniqueId = matchedAuthor?.uniqueId || cached?.uniqueId || ""
  const displayUid = matchedAuthor?.uid || cached?.uid || ""
  const displayHomepage = matchedAuthor?.homepage || cached?.homepage || ""
  const displayAvatar =
    matchedAuthor?.avatar || cached?.avatar || video?.author_avatar || ""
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
    setAvatarFailed(false)
  }, [displayAvatar, video?.id])

  useEffect(() => {
    if (!video) return
    const cachedAuthor = authorCache.get(video.id)
    if (cachedAuthor) {
      setAuthor({ videoId: video.id, ...cachedAuthor })
      // 已有缓存但缺头像时继续尝试补取一次头像
      if (cachedAuthor.avatar) return
    }
    let cancelled = false
    api
      .getVideoAuthor(video.id)
      .then((res) => {
        if (!res.success || cancelled) return
        const data: AuthorInfo = {
          nickname: res.nickname || cachedAuthor?.nickname || video.author_nickname || "",
          uniqueId: res.unique_id || cachedAuthor?.uniqueId || "",
          uid: res.uid || cachedAuthor?.uid || "",
          homepage: res.homepage || cachedAuthor?.homepage || "",
          avatar: res.avatar || cachedAuthor?.avatar || video.author_avatar || "",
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

  // 移动端底部文案截断检测：展开 / 收起或切换视频后重新测量
  useEffect(() => {
    const el = mobileTitleRef.current
    if (!el) return
    const check = () => setMobileTitleTruncated(el.scrollHeight > el.clientHeight + 1)
    check()
    const observer = new ResizeObserver(check)
    observer.observe(el)
    return () => observer.disconnect()
  }, [video?.id, video?.title, mobileTitleExpanded])

  // 切换视频时重置展开状态
  useEffect(() => {
    setMobileTitleExpanded(false)
  }, [video?.id])

  const authorLinks = video ? (
    <>
      {resolvedHomepage ? (
        <a
          href={authorHref}
          target="_blank"
          rel="noreferrer"
          className="max-w-full truncate text-xs font-medium text-white transition-colors hover:text-primary sm:text-[11px]"
          title="打开抖音主页"
        >
          {displayNickname || "未知用户"}
        </a>
      ) : (
        <span className="max-w-full truncate text-xs font-medium text-white sm:text-[11px]">
          {displayNickname || "未知用户"}
        </span>
      )}
      {displayUniqueId &&
        (resolvedHomepage ? (
          <a
            href={authorHref}
            target="_blank"
            rel="noreferrer"
            className="max-w-full truncate text-[11px] text-white/60 transition-colors hover:text-primary"
            title="打开抖音主页"
          >
            抖音号：{displayUniqueId}
          </a>
        ) : (
          <span className="max-w-full truncate text-[11px] text-white/60">抖音号：{displayUniqueId}</span>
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
          <div className="pointer-events-none absolute inset-0 z-10 bg-black">
            {/* 封面铺满可用区域（宽或高取最大、不裁剪），加载图标居中叠在最上层 */}
            {video.thumbnail && (
              <img
                src={video.thumbnail}
                alt=""
                draggable={false}
                className="absolute inset-0 size-full object-contain opacity-70"
              />
            )}
            <span className="absolute inset-0 z-10 flex items-center justify-center">
              <span className="flex size-10 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm">
                <Loader2 className="size-5 animate-spin" />
              </span>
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
      {/* 已下载的视频隐藏下载按钮 */}
      {!isDownloaded && (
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
      )}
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
              className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-white/10 text-white transition-colors active:bg-white/25"
            >
              {displayAvatar && !avatarFailed ? (
                <img
                  src={displayAvatar}
                  alt={displayNickname || "用户头像"}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="size-full object-cover"
                />
              ) : (
                <UserRound className="size-5" />
              )}
            </a>
          ) : null
        }
        footer={
          <div className="flex flex-col gap-2 px-3 pt-2">
            {titleText && (
              <div className="flex items-end gap-2">
                <p
                  ref={mobileTitleRef}
                  className={cn(
                    "min-w-0 flex-1 text-xs leading-snug font-medium text-white",
                    !mobileTitleExpanded && "line-clamp-2"
                  )}
                >
                  {titleText}
                </p>
                {(mobileTitleExpanded || mobileTitleTruncated) && (
                  <button
                    type="button"
                    onClick={() => setMobileTitleExpanded((prev) => !prev)}
                    className="flex shrink-0 cursor-pointer items-center gap-0.5 pb-0.5 text-[11px] text-white/60 transition-colors active:text-white"
                    aria-expanded={mobileTitleExpanded}
                  >
                    {mobileTitleExpanded ? "收起" : "展开"}
                    <ChevronDown
                      className={cn(
                        "size-3 transition-transform duration-200",
                        mobileTitleExpanded && "rotate-180"
                      )}
                    />
                  </button>
                )}
              </div>
            )}
            <div className={cn("grid gap-2", isDownloaded ? "grid-cols-1" : "grid-cols-2")}>
              {actionButtons}
            </div>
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
        className="flex max-w-none flex-col gap-0 overflow-hidden rounded-2xl border-0 bg-black/50 text-white shadow-[0_20px_60px_rgba(0,0,0,0.7)] ring-1 ring-white/10 backdrop-blur-md p-0 sm:max-w-none [&_[data-slot=dialog-close]]:top-2 [&_[data-slot=dialog-close]]:right-3 [&_[data-slot=dialog-close]]:z-30 [&_[data-slot=dialog-close]]:size-9 [&_[data-slot=dialog-close]]:rounded-full [&_[data-slot=dialog-close]]:bg-black/50 [&_[data-slot=dialog-close]]:text-white [&_[data-slot=dialog-close]]:backdrop-blur-sm [&_[data-slot=dialog-close]]:hover:bg-white/20 [&_[data-slot=dialog-close]]:hover:text-white [&_[data-slot=dialog-close]_svg]:size-5">
        {video && (
          <>
            <div className="absolute inset-x-0 top-0 z-20 flex flex-col items-center gap-0.5 bg-gradient-to-b from-black/70 via-black/40 to-transparent px-14 pb-4 pt-2 text-center text-[11px] sm:text-[10px]">
              {displayAvatar && !avatarFailed && (
                resolvedHomepage ? (
                  <a
                    href={authorHref}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="打开抖音用户主页"
                    title="打开抖音用户主页"
                    className="absolute top-1/2 left-3 block size-9 -translate-y-1/2 overflow-hidden rounded-full border border-white/15 bg-white/10 transition-opacity hover:opacity-85"
                  >
                    <img
                      src={displayAvatar}
                      alt={displayNickname || "用户头像"}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="size-full object-cover"
                    />
                  </a>
                ) : (
                  <span className="absolute top-1/2 left-3 block size-9 -translate-y-1/2 overflow-hidden rounded-full border border-white/15 bg-white/10">
                    <img
                      src={displayAvatar}
                      alt={displayNickname || "用户头像"}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="size-full object-cover"
                    />
                  </span>
                )
              )}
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
                      className="line-clamp-2 text-[11px] leading-snug font-medium text-white"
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
            <div
              className={cn(
                "grid shrink-0 gap-2 px-3 pb-3",
                isDownloaded ? "grid-cols-1" : "grid-cols-2"
              )}
            >
              {actionButtons}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

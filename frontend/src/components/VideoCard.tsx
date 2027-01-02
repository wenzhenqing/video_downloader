import { useEffect, useRef, useState } from "react"
import { motion } from "motion/react"
import { Download, ExternalLink, Images, Play, UserRound } from "lucide-react"

import { Checkbox } from "@/components/ui/checkbox"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"

import type { Video } from "@/lib/types"
import { cn, withDouyinUid } from "@/lib/utils"

interface VideoCardProps {
  video: Video
  selected: boolean
  onToggle: () => void
  onPreview: () => void
  onDownload: () => void
  onAuthorClick: () => void
  hideAuthor?: boolean
}

export function VideoCard({ video, selected, onToggle, onPreview, onDownload, onAuthorClick, hideAuthor = false }: VideoCardProps) {
  const titleRef = useRef<HTMLDivElement>(null)
  const [titleTruncated, setTitleTruncated] = useState(false)

  useEffect(() => {
    const el = titleRef.current
    if (!el) return
    const check = () => setTitleTruncated(el.scrollHeight > el.clientHeight + 1)
    check()
    const observer = new ResizeObserver(check)
    observer.observe(el)
    return () => observer.disconnect()
  }, [video.title])

  const selectable = !video.downloaded
  const images = video.images ?? []
  const isImagePost = video.media_type === "images" || images.length > 0
  const imageCount = images.length
  const hasLive = isImagePost && images.some((img) => img.is_live)
  const previewLabel = isImagePost ? (hasLive ? "播放动图" : "预览图片") : "播放视频"

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      whileHover={{ y: -2 }}
      transition={{ duration: 0.18 }}
      onClick={() => {
        if (video.downloaded) onPreview()
        else onToggle()
      }}
      className={cn(
        "group relative cursor-pointer overflow-hidden rounded-lg border-2 bg-card transition-colors hover:bg-card/70",
        selected && selectable
          ? "border-success shadow-[0_0_15px_rgba(37,211,102,0.35)]"
          : "border-transparent"
      )}
    >
      <div className="relative w-full overflow-hidden bg-neutral-900 pt-[133%]">
        {video.thumbnail ? (
          <img
            src={video.thumbnail}
            alt={video.title}
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0" />
        )}
        {isImagePost ? (
          <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1 py-px text-[10px] text-white">
            {imageCount > 1 ? `${imageCount}张` : hasLive ? "动图" : "图片"}
          </span>
        ) : (
          video.duration && (
            <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1 py-px text-[10px] text-white">
              {video.duration}
            </span>
          )
        )}
        <div className="absolute top-1 left-1 z-10 flex items-center gap-1">
          {!video.downloaded && (
            <Checkbox
              checked={selected}
              onClick={(e) => e.stopPropagation()}
              onCheckedChange={() => onToggle()}
              className="size-5 shrink-0 rounded-[5px] border-2 border-white/40 bg-success/15 backdrop-blur sm:size-[18px]"
            />
          )}
          {video.download_time && (
            <span className="liquid-glass-badge whitespace-nowrap rounded px-1 py-px text-[10px] text-white">
              {video.download_time}
            </span>
          )}
        </div>
        {video.is_top && (
          <Badge
            variant="warning"
            className="absolute top-1 right-1 z-10 bg-warning text-[10px] text-white"
          >
            置顶
          </Badge>
        )}
        {video.downloaded && (
          <Badge
            variant="success"
            className={cn(
              "absolute right-1 z-10 bg-success text-[10px] text-white",
              video.is_top ? "top-7" : "top-1"
            )}
          >
            已下载
          </Badge>
        )}
        <Button
          variant="ghost"
          size="icon"
          title={previewLabel}
          aria-label={previewLabel}
          onClick={(e) => {
            e.stopPropagation()
            onPreview()
          }}
          className="absolute top-1/2 left-1/2 z-10 size-12 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/60 text-white opacity-80 backdrop-blur transition-opacity hover:bg-primary hover:text-primary-foreground sm:size-12 md:opacity-0 md:group-hover:opacity-100"
        >
          {isImagePost && !(hasLive && imageCount === 1) ? (
            <Images className="size-6 sm:size-6" />
          ) : (
            <Play className="size-6 pl-0.5 sm:size-6" />
          )}
        </Button>
      </div>
      <div className="px-1.5 py-1">
        <HoverCard>
          <HoverCardTrigger
            delay={100}
            closeDelay={100}
            render={<div />}
            className="block w-full cursor-pointer text-left"
          >
            <div
              ref={titleRef}
              className="line-clamp-2 h-8 text-xs leading-4 text-foreground"
            >
              {video.title}
            </div>
          </HoverCardTrigger>
          {titleTruncated && (
            <HoverCardContent side="top" align="start">
              {video.title}
            </HoverCardContent>
          )}
        </HoverCard>
        {video.author_nickname && !hideAuthor && (
          <div className="mt-1.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onAuthorClick()
              }}
              title={`获取 ${video.author_nickname} 的作品`}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left text-xs text-muted-foreground transition-colors hover:text-primary"
            >
              {video.author_avatar ? (
                <img
                  src={video.author_avatar}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="size-5 shrink-0 rounded-full object-cover"
                />
              ) : (
                <UserRound className="size-5 shrink-0" />
              )}
              <span className="truncate">{video.author_nickname}</span>
            </button>
            {video.author_homepage && (
              <a
                href={withDouyinUid(video.author_homepage, video.author_uid)}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                title="跳转用户主页"
                aria-label="跳转用户主页"
                className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border/70 text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
              >
                <ExternalLink className="size-[18px]" />
              </a>
            )}
          </div>
        )}
        {(video.url || !video.downloaded) && (
          <div className="mt-1.5 flex gap-1.5">
            {video.url && (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-9 min-w-0 flex-1 gap-1 rounded-md px-2 text-xs text-muted-foreground hover:text-primary sm:h-8"
              >
                <a
                  href={video.url}
                  target="_blank"
                  rel="noreferrer"
                  title={isImagePost ? "查看原作品" : "查看原视频"}
                  onClick={(e) => e.stopPropagation()}
                >
                  <ExternalLink className="size-3.5 shrink-0" />
                  <span className="truncate">{isImagePost ? "原作品" : "原视频"}</span>
                </a>
              </Button>
            )}
            {/* 已下载的视频不再显示下载按钮，仅保留「已下载」角标 */}
            {!video.downloaded && (
              <Button
                variant="success"
                size="sm"
                title={isImagePost ? "下载该作品" : "下载该视频"}
                onClick={(e) => {
                  e.stopPropagation()
                  onDownload()
                }}
                className="h-9 min-w-0 flex-1 gap-1 rounded-md px-2 text-xs sm:h-8"
              >
                <Download className="size-3.5 shrink-0" />
                <span className="truncate">下载</span>
              </Button>
            )}
          </div>
        )}
      </div>
    </motion.div>
  )
}

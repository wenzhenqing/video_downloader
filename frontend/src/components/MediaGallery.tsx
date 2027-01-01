import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type TransitionEvent as ReactTransitionEvent,
} from "react"
import { ChevronLeft, ChevronRight, Play } from "lucide-react"

import { cn } from "@/lib/utils"

export interface GalleryItem {
  src: string
  kind: "image" | "video"
  thumbnail?: string
}

interface MediaGalleryProps {
  items: GalleryItem[]
  className?: string
  mediaClassName?: string
  mediaStyle?: CSSProperties
  onError?: () => void
}

interface DragState {
  pointerId: number
  startX: number
  startY: number
  lastX: number
  lastT: number
  axis: "x" | "y" | null
  offset: number
  velocity: number
}

function trackTransform(position: number, offset = 0) {
  return `translate3d(calc(${-position * 100}% + ${offset}px), 0px, 0px)`
}

function GalleryVideo({
  src,
  poster,
  className,
  style,
  onError,
}: {
  src: string
  poster?: string
  className?: string
  style?: CSSProperties
  onError?: () => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const player = videoRef.current
    if (!player) return

    // 元素挂载时已按 src 开始加载，不再二次 load() 中断重新拉流
    player.play().catch(() => {
      // 浏览器拦截带声音的自动播放时，静音后再尝试自动播放
      player.muted = true
      player.play().catch(() => {})
    })

    return () => {
      player.pause()
    }
  }, [src])

  return (
    <video
      ref={videoRef}
      src={src}
      poster={poster}
      controls
      controlsList="nodownload"
      autoPlay
      loop
      playsInline
      preload="auto"
      onError={onError}
      style={style}
      className={className}
    />
  )
}

export function MediaGallery({
  items,
  className,
  mediaClassName,
  mediaStyle,
  onError,
}: MediaGalleryProps) {
  const total = items.length
  // 轮播位置：多图时轨道首尾各放一个克隆项（索引 0 为末项，索引 total+1 为首项），
  // 使首尾切换时也能无缝滑动。
  const [pos, setPos] = useState(() => (total > 1 ? 1 : 0))
  const [instant, setInstant] = useState(false)
  const [dragging, setDragging] = useState(false)

  const stageRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const stripRef = useRef<HTMLDivElement>(null)
  const thumbRefs = useRef<Array<HTMLButtonElement | null>>([])
  const dragRef = useRef<DragState | null>(null)
  const posRef = useRef(pos)
  posRef.current = pos

  const currentIndex = total > 1 ? ((pos - 1) % total + total) % total : 0
  const current = items[currentIndex]

  const step = useCallback(
    (delta: number) => {
      if (total <= 1) return
      setPos((prev) => Math.min(total + 1, Math.max(0, prev + delta)))
    },
    [total]
  )

  useEffect(() => {
    if (total <= 1) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault()
        step(-1)
      } else if (e.key === "ArrowRight") {
        e.preventDefault()
        step(1)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [step, total])

  // 克隆项滑入视口后，等动画结束瞬间跳回真实项，实现无缝循环
  const handleTransitionEnd = (e: ReactTransitionEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.propertyName !== "transform") return
    if (total <= 1) return
    const p = posRef.current
    if (p === 0 || p === total + 1) {
      const next = p === 0 ? total : 1
      setInstant(true)
      setPos(next)
    }
  }

  useEffect(() => {
    if (!instant) return
    let raf2 = 0
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setInstant(false))
    })
    return () => {
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
    }
  }, [instant, pos])

  // 当前缩略图自动滚动到可视区域中间
  useEffect(() => {
    const strip = stripRef.current
    const thumb = thumbRefs.current[currentIndex]
    if (!strip || !thumb) return
    const stripRect = strip.getBoundingClientRect()
    const thumbRect = thumb.getBoundingClientRect()
    const target =
      strip.scrollLeft +
      (thumbRect.left - stripRect.left) -
      (stripRect.width - thumbRect.width) / 2
    strip.scrollTo({ left: Math.max(0, target), behavior: "smooth" })
  }, [currentIndex, total])

  if (!current) return null

  const mediaClass = cn("block w-full bg-black object-contain", mediaClassName ?? "max-h-[70dvh]")

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (total <= 1) return
    if (e.pointerType === "mouse" && e.button !== 0) return
    if ((e.target as HTMLElement).closest("video, button, a")) return
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastT: performance.now(),
      axis: null,
      offset: 0,
      velocity: 0,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY
    if (!drag.axis) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
      if (Math.abs(dy) >= Math.abs(dx)) {
        drag.axis = "y"
        return
      }
      drag.axis = "x"
      setDragging(true)
    }
    if (drag.axis !== "x") return

    const now = performance.now()
    const dt = Math.max(1, now - drag.lastT)
    drag.velocity = (e.clientX - drag.lastX) / dt
    drag.lastX = e.clientX
    drag.lastT = now
    drag.offset = dx

    const track = trackRef.current
    if (track) {
      track.style.transition = "none"
      track.style.transform = trackTransform(posRef.current, dx)
    }
  }

  const finishPointer = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    dragRef.current = null
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // 指针可能已被浏览器释放
    }
    if (drag.axis !== "x") return

    const width = stageRef.current?.clientWidth || 1
    const stale = performance.now() - drag.lastT > 100
    const velocity = stale ? 0 : drag.velocity
    const threshold = Math.max(36, Math.min(72, width * 0.16))

    let delta = 0
    if (drag.offset <= -threshold || (velocity < -0.35 && drag.offset < -12)) delta = 1
    else if (drag.offset >= threshold || (velocity > 0.35 && drag.offset > 12)) delta = -1
    if (cancelled) delta = 0

    const next = Math.max(0, Math.min(total + 1, posRef.current + delta))
    const track = trackRef.current
    if (track) {
      track.style.transition = ""
      track.style.transform = trackTransform(next)
    }
    setDragging(false)
    if (next !== posRef.current) setPos(next)
  }

  // 构建轮播轨道（多图时首尾加克隆项）
  const slides = total > 1 ? [items[total - 1], ...items, items[0]] : items

  return (
    <div className={cn("flex min-h-0 flex-col bg-black", className)}>
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishPointer(e, false)}
        onPointerCancel={(e) => finishPointer(e, true)}
        onDragStart={(e) => e.preventDefault()}
        className={cn(
          "relative min-h-0 flex-1 touch-pan-y overflow-hidden bg-black select-none",
          total > 1 && (dragging ? "cursor-grabbing" : "cursor-grab")
        )}
      >
        <div
          ref={trackRef}
          onTransitionEnd={handleTransitionEnd}
          style={{
            transform: trackTransform(pos),
            transition: instant ? "none" : undefined,
          }}
          className="flex h-full w-full transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
        >
          {slides.map((item, i) => {
            const realIndex = total > 1 ? (i - 1 + total) % total : 0
            const isClone = total > 1 && (i === 0 || i === total + 1)
            // 克隆项始终显示静态封面，避免重复挂载视频
            const isActiveVideo = realIndex === currentIndex && !isClone
            const diff = Math.abs(realIndex - currentIndex)
            const distance = Math.min(diff, total - diff)
            const isNear = distance <= 1
            const thumbSrc = item.thumbnail ?? (item.kind === "image" ? item.src : undefined)

            return (
              <div
                key={`slide-${i}`}
                aria-hidden={isClone || undefined}
                className="relative flex h-full w-full shrink-0 items-center justify-center overflow-hidden bg-black"
              >
                {item.kind === "video" ? (
                  isActiveVideo ? (
                    <GalleryVideo
                      key={`${item.src}-${i}`}
                      src={item.src}
                      poster={item.thumbnail}
                      className={mediaClass}
                      style={mediaStyle}
                      onError={onError}
                    />
                  ) : thumbSrc ? (
                    <img
                      src={thumbSrc}
                      alt=""
                      draggable={false}
                      onError={onError}
                      style={mediaStyle}
                      className={mediaClass}
                    />
                  ) : (
                    <span className="flex size-full items-center justify-center text-white/70">
                      <Play className="size-8 fill-current" />
                    </span>
                  )
                ) : (
                  <img
                    src={isNear || isClone ? item.src : thumbSrc ?? item.src}
                    alt=""
                    loading={isNear || isClone ? "eager" : "lazy"}
                    decoding="async"
                    draggable={false}
                    onError={onError}
                    style={mediaStyle}
                    className={mediaClass}
                  />
                )}
              </div>
            )
          })}
        </div>

        {total > 1 && (
          <>
            <button
              type="button"
              aria-label="上一张"
              onClick={() => step(-1)}
              className="absolute top-1/2 left-2 z-10 flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white backdrop-blur transition-all hover:scale-105 hover:bg-black/80 active:scale-95"
            >
              <ChevronLeft className="size-5" />
            </button>
            <button
              type="button"
              aria-label="下一张"
              onClick={() => step(1)}
              className="absolute top-1/2 right-2 z-10 flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white backdrop-blur transition-all hover:scale-105 hover:bg-black/80 active:scale-95"
            >
              <ChevronRight className="size-5" />
            </button>
            <span className="pointer-events-none absolute bottom-2 left-1/2 z-10 -translate-x-1/2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-white backdrop-blur">
              {currentIndex + 1} / {total}
            </span>
          </>
        )}
      </div>

      {total > 1 && (
        <div
          ref={stripRef}
          className="no-scrollbar relative flex shrink-0 overflow-x-auto border-t border-white/10 bg-black px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <div className="mx-auto flex w-max items-center gap-1.5">
            {items.map((item, i) => {
              const thumbSrc = item.thumbnail ?? (item.kind === "image" ? item.src : undefined)
              const active = i === currentIndex
              return (
                <button
                  key={`${item.src}-${i}`}
                  ref={(el) => {
                    thumbRefs.current[i] = el
                  }}
                  type="button"
                  aria-label={`查看第 ${i + 1} 张`}
                  aria-current={active || undefined}
                  onClick={() => {
                    if (active) return
                    const next = i + 1
                    setPos(next)
                  }}
                  className={cn(
                    "relative h-14 w-10 shrink-0 cursor-pointer overflow-hidden rounded-lg border-2 bg-neutral-900 transition-all duration-200",
                    active
                      ? "scale-105 border-primary opacity-100 shadow-lg shadow-primary/30"
                      : "border-white/10 opacity-55 hover:scale-[1.02] hover:opacity-95"
                  )}
                >
                  {thumbSrc ? (
                    <img
                      src={thumbSrc}
                      alt=""
                      loading="lazy"
                      draggable={false}
                      className="size-full object-cover"
                    />
                  ) : (
                    <span className="flex size-full items-center justify-center text-white/80">
                      <Play className="size-4 fill-current" />
                    </span>
                  )}
                  {item.kind === "video" && (
                    <span className="absolute right-0.5 bottom-0.5 flex size-4 items-center justify-center rounded-full bg-black/65 text-white">
                      <Play className="size-2.5 fill-current" />
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

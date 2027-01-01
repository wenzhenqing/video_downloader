import { useEffect, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { ArrowLeft } from "lucide-react"

/** 退出动画时长，需与 index.css 中 mobile-player-page-out 保持一致 */
const EXIT_DURATION_MS = 260

interface MobilePlayerPageProps {
  open: boolean
  onClose: () => void
  /** 顶部居中显示的信息（作者、抖音号等） */
  header?: ReactNode
  /** 顶部右上角的操作按钮（如跳转抖音用户主页），为空时保留占位保证标题居中 */
  headerRight?: ReactNode
  /** 中间媒体区域（视频 / 图集），占满剩余高度 */
  children: ReactNode
  /** 底部区域（标题、操作按钮等） */
  footer?: ReactNode
  /** 退场动画期间显示的封面图（视频会立即销毁，只保留静态画面滑出） */
  poster?: string | null
}

/**
 * 移动端全屏视频播放页：替代原来的居中弹窗，整页铺满屏幕，
 * 返回按钮固定在左上角；打开时写入一条历史记录，安卓实体返回键也能直接退出。
 */
export function MobilePlayerPage({ open, onClose, header, headerRight, children, footer, poster }: MobilePlayerPageProps) {
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  // 每次打开生成一个标记，用于在严格模式下判断清理是否仍然属于当前这次打开
  const openTokenRef = useRef(0)
  const pushedRef = useRef(false)

  // 关闭时父组件可能已清空播放数据，只缓存头部/底部/封面用于播完退出动画；
  // 媒体内容（视频）不缓存，点击返回立即卸载停止播放
  const chromeRef = useRef({ header, headerRight, footer, poster })
  if (open) chromeRef.current = { header, headerRight, footer, poster }

  // open -> closing（播放退出动画）-> closed（卸载）
  const [phase, setPhase] = useState<"closed" | "open" | "closing">(open ? "open" : "closed")

  useEffect(() => {
    if (open) {
      setPhase("open")
      return
    }
    setPhase((prev) => (prev === "open" ? "closing" : prev))
  }, [open])

  useEffect(() => {
    if (phase !== "closing") return
    const timer = window.setTimeout(() => setPhase("closed"), EXIT_DURATION_MS)
    return () => window.clearTimeout(timer)
  }, [phase])

  useEffect(() => {
    if (!open) return
    const token = ++openTokenRef.current
    pushedRef.current = true
    window.history.pushState({ ...(window.history.state ?? {}), mobilePlayer: token }, "")

    const handlePopState = () => {
      if (!pushedRef.current) return
      pushedRef.current = false
      onCloseRef.current()
    }
    window.addEventListener("popstate", handlePopState)

    return () => {
      window.removeEventListener("popstate", handlePopState)
      // 延迟到下一个事件循环再回退：若同一轮里又因严格模式重新打开，token 已变化则跳过
      window.setTimeout(() => {
        if (openTokenRef.current !== token) return
        if (!pushedRef.current) return
        pushedRef.current = false
        window.history.back()
      }, 0)
    }
  }, [open])

  // 播放页是纯黑底，状态栏图标需要浅色；关闭后恢复跟随应用主题
  useEffect(() => {
    if (!open) return
    const bridge = window.AndroidBridge
    if (!bridge?.setDarkMode) return
    bridge.setDarkMode(true)
    return () => {
      bridge.setDarkMode?.(document.documentElement.classList.contains("dark"))
    }
  }, [open])

  if (phase === "closed") return null

  const closing = phase === "closing"
  const chrome = closing ? chromeRef.current : { header, headerRight, footer, poster }
  const cachedHeader = chrome.header
  const cachedHeaderRight = chrome.headerRight
  const cachedFooter = chrome.footer
  const cachedPoster = chrome.poster

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className={`mobile-player-page fixed inset-0 z-[450] flex flex-col overflow-hidden overscroll-contain bg-black text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.85)]${closing ? " mobile-player-page-out" : ""}`}
    >
      {/* 头部：叠加在顶部，视频可占满顶部区域 */}
      <div className="absolute inset-x-0 top-0 z-10 flex items-start gap-2 bg-gradient-to-b from-black/70 to-transparent px-2 pt-[calc(var(--status-bar-height)+0.5rem)] pb-2">
        <button
          type="button"
          onClick={onClose}
          aria-label="返回"
          className="flex size-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition-colors active:bg-white/25"
        >
          <ArrowLeft className="size-5" />
        </button>
        <div className="flex min-h-10 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-center">
          {cachedHeader}
        </div>
        {/* 右上角操作区；无内容时占位，保证中间标题真正居中 */}
        {cachedHeaderRight ? (
          <div className="flex shrink-0 items-center gap-2">{cachedHeaderRight}</div>
        ) : (
          <div className="size-10 shrink-0" aria-hidden="true" />
        )}
      </div>

      {/* 媒体区域：宽度最大、高度限制在头部与底部之间（object-contain）；
          退场时视频已卸载，仅用封面图占位滑出 */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {closing ? (
          cachedPoster ? (
            <img
              src={cachedPoster}
              alt=""
              draggable={false}
              className="size-full min-h-0 object-contain"
            />
          ) : null
        ) : (
          children
        )}
      </div>

      {cachedFooter && (
        <div className="shrink-0 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">{cachedFooter}</div>
      )}
    </div>,
    document.body
  )
}

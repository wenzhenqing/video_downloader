import { useEffect, useState } from "react"
import { ArrowUp } from "lucide-react"

import { Button } from "@/components/ui/button"
import { getActivePageScrollEl, getPageContentScrollEl } from "@/lib/page-scroll"

const SHOW_DISTANCE = 400

interface BackToTopButtonProps {
  /** 是否允许显示：为 false 时立即隐藏并不再监听滚动（移动端仅下载页启用） */
  active?: boolean
  /**
   * 指定滚动页面 key（移动端轮播页）：
   * 存在时只读取 / 滚动该页面的滚动容器，避免轮播切换动画期间取到旧页面的滚动位置
   */
  pageKey?: string
}

export function BackToTopButton({ active = true, pageKey }: BackToTopButtonProps) {
  const [visible, setVisible] = useState(false)

  const resolveScrollEl = () =>
    pageKey ? getPageContentScrollEl(pageKey) : getActivePageScrollEl()

  useEffect(() => {
    if (!active) {
      setVisible(false)
      return
    }
    // 移动端轮播页的滚动发生在页面自己的滚动容器里，普通页面则是窗口滚动
    const onScroll = () => {
      const el = pageKey ? getPageContentScrollEl(pageKey) : getActivePageScrollEl()
      const top = el ? el.scrollTop : window.scrollY
      setVisible(top > SHOW_DISTANCE)
    }
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    // scroll 事件不冒泡，用捕获阶段监听轮播内各页面滚动容器的滚动
    document.addEventListener("scroll", onScroll, { capture: true, passive: true })
    return () => {
      window.removeEventListener("scroll", onScroll)
      document.removeEventListener("scroll", onScroll, { capture: true })
    }
  }, [active, pageKey])

  if (!active || !visible) return null

  return (
    <Button
      type="button"
      variant="secondary"
      size="icon"
      onClick={() => {
        const el = resolveScrollEl()
        if (el) el.scrollTo({ top: 0, behavior: "smooth" })
        else window.scrollTo({ top: 0, behavior: "smooth" })
      }}
      title="回到顶部"
      aria-label="回到顶部"
      className="fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 size-10 rounded-full shadow-lg shadow-black/30 md:right-6 md:bottom-6"
    >
      <ArrowUp className="size-5" />
    </Button>
  )
}

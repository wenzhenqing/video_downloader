import { useEffect, useState } from "react"
import { ArrowUp } from "lucide-react"

import { Button } from "@/components/ui/button"
import { getActivePageScrollEl } from "@/lib/page-scroll"

const SHOW_DISTANCE = 400

export function BackToTopButton() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    // 移动端轮播页的滚动发生在页面自己的滚动容器里，普通页面则是窗口滚动
    const onScroll = () => {
      const el = getActivePageScrollEl()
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
  }, [])

  if (!visible) return null

  return (
    <Button
      type="button"
      variant="secondary"
      size="icon"
      onClick={() => {
        const el = getActivePageScrollEl()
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

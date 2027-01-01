import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { Swiper, SwiperSlide } from "swiper/react"
import type { Swiper as SwiperClass } from "swiper"
import "swiper/css"

import { cn } from "@/lib/utils"

export interface MobileCarouselSlide {
  key: string
  content: ReactNode
  /** 追加到该页滚动容器上的类名（如取消底部留白让列表铺满整屏） */
  scrollClassName?: string
}

interface MobileRootCarouselProps {
  /** 按底部 Tab 顺序排列的轮播页（首页获取作品 / 下载 / 设置） */
  slides: MobileCarouselSlide[]
  /** 当前激活页的 key，用于外部跳转后把轮播定位到对应页 */
  activeKey: string
  /** 是否处于最外层页面（非最外层时整个轮播隐藏，但保持挂载以缓存状态） */
  visible: boolean
  /** 滑动过程中激活页发生变化（翻页 / 手势越过阈值） */
  onActiveKeyChange: (key: string) => void
  /** 向外部暴露 Swiper 实例，便于底部 Tab 点击时驱动轮播 */
  onSwiper?: (swiper: SwiperClass | null) => void
}

/**
 * 移动端最外层三页（首页获取作品 / 下载 / 设置）的真实轮播：
 * 使用 Swiper 把三页横向排成一条轨道，支持跟手拖动、松手吸附，以及点击 Tab 时连续滑过中间页。
 * 每一页各自是固定高度的滚动容器（而非依赖窗口滚动），切换页面时整页高度不变，
 * 滚动条和各页滚动位置互不影响，不会出现切页时页面自己滚一段的现象。
 */
export function MobileRootCarousel({
  slides,
  activeKey,
  visible,
  onActiveKeyChange,
  onSwiper,
}: MobileRootCarouselProps) {
  const [swiper, setSwiper] = useState<SwiperClass | null>(null)
  const activeIndex = Math.max(
    0,
    slides.findIndex((slide) => slide.key === activeKey)
  )

  // 记录每页滚动位置：轮播隐藏（display:none）期间部分 WebView 会重置滚动位置，重新显示时恢复
  const scrollTopsRef = useRef<Record<string, number>>({})
  const scrollElsRef = useRef<Record<string, HTMLDivElement | null>>({})
  const visibleRef = useRef(visible)
  visibleRef.current = visible

  // 外部切换激活页 / 从隐藏变为显示时，同步轮播位置并恢复各页滚动位置
  useLayoutEffect(() => {
    if (!swiper) return
    if (!visible) return
    swiper.update()
    if (swiper.activeIndex !== activeIndex) {
      swiper.slideTo(activeIndex, 0)
    }
    Object.entries(scrollElsRef.current).forEach(([key, el]) => {
      if (!el) return
      const target = el.querySelector<HTMLElement>("[data-page-scroll-inner]") ?? el
      const top = scrollTopsRef.current[key] ?? 0
      if (Math.abs(target.scrollTop - top) > 1) target.scrollTop = top
    })
  }, [swiper, visible, activeIndex])

  return (
    <div className={cn("mobile-root-carousel", !visible && "hidden")}>
      <Swiper
        initialSlide={activeIndex}
        slidesPerView={1}
        spaceBetween={0}
        speed={360}
        followFinger
        resistanceRatio={0.35}
        longSwipesRatio={0.2}
        touchStartPreventDefault={false}
        noSwipingSelector="input, textarea, select, [data-swiper-no-swiping]"
        onSwiper={(instance) => {
          setSwiper(instance)
          onSwiper?.(instance)
        }}
        onSlideChange={(instance) => {
          const key = slides[instance.activeIndex]?.key
          if (key) onActiveKeyChange(key)
        }}
      >
        {slides.map((slide) => (
          <SwiperSlide key={slide.key}>
            <div
              data-page-scroll={slide.key}
              ref={(el) => {
                scrollElsRef.current[slide.key] = el
              }}
              className={cn("mobile-page-scroll", slide.scrollClassName)}
              onScroll={(event) => {
                // 隐藏（display:none）期间部分 WebView 会把 scrollTop 重置为 0，此时不覆盖已保存位置
                if (!visibleRef.current) return
                scrollTopsRef.current[slide.key] = event.currentTarget.scrollTop
              }}
              onScrollCapture={(event) => {
                if (!visibleRef.current) return
                const target = event.target as HTMLElement
                if (target === event.currentTarget) return
                if (target.hasAttribute("data-page-scroll-inner")) {
                  scrollTopsRef.current[slide.key] = target.scrollTop
                }
              }}
            >
              {slide.content}
            </div>
          </SwiperSlide>
        ))}
      </Swiper>
    </div>
  )
}

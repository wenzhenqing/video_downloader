/** 移动端最外层页面在轮播内各自拥有滚动容器，避免切换页面时整页高度变化导致窗口滚动跳动 */

/** 取指定页面（轮播页）的滚动容器；桌面端 / 非轮播页返回 null */
export function getPageScrollEl(key: string): HTMLElement | null {
  if (typeof document === "undefined") return null
  return document.querySelector<HTMLElement>(`[data-page-scroll="${key}"]`)
}

/** 取指定页面真正的滚动容器（优先页面内部滚动层）；不存在时返回 null */
export function getPageContentScrollEl(key: string): HTMLElement | null {
  const outer = getPageScrollEl(key)
  if (!outer) return null
  return outer.querySelector<HTMLElement>("[data-page-scroll-inner]") ?? outer
}

/** 当前可见的播放页滚动容器（移动端轮播内的当前页）；不在轮播页时返回 null，表示使用 window 滚动 */
export function getActivePageScrollEl(): HTMLElement | null {
  if (typeof document === "undefined") return null
  const carousel = document.querySelector<HTMLElement>(".mobile-root-carousel")
  if (!carousel || carousel.classList.contains("hidden") || carousel.offsetParent === null) {
    return null
  }
  const outer = carousel.querySelector<HTMLElement>(".swiper-slide-active [data-page-scroll]")
  return (outer && outer.querySelector<HTMLElement>("[data-page-scroll-inner]")) ?? outer
}

/** 把当前页面滚动回顶部（自动适配轮播内滚动容器与普通窗口滚动） */
export function scrollActivePageToTop(key?: string) {
  const el = (key ? getPageScrollEl(key) : null) ?? getActivePageScrollEl()
  if (el) {
    el.scrollTo({ top: 0 })
  } else {
    window.scrollTo(0, 0)
  }
}

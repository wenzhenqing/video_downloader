interface ViewportSize {
  width: number
  height: number
}

function readViewportSize(): ViewportSize {
  if (typeof window === "undefined") {
    return { width: 0, height: 0 }
  }
  return {
    width: window.innerWidth,
    height: window.innerHeight,
  }
}

// 仅在页面首次加载（模块初始化）时读取一次视口尺寸并固定下来，
// 之后窗口缩放、旋转屏幕都不会再变化，保证弹窗宽高固定。
const INITIAL_VIEWPORT_SIZE: ViewportSize = readViewportSize()

/** 返回页面首次加载时记录下来的固定视口尺寸（非实时） */
export function useViewportSize(): ViewportSize {
  return INITIAL_VIEWPORT_SIZE
}

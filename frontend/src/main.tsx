import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

declare global {
  interface Window {
    AndroidBridge?: {
      notifyReady?: () => void
      /** 状态栏高度（CSS px），页面铺到状态栏后面时用它给顶部内容留边距 */
      getStatusBarHeight?: () => number
      /** 同步前端主题，供原生层切换状态栏图标明暗 */
      setDarkMode?: (dark: boolean) => void
      /** H5 退出确认框点击「确认」后调用：退出应用回到桌面 */
      confirmExit?: () => void
    }
    /** Android 实体返回键回调：true 表示已在应用内处理，false 表示已到最外层可退出 */
    __handleAndroidBack?: () => boolean
    /** 原生层通知 H5 弹出退出确认框（最外层按返回键时触发），返回 true 表示网页已接手 */
    __requestExitConfirm?: () => boolean
    /** 原生层请求跳转到指定页面（如系统通知点击后跳转到下载页），参数为菜单 key */
    __navigateTo?: (menu: string) => void
  }
}

/**
 * 首帧绘制完成后通知 Android 原生层隐藏启动加载页。
 * 原生层的加载页覆盖在 WebView 之上，必须等这里真正画出内容再淡出，
 * 否则会出现「加载页消失后先白屏/空白一下，再进入应用」的观感。
 */
function ReadyNotifier() {
  useEffect(() => {
    let inner = 0
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        window.AndroidBridge?.notifyReady?.()
      })
    })
    return () => {
      cancelAnimationFrame(outer)
      cancelAnimationFrame(inner)
    }
  }, [])
  return null
}

const root = createRoot(document.getElementById('root')!)

root.render(
  <StrictMode>
    <App />
    <ReadyNotifier />
  </StrictMode>,
)

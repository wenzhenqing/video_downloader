import { useCallback, useEffect, useRef, useState } from "react"

import { api } from "@/lib/api"

type Theme = "light" | "dark"

const STORAGE_KEY = "douyin-theme"

function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark"
}

/** 后端注入到入口 HTML 的持久化主题（Android/移动端每次启动端口可能变化，localStorage 不可靠） */
function readInjectedTheme(): Theme | null {
  if (typeof document === "undefined") return null
  const meta = document.querySelector<HTMLMetaElement>('meta[name="app-theme"]')
  const value = meta?.content
  return isTheme(value) ? value : null
}

function getInitialTheme(): Theme {
  if (typeof window === "undefined") return "dark"
  const injected = readInjectedTheme()
  if (injected) return injected
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (isTheme(stored)) return stored
  } catch {
    // 隐私模式 / 存储不可用时忽略
  }
  return "dark"
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme)
  const themeRef = useRef(theme)
  themeRef.current = theme
  const userChangedRef = useRef(false)

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle("dark", theme === "dark")
    root.style.colorScheme = theme
    try {
      window.localStorage.setItem(STORAGE_KEY, theme)
    } catch {
      // 忽略存储异常，持久化以服务端 settings.json 为准
    }
    // Android 端同步主题，让状态栏图标颜色跟随深浅色背景变化
    window.AndroidBridge?.setDarkMode?.(theme === "dark")
  }, [theme])

  // 启动时与服务端持久化主题对齐（例如 Android 端口变化导致 localStorage 丢失，或跨端修改）
  useEffect(() => {
    let cancelled = false
    api
      .getSettings()
      .then((data) => {
        if (cancelled || userChangedRef.current || !isTheme(data.theme)) return
        if (themeRef.current !== data.theme) {
          setTheme(data.theme)
        }
      })
      .catch(() => {
        // 后端不可用时沿用本地缓存主题
      })
    return () => {
      cancelled = true
    }
  }, [])

  const toggleTheme = useCallback(() => {
    userChangedRef.current = true
    const next: Theme = themeRef.current === "dark" ? "light" : "dark"
    themeRef.current = next
    setTheme(next)
    // 写入服务端 settings.json，保证移动端 / 安卓端重启后仍保持主题
    api.saveTheme(next).catch(() => {
      // 请求失败时保留本次会话内的切换效果，下次启动回退到已持久化值
    })
  }, [])

  return { theme, toggleTheme }
}

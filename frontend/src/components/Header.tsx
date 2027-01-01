import { ArrowLeft, FolderOpen, Moon, Sun } from "lucide-react"

import { Button } from "@/components/ui/button"
import { motion } from "motion/react"

interface HeaderProps {
  onOpenDownloads: () => void
  theme: "light" | "dark"
  onToggleTheme: () => void
  slotRef?: (el: HTMLDivElement | null) => void
  subSlotRef?: (el: HTMLDivElement | null) => void
  showBack?: boolean
  onBack?: () => void
}

const GITHUB_REPO_URL = "https://github.com/wenzhenqing/video_downloader"

/** GitHub 品牌图标（lucide-react 已移除品牌图标，这里用官方 Octicons 路径内联绘制） */
export function GithubIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  )
}

export function Header({
  onOpenDownloads,
  theme,
  onToggleTheme,
  slotRef,
  subSlotRef,
  showBack = false,
  onBack,
}: HeaderProps) {
  return (
    <header className="liquid-glass sticky top-0 z-40 flex min-h-11 flex-wrap items-start gap-x-1 pt-[var(--status-bar-height)] md:min-h-14 md:flex-nowrap md:items-center md:gap-2 md:px-0">
      {/* 移动端不显示顶部汉堡导航行（侧边导航改由底部 Tab 栏「更多」打开），只保留页面注入的标题/操作区 */}

      {/* 各页面注入的标题 / 操作区：移动端单独一行，横向可滑动 */}
      {showBack && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onBack}
          aria-label="返回更多"
          title="返回更多"
          className="mt-0.5 ml-2 size-10 shrink-0 rounded-full md:hidden"
        >
          <ArrowLeft className="size-5" />
        </Button>
      )}
      <div
        ref={slotRef}
        className={`no-scrollbar flex min-h-11 min-w-0 items-center md:min-h-0 gap-2 overflow-x-auto px-3 empty:hidden md:order-none md:h-auto md:w-auto md:flex-1 md:shrink md:overflow-hidden md:pl-5 md:pr-0 ${showBack ? "order-none w-auto flex-1" : "order-last w-full shrink-0"}`}
      />
      {/* 移动端导航栏第二行插槽（如刷新/进度/获取全部），位于标题行下方并铺满整行 */}
      <div ref={subSlotRef} className="no-scrollbar order-last w-full min-w-0 empty:hidden md:hidden" />

      {/* 打开目录 / 主题切换 / GitHub：仅桌面端显示，移动端收进「设置」页；整体左移一点留出右侧边距 */}
      <div className="ml-auto hidden h-11 shrink-0 items-center gap-1.5 pr-3 md:flex">
        <Button
          variant="ghost"
          size="sm"
          onClick={onOpenDownloads}
          className="h-8 shrink-0 gap-1 px-2.5 text-xs text-muted-foreground"
          title="打开下载目录"
          aria-label="打开下载目录"
        >
          <FolderOpen className="size-4" />
          <span>打开目录</span>
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onToggleTheme}
          className="size-8 text-muted-foreground"
          title={theme === "dark" ? "切换到白天模式" : "切换到黑夜模式"}
          aria-label={theme === "dark" ? "切换到白天模式" : "切换到黑夜模式"}
        >
          <motion.span
            key={theme}
            initial={{ rotate: -90, opacity: 0 }}
            animate={{ rotate: 0, opacity: 1 }}
            transition={{ duration: 0.25 }}
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </motion.span>
        </Button>
        <Button asChild variant="ghost" size="icon-sm" className="size-8 text-muted-foreground">
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noreferrer"
            title="GitHub 仓库"
            aria-label="GitHub 仓库"
          >
            <GithubIcon className="size-4" />
          </a>
        </Button>
      </div>
    </header>
  )
}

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

      {/* 打开目录 / 主题切换：仅桌面端显示，移动端收进「设置」页 */}
      <div className="ml-auto hidden h-11 shrink-0 items-center gap-1.5 pr-0 md:flex">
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
      </div>
    </header>
  )
}

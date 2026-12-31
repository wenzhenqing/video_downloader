import { FolderOpen, Moon, Sun } from "lucide-react"

import { Button } from "@/components/ui/button"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { motion } from "motion/react"

interface HeaderProps {
  onOpenDownloads: () => void
  theme: "light" | "dark"
  onToggleTheme: () => void
  slotRef?: (el: HTMLDivElement | null) => void
}

export function Header({
  onOpenDownloads,
  theme,
  onToggleTheme,
  slotRef,
}: HeaderProps) {
  return (
    <header className="liquid-glass sticky top-0 z-40 flex min-h-15 flex-wrap items-center gap-x-1 md:h-11 md:min-h-11 md:flex-nowrap md:gap-2 md:px-4">
      {/* 移动端：打开侧边导航抽屉 */}
      <div className="flex h-15 shrink-0 items-center pl-1.5 md:hidden">
        <SidebarTrigger
          className="size-11 text-muted-foreground [&_svg]:size-5!"
          aria-label="打开导航菜单"
          title="打开导航菜单"
        />
      </div>

      {/* 各页面注入的标题 / 操作区：移动端落到第二行，横向可滑动 */}
      <div
        ref={slotRef}
        className="no-scrollbar order-last flex h-15 w-full min-w-0 shrink-0 items-center gap-2 overflow-x-auto px-3 empty:hidden md:order-none md:h-auto md:w-auto md:flex-1 md:shrink md:overflow-hidden md:px-0"
      />

      <div className="ml-auto flex h-15 shrink-0 items-center gap-1 pr-2 sm:gap-1.5 sm:pr-3 md:h-11 md:pr-0">
        <Button
          variant="ghost"
          size="sm"
          onClick={onOpenDownloads}
          className="h-10 shrink-0 gap-1 px-2.5 text-xs text-muted-foreground sm:h-7 sm:px-2"
          title="打开下载目录"
          aria-label="打开下载目录"
        >
          <FolderOpen className="size-5 sm:size-3.5" />
          <span className="hidden sm:inline">打开目录</span>
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onToggleTheme}
          className="size-10 text-muted-foreground sm:size-7"
          title={theme === "dark" ? "切换到白天模式" : "切换到黑夜模式"}
          aria-label={theme === "dark" ? "切换到白天模式" : "切换到黑夜模式"}
        >
          <motion.span
            key={theme}
            initial={{ rotate: -90, opacity: 0 }}
            animate={{ rotate: 0, opacity: 1 }}
            transition={{ duration: 0.25 }}
          >
            {theme === "dark" ? <Sun className="size-5 sm:size-3.5" /> : <Moon className="size-5 sm:size-3.5" />}
          </motion.span>
        </Button>
      </div>
    </header>
  )
}

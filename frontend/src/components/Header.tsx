import { FolderOpen, Moon, Sun } from "lucide-react"

import { Button } from "@/components/ui/button"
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
    <header className="liquid-glass sticky top-0 z-100 flex h-[52px] items-center gap-2 px-4">
      <div
        ref={slotRef}
        className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden"
      />
      <div className="flex min-w-0 shrink-0 items-center gap-1.5">
        <Button
          variant="ghost"
          size="sm"
          onClick={onOpenDownloads}
          className="h-8 shrink-0 gap-1.5 px-2.5 text-muted-foreground"
          title="打开下载目录"
        >
          <FolderOpen className="size-4" />
          打开目录
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onToggleTheme}
          className="text-muted-foreground"
          title={theme === "dark" ? "切换到白天模式" : "切换到黑夜模式"}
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

import { ArrowDownToLine, Download, Heart, Link2, Star, UserRound } from "lucide-react"

import type { MenuKey } from "@/components/Sidebar"
import { useIsMobile } from "@/hooks/use-mobile"

interface MorePageProps {
  onSelect: (key: MenuKey) => void
}

const items: { key: MenuKey; title: string; description: string; icon: typeof Heart }[] = [
  { key: "fetch", title: "获取作品", description: "获取并下载用户作品", icon: Download },
  { key: "likes", title: "喜欢", description: "浏览已点赞的作品", icon: Heart },
  { key: "following", title: "关注", description: "查看关注的用户", icon: UserRound },
  { key: "favorites", title: "收藏", description: "管理收藏的用户", icon: Star },
  { key: "link", title: "链接下载", description: "通过作品链接下载视频", icon: Link2 },
  { key: "downloads", title: "下载任务", description: "查看下载进度和任务", icon: ArrowDownToLine },
]

export function MorePage({ onSelect }: MorePageProps) {
  const isMobile = useIsMobile()
  const visibleItems = isMobile ? items.filter((item) => item.key !== "downloads") : items
  return (
    <section className="mx-auto w-full max-w-2xl px-3 pb-6 pt-[calc(var(--status-bar-height)+1rem)] sm:px-5 sm:pt-[calc(var(--status-bar-height)+1.25rem)]">
      <div className="grid gap-3.5 sm:grid-cols-2 sm:gap-3">
        {visibleItems.map(({ key, title, description, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => onSelect(key)}
            className="flex min-h-24 items-center gap-3.5 rounded-xl border border-border bg-card px-4 py-4 text-left transition-colors hover:bg-accent/60 active:scale-[0.99] sm:min-h-20 sm:gap-3 sm:py-3"
          >
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:size-10">
              <Icon className="size-6 sm:size-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-base font-semibold sm:text-sm">{title}</span>
              <span className="mt-0.5 block text-[13px] text-muted-foreground sm:text-xs">
                {description}
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

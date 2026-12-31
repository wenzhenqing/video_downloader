import { ArrowDownToLine, House, Settings } from "lucide-react"

import type { MenuKey } from "@/components/Sidebar"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"

interface MobileTabBarProps {
  active: MenuKey
  onSelect: (key: MenuKey) => void
}

const mainTabs: { key: MenuKey; label: string; icon: typeof House }[] = [
  { key: "more", label: "首页", icon: House },
  { key: "downloads", label: "下载", icon: ArrowDownToLine },
]

/** 移动端悬浮胶囊底部 Tab 导航：首页（更多入口） / 下载 / 设置（桌面端由侧边栏承担，不显示） */
export function MobileTabBar({ active, onSelect }: MobileTabBarProps) {
  return (
    <div className="mobile-tabbar pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-6 pb-[calc(0.625rem+env(safe-area-inset-bottom))] md:hidden">
      <div className="liquid-glass pointer-events-auto w-full max-w-xs overflow-hidden rounded-full p-1 outline-1 outline-border/50">
        <Tabs
          value={active}
          onValueChange={(value) => {
            onSelect(value as MenuKey)
          }}
          className="gap-0"
        >
          <TabsList
            variant="line"
            aria-label="底部导航"
            className="h-14 w-full justify-stretch gap-0 rounded-full p-0 group-data-[orientation=horizontal]/tabs:h-14"
          >
            {mainTabs.map((tab) => {
              const Icon = tab.icon
              return (
                <TabsTrigger
                  key={tab.key}
                  value={tab.key}
                  className="group h-full flex-1 flex-col justify-center gap-1 rounded-full px-2 py-0 text-xs leading-none font-medium text-muted-foreground transition-colors after:hidden data-[state=active]:bg-transparent data-[state=active]:text-primary dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-transparent dark:data-[state=active]:text-primary"
                >
                  <Icon className="size-[22px]" />
                  <span>{tab.label}</span>
                </TabsTrigger>
              )
            })}
            <TabsTrigger
              value="settings"
              className="group h-full flex-1 flex-col justify-center gap-1 rounded-full px-2 py-0 text-xs leading-none font-medium text-muted-foreground transition-colors after:hidden data-[state=active]:bg-transparent data-[state=active]:text-primary dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-transparent dark:data-[state=active]:text-primary"
            >
              <Settings className="size-[22px]" />
              <span>设置</span>
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
    </div>
  )
}

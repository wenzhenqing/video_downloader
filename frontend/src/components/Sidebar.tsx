import {
  ArrowDownToLine,
  Download,
  ExternalLink,
  Heart,
  Link2,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Star,
  UserRound,
} from "lucide-react"

import {
  Sidebar as SidebarRoot,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { TooltipProvider } from "@/components/ui/tooltip"
import { cn, withDouyinUid } from "@/lib/utils"

export type MenuKey =
  | "fetch"
  | "favorites"
  | "downloads"
  | "settings"
  | "likes"
  | "following"
  | "link"
  | "more"

interface SidebarProps {
  active: MenuKey
  onSelect: (key: MenuKey) => void
  user: {
    nickname: string
    avatar: string
    homepage: string
    uid?: string
    unique_id?: string
  } | null
}

const menuItems: { key: MenuKey; label: string; icon: React.ReactNode }[] = [
  { key: "fetch", label: "获取作品", icon: <Download className="size-4" /> },
  { key: "likes", label: "喜欢", icon: <Heart className="size-4" /> },
  { key: "following", label: "关注", icon: <UserRound className="size-4" /> },
  { key: "favorites", label: "收藏", icon: <Star className="size-4" /> },
  { key: "downloads", label: "下载", icon: <ArrowDownToLine className="size-4" /> },
  { key: "settings", label: "设置", icon: <Settings className="size-4" /> },
  { key: "link", label: "链接下载", icon: <Link2 className="size-4" /> },
  { key: "more", label: "更多", icon: <LayoutGrid className="size-4" /> },
]

export function Sidebar({ active, onSelect, user }: SidebarProps) {
  const { state, toggleSidebar, isMobile, setOpenMobile } = useSidebar()
  const collapsed = state === "collapsed"
  const desktopItems = menuItems.filter((item) => item.key !== "more")
  const linkIndex = desktopItems.findIndex((item) => item.key === "link")
  const settingsIndex = desktopItems.findIndex((item) => item.key === "settings")
  if (linkIndex !== -1 && settingsIndex !== -1) {
    ;[desktopItems[linkIndex], desktopItems[settingsIndex]] = [
      desktopItems[settingsIndex],
      desktopItems[linkIndex],
    ]
  }
  const visibleItems = isMobile ? menuItems : desktopItems

  function handleSelect(key: MenuKey) {
    onSelect(key)
    // 移动端抽屉选择后自动收起
    if (isMobile) setOpenMobile(false)
  }

  return (
    <TooltipProvider delay={200}>
      <SidebarRoot collapsible="icon">
        {/* 用户信息 */}
        <SidebarHeader className="border-b border-sidebar-border p-0 md:h-14 md:justify-center md:px-2 md:py-0">
          {user ? (
            <a
              href={user.homepage ? withDouyinUid(user.homepage, user.uid) : "#"}
              target="_blank"
              rel="noreferrer"
              title="打开抖音主页"
              className="group flex min-w-0 items-center gap-3 rounded-none px-4 py-3 outline-none transition-colors active:bg-transparent focus:bg-transparent focus-visible:outline-none md:gap-2.5 md:rounded-lg md:p-1.5 md:hover:bg-sidebar-accent group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0"
            >
              <img
                src={user.avatar}
                alt={user.nickname}
                className="size-12 shrink-0 rounded-full border border-sidebar-border object-cover md:size-10 group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:border-transparent"
              />
              <div className="min-w-0 leading-snug group-data-[collapsible=icon]:hidden">
                <div className="flex items-center gap-1.5 md:gap-1">
                  <span className="truncate text-[17px] font-semibold md:text-[15px]">
                    {user.nickname}
                  </span>
                  <ExternalLink className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                </div>
                <div className="max-w-[160px] truncate text-[13px] text-muted-foreground md:max-w-[130px] md:text-xs">
                  抖音号：{user.unique_id || "—"}
                </div>
              </div>
            </a>
          ) : (
            <div className="h-[72px] md:h-11" />
          )}
        </SidebarHeader>

        {/* 菜单 */}
        <SidebarContent>
          <SidebarGroup className="p-0 md:p-2">
            <SidebarGroupContent>
              <SidebarMenu className="gap-1.5 md:gap-1">
                {visibleItems.map((item) => {
                  const isActive = active === item.key
                  return (
                    <SidebarMenuItem key={item.key}>
                      <SidebarMenuButton
                        isActive={isActive}
                        tooltip={item.label}
                        onClick={() => handleSelect(item.key)}
                        className={cn(
                          "h-12 gap-3 rounded-none px-4 text-[15px] font-medium [&_svg]:size-[18px] md:h-9 md:gap-2.5 md:rounded-lg md:px-2.5 md:text-[13px] md:[&_svg]:size-4",
                          isActive &&
                            "data-active:bg-primary data-active:text-primary-foreground data-active:hover:bg-primary/90 data-active:hover:text-primary-foreground"
                        )}
                      >
                        {item.icon}
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        {/* 折叠 / 关闭按钮：移动端为关闭抽屉，桌面端为收起侧栏 */}
        <SidebarFooter className="border-t border-sidebar-border p-0 pb-[calc(0.5rem+env(safe-area-inset-bottom))] md:p-2 md:pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
          <SidebarMenu>
            {isMobile ? (
              <SidebarMenuItem>
                <SidebarMenuButton
                  onClick={() => setOpenMobile(false)}
                  aria-label="收起菜单"
                  className="h-12 justify-center gap-2 rounded-none text-sm text-muted-foreground [&_svg]:size-[18px] md:h-10 md:text-[13px] md:[&_svg]:size-4"
                >
                  <PanelLeftClose className="size-4" />
                  <span>收起菜单</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ) : (
              <SidebarMenuItem className={cn(collapsed ? "self-center" : "self-end")}>
                <SidebarMenuButton
                  tooltip={collapsed ? "展开菜单" : "收起菜单"}
                  onClick={toggleSidebar}
                  aria-label={collapsed ? "展开菜单" : "收起菜单"}
                  className={cn(
                    "size-8 justify-center rounded-lg p-0 text-muted-foreground",
                    collapsed ? "" : "group-data-[collapsible=icon]:mx-auto"
                  )}
                >
                  {collapsed ? (
                    <PanelLeftOpen className="size-4" />
                  ) : (
                    <PanelLeftClose className="size-4" />
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}
          </SidebarMenu>
        </SidebarFooter>
      </SidebarRoot>
    </TooltipProvider>
  )
}

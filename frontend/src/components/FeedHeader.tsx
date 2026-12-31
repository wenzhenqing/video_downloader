import type { ReactNode, RefObject } from "react"
import { RefreshCw, Search, X } from "lucide-react"

import { FetchAllButton } from "@/components/FetchAllButton"
import { HeaderSlot, HeaderSubSlot } from "@/components/HeaderSlot"
import { Button } from "@/components/ui/button"
import { ClearableInput } from "@/components/ui/clearable-input"
import { cn } from "@/lib/utils"

interface FeedHeaderProps {
  active: boolean
  title: string
  placeholder: string
  keyword: string
  onKeywordChange: (value: string) => void
  searchOpen: boolean
  onToggleSearch: () => void
  searchInputRef: RefObject<HTMLInputElement | null>
  refreshing: boolean
  refreshDisabled: boolean
  onRefresh: () => void
  countText: string
  fetchAll: {
    fetching: boolean
    done: boolean
    resumable: boolean
    progressText: string
    onClick: () => void
    title: string
  }
  /** 桌面端搜索框左侧的额外操作按钮（如「下载选中」） */
  extraDesktopAction?: ReactNode
}

export function FeedHeader({
  active,
  title,
  placeholder,
  keyword,
  onKeywordChange,
  searchOpen,
  onToggleSearch,
  searchInputRef,
  refreshing,
  refreshDisabled,
  onRefresh,
  countText,
  fetchAll,
  extraDesktopAction,
}: FeedHeaderProps) {
  if (!active) return null

  return (
    <>
      <HeaderSlot>
        <div className="relative flex h-11 w-full min-w-0 items-center gap-2 md:h-auto">
          {/* 桌面端：标题 / 刷新 / 进度 / 获取全部 */}
          <div className="hidden min-w-0 flex-1 items-center gap-2 md:flex">
            <h2 className="shrink-0 text-base font-semibold">{title}</h2>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title="刷新"
              aria-label="刷新"
              onClick={onRefresh}
              disabled={refreshDisabled}
              className="shrink-0"
            >
              <RefreshCw className={cn("size-4", refreshing && "animate-spin")} />
            </Button>
            <span className="truncate text-xs text-muted-foreground">{countText}</span>
            <FetchAllButton {...fetchAll} />
          </div>

          {/* 移动端：居中标题，搜索展开时隐藏 */}
          {!searchOpen && (
            <div className="flex min-w-0 flex-1 items-center justify-center pr-[3.25rem] md:hidden">
              <h2 className="truncate text-base font-semibold">{title}</h2>
            </div>
          )}

          {/* 搜索区：移动端绝对铺满整行，桌面端靠右 */}
          <div
            className={cn(
              "absolute inset-y-0 right-0 flex min-w-0 items-center justify-end gap-1 transition-all duration-300 md:static md:inset-auto md:ml-auto md:shrink-0 md:justify-start md:gap-1.5",
              searchOpen && "-left-1 -right-1"
            )}
          >
            {extraDesktopAction}
            <div
              className={cn(
                "flex min-w-0 items-center overflow-hidden transition-all duration-300 ease-out",
                searchOpen ? "flex-1 opacity-100 md:flex-none md:w-64" : "w-0 opacity-0"
              )}
            >
              <ClearableInput
                ref={searchInputRef}
                value={keyword}
                onChange={(e) => onKeywordChange(e.target.value)}
                placeholder={placeholder}
                tabIndex={searchOpen ? 0 : -1}
                wrapperClassName="min-w-0 flex-1"
                className="h-8 min-w-0 flex-1 border-border text-xs selection:bg-accent selection:text-foreground focus:border-border focus:ring-0 focus-visible:border-border focus-visible:ring-0"
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title={searchOpen ? "关闭搜索" : `搜索${title}`}
              aria-label={searchOpen ? "关闭搜索" : `搜索${title}`}
              onClick={onToggleSearch}
              className={cn("shrink-0 md:size-8", searchOpen && "bg-accent text-foreground")}
            >
              {searchOpen ? <X className="size-5 md:size-4" /> : <Search className="size-5 md:size-4" />}
            </Button>
          </div>
        </div>
      </HeaderSlot>

      {/* 移动端导航栏第二行：刷新靠左对齐返回按钮，进度文案居中，获取全部靠右 */}
      <HeaderSubSlot>
        <div className="relative flex min-w-0 items-center justify-between gap-2 px-2 pb-1.5 md:hidden">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            title="刷新"
            aria-label="刷新"
            onClick={onRefresh}
            disabled={refreshDisabled}
            className="size-9 shrink-0"
          >
            <RefreshCw className={cn("size-5", refreshing && "animate-spin")} />
          </Button>
          <span className="pointer-events-none absolute top-1/2 left-1/2 max-w-[56%] -translate-x-1/2 -translate-y-1/2 truncate text-center text-sm text-foreground">
            {countText}
          </span>
          <FetchAllButton {...fetchAll} />
        </div>
      </HeaderSubSlot>
    </>
  )
}

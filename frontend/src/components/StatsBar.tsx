import { useEffect, useRef, useState } from "react"
import { Download, RefreshCw, SquareCheck, Trash2, X } from "lucide-react"

import { FetchAllButton } from "@/components/FetchAllButton"
import { HeaderSearch } from "@/components/HeaderSearch"
import { HeaderSlot, HeaderSubSlot } from "@/components/HeaderSlot"
import { Button } from "@/components/ui/button"
import { cn, withDouyinUid } from "@/lib/utils"

interface StatsBarProps {
  active: boolean
  total: number
  downloaded: number
  selected: number
  authorName?: string
  authorAvatar?: string
  authorHomepage?: string
  authorUid?: string
  fetchingAll: boolean
  refreshing?: boolean
  showFetchAll: boolean
  fetchAllPaused?: boolean
  singleMode: boolean
  onFetchAll: () => void
  onRefresh: () => void
  onDownload: () => void
  onSelectAll: () => void
  onDeselectAll: () => void
  onClear: () => void
  selectedCount: number
  keyword: string
  onKeywordChange: (value: string) => void
}

export function StatsBar({
  active,
  total,
  downloaded,
  selected,
  authorName,
  authorAvatar,
  authorHomepage,
  authorUid,
  fetchingAll,
  refreshing = false,
  showFetchAll,
  fetchAllPaused = false,
  singleMode,
  onFetchAll,
  onRefresh,
  onDownload,
  onSelectAll,
  onDeselectAll,
  onClear,
  selectedCount,
  keyword,
  onKeywordChange,
}: StatsBarProps) {
  const [avatarFailed, setAvatarFailed] = useState(false)
  const authorHref = authorHomepage ? withDouyinUid(authorHomepage, authorUid) : ""
  const [searchOpen, setSearchOpen] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setAvatarFailed(false)
  }, [authorAvatar])

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus()
  }, [searchOpen])

  // 没有作品时搜索按钮隐藏，同时收起搜索并清空关键词
  useEffect(() => {
    if (total === 0 && searchOpen) {
      setSearchOpen(false)
      onKeywordChange("")
    }
  }, [total, searchOpen, onKeywordChange])

  function toggleSearch() {
    if (searchOpen) {
      onKeywordChange("")
      setSearchOpen(false)
    } else {
      setSearchOpen(true)
    }
  }

  if (!active) return null

  return (
    <>
      <HeaderSlot>
        <div className="relative flex h-11 w-full min-w-0 items-center gap-2 md:h-auto">
        {!searchOpen && (
          <div className="flex min-w-0 flex-1 items-center justify-center pr-[3.25rem] md:hidden">
            <h2 className="truncate text-base font-semibold">获取作品</h2>
          </div>
        )}
        <div className="hidden min-w-0 flex-1 items-center justify-between gap-2 md:flex">
          <div className="flex min-w-0 items-center gap-1.5">
            <h2 className="shrink-0 text-sm font-semibold">获取作品</h2>
            {total > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title={refreshing ? "正在检查新增作品..." : "只检查是否有新增作品"}
                aria-label="刷新"
                onClick={onRefresh}
                disabled={refreshing || fetchingAll}
                className="size-8 shrink-0"
              >
                <RefreshCw className={cn("size-3.5", (refreshing || fetchingAll) && "animate-spin")} />
              </Button>
            )}
            {total > 0 && (
              <span className="flex min-w-0 items-center gap-1.5 truncate text-[11px] text-muted-foreground">
                {authorName && (
                  <a
                    href={authorHref}
                    target={authorHref ? "_blank" : undefined}
                    rel={authorHref ? "noreferrer" : undefined}
                    title={authorHref ? "点击跳转该用户的抖音主页" : undefined}
                    className={`flex w-[92px] shrink-0 items-center gap-1 sm:w-[118px] ${authorHref ? "cursor-pointer transition-colors hover:text-primary" : ""}`}
                  >
                    {authorAvatar && !avatarFailed ? (
                      <img
                        src={authorAvatar}
                        alt={authorName}
                        onError={() => setAvatarFailed(true)}
                        className="size-4 shrink-0 rounded-full border border-border object-cover"
                      />
                    ) : (
                      <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-[#ff6b8a] text-[8px] font-semibold text-white">
                        {authorName.slice(0, 1)}
                      </span>
                    )}
                    <span
                      className="min-w-0 flex-1 truncate font-medium text-foreground"
                      title={authorName}
                    >
                      {authorName}
                    </span>
                  </a>
                )}
                <span className="shrink-0 whitespace-nowrap">
                  共 <strong className="font-semibold text-foreground">{total}</strong>
                  <span className="hidden sm:inline"> 个作品</span> · 已下载{" "}
                  <strong className="font-semibold text-foreground">{downloaded}</strong> · 已选中{" "}
                  <strong className="font-semibold text-foreground">{selected}</strong>
                </span>
              </span>
            )}
            {showFetchAll && !singleMode && (
              <FetchAllButton
                fetching={fetchingAll}
                resumable={fetchAllPaused}
                onClick={onFetchAll}
                title={
                  fetchingAll
                    ? "点击停止获取全部"
                    : fetchAllPaused
                      ? "从上次中断处继续获取，已获取的作品会保留"
                      : "一键获取该用户的全部作品"
                }
              />
            )}
            {total > 0 && (
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={onSelectAll}
                  className="h-8 gap-1 rounded-md px-2.5 text-xs"
                >
                  <SquareCheck className="size-3.5" />
                  全选
                </Button>
                {selectedCount > 0 && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={onDeselectAll}
                    className="h-8 gap-1 rounded-md px-2.5 text-xs"
                  >
                    <X className="size-3.5" />
                    取消选择
                  </Button>
                )}
              </div>
            )}
            {total > 0 && (
              <Button
                size="sm"
                variant="secondary"
                onClick={onClear}
                disabled={fetchingAll}
                className="h-8 shrink-0 gap-1 rounded-md px-2.5 text-xs hover:text-destructive"
                title="恢复默认状态，可重新输入链接获取作品（不清除缓存）"
              >
                <Trash2 className="size-3.5" />
                清除
              </Button>
            )}
          </div>
          {selectedCount > 0 && (
            <Button
              size="sm"
              variant="success"
              onClick={onDownload}
              className="hidden h-8 shrink-0 gap-1 rounded-md px-2.5 text-xs md:inline-flex"
            >
              <Download className="size-3.5" />
              下载选中 ({selectedCount})
            </Button>
          )}
        </div>
        {total > 0 && (
          <HeaderSearch
            open={searchOpen}
            onToggle={toggleSearch}
            value={keyword}
            onChange={onKeywordChange}
            placeholder="搜索作品标题 / 作者 / 日期"
            inputRef={searchInputRef}
          />
        )}
        </div>
      </HeaderSlot>

      {/* 移动端导航栏第二行：刷新 / 统计 / 获取全部，与列表页保持一致；无数据时默认不显示 */}
      {total > 0 && (
        <HeaderSubSlot>
          <div className="px-2 pb-2 md:hidden">
          <div className="relative flex min-w-0 items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title={refreshing ? "正在检查新增作品..." : "只检查是否有新增作品"}
              aria-label="刷新"
              onClick={onRefresh}
              disabled={total === 0 || fetchingAll || refreshing}
              className="size-9 shrink-0"
            >
              <RefreshCw className={cn("size-5", (refreshing || fetchingAll) && "animate-spin")} />
            </Button>
            <span className="pointer-events-none absolute top-1/2 left-1/2 max-w-[56%] -translate-x-1/2 -translate-y-1/2 truncate text-center text-sm text-foreground">
              {total > 0 ? `共 ${total} 个 · 已下载 ${downloaded} · 已选中 ${selected}` : ""}
            </span>
            {showFetchAll && !singleMode ? (
              <FetchAllButton
                fetching={fetchingAll}
                resumable={fetchAllPaused}
                onClick={onFetchAll}
                title={
                  fetchingAll
                    ? "点击停止获取全部"
                    : fetchAllPaused
                      ? "从上次中断处继续获取，已获取的作品会保留"
                      : "一键获取该用户的全部作品"
                }
              />
            ) : (
              <span className="size-9 shrink-0" />
            )}
          </div>
          {total > 0 && (
            <div className="mt-1.5 flex min-w-0 items-center gap-1.5">
              {authorName && (
                <a
                  href={authorHref}
                  target={authorHref ? "_blank" : undefined}
                  rel={authorHref ? "noreferrer" : undefined}
                  title={authorHref ? "点击跳转该用户的抖音主页" : authorName}
                  className={`flex min-w-0 flex-1 items-center gap-1.5 text-xs ${authorHref ? "cursor-pointer transition-colors hover:text-primary" : ""}`}
                >
                  {authorAvatar && !avatarFailed ? (
                    <img
                      src={authorAvatar}
                      alt={authorName}
                      onError={() => setAvatarFailed(true)}
                      className="size-4 shrink-0 rounded-full border border-border object-cover"
                    />
                  ) : (
                    <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-[#ff6b8a] text-[8px] font-semibold text-white">
                      {authorName.slice(0, 1)}
                    </span>
                  )}
                  <span className="truncate font-medium">{authorName}</span>
                </a>
              )}
              <div className={cn("flex shrink-0 items-center gap-1.5", !authorName && "ml-auto")}>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={onSelectAll}
                  className="h-8 gap-1 rounded-md px-2 text-xs"
                >
                  <SquareCheck className="size-3.5" />
                  全选
                </Button>
                {selectedCount > 0 && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={onDeselectAll}
                    className="h-8 gap-1 rounded-md px-2 text-xs"
                  >
                    <X className="size-3.5" />
                    取消选择
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={onClear}
                  disabled={fetchingAll}
                  className="h-8 shrink-0 gap-1 rounded-md px-2 text-xs hover:text-destructive"
                  title="恢复默认状态，可重新输入链接获取作品（不清除缓存）"
                >
                  <Trash2 className="size-3.5" />
                  清除
                </Button>
              </div>
            </div>
          )}
          </div>
        </HeaderSubSlot>
      )}

      {/* 移动端：选中后在底部悬浮展示下载按钮，无需横向滑动顶栏 */}
      {selectedCount > 0 && (
        <div className="pointer-events-none fixed inset-0 z-30 md:hidden">
          <div className="absolute inset-x-0 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] flex justify-center px-4">
            <Button
              size="lg"
              variant="success"
              onClick={onDownload}
              className="pointer-events-auto h-11 w-full max-w-xs gap-1.5 rounded-full text-sm"
            >
              <Download className="size-4" />
              下载选中 ({selectedCount})
            </Button>
          </div>
        </div>
      )}
    </>
  )
}

import { useEffect, useState } from "react"
import { CheckCheck, Download, RefreshCw, SquareCheck, Trash2, X } from "lucide-react"

import { FetchAllButton } from "@/components/FetchAllButton"
import { HeaderSlot } from "@/components/HeaderSlot"
import { Button } from "@/components/ui/button"

interface StatsBarProps {
  active: boolean
  total: number
  downloaded: number
  selected: number
  authorName?: string
  authorAvatar?: string
  authorHomepage?: string
  fetchingAll: boolean
  showFetchAll: boolean
  fetchAllPaused?: boolean
  singleMode: boolean
  onFetchAll: () => void
  onRefresh: () => void
  onDownload: () => void
  onSelectAll: () => void
  onSelectUndownloaded: () => void
  onDeselectAll: () => void
  onClear: () => void
  selectedCount: number
}

export function StatsBar({
  active,
  total,
  downloaded,
  selected,
  authorName,
  authorAvatar,
  authorHomepage,
  fetchingAll,
  showFetchAll,
  fetchAllPaused = false,
  singleMode,
  onFetchAll,
  onRefresh,
  onDownload,
  onSelectAll,
  onSelectUndownloaded,
  onDeselectAll,
  onClear,
  selectedCount,
}: StatsBarProps) {
  const [avatarFailed, setAvatarFailed] = useState(false)

  useEffect(() => {
    setAvatarFailed(false)
  }, [authorAvatar])

  if (!active) return null

  return (
    <>
      <HeaderSlot>
        <div className="flex w-max min-w-full items-center justify-between gap-2 md:w-full">
          <div className="flex min-w-0 items-center gap-1.5">
            <h2 className="shrink-0 text-sm font-semibold">获取作品</h2>
            {total > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title="刷新"
                aria-label="刷新"
                onClick={onRefresh}
                className="size-8 shrink-0 sm:size-7"
              >
                <RefreshCw className="size-3.5" />
              </Button>
            )}
            {total > 0 && (
              <span className="flex min-w-0 items-center gap-1.5 truncate text-[11px] text-muted-foreground">
                {authorName && (
                  <a
                    href={authorHomepage}
                    target={authorHomepage ? "_blank" : undefined}
                    rel={authorHomepage ? "noreferrer" : undefined}
                    title={authorHomepage ? "点击跳转该用户的抖音主页" : undefined}
                    className={`flex w-[92px] shrink-0 items-center gap-1 sm:w-[118px] ${authorHomepage ? "cursor-pointer transition-colors hover:text-primary" : ""}`}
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
                  className="h-8 gap-1 rounded-md px-2 text-xs sm:h-7"
                >
                  <SquareCheck className="size-3.5" />
                  全选
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={onSelectUndownloaded}
                  className="h-8 gap-1 rounded-md px-2 text-xs sm:h-7"
                >
                  <CheckCheck className="size-3.5" />
                  未下载
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={onDeselectAll}
                  className="h-8 gap-1 rounded-md px-2 text-xs sm:h-7"
                >
                  <X className="size-3.5" />
                  取消选择
                </Button>
              </div>
            )}
            {total > 0 && (
              <Button
                size="sm"
                variant="secondary"
                onClick={onClear}
                disabled={fetchingAll}
                className="h-8 shrink-0 gap-1 rounded-md px-2 text-xs hover:text-destructive sm:h-7"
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
              className="hidden h-7 shrink-0 gap-1 rounded-md px-2 text-xs md:inline-flex"
            >
              <Download className="size-3.5" />
              下载选中 ({selectedCount})
            </Button>
          )}
        </div>
      </HeaderSlot>

      {/* 移动端：选中后在底部悬浮展示下载按钮，无需横向滑动顶栏 */}
      {selectedCount > 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:hidden">
          <Button
            size="lg"
            variant="success"
            onClick={onDownload}
            className="pointer-events-auto h-11 w-full max-w-xs gap-1.5 rounded-full text-sm shadow-lg shadow-black/30"
          >
            <Download className="size-4" />
            下载选中 ({selectedCount})
          </Button>
        </div>
      )}
    </>
  )
}

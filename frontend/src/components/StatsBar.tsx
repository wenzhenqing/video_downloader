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
    <HeaderSlot>
      <div className="flex w-full min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="shrink-0 text-base font-semibold">获取作品</h2>
          {total > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title="刷新"
              aria-label="刷新"
              onClick={onRefresh}
              className="shrink-0"
            >
              <RefreshCw className="size-4" />
            </Button>
          )}
          {total > 0 && (
            <span className="flex min-w-0 items-center gap-2 truncate text-xs text-muted-foreground">
              {authorName && (
                <a
                  href={authorHomepage}
                  target={authorHomepage ? "_blank" : undefined}
                  rel={authorHomepage ? "noreferrer" : undefined}
                  title={authorHomepage ? "点击跳转该用户的抖音主页" : undefined}
                  className={`flex w-[132px] shrink-0 items-center gap-1.5 ${authorHomepage ? "cursor-pointer transition-colors hover:text-primary" : ""}`}
                >
                  {authorAvatar && !avatarFailed ? (
                    <img
                      src={authorAvatar}
                      alt={authorName}
                      onError={() => setAvatarFailed(true)}
                      className="size-5 shrink-0 rounded-full border border-border object-cover"
                    />
                  ) : (
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-[#ff6b8a] text-[9px] font-semibold text-white">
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
              <span className="shrink-0">
                共 <strong className="font-semibold text-foreground">{total}</strong> 个作品 · 已下载{" "}
                <strong className="font-semibold text-foreground">{downloaded}</strong> · 已选中{" "}
                <strong className="font-semibold text-foreground">{selected}</strong>
              </span>
            </span>
          )}
          {showFetchAll && !singleMode && (
            <FetchAllButton
              fetching={fetchingAll}
              onClick={onFetchAll}
              title="一键获取该用户的全部作品"
            />
          )}
          {total > 0 && (
            <div className="flex shrink-0 items-center gap-1.5">
              <Button size="sm" variant="secondary" onClick={onSelectAll} className="h-8">
                <SquareCheck className="size-4" />
                全选
              </Button>
              <Button size="sm" variant="secondary" onClick={onSelectUndownloaded} className="h-8">
                <CheckCheck className="size-4" />
                未下载
              </Button>
              <Button size="sm" variant="secondary" onClick={onDeselectAll} className="h-8">
                <X className="size-4" />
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
              className="h-8 shrink-0 hover:text-destructive"
              title="恢复默认状态，可重新输入链接获取作品（不清除缓存）"
            >
              <Trash2 className="size-4" />
              清除
            </Button>
          )}
        </div>
        {selectedCount > 0 && (
          <Button size="sm" variant="success" onClick={onDownload} className="shrink-0">
            <Download className="size-4" />
            下载选中 ({selectedCount})
          </Button>
        )}
      </div>
    </HeaderSlot>
  )
}

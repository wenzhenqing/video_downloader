import { Check, ListPlus, Play, X } from "lucide-react"

import { Button } from "@/components/ui/button"

interface FetchAllButtonProps {
  fetching: boolean
  done?: boolean
  /** 已中断且还有未获取的分页：显示「继续获取」并保留已加载数据 */
  resumable?: boolean
  progressText?: string
  onClick: () => void
  disabled?: boolean
  title?: string
}

export function FetchAllButton({
  fetching,
  done = false,
  resumable = false,
  progressText,
  onClick,
  disabled = false,
  title,
}: FetchAllButtonProps) {
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      onClick={onClick}
      disabled={disabled || (done && !fetching)}
      title={title}
      aria-label={
        fetching
          ? progressText
            ? `取消 ${progressText}`
            : "取消获取"
          : done
            ? "已全部获取"
            : resumable
              ? "继续获取"
              : "获取全部"
      }
      className="size-9 shrink-0 rounded-md p-0 text-sm md:h-8 md:w-auto md:gap-1 md:bg-secondary md:px-2.5 md:text-xs md:text-secondary-foreground md:shadow-xs md:hover:bg-secondary/80"
    >
      {fetching ? (
        <X className="size-5 md:size-3.5" />
      ) : done ? (
        <Check className="size-5 md:size-3.5" />
      ) : resumable ? (
        <Play className="size-5 md:size-3.5" />
      ) : (
        <ListPlus className="size-5 md:size-3.5" />
      )}
      <span className="hidden md:inline">
        {fetching
          ? progressText
            ? `取消 ${progressText}`
            : "取消获取"
          : done
            ? "已全部获取"
            : resumable
              ? "继续获取"
              : "获取全部"}
      </span>
    </Button>
  )
}

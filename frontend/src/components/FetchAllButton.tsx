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
      variant="secondary"
      onClick={onClick}
      disabled={disabled || (done && !fetching)}
      title={title}
      className="h-8 shrink-0 gap-1 rounded-md px-2.5 text-xs sm:h-7 sm:px-2"
    >
      {fetching ? (
        <X className="size-3.5" />
      ) : done ? (
        <Check className="size-3.5" />
      ) : resumable ? (
        <Play className="size-3.5" />
      ) : (
        <ListPlus className="size-3.5" />
      )}
      {fetching
        ? progressText
          ? `取消 ${progressText}`
          : "取消获取"
        : done
          ? "已全部获取"
          : resumable
            ? "继续获取"
            : "获取全部"}
    </Button>
  )
}

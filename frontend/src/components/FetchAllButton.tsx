import { Check, ListPlus, X } from "lucide-react"

import { Button } from "@/components/ui/button"

interface FetchAllButtonProps {
  fetching: boolean
  done?: boolean
  progressText?: string
  onClick: () => void
  disabled?: boolean
  title?: string
}

export function FetchAllButton({
  fetching,
  done = false,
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
      className="h-9 shrink-0"
    >
      {fetching ? (
        <X className="size-4" />
      ) : done ? (
        <Check className="size-4" />
      ) : (
        <ListPlus className="size-4" />
      )}
      {fetching
        ? progressText
          ? `取消 ${progressText}`
          : "取消获取"
        : done
          ? "已全部获取"
          : "获取全部"}
    </Button>
  )
}

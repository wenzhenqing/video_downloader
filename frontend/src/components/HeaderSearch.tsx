import type { RefObject } from "react"
import { Search, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { ClearableInput } from "@/components/ui/clearable-input"
import { cn } from "@/lib/utils"

interface HeaderSearchProps {
  open: boolean
  onToggle: () => void
  value: string
  onChange: (value: string) => void
  placeholder: string
  inputRef: RefObject<HTMLInputElement | null>
  className?: string
}

/** 导航栏内置搜索：移动端绝对铺满标题行，桌面端靠右展开 */
export function HeaderSearch({
  open,
  onToggle,
  value,
  onChange,
  placeholder,
  inputRef,
  className,
}: HeaderSearchProps) {
  return (
    <div
      className={cn(
        "absolute inset-y-0 right-0 flex min-w-0 items-center justify-end gap-1 transition-all duration-300 md:static md:inset-auto md:ml-auto md:shrink-0 md:justify-start md:gap-1.5",
        open && "-left-1 -right-1",
        className
      )}
    >
      <div
        className={cn(
          "flex min-w-0 items-center overflow-hidden transition-all duration-300 ease-out",
          open ? "flex-1 opacity-100 md:flex-none md:w-56" : "w-0 opacity-0"
        )}
      >
        <ClearableInput
          ref={inputRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          tabIndex={open ? 0 : -1}
          wrapperClassName="min-w-0 flex-1"
          className="h-8 min-w-0 flex-1 border-border text-xs selection:bg-accent selection:text-foreground focus:border-border focus:ring-0 focus-visible:border-border focus-visible:ring-0"
        />
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        title={open ? "关闭搜索" : "搜索"}
        aria-label={open ? "关闭搜索" : "搜索"}
        onClick={onToggle}
        className={cn("shrink-0 md:size-8", open && "bg-accent text-foreground")}
      >
        {open ? <X className="size-5 md:size-4" /> : <Search className="size-5 md:size-4" />}
      </Button>
    </div>
  )
}

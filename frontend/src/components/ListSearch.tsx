import { Search } from "lucide-react"

import { ClearableInput } from "@/components/ui/clearable-input"
import { cn } from "@/lib/utils"

interface ListSearchProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  /** 右侧结果统计，例如「匹配 12 / 100 个」 */
  countText?: string
  className?: string
}

/** 列表本地搜索栏：只过滤前端已加载的数据，不发起网络请求 */
export function ListSearch({
  value,
  onChange,
  placeholder = "搜索",
  countText,
  className,
}: ListSearchProps) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 z-10 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <ClearableInput
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          wrapperClassName="w-full"
          className="h-9 w-full pl-8 text-[11px] sm:h-8"
          spellCheck={false}
        />
      </div>
      {countText && (
        <span className="shrink-0 whitespace-nowrap text-[11px] text-muted-foreground">
          {countText}
        </span>
      )}
    </div>
  )
}

interface SearchEmptyProps {
  keyword: string
  label?: string
  className?: string
}

/** 本地搜索无匹配结果时的空态 */
export function SearchEmpty({ keyword, label = "内容", className }: SearchEmptyProps) {
  return (
    <div className={cn("flex flex-col items-center px-3 py-14 text-center sm:px-5", className)}>
      <Search className="mb-3 size-8 opacity-30" />
      <p className="text-sm text-muted-foreground">未找到匹配「{keyword.trim()}」的{label}</p>
    </div>
  )
}

import { useEffect, useState } from "react"
import { Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import { ClearableInput } from "@/components/ui/clearable-input"

interface ToolbarProps {
  url: string
  onUrlChange: (v: string) => void
  onFetch: () => void
}

export function Toolbar({ url, onUrlChange, onFetch }: ToolbarProps) {
  const [value, setValue] = useState(url)

  useEffect(() => {
    setValue(url)
  }, [url])

  return (
    <div className="flex w-full max-w-[560px] flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-center">
      <ClearableInput
        value={value}
        onChange={(e) => {
          setValue(e.target.value)
          onUrlChange(e.target.value)
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") onFetch()
        }}
        placeholder="粘贴抖音博主主页链接或视频链接"
        wrapperClassName="w-full sm:w-[400px]"
        className="h-10 w-full text-[13px]"
      />
      <Button size="sm" onClick={onFetch} className="h-10 w-full px-4 sm:w-auto">
        <Search className="size-4" />
        获取作品
      </Button>
    </div>
  )
}

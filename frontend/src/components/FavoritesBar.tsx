import { useRef, useState } from "react"
import { motion } from "motion/react"
import { Search, Star, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { ClearableInput } from "@/components/ui/clearable-input"
import { matchesKeyword } from "@/lib/search"
import type { Favorite } from "@/lib/types"

interface FavoritesBarProps {
  favorites: Favorite[]
  onSelect: (index: number) => void
  onRemove: (index: number) => void
}

function truncate(name: string, max: number) {
  if (!name) return "博"
  return name.length > max ? name.slice(0, max - 1) + "…" : name
}

export function FavoritesBar({ favorites, onSelect, onRemove }: FavoritesBarProps) {
  const [keyword, setKeyword] = useState("")
  const [searchOpen, setSearchOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const keywordText = keyword.trim()
  const indexed = favorites.map((fav, index) => ({ fav, index }))
  const filtered = keywordText
    ? indexed.filter(({ fav }) => matchesKeyword(keywordText, [fav.name, fav.url]))
    : indexed

  if (favorites.length === 0) return null

  function toggleSearch() {
    if (searchOpen) {
      setKeyword("")
      setSearchOpen(false)
    } else {
      setSearchOpen(true)
      window.setTimeout(() => inputRef.current?.focus(), 0)
    }
  }

  return (
    <div className="mb-2 flex items-center gap-2 px-3 sm:px-5">
      {searchOpen ? (
        <ClearableInput
          ref={inputRef}
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="搜索收藏博主"
          wrapperClassName="w-32 shrink-0 sm:w-40"
          className="h-8 text-xs"
        />
      ) : (
        <span className="flex items-center gap-1 text-[11px] whitespace-nowrap text-muted-foreground">
          <Star className="size-3.5 text-warning" />
          收藏:
        </span>
      )}
      <div className="no-scrollbar flex flex-1 items-center gap-1.5 overflow-x-auto py-1">
        {filtered.length === 0 ? (
          <span className="py-2 text-[11px] text-muted-foreground">
            未找到匹配「{keywordText}」的收藏博主
          </span>
        ) : (
          filtered.map(({ fav, index }) => (
            <motion.div
              key={fav.url + index}
              whileHover={{ y: -2 }}
              className="group relative flex shrink-0 cursor-pointer flex-col items-center gap-0.5"
              onClick={() => onSelect(index)}
              title={fav.url}
            >
              <div className="flex h-9 w-12 items-center justify-center rounded-md bg-gradient-to-br from-primary to-[#ff6b8a] text-[11px] font-semibold text-white sm:h-8 sm:w-11 sm:text-[10px]">
                {truncate(fav.name, 3)}
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={(e) => {
                    e.stopPropagation()
                    onRemove(index)
                  }}
                  aria-label={`移除收藏 ${fav.name}`}
                  className="absolute -top-1 -right-1 size-4 rounded-full bg-neutral-700 p-0 text-neutral-300 after:absolute after:-inset-2 after:content-[''] hover:bg-destructive hover:text-white md:size-3.5 md:opacity-0 md:group-hover:opacity-100"
                >
                  <X className="size-2.5" />
                </Button>
              </div>
              <div className="max-w-[56px] truncate text-center text-[10px] text-muted-foreground sm:max-w-[50px] sm:text-[9px]">
                {fav.name}
              </div>
            </motion.div>
          ))
        )}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        title={searchOpen ? "关闭搜索" : "搜索收藏博主"}
        aria-label={searchOpen ? "关闭搜索" : "搜索收藏博主"}
        onClick={toggleSearch}
        className="shrink-0 text-muted-foreground"
      >
        {searchOpen ? <X className="size-4" /> : <Search className="size-4" />}
      </Button>
    </div>
  )
}

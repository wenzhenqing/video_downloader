import { motion } from "motion/react"
import { Star, X } from "lucide-react"

import { Button } from "@/components/ui/button"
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
  if (favorites.length === 0) return null

  return (
    <div className="mb-2 flex items-center gap-2 px-5">
      <span className="flex items-center gap-1 text-[11px] whitespace-nowrap text-muted-foreground">
        <Star className="size-3.5 text-warning" />
        收藏:
      </span>
      <div className="no-scrollbar flex flex-1 gap-1.5 overflow-x-auto py-1">
        {favorites.map((fav, i) => (
          <motion.div
            key={fav.url + i}
            whileHover={{ y: -2 }}
            className="group relative flex shrink-0 cursor-pointer flex-col items-center gap-0.5"
            onClick={() => onSelect(i)}
            title={fav.url}
          >
            <div className="flex h-8 w-11 items-center justify-center rounded-md bg-gradient-to-br from-primary to-[#ff6b8a] text-[10px] font-semibold text-white">
              {truncate(fav.name, 3)}
              <Button
                variant="ghost"
                size="icon"
                onClick={(e) => {
                  e.stopPropagation()
                  onRemove(i)
                }}
                className="absolute -top-1 -right-1 size-3.5 rounded-full bg-neutral-700 p-0 text-neutral-300 opacity-0 hover:bg-destructive hover:text-white group-hover:opacity-100"
              >
                <X className="size-2.5" />
              </Button>
            </div>
            <div className="max-w-[50px] truncate text-center text-[9px] text-muted-foreground">
              {fav.name}
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  )
}

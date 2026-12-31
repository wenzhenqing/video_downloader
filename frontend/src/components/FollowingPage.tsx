import { useCallback, useEffect, useRef, useState } from "react"
import { motion } from "motion/react"
import { ExternalLink, ListVideo, Loader2, RefreshCw, Search, UserRound, X } from "lucide-react"

import { FetchAllButton } from "@/components/FetchAllButton"
import { HeaderSlot } from "@/components/HeaderSlot"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { api } from "@/lib/api"
import type { FollowingUser } from "@/lib/types"
import { cn } from "@/lib/utils"

interface FollowingPageProps {
  active: boolean
  onToast: (msg: string, type?: "success" | "error") => void
  onOpenWorks: (user: FollowingUser) => void
}

export function FollowingPage({ active, onToast, onOpenWorks }: FollowingPageProps) {
  const [users, setUsers] = useState<FollowingUser[]>([])
  const [loading, setLoading] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [total, setTotal] = useState(0)
  const [searchOpen, setSearchOpen] = useState(false)
  const [keyword, setKeyword] = useState("")
  const searchInputRef = useRef<HTMLInputElement>(null)
  const [fetchingAll, setFetchingAll] = useState(false)
  const [allProgress, setAllProgress] = useState({ loaded: 0, total: 0 })
  const [allDone, setAllDone] = useState(false)
  // 中途取消/失败后保留进度，按钮显示「继续获取」并从断点续拉
  const [allPaused, setAllPaused] = useState(false)
  const loaded = useRef(false)
  const loadingRef = useRef(false)
  const maxTimeRef = useRef(0)
  const seenRef = useRef<Set<string>>(new Set())
  const fetchingAllRef = useRef(false)
  const cancelAllRef = useRef(false)

  const load = useCallback(
    async (reset: boolean) => {
      if (loadingRef.current || fetchingAllRef.current) return
      loadingRef.current = true
      setLoading(true)
      try {
        const cursor = reset ? 0 : maxTimeRef.current
        const data = await api.getFollowingList(cursor, 20)
        if (data.success && data.users) {
          if (reset) {
            seenRef.current.clear()
            setAllPaused(false)
            setAllDone(false)
          }
          const fresh = data.users.filter((u, i) => {
            const key = u.sec_uid || `${u.nickname}#${i}`
            if (seenRef.current.has(key)) return false
            seenRef.current.add(key)
            return true
          })
          setUsers((prev) => (reset ? fresh : [...prev, ...fresh]))
          if (data.total) setTotal(data.total)
          const nextMaxTime = data.max_time || 0
          const more =
            (data.has_more || false) &&
            nextMaxTime > 0 &&
            nextMaxTime !== cursor &&
            (reset || fresh.length > 0)
          maxTimeRef.current = nextMaxTime
          setHasMore(more)
        } else {
          onToast(data.message || "获取关注列表失败", "error")
          setHasMore(false)
        }
      } catch {
        onToast("网络请求失败", "error")
        setHasMore(false)
      } finally {
        loadingRef.current = false
        setLoading(false)
      }
    },
    [onToast]
  )

  useEffect(() => {
    if (!loaded.current) {
      loaded.current = true
      load(true)
    }
  }, [load])

  // 滚动到底部自动加载更多（仅在页面可见时生效）
  useEffect(() => {
    if (!active || !hasMore) return
    const onScroll = () => {
      const scrollTop = window.scrollY || document.documentElement.scrollTop
      const windowHeight = window.innerHeight
      const docHeight = document.documentElement.scrollHeight
      if (scrollTop + windowHeight >= docHeight - 800) {
        load(false)
      }
    }
    window.addEventListener("scroll", onScroll)
    return () => window.removeEventListener("scroll", onScroll)
  }, [active, hasMore, load])

  // 首屏内容不足一屏时自动继续加载，避免无法滚动触发下一页
  useEffect(() => {
    if (!active || !hasMore || loading) return
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 800) {
      load(false)
    }
  }, [active, hasMore, loading, users.length, load])

  function openHomepage(user: FollowingUser) {
    const url =
      user.homepage ||
      (user.sec_uid ? `https://www.douyin.com/user/${user.sec_uid}` : "")
    if (!url) {
      onToast("该用户没有主页链接", "error")
      return
    }
    window.open(url, "_blank", "noopener,noreferrer")
  }

  const q = keyword.trim().toLowerCase()
  const filteredUsers = q
    ? users.filter(
        (user) =>
          user.nickname.toLowerCase().includes(q) ||
          (user.unique_id || "").toLowerCase().includes(q)
      )
    : users

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus()
  }, [searchOpen])

  function toggleSearch() {
    if (searchOpen) {
      setKeyword("")
      setSearchOpen(false)
    } else {
      setSearchOpen(true)
    }
  }

  async function fetchAll() {
    if (fetchingAllRef.current) {
      cancelAllRef.current = true
      return
    }
    // 上次中断过，或页面已有数据：保留已加载数据，从当前进度继续往下获取
    const resuming = !allDone && (allPaused || users.length > 0)
    fetchingAllRef.current = true
    cancelAllRef.current = false
    setFetchingAll(true)
    setAllDone(false)
    setAllPaused(false)
    setLoading(true)
    if (!resuming) {
      setUsers([])
      seenRef.current = new Set()
      maxTimeRef.current = 0
      setAllProgress({ loaded: 0, total })
    } else {
      // 确保已有用户都在去重集合里，避免继续获取时重复追加
      users.forEach((u, i) => seenRef.current.add(u.sec_uid || `${u.nickname}#${i}`))
      setAllProgress({ loaded: seenRef.current.size, total: total || 0 })
    }

    let cursor = resuming ? maxTimeRef.current : 0
    let more = true
    let guard = 0
    let finalTotal = 0
    let firstBatch = !resuming
    let failed = false
    const seenSet = seenRef.current

    try {
      while (more && !cancelAllRef.current && guard < 1000) {
        guard++
        const data = await api.getFollowingList(cursor, 50)
        if (!data.success || !data.users) {
          failed = true
          onToast(data.message || "获取关注列表失败", "error")
          break
        }
        const fresh = data.users.filter((u) => {
          const key = u.sec_uid || `${u.nickname}#${seenSet.size}`
          if (seenSet.has(key)) return false
          seenSet.add(key)
          return true
        })
        if (fresh.length > 0) {
          setUsers((prev) => (firstBatch ? fresh : [...prev, ...fresh]))
          firstBatch = false
        }
        if (data.total) finalTotal = data.total
        setAllProgress({ loaded: seenSet.size, total: finalTotal || total })
        const nextCursor = data.max_time || 0
        more = !!data.has_more && fresh.length > 0 && nextCursor > 0 && nextCursor !== cursor
        cursor = nextCursor
        maxTimeRef.current = cursor
        setHasMore(more)
      }
      if (cancelAllRef.current) {
        // 取消后保留已获取的数据与游标，下次点击可继续获取
        setAllPaused(true)
        onToast(`已停止获取，当前共 ${seenSet.size} 人`)
      } else if (failed) {
        setAllPaused(true)
      } else {
        setAllPaused(false)
        setAllDone(true)
        onToast(`已获取全部 ${seenSet.size} 位关注用户`, "success")
      }
    } catch {
      setAllPaused(true)
      onToast("网络请求失败", "error")
    } finally {
      fetchingAllRef.current = false
      cancelAllRef.current = false
      setFetchingAll(false)
      setLoading(false)
    }
  }

  if (users.length === 0 && !loading) {
    return (
      <div className="flex flex-col items-center px-3 py-16 text-center sm:px-5">
        <div className="mb-3 opacity-30">
          <UserRound className="size-12" />
        </div>
        <h2 className="mb-2 text-base font-medium text-muted-foreground sm:text-lg">暂无关注</h2>
        <p className="text-xs text-muted-foreground/70 sm:text-sm">你关注的博主会显示在这里</p>
      </div>
    )
  }

  return (
    <div>
      {active && (
        <HeaderSlot>
          <div className="flex w-full min-w-0 items-center justify-between gap-2">
            <div
              className={cn(
                "flex min-w-0 items-center gap-1.5 sm:gap-2",
                searchOpen && "max-sm:hidden"
              )}
            >
              <h2 className="shrink-0 text-base font-semibold">关注</h2>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title="刷新"
                aria-label="刷新"
                onClick={() => load(true)}
                disabled={loading || fetchingAll}
                className="shrink-0"
              >
                <RefreshCw className={cn("size-4", loading && !fetchingAll && "animate-spin")} />
              </Button>
              <span className="truncate text-xs text-muted-foreground">
                {fetchingAll
                  ? `正在获取 ${allProgress.loaded}${allProgress.total ? ` / ${allProgress.total}` : ""} 人`
                  : total > 0
                    ? `已加载 ${users.length} / 共 ${total} 人`
                    : `已加载 ${users.length} 人`}
              </span>
              <FetchAllButton
                fetching={fetchingAll}
                done={allDone}
                resumable={allPaused}
                progressText={
                  allProgress.total
                    ? `(${allProgress.loaded}/${allProgress.total})`
                    : `(${allProgress.loaded})`
                }
                onClick={fetchAll}
                title={
                  fetchingAll
                    ? "点击停止获取全部"
                    : allPaused || (users.length > 0 && !allDone)
                      ? "从当前已加载的数据继续往下获取，不会清除已有数据"
                      : "自动翻页获取全部关注用户"
                }
              />
            </div>
            <div
              className={cn(
                "flex shrink-0 items-center gap-1.5",
                searchOpen && "max-sm:flex-1"
              )}
            >
              <div
                className={cn(
                  "flex items-center overflow-hidden transition-all duration-300 ease-out",
                  searchOpen
                    ? "flex-1 opacity-100 sm:flex-none sm:w-64 md:w-72"
                    : "w-0 opacity-0"
                )}
              >
                <Input
                  ref={searchInputRef}
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="搜索昵称 / 抖音号"
                  tabIndex={searchOpen ? 0 : -1}
                  className="h-8 min-w-0 flex-1 border-border text-xs selection:bg-accent selection:text-foreground focus:border-border focus:ring-0 focus-visible:border-border focus-visible:ring-0"
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title={searchOpen ? "关闭搜索" : "搜索关注"}
                aria-label={searchOpen ? "关闭搜索" : "搜索关注"}
                onClick={toggleSearch}
                className={cn(searchOpen && "bg-accent text-foreground")}
              >
                {searchOpen ? <X className="size-4" /> : <Search className="size-4" />}
              </Button>
            </div>
          </div>
        </HeaderSlot>
      )}

      {users.length === 0 && loading ? (
        <div className="flex flex-col items-center px-3 py-16 text-center text-muted-foreground sm:px-5">
          <Loader2 className="mb-3 size-8 animate-spin text-primary" />
          <p className="text-sm">正在加载关注列表...</p>
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="flex flex-col items-center px-3 py-16 text-center sm:px-5">
          <div className="mb-3 opacity-30">
            <Search className="size-10" />
          </div>
          <p className="text-sm text-muted-foreground">未找到匹配「{keyword}」的关注用户</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 px-3 pt-4 sm:grid-cols-2 sm:px-5 lg:grid-cols-3">
          {filteredUsers.map((user, i) => (
            <motion.div
              key={user.sec_uid || user.nickname + i}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.02 }}
              className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 transition-colors hover:bg-accent"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3 pr-1">
                <img
                  src={user.avatar}
                  alt={user.nickname}
                  className="size-10 shrink-0 rounded-full border border-border object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium">{user.nickname}</div>
                  {user.unique_id && (
                    <div className="truncate text-[11px] text-muted-foreground">
                      抖音号：{user.unique_id}
                    </div>
                  )}
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                title="获取该用户作品"
                aria-label="获取该用户作品"
                onClick={() => onOpenWorks(user)}
                className="shrink-0 border-primary/30 bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground"
              >
                <ListVideo className="size-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                title="打开抖音主页"
                aria-label="打开抖音主页"
                onClick={() => openHomepage(user)}
                className="shrink-0 border-primary/30 bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground"
              >
                <ExternalLink className="size-4" />
              </Button>
            </motion.div>
          ))}
        </div>
      )}

      {loading && users.length > 0 && (
        <div className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          {fetchingAll
            ? `正在获取全部 ${allProgress.loaded}${allProgress.total ? ` / ${allProgress.total}` : ""} 人...`
            : "加载中..."}
        </div>
      )}

      {!loading && !hasMore && !q && users.length > 0 && (
        <div className="py-6 text-center text-xs text-muted-foreground">
          没有更多了
        </div>
      )}
    </div>
  )
}

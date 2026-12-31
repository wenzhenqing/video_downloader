import { useEffect, useState } from "react"
import { FolderOpen, AlertTriangle, Loader2, LogOut, LogIn, UserRoundCog, ExternalLink, RefreshCw, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"

import { api } from "@/lib/api"
import type { UserInfo } from "@/lib/types"

interface SettingsPageProps {
  user: UserInfo | null
  loggingOut: boolean
  onToast: (msg: string, type?: "success" | "error") => void
  onLogout: () => void
  onSwitchUser: () => void
  onCacheCleared?: () => void
}

export function SettingsPage({
  user,
  loggingOut,
  onToast,
  onLogout,
  onSwitchUser,
  onCacheCleared,
}: SettingsPageProps) {
  const [currentDir, setCurrentDir] = useState("-")
  const [hasPermission, setHasPermission] = useState(true)
  const [permissionError, setPermissionError] = useState<string | null>(null)
  const [clearingCache, setClearingCache] = useState(false)
  const [changingDir, setChangingDir] = useState(false)

  function refreshSettings() {
    api.getSettings().then((data) => {
      setCurrentDir(data.current_dir || "-")
      setHasPermission(data.has_write_permission)
      setPermissionError(data.permission_error || null)
    })
  }

  useEffect(() => {
    refreshSettings()
  }, [])

  async function handleChangeDir() {
    if (changingDir) return
    setChangingDir(true)
    try {
      const picked = await api.browseFolder()
      if (!picked.success || !picked.path) {
        if (picked.message && picked.message !== "未选择目录") {
          onToast(picked.message, "error")
        }
        return
      }
      const saved = await api.saveSettings(picked.path)
      if (!saved.success) {
        onToast(saved.message || "切换目录失败", "error")
        return
      }
      refreshSettings()
      onToast("下载目录已切换", "success")
    } catch {
      onToast("切换目录失败", "error")
    } finally {
      setChangingDir(false)
    }
  }

  async function handleClearCache() {
    if (clearingCache) return
    const confirmed = window.confirm(
      "确定要清除缓存吗？\n\n将清空所有下载历史记录，视频上的「已下载」标记会被重置，页面数据会重新加载。已保存到磁盘的视频文件、登录状态与收藏不会受影响。"
    )
    if (!confirmed) return
    setClearingCache(true)
    try {
      const data = await api.clearCache()
      if (data.success) {
        onToast("缓存已清除", "success")
        onCacheCleared?.()
      } else {
        onToast(data.message || "清除缓存失败", "error")
      }
    } catch {
      onToast("清除缓存失败", "error")
    } finally {
      setClearingCache(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-5">
      <h2 className="mb-5 text-base font-semibold">设置</h2>

      {/* 账户信息 */}
      <section className="rounded-xl border border-border bg-card p-5">
        <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold">
          <UserRoundCog className="size-4 text-primary" />
          账户信息
        </h3>
        <p className="mt-2 mb-4 text-xs text-muted-foreground">
          当前登录的抖音账号
        </p>

        {user ? (
          <div className="flex items-center gap-4">
            <img
              src={user.avatar}
              alt={user.nickname || "用户头像"}
              className="size-14 shrink-0 rounded-full border border-border object-cover"
            />
            <div className="min-w-0 flex-1">
              <a
                href={user.homepage || "#"}
                target="_blank"
                rel="noreferrer"
                className="group inline-flex items-center gap-1.5 text-sm font-semibold hover:text-primary"
                title="打开抖音主页"
              >
                <span className="truncate">{user.nickname || "未命名用户"}</span>
                <ExternalLink className="size-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
              </a>
              {user.unique_id && (
                <div className="mt-0.5 text-xs text-muted-foreground">
                  抖音号：{user.unique_id}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="text-sm text-muted-foreground">未登录</div>
        )}

        <div className="mt-5 flex items-center gap-2 border-t border-border pt-4">
          {user ? (
            <>
              <Button variant="outline" onClick={onSwitchUser} disabled={loggingOut}>
                <RefreshCw className="size-4" />
                切换用户
              </Button>
              <Button
                variant="destructive"
                onClick={onLogout}
                disabled={loggingOut}
              >
                {loggingOut ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />}
                退出登录
              </Button>
            </>
          ) : (
            <Button onClick={onSwitchUser} disabled={loggingOut}>
              <LogIn className="size-4" />
              登录抖音
            </Button>
          )}
        </div>
      </section>

      {/* 下载目录 */}
      <section className="mt-4 rounded-xl border border-border bg-card p-5">
        <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold">
          <FolderOpen className="size-4 text-primary" />
          下载目录
        </h3>
        <p className="mt-2 mb-4 text-xs text-muted-foreground">
          当前目录：<strong className="break-all text-foreground">{currentDir}</strong>
        </p>

        <Button variant="outline" onClick={handleChangeDir} disabled={changingDir}>
          {changingDir ? <Loader2 className="size-4 animate-spin" /> : <FolderOpen className="size-4" />}
          切换目录
        </Button>

        {!hasPermission && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <div>
              <strong>目录没有写入权限！</strong>
              <div className="mt-1 text-muted-foreground">
                {permissionError || "未知错误"}
                <br />
                建议：使用程序目录或创建新文件夹（如 D:\MyVideos）
              </div>
            </div>
          </div>
        )}

      </section>

      {/* 缓存管理 */}
      <section className="mt-4 rounded-xl border border-border bg-card p-5">
        <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold">
          <Trash2 className="size-4 text-primary" />
          缓存管理
        </h3>
        <p className="mt-2 mb-4 text-xs text-muted-foreground">
          清除下载历史记录、已下载标记和页面缓存，不会删除已下载的视频文件、登录状态和收藏。
        </p>
        <Button variant="destructive" onClick={handleClearCache} disabled={clearingCache}>
          {clearingCache ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
          清除缓存
        </Button>
      </section>
    </div>
  )
}

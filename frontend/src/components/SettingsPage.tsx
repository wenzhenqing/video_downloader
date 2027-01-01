import { useEffect, useRef, useState } from "react"
import {
  FolderOpen,
  FolderCog,
  AlertTriangle,
  Loader2,
  LogOut,
  LogIn,
  UserRoundCog,
  ExternalLink,
  RefreshCw,
  Trash2,
  KeyRound,
  FileJson,
  Copy,
  Check,
  Moon,
  Sun,
  Palette,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { GithubIcon } from "@/components/Header"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"

import { api } from "@/lib/api"
import { withDouyinUid } from "@/lib/utils"
import type { UserInfo } from "@/lib/types"

interface SettingsPageProps {
  user: UserInfo | null
  loggingOut: boolean
  onToast: (msg: string, type?: "success" | "error") => void
  onLogout: () => void
  onSwitchUser: () => void
  onCacheCleared?: () => void
  theme: "light" | "dark"
  onToggleTheme: () => void
  onOpenDownloads: () => void
}

export function SettingsPage({
  user,
  loggingOut,
  onToast,
  onLogout,
  onSwitchUser,
  onCacheCleared,
  theme,
  onToggleTheme,
  onOpenDownloads,
}: SettingsPageProps) {
  const [currentDir, setCurrentDir] = useState("-")
  const [hasPermission, setHasPermission] = useState(true)
  const [isAndroid, setIsAndroid] = useState(false)
  const [permissionError, setPermissionError] = useState<string | null>(null)
  const [clearingCache, setClearingCache] = useState(false)
  const [changingDir, setChangingDir] = useState(false)
  const [exportingCookie, setExportingCookie] = useState(false)
  const [exportingJson, setExportingJson] = useState(false)
  const [cookieDialogOpen, setCookieDialogOpen] = useState(false)
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false)
  const [clearCacheDialogOpen, setClearCacheDialogOpen] = useState(false)
  const [cookieValue, setCookieValue] = useState("")
  const [cookieList, setCookieList] = useState<Array<{ name: string; value: string }>>([])
  const [copied, setCopied] = useState(false)
  const cookieInputRef = useRef<HTMLTextAreaElement>(null)

  function refreshSettings() {
    api.getSettings().then((data) => {
      setCurrentDir(data.current_dir || "-")
      setHasPermission(data.has_write_permission)
      setIsAndroid(Boolean(data.is_android))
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

  function downloadCookiesJson(cookies: Array<{ name: string; value: string }>) {
    const blob = new Blob([JSON.stringify(cookies, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "cookies.json"
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  async function handleExportCookie() {
    if (exportingCookie) return
    setExportingCookie(true)
    try {
      const data = await api.exportCookies()
      if (!data.success || !data.cookie) {
        onToast(data.message || "导出 Cookie 失败", "error")
        return
      }
      setCookieValue(data.cookie)
      setCookieList(data.cookies || [])
      setCopied(false)
      setCookieDialogOpen(true)
    } catch {
      onToast("导出 Cookie 失败", "error")
    } finally {
      setExportingCookie(false)
    }
  }

  async function handleExportJson() {
    if (exportingJson) return
    setExportingJson(true)
    try {
      let list = cookieList
      if (list.length === 0) {
        const data = await api.exportCookies()
        if (!data.success || !data.cookie) {
          onToast(data.message || "导出 Cookie 失败", "error")
          return
        }
        list = data.cookies || []
        if (list.length === 0) {
          list = data.cookie
            .split(";")
            .map((chunk) => chunk.trim())
            .filter((chunk) => chunk.includes("="))
            .map((chunk) => {
              const [name, ...rest] = chunk.split("=")
              return { name: name.trim(), value: rest.join("=").trim() }
            })
            .filter((item) => item.name)
        }
        setCookieValue(data.cookie)
        setCookieList(list)
      }
      downloadCookiesJson(list)
      onToast("已导出 cookies.json", "success")
    } catch {
      onToast("导出 Cookie 失败", "error")
    } finally {
      setExportingJson(false)
    }
  }

  async function handleCopyCookie() {
    const text = cookieValue
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const el = cookieInputRef.current
      if (el) {
        el.focus()
        el.select()
        document.execCommand("copy")
      }
    }
    setCopied(true)
    onToast("Cookie 已复制", "success")
    window.setTimeout(() => setCopied(false), 2000)
  }

  async function handleClearCache() {
    if (clearingCache) return
    setClearCacheDialogOpen(false)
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
    <div className="mx-auto w-full max-w-2xl px-3 sm:px-5">
      {/* 账户信息 */}
      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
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
                href={user.homepage ? withDouyinUid(user.homepage, user.uid) : "#"}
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

        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
          {user ? (
            <>
              <Button
                variant="outline"
                onClick={onSwitchUser}
                disabled={loggingOut}
                className="max-sm:h-10 max-sm:flex-1"
              >
                <RefreshCw className="size-4" />
                切换用户
              </Button>
              <Button
                variant="destructive"
                onClick={() => setLogoutDialogOpen(true)}
                disabled={loggingOut}
                className="max-sm:h-10 max-sm:flex-1"
              >
                {loggingOut ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />}
                退出登录
              </Button>
            </>
          ) : (
            <Button onClick={onSwitchUser} disabled={loggingOut} className="max-sm:h-10 max-sm:flex-1">
              <LogIn className="size-4" />
              登录抖音
            </Button>
          )}
          <Button
            variant="outline"
            onClick={handleExportCookie}
            disabled={exportingCookie}
            className="max-sm:h-10"
          >
            {exportingCookie ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
            导出 Cookie
          </Button>
          <Button
            variant="outline"
            onClick={handleExportJson}
            disabled={exportingJson}
            className="max-sm:h-10"
          >
            {exportingJson ? <Loader2 className="size-4 animate-spin" /> : <FileJson className="size-4" />}
            导出为 JSON
          </Button>
        </div>
      </section>

      {/* 下载目录 */}
      <section className="mt-4 rounded-xl border border-border bg-card p-4 sm:p-5">
        <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold">
          <FolderOpen className="size-4 text-primary" />
          下载目录
        </h3>
        <div className="mt-2 mb-4 text-xs text-muted-foreground">
          当前目录：<strong className="break-all text-foreground">{currentDir}</strong>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={onOpenDownloads}
            className="max-sm:h-10"
          >
            <FolderOpen className="size-4" />
            打开目录
          </Button>
          {!isAndroid && (
            <Button
              variant="outline"
              onClick={handleChangeDir}
              disabled={changingDir}
              className="max-sm:h-10"
            >
              {changingDir ? <Loader2 className="size-4 animate-spin" /> : <FolderCog className="size-4" />}
              切换目录
            </Button>
          )}
        </div>

        {isAndroid && (
          <p className="mt-3 text-xs font-bold text-yellow-500 dark:text-yellow-400">
            安卓端下载目录固定为系统「下载/DouyinDownloader」，暂不支持切换。
          </p>
        )}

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

      {/* 外观 */}
      <section className="mt-4 rounded-xl border border-border bg-card p-4 sm:p-5">
        <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold">
          <Palette className="size-4 text-primary" />
          外观
        </h3>
        <p className="mt-2 mb-4 text-xs text-muted-foreground">
          切换浅色 / 深色界面主题，设置会保存在本地。
        </p>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-medium">主题模式</div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              当前：{theme === "dark" ? "深色模式" : "浅色模式"}
            </div>
          </div>
          <Button
            variant="outline"
            onClick={onToggleTheme}
            className="max-sm:h-10 shrink-0"
            aria-label={theme === "dark" ? "切换到浅色模式" : "切换到深色模式"}
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            {theme === "dark" ? "切换到浅色" : "切换到深色"}
          </Button>
        </div>
      </section>

      {/* 缓存管理 */}
      <section className="mt-4 rounded-xl border border-border bg-card p-4 sm:p-5">
        <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold">
          <Trash2 className="size-4 text-primary" />
          缓存管理
        </h3>
        <p className="mt-2 mb-4 text-xs text-muted-foreground">
          清除下载历史记录、已下载标记和页面缓存，不会删除已下载的视频文件、登录状态和收藏。
        </p>
        <Button
          variant="destructive"
          onClick={() => setClearCacheDialogOpen(true)}
          disabled={clearingCache}
          className="max-sm:h-10"
        >
          {clearingCache ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
          清除缓存
        </Button>
      </section>

      {/* 项目地址 */}
      <footer className="mt-4 pb-2 text-center">
        <a
          href="https://github.com/wenzhenqing/video_downloader"
          target="_blank"
          rel="noreferrer"
          title="打开项目 GitHub 仓库"
          className="inline-flex max-w-full items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-primary"
        >
          <GithubIcon className="size-4 shrink-0" />
          <span className="break-all">github.com/wenzhenqing/video_downloader</span>
        </a>
      </footer>

      <Dialog
        open={cookieDialogOpen}
        onOpenChange={(nextOpen) => {
          setCookieDialogOpen(nextOpen)
        }}
      >
        <DialogContent className="w-[calc(100vw-2rem)] max-w-[560px] gap-0 rounded-2xl p-6">
          <DialogHeader className="mb-4 gap-1">
            <DialogTitle className="text-base font-semibold">导出 Cookie</DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              下方为当前登录 Cookie，请妥善保管，不要泄露给他人。
            </DialogDescription>
          </DialogHeader>
          <textarea
            ref={cookieInputRef}
            value={cookieValue}
            readOnly
            rows={8}
            spellCheck={false}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full resize-none rounded-lg border border-border bg-background p-3 text-[12px] leading-relaxed break-all text-foreground outline-none focus:ring-2 focus:ring-primary/40"
          />
          <div className="mt-3 flex gap-2">
            <Button
              onClick={handleCopyCookie}
              disabled={!cookieValue}
              className="h-10 flex-1 gap-2 rounded-lg text-sm"
            >
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? "已复制" : "复制 Cookie"}
            </Button>
            <Button
              variant="outline"
              onClick={handleExportJson}
              disabled={exportingJson || cookieList.length === 0}
              className="h-10 flex-1 gap-2 rounded-lg text-sm"
            >
              {exportingJson ? <Loader2 className="size-4 animate-spin" /> : <FileJson className="size-4" />}
              导出为 JSON
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={logoutDialogOpen}
        onOpenChange={setLogoutDialogOpen}
        title="退出登录"
        description="退出后将删除本地保存的 Cookie，需要重新登录才能使用需要账号的功能。"
        confirmText="退出登录"
        destructive
        loading={loggingOut}
        onConfirm={() => {
          setLogoutDialogOpen(false)
          onLogout()
        }}
      />

      <ConfirmDialog
        open={clearCacheDialogOpen}
        onOpenChange={setClearCacheDialogOpen}
        title="清除缓存"
        description={
          <>
            <span className="block">
              将清空所有下载历史记录，视频上的「已下载」标记会被重置，页面数据会重新加载。
            </span>
            <span className="mt-1.5 block">
              已保存到磁盘的视频文件、登录状态与收藏不会受影响。
            </span>
          </>
        }
        confirmText="清除缓存"
        destructive
        loading={clearingCache}
        onConfirm={handleClearCache}
      />
    </div>
  )
}

import { useEffect, useState } from "react"
import { Clipboard, ClipboardPaste, Loader2, Music2, QrCode, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

interface ImportResult {
  success: boolean
  message: string
}

interface LoginModalProps {
  open: boolean
  loading: boolean
  checking?: boolean
  canDismiss?: boolean
  canImportCookie?: boolean
  onAutoLogin: () => void
  onCancel: () => void
  onDismiss?: () => void
  onImportCookie?: (cookie: string) => Promise<ImportResult>
  onReadClipboard?: () => Promise<{ success: boolean; text?: string; message?: string }>
}

export function LoginModal({
  open,
  loading,
  checking,
  canDismiss,
  canImportCookie,
  onAutoLogin,
  onCancel,
  onDismiss,
  onImportCookie,
  onReadClipboard,
}: LoginModalProps) {
  const [mode, setMode] = useState<"scan" | "import">("scan")
  const [cookieText, setCookieText] = useState("")
  const [importing, setImporting] = useState(false)
  const [clipboardLoading, setClipboardLoading] = useState(false)
  const [importError, setImportError] = useState("")

  useEffect(() => {
    setMode("scan")
    setCookieText("")
    setImporting(false)
    setClipboardLoading(false)
    setImportError("")
  }, [open])

  async function handleReadClipboard() {
    if (!onReadClipboard || clipboardLoading) return
    setClipboardLoading(true)
    setImportError("")
    try {
      const res = await onReadClipboard()
      if (res.success && res.text) {
        setCookieText(res.text)
      } else if (!res.success) {
        setImportError(res.message || "读取剪贴板失败")
      } else {
        setImportError("剪贴板是空的，请先在浏览器里复制 Cookie")
      }
    } catch {
      setImportError("读取剪贴板失败")
    } finally {
      setClipboardLoading(false)
    }
  }

  async function handleImport() {
    if (!onImportCookie || importing) return
    const text = cookieText.trim()
    if (!text) {
      setImportError("请先粘贴 Cookie")
      return
    }
    setImporting(true)
    setImportError("")
    try {
      const res = await onImportCookie(text)
      if (!res.success) {
        setImportError(res.message || "导入失败，请检查 Cookie 是否完整")
      }
      // 成功后由父组件刷新登录态并关闭弹窗
    } catch {
      setImportError("导入请求失败，请重试")
    } finally {
      setImporting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && canDismiss && !loading && !importing) onDismiss?.()
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="w-[calc(100vw-2rem)] max-w-[400px] gap-0 rounded-2xl p-6 sm:p-7"
      >
        <DialogHeader className="mb-5 items-center gap-1">
          <div className="mb-3 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-[#ff6b8a]">
            <Music2 className="size-7 text-white" />
          </div>
          <DialogTitle className="text-lg font-semibold">登录抖音</DialogTitle>
          <DialogDescription className="text-center text-[12px]">
            登录后才能使用所有功能
          </DialogDescription>
        </DialogHeader>

        {mode === "import" ? (
          <>
            <p className="mb-3 rounded-lg bg-accent/50 p-3 text-left text-[12px] leading-relaxed text-muted-foreground">
              在电脑浏览器登录 douyin.com 后，打开开发者工具 Network，任选一个
              www.douyin.com 请求，复制请求头里的整行 Cookie 粘贴到下方（至少需包含
              sessionid）。
            </p>
            <textarea
              value={cookieText}
              onChange={(e) => setCookieText(e.target.value)}
              rows={5}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              placeholder="sessionid=...; ttwid=...; ..."
              className="mb-2 w-full resize-none rounded-lg border border-border bg-background p-3 font-mono text-[12px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/40"
            />
            {importError && (
              <p className="mb-2 text-[12px] leading-relaxed text-destructive">{importError}</p>
            )}
            <div className="flex gap-2">
              {onReadClipboard && (
                <Button
                  variant="outline"
                  onClick={handleReadClipboard}
                  disabled={importing || clipboardLoading}
                  className="h-11 flex-1 gap-2 rounded-lg text-sm"
                >
                  {clipboardLoading ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Clipboard className="size-4" />
                  )}
                  读取剪贴板
                </Button>
              )}
              <Button
                onClick={handleImport}
                disabled={!cookieText.trim() || importing}
                className="h-11 flex-1 gap-2 rounded-lg text-sm"
              >
                {importing ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <ClipboardPaste className="size-4" />
                )}
                导入登录
              </Button>
            </div>
            <Button
              variant="ghost"
              onClick={() => {
                setMode("scan")
                setImportError("")
              }}
              disabled={importing}
              className="mt-2.5 h-10 w-full rounded-lg text-sm text-muted-foreground"
            >
              返回网页登录
            </Button>
          </>
        ) : (
          <>
            <p className="mb-5 rounded-lg bg-accent/50 p-3 text-center text-[12px] leading-relaxed text-muted-foreground">
              请在打开的网页中完成登录，
              <br />
              登录成功后会自动保存登录凭证
            </p>

            {loading || checking ? (
              <div className="flex flex-col items-center py-4">
                <Loader2 className="mb-3 size-8 animate-spin text-primary" />
                <p className="text-[12px] text-muted-foreground">
                  {checking ? "正在检查登录状态..." : "请在弹出的浏览器中完成登录..."}
                </p>
              </div>
            ) : (
              <Button onClick={onAutoLogin} className="h-11 w-full gap-2 rounded-lg text-sm">
                <QrCode className="size-4" />
                网页登录
              </Button>
            )}

            {!loading && !checking && canImportCookie && onImportCookie && (
              <Button
                variant="outline"
                onClick={() => setMode("import")}
                className="mt-2.5 h-11 w-full gap-2 rounded-lg text-sm"
              >
                <ClipboardPaste className="size-4" />
                粘贴 Cookie 导入
              </Button>
            )}

            {loading && (
              <Button
                variant="outline"
                onClick={onCancel}
                className="mt-2.5 h-11 w-full gap-2 rounded-lg text-sm text-muted-foreground"
              >
                <X className="size-4" />
                取消登录
              </Button>
            )}

            {!loading && canDismiss && (
              <Button
                variant="outline"
                onClick={onDismiss}
                className="mt-2.5 h-11 w-full gap-2 rounded-lg text-sm text-muted-foreground"
              >
                <X className="size-4" />
                取消
              </Button>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

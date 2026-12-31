import { useEffect, useRef, useState, type ChangeEvent } from "react"
import { Clipboard, ClipboardPaste, FileJson, Loader2, Music2, QrCode, X } from "lucide-react"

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
  const fileInputRef = useRef<HTMLInputElement>(null)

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

  async function doImport(rawText?: string) {
    if (!onImportCookie || importing) return
    const text = (rawText ?? cookieText).trim()
    if (!text) {
      setImportError("请先粘贴 Cookie 或选择 cookies.json 文件")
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

  function handleImport() {
    void doImport()
  }

  // 选择 JSON 文件后自动读取并导入登录
  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    // 清空 value，允许重复选择同一个文件
    e.target.value = ""
    if (!file) return
    if (file.size > 2 * 1024 * 1024) {
      setImportError("文件过大，请选择导出的 cookies.json 文件")
      return
    }
    setImportError("")
    try {
      const text = await file.text()
      setCookieText(text)
      if (!text.trim()) {
        setImportError("文件内容为空，请选择有效的 cookies.json 文件")
        return
      }
      await doImport(text)
    } catch {
      setImportError("读取文件失败，请重试")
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
              支持两种方式：在下面的输入框手动粘贴 Cookie（浏览器开发者工具 Network 中任一
              www.douyin.com 请求的整行 Cookie，或「设置」里导出的 Cookie 串）；或直接导入
              cookies.json 文件。内容至少需包含 sessionid。
            </p>
            <div className="relative mb-2">
              <textarea
                value={cookieText}
                onChange={(e) => setCookieText(e.target.value)}
                rows={5}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                placeholder="sessionid=...; ttwid=...; ... 或 JSON 文件内容"
                className="w-full resize-none rounded-lg border border-border bg-background p-3 pr-9 font-mono text-[12px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/40"
              />
              {cookieText && (
                <button
                  type="button"
                  aria-label="清空输入内容"
                  title="清空"
                  onClick={() => {
                    setCookieText("")
                    setImportError("")
                  }}
                  className="absolute top-2 right-2 flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.txt,application/json,text/plain,*/*"
              className="hidden"
              onChange={handleFileChange}
            />
            {importError && (
              <p className="mb-2 text-[12px] leading-relaxed text-destructive">{importError}</p>
            )}
            {(onReadClipboard || onImportCookie) && (
              <div className="mb-2 flex gap-2">
                {onReadClipboard && (
                  <Button
                    type="button"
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
                  type="button"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={importing || clipboardLoading}
                  className="h-11 flex-1 gap-2 rounded-lg text-sm"
                >
                  {importing ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <FileJson className="size-4" />
                  )}
                  导入 JSON
                </Button>
              </div>
            )}
            <Button
              type="button"
              onClick={handleImport}
              disabled={!cookieText.trim() || importing}
              className="h-11 w-full gap-2 rounded-lg text-sm"
            >
              {importing ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <ClipboardPaste className="size-4" />
              )}
              导入登录
            </Button>
            <Button
              type="button"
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

            {!checking && onImportCookie && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setMode("import")}
                disabled={loading}
                className="mt-2.5 h-11 w-full gap-2 rounded-lg text-sm"
              >
                <ClipboardPaste className="size-4" />
                导入 Cookie 登录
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

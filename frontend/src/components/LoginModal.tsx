import { Loader2, Music2, QrCode, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

interface LoginModalProps {
  open: boolean
  loading: boolean
  checking?: boolean
  onAutoLogin: () => void
  onCancel: () => void
}

export function LoginModal({ open, loading, checking, onAutoLogin, onCancel }: LoginModalProps) {
  return (
    <Dialog open={open}>
      <DialogContent
        showCloseButton={false}
        className="w-[400px] gap-0 rounded-2xl p-7 sm:max-w-[400px]"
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

        <p className="mb-5 rounded-lg bg-accent/50 p-3 text-center text-[12px] leading-relaxed text-muted-foreground">
          请使用抖音 App 扫码登录，
          <br />
          登录成功后会自动保存登录凭证
        </p>

        {loading || checking ? (
          <div className="flex flex-col items-center py-4">
            <Loader2 className="mb-3 size-8 animate-spin text-primary" />
            <p className="text-[12px] text-muted-foreground">
              {checking ? "正在检查登录状态..." : "请在弹出的浏览器中完成扫码登录..."}
            </p>
          </div>
        ) : (
          <Button onClick={onAutoLogin} className="h-11 w-full gap-2 rounded-lg text-sm">
            <QrCode className="size-4" />
            扫码登录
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
      </DialogContent>
    </Dialog>
  )
}

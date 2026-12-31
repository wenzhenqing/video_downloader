import { AnimatePresence, motion } from "motion/react"
import { Loader2, X } from "lucide-react"

import { Button } from "@/components/ui/button"

interface LoadingOverlayProps {
  open: boolean
  text: string
  onCancel?: () => void
}

export function LoadingOverlay({ open, text, onCancel }: LoadingOverlayProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-1000 flex items-center justify-center bg-black/60"
        >
          <motion.div
            initial={{ scale: 0.95 }}
            animate={{ scale: 1 }}
            className="mx-4 rounded-2xl border border-border bg-popover px-8 py-6 text-center sm:px-12 sm:py-8"
          >
            <Loader2 className="mx-auto mb-4 size-10 animate-spin text-primary" />
            <p className="max-w-[16rem] text-sm text-muted-foreground">{text}</p>
            {onCancel && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={onCancel}
                className="mt-5 h-10 min-w-[136px] rounded-lg border-2 text-sm font-semibold"
              >
                <X className="size-4" />
                取消
              </Button>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

import { ArrowUpRight, Download } from "lucide-react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Progress } from "@/components/ui/progress"

interface Task {
  task_id: string
  video: { title: string }
  status: string
  progress: number
  message: string
}

interface DownloadPanelProps {
  open: boolean
  tasks: Record<string, Task>
  onClose: () => void
  onGoToDownloads: () => void
}

export function DownloadPanel({ open, tasks, onClose, onGoToDownloads }: DownloadPanelProps) {
  const taskList = Object.values(tasks)
  const total = taskList.length
  const completed = taskList.filter((t) => t.status === "completed").length
  const failed = taskList.filter((t) => t.status === "error").length
  const finished = completed + failed
  const allDone = total > 0 && finished === total
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0

  const statusText = allDone
    ? completed === total
      ? "全部下载完成"
      : "下载结束，部分失败"
    : "正在批量下载中..."

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      modal={false}
    >
      <DialogContent
        showOverlay={false}
        className="fixed top-auto right-3 bottom-3 left-3 z-400 flex max-h-[calc(100dvh-1.5rem)] w-auto max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-[0_8px_40px_rgba(0,0,0,0.5)] sm:right-6 sm:bottom-6 sm:left-auto sm:w-[380px] sm:max-w-[calc(100vw-3rem)]"
      >
        <DialogHeader className="relative shrink-0 gap-0 border-b border-border/60 px-4 py-3.5 pr-12 sm:px-5 sm:py-4">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={onGoToDownloads}
              title="关闭弹窗并前往下载页"
              className="flex shrink-0 items-center gap-1 rounded-lg border border-border/60 bg-secondary/50 px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-primary"
            >
              下载页
              <ArrowUpRight className="size-3.5" />
            </button>
          </div>
          <DialogTitle className="pointer-events-none absolute inset-0 flex items-center justify-center gap-1.5 px-14 text-sm font-semibold">
            <Download className="size-4 shrink-0 text-primary" />
            <span className="truncate">下载进度</span>
          </DialogTitle>
          <DialogDescription className="sr-only">视频下载任务进度</DialogDescription>
        </DialogHeader>

        <div className="shrink-0 border-b border-border/60 px-4 py-4 sm:px-5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold">{percent}%</span>
            <span className="text-sm text-muted-foreground">
              {completed}/{total}
            </span>
          </div>
          <Progress value={percent} aria-label="整体下载进度" className="h-2" />
          <div className="mt-2 text-xs text-muted-foreground">{statusText}</div>
        </div>

        <div className="max-h-[min(260px,38dvh)] min-h-0 overflow-y-auto px-4 py-3 sm:px-5">
          {taskList.length === 0 && (
            <p className="py-4 text-center text-xs text-muted-foreground">暂无下载任务</p>
          )}
          {taskList.map((task) => {
            const isCompleted = task.status === "completed"
            const isError = task.status === "error"
            return (
              <div key={task.task_id} className="border-b border-border/40 py-2.5 last:border-b-0">
                <div className="mb-1.5 truncate text-xs text-foreground">
                  {task.video.title}
                </div>
                <Progress
                  value={isError ? 100 : task.progress || 0}
                  className={
                    isError
                      ? "h-1.5 bg-destructive/20 [&_[data-slot=progress-indicator]]:bg-destructive"
                      : "h-1.5"
                  }
                />
                <div
                  className={`mt-1 text-[11px] ${
                    isCompleted
                      ? "text-success"
                      : isError
                        ? "text-destructive"
                        : "text-muted-foreground"
                  }`}
                >
                  {task.message || "准备中..."}
                </div>
              </div>
            )
          })}
        </div>
      </DialogContent>
    </Dialog>
  )
}

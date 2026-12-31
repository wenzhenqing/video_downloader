import { useState } from "react"
import { ArrowDownToLine, CheckCircle2, Loader2, RefreshCw, XCircle } from "lucide-react"

import { HeaderSlot } from "@/components/HeaderSlot"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"

import type { Video } from "@/lib/types"
import { cn } from "@/lib/utils"

export interface DownloadTask {
  task_id: string
  video: Video
  status: string
  progress: number
  message: string
}

interface DownloadsPageProps {
  active: boolean
  tasks: Record<string, DownloadTask>
  onRefresh: () => Promise<void>
}

export function DownloadsPage({ active, tasks, onRefresh }: DownloadsPageProps) {
  const [refreshing, setRefreshing] = useState(false)
  const taskList = Object.values(tasks)
  const total = taskList.length
  const completed = taskList.filter((t) => t.status === "completed").length
  const failed = taskList.filter((t) => t.status === "error").length
  const activeCount = total - completed - failed

  async function handleRefresh() {
    setRefreshing(true)
    try {
      await onRefresh()
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <div>
      {active && (
        <HeaderSlot>
          <div className="flex w-full min-w-0 items-center gap-2">
            <h2 className="shrink-0 text-base font-semibold">下载</h2>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title="刷新"
              aria-label="刷新"
              onClick={handleRefresh}
              disabled={refreshing || total === 0}
              className="size-8 shrink-0 sm:size-7"
            >
              <RefreshCw className={cn("size-4", refreshing && "animate-spin")} />
            </Button>
            {total > 0 && (
              <span className="truncate text-xs text-muted-foreground">
                {activeCount > 0
                  ? `正在下载 ${activeCount} 个`
                  : `已完成 ${completed}/${total}`}
                {failed > 0 ? ` · 失败 ${failed} 个` : ""}
              </span>
            )}
          </div>
        </HeaderSlot>
      )}

      {total === 0 ? (
        <div className="flex flex-col items-center px-3 py-16 text-center sm:px-5">
          <div className="mb-3 opacity-30">
            <ArrowDownToLine className="size-12" />
          </div>
          <h2 className="mb-2 text-base font-medium text-muted-foreground sm:text-lg">暂无下载任务</h2>
          <p className="text-xs text-muted-foreground/70 sm:text-sm">
            开始下载后，正在下载的视频会显示在这里
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2 px-3 pt-4 sm:px-5">
        {taskList.map((task) => {
          const isCompleted = task.status === "completed"
          const isError = task.status === "error"
          const percent = Math.min(100, Math.round(isError ? 100 : task.progress || 0))
          return (
            <div
              key={task.task_id}
              className="flex items-center gap-2.5 rounded-lg border border-border bg-card p-2.5 sm:gap-3 sm:p-3"
            >
              {task.video.thumbnail ? (
                <img
                  src={task.video.thumbnail}
                  alt={task.video.title}
                  className="h-14 w-10 shrink-0 rounded-md border border-border object-cover"
                />
              ) : (
                <div className="h-14 w-10 shrink-0 rounded-md bg-muted" />
              )}
              <div className="min-w-0 flex-1">
                <div className="mb-1.5 truncate text-xs font-medium text-foreground">
                  {task.video.title || "无标题"}
                </div>
                <Progress
                  value={percent}
                  className={
                    isError
                      ? "h-1.5 bg-destructive/20 [&_[data-slot=progress-indicator]]:bg-destructive"
                      : "h-1.5"
                  }
                />
                <div className="mt-1.5 flex items-center gap-1.5 text-[11px]">
                  {isCompleted ? (
                    <CheckCircle2 className="size-3.5 shrink-0 text-success" />
                  ) : isError ? (
                    <XCircle className="size-3.5 shrink-0 text-destructive" />
                  ) : (
                    <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
                  )}
                  <span
                    className={
                      isCompleted
                        ? "truncate text-success"
                        : isError
                          ? "truncate text-destructive"
                          : "truncate text-muted-foreground"
                    }
                  >
                    {task.message || "准备中..."}
                  </span>
                  <span className="ml-auto shrink-0 tabular-nums text-muted-foreground">
                    {percent}%
                  </span>
                </div>
              </div>
            </div>
          )
        })}
        </div>
      )}
    </div>
  )
}

import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** 给抖音主页链接追加数字 uid，Android 端据此拼出可直接弹出用户主页的深链 */
export function withDouyinUid(homepage: string, uid?: string): string {
  const base = (homepage || "").trim()
  const uidText = String(uid ?? "").trim()
  if (!base || !uidText) return base
  if (/[?&]uid=/.test(base)) return base
  // 若链接带 #fragment，uid 需要加在 fragment 之前，否则会被截断
  const hashIndex = base.indexOf("#")
  const path = hashIndex >= 0 ? base.slice(0, hashIndex) : base
  const hash = hashIndex >= 0 ? base.slice(hashIndex) : ""
  const sep = path.includes("?") ? "&" : "?"
  return `${path}${sep}uid=${encodeURIComponent(uidText)}${hash}`
}

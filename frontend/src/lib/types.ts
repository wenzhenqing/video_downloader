export interface MediaImage {
  url: string
  download_url?: string
  video_url?: string
  is_live?: boolean
  width?: number
  height?: number
}

export interface Video {
  id: string
  title: string
  thumbnail: string
  url: string
  download_url: string
  play_url: string
  media_type?: "video" | "images"
  images?: MediaImage[]
  duration: string
  author_nickname?: string
  author_id?: string
  author_uid?: string
  author_homepage?: string
  author_avatar?: string
  is_top?: boolean
  publish_time?: string
  downloaded: boolean
  download_time: string
  local_path: string
}

export interface Favorite {
  url: string
  name: string
  added_time: string
}

export interface DownloadTask {
  task_id: string
  video_id: string
  video_title: string
  status: string
  progress: number
  message: string
}

export interface Settings {
  download_dir: string
  current_dir: string
  has_write_permission: boolean
  permission_error: string | null
  is_android?: boolean
  theme?: "light" | "dark"
}

export type FetchMode = "user" | "single"

export interface FetchVideosResponse {
  success: boolean
  message?: string
  videos?: Video[]
  total?: number
  has_more?: boolean
  cursor?: number
  downloaded_count?: number
}

export interface UserInfo {
  success: boolean
  message?: string
  nickname?: string
  avatar?: string
  sec_uid?: string
  uid?: string
  unique_id?: string
  homepage?: string
  signature?: string
}

export interface FollowingUser {
  nickname: string
  avatar: string
  sec_uid: string
  uid?: string
  unique_id: string
  homepage: string
}

export interface FavoriteVideosResponse {
  success: boolean
  message?: string
  videos?: Video[]
  has_more?: boolean
  cursor?: number
  total?: number
}

export interface FollowingListResponse {
  success: boolean
  message?: string
  users?: FollowingUser[]
  has_more?: boolean
  max_time?: number
  total?: number
}

export interface UrlProbeResult {
  success: boolean
  message?: string
  title?: string
  duration?: number
  segment_count?: number
  encrypted?: boolean
  encryption?: string
  resolution?: string
  is_live?: boolean
  ffmpeg_ready?: boolean
}

export type UrlDownloadStatus =
  | "parsing"
  | "downloading"
  | "merging"
  | "completed"
  | "error"

export interface UrlDownloadTask {
  task_id: string
  url: string
  title: string
  status: UrlDownloadStatus
  progress: number
  message: string
  file_path: string
  file_name: string
  file_size: number
  duration: number
  resolution: string
  segment_count: number
  done_segments: number
  error: string
  created_at: number
  finished_at: number
}


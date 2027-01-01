import type {
  Favorite,
  FavoriteVideosResponse,
  FetchMode,
  FetchVideosResponse,
  FollowingListResponse,
  Settings,
  UrlDownloadTask,
  UrlProbeResult,
  UserInfo,
  Video,
} from "@/lib/types"

const JSON_HEADERS = { "Content-Type": "application/json" }

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const resp = await fetch(url, options)
  return (await resp.json()) as T
}

export const api = {
  fetchVideos(url: string, cursor: number, mode: FetchMode = "user"): Promise<FetchVideosResponse> {
    return request<FetchVideosResponse>("/api/fetch_videos", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ url, cursor, mode }),
    })
  },

  download(videos: Video[]): Promise<{
    success: boolean
    message: string
    tasks: Array<{ task_id: string; video_id: string; video_title: string }>
  }> {
    return request("/api/download", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ videos }),
    })
  },

  downloadStatus(taskIds: string[]): Promise<{
    success: boolean
    statuses: Record<
      string,
      { status: string; progress: number; message: string; video_path?: string | null }
    >
  }> {
    return request("/api/download_status", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ task_ids: taskIds }),
    })
  },

  // ===== 视频链接（M3U8）下载 =====
  probeUrl(payload: {
    url: string
    referer?: string
    cookie?: string
  }): Promise<UrlProbeResult> {
    return request<UrlProbeResult>("/api/url_probe", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify(payload),
    })
  },

  startUrlDownload(payload: {
    url: string
    filename?: string
    referer?: string
    cookie?: string
  }): Promise<{ success: boolean; message?: string; task?: UrlDownloadTask }> {
    return request("/api/url_download", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify(payload),
    })
  },

  urlDownloadStatus(taskIds: string[]): Promise<{
    success: boolean
    tasks: Record<string, UrlDownloadTask>
  }> {
    return request("/api/url_download_status", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ task_ids: taskIds }),
    })
  },

  getFavorites(): Promise<{ success: boolean; favorites: Favorite[] }> {
    return request("/api/favorites")
  },

  addFavorite(url: string, name: string): Promise<{ success: boolean; message: string }> {
    return request("/api/favorites", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ url, name }),
    })
  },

  removeFavorite(index: number): Promise<{ success: boolean; message: string }> {
    return request(`/api/favorites/${index}`, { method: "DELETE" })
  },

  getSettings(): Promise<Settings> {
    return request("/api/settings")
  },

  saveSettings(downloadDir: string): Promise<{
    success: boolean
    message?: string
    current_dir?: string
  }> {
    return request("/api/settings", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ download_dir: downloadDir }),
    })
  },

  saveTheme(theme: "light" | "dark"): Promise<{ success: boolean; message?: string }> {
    return request("/api/settings", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ theme }),
    })
  },

  browseFolder(): Promise<{ success: boolean; path?: string; message?: string }> {
    return request("/api/browse_folder", { method: "POST" })
  },

  openDownloads(): Promise<{ success: boolean }> {
    return request("/api/open_downloads", { method: "POST" })
  },

  openPath(path: string): Promise<{ success: boolean; message?: string }> {
    return request("/api/open_path", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ path }),
    })
  },

  clearHistory(): Promise<{ success: boolean; message: string }> {
    return request("/api/clear_history", { method: "POST" })
  },

  clearCache(): Promise<{ success: boolean; message: string }> {
    return request("/api/clear_cache", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({}),
    })
  },

  getHistory(): Promise<{
    success: boolean
    history: Record<
      string,
      {
        title: string
        url: string
        local_path: string
        local_paths?: string[]
        media_type?: string
        author_nickname?: string
        publish_time?: string
        download_time: string
        file_size: number
      }
    >
  }> {
    return request("/api/history")
  },

  getUserInfo(): Promise<UserInfo> {
    return request("/api/user_info")
  },

  getFavoriteVideos(cursor: number = 0, count: number = 18): Promise<FavoriteVideosResponse> {
    return request(`/api/favorite_videos?cursor=${cursor}&count=${count}`)
  },

  getCollectVideos(cursor: number = 0, count: number = 18): Promise<FavoriteVideosResponse> {
    return request(`/api/collect_videos?cursor=${cursor}&count=${count}`)
  },

  getFollowingList(maxTime: number = 0, count: number = 20): Promise<FollowingListResponse> {
    return request(`/api/following_list?max_time=${maxTime}&count=${count}`)
  },

  getVideoAuthor(videoId: string): Promise<{
    success: boolean
    nickname?: string
    unique_id?: string
    uid?: string
    homepage?: string
    avatar?: string
  }> {
    return request(`/api/video_author/${encodeURIComponent(videoId)}`)
  },

  autoLogin(): Promise<{ success: boolean; message: string }> {
    return request("/api/auto_login", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({}),
    })
  },

  getPlatform(): Promise<{ platform: string }> {
    return request("/api/platform")
  },

  importCookies(cookie: string): Promise<{
    success: boolean
    message: string
    cookie_count?: number
    nickname?: string
  }> {
    return request("/api/import_cookies", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ cookie }),
    })
  },

  exportCookies(): Promise<{
    success: boolean
    cookie?: string
    cookies?: Array<{ name: string; value: string }>
    message?: string
  }> {
    return request("/api/export_cookies")
  },

  readClipboard(): Promise<{ success: boolean; text?: string; message?: string }> {
    return request("/api/clipboard", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({}),
    })
  },

  cancelLogin(): Promise<{ success: boolean; message: string }> {
    return request("/api/cancel_login", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({}),
    })
  },

  logout(): Promise<{ success: boolean; message: string }> {
    return request("/api/logout", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({}),
    })
  },
}

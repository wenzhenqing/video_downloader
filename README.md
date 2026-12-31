# 抖音视频下载器（video_downloader）

一个本地运行的抖音视频无水印、高清晰度下载工具。后端基于 FastAPI，前端基于 React + Vite + Tailwind CSS，支持扫码登录、批量获取博主的作品、并发下载、喜欢、关注、收藏列表浏览与下载历史管理。

## 功能特性

### 账号与登录
- **扫码自动登录**：通过 Selenium 打开 Chrome 访问抖音首页，使用抖音 App 扫码登录，自动检测 `sessionid` 并保存 Cookie 到 `cookies.txt`
- **登录态管理**：支持取消登录、退出登录、切换账号；退出后会清理本地 Cookie 与页面缓存
- **侧边栏账号信息**：展示当前登录用户的头像、昵称、抖音号，可点击跳转抖音主页

### 视频获取
- **博主主页批量获取**：输入博主主页链接，分页/滚动加载全部作品，支持「未下载」状态识别，避免重复下载
- **单视频解析**：支持粘贴单个视频链接（含分享短链）解析视频信息
- **喜欢列表**：查看当前账号点赞过的视频，支持预览与批量下载
- **关注列表**：查看当前账号关注的博主，支持一键打开博主作品页或跳转抖音主页
- **收藏列表**：查看当前账号收藏的视频，支持预览与批量下载
- **收藏博主**：将常用的博主主页收藏到本地，方便下次快速获取作品

### 下载能力
- **无水印最高清晰度**：自动从视频数据中选择最佳画质地址
- **并发下载控制**：默认最多同时下载 5 个视频（可通过 `DOWNLOAD_MAX_CONCURRENCY` 调整），超出任务自动排队
- **实时下载进度**：下载任务面板展示每个任务的状态、进度百分比与已下载大小
- **按作者归档**：文件保存为 `下载目录/{抖音号}_{用户UID}/{标题}_{视频ID}.mp4`
- **断点式防重复**：已下载文件存在于历史记录中会被标记为「已下载」，同名文件已存在时直接跳过
- **视频预览**：卡片悬停播放按钮打开预览弹窗，支持在线播放与单个视频直接下载

### 界面与体验
- **中后台侧边栏布局**：获取作品、喜欢、关注、收藏、下载、获取记录、设置七个页面
- **主题切换**：支持浅色 / 深色模式
- **页面状态缓存**：切换页面时保留已加载数据与滚动位置，刷新后仍停留在当前页面
- **下载历史**：记录每个视频的标题、作者、保存路径、下载时间与文件大小，支持清空记录
- **下载目录设置**：支持自定义下载目录、写入权限检测、打开下载文件夹

## 技术栈

| 层 | 技术 |
| --- | --- |
| 后端 | Python 3.13+、FastAPI、Uvicorn、python-dotenv、Selenium |
| 前端 | React 19、TypeScript、Vite 8、Tailwind CSS 4、shadcn 风格组件（Base UI / Radix）、lucide-react、motion |
| 依赖管理 | uv（`pyproject.toml` + `uv.lock`）、npm（`frontend/package-lock.json`） |
| 打包 | Nuitka（Windows 单文件 exe） |
| 默认端口 | `5001` |

## 目录结构

```
video_downloader/
├── src/
│   ├── app.py                 # 应用入口：装配路由、启动 Uvicorn、自动打开浏览器
│   ├── config.py              # 配置：加载 .env，路径 / 接口 / 下载参数
│   ├── routes/                # Web 路由层（按业务域拆分）
│   │   ├── auth.py            # 登录、退出、用户信息
│   │   ├── videos.py          # 作品 / 喜欢 / 收藏 / 关注 / 播放代理
│   │   ├── downloads.py       # 下载任务、状态查询、历史记录
│   │   ├── favorites.py       # 收藏博主
│   │   ├── settings.py        # 下载目录设置、目录选择、打开下载目录
│   │   └── static.py          # 前端静态资源与本地视频文件托管
│   ├── api/                   # 抖音接口请求层
│   │   ├── client.py          # 请求签名、通用 HTTP 请求、视频流代理
│   │   └── douyin.py          # 作品、喜欢、收藏、关注、视频详情接口封装
│   ├── core/                  # 核心业务层
│   │   ├── auth.py            # Selenium 扫码登录与 Cookie 管理
│   │   ├── videos.py          # 视频列表解析、作者目录命名
│   │   └── downloader.py      # 并发下载、任务状态、临时文件与历史记录
│   └── tools/                 # 通用工具层
│       ├── logger.py          # 日志初始化
│       ├── storage.py         # 设置 / 历史 / 收藏持久化、下载目录权限检测
│       └── cookies.py         # cookies.txt 读写
├── frontend/                  # 前端源码（Vite + React + TypeScript）
│   ├── src/
│   │   ├── App.tsx            # 根组件：菜单路由、状态管理、下载轮询
│   │   ├── components/        # 页面与业务组件（Fetch/Likes/Following/Favorites/Downloads/History/Settings 等）
│   │   ├── components/ui/     # shadcn 风格基础组件
│   │   ├── hooks/             # 主题、移动端检测
│   │   └── lib/               # API 封装、类型定义、工具函数
│   └── dist/                  # 前端构建产物（构建后生成，不入库）
├── drivers/                   # 本地 chromedriver（不入库，需自行放置）
├── downloads/                 # 默认下载目录（不入库，自动创建）
├── .env.example               # 环境变量模板
├── pyproject.toml             # Python 依赖定义
├── uv.lock                    # uv 锁文件
├── Makefile                   # 常用命令入口
├── start.bat                  # Windows 一键启动脚本
├── build.bat                  # Windows 打包脚本
└── README.md
```

## 快速开始

### 环境要求

- Windows 10/11
- Python 3.13+（参考 `.python-version`）
- [uv](https://docs.astral.sh/uv/)（推荐方式）
- Node.js 20+ 与 npm（构建前端）
- Google Chrome（扫码登录使用）

### 1. 安装依赖

```bash
# 安装 Python 依赖 + 前端依赖
make install

# 或者分别执行
uv sync
cd frontend && npm install
```

### 2. 配置环境变量

```bash
# 复制模板，按需修改
cp .env.example .env
```

常用配置项：

| 变量 | 说明 | 默认值 |
| --- | --- | --- |
| `APP_HOST` / `APP_PORT` | 服务监听地址与端口 | `0.0.0.0` / `5001` |
| `APP_URL` | 启动后自动打开的地址 | `http://127.0.0.1:5001` |
| `DEFAULT_DOWNLOAD_DIR` | 默认下载目录 | `downloads` |
| `CHROMEDRIVER_PATH` | chromedriver 路径 | `drivers/chromedriver-win64/chromedriver.exe` |
| `DOWNLOAD_MAX_CONCURRENCY` | 最大并发下载数 | `5` |
| `DOWNLOAD_CHUNK_SIZE` | 下载分块大小（字节） | `524288` |
| `DOWNLOAD_TIMEOUT` | 下载超时（秒） | `30` |

> 仓库不包含 `drivers/` 目录下的 chromedriver。使用扫码登录前，请下载与本地 Chrome 版本匹配的 ChromeDriver（win64），解压到 `drivers/chromedriver-win64/`，或将 `CHROMEDRIVER_PATH` 指向已有路径；未找到时会尝试交给 Selenium Manager 自动处理。

### 3. 启动

```bash
# 开发模式（自动构建前端 + Uvicorn 热重载 + 自动打开浏览器）
make dev

# 生产模式（自动构建前端 + 启动服务）
make run
```

也可以直接双击 `start.bat`：脚本会检测 Python 与依赖，关闭占用 5001 端口的旧进程，后台启动服务并打开浏览器。

启动后访问：<http://127.0.0.1:5001>

### 4. 打包成 EXE（可选）

```bash
# 方式一：Makefile（先构建前端，再调用 Nuitka）
make exe

# 方式二：双击 build.bat
```

打包产物位于 `dist/douyin.exe`。`nuitka` 已声明在 `pyproject.toml` 的 `dev` 依赖组中，执行 `make install` / `uv sync` 后即可通过 `uv run nuitka` 调用；`icon.ico` 存在时自动用作 exe 图标，缺失时自动跳过该参数。打包会自动包含前端构建产物与内置 chromedriver，运行时 `.env`、日志、下载目录等位于 exe 所在目录。

打包使用 `--mode=onefile --windows-console-mode=disable`。Nuitka 优先使用本机 MSVC 编译；本机没有 MSVC 时会自动下载 Zig 工具链（命令已带 `--assume-yes-for-downloads`，首次打包需要联网）。Nuitka 会将 Python 代码编译为机器码，构建耗时明显长于 PyInstaller。

### 清理构建产物

```bash
make clean
```

## 使用说明

### 首次使用（扫码登录）

1. 打开页面后会自动弹出登录窗口。
2. 点击「扫码登录」，后端会启动 Chrome 打开抖音首页。
3. 使用抖音 App 扫码完成登录，程序检测到登录 Cookie 后自动保存并关闭浏览器窗口。
4. 等待过程中可以点击「取消」中止本次登录并重新扫码。

### 获取并下载作品

1. 进入「获取作品」页面，粘贴博主主页链接（如 `https://www.douyin.com/user/MS4wLjABAAAA...`）或单个视频链接。
2. 点击「获取作品」，列表会按页加载，向下滚动自动加载更多。
3. 勾选要下载的视频，或使用「全选 / 未下载 / 取消选择」快捷操作；已下载的视频不可重复勾选。
4. 点击「下载选中 (N)」，在下载面板查看队列与实时进度。
5. 鼠标悬停在封面点击播放按钮可预览视频，也可在预览弹窗中直接下载该视频。

### 喜欢 / 关注 / 收藏

- **喜欢**：分页加载当前账号的点赞视频，可直接选择下载。
- **关注**：分页加载关注博主列表（总数来自接口的 `total`），点击「获取该用户作品」会跳转回获取作品页并加载该博主作品。
- **收藏**：分页加载当前账号的收藏视频（接口不返回总数，仅显示已加载数量），支持下载。

### 设置

- 查看当前登录账号，支持退出登录与切换账号。
- 修改下载目录（会检查目录是否可写），一键打开下载目录。

## 后端接口一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/user_info` | 当前登录用户信息 |
| POST | `/api/auto_login` | 启动扫码登录流程 |
| POST | `/api/cancel_login` | 取消正在进行的登录 |
| POST | `/api/logout` | 退出登录并清理 Cookie |
| POST | `/api/fetch_videos` | 获取博主作品 / 解析单个视频（`mode`: `user` / `single`） |
| GET | `/api/favorite_videos` | 当前账号的喜欢列表（`cursor` 翻页） |
| GET | `/api/collect_videos` | 当前账号的收藏列表（`cursor` 翻页） |
| GET | `/api/following_list` | 当前账号的关注列表（`max_time` 翻页） |
| GET | `/api/play/{video_id}` | 视频播放代理（支持 Range） |
| POST | `/api/download` | 提交下载任务 |
| POST | `/api/download_status` | 查询下载任务状态与进度 |
| GET | `/api/downloaded_file/{video_id}` | 获取本地已下载文件 |
| GET | `/api/history` | 下载历史 |
| POST | `/api/clear_history` | 清空下载历史 |
| GET / POST | `/api/favorites` | 获取 / 添加收藏博主 |
| DELETE | `/api/favorites/{index}` | 删除收藏博主 |
| GET / POST | `/api/settings` | 读取 / 保存下载目录设置 |
| POST | `/api/browse_folder` | 弹出系统目录选择框 |
| POST | `/api/open_downloads` | 在资源管理器中打开下载目录 |

## 本地数据文件

以下文件在运行时自动生成，并已加入 `.gitignore`：

| 文件 / 目录 | 说明 |
| --- | --- |
| `.env` | 本地环境配置 |
| `cookies.txt` | 登录 Cookie |
| `settings.json` | 下载目录等设置 |
| `download_history.json` | 下载历史 |
| `favorites.json` | 收藏的博主列表 |
| `downloader.log` | 运行日志 |
| `downloads/` | 默认下载目录 |
| `drivers/` | 本地 ChromeDriver |

## 常见问题

### Q: 打开页面一直提示未登录 / 获取列表失败？
请先完成扫码登录；若登录已失效，在「设置」中退出登录后重新扫码。私密账号或链接格式不正确也会导致获取不到作品。

### Q: 扫码登录时浏览器没有弹出？
请确认本机已安装 Google Chrome，并检查 `drivers/chromedriver-win64/chromedriver.exe` 是否存在且与 Chrome 版本匹配。

### Q: 下载提示目录不存在或没有写入权限？
在「设置」中选择程序目录下的文件夹或其他可写目录（如 `D:\MyVideos`），避免使用需要管理员权限的系统保护目录。

### Q: 页面提示「前端未构建，请先执行 make build」？
后端托管的是前端构建产物，请先执行前端构建：

```bash
make build
cd frontend && npm install && npm run build
```

### Q: 启动后浏览器没有自动打开？
手动访问 <http://127.0.0.1:5001> 即可。

### Q: 如何停止程序？
关闭启动窗口或按 `Ctrl+C`；使用 `start.bat` 时关闭标题为 “Douyin Downloader” 的窗口。若使用 EXE，结束 `douyin.exe` 进程即可。

## 免责声明

本工具仅供学习交流与个人备份使用，请勿用于商业用途或大规模抓取。下载的视频版权归原作者所有，使用者应遵守相关法律法规及平台规则，因使用不当产生的一切后果由使用者自行承担。

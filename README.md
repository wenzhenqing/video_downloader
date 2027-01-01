# 抖音视频下载器（video_downloader）

一个抖音视频无水印、高清晰度下载工具，支持 Windows 桌面端、浏览器模式与 Android 端。前端基于 React + Vite + Tailwind CSS，后端基于 FastAPI，桌面端基于 Electron（Nuitka 编译后端），Android 端基于 Chaquopy（APK 内嵌 Python 后端 + 原生 WebView），支持扫码登录 / Cookie 导入、批量获取博主的作品（视频与图文/图集/实况动图）、喜欢、关注、收藏列表浏览、M3U8 链接下载与下载历史管理。

windows桌面端（[下载](https://github.com/wenzhenqing/video_downloader/releases/download/release/DouyinDownloader-Setup-1.0.1.exe)）
![windows](/static/home_dark.png)

Andorid端（[下载](https://github.com/wenzhenqing/video_downloader/releases/download/release/DouyinDownloader-Android-release.apk)）

![Andorid端](/static/andorid_dark.png)

## 技术栈

| 层          | 技术                                                                                                                 |
| ----------- | -------------------------------------------------------------------------------------------------------------------- |
| 后端        | Python 3.13+、FastAPI、Uvicorn、python-dotenv、Selenium、cryptography（AES-128 解密）、imageio-ffmpeg（内置 ffmpeg） |
| 前端        | React 19、TypeScript、Vite 8、Tailwind CSS 4、shadcn 风格组件（Base UI / Radix）、lucide-react、motion               |
| Python 打包 | Nuitka 4.5（后端 standalone 目录）                                                                                   |
| 桌面端      | Electron 45（创建窗口、启动/停止后端进程）                                                                           |
| 安装包      | electron-builder 26（Windows NSIS 安装包）                                                                           |
| Android 端  | Chaquopy 17（APK 内嵌 Python 3.13 + FastAPI 后端）、原生 Kotlin + WebView 壳、Gradle 8.9 / AGP 8.7                   |
| 依赖管理    | uv（`pyproject.toml` + `uv.lock`）、npm（`frontend/package-lock.json`、根目录 `package-lock.json`）                  |
| 默认端口    | `5001`（桌面端自动选择空闲端口）                                                                                     |

## 目录结构

```
video_downloader/
├── src/
│   ├── app.py                 # 应用入口：装配路由、启动 Uvicorn、自动打开浏览器
│   ├── config.py              # 配置：加载 .env，路径 / 接口 / 下载参数
│   ├── routes/                # Web 路由层（按业务域拆分）
│   │   ├── auth.py            # 登录、退出、用户信息、Cookie 导入/导出、剪贴板
│   │   ├── videos.py          # 作品 / 喜欢 / 收藏 / 关注 / 播放代理
│   │   ├── downloads.py       # 下载任务、状态查询、历史记录
│   │   ├── favorites.py       # 收藏博主
│   │   ├── settings.py        # 下载目录设置、目录选择、打开下载目录、清理缓存
│   │   ├── url_download.py    # 视频链接（M3U8）解析与下载任务接口
│   │   └── static.py          # 前端静态资源与本地视频文件托管
│   ├── api/                   # 抖音接口请求层
│   │   ├── client.py          # 请求签名、通用 HTTP 请求、视频流代理
│   │   └── douyin.py          # 作品、喜欢、收藏、关注、视频详情接口封装
│   ├── core/                  # 核心业务层
│   │   ├── auth.py            # Selenium 扫码登录与 Cookie 管理
│   │   ├── android_login.py   # Android 端 WebView 登录桥接（替代 Selenium）
│   │   ├── videos.py          # 视频列表解析、日期格式化、作者目录与文件命名
│   │   ├── m3u8.py            # M3U8 解析、分片并发下载、AES-128 解密、ffmpeg 合并转 MP4
│   │   └── downloader.py      # 并发下载、任务状态、去重判断、临时文件与历史记录
│   └── tools/                 # 通用工具层
│       ├── logger.py          # 日志初始化
│       ├── storage.py         # 设置 / 历史 / 收藏持久化、下载目录权限检测
│       └── cookies.py         # cookies.txt 读写、Cookie 字符串解析
├── frontend/                  # 前端源码（Vite + React + TypeScript）
│   ├── src/
│   │   ├── App.tsx            # 根组件：菜单路由、状态管理、下载轮询
│   │   ├── components/        # 页面与业务组件（Fetch/Likes/Following/Favorites/Downloads/History/Settings/UrlDownload/MediaGallery 等）
│   │   ├── components/ui/     # shadcn 风格基础组件
│   │   ├── hooks/             # 主题、移动端检测、视口尺寸
│   │   └── lib/               # API 封装、类型定义、工具函数
│   └── dist/                  # 前端构建产物（构建后生成，不入库）
├── android/                   # Android 独立打包工程（Chaquopy + WebView，不影响桌面端）
│   ├── app/build.gradle.kts   # Chaquopy 配置、pip 依赖、前端/后端源码同步任务
│   ├── app/src/main/java/...  # MainActivity（启动后端 + WebView）、LoginActivity（应用内桌面模式登录）、AndroidHost（剪贴板等原生能力）
│   ├── app/src/main/python/   # android_main.py（入口）、android_bridge.py（原生桥接）
│   ├── app/src/main/res/      # 图标、主题、字符串
│   └── start_emulator.py      # 一键启动 Pixel 7 模拟器并校正窗口位置（见下文）
├── electron/
│   └── main.js                # Electron 主进程：启动/停止后端、创建桌面窗口
├── drivers/                   # 本地 chromedriver（不入库，需自行放置）
├── downloads/                 # 默认下载目录（不入库，自动创建）
├── dist/                      # 打包中间产物：dist/backend/app.dist（Nuitka 后端）
├── release/                   # electron-builder 安装包 / Android APK 输出（构建后生成，不入库）
├── .env.example               # 环境变量模板
├── pyproject.toml             # Python 依赖定义
├── uv.lock                    # uv 锁文件
├── package.json               # Electron / electron-builder 配置与依赖
├── Makefile                   # 常用命令入口
├── start.bat                  # Windows 浏览器模式一键启动脚本
├── build.bat                  # Windows 安装包打包脚本
├── icon.ico / icon.svg        # 应用图标
└── README.md
```

## 快速开始

### 环境要求

- Windows 10/11
- Python 3.13+（参考 `.python-version`）
- [uv](https://docs.astral.sh/uv/)（推荐方式）
- Node.js 20+ 与 npm（构建前端 / Electron）
- Google Chrome（扫码登录使用）

### 1. 安装依赖

```bash
# 安装 Python 依赖 + 前端依赖 + Electron 依赖
make install

# 或者分别执行
uv sync
cd frontend && npm install
cd .. && npm install
```

### 2. 配置环境变量

```bash
# 复制模板，按需修改
cp .env.example .env
```

常用配置项：

| 变量                        | 说明                                     | 默认值                                        |
| --------------------------- | ---------------------------------------- | --------------------------------------------- |
| `APP_HOST` / `APP_PORT`     | 服务监听地址与端口                       | `0.0.0.0` / `5001`                            |
| `APP_URL`                   | 启动后自动打开的地址                     | `http://127.0.0.1:5001`                       |
| `DEFAULT_DOWNLOAD_DIR`      | 默认下载目录                             | `downloads`                                   |
| `CHROMEDRIVER_PATH`         | chromedriver 路径                        | `drivers/chromedriver-win64/chromedriver.exe` |
| `DOUYIN_LOGIN_TIMEOUT`      | 扫码登录等待超时（秒）                   | `180`                                         |
| `DOWNLOAD_MAX_CONCURRENCY`  | 最大并发下载数                           | `5`                                           |
| `DOWNLOAD_CHUNK_SIZE`       | 下载分块大小（字节）                     | `524288`                                      |
| `DOWNLOAD_TIMEOUT`          | 下载超时（秒）                           | `30`                                          |
| `M3U8_SEGMENT_CONCURRENCY`  | M3U8 分片并发下载数                      | `8`                                           |
| `M3U8_MAX_RETRIES`          | M3U8 分片失败重试次数                    | `3`                                           |
| `M3U8_REQUEST_TIMEOUT`      | M3U8 请求超时（秒）                      | `30`                                          |
| `M3U8_MAX_CONCURRENT_TASKS` | 同时进行的 M3U8 任务数                   | `2`                                           |
| `FFMPEG_PATH`               | 指定系统 ffmpeg 路径（默认使用内置版本） | 空                                            |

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

桌面端开发模式（Electron 窗口 + 本地 Python 后端）：

```bash
make app
# 或先执行 make build，再运行 npm start
```

### 4. 打包 Windows 安装包

打包流程分为三步：

1. **前端（React + Vite）**：`npm run build` 生成 `frontend/dist`
2. **后端（Nuitka）**：将 FastAPI 后端编译为 standalone 目录 `dist/backend/app.dist/`，并内置 `frontend/dist` 与 `drivers/`
3. **桌面端与安装包（Electron + electron-builder）**：将 Electron 主进程与 Nuitka 后端打包为 NSIS 安装包，输出到 `release/DouyinDownloader-Setup-<version>.exe`

```bash
# 方式一：Makefile（推荐，自动依次执行前端 -> Nuitka -> electron-builder）
make installer

# 也可分步执行
make build       # 仅构建前端
make backend     # 用 Nuitka 构建后端 standalone 目录
make installer   # 用 electron-builder 生成安装包

# 方式二：双击 build.bat
```

说明：

- `nuitka` 声明在 `pyproject.toml` 的 `dev` 依赖组中；`electron` 与 `electron-builder` 声明在根目录 `package.json` 的 `devDependencies` 中，执行 `make install`（或 `uv sync && npm install`）后即可使用。
- `icon.ico` 用作后端 exe 图标；`electron/app-icon.png`（256×256，由 `icon.ico` 生成）用作 Electron 与安装包图标；`electron-builder` 的配置位于根目录 `package.json` 的 `build` 字段。
- 首次打包需要联网：Nuitka 会自动下载 Zig 工具链（命令已带 `--assume-yes-for-downloads`），Electron 与 electron-builder 会下载 Electron 运行时及 NSIS 打包工具。Nuitka 会将 Python 代码编译为机器码，首次构建耗时较长。
- 后端以 `--mode=standalone --windows-console-mode=disable` 构建，`electron-builder` 通过 `extraResources` 将 `dist/backend/app.dist` 复制到安装包的 `resources/backend/`。
- 安装后的桌面端由 Electron 自动选择空闲端口启动内置后端，并通过环境变量 `DOUYIN_DATA_DIR` 将 `.env`、`cookies.txt`、`settings.json`、`download_history.json`、`favorites.json`、`downloader.log`、`backend-stderr.log`、`downloads/` 保存到用户数据目录 `%APPDATA%\douyin-downloader-desktop`；浏览器模式与开发模式仍使用项目根目录。
- 仅生成免安装目录（`release/win-unpacked`）可执行 `npm run dist:dir`（需先运行 `make backend`）。

### 5. 打包 Android APK（Chaquopy 内嵌后端）

Android 端是独立工程（`android/`），**不会改动桌面端的构建与运行逻辑**：`make dev / run / app / backend / installer / dir`、`electron/`、Nuitka、electron-builder 配置均保持原样。

实现方式与桌面端一一对应：

| 桌面端                                      | Android 端                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Electron 窗口加载 `http://127.0.0.1:<端口>` | 原生 `MainActivity` 用 WebView 加载 `http://127.0.0.1:<端口>`                                                                                                                                                                                                                                                                   |
| Nuitka 打包的 FastAPI 后端                  | Chaquopy 在 APK 内嵌 Python 3.13 运行同一套 `src/` 后端（uvicorn，`loop=asyncio`、`http=h11`）                                                                                                                                                                                                                                  |
| Selenium + Chrome 扫码登录                  | 应用内 `LoginActivity` 以桌面模式（伪装 UA/`userAgentData` 等桌面特征）WebView 打开抖音网页版，加载后由原生侧轮询页面并注入真实触摸点开「登录」入口，自动弹出扫码登录框（无需手动点右上角「登录」），检测到 `sessionid` Cookie 后自动保存返回；登录弹窗另提供「粘贴 Cookie 导入」兜底入口（Android 专属，可一键读取系统剪贴板） |
| 下载到用户指定目录                          | 固定保存到公共目录 `Download/DouyinDownloader`（首次启动申请「所有文件访问权限」；未授权时退回应用专属目录 `Android/data/<包名>/files/downloads`）                                                                                                                                                                              |

构建前置要求：

- JDK 17（`make apk` 默认使用 `ANDROID_JAVA_HOME` 指定的 JDK，默认值见 `Makefile`，可用环境变量覆盖；不依赖系统的 `JAVA_HOME`）
- Android SDK：`platforms;android-35`、`build-tools;35.0.0`（写入 `android/local.properties` 的 `sdk.dir`，或设置 `ANDROID_HOME`）
- Python 3.13（Chaquopy 构建期需要，取自 PATH；Chaquopy 17.0 支持 3.13，依赖只装纯 Python 包：`fastapi 0.115` + `pydantic 1.10` + `uvicorn 0.58` + `python-dotenv`，不装 selenium / uvloop / httptools）
- Node 20+（先构建前端 `frontend/dist`）

```bash
# 一条命令：构建前端 -> Chaquopy 打包 -> 输出 release/DouyinDownloader-Android-debug.apk
make apk

# 打包 Android 正式包（release 签名）：输出 release/DouyinDownloader-Android-release.apk
# 首次运行会自动生成签名密钥 android/douyin-release.jks 与 android/key.properties（均不入库，请备份）
make apk-release

# 或分步执行
make build
cd android && "C:/path/to/jdk17/bin/java" -classpath gradle/wrapper/gradle-wrapper.jar org.gradle.wrapper.GradleWrapperMain releaseDebugApk

# 安装到已连接的设备/模拟器
adb install -r release/DouyinDownloader-Android-debug.apk
```

说明与限制：

- APK 同时包含 `arm64-v8a`（真机）与 `x86_64`（电脑模拟器），如需减小体积可在 `android/app/build.gradle.kts` 的 `abiFilters` 中删去不需要的 ABI；`make apk` 产物是 debug 签名，可直接安装；正式分发用 `make apk-release`，它读取 `android/key.properties` 做 release 签名（首次运行自动生成密钥，也可手动填写自己的 keystore 路径/密码/别名），签名密钥与密码文件已加入 `.gitignore`，请自行备份（丢失后无法覆盖升级已安装版本）。
- Gradle Wrapper 的 `distributionUrl` 已指向腾讯镜像（`mirrors.cloud.tencent.com/gradle/gradle-8.9-bin.zip`），避免访问 `services.gradle.org` 卡住。
- 依赖下载与 Gradle 构建首次较慢；`android/local.properties` 与 `android/app/build/` 等产物已加入 `.gitignore`。
- 登录页由应用内 WebView 加载，若抖音对 WebView 环境出现验证码/风控，需要在登录页手动完成；Android 端没有桌面 Chrome/chromedriver。
- 「粘贴 Cookie 导入」（Android 登录弹窗内）：在电脑浏览器登录 douyin.com，打开开发者工具 Network 复制任一 `www.douyin.com` 请求的整行 `Cookie`，点「读取剪贴板」或手动粘贴后「导入登录」。后端会解析并校验 `sessionid` 与账号有效性，校验失败时不会覆盖原有登录态。
- 链接下载（M3U8/HLS）依赖 ffmpeg 合并分片：APK 已内置 Android 版 ffmpeg 可执行文件（`arm64-v8a` / `x86_64`，以 `libffmpeg_exec.so` 形式放在 `jniLibs`，安装后从 `nativeLibraryDir` 执行），启动时通过 `FFMPEG_PATH` 传给后端；对应许可证文件打包在 APK 的 `ffmpeg-licenses` 资源目录中（预编译来源：`mzgs/FFmpegX-Android` 的 FFmpeg 8.1.3 Android 原生构建）。普通视频/图文下载不依赖 ffmpeg。
- Android 端的数据文件（Cookie、历史、设置、日志）位于应用私有目录 `files/data`；「设置 -> 切换目录」在 Android 上不可用（目录固定）。

### 6. 运行 Android 模拟器（可选）

没有真机时可用电脑上的 Android 模拟器运行 APK（需已安装 Android SDK 的 `emulator` 与 `platforms;android-35` 系统镜像，如 `system-images;android-35;google_apis;x86_64`）：

```bash
# 创建 Pixel 7 AVD（已创建可跳过）
avdmanager create avd -n pixel7_api35 -k "system-images;android-35;google_apis;x86_64" -d pixel_7

# 启动模拟器并自动校正窗口位置（已处理 1920x1080 + 125% DPI 下窗口顶出屏幕的问题）
python android/start_emulator.py

# 安装 APK 到模拟器（首次安装后如无法写下载目录，需授予「所有文件访问权限」）
adb install -r release/DouyinDownloader-Android-debug.apk
adb shell appops set com.wen.douyin.downloader MANAGE_EXTERNAL_STORAGE allow
```

说明：

- 模拟器启动较慢，且首次启动后可能从快照恢复，若之前装过的 APK 不见了重新 `adb install` 即可。
- `start_emulator.py` 中的 SDK 路径 / AVD 名为本机默认值（`C:\Users\<用户>\.workbuddy\tools\android-sdk`、`pixel7_api35`），可按需修改脚本顶部常量。
- 可在桌面创建指向该脚本的快捷方式（`.bat` 调用 `pythonw.exe` 无窗口运行），双击即可启动模拟器。

### 清理构建产物

```bash
make clean
```

> `make clean` 只清理桌面端与 `frontend/dist` 产物；Android 产物可用 `cd android && ./gradlew clean` 清理。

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

### 通过视频链接下载（M3U8 → MP4）

1. 进入侧边栏「链接下载」页面，粘贴以 `.m3u8` 结尾的视频直链（或包含多清晰度的主播放列表链接）。
2. 可选：点击「解析」查看标题、时长、分片数、清晰度与加密方式；如需自定义文件名可在「保存文件名」中填写（无需写 `.mp4`）。
3. 点击「开始下载」，任务会经历「解析中 → 下载分片 → 合并转 MP4」，完成后自动保存为 `下载目录/链接下载/文件名.mp4`，并记入「获取记录」。
4. 部分站点有防盗链或需要登录鉴权，可在「高级选项」中填写 Referer / Cookie；失败的链接可点击「重试」。

## 后端接口一览

| 方法       | 路径                              | 说明                                                                     |
| ---------- | --------------------------------- | ------------------------------------------------------------------------ |
| GET        | `/api/user_info`                  | 当前登录用户信息                                                         |
| GET        | `/api/platform`                   | 返回当前运行平台（`desktop` / `android`，前端据此展示 Android 专属入口） |
| POST       | `/api/auto_login`                 | 启动扫码登录流程                                                         |
| POST       | `/api/cancel_login`               | 取消正在进行的登录                                                       |
| POST       | `/api/logout`                     | 退出登录并清理 Cookie                                                    |
| POST       | `/api/import_cookies`             | 粘贴 Cookie 字符串导入登录（校验 `sessionid` 与账号有效性）              |
| GET        | `/api/export_cookies`             | 导出当前 Cookie 字符串                                                   |
| POST       | `/api/clipboard`                  | 读取系统剪贴板内容（Android 专属，用于一键粘贴 Cookie）                  |
| POST       | `/api/fetch_videos`               | 获取博主作品 / 解析单个视频（`mode`: `user` / `single`）                 |
| GET        | `/api/favorite_videos`            | 当前账号的喜欢列表（`cursor` 翻页）                                      |
| GET        | `/api/collect_videos`             | 当前账号的收藏列表（`cursor` 翻页）                                      |
| GET        | `/api/following_list`             | 当前账号的关注列表（`max_time` 翻页）                                    |
| GET        | `/api/video_author/{video_id}`    | 从视频详情补取作者昵称与抖音号                                           |
| GET        | `/api/play/{video_id}`            | 视频播放代理（支持 Range）                                               |
| POST       | `/api/download`                   | 提交下载任务                                                             |
| POST       | `/api/download_status`            | 查询下载任务状态与进度                                                   |
| GET        | `/api/downloaded_file/{video_id}` | 获取本地已下载文件                                                       |
| GET        | `/api/history`                    | 下载历史                                                                 |
| POST       | `/api/clear_history`              | 清空下载历史                                                             |
| GET / POST | `/api/favorites`                  | 获取 / 添加收藏博主                                                      |
| DELETE     | `/api/favorites/{index}`          | 删除收藏博主                                                             |
| GET / POST | `/api/settings`                   | 读取 / 保存下载目录设置                                                  |
| POST       | `/api/browse_folder`              | 弹出系统目录选择框                                                       |
| POST       | `/api/open_downloads`             | 在资源管理器中打开下载目录                                               |
| POST       | `/api/open_path`                  | 打开文件所在目录并选中目标文件（Android 端打开所在文件夹）               |
| POST       | `/api/clear_cache`                | 清除下载历史与残留临时文件（不删除已下载的视频）                         |
| POST       | `/api/url_probe`                  | 解析 M3U8 链接（标题 / 时长 / 分片数 / 清晰度 / 加密方式）               |
| POST       | `/api/url_download`               | 创建 M3U8 下载任务（分片下载 → 合并 → 转 MP4）                           |
| POST       | `/api/url_download_status`        | 查询 M3U8 下载任务状态与进度                                             |

## 本地数据文件

以下文件在运行时自动生成，并已加入 `.gitignore`。浏览器模式与开发模式位于项目根目录；安装后的 Electron 桌面端位于 `%APPDATA%\douyin-downloader-desktop`（可通过环境变量 `DOUYIN_DATA_DIR` 覆盖）：

| 文件 / 目录             | 说明                                                                         |
| ----------------------- | ---------------------------------------------------------------------------- |
| `.env`                  | 本地环境配置                                                                 |
| `cookies.txt`           | 登录 Cookie                                                                  |
| `settings.json`         | 下载目录等设置                                                               |
| `download_history.json` | 下载历史                                                                     |
| `favorites.json`        | 收藏的博主列表                                                               |
| `downloader.log`        | 运行日志                                                                     |
| `backend-stderr.log`    | 桌面端后端 stderr 日志                                                       |
| `downloads/`            | 默认下载目录                                                                 |
| `drivers/`              | 本地 ChromeDriver（桌面端使用打包进 `resources/backend/drivers` 的内置版本） |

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

- 桌面端：关闭应用窗口即可，Electron 会自动结束后端进程（包括扫码登录打开的 Chrome）。
- 浏览器模式：关闭启动窗口或按 `Ctrl+C`；使用 `start.bat` 时关闭标题为 “Douyin Downloader” 的窗口。

### Q: Android 端打开登录页没有二维码 / 只显示验证码登录？

请确认 APK 为最新构建（已注入桌面 UA/`userAgentData` 伪装并把视口按 980px 布局），且等待页面加载完成（模拟器网络较慢，自动弹出扫码框可能需要 10~30 秒）。若仍无法弹出，可等待页面加载后手动点击右上角「登录」，或改用登录弹窗内的「粘贴 Cookie 导入」。

### Q: Android 端下载的文件保存在哪里？

默认保存到公共目录 `Download/DouyinDownloader`（首次启动需授予「所有文件访问权限」，授权后请强制停止应用再重新打开）；未授权时退回应用专属目录 `Android/data/com.wen.douyin.downloader/files/downloads`。

### Q: 模拟器窗口启动后跑到屏幕上方 / 显示不全？

使用 `python android/start_emulator.py` 启动模拟器，脚本会在窗口出现后按屏幕可用区域等比缩放并居中窗口。

## 免责声明

本工具仅供学习交流与个人备份使用，请勿用于商业用途或大规模抓取。下载的视频版权归原作者所有，使用者应遵守相关法律法规及平台规则，因使用不当产生的一切后果由使用者自行承担。

## 开源协议

本项目基于 [Apache License 2.0](LICENSE) 开源，Copyright 2026 wen。

- 你可以自由使用、修改、分发本项目（包括商业用途），但需保留版权声明与协议文本，并在修改过的文件中注明改动；
- 本项目按「现状」提供，不附带任何明示或暗示的担保，详见 [LICENSE](LICENSE)。

@echo off
cd /d "%~dp0"

echo Building...
echo.

echo [1/4] Building frontend...
pushd "%~dp0frontend"
call npm run build
if "%errorlevel%" neq "0" (
    echo [ERROR] Frontend build failed!
    popd
    pause
    exit /b 1
)
popd
echo.

echo [2/4] Building backend with Nuitka...
rem Keep dist\backend\app.build for incremental builds (unchanged modules reuse existing .o files).

set "ICON_OPT="
if exist "icon.ico" set "ICON_OPT=--windows-icon-from-ico=icon.ico"

rem Bundle ffmpeg (from imageio-ffmpeg) for URL/M3U8 download feature.
set "FFMPEG_OPT="
for %%F in (".venv\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-*.exe") do set "FFMPEG_EXE=%%~fF"
if defined FFMPEG_EXE set "FFMPEG_OPT=--include-data-files=%FFMPEG_EXE%=ffmpeg/ffmpeg.exe"
if not defined FFMPEG_EXE echo [WARN] ffmpeg binary not found, link download will need system ffmpeg.

set "NUITKA_FLAGS=--mode=standalone --windows-console-mode=disable --assume-yes-for-downloads --lto=no --python-flag=no_docstrings --output-dir=dist\backend --output-filename=douyin-backend.exe --include-data-dir=build\frontend-dist=frontend/dist --include-data-dir=drivers=drivers --include-data-files=drivers\chromedriver-win64\chromedriver.exe=drivers\chromedriver-win64\chromedriver.exe --nofollow-import-to=pydantic.v1 --nofollow-import-to=pydantic.mypy --nofollow-import-to=yaml --nofollow-import-to=watchfiles --nofollow-import-to=websockets --nofollow-import-to=wsproto --nofollow-import-to=uvicorn.protocols.websockets.websockets_sansio_impl --nofollow-import-to=uvicorn.protocols.websockets.websockets_impl --nofollow-import-to=uvicorn.protocols.websockets.wsproto_impl --nofollow-import-to=uvicorn.supervisors.watchfilesreload"
rem Snapshot frontend/dist before Nuitka: data files are copied after link, a concurrent vite build would remove hashed assets mid-copy.
if exist "build\frontend-dist" rmdir /s /q "build\frontend-dist"
mkdir "build\frontend-dist"
xcopy /e /i /q /y "frontend\dist\*" "build\frontend-dist\" >nul
if errorlevel 1 (
    echo [ERROR] Failed to snapshot frontend dist!
    pause
    exit /b 1
)
uv run nuitka %NUITKA_FLAGS% %ICON_OPT% %FFMPEG_OPT% src\app.py
if errorlevel 1 (
    echo [ERROR] Nuitka backend build failed!
    pause
    exit /b 1
)

if not exist "dist\backend\app.dist\douyin-backend.exe" (
    echo [ERROR] dist\backend\app.dist\douyin-backend.exe not found!
    pause
    exit /b 1
)
echo.

echo [3/4] Checking Electron dependencies...
if not exist "node_modules\electron\package.json" (
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install failed!
        pause
        exit /b 1
    )
)
echo.

echo [4/4] Building installer with electron-builder...
if exist "release" rmdir /s /q "release"
if exist "release\win-unpacked.tmp" (
    echo [ERROR] release\win-unpacked.tmp is locked by another program ^(e.g. VS Code / Explorer preview / antivirus^).
    echo         Close it, delete the release folder manually, then run the build again.
    pause
    exit /b 1
)
call npm run dist
if errorlevel 1 (
    echo [ERROR] electron-builder failed!
    pause
    exit /b 1
)

if exist "release\DouyinDownloader-Setup-*.exe" (
    echo Build complete!
    echo.
    echo Output: %~dp0release\DouyinDownloader-Setup-*.exe
    echo.
    pause
) else (
    echo [ERROR] Installer not found in release folder!
    pause
    exit /b 1
)

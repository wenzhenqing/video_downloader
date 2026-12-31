@echo off
cd /d "%~dp0"

echo Building...
echo.

echo [1/2] Building frontend...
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

echo [2/2] Building exe with Nuitka...
if exist "build" rmdir /s /q "build"
if exist "dist" rmdir /s /q "dist"

set "ICON_OPT="
if exist "icon.ico" set "ICON_OPT=--windows-icon-from-ico=icon.ico"

uv run nuitka --mode=onefile --windows-console-mode=disable --assume-yes-for-downloads --remove-output --output-dir=dist --output-filename=douyin.exe %ICON_OPT% --include-data-dir=frontend/dist=frontend/dist --include-data-dir=drivers=drivers src\app.py
if errorlevel 1 (
    echo [ERROR] Nuitka build failed!
    pause
    exit /b 1
)

if exist "dist\douyin.exe" (
    echo Build complete!
    echo.
    echo Output: %~dp0dist\douyin.exe
    echo.
    pause
) else (
    echo [ERROR] dist\douyin.exe not found!
    pause
    exit /b 1
)

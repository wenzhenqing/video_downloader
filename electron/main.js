const { app, BrowserWindow, dialog, shell } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");

let mainWindow = null;
let backendProcess = null;
let backendExit = null;
let isQuitting = false;

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function resolveBackend() {
  if (process.env.DOUYIN_BACKEND_EXE) {
    const exe = path.resolve(process.env.DOUYIN_BACKEND_EXE);
    return { command: exe, args: [], cwd: path.dirname(exe) };
  }

  if (app.isPackaged) {
    const exe = path.join(process.resourcesPath, "backend", "douyin-backend.exe");
    return { command: exe, args: [], cwd: path.dirname(exe) };
  }

  const root = path.resolve(__dirname, "..");
  const venvPython = path.join(root, ".venv", "Scripts", "python.exe");
  return {
    command: fs.existsSync(venvPython) ? venvPython : "python",
    args: [path.join(root, "src", "app.py")],
    cwd: root,
  };
}

function startBackend(port) {
  const { command, args, cwd } = resolveBackend();
  if (path.isAbsolute(command) && !fs.existsSync(command)) {
    throw new Error(`找不到后端程序：${command}`);
  }

  const env = {
    ...process.env,
    APP_HOST: "127.0.0.1",
    APP_PORT: String(port),
    APP_URL: `http://127.0.0.1:${port}`,
    DOUYIN_NO_BROWSER: "1",
  };
  if (app.isPackaged) {
    // 安装目录通常只读，数据统一保存到 Electron 的用户数据目录
    env.DOUYIN_DATA_DIR = app.getPath("userData");
  }

  const logDir = app.isPackaged ? app.getPath("userData") : path.resolve(__dirname, "..");
  fs.mkdirSync(logDir, { recursive: true });
  const stderrFd = fs.openSync(path.join(logDir, "backend-stderr.log"), "a");

  backendProcess = spawn(command, args, {
    cwd,
    env,
    windowsHide: true,
    stdio: ["ignore", "ignore", stderrFd],
  });
  fs.closeSync(stderrFd);

  backendProcess.on("error", (error) => {
    backendExit = { error };
  });
  backendProcess.on("exit", (code, signal) => {
    backendExit = backendExit || { code, signal };
    backendProcess = null;
    if (!isQuitting && mainWindow) {
      const detail = code === null ? `信号 ${signal}` : `退出码 ${code}`;
      dialog.showErrorBox(
        "后端服务已退出",
        `本地服务意外退出（${detail}），应用将关闭。\n请查看日志：${path.join(logDir, "backend-stderr.log")}`,
      );
      app.quit();
    }
  });
}

function waitForBackend(url, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;

  return new Promise((resolve, reject) => {
    const attempt = () => {
      if (isQuitting) {
        reject(new Error("应用正在退出"));
        return;
      }
      if (backendExit) {
        const detail = backendExit.error
          ? backendExit.error.message
          : `退出码 ${backendExit.code ?? "未知"}`;
        reject(new Error(`后端进程启动失败（${detail}）`));
        return;
      }

      let done = false;
      const retry = () => {
        if (done) return;
        done = true;
        if (Date.now() >= deadline) {
          reject(new Error("本地服务启动超时"));
        } else {
          setTimeout(attempt, 300);
        }
      };

      const req = http.get(`${url}/`, { timeout: 1500 }, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) {
          if (!done) {
            done = true;
            resolve();
          }
        } else {
          retry();
        }
      });
      req.on("error", retry);
      req.on("timeout", () => {
        req.destroy();
        retry();
      });
    };

    attempt();
  });
}

function loadingPage() {
  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <title>抖音视频下载器</title>
    <style>
      html, body { height: 100%; margin: 0; }
      body {
        display: flex;
        align-items: center;
        justify-content: center;
        background: #0b1220;
        color: #e2e8f0;
        font-family: "MiSans VF", "MiSans", system-ui, sans-serif;
      }
      /* From Uiverse.io by mrhyddenn - https://uiverse.io/mrhyddenn/black-bullfrog-16
         MIT License, Copyright (c) mrhyddenn */
      .startup-spinner {
        font-size: 28px;
        position: absolute;
        left: 0;
        right: 0;
        top: 0;
        bottom: 0;
        margin: auto;
        width: 1em;
        height: 1em;
      }
      .startup-spinner .startup-spinner-blade {
        position: absolute;
        left: 0.4629em;
        bottom: 0;
        width: 0.074em;
        height: 0.2777em;
        border-radius: 0.0555em;
        background-color: transparent;
        transform-origin: center -0.2222em;
        animation: startup-spinner-fade 1s infinite linear;
      }
      .startup-spinner .startup-spinner-blade:nth-child(1) { animation-delay: 0s; transform: rotate(0deg); }
      .startup-spinner .startup-spinner-blade:nth-child(2) { animation-delay: 0.083s; transform: rotate(30deg); }
      .startup-spinner .startup-spinner-blade:nth-child(3) { animation-delay: 0.166s; transform: rotate(60deg); }
      .startup-spinner .startup-spinner-blade:nth-child(4) { animation-delay: 0.249s; transform: rotate(90deg); }
      .startup-spinner .startup-spinner-blade:nth-child(5) { animation-delay: 0.332s; transform: rotate(120deg); }
      .startup-spinner .startup-spinner-blade:nth-child(6) { animation-delay: 0.415s; transform: rotate(150deg); }
      .startup-spinner .startup-spinner-blade:nth-child(7) { animation-delay: 0.498s; transform: rotate(180deg); }
      .startup-spinner .startup-spinner-blade:nth-child(8) { animation-delay: 0.581s; transform: rotate(210deg); }
      .startup-spinner .startup-spinner-blade:nth-child(9) { animation-delay: 0.664s; transform: rotate(240deg); }
      .startup-spinner .startup-spinner-blade:nth-child(10) { animation-delay: 0.747s; transform: rotate(270deg); }
      .startup-spinner .startup-spinner-blade:nth-child(11) { animation-delay: 0.83s; transform: rotate(300deg); }
      .startup-spinner .startup-spinner-blade:nth-child(12) { animation-delay: 0.913s; transform: rotate(330deg); }
      @keyframes startup-spinner-fade {
        0% { background-color: #69717d; }
        100% { background-color: transparent; }
      }
    </style>
  </head>
  <body>
    <div class="startup-spinner">
      <div class="startup-spinner-blade"></div>
      <div class="startup-spinner-blade"></div>
      <div class="startup-spinner-blade"></div>
      <div class="startup-spinner-blade"></div>
      <div class="startup-spinner-blade"></div>
      <div class="startup-spinner-blade"></div>
      <div class="startup-spinner-blade"></div>
      <div class="startup-spinner-blade"></div>
      <div class="startup-spinner-blade"></div>
      <div class="startup-spinner-blade"></div>
      <div class="startup-spinner-blade"></div>
      <div class="startup-spinner-blade"></div>
    </div>
  </body>
</html>`;
}

function createWindow() {
  const devIcon = path.join(__dirname, "..", "icon.ico");
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#0b1220",
    icon: fs.existsSync(devIcon) ? devIcon : undefined,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  mainWindow.once("ready-to-show", () => {
    if (mainWindow) mainWindow.show();
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  mainWindow.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(loadingPage()));
}

function stopBackend() {
  const child = backendProcess;
  backendProcess = null;
  if (!child || !child.pid || child.exitCode !== null) return;

  if (process.platform === "win32") {
    // /T 同时结束 Nuitka 后端及其派生的子进程（如扫码登录打开的 Chrome）
    const killer = spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      windowsHide: true,
      stdio: "ignore",
    });
    killer.on("error", () => {
      try {
        child.kill();
      } catch {
        // ignore
      }
    });
  } else {
    child.kill("SIGTERM");
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    createWindow();
    try {
      const port = process.env.DOUYIN_PORT
        ? Number(process.env.DOUYIN_PORT)
        : await getFreePort();
      const url = `http://127.0.0.1:${port}`;
      startBackend(port);
      await waitForBackend(url);
      if (!mainWindow || isQuitting) return;
      await mainWindow.loadURL(url);
    } catch (error) {
      if (!isQuitting) {
        dialog.showErrorBox(
          "启动失败",
          `无法启动抖音视频下载器：\n${error instanceof Error ? error.message : String(error)}`,
        );
        app.quit();
      }
    }
  });

  app.on("window-all-closed", () => {
    app.quit();
  });

  app.on("before-quit", () => {
    isQuitting = true;
    stopBackend();
  });
  app.on("will-quit", () => {
    stopBackend();
  });
}

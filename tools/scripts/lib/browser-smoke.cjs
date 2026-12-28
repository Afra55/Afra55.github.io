"use strict";

/** 浏览器冒烟公共件：静态服务器、puppeteer-core 获取、Chrome 路径 */
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { execSync } = require("child_process");

const ROOT = path.resolve(__dirname, "../../..");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
};

function startServer() {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    const rel = urlPath === "/" ? "/tools/index.html" : urlPath;
    const file = path.join(ROOT, rel.replace(/^\//, ""));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    const ext = path.extname(file);
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(fs.readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

async function getPuppeteer() {
  try {
    return require("puppeteer-core");
  } catch (_) {
    const dir = os.tmpdir();
    installPuppeteerCore(dir);
    return require(path.join(dir, "node_modules", "puppeteer-core"));
  }
}

/** 运行时装 puppeteer-core：走网络，容易偶发失败 → 重试 3 次 + 优先用 npm 缓存 */
function installPuppeteerCore(dir) {
  let lastErr;
  for (let i = 1; i <= 3; i++) {
    try {
      execSync("npm install --no-save --prefer-offline puppeteer-core@25", {
        stdio: "pipe",
        cwd: dir,
        env: { ...process.env, npm_config_fetch_retries: "5", npm_config_fetch_retry_maxtimeout: "60000" },
      });
      return;
    } catch (e) {
      lastErr = e;
      console.log(`smoke: puppeteer-core 安装第 ${i} 次失败，重试…`);
    }
  }
  throw lastErr;
}

function chromePath() {
  const cands = [
    process.env.DEVTOOLS_CHROME_PATH,
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome-stable",
    "/usr/bin/google-chrome",
    "/usr/local/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].filter(Boolean);
  return cands.find((p) => {
    try {
      return fs.existsSync(p);
    } catch (_) {
      return false;
    }
  });
}

module.exports = { ROOT, startServer, getPuppeteer, chromePath };

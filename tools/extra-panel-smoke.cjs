#!/usr/bin/env node
"use strict";

/**
 * 浏览器冒烟：extra-kit 初始化 + extra-panels 按钮绑定（二维码 / UUID / Hash）
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
if (!fs.existsSync(path.join(ROOT, "tools/index.html"))) {
  throw new Error(`extra-panel-smoke: bad ROOT ${ROOT}`);
}

// 跨平台 Chrome/Edge 探测；找不到就跳过（不判失败），可用 DEVTOOLS_CHROME_PATH 指定
const CHROME_CANDIDATES = [
  process.env.DEVTOOLS_CHROME_PATH,
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome-stable",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
].filter(Boolean);

function findChrome() {
  return CHROME_CANDIDATES.find((p) => {
    try {
      return fs.existsSync(p);
    } catch (_) {
      return false;
    }
  });
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
};

function startServer() {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    let rel = urlPath === "/" ? "/tools/index.html" : urlPath;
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

function serverPort(server) {
  const addr = server.address();
  return typeof addr === "object" && addr ? addr.port : 8772;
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
      console.log(`extra-panel-smoke: puppeteer-core 安装第 ${i} 次失败，重试…`);
    }
  }
  throw lastErr;
}

async function openPage(browser, hash, port) {
  const toolId = String(hash || "").replace(/^#/, "");
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => {
    try {
      localStorage.removeItem("devtools-tool-last-v1");
      sessionStorage.removeItem("devtools-tool-last-session-v1");
    } catch (_) {}
  });
  await page.setViewport({ width: 1280, height: 900 });
  const url = `http://127.0.0.1:${port}/tools/index.html${hash}`;
  await page.goto(url, {
    waitUntil: "load",
    timeout: 120000,
  });
  await page.waitForFunction(() => Boolean(window.DevToolsNav), { timeout: 60000 });
  await page.evaluate(async () => {
    await window.DevToolsNav.whenRouteSettled();
  });
  const ok = await page
    .waitForFunction(
      (id) => Boolean(document.querySelector(`#${id}.tool-panel.is-workspace-active`)),
      { timeout: 120000 },
      toolId
    )
    .then(() => true)
    .catch(() => false);
  if (!ok) {
    throw new Error(`panel not active: ${toolId}`);
  }
  // 加载条可能延迟显示，不能只靠 !is-tool-assets-loading；须等懒加载真正就绪
  // 启动遮罩未退时 Puppeteer click 会点到 overlay，须等 is-done / 移除
  try {
    await page.waitForFunction(
      (id) => {
        if (!window.__devtoolsBootReady) return false;
        const boot = document.getElementById("devtools-boot-overlay");
        if (boot && !boot.classList.contains("is-done")) return false;
        if (!window.DevToolsLazy?.isToolReady?.(id)) return false;
        if (!window.__devtoolsExtraCore || !window.DevToolsExtraKit?.$) return false;
        if (document.querySelector(`#${id}.is-tool-assets-loading`)) return false;
        if (document.querySelector(`#${id}[aria-busy="true"]`)) return false;
        return true;
      },
      { timeout: 120000 },
      toolId
    );
  } catch (err) {
    const state = await page.evaluate((id) => ({
      boot: Boolean(window.__devtoolsBootReady),
      overlay: document.getElementById("devtools-boot-overlay")?.className || "",
      ready: Boolean(window.DevToolsLazy?.isToolReady?.(id)),
      extra: Boolean(window.__devtoolsExtraCore),
      kit: Boolean(window.DevToolsExtraKit?.$),
      loading: Boolean(document.querySelector(`#${id}.is-tool-assets-loading`)),
      busy: document.querySelector(`#${id}`)?.getAttribute("aria-busy") || "",
    }), toolId).catch(() => null);
    throw new Error(`${toolId} 未就绪：${JSON.stringify(state)}；${err.message || err}`);
  }
  return page;
}

  async function testQrcode(page) {
    // 面板默认不再预填内容（原来是默认值，现在是 placeholder）→ 先输入文本再生成
    await page.evaluate(() => {
      const t = document.getElementById("qr-text");
      if (t) {
        t.value = "https://afra55.github.io/tools/";
        t.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    await page.click("#qr-gen");
    await page.waitForFunction(
      () => {
        const n = document.querySelector("#qr-box-wrap")?.children?.length || 0;
        const meta = document.querySelector("#qr-meta")?.textContent || "";
        return n > 0 && /已生成/.test(meta);
      },
      { timeout: 120000 }
    );
  }

async function testUuid(page) {
  await page.waitForFunction(
    () => {
      const lines = String(document.querySelector("#uuid-out")?.value || "")
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      return (
        lines.length > 0 &&
        lines.every((line) =>
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(line)
        )
      );
    },
    { timeout: 30000 }
  );
}

async function testHash(page) {
  await page.evaluate(() => {
    const el = document.querySelector("#hash-input");
    if (el) el.value = "hello";
  });
  await page.click("#hash-run");
  await page.waitForFunction(
    () => /^[0-9a-f]{32}$/i.test(document.querySelector("#hash-md5")?.textContent || ""),
    { timeout: 30000 }
  );
}

async function runSuite(puppeteer, chrome, port) {
  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: true,
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
  });
  try {
    const qPage = await openPage(browser, "#qrcode", port);
    await testQrcode(qPage);
    await qPage.close();

    const uPage = await openPage(browser, "#uuid", port);
    await testUuid(uPage);
    await uPage.close();

    const hPage = await openPage(browser, "#hash", port);
    await testHash(hPage);
    await hPage.close();
  } finally {
    await browser.close().catch(() => {});
  }
}

async function main() {
  const chrome = findChrome();
  if (!chrome) {
    console.log("extra-panel-smoke SKIP: 未找到 Chrome/Edge（可用 DEVTOOLS_CHROME_PATH 指定）");
    return;
  }
  let puppeteer;
  try {
    puppeteer = await getPuppeteer();
  } catch (err) {
    console.log(`extra-panel-smoke SKIP: puppeteer-core 不可用（${err.message || err}）`);
    return;
  }
  const server = await startServer();
  const port = serverPort(server);
  try {
    try {
      await runSuite(puppeteer, chrome, port);
    } catch (err) {
      // CI 上偶发等满 120s；本地同一提交能过。超时再跑一遍，仍失败才判红。
      if (!/Waiting failed|未就绪/.test(String(err.message || err))) throw err;
      console.log(`extra-panel-smoke: 首次超时，重试一次（${err.message || err}）`);
      await runSuite(puppeteer, chrome, port);
    }
    console.log("extra-panel-smoke ok (qrcode, uuid, hash)");
  } finally {
    await new Promise((r) => server.close(r));
  }
}

main().catch((err) => {
  console.error("extra-panel-smoke FAIL:", err.message || err);
  process.exit(1);
});

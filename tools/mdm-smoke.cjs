#!/usr/bin/env node
"use strict";

/**
 * Markdown 文档管理（mdm）浏览器冒烟：
 * 进入本地存储模式 → 新建 → 编辑 → 保存 → 列表 → 搜索 → 预览 → 无 pageerror
 * 找不到 Chrome/Edge 或 puppeteer 时 SKIP（不判失败）。
 */

const fs = require("fs");
const path = require("path");
const os = require("os");
const { execSync } = require("child_process");
const { startServer, getPuppeteer, chromePath } = require("./scripts/lib/browser-smoke.cjs");

const ROOT = path.resolve(__dirname, "..");
const TOOLS = path.join(ROOT, "tools");

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function staticChecks() {
  execSync("node --check tools/extra-panels/mdm.js", { cwd: ROOT, stdio: "inherit" });
  execSync("node --check tools/lib/mdm-pure.js", { cwd: ROOT, stdio: "inherit" });
  execSync("node --check tools/lib/md-figure.js", { cwd: ROOT, stdio: "inherit" });
  execSync("node --check tools/lib/doc-quality-router.js", { cwd: ROOT, stdio: "inherit" });
  execSync("node tools/test/doc-quality-router.test.js", { cwd: ROOT, stdio: "inherit" });
  const html = fs.readFileSync(path.join(TOOLS, "panels/mdm.html"), "utf8");
  const js = fs.readFileSync(path.join(TOOLS, "extra-panels/mdm.js"), "utf8");
  const registry = fs.readFileSync(path.join(TOOLS, "registry/tools.json"), "utf8");
  const lazy = fs.readFileSync(path.join(TOOLS, "lib/lazy-scripts.js"), "utf8");
  const oss = fs.readFileSync(path.join(TOOLS, "lib/oss-deps.js"), "utf8");
  const manifest = JSON.parse(fs.readFileSync(path.join(TOOLS, "panels/manifest.json"), "utf8"));

  assert(html.includes('id="mdm"'), "panel id");
  assert(html.includes('id="mdm-use-idb"') && html.includes('id="mdm-pick-dir"'), "mode buttons");
  assert(html.includes('id="mdm-editor"') && html.includes('id="mdm-preview"'), "editor/preview");
  assert(html.includes('id="mdm-modal"'), "modal host");
  assert(html.includes('role="listbox"'), "list aria role");
  // 路径引导：老用户未记住本机路径时的顶栏条 + 本机选目录
  assert(html.includes('id="mdm-path-banner"') && html.includes('id="mdm-path-pick"'), "path banner");
  assert(html.includes('id="mdm-path-paste"'), "path paste button");
  // 面板头不应再有「文档互转」引流句（只留标题）
  assert(!/批量任意格式[\s\S]*文档互转/.test(html), "mdm head should not link to docfmt");
  assert(js.includes("DevToolsMdmPure") && js.includes("buildLibraryZip"), "js core");
  assert(js.includes("DevToolsDocQualityRouter") || lazy.includes("docquality"), "quality router wired");
  assert(lazy.includes("doc-quality-router.js"), "lazy docquality");
  assert(js.includes("capturePreviewAsOnePng"), "png one-shot stitch");
  assert(js.includes("bindPreviewImgLightbox") && js.includes("mdm-lightbox"), "preview img lightbox");
  assert(js.includes("mdm-mermaid-zoom") && js.includes("openMermaidLightbox"), "mermaid zoom badge");
  assert(js.includes("function ensureMermaidStage"), "mermaid offscreen stage");
  assert(/mermaid\.render\(\s*id\s*,\s*src\s*,\s*stage\s*\)/.test(js), "mermaid.render must pass stage container");
  assert(lazy.includes('"mdfigure"') && lazy.includes("./lib/md-figure.js"), "md-figure wired");
  assert(!js.includes("ensureMermaidBodyGuard") && !js.includes("cloakMermaidTempNode"), "no flash-hide body guard");
  assert(js.includes("exportLightbox") && js.includes("rasterizeSvgMarkupHtml2Canvas"), "lightbox download + doc export raster");
  assert(js.includes("e.detail > 1"), "dblclick should not reopen img tools");
  assert(js.includes("ensureDirPathGuided") && js.includes("pickAndRememberAbsDir"), "path remember guide");
  assert(js.includes("pickLocalDir"), "bridge pickLocalDir wired");
  assert(!js.includes("revealMdmDoc("), "mdm should not call disk-scan revealMdmDoc");
  assert(registry.includes('"Markdown 文档管理"'), "registry meta");
  assert(/mdm:\s*"\.\/extra-panels\/mdm\.js"/.test(lazy), "TOOL_FILES");
  assert(lazy.includes('"mdmpure"'), "mdmpure vendor");
  assert(oss.includes("CodeMirror 6") && oss.includes("Mermaid"), "oss-deps");
  assert(manifest.panels.some((p) => p.id === "mdm"), "manifest");
  const css = fs.readFileSync(path.join(TOOLS, "styles/panels/mdm.css"), "utf8");
  assert(css.includes(".mdm-lightbox"), "lightbox css");
  assert(css.includes(".mdm-mermaid-zoom") && css.includes(".mdm-lightbox-dl"), "mermaid zoom + download css");
  assert(css.includes(".mdm-path-banner"), "path banner css");
  assert(!/#mdm \.markdown-body img:not\(\.mdm-img-missing\)\s*\{\s*cursor:\s*zoom-in/.test(css), "no zoom-in cursor");
  const bridgeTok = fs.readFileSync(path.join(TOOLS, "lib/bridge-token.js"), "utf8");
  assert(bridgeTok.includes("pickLocalDir") && bridgeTok.includes("/local/pick-dir"), "bridge-token pick-dir");
  const adb = fs.readFileSync(path.join(TOOLS, "adb-bridge/server.js"), "utf8");
  assert(/const BRIDGE_VERSION = "0\.9\.\d+"/.test(adb), "adb bridge version");
  assert(adb.includes('"/local/pick-dir"') && adb.includes("local-pick-dir"), "unified pick-dir route");
}

const TITLE = "冒烟文档 A";
const BODY = "第一行 hello\n\n- [ ] 待办一\n- [x] 待办二\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n```mermaid\nflowchart TD\n  A[开始] --> B[结束]\n```";

async function browserChecks() {
  const executablePath = chromePath();
  if (!executablePath) {
    console.log("mdm-smoke SKIP: 未找到 Chrome/Edge（可用 DEVTOOLS_CHROME_PATH 指定）");
    return;
  }
  let puppeteer;
  try {
    puppeteer = await getPuppeteer();
  } catch (err) {
    console.log(`mdm-smoke SKIP: puppeteer-core 不可用（${err.message || err}）`);
    return;
  }
  const server = await startServer();
  const port = server.address().port;
  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath,
      headless: true,
      args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    });
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      try {
        localStorage.removeItem("devtools-tool-last-v1");
        sessionStorage.removeItem("devtools-tool-last-session-v1");
      } catch (_) {}
    });
    await page.setViewport({ width: 1400, height: 950 });
    const errors = [];
    page.on("pageerror", (err) => errors.push(String(err.message || err)));
    await page.goto(`http://127.0.0.1:${port}/tools/index.html#mdm`, {
      waitUntil: "load",
      timeout: 90000,
    });
    await page.waitForFunction(() => Boolean(window.DevToolsNav), { timeout: 30000 });
    await page.evaluate(async () => {
      await window.DevToolsNav.whenRouteSettled();
    });
    await page.waitForFunction(
      () => Boolean(document.querySelector("#mdm.tool-panel.is-workspace-active")),
      { timeout: 90000 }
    );
    await page.waitForFunction(
      () => window.DevToolsLazy?.isToolReady?.("mdm") && Boolean(window.DevToolsMdmPure),
      { timeout: 90000 }
    );
    // 等启动遮罩退场 + 懒加载结束，否则点击会被 overlay 吃掉
    await page.waitForFunction(
      () => {
        if (!window.__devtoolsBootReady) return false;
        const boot = document.getElementById("devtools-boot-overlay");
        if (boot && !boot.classList.contains("is-done")) return false;
        if (document.querySelector("#mdm.is-tool-assets-loading")) return false;
        if (document.querySelector('#mdm[aria-busy="true"]')) return false;
        return Boolean(document.getElementById("mdm-use-idb"));
      },
      { timeout: 90000 }
    );

    // 1) 进入本地存储模式（二次确认弹窗）
    await page.click("#mdm-use-idb");
    await page.waitForSelector('#mdm-modal:not([hidden]) [data-cf="yes"]', { timeout: 10000 });
    await page.click('#mdm-modal [data-cf="yes"]');
    await page.waitForFunction(
      () => {
        const layout = document.getElementById("mdm-layout");
        const nb = document.getElementById("mdm-new");
        return layout && !layout.hidden && nb && !nb.disabled;
      },
      { timeout: 30000 }
    );

    // 2) 新建 + 命名（空库进入时已自动新建一篇，直接用；否则点新建）
    console.log("STEP new");
    // 等自动打开/自动新建落定（空库会自动建一篇，避免与下面的新建重复）
    await page
      .waitForFunction(() => document.querySelectorAll("#mdm-list [data-id]").length > 0, { timeout: 15000 })
      .catch(() => {});
    const preCount = await page.$$eval("#mdm-list [data-id]", (els) => els.length);
    if (preCount === 0) await page.click("#mdm-new");
    await page.click("#mdm-title", { count: 3 });
    await page.keyboard.type(TITLE);
    console.log("STEP new:typed");
    await page.waitForFunction(
      (t) => (document.querySelector("#mdm-list")?.textContent || "").includes(t),
      { timeout: 15000 },
      TITLE
    );
    console.log("STEP title-ok");

    // 3) 编辑正文（CM6）：用一次性插入避开自动续行对表格的干扰
    await page.click("#mdm-editor .cm-content");
    await page.evaluate((body) => {
      const ed = document.querySelector("#mdm-editor .cm-content");
      ed.focus();
      document.execCommand("insertText", false, body);
    }, BODY);
    console.log("STEP body-typed");
    await page.waitForFunction(
      (b) => (document.querySelector("#mdm-editor .cm-content")?.innerText || "").includes(b),
      { timeout: 15000 },
      "第一行 hello"
    );
    console.log("STEP body-ok");

    // 4) 保存（自动保存 1.8s 后应写入；按钮此时可能已因保存完而置灰）
    await page.waitForFunction(
      () => /已保存|自动保存/.test(document.getElementById("mdm-save-status")?.textContent || ""),
      { timeout: 30000 }
    );
    console.log("STEP saved");

    // 5) 列表
    const listCount = await page.$$eval("#mdm-list [data-id]", (els) => els.length);
    assert(listCount === 1, `list count ${listCount}`);

    // 6) 搜索浮层：全库搜标题/正文，出结果（标题 + 命中片段），列表本身不被筛选
    await page.click("#mdm-search-toggle");
    await page.waitForSelector("#mdm-search-modal:not([hidden]) #mdm-search", { timeout: 10000 });
    await page.click("#mdm-search");
    await page.keyboard.type("冒烟文档");
    await page.waitForFunction(
      () => {
        const hits = document.querySelectorAll("#mdm-search-results [data-sr]").length;
        const meta = document.getElementById("mdm-search-meta")?.textContent || "";
        return hits === 1 && /匹配\s*1\s*篇/.test(meta);
      },
      { timeout: 20000 }
    );
    console.log("STEP search-hit");
    const listAfterSearch = await page.$$eval("#mdm-list [data-id]", (els) => els.length);
    assert(listAfterSearch === 1, `list should stay unfiltered, got ${listAfterSearch}`);
    await page.click("#mdm-search", { count: 3 });
    await page.keyboard.type("zzz不存在zzz");
    await page.waitForFunction(
      () => /无匹配/.test(document.getElementById("mdm-search-results")?.textContent || ""),
      { timeout: 20000 }
    );
    console.log("STEP search-empty");
    await page.keyboard.press("Escape");
    await page.evaluate(() => {
      const s = document.getElementById("mdm-search");
      if (s) {
        s.value = "";
        s.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });

    // 7) 预览：正文 + 任务列表复选框可点击
    await page.click("#mdm-mode-preview");
    await page.waitForFunction(
      () => (document.querySelector("#mdm-preview")?.textContent || "").includes("第一行 hello"),
      { timeout: 20000 }
    );
    const taskCbs = await page.$$eval("#mdm-preview input.mdm-task-cb", (els) => els.length);
    assert(taskCbs === 2, `task checkboxes ${taskCbs}`);
    assert(
      (await page.$$eval("#mdm-preview input.mdm-task-cb", (els) => els.filter((e) => e.disabled).length)) === 0,
      "task checkboxes should be clickable"
    );
    assert(
      (await page.$$eval("#mdm-preview table", (els) => els.length)) >= 1,
      "table should render in preview"
    );
    // Mermaid 需懒加载 5MB vendor，给足时间
    await page.waitForFunction(() => Boolean(document.querySelector("#mdm-preview .mdm-mermaid svg")), {
      timeout: 60000,
    });
    const mermaidZoom = await page.evaluate(async () => {
      const P = window.DevToolsMdmPure;
      const wrap = document.querySelector("#mdm-preview .mdm-mermaid");
      const svg = wrap?.querySelector("svg");
      const btn = wrap?.querySelector(".mdm-mermaid-zoom");
      if (!wrap || !btn || !svg) return { ok: false, reason: "zoom badge missing" };
      btn.click();
      const dlg = document.getElementById("mdm-lightbox");
      const open = Boolean(dlg && dlg.open);
      if (!open) return { ok: false, reason: "lightbox not open from badge" };
      // 双 rAF 灌入：等活 SVG 出现
      const host = dlg.querySelector("#mdm-lightbox-svghost");
      const waitStart = Date.now();
      while (Date.now() - waitStart < 5000) {
        if (host && !host.hidden && host.querySelector("svg")) break;
        await new Promise((r) => setTimeout(r, 16));
      }
      // 预览是 SVG 就只下 SVG：按钮写明格式、点了直接下，不展开格式菜单
      const dlSum = dlg.querySelector("#mdm-lightbox-dl-sum");
      if (dlSum?.textContent !== "下载 SVG") return { ok: false, reason: "download label", text: dlSum?.textContent };

      const liveSvg = host?.querySelector("svg");
      if (!host || host.hidden || !liveSvg) {
        return { ok: false, reason: "live svg host missing" };
      }
      const cs = getComputedStyle(host);
      if (!/text/.test(cs.userSelect || cs.webkitUserSelect || "")) {
        return { ok: false, reason: "svg host not user-selectable", userSelect: cs.userSelect };
      }
      // 文字命中：不应进入拖拽（isMermaidSvgTextHit）
      if (!P.isMermaidSvgTextHit("text") || P.isMermaidSvgTextHit("rect")) {
        return { ok: false, reason: "text-hit helper wrong" };
      }
      const textEl =
        liveSvg.querySelector("text, tspan, foreignObject, foreignobject") ||
        liveSvg.querySelector("[id]");
      // 至少有可点目标；双击文字路径不强制（mermaid 结构因版本而异）

      let vbW = 0;
      try {
        vbW = liveSvg.viewBox?.baseVal?.width || 0;
      } catch (_) {}
      const attrW = Number(liveSvg.getAttribute("width")) || 0;
      if (vbW > 400 && attrW > 0 && attrW < vbW * 0.5) {
        return { ok: false, reason: "live svg shrunk to screen", attrW, vbW };
      }

      // 放大窗口层层不透明，图表自己也带底
      const opaque = (el, pseudo) => {
        const c = getComputedStyle(el, pseudo).backgroundColor;
        return /^rgb\(/.test(c) || /^color\(srgb [^/]+\)$/.test(c);
      };
      const stage = dlg.querySelector("#mdm-lightbox-stage");
      const layers = { dialog: opaque(dlg), backdrop: opaque(dlg, "::backdrop"), stage: opaque(stage), svg: opaque(liveSvg) };
      if (!Object.values(layers).every(Boolean)) return { ok: false, reason: "transparent layer", layers };
      if (!liveSvg.querySelector("[data-md-plate]")) return { ok: false, reason: "svg has no opaque plate" };

      const downloads = [];
      // 灯箱下载走 dispatchEvent(MouseEvent)：在捕获阶段记录 a[download] 并读回内容
      const onAnchorClick = (ev) => {
        const a = ev.target?.closest?.("a[download]");
        if (a) downloads.push(fetch(a.href).then((r) => r.text()).then((text) => ({ name: a.download, text })));
      };
      document.addEventListener("click", onAnchorClick, true);
      dlSum.click();
      const start = Date.now();
      while (!downloads.length && Date.now() - start < 3000) await new Promise((r) => setTimeout(r, 50));
      document.removeEventListener("click", onAnchorClick, true);
      if (dlg.querySelector("#mdm-lightbox-dl").open) return { ok: false, reason: "format menu opened for chart" };
      const file = await downloads[0];
      if (!file?.name.endsWith(".svg")) return { ok: false, reason: "download svg missing", name: file?.name };
      if (!/<svg[\s>]/.test(file.text) || !file.text.includes("data-md-plate")) return { ok: false, reason: "svg content" };
      const tip = dlg.querySelector("#mdm-lightbox-toast");
      if (tip.hidden || !/已下载/.test(tip.textContent)) return { ok: false, reason: "toast not shown inside dialog" };

      try {
        dlg.close();
      } catch (_) {
        dlg.removeAttribute("open");
      }
      return { ok: true, name: file.name, vbW, attrW, hasText: Boolean(textEl) };
    });
    assert(mermaidZoom.ok, `mermaid zoom: ${JSON.stringify(mermaidZoom)}`);
    console.log("STEP mermaid-ok");

    // 7b) 预览图片：单击尺寸条；双击放大；Esc 关闭后单击仍可用（互不破坏）
    // 注意：预览可能被 debounce 重绘清掉注入节点，故注入后立刻用 DOM 事件探测，不跨 await 再点。
    const imgProbe = await page.evaluate(() => {
      const pv = document.querySelector("#mdm-preview");
      if (!pv) return { ok: false, reason: "no preview" };
      if (pv.dataset.mdmLightboxBound !== "1") return { ok: false, reason: "lightbox not bound" };
      document.querySelectorAll(".mdm-imgtools").forEach((n) => n.remove());
      const dlg0 = document.getElementById("mdm-lightbox");
      if (dlg0?.open) {
        try { dlg0.close(); } catch (_) { dlg0.removeAttribute("open"); }
      }
      const old = document.getElementById("mdm-smoke-probe-img");
      if (old) old.remove();
      const img = document.createElement("img");
      img.id = "mdm-smoke-probe-img";
      img.alt = "smoke-probe";
      img.setAttribute("data-mdm-asset", "assets/smoke-probe.png");
      img.src =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
      img.style.cssText = "display:block;width:64px;height:64px;margin:12px 0";
      pv.appendChild(img);
      img.scrollIntoView({ block: "center", inline: "nearest" });

      // 单击 → 尺寸条
      img.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1, view: window }));
      const tools1 = document.querySelector(".mdm-imgtools");
      if (!tools1 || !/尺寸|对齐/.test(tools1.textContent || "")) {
        return { ok: false, reason: "single-click tools missing", text: tools1?.textContent || "" };
      }
      tools1.remove();

      // 模拟双击：第 2 次 click(detail=2) 不应再弹尺寸条，随后 dblclick 开 lightbox
      img.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1, view: window }));
      img.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 2, view: window }));
      const toolsMid = !!document.querySelector(".mdm-imgtools");
      img.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true, detail: 2, view: window }));
      const dlg = document.getElementById("mdm-lightbox");
      const lightboxOpen = Boolean(dlg && dlg.open);
      const toolsDuring = !!document.querySelector(".mdm-imgtools");
      if (!lightboxOpen) return { ok: false, reason: "lightbox not open after dblclick", toolsMid, toolsDuring };
      if (toolsDuring) return { ok: false, reason: "img tools still open with lightbox" };

      // 图表活 SVG 不得污染图片模式：img 可见、svghost 隐藏
      const host = dlg.querySelector("#mdm-lightbox-svghost");
      const imgEl = dlg.querySelector("#mdm-lightbox-img");
      if (host && !host.hidden) return { ok: false, reason: "svg host still visible in img mode" };
      if (imgEl?.hidden) return { ok: false, reason: "img hidden in img lightbox" };
      if (!(imgEl?.currentSrc || imgEl?.src)) return { ok: false, reason: "img has no src in img lightbox" };
      if (dlg.classList.contains("is-svg-mode") || dlg.querySelector(".is-svg-mode")) {
        // stage 上不应残留 svg 模式（关闭/切换后应清）
      }
      if (dlg.querySelector("#mdm-lightbox-stage")?.classList.contains("is-svg-mode")) {
        return { ok: false, reason: "stage still is-svg-mode in img lightbox" };
      }

      try { dlg.close(); } catch (_) { dlg.removeAttribute("open"); }
      // close 后应复位：svghost 空且隐藏（即使只调 dlg.close）
      if (host && (!host.hidden || host.innerHTML.trim())) {
        return { ok: false, reason: "close did not reset svg host", hidden: host.hidden, html: host.innerHTML.slice(0, 40) };
      }
      document.querySelectorAll(".mdm-imgtools").forEach((n) => n.remove());

      // 关闭后再单击，尺寸条应仍可用
      img.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1, view: window }));
      const tools2 = document.querySelector(".mdm-imgtools");
      if (!tools2) return { ok: false, reason: "tools missing after lightbox close" };
      tools2.remove();
      return { ok: true, toolsMid };
    });
    assert(imgProbe.ok, `img lightbox probe failed: ${imgProbe.reason || JSON.stringify(imgProbe)}`);
    // detail=2 的 click 不应再打开尺寸条（允许第 1 次 click 打开过，但 dblclick 前应已被逻辑跳过重建）
    console.log("STEP img-lightbox-ok");

    // 8) 工具菜单（已拆到「工具」下拉）：快捷键帮助弹窗 + 存储占用弹窗 + 回收站弹窗
    await page.click("#mdm-tools-toggle");
    await page.click('[data-insert="help"]');
    await page.waitForSelector('#mdm-modal:not([hidden]) .mdm-keys', { timeout: 10000 });
    await page.click('#mdm-modal [data-mdl="close"]');
    await page.click("#mdm-tools-toggle");
    await page.click('[data-insert="usage"]');
    await page.waitForFunction(
      () => /存储占用/.test(document.querySelector("#mdm-modal-box")?.textContent || ""),
      { timeout: 10000 }
    );
    await page.click('#mdm-modal [data-mdl="close"]');
    await page.click("#mdm-tools-toggle");
    await page.click('[data-insert="trash"]');
    await page.waitForFunction(
      () => /回收站/.test(document.querySelector("#mdm-modal-box")?.textContent || ""),
      { timeout: 10000 }
    );
    await page.click('#mdm-modal [data-mdl="close"]');
    console.log("STEP tools-modal-ok");

    // 8b) 大纲收起 / 展开
    await page.click("#mdm-outline-toggle");
    await page.waitForFunction(
      () => document.getElementById("mdm-outline-aside")?.classList.contains("is-collapsed"),
      { timeout: 5000 }
    );
    await page.click("#mdm-outline-toggle");
    await page.waitForFunction(
      () => !document.getElementById("mdm-outline-aside")?.classList.contains("is-collapsed"),
      { timeout: 5000 }
    );
    console.log("STEP outline-toggle-ok");

    // 8c) 自动保存开关存在且可切换（在「工具」下拉里）
    await page.click("#mdm-tools-toggle");
    await new Promise((r) => setTimeout(r, 200));
    const menuState = await page.evaluate(() => {
      const el = document.getElementById("mdm-autosave");
      const b = el?.getBoundingClientRect();
      const cx = b ? b.x + b.width / 2 : 0;
      const cy = b ? b.y + b.height / 2 : 0;
      const top = b ? document.elementFromPoint(cx, cy) : null;
      return {
        hidden: document.getElementById("mdm-tools-dropdown")?.hidden,
        cbRect: b ? { w: Math.round(b.width), h: Math.round(b.height), y: Math.round(b.y) } : null,
        topAt: top ? `${top.tagName}.${top.className}`.slice(0, 60) : null,
        topIsCb: top === el,
        cbPe: el ? getComputedStyle(el).pointerEvents : null,
        labelPe: el?.closest("label") ? getComputedStyle(el.closest("label")).pointerEvents : null,
      };
    });
    console.log("STEP autosave-menu", JSON.stringify(menuState));
    const autoBefore = await page.$eval("#mdm-autosave", (e) => e.checked);
    await page.$eval("#mdm-autosave", (el) => el.click());
    const autoAfter = await page.$eval("#mdm-autosave", (e) => e.checked);
    assert(autoBefore !== autoAfter, "autosave toggle should flip");
    await page.$eval("#mdm-autosave", (el) => el.click());
    console.log("STEP autosave-toggle-ok");

    // 9) 表格编辑：对齐应写回 :---:
    await page.click("#mdm-mode-edit");
    const tableEl = await page.evaluateHandle(() => {
      const ls = [...document.querySelectorAll("#mdm-editor .cm-line")];
      return ls.find((l) => /^\|\s*A\s*\|/.test(l.textContent || "")) || null;
    });
    const te = tableEl.asElement();
    assert(te, "table line not found in editor");
    {
      const b = await te.boundingBox();
      await page.mouse.click(b.x + 12, b.y + b.height / 2);
    }
    await page.click("#mdm-insert-toggle");
    await page.click('[data-insert="tableedit"]');
    await page.waitForSelector("#mdm-modal:not([hidden]) .mdm-grid", { timeout: 10000 });
    await page.select('#mdm-modal select[data-align="1"]', "center");
    await page.click('#mdm-modal [data-mdl="ok"]');
    await page.waitForFunction(
      () => [...document.querySelectorAll("#mdm-editor .cm-line")].some((l) => /:---:/.test(l.textContent || "")),
      { timeout: 10000 }
    );
    console.log("STEP table-align-ok");

    // 10) 公式：KaTeX 按需加载
    await page.click("#mdm-mode-edit");
    await page.evaluate(() => {
      const ed = document.querySelector("#mdm-editor .cm-content");
      ed.focus();
      document.execCommand("insertText", false, "\n\n$E=mc^2$\n");
    });
    await page.click("#mdm-mode-preview");
    await page.waitForFunction(() => Boolean(document.querySelector("#mdm-preview .katex")), { timeout: 60000 });
    console.log("STEP katex-ok");

    // 10b) 大纲跳转：编辑模式下点大纲应把光标移到对应标题
    await page.click("#mdm-mode-edit");
    await page.evaluate(() => {
      const ed = document.querySelector("#mdm-editor .cm-content");
      ed.focus();
      document.execCommand("insertText", false, "\n\n# 大纲标题甲\n\n正文若干行\n\n## 大纲标题乙\n\n更多正文\n");
    });
    await page.waitForFunction(
      () => document.querySelectorAll("#mdm-outline-body .mdm-outline-item").length >= 2,
      { timeout: 10000 }
    );
    const headingText = await page.evaluate(() => {
      const items = [...document.querySelectorAll("#mdm-outline-body .mdm-outline-item")];
      const target = items[1] || items[0];
      const text = target?.textContent || "";
      target?.click();
      return text;
    });
    await page.waitForFunction(
      (t) => {
        const line = document.querySelector("#mdm-editor .cm-activeLine")?.textContent || "";
        return Boolean(t) && line.includes(t);
      },
      { timeout: 10000 },
      headingText
    );
    console.log("STEP outline-jump-ok");

    // 11) 全屏（沉浸）：隐藏站点外壳铺满屏幕，Esc 退出
    await page.click("#mdm-max");
    await page.waitForFunction(() => document.body.classList.contains("mdm-immersive"), { timeout: 5000 });
    const immersive = await page.evaluate(() => {
      const header = document.querySelector(".site-header");
      const nav = document.getElementById("nav-bar");
      const shell = document.querySelector("main.shell");
      return {
        headerHidden: !header || getComputedStyle(header).display === "none",
        navHidden: !nav || getComputedStyle(nav).display === "none",
        shellScrolls: shell ? shell.scrollHeight - shell.clientHeight : -1,
      };
    });
    assert(immersive.headerHidden, "site header should be hidden in immersive mode");
    assert(immersive.navHidden, "nav bar should be hidden in immersive mode");
    assert(immersive.shellScrolls <= 2, `page should not scroll in immersive mode (delta ${immersive.shellScrolls})`);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.body.classList.contains("mdm-immersive"), { timeout: 5000 });
    console.log("STEP fullscreen-ok");

    // 12) 导入 md 后应自动打开该文档
    const tmp = path.join(os.tmpdir(), "mdm-import-smoke.md");
    fs.writeFileSync(tmp, "# 导入的文档\n\n导入内容标记 ABC123\n");
    const fileInput = await page.$("#mdm-import");
    await fileInput.uploadFile(tmp);
    await page.waitForFunction(
      () => (document.querySelector("#mdm-editor .cm-content")?.innerText || "").includes("导入内容标记 ABC123"),
      { timeout: 30000 }
    );
    console.log("STEP import-open-ok");

    // 13) 评价弹框（页面底部不再有评论）
    const bottomGiscus = await page.evaluate(() => {
      const wrap = document.querySelector(".devtools-giscus-wrap");
      return { hidden: !wrap || wrap.hidden, display: wrap ? getComputedStyle(wrap).display : "none" };
    });
    assert(bottomGiscus.hidden || bottomGiscus.display === "none", "mdm should not show bottom comments");
    await page.click("#mdm-tools-toggle");
    await page.click('[data-insert="rate"]');
    await page.waitForSelector("#mdm-modal:not([hidden]) .mdm-rate-host", { timeout: 10000 });
    await page.click('#mdm-modal [data-mdl="close"]');
    console.log("STEP rate-modal-ok");

    // 14) 双击改名 / 导出菜单 / 专注开关
    await page.click("#mdm-mode-edit");
    const li = await page.$("#mdm-list [data-id]");
    const lb = await li.boundingBox();
    await page.mouse.click(lb.x + 40, lb.y + lb.height / 2);
    await new Promise((r) => setTimeout(r, 500));
    await page.mouse.click(lb.x + 40, lb.y + lb.height / 2);
    await new Promise((r) => setTimeout(r, 90));
    await page.mouse.click(lb.x + 40, lb.y + lb.height / 2);
    await page.waitForSelector("#mdm-list .mdm-rename-input", { timeout: 5000 });
    await page.keyboard.press("Escape");
    console.log("STEP rename-ok");

    await page.click("#mdm-export-toggle");
    await page.waitForSelector("#mdm-export-dropdown:not([hidden]) [data-export-fmt]", { timeout: 5000 });
    const fmtCount = await page.$$eval("#mdm-export-dropdown [data-export-fmt]", (els) => els.length);
    assert(fmtCount >= 10, `export menu items ${fmtCount}`);
    await page.keyboard.press("Escape");
    console.log("STEP export-menu-ok");

    await page.click("#mdm-toggle-side");
    await page.click("#mdm-toggle-top");
    await page.waitForFunction(
      () =>
        getComputedStyle(document.querySelector("#mdm .mdm-side")).display === "none" &&
        getComputedStyle(document.querySelector("#mdm .mdm-topbar")).display === "none",
      { timeout: 5000 }
    );
    await page.click("#mdm-toggle-side");
    await page.click("#mdm-toggle-top");
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector("#mdm .mdm-side")).display !== "none",
      { timeout: 5000 }
    );
    console.log("STEP focus-toggle-ok");

    // 15) 切主题：预览里的图表跟着重画
    await page.click("#mdm-mode-edit");
    await page.evaluate(() => {
      document.querySelector("#mdm-editor .cm-content").focus();
      document.execCommand("insertText", false, "\n\n```mermaid\nflowchart TD\n  X --> Y\n```\n\n```dot\ndigraph { a -> b }\n```\n");
    });
    await page.click("#mdm-mode-preview");
    await page.waitForSelector("#mdm-preview .mdm-mermaid[data-scheme] svg", { timeout: 60000 });
    await page.waitForSelector('#mdm-preview .mdm-mermaid[data-chart="graphviz"] svg', { timeout: 60000 });
    for (const [preset, scheme] of [["paper", "light"], ["default", "dark"]]) {
      await page.evaluate((id) => window.DevToolsTheme.setPreset(id), preset);
      await page.waitForFunction(
        (s) => [...document.querySelectorAll("#mdm-preview .mdm-mermaid")].every((d) => d.dataset.scheme === s),
        { timeout: 20000 },
        scheme
      );
    }
    console.log("STEP chart-theme-ok");

    await folderModeChecks(page);

    assert(!errors.length, `pageerror: ${errors.join("; ")}`);
    console.log("mdm-smoke ok (idb/new/save/list/search/preview/mermaid/table/lightbox/theme/folder)");
  } finally {
    if (browser) await browser.close().catch(() => {});
    await new Promise((r) => server.close(r));
  }
}

/**
 * 文件夹模式（用浏览器私有文件系统冒充所选文件夹）：
 * 打开即收录子目录 → 切文档不冲掉真实文件 → 相对图片 → 删除恢复回原目录 → 打不开的文档不被上一篇盖掉
 */
async function folderModeChecks(page) {
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const lib = await root.getDirectoryHandle("smoke-lib", { create: true });
    const put = async (rel, data) => {
      const parts = rel.split("/");
      let dir = lib;
      for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p, { create: true });
      const w = await (await dir.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
      await w.write(data);
      await w.close();
    };
    const png = await new Promise((r) => {
      const c = document.createElement("canvas");
      c.width = 40;
      c.height = 20;
      c.getContext("2d").fillRect(0, 0, 40, 20);
      c.toBlob(r, "image/png");
    });
    await put("甲.md", "# 甲\n\n内容 AAA\n");
    await put("乙.md", "# 乙\n\n内容 BBB\n");
    await put("子 目录/丙.md", "# 丙\n\n![图](img/图%20一.png)\n\n[回甲](../甲.md)\n");
    await put("子 目录/img/图 一.png", png);
    window.showDirectoryPicker = async () => lib;
    window.__smokeRead = async (rel) => {
      const parts = rel.split("/");
      let dir = lib;
      for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
      return (await (await dir.getFileHandle(parts[parts.length - 1])).getFile()).text();
    };
  });
  const read = (rel) => page.evaluate((p) => window.__smokeRead(p).catch(() => null), rel);
  const titles = () => page.$$eval("#mdm-list .mdm-item-title", (els) => els.map((e) => e.textContent));
  const open = async (title) => {
    await page.evaluate((t) => {
      [...document.querySelectorAll("#mdm-list [data-id]")].find((e) => e.querySelector(".mdm-item-title").textContent === t).click();
    }, title);
    await page.waitForFunction(
      (t) => document.getElementById("mdm-title").value === t && !document.getElementById("mdm-save").textContent.includes("*"),
      { timeout: 10000 },
      title
    );
  };
  await page.click("#mdm-pick-dir");
  await page.waitForFunction(
    () => /smoke-lib/.test(document.getElementById("mdm-dir-label")?.textContent || "") && document.querySelectorAll("#mdm-list [data-id]").length >= 3,
    { timeout: 30000 }
  );
  await page.evaluate(() => document.querySelector('#mdm-modal:not([hidden]) [data-rp="later"]')?.click());
  assert((await titles()).sort().join() === ["丙", "乙", "甲"].sort().join(), `folder docs: ${await titles()}`);
  for (const t of ["乙", "甲", "丙"]) await open(t);
  await new Promise((r) => setTimeout(r, 2300)); // 留足一次自动保存
  assert(/内容 AAA/.test(await read("甲.md")) && /内容 BBB/.test(await read("乙.md")), "opening docs must not overwrite files");
  assert((await read("未命名.md")) === null, "blank draft must not be written");
  await page.click("#mdm-mode-preview");
  await page.waitForFunction(() => document.querySelector("#mdm-preview img")?.naturalWidth === 40, { timeout: 10000 });
  await page.click("#mdm-preview a[data-mdm-open]");
  await page.waitForFunction(() => document.getElementById("mdm-title").value === "甲", { timeout: 10000 });
  await open("丙");
  // 本机确认框直接同意
  page.once("dialog", (d) => d.accept());
  await page.click("#mdm-tools-toggle");
  await page.click('[data-insert="delete"]');
  await page.waitForFunction(() => document.querySelectorAll("#mdm-list [data-id]").length === 2, { timeout: 10000 });
  await page.click("#mdm-tools-toggle");
  await page.click('[data-insert="trash"]');
  await page.waitForSelector("#mdm-modal:not([hidden]) [data-trash-restore]", { timeout: 10000 });
  await page.click("#mdm-modal [data-trash-restore]");
  await page.waitForFunction(() => document.querySelectorAll("#mdm-list [data-id]").length === 3, { timeout: 10000 });
  assert(/^# 丙/m.test((await read("子 目录/丙.md")) || ""), "restore should go back to its folder");
  await page.click('#mdm-modal [data-mdl="close"]');

  await open("甲");
  await page.evaluate(() => {
    const original = FileSystemDirectoryHandle.prototype.getFileHandle;
    window.__smokeLocked = true;
    FileSystemDirectoryHandle.prototype.getFileHandle = async function (name, ...rest) {
      if (window.__smokeLocked && name === "乙.md") throw new DOMException("busy", "NotReadableError");
      return original.call(this, name, ...rest);
    };
    [...document.querySelectorAll("#mdm-list [data-id]")].find((e) => /乙/.test(e.querySelector(".mdm-item-title").textContent)).click();
  });
  await page.waitForFunction(() => /读取失败/.test(document.getElementById("mdm-error").textContent), { timeout: 10000 });
  await page.evaluate(() => {
    window.__smokeLocked = false;
  });
  await page.click("#mdm-mode-edit");
  await page.click("#mdm-editor .cm-content");
  await page.keyboard.type("接着写");
  await page.waitForFunction(() => /已自动保存/.test(document.getElementById("mdm-save-status").textContent), { timeout: 10000 });
  assert(/接着写/.test(await read("甲.md")), "typing after a failed open should stay in the previous doc");
  assert(!/接着写|内容 AAA/.test(await read("乙.md")), "a doc that failed to open must not be overwritten");
  console.log("STEP folder-mode-ok");
}

async function main() {
  staticChecks();
  await browserChecks();
}

main().catch((err) => {
  console.error("mdm-smoke FAIL:", err.message || err);
  process.exit(1);
});

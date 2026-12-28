#!/usr/bin/env node
"use strict";

/**
 * MD 阅读页浏览器冒烟：
 * 主题（浅 / 深 / 跟随系统）与图表同色 → 放大层不透明、整图可见 → 图表只下 SVG、图片下原格式 →
 * 公式根号、front matter、任务框真实点击、刷新恢复、相对链接不离开本页。
 * 找不到 Chrome/Edge 或 puppeteer 时 SKIP（不判失败）。
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { startServer, getPuppeteer, chromePath } = require("./scripts/lib/browser-smoke.cjs");

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAYAAACzzX7wAAAAF0lEQVR42mNkYPj/n4EIwDiqkL4KAQAjFwT9qDOoGgAAAABJRU5ErkJggg==";
const DOC = `---
title: 冒烟标题
tags: [a]
---

# 正文

公式 $\\sqrt{x}$

- [ ] 任务一

[看别篇](别篇.md#节)

![图 一](data:image/png;base64,${PNG})

| 名称 | 数量 |
| --- | ---: |
| 苹果 | 12 |

\`\`\`mermaid
flowchart TD
  A[开始] --> B[结束]
\`\`\`

\`\`\`mermaid
gantt
  title 计划
  dateFormat YYYY-MM-DD
  section 设计
  需求 :a1, 2020-01-01, 10d
\`\`\`

\`\`\`mermaid
sankey-beta

煤炭,发电,100
\`\`\`

\`\`\`plantuml
A -> B
\`\`\`

\`\`\`dot
digraph { 甲 -> 乙 }
\`\`\`

\`\`\`chart
{"type":"bar","data":{"labels":["一","二"],"datasets":[{"label":"量","data":[1,2]}]}}
\`\`\`

\`\`\`wavedrom
{signal:[{name:"clk",wave:"p..."}]}
\`\`\`

\`\`\`svg
<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><script>window.pwned=1</script><rect width="40" height="20" onclick="window.pwned=1"/></svg>
\`\`\`

\`\`\`gnuplot
plot sin(x)
\`\`\`
`;
const CHARTS = 8;

async function main() {
  const executablePath = chromePath();
  if (!executablePath) return console.log("mdread-smoke SKIP: 未找到 Chrome/Edge（可用 DEVTOOLS_CHROME_PATH 指定）");
  let puppeteer;
  try {
    puppeteer = await getPuppeteer();
  } catch (err) {
    return console.log(`mdread-smoke SKIP: puppeteer-core 不可用（${err.message || err}）`);
  }
  const server = await startServer();
  const file = path.join(os.tmpdir(), "mdread-smoke.md");
  fs.writeFileSync(file, DOC);
  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath,
      headless: true,
      args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    });
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (err) => errors.push(String(err.message || err)));
    await page.setViewport({ width: 1280, height: 900 });
    // 系统深色 + 阅读浅色：图表必须跟阅读主题，不跟系统
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
    await page.goto(`http://127.0.0.1:${server.address().port}/tools/mdread/index.html`, { waitUntil: "load" });
    await (await page.$("#mr-file")).uploadFile(file);
    await page.waitForFunction((n) => document.querySelectorAll(".mdm-mermaid svg").length === n, { timeout: 90000 }, CHARTS);

    const look = () =>
      page.evaluate(() => {
        const edge = document.querySelector(".mdm-mermaid svg path.flowchart-link, .mdm-mermaid svg .edgePath path");
        return {
          scheme: document.documentElement.dataset.themeScheme,
          bg: getComputedStyle(document.body).backgroundColor,
          edge: getComputedStyle(edge).stroke,
        };
      });
    const mode = async (m, scheme) => {
      await page.evaluate((v) => document.querySelector(`#mr-theme-modal [data-theme-mode="${v}"]`).click(), m);
      await page.waitForFunction(
        (s) => [...document.querySelectorAll(".mdm-mermaid")].every((d) => d.dataset.scheme === s),
        { timeout: 20000 },
        scheme
      );
      return look();
    };
    const light = await look();
    assert(light.scheme === "light" && light.edge === "rgb(51, 51, 51)", `light chart: ${JSON.stringify(light)}`);
    const dark = await mode("dark", "dark");
    assert(dark.edge === "rgb(211, 211, 211)" && dark.bg !== light.bg, `dark chart: ${JSON.stringify(dark)}`);
    await mode("light", "light");
    await mode("auto", "dark");
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
    await page.waitForFunction(() => document.querySelector(".mdm-mermaid").dataset.scheme === "light", { timeout: 20000 });
    console.log("STEP theme-ok");

    const text = await page.evaluate(() => ({
      title: document.getElementById("mr-title").textContent,
      body: document.getElementById("mr-preview").innerText,
      root: document.querySelectorAll(".katex svg").length,
      note: document.querySelector(".mdm-chart-note")?.textContent || "",
      sankey: [...document.querySelectorAll(".mdm-mermaid svg")].some((s) => s.textContent.includes("煤炭")),
    }));
    assert(text.title === "冒烟标题" && !text.body.includes("tags:"), "front matter should be hidden");
    assert(text.root >= 1, "sqrt sign should survive sanitizing");
    assert(/暂不支持/.test(text.note), "unsupported chart should say so");
    assert(text.sankey, "chinese sankey labels");
    const svgChart = await page.evaluate(() => ({ pwned: window.pwned, html: document.querySelector('.mdm-mermaid[data-chart="svg"]').innerHTML }));
    assert(!svgChart.pwned && !/<script|onclick/i.test(svgChart.html), "svg chart must be sanitized");

    // 放大 + 下载：记录 a[download]，读回内容核对
    const zoomAndSave = (btnSel, i) =>
      page.evaluate(
        async ({ btnSel, i }) => {
          document.querySelectorAll(btnSel)[i].click();
          await new Promise((r) => setTimeout(r, 400));
          const dlg = document.getElementById("mdread-lightbox");
          const stage = document.getElementById("mdread-lb-stage");
          const inner = document.getElementById("mdread-lb-host").firstElementChild;
          const opaque = (el, pseudo) => {
            const c = getComputedStyle(el, pseudo).backgroundColor;
            return /^rgb\(/.test(c) || /^color\(srgb [^/]+\)$/.test(c);
          };
          const a = inner.getBoundingClientRect();
          const b = stage.getBoundingClientRect();
          const files = [];
          const spy = (e) => {
            const link = e.target?.closest?.("a[download]");
            if (link) files.push(fetch(link.href).then((r) => r.arrayBuffer()).then((buf) => ({ name: link.download, bytes: [...new Uint8Array(buf)] })));
          };
          document.addEventListener("click", spy, true);
          const sum = document.getElementById("mdread-lb-dl-sum");
          const label = sum.textContent;
          sum.click();
          for (let k = 0; k < 60 && !files.length; k += 1) await new Promise((r) => setTimeout(r, 50));
          document.removeEventListener("click", spy, true);
          const file = files.length ? await files[0] : null;
          const tip = document.getElementById("mdread-lb-toast");
          const out = {
            label,
            menuOpen: document.getElementById("mdread-lb-dl").open,
            opaque: [opaque(dlg), opaque(dlg, "::backdrop"), opaque(stage), opaque(inner)],
            inside: a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1,
            tip: tip.hidden ? "" : tip.textContent,
            name: file?.name,
            head: file ? file.bytes.slice(0, 4) : [],
            text: file && /svg$/.test(file.name) ? new TextDecoder().decode(new Uint8Array(file.bytes)) : "",
          };
          document.getElementById("mdread-lb-close").click();
          return out;
        },
        { btnSel, i }
      );
    for (let i = 0; i < CHARTS; i += 1) {
      const r = await zoomAndSave(".mdm-mermaid-zoom", i);
      assert(r.opaque.every(Boolean), `chart ${i} transparent layer: ${r.opaque}`);
      assert(r.inside, `chart ${i} should fit the stage`);
      assert(r.label === "下载 SVG" && !r.menuOpen, `chart ${i} label ${r.label}`);
      assert(r.name?.endsWith(".svg") && r.text.includes("data-md-plate"), `chart ${i} svg download: ${r.name}`);
      assert(/已下载/.test(r.tip), `chart ${i} toast inside dialog: ${r.tip}`);
      const width = Number((r.text.match(/<svg[^>]*?\swidth="(\d+)"/) || [])[1]);
      assert(width > 20 && width < 3000, `chart ${i} width ${width}`); // 甘特图「今天」线曾把宽度撑到上万
    }
    const img = await zoomAndSave('.mdm-img-btn[data-act="zoom"]', 0);
    assert(img.opaque.every(Boolean), `image transparent layer: ${img.opaque}`);
    assert(img.name === "图 一.png" && img.head[0] === 0x89 && img.label === "下载 PNG", `image keeps format: ${img.name} ${img.label}`);
    console.log("STEP lightbox-ok");

    await page.click(".mdm-task-cb");
    assert(await page.$eval(".mdm-task-cb", (e) => e.checked), "real click should toggle task");
    await new Promise((r) => setTimeout(r, 500));
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector(".mdm-mermaid svg", { timeout: 60000 });
    assert(await page.$eval(".mdm-task-cb", (e) => e.checked), "reload should restore doc and task state");
    console.log("STEP restore-ok");

    // 相对链接：不能把阅读页顶成站点 404，要说明怎么办
    await page.click("#mr-preview a[data-md-ref]");
    await page.waitForFunction(() => /要打开「别篇\.md」/.test(document.getElementById("mr-assets-text").textContent), { timeout: 5000 });
    assert(new URL(page.url()).pathname.endsWith("/mdread/index.html"), `link left the reader: ${page.url()}`);
    console.log("STEP link-ok");

    // 一次选整个文件夹：图片和同目录链接都直接可用
    await page.evaluate(async (png) => {
      const opfs = await navigator.storage.getDirectory();
      const dir = await opfs.getDirectoryHandle("笔记", { create: true });
      const put = async (d, name, data) => {
        const w = await (await d.getFileHandle(name, { create: true })).createWritable();
        await w.write(data);
        await w.close();
      };
      const assets = await dir.getDirectoryHandle("assets", { create: true });
      await put(assets, "a.png", Uint8Array.from(atob(png), (c) => c.charCodeAt(0)));
      await put(dir, "README.md", "# 首页\n\n![a](assets/a.png)\n\n[去第二篇](第二篇.md)\n");
      await put(dir, "第二篇.md", "# 第二篇\n\n![b](./assets/a.png)\n");
      window.showDirectoryPicker = async () => dir;
      document.getElementById("mr-open-dir-btn").click();
    }, PNG);
    const imgShown = (title) =>
      page.waitForFunction(
        (t) => {
          const img = document.querySelector("#mr-preview img[data-mdread-asset]");
          return document.querySelector("#mr-preview h1")?.textContent === t && img?.complete && img.naturalWidth > 0;
        },
        { timeout: 20000 },
        title
      );
    await imgShown("首页");
    assert(await page.$eval("#mr-assets", (e) => e.hidden), "folder open should not miss images");
    assert((await page.$$eval("#mr-folder-docs option", (o) => o.length)) === 2, "folder doc switcher");
    await page.click("#mr-preview a[data-md-ref]");
    await imgShown("第二篇");
    console.log("STEP folder-ok");

    // 一起选 .md 和图片
    await page.evaluate(async (png) => {
      const dt = new DataTransfer();
      dt.items.add(new File(["# 多选\n\n![c](img/c.png)\n"], "多选.md", { type: "text/markdown" }));
      dt.items.add(new File([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], "c.png", { type: "image/png" }));
      const input = document.getElementById("mr-file");
      input.files = dt.files;
      input.dispatchEvent(new Event("change"));
    }, PNG);
    await imgShown("多选");
    console.log("STEP multi-ok");

    assert(!errors.length, `pageerror: ${errors.join("; ")}`);
    console.log("mdread-smoke ok (theme/charts/lightbox/download/task/restore/link)");
  } finally {
    if (browser) await browser.close().catch(() => {});
    await new Promise((r) => server.close(r));
  }
}

main().catch((err) => {
  console.error("mdread-smoke FAIL:", err.message || err);
  process.exit(1);
});

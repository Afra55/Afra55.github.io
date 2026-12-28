"use strict";

/**
 * 截图类导出（表格 / 代码，以及文档导出里的图表）：html2canvas 勿挂 inert body（否则「导出中」永久卡住）。
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const pure = require(path.join(root, "lib", "mdm-pure.js"));
const mdm = fs.readFileSync(path.join(root, "extra-panels", "mdm.js"), "utf8");
const mdread = fs.readFileSync(path.join(root, "mdread", "preview.js"), "utf8");

let n = 0;
function t(name, fn) {
  fn();
  n += 1;
}

t("pure：withTimeout 超时 reject", async () => {
  assert.strictEqual(typeof pure.withTimeout, "function");
  await assert.rejects(
    () => pure.withTimeout(new Promise(() => {}), 30, "图表截图超时"),
    /图表截图超时/
  );
});

t("pure：offscreenCaptureHost 同 downloadAnchorHost", () => {
  assert.strictEqual(typeof pure.offscreenCaptureHost, "function");
  const body = { id: "body" };
  const dlg = { id: "dlg" };
  const doc = {
    body,
    querySelector(sel) {
      return sel === "dialog[open]" ? this._open : null;
    },
    _open: dlg,
  };
  assert.strictEqual(pure.offscreenCaptureHost(doc), dlg);
});

t("MDM：rasterizeSvgMarkupHtml2Canvas 挂 nonInert + runHtml2Canvas", () => {
  const fn = mdm.slice(
    mdm.indexOf("async function rasterizeSvgMarkupHtml2Canvas"),
    mdm.indexOf("async function rasterizeImgElement")
  );
  assert.ok(fn.includes("nonInertMountHost"));
  assert.ok(!/document\.body\.appendChild\(holder\)/.test(fn));
  assert.ok(fn.includes("runHtml2Canvas"));
  assert.ok(mdm.includes("async function runHtml2Canvas"));
  assert.ok(mdm.includes("withExportTimeout") || mdm.includes("withTimeout"));
});

t("MDM：rasterizeLightboxDom 走 captureLightboxVisual", () => {
  const fn = mdm.slice(
    mdm.indexOf("async function rasterizeLightboxDom"),
    mdm.indexOf("function showModal")
  );
  assert.ok(fn.includes("captureLightboxVisual"));
  assert.ok(mdm.includes("nonInertMountHost"));
  assert.ok(!/document\.body\.appendChild\(holder\)/.test(
    mdm.slice(mdm.indexOf("async function captureLightboxVisual"), mdm.indexOf("async function rasterizeSvgMarkupHtml2Canvas"))
  ));
});

t("MDM：导出失败 finally 复位「导出中」；文档导出的图表栅格化有回退", () => {
  const exp = mdm.slice(mdm.indexOf("async function exportLightbox"), mdm.indexOf("els.preview.addEventListener(\"click\""));
  assert.ok(exp.includes("lightboxExporting = false"));
  assert.ok(exp.includes("setLightboxExportUi(false)"));
  const doc = mdm.slice(mdm.indexOf("async function svgMarkupToPngBase64"), mdm.indexOf("function findMermaidFences"));
  assert.ok(doc.includes("rasterizeSvgMarkup(") && doc.includes("rasterizeSvgMarkupHtml2Canvas("));
});

t("mdread：rasterizeDomAsImage 挂 dialog + 超时", () => {
  const fn = mdread.slice(
    mdread.indexOf("async function rasterizeDomAsImage"),
    mdread.indexOf("function isSvgTextTarget")
  );
  assert.ok(fn.includes("nonInertMountHost"));
  assert.ok(!/document\.body\.appendChild\(holder\)/.test(fn));
  assert.ok(fn.includes("withExportTimeout"));
  assert.ok(fn.includes("canvasToBlobOrThrow"));
});

console.log(`md-lightbox-chart-png-hang.test.js: ${n} passed`);

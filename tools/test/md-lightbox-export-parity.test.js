"use strict";

/**
 * 下到的必须就是放大看到的：图表用同一份 SVG 标记；表格 / 代码截图对齐背景与主题，勿强制白底。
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

t("pure：captureBackgroundColor 半透明叠 fallback", () => {
  assert.strictEqual(typeof pure.captureBackgroundColor, "function");
  assert.strictEqual(pure.captureBackgroundColor("transparent", "image/png", "#ffffff"), "#ffffff");
  assert.strictEqual(
    pure.captureBackgroundColor("rgb(10, 20, 30)", "image/png", "#ffffff"),
    "rgb(10, 20, 30)"
  );
  assert.ok(
    /^rgb\(/.test(pure.captureBackgroundColor("rgba(0, 0, 0, 0.3)", "image/jpeg", "#ffffff"))
  );
});

t("MDM：captureLightboxVisual 克隆所见 + dialog 背景，非 FO", () => {
  const cap = mdm.slice(
    mdm.indexOf("async function captureLightboxVisual"),
    mdm.indexOf("async function rasterizeSvgMarkupHtml2Canvas")
  );
  assert.ok(cap.includes("inlineComputedStylesForCapture(el, clone)"));
  assert.ok(cap.includes('resolveCaptureBg(el.closest("dialog") || el'));
  assert.ok(cap.includes("foreignObjectRendering: false"));
  assert.ok(!/#ffffff/.test(cap));
});

t("两端：放大与下载用同一份图表 SVG 标记", () => {
  const fill = mdm.slice(mdm.indexOf("function fillSvgPreview"), mdm.indexOf("refreshLightbox = () =>"));
  assert.ok(fill.includes("exportSvgMarkup = F.svgForExport(") && fill.includes("svgHost.innerHTML = MP.stripXmlDeclaration(exportSvgMarkup)"));
  assert.ok(mdread.includes("data.svg = F.svgForExport(") && mdread.includes("host.innerHTML = MP.stripXmlDeclaration(data.svg)"));
});

t("MDM：代码/表格 rasterize 走 captureLightboxVisual", () => {
  const fn = mdm.slice(
    mdm.indexOf("async function rasterizeLightboxDom"),
    mdm.indexOf("function showModal")
  );
  assert.ok(fn.includes("captureLightboxVisual"));
  assert.ok(!/#ffffff;color:#111111/.test(fn));
});

t("mdread：rasterize 对齐背景并 inline 样式", () => {
  assert.ok(mdread.includes("function resolveCaptureBg"));
  assert.ok(mdread.includes("function inlineComputedStylesForCapture"));
  assert.ok(mdread.includes("foreignObjectRendering: false"));
  assert.ok(mdread.includes("rasterizeDomAsImage(host, `image/${fmt}`, 2, dlg)"));
});

console.log(`md-lightbox-export-parity.test.js: ${n} passed`);

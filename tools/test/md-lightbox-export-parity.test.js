"use strict";

/**
 * 放大预览导出 PNG 须与 lightbox 所见对齐（背景/主题/FO），勿强制白底或改坏活节点定位。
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

t("MDM：captureLightboxVisual 克隆所见 + dialog 背景 + FO", () => {
  assert.ok(mdm.includes("function captureLightboxVisual"));
  assert.ok(mdm.includes("function inlineComputedStylesForCapture"));
  assert.ok(mdm.includes("function resolveCaptureBg"));
  assert.ok(mdm.includes("foreignObjectRendering"));
  assert.ok(mdm.includes("captureBackgroundColor") || mdm.includes("resolveCaptureBg"));
  const cap = mdm.slice(
    mdm.indexOf("async function captureLightboxVisual"),
    mdm.indexOf("async function rasterizeSvgMarkupHtml2Canvas")
  );
  assert.ok(cap.includes("inlineComputedStylesForCapture"));
  assert.ok(cap.includes("resolveCaptureBg"));
  assert.ok(cap.includes("dialog"));
  assert.ok(!/background:#ffffff;color:#111111/.test(cap));
  // SVG 优先 FO；表格/代码 HTML 只走非 FO，避免「成功但只剩文字」
  assert.ok(cap.includes("foOrder") && /svg\s*\?\s*\[\s*true\s*,\s*false\s*\]\s*:\s*\[\s*false\s*\]/.test(cap));
});

t("MDM：图表导出用 captureLightboxVisual，不改活节点 transform", () => {
  const exp = mdm.slice(mdm.indexOf("async function exportLightbox"), mdm.indexOf("els.preview.addEventListener(\"click\""));
  assert.ok(exp.includes("captureLightboxVisual(svgHost"));
  assert.ok(!/svgHost\.style\.transform\s*=\s*"none"/.test(exp));
  // SVG 同步下载勿改坏
  assert.ok(exp.includes('fmt === "svg"'));
  assert.ok(exp.includes("image/svg+xml"));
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
  assert.ok(mdread.includes("foreignObjectRendering"));
  assert.ok(mdread.includes("rasterizeDomAsImage(liveSvg") || mdread.includes("rasterizeDomAsImage(host, mime, 2, dlg)"));
});

console.log(`md-lightbox-export-parity.test.js: ${n} passed`);

"use strict";

/**
 * 表格/代码栅格导出须带边框与单元格背景（对齐 lightbox），勿只剩文字。
 * SVG 下载与 FO 路径勿改坏。
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const mdm = fs.readFileSync(path.join(root, "extra-panels", "mdm.js"), "utf8");
const mdread = fs.readFileSync(path.join(root, "mdread", "preview.js"), "utf8");

let n = 0;
function t(name, fn) {
  fn();
  n += 1;
}

function sliceFn(src, startNeedle, endNeedle) {
  const a = src.indexOf(startNeedle);
  assert.ok(a >= 0, `missing ${startNeedle}`);
  const b = src.indexOf(endNeedle, a + 1);
  assert.ok(b > a, `missing end ${endNeedle}`);
  return src.slice(a, b);
}

t("MDM：inlineComputedStyles 用 border longhand + background-color", () => {
  const fn = sliceFn(
    mdm,
    "function inlineComputedStylesForCapture",
    "function resolveCaptureBg"
  );
  assert.ok(fn.includes("border-${side}-width") || fn.includes("border-") && fn.includes("-width"));
  assert.ok(fn.includes("background-color"));
  assert.ok(mdm.includes("normalizeCssColorForCapture"));
  assert.ok(!/\n\s*"border",\s*\n/.test(fn), "勿依赖 border 简写（计算值常为空）");
  assert.ok(!/\n\s*"background",\s*\n/.test(fn), "勿写 background 简写覆盖已解析色");
  assert.ok(fn.includes("border-collapse"));
  assert.ok(fn.includes('sides = ["top", "right", "bottom", "left"]') || fn.includes('"top"'));
});

t("MDM：表格 HTML 捕获优先非 FO；SVG 仍可 FO", () => {
  const cap = sliceFn(
    mdm,
    "async function captureLightboxVisual",
    "async function rasterizeSvgMarkupHtml2Canvas"
  );
  assert.ok(/svg\s*\?\s*\[\s*true\s*,\s*false\s*\]\s*:\s*\[\s*false\s*\]/.test(cap));
  assert.ok(cap.includes("inlineComputedStylesForCapture"));
});

t("MDM：表格导出仍走 rasterizeLightboxDom→capture；SVG 同步下载保留", () => {
  const exp = sliceFn(
    mdm,
    "async function exportLightbox",
    'els.preview.addEventListener("click"'
  );
  assert.ok(exp.includes("previewMode === \"table\""));
  assert.ok(exp.includes("rasterizeLightboxDom(layer"));
  assert.ok(exp.includes('fmt === "svg"'));
  assert.ok(exp.includes("image/svg+xml"));
});

t("mdread：表格 inline longhand；HTML 非 FO；SVG 可 FO", () => {
  const inline = sliceFn(
    mdread,
    "function inlineComputedStylesForCapture",
    "async function rasterizeDomAsImage"
  );
  assert.ok(inline.includes("border-") && inline.includes("-width"));
  assert.ok(inline.includes("background-color"));
  const rast = sliceFn(
    mdread,
    "async function rasterizeDomAsImage",
    "function isSvgTextTarget"
  );
  assert.ok(/isSvg\s*\?\s*\[\s*true\s*,\s*false\s*\]\s*:\s*\[\s*false\s*\]/.test(rast));
  assert.ok(rast.includes("inlineComputedStylesForCapture"));
});

console.log(`md-lightbox-table-export-style.test.js: ${n} passed`);

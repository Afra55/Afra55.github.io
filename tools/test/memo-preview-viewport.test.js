"use strict";

/** 备忘录预览弹框：视口单位跟随窗口，禁止写死大图 max-px */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const css = fs.readFileSync(path.join(__dirname, "..", "styles", "panels", "memo.css"), "utf8");
const js = fs.readFileSync(path.join(__dirname, "..", "memo.js"), "utf8");

let n = 0;
function t(name, fn) {
  fn();
  n += 1;
}

t("图片预览弹框用 vw/vh，无 1100/1600 硬顶", () => {
  const block = css.slice(css.indexOf(".memo-preview-dlg {"), css.indexOf(".memo-preview-dlg[open]"));
  assert.ok(/96vw|98vw|100vw/.test(block));
  assert.ok(/94vh|96vh|100vh/.test(block));
  assert.ok(!/1600px/.test(block));
  assert.ok(!/1100px/.test(block));
  const img = css.slice(
    css.indexOf('.memo-preview-dlg[data-preview-kind="image"]'),
    css.indexOf('.memo-preview-dlg[data-preview-kind="video"]')
  );
  assert.ok(/96vw|calc\(100vw/.test(img));
  assert.ok(/94vh|calc\(100vh/.test(img));
});

t("JS 不再给预览弹框写死像素宽", () => {
  const fn = js.slice(js.indexOf("function syncPreviewDialogWidth"), js.indexOf("function previewTypeLabel"));
  assert.ok(fn.includes('lightbox.style.width = ""'));
  assert.ok(fn.includes('lightbox.style.maxWidth = ""'));
  assert.ok(!/\$\{w\}px/.test(fn));
  assert.ok(!/1100/.test(fn));
});

t("窗口 resize 时图片重新 fit", () => {
  assert.ok(js.includes('window.addEventListener("resize"'));
  assert.ok(js.includes("fitImageZoom()"));
  const zoom = js.slice(js.indexOf("function bindImageZoom"), js.indexOf("function isVideoPreviewOpen"));
  assert.ok(zoom.includes("fitImageZoom()"));
});

console.log(`memo-preview-viewport.test.js: ${n} passed`);

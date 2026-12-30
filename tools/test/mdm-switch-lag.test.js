"use strict";

/**
 * 文档管理：列表多 / 长文切换不能整表重绘，也不能同步预览堵住点击。
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const mdm = fs.readFileSync(path.join(root, "extra-panels", "mdm.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles", "panels", "mdm.css"), "utf8");
const mdread = fs.readFileSync(path.join(root, "mdread", "app.js"), "utf8");

let n = 0;
function t(name, fn) {
  fn();
  n += 1;
}

t("切换文档走 scheduleOpenPreview，不在 openDoc 里同步 renderPreview", () => {
  const open = mdm.slice(mdm.indexOf("async function openDoc"), mdm.indexOf("async function openLinkedDoc"));
  assert.ok(open.includes("scheduleOpenPreview()"));
  assert.ok(open.includes("updateItemClasses()"));
  assert.ok(open.includes("scheduleBacklinks()"));
  assert.ok(!/\brenderPreview\s*\(/.test(open));
  assert.ok(!/\brenderSidebar\s*\(/.test(open));
});

t("纯编辑模式切换只标预览过期", () => {
  const fn = mdm.slice(mdm.indexOf("function scheduleOpenPreview"), mdm.indexOf("function renderPreview"));
  assert.ok(fn.includes('state.viewMode === "edit"'));
  assert.ok(fn.includes("state.previewStale = true"));
  assert.ok(fn.includes("requestAnimationFrame"));
});

t("列表窗口未变时跳过 innerHTML", () => {
  const fn = mdm.slice(mdm.indexOf("function renderList"), mdm.indexOf("// ---- editor (CM6) ----"));
  assert.ok(fn.includes("listPaintKey"));
  assert.ok(fn.includes("updateItemClasses()"));
});

t("保存后虚拟列表行不在视口也不整栏重建", () => {
  const save = mdm.slice(mdm.indexOf("async function saveCurrentInner"), mdm.indexOf("function hasUnsavedEdits"));
  assert.ok(save.includes("updateItemRow(item)"));
  assert.ok(!save.includes("renderSidebar()"));
});

t("复制前补渲预览", () => {
  const copy = mdm.slice(mdm.indexOf("async function copyPreviewToClipboard"), mdm.indexOf("async function writeRichClipboard"));
  assert.ok(copy.includes("ensurePreviewRendered()"));
});

t("预览区长块用 content-visibility，减轻一次排版", () => {
  assert.ok(css.includes("content-visibility: auto"));
  assert.ok(css.includes(".mdm-preview > *"));
});

t("阅读页长文渲染前先让出一帧", () => {
  const open = mdread.slice(mdread.indexOf("async function openText"), mdread.indexOf("async function openFile"));
  assert.ok(open.includes("requestAnimationFrame"));
  assert.ok(open.includes("doc.body.length > 8000"));
});

console.log(`mdm-switch-lag.test.js: ${n} passed`);

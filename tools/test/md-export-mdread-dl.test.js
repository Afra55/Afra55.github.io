"use strict";

/**
 * #747 后：导出进一步对齐预览；阅读页勿再被 showSaveFilePicker 卡住。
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

t("mdread：图片导出不再走另存为选路径 API", () => {
  const exp = mdread.slice(mdread.indexOf("async function exportFmt"), mdread.indexOf("async function materializeImgSrcBlob"));
  assert.ok(!/\bshowSaveFilePicker\b/.test(exp));
  assert.ok(!/\bshowSaveFilePicker\b/.test(mdread));
  assert.ok(exp.includes("downloadBlob(blob, outName)"));
  assert.ok(exp.includes("nonInertMountHost") || mdread.includes("function nonInertMountHost"));
});

t("mdread：downloadBlob 挂 dialog + MouseEvent", () => {
  const fn = mdread.slice(mdread.indexOf("function downloadBlob"), mdread.indexOf("function measureSvgSize"));
  assert.ok(fn.includes("nonInertMountHost"));
  assert.ok(fn.includes("MouseEvent") || fn.includes(".click()"));
  assert.ok(!/document\.body\.appendChild\(a\)/.test(fn));
});

t("mdread：栅格优先 SVG 本体并用 dialog 背景", () => {
  const exp = mdread.slice(mdread.indexOf("async function exportFmt"), mdread.indexOf("async function materializeImgSrcBlob"));
  assert.ok(exp.includes("rasterizeDomAsImage(liveSvg") || exp.includes('querySelector("svg")'));
  assert.ok(exp.includes("rasterizeDomAsImage(liveSvg, mime, 2, dlg)") || exp.includes("mime, 2, dlg"));
});

t("MDM：灯箱下载无 FilePicker；整文件禁止另存为选路径 API", () => {
  const exp = mdm.slice(mdm.indexOf("async function exportLightbox"), mdm.indexOf("els.preview.addEventListener(\"click\""));
  assert.ok(!/await pickSaveHandleForImage/.test(exp));
  assert.ok(!/\bshowSaveFilePicker\b/.test(exp));
  assert.ok(exp.includes("downloadBlob(blob, name)"));
  assert.ok(!/\bshowSaveFilePicker\b/.test(mdm), "MDM 不得再引入另存为选路径");
  assert.ok(!mdm.includes("pickSaveHandleForImage"));
  assert.ok(!mdm.includes("writeBlobToFileHandle"));
});

t("MDM：capture 用 dialog 背景、克隆 SVG 本体、无强制 16px 图边距", () => {
  const cap = mdm.slice(
    mdm.indexOf("async function captureLightboxVisual"),
    mdm.indexOf("async function rasterizeSvgMarkupHtml2Canvas")
  );
  assert.ok(cap.includes('el.closest?.("dialog")') || cap.includes('querySelector("dialog[open]")'));
  assert.ok(cap.includes('querySelector?.("svg")') || cap.includes('querySelector("svg")'));
  assert.ok(cap.includes('svg ? "0"') || cap.includes("padding:0") || /padding:\$\{svg \? "0"/.test(cap));
  // SVG 仍可 FO；表格 HTML 走非 FO（见 foOrder）
  assert.ok(cap.includes("foreignObjectRendering") && (cap.includes("[true, false]") || cap.includes("foreignObjectRendering: true")));
});

console.log(`md-export-mdread-dl.test.js: ${n} passed`);

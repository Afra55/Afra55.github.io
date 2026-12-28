"use strict";

/**
 * 截图导出（表格 / 代码）：dialog 的 html2canvas-ignore 会吞掉挂在里面的截图节点；样式表也不能被过滤掉。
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

t("pure：suspendHtml2CanvasIgnore 摘掉再还原", () => {
  assert.strictEqual(typeof pure.suspendHtml2CanvasIgnore, "function");
  const child = {
    nodeType: 1,
    parentElement: null,
    _attrs: { "data-html2canvas-ignore": "true" },
    hasAttribute(k) {
      return Object.prototype.hasOwnProperty.call(this._attrs, k);
    },
    removeAttribute(k) {
      delete this._attrs[k];
    },
    setAttribute(k, v) {
      this._attrs[k] = v;
    },
  };
  const parent = {
    nodeType: 1,
    parentElement: null,
    _attrs: { "data-html2canvas-ignore": "true" },
    hasAttribute(k) {
      return Object.prototype.hasOwnProperty.call(this._attrs, k);
    },
    removeAttribute(k) {
      delete this._attrs[k];
    },
    setAttribute(k, v) {
      this._attrs[k] = v;
    },
  };
  child.parentElement = parent;
  const restore = pure.suspendHtml2CanvasIgnore(child);
  assert.ok(!child.hasAttribute("data-html2canvas-ignore"));
  assert.ok(!parent.hasAttribute("data-html2canvas-ignore"));
  restore();
  assert.ok(child.hasAttribute("data-html2canvas-ignore"));
  assert.ok(parent.hasAttribute("data-html2canvas-ignore"));
});

t("MDM：runHtml2Canvas 会 suspend ignore + 校验像素", () => {
  assert.ok(mdm.includes("function runHtml2Canvas"));
  assert.ok(mdm.includes("suspendCaptureIgnore") || mdm.includes("suspendHtml2CanvasIgnore"));
  const fn = mdm.slice(mdm.indexOf("async function runHtml2Canvas"), mdm.indexOf("async function rasterizeSvgMarkupHtml2Canvas"));
  assert.ok(fn.includes("data-html2canvas-ignore") || fn.includes("suspendCaptureIgnore"));
  assert.ok(fn.includes("截图像素为空"));
  assert.ok(fn.includes("ignoreElements"));
  assert.ok(fn.includes("HEAD|STYLE|LINK"), "样式表被滤掉会丢折行与公式排版");
  assert.ok(mdread.includes("HEAD|STYLE|LINK"));
});

t("MDM：截图后 downloadBlob，不拦在 FilePicker", () => {
  const exp = mdm.slice(mdm.indexOf("async function exportLightbox"), mdm.indexOf("els.preview.addEventListener(\"click\""));
  assert.ok(exp.includes("rasterizeLightboxDom(") && exp.includes("downloadBlob(blob, name)"));
  assert.ok(exp.includes("image/svg+xml"));
  assert.ok(!/\bshowSaveFilePicker\b/.test(mdm));
});

t("MDM：lightbox 仍带 html2canvas-ignore（整页导出用）", () => {
  assert.ok(mdm.includes('dlg.setAttribute("data-html2canvas-ignore", "true")'));
});

t("mdread：图片导出 suspend ignore，且不用 showSaveFilePicker", () => {
  assert.ok(mdread.includes("function suspendCaptureIgnore"));
  assert.ok(!mdread.includes("showSaveFilePicker"));
  assert.ok(mdread.includes("截图像素为空"));
});

console.log(`md-lightbox-raster-ignore.test.js: ${n} passed`);

"use strict";

/**
 * 图片格式（PNG/JPEG/WebP）导出：dialog 的 html2canvas-ignore 会吞掉挂在里面的截图节点。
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
});

t("MDM：图片格式栅格化后 downloadBlob，不拦在 FilePicker", () => {
  const exp = mdm.slice(mdm.indexOf("async function exportLightbox"), mdm.indexOf("els.preview.addEventListener(\"click\""));
  assert.ok(!/await pickSaveHandleForImage/.test(exp));
  assert.ok(exp.includes("downloadBlob(blob, name)"));
  assert.ok(exp.includes("captureLightboxVisual(svgHost") || exp.includes("runHtml2Canvas"));
  // SVG 同步分支仍在，勿改坏
  assert.ok(exp.includes('fmt === "svg"'));
  assert.ok(exp.includes("image/svg+xml"));
  assert.ok(!/\bshowSaveFilePicker\b/.test(mdm));
});

t("MDM：lightbox 仍带 html2canvas-ignore（整页导出用）", () => {
  assert.ok(mdm.includes('dlg.setAttribute("data-html2canvas-ignore", "true")'));
});

t("mdread：图片导出 suspend ignore，且不用 showSaveFilePicker", () => {
  assert.ok(mdread.includes("function suspendCaptureIgnore"));
  const exp = mdread.slice(mdread.indexOf("async function exportFmt"), mdread.indexOf("async function materializeImgSrcBlob"));
  assert.ok(!exp.includes("showSaveFilePicker"));
  assert.ok(mdread.includes("截图像素为空"));
});

console.log(`md-lightbox-raster-ignore.test.js: ${n} passed`);

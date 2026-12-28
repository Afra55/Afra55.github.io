"use strict";

/**
 * MD 放大预览下载：modal dialog 下 a 须挂进 dialog；blob/data/assets 可落文件。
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

t("pure：downloadAnchorHost 优先 dialog[open]", () => {
  assert.strictEqual(typeof pure.downloadAnchorHost, "function");
  const body = { id: "body" };
  const dlg = { id: "dlg" };
  const doc = {
    body,
    querySelector(sel) {
      return sel === "dialog[open]" ? this._open : null;
    },
    _open: null,
  };
  assert.strictEqual(pure.downloadAnchorHost(doc), body);
  doc._open = dlg;
  assert.strictEqual(pure.downloadAnchorHost(doc), dlg);
});

t("pure：stripXmlDeclaration", () => {
  assert.strictEqual(
    pure.stripXmlDeclaration('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>'),
    '<svg xmlns="http://www.w3.org/2000/svg"/>'
  );
});

t("MDM：downloadBlob 挂 nonInertMountHost，非 body 硬编码，无 FilePicker", () => {
  assert.ok(mdm.includes("function nonInertMountHost"));
  const fn = mdm.slice(mdm.indexOf("function downloadBlob"), mdm.indexOf("function themeVars"));
  assert.ok(fn.includes("nonInertMountHost"));
  assert.ok(!/document\.body\.appendChild\(a\)/.test(fn));
  assert.ok(fn.includes("host.appendChild(a)"));
  assert.ok(fn.includes("a.download"));
  assert.ok(!fn.includes("showSaveFilePicker"));
  assert.ok(!fn.includes("pickSaveHandleForImage"));
});

t("MDM：图片原文件优先读库，其次按地址取；外站不可读时新标签打开", () => {
  const fn = mdm.slice(mdm.indexOf("async function readImageFile"), mdm.indexOf("async function downloadPreviewImage"));
  assert.ok(fn.includes("readAssetBlob(path)"));
  assert.ok(fn.includes("F.fetchImageBlob(src)"));
  assert.ok(fn.includes("imageExtOfBlob"));
  assert.ok(fn.includes('"CORS"') && fn.includes("window.open(info.src"));
});

t("MDM：html2canvas 前去掉 XML 声明", () => {
  const fn = mdm.slice(
    mdm.indexOf("async function rasterizeSvgMarkupHtml2Canvas"),
    mdm.indexOf("async function rasterizeImgElement")
  );
  assert.ok(fn.includes("stripXmlDeclaration") || fn.includes("<?xml"));
});

t("mdread：downloadBlob 挂 dialog[open]；图片下原文件", () => {
  assert.ok(mdread.includes("function nonInertMountHost"));
  const fn = mdread.slice(mdread.indexOf("function downloadBlob"), mdread.indexOf("function decorateTools"));
  assert.ok(fn.includes("nonInertMountHost"));
  const img = mdread.slice(mdread.indexOf("async function downloadImage"), mdread.indexOf("function imageInfo"));
  assert.ok(img.includes("F.fetchImageBlob(src)") && img.includes("imageExtOfBlob") && img.includes('"CORS"'));
});

console.log(`md-lightbox-download-host.test.js: ${n} passed`);

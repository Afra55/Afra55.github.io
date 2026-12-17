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

t("pure：stripXmlDeclaration / guessImageDownloadName", () => {
  assert.strictEqual(
    pure.stripXmlDeclaration('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>'),
    '<svg xmlns="http://www.w3.org/2000/svg"/>'
  );
  assert.strictEqual(pure.guessImageDownloadName("blob:https://x/y", "a.png"), "a.png");
  assert.strictEqual(pure.guessImageDownloadName("data:image/jpeg;base64,xx"), "image.jpg");
  assert.strictEqual(pure.guessImageDownloadName("assets/foo/bar.webp"), "bar.webp");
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

t("MDM：lightbox 原图 + materialize blob/data/assets", () => {
  assert.ok(mdm.includes('data-fmt="src"'));
  assert.ok(mdm.includes("function materializeLightboxImageBlob"));
  assert.ok(mdm.includes('readAssetBlob(exportAssetRel)'));
  assert.ok(mdm.includes("/^(blob:|data:)/i"));
  assert.ok(mdm.includes("assetRel"));
  const sync = mdm.slice(mdm.indexOf("function syncDownloadUi"), mdm.indexOf("async function materializeLightboxImageBlob"));
  assert.ok(sync.includes("dlSrcBtn.hidden = !isImg") || sync.includes("dlSrcBtn) dlSrcBtn.hidden = !isImg"));
});

t("MDM：html2canvas 前去掉 XML 声明", () => {
  const fn = mdm.slice(
    mdm.indexOf("async function rasterizeSvgMarkupHtml2Canvas"),
    mdm.indexOf("async function rasterizeImgElement")
  );
  assert.ok(fn.includes("stripXmlDeclaration") || fn.includes("<?xml"));
});

t("mdread：downloadBlob 挂 dialog[open] + materializeImgSrcBlob", () => {
  assert.ok(mdread.includes("function nonInertMountHost"));
  const fn = mdread.slice(mdread.indexOf("function downloadBlob"), mdread.indexOf("function measureSvgSize"));
  assert.ok(fn.includes("nonInertMountHost"));
  assert.ok(mdread.includes("function materializeImgSrcBlob"));
  assert.ok(mdread.includes("/^(blob:|data:)/i"));
});

console.log(`md-lightbox-download-host.test.js: ${n} passed`);

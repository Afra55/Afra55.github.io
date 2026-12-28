"use strict";

/**
 * 直接下载、不弹选路径；下载格式跟预览走（图表只下 SVG，表格 / 代码才截图）。
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const mdm = fs.readFileSync(path.join(root, "extra-panels", "mdm.js"), "utf8");
const mdread = fs.readFileSync(path.join(root, "mdread", "preview.js"), "utf8");
const rdExport = mdread.slice(mdread.indexOf("async function exportFmt"), mdread.indexOf('dlSum?.addEventListener("click"'));
const mdmExport = mdm.slice(mdm.indexOf("async function exportLightbox"), mdm.indexOf('els.preview.addEventListener("click"'));

let n = 0;
function t(name, fn) {
  fn();
  n += 1;
}

t("mdread：不走另存为选路径 API，直接 blob 下载", () => {
  assert.ok(rdExport.length > 200);
  assert.ok(!/\bshowSaveFilePicker\b/.test(mdread));
  assert.ok(rdExport.includes("downloadBlob("));
});

t("mdread：downloadBlob 挂 dialog + MouseEvent", () => {
  const fn = mdread.slice(mdread.indexOf("function downloadBlob"), mdread.indexOf("function decorateTools"));
  assert.ok(fn.includes("nonInertMountHost"));
  assert.ok(fn.includes("MouseEvent"));
  assert.ok(!/document\.body\.appendChild\(a\)/.test(fn));
});

t("mdread：图表下 SVG、图片下原文件，都不栅格化", () => {
  const svg = rdExport.slice(rdExport.indexOf('mode === "svg"'), rdExport.indexOf('fmt === "src"'));
  assert.ok(svg.includes("image/svg+xml") && svg.includes("downloadImage(data)"));
  assert.ok(!svg.includes("rasterizeDomAsImage"));
  assert.ok(!mdread.includes("rasterizeDomAsImage(liveSvg"));
});

t("MDM：灯箱下载无 FilePicker；整文件禁止另存为选路径 API", () => {
  assert.ok(mdmExport.length > 200);
  assert.ok(mdmExport.includes("downloadBlob("));
  assert.ok(!/\bshowSaveFilePicker\b/.test(mdm), "MDM 不得再引入另存为选路径");
  assert.ok(!mdm.includes("pickSaveHandleForImage"));
  assert.ok(!mdm.includes("writeBlobToFileHandle"));
});

t("MDM：图表下 SVG、图片下原文件，都不栅格化", () => {
  const direct = mdmExport.slice(mdmExport.indexOf('mode === "svg"'), mdmExport.indexOf('fmt === "code"'));
  assert.ok(direct.includes("image/svg+xml") && direct.includes("saveImageFile(image)"));
  assert.ok(!/captureLightboxVisual|rasterize|toBlob/.test(direct));
});

t("两端：图表 / 图片点「下载」直接落文件，不展开格式菜单", () => {
  for (const src of [mdread, mdm]) {
    const fn = src.slice(src.indexOf('dlSum?.addEventListener("click"'));
    assert.ok(/if \(!isDirect\(\)\) return;\s*e\.preventDefault\(\);/.test(fn.slice(0, 200)));
  }
});

console.log(`md-export-mdread-dl.test.js: ${n} passed`);

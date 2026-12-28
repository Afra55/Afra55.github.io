"use strict";

/**
 * 代码/表格是网页内容、没有原格式：下载菜单给 PNG/JPEG/WebP；图表与图片不给转格式的选项。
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

t("MDM：代码/表格可截图导出；图表/图片按钮写明原格式", () => {
  assert.ok(mdm.includes("function rasterizeLightboxDom"));
  for (const fmt of ["png", "jpeg", "webp", "csv", "table-html", "code"]) assert.ok(mdm.includes(`data-fmt="${fmt}"`), fmt);
  assert.ok(!mdm.includes('data-fmt="svg"'), "图表不再走格式菜单");
  const sync = mdm.slice(mdm.indexOf("const isDirect"), mdm.indexOf("async function rasterizeLightboxDom"));
  assert.ok(sync.includes('previewMode === "svg" || previewMode === "img"'));
  assert.ok(sync.includes("`下载 ${"));
});

t("mdread：下载菜单含 PNG/JPEG/WebP + 源文件", () => {
  assert.ok(mdread.includes('data-fmt="png"'));
  assert.ok(mdread.includes('data-fmt="jpeg"'));
  assert.ok(mdread.includes('data-fmt="webp"'));
  assert.ok(mdread.includes("function rasterizeDomAsImage"));
  assert.ok(mdread.includes("html2canvas.min.js"));
  assert.ok(mdread.includes("PNG 图片"));
});

t("MDM/mdread：modal 下载挂 dialog", () => {
  assert.ok(mdm.includes("dialog[open]") || mdm.includes("downloadAnchorHost"));
  assert.ok(mdread.includes("dialog[open]"));
});

console.log(`md-lightbox-img-dl.test.js: ${n} passed`);

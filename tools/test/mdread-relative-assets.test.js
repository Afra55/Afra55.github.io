"use strict";

/** MD 阅读：相对路径图片应对齐 MDM 预览（blob 解析） */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const preview = fs.readFileSync(path.join(__dirname, "..", "mdread", "preview.js"), "utf8");
const app = fs.readFileSync(path.join(__dirname, "..", "mdread", "app.js"), "utf8");

let n = 0;
function t(name, fn) {
  fn();
  n += 1;
}

t("preview 暴露相对路径判定与 sanitize", () => {
  assert.ok(preview.includes("function isRelativeRef"));
  assert.ok(preview.includes("function sanitizeRelPath"));
  assert.ok(preview.includes("function resolvePreviewAssets"));
  assert.ok(preview.includes("isRelativeRef,"));
  assert.ok(preview.includes("sanitizeRelPath,"));
});

t("render 后调用 resolvePreviewAssets", () => {
  assert.ok(preview.includes("await resolvePreviewAssets(preview, resolveAsset, assetUrlCache)"));
  assert.ok(preview.includes("setResolveAsset"));
  assert.ok(preview.includes("data-mdread-asset"));
});

t("阅读页从 MDM IDB / 文件夹句柄读 assets", () => {
  assert.ok(app.includes('MDM_IDB_NAME = "devtools-mdm"'));
  assert.ok(app.includes('MDM_DIR_KEY = "mdm-dir-handle"'));
  assert.ok(app.includes("readAssetFromMdm"));
  assert.ok(app.includes("readAssetFromFileParent"));
  assert.ok(app.includes("resolveAssetBlob"));
  assert.ok(app.includes('source.kind === "mdm"'));
  assert.ok(app.includes("resolveAsset:"));
});

t("createPreview 注入 resolveAsset", () => {
  assert.ok(app.includes("resolveAsset: (rel) => resolveAssetBlob(rel)"));
  assert.ok(app.includes("eng.setResolveAsset"));
});

console.log(`mdread-relative-assets.test.js: ${n} passed`);

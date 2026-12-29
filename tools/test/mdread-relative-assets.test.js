"use strict";

/** MD 阅读：相对路径图片应对齐 MDM 预览（blob 解析） */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const preview = fs.readFileSync(path.join(__dirname, "..", "mdread", "preview.js"), "utf8");
const app = fs.readFileSync(path.join(__dirname, "..", "mdread", "app.js"), "utf8");
const html = fs.readFileSync(path.join(__dirname, "..", "mdread", "index.html"), "utf8");

let n = 0;
function t(name, fn) {
  fn();
  n += 1;
}

t("预览：相对地址先摘下，渲染后换成 blob，缺的报给上层", () => {
  assert.ok(preview.includes("F.parkRelativeAssets(renderMarkdown(md, text), MP.isRelativeRef)"));
  assert.ok(preview.includes("resolvePreviewAssets(preview, opts.resolveAsset, assetUrlCache)"));
  assert.ok(preview.includes("opts.onMissing?.(missing)"));
  assert.ok(preview.includes("data-mdread-asset"));
});

t("从 MDM 文件夹句柄 / IDB 读；本地存储模式不碰旧文件夹", () => {
  assert.ok(app.includes('MDM_IDB_NAME = "devtools-mdm"'));
  assert.ok(app.includes('MDM_DIR_KEY = "mdm-dir-handle"'));
  assert.ok(app.includes("readAssetFromMdm"));
  assert.ok(app.includes('if (source.mdmMode === "idb") return null;'));
});

t("本地文件：没有同目录权限时给按钮选文件夹（FileSystemHandle 没有 getParent）", () => {
  assert.ok(!app.includes("getParent"));
  assert.ok(app.includes("async function pickAssetRoot"));
  assert.ok(app.includes("dir.resolve(source.handle)"));
  assert.ok(html.includes('id="mr-assets"') && html.includes("webkitdirectory"));
});

t("引用按文档所在目录解析", () => {
  assert.ok(app.includes("MP.resolveRefCandidates(source.docPath, ref)"));
  assert.ok(app.includes("resolveAsset: resolveAssetBlob"));
});

t("单篇文件记住配过的文件夹，!include 缺文件也提示", () => {
  assert.ok(app.includes('DOC_ROOTS_KEY = "doc-roots-v1"'));
  assert.ok(app.includes("await knownPlace(handle, file.name, text)"));
  assert.ok(app.includes("await knownPlace(null, name, text)"));
  assert.ok(app.includes("await rememberDocRoot(root, source.docPath)"));
  assert.ok(app.includes("function chartLocalRefs"));
  assert.ok(app.includes("noteChartMiss(ref)"));
});

console.log(`mdread-relative-assets.test.js: ${n} passed`);

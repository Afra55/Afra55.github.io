"use strict";

/** mdread：刷新恢复会话 + 图片放大 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const app = fs.readFileSync(path.join(__dirname, "..", "mdread", "app.js"), "utf8");
const preview = fs.readFileSync(path.join(__dirname, "..", "mdread", "preview.js"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "mdread", "app.css"), "utf8");
const html = fs.readFileSync(path.join(__dirname, "..", "mdread", "index.html"), "utf8");

let n = 0;
function t(name, fn) {
  fn();
  n += 1;
}

t("会话：IndexedDB 持久化 handle/mdm/blob，fresh 清空", () => {
  assert.ok(app.includes('SESSION_IDB = "devtools-mdread"'));
  assert.ok(app.includes("function persistSession") || app.includes("async function persistSession"));
  assert.ok(app.includes("async function restoreSession"));
  assert.ok(app.includes("isFreshLaunch"));
  assert.ok(app.includes("clearSession"));
  assert.ok(app.includes('sess.kind === "handle"'));
  assert.ok(app.includes("已恢复并加载"));
});

t("刷新读盘最新：handle getFile / mdm readAsset", () => {
  assert.ok(app.includes("openFromHandle(sess.handle, place)"));
  assert.ok(app.includes("await readMdmDocText()"));
  // 交接只用一次，去掉 ?handoff 后刷新才会走恢复会话
  assert.ok(app.includes('history.replaceState(null, "", location.pathname)'));
  assert.ok(app.includes("pageshow"));
});

t("勾选写回：忽略自写 echo，重载保滚动", () => {
  assert.ok(app.includes("ignoreExternalUntil") || app.includes("shouldIgnoreExternal"));
  assert.ok(app.includes("preserveScroll"));
  assert.ok(app.includes("sameMdText"));
});

t("图片放大：工具条 + lightbox img + 双击", () => {
  assert.ok(preview.includes("mdm-img-wrap"));
  assert.ok(preview.includes('kind === "img"') || preview.includes('mode === "img"'));
  assert.ok(preview.includes("openImgLightbox"));
  assert.ok(preview.includes('"dblclick"'));
  assert.ok(css.includes(".mdm-img-wrap"));
  assert.ok(css.includes(".lb-host.is-img") || css.includes(".lb-stage.is-img-mode"));
});

t("阅读页加载 mdm-pure", () => {
  assert.ok(html.includes("mdm-pure.js"));
});

console.log(`mdread-session-img.test.js: ${n} passed`);

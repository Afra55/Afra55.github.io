"use strict";

/** MD 阅读空态：要有品牌、主按钮、拖放区，不能只剩两行字 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..", "mdread");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "app.css"), "utf8");
const js = fs.readFileSync(path.join(root, "app.js"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");

let n = 0;
function t(name, fn) {
  fn();
  n += 1;
}

t("空态有品牌与主 CTA", () => {
  assert.ok(html.includes('class="empty-brand"'));
  assert.ok(html.includes("MD 阅读"));
  assert.ok(html.includes('id="mr-open-btn"'));
  assert.ok(html.includes('id="mr-paste-btn"'));
  assert.ok(html.includes('id="mr-empty-zone"'));
});

t("空态三档 + 更多；阅读中大纲底栏可开配色弹框", () => {
  assert.ok(html.includes('id="mr-theme"'));
  assert.ok(html.includes('data-read-theme="paper"'));
  assert.ok(html.includes('data-read-theme="sepia"'));
  assert.ok(html.includes('data-read-theme="soft"'));
  assert.ok(html.includes("mr-theme-more"));
  assert.ok(html.includes("mr-outline-theme-btn"));
  assert.ok(html.includes("mr-theme-modal"));
  assert.ok(!html.includes("mr-theme-fab"));
  assert.ok(js.includes("READ_THEMES"));
  assert.ok(js.includes("applyReadTheme"));
  assert.ok(js.includes("openThemeModal"));
  assert.ok(js.includes("devtools-mdread-theme-v1"));
  assert.ok(js.includes('return "paper"'));
  assert.ok(css.includes(".empty-theme-chip"));
  assert.ok(css.includes(".outline-theme-btn"));
  assert.ok(!css.includes(".read-theme-fab"));
});

t("样式覆盖拖放区与空态氛围", () => {
  assert.ok(css.includes(".empty-zone"));
  assert.ok(css.includes(".empty-cta"));
  assert.ok(css.includes("body:not(.has-doc)"));
});

t("空态写明图表、文件夹和做不到的事", () => {
  assert.ok(html.includes("empty-support"));
  assert.ok(html.includes("PlantUML"));
  assert.ok(html.includes("打开文件夹"));
  assert.ok(html.includes("二维码"));
  assert.ok(html.includes("瓦片地图"));
  assert.ok(html.includes("公式") && html.includes("Bootstrap"));
  assert.ok(html.includes("先选一次它所在的文件夹"));
  assert.ok(!html.includes("二维码和公式"));
  assert.ok(css.includes(".empty-support"));
});

t("空态可打开 / 粘贴", () => {
  assert.ok(js.includes("bindPick(emptyZone)"));
  assert.ok(js.includes("pasteMarkdownText"));
  assert.ok(js.includes('openText(text, "clipboard.md"'));
});

t("SW 壳缓存已升版", () => {
  assert.ok(/mdread-shell-v1[9]|mdread-shell-v[2-9]\d/.test(sw));
});

t("大纲列表可滚，条目不被 flex 压扁", () => {
  assert.ok(/\.outline\s*\{[\s\S]*?overflow:\s*hidden/.test(css));
  assert.ok(/\.outline-body\s*\{[\s\S]*?overflow-y:\s*auto/.test(css));
  assert.ok(/\.outline-body\s*\{[\s\S]*?flex:\s*1\s+1\s+0/.test(css));
  assert.ok(/\.outline-item\s*\{[\s\S]*?flex:\s*0\s+0\s+auto/.test(css));
  assert.ok(html.includes("outline-foot"));
});

t("空页不会被 display:grid 顶出「未命名」", () => {
  assert.ok(css.includes(".layout[hidden]"));
  assert.ok(css.includes("body:not(.has-doc) .layout"));
  assert.ok(css.includes("body.has-doc .drop-hint"));
  assert.ok(!html.includes(">未命名<"));
});

console.log(`mdread-empty-ux.test.js: ${n} passed`);

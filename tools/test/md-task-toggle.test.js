"use strict";

/** 任务复选框：跳过代码块计数；MDM/mdread 接线 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const P = require(path.join(__dirname, "..", "lib", "mdm-pure.js"));
const mdm = fs.readFileSync(path.join(__dirname, "..", "extra-panels", "mdm.js"), "utf8");
const preview = fs.readFileSync(path.join(__dirname, "..", "mdread", "preview.js"), "utf8");
const app = fs.readFileSync(path.join(__dirname, "..", "mdread", "app.js"), "utf8");

let n = 0;
function t(name, fn) {
  fn();
  n += 1;
}

t("toggleMarkdownTask 基本切换", () => {
  const a = P.toggleMarkdownTask("- [ ] one\n- [x] two\n", 0);
  assert.ok(a);
  assert.strictEqual(a.checked, true);
  assert.ok(a.text.includes("- [x] one"));
  assert.ok(a.text.includes("- [x] two"));
  const b = P.toggleMarkdownTask(a.text, 1);
  assert.strictEqual(b.checked, false);
  assert.ok(b.text.includes("- [ ] two"));
});

t("setMarkdownTask 绝对设置且可 no-op", () => {
  const src = "- [ ] a\n- [x] b\n";
  const same = P.setMarkdownTask(src, 1, true);
  assert.ok(same);
  assert.strictEqual(same.changed, false);
  assert.strictEqual(same.text, src);
  const set = P.setMarkdownTask(src, 0, true);
  assert.ok(set.changed);
  assert.ok(set.text.includes("- [x] a"));
});

t("normalizeMdText 统一换行", () => {
  assert.strictEqual(P.normalizeMdText("a\r\nb\r\n"), "a\nb\n");
  assert.strictEqual(P.normalizeMdText("\uFEFFx"), "x");
});

t("toggleMarkdownTask 跳过 fenced 代码块里的伪任务", () => {
  const src = "```\n- [ ] fake\n```\n\n- [ ] real\n";
  const r = P.toggleMarkdownTask(src, 0);
  assert.ok(r);
  assert.ok(r.text.includes("- [x] real"));
  assert.ok(r.text.includes("- [ ] fake"));
  assert.ok(r.at > 0);
});

t("mdm / mdread 使用 toggleMarkdownTask 且即时反馈", () => {
  assert.ok(mdm.includes("MP.toggleMarkdownTask"));
  assert.ok(mdm.includes("cb.checked = next"));
  assert.ok(preview.includes("mdm-task-cb"));
  assert.ok(!/cb\.disabled\s*=\s*true/.test(preview));
  assert.ok(app.includes("toggleTaskInCurrentDoc"));
});

t("mdread：自写回跳过外部重载 + 重渲保滚动", () => {
  assert.ok(app.includes("shouldIgnoreExternal") || app.includes("ignoreExternalUntil"));
  assert.ok(app.includes("selfWriting"));
  assert.ok(app.includes("sameMdText"));
  assert.ok(app.includes("preserveScroll"));
  assert.ok(app.includes("setScrollY") || app.includes("getScrollY"));
  assert.ok(app.includes("setMarkdownTask"));
});

t("MDM 粘贴忽略搜框 / cm-panel", () => {
  assert.ok(mdm.includes('.cm-panels'));
  assert.ok(mdm.includes('t.tagName === "INPUT"'));
  assert.ok(mdm.includes("勿抢粘贴") || mdm.includes("搜框"));
});

console.log(`md-task-toggle.test.js: ${n} passed`);

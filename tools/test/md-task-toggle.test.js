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

t("MDM 粘贴忽略搜框 / cm-panel", () => {
  assert.ok(mdm.includes('.cm-panels'));
  assert.ok(mdm.includes('t.tagName === "INPUT"'));
  assert.ok(mdm.includes("勿抢粘贴") || mdm.includes("搜框"));
});

console.log(`md-task-toggle.test.js: ${n} passed`);

"use strict";

/** 图表 / 图片共用件：导出框、同格式下载、中文桑基图、出错提示、底色与主题 */
const assert = require("assert");
const path = require("path");
const F = require(path.join(__dirname, "..", "lib", "md-figure.js"));

let n = 0;
function t(name, fn) {
  fn();
  n += 1;
}

t("导出框以 viewBox 为准：甘特图「今天」线不会把图撑成空白长条", () => {
  const box = F.chooseExportBox({ x: 0, y: 0, w: 1400, h: 196 }, { x: 0, y: 9, w: 9887, h: 162 });
  assert.deepStrictEqual(box, { x: 0, y: 0, w: 1400, h: 196 });
});

t("导出框吸收小幅溢出，文字不被切边", () => {
  const box = F.chooseExportBox({ x: 0, y: 0, w: 120, h: 162 }, { x: -10, y: 4, w: 125, h: 152 });
  assert.deepStrictEqual(box, { x: -14, y: 0, w: 134, h: 162 });
});

t("没有 viewBox 时用内容框并留边；都没有返回 null", () => {
  assert.deepStrictEqual(F.chooseExportBox(null, { x: 48, y: 11, w: 105, h: 36 }), { x: 40, y: 3, w: 121, h: 52 });
  assert.strictEqual(F.chooseExportBox({ x: 0, y: 0, w: 0, h: 0 }, null), null);
});

t("按文件头认真实格式：扩展名、MIME 不准也不会存错后缀", () => {
  const b = (...x) => Uint8Array.from(x);
  const s = (x) => Uint8Array.from(Buffer.from(x, "latin1"));
  assert.strictEqual(F.imageExtOfBytes(b(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10), "image/jpeg"), "png");
  assert.strictEqual(F.imageExtOfBytes(b(0xff, 0xd8, 0xff, 0xe0), "image/png"), "jpg");
  assert.strictEqual(F.imageExtOfBytes(s("GIF89a"), ""), "gif");
  assert.strictEqual(F.imageExtOfBytes(s("RIFF\x10\0\0\0WEBPVP8 "), ""), "webp");
  assert.strictEqual(F.imageExtOfBytes(s("\0\0\0\x20ftypavif"), ""), "avif");
  assert.strictEqual(F.imageExtOfBytes(s('<?xml version="1.0"?><!-- x --><svg xmlns="x">'), ""), "svg");
  assert.strictEqual(F.imageExtOfBytes(s("????"), "image/svg+xml; charset=utf-8"), "svg");
  assert.strictEqual(F.imageExtOfBytes(s("????"), "text/plain"), "");
});

t("下载文件名：换上真实扩展名，保留中文与空格，去非法字符", () => {
  assert.strictEqual(F.imageFileName("图 一.png", "jpg"), "图 一.jpg");
  assert.strictEqual(F.imageFileName("透明图", "png"), "透明图.png");
  assert.strictEqual(F.imageFileName('a/b:c*"d".webp', "webp"), "a b c d.webp");
  assert.strictEqual(F.imageFileName("", "svg"), "image.svg");
  assert.strictEqual(F.imageFileName("v1.2 架构", "png"), "v1.2 架构.png");
});

t("桑基图中文节点：占位送进解析器，出图后换回并转义", () => {
  const { src, restore } = F.prepareMermaid('sankey-beta\n\n%% 注释\n煤炭,发电,100\n"天然气, <气>",发电,60\nCoal,Power,5');
  assert.ok(!/煤炭|发电|天然气/.test(src));
  const rows = src.split("\n").slice(3);
  assert.strictEqual(rows[0], "mdnode0x,mdnode1x,100");
  assert.strictEqual(rows[1], "mdnode2x,mdnode1x,60");
  assert.strictEqual(rows[2], "Coal,Power,5");
  assert.strictEqual(restore("<text>mdnode0x 100</text><text>mdnode2x</text>"), "<text>煤炭 100</text><text>天然气, &lt;气&gt;</text>");
  const flow = "flowchart TD\n A[开始]";
  assert.strictEqual(F.prepareMermaid(flow).src, flow);
});

t("图表类型：跳过 front-matter 与注释", () => {
  assert.strictEqual(F.mermaidKind("---\ntitle: x\n---\n%% c\n\n  gantt\n"), "gantt");
  assert.strictEqual(F.mermaidKind("xychart-beta\n x"), "xychart-beta");
  assert.strictEqual(F.mermaidKind(""), "");
});

t("出错提示说人话：ZenUML 不支持、中文要引号、认不出类型", () => {
  assert.ok(/ZenUML.*不支持/.test(F.mermaidErrorHint(new Error("No diagram type detected"), "zenuml\n A->B")));
  assert.ok(/双引号/.test(F.mermaidErrorHint(new Error("Lexical error on line 2."), "xychart-beta\n x-axis [一月]")));
  assert.ok(/图表类型/.test(F.mermaidErrorHint(new Error("No diagram type detected matching"), "随便写")));
  assert.strictEqual(F.mermaidErrorHint(new Error("Parse error on line 3"), "flowchart TD\n A -->"), "Parse error on line 3");
});

t("Mermaid 配置：明暗各一套，互不残留", () => {
  const light = F.mermaidConfig("light");
  const dark = F.mermaidConfig("dark");
  assert.strictEqual(light.theme, "default");
  assert.strictEqual(dark.theme, "dark");
  assert.strictEqual(light.securityLevel, "strict");
  assert.strictEqual(light.themeCSS, "");
  assert.deepStrictEqual(dark.themeVariables, {});
  assert.ok(dark.themeCSS.includes(".treeView-node-label"));
});

t("透明图垫底：默认主题底；与主题底撞色时换对比更高的一边；不透明图不垫", () => {
  const img = (rgb, holes) => [...Array(16)].flatMap((_, i) => (i < holes ? [0, 0, 0, 0] : [...rgb, 255]));
  assert.strictEqual(F.choosePlate(img([20, 90, 200], 8), "#faf7f2"), "#faf7f2");
  assert.strictEqual(F.choosePlate(img([10, 10, 10], 8), "#0b1320"), "#ffffff");
  assert.strictEqual(F.choosePlate(img([250, 250, 250], 8), "#faf7f2"), "#1c1917");
  assert.strictEqual(F.choosePlate(img([10, 10, 10], 0), "#0b1320"), "");
});

t("放大先看全：大图缩进舞台，小图按上限放大", () => {
  assert.ok(Math.abs(F.fitScale(1000, 800, 5000, 1000, 1) - 0.192) < 1e-9);
  assert.strictEqual(F.fitScale(1000, 800, 100, 100, 2.5), 2.5);
  assert.strictEqual(F.fitScale(1000, 800, 100, 100, 1), 1);
  assert.strictEqual(F.fitScale(0, 0, 100, 100), 1);
});

t("颜色：按背景亮度判断明暗、对比度、混色", () => {
  assert.strictEqual(F.schemeOf("#FAF7F2"), "light");
  assert.strictEqual(F.schemeOf("#2E3440"), "dark");
  assert.ok(F.contrast("#000", "#fff") > 20.9);
  assert.strictEqual(F.contrast("x", "#fff"), 1);
  assert.strictEqual(F.mixHex("#000000", "#ffffff", 0.5), "#808080");
});

t("代码下载扩展名", () => {
  assert.strictEqual(F.codeExt("hljs language-python"), "py");
  assert.strictEqual(F.codeExt("language-plantuml"), "plantuml");
  assert.strictEqual(F.codeExt(""), "txt");
});

console.log(`md-figure.test.js: ${n} passed`);

"use strict";

const assert = require("assert");
const path = require("path");
const P = require(path.join(__dirname, "..", "lib", "mdm-pure.js"));

let n = 0;
function t(name, fn) {
  fn();
  n += 1;
}

t("slugify 基本", () => {
  assert.strictEqual(P.slugify("Hello World"), "Hello-World");
  assert.strictEqual(P.slugify("a/b:c*d?e"), "a-b-c-d-e");
  assert.strictEqual(P.slugify(""), "doc");
  assert.strictEqual(P.slugify("  ..x..  "), "x");
  assert.strictEqual(P.slugify("x".repeat(100)).length, 60);
  assert.strictEqual(P.slugify("", "fb"), "fb");
});

t("parseFrontMatter", () => {
  const r = P.parseFrontMatter("---\ntitle: 标题\ntags: [a, b]\n---\n\n正文");
  assert.strictEqual(r.title, "标题");
  assert.deepStrictEqual(r.tags, ["a", "b"]);
  assert.strictEqual(r.body.trim(), "正文");

  // 带特殊符号的标题 / 标签：写出去别的软件也认，读回来一字不差
  for (const s of ["普通", "接口: 登录", '他说"好"', '"引"号', "[草稿] 一", "a #b", "结尾:", "- 列", "O'Neil", "反\\斜: x", "C# 12:30"]) {
    const doc = P.parseFrontMatter(`---\ntitle: ${P.yamlText(s)}\ntags: [前, ${P.yamlText(s, true)}, ${P.yamlText("a, b", true)}]\n---\n\n正文`);
    assert.strictEqual(doc.title, s);
    assert.deepStrictEqual(doc.tags, ["前", s, "a, b"]);
  }
  assert.strictEqual(P.yamlText("接口: 登录"), '"接口: 登录"');
  assert.strictEqual(P.yamlText("普通"), "普通");
  assert.deepStrictEqual(P.parseFrontMatter("---\ntags: a，b, 'c'\n---\n").tags, ["a", "b", "c"]);

  const nofm = P.parseFrontMatter("没有 fm 的正文");
  assert.strictEqual(nofm.title, "");
  assert.deepStrictEqual(nofm.tags, []);
  assert.strictEqual(nofm.body, "没有 fm 的正文");
});

t("isRelativeRef", () => {
  assert.strictEqual(P.isRelativeRef("assets/a.png"), true);
  assert.strictEqual(P.isRelativeRef("./assets/a.png"), true);
  assert.strictEqual(P.isRelativeRef("https://x/a.png"), false);
  assert.strictEqual(P.isRelativeRef("data:image/png;base64,xx"), false);
  assert.strictEqual(P.isRelativeRef("#anchor"), false);
  assert.strictEqual(P.isRelativeRef(""), false);
});

t("collectRawRefs 基本：图片 / 媒体 / 附件，跳过外链与 data", () => {
  const text =
    '![a](assets/a.png) <video src="assets/v.mp4"></video> [f](files/x.zip) ![](https://e.com/z.png) ![d](data:image/png;base64,xx)';
  assert.deepStrictEqual(P.collectRawRefs(text).sort(), ["assets/a.png", "assets/v.mp4", "files/x.zip"]);
});

t("front-matter CRLF + 引号", () => {
  const r = P.parseFrontMatter('---\r\ntitle: "A B"\r\ntags: [x, y]\r\n---\r\nbody');
  assert.strictEqual(r.title, "A B");
  assert.deepStrictEqual(r.tags, ["x", "y"]);
});

t("collectRawRefs HTML src/href", () => {
  assert.deepStrictEqual(P.collectRawRefs('<img src="a/b.png"><a href="c/d.pdf">x</a>').sort(), [
    "a/b.png",
    "c/d.pdf",
  ]);
});

t("slugify 中文/空格", () => {
  assert.strictEqual(P.slugify("我的 文档"), "我的-文档");
});

t("front-matter head 保留其它键", () => {
  const r = P.parseFrontMatter("---\ntitle: T\ndate: 2024-01-01\n---\nbody");
  assert.strictEqual(r.title, "T");
  assert.ok(r.head.includes("date: 2024-01-01"));
  assert.strictEqual(r.body.trim(), "body");
});

t("表格解析与生成", () => {
  const lines = ["前文", "| A | B |", "| --- | --- |", "| 1 | 2 |", "后文"];
  const r = P.parseTableAt(lines, 3);
  assert.strictEqual(r.start, 1);
  assert.strictEqual(r.end, 3);
  assert.deepStrictEqual(r.grid, [["A", "B"], ["1", "2"]]);
  assert.strictEqual(P.buildTable(r.grid), "| A | B |\n| --- | --- |\n| 1 | 2 |");
  // 单元格里的竖线：读出来是 |，写回去是 \|，列数不变
  const piped = ["| 命令 | 说明 |", "| --- | --- |", "| a \\| b | c |"];
  const pg = P.parseTableAt(piped, 0).grid;
  assert.deepStrictEqual(pg, [["命令", "说明"], ["a | b", "c"]]);
  assert.strictEqual(P.buildTable(pg), piped.join("\n"));
  assert.strictEqual(P.parseTableAt(lines, 0).start, 1);
  assert.strictEqual(P.parseTableAt(["foo", "bar", "baz"], 1), null);
});

t("resolveRefCandidates：先按文档目录，再按库根；中文 / 空格解码；不越出库", () => {
  const f = P.resolveRefCandidates;
  assert.deepStrictEqual(f("子/a.md", "img/s.png"), ["子/img/s.png", "img/s.png"]);
  assert.deepStrictEqual(f("子/a.md", "../assets/ok.png"), ["assets/ok.png"]);
  assert.strictEqual(f("a.md", "assets/%E5%9B%BE%20a.png")[0], "assets/图 a.png");
  assert.strictEqual(f("a.md", "<assets/a b.png>")[0], "assets/a b.png");
  assert.strictEqual(f("a.md", "100%.png")[0], "100%.png");
  assert.deepStrictEqual(f("子/a.md", "/assets/x.png"), ["assets/x.png"]);
  for (const bad of ["../x.png", "https://x/a.png", "file:///c/x.png", "C:/x.png", "#a", ""]) assert.deepStrictEqual(f("a.md", bad), [], bad);
});

t("collectRawRefs：尖括号、引用式、内层图片、HTML；跳过代码与脚注", () => {
  const text = [
    '![2](<assets/a b.png> "题")',
    "[![内](in.png)](out.md#节)",
    "![r][ref]",
    "",
    "[ref]: assets/ref.png",
    "[^1]: 脚注 说明",
    "",
    "```",
    "![x](code.png)",
    "```",
    "`![y](inline.png)` <img src='q/w.png'> ![p](a(1).png) [外](https://x/y.png)",
  ].join("\n");
  assert.deepStrictEqual(P.collectRawRefs(text), ["assets/a b.png", "in.png", "out.md#节", "assets/ref.png", "q/w.png", "a(1).png"]);
});

t("rewriteRefs / relativeRef / encodeRefPath", () => {
  const r = P.rewriteRefs('![a](x.png) `![a](x.png)` <img src="x.png">', (raw) => (raw === "x.png" ? "assets/x-2.png" : null));
  assert.strictEqual(r.count, 2);
  assert.strictEqual(r.text, '![a](assets/x-2.png) `![a](x.png)` <img src="assets/x-2.png">');
  assert.strictEqual(P.relativeRef("子/x.md", "assets/a.png"), "../assets/a.png");
  assert.strictEqual(P.relativeRef("a/b/c.md", "a/d/e.md"), "../d/e.md");
  assert.strictEqual(P.relativeRef("x.md", "assets/a.png"), "assets/a.png");
  assert.strictEqual(P.encodeRefPath("图 (1).png"), "图%20%281%29.png");
  assert.strictEqual(P.decodeRef(P.encodeRefPath("50%25 (a).png")), "50%25 (a).png");
});

t("matchDocRef：路径优先，同名才兜底，有歧义不乱认", () => {
  assert.strictEqual(P.matchDocRef("根.md", "子/a.md", ["a.md", "子/a.md"]), "子/a.md");
  assert.strictEqual(P.matchDocRef("根.md", "旧夹/a.md", ["x/a.md"]), "x/a.md");
  assert.strictEqual(P.matchDocRef("根.md", "旧夹/a.md", ["x/a.md", "y/a.md"]), null);
  assert.strictEqual(P.matchDocRef("根.md", "https://x/a.md", ["a.md"]), null);
});

t("改名只改指向那一篇的引用", () => {
  const r = P.replaceDocRefs("[a](子/旧.md) [b](%E5%AD%90/%E6%97%A7.md#t) [c](别的/旧.md)", "子/旧.md", "子/新.md", "根.md", ["子/旧.md", "别的/旧.md"]);
  assert.strictEqual(r.count, 2);
  assert.ok(r.text.includes("(子/新.md)") && r.text.includes("/新.md#t)") && r.text.includes("(别的/旧.md)"));
  assert.strictEqual(P.replaceDocRefs("[a](旧.md)", "子/旧.md", "子/新.md", "子/x.md", ["子/旧.md"]).text, "[a](新.md)");
});

t("导入：assets/ 里的 md 不当文档，但图片要跟着走", () => {
  assert.strictEqual(P.shouldSkipImportRelPath("夹/assets/x.md"), true);
  assert.strictEqual(P.shouldSkipImportAsset("夹/assets/x.png"), false);
  assert.strictEqual(P.shouldSkipImportAsset("夹/.trash/x.png"), true);
});

t("decodeTextSmart：UTF-8 / BOM / GBK", () => {
  assert.strictEqual(P.decodeTextSmart(Buffer.from("你好")), "你好");
  assert.strictEqual(P.decodeTextSmart(Buffer.from("\ufeff你好")), "你好");
  assert.strictEqual(P.decodeTextSmart(new Uint8Array([0xc4, 0xe3, 0xba, 0xc3])), "你好");
});

t("mdm.js：打开文件夹自动收录；空白稿与未写盘条目不参与改名识别", () => {
  const src = require("fs").readFileSync(path.join(__dirname, "..", "extra-panels", "mdm.js"), "utf8");
  const init = src.slice(src.indexOf("async function initAfterStorage"), src.indexOf("function CMresize"));
  assert.ok(/isFirst[\s\S]*syncFolderIndex[\s\S]*openInitialDoc\(\)/.test(init), "先收录再决定打开哪篇");
  const rec = src.slice(src.indexOf("async function reconcileRenames"), src.indexOf("async function syncFolderIndex"));
  assert.ok(rec.includes("!it.unsaved"));
  assert.ok(src.includes("newDoc({ auto: true })"));
});

t("改名后更新引用", () => {
  const r = P.replaceDocRefs('[见](a.md) 和 ![x](./a.md#h) 与 <a href="a.md">看</a>', "a.md", "b.md");
  assert.strictEqual(r.count, 3);
  assert.ok(r.text.includes("](b.md)"));
  assert.ok(r.text.includes("./b.md#h"));
  assert.ok(r.text.includes('href="b.md"'));
  assert.strictEqual(P.replaceDocRefs("没有引用", "a.md", "b.md").count, 0);
  assert.strictEqual(P.replaceDocRefs("[c](sub/a.md)", "a.md", "b.md").text, "[c](sub/b.md)");
  assert.strictEqual(P.replaceDocRefs("[c](a.md.bak)", "a.md", "b.md").count, 0);
});

t("表格对齐与无表头", () => {
  const lines = ["| 左 | 中 | 右 |", "| :--- | :---: | ---: |", "| 1 | 2 | 3 |"];
  const r = P.parseTableAt(lines, 0);
  assert.deepStrictEqual(r.align, ["left", "center", "right"]);
  assert.strictEqual(
    P.buildTable(r.grid, { align: r.align }),
    "| 左 | 中 | 右 |\n| :--- | :---: | ---: |\n| 1 | 2 | 3 |"
  );
  assert.strictEqual(
    P.buildTable([["1", "2"]], { header: false }),
    "|  |  |\n| --- | --- |\n| 1 | 2 |"
  );
});

t("搜索语法 tag:", () => {
  const a = P.parseSearch("tag:工作 报告");
  assert.deepStrictEqual(a.tags, ["工作"]);
  assert.strictEqual(a.q, "报告");
  const b = P.parseSearch("tag:\"a b\"");
  assert.deepStrictEqual(b.tags, ["a b"]);
  assert.strictEqual(b.q, "");
  assert.strictEqual(P.parseSearch("普通搜索").q, "普通搜索");
});

t("joinDocPath 拼接文档路径", () => {
  assert.strictEqual(P.joinDocPath("D:\\notes", "a.md"), "D:\\notes\\a.md");
  assert.strictEqual(P.joinDocPath("D:\\notes\\", "a.md"), "D:\\notes\\a.md");
  assert.strictEqual(P.joinDocPath("/home/me/notes", "a.md"), "/home/me/notes/a.md");
  assert.strictEqual(P.joinDocPath("", "a.md"), "");
  assert.strictEqual(P.joinDocPath("D:\\notes", ""), "");
});

t("front-matter tags 多行 YAML 列表", () => {
  const r = P.parseFrontMatter("---\ntitle: T\ntags:\n  - a\n  - b\n---\nbody");
  assert.deepStrictEqual(r.tags, ["a", "b"]);
  assert.strictEqual(r.title, "T");
  const r2 = P.parseFrontMatter("---\ntags: a, b\ntag: c\n---\nx");
  assert.deepStrictEqual(r2.tags, ["c"]);
  const r3 = P.parseFrontMatter("---\ntags: [a, b]\n---\nx");
  assert.deepStrictEqual(r3.tags, ["a", "b"]);
});

t("sanitizeRelPath 拒穿越与绝对路径", () => {
  assert.strictEqual(P.sanitizeRelPath("assets/a.png"), "assets/a.png");
  assert.strictEqual(P.sanitizeRelPath("./x/y.png"), "x/y.png");
  assert.strictEqual(P.sanitizeRelPath("../secret.png"), null);
  assert.strictEqual(P.sanitizeRelPath("a/../../b.png"), null);
  assert.strictEqual(P.sanitizeRelPath("C:/Windows/a.png"), null);
  assert.strictEqual(P.sanitizeRelPath("https://x/a.png"), null);
  assert.strictEqual(P.sanitizeRelPath("data:image/png;base64,xx"), null);
  assert.strictEqual(P.sanitizeRelPath(""), null);
  assert.strictEqual(P.sanitizeRelPath("con.png"), null);
  assert.strictEqual(P.sanitizeRelPath("ok/a:b.png"), null);
});

t("validateImportMarkdown 正常 / 拒二进制 / 空文件", () => {
  const ok = P.validateImportMarkdown("---\ntitle: 你好\n---\n\n正文", { fileName: "x.md" });
  assert.strictEqual(ok.ok, true);
  assert.strictEqual(ok.title, "你好");
  assert.strictEqual(ok.body.trim(), "正文");

  const empty = P.validateImportMarkdown("", { fileName: "empty.md" });
  assert.strictEqual(empty.ok, true);
  assert.strictEqual(empty.title, "empty");

  const bin = P.validateImportMarkdown("abc\0def", { fileName: "b.md" });
  assert.strictEqual(bin.ok, false);
  assert.ok(/二进制/.test(bin.error));

  const badType = P.validateImportMarkdown(null, { fileName: "n.md" });
  assert.strictEqual(badType.ok, false);

  const fromName = P.validateImportMarkdown("# hi", { fileName: "my-note.md" });
  assert.strictEqual(fromName.title, "my-note");

  const dirtyTitle = P.validateImportMarkdown("---\ntitle: a/b:c\n---\nx", { fileName: "z.md" });
  assert.ok(!/[\\/:*?]/.test(dirtyTitle.title));
});

t("mdm.js 导入走 validateImportMarkdown", () => {
  const src = require("fs").readFileSync(path.join(__dirname, "..", "extra-panels", "mdm.js"), "utf8");
  assert.ok(/validateImportMarkdown/.test(src));
  assert.ok(/sanitizeRelPath/.test(src));
  assert.ok(/校验并入库/.test(src));
});

t("normalizeImportFolderTagName 适配怪名字", () => {
  assert.strictEqual(P.normalizeImportFolderTagName("工作笔记"), "工作笔记");
  assert.strictEqual(P.normalizeImportFolderTagName("  My Docs  "), "My Docs");
  assert.strictEqual(P.normalizeImportFolderTagName("a/b:c*d?e"), "a b c d e");
  assert.strictEqual(P.normalizeImportFolderTagName("...hidden..."), "hidden");
  assert.strictEqual(P.normalizeImportFolderTagName("#话题"), "话题");
  assert.strictEqual(P.normalizeImportFolderTagName("默认"), "默认文件夹");
  assert.strictEqual(P.normalizeImportFolderTagName("默认", { defaultTagName: "默认" }), "默认文件夹");
  assert.strictEqual(P.normalizeImportFolderTagName("con"), "con_文件夹");
  assert.strictEqual(P.normalizeImportFolderTagName(""), "");
  assert.strictEqual(P.normalizeImportFolderTagName("."), "");
  assert.strictEqual(P.normalizeImportFolderTagName("..\u0000.."), "");
  assert.ok(P.normalizeImportFolderTagName("📚 读书").includes("读书"));
  assert.strictEqual(P.normalizeImportFolderTagName("x".repeat(80)).length, 48);
  // 零宽字符剥掉
  assert.strictEqual(P.normalizeImportFolderTagName("ab\u200bcd"), "abcd");
});

t("folderTagFromRelPath 仅文件夹导入才出标签", () => {
  assert.strictEqual(P.folderTagFromRelPath("笔记/a.md"), "笔记");
  assert.strictEqual(P.folderTagFromRelPath("笔记/子/a.md"), "笔记");
  assert.strictEqual(P.folderTagFromRelPath("My Docs/x.md"), "My Docs");
  assert.strictEqual(P.folderTagFromRelPath("a\\b\\c.md"), "a");
  assert.strictEqual(P.folderTagFromRelPath("alone.md"), "");
  assert.strictEqual(P.folderTagFromRelPath(""), "");
  assert.strictEqual(P.folderTagFromRelPath("默认/x.md"), "默认文件夹");
});

t("collectMdRelPaths 递归子目录并跳过系统目录", () => {
  const tree = [
    { name: "root.md", kind: "file" },
    { name: "mdindex.json", kind: "file" },
    { name: "notes", kind: "directory", children: [{ name: "a.md", kind: "file" }, { name: "deep", kind: "directory", children: [{ name: "b.markdown", kind: "file" }] }] },
    { name: ".trash", kind: "directory", children: [{ name: "gone.md", kind: "file" }] },
    { name: "assets", kind: "directory", children: [{ name: "readme.md", kind: "file" }] },
    { name: ".git", kind: "directory", children: [{ name: "x.md", kind: "file" }] },
    { name: "skipme.txt", kind: "file" },
  ];
  assert.deepStrictEqual(P.collectMdRelPaths(tree).sort(), ["notes/a.md", "notes/deep/b.markdown", "root.md"]);
  assert.strictEqual(P.isMdmSkippedScanDir(".trash"), true);
  assert.strictEqual(P.isMdmSkippedScanDir("Assets"), true);
  assert.strictEqual(P.isMdmSkippedScanDir("notes"), false);
  assert.strictEqual(P.isMdmMarkdownFileName("a.md", "mdindex.json"), true);
  assert.strictEqual(P.isMdmMarkdownFileName("mdindex.json", "mdindex.json"), false);
});

t("collectMdRelPaths 深度上限", () => {
  let node = { name: "leaf.md", kind: "file" };
  for (let i = 0; i < 5; i += 1) node = { name: `d${i}`, kind: "directory", children: [node] };
  assert.deepStrictEqual(P.collectMdRelPaths([node], { maxDepth: 3 }), []);
  assert.ok(P.collectMdRelPaths([node], { maxDepth: 5 }).length === 1);
});

t("shouldSkipImportRelPath 跳过导入路径中的系统目录", () => {
  assert.strictEqual(P.shouldSkipImportRelPath("vault/notes/a.md"), false);
  assert.strictEqual(P.shouldSkipImportRelPath("vault/.trash/a.md"), true);
  assert.strictEqual(P.shouldSkipImportRelPath("vault/assets/x.md"), true);
  assert.strictEqual(P.shouldSkipImportRelPath("vault/.git/hooks/x.md"), true);
  assert.strictEqual(P.shouldSkipImportRelPath("alone.md"), false);
  // 选中夹本身叫 assets 时不当作跳过（只看中间段）
  assert.strictEqual(P.shouldSkipImportRelPath("assets/note.md"), false);
});

t("histDirKeyFromFileName / splitSafeRelParts", () => {
  assert.strictEqual(P.histDirKeyFromFileName("notes/a.md"), "notes__a.md");
  assert.strictEqual(P.histDirKeyFromFileName("a.md"), "a.md");
  assert.strictEqual(P.splitSafeRelParts("../x.md"), null);
  assert.deepStrictEqual(P.splitSafeRelParts("a/b.md"), ["a", "b.md"]);
});

t("joinDocPath 支持子路径", () => {
  assert.strictEqual(P.joinDocPath("D:\\notes", "sub/a.md"), "D:\\notes\\sub\\a.md");
  assert.strictEqual(P.joinDocPath("/home/me/notes", "sub/a.md"), "/home/me/notes/sub/a.md");
});

t("mdm.js 导入文件夹自动打文件夹名标签", () => {
  const src = require("fs").readFileSync(path.join(__dirname, "..", "extra-panels", "mdm.js"), "utf8");
  assert.ok(/folderTagFromRelPath/.test(src));
  assert.ok(/文件夹名/.test(src));
  const ingest = src.slice(src.indexOf("async function ingestMarkdownText"), src.indexOf("for (let i = 0; i < list.length"));
  assert.ok(ingest.includes("folderTagName"));
  assert.ok(ingest.includes("ensureTag(folderTagName)"));
  assert.ok(!/导入不自动建标签/.test(ingest));
});

t("mdm.js 重新扫描递归子目录；导入跳过系统目录", () => {
  const src = require("fs").readFileSync(path.join(__dirname, "..", "extra-panels", "mdm.js"), "utf8");
  assert.ok(/async function listLibraryMdRelPaths/.test(src));
  assert.ok(/listLibraryMdRelPaths\(state\.dirHandle\)/.test(src));
  assert.ok(/shouldSkipImportRelPath/.test(src));
  assert.ok(/webkitdirectory/.test(require("fs").readFileSync(path.join(__dirname, "..", "panels", "mdm.html"), "utf8")));
  const sync = src.slice(src.indexOf("async function syncFolderIndex"), src.indexOf("async function buildLibraryZip"));
  assert.ok(sync.includes("listLibraryMdRelPaths"));
  assert.ok(!/for await \(const \[name, handle\] of state\.dirHandle\.entries\(\)\)/.test(sync));
});

t("isMermaidSvgTextHit：文字节点不拖动画布", () => {
  assert.strictEqual(P.isMermaidSvgTextHit("text"), true);
  assert.strictEqual(P.isMermaidSvgTextHit("tspan"), true);
  assert.strictEqual(P.isMermaidSvgTextHit("foreignObject"), true);
  assert.strictEqual(P.isMermaidSvgTextHit("rect"), false);
  assert.strictEqual(P.isMermaidSvgTextHit("path"), false);
  assert.strictEqual(P.isMermaidSvgTextHit("div", true), true);
  assert.strictEqual(P.isMermaidSvgTextHit("div", false), false);
});

console.log(`mdm.test: ${n} passed`);

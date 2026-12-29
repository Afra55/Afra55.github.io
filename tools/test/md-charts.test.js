"use strict";

/** Mermaid 之外的图表：语言识别、本地 vendor、两处预览共用 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const F = require(path.join(root, "lib", "md-figure.js"));
const MP = require(path.join(root, "lib", "mdm-pure.js"));
const charts = read("lib/md-charts.js");
const lazy = read("lib/lazy-scripts.js");

let n = 0;
function t(name, fn) {
  fn();
  n += 1;
}

t("常见图表语言都能认出来", () => {
  const want = {
    plantuml: "plantuml", puml: "plantuml", dot: "graphviz", graphviz: "graphviz", echarts: "echarts",
    vega: "vega", "vega-lite": "vega", chart: "chartjs", chartjs: "chartjs", zenuml: "zenuml",
    wavedrom: "wavedrom", markmap: "markmap", d2: "d2", drawio: "drawio", flow: "flowchart",
    seq: "sequence", nomnoml: "nomnoml", abc: "abc", plotly: "plotly", mermaid: "mermaid",
  };
  for (const [lang, kind] of Object.entries(want)) assert.strictEqual(F.chartKindOfLang(lang), kind, lang);
  assert.strictEqual(F.chartKindOfLang("PlantUML"), "plantuml");
  assert.strictEqual(F.chartKindOfLang("js"), "");
  assert.strictEqual(F.chartKindOfLang("constructor"), "");
  assert.strictEqual(F.chartKindOfLang("gnuplot"), "");
});

t("按内容改派渲染器", () => {
  assert.strictEqual(F.chartKind("mermaid", "zenuml\n A.m()"), "zenuml");
  assert.strictEqual(F.chartKind("mermaid", "flowchart TD\n A-->B"), "mermaid");
  assert.strictEqual(F.chartKind("flow", "flowchart LR\n A-->B"), "mermaid");
  assert.strictEqual(F.chartKind("sequence", "sequenceDiagram\n A->>B: x"), "mermaid");
});

t("每种图表都有渲染器和本地库，并登记懒加载", () => {
  const renderers = charts.match(/const RENDERERS = \{([^}]*)\}/)[1];
  const lazyList = lazy.match(/\[("json5"[^\]]*)\]\.map/)[1];
  for (const kind of new Set(Object.values(F.CHART_LANGS))) {
    if (F.usesMermaid(kind)) continue;
    assert.ok(new RegExp(`\\b${kind}\\b`).test(renderers), `renderer ${kind}`);
    if (kind === "svg" || kind === "geojson") continue;
    assert.ok(fs.existsSync(path.join(root, "vendor", "mdcharts", `${kind}.js`)), `vendor ${kind}`);
    if (kind !== "drawio") assert.ok(lazyList.includes(`"${kind}"`), `lazy ${kind}`);
  }
  assert.ok(read("lib/oss-deps.js").includes("tools/vendor/mdcharts/plantuml.js"));
  assert.ok(read("lib/oss-deps.js").includes("Twemoji"));
  for (const f of ["emoji.js", "c4.min.js", "azure.min.js", "archimate.min.js", "eip.min.js", "world_110m.json"]) {
    assert.ok(fs.existsSync(path.join(root, "vendor", "mdcharts", f)), f);
  }
  const licenses = read("vendor/mdcharts/LICENSES.txt");
  assert.ok(licenses.includes("==== Twemoji graphics (CC-BY-4.0) ===="));
  assert.ok(licenses.includes("==== Natural Earth world_110m (public domain) ===="));
  assert.ok(read("scripts/build-mdcharts.cjs").includes("mdcharts-extra-licenses.txt"));
  assert.ok(read("lib/lazy-scripts.js").includes('id === "about" && !window.DevToolsAbout'));
  assert.ok(read("about.js").includes("依赖清单加载中"));
});

t("公式库和新增标准库都在本地，许可证写清楚", () => {
  const lazyList = lazy.match(/\[("json5"[^\]]*)\]\.map/)[1];
  assert.ok(lazyList.includes('"mathjax"'));
  assert.ok(read("vendor/mdcharts/mathjax.js").startsWith("(function(){var global={},MathJax;"));
  const scripts = [...charts.match(/const PU_SCRIPTS = new Set\(\[([\s\S]*?)\]\);/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const libs = JSON.parse(read("scripts/build-mdcharts.cjs").match(/const STDLIBS = (\[[^\]]*\])/)[1]);
  for (const lib of [...libs, "material7.4.47", "material2.1.19"]) assert.ok(scripts.includes(`${lib}.min.js`), lib);
  for (const f of scripts) assert.ok(fs.existsSync(path.join(root, "vendor", "mdcharts", f)), f);
  for (const no of ["awslib", "gcp", "gcp2026", "logos", "office", "tupadr3", "material"]) {
    assert.ok(!fs.existsSync(path.join(root, "vendor", "mdcharts", `${no}.min.js`)), no);
  }
  assert.ok(!read("vendor/mdcharts/material7.4.47.min.js").includes('"brandlogo/'));
  const licenses = read("vendor/mdcharts/LICENSES.txt");
  for (const name of ["mathjax-full@3.2.2", "Bootstrap Icons", "kubernetes-PlantUML", "plantuml-kubernetes-sprites", "DomainStory-PlantUML", "Material Design Icons"]) {
    assert.ok(licenses.includes(name), name);
  }
});

t("热力图不再被地图规则误拦，瓦片地图仍拒绝", () => {
  assert.ok(!charts.includes("/map|mapbox/"));
  assert.ok(charts.includes("scattermap"));
  assert.ok(charts.includes("world_110m.json") || charts.includes("chartVendorUrl(\"\")"));
  assert.ok(charts.includes("emoji.js"));
  assert.ok(charts.includes("c4.min.js"));
  assert.ok(charts.includes("二维码暂不支持"));
});

t("图表库不往全局漏变量，配置只解析不执行", () => {
  assert.ok(read("vendor/mdcharts/plantuml.js").startsWith("(function(){"));
  assert.ok(!/\beval\(|new Function\(/.test(charts));
  assert.ok(read("lib/md-drawio-frame.html").includes("default-src 'none'"));
});

t("js-sequence 转成 Mermaid", () => {
  const out = F.sequenceToMermaid("title: 示例\nAlice->Bob: 你好\nBob-->Alice: 收到\nNote right of Bob: 备注");
  assert.ok(out.startsWith("sequenceDiagram"));
  assert.ok(out.includes("participant p0 as Alice"));
  assert.ok(out.includes("p0->>p1: 你好"));
  assert.ok(out.includes("p1-->>p0: 收到"));
  assert.ok(out.includes("Note right of p1: 备注"));
  assert.throws(() => F.sequenceToMermaid("随便写"));
});

t("占位转义、出错提示、下载名、标题 id 避让", () => {
  assert.ok(F.chartPlaceholder("dot", "a<b").includes("a&lt;b"));
  assert.strictEqual(F.chartErrorHint("d2", new Error("bad"), "x"), "D2：bad");
  assert.strictEqual(F.chartFileName("plantuml"), "plantuml-chart.svg");
  assert.strictEqual(F.chartFileName(undefined), "mermaid-chart.svg");
  assert.strictEqual(F.safeHeadingId("mermaid"), "mermaid-h");
  assert.strictEqual(F.safeHeadingId("intro"), "intro");
});

t("阅读页和文档管理都走同一套图表", () => {
  for (const p of ["mdread/preview.js", "extra-panels/mdm.js"]) {
    const js = read(p);
    assert.ok(js.includes("F.chartPlaceholder(L, str)"), p);
    assert.ok(js.includes("F.chartBlocks("), p);
    assert.ok(js.includes("F.renderChart("), p);
    assert.ok(js.includes("F.chartFileName("), p);
  }
});

t("文件夹里先打开浅层的 README", () => {
  assert.deepStrictEqual(MP.rankFolderDocs(["b.md", "sub/README.md", "README.md", "a.md", "x.txt", ".git/y.md", "node_modules/z.md"]), ["README.md", "a.md", "b.md", "sub/README.md"]);
  assert.deepStrictEqual(MP.rankFolderDocs(["a.txt", "b.png"]), ["a.txt"]);
  assert.deepStrictEqual(MP.rankFolderDocs(["b.png"]), []);
});

console.log(`md-charts.test.js: ${n} passed`);

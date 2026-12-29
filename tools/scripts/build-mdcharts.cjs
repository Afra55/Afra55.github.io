#!/usr/bin/env node
/**
 * 重新生成 tools/vendor/mdcharts/（Markdown 图表扩展的第三方库，全部按需加载）。
 *
 * 用法：
 *   node tools/scripts/build-mdcharts.cjs            # 临时目录装依赖后打包
 *   node tools/scripts/build-mdcharts.cjs --from DIR # 复用已装好依赖的目录
 *
 * 每个产物都是经典脚本，挂到 globalThis.DevToolsMdChartVendors.<name>。
 */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT = path.join(ROOT, "tools", "vendor", "mdcharts");

const DEPS = {
  esbuild: "0.28.2",
  "@plantuml/core": "1.2026.10",
  echarts: "6.1.0",
  vega: "6.4.6",
  "vega-lite": "6.5.0",
  "vega-interpreter": "2.3.6",
  "chart.js": "4.6.4",
  "canvas-to-svg": "1.0.3",
  "@zenuml/core": "4.17.5",
  wavedrom: "3.11.1",
  "@markmap/parse": "1.2.1",
  "@markmap/render": "1.2.1",
  "@markmap/core": "1.2.1",
  "@d2lang/d2": "0.5.1",
  "flowchart.js": "1.18.1",
  nomnoml: "1.7.0",
  abcjs: "6.7.3",
  "plotly.js-dist-min": "4.4.0",
  "bytefield-svg": "1.12.0",
  "svgbob-wasm": "1.0.0",
  json5: "2.2.3",
  "mathjax-full": "3.2.2",
};
const DRAWIO = "v33.0.9";

const reg = (name, expr) => `(globalThis.DevToolsMdChartVendors ||= {}).${name} = ${expr};`;

const ENTRIES = {
  vega: `import * as vega from "vega";
import * as vegaLite from "vega-lite";
import { expressionInterpreter } from "vega-interpreter";
${reg("vega", "{ vega, vegaLite, expressionInterpreter }")}`,
  chartjs: `import Chart from "chart.js/auto";
import { BasicPlatform } from "chart.js";
import CanvasToSvg from "canvas-to-svg";
${reg("chartjs", "{ Chart, BasicPlatform, CanvasToSvg }")}`,
  zenuml: `import { renderToSvg, ensureDiagramFontsLoaded, getDiagramFontFaceCss } from "@zenuml/core";
import { validate } from "@zenuml/core/parser";
${reg("zenuml", "{ renderToSvg, ensureDiagramFontsLoaded, getDiagramFontFaceCss, validate }")}`,
  wavedrom: `import renderAny from "./node_modules/wavedrom/lib/render-any.js";
import stringify from "./node_modules/onml/stringify.js";
import light from "wavedrom/skins/default.js";
import dark from "wavedrom/skins/dark.js";
${reg("wavedrom", "{ renderAny, stringify, light: Array.isArray(light) ? light : light.default, dark: Array.isArray(dark) ? dark : dark.dark }")}`,
  markmap: `import { parse } from "@markmap/parse";
import { renderTreeAsync, toSVGString, createCanvasMeasurer, resolveRenderOptions, defaultContentPlugins, imageContent, createImageContent } from "@markmap/render";
import { walkTree } from "@markmap/core";
const plugins = defaultContentPlugins.map((p) => (p === imageContent ? createImageContent({ allow: (src) => /^data:image\\//i.test(src) }) : p));
${reg("markmap", "{ parse, renderTreeAsync, toSVGString, createCanvasMeasurer, resolveRenderOptions, plugins, walkTree }")}`,
  flowchart: `import flowchart from "flowchart.js";
${reg("flowchart", "flowchart")}`,
  nomnoml: `import { renderSvg } from "nomnoml";
${reg("nomnoml", "{ renderSvg }")}`,
  bytefield: `import generate from "bytefield-svg";
${reg("bytefield", "generate")}`,
  json5: `import JSON5 from "json5";
${reg("json5", "JSON5")}`,
  // PlantUML 公式与 Plotly 标题公式共用：只排版成 SVG，不装 html / action 扩展
  mathjax: `import { mathjax } from "mathjax-full/js/mathjax.js";
import { TeX } from "mathjax-full/js/input/tex.js";
import { AsciiMath } from "mathjax-full/js/input/asciimath.js";
import { SVG } from "mathjax-full/js/output/svg.js";
import { browserAdaptor } from "mathjax-full/js/adaptors/browserAdaptor.js";
import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import { AllPackages } from "mathjax-full/js/input/tex/AllPackages.js";
import { VERSION } from "mathjax-full/js/components/version.js";
RegisterHTMLHandler(browserAdaptor());
const skip = ["html", "action", "bbox", "noerrors", "noundefined"];
const tex = new TeX({ packages: AllPackages.filter((p) => !skip.includes(p)) });
const svgDoc = (input) => mathjax.document("", { InputJax: input, OutputJax: new SVG({ fontCache: "none" }) });
const texDoc = svgDoc(tex);
const asciiDoc = svgDoc(new AsciiMath({}));
const reset = () => {
  tex.reset();
  for (const name of ["new-Command", "new-Environment", "new-Delimiter"]) tex.configuration.handlers.retrieve(name)?.map.clear();
};
${reg(
  "mathjax",
  `{
  reset,
  convert(src, kind, display) {
    const node = (kind === "ascii" ? asciiDoc : texDoc).convert(String(src), { display: Boolean(display) });
    const svg = node.querySelector("svg");
    const bad = svg?.querySelector('[data-mml-node="merror"]');
    if (!svg || bad) throw new Error("公式写错了：" + (bad?.getAttribute("data-mjx-error") || String(src).slice(0, 60)));
    return svg;
  },
  plotly: {
    version: VERSION,
    config: { svg: { fontCache: "none" }, options: {} },
    startup: { input: [tex] },
    _: { output: { svg_ts: { SVG } }, mathjax: { mathjax } },
  },
}`
)}`,
};

const STDLIB_BASE = "https://plantuml.github.io/plantuml/js-plantuml/";
/** 只收许可证明确、能离线用的标准库；改这里要同步 md-charts.js 的 PU_SCRIPTS */
const STDLIBS = ["c4", "azure", "archimate", "eip", "bootstrap", "bootstrap1.12.1", "bootstrap1.13.1", "k8s", "kubernetes", "domainstory", "material7"];

function stdlibBundle(name, info, files, json = {}) {
  const q = JSON.stringify(name);
  return (
    `(function(){window.PLANTUML_STDLIB_JSON=window.PLANTUML_STDLIB_JSON||{};window.PLANTUML_STDLIB_JSON[${q}]=${JSON.stringify(json)};` +
    `window.PLANTUML_STDLIB_INFO=window.PLANTUML_STDLIB_INFO||{};window.PLANTUML_STDLIB_INFO[${q}]=${JSON.stringify(info)};` +
    `window.PLANTUML_STDLIB=window.PLANTUML_STDLIB||{};window.PLANTUML_STDLIB[${q}]=${JSON.stringify(files)};})();\n`
  );
}

/** Pictogrammers 的许可不覆盖 Brand / Logo 类图标：去掉它们；分类 all 改成逐个 include，体积减半 */
function materialBundles(source, meta) {
  const w = {};
  require("vm").runInNewContext(source, { window: w });
  const name = "material7.4.47";
  const src = w.PLANTUML_STDLIB[name];
  const norm = (s) => s.replace(/[^a-z0-9]/gi, "").toLowerCase();
  const brand = new Set(meta.filter((i) => i.tags.includes("Brand / Logo")).map((i) => norm(i.name)));
  if (brand.size < 100) throw new Error("material brand list missing");
  const files = {};
  for (const [key, lines] of Object.entries(src)) {
    const [cat, icon] = key.split("/");
    if (cat === "brandlogo" || (icon && brand.has(icon))) continue;
    files[key] = lines;
  }
  for (const key of Object.keys(files)) {
    if (!key.endsWith("/all")) continue;
    const cat = key.split("/")[0];
    files[key] = Object.keys(files).filter((k) => k.startsWith(`${cat}/`) && k !== key).map((k) => `!include <${name}/${k}>`);
  }
  const cats = w.PLANTUML_STDLIB_JSON[name].all.filter((c) => c !== "BrandLogo");
  // DomainStory 引用 material2.1.19 的几个通用图标：用同一套 Apache-2.0 图标补上这几个
  const need = ["account_outline", "account", "account_multiple_outline", "account_multiple", "laptop", "file_document", "document",
    "folder_outline", "folder", "phone", "at", "email", "message_outline", "message", "information_outline", "information"];
  const small = {};
  for (const icon of need) {
    const tail = `/${norm(icon === "document" ? "file_document" : icon)}`;
    const key = Object.keys(files).find((k) => k.endsWith(tail));
    if (!key) throw new Error(`material icon missing ${icon}`);
    small[icon] = [files[key][0].replace(/^sprite \S+ /, `sprite $ma_${icon} `)];
  }
  const info = { ...w.PLANTUML_STDLIB_INFO[name], description: "SVG Material Design Icon（不含 Brand / Logo）" };
  return {
    [`${name}.min.js`]: stdlibBundle(name, info, files, { all: cats }),
    "material2.1.19.min.js": stdlibBundle("material2.1.19", { name: "material2.1.19", display_name: "Material (DomainStory)", description: "DomainStory 用到的 Material 图标", version: "7.4.47", license: "Apache-2.0", source: "https://github.com/Templarian/MaterialDesign-SVG/" }, small),
  };
}

async function main() {
  const fromIdx = process.argv.indexOf("--from");
  const dir = fromIdx > 0 ? path.resolve(process.argv[fromIdx + 1]) : path.join(os.tmpdir(), "devtools-mdcharts-build");
  if (fromIdx < 0) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "mdcharts-build", private: true, dependencies: DEPS }, null, 2));
    execSync("npm install --no-audit --no-fund", { cwd: dir, stdio: "inherit" });
  }
  const nm = (...p) => path.join(dir, "node_modules", ...p);
  const esbuild = require(nm("esbuild"));
  fs.mkdirSync(OUT, { recursive: true });
  const write = (name, text) => fs.writeFileSync(path.join(OUT, name), text);
  const read = (...p) => fs.readFileSync(nm(...p), "utf8");

  for (const [name, contents] of Object.entries(ENTRIES)) {
    const res = await esbuild.build({
      stdin: { contents, resolveDir: dir, loader: "js" },
      bundle: true,
      format: "iife",
      minify: true,
      target: "es2020",
      write: false,
      legalComments: "eof",
      define: { "process.env.NODE_ENV": '"production"' },
      logLevel: "error",
      plugins: [
        {
          name: "node-stubs",
          setup(b) {
            b.onResolve({ filter: /^(fs|path)$/ }, (a) => ({ path: a.path, namespace: "stub" }));
            b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "module.exports = {};", loader: "js" }));
          },
        },
      ],
    });
    const out = res.outputFiles[0].text;
    // AsciiMath 旧代码会写 global.MathJax：给它一个替身，别漏到页面上
    write(`${name}.js`, name === "mathjax" ? `(function(){var global={},MathJax;\n${out}\n})();` : out);
  }

  /** 现成的 UMD 文件：执行后把全局变量收进 DevToolsMdChartVendors */
  const wrap = (name, text, global, restore = false) =>
    write(
      `${name}.js`,
      `(function(){var define,exports,module;${restore ? `var prev=globalThis.${global};` : ""}\n${text}\n;${reg(name, `globalThis.${global}`)}${restore ? `globalThis.${global}=prev;` : ""}})();`
    );
  wrap("echarts", read("echarts", "dist", "echarts.min.js"), "echarts");
  wrap("abc", read("abcjs", "dist", "abcjs-basic-min.js"), "ABCJS");
  wrap("plotly", read("plotly.js-dist-min", "plotly.min.js"), "moduleName", true);
  wrap("graphviz", read("@plantuml/core", "viz-global.js"), "Viz");

  const pu = read("@plantuml/core", "plantuml.js");
  const puOut = pu.replace(/export\{C as render,D as renderToString\};?\s*$/, reg("plantuml", "{ renderToString: D }"));
  if (puOut === pu) throw new Error("plantuml export not found");
  // 顶层变量名会撞上 window.CSS 之类，包进函数里
  write("plantuml.js", `(function(){${puOut}})();`);
  for (const f of ["themes.js", "openiconic.js", "emoji.js"]) fs.copyFileSync(nm("@plantuml/core", f), path.join(OUT, f));
  // 标准库与世界轮廓不在 npm 包里：构建时拉官方文件。运行时只读本站，不访问这些地址。
  const download = async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download failed ${url}`);
    return Buffer.from(await res.arrayBuffer());
  };
  for (const lib of STDLIBS) write(`${lib}.min.js`, await download(STDLIB_BASE + `${lib}.min.js`));
  write("world_110m.json", await download("https://cdn.plot.ly/world_110m.json"));
  const mdiMeta = JSON.parse((await download("https://raw.githubusercontent.com/Templarian/MaterialDesign-SVG/v7.4.47/meta.json")).toString("utf8"));
  for (const [name, text] of Object.entries(materialBundles((await download(STDLIB_BASE + "material7.4.47.min.js")).toString("utf8"), mdiMeta))) write(name, text);

  const d2 = read("@d2lang/d2", "dist", "browser", "index.js");
  const d2Out = d2.replace(/export\{z as D2\};?\s*$/, reg("d2", "z"));
  if (d2Out === d2) throw new Error("d2 export not found");
  write("d2.js", `(function(){${d2Out}})();`);

  const glue = read("svgbob-wasm", "svgbob_wasm_bg.js")
    .replace(/import \* as wasm from '\.\/svgbob_wasm_bg\.wasm';/, "")
    .replace("export function render", "function render");
  const wasm = fs.readFileSync(nm("svgbob-wasm", "svgbob_wasm_bg.wasm")).toString("base64");
  write(
    "svgbob.js",
    `(function(){var wasm;var ready=WebAssembly.instantiate(Uint8Array.from(atob("${wasm}"),function(c){return c.charCodeAt(0)}),{}).then(function(r){wasm=r.instance.exports});\n${glue}\n${reg("svgbob", "{ ready: ready, render: render }")}})();`
  );

  const drawio = await (await fetch(`https://raw.githubusercontent.com/jgraph/drawio/${DRAWIO}/src/main/webapp/js/viewer-static.min.js`)).text();
  if (!drawio.includes("GraphViewer")) throw new Error("drawio download failed");
  write("drawio.js", drawio);
  const drawioLicense = await (await fetch(`https://raw.githubusercontent.com/jgraph/drawio/${DRAWIO}/LICENSE`)).text();

  const licenses = [];
  for (const dep of [...Object.keys(DEPS).filter((d) => d !== "esbuild"), "raphael", "graphre", "onml", "logidrom", "mhchemparser"]) {
    const pkg = JSON.parse(read(dep, "package.json"));
    const files = fs.readdirSync(nm(dep)).filter((f) => /^(licen[cs]e|notice|third_party_notices)/i.test(f) && !f.endsWith(".js") && fs.statSync(nm(dep, f)).isFile());
    licenses.push(`==== ${dep}@${pkg.version} (${pkg.license}) ====\n${files.map((f) => read(dep, f)).join("\n")}`);
  }
  licenses.push(`==== echarts/licenses/LICENSE-d3 ====\n${read("echarts", "licenses", "LICENSE-d3")}`);
  licenses.push(`==== IBM Plex Sans ====\n${read("@zenuml/core", "dist", "fonts", "IBM-Plex-LICENSE.txt")}`);
  licenses.push(`==== draw.io viewer ${DRAWIO} (Apache-2.0) ====\n${drawioLicense}`);
  // 标准库、Twemoji、Natural Earth 不在 npm 依赖里；重建时按已核对的文本写回
  licenses.push(fs.readFileSync(path.join(__dirname, "mdcharts-extra-licenses.txt"), "utf8").trimEnd());
  write("LICENSES.txt", licenses.join("\n\n") + "\n");

  for (const f of fs.readdirSync(OUT)) console.log(`${String(fs.statSync(path.join(OUT, f)).size).padStart(9)} ${f}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

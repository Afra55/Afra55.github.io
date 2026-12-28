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
};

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
    write(`${name}.js`, res.outputFiles[0].text);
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
  const extras = [
    ["c4.min.js", "https://plantuml.github.io/plantuml/js-plantuml/c4.min.js"],
    ["azure.min.js", "https://plantuml.github.io/plantuml/js-plantuml/azure.min.js"],
    ["archimate.min.js", "https://plantuml.github.io/plantuml/js-plantuml/archimate.min.js"],
    ["eip.min.js", "https://plantuml.github.io/plantuml/js-plantuml/eip.min.js"],
    ["world_110m.json", "https://cdn.plot.ly/world_110m.json"],
  ];
  for (const [name, url] of extras) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download failed ${name}`);
    fs.writeFileSync(path.join(OUT, name), Buffer.from(await res.arrayBuffer()));
  }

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
  for (const dep of [...Object.keys(DEPS).filter((d) => d !== "esbuild"), "raphael", "graphre", "onml", "logidrom"]) {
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

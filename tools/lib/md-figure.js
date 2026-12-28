(() => {
  "use strict";

  /**
   * Markdown 图表 / 图片共用件：文档管理（extra-panels/mdm.js）与阅读页（mdread/preview.js）。
   * 契约：
   * - 预览是什么格式就下什么格式：图表 SVG 下 .svg，位图下原文件原格式，不做互转。
   * - 图表 SVG 自带不透明主题底；放大与下载用同一份标记。
   */
  const SVG_NS = "http://www.w3.org/2000/svg";
  const NON_ASCII = /[^\x00-\x7f]/;

  // ---- 颜色 ----
  function hexToRgb(hex) {
    const h = String(hex || "").trim().replace(/^#/, "");
    const full = h.length === 3 ? h.replace(/./g, "$&$&") : h;
    if (!/^[0-9a-f]{6}$/i.test(full)) return null;
    const n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function luminance(rgb) {
    const [r, g, b] = rgb.map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  /** WCAG 对比度；任一颜色不合法返回 1 */
  function contrast(a, b) {
    const x = Array.isArray(a) ? a : hexToRgb(a);
    const y = Array.isArray(b) ? b : hexToRgb(b);
    if (!x || !y) return 1;
    const la = luminance(x);
    const lb = luminance(y);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  /** a 向 b 混 t（0–1） */
  function mixHex(a, b, t) {
    const x = hexToRgb(a);
    const y = hexToRgb(b);
    if (!x || !y) return a;
    return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
  }

  /** 底色该配浅色还是深色方案 */
  function schemeOf(bg) {
    const rgb = hexToRgb(bg);
    return rgb && luminance(rgb) < 0.3 ? "dark" : "light";
  }

  function pageScheme() {
    return document.documentElement.dataset.themeScheme === "light" ? "light" : "dark";
  }

  /** 当前主题的不透明底色 */
  function pageBg() {
    const v = getComputedStyle(document.documentElement).getPropertyValue("--bg-0").trim();
    return hexToRgb(v) ? v : pageScheme() === "light" ? "#ffffff" : "#0d1117";
  }

  // ---- Mermaid ----
  /**
   * Mermaid 有几种图把颜色写死或配得太淡，换个底色就看不清；只补这些，其余沿用官方主题。
   * 深色：C4 的 #444、treeView 的黑字、桑基图连线的正片叠底。浅色：xychart 首色近白、时间线/矩形树图白字。
   */
  const CHART_PATCH = {
    light: {
      themeVariables: {
        cScaleLabel0: "#1f2328",
        cScaleLabel3: "#1f2328",
        xyChart: {
          backgroundColor: "transparent",
          plotColorPalette: "#4f7ecb,#e08a4b,#5aa469,#c2588b,#8c6bb1,#c9a227,#3aa6a0,#b0583f,#6b7a90,#a0a83a",
        },
      },
    },
    dark: {
      themeCSS:
        `text[fill="#444444"],text[fill="#000"],text[fill="black"],.treeView-node-label{fill:#dcdcdc}` +
        `[stroke="#444444"],line[stroke="#000"],.treeView-node-line{stroke:#9a9a9a}` +
        `path[fill="black"][stroke="#000000"]{fill:#9a9a9a;stroke:#9a9a9a}` +
        `.link{mix-blend-mode:normal!important}` +
        `.cynefinItemText{fill:#fff;paint-order:stroke;stroke:#000000b0;stroke-width:2.5px}`,
    },
  };
  /** C4 的组件 / 外部容器默认是浅底白字，两套主题都看不清 */
  const C4_COLORS = Object.fromEntries(
    ["", "_db", "_queue"].flatMap((t) => [
      [`component${t}_bg_color`, "#4480bd"],
      [`component${t}_border_color`, "#3a70a8"],
      [`external_container${t}_bg_color`, "#7a7a7a"],
      [`external_component${t}_bg_color`, "#858585"],
    ])
  );

  function mermaidConfig(scheme) {
    const light = scheme === "light";
    return {
      startOnLoad: false,
      securityLevel: "strict",
      suppressErrorRendering: true,
      theme: light ? "default" : "dark",
      // 每次都给全：initialize 会并进上一次的设置，漏写就串主题
      themeVariables: {},
      themeCSS: "",
      c4: C4_COLORS,
      ...CHART_PATCH[light ? "light" : "dark"],
    };
  }

  /** 图表源码的首个关键字（跳过 front-matter 与 %% 注释） */
  function mermaidKind(src) {
    const body = String(src || "").replace(/^\s*---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "");
    for (const line of body.split(/\r?\n/)) {
      const t = line.trim();
      if (t && !t.startsWith("%%")) return (t.match(/^[A-Za-z][\w-]*/) || [""])[0];
    }
    return "";
  }

  function escapeXml(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  }

  /**
   * 桑基图的词法只认 ASCII（加引号也不行）：中文节点先换占位，出图后换回原名。
   * @returns {{ src: string, restore: (svg: string) => string }}
   */
  function prepareMermaid(source) {
    const text = String(source || "").trim();
    if (!/^sankey/.test(mermaidKind(text)) || !NON_ASCII.test(text)) return { src: text, restore: (svg) => svg };
    const names = [];
    let inBody = false;
    const src = text
      .split(/\r?\n/)
      .map((line) => {
        const t = line.trim();
        if (!inBody) {
          inBody = /^sankey/.test(t);
          return line;
        }
        if (!NON_ASCII.test(t) || t.startsWith("%%")) return line;
        return (t.match(/"(?:[^"]|"")*"|[^,]+/g) || [])
          .map((cell) => {
            if (!NON_ASCII.test(cell)) return cell;
            const name = cell.trim().replace(/^"([\s\S]*)"$/, "$1").replace(/""/g, '"');
            if (!names.includes(name)) names.push(name);
            return `mdnode${names.indexOf(name)}x`;
          })
          .join(",");
      })
      .join("\n");
    return { src, restore: (svg) => String(svg).replace(/mdnode(\d+)x/g, (m, i) => escapeXml(names[i] ?? m)) };
  }

  /** 出图失败时给人看的一句话 */
  function mermaidErrorHint(err, source) {
    const raw = String(err?.message || err || "").replace(/\s+/g, " ").trim();
    const kind = mermaidKind(source);
    if (/No diagram type detected/i.test(raw)) return "认不出图表类型，请检查第一行（例如 flowchart TD）";
    if (NON_ASCII.test(String(source || "")) && /Lexical error|Lexer error|unexpected character/i.test(raw)) {
      return `${kind || "这类图"} 里的中文名称要用英文双引号包起来，例如 "一月"`;
    }
    return raw.slice(0, 140) || "语法未完成，补全后会自动出图";
  }

  const CODE_EXT = {
    javascript: "js", typescript: "ts", python: "py", markdown: "md", shell: "sh", bash: "sh", zsh: "sh",
    plaintext: "txt", text: "txt", csharp: "cs", "c++": "cpp", rust: "rs", golang: "go", ruby: "rb",
    kotlin: "kt", yaml: "yml", mermaid: "mmd",
  };

  /** 代码块 class → 下载扩展名 */
  function codeExt(className) {
    const lang = (String(className || "").match(/language-([a-z0-9_+-]+)/i) || [])[1]?.toLowerCase() || "";
    return CODE_EXT[lang] || lang.replace(/[^a-z0-9]+/g, "") || "txt";
  }

  // ---- 图表语言 ----
  /** 代码块语言 → 渲染器。mermaid / sequence 走 Mermaid，其余走 md-charts.js */
  const CHART_LANGS = {
    mermaid: "mermaid", mmd: "mermaid",
    plantuml: "plantuml", puml: "plantuml", uml: "plantuml",
    dot: "graphviz", graphviz: "graphviz", gv: "graphviz", viz: "graphviz",
    neato: "graphviz", fdp: "graphviz", sfdp: "graphviz", circo: "graphviz", twopi: "graphviz",
    echarts: "echarts", echart: "echarts",
    vega: "vega", "vega-lite": "vega", vegalite: "vega", vl: "vega",
    chart: "chartjs", chartjs: "chartjs", "chart-js": "chartjs",
    zenuml: "zenuml",
    wavedrom: "wavedrom", wavejson: "wavedrom",
    markmap: "markmap",
    d2: "d2",
    drawio: "drawio", "draw-io": "drawio", diagramsnet: "drawio", mxgraph: "drawio",
    flow: "flowchart", flowchartjs: "flowchart", "flowchart-js": "flowchart",
    seq: "sequence", sequence: "sequence", "js-sequence": "sequence",
    nomnoml: "nomnoml",
    abc: "abc", abcjs: "abc",
    plotly: "plotly",
    bytefield: "bytefield", "bytefield-svg": "bytefield",
    svgbob: "svgbob", bob: "svgbob",
    svg: "svg",
    geojson: "geojson",
  };
  const CHART_NAMES = {
    mermaid: "Mermaid", plantuml: "PlantUML", graphviz: "Graphviz", echarts: "ECharts", vega: "Vega",
    chartjs: "Chart.js", zenuml: "ZenUML", wavedrom: "WaveDrom", markmap: "Markmap", d2: "D2",
    drawio: "draw.io", flowchart: "flowchart.js", sequence: "js-sequence", nomnoml: "nomnoml",
    abc: "ABC 乐谱", plotly: "Plotly", bytefield: "Bytefield", svgbob: "Svgbob", svg: "SVG", geojson: "GeoJSON",
  };

  const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

  /** 代码块语言是否是能画的图表；返回渲染器名 */
  function chartKindOfLang(lang) {
    return own(CHART_LANGS, String(lang || "").trim().toLowerCase()) || "";
  }

  /** 结合源码定渲染器：Mermaid 里的 zenuml 交给 ZenUML；flowchart 写法像 Mermaid 时也认 */
  function chartKind(lang, source) {
    const kind = chartKindOfLang(lang);
    if (kind === "mermaid" && mermaidKind(source).toLowerCase() === "zenuml") return "zenuml";
    if (kind === "flowchart" && /^(flowchart|graph)\b/.test(mermaidKind(source))) return "mermaid";
    if (kind === "sequence" && mermaidKind(source) === "sequenceDiagram") return "mermaid";
    return kind;
  }

  /** 标题 id 若叫 mermaid 之类，会顶掉同名的全局库变量 */
  const GLOBAL_IDS = new Set(["mermaid", "jsyaml", "html2canvas", "hljs", "echarts", "Viz", "ABCJS", "WaveSkin", "flowchart", "markdownit", "DOMPurify"]);
  const safeHeadingId = (id) => (GLOBAL_IDS.has(id) ? `${id}-h` : id);

  const chartLangOf = (code) => (String(code?.className || "").match(/language-([\w-]+)/) || [])[1]?.toLowerCase() || "";

  /** 预览里待画的图表代码块 */
  function chartBlocks(root) {
    const out = [];
    root.querySelectorAll('pre.mdm-mermaid-pre > code[class*="language-"], pre > code.language-mermaid').forEach((code) => {
      const lang = chartLangOf(code);
      const source = (code.textContent || "").trim();
      const kind = chartKind(lang, source);
      if (kind && source) out.push({ pre: code.parentElement, lang, kind, source });
    });
    return out;
  }

  /** 图表代码块的占位：保留源码，等渲染器换成 SVG */
  function chartPlaceholder(lang, source) {
    const L = String(lang || "").trim().toLowerCase();
    return `<pre class="mdm-mermaid-pre"><code class="language-${L}">${escapeXml(source)}</code></pre>`;
  }

  const usesMermaid = (kind) => !kind || kind === "mermaid" || kind === "sequence";

  /** js-sequence 语法 → Mermaid sequenceDiagram */
  function sequenceToMermaid(source) {
    const ids = new Map();
    const lines = ["sequenceDiagram"];
    const id = (name) => {
      const n = String(name).trim().replace(/^"(.*)"$/, "$1");
      if (!ids.has(n)) {
        ids.set(n, `p${ids.size}`);
        lines.push(`participant p${ids.size - 1} as ${n}`);
      }
      return ids.get(n);
    };
    const text = (s) => String(s || "").replace(/\\n/g, "<br/>").replace(/;/g, "#59;").trim() || " ";
    for (const raw of String(source || "").split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      let m;
      if ((m = line.match(/^title\s*:\s*(.*)$/i))) lines.push(`title ${text(m[1])}`);
      else if ((m = line.match(/^participant\s+(.+?)(?:\s+as\s+(\S+))?$/i))) {
        const key = id(m[1]);
        if (m[2]) ids.set(m[2], key);
      } else if ((m = line.match(/^note\s+(left of|right of|over)\s+([^:]+):\s*(.*)$/i))) {
        lines.push(`Note ${m[1].toLowerCase()} ${m[2].split(",").map(id).join(",")}: ${text(m[3])}`);
      } else if ((m = line.match(/^(.+?)\s*(-->>|->>|-->|->)\s*([^:]+):\s*(.*)$/))) {
        const arrow = { "->": "->>", "-->": "-->>", "->>": "->", "-->>": "-->" }[m[2]];
        const a = id(m[1]);
        const b = id(m[3]);
        lines.push(`${a}${arrow}${b}: ${text(m[4])}`);
      } else throw new Error(`看不懂这一行：${line.slice(0, 60)}`);
    }
    return lines.join("\n");
  }

  /** 交给 Mermaid 的源码 */
  const mermaidSource = (kind, source) => (kind === "sequence" ? sequenceToMermaid(source) : source);

  const SELF_SRC = typeof document !== "undefined" ? document.currentScript?.src || "" : "";
  /** tools/ 根地址：脚本可能是 blob 注入的，这时从页面地址推 */
  function toolsBase() {
    if (/^https?:.*\/lib\/md-figure\.js/.test(SELF_SRC)) return new URL("../", SELF_SRC).href;
    const resolve = window.resolveToolsAssetUrl || window.DevToolsResolveToolsAsset;
    if (typeof resolve === "function") return new URL("../", new URL(resolve("lib/md-figure.js"), document.baseURI)).href;
    const u = new URL(document.baseURI);
    const at = u.pathname.indexOf("/tools");
    if (at >= 0) return `${u.origin}${u.pathname.slice(0, at)}/tools/`;
    return new URL("./", u).href;
  }
  function chartLibUrl(file) {
    const u = new URL(`lib/${file}`, toolsBase());
    const ver = window.TOOLS_BUILD || (/^https?:/.test(SELF_SRC) ? new URL(SELF_SRC).searchParams.get("v") : "");
    if (ver) u.searchParams.set("v", ver);
    return u.href;
  }
  function chartVendorUrl(file) {
    return new URL(`vendor/mdcharts/${file}`, toolsBase()).href;
  }

  const loading = new Map();
  function loadOnce(key, url, probe) {
    if (probe()) return Promise.resolve(probe());
    if (!loading.has(key)) {
      const job = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = url;
        s.async = true;
        s.onload = () => (probe() ? resolve(probe()) : reject(new Error(`图表库未就绪：${key}`)));
        s.onerror = () => {
          s.remove();
          reject(new Error(`图表库加载失败：${key}，请检查网络`));
        };
        document.head.appendChild(s);
      }).catch((err) => {
        loading.delete(key);
        throw err;
      });
      loading.set(key, job);
    }
    return loading.get(key);
  }

  /** 按需加载图表库；工具站走 DevToolsLazy，阅读页直接按相对地址取 */
  async function loadChartVendor(name) {
    const probe = name === "js-yaml" ? () => window.jsyaml : () => window.DevToolsMdChartVendors?.[name];
    if (probe()) return probe();
    const lazy = window.DevToolsLazy;
    if (lazy?.loadVendor) {
      await lazy.loadVendor(name === "js-yaml" ? "js-yaml" : `mdchart-${name}`);
      if (probe()) return probe();
    }
    const url = name === "js-yaml" ? new URL("vendor/js-yaml.min.js", toolsBase()).href : chartVendorUrl(`${name}.js`);
    return loadOnce(name, url, probe);
  }

  async function ensureCharts() {
    const probe = () => window.DevToolsMdCharts;
    if (probe()) return probe();
    if (window.DevToolsLazy?.loadVendor) {
      await window.DevToolsLazy.loadVendor("mdcharts");
      if (probe()) return probe();
    }
    return loadOnce("mdcharts", chartLibUrl("md-charts.js"), probe);
  }

  /** 画一张非 Mermaid 图表，返回 SVG 文本 */
  async function renderChart(kind, source, scheme, width, lang, ctx) {
    const lib = await ensureCharts();
    let timer;
    try {
      return await Promise.race([
        lib.render(kind, source, scheme, width, lang, ctx),
        new Promise((_, rej) => (timer = setTimeout(() => rej(new Error("渲染超时")), 60000))),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  function chartErrorHint(kind, err, source) {
    if (!kind || kind === "mermaid") return mermaidErrorHint(err, source);
    const raw = String(err?.message || err || "").replace(/\s+/g, " ").trim();
    return `${CHART_NAMES[kind] || kind}：${raw.slice(0, 160) || "语法有误"}`;
  }

  const chartFileName = (kind) => `${kind || "mermaid"}-chart.svg`;

  const UNSUPPORTED_CHARTS = {
    excalidraw: ["Excalidraw", "官方渲染库体积过大且依赖在线字体，可在画板里导出 SVG 后插入"],
    gnuplot: ["Gnuplot", "需要本机程序"],
    tikz: ["TikZ", "需要完整的 LaTeX 排版环境"],
    pgfplots: ["PGFPlots", "需要完整的 LaTeX 排版环境"],
    asymptote: ["Asymptote", "需要本机程序"],
    blockdiag: ["BlockDiag", "需要 Python 运行环境"],
    seqdiag: ["SeqDiag", "需要 Python 运行环境"],
    actdiag: ["ActDiag", "需要 Python 运行环境"],
    nwdiag: ["NwDiag", "需要 Python 运行环境"],
    packetdiag: ["PacketDiag", "需要 Python 运行环境"],
    rackdiag: ["RackDiag", "需要 Python 运行环境"],
    ditaa: ["Ditaa", "需要 Java 运行环境"],
    structurizr: ["Structurizr", "需要服务端渲染"],
    umlet: ["UMLet", "需要 Java 运行环境"],
    symbolator: ["Symbolator", "需要 Python 运行环境"],
    topojson: ["TopoJSON", "请改用 GeoJSON"],
    highcharts: ["Highcharts", "商业授权，不能随站分发"],
  };

  /** 认得出但画不了的图表语言：在代码块上方明说，不装作支持 */
  function noteUnsupportedCharts(root) {
    root.querySelectorAll('pre > code[class*="language-"]').forEach((code) => {
      const hit = own(UNSUPPORTED_CHARTS, chartLangOf(code));
      const pre = code.parentElement;
      if (!hit || pre.previousElementSibling?.classList.contains("mdm-chart-note")) return;
      const p = document.createElement("p");
      p.className = "hint tight mdm-chart-note";
      p.textContent = `${hit[0]} 图暂不支持渲染（${hit[1]}），按源码显示`;
      pre.before(p);
    });
  }

  // ---- 图表 SVG 导出 ----
  /**
   * 导出框以 viewBox 为准，每边只吸收小幅溢出。
   * 不能直接用内容框：甘特图的「今天」线会落在上万像素外，导出就成了空白长条。
   */
  function chooseExportBox(viewBox, content) {
    const ok = (b) => (b && b.w > 0 && b.h > 0 && [b.x, b.y].every(Number.isFinite) ? b : null);
    const vb = ok(viewBox);
    const c = ok(content);
    if (!vb) return c ? { x: c.x - 8, y: c.y - 8, w: c.w + 16, h: c.h + 16 } : null;
    if (!c) return { ...vb };
    const grow = (over, size) => (over > 0.5 && over <= Math.max(24, size * 0.1) ? over + 4 : 0);
    const left = grow(vb.x - c.x, vb.w);
    const top = grow(vb.y - c.y, vb.h);
    const right = grow(c.x + c.w - vb.x - vb.w, vb.w);
    const bottom = grow(c.y + c.h - vb.y - vb.h, vb.h);
    return { x: vb.x - left, y: vb.y - top, w: vb.w + left + right, h: vb.h + top + bottom };
  }

  /** @returns {{ box: {x:number,y:number,w:number,h:number}, w: number, h: number }} 坐标框 + 天然像素尺寸 */
  function measureSvg(svg) {
    const px = (name) => {
      const v = String(svg.getAttribute(name) || "").trim();
      return /^[\d.]+(px)?$/.test(v) ? parseFloat(v) : 0;
    };
    const attrW = px("width");
    const attrH = px("height");
    let viewBox = null;
    let content = null;
    try {
      const v = svg.viewBox?.baseVal;
      if (v?.width && v?.height) viewBox = { x: v.x, y: v.y, w: v.width, h: v.height };
    } catch (_) {}
    if (!viewBox && attrW && attrH) viewBox = { x: 0, y: 0, w: attrW, h: attrH };
    try {
      const b = svg.getBBox();
      content = { x: b.x, y: b.y, w: b.width, h: b.height };
    } catch (_) {}
    const box = chooseExportBox(viewBox, content) || { x: 0, y: 0, w: 800, h: 600 };
    // 作者写了像素宽高就按它缩放；width="100%"（Mermaid）按坐标框 1:1
    const fluid = !viewBox || /%/.test(svg.getAttribute("width") || "");
    const ratios = fluid ? [] : [attrW / viewBox.w, attrH / viewBox.h].filter((r) => r > 0);
    const k = ratios.length ? Math.min(...ratios) : 1;
    return { box, w: Math.max(1, Math.round(box.w * k)), h: Math.max(1, Math.round(box.h * k)) };
  }

  /** 按宽度粗略折行；只给不认 foreignObject 的看图软件用 */
  function wrapLine(line, width, fontSize) {
    const out = [];
    let cur = "";
    let used = 0;
    for (const ch of line) {
      const cw = (NON_ASCII.test(ch) ? 1 : 0.56) * fontSize;
      if (cur && used + cw > width + fontSize * 0.6) {
        out.push(cur);
        cur = "";
        used = 0;
      }
      cur += ch;
      used += cw;
    }
    if (cur.trim()) out.push(cur);
    return out;
  }

  /**
   * Mermaid 的文字多在 foreignObject 里，Word / Inkscape 等不认，会只剩空框。
   * 套一层 <switch>：浏览器仍显示原文字，其它软件退回 <text>。
   */
  function addTextFallbacks(live, clone) {
    const sources = [...live.querySelectorAll("foreignObject")];
    const targets = [...clone.querySelectorAll("foreignObject")];
    sources.forEach((fo, i) => {
      const target = targets[i];
      const width = parseFloat(fo.getAttribute("width")) || 0;
      const height = parseFloat(fo.getAttribute("height")) || 0;
      const html = fo.firstElementChild;
      if (!target || !html || !(width > 0 && height > 0) || target.parentNode?.nodeName === "switch") return;
      const words = String(html.innerText || html.textContent || "").split("\n").map((l) => l.trim()).filter(Boolean);
      if (!words.length) return;
      const cs = getComputedStyle(html.querySelector("span, p") || html);
      const size = parseFloat(cs.fontSize) || 14;
      const lines = words.flatMap((l) => wrapLine(l, width, size));
      const x0 = parseFloat(fo.getAttribute("x")) || 0;
      const y0 = parseFloat(fo.getAttribute("y")) || 0;
      const leftAlign = /^(left|start|justify)$/.test(cs.textAlign);
      const text = document.createElementNS(SVG_NS, "text");
      text.setAttribute(
        "style",
        `font-family:${cs.fontFamily.replace(/"/g, "'")};font-size:${size}px;font-weight:${cs.fontWeight};` +
          `fill:${cs.color};stroke:none;text-anchor:${leftAlign ? "start" : "middle"}`
      );
      const step = size * 1.35;
      const first = y0 + height / 2 - ((lines.length - 1) * step) / 2 + size * 0.35;
      lines.forEach((line, n) => {
        const span = document.createElementNS(SVG_NS, "tspan");
        span.setAttribute("x", String(leftAlign ? x0 : x0 + width / 2));
        span.setAttribute("y", String(Math.round((first + n * step) * 100) / 100));
        span.textContent = line;
        text.appendChild(span);
      });
      const sw = document.createElementNS(SVG_NS, "switch");
      target.replaceWith(sw);
      target.setAttribute("requiredFeatures", "http://www.w3.org/TR/SVG11/feature#Extensibility");
      sw.append(target, text);
    });
  }

  /** 页面里的图表 → 独立 SVG 文本：尺寸明确、带不透明底、不依赖页面样式 */
  function svgForExport(svg, { bg = pageBg() } = {}) {
    const { box, w, h } = measureSvg(svg);
    const clone = svg.cloneNode(true);
    if (!clone.getAttribute("xmlns")) clone.setAttribute("xmlns", SVG_NS);
    clone.setAttribute("viewBox", [box.x, box.y, box.w, box.h].map((n) => Math.round(n * 100) / 100).join(" "));
    clone.setAttribute("width", String(w));
    clone.setAttribute("height", String(h));
    clone.style.maxWidth = "none";
    clone.style.removeProperty("width");
    clone.style.removeProperty("height");
    clone.style.background = bg;
    if (svg.isConnected) {
      clone.style.color = getComputedStyle(svg).color;
      addTextFallbacks(svg, clone);
    }
    const plate = document.createElementNS(SVG_NS, "rect");
    plate.setAttribute("x", String(box.x));
    plate.setAttribute("y", String(box.y));
    plate.setAttribute("width", String(box.w));
    plate.setAttribute("height", String(box.h));
    // 用 style 压过图表自带的 rect 规则
    plate.setAttribute("style", `fill:${bg};stroke:none;opacity:1;filter:none`);
    plate.setAttribute("data-md-plate", "1");
    clone.insertBefore(plate, clone.firstChild);
    return `<?xml version="1.0" encoding="UTF-8"?>${new XMLSerializer().serializeToString(clone)}`;
  }

  // ---- 位图：原文件原格式 ----
  const MIME_EXT = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/gif": "gif",
    "image/webp": "webp",
    "image/svg+xml": "svg",
    "image/bmp": "bmp",
    "image/avif": "avif",
    "image/heic": "heic",
    "image/x-icon": "ico",
    "image/vnd.microsoft.icon": "ico",
    "image/tiff": "tif",
  };

  /** 按文件头认真实格式（扩展名和 MIME 都可能不准），认不出再看 MIME */
  function imageExtOfBytes(bytes, mime) {
    const b = bytes || [];
    const ascii = String.fromCharCode(...Array.from(b).slice(0, 12));
    if (b[0] === 0x89 && ascii.slice(1, 4) === "PNG") return "png";
    if (b[0] === 0xff && b[1] === 0xd8) return "jpg";
    if (ascii.startsWith("GIF8")) return "gif";
    if (ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP") return "webp";
    if (ascii.startsWith("BM")) return "bmp";
    if (ascii.slice(4, 8) === "ftyp") return /^avi/.test(ascii.slice(8, 12)) ? "avif" : "heic";
    if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return "ico";
    if (/^(II\*|MM\0)/.test(ascii)) return "tif";
    if (/<svg[\s>]/i.test(new TextDecoder().decode(Uint8Array.from(b)))) return "svg";
    return MIME_EXT[String(mime || "").split(";")[0].trim().toLowerCase()] || "";
  }

  async function imageExtOfBlob(blob) {
    return imageExtOfBytes(new Uint8Array(await blob.slice(0, 1024).arrayBuffer()), blob.type);
  }

  /** 名字去掉旧图片扩展名与非法字符，换上真实扩展名 */
  function imageFileName(name, ext) {
    const base =
      String(name || "")
        .replace(/\.(png|jpe?g|gif|webp|svg|bmp|avif|heic|ico|tiff?)$/i, "")
        .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ")
        .replace(/\s+/g, " ")
        .replace(/^[.\s]+|[.\s]+$/g, "")
        .slice(0, 80) || "image";
    return `${base}.${ext || "png"}`;
  }

  /**
   * 取图片原文件字节。外站禁止跨域读取时抛 code="CORS"：此时画布同样读不出，只能新标签打开。
   * @param {string} src
   */
  async function fetchImageBlob(src) {
    try {
      const res = await fetch(src);
      if (res.ok) return await res.blob();
    } catch (_) {}
    if (!/^https?:/i.test(src)) throw new Error("图片读取失败，请重新打开文档");
    throw Object.assign(new Error("外站图片不允许网页读取"), { code: "CORS" });
  }

  /**
   * 透明图垫什么底：默认主题底；可见像素和主题底几乎同色时（深色线稿 + 深色主题），换对比更高的一边。
   * @param {ArrayLike<number>} rgba
   * @returns {string} 不透明图返回空串
   */
  function choosePlate(rgba, bg) {
    const picks = [];
    let clear = 0;
    for (let i = 0; i + 3 < rgba.length; i += 4) {
      if (rgba[i + 3] < 128) clear += 1;
      else picks.push([rgba[i], rgba[i + 1], rgba[i + 2]]);
    }
    if (!clear || !picks.length) return "";
    const score = (plate) => picks.reduce((sum, px) => sum + contrast(px, plate), 0) / picks.length;
    if (score(bg) >= 1.8) return bg;
    return ["#ffffff", "#1c1917"].reduce((best, c) => (score(c) > score(best) ? c : best), bg);
  }

  function plateForImage(img, bg = pageBg()) {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 48;
      canvas.height = 48;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, 48, 48);
      return choosePlate(ctx.getImageData(0, 0, 48, 48).data, bg) || bg;
    } catch (_) {
      return bg;
    }
  }

  /** 放大时先让整张图可见；max 为允许放大到的倍数 */
  function fitScale(stageW, stageH, w, h, max = 1) {
    if (!(w > 0 && h > 0 && stageW > 0 && stageH > 0)) return 1;
    return Math.min(max, (stageW * 0.96) / w, (stageH * 0.96) / h);
  }

  let katexCss = null;
  /**
   * 导出的独立 HTML 带公式时，KaTeX 样式和字体必须一起内嵌，否则根号会撑出几千像素宽。
   * @param {string} html 要导出的片段；没有公式返回空串
   * @param {string} base vendor/katex/ 的地址
   */
  async function katexCssFor(html, base) {
    if (!/class="katex/.test(html)) return "";
    katexCss ??= (async () => {
      const root = new URL(base, document.baseURI);
      let css = await (await fetch(new URL("katex.min.css", root))).text();
      for (const file of new Set([...css.matchAll(/url\((fonts\/[^)]+\.woff2)\)/g)].map((m) => m[1]))) {
        const bytes = new Uint8Array(await (await fetch(new URL(file, root))).arrayBuffer());
        let bin = "";
        for (const b of bytes) bin += String.fromCharCode(b);
        css = css.split(file).join(`data:font/woff2;base64,${btoa(bin)}`);
      }
      return css.replace(/,\s*url\(fonts\/[^)]+\)\s*format\([^)]*\)/g, "");
    })();
    try {
      return await katexCss;
    } catch (_) {
      katexCss = null;
      return "";
    }
  }

  // ---- 表格导出 ----
  /** 表格副本：去掉嵌在单元格里的「放大 / 下载」按钮 */
  function plainTable(table) {
    const clone = table.cloneNode(true);
    clone.querySelectorAll("button, [data-html2canvas-ignore], .mdm-img-toolbar, .mdm-code-toolbar").forEach((n) => n.remove());
    return clone;
  }

  function tableCsv(table) {
    const plain = plainTable(table);
    plain.querySelectorAll("br").forEach((n) => n.replaceWith("\n"));
    plain.querySelectorAll(".katex-mathml").forEach((n) => n.remove());
    return [...plain.querySelectorAll("tr")]
      .map((tr) =>
        [...tr.children]
          .map((c) => `"${String(c.textContent || "").trim().replace(/\s*\r?\n\s*/g, " ").replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\n");
  }

  /** 表格 → 独立 HTML：图片与公式样式都内嵌（blob: 地址离开本页就失效） */
  async function tableHtml(table, katexBase) {
    const body = plainTable(table);
    await Promise.all(
      [...body.querySelectorAll('img[src^="blob:"]')].map(async (img) => {
        const blob = await fetchImageBlob(img.getAttribute("src"));
        img.src = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result);
          r.onerror = () => reject(r.error);
          r.readAsDataURL(blob);
        });
      })
    );
    const css = await katexCssFor(body.outerHTML, katexBase);
    return `<!doctype html><html lang="zh"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>table</title>
<style>body{margin:1rem;font-family:system-ui,sans-serif}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:.35rem .55rem;text-align:left}th{background:#f4f4f5}img{max-width:100%}${css}</style>
</head><body>${body.outerHTML}</body></html>`;
  }

  // ---- 渲染安全与兼容 ----
  /** markdown-it 默认拦掉 SVG data URL，图片会变成一长串源码；<img> 里的 SVG 不执行脚本，可放行 */
  function allowSvgDataImages(md) {
    const base = md.validateLink.bind(md);
    md.validateLink = (url) => /^data:image\/svg\+xml[;,]/i.test(String(url).trim()) || base(url);
    return md;
  }

  /** 内联 SVG 自带 <style> 时转成 <img>：样式只作用在图里，不会改掉整页主题 */
  function isolateStyledSvg(html) {
    if (!/<svg[\s>]/i.test(html) || !/<style[\s>]/i.test(html)) return html;
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    tpl.content.querySelectorAll("svg").forEach((svg) => {
      if (svg.parentElement?.closest("svg") || !svg.querySelector("style")) return;
      if (!svg.getAttribute("xmlns")) svg.setAttribute("xmlns", SVG_NS);
      const img = document.createElement("img");
      img.setAttribute("alt", svg.querySelector("title")?.textContent || "SVG 图");
      img.setAttribute(
        "src",
        `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`
      );
      svg.replaceWith(img);
    });
    return tpl.innerHTML;
  }

  /** 放行 SVG（KaTeX 根号、大括号都是 SVG）；去掉文档里的 <style>，它会改掉整页主题 */
  function sanitizeHtml(raw) {
    if (!window.DOMPurify) return raw;
    return window.DOMPurify.sanitize(isolateStyledSvg(String(raw || "")), {
      USE_PROFILES: { html: true, svg: true, svgFilters: true },
      ADD_TAGS: ["video", "audio", "source", "track", "figure", "figcaption", "mark", "details", "summary"],
      ADD_ATTR: [
        "controls", "playsinline", "poster", "preload", "loop", "muted", "download",
        "target", "rel", "start", "type", "style", "width", "height", "align",
      ],
      FORBID_TAGS: ["style"],
    });
  }

  /**
   * 相对地址先摘到 data-md-ref，再由各端换成 blob URL。
   * 直接插进页面会先去请求站点下的 assets/…，白吃一串 404。
   * @returns {DocumentFragment}
   */
  function parkRelativeAssets(html, isRelativeRef) {
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    tpl.content.querySelectorAll("img[src], video[src], audio[src], source[src], a[href]").forEach((el) => {
      const attr = el.tagName === "A" ? "href" : "src";
      const ref = el.getAttribute(attr) || "";
      if (!isRelativeRef(ref)) return;
      el.setAttribute("data-md-ref", ref);
      if (attr === "src") el.removeAttribute("src");
    });
    return tpl.content;
  }

  /** 页内锚点 → 元素：先按 id，再按标题原文，最后只比文字和数字（GitHub 会转小写、去标点、空格变 -） */
  function findHeading(root, hash) {
    let want = String(hash || "").trim();
    try {
      want = decodeURIComponent(want).trim();
    } catch (_) {}
    if (!want) return null;
    const bare = (t) => String(t || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
    const heads = [...root.querySelectorAll("h1,h2,h3,h4,h5,h6")];
    return (
      root.querySelector(`#${CSS.escape(want)}`) ||
      heads.find((h) => (h.textContent || "").trim() === want) ||
      heads.find((h) => bare(want) && bare(h.textContent) === bare(want)) ||
      null
    );
  }

  /** 页面里可当图表放大 / 下载的内联 SVG（不含 KaTeX、Mermaid 与图标大小的） */
  function inlineSvgFigures(root) {
    return [...root.querySelectorAll("svg")].filter((svg) => {
      if (svg.parentElement?.closest("svg, .katex, .mdm-mermaid, .mdm-lightbox, .lb-host")) return false;
      const { w, h } = measureSvg(svg);
      return w >= 48 && h >= 48;
    });
  }

  const api = {
    hexToRgb,
    contrast,
    mixHex,
    schemeOf,
    pageScheme,
    pageBg,
    mermaidConfig,
    mermaidKind,
    prepareMermaid,
    mermaidErrorHint,
    codeExt,
    CHART_LANGS,
    chartKindOfLang,
    safeHeadingId,
    chartKind,
    chartBlocks,
    chartPlaceholder,
    usesMermaid,
    sequenceToMermaid,
    mermaidSource,
    chartLibUrl,
    chartVendorUrl,
    loadChartVendor,
    renderChart,
    chartErrorHint,
    chartFileName,
    noteUnsupportedCharts,
    chooseExportBox,
    measureSvg,
    svgForExport,
    imageExtOfBytes,
    imageExtOfBlob,
    imageFileName,
    fetchImageBlob,
    choosePlate,
    plateForImage,
    fitScale,
    katexCssFor,
    plainTable,
    tableCsv,
    tableHtml,
    allowSvgDataImages,
    sanitizeHtml,
    parkRelativeAssets,
    findHeading,
    inlineSvgFigures,
  };
  if (typeof window !== "undefined") window.DevToolsMdFigure = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();

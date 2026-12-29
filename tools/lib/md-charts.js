(() => {
  "use strict";

  /**
   * Mermaid 之外的 Markdown 图表：全部在浏览器本地渲染成 SVG。
   * 由 md-figure.js 在第一次遇到这类代码块时加载；各图表库再按需加载。
   */
  const F = window.DevToolsMdFigure;
  const SVG_NS = "http://www.w3.org/2000/svg";
  const load = (name) => F.loadChartVendor(name);

  const PALETTE = {
    light: { ink: "#1f2328", muted: "#59636e", line: "#d0d7de", fill: "#f6f8fa", bg: "#ffffff", accent: "#4f7ecb" },
    dark: { ink: "#e6e6e6", muted: "#b0b0b0", line: "#5a5a5a", fill: "#2a2a2a", bg: "#1e1e1e", accent: "#7aa7e8" },
  };
  const FONT = "system-ui, -apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif";

  let seq = 0;
  const nextId = () => `mdc${(seq += 1)}x${Date.now().toString(36)}`;

  function stage(width, height) {
    const el = document.createElement("div");
    el.setAttribute("aria-hidden", "true");
    el.style.cssText =
      `position:fixed;left:-100000px;top:0;width:${width}px;${height ? `height:${height}px;` : ""}` +
      `pointer-events:none;font-family:${FONT};font-size:14px;line-height:normal;`;
    document.body.appendChild(el);
    return el;
  }

  async function inStage(width, height, fn) {
    const el = stage(width, height);
    try {
      return await fn(el);
    } finally {
      el.remove();
    }
  }

  const chartWidth = (w) => Math.round(Math.max(480, Math.min(Number(w) || 760, 900)));
  const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.min(Number(v), 4000) : d);

  /** JSON / JSON5 / YAML 配置：只解析数据，绝不执行代码 */
  async function parseSpec(source) {
    const text = String(source || "").trim();
    let spec;
    try {
      spec = JSON.parse(text);
    } catch (_) {
      const json5 = await load("json5");
      const body = text.replace(/^(?:(?:const|let|var)\s+)?[A-Za-z_$][\w$]*\s*=\s*/, "").replace(/;\s*$/, "");
      try {
        spec = json5.parse(body);
      } catch (err) {
        if (/^[[{]/.test(body)) {
          if (/function\s*\(|=>/.test(body)) throw new Error("配置里不能写函数，请只保留 JSON 数据");
          throw new Error(`配置不是合法的 JSON：${err.message}`);
        }
        const yaml = await F.loadChartVendor("js-yaml");
        spec = yaml.load(text);
      }
    }
    if (!spec || typeof spec !== "object") throw new Error("配置应是一个 JSON 或 YAML 对象");
    return spec;
  }

  function walk(node, fn, depth = 0) {
    if (!node || typeof node !== "object" || depth > 64) return;
    fn(node);
    for (const v of Array.isArray(node) ? node : Object.values(node)) walk(v, fn, depth + 1);
  }

  /** 去掉配置里指向外部的图片地址 */
  function stripRemoteImages(spec) {
    const clean = (v) => (typeof v === "string" && /^image:\/\//i.test(v) && !/^image:\/\/data:/i.test(v) ? "circle" : v);
    walk(spec, (o) => {
      for (const k of Object.keys(o)) {
        const v = o[k];
        if (typeof v === "string") {
          if (/^image:\/\//i.test(v)) o[k] = clean(v);
          else if ((k === "image" || k === "src") && v && !/^data:/i.test(v)) o[k] = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
        }
      }
    });
    return spec;
  }

  // ---- 各类图表 ----
  let vizPromise = null;
  function viz() {
    vizPromise ??= load("graphviz").then((V) => V.instance());
    vizPromise.catch(() => (vizPromise = null));
    return vizPromise;
  }

  async function graphviz(source, scheme, _w, lang) {
    const p = PALETTE[scheme];
    const v = await viz();
    const engines = ["dot", "neato", "fdp", "sfdp", "circo", "twopi", "osage", "patchwork"];
    const opts = { format: "svg", engine: engines.includes(lang) ? lang : "dot" };
    // 默认配色写在图的最前面，作者自己写的颜色会覆盖它
    const defaults =
      `graph [bgcolor="transparent" fontcolor="${p.ink}" color="${p.ink}" fontname="Helvetica"];` +
      `node [color="${p.ink}" fontcolor="${p.ink}" fillcolor="${p.fill}" fontname="Helvetica"];` +
      `edge [color="${p.ink}" fontcolor="${p.ink}" fontname="Helvetica"];`;
    const head = source.match(/^((?:\s|\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*)*(?:strict\s+)?(?:di)?graph\b(?:\s+(?:"(?:[^"\\]|\\.)*"|[^\s{"]+))?\s*\{)/i);
    const text = head ? `${head[1]}${defaults}${source.slice(head[1].length)}` : source;
    return v.renderString(text, opts);
  }

  const PU_SCRIPTS = new Set([
    "themes.js", "openiconic.js", "emoji.js",
    "c4.min.js", "azure.min.js", "archimate.min.js", "eip.min.js",
    "bootstrap.min.js", "bootstrap1.12.1.min.js", "bootstrap1.13.1.min.js",
    "k8s.min.js", "kubernetes.min.js", "domainstory.min.js",
    // material2.1.19 只含 DomainStory 用到的几个图标
    "material2.1.19.min.js", "material7.min.js", "material7.4.47.min.js",
  ]);
  const PU_IMG_LIMIT = 4 * 1024 * 1024;
  const NO_FOLDER = "打开文件夹后才能读取 PlantUML 的本地文件";

  // ---- 公式：MathJax 在本地排成矢量 SVG ----
  async function mathLib() {
    const mj = await load("mathjax");
    mj.reset();
    return mj;
  }

  /** 排一个公式：视图框 1000 单位 = 1em */
  function mathSvg(mj, src, kind, em, display = true) {
    const body = String(src || "").trim();
    if (!body) throw new Error("公式是空的");
    if (body.length > 5000) throw new Error("公式太长");
    const svg = mj.convert(body, kind, display).cloneNode(true);
    const vb = (svg.getAttribute("viewBox") || "").split(/\s+/).map(Number);
    const w = Math.max(1, Math.ceil((vb[2] / 1000) * em));
    const h = Math.max(1, Math.ceil((vb[3] / 1000) * em));
    if (w > 4000 || h > 4000) throw new Error("公式太大");
    for (const a of ["role", "focusable", "style"]) svg.removeAttribute(a);
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
    svg.setAttribute("overflow", "visible");
    return svg;
  }

  function paintMath(svg, color) {
    const g = svg.querySelector(":scope > g");
    if (!g) return svg;
    g.setAttribute("fill", color);
    g.setAttribute("stroke", color);
    return svg;
  }

  function chartCtx() {
    return window.__mdChartCtx || null;
  }

  /** 只读当前打开的文件夹：拒绝网址、盘符和跳出文件夹的路径 */
  function localChartRef(ref) {
    const bare = String(ref || "").trim().replace(/^<|>$/g, "").replace(/[?#].*$/, "");
    if (!bare || /^[a-z][a-z0-9+.-]*:/i.test(bare) || bare.startsWith("//") || bare.startsWith("/") || bare.includes("\0")) return "";
    return bare;
  }

  async function blobDataUrl(blob, name) {
    if (blob.size > PU_IMG_LIMIT) throw new Error(`本地图片太大：${name}`);
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    const ext = (String(name).match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || "";
    const mime = blob.type && blob.type !== "application/octet-stream" ? blob.type : { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml" }[ext] || "application/octet-stream";
    return `data:${mime};base64,${btoa(bin)}`;
  }

  async function readChartFile(ref, from) {
    const ctx = chartCtx();
    const bare = localChartRef(ref);
    if (!bare) throw new Error(`只读取当前文件夹里的文件：${String(ref || "").slice(0, 60)}`);
    if (!ctx?.read) {
      ctx?.missing?.(bare);
      throw new Error(NO_FOLDER);
    }
    const hit = await ctx.read(bare, from || ctx.docPath || "");
    if (!hit?.blob) {
      ctx.missing?.(bare);
      throw new Error(`当前文件夹里找不到 ${bare}`);
    }
    return hit;
  }

  /** 本地图片改成 data URL；PlantUML 自己读不到文件夹里的图 */
  async function embedPlantumlImages(text, from) {
    const jobs = [];
    const re = /<img\b([^>]*?)>/gi;
    let m;
    while ((m = re.exec(text))) jobs.push({ raw: m[0], inner: m[1] });
    for (const job of jobs) {
      const src = (job.inner.match(/^\s*:\s*([^"{]+)/) || job.inner.match(/\bsrc\s*=\s*"([^"]+)"/i) || job.inner.match(/\bsrc\s*=\s*([^\s"{]+)/i) || [])[1];
      if (!src || /^data:/i.test(src.trim())) continue;
      const hit = await readChartFile(src.trim(), from || chartCtx()?.docPath || "");
      const url = await blobDataUrl(hit.blob, hit.path || src);
      text = text.replace(job.raw, job.raw.replace(src, url));
    }
    return text;
  }

  const cssColor = (v) => (/^#?[a-z0-9]{1,24}$/i.test(v) ? (CSS.supports("color", v) ? v : CSS.supports("color", `#${v}`) ? `#${v}` : "") : "");

  /** @startmath（AsciiMath）/ @startlatex（TeX）：整张图就是一个公式 */
  async function plantumlFormula(text, scheme) {
    const m = text.match(/^@start(math|latex)\b[^\n]*\n([\s\S]*?)\n?@end\1\s*$/i);
    if (!m) throw new Error("公式图要以 @startmath / @startlatex 开头，并以 @endmath / @endlatex 结尾");
    const p = PALETTE[scheme];
    let scale = 1;
    let maxW = 0;
    let maxH = 0;
    let color = p.ink;
    let bg = "";
    const lines = [];
    for (const raw of m[2].split(/\r?\n/)) {
      const line = raw.trim();
      let hit;
      if ((hit = line.match(/^scale\s+([\d.]+)$/i))) scale = Math.min(Math.max(Number(hit[1]) || 1, 0.2), 8);
      else if ((hit = line.match(/^scale\s+(?:max\s+)?(\d+)\s+(width|height)$/i))) {
        if (hit[2].toLowerCase() === "width") maxW = Number(hit[1]);
        else maxH = Number(hit[1]);
      } else if ((hit = line.match(/^scale\s+max\s+(\d+)\*(\d+)$/i))) [maxW, maxH] = [Number(hit[1]), Number(hit[2])];
      else if ((hit = line.match(/^(?:color|colour)\s+(\S+)$/i)) && cssColor(hit[1])) color = cssColor(hit[1]);
      else if ((hit = line.match(/^background(?:color|colour)?\s+(\S+)$/i)) && cssColor(hit[1])) bg = cssColor(hit[1]);
      else if (!/^'/.test(line)) lines.push(raw);
    }
    const mj = await mathLib();
    const kind = m[1].toLowerCase() === "math" ? "ascii" : "tex";
    const svg = paintMath(mathSvg(mj, lines.join("\n"), kind, 20 * scale, true), color);
    let w = Number(svg.getAttribute("width"));
    let h = Number(svg.getAttribute("height"));
    const k = Math.min(1, maxW ? maxW / w : 1, maxH ? maxH / h : 1);
    w = Math.ceil(w * k);
    h = Math.ceil(h * k);
    const pad = 12;
    svg.setAttribute("x", String(pad));
    svg.setAttribute("y", String(pad));
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
    const W = w + pad * 2;
    const H = h + pad * 2;
    const inner = new XMLSerializer().serializeToString(svg);
    return `<svg xmlns="${SVG_NS}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${bg ? `<rect width="${W}" height="${H}" fill="${bg}"/>` : ""}${inner}</svg>`;
  }

  /** 占位图：PlantUML 按它的尺寸留位置，画完再换成矢量公式 */
  function mathMarker(w, h, n) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    g.fillStyle = `rgb(${n & 255}, ${(n >> 8) & 255}, 1)`;
    g.fillRect(0, 0, 1, 1);
    return c.toDataURL("image/png");
  }

  async function embedPlantumlMath(text, math) {
    if (!/<(math|latex)>/i.test(text)) return text;
    math.mj ??= await mathLib();
    return text.replace(/\/'[\s\S]*?'\/|^[ \t]*'[^\n]*|<(math|latex)>([\s\S]*?)<\/\1>/gim, (raw, tag, body) => {
      if (!tag) return raw;
      if (math.items.size >= 200) throw new Error("一张图里的公式太多");
      const kind = tag.toLowerCase() === "math" ? "ascii" : "tex";
      const svg = mathSvg(math.mj, body.replace(/\s*\r?\n\s*/g, " "), kind, 15, true);
      const url = mathMarker(Number(svg.getAttribute("width")), Number(svg.getAttribute("height")), math.items.size + 1);
      math.items.set(url, svg);
      return `<img:${url}>`;
    });
  }

  /** 公式颜色跟着旁边的文字走；找不到文字就用主题色 */
  function nearbyInk(svg, img, fallback) {
    const x = Number(img.getAttribute("x")) || 0;
    const y = Number(img.getAttribute("y")) || 0;
    const h = Number(img.getAttribute("height")) || 0;
    let best = null;
    let dist = 120;
    for (const t of svg.querySelectorAll("text[fill]")) {
      if (t.closest?.("[transform]") !== img.closest("[transform]")) continue;
      const ty = Number(t.getAttribute("y"));
      const tx = Number(t.getAttribute("x"));
      const d = Math.abs(ty - (y + h * 0.75)) * 3 + Math.min(Math.abs(tx - x), Math.abs(tx - x - Number(img.getAttribute("width"))));
      if (d < dist) {
        dist = d;
        best = t.getAttribute("fill");
      }
    }
    return best || fallback;
  }

  function placePlantumlMath(markup, math, scheme) {
    if (!math.items.size) return markup;
    const svg = parseSvg(markup);
    const count = new Map();
    for (const t of svg.querySelectorAll("text[fill]")) count.set(t.getAttribute("fill"), (count.get(t.getAttribute("fill")) || 0) + 1);
    const common = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || (scheme === "dark" ? "#FFFFFF" : "#000000");
    let placed = 0;
    for (const img of [...svg.querySelectorAll("image")]) {
      const url = img.getAttribute("href") || img.getAttribute("xlink:href");
      const f = math.items.get(url);
      if (!f) continue;
      const ink = nearbyInk(svg, img, common);
      const node = svg.ownerDocument.importNode(paintMath(f.cloneNode(true), ink), true);
      for (const a of ["x", "y", "width", "height"]) node.setAttribute(a, img.getAttribute(a));
      img.replaceWith(node);
      placed += 1;
    }
    if (!placed) throw new Error("这里的公式没法画出来");
    return new XMLSerializer().serializeToString(svg);
  }

  async function plantuml(source, scheme) {
    let text = source.trim();
    if (/^@start(math|latex)\b/i.test(text)) return plantumlFormula(text, scheme);
    const ctx = chartCtx();
    const V = await load("graphviz");
    window.PLANTUML_VIZ = V;
    window.PLANTUML_STDLIB_BASE = F.chartVendorUrl("");
    window.PLANTUML_STDLIB_LOADER = (url, _ok, err) => {
      // 只给 DomainStory 用的 material2.1.19：单独引用时不冒充完整 Material
      if (url === "material2.1.19.min.js" && !/<\s*domainstory\//i.test(text) && !math.fromDomain) {
        err("未内置完整的 material2.1.19，可改用 <material7/…>");
        return true;
      }
      if (PU_SCRIPTS.has(url)) return false;
      err(`未内置 ${url}`);
      return true;
    };
    const math = { mj: null, items: new Map(), fromDomain: false };
    let loadErr = "";
    const prepare = async (body, from) => embedPlantumlMath(await embedPlantumlImages(body, from), math);
    window.PLANTUML_FILE_LOADER = (path, from, ok, fail) => {
      readChartFile(path, from)
        .then(async (hit) => {
          const body = await hit.blob.text();
          if (/<qrcode[\s:]/i.test(body)) throw new Error("二维码暂不支持");
          if (/<\s*domainstory\//i.test(body)) math.fromDomain = true;
          const at = hit.path || path;
          ok(at, await prepare(body, at));
        })
        .catch((err) => {
          loadErr = err?.message || String(err);
          fail(loadErr);
        });
      return true;
    };
    const lib = await load("plantuml");
    if (!/^@start\w+/m.test(text)) text = `@startuml\n${text}\n@enduml`;
    if (/<qrcode[\s:]/i.test(text)) throw new Error("二维码暂不支持");
    if (/!include(?:url|sub)?\s+<?https?:/i.test(text)) throw new Error("不能联网读取外部 include");
    text = await prepare(text);
    const svg = await new Promise((resolve, reject) =>
      lib.renderToString(text.split(/\r?\n/), resolve, (m) => reject(new Error(String(m))), { dark: scheme === "dark" })
    );
    if (loadErr && /^(公式|二维码)/.test(loadErr)) throw new Error(loadErr);
    const err = plantumlError(svg);
    const plain = `${err} ${String(svg).replace(/<[^>]+>/g, " ")}`.replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    const miss = plain.match(/cannot include\s+(\S+)/i);
    if (miss && /^</.test(miss[1])) throw new Error(`未内置 ${miss[1]}`);
    if (miss) {
      if (!loadErr) ctx?.missing?.(miss[1]);
      throw new Error(ctx?.read ? `当前文件夹里读不到 ${miss[1]}` : NO_FOLDER);
    }
    if (err) throw new Error(err);
    if (/Can't find file|cannot load stdlib|只读取当前文件夹|打开文件夹后才能|当前文件夹里找不到|不能联网/i.test(plain)) {
      throw new Error(plain.replace(/\s+/g, " ").trim().slice(0, 160));
    }
    if (/未内置完整的/.test(plain)) throw new Error("未内置完整的 material2.1.19，可改用 <material7/…>");
    return placePlantumlMath(svg, math, scheme);
  }

  /** PlantUML 把语法错误也画成一张图：认出来改走错误提示 */
  function plantumlError(svg) {
    const text = String(svg);
    if (!/PlantUML version/.test(text) || !/\[From [^<]*\(line \d+\)/.test(text)) return "";
    const words = [...text.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)]
      .map((m) => m[1].replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim())
      .filter(Boolean);
    const line = (text.match(/\[From [^<]*\(line (\d+)\)/) || [])[1];
    return `${line ? `第 ${line} 行：` : ""}${words[words.length - 1] || "语法有误"}`;
  }

  async function echarts(source, scheme, width) {
    const spec = stripRemoteImages(await parseSpec(source));
    const lib = await load("echarts");
    const w = num(spec.width, chartWidth(width));
    const h = num(spec.height, Math.round(w * 0.55));
    delete spec.width;
    delete spec.height;
    const opt = { ...spec, animation: false };
    if (opt.backgroundColor == null) opt.backgroundColor = "transparent";
    if (opt.tooltip) opt.tooltip = Array.isArray(opt.tooltip) ? opt.tooltip.map((t) => ({ ...t, show: false })) : { ...opt.tooltip, show: false };
    return inStage(w, h, (el) => {
      const c = lib.init(el, scheme === "dark" ? "dark" : null, { renderer: "svg", width: w, height: h });
      try {
        c.setOption(opt, true);
        return c.renderToSVGString();
      } finally {
        c.dispose();
      }
    });
  }

  async function vega(source, scheme, _w, lang) {
    const spec = await parseSpec(source);
    walk(spec, (o) => {
      if (typeof o.url === "string" && !/^data:/i.test(o.url)) throw new Error(`图表引用了外部数据 ${o.url.slice(0, 60)}，请把数据直接写进 values`);
    });
    const { vega: V, vegaLite, expressionInterpreter } = await load("vega");
    const schema = String(spec.$schema || "");
    const lite = /vega-lite/.test(schema) || (!/\/vega\//.test(schema) && (lang !== "vega" || Boolean(spec.mark || spec.layer || spec.encoding || spec.hconcat || spec.vconcat || spec.concat || spec.facet || spec.repeat)));
    const p = PALETTE[scheme];
    const theme = {
      background: "transparent",
      axis: { labelColor: p.muted, titleColor: p.ink, domainColor: p.muted, tickColor: p.muted, gridColor: p.line },
      legend: { labelColor: p.ink, titleColor: p.ink },
      title: { color: p.ink, subtitleColor: p.muted },
      header: { labelColor: p.ink, titleColor: p.ink },
      view: { stroke: p.line },
      text: { fill: p.ink },
    };
    let vspec = spec;
    if (lite) {
      const s = { ...spec };
      if (s.width === "container") s.width = 600;
      if (s.height === "container") s.height = 360;
      vspec = vegaLite.compile(s, { config: theme }).spec;
    }
    const loader = V.loader();
    const deny = (uri) => Promise.reject(new Error(`不加载外部资源：${String(uri).slice(0, 60)}`));
    const safe = {
      ...loader,
      load: (uri, o) => (/^data:/i.test(uri) ? loader.load(uri, o) : deny(uri)),
      sanitize: (uri, o) => (/^data:/i.test(uri) ? loader.sanitize(uri, o) : deny(uri)),
      file: (name) => deny(name),
      http: (uri) => deny(uri),
    };
    const runtime = V.parse(vspec, lite ? null : theme, { ast: true });
    const view = new V.View(runtime, { renderer: "none", expr: expressionInterpreter, loader: safe, logLevel: V.None });
    try {
      await view.runAsync();
      return await view.toSVG();
    } finally {
      view.finalize();
    }
  }

  async function chartjs(source, scheme, width) {
    const spec = await parseSpec(source);
    if (!spec.type && !spec.data?.datasets?.some((d) => d.type)) throw new Error('缺少 type，例如 {"type":"bar","data":{…}}');
    const { Chart, BasicPlatform, CanvasToSvg } = await load("chartjs");
    const p = PALETTE[scheme];
    const w = num(spec.width, chartWidth(width));
    const h = num(spec.height, Math.round(w * 0.55));
    const ctx = new CanvasToSvg(w, h);
    ctx.canvas = ctx;
    ctx.style = {};
    ctx.ownerDocument = document;
    ctx.getAttribute = () => null;
    ctx.setAttribute = () => {};
    ctx.removeAttribute = () => {};
    ctx.addEventListener = () => {};
    ctx.removeEventListener = () => {};
    ctx.getContext = () => ctx;
    ctx.setTransform = () => {};
    ctx.resetTransform = () => {};
    ctx.getTransform = () => new DOMMatrix();
    ctx.getBoundingClientRect = () => ({ width: w, height: h, left: 0, top: 0, right: w, bottom: h });
    const d = Chart.defaults;
    // 不能改 defaults.borderColor：那会关掉 Chart.js 的自动配色
    const prev = d.color;
    d.color = p.ink;
    const scale = d.scale;
    const prevGrid = scale.grid.color;
    const prevBorder = scale.border.color;
    scale.grid.color = p.line;
    scale.border.color = p.line;
    let chart;
    try {
      class SvgPlatform extends BasicPlatform {
        updateConfig() {}
      }
      chart = new Chart(ctx, {
        platform: SvgPlatform,
        type: spec.type,
        data: spec.data || {},
        options: { ...(spec.options || {}), responsive: false, animation: false, events: [], devicePixelRatio: 1 },
        plugins: [],
      });
      return ctx.getSerializedSvg(true);
    } finally {
      chart?.destroy();
      d.color = prev;
      scale.grid.color = prevGrid;
      scale.border.color = prevBorder;
    }
  }

  async function zenuml(source, scheme) {
    const lib = await load("zenuml");
    const code = source.replace(/^\s*---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "").replace(/^((?:\s*%%[^\n]*\n|\s*\n)*)\s*zenuml\b[^\n]*\n?/i, "$1").replace(/^\s*%%.*$/gm, "");
    const res = lib.validate(code);
    if (!res.pass) {
      const e = res.errorDetails?.[0];
      throw new Error(e ? `第 ${e.line} 行：${e.msg}` : "ZenUML 语法有误");
    }
    await lib.ensureDiagramFontsLoaded();
    const out = lib.renderToSvg(code, { theme: scheme === "dark" ? "theme-dark" : "theme-default" });
    const font = await lib.getDiagramFontFaceCss().catch(() => "");
    return font ? out.svg.replace(/<svg[^>]*>/, (m) => `${m}<style>${font}</style>`) : out.svg;
  }

  async function wavedrom(source, scheme) {
    const spec = await parseSpec(source);
    if (!spec.signal && !spec.assign && !spec.reg) throw new Error("缺少 signal、assign 或 reg");
    const lib = await load("wavedrom");
    const skins = { default: lib.light, dark: lib.dark };
    const config = { ...(spec.config || {}) };
    if (scheme === "dark" && !skins[config.skin]) config.skin = "dark";
    const tree = lib.renderAny(seq + 1, { ...spec, config }, skins);
    const svg = parseSvg(lib.stringify(tree));
    // 去掉皮肤自带的整块底色，让页面底色透出来
    for (const r of svg.querySelectorAll("rect[style]")) {
      if (/^stroke:none;fill:(white|#1f1f1f)$/.test(r.getAttribute("style"))) r.setAttribute("style", "stroke:none;fill:none");
    }
    // 皮肤带了上百个备用图形，只留用到的
    const used = new Set();
    const scan = (root) => {
      for (const u of root.querySelectorAll("use")) {
        const ref = (u.getAttribute("xlink:href") || u.getAttribute("href") || "").slice(1);
        if (!ref || used.has(ref)) continue;
        used.add(ref);
        const def = svg.querySelector(`defs > [id="${CSS.escape(ref)}"]`);
        if (def) scan(def);
      }
    };
    for (const g of svg.children) if (g.localName !== "defs") scan(g);
    for (const d of svg.querySelectorAll("defs > g[id]")) if (!used.has(d.id)) d.remove();
    return inlineDefsCss(svg);
  }

  /** <use> 引用的图形吃不到按根 id 限定的样式：defs 里的样式直接写到元素上 */
  function inlineDefsCss(svg) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync([...svg.querySelectorAll("style")].map((s) => s.textContent).join("\n"));
    const rules = [...sheet.cssRules].filter((r) => r.type === 1);
    for (const defs of svg.querySelectorAll("defs")) {
      const acc = new Map();
      for (const r of rules) {
        let els = [];
        try {
          els = defs.querySelectorAll(r.selectorText);
        } catch (_) {}
        for (const el of els) acc.set(el, `${acc.get(el) || ""}${r.style.cssText};`);
      }
      for (const [el, css] of acc) el.setAttribute("style", `${css}${el.getAttribute("style") || ""}`);
    }
    return new XMLSerializer().serializeToString(svg);
  }

  async function markmap(source, scheme) {
    const lib = await load("markmap");
    const { root, frontmatter } = lib.parse(source);
    const { options, json } = lib.resolveRenderOptions({ measurer: lib.createCanvasMeasurer(), plugins: lib.plugins }, frontmatter?.markmap || {});
    if (json.foldLevel) {
      const folded = new Set();
      lib.walkTree(root, (n, _p, depth) => {
        if (depth >= json.foldLevel && n.children?.length) folded.add(n.id);
      });
      options.folded = folded;
    }
    const result = await lib.renderTreeAsync(root, options);
    return lib.toSVGString(result, { padding: 16, background: false, colorScheme: scheme });
  }

  let d2Instance = null;
  async function d2(source, scheme) {
    const D2 = await load("d2");
    d2Instance ??= new D2();
    const opts = { noXMLTag: true, salt: nextId(), scale: 1, pad: 24 };
    if (scheme === "dark") opts.themeID = 200;
    try {
      return await d2Instance.renderSVG(source, opts);
    } catch (err) {
      let msg = String(err?.message || err);
      try {
        const list = JSON.parse(msg);
        if (Array.isArray(list)) msg = list.map((e) => e.errmsg || e.message).join("；");
      } catch (_) {}
      throw new Error(msg);
    }
  }

  let drawioFrame = null;
  function drawioWindow() {
    drawioFrame ??= new Promise((resolve, reject) => {
      const f = document.createElement("iframe");
      f.setAttribute("aria-hidden", "true");
      f.tabIndex = -1;
      f.style.cssText = "position:fixed;left:-100000px;top:0;width:1700px;height:1300px;border:0;visibility:hidden;";
      f.onload = () => (f.contentWindow?.renderDrawio && f.contentWindow.GraphViewer ? resolve(f.contentWindow) : reject(new Error("draw.io 加载失败")));
      f.onerror = () => reject(new Error("draw.io 加载失败"));
      f.src = F.chartLibUrl("md-drawio-frame.html");
      document.body.appendChild(f);
    });
    drawioFrame.catch(() => (drawioFrame = null));
    return drawioFrame;
  }

  async function drawio(source, scheme) {
    let xml = source.trim();
    if (/^<svg[\s>]/i.test(xml)) {
      const doc = new DOMParser().parseFromString(xml, "image/svg+xml");
      xml = doc.documentElement.getAttribute("content") || "";
    }
    if (!/<(mxfile|mxGraphModel)[\s>]/.test(xml)) throw new Error("需要 <mxfile> 或 <mxGraphModel> 开头的 draw.io XML");
    const win = await drawioWindow();
    return win.renderDrawio(xml, scheme);
  }

  async function flowchart(source, scheme) {
    const lib = await load("flowchart");
    const p = PALETTE[scheme];
    if (!/=>/.test(source)) throw new Error("缺少节点定义，例如 st=>start: 开始");
    return inStage(1200, 0, (el) => {
      const chart = lib.parse(source);
      chart.drawSVG(el, {
        x: 8,
        y: 8,
        "font-family": FONT,
        "font-color": p.ink,
        "line-color": p.ink,
        "element-color": p.ink,
        fill: p.fill,
      });
      const svg = el.querySelector("svg");
      svg.querySelector("desc")?.remove();
      const out = svg.outerHTML;
      chart.clean();
      return out;
    });
  }

  async function nomnoml(source, scheme) {
    const lib = await load("nomnoml");
    const p = PALETTE[scheme];
    const head = scheme === "dark" ? `#stroke: ${p.ink}\n#fill: ${p.fill}\n#background: transparent\n` : `#background: transparent\n`;
    return lib.renderSvg(head + source);
  }

  async function abc(source, scheme, width) {
    const lib = await load("abc");
    const p = PALETTE[scheme];
    return inStage(chartWidth(width), 0, (el) => {
      const tunes = lib.renderAbc(el, source, { foregroundColor: p.ink, staffwidth: chartWidth(width) - 40 });
      if (!tunes?.length) throw new Error("没有可显示的乐谱");
      const svg = el.querySelector("svg");
      if (!svg) throw new Error("乐谱渲染失败");
      return svg.outerHTML;
    });
  }

  async function plotly(source, scheme, width) {
    const spec = await parseSpec(source);
    const data = Array.isArray(spec) ? spec : spec.data;
    if (!Array.isArray(data)) throw new Error('缺少 data 数组，例如 {"data":[{"y":[1,2,3]}]}');
    const lib = await load("plotly");
    const p = PALETTE[scheme];
    const layout = { ...(spec.layout || {}) };
    const w = num(layout.width, chartWidth(width));
    const h = num(layout.height, Math.round(w * 0.6));
    if (layout.images) layout.images = layout.images.filter((i) => /^data:/i.test(String(i?.source || "")));
    const merged = {
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      ...layout,
      font: { color: p.ink, ...(layout.font || {}) },
      width: w,
      height: h,
    };
    for (const axis of ["xaxis", "yaxis"]) merged[axis] = { gridcolor: p.line, zerolinecolor: p.muted, linecolor: p.muted, ...(layout[axis] || {}) };
    const tile = /^(scattermap|scattermapbox|choroplethmap|choroplethmapbox|densitymap|densitymapbox)$/;
    const geo = /^(choropleth|scattergeo)$/;
    const solid3d = /^(scatter3d|surface|mesh3d|cone|streamtube|volume|isosurface)$/;
    let needTopo = false;
    let has3d = false;
    for (const t of data) {
      if (!t || typeof t !== "object") continue;
      const type = String(t.type || "");
      if (tile.test(type) || /mapbox/.test(type)) throw new Error("Plotly 瓦片地图需要联网底图，本地画不了");
      if (geo.test(type) && !t.geojson) {
        const scope = String(layout.geo?.scope || "world");
        if (scope !== "world") throw new Error("目前只内置了世界轮廓");
        needTopo = true;
      }
      if (solid3d.test(type)) has3d = true;
      if (typeof t.geojson === "string") throw new Error("图表引用了外部数据，请把 geojson 直接写进配置");
      if (typeof t.source === "string" && !/^data:/i.test(t.source)) throw new Error("图表引用了外部图片");
    }
    // 3D 导出会把 WebGL 收成图片；透明底在部分查看器里会变成黑底，改铺当前主题底色
    if (has3d && layout.paper_bgcolor == null) {
      merged.paper_bgcolor = p.bg;
      merged.plot_bgcolor = layout.plot_bgcolor || p.bg;
      merged.scene = { bgcolor: p.bg, ...(layout.scene || {}) };
    }
    const topo = needTopo ? F.chartVendorUrl("") : "data:,";
    const fig = { data, layout: merged };
    const tex = plotlyTex(fig);
    const config = { topojsonURL: topo, plotlyServerURL: "about:blank", typesetMath: Boolean(tex) };
    if (tex) {
      const mj = await mathLib();
      for (const body of tex) mj.convert(body, "tex", false);
      window.MathJax = mj.plotly;
    }
    const url = await lib.toImage({ ...fig, config }, { format: "svg", width: w, height: h });
    return decodeURIComponent(url.slice(url.indexOf(",") + 1));
  }

  /**
   * Plotly 的公式：整段是 $…$ 才排版。
   * 文字里夹着 $ 的（「价格 $5 到 $9」）若交给 Plotly 会丢掉前后文字，改成原样显示 $。
   * @returns {string[]|null} 要排版的公式
   */
  function plotlyTex(fig) {
    const found = [];
    const edits = [];
    const TEXT_KEYS = /^(text|texts|name|label|labels|title|subtitle|ticktext|x|y|ids|parents|categoryarray)$/;
    const visit = (node, key, depth) => {
      if (!node || typeof node !== "object" || depth > 64) return;
      for (const k of Object.keys(node)) {
        const v = node[k];
        const name = Array.isArray(node) ? key : k;
        if (v && typeof v === "object") visit(v, name, depth + 1);
        if (typeof v !== "string" || !/\$[^$]*\$/.test(v) || /^data:/i.test(v)) continue;
        const pure = v.trim().match(/^\$+([^$]+)\$+$/);
        if (pure && pure[1].trim() && TEXT_KEYS.test(name)) {
          const body = pure[1].trim();
          found.push(body);
          const next = `$${body}$`;
          edits.push(() => (node[k] = k === "title" ? { text: next } : next));
        } else edits.push(() => (node[k] = v.replace(/\$/g, "&#36;")));
      }
    };
    visit(fig.layout, "", 0);
    visit(fig.data, "", 0);
    if (!found.length) return null;
    if (found.length > 300) throw new Error("一张图里的公式太多");
    for (const edit of edits) edit();
    return [...new Set(found)];
  }

  async function bytefield(source, scheme) {
    const gen = await load("bytefield");
    let svg;
    try {
      svg = gen(source, { embedded: true });
    } catch (err) {
      throw new Error(String(err?.message || err));
    }
    // 默认黑色线条在深色底上看不见
    return scheme === "dark" ? svg.replace(/(stroke|fill)="#000000"/g, `$1="${PALETTE.dark.ink}"`) : svg;
  }

  async function svgbob(source, scheme) {
    const lib = await load("svgbob");
    await lib.ready;
    const p = PALETTE[scheme];
    let svg = lib.render(source);
    if (scheme === "dark") {
      svg = svg.replace(/<style[\s\S]*?<\/style>/, `<style>line,path,circle,rect,polygon{stroke:${p.ink};stroke-width:2;stroke-opacity:1;fill-opacity:1;stroke-linecap:round;stroke-linejoin:miter}text{fill:${p.ink}}.solid{fill:${p.ink}}.filled{fill:${p.bg}}.bg_filled{fill:${p.bg}}.nofill{fill:${p.bg}}.end_marked_arrow{marker-end:url(#arrow)}.start_marked_arrow{marker-start:url(#arrow)}.end_marked_diamond{marker-end:url(#diamond)}.start_marked_diamond{marker-start:url(#diamond)}.end_marked_circle{marker-end:url(#circle)}.start_marked_circle{marker-start:url(#circle)}.end_marked_open_circle{marker-end:url(#open_circle)}.start_marked_open_circle{marker-start:url(#open_circle)}.end_marked_big_open_circle{marker-end:url(#a)}.start_marked_big_open_circle{marker-start:url(#a)}</style>`);
      svg = svg.replace(/<rect class="backdrop"[^>]*\/?>/, "");
    } else {
      svg = svg.replace(/<rect class="backdrop"[^>]*\/?>/, "");
    }
    return svg;
  }

  function svgFence(source) {
    if (!/<svg[\s>]/i.test(source)) throw new Error("没有找到 <svg>");
    return source;
  }

  /** GeoJSON：墨卡托投影画成 SVG，不请求地图底图 */
  async function geojson(source, scheme, width) {
    const spec = await parseSpec(source);
    const p = PALETTE[scheme];
    const shapes = [];
    const add = (g, props = {}) => {
      if (!g) return;
      if (g.type === "FeatureCollection") (g.features || []).forEach((f) => add(f));
      else if (g.type === "Feature") add(g.geometry, g.properties || {});
      else if (g.type === "GeometryCollection") (g.geometries || []).forEach((x) => add(x, props));
      else if (g.coordinates) shapes.push({ type: g.type, c: g.coordinates, props });
    };
    add(spec);
    if (!shapes.length) throw new Error("没有找到 GeoJSON 图形");
    const proj = ([lon, lat]) => {
      const l = Math.max(-85, Math.min(85, Number(lat)));
      return [(Number(lon) * Math.PI) / 180, -Math.log(Math.tan(Math.PI / 4 + (l * Math.PI) / 360))];
    };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const scan = (c) => {
      if (typeof c[0] === "number") {
        const [x, y] = proj(c);
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      } else c.forEach(scan);
    };
    shapes.forEach((s) => scan(s.c));
    const W = Math.min(chartWidth(width), 720);
    const spanX = x1 - x0 || 1e-3;
    const spanY = y1 - y0 || 1e-3;
    const k = Math.min((W - 40) / spanX, (W * 0.6 - 40) / spanY);
    const H = Math.max(160, Math.round(spanY * k + 40));
    const ox = (W - spanX * k) / 2;
    const oy = (H - spanY * k) / 2;
    const pt = (c) => {
      const [x, y] = proj(c);
      return [ox + (x - x0) * k, oy + (y - y0) * k].map((n) => Math.round(n * 10) / 10);
    };
    const path = (ring, close) => ring.map((c, i) => `${i ? "L" : "M"}${pt(c).join(" ")}`).join("") + (close ? "Z" : "");
    const color = (v, d) => (typeof v === "string" && /^#[0-9a-f]{3,8}$/i.test(v) ? v : d);
    const out = [];
    for (const s of shapes) {
      const stroke = color(s.props.stroke, p.accent);
      const fill = color(s.props.fill, p.accent);
      const line = (c) => out.push(`<path d="${path(c)}" fill="none" stroke="${stroke}" stroke-width="2"/>`);
      const poly = (c) => out.push(`<path d="${c.map((r) => path(r, true)).join("")}" fill="${fill}" fill-opacity="0.25" fill-rule="evenodd" stroke="${stroke}" stroke-width="1.5"/>`);
      const dot = (c) => {
        const [x, y] = pt(c);
        out.push(`<circle cx="${x}" cy="${y}" r="5" fill="${color(s.props["marker-color"], p.accent)}" stroke="${p.bg}" stroke-width="1.5"/>`);
      };
      if (s.type === "Point") dot(s.c);
      else if (s.type === "MultiPoint") s.c.forEach(dot);
      else if (s.type === "LineString") line(s.c);
      else if (s.type === "MultiLineString") s.c.forEach(line);
      else if (s.type === "Polygon") poly(s.c);
      else if (s.type === "MultiPolygon") s.c.forEach(poly);
    }
    return `<svg xmlns="${SVG_NS}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${p.fill}" stroke="${p.line}"/>${out.join("")}</svg>`;
  }

  const RENDERERS = { graphviz, plantuml, echarts, vega, chartjs, zenuml, wavedrom, markmap, d2, drawio, flowchart, nomnoml, abc, plotly, bytefield, svgbob, svg: svgFence, geojson };

  // ---- 出图后整理：净化、隔离样式、唯一 id、明确尺寸 ----
  function parseSvg(markup) {
    const text = String(markup || "").replace(/^\s*<\?xml[^>]*\?>/, "").replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\])?>/i, "");
    const start = text.search(/<svg[\s>]/i);
    if (start < 0) throw new Error("图表没有生成 SVG");
    let body = text.slice(start);
    if (!/^<svg[^>]*\sxmlns=/.test(body)) body = body.replace(/^<svg/i, `<svg xmlns="${SVG_NS}"`);
    const doc = new DOMParser().parseFromString(body, "image/svg+xml");
    // 留在不执行脚本、不加载资源的文档里，净化完再交给页面
    if (doc.documentElement?.nodeName === "svg" && !doc.querySelector("parsererror")) return doc.documentElement;
    const tpl = document.createElement("template");
    tpl.innerHTML = body;
    const svg = tpl.content.querySelector("svg");
    if (!svg) throw new Error("图表 SVG 无法解析");
    return svg;
  }

  const isLocalUrl = (u) => {
    const s = String(u || "").trim();
    return !s || s.startsWith("#") || /^data:(image|font|application\/(x-)?font|application\/octet-stream)/i.test(s);
  };

  function cleanCss(css) {
    return String(css || "")
      .replace(/@import[^;]*;?/gi, "")
      .replace(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi, (m, _q, u) => (isLocalUrl(u) ? m : "none"))
      .replace(/(?:-webkit-)?image-set\s*\(/gi, "none(")
      .replace(/expression\s*\(/gi, "(");
  }
  const RISKY_CSS = /url\(|expression|@import|image-set|\\/i;

  function sanitize(svg) {
    svg.querySelectorAll("script, iframe, frame, object, embed, link, meta, base, form, input, button, textarea, select, audio, video, source, track, picture, template, portal, animate, set, animateMotion, animateTransform, discard").forEach((n) => n.remove());
    // foreignObject 里的 HTML 先过一遍 DOMPurify，再统一清属性
    if (window.DOMPurify) {
      svg.querySelectorAll("foreignObject").forEach((fo) => {
        for (const child of [...fo.children]) {
          const html = window.DOMPurify.sanitize(child.outerHTML, { USE_PROFILES: { html: true, svg: true }, FORBID_TAGS: ["style"], ADD_ATTR: ["style", "xmlns"] });
          const tpl = document.createElement("template");
          tpl.innerHTML = html;
          const next = tpl.content.firstElementChild;
          if (next) child.replaceWith(next);
          else child.remove();
        }
      });
    } else {
      svg.querySelectorAll("foreignObject").forEach((fo) => fo.remove());
    }
    for (const el of [svg, ...svg.querySelectorAll("*")]) {
      for (const attr of [...el.attributes]) {
        const name = attr.name.toLowerCase();
        const val = attr.value;
        if (name.startsWith("on") || name === "srcdoc" || name === "action" || name === "formaction" || name === "background" || name === "ping") el.removeAttribute(attr.name);
        else if (name === "href" || name.endsWith(":href") || name === "src" || name === "srcset" || name === "poster") {
          const tag = el.localName.toLowerCase();
          if (tag === "a") {
            if (/^https?:\/\//i.test(val.trim())) {
              el.setAttribute("target", "_blank");
              el.setAttribute("rel", "noopener noreferrer");
            } else if (!val.trim().startsWith("#")) el.removeAttribute(attr.name);
          } else if (!isLocalUrl(val) || name === "srcset") el.removeAttribute(attr.name);
        } else if (name === "style") {
          if (RISKY_CSS.test(val)) {
            // 先让浏览器把转义写法还原，再清外链
            el.setAttribute("style", cleanCss(el.style ? el.style.cssText : val));
          }
        } else if (/url\(|\\/i.test(val) && /^(fill|stroke|filter|mask|clip-path|marker|marker-start|marker-mid|marker-end|cursor)$/.test(name)) {
          el.setAttribute(attr.name, val.includes("\\") ? "none" : cleanCss(val));
        }
      }
    }
    return svg;
  }

  function splitSelectors(sel) {
    const out = [];
    let depth = 0;
    let cur = "";
    for (const ch of sel) {
      if (ch === "(" || ch === "[") depth += 1;
      if (ch === ")" || ch === "]") depth -= 1;
      if (ch === "," && depth === 0) {
        out.push(cur.trim());
        cur = "";
      } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function scopeRules(rules, rootSel, oldRoot) {
    const parts = [];
    for (const r of rules) {
      if (r.type === 1) {
        const sels = splitSelectors(r.selectorText).map((s) => {
          if (oldRoot && (s === `#${oldRoot}` || s.startsWith(`#${oldRoot} `) || s.startsWith(`#${oldRoot}>`) || s.startsWith(`#${oldRoot}.`) || s.startsWith(`#${oldRoot}:`))) return rootSel + s.slice(oldRoot.length + 1);
          if (/^(svg|:root|html|body)(?![\w-])/.test(s)) return s.replace(/^(svg|:root|html|body)/, rootSel);
          if (s.startsWith(rootSel)) return s;
          // 类名可能就挂在根 svg 上
          if (/^[.[]/.test(s)) return `${rootSel}${s},${rootSel} ${s}`;
          return `${rootSel} ${s}`;
        });
        parts.push(`${sels.join(",")}{${cleanCss(r.style.cssText)}}`);
      } else if (r.type === 4) {
        parts.push(`@media ${r.conditionText || r.media.mediaText}{${scopeRules(r.cssRules, rootSel, oldRoot)}}`);
      } else if (r.type === 5) {
        parts.push(cleanCss(r.cssText));
      } else if (r.type === 7) {
        parts.push(cleanCss(r.cssText));
      } else if (r.cssRules && r.conditionText) {
        parts.push(`@supports ${r.conditionText}{${scopeRules(r.cssRules, rootSel, oldRoot)}}`);
      }
    }
    return parts.join("");
  }

  function scopeCss(css, rootSel, oldRoot) {
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(cleanCss(css));
      return scopeRules(sheet.cssRules, rootSel, oldRoot);
    } catch (_) {
      return "";
    }
  }

  function isolate(svg, id) {
    const oldRoot = svg.getAttribute("id") || "";
    const map = new Map();
    svg.querySelectorAll("[id]").forEach((el) => {
      const old = el.getAttribute("id");
      if (!old) return;
      if (!map.has(old)) map.set(old, `${id}-${map.size}`);
      el.setAttribute("id", map.get(old));
    });
    const fixUrl = (v) => v.replace(/url\(\s*(['"]?)#([^'")]+)\1\s*\)/g, (m, _q, ref) => (map.has(ref) ? `url(#${map.get(ref)})` : m));
    for (const el of [svg, ...svg.querySelectorAll("*")]) {
      for (const attr of [...el.attributes]) {
        const name = attr.name;
        const val = attr.value;
        if ((name === "href" || name === "xlink:href") && val.startsWith("#") && map.has(val.slice(1))) attr.value = `#${map.get(val.slice(1))}`;
        else if (val.includes("url(")) attr.value = fixUrl(val);
        else if ((name === "aria-labelledby" || name === "aria-describedby") && map.has(val)) attr.value = map.get(val);
      }
    }
    svg.setAttribute("id", id);
    const rootSel = `#${id}`;
    svg.querySelectorAll("style").forEach((st) => {
      let css = fixUrl(st.textContent || "");
      if (map.size) css = css.replace(/#([A-Za-z_][\w-]*)(?=[^{}]*\{)/g, (m, ref) => (map.has(ref) ? `#${map.get(ref)}` : m));
      st.textContent = scopeCss(css, rootSel, oldRoot);
    });
    return svg;
  }

  function lengthPx(v) {
    const m = String(v || "").trim().match(/^([\d.]+)(px|pt|pc|mm|cm|in)?$/);
    if (!m) return 0;
    const k = { px: 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 }[m[2] || "px"];
    return parseFloat(m[1]) * k;
  }

  function size(svg) {
    let w = lengthPx(svg.getAttribute("width"));
    let h = lengthPx(svg.getAttribute("height"));
    let vb = (svg.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
    if (vb.length !== 4 || !(vb[2] > 0 && vb[3] > 0)) {
      const inner = svg.querySelector(":scope > svg[viewBox]");
      if (inner && !(w && h)) {
        vb = inner.getAttribute("viewBox").trim().split(/[\s,]+/).map(Number);
        vb = [0, 0, vb[2], vb[3]];
      } else if (w && h) vb = [0, 0, w, h];
      else {
        const el = stage(1200, 0);
        el.appendChild(svg);
        const b = svg.getBBox();
        el.remove();
        vb = [b.x, b.y, Math.max(1, b.width), Math.max(1, b.height)];
      }
    }
    if (!w && !h) {
      w = vb[2];
      h = vb[3];
    } else if (!w) w = (h * vb[2]) / vb[3];
    else if (!h) h = (w * vb[3]) / vb[2];
    svg.setAttribute("viewBox", vb.join(" "));
    svg.setAttribute("width", String(Math.round(w * 100) / 100));
    svg.setAttribute("height", String(Math.round(h * 100) / 100));
    for (const k of ["width", "height", "max-width", "max-height", "position", "left", "top", "margin", "overflow"]) svg.style.removeProperty(k);
    if (!svg.getAttribute("style")) svg.removeAttribute("style");
    return svg;
  }

  function finish(markup, kind, scheme) {
    const svg = sanitize(parseSvg(markup));
    isolate(svg, nextId());
    size(svg);
    svg.setAttribute("data-md-chart", kind);
    if (!svg.getAttribute("role")) svg.setAttribute("role", "img");
    if (!svg.style.fontFamily && !svg.getAttribute("font-family")) svg.style.fontFamily = FONT;
    if (kind === "bytefield" && scheme === "dark" && !svg.getAttribute("fill")) svg.setAttribute("fill", PALETTE.dark.ink);
    if (kind === "drawio") svg.style.colorScheme = scheme;
    return new XMLSerializer().serializeToString(svg);
  }

  async function render(kind, source, scheme, width, lang, ctx) {
    const fn = RENDERERS[kind];
    if (!fn) throw new Error(`不支持的图表：${kind}`);
    const s = scheme === "dark" ? "dark" : "light";
    const prev = window.__mdChartCtx;
    window.__mdChartCtx = ctx || null;
    try {
      const raw = await fn(String(source || ""), s, width, lang || kind);
      return finish(raw, kind, s);
    } finally {
      window.__mdChartCtx = prev;
    }
  }

  window.DevToolsMdCharts = { render };
})();

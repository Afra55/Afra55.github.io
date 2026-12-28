(() => {
  "use strict";

  /**
   * MD 阅读预览核：markdown-it + KaTeX + Mermaid + 高亮 + 大纲 + 图表/代码/表格放大下载。
   * 无本机桥依赖。图表主题、导出与格式规则在 ../lib/md-figure.js，路径规则在 ../lib/mdm-pure.js。
   */
  const VENDOR_BASE = new URL("../vendor/", document.baseURI).href;
  const F = window.DevToolsMdFigure;
  const MP = window.DevToolsMdmPure;

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function slugify(name, fallback = "h") {
    return (
      String(name || "")
        .trim()
        .replace(/[\\/:*?"<>|#]+/g, " ")
        .replace(/\s+/g, "-")
        .replace(/^[.\-]+|[.\-]+$/g, "")
        .slice(0, 60) || fallback
    );
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[data-mdread-src="${src}"]`);
      if (existing) {
        if (existing.dataset.loaded === "1") return resolve();
        existing.addEventListener("load", () => resolve());
        existing.addEventListener("error", () => reject(new Error(src)));
        return;
      }
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.dataset.mdreadSrc = src;
      s.onload = () => {
        s.dataset.loaded = "1";
        resolve();
      };
      s.onerror = () => reject(new Error(`无法加载 ${src}`));
      document.head.appendChild(s);
    });
  }

  function ensureCss(id, href) {
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = href;
    document.head.appendChild(link);
  }

  let vendorsPromise = null;
  function ensureVendors() {
    if (vendorsPromise) return vendorsPromise;
    vendorsPromise = (async () => {
      ensureCss("mdread-katex-css", `${VENDOR_BASE}katex/katex.min.css`);
      await loadScript(`${VENDOR_BASE}markdown-it.min.js`);
      await loadScript(`${VENDOR_BASE}purify.min.js`);
      await Promise.all([
        loadScript(`${VENDOR_BASE}highlight/highlight.min.js`).catch(() => null),
        loadScript(`${VENDOR_BASE}mdext/mdext.js`).catch(() => null),
        loadScript(`${VENDOR_BASE}katex/markdown-it-katex.js`).catch(() => null),
      ]);
    })();
    return vendorsPromise;
  }

  let mermaidPromise = null;
  function ensureMermaid() {
    if (window.mermaid) return Promise.resolve(true);
    if (mermaidPromise) return mermaidPromise;
    mermaidPromise = loadScript(`${VENDOR_BASE}mermaid/mermaid.min.js`)
      .then(() => true)
      .catch(() => false);
    return mermaidPromise;
  }

  function createMd() {
    if (typeof window.markdownit !== "function") return null;
    const md = window.markdownit({
      html: true,
      linkify: true,
      breaks: false,
      highlight(str, lang) {
        const hljs = window.hljs;
        const L = String(lang || "").trim().toLowerCase();
        if (F.chartKindOfLang(L)) return F.chartPlaceholder(L, str);
        const safe = /^[a-z0-9_+-]+$/.test(L) ? L : "";
        if (safe && hljs?.getLanguage?.(safe)) {
          try {
            return `<pre class="hljs"><code class="language-${safe}">${
              hljs.highlight(str, { language: safe, ignoreIllegals: true }).value
            }</code></pre>`;
          } catch (_) {}
        }
        return `<pre class="hljs"><code${safe ? ` class="language-${safe}"` : ""}>${escapeHtml(str)}</code></pre>`;
      },
    });
    F.allowSvgDataImages(md);
    try {
      if (typeof window.markdownItKatex === "function") md.use(window.markdownItKatex, { enableFencedBlocks: true });
    } catch (_) {}
    try {
      const ex = window.markdownItExtras || {};
      if (ex.footnote) md.use(ex.footnote);
      if (ex.deflist) md.use(ex.deflist);
      if (ex.emoji) md.use(ex.emoji);
      if (ex.mark) md.use(ex.mark);
      if (ex.abbr) md.use(ex.abbr);
      if (ex.sub) md.use(ex.sub);
      if (ex.sup) md.use(ex.sup);
    } catch (_) {}
    return md;
  }

  function renderMarkdown(md, text) {
    return F.sanitizeHtml(md ? md.render(String(text || "")) : `<pre>${escapeHtml(text || "")}</pre>`);
  }

  /** 外链一律新标签打开，别把阅读页顶掉 */
  function openLinksOutside(root) {
    root.querySelectorAll("a[href]").forEach((a) => {
      if (!/^(https?:)?\/\//i.test(a.getAttribute("href") || "")) return;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    });
  }

  function applyTaskLists(root) {
    root.querySelectorAll("li").forEach((li) => {
      if (li.querySelector(":scope > input.mdm-task-cb, :scope > p > input.mdm-task-cb")) return;
      const holder = li.firstElementChild?.tagName === "P" ? li.firstElementChild : li;
      let node = holder.firstChild;
      while (node && node.nodeType === 3 && !/\S/.test(node.nodeValue || "")) node = node.nextSibling;
      if (!node || node.nodeType !== 3) return;
      const m = node.nodeValue.match(/^\[([ xX])\](?:\s+|$)/);
      if (!m) return;
      node.nodeValue = node.nodeValue.slice(m[0].length);
      const cb = document.createElement("input");
      cb.type = "checkbox";
      const checked = m[1].toLowerCase() === "x";
      cb.checked = checked;
      cb.setAttribute("aria-checked", checked ? "true" : "false");
      cb.className = "mdm-task-cb";
      cb.title = "点击切换完成状态";
      holder.insertBefore(cb, holder.firstChild);
      li.classList.add("mdm-task");
      li.classList.toggle("is-checked", checked);
    });
  }

  function applyHeadingAnchors(root) {
    const used = new Set();
    root.querySelectorAll("h1,h2,h3,h4,h5,h6").forEach((h) => {
      const base = F.safeHeadingId(slugify(h.textContent || "", "h"));
      let id = base;
      let i = 2;
      while (used.has(id)) {
        id = `${base}-${i++}`;
      }
      used.add(id);
      h.id = id;
    });
  }

  function buildOutline(root, outlineEl) {
    if (!outlineEl) return;
    const heads = [...root.querySelectorAll("h1,h2,h3,h4,h5,h6")];
    if (!heads.length) {
      outlineEl.innerHTML = `<p class="hint tight">无标题</p>`;
      return;
    }
    outlineEl.innerHTML = heads
      .map((h) => {
        const lvl = Number(h.tagName.slice(1)) || 1;
        const text = String(h.textContent || "").trim();
        const safe = escapeHtml(text);
        return `<button type="button" class="outline-item lv${lvl}" data-id="${escapeHtml(h.id)}" title="${safe}">${safe}</button>`;
      })
      .join("");
  }

  function nonInertMountHost() {
    return document.querySelector("dialog[open]") || document.body;
  }

  function withExportTimeout(promise, ms, label) {
    const t = Math.max(1, Number(ms) || 20000);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(label || `操作超时（${t}ms）`)), t);
      Promise.resolve(promise).then(
        (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        (e) => {
          clearTimeout(timer);
          reject(e);
        }
      );
    });
  }

  function canvasToBlobOrThrow(canvas, mime, quality) {
    return new Promise((resolve, reject) => {
      try {
        canvas.toBlob((b) => {
          if (!b) reject(new Error("浏览器无法编码该格式"));
          else resolve(b);
        }, mime, quality);
      } catch (err) {
        reject(err);
      }
    });
  }

  /**
   * 灯箱下载：blob + a[download] 直落下载目录。
   * 禁止 File System Access「另存为选路径」（弹层内易失败/取消后像无法下载）。
   */
  function downloadBlob(blob, name) {
    if (!blob) throw new Error("无可下载内容");
    if (typeof navigator !== "undefined" && typeof navigator.msSaveOrOpenBlob === "function") {
      navigator.msSaveOrOpenBlob(blob, name || "download.bin");
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name || "download.bin";
    a.rel = "noopener";
    // modal <dialog> 打开时 body 为 inert：须把 <a> 挂进打开的 dialog
    const host = nonInertMountHost();
    host.appendChild(a);
    a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function decorateTools(root) {
    F.inlineSvgFigures(root).forEach((svg) => {
      const div = document.createElement("div");
      div.className = "mdm-mermaid mdm-svg-figure";
      svg.replaceWith(div);
      div.appendChild(svg);
    });

    root.querySelectorAll(".mdm-mermaid").forEach((div) => {
      if (div.querySelector(".mdm-mermaid-zoom")) return;
      const zoom = document.createElement("button");
      zoom.type = "button";
      zoom.className = "ghost-btn mdm-mermaid-zoom";
      zoom.textContent = "放大";
      const dl = document.createElement("button");
      dl.type = "button";
      dl.className = "ghost-btn mdm-mermaid-dl";
      dl.textContent = "下载";
      div.appendChild(dl);
      div.appendChild(zoom);
    });

    root.querySelectorAll("pre").forEach((pre) => {
      if (pre.classList.contains("mdm-mermaid-pre") || pre.querySelector("code.language-mermaid")) return;
      if (pre.querySelector(".mdm-code-toolbar")) return;
      const bar = document.createElement("div");
      bar.className = "mdm-code-toolbar";
      [["放大", "zoom"], ["下载", "dl"], ["复制", "copy"]].forEach(([label, act]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ghost-btn mdm-code-btn";
        b.dataset.act = act;
        b.textContent = label;
        bar.appendChild(b);
      });
      pre.appendChild(bar);
    });

    root.querySelectorAll("img").forEach((img) => {
      if (img.classList.contains("mdm-img-missing") || !img.getAttribute("src")) return;
      if (img.closest(".mdm-img-wrap") || img.closest(".mdm-mermaid") || img.closest(".lb-host")) return;
      const parent = img.parentNode;
      if (!parent) return;
      const wrap = document.createElement("div");
      wrap.className = "mdm-img-wrap";
      parent.insertBefore(wrap, img);
      wrap.appendChild(img);
      const bar = document.createElement("div");
      bar.className = "mdm-img-toolbar";
      [["放大", "zoom"], ["下载", "dl"]].forEach(([label, act]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ghost-btn mdm-img-btn";
        b.dataset.act = act;
        b.textContent = label;
        bar.appendChild(b);
      });
      wrap.appendChild(bar);
    });

    root.querySelectorAll("table").forEach((table) => {
      if (table.closest(".mdm-table-wrap")) return;
      const wrap = document.createElement("div");
      wrap.className = "mdm-table-wrap";
      table.parentNode.insertBefore(wrap, table);
      wrap.appendChild(table);
      const bar = document.createElement("div");
      bar.className = "mdm-table-toolbar";
      [["放大", "zoom"], ["CSV", "csv"], ["HTML", "html"]].forEach(([label, act]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ghost-btn mdm-table-btn";
        b.dataset.act = act;
        b.textContent = label;
        bar.appendChild(b);
      });
      wrap.appendChild(bar);
    });
  }

  /** 图表容器 → Mermaid 源码：切主题时按源码重画 */
  const chartSource = new WeakMap();
  let chartStage = null;
  let chartSeq = 0;
  let chartQueue = Promise.resolve();

  /** 离屏量尺寸：不传容器的话 Mermaid 会把临时图挂到页尾，页面跟着跳 */
  function ensureChartStage(width) {
    if (!chartStage) {
      chartStage = document.createElement("div");
      chartStage.setAttribute("aria-hidden", "true");
      chartStage.style.cssText = "position:absolute;left:-10000px;top:0;overflow:hidden;opacity:0;pointer-events:none;";
      document.body.appendChild(chartStage);
    }
    chartStage.style.width = `${width > 40 ? width : 960}px`;
    return chartStage;
  }

  /** 当前文档的本地文件读取：由 createPreview 在每次渲染前接上 */
  let chartContextOf = () => null;

  /** 逐张排队：mermaid.initialize 是全局的，并发会串主题 */
  function drawChart({ source, kind, lang }, scheme, width) {
    const run = async () => {
      if (!F.usesMermaid(kind)) return F.renderChart(kind, source, scheme, width, lang, chartContextOf());
      const prep = F.prepareMermaid(F.mermaidSource(kind, source));
      const stage = ensureChartStage(width);
      window.mermaid.initialize(F.mermaidConfig(scheme));
      try {
        const { svg } = await window.mermaid.render(`mrm${(chartSeq += 1)}x${Date.now().toString(36)}`, prep.src, stage);
        if (!svg || /Syntax error in text/i.test(svg)) throw new Error("图表语法有误");
        return prep.restore(svg);
      } finally {
        stage.textContent = "";
      }
    };
    const job = chartQueue.then(run);
    chartQueue = job.catch(() => {});
    return job;
  }

  async function renderMermaid(root, toast, isStale) {
    const blocks = F.chartBlocks(root);
    if (!blocks.length) return;
    const hasMermaid = !blocks.some((b) => F.usesMermaid(b.kind)) || ((await ensureMermaid()) && window.mermaid);
    if (!hasMermaid) toast?.("Mermaid 未加载，图表保留为源码");
    for (const block of blocks) {
      const { pre, source, kind } = block;
      if (!hasMermaid && F.usesMermaid(kind)) continue;
      const scheme = F.pageScheme();
      try {
        const svg = await drawChart(block, scheme, root.clientWidth);
        if (isStale()) return;
        const div = document.createElement("div");
        div.className = "mdm-mermaid";
        div.dataset.scheme = scheme;
        div.dataset.chart = kind;
        div.innerHTML = svg;
        chartSource.set(div, { source, kind, lang: block.lang });
        pre.replaceWith(div);
      } catch (err) {
        if (isStale()) return;
        pre.classList.remove("mdm-mermaid-pre");
        pre.classList.add("mdm-mermaid-error");
        const tip = document.createElement("p");
        tip.className = "hint tight mdm-mermaid-err-tip";
        tip.textContent = `图表没画出来：${F.chartErrorHint(kind, err, source)}`;
        pre.before(tip);
        console.warn("[mdread] mermaid", err);
      }
    }
    // 渲染途中切了主题：先画好的几张补一次
    await recolorCharts(root);
  }

  /** 切主题后按新明暗重画已有图表 */
  async function recolorCharts(root) {
    for (const div of root.querySelectorAll(".mdm-mermaid")) {
      const scheme = F.pageScheme();
      const source = chartSource.get(div);
      if (!source || div.dataset.scheme === scheme) continue;
      try {
        const svg = await drawChart(source, scheme, root.clientWidth);
        const old = div.querySelector("svg");
        if (!div.isConnected || !old || F.pageScheme() !== scheme) continue;
        const box = document.createElement("div");
        box.innerHTML = svg;
        old.replaceWith(box.firstElementChild);
        div.dataset.scheme = scheme;
      } catch (err) {
        console.warn("[mdread] mermaid", err);
      }
    }
  }

  function ensureHtml2Canvas() {
    if (typeof window.html2canvas === "function") return Promise.resolve(true);
    return loadScript(`${VENDOR_BASE}html2canvas.min.js`)
      .then(() => typeof window.html2canvas === "function")
      .catch(() => false);
  }

  function suspendCaptureIgnore(fromEl) {
    const stripped = [];
    let n = fromEl;
    while (n && n.nodeType === 1) {
      if (n.hasAttribute("data-html2canvas-ignore")) {
        stripped.push(n);
        n.removeAttribute("data-html2canvas-ignore");
      }
      n = n.parentElement;
    }
    return () => {
      stripped.forEach((el) => {
        try {
          el.setAttribute("data-html2canvas-ignore", "true");
        } catch (_) {}
      });
    };
  }

  /** 截图底色：取元素自身底色，半透明时叠到主题底上，保证不透明 */
  function resolveCaptureBg(fromEl, mime) {
    const raw = getComputedStyle(fromEl).backgroundColor || "";
    return MP.captureBackgroundColor(MP.normalizeCssColorForCapture(raw), mime, F.pageBg());
  }

  /**
   * 边框用 longhand（border 简写常为空）；背景只用已解析的 background-color。
   * 表格/代码 HTML 依赖此内联，html2canvas 吃不到 var(--line)/color-mix。
   */
  function inlineComputedStylesForCapture(srcRoot, dstRoot) {
    if (!srcRoot || !dstRoot) return;
    const props = [
      "color",
      "background-color",
      "font-family",
      "font-size",
      "font-weight",
      "font-style",
      "line-height",
      "letter-spacing",
      "text-align",
      "vertical-align",
      "white-space",
      "opacity",
      "fill",
      "stroke",
      "stroke-width",
      "border-collapse",
      "border-spacing",
      "border-radius",
      "box-sizing",
    ];
    const sides = ["top", "right", "bottom", "left"];
    const srcNodes = [srcRoot, ...srcRoot.querySelectorAll("*")];
    const dstNodes = [dstRoot, ...dstRoot.querySelectorAll("*")];
    const n = Math.min(srcNodes.length, dstNodes.length);
    for (let i = 0; i < n; i++) {
      const s = srcNodes[i];
      const d = dstNodes[i];
      if (!s || !d || s.tagName !== d.tagName) continue;
      try {
        const cs = getComputedStyle(s);
        const norm = MP.normalizeCssColorForCapture;
        for (const p of props) {
          let v = cs.getPropertyValue(p);
          if (p === "color" || p === "background-color" || p === "fill" || p === "stroke") v = norm(v);
          if (v) d.style.setProperty(p, v);
        }
        for (const side of sides) {
          const pad = cs.getPropertyValue(`padding-${side}`);
          if (pad) d.style.setProperty(`padding-${side}`, pad);
          const bw = cs.getPropertyValue(`border-${side}-width`);
          const bs = cs.getPropertyValue(`border-${side}-style`);
          const bc = norm(cs.getPropertyValue(`border-${side}-color`));
          if (bw && bs && bs !== "none" && parseFloat(bw) > 0) {
            d.style.setProperty(`border-${side}-width`, bw);
            d.style.setProperty(`border-${side}-style`, bs);
            if (bc) d.style.setProperty(`border-${side}-color`, bc);
          }
        }
      } catch (_) {}
    }
  }

  /** 表格 / 代码是网页内容，没有「原格式」，才截成图片；图表与图片走原格式，不经过这里 */
  async function rasterizeDomAsImage(el, mime, scale = 2, bgFrom) {
    const ok = await ensureHtml2Canvas();
    if (!ok) throw new Error("截图库加载失败");
    if (!el) throw new Error("无可截取内容");
    const bg = resolveCaptureBg(bgFrom || el, mime);
    const cs = getComputedStyle(el);
    const clone = el.cloneNode(true);
    clone.style.cssText =
      "position:static;transform:none;left:auto;top:auto;margin:0;max-width:none;display:block;";
    inlineComputedStylesForCapture(el, clone);
    const holder = document.createElement("div");
    holder.style.cssText =
      `position:fixed;left:-100000px;top:0;pointer-events:none;padding:16px;background:${bg};` +
      `color:${cs.color};font-family:${cs.fontFamily};font-size:${cs.fontSize};`;
    holder.appendChild(clone);
    // lightbox 打开时 body inert：html2canvas 挂 body 会永久挂起
    const mount = nonInertMountHost();
    mount.appendChild(holder);
    const restoreIgnore = suspendCaptureIgnore(holder);
    try {
      // 必须非 FO：foreignObject 路径会丢边框背景却不报错
      const canvas = await withExportTimeout(
        window.html2canvas(holder, {
          backgroundColor: bg,
          scale,
          logging: false,
          useCORS: true,
          foreignObjectRendering: false,
          ignoreElements: (node) => {
            if (!node || node === holder) return false;
            if (holder.contains(node)) return false;
            // 样式表必须留下，否则克隆页里折行、公式排版全丢
            if (/^(HEAD|STYLE|LINK)$/i.test(node.tagName)) return false;
            if (typeof node.contains === "function" && node.contains(holder)) return false;
            return true;
          },
        }),
        20000,
        "截图超时，请重试"
      );
      if (!canvas || canvas.width < 2 || canvas.height < 2 || MP.canvasLooksEmpty(canvas)) {
        throw new Error("截图像素为空");
      }
      return await canvasToBlobOrThrow(canvas, mime, mime === "image/png" ? undefined : 0.92);
    } finally {
      restoreIgnore();
      holder.remove();
    }
  }

  function isSvgTextTarget(stage, el) {
    let n = el;
    while (n && n !== stage) {
      if (n.nodeType === 1) {
        const tag = String(n.tagName || "").toLowerCase();
        const insideFo = Boolean(
          typeof n.closest === "function" && n.closest("foreignObject, foreignobject")
        );
        if (
          tag === "text" ||
          tag === "tspan" ||
          tag === "textpath" ||
          tag === "foreignobject" ||
          insideFo
        ) {
          return true;
        }
      }
      n = n.parentNode;
    }
    return false;
  }

  function createLightbox(toast) {
    let dlg = document.getElementById("mdread-lightbox");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "mdread-lightbox";
      dlg.className = "mdread-lightbox";
      dlg.innerHTML =
        `<div class="lb-inner">` +
        `<div class="lb-head"><p class="hint tight" id="mdread-lb-cap"></p>` +
        `<button type="button" class="ghost-btn" id="mdread-lb-close">关闭</button></div>` +
        `<div class="lb-stage" id="mdread-lb-stage">` +
        `<div id="mdread-lb-host" class="lb-host"></div></div>` +
        `<div class="lb-toolbar">` +
        `<button type="button" class="ghost-btn" id="mdread-lb-out" aria-label="缩小">－</button>` +
        `<span class="mono" id="mdread-lb-pct">100%</span>` +
        `<button type="button" class="ghost-btn" id="mdread-lb-in" aria-label="放大">＋</button>` +
        `<button type="button" class="ghost-btn" id="mdread-lb-reset">还原</button>` +
        `<details class="lb-dl" id="mdread-lb-dl">` +
        `<summary class="ghost-btn" id="mdread-lb-dl-sum">下载</summary>` +
        `<div class="lb-dl-menu" role="menu">` +
        `<button type="button" data-fmt="src" id="mdread-lb-dl-src">源文件</button>` +
        `<button type="button" data-fmt="png">PNG 图片</button>` +
        `<button type="button" data-fmt="jpeg">JPEG 图片</button>` +
        `<button type="button" data-fmt="webp">WebP 图片</button>` +
        `</div></details>` +
        `</div><p class="lb-toast" id="mdread-lb-toast" role="status" hidden></p></div>`;
      document.body.appendChild(dlg);
    }
    const stage = dlg.querySelector("#mdread-lb-stage");
    const host = dlg.querySelector("#mdread-lb-host");
    const cap = dlg.querySelector("#mdread-lb-cap");
    const pct = dlg.querySelector("#mdread-lb-pct");
    const dlWrap = dlg.querySelector("#mdread-lb-dl");
    const dlSum = dlg.querySelector("#mdread-lb-dl-sum");
    const dlSrcBtn = dlg.querySelector("#mdread-lb-dl-src");
    const tipEl = dlg.querySelector("#mdread-lb-toast");
    const view = { scale: 1, min: 0.2, x: 0, y: 0, dragging: false, lastX: 0, lastY: 0 };
    /** @type {"svg"|"code"|"table"|"img"} */
    let mode = "svg";
    let payload = null;
    let exporting = false;
    let tipTimer = 0;

    /** 弹层在浏览器顶层，页面上的提示会被盖住：打开时提示画在弹层里 */
    function say(msg) {
      if (!dlg.open) return toast?.(msg);
      window.clearTimeout(tipTimer);
      tipEl.textContent = msg;
      tipEl.hidden = false;
      tipTimer = window.setTimeout(() => {
        tipEl.hidden = true;
      }, 3200);
    }

    /** 图表、图片只有一种格式，点「下载」直接落文件；表格 / 代码才展开菜单 */
    const isDirect = () => mode === "svg" || mode === "img";

    const syncStageCursor = (overText) => {
      if (!stage) return;
      stage.classList.toggle("is-svg-mode", mode === "svg");
      stage.classList.toggle("is-code-mode", mode === "code");
      stage.classList.toggle("is-table-mode", mode === "table");
      stage.classList.toggle("is-img-mode", mode === "img");
      stage.classList.toggle("is-dragging", Boolean(view.dragging));
      stage.classList.toggle("is-over-text", mode === "svg" && Boolean(overText));
    };

    const sync = () => {
      if (mode === "code") {
        host.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
      } else {
        host.style.transform = `translate(calc(-50% + ${view.x}px), calc(-50% + ${view.y}px)) scale(${view.scale})`;
      }
      if (pct) pct.textContent = `${Math.round(view.scale * 100)}%`;
    };

    const clampScale = (next) => Math.min(8, Math.max(view.min, next));

    const zoomAt = (clientX, clientY, nextScale) => {
      const rect = stage.getBoundingClientRect();
      const ratio = nextScale / (view.scale || 1);
      if (mode === "code") {
        const cx = clientX - rect.left;
        const cy = clientY - rect.top;
        view.x = cx - (cx - view.x) * ratio;
        view.y = cy - (cy - view.y) * ratio;
      } else {
        const cx = clientX - rect.left - rect.width / 2;
        const cy = clientY - rect.top - rect.height / 2;
        view.x = cx - (cx - view.x) * ratio;
        view.y = cy - (cy - view.y) * ratio;
      }
      view.scale = nextScale;
      sync();
    };

    /** 整张可见为准：大图缩到舞台内，小图表 / 小表格放大到看得清；位图不硬拉大 */
    const fit = () => {
      view.x = 0;
      view.y = 0;
      view.dragging = false;
      if (mode === "code") {
        view.scale = 1;
        stage.scrollTop = 0;
        stage.scrollLeft = 0;
      } else {
        const max = mode === "table" ? 1.6 : mode === "svg" || payload?.vector ? 2.5 : 1;
        view.scale = F.fitScale(stage.clientWidth, stage.clientHeight, host.offsetWidth, host.offsetHeight, max);
      }
      view.min = Math.min(0.2, view.scale);
      sync();
      syncStageCursor(false);
    };

    function reset() {
      view.dragging = false;
      host.innerHTML = "";
      payload = null;
      if (dlWrap) dlWrap.open = false;
      tipEl.hidden = true;
      syncStageCursor(false);
    }
    const close = () => {
      if (dlg.open) dlg.close();
      reset();
    };
    // Esc 关闭只有这个事件；它是异步的，期间若已打开下一张，不能把新内容清掉
    dlg.addEventListener("close", () => {
      if (!dlg.open) reset();
    });

    function syncDlMenu(ext) {
      dlSum.textContent = isDirect() ? `下载 ${(ext || "原图").toUpperCase()}` : "下载";
      if (dlSrcBtn) dlSrcBtn.textContent = mode === "table" ? "CSV" : "源码文件";
    }

    dlg.querySelector("#mdread-lb-close")?.addEventListener("click", close);
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) close();
    });
    dlg.querySelector("#mdread-lb-in")?.addEventListener("click", () => {
      const rect = stage.getBoundingClientRect();
      zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, clampScale(view.scale * 1.2));
    });
    dlg.querySelector("#mdread-lb-out")?.addEventListener("click", () => {
      const rect = stage.getBoundingClientRect();
      zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, clampScale(view.scale / 1.2));
    });
    dlg.querySelector("#mdread-lb-reset")?.addEventListener("click", fit);
    stage?.addEventListener(
      "wheel",
      (e) => {
        if (!dlg.open) return;
        e.preventDefault();
        zoomAt(e.clientX, e.clientY, clampScale(view.scale * Math.exp(-e.deltaY * 0.0015)));
      },
      { passive: false }
    );

    // 与 MDM 一致：空白/图形拖动画布；文字/单元格留给划词（表格/代码需 Shift 才拖）
    stage?.addEventListener("pointerdown", (e) => {
      if (!dlg.open || e.button !== 0) return;
      if (mode === "svg" && isSvgTextTarget(stage, e.target)) {
        view.dragging = false;
        syncStageCursor(true);
        return;
      }
      if (
        (mode === "code" && e.target.closest?.("code, pre")) ||
        (mode === "table" && e.target.closest?.("table, th, td"))
      ) {
        if (!e.shiftKey) {
          view.dragging = false;
          return;
        }
      }
      view.dragging = true;
      view.lastX = e.clientX;
      view.lastY = e.clientY;
      syncStageCursor(false);
      stage.setPointerCapture?.(e.pointerId);
      if (mode === "svg") e.preventDefault();
    });
    stage?.addEventListener("pointermove", (e) => {
      if (view.dragging) {
        view.x += e.clientX - view.lastX;
        view.y += e.clientY - view.lastY;
        view.lastX = e.clientX;
        view.lastY = e.clientY;
        sync();
        return;
      }
      if (mode === "svg" && dlg.open) {
        syncStageCursor(isSvgTextTarget(stage, e.target));
      }
    });
    const endDrag = () => {
      view.dragging = false;
      syncStageCursor(false);
    };
    stage?.addEventListener("pointerup", endDrag);
    stage?.addEventListener("pointercancel", endDrag);
    stage?.addEventListener("dblclick", (e) => {
      if (mode === "svg" && isSvgTextTarget(stage, e.target)) return;
      if (mode === "code" || mode === "table") return;
      e.preventDefault();
      if (view.x || view.y || view.scale > 1.05) fit();
      else zoomAt(e.clientX, e.clientY, clampScale(Math.max(view.scale * 1.8, 1.5)));
    });

    async function exportFmt(fmt) {
      if (!payload || exporting) return;
      const data = payload;
      exporting = true;
      const label = dlSum.textContent;
      try {
        if (mode === "svg") {
          // 预览是 SVG 就下 SVG：与放大图同一份标记，自带主题底
          downloadBlob(new Blob([data.svg], { type: "image/svg+xml;charset=utf-8" }), data.name);
          say(`已下载 ${data.name}`);
        } else if (mode === "img") {
          say(`已下载 ${await downloadImage(data)}`);
        } else if (fmt === "src") {
          const name = mode === "table" ? "table.csv" : data.name;
          const text = mode === "table" ? "\ufeff" + data.csv : data.text;
          downloadBlob(new Blob([text], { type: `${mode === "table" ? "text/csv" : "text/plain"};charset=utf-8` }), name);
          say(`已下载 ${name}`);
        } else {
          const outName = `${mode}.${fmt === "jpeg" ? "jpg" : fmt}`;
          dlSum.textContent = "导出中…";
          say("正在导出图片…");
          const blob = await rasterizeDomAsImage(host, `image/${fmt}`, 2, dlg);
          downloadBlob(blob, outName);
          say(`已下载 ${outName}`);
        }
        if (dlWrap) dlWrap.open = false;
      } catch (err) {
        say(`下载失败：${err?.message || err}`);
      } finally {
        exporting = false;
        if (dlSum.textContent === "导出中…") dlSum.textContent = label;
      }
    }

    dlSum?.addEventListener("click", (e) => {
      if (!isDirect()) return;
      e.preventDefault();
      void exportFmt("src");
    });
    dlWrap?.querySelector(".lb-dl-menu")?.addEventListener("click", (e) => {
      const b = e.target.closest?.("button[data-fmt]");
      if (!b) return;
      e.preventDefault();
      void exportFmt(b.getAttribute("data-fmt") || "png");
    });

    function open(kind, data, caption) {
      mode = kind;
      payload = data;
      view.dragging = false;
      host.innerHTML = "";
      host.className = `lb-host is-${kind}`;
      if (kind === "svg") {
        data.svg = F.svgForExport(data.figure.querySelector("svg"));
        host.innerHTML = MP.stripXmlDeclaration(data.svg);
      } else if (kind === "code") {
        const pre = document.createElement("pre");
        const code = document.createElement("code");
        if (data.html) code.innerHTML = data.html;
        else code.textContent = data.text || "";
        const cls = String(data.className || "");
        code.className = /\bhljs\b/.test(cls) ? cls : `hljs ${cls}`.trim();
        pre.appendChild(code);
        host.appendChild(pre);
      } else if (kind === "table") {
        host.appendChild(data.node);
      } else if (kind === "img") {
        const img = document.createElement("img");
        img.alt = data.alt || "";
        img.draggable = false;
        img.addEventListener("load", () => {
          img.style.background = F.plateForImage(img);
          if (payload === data) fit();
        });
        img.src = data.src;
        host.appendChild(img);
        // 按钮上写明会下到什么格式
        data.file = F.fetchImageBlob(data.src);
        data.file
          .then(async (blob) => {
            data.ext = await F.imageExtOfBlob(blob);
            data.vector = data.ext === "svg";
            if (payload !== data) return;
            syncDlMenu(data.ext);
            if (data.vector) fit();
          })
          .catch(() => {});
      }
      if (cap) cap.textContent = caption || "";
      syncDlMenu(kind === "svg" ? "svg" : "");
      syncStageCursor(false);
      if (dlWrap) dlWrap.open = false;
      if (!dlg.open) dlg.showModal();
      fit();
    }

    /** 弹层开着时换了主题：图表按新主题重取，图片重配底色 */
    function refresh() {
      if (!dlg.open || !payload) return;
      if (mode === "svg" && payload.figure.isConnected) {
        payload.svg = F.svgForExport(payload.figure.querySelector("svg"));
        host.innerHTML = MP.stripXmlDeclaration(payload.svg);
      } else if (mode === "img") {
        const img = host.querySelector("img");
        img.style.background = F.plateForImage(img);
      }
    }

    return { open, close, refresh };
  }

  /** 下载图片原文件：原字节 + 真实扩展名；外站不许读取时改为新标签打开 */
  async function downloadImage({ src, name, file }) {
    try {
      const blob = await (file || F.fetchImageBlob(src));
      const out = F.imageFileName(name, await F.imageExtOfBlob(blob));
      downloadBlob(blob, out);
      return out;
    } catch (err) {
      if (err?.code !== "CORS") throw err;
      window.open(src, "_blank", "noopener");
      throw new Error("外站图片不允许网页直接保存，已在新标签打开，请右键另存");
    }
  }

  /** 图片来源与文件名；缺失或空地址返回 null */
  function imageInfo(img) {
    const src = img?.currentSrc || img?.src || "";
    if (!src || src === window.location.href || img.classList.contains("mdm-img-missing")) return null;
    const path = img.getAttribute("data-mdread-asset") || (/^https?:/i.test(src) ? new URL(src).pathname : "");
    const name = MP.baseOfPath(MP.decodeRef(path)) || img.getAttribute("alt") || "image";
    return { src, name, alt: img.getAttribute("alt") || "" };
  }

  function openImgLightbox(lb, img, toast) {
    const info = imageInfo(img);
    if (!info) return toast?.("图片无法放大预览");
    lb.open("img", info, "图片 · 滚轮缩放 · 拖动平移 · 下载为原文件");
  }

  function bindPreviewClicks(root, lb, toast, hooks) {
    const onTaskToggle = typeof hooks?.onTaskToggle === "function" ? hooks.onTaskToggle : null;
    root.addEventListener("click", (e) => {
      const cb = e.target.closest?.("input.mdm-task-cb");
      if (cb && root.contains(cb)) {
        e.stopPropagation();
        const n = [...root.querySelectorAll("input.mdm-task-cb")].indexOf(cb);
        // click 派发时浏览器已经翻转过 checked：直接用新值，别再取反，也别 preventDefault（会被还原）
        const want = cb.checked;
        const paint = (on) => {
          cb.checked = on;
          cb.setAttribute("aria-checked", on ? "true" : "false");
          cb.closest("li.mdm-task")?.classList.toggle("is-checked", on);
        };
        paint(want);
        if (n < 0 || !onTaskToggle) return;
        void Promise.resolve(onTaskToggle(n, want)).then((ok) => {
          if (ok === false) paint(!want);
        });
        return;
      }
      const imgBtn = e.target.closest?.(".mdm-img-btn");
      if (imgBtn && root.contains(imgBtn)) {
        e.preventDefault();
        const img = imgBtn.closest(".mdm-img-wrap")?.querySelector("img");
        if (imgBtn.dataset.act === "zoom") return openImgLightbox(lb, img, toast);
        const info = imageInfo(img);
        if (!info) return toast?.("图片无法下载");
        downloadImage(info).then(
          (name) => toast?.(`已下载 ${name}`),
          (err) => toast?.(err?.message || String(err))
        );
        return;
      }
      const chartBtn = e.target.closest?.(".mdm-mermaid-zoom, .mdm-mermaid-dl");
      if (chartBtn && root.contains(chartBtn)) {
        e.preventDefault();
        const figure = chartBtn.closest(".mdm-mermaid");
        const svg = figure?.querySelector("svg");
        if (!svg) return toast?.("图表尚未渲染");
        const name = figure.classList.contains("mdm-svg-figure") ? "image.svg" : F.chartFileName(figure.dataset.chart);
        if (chartBtn.classList.contains("mdm-mermaid-zoom")) {
          lb.open("svg", { figure, name }, "图表 · 滚轮缩放 · 空白处拖动 · 可划词 · 下载为 SVG");
          return;
        }
        downloadBlob(new Blob([F.svgForExport(svg)], { type: "image/svg+xml;charset=utf-8" }), name);
        toast?.(`已下载 ${name}`);
        return;
      }
      const codeBtn = e.target.closest?.(".mdm-code-btn");
      if (codeBtn && root.contains(codeBtn)) {
        e.preventDefault();
        const pre = codeBtn.closest("pre");
        const code = pre?.querySelector("code");
        const text = (code || pre)?.innerText || "";
        const name = `code.${F.codeExt(code?.className)}`;
        const act = codeBtn.dataset.act;
        if (act === "copy") {
          navigator.clipboard?.writeText(text).then(
            () => toast?.("已复制代码"),
            () => toast?.("复制失败")
          );
          return;
        }
        if (act === "dl") {
          downloadBlob(new Blob([text], { type: "text/plain;charset=utf-8" }), name);
          toast?.(`已下载 ${name}`);
          return;
        }
        if (act === "zoom") {
          lb.open(
            "code",
            { text, html: code?.innerHTML || "", className: code?.className || "", name },
            "代码 · 滚轮缩放 · 拖动平移（文字上 Shift+拖）· 可下载源码/图片"
          );
        }
        return;
      }
      const tableBtn = e.target.closest?.(".mdm-table-btn");
      if (tableBtn && root.contains(tableBtn)) {
        e.preventDefault();
        const wrap = tableBtn.closest(".mdm-table-wrap");
        const table = wrap?.querySelector("table");
        if (!table) return;
        const act = tableBtn.dataset.act;
        if (act === "csv") {
          downloadBlob(new Blob(["\ufeff" + F.tableCsv(table)], { type: "text/csv;charset=utf-8" }), "table.csv");
          toast?.("已下载 table.csv");
          return;
        }
        if (act === "html") {
          F.tableHtml(table, `${VENDOR_BASE}katex/`).then(
            (html) => {
              downloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), "table.html");
              toast?.("已下载 table.html");
            },
            (err) => toast?.(`下载失败：${err?.message || err}`)
          );
          return;
        }
        if (act === "zoom") {
          lb.open(
            "table",
            { node: F.plainTable(table), csv: F.tableCsv(table) },
            "表格 · 滚轮缩放 · 空白处拖动（单元格上 Shift+拖）· 可下载 CSV/图片"
          );
        }
        return;
      }
      const link = e.target.closest?.("a[href]");
      if (link?.dataset.mdRef && !link.dataset.mdreadAsset) {
        // 没换成 blob 的相对链接：放行会把阅读页顶成站点的 404
        e.preventDefault();
        hooks.onOpenRef?.(link.dataset.mdRef);
        return;
      }
      const href = link?.getAttribute("href") || "";
      const target = href.startsWith("#") && F.findHeading(root, href.slice(1));
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    root.addEventListener("dblclick", (e) => {
      const img = e.target.closest?.("img");
      if (!img || !root.contains(img)) return;
      if (img.closest?.(".mdm-mermaid") || img.closest?.(".lb-host")) return;
      e.preventDefault();
      openImgLightbox(lb, img, toast);
    });
  }

  const isDocRef = (ref) => /\.(md|markdown)$/i.test(String(ref || "").replace(/[?#].*$/, ""));

  /**
   * 把相对路径媒体换成 blob URL。
   * @param {HTMLElement} root
   * @param {(ref: string) => Promise<{ path: string, blob: Blob }|null>} resolveAsset
   * @param {Map<string, string>} urlCache 库内路径 → blob URL；随下次渲染统一回收，途中不淘汰（放大/下载还要用）
   * @returns {Promise<string[]>} 找不到的图片引用
   */
  async function resolvePreviewAssets(root, resolveAsset, urlCache) {
    const missing = new Set();
    await Promise.all(
      [...root.querySelectorAll("[data-md-ref]")].map(async (el) => {
        const ref = el.getAttribute("data-md-ref");
        const isLink = el.tagName === "A";
        if (isLink && isDocRef(ref)) return; // 点了再在本页打开
        const hit = resolveAsset ? await resolveAsset(ref).catch(() => null) : null;
        if (hit) {
          if (!urlCache.has(hit.path)) urlCache.set(hit.path, URL.createObjectURL(hit.blob));
          el.setAttribute(isLink ? "href" : "src", urlCache.get(hit.path));
          el.setAttribute("data-mdread-asset", hit.path);
          el.classList.remove("mdm-img-missing");
          if (isLink) {
            el.setAttribute("download", MP.baseOfPath(hit.path));
            el.setAttribute("target", "_blank");
            el.setAttribute("rel", "noopener noreferrer");
          }
          return;
        }
        if (isLink) return;
        missing.add(MP.decodeRef(ref));
        if (el.tagName !== "IMG") return;
        el.classList.add("mdm-img-missing");
        if (!el.alt) el.alt = `图片缺失：${MP.decodeRef(ref)}`;
      })
    );
    return [...missing];
  }

  function revokeAssetUrls(urlCache) {
    for (const url of urlCache.values()) URL.revokeObjectURL(url);
    urlCache.clear();
  }

  /**
   * @param {{
   *   preview: HTMLElement,
   *   outline?: HTMLElement|null,
   *   toast?: (s:string)=>void,
   *   resolveAsset?: (ref: string) => Promise<{ path: string, blob: Blob }|null>,
   *   onMissing?: (refs: string[]) => void,
   *   onTaskToggle?: (index:number, wantChecked:boolean) => boolean|Promise<boolean|void>,
   *   onOpenRef?: (ref: string) => void
   * }} opts
   */
  function createPreview(opts) {
    const preview = opts.preview;
    const outline = opts.outline || null;
    const toast = opts.toast || (() => {});
    let assetUrlCache = new Map();
    let md = null;
    let renderSeq = 0;
    const lb = createLightbox(toast);
    bindPreviewClicks(preview, lb, toast, { onTaskToggle: opts.onTaskToggle, onOpenRef: opts.onOpenRef });

    chartContextOf = () => opts.chartContext?.() || null;

    outline?.addEventListener("click", (e) => {
      const btn = e.target.closest?.("[data-id]");
      if (!btn) return;
      const target = preview.querySelector(`#${CSS.escape(btn.dataset.id)}`);
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    /** 重新解析相对图片（换了图片文件夹后用，不必整篇重渲） */
    async function loadAssets() {
      const seq = renderSeq;
      const missing = await resolvePreviewAssets(preview, opts.resolveAsset, assetUrlCache);
      if (seq !== renderSeq) return; // 期间已换了文档：别把上一篇的缺图提示挂上来
      decorateTools(preview);
      opts.onMissing?.(missing);
    }

    return {
      async ready() {
        await ensureVendors();
        md = createMd();
      },
      async render(text) {
        const seq = (renderSeq += 1);
        const isStale = () => seq !== renderSeq;
        await ensureVendors();
        if (isStale()) return;
        if (!md) md = createMd();
        // 每次换新表：上一篇还没读完的图若落进来，同名路径会串图
        revokeAssetUrls(assetUrlCache);
        assetUrlCache = new Map();
        preview.replaceChildren(F.parkRelativeAssets(renderMarkdown(md, text), MP.isRelativeRef));
        applyTaskLists(preview);
        applyHeadingAnchors(preview);
        openLinksOutside(preview);
        F.noteUnsupportedCharts(preview);
        buildOutline(preview, outline);
        decorateTools(preview);
        await loadAssets();
        if (isStale()) return;
        await renderMermaid(preview, toast, isStale);
        if (!isStale()) decorateTools(preview);
      },
      loadAssets,
      /** 文件夹刚接上：本地 !include 和图片这时才读得到，按原文重画 */
      async redrawCharts() {
        const seq = renderSeq;
        for (const tip of preview.querySelectorAll(".mdm-mermaid-err-tip")) tip.remove();
        for (const pre of preview.querySelectorAll("pre.mdm-mermaid-error")) {
          pre.classList.remove("mdm-mermaid-error");
          pre.classList.add("mdm-mermaid-pre");
        }
        for (const div of [...preview.querySelectorAll(".mdm-mermaid")]) {
          const saved = chartSource.get(div);
          if (!saved) continue;
          const pre = document.createElement("pre");
          pre.className = "mdm-mermaid-pre";
          const code = document.createElement("code");
          code.className = `language-${saved.lang || saved.kind}`;
          code.textContent = saved.source;
          pre.appendChild(code);
          div.replaceWith(pre);
        }
        if (seq !== renderSeq) return;
        await renderMermaid(preview, toast, () => seq !== renderSeq);
        decorateTools(preview);
      },
      /** 主题变了：图表按新明暗重画，开着的放大层一起换 */
      async refreshTheme() {
        lb.refresh();
        await recolorCharts(preview);
        lb.refresh();
      },
      clear() {
        renderSeq += 1;
        revokeAssetUrls(assetUrlCache);
        preview.innerHTML = "";
        if (outline) outline.innerHTML = "";
        lb.close();
      },
    };
  }

  window.DevToolsMdReadPreview = { createPreview, ensureVendors, escapeHtml, slugify, resolvePreviewAssets, isDocRef };
})();

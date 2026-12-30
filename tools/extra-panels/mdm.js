(() => {
  "use strict";

  const K = window.DevToolsExtraKit;
  if (!K) return;
  const { $, $$, setError, toast, bindPanel, escapeHtml } = K;
  const MP = window.DevToolsMdmPure || {};
  const F = window.DevToolsMdFigure || {};
  const QR = window.DevToolsDocQualityRouter || {};

  const IDB_NAME = "devtools-mdm";
  const IDB_VER = 3;
  const DIR_KEY = "mdm-dir-handle";
  const BASE_KEY = "devtools-mdm-base";
  const TOKEN_KEY = "devtools-mdm-token";
  const SPLIT_KEY = "devtools-mdm-split";
  const DEFAULT_BASE = "http://127.0.0.1:17888";
  const DEFAULT_TOKEN = "devtools-bridge";
  const INDEX_FILE = "mdindex.json";
  const KATEX_BASE = "./vendor/katex/";
  /** 侧栏固定标签：UI 顺序为「全部」→「默认」→ 其它用户标签 */
  const DEFAULT_TAG_ID = "default";
  const DEFAULT_TAG_NAME = "默认";

  const PANDOC_FORMATS = [
    ["pdf", "PDF（印刷级 · 可选纸张）"],
    ["docx", "Word (.docx)"],
    ["odt", "OpenDocument (.odt)"],
    ["epub", "EPUB (.epub)"],
    ["rtf", "RTF (.rtf)"],
    ["rst", "reStructuredText (.rst)"],
    ["latex", "LaTeX (.tex)"],
    ["pptx", "PowerPoint (.pptx)"],
    ["mediawiki", "MediaWiki (.wiki)"],
    ["org", "Org-mode (.org)"],
    ["opml", "OPML (.opml)"],
    ["html", "HTML（Pandoc · 铺满屏宽）"],
  ];
  const LOCAL_FORMATS = [
    ["md", "Markdown (.md)"],
    ["html-standalone", "HTML（浏览器单文件）"],
    ["png", "长图 PNG"],
  ];
  /** PDF 纸张：默认 A4；ultrawide 不压表宽，仅预览 */
  const PDF_PAPER_KEY = "mdm-pdf-paper";
  const PDF_PAPER_OPTIONS = [
    ["a4", "A4（默认 · 印刷）"],
    ["letter", "Letter"],
    ["a3", "A3"],
    ["a4-land", "A4 横向"],
    ["a3-land", "A3 横向"],
    ["ultrawide", "超宽预览（完整表宽 · 不适合打印）"],
  ];

  function uid() {
    return `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  }

  const slugify = (name, fallback = "doc") =>
    MP.slugify
      ? MP.slugify(name, fallback)
      : String(name || "")
          .trim()
          .replace(/[\\/:*?"<>|]+/g, " ")
          .replace(/\s+/g, "-")
          .replace(/^[.\-]+|[.\-]+$/g, "")
          .slice(0, 60) || fallback;

  function idbOpen() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, IDB_VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
        if (!db.objectStoreNames.contains("docs")) db.createObjectStore("docs");
        if (!db.objectStoreNames.contains("assets")) db.createObjectStore("assets");
        if (!db.objectStoreNames.contains("trash")) db.createObjectStore("trash");
        if (!db.objectStoreNames.contains("history")) db.createObjectStore("history");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGet(store, key) {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, "readonly");
      const req = tx.objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbSet(store, key, val) {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(quotaErr(tx.error));
      tx.onabort = () => reject(quotaErr(tx.error));
    });
  }

  function quotaErr(err) {
    if (err && (err.name === "QuotaExceededError" || err.code === 22)) {
      return new Error("浏览器存储空间不足（配额超限）：请清理或改用「文件夹」模式");
    }
    return err || new Error("存储写入失败");
  }

  async function idbDel(store, key) {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  const state = {
    mode: "", // dir | idb
    connected: false, // 已拿到权限并读出索引；仅记得文件夹、还没授权时为 false
    dirHandle: null,
    index: null,
    currentId: "",
    dirty: false,
    view: null,
    suppressEditorChange: false,
    search: "",
      sort: "order",
      groupBy: (() => {
        try {
          return localStorage.getItem("devtools-mdm-group") === "tag" ? "tag" : "none";
        } catch (_) {
          return "none";
        }
      })(),
    activeTag: "",
    viewMode: "edit",
    previewTimer: 0,
    previewStale: false,
    autoSaveTimer: 0,
    ftTimer: 0,
    searchHits: null,
    searchQuery: "",
    searchSel: 0,
    bodyCache: new Map(),
    persistedIdx: new Map(),
    mermaidCache: new Map(),
    warmCap: (() => {
      try {
        const n = Number(localStorage.getItem("devtools-mdm-warmcap"));
        return Number.isFinite(n) && n >= 0 ? n : 3000;
      } catch (_) {
        return 3000;
      }
    })(),
    syncing: false,
    selected: new Set(),
    dragFromHandle: false,
    conflictItem: null,
    lastDeleted: null,
    autosave: true,
    outlineCollapsed: false,
    watchTimer: 0,
    recentIds: (() => {
      try {
        const v = JSON.parse(localStorage.getItem("devtools-mdm-recent") || "[]");
        return Array.isArray(v) ? v : [];
      } catch (_) {
        return [];
      }
    })(),
    keys: { bold: "Mod-b", italic: "Mod-i", link: "Mod-k" },
    trashMode: false,
    trashEntries: [],
    historyMode: false,
    historyEntries: [],
    historyItem: null,
    lastSnap: new Map(),
    crlf: new Set(), // 换行是 CRLF 的文档 id：编辑器内部只用 LF，写回时要还原
    lastSnapText: new Map(),
    splitRatio: 0.5,
  };
  try {
    const r = Number(localStorage.getItem("devtools-mdm-split"));
    if (r >= 0.15 && r <= 0.85) state.splitRatio = r;
  } catch (_) {}
  try {
    const k = JSON.parse(localStorage.getItem("devtools-mdm-keys") || "null");
    if (k && typeof k === "object") state.keys = { ...state.keys, ...k };
  } catch (_) {}
  try {
    const s = localStorage.getItem("devtools-mdm-sort");
    if (s) state.sort = s;
  } catch (_) {}

  function emptyIndex() {
    return { version: 1, tags: [{ id: DEFAULT_TAG_ID, name: DEFAULT_TAG_NAME }], items: [] };
  }

  function isDefaultTag(t) {
    return Boolean(t) && (t.id === DEFAULT_TAG_ID || String(t.name || "") === DEFAULT_TAG_NAME);
  }

  /** 「默认」固定第二位（紧挨「全部」）；其它标签保持相对顺序跟在后面 */
  function sortTagsFixed(tags) {
    const list = Array.isArray(tags) ? [...tags] : [];
    const defs = list.filter(isDefaultTag);
    const rest = list.filter((t) => !isDefaultTag(t));
    const def = defs[0] || { id: DEFAULT_TAG_ID, name: DEFAULT_TAG_NAME };
    if (defs[0]) {
      def.id = DEFAULT_TAG_ID;
      def.name = DEFAULT_TAG_NAME;
    }
    return [def, ...rest];
  }

  function ensureDefaultTagInIndex(index) {
    if (!index || typeof index !== "object") return emptyIndex();
    const before = Array.isArray(index.tags) ? index.tags : [];
    // 旧库里「默认」可能是随机 id：合并进固定 DEFAULT_TAG_ID，并改写文档 tagIds
    const oldDefIds = before.filter(isDefaultTag).map((t) => t.id).filter((id) => id && id !== DEFAULT_TAG_ID);
    index.tags = sortTagsFixed(before);
    if (oldDefIds.length && Array.isArray(index.items)) {
      const oldSet = new Set(oldDefIds);
      for (const it of index.items) {
        if (!Array.isArray(it.tagIds) || !it.tagIds.length) continue;
        let touched = false;
        const next = [];
        for (const id of it.tagIds) {
          if (oldSet.has(id)) {
            if (!next.includes(DEFAULT_TAG_ID)) next.push(DEFAULT_TAG_ID);
            touched = true;
          } else if (!next.includes(id)) next.push(id);
        }
        if (touched) it.tagIds = next;
      }
    }
    return index;
  }

  function readIndexRaw() {
    try {
      const raw = localStorage.getItem("devtools-mdm-index-cache");
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return null;
  }

  /** 从没写过盘的空白稿不进索引，否则下次打开会多出一篇「文件不存在」 */
  function indexForSave() {
    return { ...state.index, items: (state.index?.items || []).filter((it) => !it.unsaved) };
  }

  function cacheIndex() {
    try {
      const json = JSON.stringify(state.index ? indexForSave() : emptyIndex());
      // 大索引不写 localStorage（约 5MB 上限），避免写失败/变慢；只靠 mdindex.json
      if (json.length > 900 * 1024) {
        try { localStorage.removeItem("devtools-mdm-index-cache"); } catch (_) {}
        return;
      }
      localStorage.setItem("devtools-mdm-index-cache", json);
    } catch (_) {}
  }

  bindPanel("mdm", () => {
    const els = {
      pickDir: $("#mdm-pick-dir"),
      useIdb: $("#mdm-use-idb"),
      newBtn: $("#mdm-new"),
      importBtn: $("#mdm-import"),
      importLabel: $("#mdm-import-label"),
      importDirBtn: $("#mdm-import-dir"),
      importDirInput: $("#mdm-import-dir-input"),
      exportLib: $("#mdm-export-lib"),
      importLib: $("#mdm-import-lib"),
      importLibInput: $("#mdm-import-lib-input"),
      save: $("#mdm-save"),
      exportToggle: $("#mdm-export-toggle"),
      copyBtn: $("#mdm-copy"),
      moreToggle: $("#mdm-more-toggle"),
      moreDropdown: $("#mdm-more-dropdown"),
      moreFormats: $("#mdm-more-formats"),
      exportDropdown: $("#mdm-export-dropdown"),
      toggleSide: $("#mdm-toggle-side"),
      toggleTop: $("#mdm-toggle-top"),
      dirLabel: $("#mdm-dir-label"),
      pathBanner: $("#mdm-path-banner"),
      pathBannerText: $("#mdm-path-banner-text"),
      pathPick: $("#mdm-path-pick"),
      pathPaste: $("#mdm-path-paste"),
      pathDismiss: $("#mdm-path-dismiss"),
      error: $("#mdm-error"),
      conflict: $("#mdm-conflict"),
      layout: $("#mdm-layout"),
      searchToggle: $("#mdm-search-toggle"),
      searchModal: $("#mdm-search-modal"),
      search: $("#mdm-search"),
      searchMeta: $("#mdm-search-meta"),
      searchResults: $("#mdm-search-results"),
      sortToggle: $("#mdm-sort-toggle"),
      sortMenu: $("#mdm-sort-menu"),
      groupToggle: $("#mdm-group-toggle"),
      groupMenu: $("#mdm-group-menu"),
      batchbar: $("#mdm-batchbar"),
      batchCount: $("#mdm-batch-count"),
      tags: $("#mdm-tags"),
      list: $("#mdm-list"),
      listWrap: $("#mdm-list-wrap"),
      modeEdit: $("#mdm-mode-edit"),
      modeSplit: $("#mdm-mode-split"),
      modePreview: $("#mdm-mode-preview"),
      max: $("#mdm-max"),
      title: $("#mdm-title"),
      del: $("#mdm-delete"),
      fileInput: $("#mdm-file-input"),
      insertToggle: $("#mdm-insert-toggle"),
      insertDropdown: $("#mdm-insert-dropdown"),
      toolsToggle: $("#mdm-tools-toggle"),
      toolsDropdown: $("#mdm-tools-dropdown"),
      autosave: $("#mdm-autosave"),
      outlineAside: $("#mdm-outline-aside"),
      outlineToggle: $("#mdm-outline-toggle"),
      imgCompress: $("#mdm-img-compress"),
      saveStatus: $("#mdm-save-status"),
      docStats: $("#mdm-doc-stats"),
      tagChips: $("#mdm-tag-chips"),
      tagInput: $("#mdm-tag-input"),
      tagList: $("#mdm-tag-list"),
      editorWrap: $("#mdm-editor-wrap"),
      editor: $("#mdm-editor"),
      minimap: $("#mdm-minimap"),
      splitter: $("#mdm-splitter"),
      preview: $("#mdm-preview"),
      empty: $("#mdm-empty"),
      outline: $("#mdm-outline-body"),
      backlinks: $("#mdm-backlinks"),
      modal: $("#mdm-modal"),
      modalBox: $("#mdm-modal-box"),
    };
    if (!els.pickDir) return;

    const setErr = (m) => setError(els.error, m);
    const panelActive = () => Boolean(document.getElementById("mdm")?.classList.contains("is-workspace-active"));

    function baseUrl() {
      return String(localStorage.getItem(BASE_KEY) || DEFAULT_BASE).replace(/\/$/, "");
    }
    function token() {
      return String(localStorage.getItem(TOKEN_KEY) || DEFAULT_TOKEN).trim();
    }

    // ---- markdown render ----
    /** 宽松 ATX 标题：允许 `#标题`（# 后无空格），兼容常见中文写法 */
    function headingLoose(state, startLine, endLine, silent) {
      let pos = state.bMarks[startLine] + state.tShift[startLine];
      let max = state.eMarks[startLine];
      if (state.sCount[startLine] - state.blkIndent >= 4) return false;
      if (state.src.charCodeAt(pos) !== 0x23 || pos >= max) return false;
      let level = 1;
      let ch = state.src.charCodeAt(++pos);
      while (ch === 0x23 && pos < max && level <= 6) {
        level++;
        ch = state.src.charCodeAt(++pos);
      }
      if (level > 6) return false;
      if (silent) return true;
      max = state.skipSpacesBack(max, pos);
      const tmp = state.skipCharsBack(max, 0x23, pos);
      if (tmp > pos && (state.src.charCodeAt(tmp - 1) === 0x20 || state.src.charCodeAt(tmp - 1) === 0x09)) {
        max = tmp;
      }
      state.line = startLine + 1;
      const tokenO = state.push("heading_open", `h${level}`, 1);
      tokenO.markup = "########".slice(0, level);
      tokenO.map = [startLine, state.line];
      const tokenI = state.push("inline", "", 0);
      tokenI.content = state.src.slice(pos, max).trim();
      tokenI.map = [startLine, state.line];
      tokenI.children = [];
      const tokenC = state.push("heading_close", `h${level}`, -1);
      tokenC.markup = "########".slice(0, level);
      return true;
    }

    /** 按需加载可选 vendor（不进 TOOL_VENDORS，避免每次开工具都下载） */
    const vendorLoading = new Map();
    function ensureVendor(id) {
      if (vendorLoading.has(id)) return vendorLoading.get(id);
      const p = Promise.resolve(window.DevToolsLazy?.loadVendor?.(id)).catch(() => null);
      vendorLoading.set(id, p);
      return p;
    }

    let katexReady = false;
    async function ensureKatex() {
      if (window.markdownItKatex) {
        ensureKatexCss();
        return true;
      }
      await ensureVendor("katexmd");
      if (!window.markdownItKatex) return false;
      ensureKatexCss();
      katexReady = true;
      md = null; // 重建 markdown-it 以注册 KaTeX 插件
      return true;
    }

    let md = null;
    function getMd() {
      if (md) return md;
      if (typeof window.markdownit !== "function") return null;
      md = window.markdownit({
        html: true,
        linkify: true,
        breaks: false,
        highlight(str, lang) {
          const hljs = window.hljs;
          const L = String(lang || "").trim().toLowerCase();
          // mermaid 交给 renderMermaidBlocks：必须保留 language-mermaid 类
          if (F.chartKindOfLang(L)) return F.chartPlaceholder(L, str);
          const safe = /^[a-z0-9_+-]+$/.test(L) ? L : "";
          if (safe && hljs?.getLanguage?.(safe)) {
            try {
              return `<pre class="hljs"><code class="language-${safe}">${hljs.highlight(str, {
                language: safe,
                ignoreIllegals: true,
              }).value}</code></pre>`;
            } catch (_) {}
          }
          return `<pre class="hljs"><code${safe ? ` class="language-${safe}"` : ""}>${escapeHtml(str)}</code></pre>`;
        },
      });
      F.allowSvgDataImages(md);
      try {
        md.block.ruler.at("heading", headingLoose, {
          alt: ["paragraph", "reference", "blockquote", "list"],
        });
      } catch (_) {}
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

    /** 注入 KaTeX 样式（字体相对 CSS 解析） */
    function ensureKatexCss() {
      if (document.getElementById("mdm-katex-css")) return;
      const link = document.createElement("link");
      link.id = "mdm-katex-css";
      link.rel = "stylesheet";
      link.href = `./vendor/katex/katex.min.css?v=${encodeURIComponent(window.TOOLS_BUILD || "")}`;
      document.head.appendChild(link);
    }

    function renderMarkdown(text) {
      const inst = getMd();
      return F.sanitizeHtml(inst ? inst.render(String(text || "")) : `<pre>${escapeHtml(text || "")}</pre>`);
    }

    // ---- storage layer ----
    async function loadIndexFromStorage() {
      if (state.mode === "dir" && state.dirHandle) {
        let text = "";
        try {
          text = await (await (await state.dirHandle.getFileHandle(INDEX_FILE)).getFile()).text();
        } catch (err) {
          // 「没有索引」才算新库；读不到（权限 / 占用）若也当空库，下一次保存会把原索引冲掉
          if (err?.name !== "NotFoundError") throw err;
        }
        if (!text.trim()) return emptyIndex();
        try {
          return ensureDefaultTagInIndex(JSON.parse(text));
        } catch (_) {
          const backup = `mdindex.broken-${Date.now()}.json`;
          const w = await (await state.dirHandle.getFileHandle(backup, { create: true })).createWritable();
          await w.write(text);
          await w.close();
          toast(`索引文件损坏，已备份为 ${backup} 并重新扫描`);
          return emptyIndex();
        }
      }
      if (state.mode === "idb") {
        const val = await idbGet("kv", "index");
        if (val) return ensureDefaultTagInIndex(val);
      }
      return emptyIndex();
    }

    async function saveIndexToStorage() {
      cacheIndex();
      if (state.mode === "dir" && state.dirHandle) {
        const fh = await state.dirHandle.getFileHandle(INDEX_FILE, { create: true });
        const w = await fh.createWritable();
        await w.write(JSON.stringify(indexForSave(), null, 2));
        await w.close();
      } else if (state.mode === "idb") {
        await idbSet("kv", "index", indexForSave());
      }
    }

    /** 相对路径取文件句柄（支持子目录；create 时顺带建中间目录） */
    async function resolveRelFileHandle(rel, opts = {}) {
      const create = opts.create === true;
      const parts = MP.splitSafeRelParts
        ? MP.splitSafeRelParts(rel)
        : String(rel || "")
            .replace(/\\/g, "/")
            .split("/")
            .filter((p) => p && p !== ".");
      if (!parts || !parts.length || parts.some((p) => p === "..")) throw new Error("非法文档路径");
      let dir = state.dirHandle;
      for (let i = 0; i < parts.length - 1; i += 1) {
        dir = await dir.getDirectoryHandle(parts[i], { create });
      }
      return dir.getFileHandle(parts[parts.length - 1], { create });
    }

    async function removeRelFile(rel) {
      const parts = MP.splitSafeRelParts
        ? MP.splitSafeRelParts(rel)
        : String(rel || "")
            .replace(/\\/g, "/")
            .split("/")
            .filter((p) => p && p !== ".");
      if (!parts || !parts.length) return;
      let dir = state.dirHandle;
      for (let i = 0; i < parts.length - 1; i += 1) {
        dir = await dir.getDirectoryHandle(parts[i]);
      }
      await dir.removeEntry(parts[parts.length - 1]);
    }

    function histDirKey(fileName) {
      return MP.histDirKeyFromFileName
        ? MP.histDirKeyFromFileName(fileName)
        : String(fileName || "").replace(/[\\/]+/g, "__");
    }

    function isSkippedScanDir(name) {
      return MP.isMdmSkippedScanDir
        ? MP.isMdmSkippedScanDir(name)
        : /^\.(trash|history|git|obsidian|cursor)$/i.test(name) ||
            /^(assets|node_modules|__MACOSX)$/i.test(name);
    }

    function isMarkdownScanName(name) {
      return MP.isMdmMarkdownFileName
        ? MP.isMdmMarkdownFileName(name, INDEX_FILE)
        : /\.(md|markdown)$/i.test(name) && name !== INDEX_FILE;
    }

    /** 递归列出库内 .md 相对路径（跳过系统目录；有深度上限） */
    async function listLibraryMdRelPaths(dirHandle, prefix = "", depth = 0) {
      const maxDepth = Number(MP.MDM_RESCAN_MAX_DEPTH) || 32;
      const out = [];
      if (!dirHandle || depth > maxDepth) return out;
      for await (const [name, handle] of dirHandle.entries()) {
        if (handle.kind === "file") {
          if (isMarkdownScanName(name)) out.push(prefix ? `${prefix}/${name}` : name);
        } else if (handle.kind === "directory") {
          if (isSkippedScanDir(name)) continue;
          const sub = await listLibraryMdRelPaths(handle, prefix ? `${prefix}/${name}` : name, depth + 1);
          out.push(...sub);
        }
      }
      return out;
    }

    /**
     * @param {{ load?: boolean }} [opts] load：正文要放进编辑器。
     *   当前这篇只有这时才更新「已知修改时间」；顺手读一下就更新，外部改动会检测不到，再保存就把它盖掉。
     */
    async function readDocText(item, { load = false } = {}) {
      if (state.mode === "dir" && state.dirHandle) {
        const fh = await resolveRelFileHandle(item.fileName);
        const file = await fh.getFile();
        if (load || item.id !== state.currentId) item.fileMtime = file.lastModified || 0;
        const text = MP.decodeTextSmart(new Uint8Array(await file.arrayBuffer()));
        if (/^[^\n]*\r\n/.test(text)) state.crlf.add(item.id);
        else state.crlf.delete(item.id);
        return text;
      }
      const rec = await idbGet("docs", item.id);
      item.fileMtime = rec?.updatedAt || 0;
      return rec?.text || "";
    }

  async function writeDocText(item, text) {
    if (state.mode === "dir" && state.dirHandle) {
      const fh = await resolveRelFileHandle(item.fileName, { create: true });
      const w = await fh.createWritable();
      const crlf = state.crlf.has(item.id) || String(text).includes("\r\n");
      await w.write(crlf ? String(text).replace(/\r?\n/g, "\r\n") : text);
      await w.close();
      try {
        const f = await (await resolveRelFileHandle(item.fileName)).getFile();
        item.fileMtime = f.lastModified || Date.now();
      } catch (_) {
        item.fileMtime = Date.now();
      }
    } else {
      await idbSet("docs", item.id, { text, updatedAt: Date.now() });
      item.fileMtime = Date.now();
    }
    delete item.unsaved;
    item.selfWriteAt = Date.now(); // 记录「自己刚写过」，避免冲突检测把自己写的当外部改动
  }

    /** 库内不重名的文件名；忽略大小写比较（Windows / macOS 上 A.md 与 a.md 是同一个文件） */
    function uniqueFileName(title, excludeId, opts) {
      const used = new Set(
        (state.index.items || []).filter((x) => x.id !== excludeId).map((x) => String(x.fileName || "").toLowerCase())
      );
      for (const name of opts?.taken || []) used.add(name.toLowerCase());
      const rawPrefix = String(opts?.dirPrefix || "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
      const dirPrefix = rawPrefix ? `${rawPrefix}/` : "";
      const base = slugify(title, "doc");
      let name = `${dirPrefix}${base}.md`;
      let n = 2;
      while (used.has(name.toLowerCase())) name = `${dirPrefix}${base}-${n++}.md`;
      return name;
    }

    async function docFileExists(path) {
      try {
        await resolveRelFileHandle(path);
        return true;
      } catch (_) {
        return false;
      }
    }

    /** 同上，且避开磁盘上还没入库的同名文件（外部刚新建的），免得一保存就把它盖掉 */
    async function freeFileName(title, item, dirPrefix = "") {
      const own = String(item?.fileName || "").toLowerCase();
      const taken = [];
      for (;;) {
        const name = uniqueFileName(title, item?.id, { dirPrefix, taken });
        if (state.mode !== "dir" || (!item?.unsaved && name.toLowerCase() === own) || !(await docFileExists(name))) return name;
        taken.push(name);
      }
    }

    /**
     * 改名落盘：先写新文件，成功后才删旧文件；中途失败时旧文件还在。
     * 本地存储模式按 id 存，没有「旧文件」可删——删了就是把刚写的正文删掉。
     */
    async function writeRenamedDoc(item, nextName, text) {
      const oldName = item.fileName;
      item.fileName = nextName;
      try {
        await writeDocText(item, text);
      } catch (err) {
        item.fileName = oldName;
        throw err;
      }
      if (state.mode !== "dir" || !oldName || oldName === nextName) return;
      if (oldName.toLowerCase() === nextName.toLowerCase()) {
        // 只改大小写：不区分大小写的系统上新旧是同一个文件，两个名字都列得出来才说明是两份
        const parts = oldName.split("/");
        let dir = state.dirHandle;
        for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
        const names = [];
        for await (const n of dir.keys()) names.push(n);
        if (!names.includes(MP.baseOfPath(oldName)) || !names.includes(MP.baseOfPath(nextName))) return;
      }
      await removeRelFile(oldName).catch(() => {});
    }

    /** 从旧相对路径取出目录前缀（含尾 /）；根文件返回 "" */
    function dirPrefixOfFileName(fileName) {
      const parts = MP.splitSafeRelParts
        ? MP.splitSafeRelParts(fileName)
        : String(fileName || "")
            .replace(/\\/g, "/")
            .split("/")
            .filter((p) => p && p !== ".");
      if (!parts || parts.length < 2) return "";
      return parts.slice(0, -1).join("/") + "/";
    }

    // ---- index helpers ----
    function findItem(id) {
      return (state.index?.items || []).find((x) => x.id === id) || null;
    }

    function ensureTag(name) {
      const n = String(name || "").trim();
      if (!n) return "";
      if (n === DEFAULT_TAG_NAME) {
        ensureDefaultTagInIndex(state.index);
        return DEFAULT_TAG_ID;
      }
      let t = state.index.tags.find((x) => x.name === n);
      if (!t) {
        t = { id: uid(), name: n };
        state.index.tags.push(t);
        state.index.tags = sortTagsFixed(state.index.tags);
      }
      return t.id;
    }

    async function manageTag(id) {
      if (!id || id === "all") return;
      const tag = state.index.tags.find((t) => t.id === id);
      if (!tag) return;
      if (isDefaultTag(tag)) {
        toast("「默认」标签固定在「全部」下方，不能改名或删除");
        return;
      }
      const name = window.prompt(`标签「${tag.name}」：改名字（留空取消，输入 - 删除）`, tag.name);
      if (name === null) return;
      const v = name.trim();
      if (!v || v === tag.name) return;
      if (v === DEFAULT_TAG_NAME) {
        toast("「默认」为系统标签名，请换一个名字");
        return;
      }
      const affected = state.index.items.filter((it) => (it.tagIds || []).includes(id));
      const same = state.index.tags.find((t) => t.id !== id && t.name === v);
      if (v === "-" || same) {
        // 改成已有的名字 = 并入那个标签，否则会出现两个同名标签
        if (!window.confirm(same ? `已有标签「${v}」，把「${tag.name}」并进去？` : `删除标签「${tag.name}」？`)) return;
        state.index.tags = state.index.tags.filter((t) => t.id !== id);
        for (const it of affected) it.tagIds = [...new Set(it.tagIds.map((x) => (x === id ? same?.id : x)).filter(Boolean))];
        if (state.activeTag === id) state.activeTag = same?.id || "";
      } else {
        tag.name = v;
      }
      state.index.tags = sortTagsFixed(state.index.tags);
      await saveIndexToStorage();
      const n = await refreshFrontMatter(affected);
      renderSidebar();
      renderMeta();
      if (n) toast(`已同步 ${n} 篇文档的标签`);
    }

    // ---- rendering: sidebar ----
    function filteredItems() {
      return (state.index.items || [])
        .filter((it) => {
          if (!state.activeTag) return true;
          const ids = it.tagIds || [];
          // 「默认」= 带默认标签，或尚未打任何标签的文档
          if (state.activeTag === DEFAULT_TAG_ID) {
            return !ids.length || ids.includes(DEFAULT_TAG_ID);
          }
          return ids.includes(state.activeTag);
        })
        .sort((a, b) => {
          if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
          if (state.sort === "recent") {
            const ia = state.recentIds.indexOf(a.id);
            const ib = state.recentIds.indexOf(b.id);
            return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib);
          }
          if (state.sort === "title") return String(a.title || "").localeCompare(String(b.title || ""), "zh");
          if (state.sort === "updated") return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
          if (state.sort === "size") return (Number(b.size) || 0) - (Number(a.size) || 0);
          return (Number(a.order) || 0) - (Number(b.order) || 0);
        });
    }

    function normalizeOrders() {
      (state.index.items || []).forEach((it, i) => { it.order = i; });
    }

    // ---- 全文搜索（按需读取正文，带缓存） ----
    /** 后台预热正文缓存：连接后静默读取，首次全文搜索即快（大库限量） */
    function warmBodyCache() {
      const items = state.index.items || [];
      if (!state.warmCap || items.length < 40 || items.length > state.warmCap) return;
      let i = 0;
      const worker = async () => {
        while (i < items.length) {
          const it = items[i++];
          if (state.bodyCache.has(it.id)) continue;
          try {
            state.bodyCache.set(it.id, await readDocText(it));
          } catch (_) {}
          if (state.bodyCache.size > 600) {
            const keys = [...state.bodyCache.keys()];
            for (let k = 0; k < keys.length - 400; k++) state.bodyCache.delete(keys[k]);
          }
          await new Promise((r) => setTimeout(r, 0));
        }
      };
      Promise.all(Array.from({ length: 2 }, worker))
        .then(() => {
          renderBacklinks();
          return persistSearchIdx();
        })
        .catch(() => {});
    }

    // ---- #16 跨会话持久化搜索索引（IDB kv，限量 2MB） ----
    const SEARCH_IDX_KEY = "searchIdx";
    async function persistSearchIdx() {
      try {
        const obj = {};
        let bytes = 0;
        const merged = new Map([...state.persistedIdx, ...state.bodyCache]);
        for (const [id, text] of merged) {
          const t = String(text || "");
          if (!t) continue;
          bytes += t.length;
          if (bytes > 2 * 1024 * 1024) break;
          obj[id] = t;
        }
        await idbSet("kv", SEARCH_IDX_KEY, { v: 1, ts: Date.now(), map: obj });
      } catch (_) {}
    }
    async function loadSearchIdx() {
      try {
        const rec = await idbGet("kv", SEARCH_IDX_KEY);
        if (!rec || rec.v !== 1 || !rec.map) return;
        const ids = new Set((state.index.items || []).map((x) => x.id));
        for (const [id, text] of Object.entries(rec.map)) {
          if (ids.has(id)) state.persistedIdx.set(id, text);
        }
      } catch (_) {}
    }
    // ---- 搜索浮层：全库搜标题 + 正文，出结果（标题 + 命中片段） ----
    function scheduleSearch() {
      window.clearTimeout(state.ftTimer);
      const q = state.search.trim();
      if (!q) {
        state.searchHits = null;
        state.searchQuery = "";
        state.searchSel = 0;
        renderSearchResults();
        return;
      }
      els.searchMeta && (els.searchMeta.textContent = "搜索中…");
      state.ftTimer = window.setTimeout(() => void runSearch(q), 300);
    }
    function searchSnippet(text, ql) {
      const body = String(text || "");
      const bi = body.toLowerCase().indexOf(ql);
      if (bi < 0) return body.replace(/\s+/g, " ").trim().slice(0, 70);
      const start = Math.max(0, bi - 24);
      return (start > 0 ? "…" : "") + body.slice(start, bi + ql.length + 46).replace(/\s+/g, " ").trim();
    }
    /** 刚启动或离开过本页：文件可能在别的编辑器里改过，正文缓存要先对一遍修改时间 */
    let bodiesSuspect = true;
    async function dropStaleBodies() {
      if (!bodiesSuspect || state.mode !== "dir") return;
      bodiesSuspect = false;
      const items = state.index.items.filter(
        (it) => it.id !== state.currentId && !it.unsaved && (state.bodyCache.has(it.id) || state.persistedIdx.has(it.id))
      );
      let next = 0;
      const check = async () => {
        while (next < items.length) {
          const it = items[next++];
          const file = await resolveRelFileHandle(it.fileName).then((h) => h.getFile()).catch(() => null);
          if (file && file.lastModified === it.fileMtime) continue;
          [state.bodyCache, state.persistedIdx, refsCache].forEach((m) => m.delete(it.id));
        }
      };
      await Promise.all(Array.from({ length: 8 }, check));
    }

    async function runSearch(q) {
      await dropStaleBodies();
      const ql = q.toLowerCase();
      const items = state.index.items || [];
      const hits = [];
      const need = [];
      const push = (it, text) => {
        const title = String(it.title || "");
        const inTitle = title.toLowerCase().includes(ql);
        hits.push({ id: it.id, title, inTitle, snippet: searchSnippet(text, ql) });
      };
      for (const it of items) {
        const cached = state.bodyCache.has(it.id) ? state.bodyCache.get(it.id) : state.persistedIdx.get(it.id);
        if (cached != null) {
          if (String(it.title || "").toLowerCase().includes(ql) || String(cached).toLowerCase().includes(ql)) push(it, cached);
        } else need.push(it);
      }
      if (need.length) {
        let i = 0;
        let done = 0;
        const total = need.length;
        const tick = () => {
          if (state.search.trim() === q) els.searchMeta && (els.searchMeta.textContent = `扫描 ${done}/${total}…`);
        };
        tick();
        const worker = async () => {
          while (i < need.length) {
            if (state.search.trim() !== q) return;
            const it = need[i++];
            try {
              const t = await readDocText(it);
              state.bodyCache.set(it.id, t);
              if (String(it.title || "").toLowerCase().includes(ql) || t.toLowerCase().includes(ql)) push(it, t);
            } catch (_) {}
            done += 1;
            if (done % 20 === 0) tick();
          }
        };
        await Promise.all(Array.from({ length: 6 }, worker));
      }
      if (state.search.trim() !== q) return;
      hits.sort((a, b) => (a.inTitle === b.inTitle ? 0 : a.inTitle ? -1 : 1));
      state.searchHits = hits;
      state.searchQuery = ql;
      state.searchSel = 0;
      // 控制正文缓存规模（简单 LRU：保留最近 300 篇）
      if (state.bodyCache.size > 400) {
        const keys = [...state.bodyCache.keys()];
        for (let i = 0; i < keys.length - 300; i++) state.bodyCache.delete(keys[i]);
      }
      renderSearchResults();
    }
    const SEARCH_MAX = 50;
    function renderSearchResults() {
      const box = els.searchResults;
      if (!box) return;
      if (!state.search.trim()) {
        if (els.searchMeta) els.searchMeta.textContent = "输入关键词，搜标题与正文";
        box.innerHTML = "";
        return;
      }
      const q = state.searchQuery || "";
      const hits = state.searchHits;
      if (!hits) {
        box.innerHTML = `<div class="hint tight">搜索中…</div>`;
        return;
      }
      if (els.searchMeta) els.searchMeta.textContent = `匹配 ${hits.length} 篇`;
      if (!hits.length) {
        box.innerHTML = `<div class="hint tight">无匹配</div>`;
        return;
      }
      const shown = hits.slice(0, SEARCH_MAX);
      box.innerHTML =
        shown
          .map(
            (h, i) =>
              `<button type="button" role="option" aria-selected="${i === state.searchSel}" class="mdm-sr${
                i === state.searchSel ? " is-sel" : ""
              }" data-sr="${escapeHtml(h.id)}">
                <span class="mdm-sr-title">${hl(h.title || "未命名", q)}</span>
                <span class="mdm-sr-snippet">${hl(h.snippet || "", q)}</span>
              </button>`
          )
          .join("") +
        (hits.length > SEARCH_MAX ? `<div class="hint tight">仅显示前 ${SEARCH_MAX} 条，继续输入可缩小范围</div>` : "");
      const sel = box.querySelector(".is-sel");
      if (sel) sel.scrollIntoView({ block: "nearest" });
    }
    /** 打开搜索结果：切到该文档并把编辑器定位到命中处 */
    async function openSearchHit(id) {
      const q = state.searchQuery;
      closePopovers();
      await openDoc(id);
      if (!q) return;
      const view = state.view;
      if (!view) return;
      const text = view.state.doc.toString();
      const idx = text.toLowerCase().indexOf(q);
      if (idx < 0) return;
      view.dispatch({ selection: { anchor: idx, head: idx + q.length }, scrollIntoView: true });
      view.focus();
    }

    function renderSidebar() {
      if (state.trashMode) {
        listPaintKey = "";
        if (els.tags) els.tags.innerHTML = "";
        if (els.list) {
          els.list.innerHTML =
            `<div class="mdm-group-title">回收站 (${state.trashEntries.length})</div>` +
            `<div class="mdm-trash-actions"><button type="button" class="ghost-btn" data-trash="back">返回文档</button><button type="button" class="ghost-btn" data-trash="restore-all">全部恢复</button><button type="button" class="ghost-btn" data-trash="empty">清空回收站</button></div>` +
            (state.trashEntries.length
              ? state.trashEntries
                  .map(
                    (t) =>
                      `<div class="mdm-item" data-trash-row><span class="mdm-item-title">${escapeHtml(
                        t.title || String(t.name).replace(/^[0-9a-z]+-/, "")
                      )}</span><span class="mdm-item-meta"><button type="button" class="ghost-btn" data-trash-restore="${escapeHtml(
                        t.key
                      )}">恢复</button><button type="button" class="ghost-btn" data-trash-purge="${escapeHtml(t.key)}">彻底删除</button></span></div>`
                  )
                  .join("")
              : `<span class="hint tight">回收站为空</span>`);
        }
        if (els.batchbar) els.batchbar.hidden = true;
        return;
      }
      if (state.historyMode) {
        listPaintKey = "";
        if (els.tags) els.tags.innerHTML = "";
        if (els.list) {
          els.list.innerHTML =
            `<div class="mdm-group-title">历史版本 (${state.historyEntries.length})</div>` +
            `<div class="mdm-trash-actions"><button type="button" class="ghost-btn" data-hist="back">返回文档</button></div>` +
            (state.historyEntries.length
              ? state.historyEntries
                  .map(
                    (e) =>
                      `<div class="mdm-item" data-hist-row><span class="mdm-item-title">${escapeHtml(
                        new Date(e.ts || 0).toLocaleString()
                      )}</span><span class="mdm-item-meta"><button type="button" class="ghost-btn" data-hist-restore="${escapeHtml(
                        e.key
                      )}">恢复</button></span></div>`
                  )
                  .join("")
              : `<span class="hint tight">暂无历史版本</span>`);
        }
        if (els.batchbar) els.batchbar.hidden = true;
        return;
      }
      const items = filteredItems();
      if (els.tags) {
        ensureDefaultTagInIndex(state.index);
        const tags = state.index.tags || [];
        const allChip =
          `<span class="mdm-tag-item"><button type="button" class="mdm-chip${
            !state.activeTag ? " is-active" : ""
          }" data-tag="all" title="显示全部文档">全部</button></span>`;
        const tagChips = tags
          .map((t) => {
            const locked = isDefaultTag(t);
            const tip = locked
              ? "未分类 / 默认标签（固定在全部下方）"
              : `${escapeHtml(t.name)} · 右键改名/删除`;
            return `<span class="mdm-tag-item"><button type="button" class="mdm-chip${
              state.activeTag === t.id ? " is-active" : ""
            }" data-tag="${escapeHtml(t.id)}" title="${tip}">#${escapeHtml(t.name)}</button></span>`;
          })
          .join("");
        els.tags.innerHTML = `<div class="mdm-group-title">标签</div>` + allChip + tagChips;
      }
      renderList();
      updateBatchBar();
      renderMeta();
    }

    /** 模式按钮互斥：只显示「切换到另一种模式」的那一个；未选存储时两个都显示供选择 */
    function applyModeUI() {
      const dirOnly = state.mode === "dir" && state.connected;
      if (els.importDirBtn) {
        els.importDirBtn.disabled = !dirOnly;
        els.importDirBtn.title = dirOnly
          ? "选择文件夹导入（含子文件夹）：文档自动打上「根文件夹名」标签；.md/.txt 直读；PDF/Office/HTML/图片等经本机桥转 Markdown；跳过 .trash/.history/assets/.git 等"
          : "仅「文件夹」模式可用";
      }
      const hasMode = Boolean(state.mode && state.connected);
      if (els.pickDir) {
        els.pickDir.hidden = dirOnly;
        els.pickDir.textContent = state.mode === "idb" ? "改用文件夹" : "选择文件夹";
        els.pickDir.title =
          state.mode === "idb"
            ? "切换回文件夹模式：文档以真实 .md 文件保存，可用 VS Code / Obsidian / Git 直接编辑"
            : "选择本机文件夹作为存储：文档以真实 .md 文件保存，可用 VS Code / Obsidian / Git 直接编辑";
      }
      if (els.useIdb) {
        els.useIdb.hidden = hasMode && state.mode === "idb";
        els.useIdb.disabled = false;
      }
      if (els.importLabel) {
        els.importLabel.classList.toggle("is-disabled", !hasMode);
        els.importLabel.title = hasMode
          ? "导入本机文档（可多选）：.md/.txt 直读；PDF/Office/HTML/EPUB/图片等经 MinerU 转 Markdown 再入库"
          : "请先选择存储位置再导入";
      }
      const inMenus = (sel) => els.toolsDropdown?.querySelector(sel) || els.insertDropdown?.querySelector(sel) || els.moreDropdown?.querySelector(sel);
      const changeDir = inMenus('[data-insert="change-dir"]');
      if (changeDir) changeDir.hidden = state.mode !== "dir";
      const rescan = inMenus('[data-insert="rescan"]');
      if (rescan) {
        rescan.disabled = !dirOnly;
        rescan.title = dirOnly
          ? "递归扫描库文件夹（含子目录）里尚未入库的 .md/.markdown；跳过 .trash/.history/assets/.git 等"
          : "仅「文件夹」模式可用";
      }
      const moreImport = els.moreDropdown?.querySelector('[data-more="import"]');
      if (moreImport) moreImport.disabled = !hasMode;
      const moreImportDir = els.moreDropdown?.querySelector('[data-more="import-dir"]');
      if (moreImportDir) {
        moreImportDir.disabled = !dirOnly;
        moreImportDir.title = dirOnly ? "" : "仅「文件夹」模式可用";
      }
      refreshToolsDocActions();
    }

    /** 工具菜单「当前文档」项：随打开状态 / 置顶切换启用与文案 */
    function refreshToolsDocActions() {
      const item = findItem(state.currentId);
      const has = Boolean(item);
      const setDisabled = (sel, off) => {
        const b = els.toolsDropdown?.querySelector(sel);
        if (b) b.disabled = off;
      };
      setDisabled('[data-insert="pin"]', !has);
      setDisabled('[data-insert="duplicate"]', !has);
      setDisabled('[data-insert="rename"]', !has);
      setDisabled('[data-insert="reveal-current"]', !has);
      setDisabled('[data-insert="copy-path"]', !has || state.mode !== "dir");
      setDisabled('[data-insert="delete"]', !has);
      setDisabled('[data-insert="history"]', !has);
      const pinBtn = els.toolsDropdown?.querySelector('[data-insert="pin"]');
      if (pinBtn) pinBtn.textContent = item?.pinned ? "取消置顶" : "置顶";
    }

    /** 站内风格确认弹窗（替代 window.confirm），返回 Promise<boolean> */
    function confirmModal({ title, body, okText = "确定", danger = false }) {
      return new Promise((resolve) => {
        const box = els.modalBox;
        box.innerHTML =
          `<div class="mdm-modal-head"><strong>${escapeHtml(title)}</strong></div>` +
          `<p class="mdm-modal-body">${escapeHtml(body)}</p>` +
          `<div class="mdm-modal-foot"><button type="button" class="ghost-btn" data-cf="no">取消</button>` +
          `<button type="button" class="secondary-btn${danger ? " is-danger" : ""}" data-cf="yes">${escapeHtml(
            okText
          )}</button></div>`;
        els.modal.hidden = false;
        const done = (v) => {
          closeModal();
          resolve(v);
        };
        els.modal.onclick = (e) => {
          if (e.target === els.modal) done(false);
        };
        box.onclick = (e) => {
          const b = e.target.closest?.("[data-cf]");
          if (!b) return;
          done(b.dataset.cf === "yes");
        };
      });
    }

    /**
     * HTML 正文确认弹窗（可含链接/路径）；返回 'yes' | 'no' | 'alt'
     * @param {{ title: string, bodyHtml: string, okText?: string, cancelText?: string, altText?: string }} opts
     */
    function confirmModalHtml({ title, bodyHtml, okText = "确定", cancelText = "取消", altText = "" }) {
      return new Promise((resolve) => {
        const box = els.modalBox;
        const altBtn = altText
          ? `<button type="button" class="ghost-btn" data-cf="alt">${escapeHtml(altText)}</button>`
          : "";
        box.innerHTML =
          `<div class="mdm-modal-head"><strong>${escapeHtml(title)}</strong></div>` +
          `<div class="mdm-modal-body" style="max-height:min(62vh,520px);overflow:auto;text-align:left">${bodyHtml}</div>` +
          `<div class="mdm-modal-foot" style="flex-wrap:wrap;gap:8px">` +
          `<button type="button" class="ghost-btn" data-cf="no">${escapeHtml(cancelText)}</button>` +
          altBtn +
          `<button type="button" class="secondary-btn" data-cf="yes">${escapeHtml(okText)}</button>` +
          `</div>`;
        els.modal.hidden = false;
        const done = (v) => {
          closeModal();
          resolve(v);
        };
        els.modal.onclick = (e) => {
          if (e.target === els.modal) done("no");
        };
        box.onclick = (e) => {
          const b = e.target.closest?.("[data-cf]");
          if (!b) return;
          done(b.dataset.cf === "yes" ? "yes" : b.dataset.cf === "alt" ? "alt" : "no");
        };
      });
    }

    function readSavedPdfPaper() {
      try {
        const v = String(localStorage.getItem(PDF_PAPER_KEY) || "a4").trim();
        if (PDF_PAPER_OPTIONS.some(([id]) => id === v)) return v;
      } catch (_) {}
      return "a4";
    }

    function savePdfPaper(id) {
      try {
        localStorage.setItem(PDF_PAPER_KEY, id);
      } catch (_) {}
    }

    /** 导出 PDF 前选纸张；取消返回 null */
    function pickPdfPaperModal() {
      return new Promise((resolve) => {
        const box = els.modalBox;
        const saved = readSavedPdfPaper();
        const opts = PDF_PAPER_OPTIONS.map(
          ([id, label]) =>
            `<option value="${escapeHtml(id)}"${id === saved ? " selected" : ""}>${escapeHtml(label)}</option>`
        ).join("");
        box.innerHTML =
          `<div class="mdm-modal-head"><strong>导出 PDF · 纸张</strong></div>` +
          `<div class="mdm-modal-body" style="text-align:left">` +
          `<p class="hint tight" style="margin:0 0 10px">默认 <strong>A4</strong>。超宽预览不压缩表格、页很宽，只适合屏幕看，不适合打印。</p>` +
          `<label class="flag">纸张 / 版式` +
          `<select id="mdm-pdf-paper-sel" class="mono" style="display:block;width:100%;margin-top:6px">${opts}</select>` +
          `</label>` +
          `</div>` +
          `<div class="mdm-modal-foot" style="flex-wrap:wrap;gap:8px">` +
          `<button type="button" class="ghost-btn" data-cf="no">取消</button>` +
          `<button type="button" class="secondary-btn" data-cf="yes">导出 PDF</button>` +
          `</div>`;
        els.modal.hidden = false;
        const finish = (paper) => {
          closeModal();
          resolve(paper);
        };
        els.modal.onclick = (e) => {
          if (e.target === els.modal) finish(null);
        };
        box.onclick = (e) => {
          const b = e.target.closest?.("[data-cf]");
          if (!b) return;
          if (b.dataset.cf !== "yes") {
            finish(null);
            return;
          }
          const sel = box.querySelector("#mdm-pdf-paper-sel");
          const id = String(sel?.value || "a4");
          const paper = PDF_PAPER_OPTIONS.some(([x]) => x === id) ? id : "a4";
          savePdfPaper(paper);
          finish(paper);
        };
      });
    }

    /** 批量栏状态（不重建列表，供细粒度更新复用） */
    function updateBatchBar() {
      if (!els.batchbar) return;
      els.batchbar.hidden = state.selected.size === 0;
      if (els.batchCount) els.batchCount.textContent = `已选 ${state.selected.size} 项`;
    }

    /** #17 细粒度更新：仅同步列表项的选中/当前态，避免整表重建 */
    function updateItemClasses() {
      if (!els.list) return;
      els.list.querySelectorAll(".mdm-item[data-id]").forEach((el) => {
        const id = el.dataset.id;
        el.classList.toggle("is-active", id === state.currentId);
        el.classList.toggle("is-selected", state.selected.has(id));
        el.setAttribute("aria-selected", state.selected.has(id) ? "true" : "false");
      });
      updateBatchBar();
    }

    /** 搜索命中高亮（先转义再包 mark） */
    function hl(text, q) {
      const t = String(text || "");
      if (!q) return escapeHtml(t);
      const idx = t.toLowerCase().indexOf(q);
      if (idx < 0) return escapeHtml(t);
      return (
        escapeHtml(t.slice(0, idx)) +
        "<mark>" +
        escapeHtml(t.slice(idx, idx + q.length)) +
        "</mark>" +
        escapeHtml(t.slice(idx + q.length))
      );
    }

    /** 列表项 meta 文案（细粒度更新用，与 itemHtml 保持一致） */
    function itemMetaText(it) {
      const tags = (it.tagIds || [])
        .map((tid) => state.index.tags.find((t) => t.id === tid)?.name)
        .filter(Boolean)
        .map((n) => `#${n}`)
        .join(" ");
      return [it.pinned ? "📌" : "", MP.dirOfPath(it.fileName), tags, fmtWhen(it.updatedAt)].filter(Boolean).join(" · ");
    }

    /** 只更新某一行的标题/副标题/悬停名（保存时不整表重建） */
    function updateItemRow(item) {
      if (!item) return false;
      const el = els.list?.querySelector(`.mdm-item[data-id="${item.id}"]`);
      if (!el) return false;
      const t = el.querySelector(".mdm-item-title");
      if (t) t.innerHTML = escapeHtml(item.title || "未命名");
      const m = el.querySelector(".mdm-item-meta");
      if (m) m.textContent = itemMetaText(item);
      el.title = item.title || "";
      return true;
    }

    function itemHtml(it) {
      const tags = (it.tagIds || [])
        .map((tid) => state.index.tags.find((t) => t.id === tid)?.name)
        .filter(Boolean)
        .map((n) => `#${escapeHtml(n)}`)
        .join(" ");
      const canDrag = state.sort === "order";
      return `<button type="button" role="option" aria-selected="${state.selected.has(it.id)}" class="mdm-item${it.id === state.currentId ? " is-active" : ""}${state.selected.has(it.id) ? " is-selected" : ""}" data-id="${escapeHtml(it.id)}" draggable="${canDrag}" title="${escapeHtml(MP.dirOfPath(it.fileName) ? it.fileName : it.title || "")}">
        ${
          canDrag
            ? `<span class="mdm-drag-handle" title="拖动排序" aria-hidden="true">⋮⋮</span>`
            : `<span class="mdm-drag-handle is-off" aria-hidden="true"></span>`
        }
        <span class="mdm-item-body">
          <span class="mdm-item-title">${escapeHtml(it.title || "未命名")}</span>
          <span class="mdm-item-meta hint tight">${[
            it.pinned ? "📌" : "",
            escapeHtml(MP.dirOfPath(it.fileName)),
            tags,
            fmtWhen(it.updatedAt),
          ]
            .filter(Boolean)
            .join(" · ")}</span>
        </span>
      </button>`;
    }

    const LIST_ROW_H = 56;
    let listRaf = 0;
    /** 列表内容指纹：切换文档只改选中态，窗口没变就别整表 innerHTML */
    let listPaintKey = "";
    function listItemsKey(items) {
      return items.map((it) => it.id).join(",");
    }
    /** 列表虚拟化：条目多时只渲染可视区，避免万级 DOM 卡顿 */
    function renderList() {
      if (!els.list) return;
      const items = filteredItems();
      const wrap = els.listWrap;
      // 按标签分组：多标签文档在每个标签下都出现；行高不固定 → 不虚拟化，并限制总量
      if (state.groupBy === "tag") {
        const MAX_GROUPED = 800;
        const groups = new Map(); // tagId -> items[]
        for (const t of state.index.tags || []) groups.set(t.id, []);
        const untagged = [];
        for (const it of items) {
          const ids = [...new Set(it.tagIds || [])];
          if (!ids.length) {
            untagged.push(it);
            continue;
          }
          for (const tid of ids) {
            if (!groups.has(tid)) groups.set(tid, []);
            groups.get(tid).push(it);
          }
        }
        const parts = [];
        let rows = 0;
        let truncated = false;
        for (const [tid, list] of groups) {
          if (!list.length) continue;
          if (rows + list.length > MAX_GROUPED) {
            truncated = true;
            break;
          }
          rows += list.length;
          const tag = (state.index.tags || []).find((t) => t.id === tid);
          parts.push(
            `<div class="mdm-group-head" data-group-tag="${escapeHtml(tid)}">#${escapeHtml(
              tag ? tag.name : "未知"
            )} · ${list.length}</div>`
          );
          parts.push(list.map(itemHtml).join(""));
        }
        if (untagged.length && rows < MAX_GROUPED) {
          parts.push(`<div class="mdm-group-head">未标签 · ${untagged.length}</div>`);
          parts.push(untagged.map(itemHtml).join(""));
        }
        if (truncated) parts.push(`<div class="hint tight">分组内容过多，仅显示前 ${rows} 条，可用标签筛选缩小范围</div>`);
        const tagKey = (state.index.tags || []).map((t) => `${t.id}:${t.name}`).join(",");
        const groupedKey = `tag|${state.activeTag}|${state.sort}|${listItemsKey(items)}|${tagKey}|${rows}|${truncated ? 1 : 0}`;
        if (groupedKey === listPaintKey && els.list.querySelector(".mdm-item, .mdm-group-head, .hint")) {
          updateItemClasses();
          return;
        }
        listPaintKey = groupedKey;
        els.list.innerHTML = parts.length ? parts.join("") : `<span class="hint tight">还没有文档</span>`;
        return;
      }
      if (!wrap || items.length <= 60) {
        const allKey = `all|${state.activeTag}|${state.sort}|${listItemsKey(items)}`;
        if (allKey === listPaintKey && (items.length ? els.list.querySelector(".mdm-item") : els.list.querySelector(".hint"))) {
          updateItemClasses();
          return;
        }
        listPaintKey = allKey;
        els.list.innerHTML = items.length
          ? items.map(itemHtml).join("")
          : `<span class="hint tight">还没有文档</span>`;
        return;
      }
      const viewH = wrap.clientHeight || 400;
      const total = items.length;
      const start = Math.max(0, Math.floor(wrap.scrollTop / LIST_ROW_H) - 6);
      const end = Math.min(total, start + Math.ceil(viewH / LIST_ROW_H) + 12);
      const virtKey = `virt|${state.activeTag}|${state.sort}|${listItemsKey(items)}|${start}|${end}`;
      if (virtKey === listPaintKey && els.list.querySelector(".mdm-item")) {
        updateItemClasses();
        return;
      }
      listPaintKey = virtKey;
      const topPad = start * LIST_ROW_H;
      const bottomPad = Math.max(0, (total - end) * LIST_ROW_H);
      els.list.innerHTML =
        `<div style="height:${topPad}px" aria-hidden="true"></div>` +
        items.slice(start, end).map(itemHtml).join("") +
        `<div style="height:${bottomPad}px" aria-hidden="true"></div>`;
    }

    // ---- editor (CM6) ----
    function isDarkScheme() {
      return document.documentElement.dataset.themeScheme !== "light";
    }

    function buildHighlightStyle(CM) {
      const dark = isDarkScheme();
      return CM.HighlightStyle.define([
        { tag: CM.tags.heading, color: "var(--accent)", fontWeight: "700" },
        { tag: CM.tags.strong, fontWeight: "700" },
        { tag: CM.tags.emphasis, fontStyle: "italic" },
        { tag: [CM.tags.link, CM.tags.url], color: "var(--accent)", textDecoration: "underline" },
        { tag: [CM.tags.keyword, CM.tags.operator], color: dark ? "#c678dd" : "#a626a4" },
        { tag: [CM.tags.string, CM.tags.special(CM.tags.string)], color: dark ? "#98c379" : "#50a14f" },
        { tag: [CM.tags.number, CM.tags.bool], color: dark ? "#d19a66" : "#986801" },
        { tag: CM.tags.comment, color: "var(--muted)", fontStyle: "italic" },
        { tag: CM.tags.monospace, color: dark ? "#e5c07b" : "#c18401" },
        { tag: [CM.tags.tagName, CM.tags.attributeName], color: dark ? "#e06c75" : "#e45649" },
        { tag: CM.tags.strikethrough, textDecoration: "line-through" },
      ]);
    }

    function buildEditorTheme(CM) {
      return CM.EditorView.theme(
        {
          "&": { height: "100%", fontSize: "14px", backgroundColor: "transparent", color: "var(--ink)" },
          ".cm-scroller": { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", lineHeight: "1.7" },
          ".cm-content": { caretColor: "var(--ink)" },
          ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--ink)" },
          "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": {
            backgroundColor: "color-mix(in srgb, var(--accent) 28%, transparent)",
          },
          ".cm-activeLine": { backgroundColor: "color-mix(in srgb, var(--accent) 7%, transparent)" },
          ".cm-gutters": { backgroundColor: "transparent", color: "var(--muted)", border: "none" },
          ".cm-activeLineGutter": {
            backgroundColor: "color-mix(in srgb, var(--accent) 7%, transparent)",
            color: "var(--ink)",
          },
          ".cm-lineNumbers .cm-gutterElement": { color: "var(--muted)" },
          ".cm-foldPlaceholder": { backgroundColor: "transparent", border: "none", color: "var(--muted)" },
          ".cm-panels": { backgroundColor: "var(--panel-strong, var(--bg-0))", color: "var(--ink)" },
          ".cm-searchMatch": { backgroundColor: "color-mix(in srgb, var(--accent) 30%, transparent)" },
          ".cm-searchMatch.cm-searchMatch-selected": {
            backgroundColor: "color-mix(in srgb, var(--accent) 55%, transparent)",
          },
          ".cm-tooltip": {
            backgroundColor: "var(--panel-strong, var(--bg-0))",
            color: "var(--ink)",
            border: "1px solid var(--line)",
          },
        },
        { dark: isDarkScheme() }
      );
    }

    function buildKeymap(CM) {
      return CM.keymap.of([
        { key: "Enter", run: CM.insertNewlineContinueMarkup },
        { key: "Backspace", run: CM.deleteMarkupBackward },
        { key: state.keys.bold || "Mod-b", run: (v) => wrapSelection(v, "**", "**") },
        { key: state.keys.italic || "Mod-i", run: (v) => wrapSelection(v, "*", "*") },
        { key: state.keys.link || "Mod-k", run: (v) => wrapSelection(v, "[", "](https://)") },
        { key: "Mod-s", run: () => { void saveCurrent(); return true; } },
        ...(CM.historyKeymap || []),
      ]);
    }

    function syncKeys() {
      const CM = window.DevToolsCM6;
      if (!state.view || !CM || !state.keyCompartment) return;
      try {
        state.view.dispatch({ effects: state.keyCompartment.reconfigure(buildKeymap(CM)) });
      } catch (_) {}
    }

    function wrapSelection(view, before, after) {
      const { from, to } = view.state.selection.main;
      const sel = view.state.sliceDoc(from, to);
      view.dispatch({
        changes: { from, to, insert: `${before}${sel}${after}` },
        selection: { anchor: from + before.length, head: from + before.length + sel.length },
      });
      return true;
    }

    function bindEditorScroll() {
      const view = state.view;
      const pv = els.preview;
      if (!view || !pv || !view.scrollDOM || view.scrollDOM.dataset.mdmScroll) return;
      const sc = view.scrollDOM;
      sc.dataset.mdmScroll = "1";
      const onEditor = () => {
        if (state.syncing) return;
        const eMax = sc.scrollHeight - sc.clientHeight;
        const pMax = pv.scrollHeight - pv.clientHeight;
        if (eMax <= 0 || pMax <= 0) return;
        state.syncing = true;
        pv.scrollTop = (sc.scrollTop / eMax) * pMax;
        window.requestAnimationFrame(() => { state.syncing = false; });
      };
      const onPreview = () => {
        if (state.syncing) return;
        const eMax = sc.scrollHeight - sc.clientHeight;
        const pMax = pv.scrollHeight - pv.clientHeight;
        if (eMax <= 0 || pMax <= 0) return;
        state.syncing = true;
        sc.scrollTop = (pv.scrollTop / pMax) * eMax;
        window.requestAnimationFrame(() => { state.syncing = false; });
      };
      sc.addEventListener("scroll", onEditor, { passive: true });
      pv.addEventListener("scroll", onPreview, { passive: true });
      sc.addEventListener("scroll", scheduleMinimap, { passive: true });
      window.addEventListener("resize", scheduleMinimap);
    }

    function ensureEditor() {
      if (state.view) return state.view;
      const CM = window.DevToolsCM6;
      if (!CM?.EditorView || !els.editor) return null;
      state.themeCompartment = state.themeCompartment || new CM.Compartment();
      state.hlCompartment = state.hlCompartment || new CM.Compartment();
      const exts = [
        CM.basicSetup,
        CM.markdown(),
        CM.EditorView.lineWrapping,
        state.themeCompartment.of(buildEditorTheme(CM)),
        state.hlCompartment.of(CM.syntaxHighlighting(buildHighlightStyle(CM))),
      ];
      state.keyCompartment = state.keyCompartment || new CM.Compartment();
      exts.push(state.keyCompartment.of(buildKeymap(CM)));
      exts.push(
        CM.EditorView.updateListener.of((u) => {
          if (u.docChanged && !state.suppressEditorChange) {
            state.dirty = true;
            updateSaveBtn();
            schedulePreview();
            scheduleAutoSave();
          }
          if ((u.docChanged || u.selectionSet) && !state.suppressEditorChange) {
            scheduleDocStats();
          }
        })
      );
      state.view = new CM.EditorView({
        state: CM.EditorState.create({ doc: "", extensions: exts }),
        parent: els.editor,
      });
      return state.view;
    }

    /** 主题切换时让编辑器跟随站点主题 */
    function syncEditorTheme() {
      const CM = window.DevToolsCM6;
      if (!state.view || !CM || !state.themeCompartment) return;
      try {
        state.view.dispatch({
          effects: [
            state.themeCompartment.reconfigure(buildEditorTheme(CM)),
            state.hlCompartment.reconfigure(CM.syntaxHighlighting(buildHighlightStyle(CM))),
          ],
        });
      } catch (_) {}
    }
    try {
      new MutationObserver(() => {
        syncEditorTheme();
        void recolorCharts().then(() => refreshLightbox());
      }).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme-scheme", "data-theme-bg", "data-theme"],
      });
    } catch (_) {}


    function setEditorText(text) {
      const v = ensureEditor();
      if (!v) {
        if (els.editor) els.editor.textContent = text;
        return;
      }
      state.suppressEditorChange = true;
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: String(text || "") } });
      state.suppressEditorChange = false;
    }

    function getEditorText() {
      if (state.view) return state.view.state.doc.toString();
      return els.editor?.textContent || "";
    }

    // ---- preview + outline ----
    /** 复制纯文本到剪贴板（带回退） */
    async function copyText(text, { preferExec = false } = {}) {
      const s = String(text ?? "");
      const viaExec = () => {
        try {
          const ta = document.createElement("textarea");
          ta.value = s;
          ta.setAttribute("readonly", "");
          ta.style.position = "fixed";
          ta.style.left = "-9999px";
          ta.style.top = "0";
          document.body.appendChild(ta);
          ta.focus();
          ta.select();
          ta.setSelectionRange(0, s.length);
          const ok = document.execCommand("copy");
          ta.remove();
          return ok;
        } catch (_) {
          return false;
        }
      };
      // 异步流程后优先 execCommand：clipboard API 常因失去用户手势而失败
      if (preferExec && viaExec()) return true;
      try {
        await navigator.clipboard.writeText(s);
        return true;
      } catch (_) {}
      return viaExec();
    }

    function codeBlockPlainText(pre) {
      const code = pre?.querySelector?.("code");
      return String((code || pre)?.innerText || "");
    }

    /** 给预览代码块加「放大 / 下载 / 复制」（与图表同款能力） */
    function addCodeCopyButtons() {
      if (!els.preview) return;
      els.preview.querySelectorAll("pre").forEach((pre) => {
        if (pre.classList.contains("mdm-mermaid-pre") || pre.classList.contains("mdm-mermaid-error")) return;
        if (pre.querySelector("code.language-mermaid")) return;
        if (pre.querySelector(".mdm-code-toolbar")) return;
        // 兼容旧「仅复制」按钮
        pre.querySelector(".mdm-copy-code")?.remove();

        const bar = document.createElement("div");
        bar.className = "mdm-code-toolbar";
        bar.setAttribute("data-html2canvas-ignore", "true");

        const mkBtn = (label, title, cls, onClick) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `ghost-btn mdm-code-btn ${cls || ""}`.trim();
          btn.textContent = label;
          btn.title = title;
          btn.setAttribute("aria-label", title);
          btn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            onClick(btn);
          });
          return btn;
        };

        bar.appendChild(
          mkBtn("放大", "放大查看代码", "mdm-code-zoom", () => {
            if (typeof window.__mdmOpenCodeLightbox === "function") {
              window.__mdmOpenCodeLightbox(pre);
            } else {
              toast("放大预览未就绪，请刷新页面");
            }
          })
        );
        bar.appendChild(
          mkBtn("下载", "下载这段代码", "mdm-code-dl", () => {
            const text = codeBlockPlainText(pre);
            if (!text.trim()) {
              toast("代码为空");
              return;
            }
            const ext = F.codeExt(pre.querySelector("code")?.className);
            downloadBlob(new Blob([text], { type: "text/plain;charset=utf-8" }), `code.${ext}`);
            toast(`已下载 code.${ext}`);
          })
        );
        bar.appendChild(
          mkBtn("复制", "复制这段代码", "mdm-copy-code", async (btn) => {
            const ok = await copyText(codeBlockPlainText(pre));
            btn.textContent = ok ? "已复制" : "失败";
            window.setTimeout(() => {
              btn.textContent = "复制";
            }, 1200);
            toast(ok ? "已复制代码" : "复制失败");
          })
        );
        pre.appendChild(bar);
      });
    }

    /** 表格：放大 / 下载（CSV · HTML），与代码/图表同款 */
    function addTableToolbars() {
      if (!els.preview) return;
      els.preview.querySelectorAll("table").forEach((table) => {
        if (table.closest(".mdm-table-wrap")) return;
        const wrap = document.createElement("div");
        wrap.className = "mdm-table-wrap";
        table.parentNode?.insertBefore(wrap, table);
        wrap.appendChild(table);

        const bar = document.createElement("div");
        bar.className = "mdm-table-toolbar";
        bar.setAttribute("data-html2canvas-ignore", "true");
        const mkBtn = (label, title, cls, onClick) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `ghost-btn mdm-table-btn ${cls || ""}`.trim();
          btn.textContent = label;
          btn.title = title;
          btn.setAttribute("aria-label", title);
          btn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            onClick(btn);
          });
          return btn;
        };
        bar.appendChild(
          mkBtn("放大", "放大查看表格", "mdm-table-zoom", () => {
            if (typeof window.__mdmOpenTableLightbox === "function") {
              window.__mdmOpenTableLightbox(table);
            } else {
              toast("放大预览未就绪，请刷新页面");
            }
          })
        );
        bar.appendChild(
          mkBtn("下载", "下载表格（CSV）", "mdm-table-dl", () => {
            const csv = F.tableCsv(table);
            if (!csv.trim()) {
              toast("表格为空");
              return;
            }
            downloadBlob(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }), "table.csv");
            toast("已下载 table.csv");
          })
        );
        bar.appendChild(
          mkBtn("HTML", "下载表格为 HTML", "mdm-table-dl-html", async () => {
            try {
              downloadBlob(new Blob([await F.tableHtml(table, KATEX_BASE)], { type: "text/html;charset=utf-8" }), "table.html");
              toast("已下载 table.html");
            } catch (err) {
              toast(`下载失败：${err.message || err}`);
            }
          })
        );
        wrap.appendChild(bar);
      });
    }

    /** 超大文档：仍默认渲染（不再卡「仍然渲染一次」）；仅拉长去抖并弱化小地图 */
    const LARGE_DOC_CHARS = 120000;
    function schedulePreview() {
      window.clearTimeout(state.previewTimer);
      // 按文档大小自适应去抖：长文渲染更贵，延长等待
      const len = state.view?.state?.doc ? state.view.state.doc.length : 0;
      const delay = len > LARGE_DOC_CHARS ? 1100 : len > 20000 ? 700 : len > 8000 ? 450 : 260;
      state.previewTimer = window.setTimeout(() => {
        if (state.viewMode === "edit") {
          state.previewStale = true; // 纯编辑模式不渲染预览，切回分屏/预览时再补
          renderOutline(); // 大纲走源码解析，编辑时仍实时更新
          return;
        }
        state.previewStale = false;
        renderPreview();
        renderOutline();
      }, delay);
    }

    let previewPaintSeq = 0;
    let previewRenderGen = 0;
    let previewWaiters = [];
    function notifyPreviewReady() {
      const waiters = previewWaiters;
      previewWaiters = [];
      for (const fn of waiters) fn();
    }
    function waitPreviewReady() {
      if (state.viewMode === "edit" || !state.previewStale) return Promise.resolve();
      return new Promise((resolve) => previewWaiters.push(resolve));
    }
    function cancelDeferredPreview() {
      previewPaintSeq += 1;
      window.clearTimeout(state.previewTimer);
    }
    /** 复制 / 锚点跳转前若预览还没跟上，立刻补渲 */
    function ensurePreviewRendered() {
      if (!els.preview) return;
      if (!state.previewStale && els.preview.childElementCount) return;
      cancelDeferredPreview();
      state.previewStale = false;
      renderPreview();
      renderOutline();
      notifyPreviewReady();
    }
    /**
     * 切换文档后：先让标题/列表/编辑器画出来，再渲染预览。
     * 纯编辑模式预览是隐藏的，长文同步渲染会把切换卡住。
     */
    function scheduleOpenPreview() {
      cancelDeferredPreview();
      previewRenderGen += 1; // 立刻作废上一篇还在排队的图表，避免切换后预览被旧图堵住
      const seq = previewPaintSeq;
      const opened = openSeq;
      if (state.viewMode === "edit") {
        state.previewStale = true;
        if (els.preview) els.preview.replaceChildren();
        notifyPreviewReady();
        return;
      }
      state.previewStale = true;
      if (els.preview) {
        const hint = document.createElement("p");
        hint.className = "hint tight mdm-preview-pending";
        hint.textContent = "正在渲染预览…";
        els.preview.replaceChildren(hint);
      }
      const run = () => {
        if (seq !== previewPaintSeq || opened !== openSeq) return;
        if (state.viewMode === "edit") {
          state.previewStale = true;
          notifyPreviewReady();
          return;
        }
        state.previewStale = false;
        renderPreview();
        renderOutline();
        notifyPreviewReady();
      };
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          if (seq !== previewPaintSeq) return;
          const len = state.view?.state?.doc ? state.view.state.doc.length : 0;
          if (len > 8000) window.setTimeout(run, 0);
          else run();
        });
      });
    }

    function renderPreview(_force) {
      if (!els.preview) return;
      const gen = ++previewRenderGen;
      const src = getEditorText();
      // 含公式且 KaTeX 尚未加载：按需加载后重渲一次（避免开工具就下载 KaTeX）
      if (!katexReady && !window.markdownItKatex && /\$[^$\n]+\$|\$\$[\s\S]*?\$\$|(?:```|~~~)[ \t]*math\b/i.test(src)) {
        void ensureKatex().then((ok) => {
          if (ok && gen === previewRenderGen) renderPreview();
        });
      }
      els.preview.replaceChildren(F.parkRelativeAssets(renderMarkdown(src), isRelativeRef));
      els.preview.querySelectorAll("a[href]").forEach((a) => {
        const href = a.getAttribute("href") || "";
        if (href.startsWith("#")) return;
        a.setAttribute("target", "_blank");
        a.setAttribute("rel", "noopener noreferrer");
      });
      applyTaskLists(els.preview);
      applyHeadingAnchors(els.preview);
      F.noteUnsupportedCharts(els.preview);
      addSvgFigures();
      refreshOutlineHeads();
      scheduleDocStats();
      const finishChrome = () => {
        if (gen !== previewRenderGen || !els.preview) return;
        addCodeCopyButtons();
        addTableToolbars();
        void resolvePreviewAssets();
        void renderMermaidBlocks(gen);
      };
      // 长文先把正文铺上，按钮/图片/图表下一帧再补，避免切换后预览长时间空白
      if (src.length > 20000) window.requestAnimationFrame(finishChrome);
      else finishChrome();
    }

    function fmtWhen(ts) {
      const t = Number(ts) || 0;
      if (!t) return "";
      const d = Date.now() - t;
      if (d < 60000) return "刚刚";
      if (d < 3600000) return `${Math.floor(d / 60000)} 分钟前`;
      if (d < 86400000) return `${Math.floor(d / 3600000)} 小时前`;
      if (d < 7 * 86400000) return `${Math.floor(d / 86400000)} 天前`;
      const dt = new Date(t);
      return `${dt.getMonth() + 1}-${dt.getDate()}`;
    }

    function updateDocStats(src, sel) {
      if (!els.docStats) return;
      const s = String(src || "");
      const chars = s.length;
      const words = (s.match(/[\u4e00-\u9fa5]|[A-Za-z0-9_'-]+/g) || []).length;
      const lines = s ? s.split("\n").length : 0;
      const selN = sel && sel.to > sel.from ? sel.to - sel.from : 0;
      const mins = words ? Math.max(1, Math.round(words / 300)) : 0;
      els.docStats.textContent = `${words} 词 · ${chars} 字符 · ${lines} 行${
        mins ? ` · 约 ${mins} 分钟` : ""
      }${selN ? ` · 选中 ${selN} 字符` : ""}`;
    }

    let statsTimer = 0;
    /** 长文每次按键/切换都跑全文词数会卡住；合并到下一小段再算 */
    function scheduleDocStats() {
      window.clearTimeout(statsTimer);
      statsTimer = window.setTimeout(() => {
        const view = state.view;
        if (!view) return;
        updateDocStats(view.state.doc.toString(), view.state.selection.main);
      }, 120);
    }

    // ---- 本地资源（图片/视频/音频/附件，存在所选文件夹里，相对路径引用） ----
    /** 库内路径 → blob URL */
    const assetUrlCache = new Map();
    /** 「文档路径\n引用原文」→ 库内路径：重渲时能立刻换上，图片不闪 */
    const assetPathCache = new Map();
    /** 换库后同名路径是另一张图，缓存必须作废 */
    function clearAssetCache() {
      for (const url of assetUrlCache.values()) URL.revokeObjectURL(url);
      assetUrlCache.clear();
      assetPathCache.clear();
    }
    function blobToDataUrl(blob) {
      return new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ""));
        r.onerror = () => reject(r.error);
        r.readAsDataURL(blob);
      });
    }
    const docPaths = () => new Set((state.index.items || []).map((x) => x.fileName).filter(Boolean));
    /** 正文里的 .md 链接 → 库里那篇 */
    function findDocByRef(docPath, ref, paths = docPaths()) {
      const hit = MP.matchDocRef(docPath, ref, paths);
      return hit ? state.index.items.find((x) => x.fileName === hit) : null;
    }
    const currentDocPath = () => findItem(state.currentId)?.fileName || "";

    function parseTableAt(lines, idx) {
      return MP.parseTableAt ? MP.parseTableAt(lines, idx) : null;
    }
    function buildTable(grid, opts) {
      if (MP.buildTable) return MP.buildTable(grid, opts);
      const rows = (grid || []).map((r) => [...r]);
      if (!rows.length) return "";
      const cols = Math.max(...rows.map((r) => r.length), 1);
      for (const r of rows) while (r.length < cols) r.push("");
      return (
        `| ${rows[0].join(" | ")} |\n` +
        `| ${Array.from({ length: cols }, () => "---").join(" | ")} |\n` +
        rows
          .slice(1)
          .map((r) => `| ${r.join(" | ")} |`)
          .join("\n")
      );
    }
    /** 改名后同步其它文档里的引用（当前文档若未保存则直接改编辑器，避免覆盖编辑） */
    async function updateIncomingRefsBatch(pairs) {
      const list = (pairs || []).filter((p) => p && p[0] && p[1] && p[0] !== p[1]);
      if (!list.length) return 0;
      // 同名消歧要看改名前有哪些文档
      const before = docPaths();
      for (const [o, n] of list) {
        before.delete(n);
        before.add(o);
      }
      const retarget = (it, text) => {
        const own = list.find(([, n]) => n === it.fileName)?.[0] || it.fileName;
        return list.reduce(
          (acc, [o, n]) => {
            const rr = MP.replaceDocRefs(acc.text, o, n, own, before);
            return { text: rr.text, count: acc.count + rr.count };
          },
          { text, count: 0 }
        );
      };
      let updated = 0;
      // 当前这篇改编辑器里的正文，随保存一起落盘；直接写文件会和正在编辑的内容打架
      const cur = findItem(state.currentId);
      const mine = cur && !cur.unsaved ? retarget(cur, getEditorText()) : null;
      if (mine?.count) {
        const wasClean = !state.dirty;
        setEditorText(mine.text);
        state.dirty = true;
        updateSaveBtn();
        renderPreview();
        if (wasClean || state.autosave) void saveCurrent({ silent: true }); // 不能等：这里可能就在保存流程里
        updated += 1;
      }
      // 其余以磁盘为准（缓存可能落后于外部编辑器）；并行读，大库也不用等太久
      const others = (state.index.items || []).filter((it) => it !== cur && !it.unsaved);
      const hits = [];
      let next = 0;
      const scan = async () => {
        while (next < others.length) {
          const it = others[next++];
          const fm = parseFrontMatter(await readDocText(it).catch(() => ""));
          const out = retarget(it, fm.body);
          if (out.count) hits.push({ it, fm, text: out.text });
        }
      };
      await Promise.all(Array.from({ length: 8 }, scan));
      for (const { it, fm, text } of hits) {
        try {
          await writeDocText(it, fm.head ? buildFrontMatterBlock({ ...it, fmHead: fm.head }, text) : text);
          state.bodyCache.set(it.id, text);
          state.persistedIdx.delete(it.id);
          refsCache.delete(it.id);
          it.updatedAt = Date.now();
          updated += 1;
          if (it.id === state.currentId && !state.dirty) void openDoc(it.id); // 扫描期间刚被打开：换成改好的
        } catch (_) {}
      }
      return updated;
    }

    function updateIncomingRefs(oldName, newName) {
      return updateIncomingRefsBatch([[oldName, newName]]);
    }

    /** 快捷键帮助（弹窗，读取当前自定义键位） */
    function fmtKey(k) {
      return String(k || "")
        .replace(/^Mod-/i, "Ctrl/⌘ + ")
        .replace(/^Ctrl-/i, "Ctrl + ")
        .replace(/^Alt-/i, "Alt + ")
        .replace(/^Shift-/i, "Shift + ")
        .toUpperCase();
    }
    function openShortcutHelp() {
      const k = state.keys || {};
      const rows = [
        ["Ctrl/⌘ + S", "保存"],
        [fmtKey(k.bold || "Mod-b"), "加粗"],
        [fmtKey(k.italic || "Mod-i"), "斜体"],
        [fmtKey(k.link || "Mod-k"), "插入链接"],
        ["Ctrl/⌘ + F", "文档内查找 / 替换"],
        ["Ctrl/⌘ + Z", "撤销（焦点在列表时 = 撤销删除）"],
        ["双击列表项", "重命名"],
        ["右键列表项", "更多：用阅读页打开 / 打开位置 / 复制路径 / 置顶 / 导出 / 删除"],
        ["Ctrl/⌘ + 单击", "多选（批量操作）"],
        ["↑ / ↓", "列表导航"],
      ];
      const box = els.modalBox;
      box.innerHTML =
        `<div class="mdm-modal-head"><strong>快捷键</strong><button type="button" class="ghost-btn" data-mdl="close">关闭</button></div>` +
        `<table class="mdm-keys"><tbody>` +
        rows
          .map(
            ([a, b]) =>
              `<tr><td class="mdm-key mono">${escapeHtml(a)}</td><td>${escapeHtml(b)}</td></tr>`
          )
          .join("") +
        `</tbody></table>`;
      els.modal.hidden = false;
      els.modal.onclick = (e) => {
        if (e.target === els.modal) closeModal();
      };
      box.onclick = (e) => {
        if (e.target.closest?.('[data-mdl="close"]')) closeModal();
      };
    }

    /** 评价 / 留言：把 giscus 评论渲染进弹框（页面底部不再挂评论） */
    function openRateModal() {
      const box = els.modalBox;
      box.innerHTML =
        `<div class="mdm-modal-head"><strong>评价 / 留言 · Markdown 文档管理</strong>` +
        `<button type="button" class="ghost-btn" data-mdl="close">关闭</button></div>` +
        `<div class="mdm-rate-host" id="mdm-rate-host"></div>`;
      els.modal.hidden = false;
      els.modal.onclick = (e) => {
        if (e.target === els.modal) closeModal();
      };
      box.onclick = (e) => {
        if (e.target.closest?.('[data-mdl="close"]')) closeModal();
      };
      try {
        window.DevToolsGiscus?.mountInto?.(box.querySelector("#mdm-rate-host"), "mdm");
      } catch (_) {}
    }

    /** #2 表格可视化编辑（光标所在表格 → 网格弹窗） */
    /** @type {{ stop: () => void } | null} */
    let pandocProgressCtl = null;

    function closeModal() {
      try {
        pandocProgressCtl?.stop?.();
      } catch (_) {}
      pandocProgressCtl = null;
      if (!els.modal) return;
      els.modal.hidden = true;
      els.modalBox.innerHTML = "";
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && els.modal && !els.modal.hidden) closeModal();
    });
    document.addEventListener("keydown", (e) => {
      if (!panelActive() || !(e.ctrlKey || e.metaKey) || e.shiftKey || String(e.key).toLowerCase() !== "z") return;
      const t = e.target;
      if (t && (t.closest?.(".cm-editor") || t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (state.lastDeleted && undoDelete()) e.preventDefault();
    });

    /** 有合并单元格时输出 HTML 表格（Markdown 语法不支持合并） */
    function buildHtmlTable(grid, spans, hidden, align, header) {
      const esc = (s) => escapeHtml(String(s == null ? "" : s));
      const al = (i) => {
        const a = align[i] || "";
        return a ? ` style="text-align:${a}"` : "";
      };
      // 表头行若有 rowspan 跨到正文，thead/tbody 会不合法 → 整体不用 thead
      const headSpansDown = header && spans[0] && spans[0].some((sp, c) => !hidden[0][c] && sp.rs > 1);
      const useHead = header && !headSpansDown;
      const rowHtml = (r) => {
        const cells = [];
        for (let c = 0; c < grid[r].length; c += 1) {
          if (hidden[r] && hidden[r][c]) continue;
          const sp = (spans[r] && spans[r][c]) || { cs: 1, rs: 1 };
          const tag = useHead && r === 0 ? "th" : "td";
          cells.push(
            `<${tag}${sp.cs > 1 ? ` colspan="${sp.cs}"` : ""}${sp.rs > 1 ? ` rowspan="${sp.rs}"` : ""}${al(
              c
            )}>${esc(grid[r][c])}</${tag}>`
          );
        }
        return `<tr>${cells.join("")}</tr>`;
      };
      const head = useHead ? `<thead>${rowHtml(0)}</thead>` : "";
      const bodyRows = [];
      for (let r = useHead ? 1 : 0; r < grid.length; r += 1) bodyRows.push(rowHtml(r));
      return `<table>${head}<tbody>${bodyRows.join("")}</tbody></table>`;
    }

    function openTableEditor() {
      const view = state.view;
      if (!view) return;
      const doc = view.state.doc;
      const pos = view.state.selection.main.head;
      const lineIdx = doc.lineAt(pos).number - 1;
      const t = parseTableAt(doc.toString().split("\n"), lineIdx);
      if (!t) {
        setErr("光标不在表格内：请把光标放到表格任意一行再试");
        return;
      }
      const grid = t.grid.map((r) => [...r]);
      const align = Array.isArray(t.align) ? [...t.align] : [];
      // 合并单元格：Markdown 无此语法 → 有合并时改用 HTML 表格输出
      const spans = grid.map((r) => r.map(() => ({ cs: 1, rs: 1 })));
      const hidden = grid.map((r) => r.map(() => false));
      let sel = { r: 0, c: 0 };
      let header = true;
      const box = els.modalBox;
      const colCount = () => Math.max(...grid.map((r) => r.length), 1);
      const ALIGN_LABEL = { "": "默认", left: "左", center: "中", right: "右" };
      const render = () => {
        box.innerHTML =
          `<div class="mdm-modal-head"><strong>表格编辑</strong><button type="button" class="ghost-btn" data-mdl="close">关闭</button></div>` +
          `<div class="mdm-grid-wrap"><table class="mdm-grid"><tbody>` +
          grid
            .map(
              (row, ri) =>
                `<tr>` +
                row
                  .map(
                    (c, ci) =>
                      hidden[ri] && hidden[ri][ci]
                        ? ""
                        : `<td${spans[ri][ci].cs > 1 ? ` colspan="${spans[ri][ci].cs}"` : ""}${
                            spans[ri][ci].rs > 1 ? ` rowspan="${spans[ri][ci].rs}"` : ""
                          }${sel.r === ri && sel.c === ci ? ' class="is-sel"' : ""}><input data-r="${ri}" data-c="${ci}" value="${escapeHtml(c)}"${
                            ri === 0 && header ? ' class="is-head"' : ""
                          } />` +
                          (ri === 0 && header
                            ? `<select class="mdm-align-sel" data-align="${ci}">` +
                              ["", "left", "center", "right"]
                                .map(
                                  (v) =>
                                    `<option value="${v}"${(align[ci] || "") === v ? " selected" : ""}>${
                                      ALIGN_LABEL[v]
                                    }</option>`
                                )
                                .join("") +
                              `</select>`
                            : "") +
                          `</td>`
                  )
                  .join("") +
                `</tr>`
            )
            .join("") +
          `</tbody></table></div>` +
          `<div class="mdm-modal-foot">` +
          `<button type="button" class="ghost-btn" data-mdl="addrow">+ 行</button>` +
          `<button type="button" class="ghost-btn" data-mdl="delrow">- 行</button>` +
          `<button type="button" class="ghost-btn" data-mdl="addcol">+ 列</button>` +
          `<button type="button" class="ghost-btn" data-mdl="delcol">- 列</button>` +
          `<label class="mdm-hdr-toggle"><input type="checkbox" id="mdm-tbl-header"${
            header ? " checked" : ""
          } /> 首行为表头</label>` +
          `<button type="button" class="ghost-btn" data-mdl="merge-right">合并右</button>` +
          `<button type="button" class="ghost-btn" data-mdl="merge-down">合并下</button>` +
          `<button type="button" class="ghost-btn" data-mdl="unmerge">拆分</button>` +
          `<button type="button" class="primary-btn" data-mdl="ok">确定</button>` +
          `</div>`;
      };
      const collect = () => {
        box.querySelectorAll("input[data-r]").forEach((inp) => {
          const r = Number(inp.dataset.r);
          const c = Number(inp.dataset.c);
          if (grid[r]) grid[r][c] = inp.value;
        });
        box.querySelectorAll("select[data-align]").forEach((sel) => {
          align[Number(sel.dataset.align)] = sel.value;
        });
        const cb = box.querySelector("#mdm-tbl-header");
        if (cb) header = Boolean(cb.checked);
      };
      // 选中单元格（合并/拆分以它为基准）
      box.addEventListener("focusin", (e) => {
        const inp = e.target.closest?.("input[data-r]");
        if (inp) sel = { r: Number(inp.dataset.r), c: Number(inp.dataset.c) };
      });
      const mergeRight = () => {
        const { r, c } = sel;
        if (hidden[r]?.[c]) return;
        let j = c + 1;
        while (j < grid[r].length && hidden[r][j]) j += 1;
        if (j >= grid[r].length) return;
        spans[r][c].cs += spans[r][j].cs;
        grid[r][c] = `${grid[r][c]} ${grid[r][j]}`.trim();
        hidden[r][j] = true;
      };
      const mergeDown = () => {
        const { r, c } = sel;
        if (hidden[r]?.[c]) return;
        let k = r + 1;
        while (k < grid.length && hidden[k][c]) k += 1;
        if (k >= grid.length) return;
        spans[r][c].rs += spans[k][c].rs;
        grid[r][c] = `${grid[r][c]} ${grid[k][c]}`.trim();
        hidden[k][c] = true;
      };
      const unmerge = () => {
        const { r, c } = sel;
        if (hidden[r]?.[c]) return;
        const sp = spans[r][c];
        for (let i = r; i < r + sp.rs; i += 1) {
          for (let j = c; j < c + sp.cs; j += 1) {
            if (i === r && j === c) continue;
            hidden[i][j] = false;
          }
        }
        sp.cs = 1;
        sp.rs = 1;
      };
      render();
      els.modal.hidden = false;
      els.modal.onclick = (e) => {
        if (e.target === els.modal) closeModal();
      };
      box.onclick = (e) => {
        const b = e.target.closest?.("[data-mdl]");
        if (!b) return;
        const act = b.dataset.mdl;
        if (act === "close") return closeModal();
        collect();
        if (act === "addrow") {
          grid.push(new Array(colCount()).fill(""));
          spans.push(new Array(colCount()).fill(null).map(() => ({ cs: 1, rs: 1 })));
          hidden.push(new Array(colCount()).fill(false));
        } else if (act === "delrow") {
          if (grid.length > 1) {
            grid.pop();
            spans.pop();
            hidden.pop();
          }
        } else if (act === "addcol") {
          grid.forEach((r) => r.push(""));
          align.push("");
          spans.forEach((r) => r.push({ cs: 1, rs: 1 }));
          hidden.forEach((r) => r.push(false));
        } else if (act === "delcol") {
          if (colCount() > 1) {
            grid.forEach((r) => r.pop());
            align.pop();
            spans.forEach((r) => r.pop());
            hidden.forEach((r) => r.pop());
          }
        } else if (act === "merge-right") {
          mergeRight();
        } else if (act === "merge-down") {
          mergeDown();
        } else if (act === "unmerge") {
          unmerge();
        } else if (act === "ok") {
          const hasMerge = spans.some((row, ri) => row.some((sp, ci) => !hidden[ri][ci] && (sp.cs > 1 || sp.rs > 1)));
          const insert = hasMerge ? buildHtmlTable(grid, spans, hidden, align, header) : buildTable(grid, { align, header });
          view.dispatch({
            changes: {
              from: doc.line(t.start + 1).from,
              to: doc.line(t.end + 1).to,
              insert,
            },
          });
          closeModal();
          toast("表格已更新");
          return;
        }
        render();
      };
    }

    async function readAssetBlob(rel) {
      const parts = String(rel || "").split("/").filter((p) => p && p !== ".");
      if (!parts.length) throw new Error("空路径");
      const clean = parts.join("/");
      if (state.mode === "dir" && state.dirHandle) {
        let dir = state.dirHandle;
        for (let i = 0; i < parts.length - 1; i++) dir = await dir.getDirectoryHandle(parts[i]);
        const fh = await dir.getFileHandle(parts[parts.length - 1]);
        return await fh.getFile();
      }
      const rec = await idbGet("assets", clean);
      if (!rec) throw new Error("找不到资源");
      return rec instanceof Blob ? rec : new Blob([rec]);
    }
    function isRelativeRef(v) {
      return MP.isRelativeRef
        ? MP.isRelativeRef(v)
        : Boolean(v) && !/^(https?:|data:|blob:|#|mailto:|tel:|\/\/)/i.test(v);
    }
    /**
     * 正文引用 → 库内文件：先按文档所在目录，再按库根。
     * @returns {Promise<{ path: string, blob: Blob }|null>}
     */
    async function readRefBlob(docPath, ref) {
      for (const path of MP.resolveRefCandidates(docPath, ref)) {
        try {
          return { path, blob: await readAssetBlob(path) };
        } catch (_) {
          /* 试下一个候选 */
        }
      }
      return null;
    }

    function setAssetUrl(el, path) {
      const isLink = el.tagName === "A";
      el.setAttribute(isLink ? "href" : "src", assetUrlCache.get(path));
      el.setAttribute("data-mdm-asset", path);
      if (!isLink) return;
      el.setAttribute("download", MP.baseOfPath(path));
      el.setAttribute("target", "_blank");
      el.setAttribute("rel", "noopener noreferrer");
    }

    async function resolvePreviewAssets() {
      if (!state.mode || !els.preview) return;
      const docPath = currentDocPath();
      const paths = docPaths();
      const pending = [];
      for (const el of els.preview.querySelectorAll("[data-md-ref]")) {
        const ref = el.getAttribute("data-md-ref");
        const target = el.tagName === "A" && /\.(md|markdown)$/i.test(ref.replace(/[?#].*$/, "")) && findDocByRef(docPath, ref, paths);
        if (target) {
          el.setAttribute("data-mdm-open", target.id);
          el.setAttribute("href", "#");
          el.removeAttribute("target");
          continue;
        }
        const known = assetPathCache.get(`${docPath}\n${ref}`);
        if (known && assetUrlCache.has(known)) setAssetUrl(el, known);
        else pending.push({ el, ref });
      }
      await Promise.all(
        pending.map(async ({ el, ref }) => {
          const hit = await readRefBlob(docPath, ref);
          if (hit) {
            if (!assetUrlCache.has(hit.path)) assetUrlCache.set(hit.path, URL.createObjectURL(hit.blob));
            assetPathCache.set(`${docPath}\n${ref}`, hit.path);
            setAssetUrl(el, hit.path);
          } else if (el.tagName === "IMG") {
            el.classList.add("mdm-img-missing");
            el.alt = el.alt || `图片缺失：${MP.decodeRef(ref)}`;
          }
        })
      );
      // 只淘汰当前预览没在用的：正在显示的图还要放大、下载
      if (assetUrlCache.size > 80) {
        const inUse = new Set([...els.preview.querySelectorAll("[data-mdm-asset]")].map((el) => el.getAttribute("data-mdm-asset")));
        for (const [path, url] of [...assetUrlCache]) {
          if (assetUrlCache.size <= 80) break;
          if (inUse.has(path)) continue;
          URL.revokeObjectURL(url);
          assetUrlCache.delete(path);
        }
      }
    }
    // 图片在外部被改过：旧 blob 会加载失败，重读一次
    els.preview?.addEventListener(
      "error",
      (e) => {
        const el = e.target;
        const path = el?.getAttribute?.("data-mdm-asset");
        if (!path || el.dataset.mdmRetried) return;
        el.dataset.mdmRetried = "1";
        assetUrlCache.delete(path);
        readAssetBlob(path).then(
          (blob) => {
            assetUrlCache.set(path, URL.createObjectURL(blob));
            setAssetUrl(el, path);
          },
          () => el.classList.add("mdm-img-missing")
        );
      },
      true
    );

    async function inlineAssetsForExport(html, docPath) {
      if (!state.mode) return html;
      let root;
      try {
        root = new DOMParser().parseFromString(`<div id="__mdmroot">${html}</div>`, "text/html").getElementById("__mdmroot");
      } catch (_) {
        return html;
      }
      if (!root) return html;
      for (const el of [...root.querySelectorAll("img, video, audio, source, a[href]")]) {
        const attr = el.tagName === "A" ? "href" : "src";
        const v = el.getAttribute(attr) || "";
        if (!isRelativeRef(v)) continue;
        const hit = await readRefBlob(docPath, v);
        if (!hit || hit.blob.size > 12 * 1024 * 1024) continue; // 过大不内联
        el.setAttribute(attr, await blobToDataUrl(hit.blob));
      }
      return root.innerHTML;
    }

    // ---- Mermaid（按需懒加载，5MB+ 只在出现 mermaid 代码块时加载） ----
    let mermaidLoading = null;
    async function ensureMermaidLib() {
      if (window.mermaid) return true;
      try {
        if (!mermaidLoading) mermaidLoading = window.DevToolsLazy?.loadVendor?.("mermaid");
        await mermaidLoading;
      } catch (_) {
        mermaidLoading = null; // 下次再试，别因一次断网永远画不出
        return false;
      }
      return Boolean(window.mermaid);
    }
    /** 离屏测量容器：传给 mermaid.render 第三参，避免临时 SVG 挂到 document.body（底部闪条根因） */
    let mermaidStage = null;

    function ensureMermaidStage() {
      if (!document.body) return null;
      if (mermaidStage?.isConnected) {
        const pw = els.preview?.clientWidth || 0;
        if (pw > 40) mermaidStage.style.width = `${pw}px`;
        return mermaidStage;
      }
      const el = document.createElement("div");
      el.id = "mdm-mermaid-stage";
      el.setAttribute("aria-hidden", "true");
      el.setAttribute("data-mdm-mermaid-stage", "1");
      const pw = els.preview?.clientWidth || 0;
      el.style.cssText =
        "position:absolute;left:-10000px;top:0;width:" +
        (pw > 40 ? pw : 960) +
        "px;overflow:hidden;opacity:0;pointer-events:none;";
      document.body.appendChild(el);
      mermaidStage = el;
      return el;
    }

    function clearMermaidStage() {
      if (!mermaidStage) return;
      try {
        mermaidStage.innerHTML = "";
      } catch (_) {}
    }

    /** Mermaid 失败时偶发往 body 塞「Syntax error…」SVG；清掉残留（正式图在预览区内不动） */
    function scrubMermaidErrorArtifacts(renderId) {
      try {
        if (renderId) {
          document.getElementById(`d${renderId}`)?.remove();
          document.getElementById(renderId)?.remove();
        }
      } catch (_) {}
      try {
        document.querySelectorAll('svg[aria-roledescription="error"]').forEach((el) => {
          if (els.preview?.contains(el)) return;
          el.remove();
        });
        document.querySelectorAll("body > svg, body > div > svg").forEach((el) => {
          if (els.preview?.contains(el)) return;
          if (el.closest?.("[data-mdm-mermaid-stage]")) return;
          const t = el.textContent || "";
          const id = String(el.id || "");
          if (
            (/Syntax error in text/i.test(t) && /mermaid version/i.test(t)) ||
            /^mmd/i.test(id) ||
            /^dmmd/i.test(id)
          ) {
            el.remove();
          }
        });
      } catch (_) {}
      clearMermaidStage();
    }

    function markMermaidBlockError(pre, err, source, kind) {
      if (!pre) return;
      pre.classList.add("mdm-mermaid-error");
      // tip 插在 pre 前面，不要用 pre.querySelector（会找不到并叠多层）
      let tip = pre.previousElementSibling;
      if (!tip?.classList?.contains("mdm-mermaid-err-tip")) {
        tip = document.createElement("p");
        tip.className = "hint tight mdm-mermaid-err-tip";
        pre.insertAdjacentElement("beforebegin", tip);
      }
      tip.textContent = `图表没画出来：${F.chartErrorHint(kind, err, source)}`;
    }

    function clearMermaidBlockError(pre) {
      if (!pre) return;
      pre.classList.remove("mdm-mermaid-error");
      const tip = pre.previousElementSibling;
      if (tip?.classList?.contains("mdm-mermaid-err-tip")) tip.remove();
    }

    /** 图表容器 → Mermaid 源码：切主题时按源码重画 */
    const chartSource = new WeakMap();

    /** 图表角标「放大 / 下载」：不抢正文双击选词 / 划词复制 */
    function decorateMermaidDiv(div) {
      if (!div) return;
      if (!div.querySelector(".mdm-mermaid-zoom")) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ghost-btn mdm-mermaid-zoom";
        btn.setAttribute("data-html2canvas-ignore", "true");
        btn.setAttribute("aria-label", "放大图表");
        btn.textContent = "放大";
        div.appendChild(btn);
      }
      if (!div.querySelector(".mdm-mermaid-dl")) {
        const dl = document.createElement("button");
        dl.type = "button";
        dl.className = "ghost-btn mdm-mermaid-dl";
        dl.setAttribute("data-html2canvas-ignore", "true");
        dl.setAttribute("aria-label", "下载图表 SVG");
        dl.textContent = "下载";
        div.appendChild(dl);
      }
    }

    /** 文档里直接写的 <svg>：和图表一样能放大、下载 */
    function addSvgFigures() {
      F.inlineSvgFigures(els.preview).forEach((svg) => {
        const div = document.createElement("div");
        div.className = "mdm-mermaid mdm-svg-figure";
        svg.replaceWith(div);
        div.appendChild(svg);
        decorateMermaidDiv(div);
      });
    }

    function mountMermaidFigure(pre, svgHtml, chart, scheme) {
      const div = document.createElement("div");
      div.className = "mdm-mermaid";
      div.dataset.scheme = scheme;
      div.dataset.chart = chart.kind;
      div.innerHTML = svgHtml;
      chartSource.set(div, chart);
      decorateMermaidDiv(div);
      pre.replaceWith(div);
      return div;
    }

    async function renderMermaidBlocks(gen = previewRenderGen) {
      if (!els.preview) return;
      const blocks = F.chartBlocks(els.preview);
      if (!blocks.length) {
        scrubMermaidErrorArtifacts("");
        return;
      }
      const scheme = F.pageScheme();
      // 源码和明暗都没变就直接用缓存，避免每次编辑重渲所有图表
      const pending = [];
      for (const { pre, ...chart } of blocks) {
        const cached = state.mermaidCache.get(chartKey(chart, scheme));
        if (cached) mountMermaidFigure(pre, cached, chart, scheme);
        else pending.push({ pre, chart });
      }
      for (const { pre, chart } of pending) {
        if (gen !== previewRenderGen) return;
        if (!pre.isConnected) continue; // 已被下一次重渲换掉
        try {
          const svg = await drawMermaid(chart.source, scheme, chart, gen);
          if (!svg) continue;
          if (gen !== previewRenderGen || !pre.isConnected) continue;
          clearMermaidBlockError(pre);
          mountMermaidFigure(pre, svg, chart, scheme);
        } catch (err) {
          if (pre.isConnected) markMermaidBlockError(pre, err, chart.source, chart.kind);
        }
        await new Promise((r) => window.requestAnimationFrame(r));
      }
      // 画的途中切了主题：补一次
      if (gen === previewRenderGen) await recolorCharts();
    }

    let mermaidQueue = Promise.resolve();
    /** 逐张排队：mermaid.initialize 是全局的，预览与导出并发会串主题 */
    const chartKey = ({ kind, lang, source }, scheme) => (kind === "mermaid" ? `${scheme}::${source}` : `${scheme}::${kind}/${lang}::${kind === "plantuml" ? currentDocPath() + "::" : ""}${source}`);
    function drawMermaid(source, scheme, chart = { kind: "mermaid", lang: "mermaid", source }, previewGen) {
      const job = mermaidQueue.then(async () => {
        if (previewGen != null && previewGen !== previewRenderGen) return "";
        const key = chartKey(chart, scheme);
        const cached = state.mermaidCache.get(key);
        if (cached) return cached;
        if (!F.usesMermaid(chart.kind)) {
          const out = await F.renderChart(chart.kind, source, scheme, els.preview?.clientWidth, chart.lang, {
            docPath: currentDocPath(),
            read: (ref, from) => readRefBlob(from || currentDocPath(), ref),
          });
          state.mermaidCache.set(key, out);
          if (state.mermaidCache.size > 80) state.mermaidCache.delete(state.mermaidCache.keys().next().value);
          return out;
        }
        if (!(await ensureMermaidLib())) throw new Error("Mermaid 未加载，请检查网络后刷新");
        const { src, restore } = F.prepareMermaid(F.mermaidSource(chart.kind, source));
        const id = `mmd${Math.random().toString(36).slice(2, 9)}`;
        const stage = ensureMermaidStage();
        // suppressErrorRendering：禁止把「Syntax error… mermaid version」大图插到页面底部
        window.mermaid.initialize(F.mermaidConfig(scheme));
        try {
          // 第三参 container：在离屏 stage 内测量，根治 body 全宽临时 SVG 闪底栏
          const { svg } = await window.mermaid.render(id, src, stage);
          if (!svg || /Syntax error in text/i.test(svg)) throw new Error("图表语法有误");
          const out = restore(svg);
          state.mermaidCache.set(key, out);
          if (state.mermaidCache.size > 80) state.mermaidCache.delete(state.mermaidCache.keys().next().value);
          return out;
        } finally {
          scrubMermaidErrorArtifacts(id);
        }
      });
      mermaidQueue = job.catch(() => {});
      return job;
    }

    /** 站点主题换了明暗：预览里的图表重画，否则深色线条留在浅底上看不见 */
    async function recolorCharts() {
      for (const div of els.preview?.querySelectorAll(".mdm-mermaid") || []) {
        const scheme = F.pageScheme();
        const source = chartSource.get(div);
        if (!source || div.dataset.scheme === scheme) continue;
        try {
          const svg = await drawMermaid(source.source, scheme, source);
          const old = div.querySelector("svg");
          if (!div.isConnected || !old || F.pageScheme() !== scheme) continue;
          const box = document.createElement("div");
          box.innerHTML = svg;
          old.replaceWith(box.firstElementChild);
          div.dataset.scheme = scheme;
        } catch (_) {}
      }
    }

    // ---- 编辑器内插入资源：图片/视频/音频/任意文件 → 存到 assets/ → 插入对应 Markdown ----
    async function saveAsset(file) {
      file = await maybeCompressImage(file);
      const ext = (String(file.name || "file").split(".").pop() || "bin").toLowerCase();
      const base = slugify(String(file.name || "file").replace(/\.[^.]+$/, ""), "file");
      const name = `${Date.now().toString(36)}-${base}.${ext}`;
      const rel = `assets/${name}`;
      if (state.mode === "dir" && state.dirHandle) {
        const dir = await state.dirHandle.getDirectoryHandle("assets", { create: true });
        const fh = await dir.getFileHandle(name, { create: true });
        const w = await fh.createWritable();
        await w.write(file);
        await w.close();
      } else {
        await idbSet("assets", rel, file);
      }
      return { rel };
    }

    function markdownForAsset(file, rel, altOverride) {
      const mime = String(file.type || "");
      const label = String(file.name || rel.split("/").pop() || "文件");
      const noExt = label.replace(/\.[^.]+$/, "");
      if (/^image\//.test(mime) || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(label))
        return `![${altOverride != null ? altOverride : noExt}](${rel})`;
      if (/^video\//.test(mime) || /\.(mp4|webm|mov|m4v|ogv)$/i.test(label)) return `<video src="${rel}" controls playsinline></video>`;
      if (/^audio\//.test(mime) || /\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(label)) return `<audio src="${rel}" controls></audio>`;
      return `[${label}](${rel})`;
    }

    async function maybeCompressImage(file) {
      const on = els.imgCompress ? els.imgCompress.checked : true;
      if (!on || !/^image\//.test(file.type || "")) return file;
      if (/gif|svg/i.test(file.type || "")) return file;
      if (typeof createImageBitmap !== "function") return file;
      try {
        const bmp = await createImageBitmap(file);
        const maxW = 1600;
        if (bmp.width <= maxW && file.size < 800 * 1024) {
          bmp.close?.();
          return file;
        }
        const scale = Math.min(1, maxW / bmp.width);
        const w = Math.max(1, Math.round(bmp.width * scale));
        const h = Math.max(1, Math.round(bmp.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d").drawImage(bmp, 0, 0, w, h);
        bmp.close?.();
        const blob = await new Promise((r) => canvas.toBlob(r, "image/webp", 0.9));
        if (!blob || blob.size >= file.size) return file;
        return new File([blob], String(file.name || "img").replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" });
      } catch (_) {
        return file;
      }
    }

    async function insertAssetFiles(files) {
      const list = [...(files || [])].filter(Boolean);
      if (!list.length) return false;
      const view = state.view;
      if (!view) return false;
      if (!state.mode) {
        setErr("插入文件需要先「选择文件夹」或进入本地存储模式");
        return true;
      }
      const singleImg = list.length === 1 && /^image\//.test(list[0].type || "");
      let alt = null;
      if (singleImg) {
        const dflt = String(list[0].name || "").replace(/\.[^.]+$/, "");
        const got = window.prompt("图片描述（alt，可留空）", dflt);
        alt = got == null ? dflt : got;
      }
      const parts = [];
      for (const f of list) {
        try {
          const a = await saveAsset(f);
          // 子目录里的文档要写成 ../assets/…，在 VS Code / GitHub 里打开才也能显示
          parts.push(markdownForAsset(f, MP.encodeRefPath(MP.relativeRef(currentDocPath(), a.rel)), singleImg ? alt : undefined));
        } catch (err) {
          setErr(`插入失败（${f.name}）：${err.message || err}`);
        }
      }
      if (parts.length) {
        view.dispatch(view.state.replaceSelection(parts.join("\n\n") + "\n"));
        toast(`已插入 ${parts.length} 个`);
      }
      return true;
    }

    function insertTemplate(kind) {
      const view = state.view;
      if (!view) return;
      const sel = view.state.selection.main;
      const selected = view.state.sliceDoc(sel.from, sel.to);
      const tpl = {
        link: () => `[${selected || "文字"}](https://)`,
        code: () => "```\n" + (selected || "") + "\n```",
        table: () => "| 列1 | 列2 | 列3 |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |",
        task: () => (selected ? selected.split("\n").map((l) => `- [ ] ${l}`).join("\n") : "- [ ] "),
        "math-inline": () => `$${selected || ""}$`,
        "math-block": () => `$$\n${selected || ""}\n$$`,
        mermaid: () => "```mermaid\nflowchart TD\n  A[开始] --> B{判断}\n  B -->|是| C[结束]\n```",
        divider: () => "\n---\n",
        date: () => new Date().toLocaleDateString(),
      }[kind];
      if (!tpl) return;
      view.dispatch(view.state.replaceSelection(tpl()));
      // 空的成对符号：光标放到中间，直接接着写
      const inner = { code: 4, "math-inline": 1, "math-block": 3 }[kind];
      if (!selected && inner) view.dispatch({ selection: { anchor: sel.from + inner } });
      view.focus();
    }

    async function listAssetNames() {
      const out = [];
      if (state.mode === "dir" && state.dirHandle) {
        let dir;
        try {
          dir = await state.dirHandle.getDirectoryHandle("assets");
        } catch (_) {
          return out;
        }
        try {
          for await (const [name, handle] of dir.entries()) {
            if (handle.kind === "file") out.push(`assets/${name}`);
          }
        } catch (_) {}
      } else {
        const db = await idbOpen();
        await new Promise((resolve) => {
          const tx = db.transaction("assets", "readonly");
          const req = tx.objectStore("assets").openKeyCursor();
          req.onsuccess = () => {
            const c = req.result;
            if (c) {
              out.push(String(c.key));
              c.continue();
            } else resolve();
          };
          req.onerror = () => resolve();
        });
      }
      return out;
    }

    async function removeAsset(rel) {
      if (state.mode === "dir" && state.dirHandle) {
        const parts = String(rel || "").split("/").filter(Boolean);
        if (!parts.length) return;
        let dir = state.dirHandle;
        for (let i = 0; i < parts.length - 1; i++) dir = await dir.getDirectoryHandle(parts[i]);
        try {
          await dir.removeEntry(parts[parts.length - 1]);
        } catch (_) {}
      } else {
        await idbDel("assets", rel);
      }
    }

    async function cleanOrphanAssets() {
      if (!state.mode) {
        setErr("请先选择文件夹或进入本地存储模式");
        return;
      }
      setSaveStatus("清理中…");
      try {
        // 先把文件夹里没入库的文档收进来，它们引用的图也不能删
        if (state.mode === "dir") await syncFolderIndex();
        const used = new Set();
        const texts = [];
        const unread = [];
        for (const it of state.index.items) {
          if (it.unsaved && it.id !== state.currentId) continue;
          try {
            const text = it.id === state.currentId ? getEditorText() : await readDocText(it);
            texts.push(text);
            for (const ref of MP.collectRawRefs(text)) {
              for (const path of MP.resolveRefCandidates(it.fileName, ref)) used.add(path);
            }
          } catch (_) {
            unread.push(it.title);
          }
        }
        if (unread.length) {
          setErr(`有 ${unread.length} 篇文档读不出来（${unread.slice(0, 3).join("、")}），先不清理，免得误删它们的图片`);
          return;
        }
        // 回收站里的文档还能恢复，它们的图也留着
        for (const t of await listTrash()) texts.push(await readTrashText(t.key).catch(() => ""));
        const all = texts.join("\n");
        const orphans = (await listAssetNames()).filter((path) => {
          if (used.has(path)) return false;
          // 兜底：正文里任何写法提到过这个文件名都算在用
          const base = MP.baseOfPath(path);
          return ![base, encodeURI(base), encodeURIComponent(base), MP.encodeRefPath(base)].some((n) => all.includes(n));
        });
        renderSidebar();
        if (!orphans.length) {
          toast("没有可清理的未引用资源");
          return;
        }
        const names = orphans.slice(0, 12).map((p) => MP.baseOfPath(p)).join("\n");
        const more = orphans.length > 12 ? "\n…" : "";
        if (!window.confirm(`发现 ${orphans.length} 个没有任何文档引用的资源，永久删除？\n\n${names}${more}`)) return;
        for (const n of orphans) await removeAsset(n);
        toast(`已清理 ${orphans.length} 个未引用资源`);
      } catch (err) {
        setErr(`清理失败：${err.message || err}`);
      } finally {
        setSaveStatus("");
      }
    }

    const squash = (s) => String(s || "").replace(/\s+/g, " ").trim();

    /** 索引条目里跟着文件走的字段 */
    function fileFacts(name, file, text) {
      const fm = parseFrontMatter(text);
      return {
        fileName: name,
        title: fm.title || MP.baseOfPath(name).replace(/\.[^.]+$/, ""),
        fmHead: fm.head || "",
        fileMtime: file.lastModified || 0,
        size: file.size,
        excerpt: squash(fm.body).slice(0, 160),
        body: fm.body,
      };
    }

    async function readFileFacts(name) {
      const file = await (await resolveRelFileHandle(name)).getFile();
      return fileFacts(name, file, MP.decodeTextSmart(new Uint8Array(await file.arrayBuffer())));
    }

    /**
     * 外部改名 / 挪目录识别：索引里找不到文件的条目 ↔ 文件夹里没入库的文件。
     * 只认硬证据（正文相同、开头相同、修改时间相同、同名换目录）；宁可当新文档，
     * 也不能把毫不相干的文件安到旧条目上——那样一保存就会把真实文件冲掉。
     */
    async function reconcileRenames(onDisk) {
      const items = state.index.items || [];
      const known = new Set(items.map((x) => x.fileName));
      const fresh = [...onDisk].filter((n) => !known.has(n));
      const missing = new Set(items.filter((it) => it.fileName && !it.unsaved && !onDisk.has(it.fileName)));
      if (!missing.size || !fresh.length) return { renamed: 0, remaining: fresh };
      const facts = new Map();
      for (const name of fresh) {
        const f = await readFileFacts(name).catch(() => null);
        if (f) facts.set(name, f);
      }
      // 证据从硬到软分轮匹配：弱证据不能抢走强证据该认的那篇
      const rules = [
        (it, f) => {
          const cached = state.bodyCache.get(it.id) ?? state.persistedIdx.get(it.id);
          return Boolean(squash(f.body)) && cached != null && squash(parseFrontMatter(cached).body) === squash(f.body);
        },
        (it, f) => f.excerpt.length >= 20 && squash(it.excerpt) === f.excerpt,
        (it, f) => f.fileMtime > 0 && it.fileMtime === f.fileMtime, // 改名不会动修改时间
        (it, f) => MP.baseOfPath(it.fileName) === MP.baseOfPath(f.fileName),
      ];
      const matched = new Set();
      for (const rule of rules) {
        for (const [name, f] of facts) {
          const hits = matched.has(name) ? [] : [...missing].filter((it) => rule(it, f));
          if (hits.length !== 1) continue;
          const [target] = hits;
          missing.delete(target);
          matched.add(name);
          const { body, ...rest } = f;
          // 在外面改了文件名，头部的 title 还是旧的：标题以新文件名为准
          const stem = (p) => MP.baseOfPath(p).replace(/\.[^.]+$/, "");
          if (stem(name) !== stem(target.fileName) && rest.title === target.title) rest.title = stem(name);
          Object.assign(target, rest, { titleSaved: rest.title });
          state.bodyCache.set(target.id, body);
          state.persistedIdx.delete(target.id);
          if (target.id === state.currentId && els.title && !state.dirty) els.title.value = target.title;
        }
      }
      return { renamed: matched.size, remaining: fresh.filter((n) => !matched.has(n)) };
    }

    /**
     * 把文件夹里的 .md（含子目录）同步进索引：认出外部改名，补上没入库的。
     * @returns {Promise<{ added: number, renamed: number }>}
     */
    async function syncFolderIndex(onProgress) {
      const listed = await listLibraryMdRelPaths(state.dirHandle);
      const { renamed, remaining } = await reconcileRenames(new Set(listed));
      remaining.sort((a, b) => a.localeCompare(b, "zh"));
      const found = new Array(remaining.length);
      let next = 0;
      let done = 0;
      const worker = async () => {
        while (next < remaining.length) {
          const i = next++;
          // 读不出（被占用等）也先列出来，点开时再报具体原因；扫描途中被改名 / 删掉的不列
          const facts = await readFileFacts(remaining[i]).catch((err) =>
            err?.name === "NotFoundError" ? null : fileFacts(remaining[i], {}, "")
          );
          if (!facts) continue;
          const { body, ...rest } = facts;
          const at = rest.fileMtime || Date.now();
          found[i] = { id: uid(), ...rest, titleSaved: rest.title, tagIds: [], createdAt: at, updatedAt: at };
          done += 1;
          if (done % 25 === 0) onProgress?.(done, remaining.length);
        }
      };
      await Promise.all(Array.from({ length: 8 }, worker));
      const known = new Set(state.index.items.map((x) => x.fileName));
      const added = found.filter((it) => it && !known.has(it.fileName));
      state.index.items.push(...added);
      if (added.length || renamed) {
        normalizeOrders();
        await saveIndexToStorage();
      }
      return { added: added.length, renamed };
    }

    async function rescanFolder() {
      if (state.mode !== "dir" || !state.dirHandle) {
        setErr("仅「文件夹」模式支持重新扫描");
        return;
      }
      setSaveStatus("扫描文件夹…");
      try {
        const res = await syncFolderIndex((n, total) => setSaveStatus(`扫描文件夹… ${n}/${total}`));
        renderSidebar();
        const parts = [];
        if (res.renamed) parts.push(`识别改名 ${res.renamed} 篇`);
        if (res.added) parts.push(`新增 ${res.added} 篇`);
        toast(parts.length ? `已同步：${parts.join(" · ")}` : "没有变化");
      } catch (err) {
        setErr(`扫描失败：${err.message || err}`);
      } finally {
        setSaveStatus("");
      }
    }

    /** 整库导出：ZIP（mdindex.json + 全部 .md + assets/） */
    /** 打包整库为 ZIP Blob（导出库 / 切换模式迁移共用） */
    async function buildLibraryZip() {
      if (typeof window.JSZip !== "function") await ensureVendor("jszip");
      if (typeof window.JSZip !== "function") throw new Error("ZIP 库未就绪");
      const zip = new window.JSZip();
      const index = indexForSave();
      zip.file(INDEX_FILE, JSON.stringify(index, null, 2));
      const failed = [];
      const files = new Set(await listAssetNames());
      const paths = docPaths();
      for (const it of index.items) {
        try {
          // 备份必须读现存文件：缓存可能是旧的，也不带 front matter
          const text = await readDocText(it);
          zip.file(it.fileName, text);
          // assets/ 之外被引用到的（如 子目录/img/a.png）也要带上
          for (const ref of MP.collectRawRefs(text)) {
            if (MP.resolveRefCandidates(it.fileName, ref).some((p) => files.has(p) || paths.has(p))) continue;
            const hit = await readRefBlob(it.fileName, ref);
            if (hit) files.add(hit.path);
          }
        } catch (_) {
          failed.push(it.title);
        }
      }
      for (const rel of files) {
        try {
          zip.file(rel, await readAssetBlob(rel));
        } catch (_) {
          failed.push(rel);
        }
      }
      return { blob: await zip.generateAsync({ type: "blob" }), failed };
    }

    async function exportLibrary() {
      if (!(await settleCurrent())) return;
      setSaveStatus("打包整库…");
      try {
        const { blob, failed } = await buildLibraryZip();
        downloadBlob(blob, `markdown-library-${Date.now()}.zip`);
        if (failed.length) setErr(`有 ${failed.length} 个文件读不出来，没打进包里：${failed.slice(0, 5).join("、")}`);
        toast(failed.length ? `已导出，但缺 ${failed.length} 个文件` : "整库已导出");
      } catch (err) {
        setErr(`导出库失败：${err.message || err}`);
      } finally {
        setSaveStatus("");
      }
    }

    async function sameBytes(a, b) {
      if (a.size !== b.size) return false;
      const [x, y] = (await Promise.all([a.arrayBuffer(), b.arrayBuffer()])).map((buf) => new Uint8Array(buf));
      return x.every((n, i) => n === y[i]);
    }

    /** 放资源：同路径已有且内容不同就换个名字，绝不覆盖别的文档正在用的图。返回实际路径 */
    async function placeAsset(path, blob) {
      const [, stem, ext = ""] = path.match(/^(.*?)(\.[^./]*)?$/);
      for (let n = 1; ; n += 1) {
        const name = n === 1 ? path : `${stem}-${n}${ext}`;
        const cur = await readAssetBlob(name).catch(() => null);
        if (cur && !(await sameBytes(cur, blob))) continue;
        if (!cur && !(await writeAssetFile(name, blob))) throw new Error(`文件名不可用：${name}`);
        return name;
      }
    }

    /** 整库导入：读取 ZIP，合并文档、标签与资源；同名文档跳过，绝不覆盖现有内容 */
    async function importLibrary(file) {
      if (typeof window.JSZip !== "function") await ensureVendor("jszip");
      if (typeof window.JSZip !== "function") {
        setErr("ZIP 库未就绪");
        return;
      }
      if (!state.mode) {
        setErr("请先选择文件夹或进入本地存储模式");
        return;
      }
      setSaveStatus("读取整库…");
      try {
        // Windows 自带压缩的中文文件名、记事本存的正文都可能是 GBK
        const zip = await window.JSZip.loadAsync(file, { decodeFileName: (bytes) => MP.decodeTextSmart(Uint8Array.from(bytes)) });
        let packed = null;
        try {
          packed = JSON.parse((await zip.file(INDEX_FILE)?.async("string")) || "null");
        } catch (_) {
          /* 索引坏了不影响导入正文，标签与排序从头来 */
        }
        const byName = new Map((packed?.items || []).filter((it) => it?.fileName).map((it) => [it.fileName, it]));
        // 标签按名字合并：两边 id 不同但同名的是同一个标签
        const tagId = new Map((packed?.tags || []).filter((t) => t?.id && t.name).map((t) => [t.id, ensureTag(t.name)]));
        const docs = [];
        const moved = new Map();
        for (const entry of Object.values(zip.files)) {
          const path = MP.joinRelPath("", entry.name);
          const dirs = String(path || "").split("/").slice(0, -1);
          if (entry.dir || !path || MP.baseOfPath(path) === INDEX_FILE || dirs.some((d) => MP.isMdmSkippedAssetDir(d))) continue;
          if (/\.(md|markdown)$/i.test(path) && !dirs.some(isSkippedScanDir)) {
            docs.push({ path, entry });
            continue;
          }
          const at = await placeAsset(path, await entry.async("blob"));
          if (at !== path) moved.set(path, at);
        }
        let added = 0;
        const skipped = [];
        const lower = new Set([...docPaths()].map((p) => p.toLowerCase()));
        for (const { path, entry } of docs) {
          if (lower.has(path.toLowerCase()) || (state.mode === "dir" && (await docFileExists(path)))) {
            skipped.push(path);
            continue;
          }
          const text = MP.rewriteRefs(MP.decodeTextSmart(await entry.async("uint8array")), (raw) => {
            const hit = moved.size && MP.resolveRefCandidates(path, raw).find((p) => moved.has(p));
            return hit ? MP.encodeRefPath(MP.relativeRef(path, moved.get(hit))) : null;
          }).text;
          const fm = parseFrontMatter(text);
          const old = byName.get(path) || {};
          const title = old.title || fm.title || MP.baseOfPath(path).replace(/\.[^.]+$/, "");
          const item = {
            ...old,
            id: old.id && !findItem(old.id) ? old.id : uid(),
            fileName: path,
            title,
            titleSaved: title,
            fmHead: fm.head || "",
            tagIds: (old.tagIds ? old.tagIds.map((id) => tagId.get(id)) : (fm.tags || []).map((t) => ensureTag(t))).filter(Boolean),
            order: undefined,
            createdAt: old.createdAt || Date.now(),
            updatedAt: old.updatedAt || Date.now(),
            size: new Blob([fm.body]).size,
            excerpt: squash(fm.body).slice(0, 160),
          };
          await writeDocText(item, text);
          state.index.items.push(item);
          added += 1;
        }
        normalizeOrders();
        await saveIndexToStorage();
        renderSidebar();
        toast(`已导入 ${added} 篇${skipped.length ? `，同名跳过 ${skipped.length} 篇` : ""}`);
        if (skipped.length && !added) {
          setErr("ZIP 里的文档在库里都有同名的，已全部跳过；想用备份里的版本，请先把现有的改名或删除");
        }
      } catch (err) {
        setErr(`导入库失败：${err.message || err}`);
      } finally {
        setSaveStatus("");
      }
    }

    // ---- 回收站（文件夹：.trash/ ；IDB：trash 存储） ----
    /**
     * 移入回收站，返回回收站条目 key；文件本来就不在则返回空串（只清索引）。
     * 写不进回收站会抛错：调用方必须保留原条目，不能只把它从列表里抹掉。
     */
    async function trashDoc(item) {
      if (item.unsaved) return "";
      const meta = {
        fileName: item.fileName,
        title: item.title,
        tagIds: item.tagIds || [],
        pinned: Boolean(item.pinned),
        createdAt: item.createdAt,
        histKey: item.histKey,
        deletedAt: Date.now(),
      };
      if (state.mode === "dir" && state.dirHandle) {
        let file;
        try {
          file = await (await resolveRelFileHandle(item.fileName)).getFile();
        } catch (err) {
          if (err?.name === "NotFoundError") return "";
          throw err;
        }
        const trash = await state.dirHandle.getDirectoryHandle(".trash", { create: true });
        const key = `${Date.now().toString(36)}-${histDirKey(item.fileName) || "doc.md"}`;
        const w = await (await trash.getFileHandle(key, { create: true })).createWritable();
        await w.write(file);
        await w.close();
        await removeRelFile(item.fileName);
        // 原目录、标签、置顶记在索引里，恢复时放回原处
        state.index.trash = { ...state.index.trash, [key]: meta };
        return key;
      }
      await idbSet("trash", item.id, { ...meta, text: await readDocText(item) });
      await idbDel("docs", item.id);
      return item.id;
    }

    async function readTrashText(key) {
      if (state.mode !== "dir") return (await idbGet("trash", key))?.text || "";
      const trash = await state.dirHandle.getDirectoryHandle(".trash");
      return MP.decodeTextSmart(new Uint8Array(await (await (await trash.getFileHandle(key)).getFile()).arrayBuffer()));
    }

    async function removeTrashEntry(key) {
      if (state.mode === "dir" && state.dirHandle) {
        await (await state.dirHandle.getDirectoryHandle(".trash")).removeEntry(key);
        delete state.index.trash?.[key];
      } else {
        await idbDel("trash", key);
      }
    }

    async function listTrash() {
      const out = [];
      if (state.mode === "dir" && state.dirHandle) {
        try {
          const trash = await state.dirHandle.getDirectoryHandle(".trash");
          for await (const [name, handle] of trash.entries()) {
            if (handle.kind !== "file") continue;
            const meta = state.index.trash?.[name];
            out.push({
              key: name,
              title: meta?.title || name.replace(/^[0-9a-z]+-/, "").replace(/\.[^.]+$/, ""),
              path: meta?.fileName || "",
              at: meta?.deletedAt || parseInt(name.split("-")[0], 36) || 0,
            });
          }
        } catch (_) {}
      } else {
        const db = await idbOpen();
        await new Promise((resolve) => {
          const tx = db.transaction("trash", "readonly");
          const req = tx.objectStore("trash").openCursor();
          req.onsuccess = () => {
            const c = req.result;
            if (c) {
              const v = c.value || {};
              out.push({ key: String(c.key), title: v.title || v.fileName || String(c.key), path: "", at: Number(v.deletedAt) || 0 });
              c.continue();
            } else resolve();
          };
          req.onerror = () => resolve();
        });
      }
      return out.sort((a, b) => b.at - a.at);
    }

    async function openTrash() {
      if (!state.mode) {
        setErr("请先选择存储位置");
        return;
      }
      state.trashEntries = await listTrash();
      renderTrashModal();
    }

    function renderTrashModal() {
      const box = els.modalBox;
      const rows = state.trashEntries.length
        ? state.trashEntries
            .map(
              (t) =>
                `<div class="mdm-row"><span class="mdm-row-name" title="${escapeHtml(t.path || t.key)}">${escapeHtml(t.title)}` +
                `<span class="hint tight"> · ${escapeHtml([MP.dirOfPath(t.path), t.at ? new Date(t.at).toLocaleString() : ""].filter(Boolean).join(" · "))}</span></span>` +
                `<span class="mdm-row-actions"><button type="button" class="ghost-btn" data-trash-restore="${escapeHtml(
                  t.key
                )}">恢复</button>` +
                `<button type="button" class="ghost-btn" data-trash-purge="${escapeHtml(t.key)}">彻底删除</button></span></div>`
            )
            .join("")
        : `<p class="hint tight">回收站是空的</p>`;
      box.innerHTML =
        `<div class="mdm-modal-head"><strong>回收站（${state.trashEntries.length}）</strong><button type="button" class="ghost-btn" data-mdl="close">关闭</button></div>` +
        `<div class="mdm-row-list">${rows}</div>` +
        `<div class="mdm-modal-foot">` +
        `<button type="button" class="ghost-btn" data-trash="restore-all">全部恢复</button>` +
        `<button type="button" class="secondary-btn is-danger" data-trash="empty">清空回收站</button>` +
        `</div>`;
      els.modal.hidden = false;
      els.modal.onclick = (e) => {
        if (e.target === els.modal) closeModal();
      };
      box.onclick = async (e) => {
        if (e.target.closest?.('[data-mdl="close"]')) return closeModal();
        const restore = e.target.closest?.("[data-trash-restore]");
        if (restore) return void (await restoreTrash(restore.dataset.trashRestore));
        const purge = e.target.closest?.("[data-trash-purge]");
        if (purge) return void (await purgeTrash(purge.dataset.trashPurge));
        const act = e.target.closest?.("[data-trash]")?.dataset?.trash;
        if (act === "empty") return void (await emptyTrash());
        if (act === "restore-all") return void (await restoreAllTrash());
      };
    }

    /** 旧版回收站没记原路径，只有「子目录__文件.md」：目录还在才放回去，否则放库根 */
    async function guessTrashPath(key) {
      const flat = key.replace(/^[0-9a-z]+-/, "");
      const parts = flat.split("__");
      try {
        let dir = state.dirHandle;
        for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
        return parts.join("/");
      } catch (_) {
        return flat;
      }
    }

    async function restoreTrash(key, { quiet = false } = {}) {
      try {
        let text = "";
        let meta;
        if (state.mode === "dir" && state.dirHandle) {
          text = await readTrashText(key);
          meta = state.index.trash?.[key] || { fileName: await guessTrashPath(key) };
        } else {
          meta = await idbGet("trash", key);
          if (!meta) throw new Error("回收站记录不存在");
          text = meta.text || "";
        }
        const path = meta.fileName || "restored.md";
        const fm = parseFrontMatter(text);
        const title = meta.title || fm.title || MP.baseOfPath(path).replace(/\.[^.]+$/, "");
        const taken = docPaths().has(path) || (state.mode === "dir" && (await docFileExists(path)));
        const item = {
          id: uid(),
          title,
          titleSaved: title,
          fileName: taken ? await freeFileName(title, null, dirPrefixOfFileName(path)) : path,
          tagIds: meta.tagIds
            ? meta.tagIds.filter((id) => state.index.tags.some((t) => t.id === id))
            : (fm.tags || []).map((t) => ensureTag(t)).filter(Boolean),
          pinned: Boolean(meta.pinned),
          histKey: meta.histKey,
          fmHead: fm.head || "",
          createdAt: meta.createdAt || Date.now(),
          updatedAt: Date.now(),
          size: new Blob([fm.body]).size,
          excerpt: squash(fm.body).slice(0, 160),
        };
        await writeDocText(item, text);
        state.index.items.push(item);
        normalizeOrders();
        await removeTrashEntry(key).catch(() => {}); // 正文已写回，回收站那份删不掉不算恢复失败
        await saveIndexToStorage();
        renderSidebar(); // 恢复后列表要立刻显示（之前只刷新了回收站弹框）
        if (quiet) return true;
        await openTrash();
        toast(`已恢复到 ${item.fileName}`);
        return true;
      } catch (err) {
        setErr(`恢复失败：${err.message || err}`);
        return false;
      }
    }

    async function purgeTrash(key) {
      try {
        await removeTrashEntry(key);
        await saveIndexToStorage();
        await openTrash();
      } catch (err) {
        setErr(`删除失败：${err.message || err}`);
      }
    }

    async function restoreAllTrash() {
      const keys = state.trashEntries.map((t) => t.key);
      if (!keys.length) return;
      let n = 0;
      for (const k of keys) if (await restoreTrash(k, { quiet: true })) n += 1;
      await openTrash();
      toast(`已恢复 ${n} 篇${n < keys.length ? `，${keys.length - n} 篇失败` : ""}`);
    }

    async function emptyTrash() {
      if (!state.trashEntries.length) {
        toast("回收站已是空的");
        return;
      }
      if (!window.confirm(`清空回收站？将永久删除 ${state.trashEntries.length} 个文件，无法恢复。`)) return;
      let failed = 0;
      for (const t of state.trashEntries) {
        try {
          await removeTrashEntry(t.key);
        } catch (_) {
          failed += 1;
        }
      }
      await saveIndexToStorage();
      await openTrash();
      toast(failed ? `${failed} 个文件没删掉（可能被占用）` : "回收站已清空");
    }

    // ---- 版本历史（文件夹：.history/ ；IDB：history 存储；各留最近 20） ----
    const SNAP_MIN_MS = 5 * 60 * 1000;
    /** 历史目录名在首次使用时定下来，之后改名也不变，旧版本才找得到 */
    function historyKey(item) {
      if (!item.histKey) {
        const key = histDirKey(item.fileName) || "doc";
        const clash = state.index.items.some((x) => x !== item && x.histKey === key);
        item.histKey = clash ? `${key}~${item.id}` : key;
      }
      return item.histKey;
    }
    async function snapshotHistory(item) {
      if (!state.mode || item.unsaved) return;
      if (Date.now() - (state.lastSnap.get(item.id) || 0) < SNAP_MIN_MS) return;
      try {
        const cur = await readDocText(item);
        // 去重：内容与上次快照相同则跳过
        if (state.lastSnapText.get(item.id) === cur) {
          state.lastSnap.set(item.id, Date.now());
          return;
        }
        if (state.mode === "dir" && state.dirHandle) {
          const root = await state.dirHandle.getDirectoryHandle(".history", { create: true });
          const dir = await root.getDirectoryHandle(historyKey(item), { create: true });
          const fh = await dir.getFileHandle(`${Date.now()}.md`, { create: true });
          const w = await fh.createWritable();
          await w.write(cur);
          await w.close();
          const names = [];
          for await (const [n, h] of dir.entries()) if (h.kind === "file") names.push(n);
          names.sort();
          while (names.length > 20) {
            try {
              await dir.removeEntry(names.shift());
            } catch (_) {}
          }
        } else {
          await idbSet("history", `${item.id}|${Date.now()}`, {
            id: item.id,
            fileName: item.fileName,
            ts: Date.now(),
            text: cur,
          });
        }
        state.lastSnap.set(item.id, Date.now());
        state.lastSnapText.set(item.id, cur);
      } catch (_) {}
    }

    async function openHistory(item) {
      if (!state.mode || !item) {
        setErr("历史版本需先连接存储");
        return;
      }
      const entries = [];
      if (state.mode === "dir" && state.dirHandle) {
        try {
          const root = await state.dirHandle.getDirectoryHandle(".history");
          const dir = await root.getDirectoryHandle(historyKey(item));
          for await (const [n, h] of dir.entries()) {
            if (h.kind === "file") entries.push({ key: n, ts: Number(String(n).replace(/\.md$/, "")) || 0 });
          }
        } catch (_) {}
      } else {
        const db = await idbOpen();
        await new Promise((resolve) => {
          const tx = db.transaction("history", "readonly");
          const req = tx.objectStore("history").openCursor();
          req.onsuccess = () => {
            const c = req.result;
            if (c) {
              const v = c.value || {};
              if (v.id === item.id) entries.push({ key: String(c.key), ts: Number(v.ts) || 0 });
              c.continue();
            } else resolve();
          };
          req.onerror = () => resolve();
        });
      }
      entries.sort((a, b) => b.ts - a.ts);
      state.historyEntries = entries;
      state.historyItem = item;
      renderHistoryModal();
    }

    function renderHistoryModal() {
      const item = state.historyItem;
      const entries = state.historyEntries || [];
      const box = els.modalBox;
      const fmt = (ts) => (ts ? new Date(ts).toLocaleString() : "(未知时间)");
      const rows = entries.length
        ? entries
            .map(
              (e, i) =>
                `<div class="mdm-row"><span class="mdm-row-name">${escapeHtml(fmt(e.ts))}${
                  i === 0 ? " · 最新" : ""
                }</span><span class="mdm-row-actions">` +
                `<button type="button" class="ghost-btn" data-hist-restore="${escapeHtml(e.key)}">载入</button>` +
                `</span></div>`
            )
            .join("")
        : `<p class="hint tight">还没有历史版本（保存约 5 分钟后自动生成）</p>`;
      box.innerHTML =
        `<div class="mdm-modal-head"><strong>历史版本 · ${escapeHtml(item?.title || "")}（${entries.length}）</strong>` +
        `<button type="button" class="ghost-btn" data-mdl="close">关闭</button></div>` +
        `<div class="mdm-row-list">${rows}</div>` +
        `<p class="hint tight">载入只会填进编辑器，点「保存」后才写回文件。</p>`;
      els.modal.hidden = false;
      els.modal.onclick = (e) => {
        if (e.target === els.modal) closeModal();
      };
      box.onclick = async (e) => {
        if (e.target.closest?.('[data-mdl="close"]')) return closeModal();
        const restore = e.target.closest?.("[data-hist-restore]");
        if (restore) {
          await restoreHistory(item, restore.dataset.histRestore);
          closeModal();
        }
      };
    }

    async function restoreHistory(item, key) {
      try {
        let text = "";
        if (state.mode === "dir" && state.dirHandle) {
          const root = await state.dirHandle.getDirectoryHandle(".history");
          const dir = await root.getDirectoryHandle(historyKey(item));
          text = await (await (await dir.getFileHandle(key)).getFile()).text();
        } else {
          const rec = await idbGet("history", key);
          text = rec?.text || "";
        }
        // 历史存的是整份文件：头部不能当正文塞进编辑器，否则保存后会多出一段 front matter
        setEditorText(editorBody(parseFrontMatter(text)));
        state.lastSnap.delete(item.id); // 换下来的这版也留进历史，载错了还能换回来
        state.dirty = true;
        updateSaveBtn();
        scheduleAutoSave();
        renderPreview();
        renderOutline();
        toast(state.autosave ? "已换回历史版本" : "已载入历史版本（保存后生效）");
      } catch (err) {
        setErr(`载入历史失败：${err.message || err}`);
      }
    }

    // ---- 运维：回收站/历史自动过期（30 天） ----
    const EXPIRE_DAYS = 30;
    async function autoExpireTrash() {
      const cutoff = Date.now() - EXPIRE_DAYS * 86400000;
      if (state.mode === "dir" && state.dirHandle) {
        try {
          const trash = await state.dirHandle.getDirectoryHandle(".trash");
          const del = [];
          for await (const [n, h] of trash.entries()) {
            if (h.kind !== "file") continue;
            const ts = parseInt(String(n).split("-")[0], 36);
            if (Number.isFinite(ts) && ts < cutoff) del.push(n);
          }
          for (const n of del) {
            try {
              await trash.removeEntry(n);
              delete state.index.trash?.[n];
            } catch (_) {}
          }
        } catch (_) {}
        try {
          const root = await state.dirHandle.getDirectoryHandle(".history");
          for await (const [, dh] of root.entries()) {
            if (dh.kind !== "directory") continue;
            const del = [];
            for await (const [n, h] of dh.entries()) {
              if (h.kind !== "file") continue;
              const ts = Number(String(n).replace(/\.md$/, ""));
              if (Number.isFinite(ts) && ts < cutoff) del.push(n);
            }
            for (const n of del) {
              try {
                await dh.removeEntry(n);
              } catch (_) {}
            }
          }
        } catch (_) {}
      } else {
        for (const [store, field] of [["trash", "deletedAt"], ["history", "ts"]]) {
          try {
            const db = await idbOpen();
            const del = [];
            await new Promise((resolve) => {
              const tx = db.transaction(store, "readonly");
              const req = tx.objectStore(store).openCursor();
              req.onsuccess = () => {
                const c = req.result;
                if (c) {
                  if ((c.value?.[field] || 0) < cutoff) del.push(c.key);
                  c.continue();
                } else resolve();
              };
              req.onerror = () => resolve();
            });
            for (const k of del) await idbDel(store, k);
          } catch (_) {}
        }
      }
    }

    async function checkLinks() {
      const refs = MP.collectRawRefs(getEditorText());
      if (!refs.length) {
        toast("链接检查：本篇无本地引用");
        return;
      }
      const docPath = currentDocPath();
      const missing = [];
      for (const ref of refs) {
        const bare = ref.replace(/[?#].*$/, "");
        const ok = /\.(md|markdown)$/i.test(bare) ? findDocByRef(docPath, bare) : await readRefBlob(docPath, bare);
        if (!ok) missing.push(MP.decodeRef(bare));
      }
      if (!missing.length) {
        setErr("");
        toast(`链接检查：${refs.length} 个本地引用全部有效`);
        return;
      }
      setErr(`发现 ${missing.length} 个失效引用：${missing.slice(0, 5).join("、")}${missing.length > 5 ? " …" : ""}`);
    }

    function fmtBytes(n) {
      const b = Number(n) || 0;
      if (b < 1024) return `${b} B`;
      if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
      if (b < 1024 * 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1)} MB`;
      return `${(b / 1024 / 1024 / 1024).toFixed(2)} GB`;
    }

    async function showUsage() {
      try {
        const docs = (state.index.items || []).length;
        const assets = await listAssetNames();
        let bytes = 0;
        for (const rel of assets) {
          try {
            bytes += (await readAssetBlob(rel)).size;
          } catch (_) {}
        }
        let quota = "";
        if (navigator.storage?.estimate) {
          try {
            const est = await navigator.storage.estimate();
            quota = ` · 浏览器用量 ${fmtBytes(est.usage || 0)} / 配额 ${fmtBytes(est.quota || 0)}`;
          } catch (_) {}
        }
        const msg = `文档 ${docs} 篇 · 资源 ${assets.length} 个（${fmtBytes(bytes)}）${quota}`;
        setSaveStatus("");
        const rows = [
          ["文档数量", `${docs} 篇`],
          ["资源文件", `${assets.length} 个 · ${fmtBytes(bytes)}`],
          ["当前模式", state.mode === "dir" ? "文件夹" : "浏览器本地存储"],
        ];
        if (quota) rows.push(["浏览器存储", String(quota).replace(/^\s*·\s*/, "")]);
        els.modalBox.innerHTML =
          `<div class="mdm-modal-head"><strong>存储占用</strong><button type="button" class="ghost-btn" data-mdl="close">关闭</button></div>` +
          `<div class="mdm-row-list">` +
          rows
            .map(([k, v]) => `<div class="mdm-row"><span class="mdm-row-name">${k}</span><span>${escapeHtml(v)}</span></div>`)
            .join("") +
          `</div>`;
        els.modal.hidden = false;
        els.modal.onclick = (e) => {
          if (e.target === els.modal) closeModal();
        };
        els.modalBox.onclick = (e) => {
          if (e.target.closest?.('[data-mdl="close"]')) closeModal();
        };
      } catch (err) {
        setErr(`统计失败：${err.message || err}`);
      }
    }

    function hasRichHtml(html) {
      return /<(p|h[1-6]|ul|ol|li|table|thead|tbody|tr|td|th|strong|b|em|i|a\s|pre|code|blockquote|img|hr)\b/i.test(
        String(html || "")
      );
    }

    function htmlToMarkdown(html) {
      if (typeof window.TurndownService !== "function") return "";
      try {
        const svc = new window.TurndownService({
          headingStyle: "atx",
          codeBlockStyle: "fenced",
          bulletListMarker: "-",
          emDelimiter: "*",
        });
        return svc.turndown(String(html || ""));
      } catch (_) {
        return "";
      }
    }

    function bindEditorMedia() {
      const view = state.view;
      // 每次切库都会走到这里：监听只绑一次，否则粘贴一张图会插入多份
      if (!view || view.dom.dataset.mdmMedia) return;
      view.dom.dataset.mdmMedia = "1";
      const dom = view.dom;
      dom.addEventListener(
        "paste",
        async (e) => {
          // Ctrl+F 搜框 / 替换框 / 其它 CM panel 输入：勿抢粘贴（否则富文本会被塞进正文）
          const t = e.target;
          if (
            t &&
            (t.tagName === "INPUT" ||
              t.tagName === "TEXTAREA" ||
              t.closest?.(".cm-panels") ||
              t.closest?.(".cm-textfield") ||
              t.closest?.(".cm-panel"))
          ) {
            return;
          }
          const files = [...(e.clipboardData?.files || [])];
          for (const it of e.clipboardData?.items || []) {
            if (it.kind === "file") {
              const f = it.getAsFile?.();
              if (f && !files.includes(f)) files.push(f);
            }
          }
          if (files.length) {
            e.preventDefault();
            void insertAssetFiles(files);
            return;
          }
          const plain = e.clipboardData?.getData?.("text/plain") || "";
          if (/^https?:\/\/\S+\.(png|jpe?g|gif|webp|bmp|svg)(\?\S*)?$/i.test(plain.trim())) {
            e.preventDefault();
            view.dispatch(view.state.replaceSelection(`![](${plain.trim()})`));
            return;
          }
          // 富文本 → Markdown
          const html = e.clipboardData?.getData?.("text/html") || "";
          if (html && hasRichHtml(html)) {
            if (typeof window.TurndownService !== "function") await ensureVendor("turndown");
            if (typeof window.TurndownService !== "function") return;
            const md = htmlToMarkdown(html);
            if (md.trim()) {
              e.preventDefault();
              view.dispatch(view.state.replaceSelection(md));
            }
          }
        },
        true
      );
      dom.addEventListener(
        "drop",
        (e) => {
          const files = [...(e.dataTransfer?.files || [])];
          if (!files.length) return;
          e.preventDefault();
          e.stopPropagation();
          if (!state.mode) {
            setErr("请先选择存储位置再拖入");
            return;
          }
          void (async () => {
            try {
              // 编辑器内：纯图片/视频仍走附件插入；文档（含 PDF）走同一套转 MD 入库
              const isImg = (f) =>
                /\.(png|jpe?g|webp|tiff?|bmp|gif)$/i.test(f.name || "") || /^image\//i.test(f.type || "");
              const docs = files.filter((f) => isImportableDoc(f) && !isImg(f));
              if (docs.length) {
                const before = new Set((state.index.items || []).map((x) => x.id));
                await importFiles(files, { open: false, quiet: true });
                const added = (state.index.items || []).filter((x) => !before.has(x.id));
                if (added.length && state.view) {
                  const links = added
                    .map((it) => `[${it.title}](${MP.encodeRefPath(MP.relativeRef(currentDocPath(), it.fileName))})`)
                    .join("\n");
                  state.view.dispatch(state.view.state.replaceSelection(`${links}\n`));
                }
                toast(added.length ? `已导入 ${added.length} 篇并插入引用` : "导入完成");
              } else {
                await insertAssetFiles(files);
              }
            } catch (err) {
              setErr(`拖入失败：${err.message || err}`);
            }
          })();
        },
        true
      );
    }

    /** `- [ ]` / `- [x]` → 复选框（markdown-it 默认不支持任务列表） */
    function applyTaskLists(root) {
      root.querySelectorAll("li").forEach((li) => {
        if (li.querySelector(":scope > input.mdm-task-cb, :scope > p > input.mdm-task-cb")) return;
        const holder = li.firstElementChild && li.firstElementChild.tagName === "P" ? li.firstElementChild : li;
        let node = holder.firstChild;
        while (node && node.nodeType === 3 && !/\S/.test(node.nodeValue || "")) node = node.nextSibling;
        if (!node || node.nodeType !== 3) return;
        const m = node.nodeValue.match(/^\[([ xX])\](?:\s+|$)/);
        if (!m) return;
        node.nodeValue = node.nodeValue.slice(m[0].length);
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = m[1].toLowerCase() === "x";
        cb.className = "mdm-task-cb";
        cb.title = "点击切换完成状态";
        holder.insertBefore(cb, holder.firstChild);
        li.classList.add("mdm-task");
      });
    }

    /** 预览里点击任务复选框 → 回写编辑器里第 n 个 `- [ ]` 状态（跳过代码块） */
    function toggleTaskCheckbox(cb) {
      const view = state.view;
      if (!view || !els.preview) return null;
      const all = [...els.preview.querySelectorAll("input.mdm-task-cb")];
      const n = all.indexOf(cb);
      if (n < 0) return null;
      const flipped =
        typeof MP.toggleMarkdownTask === "function"
          ? MP.toggleMarkdownTask(getEditorText(), n)
          : null;
      if (!flipped || !(flipped.at >= 0)) return null;
      view.dispatch({
        changes: { from: flipped.at, to: flipped.at + 1, insert: flipped.checked ? "x" : " " },
      });
      return flipped.checked;
    }

    /** 给预览里的标题生成锚点 id，使 `[x](#标题)` 可跳转 */
    function applyHeadingAnchors(root) {
      const used = new Set();
      root.querySelectorAll("h1,h2,h3,h4,h5,h6").forEach((h) => {
        const base = F.safeHeadingId(slugify(h.textContent || "", "h"));
        let id = base;
        let i = 2;
        while (used.has(id)) id = `${base}-${i++}`;
        used.add(id);
        h.id = id;
      });
    }

    /** 从源码解析标题（跳过代码块）——大纲不再依赖预览 DOM，纯编辑模式也能实时更新 */
    function outlineItemsFromSource() {
      const src = state.view?.state?.doc ? state.view.state.doc.toString() : getEditorText();
      const lines = String(src || "").split("\n");
      const out = [];
      let inFence = false;
      let fenceMark = "";
      for (let i = 0; i < lines.length; i += 1) {
        const fence = /^\s*(```|~~~)/.exec(lines[i]);
        if (fence) {
          if (!inFence) {
            inFence = true;
            fenceMark = fence[1];
          } else if (lines[i].trim().startsWith(fenceMark)) {
            inFence = false;
          }
          continue;
        }
        if (inFence) continue;
        const m = /^(#{1,6})\s+(.*)$/.exec(lines[i]);
        if (m) {
          out.push({ lvl: m[1].length, text: m[2].trim(), line: i });
          continue;
        }
        if (i > 0 && /^\s*(=+|-{2,})\s*$/.test(lines[i]) && lines[i - 1].trim()) {
          out.push({ lvl: lines[i].includes("=") ? 1 : 2, text: lines[i - 1].trim(), line: i - 1 });
        }
      }
      return out;
    }

    /** 文档概览条：标题刻度 + 视窗指示，点/拖跳转 */
    function renderMinimap() {
      const mm = els.minimap;
      const sc = state.view?.scrollDOM;
      if (!mm || !sc) return;
      if (state.view?.state?.doc && state.view.state.doc.length > LARGE_DOC_CHARS) {
        mm.innerHTML = "";
        return;
      }
      const total = Math.max(1, sc.scrollHeight);
      const src = state.view?.state?.doc ? state.view.state.doc.toString() : "";
      const lines = Math.max(1, src.split("\n").length);
      const ticks = outlineItemsFromSource()
        .map((h) => {
          const top = Math.min(99, Math.max(0, (h.line / lines) * 100));
          const w = h.lvl === 1 ? 100 : h.lvl === 2 ? 72 : 48;
          return `<span class="mdm-minimap-tick" style="top:${top.toFixed(2)}%;width:${w}%"></span>`;
        })
        .join("");
      const vh = Math.max(3, (sc.clientHeight / total) * 100);
      const vt = Math.min(100 - vh, Math.max(0, (sc.scrollTop / total) * 100));
      mm.innerHTML = `${ticks}<span class="mdm-minimap-view" style="top:${vt.toFixed(2)}%;height:${vh.toFixed(2)}%"></span>`;
    }

    let minimapRaf = 0;
    function scheduleMinimap() {
      if (minimapRaf) return;
      minimapRaf = window.requestAnimationFrame(() => {
        minimapRaf = 0;
        renderMinimap();
      });
    }

    function bindMinimap() {
      const mm = els.minimap;
      if (!mm || mm.__bound) return;
      mm.__bound = true;
      const jump = (clientY) => {
        const sc = state.view?.scrollDOM;
        if (!sc) return;
        const r = mm.getBoundingClientRect();
        if (!r.height) return;
        const ratio = Math.min(1, Math.max(0, (clientY - r.top) / r.height));
        sc.scrollTop = Math.max(0, ratio * sc.scrollHeight - sc.clientHeight / 2);
        scheduleMinimap();
      };
      let dragging = false;
      mm.addEventListener("pointerdown", (e) => {
        dragging = true;
        mm.setPointerCapture?.(e.pointerId);
        jump(e.clientY);
      });
      mm.addEventListener("pointermove", (e) => {
        if (dragging) jump(e.clientY);
      });
      mm.addEventListener("pointerup", () => {
        dragging = false;
      });
      mm.addEventListener("pointercancel", () => {
        dragging = false;
      });
      scheduleMinimap();
    }

    function renderOutline() {
      if (!els.outline) return;
      const heads = outlineItemsFromSource();
      els.outline.innerHTML = heads.length
        ? `<div class="mdm-group-title">大纲</div>` +
          heads
            .map(
              (h, i) =>
                `<div class="mdm-outline-item lv${h.lvl}" data-h="${i}" role="button" tabindex="0" title="${escapeHtml(
                  h.text
                )}">${escapeHtml(h.text)}</div>`
            )
            .join("")
        : "";
      syncOutlineActive();
      scheduleMinimap();
    }

    let outlineHeads = [];
    function refreshOutlineHeads() {
      if (!els.preview) return;
      outlineHeads = [...els.preview.querySelectorAll("h1,h2,h3,h4,h5,h6")];
    }

    /** 预览滚动时高亮当前标题：缓存标题列表 + 二分查找，避免每帧 querySelector/O(n) */
    function syncOutlineActive() {
      if (!els.outline || !els.preview) return;
      const items = els.outline.querySelectorAll(".mdm-outline-item");
      if (!items.length) return;
      if (outlineHeads.length !== items.length) refreshOutlineHeads();
      const heads = outlineHeads;
      if (!heads.length) return;
      const top = els.preview.scrollTop + 8;
      let lo = 0;
      let hi = heads.length - 1;
      let active = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (heads[mid].offsetTop <= top) {
          active = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      items.forEach((el, i) => el.classList.toggle("is-active", i === active));
    }

    /** 正文里的 .md 引用缓存：反链渲染不再每次跑正则；没有缓存正文的返回 null（不为反链读盘） */
    const refsCache = new Map();
    function refsOf(it) {
      if (refsCache.has(it.id)) return refsCache.get(it.id);
      const text = state.bodyCache.has(it.id) ? state.bodyCache.get(it.id) : state.persistedIdx.get(it.id);
      if (text == null) return null;
      const refs = MP.collectRawRefs(text).filter((r) => /\.(md|markdown)([?#]|$)/i.test(r));
      refsCache.set(it.id, refs);
      return refs;
    }
    let backlinksTimer = 0;
    function scheduleBacklinks() {
      window.clearTimeout(backlinksTimer);
      backlinksTimer = window.setTimeout(() => renderBacklinks(), 400);
    }

    function renderBacklinks() {
      const box = els.backlinks;
      if (!box) return;
      const cur = findItem(state.currentId);
      if (!cur || !cur.fileName) {
        box.innerHTML = "";
        return;
      }
      const paths = docPaths();
      const base = MP.baseOfPath(cur.fileName);
      const hits = (state.index.items || []).filter(
        (it) =>
          it.id !== cur.id &&
          refsOf(it)?.some((r) => MP.decodeRef(r).includes(base) && MP.matchDocRef(it.fileName, r, paths) === cur.fileName)
      );
      box.innerHTML = hits.length
        ? `<div class="mdm-group-title">反向链接 (${hits.length})</div>` +
          hits
            .map(
              (it) =>
                `<button type="button" class="mdm-backlink" data-backlink="${escapeHtml(it.id)}">${escapeHtml(
                  it.title || "未命名"
                )}</button>`
            )
            .join("")
        : "";
    }

    function applySplit() {
      const wrap = els.editorWrap;
      if (!wrap) return;
      if (state.viewMode === "split") {
        const r = Math.max(0.15, Math.min(0.85, state.splitRatio));
        wrap.style.gridTemplateColumns = `${(r * 100).toFixed(2)}% 6px minmax(0, 1fr)`;
      } else {
        wrap.style.gridTemplateColumns = "";
      }
    }

    function applyViewMode() {
      const wrap = els.editorWrap;
      if (!wrap) return;
      wrap.dataset.mode = state.viewMode;
      [els.modeEdit, els.modeSplit, els.modePreview].forEach((b) => b?.classList.remove("is-active"));
      ({ edit: els.modeEdit, split: els.modeSplit, preview: els.modePreview }[state.viewMode] || els.modeEdit)?.classList.add("is-active");
      applySplit();
      if (state.viewMode !== "edit") {
        cancelDeferredPreview();
        if (state.previewStale) state.previewStale = false;
        // 用户点「预览/分屏」= 明确要看：大文档也直接渲染，勿再卡「仍然渲染一次」
        renderPreview(true);
        renderOutline();
        notifyPreviewReady();
      } else {
        cancelDeferredPreview();
        state.previewStale = true;
        renderOutline();
      }
      CMresize();
    }

    (function bindSplitter() {
      const sp = els.splitter;
      const wrap = els.editorWrap;
      if (!sp || !wrap) return;
      let dragging = false;
      const onMove = (e) => {
        if (!dragging) return;
        e.preventDefault();
        const rect = wrap.getBoundingClientRect();
        if (!rect.width) return;
        state.splitRatio = Math.max(0.15, Math.min(0.85, (e.clientX - rect.left) / rect.width));
        applySplit();
      };
      const onUp = () => {
        if (!dragging) return;
        dragging = false;
        document.removeEventListener("pointermove", onMove);
        document.removeEventListener("pointerup", onUp);
        try { localStorage.setItem(SPLIT_KEY, String(state.splitRatio)); } catch (_) {}
      };
      sp.addEventListener("pointerdown", (e) => {
        dragging = true;
        document.addEventListener("pointermove", onMove);
        document.addEventListener("pointerup", onUp);
        e.preventDefault();
      });
    })();

    /** 编辑器里的正文：头部后面那行分隔空行由写盘时补，不显示成多出来的首行 */
    const editorBody = (fm) => (fm.head ? fm.body.replace(/^\r?\n/, "") : fm.body);

    // ---- current doc ----
    /** 关闭自动保存时，切换文档前询问：保存 / 不保存 / 取消 */
    function askUnsavedModal() {
      return new Promise((resolve) => {
        const box = els.modalBox;
        box.innerHTML =
          `<div class="mdm-modal-head"><strong>有未保存的修改</strong></div>` +
          `<p class="mdm-modal-body">当前文档还没保存。切换前要保存吗？</p>` +
          `<div class="mdm-modal-foot"><button type="button" class="ghost-btn" data-ask="cancel">取消</button>` +
          `<button type="button" class="secondary-btn is-danger" data-ask="discard">不保存</button>` +
          `<button type="button" class="primary-btn" data-ask="save">保存并切换</button></div>`;
        els.modal.hidden = false;
        const done = (v) => {
          closeModal();
          resolve(v);
        };
        els.modal.onclick = (e) => {
          if (e.target === els.modal) done("cancel");
        };
        box.onclick = (e) => {
          const b = e.target.closest?.("[data-ask]");
          if (b) done(b.dataset.ask);
        };
      });
    }

    /**
     * 离开当前文档前把改动写完；返回 false 表示不能离开（用户取消，或外部冲突 / 写入失败还没处理）。
     */
    async function settleCurrent() {
      if (!state.dirty || !findItem(state.currentId)) return true;
      window.clearTimeout(state.autoSaveTimer);
      if (!state.autosave) {
        const choice = await askUnsavedModal();
        if (choice === "cancel") return false;
        if (choice === "discard") {
          const item = findItem(state.currentId);
          item.title = item.titleSaved || item.title; // 标题框是边打边改的，放弃时一起退回
          state.dirty = false;
          renderSidebar();
          return true;
        }
      }
      await saveCurrent({ silent: true });
      if (state.dirty) toast("当前文档还没保存成功，请先处理上方提示再切换");
      return !state.dirty;
    }

    /** 空库自动给的白纸：没动过就丢掉，不往用户文件夹里写空文件 */
    function dropBlankDraft() {
      const cur = findItem(state.currentId);
      if (!cur?.unsaved || state.dirty) return;
      state.index.items = state.index.items.filter((x) => x !== cur);
      state.currentId = "";
      renderSidebar();
    }

    let openSeq = 0;
    /**
     * 打开一篇：先读出正文，再一次性切过去。
     * 先切 id 后读盘的话，读得慢或读不出时编辑器里还是上一篇的字，一保存就写进了这一篇。
     */
    async function openDoc(id) {
      if (!state.connected && !(await reconnectDir())) return;
      if (!(await settleCurrent())) return;
      const item = findItem(id);
      if (!item) return;
      const seq = ++openSeq;
      const isStale = () => seq !== openSeq || findItem(id) !== item; // 又点了别篇 / 已删 / 已换库
      const slow = window.setTimeout(() => setSaveStatus("正在打开…"), 300);
      let text = "";
      let missing = false;
      try {
        // 还没写过盘的新文档：没有文件可读，给空白编辑器
        if (!item.unsaved) text = await readDocText(item, { load: true });
      } catch (err) {
        missing = err?.name === "NotFoundError";
        if (!missing) {
          if (!isStale()) setErr(`「${item.title}」读取失败：${err.message || err}`);
          return;
        }
      } finally {
        window.clearTimeout(slow);
        if (els.saveStatus?.textContent === "正在打开…") setSaveStatus("");
      }
      if (isStale()) return;
      if (state.dirty) {
        // 读盘期间又接着写了：同一篇就别换掉，别的篇先存好
        if (id === state.currentId || !(await settleCurrent()) || isStale()) return;
      }
      if (id !== state.currentId) dropBlankDraft();
      setErr("");
      if (els.conflict) els.conflict.hidden = true;
      const fm = parseFrontMatter(text);
      item.fmHead = fm.head || "";
      state.currentId = id;
      state.dirty = false;
      try {
        state.recentIds = [id, ...state.recentIds.filter((x) => x !== id)].slice(0, 30);
        localStorage.setItem("devtools-mdm-recent", JSON.stringify(state.recentIds));
      } catch (_) {}
      if (els.title) els.title.value = item.title || "";
      setEditorText(editorBody(fm));
      refsCache.delete(id);
      if (missing) {
        // 索引里的文件缺失（被移动/删除/换目录）：按空文档打开，保存会重新创建
        setErr(`「${item.title}」的 .md 文件不存在（可能被移动或删除）。已按空文档打开，保存会重新创建。`);
      } else state.bodyCache.set(id, fm.body);
      updateSaveBtn();
      renderOutline();
      scheduleDocStats();
      scheduleBacklinks();
      els.empty && (els.empty.hidden = true);
      // 只更新选中态，别整表重建：否则单击会把列表 DOM 换掉，双击事件凑不起来（无法双击改名）
      updateItemClasses();
      renderMeta();
      closeSideDrawer();
      scheduleOpenPreview();
    }

    /** 从正文链接打开；带 #标题 的打开后定位过去 */
    async function openLinkedDoc(id, ref) {
      await openDoc(id);
      const hash = String(ref || "").split("#")[1];
      if (!hash || state.currentId !== id) return;
      if (state.viewMode !== "edit") {
        await waitPreviewReady();
        ensurePreviewRendered();
      }
      F.findHeading(els.preview, hash)?.scrollIntoView({ block: "start" });
    }

    /** @param {{ auto?: boolean }} [opts] auto：空库自动给的白纸，没动过就不算未保存 */
    async function newDoc({ auto = false } = {}) {
      if (!(await settleCurrent())) return;
      openSeq += 1; // 还在读盘的「打开」作废，别等会儿把新稿顶掉
      dropBlankDraft();
      const item = {
        id: uid(),
        title: "未命名",
          titleSaved: "未命名",
          fileName: "",
          tagIds: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
        size: 0,
        excerpt: "",
        unsaved: true,
      };
      item.fileName = uniqueFileName(item.title, item.id);
      state.index.items.unshift(item);
      normalizeOrders();
      state.currentId = item.id;
      state.dirty = !auto;
      if (els.title) els.title.value = item.title;
      setEditorText("");
      renderOutline();
      scheduleDocStats();
      scheduleBacklinks();
      renderSidebar();
      scheduleOpenPreview();
      updateSaveBtn();
      els.empty && (els.empty.hidden = true);
      closeSideDrawer();
      els.title?.focus();
      els.title?.select?.();
    }

    /** 面板打开时恢复上次文档：上次打开的（存在才用）→ 列表第一篇 → 都没有就自动新建 */
    async function openInitialDoc() {
      if (state.currentId && findItem(state.currentId)) return;
      const last = (state.recentIds || []).find((id) => findItem(id));
      if (last) {
        await openDoc(last);
        return;
      }
      const items = filteredItems();
      if (items.length) {
        await openDoc(items[0].id);
        return;
      }
      const all = state.index.items || [];
      if (all.length) {
        await openDoc(all[0].id);
        return;
      }
      await newDoc({ auto: true });
    }

    function setSaveStatus(text) {
      if (els.saveStatus) els.saveStatus.textContent = text || "";
    }

    /** #16 外部改动监测：聚焦/回到前台/每分钟检查当前文档 mtime（仅文件夹模式） */
    async function checkExternalChange() {
      if (state.mode !== "dir" || !state.dirHandle || !state.currentId) return;
      const item = findItem(state.currentId);
      if (!item || !item.fileName || item.unsaved) return;
      try {
        const fh = await resolveRelFileHandle(item.fileName);
        const f = await fh.getFile();
        const mt = f.lastModified || 0;
        if (!item.fileMtime || mt <= item.fileMtime + 1500) return;
        if (state.dirty) {
          showConflict(item);
          return;
        }
        const text = MP.decodeTextSmart(new Uint8Array(await f.arrayBuffer()));
        if (state.dirty || state.currentId !== item.id) return; // 读盘期间用户动了手，下一轮再比
        const fm = parseFrontMatter(text);
        item.fmHead = fm.head || "";
        item.fileMtime = mt;
        setEditorText(editorBody(fm));
        state.bodyCache.set(item.id, fm.body);
        renderOutline();
        scheduleDocStats();
        scheduleBacklinks();
        scheduleOpenPreview();
        pushMdReadLive(item, text);
        toast("检测到外部修改，已重新加载");
      } catch (_) {
        // 文件不在了 → 可能被外部改名：尝试识别并同步
        try {
          const folderFiles = new Set(await listLibraryMdRelPaths(state.dirHandle));
          if (folderFiles.has(item.fileName)) return;
          const rec = await reconcileRenames(folderFiles);
          if (rec.renamed) {
            await saveIndexToStorage();
            renderSidebar();
            toast("检测到外部改名，已同步文档名");
          }
        } catch (_) {}
      }
    }

    let watchBound = false;
    function watchExternalChanges() {
      window.clearInterval(state.watchTimer);
      if (state.mode !== "dir") return;
      state.watchTimer = window.setInterval(() => void checkExternalChange(), 60000);
      if (watchBound) return;
      watchBound = true;
      const onBack = () => {
        bodiesSuspect = true;
        void checkExternalChange();
      };
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") onBack();
      });
      window.addEventListener("focus", onBack);
    }

    function showConflict(item) {
      state.conflictItem = item;
      if (els.conflict) els.conflict.hidden = false;
      window.clearTimeout(state.autoSaveTimer);
      setSaveStatus("检测到外部修改，已暂停保存");
    }

    let saveRunning = null;
    let savePending = null;
    /** 防并发：保存进行中再触发就排一次队；返回的 Promise 一定等到「含最新改动」的那次写完 */
    function saveCurrent(opts = {}) {
      if (!saveRunning) {
        saveRunning = saveCurrentInner(opts).finally(() => {
          saveRunning = null;
        });
        return saveRunning;
      }
      if (!savePending) {
        savePending = saveRunning.catch(() => {}).then(() => {
          savePending = null;
          return state.dirty ? saveCurrent(opts) : undefined;
        });
      }
      return savePending;
    }

    /**
     * 改名 / 改标签会直接重写文件。动的是当前这篇时，先等保存写完，再吸收外部改动，
     * 否则编辑器里的旧正文之后一保存就把外部刚改的内容盖掉。有冲突返回 false，留给用户先处理。
     */
    async function settleForRewrite(item) {
      if (item.id !== state.currentId || item.unsaved) return true;
      await (savePending || saveRunning)?.catch(() => {});
      await checkExternalChange();
      return !els.conflict || els.conflict.hidden;
    }

    async function saveCurrentInner(opts = {}) {
      const silent = Boolean(opts.silent);
      const item = findItem(state.currentId);
      if (!item) return;
      const text = getEditorText();
      const title = String(els.title?.value || item.title || "未命名").trim() || "未命名";
      const oldName = item.fileName;
      const isNew = Boolean(item.unsaved);
      // 冲突检测要赶在改名、写入之前：文件被外部改过 → 暂停本次保存并提示（不静默覆盖）
      // 自己刚写过（3 秒内）不算外部改动，避免误判导致「偶发没保存成功」
      const selfWriteRecent = item.selfWriteAt && Date.now() - item.selfWriteAt < 3000;
      if (!isNew && !selfWriteRecent && state.mode === "dir" && state.dirHandle && item.fileMtime) {
        try {
          const cur = await (await resolveRelFileHandle(oldName)).getFile();
          if (cur.lastModified && Math.abs(cur.lastModified - item.fileMtime) > 1500) {
            showConflict(item);
            return;
          }
        } catch (_) {}
      }
      // 版本快照（节流：每 5 分钟最多一次）：读的是磁盘旧版，也要在写入前
      await snapshotHistory(item);
      try {
        // 标题变化 → 文件名跟随（用 titleSaved 记录上次写盘时的标题）
        const nextName =
          isNew || item.titleSaved !== title ? await freeFileName(title, item, dirPrefixOfFileName(oldName)) : oldName;
        item.title = title;
        const full = buildFrontMatterBlock(item, text);
        await writeRenamedDoc(item, nextName, full);
        item.titleSaved = title;
        item.updatedAt = Date.now();
        item.size = new Blob([text]).size;
        item.excerpt = squash(text).slice(0, 160);
        await saveIndexToStorage();
        state.bodyCache.set(item.id, text);
        state.persistedIdx.delete(item.id);
        refsCache.delete(item.id);
        scheduleBacklinks();
        try { mdmChannel?.postMessage({ type: "saved", mode: state.mode }); } catch (_) {}
        if (state.currentId === item.id) {
          // 写盘那几十毫秒里可能又敲了字：不能一律标成已保存，否则最后几个字永远不会落盘
          state.dirty = getEditorText() !== text || (String(els.title?.value || "").trim() || "未命名") !== title;
          if (state.dirty) scheduleAutoSave();
        }
        updateSaveBtn();
        // 阅读页若正打开此文：跟盘/跟保存
        pushMdReadLive(item, full);
        // 细粒度更新：只改当前行；按修改时间排序时顺序会变，才整表重建
        if (state.sort === "updated") renderList();
        else updateItemRow(item);
        const refs = !isNew && nextName !== oldName ? await updateIncomingRefs(oldName, nextName) : 0;
        if (refs) await saveIndexToStorage();
        if (silent) {
          setSaveStatus(`已自动保存 ${new Date().toLocaleTimeString()}`);
          if (refs) toast(`标题改了，已更新 ${refs} 篇文档中的引用`);
        } else {
          setSaveStatus("已保存");
          toast(refs ? `已保存，并更新 ${refs} 篇文档中的引用` : "已保存");
        }
      } catch (err) {
        setErr(`保存失败：${err.message || err}`);
      }
    }

    /** 真有没落盘的内容（自动给的白纸、刚点「新建」还没写字的不算） */
    function hasUnsavedEdits() {
      const item = findItem(state.currentId);
      if (!item || !state.dirty) return false;
      return !item.unsaved || Boolean(getEditorText().trim()) || item.title !== "未命名";
    }
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden" && state.autosave && hasUnsavedEdits()) void saveCurrent({ silent: true });
    });
    window.addEventListener("beforeunload", (e) => {
      if (!hasUnsavedEdits()) return;
      e.preventDefault();
      e.returnValue = "";
    });

    // ---- 自动保存（停止输入后 ~1.8s） ----
    const AUTO_SAVE_MS = 1800;
    function scheduleAutoSave() {
      window.clearTimeout(state.autoSaveTimer);
      if (!state.autosave) return;
      state.autoSaveTimer = window.setTimeout(() => {
        if (state.dirty && findItem(state.currentId)) void saveCurrent({ silent: true });
      }, AUTO_SAVE_MS);
    }

    /** 移入回收站并从索引摘掉；返回可撤销的记录。写回收站失败时抛错，条目与文件都原样保留 */
    async function removeItemToTrash(item) {
      const isCur = item.id === state.currentId;
      if (isCur) {
        // 正在写盘就等它写完，否则文件刚移走又被写回来
        window.clearTimeout(state.autoSaveTimer);
        await (savePending || saveRunning)?.catch(() => {});
      }
      let raw = "";
      if (!item.unsaved) raw = await readDocText(item).catch(() => "");
      if (isCur && state.dirty) raw = buildFrontMatterBlock(item, getEditorText());
      const trashKey = await trashDoc(item);
      state.index.items = state.index.items.filter((x) => x.id !== item.id);
      state.bodyCache.delete(item.id);
      state.persistedIdx.delete(item.id);
      refsCache.delete(item.id);
      state.selected.delete(item.id);
      if (isCur) {
        state.currentId = "";
        state.dirty = false;
        setEditorText("");
        if (els.title) els.title.value = "";
        renderPreview();
        renderOutline();
        renderBacklinks();
        els.empty && (els.empty.hidden = false);
      }
      return { item: { ...item }, raw, trashKey };
    }

    async function deleteItemById(item) {
      if (!item) return;
      if (!window.confirm(`删除「${item.title}」？（会移入回收站，可恢复）`)) return;
      try {
        state.lastDeleted = [await removeItemToTrash(item)];
      } catch (err) {
        setErr(`删除失败，文件还在原处：${err.message || err}`);
        return;
      }
      if (state.search.trim()) scheduleSearch();
      normalizeOrders();
      renderSidebar();
      updateSaveBtn();
      await saveIndexToStorage();
      toast("已删除（Ctrl+Z 撤销）");
    }

    /** 撤销最近一次删除（Ctrl+Z） */
    async function undoDelete() {
      const list = state.lastDeleted;
      if (!list || !list.length) return false;
      state.lastDeleted = null;
      let n = 0;
      for (const rec of list) {
        try {
          const back = rec.item;
          if (docPaths().has(back.fileName) || (state.mode === "dir" && (await docFileExists(back.fileName)))) {
            back.fileName = await freeFileName(back.title, null, dirPrefixOfFileName(back.fileName));
          }
          await writeDocText(back, rec.raw);
          state.index.items.push(back);
          if (rec.trashKey) await removeTrashEntry(rec.trashKey).catch(() => {});
          n += 1;
        } catch (_) {}
      }
      if (!n) return false;
      normalizeOrders();
      await saveIndexToStorage();
      renderSidebar();
      toast(n > 1 ? `已恢复 ${n} 篇` : `已恢复「${list[0].item.title}」`);
      return true;
    }

    async function deleteCurrent() {
      await deleteItemById(findItem(state.currentId));
    }

    /** 需要本机桥但没启动时：弹框指引怎么启动 */
    function showBridgeHelpModal(feature) {
      const box = els.modalBox;
      box.innerHTML =
        `<div class="mdm-modal-head"><strong>需要本机桥</strong></div>` +
        `<p class="mdm-modal-body">「${escapeHtml(feature)}」需要 <strong>本机桥</strong>（一个只在你电脑本地运行的服务，不上传任何数据）。现在没有检测到桥。</p>` +
        `<ol class="mdm-bridge-steps">` +
        `<li>点下方「下载完整包」，解压到任意目录</li>` +
        `<li>双击 <span class="mono">start-adb-bridge.cmd</span>（macOS/Linux 为 .command / .sh），保持窗口打开</li>` +
        `<li>回到本页再点一次该功能</li>` +
        `</ol>` +
        `<div class="mdm-modal-foot">` +
        `<button type="button" class="ghost-btn" data-bh="close">知道了</button>` +
        `<a class="ghost-btn" href="#envkit" data-bh="envkit">环境管家</a>` +
        `<button type="button" class="secondary-btn" data-bh="launch">尝试启动桥</button>` +
        `<button type="button" class="primary-btn" data-bh="download">下载完整包</button>` +
        `</div>`;
      els.modal.hidden = false;
      els.modal.onclick = (e) => {
        if (e.target === els.modal) closeModal();
      };
      box.onclick = (e) => {
        const b = e.target.closest?.("[data-bh]");
        if (!b) return;
        const act = b.dataset.bh;
        if (act === "close") return closeModal();
        if (act === "envkit") return closeModal();
        if (act === "launch") {
          try {
            window.devtoolsBridgeToken?.tryLaunchBridge?.("unified");
            toast("已尝试唤起桥；若没弹出，请手动双击启动脚本");
          } catch (_) {}
          return closeModal();
        }
        if (act === "download") {
          try {
            window.devtoolsUnifiedBridgeBundle?.download?.();
            toast("开始下载完整包…");
          } catch (_) {}
          return closeModal();
        }
      };
    }

    /**
     * 让用户填一次文件夹完整路径（FSA 不暴露路径），之后记住。
     * @param {string} folderName
     * @param {{ purpose?: "reveal"|"copy", hint?: string }} [opts]
     */
    function askDirPathModal(folderName, opts = {}) {
      const purpose = opts.purpose === "copy" ? "copy" : "reveal";
      const title = purpose === "copy" ? "复制文件路径" : "打开文件位置";
      const okText = purpose === "copy" ? "记住并复制" : "打开并记住";
      const hint = String(opts.hint || "").trim();
      return new Promise((resolve) => {
        const box = els.modalBox;
        box.innerHTML =
          `<div class="mdm-modal-head"><strong>${escapeHtml(title)}</strong></div>` +
          `<p class="mdm-modal-body">${
            hint ? `${escapeHtml(hint)}\n\n` : ""
          }浏览器出于安全不会把所选文件夹的完整路径交给网页。请粘贴${
            folderName ? `「${escapeHtml(folderName)}」` : "当前文档所在"
          }文件夹的完整路径（例如 D:\\notes）。记住后，下次右键可直接复制。</p>` +
          `<input class="mdm-path-input mono" id="mdm-dirpath-input" placeholder="D:\\notes" spellcheck="false" />` +
          `<div class="mdm-modal-foot">` +
          `<button type="button" class="ghost-btn" data-dp="cancel">取消</button>` +
          `<button type="button" class="primary-btn" data-dp="ok">${escapeHtml(okText)}</button>` +
          `</div>`;
        els.modal.hidden = false;
        const input = box.querySelector("#mdm-dirpath-input");
        setTimeout(() => input?.focus(), 30);
        const done = (v) => {
          closeModal();
          resolve(v);
        };
        els.modal.onclick = (e) => {
          if (e.target === els.modal) done("");
        };
        box.onclick = (e) => {
          const b = e.target.closest?.("[data-dp]");
          if (!b) return;
          done(b.dataset.dp === "ok" ? String(input?.value || "").trim() : "");
        };
        input?.addEventListener("keydown", (e) => {
          if (e.key === "Enter") done(String(input.value || "").trim());
        });
      });
    }

    /** 已识别到路径但异步剪贴板失败时：弹窗一键复制（按钮点击带新手势） */
    function askCopyPathModal(absPath) {
      const path = String(absPath || "").trim();
      if (!path) return Promise.resolve(false);
      return new Promise((resolve) => {
        const box = els.modalBox;
        box.innerHTML =
          `<div class="mdm-modal-head"><strong>复制文件路径</strong></div>` +
          `<p class="mdm-modal-body">已识别到本机路径。浏览器限制了后台复制，请点下方按钮完成复制（或选中后 Ctrl+C）。</p>` +
          `<input class="mdm-path-input mono" id="mdm-copypath-input" readonly spellcheck="false" />` +
          `<div class="mdm-modal-foot">` +
          `<button type="button" class="ghost-btn" data-cp="cancel">关闭</button>` +
          `<button type="button" class="primary-btn" data-cp="copy">复制到剪贴板</button>` +
          `</div>`;
        const input = box.querySelector("#mdm-copypath-input");
        if (input) input.value = path;
        els.modal.hidden = false;
        setTimeout(() => {
          input?.focus();
          input?.select();
        }, 30);
        const done = (ok) => {
          closeModal();
          resolve(ok);
        };
        els.modal.onclick = (e) => {
          if (e.target === els.modal) done(false);
        };
        box.onclick = (e) => {
          const b = e.target.closest?.("[data-cp]");
          if (!b) return;
          if (b.dataset.cp === "copy") {
            const ok = copyTextSync(path);
            if (ok) {
              toast(`已复制路径：${path}`);
              done(true);
              return;
            }
            input?.select();
            setErr("自动复制失败，路径已选中，请按 Ctrl+C");
            return;
          }
          done(false);
        };
      });
    }

    function dirPathKey(name) {
      return `devtools-mdm-dirpath:${String(name || "").toLowerCase()}`;
    }

    /** 在本机资源管理器定位该文档（走本机桥；浏览器 FSA 不暴露绝对路径，按文件夹名+文件名反查） */
    /** 浏览器原生兜底：用已授权目录句柄唤起系统选择器并定位到该文件（无需本机桥，秒开） */
    async function revealInBrowser(item) {
      if (state.mode !== "dir" || !state.dirHandle) throw new Error("仅文件夹模式可用");
      try {
        const perm = await state.dirHandle.queryPermission?.({ mode: "read" });
        if (perm !== "granted") {
          const req = await state.dirHandle.requestPermission?.({ mode: "read" });
          if (req !== "granted") throw new Error("没有目录读取权限，请重新连接文件夹");
        }
      } catch (err) {
        if (err?.name === "AbortError") throw err;
      }
      const fh = await resolveRelFileHandle(item.fileName);
      if (typeof window.showOpenFilePicker === "function") {
        await window.showOpenFilePicker({ startIn: fh, multiple: false });
        return { mode: "file-picker" };
      }
      if (typeof window.showDirectoryPicker === "function") {
        await window.showDirectoryPicker({ startIn: state.dirHandle, mode: "read" });
        return { mode: "dir-picker" };
      }
      throw new Error("当前浏览器不支持文件夹定位");
    }

    function rememberDirPath(folderName, dirAbs) {
      const d = String(dirAbs || "").trim();
      if (!d || !folderName) return;
      try {
        localStorage.setItem(dirPathKey(folderName), d);
      } catch (_) {}
      updatePathBanner();
    }

    function readRememberedDir(folderName) {
      try {
        return localStorage.getItem(dirPathKey(folderName)) || "";
      } catch (_) {
        return "";
      }
    }

    function pathBaseName(p) {
      const s = String(p || "").replace(/[\\/]+$/, "");
      const i = Math.max(s.lastIndexOf("/"), s.lastIndexOf("\\"));
      return i >= 0 ? s.slice(i + 1) : s;
    }

    function pathBannerDismissKey(folderName) {
      return `devtools-mdm-path-banner-dismiss:${String(folderName || "").toLowerCase()}`;
    }

    function isPathBannerDismissed(folderName) {
      try {
        return sessionStorage.getItem(pathBannerDismissKey(folderName)) === "1";
      } catch (_) {
        return false;
      }
    }

    function dismissPathBanner(folderName) {
      try {
        sessionStorage.setItem(pathBannerDismissKey(folderName), "1");
      } catch (_) {}
      updatePathBanner();
    }

    function updatePathBanner() {
      const el = els.pathBanner;
      if (!el) return;
      if (state.mode !== "dir" || !state.dirHandle) {
        el.hidden = true;
        return;
      }
      const folderName = state.dirHandle.name;
      const remembered = readRememberedDir(folderName);
      if (remembered) {
        el.hidden = true;
        if (els.dirLabel && !els.dirLabel.dataset.pathHint) {
          /* keep label; path shown via toast when remembered */
        }
        return;
      }
      if (isPathBannerDismissed(folderName)) {
        el.hidden = true;
        return;
      }
      if (els.pathBannerText) {
        els.pathBannerText.textContent =
          `尚未记住「${folderName}」的本机路径：复制文件路径前请确认一次（本机选同一文件夹或粘贴，无需全盘扫描）`;
      }
      el.hidden = false;
    }

    /** 经统一桥弹出系统选文件夹，记住绝对路径（需与当前库文件夹名一致或用户确认） */
    async function pickAndRememberAbsDir(folderName) {
      const api = window.devtoolsBridgeToken;
      if (!api?.pickLocalDir) {
        setErr("请硬刷新页面以加载桥接口，或改用「粘贴路径」");
        return "";
      }
      setSaveStatus("等待本机选择文件夹…");
      toast("请在本机对话框中选中与当前库相同的文件夹");
      try {
        const res = await api.pickLocalDir({
          title: `请选择「${folderName}」文件夹（与浏览器里选的是同一个）`,
        });
        const abs = String(res?.path || "").trim();
        if (!abs) return "";
        const base = res?.name || pathBaseName(abs);
        if (base && folderName && base !== folderName) {
          const ok = await confirmModal({
            title: "文件夹名不一致",
            body:
              `浏览器连接的是「${folderName}」，本机选的是「${base}」。\n\n` +
              `若确认是同一目录（或链接/别名），仍可记住并用于复制路径。`,
            okText: "仍要记住",
          });
          if (!ok) return "";
        }
        rememberDirPath(folderName, abs);
        setErr("");
        toast(`已记住路径：${abs}`);
        return abs;
      } catch (err) {
        if (err?.name === "AbortError" || /取消/.test(String(err?.message || err))) {
          toast("已取消选择");
          return "";
        }
        setErr(String(err?.message || err));
        return "";
      } finally {
        setSaveStatus("");
      }
    }

    /**
     * 引导记住本机路径：连接新库时弹一次；老用户用顶栏条。
     * @param {{ reason?: "connect"|"banner"|"manual" }} [opts]
     */
    async function ensureDirPathGuided({ reason = "banner" } = {}) {
      if (state.mode !== "dir" || !state.dirHandle) return false;
      const folderName = state.dirHandle.name;
      if (readRememberedDir(folderName)) {
        updatePathBanner();
        return true;
      }
      updatePathBanner();

      if (reason !== "connect" && reason !== "manual") return false;

      return new Promise((resolve) => {
        const box = els.modalBox;
        const bridgeOk = Boolean(window.devtoolsBridgeToken?.pickLocalDir);
        box.innerHTML =
          `<div class="mdm-modal-head"><strong>记住本机路径（只需一次）</strong></div>` +
          `<p class="mdm-modal-body">浏览器能管理「${escapeHtml(folderName)}」里的文档，但不会告诉网页它在磁盘上的完整路径。\n\n` +
          `选一次同一文件夹或粘贴路径后，右键「复制文件路径」即可直接复制，无需全盘扫描。</p>` +
          `<div class="mdm-modal-foot" style="flex-wrap:wrap;gap:0.4rem">` +
          (bridgeOk
            ? `<button type="button" class="primary-btn" data-rp="pick">本机选择同一文件夹</button>`
            : "") +
          `<button type="button" class="secondary-btn" data-rp="paste">粘贴路径</button>` +
          `<button type="button" class="ghost-btn" data-rp="later">以后再说</button>` +
          `</div>`;
        els.modal.hidden = false;
        const finish = async (act) => {
          closeModal();
          if (act === "pick") {
            const abs = await pickAndRememberAbsDir(folderName);
            resolve(Boolean(abs));
            return;
          }
          if (act === "paste") {
            const dir = await askDirPathModal(folderName, {
              purpose: "copy",
              hint: "粘贴当前库文件夹的完整路径（例如 D:\\notes）",
            });
            if (!dir) {
              resolve(false);
              return;
            }
            rememberDirPath(folderName, dir);
            toast(`已记住路径：${dir}`);
            resolve(true);
            return;
          }
          dismissPathBanner(folderName);
          resolve(false);
        };
        els.modal.onclick = (e) => {
          if (e.target === els.modal) void finish("later");
        };
        box.onclick = (e) => {
          const b = e.target.closest?.("[data-rp]");
          if (!b) return;
          void finish(b.dataset.rp);
        };
      });
    }

    function joinItemPath(dir, fileName) {
      if (!dir || !fileName) return "";
      return MP.joinDocPath ? MP.joinDocPath(dir, fileName) : "";
    }

    function copyTextSync(text) {
      const s = String(text ?? "");
      if (!s) return false;
      try {
        const ta = document.createElement("textarea");
        ta.value = s;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        ta.style.top = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, s.length);
        const ok = document.execCommand("copy");
        ta.remove();
        return ok;
      } catch (_) {
        return false;
      }
    }

    /** 同步快路径：已记住目录时立刻复制（仍在点击手势内，剪贴板最稳） */
    function tryCopyItemPathSync(item) {
      if (!item?.fileName || state.mode !== "dir" || !state.dirHandle) return false;
      const folderName = state.dirHandle.name;
      const path = joinItemPath(readRememberedDir(folderName), item.fileName);
      if (!path) return false;
      if (!copyTextSync(path)) return false;
      setErr("");
      toast(`已复制路径：${path}`);
      return true;
    }

    async function finishCopyAbsPath(path) {
      const abs = String(path || "").trim();
      if (!abs) {
        setErr("路径无效");
        return false;
      }
      const ok = (await copyText(abs, { preferExec: true })) || copyTextSync(abs);
      if (ok) {
        setErr("");
        toast(`已复制路径：${abs}`);
        return true;
      }
      // 异步丢手势时常见：弹窗用按钮再复制一次
      const copied = await askCopyPathModal(abs);
      if (!copied) setErr(`复制失败，请手动复制：${abs}`);
      return copied;
    }

    /**
     * 复制完整路径：
     * 1) 已记住目录 → 同步直接复制
     * 2) 未记住 → 引导本机选同一文件夹 / 粘贴（不扫盘）
     * 3) 剪贴板失败 → 弹「一键复制」
     */
    async function copyItemPath(item) {
      if (!item) return;
      if (state.mode !== "dir" || !state.dirHandle) {
        setErr("仅「文件夹」模式有本机文件路径");
        toast("仅「文件夹」模式有本机文件路径");
        return;
      }
      if (!item.fileName) {
        setErr("当前文档没有文件名");
        toast("当前文档没有文件名");
        return;
      }
      if (tryCopyItemPathSync(item)) return;

      const folderName = state.dirHandle.name;
      if (!readRememberedDir(folderName)) {
        updatePathBanner();
        const ok = await ensureDirPathGuided({ reason: "manual" });
        if (!ok) {
          setErr("请先记住本机路径后再复制");
          return;
        }
        if (tryCopyItemPathSync(item)) return;
      }
      await finishCopyAbsPath(joinItemPath(readRememberedDir(folderName), item.fileName));
    }

    /** 右键菜单 / 工具栏统一入口 */
    function copyItemPathFromUi(item) {
      if (!item) return;
      if (tryCopyItemPathSync(item)) return;
      void copyItemPath(item);
    }

    async function revealItemLocation(item) {
      if (!item) return;
      if (state.mode !== "dir" || !state.dirHandle) {
        setErr("仅「文件夹」模式能定位本机文件；本地存储模式下文件在浏览器里");
        return;
      }
      const api = window.devtoolsBridgeToken;
      const folderName = state.dirHandle.name;
      const joinPath = (dir) => {
        const p = MP.joinDocPath ? MP.joinDocPath(dir, item.fileName) : "";
        if (!p) throw new Error("文件夹路径或文件名无效");
        return p;
      };
      const revealByPath = async (dir) => {
        const res = await api.revealLocalPath({ path: joinPath(dir) });
        try {
          localStorage.setItem(dirPathKey(folderName), String(dir).trim());
        } catch (_) {}
        setErr("");
        const shown = res?.path || joinPath(dir);
        toast(`已在本机打开：${shown}`);
      };
      // 1) 之前记住过文件夹路径 → 直接精确定位（最快最稳）
      let saved = "";
      try {
        saved = localStorage.getItem(dirPathKey(folderName)) || "";
      } catch (_) {}
      if (saved && api?.revealLocalPath) {
        setSaveStatus("正在本机定位…");
        try {
          await revealByPath(saved);
          setSaveStatus("");
          return;
        } catch (_) {
          setSaveStatus("");
        }
      }
      // 2) 浏览器原生兜底：直接唤起系统选择器定位到该文件（不需要桥，秒开）
      setSaveStatus("正在定位…");
      try {
        await revealInBrowser(item);
        setSaveStatus("");
        setErr("");
        toast(`已定位：${item.fileName}`);
        return;
      } catch (err) {
        setSaveStatus("");
        if (err?.name === "AbortError") return; // 用户自己取消了
      }
      // 3) 未记住路径：引导本机选目录 / 粘贴（不扫盘）
      updatePathBanner();
      const ok = await ensureDirPathGuided({ reason: "manual" });
      if (!ok) {
        setErr("请先记住本机路径后再打开文件位置");
        return;
      }
      const remembered = readRememberedDir(folderName);
      if (!remembered || !api?.revealLocalPath) {
        setErr("已记住路径，但本机桥不可用；请启动统一桥后重试");
        return;
      }
      try {
        setSaveStatus("正在本机定位…");
        await revealByPath(remembered);
        setSaveStatus("");
      } catch (err2) {
        setSaveStatus("");
        setErr(`打开文件位置失败：${err2.message || err2}`);
      }
    }

    async function togglePin(item) {
      if (!item) return;
      item.pinned = !item.pinned;
      await saveIndexToStorage();
      renderSidebar();
      refreshToolsDocActions();
      toast(item.pinned ? "已置顶" : "已取消置顶");
    }

    async function duplicateItem(item) {
      try {
        const cur = item.id === state.currentId ? getEditorText() : null;
        const fm = parseFrontMatter(item.unsaved ? "" : await readDocText(item));
        const title = `${item.title}（副本）`;
        const copy = {
          ...item,
          id: uid(),
          title,
          titleSaved: title,
          // 放在原文旁边，相对图片才还能显示
          fileName: await freeFileName(title, null, dirPrefixOfFileName(item.fileName)),
          fileMtime: 0,
          histKey: undefined,
          pinned: false,
          order: undefined,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        await writeDocText(copy, buildFrontMatterBlock({ ...copy, fmHead: fm.head }, cur ?? fm.body));
        state.index.items.push(copy);
        normalizeOrders();
        await saveIndexToStorage();
        renderSidebar();
        toast("已复制");
      } catch (err) {
        setErr(`复制失败：${err.message || err}`);
      }
    }

    /** 改标题并让文件名跟随；返回 [旧路径, 新路径]。读不到原文就抛错，绝不拿空文覆盖 */
    async function retitleDoc(item, title) {
      const oldName = item.fileName;
      if (item.unsaved) {
        item.title = title;
        return [oldName, oldName];
      }
      if (!(await settleForRewrite(item))) throw new Error("文件刚被外部修改，请先处理上方提示");
      const raw = await readDocText(item);
      const fm = parseFrontMatter(raw);
      const nextName = await freeFileName(title, item, dirPrefixOfFileName(oldName));
      await writeRenamedDoc(item, nextName, fm.head ? buildFrontMatterBlock({ ...item, title, fmHead: fm.head }, fm.body) : raw);
      item.title = title;
      item.titleSaved = title;
      item.updatedAt = Date.now();
      return [oldName, nextName];
    }

    async function renameItem(item, newTitle) {
      if (!item) return;
      const title = String(newTitle || "").trim() || "未命名";
      if (title === item.title) {
        renderSidebar();
        return;
      }
      let refs = 0;
      try {
        const [oldName, nextName] = await retitleDoc(item, title);
        if (state.currentId === item.id && els.title) els.title.value = title;
        if (item.unsaved) {
          state.dirty = true;
          updateSaveBtn();
          scheduleAutoSave();
        } else {
          refs = await updateIncomingRefs(oldName, nextName);
          await saveIndexToStorage();
        }
      } catch (err) {
        setErr(`重命名失败：${err.message || err}`);
        renderSidebar();
        return;
      }
      renderSidebar();
      toast(refs ? `已重命名，并更新 ${refs} 篇文档中的引用` : "已重命名");
    }

    function startInlineRename(id) {
      const btn = els.list?.querySelector(`[data-id="${id}"]`);
      const span = btn?.querySelector(".mdm-item-title");
      const item = findItem(id);
      if (!span || !item) return;
      const input = document.createElement("input");
      input.className = "mdm-rename-input mono";
      input.value = item.title || "";
      span.replaceWith(input);
      input.focus();
      input.select();
      let done = false;
      const commit = async (save) => {
        if (done) return;
        done = true;
        if (save) await renameItem(item, input.value);
        else renderSidebar();
      };
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          void commit(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          void commit(false);
        }
      });
      const createdAt = Date.now();
      input.addEventListener("blur", () => {
        // 刚创建就失焦多半是异步渲染抢焦点（不是用户点走）→ 抢回来，避免改名瞬间被提交
        if (Date.now() - createdAt < 350 && document.body.contains(input)) {
          setTimeout(() => {
            try {
              if (document.body.contains(input) && document.activeElement !== input) input.focus();
            } catch (_) {}
          }, 60);
          return;
        }
        void commit(true);
      });
      input.addEventListener("click", (e) => e.stopPropagation());
    }

    let listCtxEl = null;
    function closeListCtx() {
      if (listCtxEl) {
        listCtxEl.remove();
        listCtxEl = null;
      }
    }

    /**
     * 用独立 MD 阅读页打开（尽量 PWA/应用窗，而非浏览器标签）。
     * - 禁止先开 about:blank（会掉成系统浏览器标签）
     * - 手势内直接 open 阅读页 URL + popup 命名窗；正文 localStorage 交接
     * - 阅读页监听 storage，晚到的交接也能灌入
     */
    function openMdReadAppWindow(url) {
      const aw = screen.availWidth || window.innerWidth || 1200;
      const ah = screen.availHeight || window.innerHeight || 800;
      const w = Math.min(1100, Math.max(720, Math.round(aw * 0.82)));
      const h = Math.min(920, Math.max(560, Math.round(ah * 0.88)));
      const left = Math.max(0, Math.round((aw - w) / 2));
      const top = Math.max(0, Math.round((ah - h) / 2));
      try {
        return window.open(
          url,
          "devtools-mdread",
          `popup=yes,width=${w},height=${h},left=${left},top=${top}`
        );
      } catch (_) {
        return null;
      }
    }

    function snapshotThemeVarsForMdRead() {
      // 把当前预览页已生效的主题变量交给阅读页，保证打开瞬间颜色一致
      try {
        const cs = getComputedStyle(document.documentElement);
        const keys = [
          "--bg-0",
          "--bg-1",
          "--ink",
          "--muted",
          "--line",
          "--accent",
          "--accent-2",
          "--link",
          "--link-hover",
          "--danger",
          "--panel",
          "--panel-strong",
          "--bg-base-0",
          "--bg-base-1",
          "--bg-base-2",
          "--theme-scheme",
        ];
        const vars = {};
        keys.forEach((k) => {
          const v = cs.getPropertyValue(k).trim();
          if (v) vars[k] = v;
        });
        if (!vars["--theme-scheme"]) {
          vars["--theme-scheme"] = document.documentElement.dataset.themeScheme || "dark";
        }
        if (vars["--bg-0"]) {
          localStorage.setItem("devtools-theme-vars-v1", JSON.stringify(vars));
        }
      } catch (_) {}
    }

    function writeMdReadHandoff(item, rawText) {
      const HANDOFF_KEY = "devtools-mdread-doc";
      const fm = parseFrontMatter(String(rawText || ""));
      const body = fm.body != null ? String(fm.body) : String(rawText || "");
      snapshotThemeVarsForMdRead();
      const payload = JSON.stringify({
        id: item?.id || "",
        fileName: item?.fileName || "",
        fileMtime: Number(item?.fileMtime) || 0,
        mode: state.mode,
        // 编辑器里有未落盘的改动：阅读页以这份为准，否则以库里全文为准
        dirty: item?.id === state.currentId && state.dirty,
        text: body,
        title:
          item.title ||
          String(item.fileName || "").replace(/\.(md|markdown|txt)$/i, "") ||
          "document",
        t: Date.now(),
      });
      try {
        localStorage.setItem(HANDOFF_KEY, payload);
      } catch (_) {}
      try {
        sessionStorage.setItem(HANDOFF_KEY, payload);
      } catch (_) {}
      return payload;
    }

    /** 阅读页跟盘：外部改动 / 本机保存后推送（同域另一窗靠 storage 事件） */
    function pushMdReadLive(item, rawText) {
      if (!item?.id) return;
      const LIVE_KEY = "devtools-mdread-live";
      const payload = JSON.stringify({
        id: item.id,
        fileName: item.fileName || "",
        fileMtime: Number(item.fileMtime) || Date.now(),
        text: String(rawText ?? ""),
        title:
          item.title ||
          String(item.fileName || "").replace(/\.(md|markdown|txt)$/i, "") ||
          "document",
        t: Date.now(),
      });
      try {
        localStorage.setItem(LIVE_KEY, payload);
      } catch (_) {}
    }

    async function openInMdRead(item) {
      if (!item) return;
      // 阅读页仅在 ?handoff=1 时消费交接；工具站入口不带此参数 → 空页
      const url = new URL("./mdread/?handoff=1", location.href).href;
      // 尽量同步拿到正文：可先写交接再开窗（阅读页首屏即有内容）
      let raw = null;
      try {
        if (state.currentId === item.id && state.view) {
          // 编辑器里已是去 front matter 的正文
          raw = getEditorText();
        } else if (state.bodyCache?.has(item.id)) {
          raw = state.bodyCache.get(item.id);
        }
      } catch (_) {
        raw = null;
      }
      try {
        if (raw != null) {
          writeMdReadHandoff(item, raw);
          const win = openMdReadAppWindow(url);
          if (!win) {
            setErr("浏览器拦截了阅读页窗口，请允许本站弹窗后重试；或先把「MD 阅读」加到桌面再打开");
          }
          return;
        }
        // 慢路径：手势内先开阅读页（应用窗），读盘后再写交接（storage 事件灌入）
        const win = openMdReadAppWindow(url);
        if (!win) {
          setErr("浏览器拦截了阅读页窗口，请允许本站弹窗后重试；或先把「MD 阅读」加到桌面再打开");
          return;
        }
        const text = await readDocText(item);
        writeMdReadHandoff(item, text);
      } catch (err) {
        setErr(`无法传到阅读页：${err?.message || err}（可直接打开阅读页拖入文件）`);
      }
    }

    function showListCtx(x, y, item) {
      closeListCtx();
      const el = document.createElement("div");
      el.className = "mdm-ctxmenu";
      const fmts = [...LOCAL_FORMATS, ...PANDOC_FORMATS];
      el.innerHTML =
        `<button type="button" data-ctx="open">打开</button>` +
        `<button type="button" data-ctx="mdread">用阅读页打开</button>` +
        `<button type="button" data-ctx="reveal">打开文件位置</button>` +
        `<button type="button" data-ctx="copy-path">复制文件路径</button>` +
        `<button type="button" data-ctx="pin">${item.pinned ? "取消置顶" : "置顶"}</button>` +
        `<button type="button" data-ctx="duplicate">复制</button>` +
        `<button type="button" data-ctx="rename">重命名</button>` +
        `<div class="mdm-ctx-sub"><button type="button" data-ctx="export-toggle">导出 ▸</button>` +
        `<div class="mdm-ctx-submenu" hidden>${fmts
          .map(([v, l]) => `<button type="button" data-ctx-export="${v}">${escapeHtml(l)}</button>`)
          .join("")}</div></div>` +
        `<button type="button" data-ctx="delete" class="is-danger">删除</button>`;
      document.body.appendChild(el);
      if (!x && !y) {
        const btn = els.list?.querySelector(`[data-id="${item.id}"]`);
        const r = btn?.getBoundingClientRect();
        if (r) {
          x = r.left + 8;
          y = r.top + 8;
        }
      }
      const rect = el.getBoundingClientRect();
      el.style.left = `${Math.max(4, Math.min(x, window.innerWidth - rect.width - 8))}px`;
      el.style.top = `${Math.max(4, Math.min(y, window.innerHeight - rect.height - 8))}px`;
      listCtxEl = el;
      // 键盘可达
      el.tabIndex = -1;
      el.focus();
      el.addEventListener("keydown", (e) => {
        const btns = [...el.querySelectorAll("button")].filter((b) => b.offsetParent !== null);
        const idx = btns.indexOf(document.activeElement);
        if (e.key === "ArrowDown") {
          e.preventDefault();
          (btns[idx + 1] || btns[0])?.focus();
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          (btns[idx - 1] || btns[btns.length - 1])?.focus();
        } else if (e.key === "Escape") {
          e.preventDefault();
          closeListCtx();
        }
      });
      el.addEventListener("click", async (e) => {
        const exp = e.target.closest?.("[data-ctx-export]");
        if (exp) {
          closeListCtx();
          // 当前这篇以编辑器里的为准（可能还没存过盘）；别篇读不出就说原因，不导出空文件
          if (item.id === state.currentId) return void exportCurrent(exp.dataset.ctxExport);
          try {
            await exportCurrent(exp.dataset.ctxExport, { item, text: await readDocText(item) });
          } catch (err) {
            setErr(`导出失败：${err.message || err}`);
          }
          return;
        }
        const b = e.target.closest?.("[data-ctx]");
        if (!b) return;
        const act = b.dataset.ctx;
        if (act === "export-toggle") {
          const sub = el.querySelector(".mdm-ctx-submenu");
          if (!sub) return;
          sub.hidden = !sub.hidden;
          if (!sub.hidden) {
            // 靠右就翻到左边、靠下就上移，避免子菜单跑到屏幕外
            sub.style.left = "";
            sub.style.right = "";
            sub.style.top = "0";
            const sr = sub.getBoundingClientRect();
            if (sr.right > window.innerWidth - 8) {
              sub.style.left = "auto";
              sub.style.right = "100%";
            }
            const overflowY = sr.bottom - (window.innerHeight - 8);
            if (overflowY > 0) sub.style.top = `${-Math.round(overflowY)}px`;
          }
          return;
        }
        closeListCtx();
        if (act === "open") void openDoc(item.id);
        else if (act === "mdread") void openInMdRead(item);
        else if (act === "reveal") void revealItemLocation(item);
        else if (act === "copy-path") {
          // 同步 / ClipboardItem 手势写入 / 异步反查
          copyItemPathFromUi(item);
        }
        else if (act === "pin") void togglePin(item);
        else if (act === "duplicate") void duplicateItem(item);
        else if (act === "rename") startInlineRename(item.id);
        else if (act === "delete") void deleteItemById(item);
      });
    }

    function updateSaveBtn() {
      const has = Boolean(findItem(state.currentId));
      if (els.save) {
        els.save.disabled = !has || !state.dirty;
        els.save.textContent = state.dirty ? "保存 *" : "保存";
      }
      if (els.exportToggle) els.exportToggle.disabled = !has;
      if (els.copyBtn) els.copyBtn.disabled = !has;
      refreshToolsDocActions();
    }

    // ---- 分类 / 标签 ----
    function renderMeta() {
      const item = findItem(state.currentId);
      if (els.tagList) {
        els.tagList.innerHTML = (state.index.tags || [])
          .map((t) => `<option value="${escapeHtml(t.name)}"></option>`)
          .join("");
      }
      if (els.tagChips) {
        const tags = item
          ? (item.tagIds || []).map((tid) => (state.index.tags || []).find((t) => t.id === tid)).filter(Boolean)
          : [];
        els.tagChips.innerHTML = tags.length
          ? tags
              .map(
                (t) =>
                  `<span class="mdm-tag">#${escapeHtml(t.name)}<button type="button" class="mdm-tag-x" data-tag-rm="${escapeHtml(t.id)}" aria-label="移除标签">×</button></span>`
              )
              .join("")
          : `<span class="hint tight">暂无</span>`;
      }
    }

    function persistIndexSoon() {
      saveIndexToStorage().catch(() => {});
    }

    // 多标签页冲突提示
    let mdmChannel = null;
    try {
      mdmChannel = new BroadcastChannel("devtools-mdm");
      mdmChannel.onmessage = (e) => {
        if (e.data?.type === "saved" && state.mode && e.data.mode === state.mode) {
          setSaveStatus("⚠ 另一个标签页也在用同一存储，注意冲突");
        }
        // 本地存储模式没有文件时间可比：阅读页勾了任务，直接重载这篇
        if (e.data?.type === "doc-updated" && state.mode === "idb") {
          state.bodyCache.delete(e.data.id);
          if (e.data.id === state.currentId && !state.dirty) void openDoc(state.currentId);
        }
      };
    } catch (_) {}

    /** 标签变化后立即把 front-matter 写回文档（否则外部编辑器会看到旧的 tags） */
    async function syncTagToFile(item) {
      try {
        const raw = await readDocText(item);
        const fm = parseFrontMatter(raw);
        await writeDocText(item, buildFrontMatterBlock({ ...item, fmHead: fm.head }, fm.body));
        state.bodyCache.set(item.id, fm.body);
        state.persistedIdx.delete(item.id);
        refsCache.delete(item.id);
      } catch (_) {}
    }

    /** 当前文档有未写完的改动时交给保存流程一起写：两路同时写一个文件，后写完的旧正文会盖掉新正文 */
    async function writeTagsToDoc(item) {
      if (item.unsaved) return;
      if (item.id !== state.currentId || (!state.dirty && !saveRunning)) {
        if (await settleForRewrite(item)) await syncTagToFile(item);
        return;
      }
      state.dirty = true;
      updateSaveBtn();
      if (state.autosave) await saveCurrent({ silent: true });
    }

    function addTag(name) {
      const item = findItem(state.currentId);
      if (!item) return;
      const n = String(name || "").trim().replace(/^#/, "");
      if (!n) return;
      const id = ensureTag(n);
      if (!id) return;
      item.tagIds = item.tagIds || [];
      if (item.tagIds.includes(id)) return;
      item.tagIds.push(id);
      persistIndexSoon();
      void writeTagsToDoc(item);
      renderSidebar();
      renderMeta();
    }

    function removeTag(id) {
      const item = findItem(state.currentId);
      if (!item) return;
      const before = (item.tagIds || []).length;
      item.tagIds = (item.tagIds || []).filter((x) => x !== id);
      if (item.tagIds.length === before) return;
      persistIndexSoon();
      void writeTagsToDoc(item);
      renderSidebar();
      renderMeta();
    }

    // ---- import ----
    // 按格式选最高质量引擎：
    //   md/txt → 直读
    //   docx/odt/rtf/epub/html/pptx/xlsx/csv… → Pandoc（结构最优）→ MinerU → Docling → 浏览器
    //   pdf/图片/旧 doc/ofd/mhtml… → MinerU（视觉/OCR 最优）→ Docling → 浏览器
    const IMPORT_EXT_RE =
      /\.(md|markdown|txt|text|html?|shtml|mhtml|mht|docx?|pdf|pptx?|xlsx?|rtf|odt|ods|odp|epub|ofd|csv|tsv|png|jpe?g|webp|gif|tiff?|bmp|jp2)$/i;
    const BRIDGE_CONVERT_RE =
      /\.(pdf|ofd|epub|html?|shtml|mhtml|mht|csv|tsv|rtf|docx?|pptx?|xlsx?|odt|ods|odp|png|jpe?g|webp|gif|tiff?|bmp|jp2)$/i;
    const IMPORT_HINT =
      ".md/.txt 直读 · 结构化 Office/HTML/EPUB→Pandoc · PDF/图片/扫描→MinerU advanced";

    function isLegacyWordDoc(f) {
      const name = String(f?.name || "");
      return /\.doc$/i.test(name) && !/\.docx$/i.test(name);
    }

    /** 该格式是否应以 Pandoc 为第一引擎（见 lib/doc-quality-router.js） */
    function prefersPandoc(name, type) {
      if (typeof QR.prefersPandoc === "function") return QR.prefersPandoc(name, type);
      if (isLegacyWordDoc({ name })) return false;
      return /\.(docx|odt|rtf|epub|html?|shtml|pptx|xlsx|csv|tsv|rst|tex|org)$/i.test(name);
    }

    function isImportableDoc(f) {
      if (!f) return false;
      const name = String(f.name || "");
      const type = String(f.type || "");
      if (IMPORT_EXT_RE.test(name)) return true;
      if (/markdown/i.test(type)) return true;
      if (type === "text/plain" || type === "text/html" || type === "application/pdf") return true;
      if (/msword|officedocument\.(wordprocessingml|presentationml|spreadsheetml)/i.test(type)) return true;
      if (/^image\/(png|jpeg|webp|gif|tiff|bmp)$/i.test(type)) return true;
      return false;
    }

    function wantsBridgeConvert(file) {
      const name = String(file?.name || "");
      const type = String(file?.type || "");
      if (BRIDGE_CONVERT_RE.test(name)) return true;
      if (type === "application/pdf" || type === "text/html") return true;
      if (/msword|officedocument\.(wordprocessingml|presentationml|spreadsheetml)/i.test(type)) return true;
      if (/^image\//i.test(type)) return true;
      return false;
    }

    /** UTF-8 优先，失败再试 GBK（Chromium）；带 BOM 的 UTF-16 也能读 */
    async function readTextSmart(file) {
      const buf = await file.arrayBuffer();
      const u8 = new Uint8Array(buf);
      if (u8.length >= 3 && u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) {
        return new TextDecoder("utf-8").decode(u8.subarray(3));
      }
      if (u8.length >= 2 && u8[0] === 0xff && u8[1] === 0xfe) {
        return new TextDecoder("utf-16le").decode(u8.subarray(2));
      }
      if (u8.length >= 2 && u8[0] === 0xfe && u8[1] === 0xff) {
        return new TextDecoder("utf-16be").decode(u8.subarray(2));
      }
      try {
        return new TextDecoder("utf-8", { fatal: true }).decode(u8);
      } catch (_) {
        try {
          return new TextDecoder("gbk").decode(u8);
        } catch (_) {
          return new TextDecoder("utf-8").decode(u8);
        }
      }
    }

    function pdfTextContentToPlain(content) {
      let out = "";
      for (const it of content.items || []) {
        out += it.str || "";
        if (it.hasEOL) out += "\n";
      }
      return out.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    }

    async function ensurePdfjsReady() {
      await ensureVendor("pdfjs");
      const pdfjs = window.pdfjsLib;
      if (!pdfjs?.getDocument) throw new Error("PDF 库未就绪");
      const resolve = window.resolveToolsAssetUrl || window.DevToolsResolveToolsAsset;
      if (pdfjs.GlobalWorkerOptions && typeof resolve === "function") {
        pdfjs.GlobalWorkerOptions.workerSrc = resolve("vendor/pdfjs/pdf.worker.min.js");
      }
      return pdfjs;
    }

    let mineruHealthCache = { t: 0, data: null };
    let doclingHealthCache = { t: 0, data: null };
    let pandocHealthCache = { t: 0, data: null };

    async function probeEngineHealth(mount, key) {
      try {
        const res = await fetch(`${baseUrl()}/${mount}/health`, { method: "GET", cache: "no-store" });
        const data = await res.json().catch(() => null);
        const eng = key ? data?.[key] : data?.pandoc;
        const ready = !!(res.ok && data?.ok && (key ? eng?.ok : data?.pandoc?.ok));
        return {
          bridge: true,
          ready,
          error: eng?.error || data?.error || "",
          mount,
        };
      } catch (_) {
        return { bridge: false, ready: false, error: "本机桥未启动", mount };
      }
    }

    async function probeMineruHealth() {
      const now = Date.now();
      if (mineruHealthCache.data && now - mineruHealthCache.t < 20000) return mineruHealthCache.data;
      const out = await probeEngineHealth("mineru", "mineru");
      mineruHealthCache = { t: now, data: out };
      return out;
    }

    async function probeDoclingHealth() {
      const now = Date.now();
      if (doclingHealthCache.data && now - doclingHealthCache.t < 20000) return doclingHealthCache.data;
      const out = await probeEngineHealth("docling", "docling");
      doclingHealthCache = { t: now, data: out };
      return out;
    }

    async function probePandocHealth() {
      const now = Date.now();
      if (pandocHealthCache.data && now - pandocHealthCache.t < 20000) return pandocHealthCache.data;
      const out = await probeEngineHealth("pandoc", "pandoc");
      pandocHealthCache = { t: now, data: out };
      return out;
    }

    function fileToBase64(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const s = String(reader.result || "");
          const i = s.indexOf(",");
          resolve(i >= 0 ? s.slice(i + 1) : s);
        };
        reader.onerror = () => reject(reader.error || new Error("读取文件失败"));
        reader.readAsDataURL(file);
      });
    }

    async function convertViaBridge(mount, label, file, { forceOcr = false, signal, onStage } = {}) {
      const sizeKb = Math.max(1, Math.round((file.size || 0) / 1024));
      onStage?.(`上传桥…（${sizeKb} KB）`);
      const dataBase64 = await fileToBase64(file);
      if (signal?.aborted) throw new Error("已取消");
      const t0 = Date.now();
      const stageBase =
        mount === "mineru"
          ? "MinerU 最高质量转换中（PDF/图 advanced；可很久，请看黑窗口）"
          : mount === "pandoc"
            ? "Pandoc 结构化转换中（质量优先）"
            : `${label} 转换中（含 OCR；大文件可能需数分钟）`;
      const tickStage = () => {
        const sec = Math.round((Date.now() - t0) / 1000);
        onStage?.(`${stageBase} · 已 ${sec}s · 可看本机桥黑窗口日志`);
      };
      tickStage();
      const tick = setInterval(tickStage, 1000);
      let res;
      try {
        const body =
          mount === "pandoc"
            ? {
                filename: file.name || "document.bin",
                dataBase64,
                to: "gfm",
              }
            : {
                filename: file.name || "document.bin",
                dataBase64,
                forceOcr: !!forceOcr,
              };
        res = await fetch(`${baseUrl()}/${mount}/convert`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Adb-Token": token(),
            "X-Ffmpeg-Token": token(),
          },
          body: JSON.stringify(body),
          signal,
        });
      } finally {
        clearInterval(tick);
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        const msg = data?.error || `桥转换失败（HTTP ${res.status}）`;
        throw new Error(msg);
      }
      const md = String(data.markdown || "").trim();
      if (!md) throw new Error(`${label} 输出为空`);
      const sec = Math.round((Date.now() - t0) / 1000);
      const imgN = Number(data.imagesEmbedded) || 0;
      const tableHint = data.hasTable ? "含表格" : "未检出表格语法";
      onStage?.(`${label} 完成 · ${sec}s · ${tableHint}${imgN ? ` · 内联图 ${imgN}` : ""}`);
      return {
        text: md,
        via: mount,
        imagesEmbedded: imgN,
        hasTable: !!data.hasTable,
      };
    }

    async function convertViaMineru(file, opts) {
      return convertViaBridge("mineru", "MinerU", file, opts);
    }

    async function convertViaDocling(file, opts) {
      return convertViaBridge("docling", "Docling", file, opts);
    }

    async function convertViaPandoc(file, opts) {
      return convertViaBridge("pandoc", "Pandoc", file, opts);
    }

    async function runBridgeInstall(mount, label, onProgress) {
      const t0 = Date.now();
      const tip =
        mount === "mineru"
          ? `正在安装 MinerU（建议 GPU；体积较大，已用时 ${Math.round((Date.now() - t0) / 1000)} 秒）…`
          : `正在安装 Docling（约 1–2GB，已用时 ${Math.round((Date.now() - t0) / 1000)} 秒）…`;
      const tick = setInterval(() => {
        const sec = Math.round((Date.now() - t0) / 1000);
        onProgress?.(
          mount === "mineru"
            ? `正在安装 MinerU（建议 GPU；体积较大，已用时 ${sec} 秒）…`
            : `正在安装 Docling（约 1–2GB，已用时 ${sec} 秒）…`
        );
      }, 1000);
      onProgress?.(tip);
      try {
        const res = await fetch(`${baseUrl()}/${mount}/install`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Adb-Token": token(),
            "X-Ffmpeg-Token": token(),
          },
          body: "{}",
        });
        const data = await res.json().catch(() => null);
        if (!data?.ok) throw new Error(data?.error || "安装请求失败");
        if (data.installed) {
          mineruHealthCache = { t: 0, data: null };
          doclingHealthCache = { t: 0, data: null };
          return true;
        }
        const fallbackCmd =
          mount === "mineru" ? 'pip install -U "mineru[full]"' : 'pip install "docling[rapidocr]"';
        if (data.needsManual) {
          const detail = String(data.message || "").trim();
          if (detail) throw new Error(detail);
          throw new Error(`请手动安装：${data.command || fallbackCmd}`);
        }
        throw new Error(data.message || data.output || "安装未完成");
      } finally {
        clearInterval(tick);
      }
    }

    async function runMineruInstall(onProgress) {
      return runBridgeInstall("mineru", "MinerU", onProgress);
    }

    async function runDoclingInstall(onProgress) {
      return runBridgeInstall("docling", "Docling", onProgress);
    }

    /** 浏览器路径（无桥 / 引擎未装 / 桥失败时的回退） */
    async function fileToMarkdownBrowser(file, { onStage } = {}) {
      const name = String(file.name || "");
      const type = String(file.type || "");
      if (isLegacyWordDoc(file)) {
        throw new Error("旧版 .doc 需本机桥 MinerU（flash）；无桥请另存为 .docx");
      }
      if (/\.(md|markdown)$/i.test(name) || /markdown/i.test(type)) {
        onStage?.("读取 Markdown…");
        return await readTextSmart(file);
      }
      if (/\.(txt|text)$/i.test(name) || type === "text/plain") {
        onStage?.("读取文本…");
        return await readTextSmart(file);
      }
      if (/\.html?$/i.test(name) || type === "text/html") {
        onStage?.("浏览器转换 HTML…");
        if (typeof window.TurndownService !== "function") await ensureVendor("turndown");
        if (typeof window.TurndownService !== "function") throw new Error("HTML 转换库未就绪");
        const html = await readTextSmart(file);
        const md = htmlToMarkdown(html);
        if (!String(md || "").trim()) throw new Error("HTML 转 Markdown 为空");
        return md;
      }
      if (/\.docx$/i.test(name) || /officedocument\.wordprocessingml/i.test(type)) {
        onStage?.("浏览器转换 Word…");
        await ensureVendor("mammoth");
        if (typeof window.TurndownService !== "function") await ensureVendor("turndown");
        if (typeof window.mammoth?.convertToHtml !== "function") throw new Error("Word 转换库未就绪");
        if (typeof window.TurndownService !== "function") throw new Error("HTML 转换库未就绪");
        const result = await window.mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
        const md = htmlToMarkdown(result.value || "");
        if (!String(md || "").trim()) throw new Error("Word 转 Markdown 为空");
        return md;
      }
      if (/\.pdf$/i.test(name) || type === "application/pdf") {
        onStage?.("浏览器抽取 PDF 文本（无 OCR）…");
        const pdfjs = await ensurePdfjsReady();
        const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
        const parts = [];
        for (let i = 1; i <= doc.numPages; i += 1) {
          const page = await doc.getPage(i);
          const plain = pdfTextContentToPlain(await page.getTextContent());
          if (plain) parts.push(plain);
        }
        try {
          doc.destroy?.();
        } catch (_) {}
        const body = parts.join("\n\n").trim();
        if (!body) {
          throw new Error(
            'PDF 无可提取文本（可能是扫描件）。请启动本机桥并安装 MinerU（建议 GPU）：pip install -U "mineru[full]"；无 GPU 可装 Docling：pip install "docling[rapidocr]"'
          );
        }
        return body;
      }
      if (/\.(pptx|xlsx)$/i.test(name) || /officedocument\.(presentationml|spreadsheetml)/i.test(type)) {
        throw new Error("PPTX/XLSX 需本机桥 MinerU 或 Docling（启动桥后可一键安装）");
      }
      if (/\.(png|jpe?g|webp|tiff?|bmp)$/i.test(name) || /^image\//i.test(type)) {
        throw new Error("图片 OCR 需本机桥 MinerU 或 Docling（启动桥后可一键安装）");
      }
      throw new Error("不支持的格式");
    }

    function canBrowserFallback(name, type) {
      return (
        /\.(pdf|docx|html?)$/i.test(name) ||
        type === "application/pdf" ||
        type === "text/html" ||
        /wordprocessingml/i.test(type)
      );
    }

    /**
     * 转成 Markdown：按格式选最高质量引擎链。
     * opts.onStage(msg) / opts.signal / opts.allowInstall
     */
    async function fileToMarkdown(file, opts = {}) {
      const onStage = opts.onStage;
      const signal = opts.signal;
      const name = String(file.name || "");
      const type = String(file.type || "");

      if (/\.(md|markdown)$/i.test(name) || /markdown/i.test(type)) {
        return { text: await fileToMarkdownBrowser(file, { onStage }), via: "raw" };
      }
      if (/\.(txt|text)$/i.test(name) || type === "text/plain") {
        return { text: await fileToMarkdownBrowser(file, { onStage }), via: "raw" };
      }

      if (!wantsBridgeConvert(file)) {
        return { text: await fileToMarkdownBrowser(file, { onStage }), via: "browser" };
      }

      const forceOcr = /\.(png|jpe?g|webp|gif|tiff?|bmp|jp2)$/i.test(name) || /^image\//i.test(type);
      const route =
        typeof QR.importRoute === "function"
          ? QR.importRoute(name, type)
          : { primary: prefersPandoc(name, type) ? "pandoc" : "mineru", chain: null };
      const wantPandoc = route.primary === "pandoc";
      const [pandocH, mineruH, doclingH] = await Promise.all([
        probePandocHealth(),
        probeMineruHealth(),
        probeDoclingHealth(),
      ]);
      const bridgeUp = !!(pandocH.bridge || mineruH.bridge || doclingH.bridge);
      const readyMap = {
        pandoc: pandocH.ready,
        mineru: mineruH.ready,
        docling: doclingH.ready,
      };
      const fnMap = {
        pandoc: { fn: convertViaPandoc, label: "Pandoc", via: "pandoc" },
        mineru: { fn: convertViaMineru, label: "MinerU", via: "mineru" },
        docling: { fn: convertViaDocling, label: "Docling", via: "docling" },
      };

      /** @type {{ fn: Function, label: string, via: string }[]} */
      const chain = [];
      const planned = Array.isArray(route.chain) && route.chain.length
        ? route.chain.filter((e) => e !== "raw" && e !== "browser")
        : wantPandoc
          ? ["pandoc", "mineru", "docling"]
          : ["mineru", "docling"];
      for (const eng of planned) {
        if (readyMap[eng] && fnMap[eng]) chain.push(fnMap[eng]);
      }

      async function tryOne(entry) {
        const r = await entry.fn(file, { forceOcr, signal, onStage });
        return {
          text: r.text,
          via: r.via || entry.via,
          imagesEmbedded: r.imagesEmbedded || 0,
          hasTable: !!r.hasTable,
        };
      }

      let lastErr = null;
      for (let i = 0; i < chain.length; i += 1) {
        const entry = chain[i];
        try {
          if (i === 0) {
            onStage?.(
              wantPandoc
                ? `质量路由：${entry.label}（结构化优先）…`
                : `质量路由：${entry.label}（PDF/图/OCR 优先）…`
            );
          } else {
            onStage?.(`${chain[i - 1].label} 未成功，改用 ${entry.label}…`);
          }
          return await tryOne(entry);
        } catch (err) {
          const msg = String(err?.message || err);
          if (signal?.aborted || /已取消|AbortError/i.test(msg) || /已取消/i.test(String(err?.name || ""))) {
            throw new Error("已取消");
          }
          lastErr = err;
          onStage?.(`${entry.label} 失败：${msg.slice(0, 80)}`);
        }
      }

      if (
        opts.allowInstall !== false &&
        bridgeUp &&
        !wantPandoc &&
        !mineruH.ready &&
        (/\.(pdf|png|jpe?g|webp|gif|tiff?|bmp|jp2|ofd|mhtml|mht|doc)$/i.test(name) ||
          /^image\//i.test(type) ||
          isLegacyWordDoc(file))
      ) {
        throw Object.assign(new Error(mineruH.error || doclingH.error || "未安装文档转换引擎"), {
          code: "MINERU_MISSING",
        });
      }

      if (
        opts.allowInstall !== false &&
        bridgeUp &&
        wantPandoc &&
        !pandocH.ready &&
        !mineruH.ready &&
        !doclingH.ready
      ) {
        // 结构化文档：先引导装 Pandoc（轻量）；用户也可稍后装 MinerU
        throw Object.assign(new Error(pandocH.error || "未安装 Pandoc"), { code: "PANDOC_MISSING" });
      }

      if (canBrowserFallback(name, type)) {
        onStage?.(
          bridgeUp
            ? `桥引擎未就绪/失败，浏览器回退：${String(lastErr?.message || "").slice(0, 60)}`
            : "本机桥未启动，浏览器回退（扫描件无 OCR）…"
        );
        return {
          text: await fileToMarkdownBrowser(file, { onStage }),
          via: "browser",
        };
      }

      throw lastErr || new Error(bridgeUp ? "文档转换失败" : "本机桥未启动，且该格式无浏览器回退");
    }

    /** 导入进度弹层（串行队列；可取消） */
    function openImportProgress(total) {
      const box = els.modalBox;
      const ctrl = { cancelled: false, abort: null };
      els.modal.hidden = false;
      els.modal.onclick = null;
      box.innerHTML =
        `<div class="mdm-modal-head"><strong>正在导入</strong><span class="hint tight" id="mdm-imp-count">0 / ${total}</span></div>` +
        `<p class="mdm-modal-body" id="mdm-imp-name">准备中…</p>` +
        `<p class="hint tight" id="mdm-imp-stage">排队等待</p>` +
        `<div class="mdm-imp-bar" aria-hidden="true"><i id="mdm-imp-bar-fill"></i></div>` +
        `<ul class="mdm-imp-log" id="mdm-imp-log"></ul>` +
        `<div class="mdm-modal-foot"><button type="button" class="ghost-btn" id="mdm-imp-cancel">取消剩余</button></div>`;
      const fill = box.querySelector("#mdm-imp-bar-fill");
      const nameEl = box.querySelector("#mdm-imp-name");
      const stageEl = box.querySelector("#mdm-imp-stage");
      const countEl = box.querySelector("#mdm-imp-count");
      const logEl = box.querySelector("#mdm-imp-log");
      box.querySelector("#mdm-imp-cancel")?.addEventListener("click", () => {
        ctrl.cancelled = true;
        try {
          ctrl.abort?.abort();
        } catch (_) {}
        if (stageEl) stageEl.textContent = "正在取消…（当前文件结束后停止）";
      });
      return {
        ctrl,
        update({ index, total: tot, name, stage, pct }) {
          if (countEl) countEl.textContent = `${index} / ${tot}`;
          if (nameEl) nameEl.textContent = name || "";
          if (stageEl) stageEl.textContent = stage || "";
          if (fill) fill.style.width = `${Math.max(0, Math.min(100, pct ?? (index / tot) * 100))}%`;
        },
        log(line, kind) {
          if (!logEl) return;
          const li = document.createElement("li");
          if (kind) li.dataset.kind = kind;
          li.textContent = line;
          logEl.appendChild(li);
          logEl.scrollTop = logEl.scrollHeight;
        },
        close() {
          closeModal();
        },
      };
    }

    async function importFiles(files, opts = {}) {
      const openAfter = opts.open !== false;
      const quiet = opts.quiet === true;
      if (!state.mode) {
        setErr("请先选择存储位置（顶栏「选择文件夹」或「本地存储模式」）再导入");
        return { ok: 0, fail: 0, lastImported: "" };
      }
      const all = [...(files || [])];
      const relOf = (f) => String(f?.webkitRelativePath || f?.__relPath || f?.name || "").replace(/\\/g, "/");
      const list = all.filter((f) => isImportableDoc(f) && !MP.shouldSkipImportRelPath(relOf(f)));
      // 选整个文件夹时，被正文引用的图片只当图片，不再各自转成一篇文档
      if (all.some((f) => relOf(f).includes("/"))) {
        const isImage = (f) => /\.(png|jpe?g|webp|gif|tiff?|bmp|jp2)$/i.test(f.name || "");
        const cited = new Set();
        for (const f of list.filter((x) => /\.(md|markdown)$/i.test(x.name || ""))) {
          for (const ref of MP.collectRawRefs(await readTextSmart(f))) MP.resolveRefCandidates(relOf(f), ref).forEach((p) => cited.add(p));
        }
        for (let i = list.length - 1; i >= 0; i -= 1) if (isImage(list[i]) && cited.has(relOf(list[i]))) list.splice(i, 1);
      }
      if (!list.length) {
        if (!quiet) toast(`没有可导入的文档（支持 ${IMPORT_HINT}）`);
        return { ok: 0, fail: 0, lastImported: "" };
      }

      const assetMap = new Map();
      for (const f of all) {
        const rel = relOf(f);
        if (!rel || MP.shouldSkipImportAsset(rel)) continue;
        if (!assetMap.has(rel)) assetMap.set(rel, f);
        const base = rel.split("/").pop();
        if (base && !assetMap.has(base)) assetMap.set(base, f);
      }

      let n = 0;
      let imgN = 0;
      let lastImported = "";
      const failMsgs = [];
      /** 原相对路径 → 新文档：全部入库后把文档之间的链接改对 */
      const imported = new Map();

      // 串行队列：MinerU/Docling OCR 吃内存与 GPU/CPU，并发易打爆；单文件失败不影响其它
      let prog = openImportProgress(list.length);
      let offeredInstall = false;

      async function ingestMarkdownText(f, text, note) {
        const checked =
          typeof MP.validateImportMarkdown === "function"
            ? MP.validateImportMarkdown(text, { fileName: f?.name || "" })
            : null;
        if (checked && !checked.ok) {
          throw new Error(checked.error || "Markdown 校验失败");
        }
        const title =
          (checked && checked.title) ||
          parseFrontMatter(text).title ||
          String(f?.name || "").replace(/\.[^.]+$/, "") ||
          "未命名";
        const body = checked ? checked.body : parseFrontMatter(text).body;
        const fmHead = checked ? checked.head : parseFrontMatter(text).head || "";
        const relPath = relOf(f);
        const res = await importDocImages(body, relPath, assetMap);
        imgN += res.imported;
        // 导入文件夹：用根文件夹名自动打标签（单文件导入无相对路径则不加）
        const folderTagName =
          typeof MP.folderTagFromRelPath === "function"
            ? MP.folderTagFromRelPath(relPath, { defaultTagName: DEFAULT_TAG_NAME })
            : "";
        const tagIds = [];
        if (folderTagName) {
          const tid = ensureTag(folderTagName);
          if (tid) tagIds.push(tid);
        }
        const item = {
          id: uid(),
          title,
          titleSaved: title,
          fileName: await freeFileName(title, null),
          tagIds,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          size: new Blob([res.text]).size,
          excerpt: res.text.replace(/\s+/g, " ").trim().slice(0, 160),
        };
        item.fmHead = fmHead;
        await writeDocText(item, buildFrontMatterBlock(item, res.text));
        state.index.items.push(item);
        imported.set(relPath, item);
        n += 1;
        lastImported = item.id;
        prog?.log(note ? `✓ ${f.name}（${note}）` : `✓ ${f.name}`, "ok");
      }

      for (let i = 0; i < list.length; i += 1) {
        if (prog?.ctrl.cancelled) {
          failMsgs.push(`已取消剩余 ${list.length - i} 个文件`);
          prog?.log(`已取消剩余 ${list.length - i} 个`, "warn");
          break;
        }
        const f = list[i];
        const ac = new AbortController();
        if (prog) prog.ctrl.abort = ac;
        prog?.update({
          index: i + 1,
          total: list.length,
          name: f.name,
          stage: "准备转换…",
          pct: (i / list.length) * 100,
        });
        try {
          const converted = await fileToMarkdown(f, {
            signal: ac.signal,
            allowInstall: !offeredInstall,
            onStage: (s) =>
              prog?.update({
                index: i + 1,
                total: list.length,
                name: f.name,
                stage: s,
                pct: ((i + 0.4) / list.length) * 100,
              }),
          });
          const text = typeof converted === "string" ? converted : converted?.text;
          if (typeof text !== "string") {
            throw new Error("转换结果无效（非文本）");
          }
          const via = typeof converted === "string" ? "" : converted?.via || "";
          const viaNote =
            via === "pandoc"
              ? `Pandoc${converted?.hasTable ? "·表" : ""}${converted?.imagesEmbedded ? `·图${converted.imagesEmbedded}` : ""}`
              : via === "mineru"
                ? `MinerU${converted?.hasTable ? "·表" : ""}${converted?.imagesEmbedded ? `·图${converted.imagesEmbedded}` : ""}`
                : via === "docling"
                  ? "Docling"
                  : via === "browser"
                    ? "浏览器回退（无表/图）"
                    : via === "raw"
                      ? ""
                      : via;
          prog?.update({
            index: i + 1,
            total: list.length,
            name: f.name,
            stage: "校验并入库…",
            pct: ((i + 0.85) / list.length) * 100,
          });
          await ingestMarkdownText(f, text, viaNote || undefined);
        } catch (err) {
          if (err?.code === "PANDOC_MISSING" && !offeredInstall) {
            offeredInstall = true;
            prog?.close();
            const okInstall = await confirmModal({
              title: "安装 Pandoc（结构化文档最优）",
              body: "Word / HTML / EPUB / ODT 等建议用 Pandoc（保留标题、列表、脚注，通常优于 MinerU flash）。\n约 100–150MB。\n\n现在用本机桥自动安装？装完会继续导入。",
              okText: "自动安装",
            });
            if (okInstall) {
              prog = openImportProgress(list.length);
              try {
                prog.update({ index: i + 1, total: list.length, name: f.name, stage: "安装 Pandoc…", pct: 5 });
                await runPandocInstall();
                pandocHealthCache = { t: 0, data: null };
                toast("Pandoc 已安装，继续导入…");
                i -= 1;
                continue;
              } catch (instErr) {
                failMsgs.push(`Pandoc 安装失败：${instErr.message || instErr}`);
                prog.log("Pandoc 安装失败，将尝试浏览器/其它引擎", "err");
              }
            } else {
              prog = openImportProgress(list.length);
              prog.log("未安装 Pandoc，结构化文档将回退", "warn");
            }
            try {
              const text = await fileToMarkdownBrowser(f, {
                onStage: (s) =>
                  prog?.update({ index: i + 1, total: list.length, name: f.name, stage: s }),
              });
              await ingestMarkdownText(f, text, "浏览器回退");
            } catch (err2) {
              const msg = `${f.name}：${err2.message || err2}`;
              failMsgs.push(msg);
              prog?.log(`✗ ${msg}`, "err");
            }
            continue;
          }
          if (
            (err?.code === "MINERU_MISSING" || err?.code === "ENGINE_MISSING" || err?.code === "DOCLING_MISSING") &&
            !offeredInstall
          ) {
            offeredInstall = true;
            prog?.close();
            const preferMineru = err?.code !== "DOCLING_MISSING";
            const okInstall = await confirmModal({
              title: preferMineru ? "安装 MinerU（高质量 OCR）" : "安装 Docling（OCR）",
              body: preferMineru
                ? "扫描 PDF / 表 / 公式 / 中文建议用 MinerU（OpenDataLab，质量优先）。\n建议 NVIDIA GPU + CUDA；无 GPU 也能装但较慢。\n\n现在用本机桥自动 pip 安装 mineru[full]？装完会继续导入。\n（若只想 CPU 轻量方案，可取消后改装 Docling。）"
                : "扫描 PDF / 图片 OCR 可用 Docling（IBM 开源，约 1–2GB，含 RapidOCR，无 GPU 也可）。\n\n现在用本机桥自动 pip 安装？装完会继续导入。",
              okText: "自动安装",
            });
            if (okInstall) {
              prog = openImportProgress(list.length);
              try {
                if (preferMineru) {
                  await runMineruInstall((s) =>
                    prog.update({ index: i + 1, total: list.length, name: f.name, stage: s, pct: 5 })
                  );
                  toast("MinerU 已安装，继续导入…");
                } else {
                  await runDoclingInstall((s) =>
                    prog.update({ index: i + 1, total: list.length, name: f.name, stage: s, pct: 5 })
                  );
                  toast("Docling 已安装，继续导入…");
                }
                i -= 1;
                continue;
              } catch (instErr) {
                const eng = preferMineru ? "MinerU" : "Docling";
                failMsgs.push(`${eng} 安装失败：${instErr.message || instErr}`);
                prog.log(`${eng} 安装失败，后续走浏览器回退`, "err");
                // MinerU 装失败时再问一次 Docling
                if (preferMineru) {
                  prog?.close();
                  const okDoc = await confirmModal({
                    title: "改装 Docling（CPU 回退）？",
                    body: "MinerU 安装未完成。是否改装 Docling（无 GPU 也可，质量略逊）？",
                    okText: "安装 Docling",
                  });
                  prog = openImportProgress(list.length);
                  if (okDoc) {
                    try {
                      await runDoclingInstall((s) =>
                        prog.update({ index: i + 1, total: list.length, name: f.name, stage: s, pct: 5 })
                      );
                      toast("Docling 已安装，继续导入…");
                      i -= 1;
                      continue;
                    } catch (instErr2) {
                      failMsgs.push(`Docling 安装失败：${instErr2.message || instErr2}`);
                      prog.log(`Docling 安装失败，后续走浏览器回退`, "err");
                    }
                  }
                }
              }
            } else {
              prog = openImportProgress(list.length);
              prog.log("未安装文档引擎，扫描件将无 OCR", "warn");
            }
            // 当前文件：尽量浏览器回退
            try {
              const text = await fileToMarkdownBrowser(f, {
                onStage: (s) =>
                  prog?.update({ index: i + 1, total: list.length, name: f.name, stage: s }),
              });
              await ingestMarkdownText(f, text, "浏览器回退，无 OCR");
            } catch (err2) {
              const msg = `${f.name}：${err2.message || err2}`;
              failMsgs.push(msg);
              prog?.log(`✗ ${msg}`, "err");
            }
            continue;
          }
          if (/已取消/i.test(String(err?.message || ""))) {
            failMsgs.push(`已取消：${f.name}`);
            prog?.log(`已取消 ${f.name}`, "warn");
            break;
          }
          const msg = `${f.name}：${err.message || err}`;
          failMsgs.push(msg);
          prog?.log(`✗ ${msg}`, "err");
          setErr(`导入失败（${msg}）`);
        }
        await new Promise((r) => setTimeout(r, 0));
      }

      prog?.update({
        index: list.length,
        total: list.length,
        name: "完成",
        stage: `成功 ${n} · 失败 ${failMsgs.length}`,
        pct: 100,
      });
      if (prog) {
        await new Promise((r) => setTimeout(r, 400));
        prog.close();
      }

      // 文档入库后文件名跟标题走，互相之间的链接要跟着改
      for (const [relPath, item] of imported) {
        const fm = parseFrontMatter(await readDocText(item));
        const next = MP.rewriteRefs(fm.body, (raw) => {
          const target = MP.resolveRefCandidates(relPath, raw).map((p) => imported.get(p)).find(Boolean);
          if (!target) return null;
          return MP.encodeRefPath(MP.relativeRef(item.fileName, target.fileName)) + (raw.match(/[?#].*$/)?.[0] || "");
        });
        if (next.count) await writeDocText(item, buildFrontMatterBlock({ ...item, fmHead: fm.head }, next.text));
      }

      normalizeOrders();
      await saveIndexToStorage();
      renderSidebar();
      if (!quiet && (n || failMsgs.length)) {
        const okPart = n ? (imgN ? `已导入 ${n} 篇 · 含 ${imgN} 张图片` : `已导入 ${n} 篇`) : "";
        const failPart = failMsgs.length
          ? `失败 ${failMsgs.length}：${failMsgs[0]}${failMsgs.length > 1 ? "…" : ""}`
          : "";
        toast([okPart, failPart].filter(Boolean).join(" · "));
      }
      if (lastImported && openAfter) await openDoc(lastImported);
      return { ok: n, fail: failMsgs.length, lastImported, failMsgs, imgN };
    }

    /**
     * 把正文引用的本地资源（图/视频/音频/附件）一并放进库。
     * 尽量保留原相对路径；用了 ../ 或与库里别的图同名时改放新位置，并改写正文引用。
     * @param {string} relPath 该文档在所选文件夹里的路径
     */
    async function importDocImages(body, relPath, assetMap) {
      const text = String(body || "");
      if (!state.mode || !assetMap.size) return { text, imported: 0 };
      const placed = new Map();
      let imported = 0;
      for (const raw of MP.collectRawRefs(text)) {
        const bare = MP.decodeRef(raw.replace(/[?#].*$/, ""));
        if (/\.(md|markdown)$/i.test(bare)) continue; // 文档互链另行处理，别当附件再写一份
        const base = MP.baseOfPath(bare);
        const file = [...MP.resolveRefCandidates(relPath, raw), base].map((p) => assetMap.get(p)).find(Boolean);
        if (!file) continue;
        const want = MP.sanitizeRelPath(bare) || `assets/${slugify(base.replace(/\.[^.]+$/, ""), "file")}${(base.match(/\.[^.]+$/) || [""])[0]}`;
        try {
          const at = await placeAsset(want, file);
          imported += 1;
          if (at !== MP.joinRelPath("", bare)) placed.set(raw, MP.encodeRefPath(at));
        } catch (err) {
          console.warn("[mdm] 资源写入跳过", want, err?.message || err);
        }
      }
      return { text: placed.size ? MP.rewriteRefs(text, (raw) => placed.get(raw) ?? null).text : text, imported };
    }

    async function writeAssetFile(rel, file) {
      const safe =
        typeof MP.sanitizeRelPath === "function"
          ? MP.sanitizeRelPath(rel)
          : String(rel || "")
              .replace(/\\/g, "/")
              .split("/")
              .filter((p) => p && p !== "." && p !== "..")
              .join("/");
      if (!safe) return false;
      const parts = safe.split("/");
      if (state.mode === "dir" && state.dirHandle) {
        let dir = state.dirHandle;
        for (let i = 0; i < parts.length - 1; i++) {
          // 再次拒绝穿越段（防御）
          if (parts[i] === ".." || parts[i] === ".") return false;
          dir = await dir.getDirectoryHandle(parts[i], { create: true });
        }
        const fh = await dir.getFileHandle(parts[parts.length - 1], { create: true });
        const w = await fh.createWritable();
        await w.write(file);
        await w.close();
        return true;
      }
      await idbSet("assets", safe, file);
      return true;
    }

    /** 生成写回文件的完整内容：front-matter（标题/分类/标签 + 保留原有其它键）+ 正文 */
    function buildFrontMatterBlock(item, body) {
      const extra = [];
      const headLines = String(item.fmHead || "").split(/\r?\n/);
      for (let i = 0; i < headLines.length; i += 1) {
        const line = headLines[i];
        if (/^(title|category|cat|tags|tag)\s*:/i.test(line)) {
          // 多行列表（tags:\n  - a\n  - b）的续行也要跳过，否则会被当成额外键重复写入
          if (!/:\s*\S/.test(line)) {
            while (i + 1 < headLines.length && /^\s*-\s+/.test(headLines[i + 1])) i += 1;
          }
          continue;
        }
        if (line.trim()) extra.push(line);
      }
      const tags = (item.tagIds || [])
        .map((t) => state.index.tags.find((x) => x.id === t)?.name)
        .filter(Boolean);
      const head = [
        `title: ${MP.yamlText(item.title || "未命名")}`,
        `tags: [${tags.map((t) => MP.yamlText(t, true)).join(", ")}]`,
        ...extra,
      ].join("\n");
      return `---\n${head}\n---\n\n${String(body || "").replace(/^\s*\n+/, "")}`;
    }

    /** 标签改名后，把受影响文档的 front-matter 重写为新名（仅原本就有 front-matter 的文件） */
    async function refreshFrontMatter(items) {
      let n = 0;
      for (const it of items) {
        try {
          if (!(await settleForRewrite(it))) continue;
          const raw = await readDocText(it);
          const fm = parseFrontMatter(raw);
          if (!/^\uFEFF?---\r?\n/.test(String(raw))) continue;
          await writeDocText(it, buildFrontMatterBlock({ ...it, fmHead: fm.head }, fm.body));
          state.bodyCache.set(it.id, fm.body);
          state.persistedIdx.delete(it.id);
          it.updatedAt = Date.now();
          n++;
        } catch (_) {}
      }
      return n;
    }

    function parseFrontMatter(text) {
      if (MP.parseFrontMatter) return MP.parseFrontMatter(text);
      const m = String(text || "").match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
      if (!m) return { title: "", tags: [], body: text };
      return { title: "", tags: [], body: m[2] };
    }

    // ---- export ----
    /** modal dialog 打开时 body inert：下载 / 离屏截图都须挂进 dialog */
    function nonInertMountHost() {
      return (
        (typeof MP.offscreenCaptureHost === "function"
          ? MP.offscreenCaptureHost(document)
          : typeof MP.downloadAnchorHost === "function"
            ? MP.downloadAnchorHost(document)
            : null) ||
        document.querySelector("dialog[open]") ||
        document.body
      );
    }

    function withExportTimeout(promise, ms, label) {
      if (typeof MP.withTimeout === "function") return MP.withTimeout(promise, ms, label);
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

    /** 截图前摘掉 dialog 上的 html2canvas-ignore（否则离屏节点在克隆时被整棵丢掉） */
    function suspendCaptureIgnore(fromEl) {
      if (typeof MP.suspendHtml2CanvasIgnore === "function") {
        return MP.suspendHtml2CanvasIgnore(fromEl);
      }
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

    /**
     * 灯箱/导出一律浏览器默认下载（blob + a[download]），
     * 禁止 File System Access「另存为选路径」（弹层内易失败或取消后像「无法下载」）。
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
      // modal <dialog> 打开时 body 为 inert：挂 body 再 a.click() 会静默失败
      const host = nonInertMountHost();
      host.appendChild(a);
      a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }

    function themeVars() {
      const cs = getComputedStyle(document.documentElement);
      const g = (n, d) => (cs.getPropertyValue(n) || d).trim();
      return {
        bg: g("--bg-0", "#ffffff"),
        ink: g("--ink", "#1f2328"),
        line: g("--line", "#d0d7de"),
        accent: g("--accent", "#2ec4b6"),
        panel: g("--panel-strong", "#f6f8fa"),
        muted: g("--muted", "#57606a"),
      };
    }

    /** 导出单文件用浅色可读配色（独立打开不跟站内暗色；图表亦浅底） */
    function exportDocThemeVars() {
      return {
        bg: "#ffffff",
        ink: "#1a2738",
        line: "rgba(26, 39, 56, 0.16)",
        accent: "#1a7f74",
        panel: "#f1f4f8",
        muted: "#55657c",
      };
    }

    function buildToc(bodyHtml) {
      const heads = [...String(bodyHtml).matchAll(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi)];
      if (heads.length < 3) return "";
      return (
        `<nav class="toc"><strong>目录</strong><ul>` +
        heads
          .map((m) => `<li class="toc-l${m[1]}">${m[2].replace(/<[^>]+>/g, "").trim()}</li>`)
          .join("") +
        `</ul></nav>`
      );
    }

    /** 导出 HTML 共用：强制正文/图表/表格铺满视口（浏览器单文件 + Pandoc 后处理） */
    function exportHtmlFullWidthCss(extra = "") {
      const v = exportDocThemeVars();
      return (
        `:root{color-scheme:light}` +
        `*{box-sizing:border-box}` +
        `html,body{width:100%!important;min-height:100%;margin:0!important;max-width:none!important}` +
        `body{max-width:none!important;width:100%!important;margin:0!important;padding:1rem clamp(.5rem,1.5vw,1.25rem) 2rem!important;line-height:1.7;background:${v.bg};color:${v.ink};font-family:-apple-system,Segoe UI,Roboto,"PingFang SC","Microsoft YaHei",sans-serif}` +
        /* 覆盖 Pandoc 默认 .container / titleblock 等窄栏 */
        `#TOC,.title,.author,.date,header,main,article,section,.container,.main-container,.main,.content,div.sourceCode,` +
        `pre,table,p,ul,ol,blockquote,h1,h2,h3,h4,h5,h6,.toc,.mdm-mermaid,figure,.mdm-mermaid-svg{max-width:none!important;width:100%!important}` +
        `pre{background:rgba(0,0,0,0.06);padding:.8rem;border-radius:8px;overflow:auto;color:#24292e}` +
        `code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}` +
        `pre code{background:none}` +
        `:not(pre)>code{background:rgba(127,127,127,0.14);padding:.1em .35em;border-radius:5px}` +
        `table{border-collapse:collapse;table-layout:auto}th,td{border:1px solid ${v.line};padding:.35rem .6rem;word-break:break-word}` +
        `img{max-width:100%!important;height:auto!important;display:block}` +
        `blockquote{border-left:3px solid ${v.line};margin:0;padding-left:1rem;color:${v.muted}}` +
        `a{color:${v.accent}}` +
        `.toc,#TOC{border:1px solid ${v.line};border-radius:8px;padding:.6rem .9rem;margin-bottom:1.4rem}` +
        `.toc ul,#TOC ul{margin:.35rem 0 0;padding-left:1.2rem}` +
        `.toc-l2{padding-left:.8rem}.toc-l3,.toc-l4,.toc-l5,.toc-l6{padding-left:1.6rem}` +
        `.mdm-mermaid,figure,.mdm-mermaid-svg{margin:1rem 0;text-align:center;background:#fff}` +
        `.mdm-mermaid svg,.mdm-mermaid-svg svg,figure svg,figure img{display:block;width:100%!important;max-width:100%!important;height:auto!important;margin:0 auto}` +
        `.katex-display{overflow-x:auto;overflow-y:hidden}` +
        `@media print{@page{margin:18mm 16mm}body{max-width:none;width:auto;margin:0;padding:0;background:#fff;color:#111}pre,table,blockquote,img,.mdm-mermaid{page-break-inside:avoid}h1,h2,h3{page-break-after:avoid}.toc,#TOC{page-break-after:always}}` +
        String(extra || "")
      );
    }

    /** 给 Pandoc 产出的 HTML 注入铺满屏宽样式 + viewport */
    function widenPandocHtml(htmlStr) {
      let html = String(htmlStr || "");
      const css = exportHtmlFullWidthCss();
      const styleTag = `<style id="mdm-fullwidth">${css}</style>`;
      const vp = `<meta name="viewport" content="width=device-width,initial-scale=1" />`;
      if (!/name=["']viewport["']/i.test(html)) {
        if (/<head[^>]*>/i.test(html)) html = html.replace(/<head([^>]*)>/i, `<head$1>${vp}`);
        else html = `${vp}${html}`;
      }
      if (/id=["']mdm-fullwidth["']/.test(html)) {
        html = html.replace(/<style id=["']mdm-fullwidth["']>[\s\S]*?<\/style>/i, styleTag);
      } else if (/<\/head>/i.test(html)) {
        html = html.replace(/<\/head>/i, `${styleTag}</head>`);
      } else {
        html = `${styleTag}${html}`;
      }
      return html;
    }

    function standaloneHtml(title, bodyHtml, css = "") {
      return `<!doctype html><html lang="zh"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtml(title)}</title>
<style id="mdm-fullwidth">${exportHtmlFullWidthCss()}</style>${css ? `<style>${css}</style>` : ""}</head><body>${buildToc(bodyHtml)}${bodyHtml}</body></html>`;
    }

    async function exportItemsToZip(ids) {
      if (typeof window.JSZip !== "function") await ensureVendor("jszip");
      if (typeof window.JSZip !== "function") {
        setErr("ZIP 库未就绪，请稍后重试");
        return;
      }
      const zip = new window.JSZip();
      let n = 0;
      const failed = [];
      for (const id of ids) {
        const it = findItem(id);
        if (!it) continue;
        try {
          const text = id === state.currentId && state.dirty ? buildFrontMatterBlock(it, getEditorText()) : await readDocText(it);
          // 保留目录结构，图片和文档的相对位置才对得上
          zip.file(it.fileName, text);
          for (const ref of MP.collectRawRefs(text)) {
            if (/\.(md|markdown)([?#]|$)/i.test(ref)) continue;
            const hit = await readRefBlob(it.fileName, ref);
            if (hit) zip.file(hit.path, hit.blob);
          }
          n += 1;
        } catch (_) {
          failed.push(it.title);
        }
      }
      if (failed.length) setErr(`有 ${failed.length} 篇读不出来，没打进包里：${failed.slice(0, 5).join("、")}`);

      if (!n) {
        toast("没有可导出的文档");
        return;
      }
      const blob = await zip.generateAsync({ type: "blob" });
      downloadBlob(blob, `markdown-${Date.now()}.zip`);
      toast(`已导出 ${n} 篇（含资源）`);
    }

    /**
     * 预览 → 单张 PNG：在浏览器画布上限内尽量提高 scale；
     * 超高内容用高清分块 html2canvas，再 drawImage 拼成一张（只下载一个文件）。
     */
    async function capturePreviewAsOnePng(target) {
      // 图片（含烤好的图表）没解码完高度是 0，先量就会把后半篇截掉
      await Promise.all([...target.querySelectorAll("img")].map((img) => img.decode().catch(() => {})));
      const fullH = Math.max(1, target.scrollHeight || target.clientHeight || 1);
      const fullW = Math.max(1, target.clientWidth || 820);
      const MAX_CANVAS = 16384;
      // 短文可到 3×；长文降到刚好塞进单张画布
      let scale = Math.min(3, MAX_CANVAS / fullH, MAX_CANVAS / fullW);
      if (!Number.isFinite(scale) || scale <= 0) scale = 0.25;
      scale = Math.max(0.1, Math.floor(scale * 1000) / 1000);
      // ceil 后若越界，再收一档，保证整篇能落进单张画布
      if (Math.ceil(fullW * scale) > MAX_CANVAS || Math.ceil(fullH * scale) > MAX_CANVAS) {
        scale = Math.min(MAX_CANVAS / fullW, MAX_CANVAS / fullH);
        scale = Math.max(0.1, Math.floor(scale * 1000) / 1000);
      }

      const out = document.createElement("canvas");
      out.width = Math.max(1, Math.ceil(fullW * scale));
      out.height = Math.max(1, Math.ceil(fullH * scale));
      const ctx = out.getContext("2d");
      if (!ctx) throw new Error("无法创建画布");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, out.width, out.height);

      const h2cOpts = (w, h) => ({
        backgroundColor: "#ffffff",
        scale,
        width: w,
        height: h,
        windowWidth: w,
        windowHeight: h,
        scrollX: 0,
        scrollY: 0,
        logging: false,
      });

      // 不太高：整页一次；失败或很高：分块再拼
      const preferOnce = fullH * scale <= MAX_CANVAS * 0.85 && fullH < 6000;
      if (preferOnce) {
        try {
          const once = await window.html2canvas(target, h2cOpts(fullW, fullH));
          ctx.drawImage(once, 0, 0);
          return { canvas: out.width === once.width && out.height === once.height ? once : out, scale, tiles: 1 };
        } catch (_) {
          /* 走分块 */
        }
      }

      const tileCssH = Math.max(240, Math.floor((MAX_CANVAS / scale) * 0.9));
      let y = 0;
      let tiles = 0;
      while (y < fullH) {
        const h = Math.min(tileCssH, fullH - y);
        const holder = document.createElement("div");
        holder.style.cssText = `position:fixed;left:-10000px;top:0;width:${fullW}px;height:${h}px;overflow:hidden;background:#fff;color:#111`;
        const inner = target.cloneNode(true);
        inner.style.boxSizing = "border-box";
        inner.style.width = `${fullW}px`;
        inner.style.marginTop = `-${y}px`;
        // 避免克隆节点带固定定位干扰
        if (inner.classList) inner.classList.add("markdown-body");
        holder.appendChild(inner);
        document.body.appendChild(holder);
        try {
          const tile = await window.html2canvas(holder, h2cOpts(fullW, h));
          const destY = Math.min(out.height - 1, Math.round(y * scale));
          ctx.drawImage(tile, 0, destY);
          tiles += 1;
        } finally {
          holder.remove();
        }
        y += h;
        await new Promise((r) => setTimeout(r, 0));
      }
      return { canvas: out, scale, tiles: Math.max(1, tiles) };
    }

    /** 解析 mermaid SVG 串为 DOM，供序列化/量尺寸 */
    function parseSvgMarkup(svgHtml) {
      const holder = document.createElement("div");
      holder.innerHTML = String(svgHtml || "");
      return holder.querySelector("svg");
    }

    async function svgMarkupToPngBase64(svgHtml, scale = 2) {
      const el = parseSvgMarkup(svgHtml);
      const markup = el ? F.svgForExport(el, { bg: "#ffffff" }) : String(svgHtml || "");
      const s = Math.max(1, Number(scale) || 2);
      let blob = null;
      try {
        blob = await rasterizeSvgMarkup(markup, "image/png", s);
      } catch (_) {}
      if (!blob || blob.size < 32) {
        blob = await rasterizeSvgMarkupHtml2Canvas(markup, "image/png", s);
      }
      if (!blob || blob.size < 32) throw new Error("图表栅格化失败");
      const dataUrl = await blobToDataUrl(blob);
      return (dataUrl.split(",")[1] || "").trim();
    }

    /**
     * 找 mermaid 围栏：兼容 ```mermaid / ``` mermaid / ~~~mermaid（预览能认、旧正则认不出）。
     * @returns {{ index: number, end: number, body: string }[]}
     */
    function findMermaidFences(mdText) {
      const src = String(mdText || "");
      /** @type {{ index: number, end: number, body: string }[]} */
      const hits = [];
      // info 串允许空格：``` mermaid / ```mermaid title
      const re = /(?<=^|\n)[ \t]*(```|~~~)[ \t]*([\w-]+)[^\n]*\r?\n([\s\S]*?)\r?\n[ \t]*\1/gi;
      let m;
      while ((m = re.exec(src))) {
        const lang = m[2].toLowerCase();
        const body = String(m[3] || "");
        const kind = F.chartKind(lang, body);
        if (kind) hits.push({ index: m.index, end: re.lastIndex, body, lang, kind });
      }
      return hits;
    }

    /**
     * 把 mermaid 烤成图片/占位，Pandoc/HTML/长图才能按「图表」显示而不是代码块。
     * @param {string} mdText
     * @param {{ mode?: "file"|"data"|"html", scale?: number }} [opts]
     *   file=assets/ 路径；data=MD 内联 data URL；rawhtml=直接内嵌 <figure>；html=导出占位符（渲染后再注入 SVG，避开 MD/DOMPurify 对超长 data URL 的坑）
     */
    async function bakeChartsForExport(mdText, opts = {}) {
      const src = String(mdText || "");
      const mode = ["data", "html", "rawhtml"].includes(opts.mode) ? opts.mode : "file";
      const scale = Math.max(1, Number(opts.scale) || 2);
      const hits = findMermaidFences(src);
      if (!hits.length) return { text: src, images: [], chartCount: 0, failed: 0 };

      toast(`正在渲染 ${hits.length} 个图表…`);
      const images = [];
      let out = "";
      let cursor = 0;
      let chartCount = 0;
      let failed = 0;
      let n = 0;
      for (const hit of hits) {
        out += src.slice(cursor, hit.index);
        cursor = hit.end;
        const code = hit.body.trim();
        if (!code) {
          out += src.slice(hit.index, hit.end);
          continue;
        }
        n += 1;
        try {
          const withTimeout = (p, ms, label) =>
            Promise.race([
              p,
              new Promise((_, rej) => setTimeout(() => rej(new Error(`${label}超时 ${ms / 1000}s`)), ms)),
            ]);
          // 导出固定浅色：深色图放进 Word / PDF / 白底网页会看不见
          const svgRaw = await withTimeout(drawMermaid(code, "light", { kind: hit.kind, lang: hit.lang, source: code }), 45000, `图表${n}渲染`);
          const alt = `图表${n}`;
          if (mode === "html") {
            // HTML 单文件：烤浅色 PNG，导出后再注入（避开 MD/DOMPurify 吃掉超长 data URL；
            // 也避开 SVG height=auto 在部分浏览器高度塌成 0「图表不显示」）
            const b64 = await withTimeout(svgMarkupToPngBase64(svgRaw, scale), 45000, `图表${n}栅格化`);
            if (!b64 || b64.length < 32) throw new Error("空 PNG");
            const token = `MDMCHART${n}X`;
            images.push({ token, n, alt, kind: "png", b64 });
            out += `\n\n${token}\n\n`;
          } else if (mode === "rawhtml") {
            // Pandoc HTML：优先 PNG data URL（显示稳）；失败再退流体 SVG
            let figInner = "";
            try {
              const b64 = await withTimeout(svgMarkupToPngBase64(svgRaw, scale), 45000, `图表${n}栅格化`);
              if (b64 && b64.length >= 32) {
                figInner = `<img src="data:image/png;base64,${b64}" alt="${escapeHtml(alt)}" style="width:100%;max-width:100%;height:auto;display:block;margin:0 auto" />`;
              }
            } catch (_) {}
            if (!figInner) {
              const el = parseSvgMarkup(svgRaw);
              const markup = el ? mermaidSvgForHtmlEmbed(el) : String(svgRaw || "");
              if (!markup || !/<svg[\s>]/i.test(markup)) throw new Error("空 SVG");
              figInner = `<div class="mdm-mermaid-svg" aria-label="${escapeHtml(alt)}">${markup}</div>`;
            }
            out += `\n\n<figure class="mdm-mermaid">${figInner}</figure>\n\n`;
          } else {
            const b64 = await withTimeout(svgMarkupToPngBase64(svgRaw, scale), 45000, `图表${n}栅格化`);
            if (mode === "data") {
              out += `\n\n![${alt}](data:image/png;base64,${b64})\n\n`;
            } else {
              const path = `assets/mdm-chart-${n}.png`;
              images.push({ path, dataBase64: b64 });
              out += `\n\n![${alt}](${path})\n\n`;
            }
          }
          chartCount += 1;
        } catch (err) {
          failed += 1;
          // 失败保留源码块，避免整篇导出中断
          out += src.slice(hit.index, hit.end);
          console.warn("[mdm] mermaid export failed", err);
        }
      }
      out += src.slice(cursor);
      if (chartCount) toast(`已嵌入 ${chartCount} 个图表${failed ? `（${failed} 个失败保留源码）` : ""}`);
      else if (failed) toast(`${failed} 个图表未能嵌入（仍保留源码）`);
      return { text: out, images, chartCount, failed };
    }

    /** 把 HTML 导出占位符换成内联图表（DOMPurify 之后注入；PNG 优先） */
    function injectHtmlChartPlaceholders(html, images) {
      let out = String(html || "");
      for (const im of images || []) {
        const token = String(im.token || "");
        if (!token) continue;
        const alt = escapeHtml(im.alt || "图表");
        let inner = "";
        if (im.kind === "png" && im.b64) {
          inner =
            `<img src="data:image/png;base64,${im.b64}" alt="${alt}" ` +
            `style="width:100%;max-width:100%;height:auto;display:block;margin:0 auto;background:#fff" />`;
        } else if (im.svg) {
          inner = `<div class="mdm-mermaid-svg" aria-label="${alt}">${im.svg}</div>`;
        } else {
          continue;
        }
        const fig = `<figure class="mdm-mermaid" data-mdm-chart="${im.n || ""}">${inner}</figure>`;
        // markdown-it 常包成 <p>TOKEN</p>
        const pRe = new RegExp(`<p>\\s*${token}\\s*</p>`, "g");
        const replaced = out.replace(pRe, fig);
        out = replaced === out ? out.split(token).join(fig) : replaced;
      }
      return out;
    }

    async function buildExportHtml(text, docPath) {
      await ensureKatex().catch(() => false);
      // scale:2 清晰；浅色 mermaid → PNG，注入时不经 DOMPurify
      const baked = await bakeChartsForExport(text, { mode: "html", scale: 2 });
      let html = renderMarkdown(baked.text);
      html = injectHtmlChartPlaceholders(html, baked.images);
      html = await inlineAssetsForExport(html, docPath);
      const css = await F.katexCssFor(html, KATEX_BASE);
      return { html, css, chartCount: baked.chartCount || 0, failed: baked.failed || 0 };
    }

    async function exportCurrent(fmt, target) {
      const item = target?.item || findItem(state.currentId);
      if (!item) return;
      // 列表右键导出时拿到的是整份文件：头部去掉，免得导出件里多一段 front matter
      const text = target && target.text != null ? parseFrontMatter(target.text).body : getEditorText();
      const docPath = item.fileName;
      const title = item.title || "document";
      try {
        if (fmt === "md") {
          const { text: body, images } = await packRefs(text, docPath);
          const mdText = buildFrontMatterBlock(item, body);
          if (images.length && typeof window.JSZip !== "function") await ensureVendor("jszip");
          if (images.length && typeof window.JSZip === "function") {
            const zip = new window.JSZip();
            zip.file(`${slugify(title)}.md`, mdText);
            for (const im of images) zip.file(im.path, im.blob);
            const blob = await zip.generateAsync({ type: "blob" });
            downloadBlob(blob, `${slugify(title)}.zip`);
            toast(`已打包导出（含 ${images.length} 个图片 / 附件）`);
            return;
          }
          downloadBlob(new Blob([mdText], { type: "text/markdown;charset=utf-8" }), `${slugify(title)}.md`);
          return;
        }
        if (fmt === "html-standalone") {
          const { html, css, chartCount, failed } = await buildExportHtml(text, docPath);
          downloadBlob(new Blob([standaloneHtml(title, html, css)], { type: "text/html;charset=utf-8" }), `${slugify(title)}.html`);
          if (chartCount && !failed) toast(`已导出 HTML（已嵌入 ${chartCount} 个图表）`);
          else if (chartCount && failed) toast(`已导出 HTML（嵌入 ${chartCount} 个，${failed} 个失败）`);
          else if (failed) toast(`已导出 HTML（${failed} 个图表未能嵌入，请看控制台）`);
          else toast("已导出 HTML");
          return;
        }
        if (fmt === "pdf") {
          // 先选纸张，再探测/转换（取消则不跑）
          const paper = await pickPdfPaperModal();
          if (!paper) return;
          const paperLabel =
            PDF_PAPER_OPTIONS.find(([id]) => id === paper)?.[1] || paper;
          // 先探测再装：避免一点击就 /convert → 立刻失败 → 误报「自动安装未完成」
          let attemptedInstall = false;
          let lastErr = null;
          const runPdfExport = async () => {
            await exportViaPandoc(text, "pdf", title, true, { paper, docPath });
            toast(
              paper === "ultrawide"
                ? `已导出超宽预览 PDF（${paperLabel}）`
                : `已导出印刷级 PDF（${paperLabel}）`
            );
          };
          const handlePathOrRetry = async (act, hints) => {
            if (act === "path-ok") {
              // 路径已写入桥：跳过再次下载，直接转换
              await runPdfExport();
              return true;
            }
            if (act === "retry") {
              const again = await ensurePrintPdfReady({ skipInstall: false });
              if (again.ok) {
                await runPdfExport();
                return true;
              }
              toast("仍未探测到引擎：请完全退出并重启本机桥后再试");
              throw new Error(normalizePdfBridgeError(again.error || "印刷级 PDF 环境未就绪"));
            }
            return false;
          };
          try {
            const ready = await ensurePrintPdfReady({
              onInstallStart: () => {
                attemptedInstall = true;
              },
            });
            if (!ready.ok) {
              lastErr = new Error(normalizePdfBridgeError(ready.error || "印刷级 PDF 环境未就绪"));
              if (attemptedInstall || /XeLaTeX|PDF 引擎|Typst|MiKTeX|印刷级|旧版|前端打印/i.test(lastErr.message)) {
                const act = await showXelatexNotReadyModal({
                  error: lastErr.message,
                  hints: ready.installHints || null,
                });
                if (await handlePathOrRetry(act, ready.installHints)) return;
                if (act !== "print") throw lastErr;
              } else {
                const okPrint = await confirmModal({
                  title: "无法印刷级导出，改用浏览器打印？",
                  body: `${lastErr.message}\n\n可改用浏览器打印「另存为 PDF」，或检查本机桥后重试。`,
                  okText: "浏览器打印",
                });
                if (!okPrint) throw lastErr;
              }
              const printed = await buildExportHtml(text, docPath);
              const w = window.open("", "_blank");
              if (!w) throw new Error("弹窗被拦截，无法打印");
              w.document.write(standaloneHtml(title, printed.html, printed.css));
              w.document.close();
              w.focus();
              setTimeout(() => w.print(), 300);
              return;
            }
            await runPdfExport();
            return;
          } catch (err) {
            lastErr = err;
            let msg = normalizePdfBridgeError(String(err?.message || err));
            if (/旧版|前端打印|Pandoc 模块过旧|needsBridgeUpdate/i.test(msg)) {
              void requestBridgeSelfUpdate();
              toast("正在请求桥自更新，请看黑窗…");
            }
            // 转换阶段仍报缺引擎：再装一次 XeLaTeX 后重试（装完 PATH 偶发未刷新）
            if (/未找到印刷级 PDF 引擎|未找到.*XeLaTeX|未找到.*Typst|pdf-engine|MiKTeX/i.test(msg) && !/旧版|前端打印/i.test(msg)) {
              try {
                attemptedInstall = true;
                toast("仍缺 PDF 引擎，继续安装 XeLaTeX…");
                await runXelatexInstall();
                await runPdfExport();
                return;
              } catch (err2) {
                lastErr = err2;
                msg = normalizePdfBridgeError(String(err2?.message || err2));
              }
            }
            const failMsg = msg || "导出失败";
            if (/本机桥未启动|未找到本机桥|Failed to fetch/i.test(failMsg)) throw lastErr;
            if (attemptedInstall || /XeLaTeX|PDF 引擎|MiKTeX|TinyTeX|印刷级|旧版|前端打印/i.test(failMsg)) {
              const act = await showXelatexNotReadyModal({ error: failMsg });
              if (await handlePathOrRetry(act)) return;
              if (act !== "print") throw lastErr || new Error(failMsg);
            } else {
              const okPrint = await confirmModal({
                title: "导出失败，改用浏览器打印？",
                body: `${failMsg}\n\n可改用浏览器打印「另存为 PDF」，或查看本机桥黑窗错误后重试。`,
                okText: "浏览器打印",
              });
              if (!okPrint) throw lastErr || new Error(failMsg);
            }
            const printed = await buildExportHtml(text, docPath);
            const w = window.open("", "_blank");
            if (!w) throw new Error("弹窗被拦截，无法打印");
            w.document.write(standaloneHtml(title, printed.html, printed.css));
            w.document.close();
            w.focus();
            setTimeout(() => w.print(), 300);
            return;
          }
        }
        if (fmt === "png") {
          await ensureVendor("html2canvas");
          if (typeof window.html2canvas !== "function") throw new Error("截图库加载失败（请检查网络后重试）");
          // 先把 mermaid 烤进 HTML，避免预览未渲染/纯编辑模式只出代码块
          const baked = await buildExportHtml(text, docPath);
          const tmp = document.createElement("div");
          // 长图固定白底：连同字色、边框、代码高亮一起换成浅色，不然深色主题导出来是浅字白底
          tmp.className = "markdown-body mdm-export-light";
          tmp.style.cssText = "position:fixed;left:-10000px;top:0;width:820px;padding:16px;box-sizing:border-box";
          tmp.innerHTML = baked.html;
          document.body.appendChild(tmp);
          try {
            const { canvas, scale, tiles } = await capturePreviewAsOnePng(tmp);
            await new Promise((res, rej) =>
              canvas.toBlob((b) => {
                if (!b) {
                  rej(new Error("生成 PNG 失败（画布可能过大）"));
                  return;
                }
                downloadBlob(b, `${slugify(title)}.png`);
                res();
              }, "image/png")
            );
            const pct = Math.round(scale * 100);
            if (scale >= 2) {
              toast(tiles > 1 ? `已导出单张高清长图（${pct}% · ${tiles} 段拼接）` : `已导出单张高清长图（${pct}%）`);
            } else {
              toast(`已导出单张长图（尽量满清晰 · ${pct}%；受浏览器画布上限限制）`);
            }
          } finally {
            tmp.remove();
          }
          return;
        }
        await exportViaPandoc(text, fmt, title, false, { docPath });
      } catch (err) {
        setErr(`导出失败：${err.message || err}`);
      }
    }

    /**
     * 单篇导出要带走的本地文件。文档会被放到导出包的根目录，所以 ../ 之类的引用改写成 assets/…。
     * @returns {Promise<{ text: string, images: { path: string, blob: Blob }[] }>}
     */
    async function packRefs(text, docPath) {
      const src = String(text || "");
      const placed = new Map();
      const images = new Map();
      if (!state.mode) return { text: src, images: [] };
      for (const raw of MP.collectRawRefs(src)) {
        if (/\.(md|markdown)([?#]|$)/i.test(raw)) continue;
        const hit = await readRefBlob(docPath, raw);
        if (!hit || hit.blob.size > 64 * 1024 * 1024) continue;
        const plain = MP.joinRelPath("", MP.decodeRef(raw.replace(/[?#].*$/, "")));
        let path = plain || `assets/${MP.baseOfPath(hit.path)}`;
        for (let n = 2; images.has(path) && images.get(path).from !== hit.path; n += 1) path = `assets/${n}-${MP.baseOfPath(hit.path)}`;
        images.set(path, { path, blob: hit.blob, from: hit.path });
        if (path !== plain) placed.set(raw, MP.encodeRefPath(path));
      }
      return { text: placed.size ? MP.rewriteRefs(src, (raw) => placed.get(raw) ?? null).text : src, images: [...images.values()] };
    }

    async function fetchPandocJson(pathname) {
      const res = await fetch(`${baseUrl()}${pathname}`, {
        headers: { "X-Adb-Token": token(), "X-Ffmpeg-Token": token() },
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      return { res, data };
    }

    /** 旧桥 / ops 旁路过旧时的提示（勿把「缺 XeLaTeX」误说成桥旧） */
    function normalizePdfBridgeError(msg, meta = {}) {
      const s = String(msg || "").trim();
      const ver = String(meta.bridgeVersion || "").trim();
      if (/旁路 pandoc-ops|无印刷级 PDF|无 convertToPrintPdf/i.test(s)) {
        return `${s} 已填写的引擎路径会保留。`;
      }
      if (/PDF 请用前端打印|需额外 LaTeX 引擎|Pandoc 模块过旧/i.test(s)) {
        return ver
          ? `桥核心 ${ver}，但 Pandoc 旁路文件可能未更新。请完全退出黑窗再开一次（自动更新），或重新下载完整 ZIP。路径会保留。`
          : "本机桥 Pandoc 旁路仍过旧。请完全退出黑窗后重新启动桥，等自动更新完成，再点导出。已填写的引擎路径会保留。";
      }
      if (/needsBridgeUpdate/i.test(s) && !/XeLaTeX|MiKTeX|未找到印刷级/i.test(s)) {
        return ver
          ? `桥核心 ${ver}，Pandoc 模块需刷新。请退出黑窗重开，或下载完整 ZIP。`
          : "本机桥 Pandoc 模块需刷新。请完全退出黑窗后重新启动桥再导出。";
      }
      return s;
    }

    async function requestBridgeSelfUpdate() {
      try {
        await fetch(`${baseUrl()}/bridge/self-update`, {
          method: "POST",
          headers: { "X-Adb-Token": token(), "X-Ffmpeg-Token": token() },
        });
      } catch (_) {}
    }

    /** 把弹框/本地记住的引擎路径提交给桥（不触发下载） */
    async function applySavedXelatexPath(pathVal) {
      const p = String(pathVal || "").trim();
      if (!p) return { ok: false, error: "路径为空" };
      try {
        localStorage.setItem("mdm-xelatex-path", p);
      } catch (_) {}
      const headers = {
        "Content-Type": "application/json",
        "X-Adb-Token": token(),
        "X-Ffmpeg-Token": token(),
      };
      const payloads = [
        { url: `${baseUrl()}/pandoc/install`, body: { package: "xelatex", path: p } },
        { url: `${baseUrl()}/pandoc/set-xelatex-path`, body: { path: p } },
      ];
      let lastErr = "";
      for (const item of payloads) {
        try {
          const res = await fetch(item.url, { method: "POST", headers, body: JSON.stringify(item.body) });
          const jd = await res.json().catch(() => null);
          const errText = String(jd?.error || jd?.message || (!res.ok ? `HTTP ${res.status}` : ""));
          if (/未知接口/i.test(errText)) {
            lastErr = errText;
            continue;
          }
          if (!res.ok || !jd?.ok) {
            lastErr = errText || `HTTP ${res.status}`;
            continue;
          }
          return { ok: true, data: jd, installed: !!(jd.installed || jd.pdf?.printReady) };
        } catch (err) {
          lastErr = String(err?.message || err);
        }
      }
      return { ok: false, error: lastErr || "指定路径失败" };
    }

    /** 探测 pandoc + 印刷级 PDF 引擎是否就绪 */
    async function probePrintPdfEnv() {
      try {
        const { res, data } = await fetchPandocJson("/pandoc/health");
        if (!res.ok || !data) return { bridgeOk: false, pandocOk: false, printReady: false };
        const pandocOk = !!data.pandoc?.ok;
        const printReady = !!(data.features?.printPdf || data.pandoc?.pdf?.printReady);
        const preferred = data.features?.preferredPdfEngine || data.pandoc?.pdf?.preferred || "";
        return { bridgeOk: true, pandocOk, printReady, preferred, version: data.pandoc?.version || "" };
      } catch (_) {
        return { bridgeOk: false, pandocOk: false, printReady: false };
      }
    }

    async function probePdfEnginesOnly() {
      try {
        const { res, data } = await fetchPandocJson("/pandoc/pdf-engines");
        if (!res.ok || !data?.ok) return { printReady: false, preferred: "" };
        return {
          printReady: !!data.printReady,
          preferred: data.preferred || "",
          engines: data.engines || {},
          installHints: data.installHints || null,
        };
      } catch (_) {
        return { printReady: false, preferred: "" };
      }
    }

    /**
     * 导出 PDF 前：缺 pandoc / 缺 XeLaTeX 则先安装，成功后再允许 /convert。
     * @returns {Promise<{ ok: boolean, error?: string, preferred?: string }>}
     */
    async function ensurePrintPdfReady({ onInstallStart, skipInstall = false } = {}) {
      let env = await probePrintPdfEnv();
      let installHints = null;
      if (!env.bridgeOk) {
        showBridgeHelpModal("导出印刷级 PDF");
        return { ok: false, error: "本机桥未启动" };
      }
      if (!env.pandocOk) {
        if (skipInstall) return { ok: false, error: "pandoc 未就绪" };
        onInstallStart?.();
        toast("未找到 pandoc，开始自动安装…");
        try {
          await runPandocInstall();
        } catch (err) {
          return { ok: false, error: String(err?.message || err || "pandoc 安装失败") };
        }
        env = await probePrintPdfEnv();
        if (!env.pandocOk) {
          return { ok: false, error: "pandoc 安装后仍未就绪（请看黑窗，或手动安装后重试）" };
        }
      }
      if (!env.printReady) {
        // 先用本地已填路径，避免「路径明明对了却又去下安装包」
        let saved = "";
        try {
          saved = String(localStorage.getItem("mdm-xelatex-path") || "").trim();
        } catch (_) {}
        if (saved) {
          toast("正在使用已保存的引擎路径…");
          const applied = await applySavedXelatexPath(saved);
          if (applied.installed) {
            env = await probePrintPdfEnv();
            if (env.printReady) {
              return { ok: true, preferred: env.preferred || "", installHints };
            }
            // 路径桥侧已认，探测偶发滞后：仍允许继续 convert
            if (applied.ok) {
              return { ok: true, preferred: "xelatex", installHints, trustedPath: true };
            }
          }
        }
        if (skipInstall) {
          return {
            ok: false,
            error: "尚未探测到 XeLaTeX。请确认路径指向 miktex-xetex.exe，或重启本机桥后再试",
            installHints,
          };
        }
        onInstallStart?.();
        toast("缺少 PDF 引擎，开始从国内镜像下载 MiKTeX（黑窗有百分比）…");
        try {
          const inst = await runXelatexInstall();
          if (inst?.installHints) installHints = inst.installHints;
        } catch (err) {
          const e = err || {};
          return {
            ok: false,
            error: String(e.message || e || "XeLaTeX 安装失败"),
            installHints: e.installHints || installHints,
          };
        }
        const pdf = await probePdfEnginesOnly();
        if (pdf.installHints) installHints = pdf.installHints;
        if (!pdf.printReady) {
          env = await probePrintPdfEnv();
        } else {
          env.printReady = true;
          env.preferred = pdf.preferred;
        }
        if (!env.printReady) {
          return {
            ok: false,
            error:
              "XeLaTeX 安装后仍未探测到（请看黑窗；或按弹框去 MiKTeX 官网装完后重启桥）",
            installHints,
          };
        }
      }
      return { ok: true, preferred: env.preferred || "", installHints };
    }

    /**
     * Pandoc 长导出进度弹框（实现见 lib/pandoc-export-progress.js）。
     * 仅在 convert 进行中轮询 /pandoc/progress；结束 / Esc / 取消必须停。
     */
    function openPandocExportProgress(toLabel, { onCancel } = {}) {
      try {
        pandocProgressCtl?.stop?.();
      } catch (_) {}
      pandocProgressCtl = null;
      const Prog = window.DevToolsPandocExportProgress;
      if (!Prog?.open) {
        throw new Error("进度模块未加载（请硬刷新）");
      }
      const ctl = Prog.open(toLabel, {
        baseUrl,
        token,
        onCancel,
        modal: els.modal,
        modalBox: els.modalBox,
        idPrefix: "mdm-pandoc-export",
        hint:
          "先在浏览器烘图表，再上传到桥；进度条来自 XeLaTeX 页码。<strong>无超时</strong>，跑完为止。",
      });
      pandocProgressCtl = ctl;
      return ctl;
    }

    async function exportViaPandoc(text, to, title, retried = false, extra = {}) {
      const toLabel = String(to || "file").toUpperCase();
      const isPdf = to === "pdf";
      const pdfPaper = isPdf ? String(extra.paper || readSavedPdfPaper() || "a4") : "";
      const abort = typeof AbortController !== "undefined" ? new AbortController() : null;
      // PDF：无前端超时，跑完为止（仅「取消」会 abort）；其它格式仍 6 分钟
      let timeoutId = null;
      if (abort && !isPdf) {
        timeoutId = setTimeout(() => {
          try {
            abort.abort();
          } catch (_) {}
        }, 6 * 60 * 1000);
      }
      const prog = openPandocExportProgress(toLabel, {
        onCancel: () => {
          try {
            abort?.abort();
          } catch (_) {}
        },
      });
      try {
        // 图表先烤再交给 Pandoc：PDF/其它用 PNG；HTML 用流体 SVG raw，导出后可铺满屏宽
        // 本地阶段也会更新文案，避免一直停在「等待桥进度」
        const isHtml = to === "html";
        prog.setLocalPct(1);
        prog.setLocal(
          "渲染图表",
          isPdf
            ? "高清栅格化 Mermaid（浏览器本地，还没上传）…"
            : isHtml
              ? "嵌入流体 SVG 图表（浏览器本地）…"
              : "处理中…"
        );
        prog.setAliveText?.("浏览器本地准备中（还没问桥）…", "");
        const chartScale = isPdf ? 3 : 2;
        const baked = await bakeChartsForExport(text, {
          mode: isHtml ? "rawhtml" : "file",
          scale: chartScale,
        }).catch(() => ({
          text,
          images: [],
          chartCount: 0,
        }));
        if (prog.wasCancelled?.()) throw new Error("已取消导出");
        prog.setLocalPct(3);
        prog.setLocal(
          "收集图片资源",
          baked.chartCount
            ? isHtml
              ? `已嵌入 ${baked.chartCount} 个流体图表（仍在浏览器）`
              : `已嵌入 ${baked.chartCount} 个图表（仍在浏览器）`
            : "读取本地图片…"
        );
        const packed = await packRefs(baked.text, extra.docPath);
        const images = baked.images || [];
        for (const im of packed.images) {
          images.push({ path: im.path, dataBase64: (await blobToDataUrl(im.blob)).split(",")[1] || "" });
        }
        const plan =
          typeof QR.exportPandocPlan === "function" ? QR.exportPandocPlan(to) : { from: "gfm", args: [] };
        // HTML：允许 MD 内 raw figure/svg；Pandoc 不支持时再回退 gfm
        let fromFmt = plan.from || "gfm";
        if (isHtml && baked.chartCount) fromFmt = "gfm+raw_html";
        prog.setLocalPct(4);
        prog.setLocal(
          "上传到本机桥",
          isPdf
            ? "Pandoc → PDF · 无超时 · 下方应变为「桥进度正常」"
            : isHtml
              ? "Pandoc → HTML · 导出后注入铺满样式"
              : `Pandoc → ${toLabel}`
        );
        prog.startPoll();
        prog.markConvertPosted?.();
        prog.setAliveText?.("正在上传到桥并拉取进度…", "");
        let res;
        let data = null;
        let usedFrom = fromFmt;
        try {
          const postConvert = (from) =>
            fetch(`${baseUrl()}/pandoc/convert`, {
              method: "POST",
              headers: { "Content-Type": "application/json", "X-Adb-Token": token(), "X-Ffmpeg-Token": token() },
              body: JSON.stringify({
                text: packed.text,
                to,
                from,
                title,
                images,
                quality: isPdf && pdfPaper === "ultrawide" ? "preview" : "max",
                ...(isPdf && pdfPaper ? { paper: pdfPaper } : {}),
              }),
              signal: abort?.signal,
              cache: "no-store",
            });
          res = await postConvert(usedFrom);
          data = await res.json().catch(() => null);
          // 旧 pandoc 可能不认 gfm+raw_html：回退 gfm（图表可能变代码块，仍注入铺满 CSS）
          if (
            isHtml &&
            usedFrom.includes("raw_html") &&
            (!res.ok || !data?.ok) &&
            /Unknown input format|raw_html|Unrecognized/i.test(String(data?.error || ""))
          ) {
            usedFrom = "gfm";
            res = await postConvert(usedFrom);
            data = await res.json().catch(() => null);
          }
        } catch (err) {
          prog.close();
          if (prog.wasCancelled?.() || err?.name === "AbortError") {
            throw new Error(isPdf ? "已取消导出" : "已取消或超时");
          }
          showBridgeHelpModal("导出为 Pandoc 格式");
          throw new Error("本机桥未启动");
        }
        if (!res.ok || !data?.ok) {
          let msg = data?.error || `本机桥未响应（HTTP ${res.status}），请确认桥已启动且装了 pandoc`;
          if (data?.needsBridgeUpdate || /PDF 请用前端打印|需额外 LaTeX|Pandoc 模块过旧|旁路 pandoc-ops/i.test(msg)) {
            void requestBridgeSelfUpdate();
            msg = normalizePdfBridgeError(msg, { bridgeVersion: data?.bridgeVersion || "" });
          }
          prog.close();
          if (/未找到本机桥|未启动|Failed to fetch/i.test(msg)) {
            showBridgeHelpModal("导出为 Pandoc 格式");
            throw new Error(msg);
          }
          if (!retried && to !== "pdf" && /pandoc/i.test(msg) && /未找到|not found|ENOENT|未安装/i.test(msg)) {
            const ok = await confirmModal({
              title: "安装 pandoc",
              body: "导出该格式需要 pandoc，当前未安装。现在用本机桥自动安装？（Windows/macOS 支持，约 100–150MB）",
              okText: "自动安装",
            });
            if (ok) {
              await runPandocInstall();
              return await exportViaPandoc(text, to, title, true, extra);
            }
          }
          throw new Error(msg);
        }
        prog.setLocal("下载结果", data.filename || `${toLabel}`);
        let bytes = Uint8Array.from(atob(data.dataBase64 || ""), (c) => c.charCodeAt(0));
        let outName = data.filename || `${slugify(title)}.${to === "html" ? "html" : to}`;
        if (isHtml) {
          try {
            const raw = new TextDecoder().decode(bytes);
            const widened = widenPandocHtml(raw);
            bytes = new TextEncoder().encode(widened);
            outName = outName.replace(/\.html?$/i, "") + ".html";
          } catch (_) {
            /* 保底仍下原文件 */
          }
        }
        downloadBlob(new Blob([bytes], isHtml ? { type: "text/html;charset=utf-8" } : undefined), outName);
        prog.close();
      } catch (err) {
        try {
          prog.close();
        } catch (_) {}
        throw err;
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
      }
    }

    /** @param {any} hints */
    function xelatexManualGuideHtml(hints = {}) {
      const tiny =
        String(hints.tinytexDir || "").trim() ||
        "（本机桥解压目录）/bin/tinytex";
      const root = String(hints.bridgeRoot || "").trim() || "（本机桥解压目录）";
      const releases = hints.releasesUrl || "https://github.com/rstudio/tinytex-releases/releases";
      const miktex = hints.miktexUrl || "https://miktex.org/download";
      const pathBox = (p) =>
        `<code style="display:block;margin:6px 0;padding:8px 10px;background:rgba(0,0,0,.06);border-radius:6px;word-break:break-all;user-select:all">${escapeHtml(
          p
        )}</code>`;
      return (
        `<div class="mdm-manual-install" style="margin-top:4px;padding:12px 14px;border:1px solid var(--line,#cbd5e1);border-radius:8px;text-align:left;font-size:13px;line-height:1.6;background:rgba(0,0,0,.03)">` +
        `<p style="margin:0 0 8px;padding:8px 10px;border-radius:6px;background:rgba(245,158,11,.15)"><strong>桥不会全盘搜索</strong>（费时）。只认：① 你填写的路径 ② 桥目录 <code>bin\\</code>。现行引擎文件名多为 <code>miktex-xetex.exe</code>。</p>` +
        `<p style="margin:0 0 6px"><strong>怎么填路径（推荐）</strong></p>` +
        `<ol style="margin:0 0 10px;padding-left:1.25em">` +
        `<li>打开你安装 MiKTeX 时选的目录（或开始菜单右键 MiKTeX Console → 打开文件位置）</li>` +
        `<li>进入 <code>miktex\\bin\\x64</code>，找到 <code>miktex-xetex.exe</code>（或 <code>miktex.exe</code> 同目录）</li>` +
        `<li>把该 <strong>exe 全路径</strong> 或整个 <code>bin\\x64</code> 目录贴进下方 →「使用此路径」</li>` +
        `</ol>` +
        `<p style="margin:0 0 6px"><strong>或者放进桥目录</strong></p>` +
        `<ol style="margin:0 0 10px;padding-left:1.25em">` +
        `<li>把 <code>miktex-xetex.exe</code> 复制到桥解压目录的 <code>bin\\</code>（没有就新建）</li>` +
        `<li>重启本机桥，再点「我已装好，重新探测」</li>` +
        `</ol>` +
        `<p style="margin:0 0 6px"><strong>还没装 MiKTeX？</strong></p>` +
        `<ol style="margin:0;padding-left:1.25em">` +
        `<li>打开 <a href="${escapeHtml(miktex)}" target="_blank" rel="noopener">https://miktex.org/download</a> 装 Basic</li>` +
        `<li>装完按上面「怎么填路径」把 <code>miktex-xetex.exe</code> 贴进来即可</li>` +
        `</ol>` +
        `<p style="margin:12px 0 6px"><strong>其它系统</strong></p>` +
        `<ul style="margin:0;padding-left:1.25em">` +
        `<li>macOS：终端执行 <code>brew install --cask basictex</code>，然后重启桥</li>` +
        `<li>Linux：<code>sudo apt install texlive-xetex texlive-lang-chinese</code>，然后重启桥</li>` +
        `</ul>` +
        `<details style="margin-top:12px">` +
        `<summary style="cursor:pointer"><strong>备用（仅当 MiKTeX 装不了时）</strong>：TinyTeX 解压到桥目录</summary>` +
        `<ol style="margin:8px 0 0;padding-left:1.25em">` +
        `<li>打开 <a href="${escapeHtml(releases)}" target="_blank" rel="noopener">TinyTeX Releases</a>，下载 Windows 的 <code>TinyTeX-1-tar-*.gz</code> 或 <code>TinyTeX-v*.zip</code></li>` +
        `<li>解压到（没有就新建）：${pathBox(tiny)}桥根目录：${pathBox(root)}</li>` +
        `<li>解压后应有 <code>…\\bin\\windows\\xelatex.exe</code></li>` +
        `<li>重启本机桥再导出</li>` +
        `</ol>` +
        `<p class="hint tight" style="margin:8px 0 0">备用方案不要只把压缩包放桌面，必须解压进上面的路径。</p>` +
        `</details>` +
        `</div>`
      );
    }

    function xelatexManualGuideText(hints = {}) {
      const tiny = String(hints.tinytexDir || "").trim() || "<桥目录>/bin/tinytex";
      const root = String(hints.bridgeRoot || "").trim() || "<桥目录>";
      return [
        "桥不扫全盘：请粘贴 miktex-xetex.exe 全路径，或 bin\\x64 目录；或把引擎拷到桥目录 bin\\",
        "【还没装】https://miktex.org/download → Basic → 装完把 miktex-xetex.exe 路径贴进弹框",
        `备用 TinyTeX：解压到 ${tiny}（桥根 ${root}）`,
        "macOS：brew install --cask basictex；Linux：sudo apt install texlive-xetex texlive-lang-chinese",
      ].join("\n");
    }

    /** 引擎未就绪：完整手动说明弹框。返回 'print' | 'retry' | 'cancel' */
    async function showXelatexNotReadyModal({ error = "", hints = null } = {}) {
      let h = hints;
      if (!h?.tinytexDir) {
        try {
          const { res, data } = await fetchPandocJson("/pandoc/pdf-engines");
          if (res.ok && data?.installHints) h = data.installHints;
        } catch (_) {}
      }
      h = h || {};
      const errLine = normalizePdfBridgeError(String(error || "").trim());
      let probeDetail = "";
      try {
        const pdf = await probePdfEnginesOnly();
        const xe = pdf?.engines?.xelatex;
        if (xe && !xe.ok) {
          probeDetail = `探测详情：bin=${xe.bin || "?"} · ${xe.error || "未找到 xelatex"}`;
        } else if (xe?.ok) {
          probeDetail = `探测已通过：${xe.bin || xe.version || "xelatex"}（若仍失败请重试导出）`;
        }
        if (pdf.installHints) h = { ...h, ...pdf.installHints };
      } catch (_) {}
      const savedPath = String(h.savedXelatexPath || "").trim();
      const pathHint =
        String(h.pathHint || "").trim() ||
        "填 miktex-xetex.exe 全路径（现行真实文件名），或填到 bin\\x64 目录。";
      const bodyHtml =
        (errLine
          ? `<p style="margin:0 0 10px;color:var(--danger,#b91c1c)"><strong>原因：</strong>${escapeHtml(
              errLine.slice(0, 500)
            )}</p>`
          : "") +
        (probeDetail
          ? `<p class="hint tight" style="margin:0 0 8px">${escapeHtml(probeDetail.slice(0, 300))}</p>`
          : "") +
        `<p class="hint tight" style="margin:0 0 8px">路径填对后点「使用此路径」会立刻导出；若提示桥过旧，请重启黑窗等自动更新。</p>` +
        `<div style="margin:0 0 12px;padding:10px 12px;border:1px solid var(--line,#cbd5e1);border-radius:8px;background:rgba(0,0,0,.03)">` +
        `<p style="margin:0 0 6px"><strong>填写引擎位置</strong></p>` +
        `<p class="hint tight" style="margin:0 0 6px">需本机桥 ≥0.9.117。填 <code>miktex-xetex.exe</code> 全路径，或 <code>bin\\x64</code> 目录。</p>` +
        `<p class="hint tight" style="margin:0 0 6px">${escapeHtml(pathHint)}</p>` +
        `<input id="mdm-xelatex-path" type="text" spellcheck="false" placeholder="例如 …\\miktex\\bin\\x64\\miktex-xetex.exe" value="${escapeHtml(
          savedPath || (typeof localStorage !== "undefined" ? localStorage.getItem("mdm-xelatex-path") || "" : "")
        )}" style="width:100%;box-sizing:border-box;padding:8px 10px;border-radius:6px;border:1px solid var(--line,#cbd5e1);font:inherit" />` +
        `<p id="mdm-xelatex-path-msg" class="hint tight" style="margin:6px 0 0;min-height:1.2em"></p>` +
        `</div>` +
        xelatexManualGuideHtml(h);

      return new Promise((resolve) => {
        const box = els.modalBox;
        box.innerHTML =
          `<div class="mdm-modal-head"><strong>引擎未装好 — 请手动安装或指定路径</strong></div>` +
          `<div class="mdm-modal-body" style="max-height:min(62vh,520px);overflow:auto;text-align:left">${bodyHtml}</div>` +
          `<div class="mdm-modal-foot" style="flex-wrap:wrap;gap:8px">` +
          `<button type="button" class="ghost-btn" data-cf="no">关闭</button>` +
          `<button type="button" class="ghost-btn" data-cf="alt">我已装好，重新探测</button>` +
          `<button type="button" class="primary-btn" data-cf="savepath">使用此路径</button>` +
          `<button type="button" class="secondary-btn" data-cf="yes">浏览器打印</button>` +
          `</div>`;
        els.modal.hidden = false;
        const done = (v) => {
          closeModal();
          resolve(v);
        };
        els.modal.onclick = (e) => {
          if (e.target === els.modal) done("cancel");
        };
        box.onclick = async (e) => {
          const b = e.target.closest?.("[data-cf]");
          if (!b) return;
          const act = b.dataset.cf;
          if (act === "savepath") {
            const input = box.querySelector("#mdm-xelatex-path");
            const msg = box.querySelector("#mdm-xelatex-path-msg");
            const pathVal = String(input?.value || "").trim();
            if (!pathVal) {
              if (msg) msg.textContent = "请先粘贴 miktex-xetex.exe 全路径，或 bin\\x64 目录";
              return;
            }
            if (msg) msg.textContent = "先检查本机桥连通…";
            b.disabled = true;
            try {
              // 先 health：桥没开时黑窗必然无字
              let ver = "";
              try {
                const h = await fetch(`${baseUrl()}/pandoc/health`, {
                  headers: { "X-Adb-Token": token(), "X-Ffmpeg-Token": token() },
                });
                const hd = await h.json().catch(() => null);
                ver = String(hd?.version || "");
                if (!h.ok) throw new Error(hd?.error || `health HTTP ${h.status}`);
              } catch (err) {
                throw new Error(
                  `连不上本机桥（${baseUrl()}）。黑窗不会有进度。请先启动/更新桥再试：${String(err?.message || err).slice(0, 80)}`
                );
              }
              try {
                const root = await fetch(`${baseUrl()}/health`, {
                  headers: { "X-Adb-Token": token(), "X-Ffmpeg-Token": token() },
                });
                const rd = await root.json().catch(() => null);
                if (rd?.version) ver = String(rd.version);
              } catch (_) {}
              if (msg) {
                msg.textContent = ver
                  ? `桥版本 ${ver} · 正在提交路径（黑窗应立刻出现「指定路径」字样）…`
                  : "正在提交路径（请看黑窗）…";
              }
              const applied = await applySavedXelatexPath(pathVal);
              if (!applied.ok) {
                throw new Error(
                  /未知接口/i.test(applied.error || "")
                    ? "本机桥仍是旧版（未知接口）。请更新并完全重启桥到 ≥0.9.117，硬刷新网页后再试"
                    : applied.error || "指定路径失败"
                );
              }
              const data = applied.data || {};
              if (data.installed || data.pdf?.printReady || applied.installed) {
                toast(`已使用：${data.bin || data.savedPath || data.output || pathVal}`);
                // path-ok：直接导出，不要再走「下载 MiKTeX」
                done("path-ok");
                return;
              }
              if (msg) {
                msg.textContent = String(
                  data.message ||
                    "未识别到引擎。请确认是 miktex-xetex.exe（或该文件所在的 bin\\x64）；桥 ≥0.9.117"
                ).slice(0, 240);
              }
            } catch (err) {
              if (msg) msg.textContent = normalizePdfBridgeError(String(err?.message || err)).slice(0, 240);
            } finally {
              b.disabled = false;
            }
            return;
          }
          if (act === "yes") done("print");
          else if (act === "alt") done("retry");
          else done("cancel");
        };
      });
    }

    async function runXelatexInstall() {
      const box = els.modalBox;
      const t0 = Date.now();
      // 先拉一次路径，弹框里就能显示「解压到哪」
      let hints = null;
      try {
        const pdf0 = await probePdfEnginesOnly();
        hints = pdf0.installHints || null;
      } catch (_) {}
      els.modal.hidden = false;
      box.innerHTML =
        `<div class="mdm-modal-head"><strong>正在安装 XeLaTeX</strong></div>` +
        `<div class="mdm-modal-body" style="max-height:min(62vh,520px);overflow:auto;text-align:left">` +
        `<p>本机桥正在从<strong>阿里/清华 CTAN 镜像</strong>下载 MiKTeX 安装包（与浏览器同源，约 140MB），然后无人值守安装。请勿关闭本页与黑窗。</p>` +
        `<p class="hint tight">黑窗应很快出现：列目录 → 下载 xx% → 安装器输出。若黑窗长时间无字，再按下方手动装。</p>` +
        xelatexManualGuideHtml(hints || {}) +
        `</div>` +
        `<div class="mdm-modal-foot"><p class="hint tight" id="mdm-xelatex-install-progress">已用时 0 秒 · 已向本机桥发出安装请求…</p></div>`;
      els.modal.onclick = null;
      const timer = setInterval(() => {
        const el = document.getElementById("mdm-xelatex-install-progress");
        if (el) {
          const sec = Math.round((Date.now() - t0) / 1000);
          el.textContent =
            sec < 20
              ? `已用时 ${sec} 秒 · 正在连镜像 / 下载安装包… · 请看黑窗百分比`
              : sec < 120
                ? `已用时 ${sec} 秒 · 若黑窗有「下载中 xx%」或安装器输出即正常`
                : `已用时 ${sec} 秒 · 仍在安装（约 140MB + 解压）· 黑窗无字请改手动安装`;
        }
      }, 1000);
      try {
        const res = await fetch(`${baseUrl()}/pandoc/install`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Adb-Token": token(), "X-Ffmpeg-Token": token() },
          body: JSON.stringify({ package: "xelatex" }),
        });
        const data = await res.json().catch(() => null);
        if (!data?.ok) throw new Error(data?.error || "安装请求失败");
        if (data.installHints) hints = data.installHints;
        // 再探测一次，避免 winget 成功但 PATH 未刷新时误报
        const pdf = await probePdfEnginesOnly();
        if (pdf.installHints) hints = pdf.installHints;
        if (data.installed || pdf.printReady) {
          toast("XeLaTeX 已就绪，继续导出…");
          return { ok: true, installHints: hints };
        }
        const detail = String(data.message || data.output || "").trim().slice(0, 400);
        const err = new Error(detail || "XeLaTeX 自动安装未完成");
        err.installHints = hints || data.installHints || null;
        err.needsManual = !!data.needsManual;
        throw err;
      } finally {
        clearInterval(timer);
        closeModal();
      }
    }

    async function runPandocInstall() {
      // 安装走本机桥，可能阻塞 1–3 分钟：用弹框 + 已用时秒数展示进度，替代一闪而过的 toast
      const box = els.modalBox;
      const t0 = Date.now();
      els.modal.hidden = false;
      box.innerHTML =
        `<div class="mdm-modal-head"><strong>正在安装 pandoc</strong></div>` +
        `<p class="mdm-modal-body">本机桥正在下载并安装 pandoc（约 100–150MB，通常 1–3 分钟，最长 15 分钟）。请勿关闭本页。<br/>详细下载进度请看<strong>本机桥黑窗</strong>。</p>` +
        `<div class="mdm-modal-foot"><p class="hint tight" id="mdm-pandoc-install-progress">已用时 0 秒 · 安装中… · 黑窗可见实时进度</p></div>`;
      els.modal.onclick = null; // 安装中禁止点遮罩关闭
      const timer = setInterval(() => {
        const el = document.getElementById("mdm-pandoc-install-progress");
        if (el) {
          el.textContent = `已用时 ${Math.round((Date.now() - t0) / 1000)} 秒 · 安装中… · 请看本机桥黑窗进度`;
        }
      }, 1000);
      try {
        const res = await fetch(`${baseUrl()}/pandoc/install`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Adb-Token": token(), "X-Ffmpeg-Token": token() },
          body: "{}",
        });
        const data = await res.json().catch(() => null);
        if (!data?.ok) throw new Error(data?.error || "安装请求失败");
        if (data.installed) {
          toast("pandoc 已安装，正在重试导出…");
          return;
        }
        if (data.needsManual) throw new Error(`请手动安装：${data.command || "pandoc"}`);
        throw new Error(data.message || data.output || "安装未完成，请手动安装 pandoc");
      } finally {
        clearInterval(timer);
        closeModal();
      }
    }

    // ---- dir picking ----
    /**
     * 切换存储：先把没存的写完并拍个 ZIP 快照；切过去若目标库是空的，问要不要把原库迁过来
     * （不迁移时原数据仍留在旧存储里，不会被删）。打开失败则退回原来的库。
     * @returns {Promise<boolean>}
     */
    async function withOptionalMigration(switchFn) {
      if (!(await settleCurrent())) return false;
      const prev = { mode: state.mode, dirHandle: state.dirHandle, connected: state.connected };
      const prevCount = prev.connected ? indexForSave().items.length : 0;
      const snap = prevCount ? await buildLibraryZip().catch(() => null) : null;
      try {
        await switchFn();
      } catch (err) {
        Object.assign(state, prev);
        if (prev.connected) await initAfterStorage(prev.mode === "dir" ? prev.dirHandle.name : IDB_LABEL).catch(() => {});
        setErr(`打不开这个存储：${err.message || err}`);
        return false;
      }
      if (!snap || indexForSave().items.length) return true;
      const yes = await confirmModal({
        title: "迁移原来的文档？",
        body: `目标存储里是空的。是否把切换前的 ${prevCount} 篇文档（含分类、标签、图片资源）复制过来？\n\n选「不迁移」也不会删除原数据，只是当前看不到。`,
        okText: "迁移过来",
      });
      if (!yes) return true;
      await importLibrary(snap.blob);
      if (snap.failed.length) setErr(`有 ${snap.failed.length} 个文件在原库里读不出来，没迁过来：${snap.failed.slice(0, 5).join("、")}`);
      dropBlankDraft();
      await openInitialDoc();
      return true;
    }

    const IDB_LABEL = "浏览器本地存储";
    const MODE_KEY = "devtools-mdm-mode";

    async function pickDir() {
      if (!window.showDirectoryPicker) {
        setErr("当前浏览器不支持选择文件夹（请用 Chrome / Edge）。已切换到浏览器本地存储模式。");
        await withOptionalMigration(() => useIdbMode());
        return;
      }
      let handle;
      try {
        handle = await window.showDirectoryPicker({ mode: "readwrite" });
        const perm = await handle.requestPermission?.({ mode: "readwrite" });
        if (perm && perm !== "granted") throw new Error("未获得文件夹读写权限");
      } catch (err) {
        if (String(err?.name) !== "AbortError") setErr(err.message || String(err));
        return;
      }
      const ok = await withOptionalMigration(async () => {
        state.dirHandle = handle;
        state.mode = "dir";
        await initAfterStorage(handle.name);
        await idbSet("kv", DIR_KEY, handle);
      });
      // 新连接：引导记住本机路径（系统选目录 / 粘贴），避免日后全盘反查
      if (ok && !readRememberedDir(handle.name)) void ensureDirPathGuided({ reason: "connect" });
    }

    /** 上次的文件夹还在、只是浏览器收回了权限：直接要回权限，不用重新找文件夹 */
    async function reconnectDir() {
      if (state.connected) return true;
      if (state.mode !== "dir" || !state.dirHandle) {
        setErr("请先选择文件夹，或进入本地存储模式");
        return false;
      }
      try {
        const perm = await state.dirHandle.requestPermission({ mode: "readwrite" });
        if (perm !== "granted") throw new Error("未获得文件夹读写权限");
        await initAfterStorage(state.dirHandle.name);
        return true;
      } catch (err) {
        setErr(`连接文件夹失败：${err.message || err}`);
        return false;
      }
    }

    async function useIdbMode() {
      state.mode = "idb";
      state.dirHandle = null;
      await initAfterStorage(IDB_LABEL);
    }

    async function initAfterStorage(label) {
      setErr("");
      const index = await loadIndexFromStorage();
      // 换库：上一个库的当前文档、选中项、撤销记录和各种缓存都不能带过来
      window.clearTimeout(state.autoSaveTimer);
      state.currentId = "";
      state.dirty = false;
      if (state.view) setEditorText("");
      if (els.title) els.title.value = "";
      state.selected.clear();
      state.activeTag = "";
      state.lastDeleted = null;
      state.conflictItem = null;
      if (els.conflict) els.conflict.hidden = true;
      [state.bodyCache, state.persistedIdx, state.lastSnap, state.lastSnapText, state.crlf, refsCache].forEach((m) => m.clear());
      clearAssetCache();
      state.index = ensureDefaultTagInIndex(index && typeof index === "object" ? index : emptyIndex());
      state.index.items = (state.index.items || [])
        .filter((it) => it?.fileName && !it.unsaved)
        .map((it, i) => ({
          ...it,
          titleSaved: it.titleSaved == null ? it.title : it.titleSaved,
          order: Number.isFinite(it.order) ? it.order : i,
        }));
      state.connected = true;
      try {
        localStorage.setItem(MODE_KEY, state.mode);
      } catch (_) {}
      els.layout && (els.layout.hidden = false);
      els.dirLabel && (els.dirLabel.textContent = `存储：${label}`);
      [els.newBtn, els.importDirBtn, els.exportLib, els.importLib, els.importBtn].forEach((b) => b && (b.disabled = false));
      applyModeUI();
      ensureEditor();
      ensureKatexCss();
      bindEditorMedia();
      bindEditorScroll();
      bindMinimap();
      await loadSearchIdx();
      // 第一次打开的文件夹：先把里面（含子目录）的 .md 收进列表，再决定打开哪篇
      const isFirst = state.mode === "dir" && !state.index.items.length;
      if (isFirst) {
        setSaveStatus("正在读取文件夹…");
        const res = await syncFolderIndex((n, total) => setSaveStatus(`正在读取文件夹… ${n}/${total}`));
        setSaveStatus("");
        if (res.added) toast(`已载入 ${res.added} 篇文档（含子文件夹）`);
      }
      const total = state.index.items.length;
      if (total > 3000 && els.dirLabel) els.dirLabel.textContent += ` · ${total} 篇（库较大，建议分库或筛选）`;
      cacheIndex();
      renderSidebar();
      updateSaveBtn();
      await openInitialDoc();
      els.empty && (els.empty.hidden = Boolean(state.currentId));
      updatePathBanner();
      void autoExpireTrash();
      watchExternalChanges();
      CMresize();
      if (!isFirst) toast(`已连接：${label}`);
      // 老库：后台补上外部新放进来的文档、认出外部改名
      if (state.mode === "dir" && !isFirst) {
        const dir = state.dirHandle;
        const res = await syncFolderIndex().catch(() => null);
        if (state.dirHandle === dir && (res?.added || res?.renamed)) {
          renderSidebar();
          toast(`文件夹有变化：${[res.added && `新增 ${res.added} 篇`, res.renamed && `改名 ${res.renamed} 篇`].filter(Boolean).join(" · ")}`);
        }
      }
      warmBodyCache();
    }

    function CMresize() {
      try { state.view?.requestMeasure?.(); } catch (_) {}
    }

    // ---- events ----
    els.pickDir?.addEventListener("click", () => {
      if (state.mode === "dir" && state.dirHandle && !state.connected) void reconnectDir();
      else void pickDir();
    });
    els.pathPick?.addEventListener("click", () => {
      if (state.mode !== "dir" || !state.dirHandle) return;
      void pickAndRememberAbsDir(state.dirHandle.name);
    });
    els.pathPaste?.addEventListener("click", async () => {
      if (state.mode !== "dir" || !state.dirHandle) return;
      const folderName = state.dirHandle.name;
      const dir = await askDirPathModal(folderName, {
        purpose: "copy",
        hint: "粘贴当前库文件夹的完整路径（例如 D:\\notes）",
      });
      if (!dir) return;
      rememberDirPath(folderName, dir);
      toast(`已记住路径：${dir}`);
    });
    els.pathDismiss?.addEventListener("click", () => {
      if (state.mode === "dir" && state.dirHandle) dismissPathBanner(state.dirHandle.name);
      else if (els.pathBanner) els.pathBanner.hidden = true;
    });
    applyModeUI();
    els.useIdb?.addEventListener("click", async () => {
      if (state.mode === "idb" && state.connected) return;
      const ok = await confirmModal({
        title: "切换到本地存储模式？",
        body:
          "文档会存进浏览器（IndexedDB），不再写入文件夹。\n\n" +
          "· 不需要文件夹权限，任何浏览器都能用\n" +
          "· 清除浏览器数据会丢失，建议先用「导出库」备份\n" +
          "· 与当前文件夹里的库相互独立，可随时点「改用文件夹」切回",
        okText: "切换",
      });
      if (ok) await withOptionalMigration(() => useIdbMode());
    });
    els.newBtn?.addEventListener("click", () => void newDoc());
    els.save?.addEventListener("click", () => void saveCurrent());
    els.del?.addEventListener("click", () => void deleteCurrent());
    els.importBtn?.addEventListener("change", (e) => {
      void importFiles(e.target.files);
      e.target.value = "";
    });
    els.importDirBtn?.addEventListener("click", () => els.importDirInput?.click());
    els.importDirInput?.addEventListener("change", (e) => {
      void importFiles(e.target.files);
      e.target.value = "";
    });
    els.exportLib?.addEventListener("click", () => void exportLibrary());
    els.importLib?.addEventListener("click", () => els.importLibInput?.click());
    els.importLibInput?.addEventListener("change", (e) => {
      const f = e.target.files?.[0];
      e.target.value = "";
      if (f) void importLibrary(f);
    });
    // ---- 侧栏图标：搜索浮层 / 排序 / 分组（fixed 定位，避免被侧栏 overflow 裁掉） ----
    const SORT_OPTIONS = [
      ["order", "自定义顺序"],
      ["recent", "最近打开"],
      ["title", "按标题"],
      ["updated", "最近修改"],
      ["size", "按大小"],
    ];
    const GROUP_OPTIONS = [
      ["none", "不分组"],
      ["tag", "按标签分组"],
    ];
    function closePopovers() {
      [els.searchModal, els.sortMenu, els.groupMenu].forEach((p) => {
        if (p) p.hidden = true;
      });
      els.searchToggle?.classList.remove("is-on");
      els.sortToggle?.classList.remove("is-on");
      els.groupToggle?.classList.remove("is-on");
    }
    /** 面板祖先有 transform / backdrop-filter 时，position:fixed 会相对祖先定位 → 移到 body 才准 */
    function ensureInBody(el) {
      if (el && el.parentElement !== document.body) document.body.appendChild(el);
    }
    /** 打开搜索：全屏遮罩弹框，聚焦输入框 */
    function openSearchModal() {
      closePopovers();
      if (!els.searchModal) return;
      ensureInBody(els.searchModal);
      els.searchModal.hidden = false;
      els.searchToggle?.classList.add("is-on");
      renderSearchResults();
      els.search?.focus();
      els.search?.select?.();
    }
    function placePopover(pop, btn, minW) {
      ensureInBody(pop);
      pop.hidden = false;
      pop.style.minWidth = (minW || 200) + "px";
      const r = btn.getBoundingClientRect();
      const w = pop.offsetWidth || minW || 200;
      const h = pop.offsetHeight || 0;
      pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + "px";
      const below = r.bottom + 2;
      pop.style.top = (below + h > window.innerHeight - 8 && r.top - h - 2 > 8 ? r.top - h - 2 : below) + "px";
    }
    function buildMenus() {
      if (els.sortMenu) {
        els.sortMenu.innerHTML = SORT_OPTIONS.map(
          ([v, l]) =>
            `<button type="button" role="menuitemradio" aria-checked="${state.sort === v}" data-sort="${v}">${
              state.sort === v ? "✓ " : ""
            }${l}</button>`
        ).join("");
      }
      if (els.groupMenu) {
        els.groupMenu.innerHTML = GROUP_OPTIONS.map(
          ([v, l]) =>
            `<button type="button" role="menuitemradio" aria-checked="${state.groupBy === v}" data-group="${v}">${
              state.groupBy === v ? "✓ " : ""
            }${l}</button>`
        ).join("");
      }
    }
    function updateIconTitles() {
      const s = (SORT_OPTIONS.find(([v]) => v === state.sort) || [])[1] || "";
      const g = (GROUP_OPTIONS.find(([v]) => v === state.groupBy) || [])[1] || "";
      if (els.sortToggle) els.sortToggle.title = `排序：${s}`;
      if (els.groupToggle) els.groupToggle.title = `分组：${g}`;
    }
    function togglePopover(pop, btn, minW) {
      const wasOpen = pop && !pop.hidden;
      closePopovers();
      if (!pop || wasOpen) return;
      buildMenus();
      placePopover(pop, btn, minW);
      btn.classList.add("is-on");
    }
    els.searchToggle?.addEventListener("click", () => openSearchModal());
    els.sortToggle?.addEventListener("click", () => togglePopover(els.sortMenu, els.sortToggle, 160));
    els.groupToggle?.addEventListener("click", () => togglePopover(els.groupMenu, els.groupToggle, 160));
    els.sortMenu?.addEventListener("click", (e) => {
      const b = e.target.closest?.("[data-sort]");
      if (!b) return;
      state.sort = b.dataset.sort;
      try {
        localStorage.setItem("devtools-mdm-sort", state.sort);
      } catch (_) {}
      updateIconTitles();
      renderSidebar();
      closePopovers();
    });
    els.groupMenu?.addEventListener("click", (e) => {
      const b = e.target.closest?.("[data-group]");
      if (!b) return;
      state.groupBy = b.dataset.group === "tag" ? "tag" : "none";
      try {
        localStorage.setItem("devtools-mdm-group", state.groupBy);
      } catch (_) {}
      updateIconTitles();
      renderList();
      closePopovers();
    });
    els.search?.addEventListener("input", () => {
      state.search = els.search.value;
      state.searchSel = 0;
      scheduleSearch();
    });
    els.search?.addEventListener("keydown", (e) => {
      const hits = state.searchHits || [];
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!hits.length) return;
        const n = Math.min(hits.length, SEARCH_MAX);
        state.searchSel = e.key === "ArrowDown" ? (state.searchSel + 1) % n : (state.searchSel - 1 + n) % n;
        renderSearchResults();
      } else if (e.key === "Enter") {
        const h = hits[state.searchSel];
        if (h) void openSearchHit(h.id);
      } else if (e.key === "Escape") {
        e.preventDefault();
        closePopovers();
      }
    });
    els.searchResults?.addEventListener("click", (e) => {
      const b = e.target.closest?.("[data-sr]");
      if (b) void openSearchHit(b.dataset.sr);
    });
    document.addEventListener("click", (e) => {
      if (e.target.closest?.("#mdm-sort-menu, #mdm-group-menu, #mdm-sort-toggle, #mdm-group-toggle, #mdm-search-toggle, #mdm-search-modal"))
        return;
      closePopovers();
    });
    window.addEventListener("resize", () => closePopovers());
    // 搜索弹框：点遮罩（非内容区）关闭
    els.searchModal?.addEventListener("click", (e) => {
      if (e.target === els.searchModal) closePopovers();
    });
    document.addEventListener("keydown", (e) => {
      if (!panelActive()) return; // 切到别的工具后别再抢快捷键
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "F" || e.key === "f")) {
        e.preventDefault();
        openSearchModal();
      } else if (e.key === "Escape" && els.searchModal && !els.searchModal.hidden) {
        closePopovers();
      }
    });
    updateIconTitles();
      els.tags?.addEventListener("click", (e) => {
      const m = e.target.closest?.("[data-tag-manage]");
      if (m) {
        void manageTag(m.dataset.tagManage);
        return;
      }
      const b = e.target.closest?.("[data-tag]");
      if (!b) return;
      const id = b.dataset.tag;
      if (id === "all") state.activeTag = "";
      else state.activeTag = state.activeTag === id ? "" : id;
      renderSidebar();
    });
    els.tags?.addEventListener("contextmenu", (e) => {
      const b = e.target.closest?.("[data-tag]");
      if (!b || b.dataset.tag === "all") return;
      e.preventDefault();
      void manageTag(b.dataset.tag);
    });
    els.list?.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const all = filteredItems();
      const curId = document.activeElement?.dataset?.id || "";
      let idx = all.findIndex((x) => x.id === curId);
      if (idx < 0) idx = e.key === "ArrowDown" ? -1 : all.length;
      const nextIdx = e.key === "ArrowDown" ? idx + 1 : idx - 1;
      const nextItem = all[nextIdx];
      if (!nextItem) return;
      e.preventDefault();
      const wrap = els.listWrap;
      const rowTop = nextIdx * LIST_ROW_H;
      if (wrap && (rowTop < wrap.scrollTop || rowTop + LIST_ROW_H > wrap.scrollTop + wrap.clientHeight)) {
        wrap.scrollTop = Math.max(0, rowTop - Math.floor(wrap.clientHeight / 2) + Math.floor(LIST_ROW_H / 2));
        renderList();
      }
      els.list?.querySelector(`[data-id="${nextItem.id}"]`)?.focus();
    });
    els.list?.addEventListener("click", (e) => {
      const b = e.target.closest?.("[data-id]");
      if (!b) return;
      const id = b.dataset.id;
      if (e.ctrlKey || e.metaKey) {
        lastListClick = { id: "", at: 0 };
        if (state.selected.has(id)) state.selected.delete(id);
        else state.selected.add(id);
        updateItemClasses();
        return;
      }
      // 手动判定双击改名：不依赖 dblclick 事件（列表重渲会打断它）
      const now = Date.now();
      if (lastListClick.id === id && now - lastListClick.at < 420) {
        lastListClick = { id: "", at: 0 };
        startInlineRename(id);
        return;
      }
      lastListClick = { id, at: now };
      // 已是当前文档就不重开：避免重建列表
      if (id === state.currentId) return;
      void openDoc(id);
    });
    let lastListClick = { id: "", at: 0 };
    let dragId = "";
    let dropTarget = { id: "", place: "" };
    const clearDropMarks = () => {
      els.list?.querySelectorAll(".is-drop-target,.is-drop-before,.is-drop-after,.is-dragging").forEach((el) =>
        el.classList.remove("is-drop-target", "is-drop-before", "is-drop-after", "is-dragging")
      );
    };
    const markDrop = (el, place) => {
      els.list?.querySelectorAll(".is-drop-before,.is-drop-after").forEach((n) => n.classList.remove("is-drop-before", "is-drop-after"));
      if (el) el.classList.add(place === "after" ? "is-drop-after" : "is-drop-before");
    };
    /** 落点判定：指针在目标行上半 → 插到它前面；下半 → 插到后面 */
    const placeFor = (clientY, el) => {
      const r = el.getBoundingClientRect();
      return clientY < r.top + r.height / 2 ? "before" : "after";
    };
    /** 把 fromId 移动到 toId 前/后（含「移到末尾」），松手才调用 */
    function moveItemTo(fromId, toId, place) {
      const items = state.index.items;
      const fromIdx = items.findIndex((x) => x.id === fromId);
      if (fromIdx < 0) return;
      const [moved] = items.splice(fromIdx, 1);
      let toIdx = items.findIndex((x) => x.id === toId);
      if (toIdx < 0) toIdx = items.length;
      else if (place === "after") toIdx += 1;
      items.splice(toIdx, 0, moved);
      items.forEach((it, i) => { it.order = i; });
    }
    const commitDrop = async () => {
      const from = dragId;
      const t = dropTarget;
      dragId = "";
      dropTarget = { id: "", place: "" };
      clearDropMarks();
      if (!from || !t.id || t.id === from) return;
      moveItemTo(from, t.id, t.place);
      await saveIndexToStorage();
      renderSidebar();
      els.list?.querySelector(`[data-id="${from}"]`)?.scrollIntoView({ block: "nearest" });
    };
    els.list?.addEventListener("pointerdown", (e) => {
      state.dragFromHandle = Boolean(e.target.closest?.(".mdm-drag-handle:not(.is-off)"));
    });
    els.list?.addEventListener("dragstart", (e) => {
      const b = e.target.closest?.("[data-id]");
      if (!b || !state.dragFromHandle || state.sort !== "order") {
        e.preventDefault();
        return;
      }
      dragId = b.dataset.id;
      b.classList.add("is-dragging");
      try {
        e.dataTransfer.setData("text/plain", dragId);
        e.dataTransfer.effectAllowed = "move";
      } catch (_) {}
    });
    els.list?.addEventListener("dragover", (e) => {
      if (!dragId) return;
      e.preventDefault();
      try { e.dataTransfer.dropEffect = "move"; } catch (_) {}
      const b = e.target.closest?.("[data-id]");
      if (!b || b.dataset.id === dragId) return;
      const place = placeFor(e.clientY, b);
      if (dropTarget.id !== b.dataset.id || dropTarget.place !== place) {
        dropTarget = { id: b.dataset.id, place };
        markDrop(b, place);
      }
    });
    els.list?.addEventListener("drop", (e) => {
      if (!dragId) return;
      e.preventDefault();
      void commitDrop();
    });
    els.list?.addEventListener("dragend", () => {
      dragId = "";
      dropTarget = { id: "", place: "" };
      state.dragFromHandle = false;
      clearDropMarks();
    });
    // 触屏拖拽排序（HTML5 DnD 在触屏无效）：实时显示落点，松手才落位。
    // 只认拖动柄：整行都能拖的话，快速滑动列表会顺手把文档换了位置
    (function bindTouchReorder() {
      const list = els.list;
      if (!list) return;
      let touchId = "";
      let dragging = false;
      let startY = 0;
      list.addEventListener("pointerdown", (e) => {
        if (e.pointerType !== "touch" || state.sort !== "order") return;
        const b = e.target.closest?.(".mdm-drag-handle:not(.is-off)")?.closest("[data-id]");
        if (!b) return;
        touchId = b.dataset.id;
        startY = e.clientY;
      });
      list.addEventListener(
        "pointermove",
        (e) => {
          if (e.pointerType !== "touch" || !touchId) return;
          if (!dragging && Math.abs(e.clientY - startY) > 12) {
            dragging = true;
            dragId = touchId;
            els.list?.querySelector(`[data-id="${touchId}"]`)?.classList.add("is-dragging");
          }
          if (!dragging) return;
          e.preventDefault();
          const over = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("[data-id]");
          if (!over || over.dataset.id === touchId) return;
          const place = placeFor(e.clientY, over);
          if (dropTarget.id !== over.dataset.id || dropTarget.place !== place) {
            dropTarget = { id: over.dataset.id, place };
            markDrop(over, place);
          }
        },
        { passive: false }
      );
      const end = (e) => {
        if (!touchId) return;
        const drop = dragging && e.type === "pointerup"; // 被系统手势打断（pointercancel）不算松手
        touchId = "";
        dragging = false;
        if (drop) void commitDrop();
        else {
          dragId = "";
          dropTarget = { id: "", place: "" };
          clearDropMarks();
        }
      };
      list.addEventListener("pointerup", end);
      list.addEventListener("pointercancel", end);
    })();
    els.listWrap?.addEventListener(
      "scroll",
      () => {
        if (listRaf) return;
        listRaf = window.requestAnimationFrame(() => {
          listRaf = 0;
          renderList();
        });
      },
      { passive: true }
    );
    els.batchbar?.addEventListener("click", async (e) => {
      const b = e.target.closest?.("[data-batch]");
      if (!b) return;
      const act = b.dataset.batch;
      const ids = [...state.selected];
      if (act === "clear") {
        state.selected.clear();
        updateItemClasses();
        return;
      }
      if (act === "all") {
        for (const it of filteredItems()) state.selected.add(it.id);
        updateItemClasses();
        return;
      }
      if (!ids.length) return;
      if (act === "tag") {
        const name = window.prompt("给选中文档添加标签：");
        if (!name) return;
        const tid = ensureTag(String(name).replace(/^#/, ""));
        for (const id of ids) {
          const it = findItem(id);
          if (it) {
            it.tagIds = it.tagIds || [];
            if (tid && !it.tagIds.includes(tid)) {
              it.tagIds.push(tid);
              await writeTagsToDoc(it);
            }
          }
        }
        await saveIndexToStorage();
        renderSidebar();
        toast(`已给 ${ids.length} 篇加标签`);
        return;
      }
      if (act === "delete") {
        if (!window.confirm(`删除选中的 ${ids.length} 篇？（会移入回收站）`)) return;
        // 批量删除：整体作为一次可撤销操作
        const gone = [];
        const failed = [];
        for (const id of ids) {
          const it = findItem(id);
          if (!it) continue;
          try {
            gone.push(await removeItemToTrash(it));
          } catch (err) {
            failed.push(`${it.title}（${err.message || err}）`);
          }
        }
        state.lastDeleted = gone;
        normalizeOrders();
        state.selected.clear();
        await saveIndexToStorage();
        renderSidebar();
        updateSaveBtn();
        if (failed.length) setErr(`${failed.length} 篇没删掉，文件还在原处：${failed.slice(0, 3).join("、")}`);
        toast(`已删除 ${gone.length} 篇（Ctrl+Z 撤销）`);
        return;
      }
      if (act === "untag") {
        const name = window.prompt("要移除的标签名（留空取消）：");
        if (name === null) return;
        const v = String(name).trim().replace(/^#/, "").toLowerCase();
        if (!v) return;
        const tag = (state.index.tags || []).find((t) => String(t.name).toLowerCase() === v);
        if (!tag) {
          toast(`没有找到标签「${String(name).trim()}」`);
          return;
        }
        let n = 0;
        for (const id of ids) {
          const it = findItem(id);
          if (it && (it.tagIds || []).includes(tag.id)) {
            it.tagIds = it.tagIds.filter((x) => x !== tag.id);
            n += 1;
            await writeTagsToDoc(it);
          }
        }
        await saveIndexToStorage();
        renderSidebar();
        renderMeta();
        toast(`已从 ${n} 篇移除标签 #${tag.name}`);
        return;
      }
      if (act === "rename") {
        const pre = window.prompt("标题前缀（可留空）：", "");
        if (pre === null) return;
        const suf = window.prompt("标题后缀（可留空）：", "");
        if (suf === null) return;
        const pairs = [];
        const failed = [];
        for (const id of ids) {
          const it = findItem(id);
          if (!it) continue;
          try {
            pairs.push(await retitleDoc(it, `${pre}${it.title}${suf}`));
            if (id === state.currentId && els.title) els.title.value = it.title;
          } catch (err) {
            failed.push(`${it.title}（${err.message || err}）`);
          }
        }
        const refs = await updateIncomingRefsBatch(pairs);
        await saveIndexToStorage();
        renderSidebar();
        if (failed.length) setErr(`${failed.length} 篇没改成：${failed.slice(0, 3).join("、")}`);
        toast(`已重命名 ${pairs.length} 篇${refs ? `，并更新 ${refs} 篇文档中的引用` : ""}`);
        return;
      }
      if (act === "export") {
        await exportItemsToZip(ids);
      }
    });
    els.list?.addEventListener("dblclick", (e) => {
      const b = e.target.closest?.("[data-id]");
      if (b) startInlineRename(b.dataset.id);
    });
    els.list?.addEventListener("contextmenu", (e) => {
      const b = e.target.closest?.("[data-id]");
      if (!b) return;
      e.preventDefault();
      const item = findItem(b.dataset.id);
      if (item) {
        showListCtx(e.clientX, e.clientY, item);
      }
    });
    document.addEventListener("click", (e) => {
      // 点右键菜单内部（含「导出」子菜单）不关闭菜单
      if (e.target?.closest?.(".mdm-ctxmenu")) return;
      closeListCtx();
    });
    window.addEventListener("scroll", closeListCtx, true);
    /** 把编辑器滚动到第 idx 个标题（预览隐藏时大纲也能跳转） */
    function jumpEditorToHeading(idx, text) {
      const view = state.view;
      if (!view) return false;
      const lines = view.state.doc.toString().split("\n");
      const spots = [];
      for (let i = 0; i < lines.length; i += 1) {
        const m = /^(#{1,6})\s+(.*)$/.exec(lines[i]);
        if (m) {
          spots.push({ i, text: m[2].trim() });
          continue;
        }
        if (i > 0 && /^\s*(=+|-{2,})\s*$/.test(lines[i]) && lines[i - 1].trim()) {
          spots.push({ i: i - 1, text: lines[i - 1].trim() });
        }
      }
      let hit = spots[idx];
      const want = String(text || "").trim();
      if (want && (!hit || hit.text !== want)) {
        const found = spots.find((s) => s.text === want);
        if (found) hit = found;
      }
      if (!hit) return false;
      const pos = view.state.doc.line(hit.i + 1).from;
      try {
        const CM = window.DevToolsCM6;
        view.dispatch({
          selection: { anchor: pos },
          effects: CM.EditorView.scrollIntoView(pos, { y: "start" }),
        });
        view.focus();
      } catch (_) {}
      return true;
    }

    const outlineGo = (e) => {
      const item = e.target.closest?.("[data-h]");
      if (!item) return;
      const idx = Number(item.dataset.h);
      const text = item.textContent || "";
      const heads = [...(els.preview?.querySelectorAll("h1,h2,h3,h4,h5,h6") || [])];
      const h = heads[idx];
      const previewVisible = state.viewMode !== "edit";
      // 一次跳两个窗格：先锁住同步，避免互相把位置拉回去
      state.syncing = true;
      jumpEditorToHeading(idx, text);
      if (previewVisible && h && els.preview) {
        els.preview.scrollTop = Math.max(0, h.offsetTop - 8);
      }
      window.requestAnimationFrame(() => {
        state.syncing = false;
        syncOutlineActive();
      });
    };
    els.outline?.addEventListener("click", outlineGo);
    els.outline?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") outlineGo(e);
    });
    els.preview?.addEventListener("click", (e) => {
      const img = e.target.closest?.("img[data-mdm-asset]");
      if (img) {
        e.preventDefault();
        // detail>1：双击过程中的第 2 次 click，跳过以免尺寸条闪一下再被 lightbox 关掉
        if (e.detail > 1) return;
        openImageTools(img);
        return;
      }
      const link = e.target.closest?.("a[href]");
      if (link?.dataset.mdmOpen) {
        e.preventDefault();
        void openLinkedDoc(link.dataset.mdmOpen, link.dataset.mdRef);
        return;
      }
      if (link?.dataset.mdRef && !link.dataset.mdmAsset) {
        // 没解析出来的相对链接：放行会打开站点下的 404 页
        e.preventDefault();
        toast(`库里没找到：${MP.decodeRef(link.dataset.mdRef)}`);
        return;
      }
      if (link?.getAttribute("href").startsWith("#")) {
        // 一律拦下：location.hash 变了会被整站当成「切换工具」
        e.preventDefault();
        F.findHeading(els.preview, link.getAttribute("href").slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      const cb = e.target.closest?.("input.mdm-task-cb");
      if (cb) {
        // 不能 preventDefault：浏览器会在派发结束后把勾选还原，要等预览重渲才变，像「点了没反应」
        const next = toggleTaskCheckbox(cb);
        if (typeof next === "boolean") cb.checked = next;
        else e.preventDefault();
        return;
      }
      // 点预览里的标题 → 编辑器跳到对应标题（分屏时同步高亮大纲）
      const head = e.target.closest?.("h1,h2,h3,h4,h5,h6");
      if (head && els.preview.contains(head)) {
        const heads = [...els.preview.querySelectorAll("h1,h2,h3,h4,h5,h6")];
        const idx = heads.indexOf(head);
        if (idx >= 0) {
          state.syncing = true;
          jumpEditorToHeading(idx, head.textContent || "");
          window.requestAnimationFrame(() => {
            state.syncing = false;
            syncOutlineActive();
          });
        }
      }
    });
    els.backlinks?.addEventListener("click", (e) => {
      const b = e.target.closest?.("[data-backlink]");
      if (b) void openDoc(b.dataset.backlink);
    });
    let outlineRaf = 0;
    els.preview?.addEventListener(
      "scroll",
      () => {
        if (outlineRaf) return;
        outlineRaf = window.requestAnimationFrame(() => {
          outlineRaf = 0;
          syncOutlineActive();
        });
      },
      { passive: true }
    );
    els.list?.addEventListener("click", (e) => {
      const back = e.target.closest?.('[data-trash="back"]');
      if (back) {
        state.trashMode = false;
        renderSidebar();
        return;
      }
      const empty = e.target.closest?.('[data-trash="empty"]');
      if (empty) {
        if (window.confirm("清空回收站？不可恢复")) void emptyTrash();
        return;
      }
      const all = e.target.closest?.('[data-trash="restore-all"]');
      if (all) {
        void restoreAllTrash();
        return;
      }
      const restore = e.target.closest?.("[data-trash-restore]");
      if (restore) {
        void restoreTrash(restore.dataset.trashRestore);
        return;
      }
      const purge = e.target.closest?.("[data-trash-purge]");
      if (purge) {
        void purgeTrash(purge.dataset.trashPurge);
        return;
      }
      const hback = e.target.closest?.('[data-hist="back"]');
      if (hback) {
        state.historyMode = false;
        renderSidebar();
        return;
      }
      const hrestore = e.target.closest?.("[data-hist-restore]");
      if (hrestore) {
        void restoreHistory(state.historyItem, hrestore.dataset.histRestore);
      }
    });
    els.conflict?.addEventListener("click", async (e) => {
      const b = e.target.closest?.("[data-conflict]");
      if (!b) return;
      const item = state.conflictItem;
      if (els.conflict) els.conflict.hidden = true;
      state.conflictItem = null;
      if (!item) return;
      const act = b.dataset.conflict;
      try {
        if (act === "overwrite") {
          item.fileMtime = 0;
          state.lastSnap.delete(item.id); // 被盖掉的外部版本留一份到历史
          await saveCurrent({ silent: true });
        } else if (act === "reload") {
          const text = await readDocText(item, { load: true });
          const fm = parseFrontMatter(text);
          setEditorText(editorBody(fm));
          state.bodyCache.set(item.id, fm.body);
          state.dirty = false;
          updateSaveBtn();
          renderPreview();
          renderOutline();
          pushMdReadLive(item, text);
          setSaveStatus("已重新加载外部版本");
        } else if (act === "copy") {
          const text = getEditorText();
          const title = `${item.title}（副本）`;
          const copy = {
            ...item,
            id: uid(),
            title,
            titleSaved: title,
            fileName: await freeFileName(title, null, dirPrefixOfFileName(item.fileName)),
            fileMtime: 0,
            histKey: undefined,
            order: undefined,
          };
          await writeDocText(copy, buildFrontMatterBlock(copy, text));
          state.index.items.push(copy);
          normalizeOrders();
          await saveIndexToStorage();
          state.dirty = false; // 我的版本已存成副本，原文跟随外部版本
          await openDoc(item.id);
          renderSidebar();
          setSaveStatus("已另存为副本，原文已载入外部版本");
        }
      } catch (err) {
        setErr(`处理冲突失败：${err.message || err}`);
      }
    });
    els.title?.addEventListener("input", () => {
      const item = findItem(state.currentId);
      if (item) {
        item.title = String(els.title.value || "").trim() || "未命名";
        // 只更新该条目标题，避免每次按键全量重建侧栏
        const titleEl = els.list?.querySelector(`[data-id="${item.id}"] .mdm-item-title`);
        if (titleEl) titleEl.textContent = item.title;
        else renderSidebar();
      }
      state.dirty = true;
      updateSaveBtn();
      scheduleAutoSave();
    });
      els.tagInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === "," || e.key === "，") {
        e.preventDefault();
        addTag(els.tagInput.value);
        els.tagInput.value = "";
      }
    });
    els.tagChips?.addEventListener("click", (e) => {
      const b = e.target.closest?.("[data-tag-rm]");
      if (b) removeTag(b.dataset.tagRm);
    });
    els.fileInput?.addEventListener("change", (e) => {
      const files = [...(e.target.files || [])];
      e.target.value = "";
      void insertAssetFiles(files);
    });
    const menus = [
      [els.insertToggle, els.insertDropdown],
      [els.toolsToggle, els.toolsDropdown],
      [els.exportToggle, els.exportDropdown],
      [els.moreToggle, els.moreDropdown],
    ].filter(([t, m]) => t && m);
    const closeMenus = () => menus.forEach(([, m]) => (m.hidden = true));
    for (const [toggle, menu] of menus) {
      toggle.addEventListener("click", (e) => {
        e.stopPropagation();
        const wasHidden = menu.hidden;
        closeMenus();
        menu.hidden = !wasHidden;
      });
    }
    document.addEventListener("click", (e) => {
      // 点在下拉菜单内部（例如勾选「自动保存」）不关闭菜单
      if (e.target?.closest?.(".mdm-insert-dropdown")) return;
      closeMenus();
    });

    function handleInsertAction(kind) {
      if (kind === "import") {
        if (!state.mode) {
          setErr("请先选择存储位置再导入");
          return;
        }
        els.importBtn?.click();
        return;
      }
      if (kind === "import-dir") {
        if (state.mode !== "dir") {
          setErr("「导入文件夹」仅文件夹模式可用");
          return;
        }
        els.importDirInput?.click();
        return;
      }
      if (kind === "pin") {
        const cur = findItem(state.currentId);
        if (!cur) {
          setErr("请先打开一篇文档");
          return;
        }
        void togglePin(cur);
        return;
      }
      if (kind === "duplicate") {
        const cur = findItem(state.currentId);
        if (!cur) {
          setErr("请先打开一篇文档");
          return;
        }
        void duplicateItem(cur);
        return;
      }
      if (kind === "rename") {
        const cur = findItem(state.currentId);
        if (!cur) {
          setErr("请先打开一篇文档");
          return;
        }
        // 侧栏可见时走列表内联改名；否则聚焦标题框
        const row = els.list?.querySelector(`[data-id="${cur.id}"] .mdm-item-title`);
        if (row && !document.getElementById("mdm")?.classList.contains("is-side-hidden")) {
          startInlineRename(cur.id);
        } else if (els.title) {
          els.title.focus();
          els.title.select?.();
          toast("在标题框改名后自动保存");
        }
        return;
      }
      if (kind === "delete") {
        void deleteCurrent();
        return;
      }
      if (kind === "file") {
        els.fileInput?.click();
        return;
      }
      if (kind === "clean-assets") {
        void cleanOrphanAssets();
        return;
      }
      if (kind === "change-dir") {
        void pickDir();
        return;
      }
      if (kind === "rescan") {
        void rescanFolder();
        return;
      }
      if (kind === "reveal-current") {
        const cur = findItem(state.currentId);
        if (!cur) {
          setErr("请先打开一篇文档");
          return;
        }
        void revealItemLocation(cur);
        return;
      }
      if (kind === "copy-path") {
        const cur = findItem(state.currentId);
        if (!cur) {
          setErr("请先打开一篇文档");
          return;
        }
        copyItemPathFromUi(cur);
        return;
      }
      if (kind === "trash") {
        void openTrash();
        return;
      }
      if (kind === "history") {
        void openHistory(findItem(state.currentId));
        return;
      }
      if (kind === "tableedit") {
        openTableEditor();
        return;
      }
      if (kind === "usage") {
        void showUsage();
        return;
      }
      if (kind === "replace") {
        openReplaceModal();
        return;
      }
      if (kind === "checklinks") {
        void checkLinks();
        return;
      }
      if (kind === "warm") {
        const got = window.prompt("全文搜索预热上限（文档数；0 = 关闭预热）", String(state.warmCap));
        if (got == null) return;
        const n = Number(got);
        if (!Number.isFinite(n) || n < 0) {
          setErr("请输入 0 或正整数");
          return;
        }
        state.warmCap = n;
        try {
          localStorage.setItem("devtools-mdm-warmcap", String(n));
        } catch (_) {}
        toast(n === 0 ? "已关闭搜索预热" : `预热上限：${n} 篇`);
        if (n > 0) warmBodyCache();
        return;
      }
      if (kind === "help") {
        openShortcutHelp();
        return;
      }
      if (kind === "rate") {
        openRateModal();
        return;
      }
      if (kind === "keys") {
        const cur = state.keys;
        const b = window.prompt("加粗快捷键（如 Mod-b）：", cur.bold);
        if (b === null) return;
        const i = window.prompt("斜体快捷键（如 Mod-i）：", cur.italic);
        if (i === null) return;
        const l = window.prompt("链接快捷键（如 Mod-k）：", cur.link);
        if (l === null) return;
        state.keys = { bold: b.trim() || "Mod-b", italic: i.trim() || "Mod-i", link: l.trim() || "Mod-k" };
        try {
          localStorage.setItem("devtools-mdm-keys", JSON.stringify(state.keys));
        } catch (_) {}
        syncKeys();
        toast("快捷键已更新");
        return;
      }
      if (kind === "img-url") {
        const url = window.prompt("图片 URL：");
        if (url && state.view) state.view.dispatch(state.view.state.replaceSelection(`![](${url.trim()})`));
        return;
      }
      insertTemplate(kind);
    }

    for (const [toggle, menu] of menus) {
      menu.addEventListener("click", (e) => {
        const mo = e.target.closest?.("[data-more]");
        if (mo) {
          menu.hidden = true;
          const act = mo.dataset.more;
          if (act === "import") {
            if (!state.mode) setErr("请先选择存储位置再导入");
            else els.importBtn?.click();
          } else if (act === "import-dir") {
            if (state.mode !== "dir") setErr("「导入文件夹」仅文件夹模式可用");
            else els.importDirInput?.click();
          } else if (act === "export-lib") void exportLibrary();
          else if (act === "import-lib") els.importLibInput?.click();
          else if (act === "copy") void copyPreviewToClipboard();
          return;
        }
        const ex = e.target.closest?.("[data-export-fmt]");
        if (ex) {
          menu.hidden = true;
          void exportCurrent(ex.dataset.exportFmt);
          return;
        }
        const b = e.target.closest?.("[data-insert]");
        if (!b) return;
        menu.hidden = true;
        handleInsertAction(b.dataset.insert);
      });
    }
    if (els.imgCompress) {
      try {
        const v = localStorage.getItem("devtools-mdm-img-compress");
        if (v != null) els.imgCompress.checked = v === "1";
      } catch (_) {}
      els.imgCompress.addEventListener("change", () => {
        try {
          localStorage.setItem("devtools-mdm-img-compress", els.imgCompress.checked ? "1" : "0");
        } catch (_) {}
      });
    }
    if (els.autosave) {
      try {
        if (localStorage.getItem("devtools-mdm-autosave") === "0") els.autosave.checked = false;
      } catch (_) {}
      state.autosave = els.autosave.checked;
      els.autosave.addEventListener("change", () => {
        state.autosave = els.autosave.checked;
        try {
          localStorage.setItem("devtools-mdm-autosave", state.autosave ? "1" : "0");
        } catch (_) {}
        if (!state.autosave) window.clearTimeout(state.autoSaveTimer);
        toast(state.autosave ? "已开启自动保存" : "已关闭自动保存（用 Ctrl/⌘ + S 手动保存）");
      });
    }
    if (els.outlineToggle) {
      try {
        state.outlineCollapsed = localStorage.getItem("devtools-mdm-outline") === "0";
      } catch (_) {}
      const applyOutline = () => {
        if (els.outlineAside) els.outlineAside.classList.toggle("is-collapsed", state.outlineCollapsed);
        els.outlineToggle.textContent = state.outlineCollapsed ? "⇤" : "⇥";
        els.outlineToggle.title = state.outlineCollapsed ? "展开大纲" : "收起大纲";
      };
      applyOutline();
      els.outlineToggle.addEventListener("click", () => {
        state.outlineCollapsed = !state.outlineCollapsed;
        try {
          localStorage.setItem("devtools-mdm-outline", state.outlineCollapsed ? "0" : "1");
        } catch (_) {}
        applyOutline();
      });
    }
    els.modeEdit?.addEventListener("click", () => { state.viewMode = "edit"; applyViewMode(); });
    els.modeSplit?.addEventListener("click", () => { state.viewMode = "split"; applyViewMode(); });
    els.modePreview?.addEventListener("click", () => { state.viewMode = "preview"; applyViewMode(); });

    // 沉浸（全屏）：隐藏站点外壳让工具铺满屏幕，只有编辑器/预览滚动
    let maxMode = false;
    function applyMaxMode() {
      document.body.classList.toggle("mdm-immersive", maxMode);
      if (els.max) {
        els.max.textContent = maxMode ? "⤡" : "⛶";
        els.max.title = maxMode ? "退出全屏（Esc）" : "全屏：隐藏侧栏与顶栏，铺满屏幕";
      }
      try {
        state.view?.requestMeasure?.();
      } catch (_) {}
    }
    els.max?.addEventListener("click", () => {
      maxMode = !maxMode;
      applyMaxMode();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !maxMode) return;
      if (els.modal && !els.modal.hidden) return; // 弹框优先
      maxMode = false;
      applyMaxMode();
    });
    // 专注：隐藏左侧列表 / 顶部按钮（持久化）
    let closeSideDrawer = () => {};
    let toggleBothChrome = () => {};
    (function bindFocusToggles() {
      const panel = $("#mdm");
      if (!panel) return;
      const narrowMQ = window.matchMedia("(max-width: 760px)");
      let prefRaw = null;
      let topHidden = false;
      try {
        prefRaw = localStorage.getItem("devtools-mdm-hide-side");
        topHidden = localStorage.getItem("devtools-mdm-hide-top") === "1";
      } catch (_) {}
      let sideHidden = prefRaw === "1";
      let explicit = prefRaw != null; // 用户手动选过就不再被屏宽覆盖
      // 窄屏默认收起左侧列表（抽屉），把宽度让给编辑区
      if (narrowMQ.matches && !explicit) sideHidden = true;
      const toggleBothBtn = $("#mdm-toggle-both");
      const syncBothBtn = () => {
        if (!toggleBothBtn) return;
        const hidden = sideHidden && topHidden;
        toggleBothBtn.classList.toggle("is-on", hidden);
        toggleBothBtn.title = hidden ? "显示侧边栏和顶部按钮" : "隐藏侧边栏和顶部按钮";
      };
      const apply = () => {
        panel.classList.toggle("is-side-hidden", sideHidden);
        panel.classList.toggle("is-topbar-hidden", topHidden);
        els.toggleSide?.classList.toggle("is-on", sideHidden);
        els.toggleTop?.classList.toggle("is-on", topHidden);
        if (els.toggleSide) els.toggleSide.title = sideHidden ? "显示左侧文件列表" : "隐藏左侧文件列表";
        if (els.toggleTop) els.toggleTop.title = topHidden ? "显示顶部按钮" : "隐藏顶部按钮";
        syncBothBtn();
      };
      apply();
      narrowMQ.addEventListener?.("change", (e) => {
        if (explicit) return;
        sideHidden = e.matches;
        apply();
      });
      // 窄屏点开文档后自动收起抽屉，直接看正文
      closeSideDrawer = () => {
        if (!narrowMQ.matches || sideHidden) return;
        sideHidden = true;
        apply();
      };
      els.toggleSide?.addEventListener("click", () => {
        sideHidden = !sideHidden;
        explicit = true;
        try {
          localStorage.setItem("devtools-mdm-hide-side", sideHidden ? "1" : "0");
        } catch (_) {}
        apply();
      });
      els.toggleTop?.addEventListener("click", () => {
        topHidden = !topHidden;
        try {
          localStorage.setItem("devtools-mdm-hide-top", topHidden ? "1" : "0");
        } catch (_) {}
        apply();
      });
      // 一键隐藏/显示「侧边栏 + 顶部按钮」（两个都藏起来 = 纯写作视图）
      toggleBothChrome = () => {
        const hide = !(sideHidden && topHidden);
        sideHidden = hide;
        topHidden = hide;
        explicit = true;
        try {
          localStorage.setItem("devtools-mdm-hide-side", sideHidden ? "1" : "0");
          localStorage.setItem("devtools-mdm-hide-top", topHidden ? "1" : "0");
        } catch (_) {}
        apply();
      };
      toggleBothBtn?.addEventListener("click", () => toggleBothChrome());
    })();

    els.copyBtn?.addEventListener("click", () => void copyPreviewToClipboard());

    // 导出菜单：点「导出」弹格式菜单（本地 + Pandoc 分组）；移动端「更多」里复用同一份格式
    if (els.exportDropdown || els.moreFormats) {
      const mk = (list) => list.map(([v, l]) => `<button type="button" data-export-fmt="${v}">${escapeHtml(l)}</button>`).join("");
      const html =
        `<div class="mdm-menu-label">本地</div>${mk(LOCAL_FORMATS)}` +
        `<div class="mdm-menu-label">本机桥 · Pandoc（任意格式）</div>${mk(PANDOC_FORMATS)}`;
      if (els.exportDropdown) els.exportDropdown.innerHTML = html;
      if (els.moreFormats) els.moreFormats.innerHTML = html;
    }

    // ---- 拖拽导入：拖 md 文件（或整个文件夹）进来 = 导入 ----
    const panelEl = $("#mdm");
    function collectDroppedFiles(dt) {
      const files = [];
      const entries = [];
      const items = dt?.items;
      if (items && items.length) {
        for (const it of items) {
          if (it.kind !== "file") continue;
          const entry = it.webkitGetAsEntry?.();
          if (entry) entries.push(entry);
          else {
            const f = it.getAsFile?.();
            if (f) files.push(f);
          }
        }
      }
      if (!entries.length) return Promise.resolve(files);
      const out = [];
      const walk = (entry, prefix) =>
        new Promise((resolve) => {
          if (entry.isFile) {
            entry.file(
              (f) => {
                try { f.__relPath = `${prefix}${f.name}`; } catch (_) {}
                out.push(f);
                resolve();
              },
              () => resolve()
            );
          } else if (entry.isDirectory) {
            // assets/ 里的图片要跟着文档走，只挡 .git / .trash 这类
            if (MP.isMdmSkippedAssetDir(entry.name)) {
              resolve();
              return;
            }
            const reader = entry.createReader();
            const readAll = () =>
              reader.readEntries(async (batch) => {
                if (!batch.length) { resolve(); return; }
                for (const e of batch) await walk(e, `${prefix}${entry.name}/`);
                readAll();
              }, () => resolve());
            readAll();
          } else resolve();
        });
      return Promise.all(entries.map((e) => walk(e, ""))).then(() => out);
    }
    /** 查找替换：当前文档 / 整库 */
    function openReplaceModal() {
      const box = els.modalBox;
      box.innerHTML =
        `<div class="mdm-modal-head"><strong>查找替换</strong><button type="button" class="ghost-btn" data-mdl="close">关闭</button></div>` +
        `<input id="mdm-find" class="mdm-path-input mono" placeholder="查找内容" />` +
        `<input id="mdm-repl" class="mdm-path-input mono" placeholder="替换为（留空＝删除）" />` +
        `<label class="flag"><input type="checkbox" id="mdm-repl-lib" /> 作用于整库（所有文档，会直接写盘）</label>` +
        `<p class="hint tight" id="mdm-repl-note"></p>` +
        `<div class="mdm-modal-foot"><button type="button" class="ghost-btn" data-repl="close">取消</button>` +
        `<button type="button" class="primary-btn" data-repl="all">全部替换</button></div>`;
      els.modal.hidden = false;
      const findEl = box.querySelector("#mdm-find");
      const replEl = box.querySelector("#mdm-repl");
      const libEl = box.querySelector("#mdm-repl-lib");
      const noteEl = box.querySelector("#mdm-repl-note");
      setTimeout(() => findEl?.focus(), 30);
      const note = (m) => {
        if (noteEl) noteEl.textContent = m || "";
      };
      els.modal.onclick = (e) => {
        if (e.target === els.modal) closeModal();
      };
      box.onclick = async (e) => {
        const b = e.target.closest?.("[data-repl]");
        if (!b) return;
        const act = b.dataset.repl;
        if (act === "close") return closeModal();
        if (act !== "all") return;
        const find = String(findEl?.value || "");
        const repl = String(replEl?.value || "");
        if (!find) {
          note("请输入要查找的内容");
          return;
        }
        if (libEl?.checked) {
          if (!window.confirm(`在整库所有文档里把「${find}」替换为「${repl}」？\n会直接写入文件，建议先「导出库」备份。`)) return;
          if (!(await settleCurrent())) return note("当前文档还没保存成功，先处理它再替换");
          const items = (state.index.items || []).filter((it) => !it.unsaved);
          let docs = 0;
          let total = 0;
          let curHit = false;
          const failed = [];
          for (let i = 0; i < items.length; i += 1) {
            const it = items[i];
            try {
              const raw = await readDocText(it);
              const fm = parseFrontMatter(raw);
              const cnt = fm.body.split(find).length - 1;
              if (!cnt) continue;
              const body = fm.body.split(find).join(repl);
              const hadFm = /^\uFEFF?---\r?\n/.test(String(raw));
              await writeDocText(it, hadFm ? buildFrontMatterBlock({ ...it, fmHead: fm.head }, body) : body);
              state.bodyCache.set(it.id, body);
              state.persistedIdx.delete(it.id);
              refsCache.delete(it.id);
              it.updatedAt = Date.now();
              docs += 1;
              total += cnt;
              if (it.id === state.currentId) curHit = true;
            } catch (_) {
              failed.push(it.title);
            }
            if (i % 10 === 0) note(`已处理 ${i + 1}/${items.length}…`);
          }
          await saveIndexToStorage();
          renderSidebar();
          renderBacklinks();
          // 正开着的这篇也要换成新内容，否则接着写一保存又改回去了
          if (curHit) await openDoc(state.currentId);
          note(`整库替换完成：${docs} 篇 / ${total} 处${failed.length ? `；${failed.length} 篇读写失败：${failed.slice(0, 3).join("、")}` : ""}`);
          toast(`已替换 ${docs} 篇（${total} 处）`);
          return;
        }
        const text = getEditorText();
        const cnt = text.split(find).length - 1;
        if (!cnt) {
          note("当前文档未找到该内容");
          return;
        }
        setEditorText(text.split(find).join(repl));
        state.dirty = true;
        updateSaveBtn();
        renderPreview();
        renderOutline();
        scheduleAutoSave();
        note(`当前文档替换 ${cnt} 处（保存后生效）`);
      };
    }

    /** 生成带尺寸/对齐的 <img>（Markdown 无此语法，用 HTML 形式，多数查看器都认） */
    function imgTagFor(rel, alt, widthPct, align) {
      const parts = [`src="${rel}"`];
      if (alt) parts.push(`alt="${String(alt).replace(/"/g, "&quot;")}"`);
      if (widthPct) parts.push(`width="${widthPct}%"`);
      const margin = align === "left" ? "0 auto 0 0" : align === "right" ? "0 0 0 auto" : "0 auto";
      parts.push(`style="display:block;margin:${margin}"`);
      return `<img ${parts.join(" ")}>`;
    }

    /**
     * 把正文里该图片改成指定尺寸/对齐（支持 ![..](…) 与已有 <img>）。
     * 按解析后的路径找，./、../、中文编码等写法都认；nth 区分同一张图在文中出现多次。
     */
    function applyImageStyle(path, nth, alt, opts = {}) {
      if (!state.view || !path) return false;
      const text = getEditorText();
      const docPath = currentDocPath();
      const re = /!\[[^\]]*\]\(\s*(<[^<>\n]+>|[^\s()<>]+(?:\([^\s()<>]*\)[^\s()<>]*)*)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)|<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi;
      let seen = 0;
      for (const m of text.matchAll(re)) {
        const ref = m[1] ?? m[2] ?? m[3];
        if (assetPathCache.get(`${docPath}\n${ref}`) !== path && !MP.resolveRefCandidates(docPath, ref).includes(path)) continue;
        if (seen++ !== nth) continue;
        const src = String(ref).replace(/^<|>$/g, "").replace(/"/g, "&quot;");
        setEditorText(text.slice(0, m.index) + imgTagFor(src, alt, opts.width, opts.align) + text.slice(m.index + m[0].length));
        state.dirty = true;
        updateSaveBtn();
        renderPreview();
        scheduleAutoSave();
        return true;
      }
      return false;
    }

    /** 点预览里的图片 → 小工具条改尺寸/对齐（单击；双击放大见 bindPreviewImgLightbox） */
    function openImageTools(img) {
      const rel = img.getAttribute("data-mdm-asset") || "";
      const alt = img.getAttribute("alt") || "";
      if (!rel) return;
      const nth = [...els.preview.querySelectorAll("img[data-mdm-asset]")].filter((x) => x.getAttribute("data-mdm-asset") === rel).indexOf(img);
      document.querySelectorAll(".mdm-imgtools").forEach((n) => n.remove());
      const box = document.createElement("div");
      box.className = "mdm-imgtools";
      box.innerHTML =
        `<button type="button" data-img-act="zoom">放大</button>` +
        `<button type="button" data-img-act="dl">下载</button>` +
        `<span class="mdm-imgtools-label">尺寸</span>` +
        `<button type="button" data-img-w="25">小</button>` +
        `<button type="button" data-img-w="50">中</button>` +
        `<button type="button" data-img-w="75">大</button>` +
        `<button type="button" data-img-w="">原始</button>` +
        `<span class="mdm-imgtools-label">对齐</span>` +
        `<button type="button" data-img-a="left">左</button>` +
        `<button type="button" data-img-a="center">中</button>` +
        `<button type="button" data-img-a="right">右</button>` +
        `<button type="button" data-img-close="1" title="关闭">✕</button>`;
      document.body.appendChild(box);
      const r = img.getBoundingClientRect();
      box.style.left = `${Math.max(6, Math.min(r.left, window.innerWidth - box.offsetWidth - 8))}px`;
      box.style.top = `${Math.max(6, r.top - box.offsetHeight - 8)}px`;
      const cur = { width: "", align: "center" };
      box.addEventListener("click", (e) => {
        const w = e.target.closest?.("[data-img-w]");
        const a = e.target.closest?.("[data-img-a]");
        if (e.target.closest?.("[data-img-close]")) {
          box.remove();
          return;
        }
        const act = e.target.closest?.("[data-img-act]")?.dataset.imgAct;
        if (act) {
          box.remove();
          if (act === "zoom") openImageLightbox(img);
          else void downloadPreviewImage(img);
          return;
        }
        if (w) cur.width = w.dataset.imgW;
        if (a) cur.align = a.dataset.imgA;
        if (w || a) {
          const ok = applyImageStyle(rel, nth, alt, cur);
          if (!ok) toast("没在正文里找到这张图的写法，未改动");
          else toast(`已设为：${cur.width ? cur.width + "%" : "原始"} · ${({ left: "左", center: "中", right: "右" })[cur.align]}`);
          box.remove();
        }
      });
      setTimeout(() => {
        const off = (ev) => {
          if (!box.contains(ev.target)) {
            box.remove();
            document.removeEventListener("mousedown", off, true);
          }
        };
        document.addEventListener("mousedown", off, true);
      }, 0);
    }

    /** HTML 嵌入兜底：保留 viewBox；勿写 height="auto"（非法长度，易高度塌成 0） */
    function mermaidSvgForHtmlEmbed(svg) {
      const clone = svg.cloneNode(true);
      if (!clone.getAttribute("xmlns")) clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      const { w: rw, h: rh } = F.measureSvg(svg);
      clone.setAttribute("viewBox", `0 0 ${rw} ${rh}`);
      clone.removeAttribute("style");
      clone.removeAttribute("height"); // 高度交给 CSS / viewBox，避免 auto 塌陷
      clone.setAttribute("width", "100%");
      clone.setAttribute("preserveAspectRatio", "xMidYMid meet");
      clone.style.cssText =
        `width:100%;max-width:100%;height:auto;display:block;aspect-ratio:${rw}/${rh};background:#fff`;
      return new XMLSerializer().serializeToString(clone);
    }

    async function rasterizeSvgMarkup(svgMarkup, mime, scale = 2) {
      // data URL 比 blob URL 在部分环境下二次解码 SVG 更稳
      const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("SVG 无法栅格化"));
        img.src = url;
      });
      return rasterizeImgElement(img, mime, scale);
    }

    /**
     * Mermaid 常用 foreignObject，drawImage(SVG→img) 会污染 canvas；
     * 离屏挂 DOM 后走 html2canvas（站内已有 vendor）。
     * @param {HTMLElement} el
     * @param {string} mime
     * @param {number} [scale=2]
     * @param {string} [timeoutLabel]
     * @param {{ backgroundColor?: string|null, foreignObjectRendering?: boolean }} [opts]
     */
    async function runHtml2Canvas(el, mime, scale, timeoutLabel, opts = {}) {
      await ensureVendor("html2canvas");
      if (typeof window.html2canvas !== "function") throw new Error("截图库加载失败");
      if (!el) throw new Error("无可截取内容");
      // dialog 带 data-html2canvas-ignore：不摘掉则克隆时整棵（含截图节点）被跳过
      const restoreIgnore = suspendCaptureIgnore(el);
      try {
        const canvas = await withExportTimeout(
          window.html2canvas(el, {
            backgroundColor: opts.backgroundColor || "#ffffff",
            scale,
            logging: false,
            useCORS: true,
            foreignObjectRendering: Boolean(opts.foreignObjectRendering),
            // 只渲染目标子树，避免拍到整个 lightbox 壳
            ignoreElements: (node) => {
              if (!node || node === el) return false;
              if (el.contains(node)) return false;
              // 样式表必须留下，否则克隆页里折行、公式排版全丢
              if (/^(HEAD|STYLE|LINK)$/i.test(node.tagName)) return false;
              // 仍需保留通往 el 的祖先链，否则克隆不到目标
              if (typeof node.contains === "function" && node.contains(el)) return false;
              return true;
            },
          }),
          20000,
          timeoutLabel || "截图超时，请重试"
        );
        // 离屏 FO 常交出全透明画布却不抛错；当失败以便换非 FO / 回退路径
        if (!canvas || canvas.width < 2 || canvas.height < 2 || MP.canvasLooksEmpty(canvas)) {
          throw new Error("截图像素为空");
        }
        const quality = mime === "image/png" ? undefined : 0.92;
        return await canvasToBlobOrThrow(canvas, mime, quality);
      } finally {
        restoreIgnore();
      }
    }

    /**
     * 把预览计算样式打进克隆，避免 html2canvas 丢主题色 / 字号 / FO 文字色。
     * 边框必须用 longhand：getComputedStyle 的 border 简写常为空；
     * 背景只用 background-color（已解析 var()/color-mix），勿写 background 简写。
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

    /** 截图底色：取元素自身底色，半透明时叠到主题底上，保证不透明 */
    function resolveCaptureBg(fromEl, mime) {
      const raw = getComputedStyle(fromEl).backgroundColor || "";
      return MP.captureBackgroundColor(MP.normalizeCssColorForCapture(raw), mime, F.pageBg());
    }

    /**
     * 表格 / 代码（网页内容）按放大层所见截图：克隆后内联计算样式，背景用 dialog 的不透明主题底。
     * 图表与图片走原格式下载，不经过这里。
     * @param {HTMLElement} el
     * @param {string} mime
     * @param {{ scale?: number, padding?: number, label?: string }} [opts]
     */
    async function captureLightboxVisual(el, mime, opts = {}) {
      if (!el) throw new Error("无可截取内容");
      const label = opts.label || "截图超时，请重试";
      const bg = resolveCaptureBg(el.closest("dialog") || el, mime);
      const cs = getComputedStyle(el);
      const holder = document.createElement("div");
      holder.style.cssText =
        `position:fixed;left:-100000px;top:0;pointer-events:none;margin:0;padding:${opts.padding ?? 16}px;` +
        `background:${bg};color:${cs.color};font-family:${cs.fontFamily};font-size:${cs.fontSize};line-height:${cs.lineHeight};` +
        "display:inline-block;";
      const clone = el.cloneNode(true);
      clone.removeAttribute("hidden");
      clone.style.cssText =
        "position:static;transform:none;left:auto;top:auto;right:auto;bottom:auto;margin:0;max-width:none;max-height:none;display:block;";
      inlineComputedStylesForCapture(el, clone);
      holder.appendChild(clone);
      nonInertMountHost().appendChild(holder);
      try {
        // 必须非 FO：foreignObject 路径会丢边框背景却不报错
        return await runHtml2Canvas(holder, mime, opts.scale || 2, label, { backgroundColor: bg, foreignObjectRendering: false });
      } finally {
        holder.remove();
      }
    }

    /** 文档导出（Word / PDF / HTML / 长图）用：图表固定白底 */
    async function rasterizeSvgMarkupHtml2Canvas(svgMarkup, mime, scale = 2) {
      const bg = "#ffffff";
      const holder = document.createElement("div");
      holder.style.cssText =
        `position:fixed;left:-100000px;top:0;pointer-events:none;padding:16px;background:${bg};`;
      // XML 声明会干扰 HTML 解析；离屏挂载只留 SVG 元素
      const html =
        typeof MP.stripXmlDeclaration === "function"
          ? MP.stripXmlDeclaration(svgMarkup)
          : String(svgMarkup || "").replace(/^\s*<\?xml[^?]*\?>\s*/i, "");
      holder.innerHTML = html;
      // lightbox 打开时 body inert：挂 body 会让 html2canvas 永久挂起
      const host = nonInertMountHost();
      host.appendChild(holder);
      try {
        try {
          return await runHtml2Canvas(holder, mime, scale, "图表截图超时，请重试或改下 SVG", {
            backgroundColor: bg,
            foreignObjectRendering: true,
          });
        } catch (_) {
          return await runHtml2Canvas(holder, mime, scale, "图表截图超时，请重试或改下 SVG", {
            backgroundColor: bg,
            foreignObjectRendering: false,
          });
        }
      } finally {
        holder.remove();
      }
    }

    async function rasterizeImgElement(img, mime, scale = 2) {
      const nw = Math.max(1, img.naturalWidth || 1);
      const nh = Math.max(1, img.naturalHeight || 1);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(nw * scale);
      canvas.height = Math.round(nh * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("无法创建画布");
      if (mime === "image/jpeg") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      // foreignObject SVG→img 再 drawImage 常抛 SecurityError
      try {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      } catch (err) {
        throw new Error(`画布绘制失败：${err.message || err}`);
      }
      const quality = mime === "image/png" ? undefined : 0.92;
      return await canvasToBlobOrThrow(canvas, mime, quality);
    }

    /**
     * 双击预览图片 / 图表角标「放大」→ 全屏预览。
     * 图表用活 SVG（可划词；空白处拖；滚轮缩放）；普通图片仍用 <img>。
     * 下载格式跟预览走：图表下 SVG、图片下原文件，点「下载」直接落文件；表格 / 代码才有格式菜单。
     * lightbox 挂 body + html2canvas-ignore，不影响导出 PNG / 复制预览。
     */
    function bindPreviewImgLightbox() {
      if (!els.preview || els.preview.dataset.mdmLightboxBound === "1") return;
      els.preview.dataset.mdmLightboxBound = "1";

      let dlg = document.getElementById("mdm-lightbox");
      if (!dlg) {
        dlg = document.createElement("dialog");
        dlg.id = "mdm-lightbox";
        dlg.className = "mdm-lightbox";
        dlg.setAttribute("data-html2canvas-ignore", "true");
        dlg.setAttribute("aria-label", "图片放大预览");
        dlg.innerHTML =
          `<div class="mdm-lightbox-inner" data-html2canvas-ignore="true">` +
          `<div class="mdm-lightbox-head">` +
          `<p class="hint tight mdm-lightbox-cap" id="mdm-lightbox-cap"></p>` +
          `<button type="button" class="ghost-btn" id="mdm-lightbox-close" aria-label="关闭预览">关闭</button>` +
          `</div>` +
          `<div class="mdm-lightbox-stage" id="mdm-lightbox-stage">` +
          `<img id="mdm-lightbox-img" class="mdm-lightbox-img" alt="" draggable="false" />` +
          `<div id="mdm-lightbox-svghost" class="mdm-lightbox-svghost" hidden></div>` +
          `<pre id="mdm-lightbox-codehost" class="mdm-lightbox-codehost" hidden><code></code></pre>` +
          `<div id="mdm-lightbox-tablehost" class="mdm-lightbox-tablehost" hidden></div>` +
          `</div>` +
          `<div class="mdm-lightbox-toolbar">` +
          `<button type="button" class="ghost-btn" id="mdm-lightbox-zoom-out" aria-label="缩小">－</button>` +
          `<span class="mono" id="mdm-lightbox-zoom-pct">100%</span>` +
          `<button type="button" class="ghost-btn" id="mdm-lightbox-zoom-in" aria-label="放大">＋</button>` +
          `<button type="button" class="ghost-btn" id="mdm-lightbox-zoom-reset">还原</button>` +
          `<details class="mdm-lightbox-dl" id="mdm-lightbox-dl">` +
          `<summary class="ghost-btn" id="mdm-lightbox-dl-sum">下载</summary>` +
          `<div class="mdm-lightbox-dl-menu" role="menu">` +
          `<button type="button" data-fmt="png">PNG 图片</button>` +
          `<button type="button" data-fmt="jpeg">JPEG 图片</button>` +
          `<button type="button" data-fmt="webp">WebP 图片</button>` +
          `<button type="button" data-fmt="code" id="mdm-lightbox-dl-code" hidden>源码文件</button>` +
          `<button type="button" data-fmt="csv" id="mdm-lightbox-dl-csv" hidden>CSV</button>` +
          `<button type="button" data-fmt="table-html" id="mdm-lightbox-dl-table-html" hidden>HTML</button>` +
          `</div></details>` +
          `</div><p class="mdm-lightbox-toast" id="mdm-lightbox-toast" role="status" hidden></p></div>`;
        document.body.appendChild(dlg);
      }

      const stage = dlg.querySelector("#mdm-lightbox-stage");
      const imgEl = dlg.querySelector("#mdm-lightbox-img");
      const svgHost = dlg.querySelector("#mdm-lightbox-svghost");
      const codeHost = dlg.querySelector("#mdm-lightbox-codehost");
      const tableHost = dlg.querySelector("#mdm-lightbox-tablehost");
      const cap = dlg.querySelector("#mdm-lightbox-cap");
      const pctEl = dlg.querySelector("#mdm-lightbox-zoom-pct");
      const closeBtn = dlg.querySelector("#mdm-lightbox-close");
      const zoomInBtn = dlg.querySelector("#mdm-lightbox-zoom-in");
      const zoomOutBtn = dlg.querySelector("#mdm-lightbox-zoom-out");
      const zoomResetBtn = dlg.querySelector("#mdm-lightbox-zoom-reset");
      const dlWrap = dlg.querySelector("#mdm-lightbox-dl");
      const dlSum = dlg.querySelector("#mdm-lightbox-dl-sum");
      const dlCodeBtn = dlg.querySelector("#mdm-lightbox-dl-code");
      const dlCsvBtn = dlg.querySelector("#mdm-lightbox-dl-csv");
      const dlTableHtmlBtn = dlg.querySelector("#mdm-lightbox-dl-table-html");
      const tipEl = dlg.querySelector("#mdm-lightbox-toast");
      const pageToast = toast;
      let tipTimer = 0;
      /** 弹层在浏览器顶层，页面 toast 会被盖住（失败了也看不到）：弹层开着时提示画在弹层里 */
      const say = (msg) => {
        if (!dlg.open) return pageToast(msg);
        window.clearTimeout(tipTimer);
        tipEl.textContent = msg;
        tipEl.hidden = false;
        tipTimer = window.setTimeout(() => {
          tipEl.hidden = true;
        }, 3200);
      };

      const view = { scale: 1, min: 0.2, x: 0, y: 0, dragging: false, lastX: 0, lastY: 0 };
      /** 放大中的图表容器；换主题时按它重取 */
      let figureEl = null;
      let exportSvgMarkup = null;
      let exportSvgName = "mermaid-chart.svg";
      let exportCodeText = "";
      let exportCodeExt = "txt";
      let exportTableEl = null;
      /** @type {{ src: string, path: string, name: string, vector?: boolean } | null} */
      let exportImg = null;
      /** @type {"img"|"svg"|"code"|"table"} */
      let previewMode = "img";
      let lightboxExporting = false;
      let mermaidOpenToken = 0;
      const SVG_PREVIEW_CAP = "图表预览 · 滚轮缩放 · 空白处拖动 · 可划词复制 · 可下载";
      const CODE_PREVIEW_CAP = "代码预览 · 滚轮缩放 · 拖动平移 · 可划词 · 可下载源码/图片";
      const TABLE_PREVIEW_CAP = "表格预览 · 滚轮缩放 · Shift+拖平移 · 可划词 · 可下载 CSV/HTML/图片";

      function activeLayer() {
        if (previewMode === "svg") return svgHost;
        if (previewMode === "code") return codeHost;
        if (previewMode === "table") return tableHost;
        return imgEl;
      }

      function isSvgTextTarget(el) {
        let n = el;
        while (n && n !== stage) {
          if (n.nodeType === 1) {
            const tag = n.tagName || "";
            const insideFo = Boolean(
              typeof n.closest === "function" && n.closest("foreignObject, foreignobject")
            );
            if (typeof MP.isMermaidSvgTextHit === "function") {
              if (MP.isMermaidSvgTextHit(tag, insideFo)) return true;
            } else {
              const t = String(tag).toLowerCase();
              if (t === "text" || t === "tspan" || t === "textpath" || t === "foreignobject" || insideFo) {
                return true;
              }
            }
          }
          n = n.parentNode;
        }
        return false;
      }

      function syncStageCursor(overText) {
        stage.classList.toggle("is-svg-mode", previewMode === "svg");
        stage.classList.toggle("is-dragging", Boolean(view.dragging));
        stage.classList.toggle("is-over-text", previewMode === "svg" && Boolean(overText));
      }

      function syncTransform() {
        const el = activeLayer();
        if (previewMode === "code") {
          // 左上角原点：铺满阅读面，缩放不漂成浮层卡片
          el.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
        } else {
          el.style.transform = `translate(calc(-50% + ${view.x}px), calc(-50% + ${view.y}px)) scale(${view.scale})`;
        }
        if (pctEl) pctEl.textContent = `${Math.round(view.scale * 100)}%`;
      }

      /** 整张可见为准：大图缩到舞台内，小图表 / 小表格放大到看得清；位图不硬拉大 */
      function fitImage() {
        view.x = 0;
        view.y = 0;
        if (previewMode === "code") {
          // 默认 100%：舞台可滚动；缩放留给按钮/滚轮
          view.scale = 1;
          stage.scrollTop = 0;
          stage.scrollLeft = 0;
        } else {
          const el = activeLayer();
          const max = previewMode === "table" ? 1.6 : previewMode === "svg" || exportImg?.vector ? 2.5 : 1;
          view.scale = F.fitScale(stage.clientWidth, stage.clientHeight, el.offsetWidth, el.offsetHeight, max);
        }
        view.min = Math.min(0.2, view.scale);
        syncTransform();
      }

      function clampScale(next) {
        return Math.min(8, Math.max(view.min, next));
      }

      function zoomAt(clientX, clientY, nextScale) {
        const rect = stage.getBoundingClientRect();
        const ratio = nextScale / view.scale;
        if (previewMode === "code") {
          // 左上原点：坐标相对舞台左上角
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
        syncTransform();
      }

      /** 图表、图片只有一种格式：按钮写明格式，点了直接下 */
      const isDirect = () => previewMode === "svg" || previewMode === "img";

      function syncDownloadUi(ext) {
        dlSum.textContent = isDirect() ? `下载 ${(ext || (previewMode === "svg" ? "svg" : "原图")).toUpperCase()}` : "下载";
        dlCodeBtn.hidden = previewMode !== "code";
        dlCsvBtn.hidden = previewMode !== "table";
        dlTableHtmlBtn.hidden = previewMode !== "table";
        dlWrap.open = false;
      }

      /** 代码/表格宿主 → 位图（对齐 lightbox 所见主题/字号/背景，勿强制白底黑字） */
      async function rasterizeLightboxDom(el, mime, scale = 2) {
        return captureLightboxVisual(el, mime, { scale, padding: 16, label: "截图超时，请重试" });
      }

      function showModal() {
        try {
          if (typeof dlg.showModal === "function") dlg.showModal();
          else dlg.setAttribute("open", "");
        } catch (_) {
          dlg.setAttribute("open", "");
        }
      }

      /** 幂等清理：Esc/关闭按钮/backdrop 与原生 close 都走到这里，避免模式残留 */
      function resetLightboxContent() {
        mermaidOpenToken += 1; // 取消进行中的「打开图表」灌入
        lightboxExporting = false;
        tipEl.hidden = true;
        setLightboxExportUi(false);
        imgEl.removeAttribute("src");
        imgEl.alt = "";
        imgEl.hidden = false;
        svgHost.innerHTML = "";
        svgHost.hidden = true;
        codeHost.hidden = true;
        const codeEl = codeHost.querySelector("code");
        if (codeEl) codeEl.textContent = "";
        tableHost.hidden = true;
        tableHost.innerHTML = "";
        if (cap) cap.textContent = "";
        figureEl = null;
        exportSvgMarkup = null;
        exportCodeText = "";
        exportCodeExt = "txt";
        exportTableEl = null;
        exportImg = null;
        previewMode = "img";
        stage.classList.remove("is-code-mode", "is-table-mode");
        syncDownloadUi();
        view.scale = 1;
        view.x = 0;
        view.y = 0;
        view.dragging = false;
        syncStageCursor(false);
        syncTransform();
      }

      function closePreview() {
        try {
          if (dlg.open) dlg.close();
          else dlg.removeAttribute("open");
        } catch (_) {
          dlg.removeAttribute("open");
        }
        resetLightboxContent();
      }

      /** 各模式打开前的公共清场 */
      function beginPreview(mode) {
        document.querySelectorAll(".mdm-imgtools").forEach((n) => n.remove());
        if (!dlg.open) resetLightboxContent();
        previewMode = mode;
        stage.classList.toggle("is-code-mode", mode === "code");
        stage.classList.toggle("is-table-mode", mode === "table");
        imgEl.hidden = mode !== "img";
        svgHost.hidden = mode !== "svg";
        codeHost.hidden = mode !== "code";
        tableHost.hidden = mode !== "table";
        view.dragging = false;
        syncStageCursor(false);
        syncDownloadUi();
      }

      /** @param {{ src: string, path?: string, name?: string, alt?: string }} info */
      function openPreview(info) {
        beginPreview("img");
        exportImg = info;
        imgEl.onload = () => {
          imgEl.style.background = F.plateForImage(imgEl);
          fitImage();
        };
        imgEl.onerror = () => {
          closePreview();
          say("图片无法放大预览");
        };
        imgEl.src = info.src;
        imgEl.alt = info.alt || "";
        if (cap) cap.textContent = info.alt || "图片预览 · 滚轮缩放 · 拖拽平移 · 下载为原文件";
        showModal();
        // 按钮上写明会下到什么格式
        readImageFile(info)
          .then(async (blob) => {
            const ext = await F.imageExtOfBlob(blob);
            if (exportImg !== info) return;
            info.vector = ext === "svg";
            syncDownloadUi(ext);
            if (info.vector && imgEl.naturalWidth) fitImage();
          })
          .catch(() => {});
      }

      /** 先弹出壳，避免大图同步序列化卡住点击 */
      function openSvgPreviewShell() {
        beginPreview("svg");
        if (cap) cap.textContent = "正在打开图表…";
        showModal();
      }

      /** 放大与下载用同一份标记：自带不透明主题底，下到的就是看到的 */
      function fillSvgPreview(figure) {
        figureEl = figure;
        exportSvgMarkup = F.svgForExport(figure.querySelector("svg"));
        exportSvgName = figureFileName(figure);
        svgHost.innerHTML = MP.stripXmlDeclaration(exportSvgMarkup);
      }

      /** 弹层开着时换了主题：图表按新主题重取，图片重配底色 */
      refreshLightbox = () => {
        if (!dlg.open) return;
        if (previewMode === "svg" && figureEl?.isConnected) fillSvgPreview(figureEl);
        else if (previewMode === "img" && imgEl.naturalWidth) imgEl.style.background = F.plateForImage(imgEl);
      };

      function openCodeLightbox(pre) {
        const text = codeBlockPlainText(pre);
        if (!text.trim()) {
          toast("代码为空");
          return;
        }
        beginPreview("code");
        exportCodeText = text;
        exportCodeExt = F.codeExt(pre.querySelector("code")?.className);
        const codeEl = codeHost.querySelector("code") || codeHost;
        // 保留预览高亮：克隆源 code 的 HTML；无则纯文本；确保带 hljs 以吃主题色
        const srcCode = pre.querySelector("code");
        if (srcCode && srcCode.innerHTML && srcCode.innerHTML !== srcCode.textContent) {
          codeEl.innerHTML = srcCode.innerHTML;
          const cls = String(srcCode.className || "");
          codeEl.className = /\bhljs\b/.test(cls) ? cls : `hljs ${cls}`.trim();
        } else {
          codeEl.textContent = text;
          const cls = String(srcCode?.className || "");
          codeEl.className = /\bhljs\b/.test(cls) ? cls : `hljs ${cls}`.trim();
        }
        if (cap) cap.textContent = CODE_PREVIEW_CAP;
        showModal();
        window.requestAnimationFrame(() => fitImage());
      }

      function openTableLightbox(table) {
        if (!table) {
          toast("表格为空");
          return;
        }
        beginPreview("table");
        exportTableEl = table;
        tableHost.innerHTML = "";
        tableHost.appendChild(F.plainTable(table));
        if (cap) cap.textContent = TABLE_PREVIEW_CAP;
        showModal();
        window.requestAnimationFrame(() => fitImage());
      }

      window.__mdmOpenCodeLightbox = openCodeLightbox;
      window.__mdmOpenTableLightbox = openTableLightbox;

      function openMermaidLightbox(div) {
        const svg = div?.querySelector?.("svg");
        if (!svg) {
          toast("图表尚未渲染");
          return;
        }
        openSvgPreviewShell();
        const token = ++mermaidOpenToken; // 要在清场之后取号，清场会作废旧号
        const finish = () => {
          if (token !== mermaidOpenToken || !dlg.open) return;
          try {
            fillSvgPreview(div);
            if (cap) cap.textContent = SVG_PREVIEW_CAP;
            fitImage();
          } catch (err) {
            toast(`无法打开图表：${err.message || err}`);
            closePreview();
          }
        };
        // 双 rAF：先让弹层上屏，再做序列化/灌入，点击体感不「假死」
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(finish);
        });
      }

      function setLightboxExportUi(busy) {
        dlSum.setAttribute("aria-busy", busy ? "true" : "false");
        dlWrap.querySelectorAll("button").forEach((b) => {
          b.disabled = Boolean(busy);
        });
        if (busy) dlSum.textContent = "导出中…";
        else if (dlSum.textContent === "导出中…") dlSum.textContent = "下载";
      }

      async function exportLightbox(fmt) {
        if (lightboxExporting) {
          say("正在导出，请稍候…");
          return;
        }
        // 关闭弹层会清空这些；异步导出前先快照，避免下到一半被 reset
        const mode = previewMode;
        const image = exportImg;
        const code = { text: exportCodeText, ext: exportCodeExt || "txt" };
        const srcTable = exportTableEl;
        try {
          if (mode === "svg") {
            if (!exportSvgMarkup) return say("图表还没画好，稍等一下");
            downloadBlob(new Blob([exportSvgMarkup], { type: "image/svg+xml;charset=utf-8" }), exportSvgName);
            say(`已下载 ${exportSvgName}`);
          } else if (mode === "img") {
            lightboxExporting = true;
            say(`已下载 ${await saveImageFile(image)}`);
          } else if (fmt === "code") {
            const name = `code.${code.ext}`;
            downloadBlob(new Blob([code.text], { type: "text/plain;charset=utf-8" }), name);
            say(`已下载 ${name}`);
          } else if (fmt === "csv") {
            downloadBlob(new Blob(["\ufeff" + F.tableCsv(srcTable)], { type: "text/csv;charset=utf-8" }), "table.csv");
            say("已下载 table.csv");
          } else if (fmt === "table-html") {
            downloadBlob(new Blob([await F.tableHtml(srcTable, KATEX_BASE)], { type: "text/html;charset=utf-8" }), "table.html");
            say("已下载 table.html");
          } else {
            // 表格 / 代码是网页内容，没有「原格式」，才截成图片（scale:2 可能要几秒，先给反馈）
            const name = `${mode}.${fmt === "jpeg" ? "jpg" : fmt}`;
            lightboxExporting = true;
            setLightboxExportUi(true);
            say("正在导出高清图，大图可能需要几秒…");
            const blob = await rasterizeLightboxDom(mode === "code" ? codeHost : tableHost, `image/${fmt}`);
            downloadBlob(blob, name);
            say(`已下载 ${name}`);
          }
          dlWrap.open = false;
        } catch (err) {
          say(`下载失败：${err.message || err}`);
        } finally {
          lightboxExporting = false;
          setLightboxExportUi(false);
        }
      }

      els.preview.addEventListener("click", (e) => {
        const zoomBtn = e.target.closest?.(".mdm-mermaid-zoom");
        if (zoomBtn && els.preview.contains(zoomBtn)) {
          e.preventDefault();
          e.stopPropagation();
          const div = zoomBtn.closest(".mdm-mermaid");
          if (div) openMermaidLightbox(div);
          return;
        }
        const dlBtn = e.target.closest?.(".mdm-mermaid-dl");
        if (dlBtn && els.preview.contains(dlBtn)) {
          e.preventDefault();
          e.stopPropagation();
          const div = dlBtn.closest(".mdm-mermaid");
          const svg = div?.querySelector?.("svg");
          if (!svg) {
            toast("图表尚未渲染");
            return;
          }
          try {
            const name = figureFileName(div);
            downloadBlob(new Blob([F.svgForExport(svg)], { type: "image/svg+xml;charset=utf-8" }), name);
            toast(`已下载 ${name}`);
          } catch (err) {
            toast(`下载失败：${err.message || err}`);
          }
        }
      });

      els.preview.addEventListener("dblclick", (e) => {
        const img = e.target.closest?.("img");
        if (!img || !els.preview.contains(img)) return;
        if (img.classList.contains("mdm-img-missing")) return;
        if (img.closest?.(".mdm-mermaid")) return;
        e.preventDefault();
        e.stopPropagation();
        openImageLightbox(img);
      });
      openImageLightbox = (img) => {
        const info = previewImageInfo(img);
        if (info) openPreview(info);
        else toast("图片无法放大预览");
      };

      closeBtn?.addEventListener("click", (e) => {
        e.preventDefault();
        closePreview();
      });
      dlg.addEventListener("click", (e) => {
        if (e.target === dlg) closePreview();
      });
      dlg.addEventListener("cancel", (e) => {
        e.preventDefault();
        closePreview();
      });
      // 仅 dlg.close()（未走 closePreview）时也复位，避免图表→图片模式串台。
      // 这个事件是异步的：期间若已打开下一张，不能把新内容清掉
      dlg.addEventListener("close", () => {
        if (!dlg.open) resetLightboxContent();
      });

      zoomInBtn?.addEventListener("click", () => {
        const rect = stage.getBoundingClientRect();
        zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, clampScale(view.scale * 1.2));
      });
      zoomOutBtn?.addEventListener("click", () => {
        const rect = stage.getBoundingClientRect();
        zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, clampScale(view.scale / 1.2));
      });
      zoomResetBtn?.addEventListener("click", fitImage);

      dlSum?.addEventListener("click", (e) => {
        if (!isDirect()) return;
        e.preventDefault();
        void exportLightbox("");
      });
      dlWrap?.querySelector(".mdm-lightbox-dl-menu")?.addEventListener("click", (e) => {
        const b = e.target.closest?.("button[data-fmt]");
        if (!b) return;
        e.preventDefault();
        void exportLightbox(b.getAttribute("data-fmt") || "png");
      });

      stage.addEventListener(
        "wheel",
        (e) => {
          if (!dlg.open) return;
          e.preventDefault();
          const factor = Math.exp(-e.deltaY * 0.0015);
          zoomAt(e.clientX, e.clientY, clampScale(view.scale * factor));
        },
        { passive: false }
      );

      stage.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        // 活 SVG / 代码：点在文字上不拖，留给划词 / 双击选词
        if (previewMode === "svg" && isSvgTextTarget(e.target)) {
          view.dragging = false;
          syncStageCursor(true);
          return;
        }
        if (
          (previewMode === "code" && e.target.closest?.("code, pre")) ||
          (previewMode === "table" && e.target.closest?.("table, th, td"))
        ) {
          // 允许划词；Shift+拖 平移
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
        // 空白/图形上拖动时避免误选中文字
        if (previewMode === "svg") e.preventDefault();
      });
      stage.addEventListener("pointermove", (e) => {
        if (view.dragging) {
          view.x += e.clientX - view.lastX;
          view.y += e.clientY - view.lastY;
          view.lastX = e.clientX;
          view.lastY = e.clientY;
          syncTransform();
          return;
        }
        if (previewMode === "svg" && dlg.open) {
          syncStageCursor(isSvgTextTarget(e.target));
        }
      });
      const endDrag = () => {
        view.dragging = false;
        syncStageCursor(false);
      };
      stage.addEventListener("pointerup", endDrag);
      stage.addEventListener("pointercancel", endDrag);
      stage.addEventListener("dblclick", (e) => {
        // 活 SVG / 代码上双击文字 = 选词，不缩放
        if (previewMode === "svg" && isSvgTextTarget(e.target)) return;
        if (previewMode === "code" || previewMode === "table") return;
        e.preventDefault();
        if (view.x || view.y || view.scale > 1.05) fitImage();
        else zoomAt(e.clientX, e.clientY, clampScale(Math.max(view.scale * 1.8, 1.5)));
      });
    }

    let openImageLightbox = () => {};
    let refreshLightbox = () => {};
    const figureFileName = (div) => (div.classList.contains("mdm-svg-figure") ? "image.svg" : F.chartFileName(div.dataset.chart));

    /** 预览图 → 来源与文件名；缺失或空地址返回 null */
    function previewImageInfo(img) {
      const src = img?.currentSrc || img?.src || "";
      if (!src || src === window.location.href || img.classList.contains("mdm-img-missing")) return null;
      const path = img.getAttribute("data-mdm-asset") || "";
      const alt = img.getAttribute("alt") || "";
      const url = /^https?:/i.test(src) ? new URL(src).pathname : "";
      return { src, path, alt, name: MP.baseOfPath(MP.decodeRef(path || url)) || alt || "image" };
    }

    /** 图片原文件字节：库内资源直接读文件，其余按地址取 */
    async function readImageFile({ src, path }) {
      if (path) {
        try {
          return await readAssetBlob(path);
        } catch (_) {
          /* 刚被移走：退回页面里那份 */
        }
      }
      return F.fetchImageBlob(src);
    }

    /** 原格式落盘：原字节 + 按文件头认出的真实扩展名；外站不许读取时改为新标签打开 */
    async function saveImageFile(info) {
      try {
        const blob = await readImageFile(info);
        const name = F.imageFileName(info.name, await F.imageExtOfBlob(blob));
        downloadBlob(blob, name);
        return name;
      } catch (err) {
        if (err?.code !== "CORS") throw err;
        window.open(info.src, "_blank", "noopener");
        throw new Error("外站图片不允许网页直接保存，已在新标签打开，请右键另存");
      }
    }

    async function downloadPreviewImage(img) {
      const info = previewImageInfo(img);
      if (!info) return toast("图片无法下载");
      try {
        toast(`已下载 ${await saveImageFile(info)}`);
      } catch (err) {
        toast(`下载失败：${err.message || err}`);
      }
    }

    bindPreviewImgLightbox();

    /** 复制预览到剪贴板：HTML（带格式，媒体内联为 data URL）+ 纯文本（Markdown 源码） */
    async function copyPreviewToClipboard() {
      if (!els.preview) return;
      ensurePreviewRendered();
      try {
        const inv = new Map();
        for (const [rel, url] of assetUrlCache) inv.set(url, rel);
        const clone = els.preview.cloneNode(true);
        clone.querySelectorAll("a[data-mdm-open]").forEach((a) => a.removeAttribute("href"));
        // 「放大 / 下载 / 复制」按钮不是正文，别一起粘出去
        clone.querySelectorAll("[data-html2canvas-ignore], .mdm-chart-note, .mdm-mermaid-err-tip").forEach((n) => n.remove());
        let mediaN = 0;
        for (const el of clone.querySelectorAll("img[src],video[src],audio[src],source[src]")) {
          const src = el.getAttribute("src") || "";
          if (!src.startsWith("blob:")) continue;
          const rel = inv.get(src);
          if (!rel) continue;
          try {
            const blob = await readAssetBlob(rel);
            if (blob.size > 6 * 1024 * 1024) continue; // 单张过大就跳过，避免剪贴板超限
            el.setAttribute("src", await blobToDataUrl(blob));
            mediaN += 1;
          } catch (_) {}
        }
        const html = clone.innerHTML;
        const text = getEditorText();
        const ok = await writeRichClipboard(html, text);
        if (ok) toast(mediaN ? `已复制（含 ${mediaN} 个图片/媒体）` : "已复制到剪贴板");
        else setErr("复制失败：当前浏览器不支持写入剪贴板");
      } catch (err) {
        setErr(`复制失败：${err.message || err}`);
      }
    }

    async function writeRichClipboard(html, text) {
      try {
        if (navigator.clipboard?.write && typeof window.ClipboardItem === "function") {
          await navigator.clipboard.write([
            new window.ClipboardItem({
              "text/html": new Blob([html], { type: "text/html" }),
              "text/plain": new Blob([text], { type: "text/plain" }),
            }),
          ]);
          return true;
        }
      } catch (_) {}
      // 兜底：临时 contenteditable + execCommand
      try {
        const box = document.createElement("div");
        box.contentEditable = "true";
        box.style.position = "fixed";
        box.style.left = "-9999px";
        box.style.top = "0";
        box.innerHTML = html;
        document.body.appendChild(box);
        const range = document.createRange();
        range.selectNodeContents(box);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        const ok = document.execCommand("copy");
        sel.removeAllRanges();
        box.remove();
        return ok;
      } catch (_) {
        return false;
      }
    }

    if (panelEl) {
      const setHover = (on) => panelEl.classList.toggle("is-mdm-drop", on);
      panelEl.addEventListener("dragover", (e) => {
        const types = e.dataTransfer?.types ? [...e.dataTransfer.types] : [];
        if (!types.includes("Files")) return;
        e.preventDefault();
        setHover(true);
      });
      panelEl.addEventListener("dragleave", (e) => {
        // 只在真正离开面板时收起：在面板内子元素之间移动不收起
        if (e.relatedTarget && panelEl.contains(e.relatedTarget)) return;
        setHover(false);
      });
      // 兜底：拖拽结束 / 取消 / 拖出窗口 / 子元素拦截了 drop，也一定收起遮罩
      const hideDrop = () => setHover(false);
      window.addEventListener("dragend", hideDrop, true);
      window.addEventListener("drop", hideDrop, true);
      document.addEventListener("dragleave", (e) => {
        if (!e.relatedTarget) setHover(false);
      });
      window.addEventListener("blur", hideDrop);
      panelEl.addEventListener("drop", (e) => {
        if (!e.dataTransfer) return;
        e.preventDefault();
        setHover(false);
        if (!state.index) {
          setErr("请先点「选择文件夹」再拖入文档");
          return;
        }
        void (async () => {
          try {
            const files = await collectDroppedFiles(e.dataTransfer);
            const hasDoc = files.some(isImportableDoc);
            if (hasDoc) await importFiles(files);
            else await insertAssetFiles(files);
          } catch (err) {
            setErr(`拖入失败：${err.message || err}`);
          }
        })();
      });
    }

    // 启动恢复：上次用哪种存储就回到哪种（切到本地存储后刷新，不能又跳回旧文件夹）
    (async () => {
      let prefer = "";
      try {
        prefer = localStorage.getItem(MODE_KEY) || "";
      } catch (_) {}
      try {
        const handle = prefer === "idb" ? null : await idbGet("kv", DIR_KEY);
        if (handle) {
          state.dirHandle = handle;
          state.mode = "dir";
          const perm = await handle.queryPermission?.({ mode: "readwrite" });
          if (perm === "granted") {
            await initAfterStorage(handle.name);
            return;
          }
        } else if (await idbGet("kv", "index")) {
          state.mode = "idb";
          await initAfterStorage(IDB_LABEL);
          return;
        }
      } catch (err) {
        setErr(`打开上次的库失败：${err.message || err}`);
      }
      // 还没连上：先显示上次的列表；点文档或「重新连接」时再要权限
      const cached = readIndexRaw();
      if (cached) {
        state.index = ensureDefaultTagInIndex(cached);
        state.index.items = state.index.items || [];
        els.layout && (els.layout.hidden = false);
        renderSidebar();
      }
      if (state.dirHandle) {
        els.dirLabel && (els.dirLabel.textContent = `存储：${state.dirHandle.name}（浏览器需要重新授权，点文档或左侧按钮即可）`);
        if (els.pickDir) {
          els.pickDir.textContent = "重新连接文件夹";
          els.pickDir.title = `继续使用「${state.dirHandle.name}」；要换文件夹，连接后用「工具 → 更换文件夹」`;
        }
      } else if (cached) {
        els.dirLabel && (els.dirLabel.textContent = "存储：未连接（点「选择文件夹」）");
      }
    })();

    applyViewMode();

    // 错误边界：面板激活时的未处理异常给出可见提示，避免「静默失败」
    window.addEventListener("unhandledrejection", (e) => {
      const p = document.getElementById("mdm");
      if (!p || !p.classList.contains("is-workspace-active")) return;
      const msg = e?.reason?.message || String(e?.reason || "");
      if (msg) toast(`出错了：${msg}`);
    });
  });
})();

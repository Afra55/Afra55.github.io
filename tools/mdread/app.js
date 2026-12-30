(() => {
  "use strict";

  const F = window.DevToolsMdFigure;
  const MP = window.DevToolsMdmPure;
  const $ = (sel) => document.querySelector(sel);
  const fileInput = $("#mr-file");
  const errEl = $("#mr-error");
  const layout = $("#mr-layout");
  const empty = $("#mr-empty");
  const emptyZone = $("#mr-empty-zone");
  const openBtn = $("#mr-open-btn");
  const pasteBtn = $("#mr-paste-btn");
  const titleEl = $("#mr-title");
  const previewEl = $("#mr-preview");
  const outlineBody = $("#mr-outline-body");

  const HANDOFF_KEY = "devtools-mdread-doc";
  const LIVE_KEY = "devtools-mdread-live";
  const READ_THEME_KEY = "devtools-mdread-theme-v1";
  const READ_CUSTOM_KEY = "devtools-mdread-theme-custom-v1";
  /** light | dark | auto（跟随系统） */
  const READ_MODE_KEY = "devtools-mdread-mode-v1";
  /** 浅色 / 深色各自上次选的配色，切明暗时用 */
  const READ_PAIR_KEY = "devtools-mdread-pair-v1";
  /** 首屏内联脚本用的成品变量，避免先闪一下纸张色 */
  const READ_PAINT_KEY = "devtools-mdread-paint-v1";
  const SESSION_IDB = "devtools-mdread";
  const SESSION_IDB_VER = 1;
  const SESSION_KEY = "session-v1";
  let currentName = "";
  let engine = null;
  let hasDoc = false;
  /**
   * watchText 是磁盘上的全文（含 front matter），渲染时才去掉头部。
   * docPath：文档在图片根目录里的路径；root：本地文件由用户选的图片根目录。
   * @type {{ kind: "" | "handle" | "mdm" | "blob", handle: FileSystemFileHandle | null, mdmId: string, mdmMode: string, fileName: string, docPath: string, fileMtime: number, watchText: string, root: { read: (path: string) => Promise<Blob|null>, handle?: FileSystemDirectoryHandle } | null }}
   */
  const source = {
    kind: "",
    handle: null,
    mdmId: "",
    mdmMode: "",
    fileName: "",
    docPath: "",
    fileMtime: 0,
    watchText: "",
    root: null,
  };
  let watchTimer = 0;
  let watchBound = false;
  let toastTimer = 0;
  let applyingLive = false;
  let sessionDbPromise = null;
  let persistTimer = 0;
  /** 自己勾选写盘期间 / 刚写完：跳过外部变更检测，避免读到半截旧文整页重渲把勾选冲掉 */
  let selfWriting = false;
  let ignoreExternalUntil = 0;

  /** 只比正文：文档管理推来的可能不带 front matter */
  function sameMdText(a, b) {
    const body = (t) => MP.normalizeMdText(MP.parseFrontMatter(String(t ?? "")).body).trim();
    return body(a) === body(b);
  }

  async function readTextFile(blob) {
    return MP.decodeTextSmart(new Uint8Array(await blob.arrayBuffer()));
  }

  function markSelfWrite(ms) {
    ignoreExternalUntil = Math.max(ignoreExternalUntil, Date.now() + (Number(ms) || 4000));
  }

  function shouldIgnoreExternal() {
    return selfWriting || Date.now() < ignoreExternalUntil;
  }

  function getScrollY() {
    const el = document.scrollingElement || document.documentElement;
    return el ? el.scrollTop : window.scrollY || 0;
  }

  function setScrollY(y) {
    const top = Math.max(0, Number(y) || 0);
    const el = document.scrollingElement || document.documentElement;
    if (el) el.scrollTop = top;
    try {
      window.scrollTo(0, top);
    } catch (_) {}
  }

  const isFreshLaunch = (() => {
    try {
      return new URLSearchParams(location.search).has("fresh");
    } catch (_) {
      return false;
    }
  })();

  function openSessionIdb() {
    if (sessionDbPromise) return sessionDbPromise;
    sessionDbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(SESSION_IDB, SESSION_IDB_VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("无法打开阅读会话存储"));
    });
    return sessionDbPromise;
  }

  async function sessionIdbGet(key) {
    const db = await openSessionIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("kv", "readonly");
      const req = tx.objectStore("kv").get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function sessionIdbSet(key, value) {
    const db = await openSessionIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite");
      tx.objectStore("kv").put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function sessionIdbDel(key) {
    const db = await openSessionIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite");
      tx.objectStore("kv").delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function schedulePersistSession() {
    window.clearTimeout(persistTimer);
    persistTimer = window.setTimeout(() => {
      void persistSession();
    }, 200);
  }

  async function persistSession() {
    if (!hasDoc || !source.kind) {
      try {
        await sessionIdbDel(SESSION_KEY);
      } catch (_) {}
      return;
    }
    try {
      await sessionIdbSet(SESSION_KEY, {
        v: 1,
        kind: source.kind,
        handle: source.kind === "handle" ? source.handle : null,
        rootHandle: source.root?.handle || pendingRestore?.handle || null,
        folder: Boolean(source.root?.handle && source.root.docs),
        docPath: (!source.root && pendingRestore?.docPath) || source.docPath || "",
        mdmId: source.mdmId || "",
        mdmMode: source.mdmMode || "",
        fileName: source.fileName || currentName || "",
        name: currentName || "",
        fileMtime: source.fileMtime || 0,
        // blob / 无 handle 时保留正文，刷新不丢；有 handle 时刷新会再读盘
        text: source.kind === "handle" ? "" : source.watchText || "",
        t: Date.now(),
      });
    } catch (_) {
      /* 配额 / 隐私模式：忽略 */
    }
  }

  async function clearSession() {
    try {
      await sessionIdbDel(SESSION_KEY);
    } catch (_) {}
  }

  /**
   * 护眼取向：偏低对比、少纯黑纯白、暖/中性纸感；默认纸张。
   * 三档常用 + 更多预置；custom 来自用户色板。面板色由底色推出，冷色主题不会冒出褐色按钮。
   */
  function packTheme(label, scheme, bg0, bg1, ink, muted, accent, link) {
    const isDark = scheme === "dark";
    const [r, g, b] = F.hexToRgb(ink);
    const panel = isDark ? F.mixHex(bg0, ink, 0.07) : F.mixHex(bg0, "#ffffff", 0.55);
    return {
      label,
      scheme,
      vars: {
        "--bg-0": bg0,
        "--bg-1": bg1,
        "--ink": ink,
        "--muted": muted,
        "--line": `rgba(${r}, ${g}, ${b}, ${isDark ? 0.18 : 0.16})`,
        "--accent": accent,
        "--accent-2": accent,
        "--link": link || accent,
        "--link-hover": link || accent,
        "--danger": isDark ? "#F87171" : "#B91C1C",
        "--panel": panel,
        "--panel-strong": panel,
        "--ok": isDark ? "#4ADE80" : "#15803D",
      },
    };
  }

  const READ_THEMES = {
    paper: packTheme("纸张", "light", "#FAF7F2", "#F3EEE6", "#292524", "#78716C", "#B45309", "#9A3412"),
    sepia: packTheme("羊皮纸", "light", "#FBF0D9", "#F3E4C4", "#5F4B32", "#8A7355", "#A16207", "#92400E"),
    soft: packTheme("柔和深色", "dark", "#1C1917", "#292524", "#E7E5E4", "#A8A29E", "#D6A06C", "#F0C48A"),
    ivory: packTheme("象牙", "light", "#F7F4EC", "#EFEBE0", "#2C2A26", "#7A756C", "#A16207", "#9A3412"),
    mist: packTheme("雾灰", "light", "#EEF2F6", "#E4EAF1", "#1F2937", "#64748B", "#0369A1", "#0C4A6E"),
    sage: packTheme("鼠尾草", "light", "#F2F5EF", "#E7EDE3", "#2F3A32", "#6B7A6E", "#4D7C5A", "#3F6B4A"),
    sand: packTheme("细沙", "light", "#F6F0E6", "#EDE4D4", "#3F3428", "#8A7A66", "#B45309", "#9A3412"),
    rose: packTheme("蔷薇纸", "light", "#F8F1F2", "#F0E4E7", "#3F2E32", "#8A6E74", "#BE185D", "#9D174D"),
    sky: packTheme("晴空", "light", "#F0F5FA", "#E4EDF6", "#243447", "#5B6B7C", "#2563EB", "#1D4ED8"),
    matcha: packTheme("抹茶", "light", "#F3F6EE", "#E8EEDF", "#2A3828", "#6A7A64", "#4D7C0F", "#3F6212"),
    slate: packTheme("岩灰", "dark", "#23272E", "#2C323C", "#E6E8EC", "#9AA3B2", "#93C5FD", "#BFDBFE"),
    night: packTheme("静夜", "dark", "#141820", "#1C2430", "#D8DEE9", "#94A3B8", "#7DD3FC", "#BAE6FD"),
    amber: packTheme("琥珀夜", "dark", "#1A1612", "#262019", "#E8DCC8", "#B8A890", "#F0C48A", "#FDE68A"),
    nord: packTheme("北境", "dark", "#2E3440", "#3B4252", "#ECEFF4", "#D8DEE9", "#88C0D0", "#8FBCBB"),
    graphite: packTheme("石墨", "dark", "#1E1E1E", "#2A2A2A", "#D4D4D4", "#A3A3A3", "#A3E635", "#BEF264"),
  };

  const QUICK_THEME_IDS = ["paper", "sepia", "soft"];

  /** scheme 只影响代码高亮与图表配色；"auto" 按背景亮度判断，避免深底配浅色代码 */
  function buildCustomTheme(bg, ink, scheme) {
    const real = scheme === "dark" || scheme === "light" ? scheme : F.schemeOf(bg);
    const accent = real === "dark" ? "#D6A06C" : "#B45309";
    return packTheme("自定义", real, bg, F.mixHex(bg, ink, 0.06), ink, F.mixHex(ink, bg, 0.36), accent, accent);
  }

  function readCustomRaw() {
    try {
      const data = JSON.parse(localStorage.getItem(READ_CUSTOM_KEY) || "null");
      const bg = String(data?.bg || "").trim();
      const ink = String(data?.ink || "").trim();
      if (!/^#[0-9a-fA-F]{6}$/.test(bg) || !/^#[0-9a-fA-F]{6}$/.test(ink)) return null;
      return { bg, ink, scheme: /^(light|dark)$/.test(data?.scheme) ? data.scheme : "auto" };
    } catch (_) {
      return null;
    }
  }

  function loadCustomTheme() {
    const raw = readCustomRaw();
    return raw && buildCustomTheme(raw.bg, raw.ink, raw.scheme);
  }

  function saveCustomTheme(bg, ink, scheme) {
    try {
      localStorage.setItem(READ_CUSTOM_KEY, JSON.stringify({ bg, ink, scheme }));
    } catch (_) {}
  }

  function resolveTheme(id) {
    if (id === "custom") {
      return loadCustomTheme() || READ_THEMES.paper;
    }
    return READ_THEMES[id] || READ_THEMES.paper;
  }

  function getReadThemeId() {
    try {
      const id = String(localStorage.getItem(READ_THEME_KEY) || "").trim();
      if (id === "custom" && loadCustomTheme()) return "custom";
      if (READ_THEMES[id]) return id;
    } catch (_) {}
    return "paper";
  }

  const themeHint = document.getElementById("mr-theme-hint");
  const themeModal = document.getElementById("mr-theme-modal");
  const themeModalGrid = document.getElementById("mr-theme-modal-grid");
  const customBg = document.getElementById("mr-custom-bg");
  const customInk = document.getElementById("mr-custom-ink");
  const customScheme = document.getElementById("mr-custom-scheme");
  const customWarn = document.getElementById("mr-custom-warn");
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

  function getPair() {
    const pair = { light: "paper", dark: "soft" };
    try {
      const saved = JSON.parse(localStorage.getItem(READ_PAIR_KEY) || "{}");
      for (const scheme of ["light", "dark"]) {
        const id = saved?.[scheme];
        if ((id === "custom" && loadCustomTheme()?.scheme === scheme) || READ_THEMES[id]?.scheme === scheme) pair[scheme] = id;
      }
    } catch (_) {}
    return pair;
  }

  function getThemeMode() {
    try {
      const mode = localStorage.getItem(READ_MODE_KEY);
      if (mode === "auto" || mode === "light" || mode === "dark") return mode;
    } catch (_) {}
    return resolveTheme(getReadThemeId()).scheme;
  }

  /** 该模式下此刻应显示的配色 id */
  function themeIdForMode(mode) {
    const scheme = mode === "auto" ? (systemDark.matches ? "dark" : "light") : mode;
    return getPair()[scheme];
  }

  /**
   * @param {string} id 配色
   * @param {"light"|"dark"|"auto"} [mode] 缺省：跟随系统时选了同明暗的配色仍跟随，选了另一侧则固定下来
   */
  function applyReadTheme(id, mode) {
    const key = (id === "custom" && loadCustomTheme()) || READ_THEMES[id] ? id : "paper";
    const conf = resolveTheme(key);
    const nextMode =
      mode || (getThemeMode() === "auto" && conf.scheme === (systemDark.matches ? "dark" : "light") ? "auto" : conf.scheme);
    const root = document.documentElement;
    root.dataset.readTheme = key;
    root.dataset.themeScheme = conf.scheme;
    root.style.colorScheme = conf.scheme;
    Object.entries(conf.vars).forEach(([k, v]) => root.style.setProperty(k, v));
    root.style.setProperty("--bg", conf.vars["--bg-0"]);
    root.style.setProperty("--err", conf.vars["--danger"]);
    root.style.setProperty("--theme-scheme", conf.scheme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", conf.vars["--bg-0"]);
    document.querySelectorAll("#mr-theme [data-read-theme]").forEach((btn) => {
      const on = btn.getAttribute("data-read-theme") === key;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-checked", on ? "true" : "false");
    });
    themeModalGrid?.querySelectorAll("[data-read-theme]").forEach((btn) => {
      const on = btn.getAttribute("data-read-theme") === key;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    document.querySelectorAll("[data-theme-mode]").forEach((btn) => {
      const on = btn.getAttribute("data-theme-mode") === nextMode;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-checked", on ? "true" : "false");
    });
    if (themeHint) {
      themeHint.textContent = `当前：${conf.label}${nextMode === "auto" ? "（跟随系统）" : ""} · 可点「更多配色」或阅读时点「配色」切换`;
    }
    try {
      const pair = { ...getPair(), [conf.scheme]: key };
      const paint = (themeId) => {
        const t = resolveTheme(themeId);
        return { id: themeId, scheme: t.scheme, vars: t.vars };
      };
      localStorage.setItem(READ_PAIR_KEY, JSON.stringify(pair));
      localStorage.setItem(READ_MODE_KEY, nextMode);
      localStorage.setItem(READ_THEME_KEY, key);
      localStorage.setItem(READ_PAINT_KEY, JSON.stringify({ light: paint(pair.light), dark: paint(pair.dark), now: conf.scheme }));
    } catch (_) {}
    void engine?.refreshTheme();
  }

  function setThemeMode(mode) {
    applyReadTheme(themeIdForMode(mode), mode);
    if (themeModal && !themeModal.hidden) syncCustomInputs();
  }

  systemDark.addEventListener("change", () => {
    if (getThemeMode() === "auto") setThemeMode("auto");
  });

  function paintThemeModalGrid() {
    if (!themeModalGrid) return;
    const current = getReadThemeId();
    const ids = Object.keys(READ_THEMES);
    const custom = loadCustomTheme();
    const parts = ids.map((id) => {
      const t = READ_THEMES[id];
      const on = current === id;
      return `<button type="button" class="theme-preset-chip${on ? " is-active" : ""}" data-read-theme="${id}" role="option" aria-selected="${on ? "true" : "false"}" title="${t.label}">
        <span class="theme-preset-swatch" style="background:${t.vars["--bg-0"]};color:${t.vars["--ink"]}">Aa</span>
        <span class="theme-preset-name">${t.label}</span>
      </button>`;
    });
    if (custom) {
      const on = current === "custom";
      parts.push(`<button type="button" class="theme-preset-chip${on ? " is-active" : ""}" data-read-theme="custom" role="option" aria-selected="${on ? "true" : "false"}" title="自定义">
        <span class="theme-preset-swatch" style="background:${custom.vars["--bg-0"]};color:${custom.vars["--ink"]}">Aa</span>
        <span class="theme-preset-name">自定义</span>
      </button>`);
    }
    themeModalGrid.innerHTML = parts.join("");
  }

  /** 自定义色板显示当前配色，便于在它基础上微调 */
  function syncCustomInputs() {
    const id = getReadThemeId();
    const cur = resolveTheme(id);
    if (customBg) customBg.value = cur.vars["--bg-0"].slice(0, 7);
    if (customInk) customInk.value = cur.vars["--ink"].slice(0, 7);
    if (customScheme) customScheme.value = id === "custom" ? readCustomRaw()?.scheme || "auto" : "auto";
    warnLowContrast();
  }

  function warnLowContrast() {
    if (customWarn) customWarn.hidden = F.contrast(customBg?.value, customInk?.value) >= 4;
  }

  function openThemeModal() {
    if (!themeModal) return;
    syncCustomInputs();
    paintThemeModalGrid();
    themeModal.hidden = false;
    document.body.classList.add("theme-modal-open");
  }

  function closeThemeModal() {
    if (!themeModal) return;
    themeModal.hidden = true;
    document.body.classList.remove("theme-modal-open");
  }

  if (getThemeMode() === "auto") setThemeMode("auto");
  else applyReadTheme(getReadThemeId());

  document.querySelectorAll("[data-theme-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      setThemeMode(btn.getAttribute("data-theme-mode"));
      paintThemeModalGrid();
    });
  });

  document.getElementById("mr-theme")?.addEventListener("click", (e) => {
    const more = e.target?.closest?.("#mr-theme-more");
    if (more) {
      e.preventDefault();
      openThemeModal();
      return;
    }
    const btn = e.target?.closest?.("[data-read-theme]");
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    applyReadTheme(btn.getAttribute("data-read-theme"));
  });

  document.getElementById("mr-doc-theme-btn")?.addEventListener("click", openThemeModal);
  customBg?.addEventListener("input", warnLowContrast);
  customInk?.addEventListener("input", warnLowContrast);

  document.getElementById("mr-outline-theme-btn")?.addEventListener("click", (e) => {
    e.preventDefault();
    openThemeModal();
  });

  themeModal?.addEventListener("click", (e) => {
    if (e.target?.closest?.("[data-theme-modal-close]")) {
      e.preventDefault();
      closeThemeModal();
      return;
    }
    const chip = e.target?.closest?.("[data-read-theme]");
    if (chip && themeModalGrid?.contains(chip)) {
      e.preventDefault();
      // 点预置只换色不关弹框，方便连续对比；关窗外或点 × 再关
      applyReadTheme(chip.getAttribute("data-read-theme"));
      paintThemeModalGrid();
      syncCustomInputs();
    }
  });

  document.getElementById("mr-custom-apply")?.addEventListener("click", (e) => {
    e.preventDefault();
    const bg = String(customBg?.value || "#FAF7F2");
    const ink = String(customInk?.value || "#292524");
    const scheme = customScheme?.value || "auto";
    saveCustomTheme(bg, ink, scheme);
    applyReadTheme("custom");
    paintThemeModalGrid();
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && themeModal && !themeModal.hidden) {
      closeThemeModal();
    }
  });

  window.addEventListener("storage", (e) => {
    // 另一个阅读窗口换了配色或明暗模式
    if (e.key === READ_THEME_KEY || e.key === READ_MODE_KEY) applyReadTheme(getReadThemeId(), getThemeMode());
  });

  function setError(text) {
    if (!errEl) return;
    window.clearTimeout(toastTimer);
    errEl.classList.remove("is-toast");
    const msg = String(text || "").trim();
    errEl.hidden = !msg;
    errEl.textContent = msg;
  }

  function toast(msg) {
    if (!errEl) return;
    const m = String(msg || "").trim();
    if (!m) return;
    window.clearTimeout(toastTimer);
    errEl.classList.add("is-toast");
    errEl.hidden = false;
    errEl.textContent = m;
    toastTimer = window.setTimeout(() => {
      if (errEl.classList.contains("is-toast")) {
        errEl.hidden = true;
        errEl.textContent = "";
        errEl.classList.remove("is-toast");
      }
    }, 2800);
  }

  function showDocUi(on) {
    hasDoc = Boolean(on);
    if (layout) layout.hidden = !on;
    if (empty) empty.hidden = on;
    document.body.classList.toggle("has-doc", on);
    if (!on) closeThemeModal();
  }

  function clearWatchSource() {
    source.kind = "";
    source.handle = null;
    source.mdmId = "";
    source.mdmMode = "";
    source.fileName = "";
    source.docPath = "";
    source.fileMtime = 0;
    source.watchText = "";
    source.root = null;
    pendingRestore = null;
    mdmDirHandleTried = false;
    mdmDirHandleCache = null;
  }

  async function ensureHandlePermission(handle, mode) {
    if (!handle) return false;
    if (typeof handle.queryPermission !== "function") return true;
    try {
      let q = await handle.queryPermission({ mode });
      if (q !== "granted" && typeof handle.requestPermission === "function") {
        q = await handle.requestPermission({ mode });
      }
      return q === "granted";
    } catch (_) {
      return false;
    }
  }

  async function writeTextToHandle(handle, text) {
    if (!handle?.createWritable) throw new Error("当前浏览器不支持写回文件");
    const ok = await ensureHandlePermission(handle, "readwrite");
    if (!ok) throw new Error("未获得写文件权限，请重新打开该文件");
    // 写盘前先抬高忽略窗，防止 focus/轮询在 createWritable 半截时读到旧文去 openText
    markSelfWrite(8000);
    const w = await handle.createWritable();
    await w.write(String(text ?? ""));
    await w.close();
    try {
      const f = await handle.getFile();
      source.fileMtime = Math.max(source.fileMtime || 0, f.lastModified || 0, Date.now());
    } catch (_) {
      source.fileMtime = Date.now();
    }
    markSelfWrite(4000);
  }

  /** 写回文档管理里的这一篇：文件夹模式写文件（含子目录），本地存储模式写 IndexedDB 并通知文档管理 */
  async function writeMdmDoc(text) {
    if (source.mdmMode === "idb") {
      const updatedAt = Date.now();
      await mdmIdbPut("docs", source.mdmId, { text, updatedAt });
      source.fileMtime = updatedAt;
      mdmChannel?.postMessage({ type: "doc-updated", id: source.mdmId });
      return;
    }
    const dir = await getMdmDirHandle();
    if (!dir) throw new Error("没有库文件夹的权限");
    if (!(await ensureHandlePermission(dir, "readwrite"))) throw new Error("未获得库文件夹写权限");
    await writeTextToHandle(await fileHandleAt(dir, source.fileName), text);
  }

  /**
   * @param {number} index
   * @param {boolean} [wantChecked] 与 DOM 乐观状态对齐；缺省则翻转
   */
  async function toggleTaskInCurrentDoc(index, wantChecked) {
    const nextChecked =
      typeof wantChecked === "boolean" ? wantChecked : MP.toggleMarkdownTask(source.watchText || "", index)?.checked;
    const set = MP.setMarkdownTask(source.watchText || "", index, nextChecked);
    if (!set) {
      toast("未找到对应任务项（可能在代码块内）");
      return false;
    }
    if (!set.changed) return true;
    // 先更新内存正文；写盘期间禁止外部重载用旧文冲掉勾选
    source.watchText = set.text;
    selfWriting = true;
    markSelfWrite(8000);
    try {
      if (source.kind === "handle" && source.handle) {
        await writeTextToHandle(source.handle, set.text);
      } else if (source.kind === "mdm") {
        // 以库里最新全文为准再改这一项，别用阅读页手里的旧文覆盖
        const disk = await readMdmDocText().catch(() => null);
        const full = (disk && MP.setMarkdownTask(disk, index, nextChecked)?.text) || set.text;
        await writeMdmDoc(full);
        source.watchText = full;
        pushLive(full);
      }
      schedulePersistSession();
      markSelfWrite(4000);
      // 不 openText / 不重渲：DOM 已乐观更新
      return true;
    } catch (err) {
      toast(`任务状态已切换显示，写回失败：${err?.message || err}`);
      schedulePersistSession();
      return true; // 显示已改；不回滚勾选
    } finally {
      selfWriting = false;
    }
  }

  /** 告诉同源的其它阅读窗口：这篇已更新 */
  function pushLive(text) {
    try {
      localStorage.setItem(
        LIVE_KEY,
        JSON.stringify({
          id: source.mdmId,
          fileName: source.fileName,
          fileMtime: source.fileMtime || Date.now(),
          text,
          title: currentName.replace(/\.(md|markdown|txt)$/i, ""),
          t: Date.now(),
        })
      );
    } catch (_) {}
  }

  function startExternalWatch() {
    window.clearInterval(watchTimer);
    if (!source.kind) return;
    watchTimer = window.setInterval(() => void checkExternalChange(), 60000);
    if (watchBound) return;
    watchBound = true;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void checkExternalChange();
    });
    window.addEventListener("focus", () => void checkExternalChange());
  }

  async function checkExternalChange() {
    if (!hasDoc || applyingLive || shouldIgnoreExternal()) return;
    if (source.kind === "handle" && source.handle) {
      try {
        const f = await source.handle.getFile();
        const mt = f.lastModified || 0;
        if (!source.fileMtime || mt <= source.fileMtime + 1500) return;
        const text = await readTextFile(f);
        if (sameMdText(text, source.watchText)) {
          source.fileMtime = Math.max(source.fileMtime || 0, mt);
          return;
        }
        if (shouldIgnoreExternal()) {
          source.fileMtime = Math.max(source.fileMtime || 0, mt);
          return;
        }
        applyingLive = true;
        source.fileMtime = mt;
        source.watchText = text;
        await openText(text, f.name || currentName, { preserveScroll: true });
        toast("检测到外部修改，已重新加载");
      } catch (_) {
        /* 权限收回 / 文件删除：静默 */
      } finally {
        applyingLive = false;
      }
      return;
    }
    if (source.kind === "mdm" && source.mdmId) {
      tryApplyLiveFromStore();
    }
  }

  function tryApplyLiveFromStore() {
    if (!source.mdmId || applyingLive || shouldIgnoreExternal()) return false;
    let raw = "";
    try {
      raw = localStorage.getItem(LIVE_KEY) || "";
    } catch (_) {
      return false;
    }
    if (!raw) return false;
    try {
      const data = JSON.parse(raw);
      if (!data || String(data.id || "") !== source.mdmId) return false;
      const mt = Number(data.fileMtime) || Number(data.t) || 0;
      const text = String(data.text ?? "");
      if (data.fileName) source.fileName = source.docPath = String(data.fileName); // 文档管理里可能刚改名
      // 正文相同（含自写回 echo）：只同步 mtime，绝不整页重渲
      if (sameMdText(text, source.watchText)) {
        if (mt) source.fileMtime = Math.max(source.fileMtime || 0, mt);
        return false;
      }
      if (shouldIgnoreExternal()) return false;
      applyingLive = true;
      source.fileMtime = mt || Date.now();
      const name = data.title
        ? `${String(data.title).replace(/\.(md|markdown|txt)$/i, "")}.md`
        : data.fileName || currentName || "from-mdm.md";
      void (async () => {
        // 推来的可能只有正文；以库里全文为准，写回时才不会丢 front matter
        const full = await readMdmDocText().catch(() => null);
        source.watchText = full != null && sameMdText(full, text) ? full : text;
        await openText(source.watchText, name, { preserveScroll: true });
      })().finally(() => {
        applyingLive = false;
      });
      toast("检测到外部修改，已重新加载");
      return true;
    } catch (_) {
      return false;
    }
  }

  /** 空文件：说一声并留在原来那篇，不动当前来源 */
  function isBlank(text) {
    if (String(text || "").trim()) return false;
    setError("文件为空");
    return true;
  }

  /** @param {{ root?: object|null, docPath?: string }} [place] 已知的图片根目录与文档位置（恢复会话时） */
  async function openFromHandle(handle, place = {}) {
    if (!handle) return;
    try {
      const okRead = await ensureHandlePermission(handle, "read");
      if (!okRead) throw new Error("未获得读文件权限");
      // 尽量一次要到读写，便于勾选任务写回；拒绝则仍可读。
      // 从文件夹打开的不再追问写权限，勾选任务时再要。
      if (!place.root) await ensureHandlePermission(handle, "readwrite");
      const file = await handle.getFile();
      const text = await readTextFile(file);
      if (isBlank(text)) return false;
      if (!place.root) place = { ...(await knownPlace(handle, file.name, text)), ...(place.restore ? { restore: place.restore } : {}) };
      pendingRestore = place.root ? null : place.restore || null;
      source.kind = "handle";
      source.handle = handle;
      source.mdmId = "";
      source.mdmMode = "";
      source.fileName = file.name || "";
      source.root = place.root || null;
      source.docPath = place.docPath || source.fileName;
      source.fileMtime = file.lastModified || 0;
      source.watchText = text;
      await openText(text, file.name || "document.md");
      startExternalWatch();
      schedulePersistSession();
    } catch (err) {
      if (err?.name === "AbortError") return;
      setError(err?.message || String(err));
    }
  }

  function pickFile() {
    void (async () => {
      if (typeof window.showOpenFilePicker === "function") {
        try {
          // 可多选：把 .md 和它引用的图片一起选上，图片就能直接显示
          const handles = await window.showOpenFilePicker({
            multiple: true,
            types: [
              {
                description: "Markdown（可连同图片一起选）",
                accept: {
                  "text/markdown": [".md", ".markdown"],
                  "text/plain": [".txt"],
                  "image/png": [".png"],
                  "image/jpeg": [".jpg", ".jpeg"],
                  "image/gif": [".gif"],
                  "image/webp": [".webp"],
                  "image/svg+xml": [".svg"],
                  "image/bmp": [".bmp"],
                  "image/avif": [".avif"],
                  "video/mp4": [".mp4"],
                  "video/webm": [".webm"],
                  "audio/mpeg": [".mp3"],
                  "audio/wav": [".wav"],
                },
              },
            ],
          });
          if (handles?.length) {
            await openPicked(handles.map((h) => ({ name: h.name, handle: h })));
            return;
          }
        } catch (err) {
          if (err?.name === "AbortError") return;
          /* 回退 input */
        }
      }
      try {
        if (typeof fileInput?.showPicker === "function") {
          fileInput.showPicker();
          return;
        }
      } catch (_) {}
      fileInput?.click();
    })();
  }

  /** 与 MDM 共用同一 IndexedDB，读 assets/ 与文件夹句柄 */
  const MDM_IDB_NAME = "devtools-mdm";
  const MDM_IDB_VER = 3;
  const MDM_DIR_KEY = "mdm-dir-handle";
  let mdmDbPromise = null;
  let mdmDirHandleCache = null;
  let mdmDirHandleTried = false;
  const mdmChannel = typeof BroadcastChannel === "function" ? new BroadcastChannel("devtools-mdm") : null;

  function openMdmIdb() {
    if (mdmDbPromise) return mdmDbPromise;
    mdmDbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(MDM_IDB_NAME, MDM_IDB_VER);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("无法打开 MDM 存储"));
      // 不在此建库：阅读页只读；库不存在则失败并由调用方忽略
    });
    return mdmDbPromise;
  }

  async function mdmIdbGet(store, key) {
    const db = await openMdmIdb();
    if (!db.objectStoreNames.contains(store)) return undefined;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, "readonly");
      const req = tx.objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function mdmIdbPut(store, key, value) {
    const db = await openMdmIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function getMdmDirHandle() {
    // 本地存储模式的文档不能去旧文件夹里找：同名文件会串台
    if (source.mdmMode === "idb") return null;
    if (mdmDirHandleTried) return mdmDirHandleCache;
    mdmDirHandleTried = true;
    try {
      const handle = await mdmIdbGet("kv", MDM_DIR_KEY);
      if (!handle) return null;
      if (typeof handle.queryPermission === "function") {
        let perm = await handle.queryPermission({ mode: "read" });
        if (perm !== "granted" && typeof handle.requestPermission === "function") {
          // 同域刚从 MDM 点开时常仍可授权；失败则退回 IDB assets
          try {
            perm = await handle.requestPermission({ mode: "read" });
          } catch (_) {
            perm = "denied";
          }
        }
        if (perm !== "granted") return null;
      }
      mdmDirHandleCache = handle;
      return handle;
    } catch (_) {
      return null;
    }
  }

  async function fileHandleAt(root, path) {
    const parts = String(path || "").split("/").filter(Boolean);
    if (!parts.length) throw new Error("空路径");
    let dir = root;
    for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part);
    return dir.getFileHandle(parts[parts.length - 1]);
  }

  async function readAssetFromMdm(path) {
    const dir = await getMdmDirHandle();
    if (dir) {
      try {
        return await (await fileHandleAt(dir, path)).getFile();
      } catch (_) {
        /* 目录里没有再试 IDB */
      }
    }
    const rec = await mdmIdbGet("assets", path);
    if (!rec) return null;
    return rec instanceof Blob ? rec : new Blob([rec]);
  }

  /** 库里这篇的最新全文（含 front matter）；读不到返回 null */
  async function readMdmDocText() {
    if (source.mdmMode !== "idb") {
      const dir = await getMdmDirHandle();
      if (dir && source.fileName) {
        const file = await (await fileHandleAt(dir, source.fileName)).getFile();
        source.fileMtime = file.lastModified || source.fileMtime;
        return readTextFile(file);
      }
    }
    if (!source.mdmId) return null;
    const rec = await mdmIdbGet("docs", source.mdmId);
    return rec ? String(rec.text || "") : null;
  }

  /**
   * 正文里的相对引用 → 文件。先按文档所在目录，再按根目录；
   * 用户自选的文件夹可能就是 assets 本身，再按路径尾段找。
   * @returns {Promise<{ path: string, blob: Blob }|null>}
   */
  async function resolveAssetBlob(ref) {
    const paths = MP.resolveRefCandidates(source.docPath, ref);
    const read = source.kind === "mdm" ? readAssetFromMdm : source.root?.read;
    if (!read) return null;
    if (source.kind !== "mdm") {
      for (const p of [...paths]) {
        const parts = p.split("/");
        for (let i = 1; i < parts.length; i += 1) paths.push(parts.slice(i).join("/"));
      }
    }
    for (const path of new Set(paths)) {
      const blob = await read(path).catch(() => null);
      if (blob) return { path, blob };
    }
    return null;
  }

  /** PlantUML 的 !include 和本地图片：路径规则与正文图片相同，只读当前文件夹 */
  async function readChartLocal(ref, from) {
    const paths = MP.resolveRefCandidates(from || source.docPath || source.fileName, ref);
    const read = source.kind === "mdm" ? readAssetFromMdm : source.root?.read;
    if (!read) return null;
    for (const path of paths) {
      const blob = await read(path).catch(() => null);
      if (blob) return { path, blob };
    }
    return null;
  }

  // ---- 本地文件的图片：浏览器不给「同目录」权限，一次选整个文件夹最省事 ----
  const assetBanner = $("#mr-assets");
  const assetText = $("#mr-assets-text");
  const dirInput = $("#mr-dir");
  const DOC_RE = /\.(md|markdown|txt)$/i;
  const isDocName = (name) => DOC_RE.test(String(name || ""));

  function dirRoot(handle) {
    return {
      handle,
      name: handle.name || "",
      handleAt: (path) => fileHandleAt(handle, path),
      read: async (path) => (await fileHandleAt(handle, path)).getFile(),
    };
  }

  const foldPath = (p) => String(p || "").normalize("NFC").toLowerCase();

  /** 一组文件当根目录：webkitdirectory 选的文件夹，或一起选 / 拖进来的文件 */
  function filesRoot(files, name = "") {
    const folded = new Map([...files].map(([p, f]) => [foldPath(p), f]));
    return { files, name, read: async (path) => files.get(path) || folded.get(foldPath(path)) || null };
  }

  /** 一起拖进来的文件和子文件夹（例如 a.md + assets/） */
  function bundleRoot(items) {
    const top = new Map(items.map((it) => [it.name, it]));
    const handleAt = async (path) => {
      const [head, ...rest] = String(path).split("/");
      const it = top.get(head);
      if (!it?.handle) throw new Error("没有这个文件");
      if (!rest.length) return it.handle.kind === "file" ? it.handle : Promise.reject(new Error("是文件夹"));
      return fileHandleAt(it.handle, rest.join("/"));
    };
    return {
      name: "",
      handleAt,
      read: async (path) => {
        const it = top.get(path);
        if (it?.file && !it.handle) return it.file;
        return (await handleAt(path)).getFile();
      },
    };
  }

  /** 用过的文件夹记在本机：以后单独打开里面的 .md，图片和 !include 自动带上 */
  const ROOTS_KEY = "roots-v1";
  async function knownRoots() {
    const list = await sessionIdbGet(ROOTS_KEY).catch(() => null);
    return Array.isArray(list) ? list : [];
  }
  async function rememberRoot(handle) {
    if (!handle) return;
    try {
      const list = [];
      for (const h of await knownRoots()) if (!(await h.isSameEntry(handle).catch(() => false))) list.push(h);
      await sessionIdbSet(ROOTS_KEY, [handle, ...list].slice(0, 8));
    } catch (_) {}
  }
  /** 某篇文档配过的文件夹：即使选的是旁边的 assets 文件夹，下次也能接上 */
  const DOC_ROOTS_KEY = "doc-roots-v1";
  /** 没有文件夹句柄的浏览器：只在本次打开页面期间记住 */
  const sessionRoots = new Map();
  async function docRoots() {
    const list = await sessionIdbGet(DOC_ROOTS_KEY).catch(() => null);
    return Array.isArray(list) ? list : [];
  }
  async function sameDoc(rec, file, name) {
    if (file && rec.file) return rec.file.isSameEntry(file).catch(() => false);
    return rec.name === name;
  }
  async function rememberDocRoot(root, docPath) {
    const name = source.fileName;
    if (!name) return;
    if (!root.handle) {
      if (root.name) sessionRoots.set(name, { root, docPath });
      return;
    }
    const file = source.handle || null;
    try {
      const list = [];
      for (const rec of await docRoots()) if (!(await sameDoc(rec, file, name))) list.push(rec);
      await sessionIdbSet(DOC_ROOTS_KEY, [{ name, file, root: root.handle, docPath, t: Date.now() }, ...list].slice(0, 40));
    } catch (_) {}
  }

  async function readGranted(dir) {
    return !dir?.queryPermission || (await dir.queryPermission({ mode: "read" }).catch(() => "denied")) === "granted";
  }

  /** 记过的文件夹：能读就直接接上；浏览器收回了权限就留给用户点一下 */
  async function knownPlace(fileHandle, name, text) {
    name = name || fileHandle?.name || "";
    const doc = MP.parseFrontMatter(String(text || "")).body;
    const wants = MP.collectRawRefs(doc).length > 0 || chartLocalRefs(doc).length > 0;
    if (!wants) return null;
    const mem = !fileHandle && sessionRoots.get(name);
    if (mem) return mem;
    const bound = [];
    for (const rec of await docRoots()) if (rec.root && (await sameDoc(rec, fileHandle, name))) bound.push(rec);
    for (const rec of bound) {
      const check = fileHandle && rec.file ? undefined : text;
      if (await readGranted(rec.root)) {
        if (!(await rootStillThere(rec, check))) continue;
        return { root: dirRoot(rec.root), docPath: rec.docPath || name };
      }
      // 刚点过「打开」时常能当场要回权限
      if (navigator.userActivation?.isActive && (await ensureHandlePermission(rec.root, "read"))) {
        if (await rootStillThere(rec, check)) return { root: dirRoot(rec.root), docPath: rec.docPath || name };
        continue;
      }
      return { restore: { handle: rec.root, docPath: rec.docPath || name } };
    }
    const mdmDir = await mdmIdbGet("kv", MDM_DIR_KEY).catch(() => null);
    for (const dir of [...(await knownRoots()), mdmDir]) {
      if (!dir?.resolve) continue;
      try {
        if (!(await readGranted(dir))) {
          // 权限被收回时仍能按路径认出这篇
          if (fileHandle) {
            const at = await dir.resolve(fileHandle).catch(() => null);
            if (at?.length) {
              if (navigator.userActivation?.isActive && (await ensureHandlePermission(dir, "read"))) return { root: dirRoot(dir), docPath: at.join("/") };
              return { restore: { handle: dir, docPath: at.join("/") } };
            }
          }
          continue;
        }
        if (fileHandle) {
          const at = await dir.resolve(fileHandle);
          if (at?.length) return { root: dirRoot(dir), docPath: at.join("/") };
        } else {
          const path = await findSameDoc(dirRoot(dir), name, text, true);
          if (path) return { root: dirRoot(dir), docPath: path };
        }
      } catch (_) {}
    }
    return null;
  }

  async function rootStillThere(rec, text) {
    try {
      await rec.root.keys().next();
      const file = rec.docPath ? await fileHandleAt(rec.root, rec.docPath).catch(() => null) : null;
      if (!file) return !(rec.file && rec.docPath && rec.docPath !== rec.name);
      // 只有文件名可认时，内容对不上就不接，免得串到别的同名文档
      return text == null || sameMdText(await readTextFile(await file.getFile()), text);
    } catch (_) {
      return false;
    }
  }

  /** 只有文件名时，在文件夹里找出这篇的位置；exact 要求内容也一样 */
  async function findSameDoc(root, name, text, exact = false) {
    let hits;
    if (root.files) hits = [...root.files.keys()].filter((p) => MP.baseOfPath(p) === name);
    else if (await root.handle.getFileHandle(name).catch(() => null)) hits = [name];
    else hits = (await listFolderDocs({ handle: root.handle }).catch(() => [])).filter((p) => MP.baseOfPath(p) === name);
    let fallback = "";
    for (const p of hits.slice(0, 20)) {
      fallback ||= p;
      const file = await root.read(p).catch(() => null);
      if (file && sameMdText(await readTextFile(file), text)) return p;
    }
    return exact ? "" : fallback;
  }

  /** PlantUML 代码块里引用的本地文件 */
  function chartLocalRefs(text) {
    const out = [];
    for (const m of String(text || "").matchAll(/^[ \t>]*(`{3,}|~{3,})[ \t]*(?:plantuml|puml|uml)\b[^\n]*\n([\s\S]*?)^[ \t>]*\1/gim)) {
      const body = m[2];
      const add = (ref) => {
        const r = String(ref || "").trim().replace(/^["']|["']$/g, "").split("!")[0];
        if (r && !/^(<|[a-z][a-z0-9+.-]*:|\/)/i.test(r) && !r.includes("$") && !r.includes("%") && !out.includes(r)) out.push(r);
      };
      for (const x of body.matchAll(/^[ \t>]*!include(?:_many|_once|sub)?[ \t]+(\S+)/gim)) add(x[1]);
      for (const x of body.matchAll(/<img\b([^>]*?)>/gi)) add((x[1].match(/^\s*:\s*([^"{]+)/) || x[1].match(/\bsrc\s*=\s*"([^"]+)"/i) || x[1].match(/\bsrc\s*=\s*([^\s"{]+)/i) || [])[1]);
      for (const x of body.matchAll(/%load_json\(\s*["']([^"']+)["']/gi)) add(x[1]);
    }
    return out;
  }

  let missingAssets = [];
  let missingChart = new Set();
  let chartScan = 0;
  let bannerClosed = false;
  /** 等用户重新授权的、以前记住的文件夹 */
  let pendingRestore = null;
  const pickBtn = $("#mr-assets-pick");

  function showMissingAssets(refs) {
    missingAssets = refs;
    paintAssetBanner();
  }

  function paintAssetBanner() {
    if (!assetBanner || pendingRef || bannerClosed) return;
    const canPick = source.kind === "handle" || source.kind === "blob";
    const refs = [...new Set([...missingAssets, ...missingChart])];
    assetBanner.hidden = !refs.length || !canPick;
    if (assetBanner.hidden) return;
    const names = refs.slice(0, 3).join("、") + (refs.length > 3 ? " …" : "");
    const what = missingChart.size ? (missingAssets.length ? "图片或图表用到的本地文件" : "图表用到的本地文件") : "图片 / 媒体";
    const restore = !source.root && pendingRestore;
    if (pickBtn) pickBtn.textContent = restore ? `继续使用「${restore.handle.name || "上次的文件夹"}」` : "选择所在文件夹";
    if (source.root) assetText.textContent = `还有 ${refs.length} 个${what}没找到：${names}。可换个文件夹再试。`;
    else if (restore) assetText.textContent = `这篇之前配过文件夹「${restore.handle.name || "上次的文件夹"}」，浏览器需要你再确认一次，才能带上其中的${what}（${names}）。`;
    else {
      const later = typeof window.showDirectoryPicker === "function"
        ? "选一次所在文件夹即可显示，本机会记住，下次打开这篇会自动带上。"
        : "选一次所在文件夹即可显示；这个浏览器记不住文件夹，刷新后要再选一次。";
      assetText.textContent = `本文有 ${refs.length} 个相对路径的${what}（${names}）。浏览器不允许网页自动读同目录文件，${later}`;
    }
  }

  /** 不用等图表画完就提示缺哪些 !include */
  async function scanChartRefs() {
    const seq = (chartScan += 1);
    const found = new Set();
    if (source.kind === "handle" || source.kind === "blob") {
      for (const ref of chartLocalRefs(source.watchText)) {
        const hit = await readChartLocal(ref, source.docPath).catch(() => null);
        if (!hit) found.add(ref);
      }
    }
    if (seq !== chartScan) return;
    missingChart = found;
    paintAssetBanner();
  }

  function noteChartMiss(ref) {
    if (missingChart.has(ref)) return;
    missingChart.add(ref);
    paintAssetBanner();
  }

  /** 等用户选好文件夹再继续打开的链接 */
  let pendingRef = "";

  async function useAssetRoot(root, docPath, { remember = true } = {}) {
    void rememberRoot(root.handle);
    source.root = root;
    source.docPath = docPath || source.fileName;
    pendingRestore = null;
    bannerClosed = false;
    if (remember) await rememberDocRoot(root, source.docPath);
    const eng = await ensureEngine();
    missingChart = new Set();
    chartScan += 1;
    await eng.loadAssets();
    if (!pendingRef) await scanChartRefs();
    await eng.redrawCharts();
    schedulePersistSession();
    const ref = pendingRef;
    pendingRef = "";
    if (ref) await openRef(ref);
  }

  async function pickAssetRoot() {
    if (pendingRestore && !source.root) {
      const r = pendingRestore;
      pendingRestore = null;
      if ((await ensureHandlePermission(r.handle, "read")) && (await rootStillThere({ root: r.handle }))) {
        await useAssetRoot(dirRoot(r.handle), r.docPath);
        return;
      }
      toast("没拿到原来那个文件夹的权限，请重新选一次");
      paintAssetBanner();
      return;
    }
    if (typeof window.showDirectoryPicker !== "function") {
      dirMode = "assets";
      dirInput?.click();
      return;
    }
    try {
      const dir = await window.showDirectoryPicker({ mode: "read", ...(source.handle ? { startIn: source.handle } : {}) });
      const root = dirRoot(dir);
      if (source.handle) {
        const at = await dir.resolve(source.handle).catch(() => null);
        await useAssetRoot(root, at?.join("/"));
      } else {
        await useAssetRoot(root, await findSameDoc(root, source.fileName, source.watchText));
      }
    } catch (err) {
      if (err?.name !== "AbortError") setError(err?.message || String(err));
    }
  }

  pickBtn?.addEventListener("click", () => void pickAssetRoot());
  $("#mr-assets-close")?.addEventListener("click", () => {
    pendingRef = "";
    bannerClosed = true;
    assetBanner.hidden = true;
  });
  /** dirInput 这次是打开文件夹，还是给当前文档补图片 */
  let dirMode = "assets";
  dirInput?.addEventListener("change", () => {
    const list = [...dirInput.files];
    dirInput.value = "";
    if (!list.length) return;
    const name = list[0].webkitRelativePath.split("/")[0] || "";
    const files = new Map(list.map((f) => [f.webkitRelativePath.split("/").slice(1).join("/") || f.name, f]));
    const root = filesRoot(files, name);
    if (dirMode === "open") {
      void openFolder(root).catch((err) => setError(err?.message || String(err)));
      return;
    }
    void findSameDoc(root, source.fileName, source.watchText).then((at) => useAssetRoot(root, at));
  });

  /** 文件夹里的文档路径：逐层找，跳过隐藏目录和依赖目录，最多看 4000 项 */
  async function listFolderDocs(root) {
    if (root.docs) return root.docs;
    let paths = [];
    if (root.files) paths = [...root.files.keys()];
    else if (root.handle) {
      let level = [{ dir: root.handle, prefix: "" }];
      let seen = 0;
      for (let depth = 0; depth < 4 && level.length && seen < 4000; depth += 1) {
        const next = [];
        for (const { dir, prefix } of level) {
          for await (const entry of dir.values()) {
            seen += 1;
            if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
            const path = prefix + entry.name;
            if (entry.kind === "directory") next.push({ dir: entry, prefix: `${path}/` });
            else if (isDocName(entry.name)) paths.push(path);
            if (seen >= 4000) break;
          }
          if (seen >= 4000) break;
        }
        level = next;
        if (paths.length >= 200) break;
      }
    }
    root.docs = MP.rankFolderDocs(paths);
    return root.docs;
  }

  async function openInRoot(root, path) {
    const handle = root.handleAt && (await root.handleAt(path).catch(() => null));
    if (handle) return openFromHandle(handle, { root, docPath: path });
    const file = await root.read(path).catch(() => null);
    if (!file) throw new Error(`没找到：${path}`);
    return openFile(file, { root, docPath: path });
  }

  /** 一次打开整个文件夹：先读最靠前的一篇，图片和同目录链接都从这个文件夹取 */
  async function openFolder(root) {
    setError("");
    const docs = await listFolderDocs(root);
    if (!docs.length) {
      setError(`文件夹「${root.name || "所选文件夹"}」里没有 .md / .markdown / .txt 文件`);
      return;
    }
    void rememberRoot(root.handle);
    for (const path of docs.slice(0, 5)) {
      if ((await openInRoot(root, path)) !== false) return;
    }
  }

  async function pickFolder() {
    if (typeof window.showDirectoryPicker === "function") {
      try {
        const dir = await window.showDirectoryPicker({ id: "mdread-folder", mode: "read" });
        await openFolder(dirRoot(dir));
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
        if (err?.name !== "SecurityError") {
          setError(err?.message || String(err));
          return;
        }
      }
    }
    dirMode = "open";
    dirInput?.click();
  }
  $("#mr-open-dir-btn")?.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    void pickFolder();
  });

  /** 选中或拖入的一批文件 / 文件夹 */
  async function openPicked(items) {
    const dirs = items.filter((it) => it.handle?.kind === "directory" || it.dirFiles);
    const files = items.filter((it) => !dirs.includes(it));
    const docs = MP.rankFolderDocs(files.filter((it) => isDocName(it.name)).map((it) => it.name));
    const main = files.find((it) => it.name === docs[0]) || files.find((it) => /^text\//i.test(it.file?.type || ""));

    if (dirs.length === 1 && !files.length) {
      const d = dirs[0];
      return openFolder(d.handle ? dirRoot(d.handle) : filesRoot(d.dirFiles, d.name));
    }
    if (!main) {
      if (dirs.length) {
        const d = dirs[0];
        return openFolder(d.handle ? dirRoot(d.handle) : filesRoot(d.dirFiles, d.name));
      }
      // 阅读中只拖进图片：补给当前文档
      if (hasDoc && (source.kind === "handle" || source.kind === "blob") && files.length) {
        const extra = new Map();
        for (const it of files) extra.set(it.name, it.file || (await it.handle.getFile()));
        const prev = source.root;
        const add = filesRoot(extra);
        await useAssetRoot({ ...add, read: async (p) => (await add.read(p)) || (await prev?.read(p).catch(() => null)) || null }, source.docPath, { remember: false });
        return;
      }
      setError("请选择或拖入 .md / .txt 文件，或包含它们的文件夹");
      return;
    }
    if (items.length === 1) {
      if (main.handle) return openFromHandle(main.handle);
      return openFile(main.file);
    }
    let root;
    if (items.some((it) => it.handle)) root = bundleRoot(items);
    else {
      const map = new Map(files.map((it) => [it.name, it.file]));
      for (const d of dirs) for (const [p, f] of d.dirFiles) map.set(`${d.name}/${p}`, f);
      root = filesRoot(map);
    }
    root.docs = docs;
    // 只选了多篇文档、没带图片时，仍先找记过的文件夹
    if (main.handle && !dirs.length && files.every((it) => isDocName(it.name))) {
      const file = await main.handle.getFile().catch(() => null);
      const known = file && (await knownPlace(main.handle, main.name, await readTextFile(file)));
      if (known?.root) return openFromHandle(main.handle, known);
    }
    return openInRoot(root, main.name);
  }

  const folderBar = $("#mr-folder");
  const folderSel = $("#mr-folder-docs");
  let folderShown = null;
  function syncFolderDocs() {
    if (!folderBar) return;
    const root = source.root;
    const docs = root?.docs || [];
    folderBar.hidden = docs.length < 2;
    if (folderBar.hidden) {
      folderShown = null;
      return;
    }
    if (folderShown !== root) {
      folderShown = root;
      $("#mr-folder-name").textContent = `${root.name || "一起打开的文档"} · ${docs.length} 篇`;
      folderSel.replaceChildren(...docs.map((p) => new Option(p, p)));
    }
    folderSel.value = source.docPath;
  }
  folderSel?.addEventListener("change", async () => {
    const root = source.root;
    const path = folderSel.value;
    if (!root || path === source.docPath) return;
    const back = rememberHere();
    try {
      if ((await openInRoot(root, path)) === false) {
        await back();
        toast(`${path} 是空的`);
        return;
      }
      trail.push(back);
      history.pushState({ depth: trail.length }, "");
      setScrollY(0);
    } catch (err) {
      setError(err?.message || String(err));
      syncFolderDocs();
    }
  });

  // ---- 正文里的相对链接 ----
  /** 顺着链接走过的文档；浏览器后退时逐篇回去 */
  const trail = [];

  /** 记住此刻这篇和滚动位置，返回重新打开它的函数 */
  function rememberHere() {
    const here = { ...source };
    const restore = pendingRestore;
    const name = currentName;
    const y = getScrollY();
    return async () => {
      if (here.kind === "handle") await openFromHandle(here.handle, { ...here, restore });
      else if (here.kind === "mdm") await openMdmDoc({ id: here.mdmId, mode: here.mdmMode, fileName: here.fileName, text: here.watchText });
      else {
        Object.assign(source, here);
        pendingRestore = restore;
        await openText(here.watchText, name);
      }
      setScrollY(y);
    };
  }

  /** 链接指向的文档 → 打开它的函数；找不到返回 null */
  async function findLinkedDoc(ref) {
    if (source.kind === "mdm") {
      const mode = source.mdmMode;
      const dir = await getMdmDirHandle();
      const index = dir
        ? JSON.parse(await (await (await fileHandleAt(dir, "mdindex.json")).getFile()).text())
        : await mdmIdbGet("kv", "index");
      const items = index?.items || [];
      const path = MP.matchDocRef(source.docPath, ref, items.map((x) => x.fileName));
      const item = path && items.find((x) => x.fileName === path);
      return item ? () => openMdmDoc({ id: item.id, mode, fileName: path, text: "" }) : null;
    }
    const root = source.root;
    if (!root) return null;
    const cands = MP.resolveRefCandidates(source.docPath, ref);
    if (root.docs?.length) {
      const hit = MP.matchDocRef(source.docPath, ref, root.docs);
      if (hit && !cands.includes(hit)) cands.push(hit);
    }
    for (const path of cands) {
      const handle = root.handleAt && (await root.handleAt(path).catch(() => null));
      if (handle) return () => openFromHandle(handle, { root, docPath: path });
      const file = !root.handle && (await root.read(path).catch(() => null));
      if (file) return () => openFile(file, { root, docPath: path });
    }
    return null;
  }

  async function openRef(ref) {
    const name = MP.decodeRef(ref.replace(/[?#].*$/, ""));
    const open = window.DevToolsMdReadPreview.isDocRef(ref) ? await findLinkedDoc(ref).catch(() => null) : null;
    if (!open) {
      if (source.kind !== "mdm" && !source.root) {
        pendingRef = ref;
        if (pickBtn) pickBtn.textContent = pendingRestore ? `继续使用「${pendingRestore.handle.name || "上次的文件夹"}」` : "选择所在文件夹";
        assetText.textContent = `要打开「${name}」，先选一次本文所在的文件夹（浏览器不允许网页自动读同目录文件）。`;
        assetBanner.hidden = false;
        assetBanner.scrollIntoView({ block: "center" });
      } else toast(`没找到：${name}`);
      return;
    }
    const back = rememberHere();
    if ((await open()) === false) {
      await back();
      toast(`${name} 是空的`);
      return;
    }
    trail.push(back);
    history.pushState({ depth: trail.length }, "");
    const target = F.findHeading(previewEl, ref.split("#")[1]);
    if (target) target.scrollIntoView({ block: "start" });
    else setScrollY(0);
  }

  window.addEventListener("popstate", (e) => {
    const depth = e.state?.depth || 0;
    let back = null;
    while (trail.length > depth) back = trail.pop();
    void back?.();
  });

  async function ensureEngine() {
    if (engine) return engine;
    const API = window.DevToolsMdReadPreview;
    if (!API?.createPreview) throw new Error("预览模块未加载");
    engine = API.createPreview({
      preview: previewEl,
      outline: outlineBody,
      toast,
      resolveAsset: resolveAssetBlob,
      chartContext: () => {
        const root = source.root;
        const name = source.fileName;
        return {
          docPath: source.docPath || source.fileName,
          read: source.kind === "mdm" || root ? readChartLocal : null,
          missing: (ref) => {
            if (source.root === root && source.fileName === name) noteChartMiss(ref);
          },
        };
      },
      onMissing: showMissingAssets,
      onTaskToggle: toggleTaskInCurrentDoc,
      onOpenRef: (ref) => void openRef(ref),
    });
    await engine.ready();
    return engine;
  }

  /** 渲染并切到阅读界面；调用前先把 source 设好 */
  async function openText(text, name, { preserveScroll = false } = {}) {
    setError("");
    const src = String(text || "");
    if (isBlank(src)) return;
    currentName = String(name || "document.md").replace(/^.*[\\/]/, "") || "document.md";
    if (!source.fileName) source.fileName = currentName;
    if (!source.docPath) source.docPath = source.fileName;
    // front matter 是给工具看的元数据，不当正文显示
    const doc = MP.parseFrontMatter(src);
    document.title = `${currentName} · MD 阅读`;
    if (titleEl) titleEl.textContent = doc.title || currentName.replace(/\.(md|markdown|txt)$/i, "") || currentName;
    if (assetBanner) assetBanner.hidden = true;
    pendingRef = "";
    bannerClosed = false;
    missingAssets = [];
    missingChart = new Set();
    chartScan += 1;
    syncFolderDocs();
    showDocUi(true);
    const y = preserveScroll ? getScrollY() : 0;
    try {
      const eng = await ensureEngine();
      // 长文同步渲染会堵住标题/目录切换；先让界面画一帧
      if (doc.body.length > 8000) {
        await new Promise((resolve) => requestAnimationFrame(() => resolve()));
      }
      const shown = eng.render(doc.body);
      void scanChartRefs();
      await shown;
      if (preserveScroll) {
        setScrollY(y);
        requestAnimationFrame(() => setScrollY(y));
      }
      schedulePersistSession();
    } catch (err) {
      setError(err?.message || String(err));
      showDocUi(false);
    }
  }

  /** @param {{ root?: object|null, docPath?: string }} [place] 已知的图片根目录与文档位置 */
  async function openFile(file, place = {}) {
    if (!file) return;
    const name = file.name || "document.md";
    if (!/\.(md|markdown|txt)$/i.test(name) && !/^text\//i.test(file.type || "")) {
      setError("请选择 Markdown / 纯文本文件");
      return;
    }
    const text = await readTextFile(file);
    if (isBlank(text)) return false;
    // <input>/无 handle：无法再读盘，清掉跟盘源
    clearWatchSource();
    if (!place.root) place = (await knownPlace(null, name, text)) || place;
    pendingRestore = place.root ? null : place.restore || null;
    source.kind = "blob";
    source.fileName = name;
    source.docPath = place.docPath || name;
    source.root = place.root || null;
    source.fileMtime = file.lastModified || 0;
    source.watchText = text;
    await openText(text, name);
  }

  fileInput?.addEventListener("change", () => {
    const list = [...(fileInput.files || [])];
    if (list.length === 1) void openFile(list[0]);
    else if (list.length) void openPicked(list.map((f) => ({ name: f.name, file: f }))).catch((err) => setError(err?.message || String(err)));
    try {
      fileInput.value = "";
    } catch (_) {}
  });

  function bindPick(el) {
    if (!el) return;
    el.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      pickFile();
    });
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        pickFile();
      }
    });
  }
  bindPick(emptyZone);
  bindPick(openBtn);

  async function openPasted(text) {
    clearWatchSource();
    source.kind = "blob";
    source.watchText = text;
    await openText(text, "clipboard.md");
  }

  async function pasteMarkdownText() {
    setError("");
    try {
      let text = "";
      if (navigator.clipboard?.readText) {
        text = await navigator.clipboard.readText();
      }
      if (!String(text || "").trim()) {
        setError("剪贴板没有文本，请先复制 Markdown 后再试");
        return;
      }
      await openPasted(text);
    } catch (err) {
      setError(err?.message || "无法读取剪贴板，可改用 Ctrl+V / ⌘V 直接粘贴");
    }
  }
  pasteBtn?.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    void pasteMarkdownText();
  });

  window.addEventListener("paste", (e) => {
    if (hasDoc) return;
    const text = e.clipboardData?.getData("text/plain");
    if (!String(text || "").trim()) return;
    e.preventDefault();
    void openPasted(text);
  });

  ["dragenter", "dragover"].forEach((type) => {
    window.addEventListener(type, (e) => {
      e.preventDefault();
      document.body.classList.add("is-dragging");
    });
  });
  window.addEventListener("dragleave", (e) => {
    if (e.target === document.body || e.relatedTarget == null) {
      document.body.classList.remove("is-dragging");
    }
  });
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    document.body.classList.remove("is-dragging");
    // dataTransfer 过了这次事件就失效，先同步取出来
    const dt = e.dataTransfer;
    const raw = [...(dt?.items || [])]
      .filter((it) => it.kind === "file")
      .map((it) => {
        let handle = null;
        try {
          if (typeof it.getAsFileSystemHandle === "function") handle = it.getAsFileSystemHandle().catch(() => null);
        } catch (_) {}
        return { handle, entry: it.webkitGetAsEntry?.() || null, file: it.getAsFile?.() || null };
      });
    const plain = [...(dt?.files || [])];
    void (async () => {
      const items = [];
      for (const r of raw) {
        const handle = r.handle && (await r.handle);
        if (handle) items.push({ name: handle.name, handle, file: handle.kind === "file" ? r.file : null });
        else if (r.entry?.isDirectory) items.push({ name: r.entry.name, dirFiles: await readEntryDir(r.entry) });
        else if (r.file) items.push({ name: r.file.name, file: r.file });
      }
      if (!items.length) for (const f of plain) items.push({ name: f.name, file: f });
      if (!items.length) {
        setError("请拖入 .md / .txt 文件，或包含它们的文件夹");
        return;
      }
      await openPicked(items);
    })().catch((err) => setError(err?.message || String(err)));
  });

  /** 没有 FileSystemHandle 的浏览器：把拖进来的文件夹读成文件表 */
  async function readEntryDir(dirEntry) {
    const files = new Map();
    const walk = async (dir, prefix, depth) => {
      const reader = dir.createReader();
      for (;;) {
        const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) return;
        for (const en of batch) {
          if (files.size >= 4000) return;
          if (en.name.startsWith(".") || en.name === "node_modules") continue;
          if (en.isDirectory) {
            if (depth < 6) await walk(en, `${prefix}${en.name}/`, depth + 1);
          } else files.set(prefix + en.name, await new Promise((res, rej) => en.file(res, rej)));
        }
      }
    };
    await walk(dirEntry, "", 0);
    return files;
  }

  const HANDOFF_MAX_AGE_MS = 60 * 1000;
  const allowHandoff = (() => {
    try {
      const q = new URLSearchParams(location.search);
      return q.has("handoff") || q.get("from") === "mdm";
    } catch (_) {
      return false;
    }
  })();

  function clearHandoffStores() {
    try {
      localStorage.removeItem(HANDOFF_KEY);
    } catch (_) {}
    try {
      sessionStorage.removeItem(HANDOFF_KEY);
    } catch (_) {}
  }

  function takeHandoff() {
    if (!allowHandoff) {
      clearHandoffStores();
      return null;
    }
    const tryStore = (store) => {
      if (!store) return null;
      try {
        const raw = store.getItem(HANDOFF_KEY);
        if (!raw) return null;
        store.removeItem(HANDOFF_KEY);
        return raw;
      } catch (_) {
        return null;
      }
    };
    const raw = tryStore(localStorage) || tryStore(sessionStorage);
    if (!raw) return null;
    try {
      const data = JSON.parse(raw);
      if (data?.text == null) return null;
      const t = Number(data.t) || 0;
      if (!t || Date.now() - t > HANDOFF_MAX_AGE_MS) return null;
      return data;
    } catch (_) {
      return null;
    }
  }

  /** 切到文档管理里的某一篇（交接 / 恢复会话共用） */
  function useMdmSource({ id, mode, fileName, fileMtime, text }) {
    clearWatchSource();
    source.kind = "mdm";
    source.mdmId = String(id || "");
    source.mdmMode = mode === "idb" || mode === "dir" ? mode : "";
    source.fileName = String(fileName || "");
    source.docPath = source.fileName;
    source.fileMtime = Number(fileMtime) || Date.now();
    source.watchText = String(text ?? "");
  }

  /** 打开文档管理里的一篇：以库里全文为准，读不到才用传来的正文。都没有返回 false */
  async function openMdmDoc(doc) {
    useMdmSource(doc);
    const full = await readMdmDocText().catch(() => null);
    if (full?.trim()) source.watchText = full;
    if (!source.watchText.trim()) return false;
    await openText(source.watchText, doc.fileName);
    startExternalWatch();
    return true;
  }

  function consumeHandoff() {
    const handoff = takeHandoff();
    if (!handoff) return false;
    const name = String(handoff.fileName || "") || (handoff.title ? `${handoff.title}.md` : "from-mdm.md");
    if (handoff.id) {
      useMdmSource({ ...handoff, fileName: name, fileMtime: handoff.fileMtime || handoff.t });
    } else {
      clearWatchSource();
      source.kind = "blob";
      source.fileName = name;
      source.watchText = String(handoff.text ?? "");
    }
    // 交接只用一次：去掉 ?handoff，刷新时才会走「恢复会话」而不是空页
    history.replaceState(null, "", location.pathname);
    void (async () => {
      if (source.kind === "mdm" && !handoff.dirty) {
        // 编辑器没有未保存内容时以库里全文为准（带 front matter，外部改动也是最新）
        const full = await readMdmDocText().catch(() => null);
        if (full?.trim()) source.watchText = full;
      }
      await openText(source.watchText, name);
      if (source.kind === "mdm") startExternalWatch();
    })();
    return true;
  }

  /** 冷启动时浏览器会收回文件权限，且必须用户点一下才能再要：给个按钮，不用重新找文件 */
  function offerResume(sess, place) {
    const btn = $("#mr-resume");
    if (!btn) return;
    btn.textContent = `继续读 ${sess.fileName || sess.name || "上次的文件"}`;
    btn.hidden = false;
    btn.onclick = async () => {
      // 图片所在的文件夹也一起要回权限
      if (!place.root && sess.rootHandle) {
        if (await ensureHandlePermission(sess.rootHandle, "read")) {
          place.root = dirRoot(sess.rootHandle);
          place.docPath = sess.docPath;
          if (sess.folder) await listFolderDocs(place.root).catch(() => null);
        } else place.restore = { handle: sess.rootHandle, docPath: sess.docPath };
      }
      void openFromHandle(sess.handle, place);
    };
  }

  async function restoreSession() {
    if (isFreshLaunch) {
      await clearSession();
      return false;
    }
    let sess = null;
    try {
      sess = await sessionIdbGet(SESSION_KEY);
    } catch (_) {
      return false;
    }
    if (!sess || !sess.kind) return false;
    const name = String(sess.fileName || sess.name || "document.md");
    try {
      const granted = async (h) => !h?.queryPermission || (await h.queryPermission({ mode: "read" })) === "granted";
      const root = sess.rootHandle && (await granted(sess.rootHandle)) ? dirRoot(sess.rootHandle) : null;
      if (root && sess.folder) await listFolderDocs(root).catch(() => null);
      if (sess.kind === "handle" && sess.handle) {
        const place = { root, docPath: root ? sess.docPath : "" };
        if (!root && sess.rootHandle) place.restore = { handle: sess.rootHandle, docPath: sess.docPath };
        if (!(await granted(sess.handle))) {
          offerResume(sess, place);
          return false;
        }
        await openFromHandle(sess.handle, place);
        toast("已恢复并加载文件最新内容");
        return true;
      }
      if (sess.kind === "mdm" && (sess.mdmId || sess.fileName)) {
        const doc = { id: sess.mdmId, mode: sess.mdmMode, fileName: name, fileMtime: sess.fileMtime, text: sess.text };
        if (!(await openMdmDoc(doc))) return false;
        toast("已恢复并加载最新内容");
        return true;
      }
      if (sess.kind === "blob" && sess.text) {
        clearWatchSource();
        source.kind = "blob";
        source.fileName = name;
        source.docPath = (root && sess.docPath) || name;
        source.root = root;
        source.fileMtime = Number(sess.fileMtime) || 0;
        source.watchText = String(sess.text || "");
        if (!root) {
          const known = sess.rootHandle ? { restore: { handle: sess.rootHandle, docPath: sess.docPath } } : await knownPlace(null, name, source.watchText);
          if (known?.root) {
            source.root = known.root;
            source.docPath = known.docPath || name;
          } else pendingRestore = known?.restore || null;
        }
        await openText(source.watchText, name);
        toast("已恢复上次阅读内容");
        return true;
      }
    } catch (err) {
      setError(err?.message || String(err));
    }
    return false;
  }

  if (!allowHandoff) {
    clearHandoffStores();
  } else {
    consumeHandoff();
    window.addEventListener("storage", (e) => {
      if (e.key === HANDOFF_KEY && e.newValue) consumeHandoff();
      if (e.key === LIVE_KEY && e.newValue) tryApplyLiveFromStore();
    });
    let handoffPolls = 0;
    const handoffTimer = window.setInterval(() => {
      handoffPolls += 1;
      if (consumeHandoff() || handoffPolls >= 40 || hasDoc) {
        window.clearInterval(handoffTimer);
      }
    }, 120);
  }

  // 非 handoff 入口也可能稍后收到 live（少见）；统一听 storage
  if (!allowHandoff) {
    window.addEventListener("storage", (e) => {
      if (e.key === LIVE_KEY && e.newValue) tryApplyLiveFromStore();
    });
  }

  // 刷新 / 往返缓存：恢复会话并再读盘最新
  if (!allowHandoff) {
    void restoreSession();
  }
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) void checkExternalChange();
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  // 供测试 / 调试读取
  window.DevToolsMdReadThemes = {
    list: () => Object.keys(READ_THEMES),
    quick: () => QUICK_THEME_IDS.slice(),
    openModal: openThemeModal,
  };
})();

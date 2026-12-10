(() => {
  "use strict";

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
  const SESSION_IDB = "devtools-mdread";
  const SESSION_IDB_VER = 1;
  const SESSION_KEY = "session-v1";
  let currentName = "";
  let engine = null;
  let hasDoc = false;
  /** @type {{ kind: "" | "handle" | "mdm" | "blob", handle: FileSystemFileHandle | null, mdmId: string, fileName: string, fileMtime: number, watchText: string }} */
  const source = {
    kind: "",
    handle: null,
    mdmId: "",
    fileName: "",
    fileMtime: 0,
    watchText: "",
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

  function sameMdText(a, b) {
    const MP = window.DevToolsMdmPure;
    if (MP && typeof MP.normalizeMdText === "function") {
      return MP.normalizeMdText(a) === MP.normalizeMdText(b);
    }
    return String(a ?? "").replace(/\r\n/g, "\n") === String(b ?? "").replace(/\r\n/g, "\n");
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
        mdmId: source.mdmId || "",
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
   * 三档常用 + 更多预置；custom 来自用户色板。
   */
  function packTheme(label, scheme, bg0, bg1, ink, muted, accent, link) {
    const isDark = scheme === "dark";
    return {
      label,
      scheme,
      vars: {
        "--bg-0": bg0,
        "--bg-1": bg1,
        "--ink": ink,
        "--muted": muted,
        "--line": isDark ? "rgba(231, 229, 228, 0.14)" : "rgba(41, 37, 36, 0.14)",
        "--accent": accent,
        "--accent-2": accent,
        "--link": link || accent,
        "--link-hover": link || accent,
        "--danger": isDark ? "#F87171" : "#B91C1C",
        "--panel": isDark ? "rgba(28, 25, 23, 0.9)" : "rgba(255, 252, 248, 0.88)",
        "--panel-strong": isDark ? "rgba(22, 19, 17, 0.97)" : "rgba(250, 247, 242, 0.97)",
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

  function buildCustomTheme(bg, ink, scheme) {
    const isDark = scheme === "dark";
    const muted = isDark ? "#A8A29E" : "#78716C";
    const accent = isDark ? "#D6A06C" : "#B45309";
    const bg1 = isDark ? "#292524" : "#F3EEE6";
    return packTheme("自定义", isDark ? "dark" : "light", bg, bg1, ink, muted, accent, accent);
  }

  function loadCustomTheme() {
    try {
      const raw = localStorage.getItem(READ_CUSTOM_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      const bg = String(data?.bg || "").trim();
      const ink = String(data?.ink || "").trim();
      const scheme = data?.scheme === "dark" ? "dark" : "light";
      if (!/^#[0-9a-fA-F]{6}$/.test(bg) || !/^#[0-9a-fA-F]{6}$/.test(ink)) return null;
      return buildCustomTheme(bg, ink, scheme);
    } catch (_) {
      return null;
    }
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

  function applyReadTheme(id) {
    const key = id === "custom" || READ_THEMES[id] ? id : "paper";
    const conf = resolveTheme(key);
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
    if (themeHint) {
      themeHint.textContent = `当前：${conf.label} · 可点「更多配色」或大纲底部切换`;
    }
    try {
      localStorage.setItem(READ_THEME_KEY, key);
    } catch (_) {}
  }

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

  function openThemeModal() {
    if (!themeModal) return;
    const cur = resolveTheme(getReadThemeId());
    if (customBg) customBg.value = cur.vars["--bg-0"].slice(0, 7);
    if (customInk) customInk.value = cur.vars["--ink"].slice(0, 7);
    if (customScheme) customScheme.value = cur.scheme === "dark" ? "dark" : "light";
    paintThemeModalGrid();
    themeModal.hidden = false;
    document.body.classList.add("theme-modal-open");
  }

  function closeThemeModal() {
    if (!themeModal) return;
    themeModal.hidden = true;
    document.body.classList.remove("theme-modal-open");
  }

  applyReadTheme(getReadThemeId());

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
    }
  });

  document.getElementById("mr-custom-apply")?.addEventListener("click", (e) => {
    e.preventDefault();
    const bg = String(customBg?.value || "#FAF7F2");
    const ink = String(customInk?.value || "#292524");
    const scheme = customScheme?.value === "dark" ? "dark" : "light";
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
    if (e.key === READ_THEME_KEY && e.newValue) {
      applyReadTheme(e.newValue);
    }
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
    source.fileName = "";
    source.fileMtime = 0;
    source.watchText = "";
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

  async function writeTextToMdmFile(fileName, text) {
    const dir = await getMdmDirHandle();
    if (!dir) throw new Error("无 MDM 库目录权限");
    const ok = await ensureHandlePermission(dir, "readwrite");
    if (!ok) throw new Error("未获得库目录写权限");
    const fh = await dir.getFileHandle(fileName, { create: false });
    await writeTextToHandle(fh, text);
  }

  /**
   * @param {number} index
   * @param {boolean} [wantChecked] 与 DOM 乐观状态对齐；缺省则翻转
   */
  async function toggleTaskInCurrentDoc(index, wantChecked) {
    const MP = window.DevToolsMdmPure;
    if (!MP || typeof MP.setMarkdownTask !== "function") {
      toast("任务切换模块未加载");
      return false;
    }
    let nextChecked = wantChecked;
    if (typeof nextChecked !== "boolean") {
      const flipped = typeof MP.toggleMarkdownTask === "function"
        ? MP.toggleMarkdownTask(source.watchText || "", index)
        : null;
      if (!flipped) {
        toast("未找到对应任务项（可能在代码块内）");
        return false;
      }
      nextChecked = flipped.checked;
    }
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
      } else if (source.kind === "mdm" && source.fileName) {
        // 库文件可能带 front-matter：按同一目标状态写全文件，勿对已翻转内存再 toggle
        let full = set.text;
        try {
          const blob = await readAssetFromMdm(source.fileName);
          if (blob) {
            const disk = await blob.text();
            const diskSet = MP.setMarkdownTask(disk, index, nextChecked);
            if (diskSet) full = diskSet.text;
          }
        } catch (_) {}
        await writeTextToMdmFile(source.fileName, full);
        source.watchText = full;
        try {
          localStorage.setItem(
            LIVE_KEY,
            JSON.stringify({
              id: source.mdmId,
              fileName: source.fileName,
              fileMtime: source.fileMtime || Date.now(),
              text: full,
              title: currentName.replace(/\.(md|markdown|txt)$/i, ""),
              t: Date.now(),
            })
          );
        } catch (_) {}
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
        const text = await f.text();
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
        await openText(text, f.name || currentName, { keepSource: true, preserveScroll: true });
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
      // 正文相同（含自写回 echo）：只同步 mtime，绝不整页重渲
      if (sameMdText(text, source.watchText)) {
        if (mt) source.fileMtime = Math.max(source.fileMtime || 0, mt);
        return false;
      }
      if (shouldIgnoreExternal()) return false;
      applyingLive = true;
      source.fileMtime = mt || Date.now();
      source.watchText = text;
      const name = data.title
        ? `${String(data.title).replace(/\.(md|markdown|txt)$/i, "")}.md`
        : data.fileName || currentName || "from-mdm.md";
      void openText(text, name, { keepSource: true, preserveScroll: true }).finally(() => {
        applyingLive = false;
      });
      toast("检测到外部修改，已重新加载");
      return true;
    } catch (_) {
      return false;
    }
  }

  async function openFromHandle(handle) {
    if (!handle) return;
    try {
      const okRead = await ensureHandlePermission(handle, "read");
      if (!okRead) throw new Error("未获得读文件权限");
      // 尽量一次要到读写，便于勾选任务写回；拒绝则仍可读
      await ensureHandlePermission(handle, "readwrite");
      const file = await handle.getFile();
      source.kind = "handle";
      source.handle = handle;
      source.mdmId = "";
      source.fileName = file.name || "";
      source.fileMtime = file.lastModified || 0;
      const text = await file.text();
      source.watchText = text;
      await openText(text, file.name || "document.md", { keepSource: true });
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
          const [handle] = await window.showOpenFilePicker({
            multiple: false,
            types: [
              {
                description: "Markdown",
                accept: {
                  "text/markdown": [".md", ".markdown"],
                  "text/plain": [".txt"],
                },
              },
            ],
          });
          if (handle) {
            await openFromHandle(handle);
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

  async function getMdmDirHandle() {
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

  async function readBlobFromDirHandle(root, rel) {
    const parts = String(rel || "")
      .split("/")
      .filter((p) => p && p !== ".");
    if (!parts.length || !root) throw new Error("空路径");
    let dir = root;
    for (let i = 0; i < parts.length - 1; i++) {
      dir = await dir.getDirectoryHandle(parts[i]);
    }
    const fh = await dir.getFileHandle(parts[parts.length - 1]);
    return await fh.getFile();
  }

  async function readAssetFromMdm(rel) {
    const dir = await getMdmDirHandle();
    if (dir) {
      try {
        return await readBlobFromDirHandle(dir, rel);
      } catch (_) {
        /* 目录里没有再试 IDB */
      }
    }
    const rec = await mdmIdbGet("assets", rel);
    if (!rec) return null;
    return rec instanceof Blob ? rec : new Blob([rec]);
  }

  async function readAssetFromFileParent(rel) {
    const fh = source.handle;
    if (!fh || typeof fh.getParent !== "function") return null;
    try {
      const parent = await fh.getParent();
      if (!parent) return null;
      return await readBlobFromDirHandle(parent, rel);
    } catch (_) {
      return null;
    }
  }

  async function resolveAssetBlob(rel) {
    const clean = window.DevToolsMdReadPreview?.sanitizeRelPath?.(rel) || String(rel || "").replace(/^\.\//, "");
    if (!clean) return null;
    if (source.kind === "mdm") {
      return await readAssetFromMdm(clean);
    }
    if (source.kind === "handle") {
      return await readAssetFromFileParent(clean);
    }
    // 粘贴 / 无 handle 的 File：没有资源根，无法解析相对路径
    return null;
  }

  async function ensureEngine() {
    if (engine) return engine;
    const API = window.DevToolsMdReadPreview;
    if (!API?.createPreview) throw new Error("预览模块未加载");
    engine = API.createPreview({
      preview: previewEl,
      outline: outlineBody,
      toast,
      resolveAsset: (rel) => resolveAssetBlob(rel),
      onTaskToggle: (index, want) => toggleTaskInCurrentDoc(index, want),
    });
    await engine.ready();
    return engine;
  }

  async function openText(text, name, opts = {}) {
    setError("");
    const src = String(text || "");
    if (!src.trim()) {
      setError("文件为空");
      return;
    }
    if (!opts.keepSource) clearWatchSource();
    currentName = String(name || "document.md").replace(/^.*[\\/]/, "") || "document.md";
    if (!source.fileName) source.fileName = currentName;
    document.title = `${currentName} · MD 阅读`;
    if (titleEl) titleEl.textContent = currentName.replace(/\.(md|markdown|txt)$/i, "") || currentName;
    showDocUi(true);
    const keepScroll = Boolean(opts.preserveScroll);
    const y = keepScroll ? getScrollY() : 0;
    try {
      const eng = await ensureEngine();
      eng.setResolveAsset?.((rel) => resolveAssetBlob(rel));
      eng.setOnTaskToggle?.((index, want) => toggleTaskInCurrentDoc(index, want));
      await eng.render(src);
      if (keepScroll) {
        setScrollY(y);
        requestAnimationFrame(() => setScrollY(y));
      }
      if (!opts.skipPersist) schedulePersistSession();
    } catch (err) {
      setError(err?.message || String(err));
      showDocUi(false);
    }
  }

  async function openFile(file, opts = {}) {
    if (!file) return;
    const name = file.name || "document.md";
    if (!/\.(md|markdown|txt)$/i.test(name) && !/^text\//i.test(file.type || "")) {
      setError("请选择 Markdown / 纯文本文件");
      return;
    }
    const text = await file.text();
    if (!opts.keepSource) {
      // <input>/无 handle：无法再读盘，清掉跟盘源
      clearWatchSource();
      source.kind = "blob";
      source.fileName = name;
      source.fileMtime = file.lastModified || 0;
      source.watchText = text;
    }
    await openText(text, name, { keepSource: true });
  }

  fileInput?.addEventListener("change", () => {
    const f = fileInput.files?.[0];
    if (f) void openFile(f);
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
      clearWatchSource();
      await openText(text, "clipboard.md");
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
    clearWatchSource();
    void openText(text, "clipboard.md");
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
    void (async () => {
      const items = e.dataTransfer?.items;
      if (items?.length) {
        for (const it of items) {
          if (it.kind !== "file") continue;
          try {
            if (typeof it.getAsFileSystemHandle === "function") {
              const h = await it.getAsFileSystemHandle();
              if (h?.kind === "file") {
                const name = h.name || "";
                if (/\.(md|markdown|txt)$/i.test(name) || !name) {
                  await openFromHandle(h);
                  return;
                }
              }
            }
          } catch (_) {}
        }
      }
      const f = [...(e.dataTransfer?.files || [])].find(
        (x) => /\.(md|markdown|txt)$/i.test(x.name) || /^text\//i.test(x.type || "")
      );
      if (!f) {
        setError("请拖入一个 .md / .txt 文件");
        return;
      }
      void openFile(f);
    })();
  });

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

  function consumeHandoff() {
    const handoff = takeHandoff();
    if (!handoff) return false;
    const id = String(handoff.id || "");
    source.kind = id ? "mdm" : "blob";
    source.handle = null;
    source.mdmId = id;
    source.fileName = String(handoff.fileName || "") || (handoff.title ? `${handoff.title}.md` : "");
    source.fileMtime = Number(handoff.fileMtime) || Number(handoff.t) || Date.now();
    source.watchText = String(handoff.text ?? "");
    // 新交接：允许重新探测 MDM 文件夹权限
    mdmDirHandleTried = false;
    mdmDirHandleCache = null;
    void (async () => {
      // 优先读库里最新全文，刷新/勾选写回才准
      if (source.kind === "mdm" && source.fileName) {
        try {
          const blob = await readAssetFromMdm(source.fileName);
          if (blob) {
            const disk = await blob.text();
            if (disk.trim()) {
              source.watchText = disk;
              try {
                const f = blob;
                source.fileMtime = f.lastModified || source.fileMtime;
              } catch (_) {}
            }
          }
        } catch (_) {}
      }
      await openText(source.watchText, source.fileName || (handoff.title ? `${handoff.title}.md` : "from-mdm.md"), {
        keepSource: true,
      });
      if (source.kind === "mdm") startExternalWatch();
    })();
    return true;
  }

  async function restoreSession() {
    if (isFreshLaunch || allowHandoff) {
      if (isFreshLaunch) await clearSession();
      return false;
    }
    let sess = null;
    try {
      sess = await sessionIdbGet(SESSION_KEY);
    } catch (_) {
      return false;
    }
    if (!sess || !sess.kind) return false;
    mdmDirHandleTried = false;
    mdmDirHandleCache = null;
    try {
      if (sess.kind === "handle" && sess.handle) {
        const ok = await ensureHandlePermission(sess.handle, "read");
        if (!ok) {
          toast("请重新打开文件以恢复阅读（需授权）");
          return false;
        }
        await openFromHandle(sess.handle);
        toast("已恢复并加载文件最新内容");
        return true;
      }
      if (sess.kind === "mdm" && (sess.mdmId || sess.fileName)) {
        source.kind = "mdm";
        source.handle = null;
        source.mdmId = String(sess.mdmId || "");
        source.fileName = String(sess.fileName || sess.name || "");
        source.fileMtime = Number(sess.fileMtime) || 0;
        source.watchText = String(sess.text || "");
        // 刷新：尽量读盘最新
        if (source.fileName) {
          try {
            const blob = await readAssetFromMdm(source.fileName);
            if (blob) {
              source.watchText = await blob.text();
              source.fileMtime = blob.lastModified || Date.now();
            }
          } catch (_) {}
        }
        // live 键若更新则覆盖
        tryApplyLiveFromStore();
        if (!source.watchText.trim()) return false;
        await openText(source.watchText, source.fileName || sess.name || "from-mdm.md", {
          keepSource: true,
        });
        startExternalWatch();
        toast("已恢复并加载最新内容");
        return true;
      }
      if (sess.kind === "blob" && sess.text) {
        source.kind = "blob";
        source.handle = null;
        source.mdmId = "";
        source.fileName = String(sess.fileName || sess.name || "document.md");
        source.fileMtime = Number(sess.fileMtime) || 0;
        source.watchText = String(sess.text || "");
        await openText(source.watchText, source.fileName, { keepSource: true });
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

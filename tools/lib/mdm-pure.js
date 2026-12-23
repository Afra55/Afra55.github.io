(() => {
  "use strict";

  /** 文件名 slug：去掉非法字符，空白转 -，限长 */
  function slugify(name, fallback = "doc") {
    const s = String(name || "")
      .trim()
      .replace(/[\\/:*?"<>|]+/g, " ")
      .replace(/\s+/g, "-")
      .replace(/^[.\-]+|[.\-]+$/g, "")
      .slice(0, 60);
    return s || fallback;
  }

  /**
   * 把「导入用的文件夹名」规整成可用标签名。
   * 保留可读性（空格/中文/emoji），只去掉会捣乱的控制符与路径非法字符。
   * @returns {string} 空串表示不可用
   */
  function normalizeImportFolderTagName(raw, opts) {
    const o = opts || {};
    const defaultName = String(o.defaultTagName || "默认");
    let s = String(raw || "");
    try {
      s = s.normalize("NFKC");
    } catch (_) {}
    s = s.replace(/[\u0000-\u001f\u007f]/g, "");
    s = s.replace(/[\u200b-\u200d\ufeff]/g, "");
    // 路径/文件名非法符 → 空格；勿整段丢掉
    s = s.replace(/[\\/:*?"<>|]+/g, " ");
    s = s.replace(/\s+/g, " ").trim();
    // Windows 尾点/尾空格；开头的 . 与 #
    s = s.replace(/^[.#\s]+/, "").replace(/[.\s]+$/g, "").trim();
    if (!s || s === "." || s === "..") return "";
    if (s.length > 48) s = s.slice(0, 48).replace(/\s+$/g, "");
    if (!s) return "";
    // 设备保留名整词时加后缀，避免个别系统怪异
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(s)) s = `${s}_文件夹`;
    // 「默认」是系统固定标签，导入文件夹勿抢占
    if (s === defaultName) s = `${defaultName}文件夹`;
    return s;
  }

  /**
   * 从 webkitRelativePath / __relPath 取导入根文件夹名并规整为标签。
   * 仅当路径至少两段（文件夹/文件）时才有文件夹名；单文件导入返回 ""。
   */
  function folderTagFromRelPath(relPath, opts) {
    const rel = String(relPath || "")
      .replace(/\\/g, "/")
      .replace(/^\/+/, "");
    if (!rel) return "";
    const parts = rel.split("/").filter((p) => p && p !== "." && p !== "..");
    if (parts.length < 2) return "";
    return normalizeImportFolderTagName(parts[0], opts);
  }

  /** 库内扫描 / 导入时跳过的系统目录名（大小写不敏感） */
  const MDM_SKIP_SCAN_DIRS = new Set([
    ".trash",
    ".history",
    "assets",
    ".git",
    "node_modules",
    ".obsidian",
    ".cursor",
    "__macosx",
  ]);

  /** 重新扫描默认最大深度（根=0）；防异常深链 */
  const MDM_RESCAN_MAX_DEPTH = 32;

  function isMdmSkippedScanDir(name) {
    const n = String(name || "").trim().toLowerCase();
    return Boolean(n) && MDM_SKIP_SCAN_DIRS.has(n);
  }

  function isMdmMarkdownFileName(name, indexFile) {
    const n = String(name || "");
    if (!n || (indexFile && n === indexFile)) return false;
    return /\.(md|markdown)$/i.test(n);
  }

  /**
   * 导入相对路径是否应跳过：根文件夹名之后的任一目录段属于系统目录。
   * webkitRelativePath 形如 `选中夹/子/a.md`，首段是选中夹名，不当作跳过目录。
   */
  function shouldSkipImportRelPath(relPath) {
    const parts = String(relPath || "")
      .replace(/\\/g, "/")
      .replace(/^\/+/, "")
      .split("/")
      .filter((p) => p && p !== "." && p !== "..");
    if (parts.length < 2) return false;
    // 中间目录段（不含根夹名、不含文件名）
    return parts.slice(1, -1).some((p) => isMdmSkippedScanDir(p));
  }

  /**
   * 把相对路径规整为 posix 段；拒绝穿越。空 / 非法返回 null。
   * @returns {string[]|null}
   */
  function splitSafeRelParts(relPath) {
    const parts = String(relPath || "")
      .replace(/\\/g, "/")
      .replace(/^\/+/, "")
      .split("/")
      .filter((p) => p && p !== ".");
    if (!parts.length) return null;
    if (parts.some((p) => p === ".." || p.includes("\0"))) return null;
    return parts;
  }

  /** .history 子目录名：斜杠换成 __，避免嵌套文档炸目录 API */
  function histDirKeyFromFileName(fileName) {
    const parts = splitSafeRelParts(fileName);
    if (!parts) return "";
    return parts.join("__");
  }

  /**
   * 从「虚拟目录条目」收集 .md 相对路径（供单测；浏览器侧用 File System Access 递归）。
   * entries: [{ name, kind: "file"|"directory", children? }]
   */
  function collectMdRelPaths(entries, opts) {
    const o = opts || {};
    const indexFile = o.indexFile || "mdindex.json";
    const maxDepth = Number.isFinite(o.maxDepth) ? o.maxDepth : MDM_RESCAN_MAX_DEPTH;
    const out = [];
    const walk = (list, prefix, depth) => {
      if (!Array.isArray(list) || depth > maxDepth) return;
      for (const ent of list) {
        if (!ent || !ent.name) continue;
        const name = String(ent.name);
        if (ent.kind === "file") {
          if (isMdmMarkdownFileName(name, indexFile)) {
            out.push(prefix ? `${prefix}/${name}` : name);
          }
        } else if (ent.kind === "directory") {
          if (isMdmSkippedScanDir(name)) continue;
          walk(ent.children || [], prefix ? `${prefix}/${name}` : name, depth + 1);
        }
      }
    };
    walk(entries || [], "", 0);
    return out;
  }

  /** 解析 YAML front-matter（title/tags；head=原始头部） */
  function parseFrontMatter(text) {
    const m = String(text || "").match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
    if (!m) return { title: "", tags: [], body: text, head: "" };
    const head = m[1];
    const body = m[2];
    let title = "";
    let tags = [];
    const clean = (v) => String(v).trim().replace(/^["']|["']$/g, "");
    const lines = head.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const mm = lines[i].match(/^([A-Za-z_-]+):\s*(.*)$/);
      if (!mm) continue;
      const key = mm[1].toLowerCase();
      const val = mm[2].trim();
      if (key === "title") title = clean(val);
      else if (key === "tags" || key === "tag") {
        if (val) {
          // 行内：tags: [a, b] / tags: a, b / tags: a
          tags = val
            .replace(/^\[|\]$/g, "")
            .split(/[,，]/)
            .map(clean)
            .filter(Boolean);
        } else {
          // 多行 YAML 列表：tags:\n  - a\n  - b
          const list = [];
          for (let j = i + 1; j < lines.length; j += 1) {
            const li = lines[j].match(/^\s*-\s+(.*)$/);
            if (!li) break;
            const v = clean(li[1]);
            if (v) list.push(v);
            i = j;
          }
          tags = list;
        }
      }
    }
    return { title, tags, body, head };
  }

  function isRelativeRef(v) {
    return Boolean(v) && !/^(https?:|data:|blob:|#|mailto:|tel:|\/\/)/i.test(v);
  }

  /**
   * 规范化本地资源相对路径；拒绝穿越 / 绝对盘符 / 空段。
   * 返回 posix 相对路径，或 null（不可写入）。
   */
  function sanitizeRelPath(ref) {
    let s = String(ref || "").trim().replace(/\\/g, "/");
    if (!s) return null;
    // 去掉 query / hash（Markdown 里偶发）
    s = s.replace(/[?#].*$/, "");
    if (!s || !isRelativeRef(s)) return null;
    if (/^[a-zA-Z]:/.test(s)) return null; // Windows 盘符
    s = s.replace(/^\.\//, "").replace(/^\/+/, "");
    const parts = s.split("/").filter((p) => p && p !== ".");
    if (!parts.length) return null;
    if (parts.some((p) => p === ".." || p.includes("\0"))) return null;
    // 文件名禁止控制字符与 Windows 保留符
    const base = parts[parts.length - 1];
    if (/[\u0000-\u001f<>:"|?*]/.test(base)) return null;
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(base)) return null;
    return parts.join("/");
  }

  /**
   * 导入前校验 Markdown 文本：必须是字符串、非二进制、可解析。
   * 返回 { ok, text, title, body, head, tags, error }；ok=false 时 error 为可读原因。
   */
  function validateImportMarkdown(raw, opts) {
    const o = opts || {};
    const fileName = String(o.fileName || o.name || "").trim();
    if (raw == null) {
      return { ok: false, text: "", title: "", body: "", head: "", tags: [], error: "转换结果为空" };
    }
    if (typeof raw !== "string") {
      return { ok: false, text: "", title: "", body: "", head: "", tags: [], error: "转换结果不是文本" };
    }
    let text = raw;
    // 去 BOM（readTextSmart 已处理多数情况，这里兜底）
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    // 空文件允许导入为空白文
    if (!text.length) {
      const titleFallback = fileName.replace(/\.[^.]+$/, "") || "未命名";
      return { ok: true, text: "", title: titleFallback, body: "", head: "", tags: [], error: "" };
    }
    // 含 NUL → 几乎肯定是二进制误标成 .md
    if (text.includes("\0")) {
      return {
        ok: false,
        text: "",
        title: "",
        body: "",
        head: "",
        tags: [],
        error: "文件含二进制内容，无法作为 Markdown 导入",
      };
    }
    // 抽样：前 4KB 若控制字符占比过高，拒收
    const sample = text.slice(0, 4096);
    let ctrl = 0;
    for (let i = 0; i < sample.length; i += 1) {
      const c = sample.charCodeAt(i);
      if (c < 9 || (c > 13 && c < 32)) ctrl += 1;
    }
    if (sample.length >= 64 && ctrl / sample.length > 0.05) {
      return {
        ok: false,
        text: "",
        title: "",
        body: "",
        head: "",
        tags: [],
        error: "文件不像文本 Markdown（控制字符过多）",
      };
    }
    const fm = parseFrontMatter(text);
    const titleFromFile = fileName.replace(/\.[^.]+$/, "");
    const title = String(fm.title || titleFromFile || "未命名").trim() || "未命名";
    // 标题净化：去掉路径分隔与控制符，避免写文件名炸掉
    const safeTitle = title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim() || "未命名";
    return {
      ok: true,
      text,
      title: safeTitle,
      body: fm.body,
      head: fm.head || "",
      tags: Array.isArray(fm.tags) ? fm.tags : [],
      error: "",
    };
  }

  /** 收集正文里引用的本地资源相对路径（图片 / 普通链接 / src·href，去重） */
  function collectRefs(text) {
    const refs = new Set();
    const s = String(text || "");
    const patterns = [
      /!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, // 图片
      /(?<!!)\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, // 普通链接（附件）
      /(?:src|href)\s*=\s*["']([^"']+)["']/gi, // HTML 媒体/链接
    ];
    for (const re of patterns) {
      let m;
      while ((m = re.exec(s))) {
        const clean = sanitizeRelPath(m[1]);
        if (clean) refs.add(clean);
      }
    }
    return [...refs];
  }

  /** 解析光标所在行的 Markdown 表格 → {start,end,grid,cols}；不在表格内返回 null */
  function parseTableAt(lines, idx) {
    const isRow = (l) => /^\s*\|.*\|\s*$/.test(String(l || ""));
    const isSep = (l) => /^\s*\|[\s:|-]+\|\s*$/.test(String(l || "")) && /-/.test(String(l));
    if (!isRow(lines[idx]) && !isRow(lines[idx - 1]) && !isRow(lines[idx + 1])) return null;
    let start = isRow(lines[idx]) ? idx : isRow(lines[idx + 1]) ? idx + 1 : idx - 1;
    let end = start;
    while (start > 0 && isRow(lines[start - 1])) start--;
    while (end < lines.length - 1 && isRow(lines[end + 1])) end++;
    const grid = [];
    let align = [];
    for (let i = start; i <= end; i++) {
      if (isSep(lines[i])) {
        align = String(lines[i])
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => {
            const t = c.trim();
            const l = t.startsWith(":");
            const r = t.endsWith(":");
            if (l && r) return "center";
            if (r) return "right";
            if (l) return "left";
            return "";
          });
        continue;
      }
      const cells = String(lines[i])
        .trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((c) => c.trim());
      grid.push(cells);
    }
    if (!grid.length) return null;
    const cols = Math.max(...grid.map((r) => r.length));
    for (const r of grid) while (r.length < cols) r.push("");
    return { start, end, grid, cols, align };
  }

  /**
   * 由二维数组生成 Markdown 表格。
   * opts.header !== false 时首行作为表头；否则表头留空、首行降为正文。
   * opts.align 为每列对齐："" | "left" | "center" | "right"。
   */
  function buildTable(grid, opts) {
    if (!grid || !grid.length) return "";
    const o = opts || {};
    const align = Array.isArray(o.align) ? o.align : [];
    const header = o.header !== false;
    const cols = Math.max(...grid.map((r) => r.length), 1);
    const pad = (r) => {
      const c = [...r];
      while (c.length < cols) c.push("");
      return c;
    };
    const sep = (i) => {
      const a = align[i] || "";
      if (a === "center") return ":---:";
      if (a === "right") return "---:";
      if (a === "left") return ":---";
      return "---";
    };
    const rows = grid.map(pad);
    const sepRow = `| ${Array.from({ length: cols }, (_, i) => sep(i)).join(" | ")} |`;
    const out = [];
    if (header) {
      out.push(`| ${rows[0].join(" | ")} |`, sepRow);
      for (let i = 1; i < rows.length; i++) out.push(`| ${rows[i].join(" | ")} |`);
    } else {
      out.push(`| ${Array.from({ length: cols }, () => "").join(" | ")} |`, sepRow);
      for (const r of rows) out.push(`| ${r.join(" | ")} |`);
    }
    return out.join("\n");
  }

  /**
   * 文档改名后，把其它正文里指向 oldName 的引用改成 newName。
   * 覆盖 Markdown 链接/图片（含 <...> 与 #锚点、可选标题）与 HTML href/src。
   * 返回 { text, count }；count 为替换处数。
   */
  function replaceDocRefs(text, oldName, newName) {
    const s = String(text || "");
    const from = String(oldName || "");
    const to = String(newName || "");
    if (!from || !to || from === to) return { text: s, count: 0 };
    let count = 0;
    const swap = (target) => {
      const parts = String(target).split("#");
      const pathPart = parts[0];
      const hash = parts.length > 1 ? parts.slice(1).join("#") : "";
      const base = pathPart.split("/").pop();
      if (base !== from) return null;
      count++;
      const dir = pathPart.slice(0, pathPart.length - base.length);
      return `${dir}${to}${hash ? `#${hash}` : ""}`;
    };
    let out = s.replace(
      /(\]\(\s*)(<)?([^)\s>]+)(>)?(\s+(?:"[^"]*"|'[^']*'))?(\s*\))/g,
      (m, pre, lt, tgt, gt, title, post) => {
        const r = swap(tgt);
        return r == null ? m : `${pre}${lt || ""}${r}${gt || ""}${title || ""}${post}`;
      }
    );
    out = out.replace(/(\b(?:href|src)\s*=\s*)(["'])([^"']+)\2/gi, (m, pre, q, tgt) => {
      const r = swap(tgt);
      return r == null ? m : `${pre}${q}${r}${q}`;
    });
    return { text: out, count };
  }

  /** 解析搜索串：支持 tag:xxx（也接受 标签:），返回 { q, tags } */
  function parseSearch(raw) {
    const s = String(raw || "").trim();
    const tags = [];
    const rest = s
      .replace(/(^|\s)(tag|标签):("[^"]*"|\S+)/gi, (m, sp, kind, val) => {
        const v = String(val).replace(/^"|"$/g, "").toLowerCase();
        if (!v) return sp;
        tags.push(v);
        return sp;
      })
      .trim();
    return { q: rest.toLowerCase(), tags };
  }

  /** 拼出文档在所选文件夹里的完整路径（dir 可为 Windows 或 POSIX 风格；支持子路径 fileName） */
  function joinDocPath(dir, fileName) {
    const base = String(dir || "").trim().replace(/[\\/]+$/, "");
    const name = String(fileName || "").trim().replace(/^[\\/]+/, "");
    if (!base || !name) return "";
    const sep = base.includes("\\") ? "\\" : "/";
    const rel = sep === "\\" ? name.replace(/\//g, "\\") : name.replace(/\\/g, "/");
    return `${base}${sep}${rel}`;
  }

  /**
   * lightbox 活 SVG：点在文字相关节点上则不拖动画布（留给划词/双击选词）。
   * @param {string} tagName
   * @param {boolean} [insideForeignObject]
   */
  function isMermaidSvgTextHit(tagName, insideForeignObject) {
    const tag = String(tagName || "").toLowerCase();
    if (tag === "text" || tag === "tspan" || tag === "textpath" || tag === "foreignobject") return true;
    return Boolean(insideForeignObject);
  }

  /** 比较用：去 BOM、统一换行，避免自写回后 CRLF≠LF 误判为外部修改 */
  function normalizeMdText(text) {
    return String(text ?? "")
      .replace(/^\uFEFF/, "")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n");
  }

  /**
   * 把正文里第 index 个任务复选框设为 checked（0-based）。
   * 跳过 fenced 代码块，避免 ``` 里的 `- [ ]` 抢序号。
   * @returns {{ text: string, checked: boolean, index: number, at: number, changed: boolean } | null}
   */
  function setMarkdownTask(text, index, checked) {
    const src = String(text ?? "");
    const want = Number(index);
    if (!Number.isFinite(want) || want < 0) return null;
    const nextChecked = Boolean(checked);
    const lines = src.split("\n");
    let inFence = false;
    let fenceMark = "";
    let seen = 0;
    let pos = 0;
    const re = /^(\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\](.*)$/;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const fence = /^\s*(```|~~~)/.exec(line);
      if (fence) {
        const mark = fence[1];
        if (!inFence) {
          inFence = true;
          fenceMark = mark;
        } else if (line.trim().startsWith(fenceMark)) {
          inFence = false;
          fenceMark = "";
        }
        pos += line.length + 1;
        continue;
      }
      if (!inFence) {
        const m = re.exec(line);
        if (m) {
          if (seen === want) {
            const curChecked = String(m[2]).toLowerCase() === "x";
            const at = pos + m[1].length + 1;
            if (curChecked === nextChecked) {
              return {
                text: src,
                checked: nextChecked,
                index: want,
                at,
                changed: false,
              };
            }
            const mark = nextChecked ? "x" : " ";
            lines[i] = `${m[1]}[${mark}]${m[3]}`;
            return {
              text: lines.join("\n"),
              checked: nextChecked,
              index: want,
              at,
              changed: true,
            };
          }
          seen += 1;
        }
      }
      pos += line.length + 1;
    }
    return null;
  }

  /**
   * 切换正文里第 index 个任务复选框（0-based）。
   * @returns {{ text: string, checked: boolean, index: number, at: number, changed: boolean } | null}
   */
  function toggleMarkdownTask(text, index) {
    const src = String(text ?? "");
    const want = Number(index);
    if (!Number.isFinite(want) || want < 0) return null;
    const lines = src.split("\n");
    let inFence = false;
    let fenceMark = "";
    let seen = 0;
    const re = /^(\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\](.*)$/;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const fence = /^\s*(```|~~~)/.exec(line);
      if (fence) {
        const mark = fence[1];
        if (!inFence) {
          inFence = true;
          fenceMark = mark;
        } else if (line.trim().startsWith(fenceMark)) {
          inFence = false;
          fenceMark = "";
        }
        continue;
      }
      if (inFence) continue;
      const m = re.exec(line);
      if (!m) continue;
      if (seen === want) {
        const nextChecked = String(m[2]).toLowerCase() !== "x";
        return setMarkdownTask(src, want, nextChecked);
      }
      seen += 1;
    }
    return null;
  }

  /**
   * 非 inert 挂载点：modal `<dialog open>` 会把 body 设为 inert。
   * - `<a download>` 挂 body 再 click → 静默失败
   * - html2canvas 挂 body → 常永久挂起（「导出中」卡住）
   * 须挂进打开的 dialog。
   * @param {Document} [doc]
   * @returns {Element}
   */
  function downloadAnchorHost(doc) {
    const d = doc || (typeof document !== "undefined" ? document : null);
    if (!d) return null;
    return d.querySelector("dialog[open]") || d.body || null;
  }

  /** @deprecated 同 downloadAnchorHost；语义更贴截图挂载 */
  function offscreenCaptureHost(doc) {
    return downloadAnchorHost(doc);
  }

  /**
   * Promise 超时；用于 html2canvas 等可能永不 resolve 的路径。
   * @param {Promise<any>} promise
   * @param {number} [ms=20000]
   * @param {string} [label]
   */
  function withTimeout(promise, ms, label) {
    const t = Math.max(1, Number(ms) || 20000);
    const msg = String(label || `操作超时（${t}ms）`);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(msg)), t);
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

  /**
   * 导出截图背景：与预览舞台一致；JPEG / 半透明则叠到 fallback 成不透明色。
   * @param {string} cssColor getComputedStyle(...).backgroundColor
   * @param {string} [mime="image/png"]
   * @param {string} [fallback="#ffffff"]
   * @returns {string}
   */
  function captureBackgroundColor(cssColor, mime, fallback = "#ffffff") {
    const fb = String(fallback || "#ffffff");
    const s = String(cssColor || "").trim();
    if (!s || s === "transparent" || s === "rgba(0, 0, 0, 0)") return fb;
    const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) return s;
    const r0 = Number(m[1]);
    const g0 = Number(m[2]);
    const b0 = Number(m[3]);
    const a = m[4] === undefined ? 1 : Number(m[4]);
    if (!(a > 0)) return fb;
    if (a >= 0.999) return `rgb(${Math.round(r0)}, ${Math.round(g0)}, ${Math.round(b0)})`;
    let fr = 255;
    let fg = 255;
    let fbB = 255;
    const hex = fb.match(/^#([0-9a-f]{6})$/i);
    if (hex) {
      const n = parseInt(hex[1], 16);
      fr = (n >> 16) & 255;
      fg = (n >> 8) & 255;
      fbB = n & 255;
    }
    const r = Math.round(r0 * a + fr * (1 - a));
    const g = Math.round(g0 * a + fg * (1 - a));
    const b = Math.round(b0 * a + fbB * (1 - a));
    return `rgb(${r}, ${g}, ${b})`;
  }

  /**
   * html2canvas 不认 color()/oklch/color-mix 计算值。画布 fillStyle 能把它们收成 #rrggbb / rgba()。
   * @param {string} value
   * @returns {string}
   */
  function normalizeCssColorForCapture(value) {
    const s = String(value || "").trim();
    if (!s) return "";
    const srgb = s.match(
      /^color\(\s*srgb\s+([^\s/]+)\s+([^\s/]+)\s+([^\s/]+)(?:\s*\/\s*([^\s)]+))?\s*\)$/i
    );
    if (srgb) {
      const ch = (x) => {
        const n = String(x || "").trim();
        if (n.endsWith("%")) return Math.max(0, Math.min(255, Math.round(parseFloat(n) * 2.55)));
        const f = parseFloat(n);
        if (!Number.isFinite(f)) return 0;
        return Math.max(0, Math.min(255, Math.round(f <= 1 ? f * 255 : f)));
      };
      const r = ch(srgb[1]);
      const g = ch(srgb[2]);
      const b = ch(srgb[3]);
      let a = 1;
      if (srgb[4] != null) {
        const t = String(srgb[4]).trim();
        a = t.endsWith("%") ? parseFloat(t) / 100 : parseFloat(t);
        if (!Number.isFinite(a)) a = 1;
      }
      if (!(a > 0)) return "rgba(0, 0, 0, 0)";
      if (a >= 0.999) return `rgb(${r}, ${g}, ${b})`;
      return `rgba(${r}, ${g}, ${b}, ${Math.round(a * 1000) / 1000})`;
    }
    if (!/color\(|oklch|oklab|\blab\(|\blch\(|hwb\(|color-mix\(/i.test(s)) return s;
    try {
      if (typeof document === "undefined") return s;
      const c = document.createElement("canvas");
      c.width = 1;
      c.height = 1;
      const ctx = c.getContext("2d");
      if (!ctx) return s;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "#010203";
      ctx.fillStyle = s;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      const a = Math.round((d[3] / 255) * 1000) / 1000;
      if (a >= 0.999) return `rgb(${d[0]}, ${d[1]}, ${d[2]})`;
      return `rgba(${d[0]}, ${d[1]}, ${d[2]}, ${a})`;
    } catch (_) {
      return s;
    }
  }

  /**
   * html2canvas 离屏 + foreignObject 时常「成功」但整图透明/单色空图。
   * 抽样：几乎全透明，或可见像素只有一种颜色 → 视为空图，调用方应换路径重试。
   * @param {HTMLCanvasElement|{ width:number, height:number, getContext?:Function }} canvas
   * @returns {boolean}
   */
  function canvasLooksEmpty(canvas) {
    if (!canvas) return true;
    const w = Number(canvas.width) || 0;
    const h = Number(canvas.height) || 0;
    if (w < 2 || h < 2) return true;
    let ctx = null;
    try {
      ctx = typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
    } catch (_) {
      return false;
    }
    if (!ctx || typeof ctx.getImageData !== "function") return false;
    let data;
    try {
      data = ctx.getImageData(0, 0, w, h).data;
    } catch (_) {
      return false;
    }
    if (!data || !data.length) return true;
    const total = w * h;
    // 全图扫描：细线表格/箭头不能被大步长漏掉
    const stride = total > 4_000_000 ? 2 : 1;
    let sampled = 0;
    let transparent = 0;
    let first = -1;
    let varied = false;
    for (let p = 0; p < total; p += stride) {
      const i = p * 4;
      const a = data[i + 3];
      sampled += 1;
      if (a < 12) {
        transparent += 1;
        continue;
      }
      const key = ((data[i] & 255) << 24) | ((data[i + 1] & 255) << 16) | ((data[i + 2] & 255) << 8) | (a & 255);
      if (first < 0) first = key;
      else if (key !== first) varied = true;
    }
    if (!sampled) return true;
    if (transparent / sampled > 0.98) return true;
    if (!varied) return true;
    return false;
  }

  /**
   * lightbox dialog 常带 data-html2canvas-ignore（避免整页导出拍到弹层）。
   * 截图节点若挂在 dialog 内，克隆文档时整棵会被跳过 → 图片格式导出空白/失败；
   * 截图前临时摘掉祖先上的 ignore，结束后还原。
   * @param {Element|null} fromEl
   * @returns {() => void} restore
   */
  function suspendHtml2CanvasIgnore(fromEl) {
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
      for (const el of stripped) {
        try {
          el.setAttribute("data-html2canvas-ignore", "true");
        } catch (_) {}
      }
    };
  }

  /** 去掉 SVG 的 XML 声明，便于作为 HTML 片段 innerHTML（html2canvas 离屏挂载） */
  function stripXmlDeclaration(markup) {
    return String(markup || "").replace(/^\s*<\?xml[^?]*\?>\s*/i, "");
  }

  /**
   * 从图片 src / 资源路径猜下载文件名（保留扩展名）。
   * @param {string} src
   * @param {string} [fallback="image.png"]
   */
  function guessImageDownloadName(src, fallback = "image.png") {
    const fb = String(fallback || "image.png") || "image.png";
    const s = String(src || "").trim();
    if (!s) return fb;
    if (/^data:/i.test(s)) {
      const m = s.match(/^data:image\/([a-z0-9.+-]+);/i);
      const sub = (m?.[1] || "png").toLowerCase().replace("+xml", "").replace("jpeg", "jpg");
      const ext = sub === "svg" ? "svg" : sub === "jpg" ? "jpg" : sub === "webp" ? "webp" : sub === "gif" ? "gif" : "png";
      return `image.${ext}`;
    }
    try {
      const path = s.split(/[?#]/)[0] || "";
      const base = path.split("/").pop() || "";
      if (base && /\.[a-z0-9]{1,8}$/i.test(base)) {
        return base.replace(/[^\w\u4e00-\u9fff.-]+/g, "_") || fb;
      }
    } catch (_) {}
    return fb;
  }

  /**
   * Mermaid/SVG 导出尺寸：优先 viewBox / 绝对宽高，勿被 width=100% 的屏上缩略尺寸压扁。
   * @param {{viewBoxW?:number,viewBoxH?:number,attrW?:string,attrH?:string,baseW?:number,baseH?:number,rectW?:number,rectH?:number}} input
   */
  function measureSvgExportSize(input) {
    const o = input || {};
    let w = Number(o.viewBoxW) || 0;
    let h = Number(o.viewBoxH) || 0;
    const attrW = String(o.attrW || "");
    const attrH = String(o.attrH || "");
    const pct = /%/.test(attrW) || /%/.test(attrH);
    if ((!w || !h) && !pct) {
      w = Number(o.baseW) || 0;
      h = Number(o.baseH) || 0;
    }
    if (!w || !h) {
      w = Number(o.rectW) || 0;
      h = Number(o.rectH) || 0;
    }
    if (!w || !h || !Number.isFinite(w) || !Number.isFinite(h)) {
      w = 800;
      h = 600;
    }
    return { w: Math.max(1, w), h: Math.max(1, h) };
  }

  const api = {
    slugify,
    normalizeImportFolderTagName,
    folderTagFromRelPath,
    MDM_SKIP_SCAN_DIRS,
    MDM_RESCAN_MAX_DEPTH,
    isMdmSkippedScanDir,
    isMdmMarkdownFileName,
    shouldSkipImportRelPath,
    splitSafeRelParts,
    histDirKeyFromFileName,
    collectMdRelPaths,
    parseFrontMatter,
    isRelativeRef,
    sanitizeRelPath,
    validateImportMarkdown,
    collectRefs,
    parseTableAt,
    buildTable,
    replaceDocRefs,
    parseSearch,
    joinDocPath,
    isMermaidSvgTextHit,
    downloadAnchorHost,
    offscreenCaptureHost,
    withTimeout,
    captureBackgroundColor,
    canvasLooksEmpty,
    normalizeCssColorForCapture,
    suspendHtml2CanvasIgnore,
    stripXmlDeclaration,
    guessImageDownloadName,
    measureSvgExportSize,
    normalizeMdText,
    setMarkdownTask,
    toggleMarkdownTask,
  };
  if (typeof window !== "undefined") window.DevToolsMdmPure = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();

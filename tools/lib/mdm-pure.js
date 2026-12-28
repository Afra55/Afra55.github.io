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

  /** 导入时连资源也不要的目录；assets/ 里的 .md 不当文档，但图片必须跟着走 */
  function isMdmSkippedAssetDir(name) {
    return isMdmSkippedScanDir(name) && String(name || "").trim().toLowerCase() !== "assets";
  }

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

  /** 导入时该文件能否当「被引用的资源」：只挡 .trash/.git 等，放行 assets/ */
  function shouldSkipImportAsset(relPath) {
    const parts = String(relPath || "").replace(/\\/g, "/").split("/").filter((p) => p && p !== ".");
    return parts.slice(1, -1).some((p) => isMdmSkippedAssetDir(p));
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

  /** 渲染后的 src/href 会被百分号编码（中文、空格）：读文件前还原；坏编码原样返回 */
  function decodeRef(ref) {
    const s = String(ref || "");
    try {
      return decodeURIComponent(s);
    } catch (_) {
      return s;
    }
  }

  /** 写回 Markdown 目标时，只编码会截断语法的字符，中文保持可读 */
  function encodeRefPath(path) {
    return String(path || "")
      .replace(/%(?=[0-9a-f]{2})/gi, "%25")
      .replace(/[\s()<>"#?]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
  }

  function dirOfPath(path) {
    const s = String(path || "").replace(/\\/g, "/").replace(/^\/+/, "");
    const i = s.lastIndexOf("/");
    return i >= 0 ? s.slice(0, i) : "";
  }

  function baseOfPath(path) {
    return String(path || "").replace(/\\/g, "/").split("/").pop() || "";
  }

  /** 从 dir 出发归一相对路径（支持 ..）；越过库根或为空返回 null */
  function joinRelPath(dir, ref) {
    const out = String(dir || "").split("/").filter(Boolean);
    for (const part of String(ref || "").replace(/\\/g, "/").split("/")) {
      if (!part || part === ".") continue;
      if (part.includes("\0")) return null;
      if (part === "..") {
        if (!out.length) return null;
        out.pop();
      } else out.push(part);
    }
    return out.length ? out.join("/") : null;
  }

  /**
   * 正文里的相对引用 → 库内候选路径（按优先级）。
   * 先按文档所在目录解析（与 VS Code / GitHub 一致），再按库根解析（旧文档与早期插入附件的写法）。
   */
  function resolveRefCandidates(docPath, ref) {
    const bare = String(ref || "").trim().replace(/^<|>$/g, "").replace(/[?#].*$/, "");
    if (!bare || !isRelativeRef(bare) || /^[a-z][a-z0-9+.-]*:/i.test(bare)) return [];
    const forms = [decodeRef(bare), bare];
    const roots = bare.startsWith("/") ? [""] : [dirOfPath(docPath), ""];
    const out = [];
    for (const root of roots) {
      for (const form of forms) {
        const path = joinRelPath(root, form);
        if (path && !out.includes(path)) out.push(path);
      }
    }
    return out;
  }

  /** 从 fromDoc 所在目录指向库内 toPath 的相对写法 */
  function relativeRef(fromDoc, toPath) {
    const from = dirOfPath(fromDoc).split("/").filter(Boolean);
    const to = String(toPath || "").split("/").filter(Boolean);
    let i = 0;
    while (i < from.length && i < to.length - 1 && from[i] === to[i]) i += 1;
    return [...from.slice(i).map(() => ".."), ...to.slice(i)].join("/");
  }

  /** 围栏与行内代码换成等长空白：里面的示例链接不算引用，且不打乱偏移 */
  function maskCode(text) {
    const blank = (m) => m.replace(/[^\n]/g, " ");
    return String(text || "")
      .replace(/^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]*\1[`~]*[ \t]*$|$(?![\s\S]))/gm, blank)
      .replace(/(`+)(?!`)[^\n]*?[^`\n]\1(?!`)/g, blank);
  }

  /** 找出全部链接目标及偏移：行内链接/图片（含 <带空格>）、引用式定义、HTML src/href/poster */
  function scanRefs(text) {
    const src = maskCode(text);
    const hits = [];
    const add = (raw, end, html) => {
      const wrapped = raw.startsWith("<") && raw.endsWith(">");
      hits.push({ raw: wrapped ? raw.slice(1, -1) : raw, start: end - raw.length, end, wrapped, html });
    };
    const dest = "(<[^<>\\n]+>|[^\\s()<>]+(?:\\([^\\s()<>]*\\)[^\\s()<>]*)*)";
    for (const re of [
      new RegExp(`\\]\\(\\s*${dest}`, "g"),
      new RegExp(`^[ \\t]{0,3}\\[(?!\\^)[^\\]\\n]+\\]:[ \\t]*${dest}`, "gm"),
    ]) {
      let m;
      while ((m = re.exec(src))) add(m[1], m.index + m[0].length, false);
    }
    const attr = /\b(?:src|href|poster)\s*=\s*(?:"([^"\n]*)"|'([^'\n]*)')/gi;
    let m;
    while ((m = attr.exec(src))) add(m[1] ?? m[2] ?? "", m.index + m[0].length - 1, true);
    return hits.filter((h) => h.raw).sort((a, b) => a.start - b.start);
  }

  /** 正文里的相对引用原文（去重，未归一）；要落到文件用 resolveRefCandidates */
  function collectRawRefs(text) {
    return [...new Set(scanRefs(text).map((h) => h.raw))].filter(
      (r) => isRelativeRef(r) && !/^[a-z][a-z0-9+.-]*:/i.test(r)
    );
  }

  /** 收集正文里引用的本地资源相对路径（图片 / 普通链接 / src·href，去重） */
  function collectRefs(text) {
    return [...new Set(collectRawRefs(text).map((r) => sanitizeRelPath(decodeRef(r))).filter(Boolean))];
  }

  /** 逐个改写链接目标：fn(raw) 返回新路径（未编码）或 null 表示不动 */
  function rewriteRefs(text, fn) {
    const src = String(text || "");
    let out = "";
    let at = 0;
    let count = 0;
    for (const h of scanRefs(src)) {
      if (h.start < at) continue;
      const next = fn(h.raw);
      if (next == null || next === h.raw) continue;
      out += src.slice(at, h.start) + (h.wrapped ? `<${next}>` : h.html ? next.replace(/"/g, "&quot;") : next);
      at = h.end;
      count += 1;
    }
    return { text: out + src.slice(at), count };
  }

  /**
   * 引用指向库里哪篇文档：先按路径精确匹配，再按唯一同名兜底（导入时会把子目录摊平）。
   * @param {Iterable<string>} docPaths
   */
  function matchDocRef(docPath, ref, docPaths) {
    const all = docPaths instanceof Set ? docPaths : new Set(docPaths || []);
    const cands = resolveRefCandidates(docPath, ref);
    const exact = cands.find((c) => all.has(c));
    if (exact) return exact;
    if (!cands.length && !/^(?:\.\.\/)+/.test(String(ref || ""))) return null;
    const base = baseOfPath(decodeRef(String(ref || "").replace(/[?#].*$/, "")));
    const same = [...all].filter((p) => baseOfPath(p) === base);
    return same.length === 1 ? same[0] : same.includes(base) ? base : null;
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
   * 文档改名后，把正文里指向 oldPath 的引用改成 newPath（保留 ./、目录写法与 #锚点）。
   * @param {string} [docPath] 正文所在文档的库内路径
   * @param {Iterable<string>} [docPaths] 改名前的全部文档路径，用于同名消歧
   * @returns {{ text: string, count: number }}
   */
  function replaceDocRefs(text, oldPath, newPath, docPath = "", docPaths = [oldPath]) {
    const from = String(oldPath || "");
    const to = String(newPath || "");
    if (!from || !to || from === to) return { text: String(text || ""), count: 0 };
    const all = new Set(docPaths);
    all.add(from);
    return rewriteRefs(text, (raw) => {
      if (matchDocRef(docPath, raw, all) !== from) return null;
      const [, path, tail] = raw.match(/^([^?#]*)(.*)$/);
      // 只改文件名时原目录写法照旧；跨目录才重算相对路径
      const dir = path.slice(0, path.length - baseOfPath(path).length);
      const next = dirOfPath(from) === dirOfPath(to) ? dir + encodeRefPath(baseOfPath(to)) : encodeRefPath(relativeRef(docPath, to));
      return next + tail;
    });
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

  /** 字节 → 文本：BOM / UTF-8 优先，失败再按 GBK（记事本 ANSI），避免乱码后又被存回去 */
  function decodeTextSmart(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    if (u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) return new TextDecoder("utf-8").decode(u8.subarray(3));
    if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder("utf-16le").decode(u8.subarray(2));
    if (u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder("utf-16be").decode(u8.subarray(2));
    for (const enc of ["utf-8", "gbk"]) {
      try {
        return new TextDecoder(enc, { fatal: true }).decode(u8);
      } catch (_) {
        /* 换下一种编码 */
      }
    }
    return new TextDecoder("utf-8").decode(u8);
  }

  /** 比较用：去 BOM、统一换行，避免自写回后 CRLF≠LF 误判为外部修改 */
  function normalizeMdText(text) {
    return String(text ?? "")
      .replace(/^\uFEFF/, "")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n");
  }

  /**
   * 逐个找出任务项 `- [ ] …`（跳过围栏代码块；含引用块里的）。
   * 口径必须与预览 DOM 的复选框一致，否则点第 n 个会改到别的行。
   */
  function* scanTasks(lines) {
    let fence = "";
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const mark = (/^[\s>]*(`{3,}|~{3,})/.exec(line) || [])[1];
      if (mark) {
        if (!fence) fence = mark;
        else if (mark[0] === fence[0] && mark.length >= fence.length) fence = "";
        continue;
      }
      if (fence) continue;
      const m = /^([\s>]*(?:[-*+]|\d+[.)])\s+)\[([ xX])\](?=\s|$)/.exec(line);
      if (m) yield { line: i, box: m[1].length + 1, checked: m[2] !== " " };
    }
  }

  /**
   * 把正文里第 index 个任务复选框设为 checked（0-based）。
   * @returns {{ text: string, checked: boolean, index: number, at: number, changed: boolean } | null}
   */
  function setMarkdownTask(text, index, checked) {
    const src = String(text ?? "");
    const want = Number(index);
    if (!Number.isFinite(want) || want < 0) return null;
    const lines = src.split("\n");
    let seen = 0;
    for (const task of scanTasks(lines)) {
      if (seen++ !== want) continue;
      const at = lines.slice(0, task.line).reduce((n, l) => n + l.length + 1, 0) + task.box;
      const next = Boolean(checked);
      const changed = task.checked !== next;
      return {
        text: changed ? src.slice(0, at) + (next ? "x" : " ") + src.slice(at + 1) : src,
        checked: next,
        index: want,
        at,
        changed,
      };
    }
    return null;
  }

  /**
   * 切换正文里第 index 个任务复选框（0-based）。
   * @returns {{ text: string, checked: boolean, index: number, at: number, changed: boolean } | null}
   */
  function toggleMarkdownTask(text, index) {
    const now = setMarkdownTask(text, index, true);
    return now && (now.changed ? now : setMarkdownTask(text, index, false));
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
    isMdmSkippedAssetDir,
    shouldSkipImportAsset,
    splitSafeRelParts,
    histDirKeyFromFileName,
    collectMdRelPaths,
    parseFrontMatter,
    isRelativeRef,
    sanitizeRelPath,
    validateImportMarkdown,
    decodeRef,
    encodeRefPath,
    dirOfPath,
    baseOfPath,
    joinRelPath,
    resolveRefCandidates,
    relativeRef,
    collectRawRefs,
    rewriteRefs,
    matchDocRef,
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
    decodeTextSmart,
    normalizeMdText,
    setMarkdownTask,
    toggleMarkdownTask,
  };
  if (typeof window !== "undefined") window.DevToolsMdmPure = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();

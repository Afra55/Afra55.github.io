"use strict";

/** Mermaid 角标放大 + lightbox 下载 SVG */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const src = fs.readFileSync(path.join(__dirname, "..", "extra-panels", "mdm.js"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "styles", "panels", "mdm.css"), "utf8");

let n = 0;
function t(name, fn) {
  fn();
  n += 1;
}

t("渲染后挂角标「放大」，不抢双击选词", () => {
  assert.ok(src.includes("function decorateMermaidDiv"));
  assert.ok(src.includes("function mountMermaidFigure"));
  assert.ok(src.includes("mdm-mermaid-zoom"));
  assert.ok(src.includes('aria-label", "放大图表"'));
  assert.ok(css.includes(".mdm-mermaid-zoom"));
  const mount = src.slice(src.indexOf("function mountMermaidFigure"), src.indexOf("async function renderMermaidBlocks"));
  assert.ok(mount.includes("decorateMermaidDiv(div)"));
});

t("角标点击打开图表 lightbox（非双击图表）", () => {
  assert.ok(src.includes("function openMermaidLightbox"));
  assert.ok(src.includes('closest?.(".mdm-mermaid-zoom")'));
  // 图表不走图片双击
  assert.ok(src.includes('img.closest?.(".mdm-mermaid")'));
});

t("lightbox 支持滚轮/拖拽；图表只下 SVG", () => {
  assert.ok(src.includes('id="mdm-lightbox-dl"'));
  assert.ok(src.includes("function exportLightbox"));
  assert.ok(src.includes("[exportSvgMarkup], { type: \"image/svg+xml"));
  assert.ok(src.includes('"wheel"'));
  assert.ok(src.includes("pointerdown"));
  assert.ok(css.includes(".mdm-lightbox-dl-menu"));
});

t("图表弹层用活 SVG：可划词，空白处才拖", () => {
  assert.ok(src.includes("openSvgPreviewShell"));
  assert.ok(src.includes("fillSvgPreview"));
  assert.ok(src.includes("mdm-lightbox-svghost"));
  assert.ok(src.includes("isSvgTextTarget"));
  assert.ok(src.includes("isMermaidSvgTextHit"));
  assert.ok(src.includes("可划词复制"));
  assert.ok(css.includes(".mdm-lightbox-svghost"));
  assert.ok(css.includes("user-select: text"));
  // 点在文字上不启动拖拽
  const bind = src.slice(src.indexOf("function bindPreviewImgLightbox"), src.indexOf("bindPreviewImgLightbox();"));
  assert.ok(bind.includes('previewMode === "svg" && isSvgTextTarget'));
});

t("关闭弹层幂等复位，避免图表/图片模式串台", () => {
  assert.ok(src.includes("function resetLightboxContent"));
  // close 事件是异步的：期间已打开下一张时不能把新内容清掉
  assert.ok(/addEventListener\("close", \(\) => \{\s*if \(!dlg\.open\) resetLightboxContent\(\);/.test(src));
});

t("放大先开壳再灌入；截图类导出有进度反馈且保持 scale:2", () => {
  assert.ok(src.includes("正在打开图表"));
  assert.ok(src.includes("正在导出高清图"));
  assert.ok(src.includes("setLightboxExportUi"));
  assert.ok(src.includes("导出中"));
  assert.ok(/async function rasterizeLightboxDom\(el, mime, scale = 2\)/.test(src));
  // 正文图表不限高：完整展示优先于滚动性能
  const mermaidCss = css.slice(css.indexOf(".markdown-body .mdm-mermaid {"), css.indexOf(".markdown-body .mdm-mermaid svg"));
  assert.ok(!/max-height\s*:/.test(mermaidCss));
  assert.ok(!/content-visibility\s*:/.test(mermaidCss));
});

t("换主题时图表重画，缓存按明暗分开", () => {
  assert.ok(src.includes("async function recolorCharts"));
  assert.ok(src.includes("`${scheme}::${source}`"));
  assert.ok(/new MutationObserver\(\(\) => \{\s*syncEditorTheme\(\);\s*void recolorCharts\(\)/.test(src));
});

t("角标导出长图时忽略", () => {
  assert.ok(src.includes('data-html2canvas-ignore", "true"') || src.includes("data-html2canvas-ignore"));
  const deco = src.slice(src.indexOf("function decorateMermaidDiv"), src.indexOf("function addSvgFigures"));
  assert.ok(deco.includes("html2canvas-ignore"));
});

console.log(`mdm-mermaid-zoom.test.js: ${n} passed`);

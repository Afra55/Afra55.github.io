"use strict";

/**
 * 图表灯箱：舞台/面板须铺不透明主题色；离屏 FO 空画布不得当成功下载。
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const pure = require(path.join(root, "lib", "mdm-pure.js"));
const mdm = fs.readFileSync(path.join(root, "extra-panels", "mdm.js"), "utf8");
const mdread = fs.readFileSync(path.join(root, "mdread", "preview.js"), "utf8");
const mdmCss = fs.readFileSync(path.join(root, "styles", "panels", "mdm.css"), "utf8");
const mdreadCss = fs.readFileSync(path.join(root, "mdread", "app.css"), "utf8");

let n = 0;
function t(name, fn) {
  fn();
  n += 1;
}

function mockCanvas(w, h, fill) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const px = fill(i, w, h);
    data[i * 4] = px[0];
    data[i * 4 + 1] = px[1];
    data[i * 4 + 2] = px[2];
    data[i * 4 + 3] = px[3];
  }
  return {
    width: w,
    height: h,
    getContext() {
      return {
        getImageData() {
          return { data };
        },
      };
    },
  };
}

t("pure：normalizeCssColorForCapture 放过 rgb/hex", () => {
  assert.strictEqual(typeof pure.normalizeCssColorForCapture, "function");
  assert.strictEqual(pure.normalizeCssColorForCapture("rgb(11, 19, 32)"), "rgb(11, 19, 32)");
  assert.strictEqual(pure.normalizeCssColorForCapture("#0b1320"), "#0b1320");
  assert.strictEqual(
    pure.normalizeCssColorForCapture("color(srgb 0.933333 0.952941 0.984314 / 0.08)"),
    "rgba(238, 243, 251, 0.08)"
  );
});

t("pure：canvasLooksEmpty 识别全透明与单色，放过有内容图", () => {
  assert.strictEqual(typeof pure.canvasLooksEmpty, "function");
  assert.strictEqual(pure.canvasLooksEmpty(null), true);
  assert.strictEqual(pure.canvasLooksEmpty({ width: 1, height: 1 }), true);
  const clear = mockCanvas(8, 8, () => [0, 0, 0, 0]);
  assert.strictEqual(pure.canvasLooksEmpty(clear), true);
  const solid = mockCanvas(8, 8, () => [250, 247, 242, 255]);
  assert.strictEqual(pure.canvasLooksEmpty(solid), true);
  const chart = mockCanvas(8, 8, (i) => (i === 10 ? [30, 30, 30, 255] : [250, 247, 242, 255]));
  assert.strictEqual(pure.canvasLooksEmpty(chart), false);
});

t("CSS：MDM/mdread 灯箱与舞台铺不透明 --bg-0，勿用半透明 panel", () => {
  const mdmLb = mdmCss.slice(mdmCss.indexOf(".mdm-lightbox {"), mdmCss.indexOf(".mdm-lightbox::backdrop"));
  assert.ok(mdmLb.includes("background: var(--bg-0)"));
  assert.ok(!/background:\s*var\(--panel-strong/.test(mdmLb));
  const mdmStage = mdmCss.slice(mdmCss.indexOf(".mdm-lightbox-stage {"), mdmCss.indexOf(".mdm-lightbox-stage:active"));
  assert.ok(mdmStage.includes("background: var(--bg-0)"));
  assert.ok(!/color-mix\(in srgb, var\(--ink\) 4%, transparent\)/.test(mdmStage));

  const rdLb = mdreadCss.slice(mdreadCss.indexOf(".mdread-lightbox {"), mdreadCss.indexOf(".mdread-lightbox::backdrop"));
  assert.ok(rdLb.includes("background: var(--bg-0)"));
  assert.ok(!/background:\s*var\(--panel\)/.test(rdLb));
  const rdStage = mdreadCss.slice(mdreadCss.indexOf(".lb-stage {"), mdreadCss.indexOf(".lb-stage:active"));
  assert.ok(rdStage.includes("background: var(--bg-0)"));
  assert.ok(!/color-mix\(in srgb, var\(--ink\) 4%, transparent\)/.test(rdStage));
});

t("MDM：runHtml2Canvas 空画布当失败，保留 ignore / 非 FO 表格路径", () => {
  const fn = mdm.slice(mdm.indexOf("async function runHtml2Canvas"), mdm.indexOf("function inlineComputedStylesForCapture"));
  assert.ok(fn.includes("canvasLooksEmpty"));
  assert.ok(fn.includes("截图像素为空"));
  assert.ok(mdm.includes("normalizeCssColorForCapture"));
  assert.ok(fn.includes("suspendCaptureIgnore") || fn.includes("data-html2canvas-ignore"));
  assert.ok(mdm.includes('dlg.setAttribute("data-html2canvas-ignore", "true")'));
  const cap = mdm.slice(
    mdm.indexOf("async function captureLightboxVisual"),
    mdm.indexOf("async function rasterizeSvgMarkupHtml2Canvas")
  );
  assert.ok(/svg\s*\?\s*\[\s*true\s*,\s*false\s*\]\s*:\s*\[\s*false\s*\]/.test(cap));
});

t("mdread：空画布不 break，继续 FO/非 FO 回退；下载仍挂 dialog", () => {
  const rast = mdread.slice(mdread.indexOf("async function rasterizeDomAsImage"), mdread.indexOf("function isSvgTextTarget"));
  assert.ok(rast.includes("canvasLooksEmpty"));
  assert.ok(mdread.includes("normalizeCssColorForCapture"));
  assert.ok(rast.includes("截图像素为空"));
  assert.ok(/isSvg\s*\?\s*\[\s*true\s*,\s*false\s*\]\s*:\s*\[\s*false\s*\]/.test(rast));
  assert.ok(mdread.includes("function downloadBlob"));
  assert.ok(mdread.includes("nonInertMountHost"));
  assert.ok(!/\bshowSaveFilePicker\b/.test(mdread));
});

t("下载链：dialog 非 inert 挂载 + SVG 同步下载仍在", () => {
  assert.ok(mdm.includes("function downloadBlob"));
  const exp = mdm.slice(mdm.indexOf("async function exportLightbox"), mdm.indexOf('els.preview.addEventListener("click"'));
  assert.ok(exp.includes('fmt === "svg"'));
  assert.ok(exp.includes("image/svg+xml"));
  assert.ok(exp.includes("downloadBlob(blob, name)"));
  assert.ok(!/\bshowSaveFilePicker\b/.test(mdm));
});

console.log(`md-lightbox-theme-dl.test.js: ${n} passed`);

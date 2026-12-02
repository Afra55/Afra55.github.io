"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const src = fs.readFileSync(
  path.join(__dirname, "..", "extra-panels", "v2g-suite-src", "40-vbb.js"),
  "utf8"
);
const shared = fs.readFileSync(
  path.join(__dirname, "..", "extra-panels", "v2g-suite-src", "10-shared-encode.js"),
  "utf8"
);
const suite = fs.readFileSync(path.join(__dirname, "..", "extra-panels", "v2g-suite.js"), "utf8");

let n = 0;
function t(name, fn) {
  fn();
  n += 1;
}

/** 抽出 shouldPrecutVbbWindow 做门闩单测（不跑整面板） */
function loadShouldPrecut() {
  const m = src.match(/function shouldPrecutVbbWindow\([\s\S]*?\n      \}/);
  assert.ok(m, "missing shouldPrecutVbbWindow");
  const box = {};
  vm.runInNewContext(`const VBB_MIN_SPAN = 0.5;\n${m[0]}\nthis.fn = shouldPrecutVbbWindow;`, box);
  return box.fn;
}

t("含保守门闩 shouldPrecutVbbWindow", () => {
  assert.ok(src.includes("function shouldPrecutVbbWindow"));
  assert.ok(src.includes("明显裁短才启用") || src.includes("明显裁短才预裁"));
});

t("门闩：30s→7s 启用；轻微裁切/整段不启用", () => {
  const should = loadShouldPrecut();
  assert.strictEqual(should(30, 5, 7), true, "30s 裁 7s 应预裁");
  assert.strictEqual(should(30, 0, 7), true, "30s 从头裁 7s 应预裁");
  assert.strictEqual(should(30, 0, 30), false, "整段不预裁");
  assert.strictEqual(should(30, 0, 28), false, "只砍 2s 不预裁");
  assert.strictEqual(should(12, 0, 5), false, "短源不预裁");
  assert.strictEqual(should(20, 0, 12), false, "保留过半不预裁");
  assert.strictEqual(should(16, 0, 8), true, "刚好 16s 砍半应预裁");
  assert.strictEqual(should(15.9, 0, 5), false, "不足 16s 不预裁");
});

t("预裁用精确重编码，禁止 copy 优先（避免关键帧多出片头）", () => {
  const fn = src.slice(
    src.indexOf("async function materializeVbbTrimClip"),
    src.indexOf("async function prepareVbbEncodeSource")
  );
  assert.ok(fn.includes("trim=start="), "须用 trim 滤镜精确裁");
  assert.ok(!/"copy"/.test(fn) && !/'copy'/.test(fn), "预裁勿优先 copy");
  assert.ok(src.includes("预裁切失败，回退整片 seek"));
});

t("明显裁短：优先校准+frameRaw；sec 预裁不标 exportedEdit", () => {
  const prep = src.slice(
    src.indexOf("async function prepareVbbEncodeSource"),
    src.indexOf("function intersectVbbCrops")
  );
  assert.ok(prep.includes("预裁切（对齐预览）"), "须先走对齐预裁");
  assert.ok(prep.includes("vbbSyntheticKeepEdit"), "预裁合成单窗 keep");
  assert.ok(prep.includes("materializeVbbKeepVideo"), "预裁优先校准导出");
  assert.ok(prep.includes("预裁切对齐失败，回退秒切"), "对齐失败才秒切");
  // sec 兜底不得再标 exportedEdit（否则 exact 路径吃进漂过的时钟）
  const secFallback = prep.slice(prep.indexOf("预裁切对齐失败"));
  assert.ok(secFallback.includes("materializeVbbTrimClip"), "秒切走 TrimClip");
  assert.ok(
    !/materializeVbbTrimClip[\s\S]{0,800}exportedEdit\s*=\s*true/.test(secFallback),
    "sec 预裁禁 exportedEdit=true"
  );
});

t("预裁会话缓存：命中只复用，算法仍是精确重编码", () => {
  assert.ok(src.includes("vbbPrecutClipCache"));
  assert.ok(src.includes("预裁切缓存命中"));
  assert.ok(src.includes("rememberVbbPrecutClip"));
  assert.ok(src.includes("clearVbbPrecutClipCache"));
  const fn = src.slice(
    src.indexOf("async function materializeVbbTrimClip"),
    src.indexOf("async function prepareVbbEncodeSource")
  );
  assert.ok(fn.includes("trim=start="));
  assert.ok(!/"copy"/.test(fn));
});

t("整段结果卡时间轴保留编辑起点（勿写成 prepared 的 0）", () => {
  assert.ok(src.includes("vbbClips[0].start = win.startSec"));
  assert.ok(src.includes("prepared.startSec 常为 0"));
});

t("手动打点 / 切分方案：与编辑同路 prepare(fromMark) 校准导出", () => {
  assert.ok(src.includes("function vbbSyntheticKeepEdit"));
  assert.ok(src.includes("打点/切片窗（fromMark）"));
  const prep = src.slice(
    src.indexOf("async function prepareVbbEncodeSource"),
    src.indexOf("function intersectVbbCrops")
  );
  assert.ok(prep.includes("fromMark"), "prepare 须识别 fromMark");
  assert.ok(prep.includes("vbbSyntheticKeepEdit"), "打点合成单窗 keep");
  assert.ok(prep.includes("materializeVbbKeepVideo"), "须走校准导出");
  assert.ok(prep.includes("回退秒切"), "失败须回退秒切");

  const manual = src.slice(src.indexOf("async function runVbbManualBlackbox"), src.indexOf("function vbbSpeedLimitSec"));
  assert.ok(manual.includes("vbbResolveCrop("));
  assert.ok(manual.includes("prepareVbbEncodeSource("), "手动打点须 prepare");
  assert.ok(manual.includes("fromMark: true"), "手动须 fromMark");
  assert.ok(manual.includes("exportedEdit"), "手动须透传 exportedEdit");
  assert.ok(manual.includes("exactKeepFrames"), "手动须透传 exactKeepFrames");
  assert.ok(manual.includes("vbbClips[i].start = r.start"), "结果卡保留打点起点");
  assert.ok(!/encodeBlackboxClip\(\{\s*file:\s*vbbSourceFile/.test(manual), "勿再直接秒切原片");

  const exec = src.slice(src.indexOf("async function runVbbExecute"), src.indexOf("async function runVbbMerge"));
  assert.ok(exec.includes("vbbResolveCrop("));
  assert.ok(exec.includes("prepareVbbEncodeSource("), "切分须 prepare");
  assert.ok(exec.includes("fromMark: true"), "切分须 fromMark");
  assert.ok(exec.includes("exportedEdit"), "切分须透传 exportedEdit");
  assert.ok(exec.includes("clip.start = r.start"), "结果卡保留切片起点");
});

t("去色边仍对原片取样（单段/批量）", () => {
  assert.ok(/resolveVbbEncodeCrop\(\s*vbbSourceFile/.test(src) || /resolveVbbEncodeCrop\(\s*item\.file/.test(src));
  // 单段路径须传原片 duration，而非 prepared.span
  const single = src.slice(src.indexOf("async function runVbbSingleBlackbox"), src.indexOf("async function runVbbOneClick"));
  assert.ok(/resolveVbbEncodeCrop\(\s*vbbSourceFile[\s\S]*?\bduration\b/.test(single));
});

t("编码器：非片头窗也允许 wantSeg（失败回退原片）；倍速靠 accurate 而非扩大 wantSeg", () => {
  assert.ok(shared.includes("Number(opts.startSec) > 0.05"));
  assert.ok(shared.includes("file.size >= FFMPEG_SEG_FILE_BYTES || Number(opts.startSec) > 0.05"));
  assert.ok(shared.includes("accurate: speed > 1.01 || Boolean(opts.forceAccurateCut)"));
  // 已导出编辑片禁止再抽：大文件+倍速 accurate 重编码会打乱多段 VFR 时间戳
  assert.ok(shared.includes("!opts.exportedEdit"));
  assert.ok(shared.includes("!opts.exactKeepFrames"));
});

t("段租约：同窗只切一次；导出编辑片不建租约；失败回退逐次抽", () => {
  assert.ok(shared.includes("function createBlackboxSegLease"));
  assert.ok(shared.includes("function tryApplyBlackboxSegLease"));
  assert.ok(shared.includes("段租约已切") || shared.includes("段租约复用"));
  assert.ok(shared.includes("!clipOpts.exportedEdit"));
  assert.ok(shared.includes("!clipOpts.exactKeepFrames"));
  assert.ok(shared.includes("segLease: o.segLease"));
  // 租约按源 span 切，不按某一档 encodeT，避免换帧率后窗不够
  assert.ok(/createBlackboxSegLease[\s\S]{0,800}cutDur = span/.test(shared) || shared.includes("const cutDur = span"));
  // 只在 trim 分支建租约，避免片头 copy 多吐尾帧
  assert.ok(shared.includes("startSec > 0.05 || accurate"));
  assert.ok(shared.includes("lease.accurate || Number(lease.startSec) > 0.05") || shared.includes("lease.accurate ||"));
});

t("片头 copy 预切：ss≈0 不传 -ss，避免丢掉首个 GOP", () => {
  const start = shared.indexOf("function buildVbbSegmentCutArgs");
  const end = shared.indexOf("function createBlackboxSegLease");
  const body = shared.slice(start, end > start ? end : start + 2500);
  assert.ok(body.includes("ss > 0.001") || body.includes("accurate || ss > 0.001"));
  // copy 分支不得再塞 -ss
  const copyPart = body.slice(body.lastIndexOf("return ["));
  assert.ok(!/"-ss"/.test(copyPart), "片头 copy 不得带 -ss");
});

t("构建产物含门闩与精确预裁标记", () => {
  assert.ok(suite.includes("shouldPrecutVbbWindow"));
  assert.ok(suite.includes("vbbClips[0].start = win.startSec"));
  assert.ok(suite.includes("trim=start="));
});

console.log(`vbb-precut-trim.test.js: ${n} passed`);

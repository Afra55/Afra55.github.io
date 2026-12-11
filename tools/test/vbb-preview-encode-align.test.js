"use strict";

/**
 * 编辑预览 ↔ 成片：同一源帧半开窗，禁止叠垫。
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const vtrim = fs.readFileSync(path.join(__dirname, "..", "lib", "vtrim-editor.js"), "utf8");
const vbb = fs.readFileSync(
  path.join(__dirname, "..", "extra-panels", "v2g-suite-src", "40-vbb.js"),
  "utf8"
);
const mp4Src = fs.readFileSync(path.join(__dirname, "..", "lib", "mp4-timeline.js"), "utf8");

let n = 0;
function t(name, fn) {
  fn();
  n += 1;
}

function loadMp4Api() {
  const sandbox = { window: {}, console };
  vm.runInNewContext(mp4Src, sandbox);
  const api = sandbox.window.DevToolsMp4Timeline;
  assert.ok(api && typeof api.sampleRangeForKeep === "function");
  return api;
}

function loadBounds(mp4Api) {
  const fn = vtrim.match(/function resolveKeepExportBounds\(k, timeline, keepFps\) \{[\s\S]*?\n  \}/);
  const displayFrame = vtrim.match(/function displayFrameAtSec\(sec, fps\) \{[\s\S]*?\n  \}/);
  assert.ok(fn && displayFrame, "须能抽出 resolveKeepExportBounds");
  const box = { window: { DevToolsMp4Timeline: mp4Api || null } };
  vm.runInNewContext(
    `
    const DEFAULT_FRAME_FPS = 30;
    const window = this.window;
    ${displayFrame[0]}
    ${fn[0]}
    this.resolveKeepExportBounds = resolveKeepExportBounds;
    `,
    box
  );
  return box;
}

function loadKeepFns(mp4Api) {
  const fromEdit = vtrim.match(/function keepRangesFromEdit\(edit, duration,? ?\w*\) \{[\s\S]*?\n  \}/);
  const forEnc = vtrim.match(/function keepRangesForEncode\(edit, duration,? ?\w*\) \{[\s\S]*?\n  \}/);
  const norm = vtrim.match(/function normalizeCutouts\([\s\S]*?\n  \}/);
  const resolveEnd = vtrim.match(/function resolveEndKeepSec\(editOrFps\) \{[\s\S]*?\n  \}/);
  const resolveStart = vtrim.match(/function resolveStartKeepSec\(editOrFps\) \{[\s\S]*?\n  \}/);
  const resolveKeep = vtrim.match(/function resolveKeepFps\(editOrFps\) \{[\s\S]*?\n  \}/);
  const secToFrame = vtrim.match(/function secToFrame\(sec, fps\) \{[\s\S]*?\n  \}/);
  const frameToSec = vtrim.match(/function frameToSec\(frame, fps\) \{[\s\S]*?\n  \}/);
  const displayFrame = vtrim.match(/function displayFrameAtSec\(sec, fps\) \{[\s\S]*?\n  \}/);
  const normalizeFps = vtrim.match(/function normalizeSourceFps\(raw\) \{[\s\S]*?\n  \}/);
  assert.ok(fromEdit && forEnc && norm && resolveEnd && resolveStart && resolveKeep && secToFrame && frameToSec && displayFrame && normalizeFps);
  const box = { window: { DevToolsMp4Timeline: mp4Api || null } };
  vm.runInNewContext(
    `
    const MIN_SPAN = 0.5, MIN_CUTOUT = 0.2;
    const END_KEEP_SEC = 1 / 25, START_KEEP_SEC = 1 / 50, FRAME_SNAP_SEC = 1 / 30;
    const DEFAULT_FRAME_FPS = 30;
    const ENCODE_BOUND_PAD_SEC = 0;
    const ENCODE_CUT_JUNCTION_PAD_FRAMES = 0;
    const window = this.window;
    ${normalizeFps[0]}
    ${resolveKeep[0]}
    ${secToFrame[0]}
    ${frameToSec[0]}
    ${displayFrame[0]}
    ${resolveEnd[0]}
    ${resolveStart[0]}
    ${norm[0]}
    ${fromEdit[0]}
    ${forEnc[0]}
    this.keepRangesFromEdit = keepRangesFromEdit;
    this.keepRangesForEncode = keepRangesForEncode;
    this.displayFrameAtSec = displayFrameAtSec;
    `,
    box
  );
  return box;
}

/** 均匀 25fps 假采样表：验证删中间接点 = 下一采样，而非 1/fps 近似 */
function mockTimeline25(n = 100) {
  const ctsSec = Float64Array.from({ length: n }, (_, i) => i / 25);
  return {
    ok: true,
    fps: 25,
    ctsSec,
    mediaCtsSec: ctsSec.slice(),
    sampleIndexAtSec(timeline, sec) {
      const arr = timeline.ctsSec;
      const t = Math.max(0, Number(sec) || 0);
      let ans = 0;
      for (let i = 0; i < arr.length; i++) {
        if (arr[i] <= t + 1e-9) ans = i;
        else break;
      }
      return ans;
    },
    sampleRangeForKeep(timeline, startSec, endSec) {
      const a = Math.max(0, Number(startSec) || 0);
      const b = Math.max(a, Number(endSec) || 0);
      const startF = this.sampleIndexAtSec(timeline, a);
      const endF = Math.min(timeline.ctsSec.length, this.sampleIndexAtSec(timeline, Math.max(0, b - 0.5 / 25)) + 1);
      return { startF, endF };
    },
  };
}

t("编辑内 keepRangesLocal 走 keepRangesForEncode（预览=成片）", () => {
  const block = vtrim.slice(
    vtrim.indexOf("function keepRangesLocal()"),
    vtrim.indexOf("function clipCutoutsToWindow")
  );
  assert.ok(block.includes("keepRangesForEncode("));
  assert.ok(!block.includes("keepRangesFromEdit("));
  assert.ok(/srcFps:\s*sourceFps/.test(block), "播放 keep 必须带 srcFps");
  assert.ok(block.includes("sourceTimeline"), "编辑播放须带采样表");
});

t("编辑器须能复用外预览 timeline（三者同表）", () => {
  assert.ok(vtrim.includes("opts.timeline"));
  assert.ok(
    vtrim.includes("克隆后再锚") || vtrim.includes("禁止另 probe") || vtrim.includes("复用"),
    "须接外预览表"
  );
  assert.ok(vtrim.includes("__vbbTimeline"), "完成须回写采样表");
  assert.ok(vbb.includes("timeline: item.timeline") || /timeline:\s*item\.timeline/.test(vbb));
  assert.ok(vbb.includes("__vbbTimeline"), "外预览须接回编辑器表");
  assert.ok(vbb.includes("function resolveVbbTimelineForFile"), "批量须按 file 取表");
  assert.ok(vbb.includes("cacheVbbTimelineForFile"), "回写须按 file");
});

t("拖拽半开 endKeepStepSec ≡ resolveEndKeepSec(sourceFps)", () => {
  assert.ok(/function endKeepStepSec\(\)\s*\{[\s\S]*?return resolveEndKeepSec\(sourceFps\)/.test(vtrim));
});

t("外预览播放/落点走 vbbKeepRangesForEncode", () => {
  const enforce = vbb.slice(
    vbb.indexOf("function enforceVbbEditPlaybackWindow"),
    vbb.indexOf("function armVbbEditFrameWatch")
  );
  assert.ok(enforce.includes("vbbKeepRangesForEncode("));
  assert.ok(!enforce.includes("vbbKeepRangesFromEdit("));
  assert.ok(vbb.includes("外预览落点与成片 keep 首帧一致"));
  assert.ok(
    /vbbKeepRangesForEncode\(\s*item\.edit,\s*item\.duration/.test(enforce),
    "enforce 须用当前 item 的 keep"
  );
  assert.ok(enforce.includes("item.timeline") || enforce.includes("item.file"), "须带本条 timeline/file");
  assert.ok(!enforce.includes("earlySlop"), "勿用 2 帧 earlySlop 吞删段尾；与编辑内 1ms 准跳对齐");
  assert.ok(/Math\.abs\(delta\) < 0\.001/.test(enforce), "已到位才放弃 seek");
  assert.ok(enforce.includes("pastSlop"), "越过片尾停帧必须拉回");
  assert.ok(enforce.includes("vbbEditEnforceAcceptTarget"), "seek 后偏早靠 accept 防狂切");
});

t("多段删中间：预览≡成片；红柄闭区间；片尾=黄柄半开", () => {
  const { keepRangesFromEdit, keepRangesForEncode } = loadKeepFns();
  const edit = {
    trimStart: 5,
    trimEnd: 95,
    srcFps: 25,
    cutouts: [
      { start: 20, end: 30 },
      { start: 50, end: 60 },
      { start: 70, end: 78 },
    ],
  };
  const preview = keepRangesFromEdit(edit, 100);
  const enc = keepRangesForEncode(edit, 100);
  assert.ok(preview.length >= 3 && enc.length === preview.length);
  const f = 1 / 25;
  assert.ok(Math.abs(preview[0].start - 5) < 1e-9);
  assert.ok(Math.abs(preview[0].end - 20) < 1e-9);
  assert.ok(Math.abs(preview[1].start - (30 + f)) < 1e-9);
  assert.ok(Math.abs(preview[preview.length - 1].end - 95) < 1e-9, "末段 end=黄柄");
  for (let i = 0; i < enc.length; i++) {
    assert.ok(Math.abs(enc[i].start - preview[i].start) < 1e-9);
    assert.ok(Math.abs(enc[i].end - preview[i].end) < 1e-9);
  }
});

t("删中间有采样表：下一段起点=下一 CTS（外预览≡编辑≡GIF 同公式）", () => {
  const api = mockTimeline25(100);
  const { keepRangesFromEdit, keepRangesForEncode } = loadKeepFns(api);
  const tl = {
    fps: 25,
    ctsSec: api.ctsSec,
    mediaCtsSec: api.mediaCtsSec,
  };
  const edit = {
    trimStart: 1,
    trimEnd: 3.5,
    srcFps: 25,
    cutouts: [{ start: 1.6, end: 2.0 }],
  };
  // 模拟三处各自调用但传入同一张表
  const outer = keepRangesForEncode(edit, 4, tl);
  const editor = keepRangesFromEdit(edit, 4, tl);
  const gif = keepRangesForEncode(edit, 4, tl);
  assert.strictEqual(outer.length, 2);
  assert.strictEqual(editor.length, 2);
  assert.strictEqual(gif.length, 2);
  // cut end=2.0 → sampleIndex 50 → 下一采样 51 → 2.04
  const resume = 51 / 25;
  assert.ok(Math.abs(outer[1].start - resume) < 1e-9, `outer resume=${outer[1].start}`);
  assert.ok(Math.abs(editor[1].start - resume) < 1e-9);
  assert.ok(Math.abs(gif[1].start - resume) < 1e-9);
  // 无表时会是 2+1/25=2.04，此处刻意用非整数 cut end 证明走表
  const odd = keepRangesForEncode(
    { ...edit, cutouts: [{ start: 1.6, end: 2.01 }] },
    4,
    tl
  );
  // 2.01 → index 50 (cts=2.0) → next 2.04；1/fps 近似会是 2.05
  assert.ok(Math.abs(odd[1].start - resume) < 1e-9, `table resume not 1/fps: ${odd[1].start}`);
  const noTl = keepRangesForEncode({ ...edit, cutouts: [{ start: 1.6, end: 2.01 }] }, 4, null);
  assert.ok(Math.abs(noTl[1].start - (2.01 + 1 / 25)) < 1e-9, "无表退回 1/fps");
});

t("仅裁片头片尾：起点/终点=黄柄秒值半开", () => {
  const { keepRangesFromEdit, keepRangesForEncode } = loadKeepFns();
  const edit = { trimStart: 10, trimEnd: 40, cutouts: [], srcFps: 30 };
  const preview = keepRangesFromEdit(edit, 60);
  const enc = keepRangesForEncode(edit, 60);
  assert.strictEqual(enc.length, 1);
  assert.ok(Math.abs(enc[0].start - preview[0].start) < 1e-9);
  assert.ok(Math.abs(enc[0].end - preview[0].end) < 1e-9);
  assert.ok(Math.abs(enc[0].start - 10) < 1e-9);
  assert.ok(Math.abs(enc[0].end - 40) < 1e-9);
});

t("exportKeepVideo：一次精切优先；回退分段；禁止两端 bias", () => {
  const start = vtrim.indexOf("async function exportKeepVideo");
  const end = vtrim.indexOf("window.DevToolsVtrimEditor =", start);
  const exp = vtrim.slice(start, end > start ? end : undefined);
  assert.ok(exp.includes("tryOnePass") || exp.includes("onepass"), "须一次滤镜精切");
  assert.ok(exp.includes("filter_complex"), "一次精切走 filter_complex");
  assert.ok(exp.includes("setpts=PTS-STARTPTS"), "trim 后复位段内 PTS");
  assert.ok(exp.includes("segmentSpans"), "回传各段时长");
  assert.ok(exp.includes("sliceLog"), "须回传切片诊断");
  assert.ok(exp.includes("opts.keeps"), "须支持传入预览同套 keeps");
  assert.ok(exp.includes("setsar=1"));
  assert.ok(!/bias\s*=\s*1\s*\/\s*30/.test(exp), "两端 bias 会把中间段首尾相对预览往前挪");
  assert.ok(!/vfCore = \[[\s\S]*?setpts=PTS-STARTPTS[\s\S]*?trim=/.test(exp) || exp.includes("勿在 trim 前 setpts"), "勿在 trim 前 setpts");
});

t("下载编辑后视频：用预览 keep + 附带 export-diag.json", () => {
  const block = vtrim.slice(
    vtrim.indexOf("async function downloadEditedVideo"),
    vtrim.indexOf("function cleanup()")
  );
  assert.ok(block.includes("keepRangesLocal()"), "下载须用预览同套 keep");
  assert.ok(block.includes("keeps: previewKeeps"));
  assert.ok(block.includes("export-diag.json") || block.includes("-export-diag.json"));
  assert.ok(block.includes("vbb-export-diag"));
  assert.ok(block.includes("sliceLog"));
});

t("getEditState：未探测 fps 勿填默认 30（避免误判帧切）", () => {
  const block = vtrim.slice(
    vtrim.indexOf("function getEditState()"),
    vtrim.indexOf("async function downloadEditedVideo")
  );
  assert.ok(block.includes("...(sourceFps >= 5 ? { srcFps: sourceFps } : {})"));
  assert.ok(!/srcFps:\s*sourceFps\s*>=\s*5\s*\?\s*sourceFps\s*:\s*DEFAULT_FRAME_FPS/.test(block));
});

t("displayFrameAtSec：毫秒量化手柄跟 Chrome 所见帧", () => {
  const m = vtrim.match(/function displayFrameAtSec\(sec, fps\) \{[\s\S]*?\n  \}/);
  assert.ok(m, "须有 displayFrameAtSec");
  const box = {};
  vm.runInNewContext(`${m[0]}; this.displayFrameAtSec = displayFrameAtSec;`, box);
  assert.strictEqual(box.displayFrameAtSec(1.033, 30), 30, "1.033s@30 → 帧30（非 round→31）");
  assert.strictEqual(box.displayFrameAtSec(31 / 30, 30), 31, "精确 31/30 → 帧31（round(pts µs)）");
  assert.strictEqual(box.displayFrameAtSec(31 / 30 + 1e-4, 30), 31, "+0.1ms 仍为帧31");
  assert.strictEqual(box.displayFrameAtSec(3.2, 30), 96, "3.2s@30 → 帧96");
  const keepM = vtrim.match(/function keepRangesFromEdit\(edit, duration,? ?\w*\) \{[\s\S]*?\n  \}/);
  assert.ok(keepM && keepM[0].includes("ce + step"), "无采样表时 keep 须按手柄秒+1/fps");
  assert.ok(keepM[0].includes("sampleIndexAtSec") || keepM[0].includes("nextStartAfterCutEnd"), "有采样表时按下一样本");
});

t("materialize：校准可信 ffmpeg 先，否则 chrome；带回 segmentSpans", () => {
  const start = vbb.indexOf("async function materializeVbbKeepVideo");
  const end = vbb.indexOf("function shouldPrecutVbbWindow", start);
  const body = vbb.slice(start, end > start ? end : undefined);
  assert.ok(body.includes("segmentSpans"), "导出片带回各段时长供按段 fps");
  assert.ok(body.includes("exportKeepByChromeDisplay"), "chrome 兜底");
  assert.ok(body.includes("exportKeepVideo"), "ffmpeg 快切");
  assert.ok(body.includes("canFfmpegFirst"), "校准门槛");
  assert.ok(body.includes("快速切片") || body.includes("ffFirst"), "快切优先文案/分支");
  assert.ok(!/keeps\.length\s*<=\s*1/.test(body) || body.includes("单段 keep 也会导出"), "单段也要能导出");
  assert.ok(body.includes("out.segmentSpans") || body.includes("segmentSpans = out") || body.includes("finishMat"), "优先用导出实测段长");
  assert.ok(
    body.includes("frameGrid") &&
      (body.includes('["sec", "ss", "frameRaw", "frameGrid"]') ||
        body.includes('["frameRaw", "frameGrid"]')),
    "ffmpeg 兜底须含 frameRaw/frameGrid"
  );
  // 有采样表时禁止再回退 sec/ss（校准后秒数已不在容器时钟 → GIF≠预览）
  assert.ok(
    body.includes('? ["frameRaw", "frameGrid"]') ||
      body.includes("? [\"frameRaw\", \"frameGrid\"]"),
    "有表 concat 只允许 frameRaw/frameGrid"
  );
  assert.ok(
    !/ctsSec\?\.length\s*\n\s*\?\s*\["frameRaw", "frameGrid", "sec", "ss"\]/.test(body) &&
      !body.includes('["frameRaw", "frameGrid", "sec", "ss"]'),
    "有表禁 sec/ss 回退"
  );
  assert.ok(body.includes("mid-check-fail") || body.includes("校准显示时钟"), "GIF 校准可重试");
  assert.ok(!/setsar=1,fps=\$\{keepFps\}/.test(body), "scalePad 勿再叠 fps=");
  assert.ok(!/\[\$\{i\}:v\]fps=\$\{keepFps\}/.test(body), "concat 勿再 fps=");
  assert.ok(body.includes("calibrateToElement"), "GIF materialize 须校准显示时钟");
  assert.ok(body.includes("matTimeline"), "共用校准 timeline");
  assert.ok(body.includes("matKeeps"), "ffmpeg/chrome 同 keeps");
  assert.ok(
    body.includes("resolveVbbTimelineForFile(file") || body.includes("vbbSingleTimeline"),
    "GIF 须按 file 复用外预览采样表（删中间接点）"
  );
});

t("vtrim：帧内 seek + 校准", () => {
  assert.ok(vtrim.includes("function seekSecForSample"));
  assert.ok(vtrim.includes("function seekSecForTime"));
  assert.ok(vtrim.includes("calibrateToElement"));
  assert.ok(vtrim.includes("frameSeekSec") || vtrim.includes("seekSecForTime(sourceTimeline"));
  assert.ok(vtrim.includes("mediaCtsSec"), "ffmpeg sec 用媒体时钟");
  assert.ok(vtrim.includes("chromeOffsetSec"));
  const park = vtrim.slice(
    vtrim.indexOf("async function seekEndPreviewExact"),
    vtrim.indexOf("async function seekStartPreviewExact")
  );
  assert.ok(park.includes("seekSecForTime"), "片尾停帧走帧内点");
});

t("校准 rematch 须同时吸附红段，防删中间被 normalize 静默清空", () => {
  assert.ok(vtrim.includes("function rematchHandlesAfterCalibrate"));
  const fn = vtrim.slice(
    vtrim.indexOf("function rematchHandlesAfterCalibrate"),
    vtrim.indexOf("async function detectAndApplySourceTimeline")
  );
  assert.ok(fn.includes("clipCutoutsToWindow"), "须 clip 红段");
  assert.ok(fn.includes("snapToEncodeClock"), "红段两端须吸附");
  assert.ok(fn.includes("retargetSecAfterClockShift"), "平移后按旧帧号钉柄，禁止拿旧秒在新表重查");
  assert.ok(/rematchHandlesAfterCalibrate\(/.test(vtrim), "校准后须调用");
  assert.ok(vtrim.includes("const clockSnap = snapshotTrimClock(sourceTimeline);"), "平移前先拷 cts");
});

t("prepare：时间编辑先导出再 GIF", () => {
  assert.ok(vbb.includes("function vbbEditNeedsExport"));
  assert.ok(vbb.includes("exportedEdit"));
  const prep = vbb.slice(
    vbb.indexOf("async function prepareVbbEncodeSource"),
    vbb.indexOf("function intersectVbbCrops")
  );
  assert.ok(prep.includes("vbbEditNeedsExport"));
  assert.ok(prep.includes("先导出编辑片"));
  assert.ok(prep.includes("segmentSpans"));
});

t("ENCODE 叠垫已清零（根因用源帧窗）", () => {
  assert.ok(/ENCODE_BOUND_PAD_SEC\s*=\s*0/.test(vtrim));
  assert.ok(/ENCODE_CUT_JUNCTION_PAD_FRAMES\s*=\s*0/.test(vtrim));
});

t("片尾抬手成片时钟吸附；不按 Chrome shown 改写黄柄", () => {
  const finish = vtrim.slice(
    vtrim.indexOf("async function finishTrimDrag"),
    vtrim.indexOf("function ratioFromClientX")
  );
  assert.ok(finish.includes("snapTrimHandle") || finish.includes("snapToEncodeClock"));
  assert.ok(finish.includes("成片时钟吸附") || finish.includes("seekEndPreviewExact"));
  assert.ok(!finish.includes("fromShown"));
  assert.ok(!/Math\.max\(\s*want\s*,\s*shown\s*\+\s*END_KEEP_SEC\s*\)/.test(finish));
});

t("下载：默认 ffmpeg 快切，chrome 仅异常兜底", () => {
  const marker = vtrim.indexOf("默认 ffmpeg frameRaw 快切");
  const dl = vtrim.slice(
    marker > 0 ? marker : vtrim.indexOf("async function downloadEditedVideo"),
    vtrim.indexOf("const blob = out?.blob")
  );
  assert.ok(dl.includes("canFfmpegFirst") || dl.includes("ctsSec"), "须试快切");
  assert.ok(dl.includes("exportKeepByChromeDisplay"));
  assert.ok(dl.includes("exportKeepVideo"));
  assert.ok(dl.includes("快速切片") || dl.includes("ffFirst"));
  assert.ok(dl.indexOf("ffFirst") < dl.indexOf("exportKeepByChromeDisplay"));
  assert.ok(
    vtrim.includes("ensureSourceTimelineForExport") &&
      vtrim.includes("sourceTimelineReady"),
    "导出前须 await 校准，防误走对齐预览帧"
  );
  assert.ok(dl.includes("校准显示时钟") || vtrim.includes("校准显示时钟"), "导出前校准文案");
  assert.ok(dl.includes("异常") || vtrim.includes("异常："), "chrome 兜底须标异常");
  assert.ok(dl.includes("绝不当默认") || vtrim.includes("绝不当默认"), "预览帧不当默认");
});

t("ffmpeg onepass：有采样表只用 frameRaw（校准后禁止 sec）", () => {
  const block = vtrim.slice(
    vtrim.indexOf("一次精切…"),
    vtrim.indexOf("let hit = null")
  );
  assert.ok(block.includes('preferSampleFrames') && block.includes('["frameRaw"]'), "有 stts 仅 frameRaw");
  assert.ok(block.includes("ctsSec 可能已校准") || block.includes("sec 切会偏"));
});

t("有 srcFps：keep.end=黄柄秒值半开", () => {
  const box = loadKeepFns();
  for (const fps of [24, 30, 60]) {
    const trimEnd = 10;
    const edit = { trimStart: 0, trimEnd, cutouts: [], srcFps: fps };
    const preview = box.keepRangesFromEdit(edit, 12);
    const enc = box.keepRangesForEncode(edit, 12);
    assert.strictEqual(preview.length, 1);
    assert.ok(Math.abs(preview[0].end - trimEnd) < 1e-9, `${fps}fps keep.end=黄柄`);
    assert.ok(Math.abs(enc[0].end - trimEnd) < 1e-9, `${fps}fps 成片 end=黄柄`);
  }
});

function loadTimelineHelpers() {
  const trusted = vtrim.match(/function timelineCalibrationTrusted\(timeline\) \{[\s\S]*?\n  \}/);
  const align = vtrim.match(/function alignTrimSecToSamples\(raw, timeline, sampleIndexAtSec\) \{[\s\S]*?\n  \}/);
  assert.ok(trusted && align, "须导出校准判定与采样对齐");
  const box = {};
  vm.runInNewContext(
    `${trusted[0]}\n${align[0]}\nthis.timelineCalibrationTrusted = timelineCalibrationTrusted;\nthis.alignTrimSecToSamples = alignTrimSecToSamples;`,
    box
  );
  return box;
}

t("已校准表：编辑器克隆后不再平移 cts", () => {
  const { timelineCalibrationTrusted } = loadTimelineHelpers();
  const cts = Float64Array.from([0, 0.04, 0.08]);
  const trusted = {
    ctsSec: cts,
    mediaCtsSec: Float64Array.from(cts),
    calibrated: true,
    calibrateMethod: "videoframe-t0",
    chromeOffsetSec: 0.02,
  };
  assert.strictEqual(timelineCalibrationTrusted(trusted), true);
  assert.strictEqual(
    timelineCalibrationTrusted({ ...trusted, calibrated: false, calibrateMethod: "failed-no-frame" }),
    false
  );
  assert.strictEqual(timelineCalibrationTrusted({ ctsSec: cts, calibrated: true, calibrateMethod: "out-of-range" }), false);
  const fn = vtrim.slice(
    vtrim.indexOf("async function detectAndApplySourceTimeline"),
    vtrim.indexOf("async function ensureSourceTimelineForExport")
  );
  assert.ok(fn.includes("timelineCalibrationTrusted(shared)"));
  assert.ok(fn.includes("if (!trusted)"));
  assert.ok(fn.includes("calibrated: trusted ? true : false"));
  assert.ok(fn.includes("ctsSec: cts"), "须切片，禁止与外预览共用数组");
  const before = trusted.ctsSec[1];
  trusted.ctsSec[1] = 1.23;
  assert.ok(fn.includes("shared.ctsSec.slice()"), "克隆后改编辑器表不能写回原数组（源码须 slice）");
  trusted.ctsSec[1] = before;
});

t("未贴采样须吸到最近 CTS，禁止毫秒取整留下 3.008 缝", () => {
  const { alignTrimSecToSamples } = loadTimelineHelpers();
  const cts = Float64Array.from({ length: 120 }, (_, i) => i / 30);
  const tl = { fps: 30, ctsSec: cts };
  const sampleIndexAtSec = (timeline, sec) => {
    const arr = timeline.ctsSec;
    const t = Math.max(0, Number(sec) || 0);
    let ans = 0;
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] <= t + 1e-9) ans = i;
      else break;
    }
    return ans;
  };
  // 浏览器 currentTime 常停在采样缝上（diag 删段 3.008）；毫秒取整仍是 3.008
  assert.strictEqual(alignTrimSecToSamples(3.008, tl, sampleIndexAtSec), 3);
  assert.strictEqual(alignTrimSecToSamples(3.02, tl, sampleIndexAtSec), 3.033333333333333);
  assert.ok(vtrim.includes("snapToEncodeClock(t)"), "添加删除段须吸采样");
  assert.ok(vtrim.includes("snapToEncodeClock(Number(c.start)"), "完成提交红柄须再吸");
});

t("越过末采样的半开上界不要吸回末帧 CTS", () => {
  const { alignTrimSecToSamples, keepRangesForEncode } = {
    ...loadTimelineHelpers(),
    ...loadKeepFns(loadMp4Api()),
  };
  const nFrames = 90;
  const cts = Float64Array.from({ length: nFrames }, (_, i) => i / 30);
  const tl = { fps: 30, ctsSec: cts, mediaCtsSec: Float64Array.from(cts) };
  const last = cts[nFrames - 1];
  const hi = last + 1 / 30;
  const sampleIndexAtSec = (timeline, sec) => {
    const arr = timeline.ctsSec;
    const t = Math.max(0, Number(sec) || 0);
    let ans = 0;
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] <= t + 1e-9) ans = i;
      else break;
    }
    return ans;
  };
  const q = alignTrimSecToSamples(hi, tl, sampleIndexAtSec);
  assert.ok(q > last + 1e-3, `半开上界被吸回末帧：q=${q} last=${last}`);
  const keeps = keepRangesForEncode(
    { trimStart: 0, trimEnd: q, srcFps: 30, cutouts: [] },
    hi + 1,
    tl
  );
  assert.strictEqual(keeps.length, 1);
  assert.strictEqual(keeps[0].endF, nFrames, `末帧被黄柄提交丢掉 endF=${keeps[0].endF}`);
});

t("采样点保留全精度：毫秒取整会让删中间接点退回上一帧", () => {
  const { alignTrimSecToSamples, keepRangesForEncode } = {
    ...loadTimelineHelpers(),
    ...loadKeepFns(mockTimeline25(100)),
  };
  const api = mockTimeline25(100);
  // 非毫秒对齐：第 50 帧 CTS = 50/25 + 0.0004 = 2.0004
  const cts = Float64Array.from({ length: 100 }, (_, i) => i / 25 + 0.0004);
  const tl = { fps: 25, ctsSec: cts, mediaCtsSec: cts.slice() };
  const sampleIndexAtSec = (timeline, sec) => api.sampleIndexAtSec(timeline, sec);
  const kept = alignTrimSecToSamples(2.0004, tl, sampleIndexAtSec);
  assert.strictEqual(kept, 2.0004);
  const ms = Math.round(2.0004 * 1000) / 1000;
  assert.strictEqual(ms, 2);
  const editExact = {
    trimStart: 0.0004,
    trimEnd: 3.0004,
    srcFps: 25,
    cutouts: [{ start: 1.0004, end: 2.0004 }],
  };
  const editMs = {
    trimStart: 0,
    trimEnd: 3,
    srcFps: 25,
    cutouts: [{ start: 1, end: 2 }],
  };
  const a = keepRangesForEncode(editExact, 4, tl);
  const b = keepRangesForEncode(editMs, 4, tl);
  assert.strictEqual(a.length, 2);
  assert.strictEqual(b.length, 2);
  // 精确 CTS：删到 index 50，下一段从 index 51
  assert.ok(Math.abs(a[1].start - cts[51]) < 1e-9, `exact resume=${a[1].start}`);
  // 毫秒 2.000 落在 2.0004 之前 → index 49 → 下一段从 index 50（少删一帧）
  assert.ok(Math.abs(b[1].start - cts[50]) < 1e-9, `ms resume=${b[1].start}`);
  assert.ok(Math.abs(a[1].start - b[1].start) > 1e-4, "三处若一个取整一个不取整，接点差一帧");
});

t("外预览/编辑/GIF 同表同公式：非对齐 CTS 的删中间接点一致", () => {
  const api = mockTimeline25(80);
  const cts = Float64Array.from({ length: 80 }, (_, i) => i / 25 + 0.0004);
  const tl = { fps: 25, ctsSec: cts };
  const { keepRangesFromEdit, keepRangesForEncode } = loadKeepFns(api);
  const edit = {
    trimStart: 0.0004,
    trimEnd: 3.0004,
    srcFps: 25,
    cutouts: [{ start: 1.0004, end: 2.0004 }],
  };
  const outer = keepRangesForEncode(edit, 4, tl);
  const editor = keepRangesFromEdit(edit, 4, tl);
  const gif = keepRangesForEncode(edit, 4, tl);
  assert.strictEqual(outer.length, editor.length);
  assert.strictEqual(gif.length, editor.length);
  for (let i = 0; i < outer.length; i++) {
    assert.strictEqual(outer[i].start, editor[i].start);
    assert.strictEqual(outer[i].end, editor[i].end);
    assert.strictEqual(gif[i].start, editor[i].start);
    assert.strictEqual(gif[i].end, editor[i].end);
    assert.strictEqual(outer[i].startF, editor[i].startF);
    assert.strictEqual(gif[i].endF, editor[i].endF);
  }
});

t("中间段红柄闭区间 + 黄柄半开：三联 keep 接点同公式", () => {
  const api = mockTimeline25(200);
  const tl = { fps: 25, ctsSec: api.ctsSec, mediaCtsSec: api.mediaCtsSec };
  const { keepRangesFromEdit, keepRangesForEncode } = loadKeepFns(api);
  // 片头 2.0 / 删中间 [4.0, 5.0] / 片尾 7.0（半开）
  const edit = {
    trimStart: 2.0,
    trimEnd: 7.0,
    srcFps: 25,
    cutouts: [{ start: 4.0, end: 5.0 }],
  };
  const outer = keepRangesForEncode(edit, 8, tl);
  const editor = keepRangesFromEdit(edit, 8, tl);
  const gif = keepRangesForEncode(edit, 8, tl);
  assert.strictEqual(outer.length, 2);
  assert.strictEqual(editor.length, 2);
  assert.strictEqual(gif.length, 2);
  // 首 keep 止于红柄起点（闭区间起点）
  assert.ok(Math.abs(outer[0].end - 4.0) < 1e-9, `keep0.end=${outer[0].end}`);
  // 下一段从 cut end 下一 CTS
  const resume = 5.0 + 1 / 25;
  assert.ok(Math.abs(outer[1].start - resume) < 1e-9, `resume=${outer[1].start}`);
  // 末 keep 止于黄柄半开 end
  assert.ok(Math.abs(outer[1].end - 7.0) < 1e-9, `keep1.end=${outer[1].end}`);
  for (let i = 0; i < 2; i++) {
    assert.strictEqual(outer[i].start, editor[i].start);
    assert.strictEqual(outer[i].end, editor[i].end);
    assert.strictEqual(gif[i].start, editor[i].start);
    assert.strictEqual(gif[i].end, editor[i].end);
    assert.strictEqual(outer[i].startF, editor[i].startF);
    assert.strictEqual(gif[i].endF, editor[i].endF);
  }
});

t("红柄闭区间删到末采样：下一段不得再留这一帧；删空不退回全片", () => {
  const api = loadMp4Api();
  const { keepRangesForEncode } = loadKeepFns(api);
  const n = 90;
  const cts = Float64Array.from({ length: n }, (_, i) => i / 30);
  const tl = { fps: 30, ctsSec: cts, mediaCtsSec: Float64Array.from(cts) };
  const last = cts[n - 1];
  const hi = last + 1 / 30;
  const tail = keepRangesForEncode(
    { trimStart: 0, trimEnd: hi, srcFps: 30, cutouts: [{ start: 1, end: last }] },
    hi + 1,
    tl
  );
  assert.strictEqual(tail.length, 1, `删到末帧后不应再开一段：${tail.length}`);
  assert.ok(tail[0].endF <= n - 1, `末帧被删仍进 keep endF=${tail[0].endF}`);
  const prev = keepRangesForEncode(
    { trimStart: 0, trimEnd: hi, srcFps: 30, cutouts: [{ start: 1, end: cts[n - 2] }] },
    hi + 1,
    tl
  );
  assert.strictEqual(prev.length, 2);
  assert.ok(Math.abs(prev[1].start - last) < 1e-9, `倒数第二帧之后应留下末帧：${prev[1].start}`);
  assert.strictEqual(prev[1].endF, n);
  const wiped = keepRangesForEncode(
    { trimStart: 0, trimEnd: hi, srcFps: 30, cutouts: [{ start: 0, end: hi }] },
    hi + 1,
    tl
  );
  assert.strictEqual(wiped.length, 0, "整窗删空不得退回全片");
});

t("短于 50ms 的 keep：导出帧号不因 0.05 地板多切，时长=CTS 跨度", () => {
  const api = loadMp4Api();
  const { resolveKeepExportBounds } = loadBounds(api);
  const cts = Float64Array.from({ length: 60 }, (_, i) => i / 30);
  const tl = { fps: 30, ctsSec: cts, mediaCtsSec: Float64Array.from(cts) };
  const b = resolveKeepExportBounds({ start: cts[30], end: cts[31] }, tl, 30);
  assert.strictEqual(b.startF, 30);
  assert.strictEqual(b.endF, 31, `endF=${b.endF}（抬到 +50ms 会多切一帧）`);
  assert.ok(Math.abs(b.dur - 1 / 30) < 1e-6, `dur=${b.dur}`);
  const expStart = vtrim.indexOf("async function exportKeepVideo");
  const exp = vtrim.slice(expStart, vtrim.indexOf("window.DevToolsVtrimEditor =", expStart));
  assert.ok(exp.includes("resolveKeepExportBounds"));
  assert.ok(!exp.includes("start + 0.05"), "导出路径不得再把 end 抬到 start+0.05");
  const matStart = vbb.indexOf("const parts = [];");
  const mat = vbb.slice(matStart, vbb.indexOf("let ok = false", matStart));
  assert.ok(mat.includes("matTimeline?.ctsSec?.length ? endKeep"), mat);
});

t("批量漏传 file 不得借用当前预览条；诊断 JSON 不写采样表", () => {
  const resolve = vbb.slice(
    vbb.indexOf("function resolveVbbTimelineForFile"),
    vbb.indexOf("function cacheVbbTimelineForFile")
  );
  assert.ok(!resolve.includes("!file || active.file === file"), "漏传 file 会串表");
  assert.ok(resolve.includes("file && active.file === file"));
  assert.ok(vbb.includes("vbbEditNeedsExport(edit, duration, file"));
  assert.ok(vbb.includes("resolveVbbTimelineForFile(item.file, item.timeline"));
  const diag = vtrim.slice(vtrim.indexOf("const diag = {"), vtrim.indexOf("setExportProgress(true, 1, \"开始下载…\")"));
  assert.ok(diag.includes("delete copy.__vbbTimeline"), "诊断 JSON 不得内嵌整张 cts");
  const serStart = vbb.indexOf("function serializeVbbEditDraft");
  const ser = vbb.slice(serStart, vbb.indexOf("function vbbEditDraftSessionFiles", serStart));
  assert.ok(!ser.includes("__vbbTimeline"));
  assert.ok(!ser.includes("...edit"));
});

t("片头拖拽预览走帧内 seek，不把裸 CTS 交给 currentTime", () => {
  const setStart = vtrim.slice(vtrim.indexOf("function setStart("), vtrim.indexOf("function setEnd("));
  assert.ok(setStart.includes("seekSecForTime(sourceTimeline, startSec, sourceFps)"));
  assert.ok(!setStart.includes("previewSeek(startSec"));
  assert.ok(vtrim.includes("inclusiveSampleAtSec"));
});

t("外预览片头落在 startF 帧内，不 seek 裸 keep.start", () => {
  assert.ok(vbb.includes("function vbbKeepHeadSeekSec"));
  assert.ok(vbb.includes("frameSeekSec(timeline, startF)"));
  const done = vbb.slice(vbb.indexOf("外预览落点与成片 keep 首帧一致"), vbb.indexOf("syncVbbEditPreview();", vbb.indexOf("外预览落点与成片 keep 首帧一致")));
  assert.ok(done.includes("vbbKeepHeadSeekSec"));
  assert.ok(!/encodeKeeps\[0\]\?\.start/.test(done));
});

function loadRetarget(mp4Api) {
  const fn = vtrim.match(/function retargetSecAfterClockShift\(oldTimeline, newTimeline, sec, edge\) \{[\s\S]*?\n  \}/);
  assert.ok(fn, "须能抽出 retargetSecAfterClockShift");
  const box = { window: { DevToolsMp4Timeline: mp4Api } };
  vm.runInNewContext(
    `
    const window = this.window;
    ${fn[0]}
    this.retargetSecAfterClockShift = retargetSecAfterClockShift;
    `,
    box
  );
  return box.retargetSecAfterClockShift;
}

function shiftedPair(fps, n, x) {
  const oldTl = { fps, ctsSec: Float64Array.from({ length: n }, (_, i) => i / fps) };
  const newTl = {
    fps,
    ctsSec: Float64Array.from({ length: n }, (_, i) => i / fps + x),
    mediaCtsSec: Float64Array.from(oldTl.ctsSec),
    chromeOffsetSec: x,
  };
  return { oldTl, newTl };
}

t("校准平移后片头跟预览帧内点，不跟裸 CTS 退上一帧", () => {
  const api = loadMp4Api();
  const retarget = loadRetarget(api);
  // 偏移小于 1/4 帧：裸 CTS 落到上一帧，帧内点仍是原帧
  const xSmall = 0.005;
  const p30 = shiftedPair(30, 90, xSmall);
  const start30 = 10 / 30;
  assert.strictEqual(api.sampleRangeForKeep(p30.newTl, start30, 1).startF, 9, "旧 CTS 在新表上是上一帧");
  const park = api.frameSeekSec(p30.oldTl, 10);
  assert.strictEqual(api.inclusiveSampleAtSec(p30.newTl, park), 10, "预览帧内点仍是帧 10");
  const next30 = retarget(p30.oldTl, p30.newTl, start30, "start");
  assert.ok(Math.abs(next30 - (start30 + xSmall)) < 1e-9, `钉到画面那一帧：${next30}`);
  assert.strictEqual(api.sampleRangeForKeep(p30.newTl, next30, 1).startF, 10);

  // 偏移大于 1/4 帧：画面也已经是上一帧，必须跟着画面，不能把帧号硬留在 10
  const xBig = 0.02;
  const pBig = shiftedPair(30, 90, xBig);
  const shown = retarget(pBig.oldTl, pBig.newTl, start30, "start");
  assert.strictEqual(api.sampleRangeForKeep(pBig.newTl, shown, 1).startF, 9);

  // 60fps 帧距 16.7ms，20ms 偏移让裸 CTS 退两档，帧内点只退一档。GIF 要跟画面。
  const p60 = shiftedPair(60, 120, xBig);
  const start60 = 10 / 60;
  assert.strictEqual(api.sampleRangeForKeep(p60.newTl, start60, 1).startF, 8, "裸 CTS 退到帧 8");
  const next60 = retarget(p60.oldTl, p60.newTl, start60, "start");
  assert.strictEqual(api.sampleRangeForKeep(p60.newTl, next60, 1).startF, 9, "画面在帧 9");

  // 静帧 100ms（下标 1）：1/4 帧内距 25ms，20ms 偏移只让裸 CTS 退帧，画面仍是这一帧
  const oldCts = [0, 0.033, 0.133, 0.166, 0.2, 0.5, 0.6];
  const oldTl = { fps: 30, ctsSec: Float64Array.from(oldCts) };
  const newTl = {
    fps: 30,
    ctsSec: Float64Array.from(oldCts, (t) => t + xBig),
    mediaCtsSec: Float64Array.from(oldCts),
  };
  assert.strictEqual(api.sampleRangeForKeep(newTl, 0.033, 1).startF, 0, "静帧裸 CTS 退到上一帧");
  const held = retarget(oldTl, newTl, 0.033, "start");
  assert.ok(Math.abs(held - (0.033 + xBig)) < 1e-9, `静帧钉住画面：${held}`);
  assert.strictEqual(api.sampleRangeForKeep(newTl, held, 1).startF, 1);

  const ms10 = Math.round((10 / 30) * 1000) / 1000;
  const seamTl = shiftedPair(30, 90, 0.003);
  assert.strictEqual(api.inclusiveSampleAtSec(seamTl.oldTl, ms10), 10, "含缝仍是帧 10");
  const seam = retarget(seamTl.oldTl, seamTl.newTl, ms10, "start");
  assert.strictEqual(api.sampleRangeForKeep(seamTl.newTl, seam, 1).startF, 10, "含缝且偏移小于帧内距仍是帧 10");
});

t("未裁片头保持 0；片尾半开与红柄闭区间不跟着片头吸", () => {
  const api = loadMp4Api();
  const retarget = loadRetarget(api);
  const x = 0.02;
  const { oldTl, newTl } = shiftedPair(30, 60, x);
  assert.strictEqual(retarget(oldTl, newTl, 0, "start"), 0, "帧 0 不得抬成 chromeOffset");
  assert.strictEqual(retarget(oldTl, newTl, 0.01, "start"), 0, "仍在首帧内也保持 0");

  const endSec = 20 / 30;
  const endNext = retarget(oldTl, newTl, endSec, "end");
  assert.ok(Math.abs(endNext - (endSec + x)) < 1e-9, `片尾钉到新 CTS：${endNext}`);
  assert.strictEqual(api.exclusiveEndIndexAtSec(newTl, endNext), 20, "半开上界帧号不变");
  assert.ok(Number.isNaN(retarget(oldTl, newTl, 60 / 30, "end")), "已含满旧表的片尾不要吸成 lastCts");

  const cutSec = 6 / 30 - 0.0004;
  assert.strictEqual(api.sampleIndexAtSec(oldTl, cutSec), 5);
  assert.strictEqual(api.inclusiveSampleAtSec(oldTl, cutSec), 6, "0.4ms 含缝会进下一帧");
  const cutNext = retarget(oldTl, newTl, cutSec, "cut");
  assert.ok(Math.abs(cutNext - (5 / 30 + x)) < 1e-9, "红柄走闭区间，不因含缝进下一帧");
});

t("导出帧号跟半开窗走，不另钉 keep.startF", () => {
  const api = loadMp4Api();
  const { resolveKeepExportBounds } = loadBounds(api);
  const cts = Float64Array.from({ length: 90 }, (_, i) => i / 30);
  const tl = { fps: 30, ctsSec: cts, mediaCtsSec: Float64Array.from(cts) };
  const b = resolveKeepExportBounds({ start: cts[10], end: cts[40], startF: 11, endF: 40 }, tl, 30);
  assert.strictEqual(b.startF, 10, "秒值已在帧 10 时，不因旧 startF 再加一帧");
  assert.strictEqual(b.endF, 40);
  assert.strictEqual(b.demuxStartF, 10);
});

console.log(`vbb-preview-encode-align.test.js: ${n} passed`);

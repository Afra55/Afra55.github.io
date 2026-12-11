#!/usr/bin/env node
"use strict";

/**
 * 黑盒帧率硬约束单测 + 与 10-shared-encode.js 源码同步检查。
 * 产品约定：拼接仍为「多段→一条 MP4→一条 GIF」；电影片段走整除档 + 电影向压缩。
 */
const fs = require("fs");
const path = require("path");
const {
  blackboxFpsCandidates,
  blackboxIsMovieLike,
  blackboxPrimaryFps,
  blackboxFpsFloor,
  blackboxIsFloorFps,
  resolveBlackboxFpsList,
  gifEffectivePlaybackFps,
  assertGifFpsAllowed,
  isFluentTierFps,
  HIGH_PRIMARY_SPAN_SEC,
  MID_SPAN_SEC,
  blackboxKeepQualityUntilFloor,
  blackboxShouldSkipFineQi,
  blackboxShouldSkipNarrowerWidth,
  blackboxShouldSkipHighFpsByDuration,
  blackboxShouldSkipFpsByCal,
  KEEP_Q_MAX_SPAN_SEC,
} = require("./lib/vbb-blackbox-fps.js");

function assert(cond, msg) {
  if (!cond) throw new Error(msg || "assert failed");
}

assert(JSON.stringify(blackboxFpsCandidates(24)) === JSON.stringify([24, 15, 12]), "24 电影 → 24/15/12");
assert(JSON.stringify(blackboxFpsCandidates(23.976)) === JSON.stringify([24, 15, 12]), "23.976 → 24/15/12");
assert(JSON.stringify(blackboxFpsCandidates(25)) === JSON.stringify([25, 15, 12.5]), "25 屏录 → 25/15/12.5");
assert(JSON.stringify(blackboxFpsCandidates(30)) === JSON.stringify([30, 15, 12]), "30 → 30/15/12");
assert(JSON.stringify(blackboxFpsCandidates(0)) === JSON.stringify([20, 15, 12]), "未知默认");
assert(blackboxFpsCandidates(24).includes(15), "24 源必须含 15");
assert(blackboxFpsCandidates(25).includes(15), "25 源必须含 15");
assert(!blackboxFpsCandidates(25).includes(20), "25 源不得含 20");
assert(!blackboxFpsCandidates(24).includes(20), "24 源不得含 20");

assert(blackboxIsMovieLike(24) === true, "24 是电影");
assert(blackboxIsMovieLike(23.976) === true, "23.976 是电影");
assert(blackboxIsMovieLike(30) === true, "30 是电影向");
assert(blackboxIsMovieLike(25) === false, "25 是屏录向");
assert(blackboxIsMovieLike(0) === true, "未知默认电影向");

assert(blackboxPrimaryFps(10, 24) === 24, "电影短片主试 24");
assert(blackboxPrimaryFps(20, 24) === 24, "电影长片仍先试最高整除档 24");
assert(blackboxPrimaryFps(30, 30) === 30, "30fps 源一律先 30");
assert(blackboxPrimaryFps(10, 25) === 25, "屏录短片主试 25");
assert(JSON.stringify(resolveBlackboxFpsList(10, 24)) === JSON.stringify([24, 15, 12]), "电影短片列表含 15");
assertGifFpsAllowed(24, 15, "电影 15");
assertGifFpsAllowed(25, 15, "屏录 15");
assert(JSON.stringify(resolveBlackboxFpsList(30, 30)) === JSON.stringify([30, 15, 12]), "30 源长片仍含高档");

assert(gifEffectivePlaybackFps(24) === 25, "24→厘秒4→25 有效（GIF 限制）");
assertGifFpsAllowed(24, 24, "电影 24");
assertGifFpsAllowed(24, 12, "电影 12");
assertGifFpsAllowed(25, 25, "屏录 25");

let threw = false;
try {
  assertGifFpsAllowed(24, 20, "应拒绝");
} catch (_) {
  threw = true;
}
assert(threw, "24 源不得成片 20");

assert(isFluentTierFps(10, 24, 24), "电影短片 24 流畅");
assert(HIGH_PRIMARY_SPAN_SEC === 16 && MID_SPAN_SEC === 24, "时长分档");
assert(KEEP_Q_MAX_SPAN_SEC === 10, "守80仅≤10s");
assert(blackboxKeepQualityUntilFloor(6.5) === true, "0087 短片守80");
assert(blackboxKeepQualityUntilFloor(15.8) === false, "601 长片不守80掉帧");
assert(blackboxKeepQualityUntilFloor(15.8, false) === false, "默认关：长片不守80");
assert(blackboxKeepQualityUntilFloor(15.8, true) === true, "画质优先：长片也守80");
assert(blackboxKeepQualityUntilFloor(28.3, true) === true, "画质优先：任意时长守80");
assert(blackboxShouldSkipFineQi(1, 1.4) === true, "远超预算跳 q4");
assert(blackboxShouldSkipFineQi(1, 1.1) === false, "贴预算打细档");
assert(blackboxShouldSkipFineQi(3, 2) === false, "q8 不跳");
assert(blackboxShouldSkipNarrowerWidth(13.25e6, 420, 400, 10e6) === true, "面积外推跳 400");
assert(blackboxShouldSkipNarrowerWidth(12.86e6, 420, 380, 10e6) === false, "贴线不跳 380");
assert(blackboxShouldSkipHighFpsByDuration(25, 28.3) === true, "28s@25 跳过高档穷举");
assert(blackboxShouldSkipHighFpsByDuration(15, 28.3) === false, "15 必试");
assert(blackboxShouldSkipHighFpsByDuration(20, 15.8) === false, "16s@20 仍试");
assert(blackboxShouldSkipHighFpsByDuration(12.5, 38.1, 25) === false, "底档 12.5 不得因时长跳过");
assert(blackboxShouldSkipFpsByCal(20, 25, 27e6, 10e6) === true, "25@27MB 外推 20 仍超");
assert(blackboxShouldSkipFpsByCal(15, 25, 27e6, 10e6) === false, "标定后 15 仍试");
assert(blackboxFpsFloor(16, 30) === 12, "30 源底档 12");
assert(blackboxFpsFloor(19, 25) === 12.5, "25 源底档 12.5");
assert(blackboxIsFloorFps(15, 24, 16) === false, "画质优先/长片：15 不是 floor");
assert(blackboxIsFloorFps(15, 25, 19) === false, "屏录长片：15 不是 floor");
assert(blackboxIsFloorFps(15, 28.4, 16) === false, "910 类源：15 不是 floor");
assert(blackboxIsFloorFps(12, 24, 16) === true, "24 源底档 12");
assert(blackboxIsFloorFps(12.5, 25, 19) === true, "25 源底档 12.5");
assert(blackboxIsFloorFps(12, 28.4, 16) === true, "默认档底档 12");
assert(
  blackboxShouldSkipFpsByCal(12, 15, 16e6, 10e6, 30) === false,
  "15@380 仍超不得外推跳过 12"
);
assert(
  blackboxShouldSkipFpsByCal(12.5, 15, 18e6, 10e6, 25) === false,
  "15 超限不得外推跳过 12.5"
);

{
  const encPath = path.join(__dirname, "extra-panels/v2g-suite-src/10-shared-encode.js");
  const src = fs.readFileSync(encPath, "utf8");
  assert(
    /src\s*>=\s*23\.5\s*&&\s*src\s*<\s*24\.5\s*\)\s*return\s*\[\s*24\s*,\s*15\s*,\s*12\s*\]/.test(src),
    "源码须含 24→[24,15,12]"
  );
  assert(
    /src\s*>=\s*24\.5\s*&&\s*src\s*<=\s*25\.8\s*\)\s*return\s*\[\s*25\s*,\s*15\s*,\s*12\.5\s*\]/.test(src),
    "源码须含 25→[25,15,12.5]"
  );
  assert(/blackboxIsMovieLike/.test(src), "须有电影向判定");
  assert(/bisectWidthAtQuality|trialCache/.test(src), "须有宽度二分/试档缓存");
  assert(/V2G_BLACKBOX_LETGO_WIDTHS\s*=\s*\[\s*420\s*,\s*400\s*,\s*380\s*\]/.test(src), "须有 420→400→380");
  assert(/V2G_BLACKBOX_QUALITY_KEEP_MIN_GQ\s*=\s*80/.test(src), "短片降帧前画质底须 ≥80");
  assert(/V2G_BLACKBOX_KEEP_Q_MAX_SPAN_SEC\s*=\s*10/.test(src), "守80仅≤10s");
  assert(/blackboxKeepQualityUntilFloor\(span,\s*qualityFirst\)/.test(src), "守80须接受画质优先开关");
  assert(/clipOpts\.qualityFirst/.test(src), "画质优先须由调用方显式传入");
  const vbbUi = fs.readFileSync(path.join(__dirname, "extra-panels/v2g-suite-src/40-vbb.js"), "utf8");
  assert(/devtools-vbb-quality-first/.test(vbbUi), "黑盒面板须记住画质优先");
  assert(/qualityFirst:\s*vbbQualityFirstOn\(\)/.test(vbbUi), "黑盒编码须传入画质优先");
  assert(/function vbbEncodeUsedSeed/.test(vbbUi), "沿用标签须看 seed 是否真正交付");
  assert(!/const usedSeed = Boolean\(seedFor/.test(vbbUi), "不得把「有 seed」当成沿用成功");
  assert(/blackboxDisplayFps\(encoded\)/.test(vbbUi), "结果卡 fps 用编码目标档");
  {
    const m = vbbUi.match(/function vbbEncodeUsedSeed\(encoded\) \{[\s\S]*?\n      \}/);
    assert(m, "须能抽出 vbbEncodeUsedSeed");
    const used = new Function(`${m[0]}; return vbbEncodeUsedSeed;`)();
    assert(used({ seedDelivered: true, fps: 15 }) === true, "进预算才沿用");
    assert(used({ fps: 24 }) === false, "seed 超限掉进阶梯不算沿用");
    assert(used(null) === false, "无成片不算沿用");
  }
  const vtrimEd = fs.readFileSync(path.join(__dirname, "lib/vtrim-editor.js"), "utf8");
  assert(/END_KEEP_SEC\s*=\s*1\s*\/\s*25/.test(vtrimEd), "编辑预览片尾半开兜底 1/25s");
  assert(/半开上界|last\.end - endKeep/.test(vtrimEd), "暂停须停在 exclusive end 前一源帧");
  assert(/from currentTime|a = t|当前进度/.test(vtrimEd) && /addCutoutAtPlayhead/.test(vtrimEd), "删中间从播放头起");
  assert(/function resolveKeepFps/.test(vtrimEd) && /function secToFrame/.test(vtrimEd), "须有源帧时钟");
  assert(/ENCODE_CUT_JUNCTION_PAD_FRAMES\s*=\s*0/.test(vtrimEd), "成片不再叠接点垫");
  assert(/return keepRangesFromEdit\(edit, duration(?:,\s*\w+)?\)/.test(vtrimEd), "成片 keep ≡ 预览 keep");
  assert(/snapToEncodeClock|成片时钟吸附/.test(vtrimEd), "片尾抬手成片时钟吸附");
  assert(/trimStart:\s*quantizeTrimSec\(startSec\)/.test(vtrimEd), "完成编辑须提交黄柄所见 trimStart，勿预加 START_KEEP");
  assert(/function keepRangesForEncode/.test(vtrimEd), "成片须有 keepRangesForEncode");
  assert(/下载编辑后的视频/.test(vtrimEd) && /function exportKeepVideo/.test(vtrimEd), "编辑层须能下载编辑后 mp4");
  assert(/正在导出/.test(vtrimEd) && /export-progress/.test(vtrimEd), "下载编辑后视频须有进度反馈");
  assert(/keepRangesForEncode\(edit, duration(?:,\s*\w+)?\)/.test(vtrimEd), "exportKeepVideo 须按成片 keep 切片");
  {
    const n = vtrimEd.match(/function normalizeCutouts\([\s\S]*?return merged;\s*\}/);
    const k = vtrimEd.match(/function keepRangesFromEdit\(edit, duration(?:,\s*\w+)?\) \{[\s\S]*?return keeps;\s*\}/);
    const ke = vtrimEd.match(/function keepRangesForEncode\(edit, duration(?:,\s*\w+)?\) \{[\s\S]*?\n  \}/);
    const resolveEnd = vtrimEd.match(/function resolveEndKeepSec\(editOrFps\) \{[\s\S]*?\n  \}/);
    const resolveStart = vtrimEd.match(/function resolveStartKeepSec\(editOrFps\) \{[\s\S]*?\n  \}/);
    const resolveKeep = vtrimEd.match(/function resolveKeepFps\(editOrFps\) \{[\s\S]*?\n  \}/);
    const secToFrame = vtrimEd.match(/function secToFrame\(sec, fps\) \{[\s\S]*?\n  \}/);
    const frameToSec = vtrimEd.match(/function frameToSec\(frame, fps\) \{[\s\S]*?\n  \}/);
    const displayFrame = vtrimEd.match(/function displayFrameAtSec\(sec, fps\) \{[\s\S]*?\n  \}/);
    const normalizeFps = vtrimEd.match(/function normalizeSourceFps\(raw\) \{[\s\S]*?\n  \}/);
    assert(
      n && k && ke && resolveEnd && resolveStart && resolveKeep && secToFrame && frameToSec && displayFrame && normalizeFps,
      "须能抽出 keepRangesFromEdit / keepRangesForEncode"
    );
    const fns = new Function(`
      const MIN_SPAN = 0.5, MIN_CUTOUT = 0.2, END_KEEP_SEC = 1 / 25, START_KEEP_SEC = 1 / 50, FRAME_SNAP_SEC = 1 / 30;
      const DEFAULT_FRAME_FPS = 30, ENCODE_BOUND_PAD_SEC = 0, ENCODE_CUT_JUNCTION_PAD_FRAMES = 0;
      ${normalizeFps[0]}
      ${resolveKeep[0]}
      ${secToFrame[0]}
      ${frameToSec[0]}
      ${displayFrame[0]}
      ${resolveEnd[0]}
      ${resolveStart[0]}
      ${n[0]}
      ${k[0]}
      ${ke[0]}
      return { keepRangesFromEdit, keepRangesForEncode };
    `)();
    const ks = fns.keepRangesFromEdit({ trimStart: 0, trimEnd: 10, cutouts: [{ start: 2, end: 4 }], srcFps: 25 }, 10);
    assert(ks.length === 2, "中间删除应得两段 keep");
    assert(Math.abs(ks[0].start - 0) < 1e-6, "预览 keep 片头须对齐黄柄（0）");
    assert(Math.abs(ks[0].end - 2) < 1e-6, "上一段 exclusive end = 红柄起点");
    assert(Math.abs(ks[1].start - (4 + 1 / 25)) < 1e-6, "下一段从 cut.end+1 帧起");
    assert(Math.abs(ks[1].end - 10) < 1e-6, "末段 exclusive end = 黄柄");
    const enc = fns.keepRangesForEncode({ trimStart: 0, trimEnd: 10, cutouts: [{ start: 2, end: 4 }], srcFps: 25 }, 10);
    assert(enc.length === 2, "成片 keep 仍两段");
    assert(Math.abs(enc[0].start - ks[0].start) < 1e-9, "成片≡预览");
    assert(Math.abs(enc[0].end - ks[0].end) < 1e-9, "成片≡预览");
    assert(Math.abs(enc[1].start - ks[1].start) < 1e-9, "成片≡预览");
    assert(Math.abs(enc[1].end - ks[1].end) < 1e-9, "成片≡预览");

    const p = vtrimEd.match(/function previewSeekForKeepRanges\(keeps, t, opts\) \{[\s\S]*?\n  \}/);
    assert(p, "须能抽出 previewSeekForKeepRanges");
    const seekFn = new Function(`
      const END_KEEP_SEC = 1 / 25;
      const DISPLAY_SEEK_EPS = 1e-4;
      function resolveEndKeepSec() { return END_KEEP_SEC; }
      ${p[0]}
      return previewSeekForKeepRanges;
    `)();
    const ek = { endKeepSec: 1 / 25 };
    const into = Math.min((1 / 25) * 0.45, Math.max((1 / 25) * 0.25, 0.0005));
    assert(seekFn(ks, 1, { paused: false, ...ek }) == null, "keep 内不应跳");
    const skipTo = seekFn(ks, 3, { paused: false, ...ek });
    assert(Math.abs(skipTo - (ks[1].start + into)) < 1e-6, "cutout 内须跳到下一段帧内");
    assert(Math.abs(seekFn(ks, ks[0].end, { paused: false, ...ek }) - (ks[1].start + into)) < 1e-6, "keep 终点须跳下一段");
    assert(Math.abs(seekFn(ks, 2, { paused: false, ...ek }) - (ks[1].start + into)) < 1e-9, "红柄起点须已在删段内并跳下一段");
    const early = ks[1].start - 0.015;
    assert(Math.abs(seekFn(ks, early, { paused: false, ...ek }) - (ks[1].start + into)) < 1e-6, "下一段前 15ms 仍须跳，勿少删");
    assert(Math.abs(seekFn(ks, ks[1].end, { paused: false, ...ek }) - (ks[0].start + into)) < 1e-6, "末段后播放须循环到首段帧内");
    assert(seekFn(ks, ks[1].end - 1 / 25, { paused: false, ...ek }) == null, "末帧 CTS 仍在半开窗内，播放不回绕");
    const pausedAtEnd = seekFn(ks, ks[1].end, { paused: true, ...ek });
    const endCts = ks[1].end - 1 / 25;
    assert(
      pausedAtEnd != null && pausedAtEnd > endCts + (1 / 25) * 0.15 && pausedAtEnd < ks[1].end,
      "暂停停在末帧内部，不贴裸 CTS"
    );
  }
  assert(/previewSeekForKeepRanges/.test(vbbUi) && /is-edit-crop/.test(vbbUi), "外预览须跳 cutouts 并套 crop");
  assert(/formatVbbQualityBit|gifskiQuality/.test(vbbUi), "结果卡须用字段展示 gifski 画质");
  assert(/snapNudgeToShown/.test(vtrimEd), "片头片尾微调松手须对齐解码画面");
  assert(/object-fit:\s*fill/.test(fs.readFileSync(path.join(__dirname, "styles/panels/vbb.css"), "utf8")), "裁切外预览须 fill 对齐绿框");
  assert(/vbb-file-edit-actions/.test(fs.readFileSync(path.join(__dirname, "panels/vbb.html"), "utf8")), "编辑按钮须独立 actions 行");
  assert(/vbbKeepRangesForEncode/.test(vbbUi), "黑盒编码须用成片 keep");
  assert(/devtools:pending-files/.test(vbbUi), "须接住 early capture 选文件");
  assert(/translate\(|clipPath/.test(vbbUi), "外预览裁切须 clip + 放大绿框");
  assert(/exportKeepVideo/.test(vbbUi), "黑盒删中间拼接须走同一套导出");
  assert(/force serial: cutouts|needsMaterialize/.test(vbbUi), "有删中间时批量须串行防第二路僵死");
  assert(!/编码无进度超时，已跳过该条|单条转换超时，已跳过|VBB_ITEM_STALL_MS|VBB_ITEM_HARD_MS/.test(vbbUi), "批量不得因进度/硬超时跳过");
  assert(/VBB_STALL_HINT_MS|still waiting \(no skip\)/.test(vbbUi), "无进度时只提示续等，不 skip");
  // 已用时改由进度条两行展示；stall 只刷新阶段，避免长串挤掉阶段信息
  assert(
    /已用时由进度条两行展示|formatMobileTwoLineProgress/.test(vbbUi + src),
    "stall 不写「本条已」长串；已用时由手机两行进度展示"
  );
  assert(!/本条已\$\{wall\}s（正常试档中，可取消）/.test(vbbUi), "stall 不得再塞本条已长串");
  assert(/导出 RGBA · 已 \$\{sec\}s（解码中）|解码中/.test(src), "分块导出须有心跳，避免手机批量假死提示");
  assert(
    /releaseVbbEncodeHeapAfterClip|重建编码器 · 准备下一条|recycleFfmpeg/.test(vbbUi),
    "批量条间须释放/重建堆（手机 recycle）"
  );
  assert(/沿用帧率/.test(src), "seed 须只沿用帧率");
  assert(/忽略缓存宽/.test(src), "桌面 seed 仍忽略缓存宽，不得从上次加宽逐档降");
  assert(/isLikelyMobileBrowser\(\)/.test(src), "缓存宽试枪仅手机");
  assert(/不从缓存宽往下啃/.test(src), "手机超限须退回 420，不得往下啃缓存宽");
  assert(/seedDelivered:\s*true/.test(src), "seed 进预算才打沿用标记");
  assert(/从该档继续降/.test(src), "沿用超限须从这一枪继续降");
  assert(/不回阶梯起点/.test(src), "沿用超限不得退回阶梯起点");
  assert(!/→ 完整阶梯/.test(src), "沿用超限不再改走完整阶梯");
  assert(/function blackboxSeedOverContinue/.test(src), "须有沿用超限续档");
  {
    const m = src.match(/function blackboxSeedOverContinue\(fpsList, tried\) \{[\s\S]*?\n      \}/);
    assert(m, "须能抽出 blackboxSeedOverContinue");
    const fn = new Function(
      `const V2G_BLACKBOX_QUALITY = 1;
       const V2G_BLACKBOX_BASE_W = 420;
       const V2G_BLACKBOX_QUALITY_LADDER = [1, 4, 6, 8, 15, 18, 22, 30];
       ${m[0]}
       return blackboxSeedOverContinue;`
    )();
    const movie = [24, 15, 12];
    const floor = fn(movie, { fps: 12, maxW: 380, quality: 1 });
    assert(JSON.stringify(floor.fpsList) === "[12]", "12fps 超限不得再试 24/15");
    assert(floor.cursor.fps === 12 && floor.cursor.maxW === 380 && floor.cursor.nextQi === 1, "同宽从下一档画质起");
    const mid = fn(movie, { fps: 15, maxW: 420, quality: 1 });
    assert(JSON.stringify(mid.fpsList) === "[15,12]", "15fps 超限只留 15 和更低档");
    assert(mid.fpsList[0] !== 24, "不得从阶梯起点 24 重开");
    assert(mid.cursor.maxW === 420 && mid.cursor.nextQi === 1, "420 满画质的下一档仍是同宽降画质");
    const deep = fn(movie, { fps: 12, maxW: 380, quality: 8 });
    assert(deep.cursor.nextQi === 4, "已试到 q8 则从 q15 起");
    assert(deep.fpsList.indexOf(24) < 0 && deep.fpsList.indexOf(15) < 0, "底档超限不回高帧");
    const none = fn(movie, null);
    assert(none.cursor == null && none.fpsList.length === 3, "没有已试档时不改阶梯");
  }
  assert(/function blackboxDisplayFps/.test(src), "便签 fps 须跟编码目标档");
  assert(/fps\/maxW 取本次成片目标档/.test(src), "撞档须保存阶梯落地后的 fps");
  {
    const disp = src.match(/function blackboxDisplayFps\(c\) \{[\s\S]*?\n      \}/);
    const lab = src.match(/function formatBlackboxFpsLabel\(c\) \{[\s\S]*?\n      \}/);
    assert(disp && lab, "须能抽出 blackboxDisplayFps / formatBlackboxFpsLabel");
    const fns = new Function(
      `${disp[0]}\n${lab[0]}\nreturn { blackboxDisplayFps, formatBlackboxFpsLabel };`
    )();
    assert(fns.blackboxDisplayFps({ fps: 15, playbackFps: 14.3 }) === 15, "15 档不得显示 14.3");
    assert(fns.formatBlackboxFpsLabel({ fps: 15, playbackFps: 14.3 }) === "15FPS", "便签写 15FPS");
    assert(fns.formatBlackboxFpsLabel({ fps: 12.5, playbackFps: 12.5 }) === "12.5FPS", "12.5 保持一位小数");
    assert(fns.blackboxDisplayFps({ fps: 24, playbackFps: 25 }) === 24, "展示跟阶梯目标而不是厘秒 25");
    assert(fns.formatBlackboxFpsLabel({ playbackFps: 14.3 }) === "14.3FPS", "没有目标 fps 才用有效播放");
  }
  assert(/VBB_FEATURE_SCHEME_VER\s*=\s*4/.test(src), "改 seed 特征策略须 bump 缓存版本");
  assert(/vbbSeedFitsMeta|vbbSchemeSizeBucket|vbbSrcFpsBucket/.test(src), "沿用须校验分辨率/帧率");
  assert(/devtools-vbb-scheme/.test(src), "撞档须走 IndexedDB");
  assert(/adjustVbbSeedForQuality/.test(src), "先撞档再按画质调档");
  assert(/加速\/画质不进键|不含加速\/画质/.test(src), "v3 键不含加速与画质");
  assert(/只按时长/.test(src), "须显式禁止只按时长沿用");
  assert(/vbbFeatureSchemeMem/.test(src), "同轮须走内存特征库");
  assert(!/function shouldReuseVbbFirstPlan/.test(src), "旧 firstSeed 同轮逻辑须移除");
  assert(/devtools-vbb-feature-scheme-v1/.test(src), "旧 LS 键仅作迁移源");
  assert(/chunkTargetRequested/.test(src), "压缩时长须按请求份额对准目标");
  assert(
    /vbbFeatureSchemeMem\.clear|syncVbbFeatureSchemeMemFromStore/.test(src),
    "特征内存须与持久库对齐"
  );
  const gifskiCore = fs.readFileSync(path.join(__dirname, "ffmpeg-bridge/gifski-core.js"), "utf8");
  assert(!/srcSpan\s*\+\s*0\.05/.test(gifskiCore), "原生 gifski 不得再给片尾 +50ms");
  assert(/-ss"[\s\S]{0,80}opts\.startSec/.test(gifskiCore), "原生裁剪须有 -ss");
  assert(/setpts=PTS-STARTPTS/.test(gifskiCore), "原生须复位 PTS，避免片头 delay 被 start_time 拉长");
  assert(/"-r"[\s\S]{0,40}opts\.fps/.test(gifskiCore), "原生 gifski 须显式 -r fps");
  assert(!/gsArgs[\s\S]{0,220}--threads/.test(gifskiCore), "gifski 1.34 不得传 --threads");
  assert(/durationsForGifskiWasmPts/.test(src), "wasm 须修正末帧 delay 当片头 PTS");
  assert(/canPassFps \? fpsInt : undefined/.test(src), "均匀 delay 须走 fps 参数而非 durations");
  {
    const m = src.match(/function durationsForGifskiWasmPts\([\s\S]*?return out;\s*\}/);
    assert(m, "须能抽出 durationsForGifskiWasmPts");
    const fn = new Function(`${m[0]}; return durationsForGifskiWasmPts;`)();
    const got = fn([50, 50, 2900]);
    assert(got[0] === 50 && got[1] === 2900 && got[2] === 50, "末帧 2.9s 须挪到倒数第二帧");
    assert(got[got.length - 1] === 50, "wasm 第 0 帧 PTS 须为一拍");
  }
  assert(/blackboxShouldSkipNarrowerWidth/.test(src), "须有面积外推跳宽");
  assert(/blackboxShouldSkipHighFpsByDuration/.test(src), "须有长片跳过高档穷举");
  assert(/function blackboxIsFloorFps/.test(src), "须有 15 非底档判定");
  assert(/Math\.abs\(\s*f\s*-\s*15\s*\)\s*<\s*0\.2\)\s*return false/.test(src), "isFloorFps 须排除 15");
  assert(
    /allowBelowKeepQ && !shortKeepQ && !isFloorFps && wi === 0/.test(src),
    "底档不得在 420 先降到 q<80"
  );
  assert(
    /!\(isFloorFps && lastStep && !belowKeepOnly\)/.test(src),
    "底档须实试 380@≥80，不得面积外推跳过"
  );
  assert(/底档≥80仍超/.test(src), "画质优先须先试完底档≥80 再允许<80");
  assert(/allowBelowKeepQ:\s*!shortKeepQPick/.test(src), "守80阶段不得选 q<80");
  assert(/keepQuality:\s*true/.test(src), "守80时 compressAt 不得锁 q70");
  assert(/vbbPickNote/.test(src), "≥80 塞不进须在结果说明");
  assert(
    /blackboxShouldSkipFpsByCal\(fps, cal\.fps, cal\.blob\.size, V2G_BLACKBOX_MAX_BYTES,\s*srcFps\)/.test(
      src
    ),
    "外推跳帧须传入 srcFps 以保住底档"
  );
  assert(/V2G_GIFSKI_WASM_MAX_FRAMES/.test(src), "须有 wasm 分块安全帧上限");
  assert(/V2G_BLACKBOX_QUALITY_LADDER\s*=\s*\[\s*1\s*,\s*4\s*,\s*6\s*,\s*8\s*,/.test(src), "92–83 须有细档 q4/q6");
  assert(/hintFps >= 5 && hintFps <= 240/.test(src), "有调用方 srcFps 提示时不得再 1.5s 赛跑探测");
  assert(/detectSourceFps\._inflight/.test(src), "detectSourceFps 须缓存进行中 Promise");
  assert(
    /chunkCount:\s*\n?\s*clipOpts\?\.chunkCount != null \? clipOpts\.chunkCount : readVbbChunkCount/.test(src) ||
      /chunkCount:\s*[\s\S]{0,80}readVbbChunkCount\(\)/.test(src.slice(src.indexOf("async function encodeBlackboxClip"))),
    "encodeBlackboxClip 入口须归一 chunkCount"
  );
  assert(/widenFailW/.test(src) && /O3后加宽剪枝/.test(src), "O3 加宽须剪枝核心已挂宽度");
  assert(/sizeForGuess/.test(src) && /beforeO3/.test(src), "O3 后首探须用压前体积估宽");
  assert(/vbbRgbaTrialCache/.test(src) && /RGBA 缓存命中/.test(src), "同宽换画质须可复用 RGBA");
  assert(/clearVbbRgbaTrialCache/.test(src), "出片结束须清 RGBA 缓存");
  assert(/createBlackboxSegLease/.test(src) && /tryApplyBlackboxSegLease/.test(src), "须有段租约");
  assert(/exportedEdit[\s\S]{0,120}exactKeepFrames/.test(src.slice(src.indexOf("async function encodeBlackboxClip"))), "导出编辑片不得建段租约");
  assert(/startSec > 0\.05 \|\| accurate/.test(src), "段租约仅 trim 分支");
  assert(/ss≈0 时勿传 -ss|ss > 0\.001/.test(src), "片头 copy 勿丢首 GOP");
  assert(/O3后抬画质[\s\S]{0,900}skipWatermark:\s*true/.test(src), "O3 抬画质须显式黑盒参数");
  const v2gUi = fs.readFileSync(path.join(__dirname, "extra-panels/v2g-suite-src/20-v2g-ui.js"), "utf8");
  assert(!/manualFpsCap/.test(v2gUi), "非黑盒视频转 GIF 不得套性能档帧率帽");
  assert(/gifskiQuality:\s*manualGifskiQuality/.test(v2gUi), "非黑盒须走 gifski 100 满档");
  const v2gHtml = fs.readFileSync(path.join(__dirname, "panels/v2g.html"), "utf8");
  assert(/value="60" selected/.test(v2gHtml), "非黑盒默认 60fps");
  assert(/value="1280" selected/.test(v2gHtml), "非黑盒默认宽 1280");
  const vsplitUi = fs.readFileSync(path.join(__dirname, "extra-panels/v2g-suite-src/30-vsplit.js"), "utf8");
  assert(!/manualFpsCap/.test(vsplitUi), "非黑盒切片 GIF 不得套性能档帧率帽");
  assert(
    /产品硬约定：始终|一条中间 MP4|不分段各出一条 GIF/.test(
      fs.readFileSync(path.join(__dirname, "extra-panels/v2g-suite-src/40-vbb.js"), "utf8")
    ),
    "拼接须保持一条 GIF"
  );
}

console.log("vbb-blackbox-fps.test.js: all passed");

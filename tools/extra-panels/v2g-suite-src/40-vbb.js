
      // ---- One-click blackbox split planner (vbb) ----
      let vbbFile;
      let vbbVideo;
      let vbbMeta;
      let vbbError;
      let vbbAnalyze;
      let vbbRun;
      let vbbOneclick;
      let vbbAdvanced;
      let vbbSplitPanel;
      let vbbWorkflowHint;
      let vbbMerge;
      let vbbAbort;
      let vbbZip;
      let vbbMergedDl;
      let vbbMergedPreview;
      let vbbMergedBlock;
      let vbbMergedMeta;
      let vbbResultSummary;
      let vbbProgress;
      /** 一键黑盒：只显示每个 GIF 卡片的进度，隐藏总进度条 */
      let vbbSuppressGlobalProgress = false;
      let vbbProgressFill;
      let vbbProgressText;
      let vbbProgressSub;
      let vbbProgressPct;
      let vbbPlan;
      let vbbPlanSummary;
      let vbbPlanList;
      let vbbList;
      let vbbBatchList;
      let vbbResultBlock;
      let vbbCustomRow;
      let vbbTargetSpan;
      let vbbTargetRange;
      let vbbTargetLabel;
      let vbbEqualizeHint;
      let vbbEqualize;
      let vbbManualPanel;
      let vbbScrub;
      let vbbPlay;
      let vbbManualNow;
      let vbbManualCount;
      let vbbManualDraft;
      let vbbMarkTap;
      let vbbMarkUndo;
      let vbbMarkClear;
      let vbbNudgeM1;
      let vbbNudgeM01;
      let vbbNudgeP01;
      let vbbNudgeP1;
      let vbbScrubMarks;
      let vbbMarkChips;
      let vbbJumpTime;
      let vbbJumpGo;
      let vbbLongHint;
      const VBB_LONG_VIDEO_SEC = 180;
      const VBB_MANUAL_SEEK_DEBOUNCE_MS = 120;
      const VBB_SAMPLE_SPAN = 2.5;
      const VBB_SAFETY = 0.85;
      /** 清晰优先：按接近预算规划段长（略留余量，避免实测偶发超限） */
      const VBB_CLARITY_FILL = 0.97;
      const VBB_MAX_CLIPS = 50;
      const VBB_MIN_SPAN = 0.5;
      const VBB_CLARITY_MAX_SPAN = 20;
      const VBB_DURATION_MAX_SPAN = 30;
      /** Soft keep≈0.72 对应约 1–2 轮 --lossy 轻压 */
      const VBB_SOFT_COMPRESS_KEEP = 0.72;
      const VBB_DEFAULT_META = "";
      const VBB_QUALITY_FIRST_KEY = "devtools-vbb-quality-first";
      function vbbQualityFirstOn() {
        try {
          const el = document.getElementById("vbb-quality-first");
          if (el) return !!el.checked;
          return localStorage.getItem(VBB_QUALITY_FIRST_KEY) === "1";
        } catch (_) {
          return false;
        }
      }
      const VBB_WORKFLOW_HINTS = {
        single:
          "选视频 → 可选编辑 → 一键黑盒。",
        split: "长视频切片：先点「① 分析切分方案」查看段数与预估，调整满意后点「② 按方案生成 GIF」。",
        manual: "手动打点：拖到起点/终点点「打起点」「打终点」，标记多段后点「一键黑盒」。",
      };
      const VBB_BATCH_MANUAL_HINT =
        "多选 · 打点仅作用于当前预览视频；切换列表条目会保留各自的点。未打点的条目按整段/编辑范围转 GIF。";
  
      let vbbSourceFile = null;
      /** 单文件内容指纹（草稿匹配用；重选后 size/mtime 可变） */
      let vbbSourceContentSig = "";
      /** @type {{ file: File, duration: number, srcW: number, srcH: number, edit?: object, marks?: {start:number,end:number}[], draftStart?: number|null, contentSig?: string }[]} */
      let vbbBatchFiles = [];
      /** 同一 File 对象只 ingest 一次（document capture + input change 会双投递） */
      const vbbIngestedFiles = typeof WeakSet !== "undefined" ? new WeakSet() : null;
      /** 并发 load 世代：后一次选文件作废前一次半截恢复 */
      let vbbLoadEpoch = 0;
      /**
       * 出片成功时记下「当时编辑签名」：同签名不再写草稿（防清结果后 pagehide 复活）；
       * 用户再改编辑 → 签名变 → 可重新落盘。
       * @type {WeakMap<File, string>|null}
       */
      const vbbDraftConsumed = typeof WeakMap !== "undefined" ? new WeakMap() : null;
      /** 单文件：恢复草稿时的旧 LS key（size/mtime 变后 prune 仍能删掉） */
      let vbbSourceDraftOrigins = null;
      /** 批量模式当前预览/编辑的下标；单文件模式为 -1 */
      let vbbEditBatchIdx = -1;
      /** 单文件可选 trim/crop（整段模式） */
      let vbbSingleEdit = null;
      /** 单文件探测到的源 fps（getActive 临时对象不会丢掉） */
      let vbbSingleSrcFps = 0;
      /** 单文件校准后的 MP4 采样表：外预览 / GIF 与编辑器共用，避免接点差帧 */
      let vbbSingleTimeline = null;
      let vbbObjectUrl = "";
      /** 编码因 File 引用失效失败后，允许重选同视频并保留方案/打点 */
      let vbbNeedReselect = false;
      let vbbBusy = false;
      let vbbFileEdit = null;
      let vbbFileEditLabel = null;
      let vbbEditOpen = null;
      let vbbEditReset = null;
      let vbbEditOpening = false;
      /** 打开编辑开始时间；超时可强制解锁，避免「点了没反应」 */
      let vbbEditOpenStartedAt = 0;
      let vbbPreviewWrap = null;
      let vbbPreviewHint = null;
      let vbbScrubSeekWanted = null;
      /** 拖进度最近一次目标秒；松手时 wanted 可能已被 pump 清掉，仍要用它进帧内 */
      let vbbScrubLastSec = null;
      let vbbScrubSeekInflight = false;
      let vbbScrubSeekToken = 0;
      let vbbEditSkipBusy = false;
      /** 程序化 keep-seek 期间锁播放按钮文案，避免 currentTime 触发的 pause/play 狂切 */
      let vbbPlayUiLock = false;
      let vbbPlayUiUnlockTimer = 0;
      /** 同一 keep 目标刚 seek 过后，容忍关键帧吸附偏差，避免 enforce 死循环 */
      let vbbEditEnforceAcceptTarget = null;
      let vbbEditEnforceAcceptUntil = 0;
      /** 最近已呈现 mediaTime；外预览截断跟已绘帧，不跟滞后 currentTime */
      let vbbLastPresentedMediaTime = NaN;
      /** 末帧 PTS 不变，预约在半开上界切断，避免下一帧先露一闪或末帧被 seek 再画一次 */
      let vbbEditEndCutTimer = 0;
      /** keep 段末帧停帧中（DevToolsVtrimEditor.keepBoundaryHold）：{ gen }；期间 enforce 让路 */
      let vbbEditHold = null;
      let vbbEditHoldGen = 0;
      /** 只在 pause 监听里置位：播到文件尾自停 → 回绕续播 */
      let vbbLoopFromFileEnd = false;
      /** play 事件 → pause 监听收尾之间为 true。播到文件尾时 Chrome 先置 paused/ended，pause 事件晚到 */
      let vbbMediaPlaying = false;
      let vbbScrubRaf = 0;
      let abortVbb = false;
      /** 批处理并行 FFmpeg 实例；取消时必须一并 terminate，否则点取消无响应 */
      let vbbLiveFfmpegPool = [];
      /**
       * 会话内预裁短片缓存：同一文件+同一精确窗只重编码一次。
       * 不改变裁切算法（仍走 materializeVbbTrimClip 精确重编码），仅避免重复劳动。
       */
      const vbbPrecutClipCache = new Map();
      const VBB_PRECUT_CACHE_MAX = 8;
      /** 任务世代：取消后旧 finally 不得清掉新任务的 busy/池 */
      let vbbJobEpoch = 0;
      let vbbJobActiveEpoch = 0;
      let vbbCancelToastShown = false;
      const VBB_EDIT_DRAFT_LS_KEY = "devtools-vbb-edit-drafts-json-v1";
      let vbbMode = "duration";
      let vbbWorkflow = "single";
      /** 自定义段时长参考值（均分开启时仅用于算段数，不直接覆盖为实际每段时长） */
      let vbbSegmentTarget = 12;
      let vbbAnalysis = null;
      let vbbClips = [];
      let vbbZipUrl = "";
      let vbbMergedUrl = "";
      /** 仅预览当前选中片段，避免手机同时解码多个大 GIF 白屏 */
      let vbbPreviewIdx = -1;
      /** @type {{start:number,end:number}[]} */
      let vbbMarks = [];
      /** @type {number|null} */
      let vbbDraftStart = null;
      let vbbPlaying = false;
      let vbbScrubbing = false;
      const VBB_SCRUB_STEPS = 1000;
      let vbbSeekTimer = 0;
      let vbbPendingSeek = null;
  
      function parseVbbJumpTime(raw) {
        const text = String(raw || "").trim();
        if (!text) return null;
        if (/^\d+(\.\d+)?$/.test(text)) return Number(text);
        const m = text.match(/^(\d+):(\d+(?:\.\d+)?)$/);
        if (m) return Number(m[1]) * 60 + Number(m[2]);
        const h = text.match(/^(\d+):(\d+):(\d+(?:\.\d+)?)$/);
        if (h) return Number(h[1]) * 3600 + Number(h[2]) * 60 + Number(h[3]);
        return null;
      }
  
      function pauseVbbPreview() {
        cancelVbbEditHold();
        try {
          vbbVideo?.pause?.();
        } catch (_) {}
        vbbPlaying = false;
      }

      /** 外预览播/停（双击画面或手动模式按钮）：与编辑 keep 窗同一套 enforce */
      function toggleVbbPreviewPlayback() {
        if (!vbbVideo?.src) return;
        if (vbbVideo.paused) {
          const d = vbbVideoDuration();
          if (d >= VBB_LONG_VIDEO_SEC) toast("长视频播放较耗内存，建议拖动定位");
          // 用户手势播放：清掉 accept，让 keep 窗重新校正一次
          vbbEditEnforceAcceptTarget = null;
          vbbEditEnforceAcceptUntil = 0;
          vbbLastPresentedMediaTime = NaN;
          vbbVideo.play().catch(() => {});
        } else {
          pauseVbbPreview();
        }
      }
  
      function vbbScrubValueToTime(value) {
        const d = vbbVideoDuration();
        if (!(d > 0)) return 0;
        return (Number(value) / VBB_SCRUB_STEPS) * d;
      }
  
      function vbbTimeToScrubValue(sec) {
        const d = vbbVideoDuration();
        if (!(d > 0)) return 0;
        return Math.round((Math.max(0, Math.min(sec, d)) / d) * VBB_SCRUB_STEPS);
      }
  
      function syncVbbScrubFromVideo() {
        if (!vbbScrub || vbbScrubbing) return;
        const d = vbbVideoDuration();
        const has = Boolean(vbbSourceFile && d > 0);
        vbbScrub.disabled = !has || vbbBusy || !isVbbManualMode();
        if (!has) {
          vbbScrub.value = "0";
          return;
        }
        vbbScrub.max = String(VBB_SCRUB_STEPS);
        vbbScrub.value = String(vbbTimeToScrubValue(vbbMarkTime()));
      }
  
      /**
       * 把「这一时刻的采样」seek 进帧内。
       * 裸 CTS / CTS+0.1ms 在 Android 上画出上一帧：编辑实时预览会比编辑内播放和 GIF 的 startF 早一帧。
       */
      function vbbDisplaySeekSec(sec) {
        const t = Number(sec);
        if (!Number.isFinite(t)) return 0;
        // 不走 getActiveVbbEditItem：那条路径会在没有草稿时造出一份 edit。
        let tl = null;
        let fps = 0;
        try {
          if (isVbbBatchMode() && vbbEditBatchIdx >= 0 && vbbBatchFiles?.[vbbEditBatchIdx]) {
            const item = vbbBatchFiles[vbbEditBatchIdx];
            if (item?.timeline?.ctsSec?.length) tl = item.timeline;
            fps = Number(item?.edit?.srcFps) || Number(item?.srcFps) || 0;
          } else if (vbbSingleTimeline?.ctsSec?.length) {
            tl = vbbSingleTimeline;
            fps = Number(vbbSingleEdit?.srcFps) || Number(vbbSingleSrcFps) || 0;
          }
        } catch (_) {}
        if (!(fps >= 5)) fps = Number(tl?.fps) || 0;
        const fn = window.DevToolsVtrimEditor?.seekSecForTime;
        if (tl?.ctsSec?.length && typeof fn === "function") {
          const s = Number(fn(tl, t, fps));
          if (Number.isFinite(s)) return Math.max(0, s);
        }
        return Math.max(0, t);
      }

      function applyVbbSeek(sec, opts = {}) {
        if (!vbbVideo?.src) return;
        const d = vbbVideoDuration();
        const raw = Math.max(0, Math.min(d || 0, Number(sec) || 0));
        // 拖进度跟手用原时刻；松手/编辑落点进帧内，避免片头停在上一帧
        const shown = opts.fromScrub ? raw : vbbDisplaySeekSec(raw);
        const t = Math.max(0, Math.min(d || 0, shown));
        if (!opts.keepPlaying) pauseVbbPreview();
        // 拖进度走 pumpVbbScrubSeek；其它跳转直接设 currentTime（勿密集 fastSeek）
        try {
          vbbVideo.currentTime = t;
        } catch (_) {}
        if (!opts.fromScrub) syncVbbScrubFromVideo();
        paintVbbNow();
        if (opts.fromEdit) syncVbbEditUi();
      }

      function pumpVbbScrubSeek() {
        if (!vbbVideo?.src || vbbScrubSeekInflight) return;
        if (vbbScrubSeekWanted == null) return;
        const d = vbbVideoDuration();
        const t = Math.max(0, Math.min(d || 0, vbbScrubSeekWanted));
        vbbScrubSeekWanted = null;
        if (Math.abs((Number(vbbVideo.currentTime) || 0) - t) < 0.04 && !vbbVideo.seeking) {
          paintVbbNow();
          return;
        }
        const token = vbbScrubSeekToken;
        vbbScrubSeekInflight = true;
        let settled = false;
        const finish = () => {
          if (settled || token !== vbbScrubSeekToken) return;
          settled = true;
          window.clearTimeout(watchdog);
          vbbVideo.removeEventListener("seeked", finish);
          vbbVideo.removeEventListener("error", finish);
          vbbScrubSeekInflight = false;
          paintVbbNow();
          if (vbbScrubSeekWanted != null) pumpVbbScrubSeek();
        };
        const watchdog = window.setTimeout(finish, 320);
        vbbVideo.addEventListener("seeked", finish);
        vbbVideo.addEventListener("error", finish);
        try {
          vbbVideo.currentTime = t;
        } catch (_) {
          finish();
          return;
        }
        if (!vbbVideo.seeking && Math.abs((Number(vbbVideo.currentTime) || 0) - t) < 0.04) {
          finish();
        }
      }

      function scheduleVbbScrubSeek(sec) {
        pauseVbbPreview();
        vbbScrubSeekWanted = sec;
        vbbScrubLastSec = sec;
        if (vbbScrubRaf) return;
        vbbScrubRaf = requestAnimationFrame(() => {
          vbbScrubRaf = 0;
          pumpVbbScrubSeek();
        });
      }

      function flushVbbScrubSeek() {
        if (vbbScrubRaf) {
          cancelAnimationFrame(vbbScrubRaf);
          vbbScrubRaf = 0;
        }
        vbbScrubSeekToken += 1;
        vbbScrubSeekInflight = false;
        const t = vbbScrubSeekWanted != null ? vbbScrubSeekWanted : vbbScrubLastSec;
        vbbScrubSeekWanted = null;
        // 用完即清：否则后续 keepPlaying 跳转会先被旧 lastSec 暂停掉
        vbbScrubLastSec = null;
        // 松手一律进帧内（勿 fromScrub 裸 CTS）；wanted 被 pump 清掉也用 lastSec
        if (t != null && Number.isFinite(Number(t))) {
          applyVbbSeek(t, { keepPlaying: false });
        }
      }
  
      function scheduleVbbSeek(sec, opts = {}) {
        if (opts.fromScrub) {
          scheduleVbbScrubSeek(sec);
          vbbPendingSeek = null;
          return;
        }
        vbbPendingSeek = { sec, opts };
        clearTimeout(vbbSeekTimer);
        vbbSeekTimer = window.setTimeout(() => {
          vbbSeekTimer = 0;
          if (vbbPendingSeek) {
            applyVbbSeek(vbbPendingSeek.sec, vbbPendingSeek.opts);
            vbbPendingSeek = null;
          }
        }, opts.immediate ? 0 : VBB_MANUAL_SEEK_DEBOUNCE_MS);
      }
  
      function flushVbbSeek() {
        clearTimeout(vbbSeekTimer);
        vbbSeekTimer = 0;
        flushVbbScrubSeek();
        if (vbbPendingSeek) {
          applyVbbSeek(vbbPendingSeek.sec, { ...vbbPendingSeek.opts, immediate: true });
          vbbPendingSeek = null;
        }
      }
  
      function paintVbbNow() {
        const hasVideo = Boolean(vbbSourceFile && vbbVideo?.src);
        const d = vbbVideoDuration();
        const t = vbbScrubbing ? vbbScrubValueToTime(vbbScrub?.value) : vbbMarkTime();
        if (vbbManualNow) {
          vbbManualNow.textContent = hasVideo ? `${formatVbbClock(t)} / ${formatVbbClock(d)}` : "0:00 / 0:00";
        }
        const count = completeVbbMarks().length;
        if (vbbManualCount) {
          vbbManualCount.textContent = vbbMarks.length ? `${count}/${vbbMarks.length} 段` : "0 段";
        }
        if (vbbManualDraft) {
          if (vbbDraftStart != null) {
            vbbManualDraft.hidden = false;
            vbbManualDraft.textContent = `已设起点 ${formatVbbClock(vbbDraftStart)} · 拖到终点后点「打终点」`;
          } else {
            vbbManualDraft.hidden = true;
            vbbManualDraft.textContent = "";
          }
        }
        if (vbbMarkTap) vbbMarkTap.textContent = vbbDraftStart == null ? "打起点" : "打终点";
        if (vbbPlay && !vbbPlayUiLock) {
          vbbPlay.textContent = vbbPlaying ? "暂停" : "播放";
        }
        if (!vbbScrubbing) syncVbbScrubFromVideo();
      }
  
      function paintVbbScrubMarks() {
        if (!vbbScrubMarks) return;
        const d = vbbVideoDuration();
        vbbScrubMarks.innerHTML = "";
        if (!(d > 0) || !isVbbManualMode()) return;
        const addDot = (t, kind) => {
          const dot = document.createElement("button");
          dot.type = "button";
          dot.className = `vsplit-scrub-mark is-${kind} is-jump`;
          dot.style.left = `${(t / d) * 100}%`;
          dot.title = `${kind === "start" ? "起点" : "终点"} ${formatVbbClock(t)}`;
          dot.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            seekVbbPreview(t, { keepPlaying: true });
          });
          vbbScrubMarks.appendChild(dot);
        };
        if (vbbDraftStart != null) addDot(vbbDraftStart, "start");
        vbbMarks.forEach((mark) => {
          if (mark.start != null) addDot(mark.start, "start");
          if (mark.end != null) addDot(mark.end, "end");
        });
      }
  
      function paintVbbMarkChips() {
        if (!vbbMarkChips) return;
        const marks = completeVbbMarks();
        vbbMarkChips.innerHTML = "";
        vbbMarkChips.hidden = !marks.length;
        marks.forEach((mark, idx) => {
          const chip = document.createElement("button");
          chip.type = "button";
          chip.className = "vsplit-mark-chip";
          chip.textContent = `#${String(idx + 1).padStart(2, "0")} ${formatVbbClock(mark.start)}→${formatVbbClock(mark.end)}`;
          chip.addEventListener("click", () => seekVbbPreview(mark.start, { keepPlaying: true }));
          vbbMarkChips.appendChild(chip);
        });
      }
  
      function syncVbbLongHint() {
        const d = vbbVideoDuration();
        const show = isVbbManualMode() && d >= VBB_LONG_VIDEO_SEC;
        if (vbbLongHint) vbbLongHint.hidden = !show;
      }
  
      function syncVbbPreviewHint() {
        if (!vbbPreviewHint) return;
        const show = Boolean(vbbVideo?.src) && !vbbVideo.hidden;
        vbbPreviewHint.hidden = !show;
      }

      function paintVbbManualControls() {
        const manual = isVbbManualMode();
        if (vbbManualPanel) vbbManualPanel.hidden = !manual;
        if (vbbAdvanced) vbbAdvanced.hidden = manual || isVbbBatchMode();
        if (vbbVideo) {
          // 对齐编辑器：永不挂原生 controls（大居中播放钮）；播停靠双击 / 手动模式按钮
          vbbVideo.controls = false;
          if (vbbVideo.src) {
            vbbVideo.hidden = false;
            vbbVideo.preload = "metadata";
          }
        }
        syncVbbPreviewHint();
        syncVbbLongHint();
        syncVbbEditPreview();
        const canMark = manual && Boolean(vbbSourceFile && vbbVideo?.src) && !vbbBusy;
        if (vbbScrub) vbbScrub.disabled = !canMark;
        if (vbbPlay) vbbPlay.disabled = !canMark;
        [vbbNudgeM1, vbbNudgeM01, vbbNudgeP01, vbbNudgeP1, vbbJumpGo].forEach((btn) => {
          if (btn) btn.disabled = !canMark;
        });
        if (vbbJumpTime) vbbJumpTime.disabled = !canMark;
        if (vbbMarkTap) vbbMarkTap.disabled = !canMark;
        if (vbbMarkUndo) {
          vbbMarkUndo.disabled = !canMark || (vbbDraftStart == null && !vbbMarks.length);
          vbbMarkUndo.textContent = vbbDraftStart != null ? "取消起点" : "取消上一段";
        }
        if (vbbMarkClear) vbbMarkClear.disabled = !canMark || (!vbbMarks.length && vbbDraftStart == null);
        if (vbbOneclick && isVbbManualMode() && !isVbbBatchMode()) {
          const count = completeVbbMarks().length;
          vbbOneclick.textContent = count > 0 ? `一键黑盒（${count} 段）` : "一键黑盒";
        }
        const batchHint = $("#vbb-manual-batch-hint");
        if (batchHint) batchHint.hidden = !(manual && isVbbBatchMode());
        paintVbbNow();
        paintVbbScrubMarks();
        paintVbbMarkChips();
      }
  
      function isVbbManualMode() {
        return vbbWorkflow === "manual";
      }
  
      function isVbbSplitMode() {
        return vbbWorkflow === "split" && !isVbbBatchMode();
      }

      function completeMarksList(marks) {
        return (Array.isArray(marks) ? marks : []).filter(
          (m) => m && m.start != null && m.end != null && m.end - m.start >= VBB_MIN_SPAN - 0.001
        );
      }

      /** 把当前全局打点写回多选当前条目 */
      function persistActiveVbbMarks() {
        if (!isVbbBatchMode()) return;
        if (vbbEditBatchIdx < 0 || vbbEditBatchIdx >= vbbBatchFiles.length) return;
        const item = vbbBatchFiles[vbbEditBatchIdx];
        if (!item) return;
        item.marks = vbbMarks.map((m) => ({ start: m.start, end: m.end }));
        item.draftStart = vbbDraftStart;
      }

      function loadItemVbbMarks(item) {
        const marks = Array.isArray(item?.marks) ? item.marks.map((m) => ({ start: m.start, end: m.end })) : [];
        vbbMarks = marks;
        vbbDraftStart = item?.draftStart != null && Number.isFinite(Number(item.draftStart)) ? Number(item.draftStart) : null;
      }

      function countVbbBatchManualSegments() {
        let n = 0;
        vbbBatchFiles.forEach((item, idx) => {
          const marks =
            idx === vbbEditBatchIdx ? completeVbbMarks() : completeMarksList(item?.marks);
          n += marks.length;
        });
        return n;
      }
  
      function vbbVideoDuration() {
        return Math.max(0, Number(vbbVideo?.duration) || 0);
      }
  
      function vbbMarkTime() {
        if (!vbbVideo?.src) return 0;
        return Math.max(0, Math.min(vbbVideoDuration(), Number(vbbVideo.currentTime) || 0));
      }
  
      function normalizeVbbMark(start, end) {
        const d = vbbVideoDuration();
        let s = Math.max(0, Math.min(Number(start) || 0, d));
        let e = Math.max(0, Math.min(Number(end) || 0, d));
        if (e < s) [s, e] = [e, s];
        if (e - s < VBB_MIN_SPAN - 0.001) return null;
        return { start: s, end: e };
      }
  
      function completeVbbMarks() {
        return vbbMarks.filter((m) => m && m.start != null && m.end != null && m.end - m.start >= VBB_MIN_SPAN - 0.001);
      }
  
      function computeVbbManualRanges() {
        const d = vbbVideoDuration();
        if (!(d > 0)) throw new Error("无法读取视频时长");
        const marks = completeVbbMarks();
        if (!marks.length) throw new Error("请先标记至少一段完整的起点和终点");
        return marks.map((m) => {
          const start = Math.max(0, Math.min(m.start, d));
          const end = Math.max(start + VBB_MIN_SPAN, Math.min(m.end, d));
          return { start, span: end - start };
        });
      }
  
      function seekVbbPreview(sec, opts = {}) {
        if (!vbbVideo?.src) return;
        if (opts.debounced) {
          scheduleVbbSeek(sec, opts);
          return;
        }
        flushVbbSeek();
        applyVbbSeek(sec, opts);
        if (!opts.silent) paintVbbManualControls();
      }
  
      function paintVbbManualUi() {
        paintVbbManualControls();
      }
  
      function clearVbbMarks() {
        vbbMarks = [];
        vbbDraftStart = null;
        persistActiveVbbMarks();
        paintVbbManualUi();
      }
  
      function tapVbbMark() {
        if (!isVbbManualMode() || !vbbSourceFile || !vbbVideo?.src) {
          toast("请先选择视频");
          return;
        }
        const t = vbbMarkTime();
        if (vbbDraftStart == null) {
          vbbDraftStart = t;
          persistActiveVbbMarks();
          paintVbbManualUi();
          toast(`起点 ${formatVbbClock(t)}`);
          return;
        }
        if (vbbMarks.length >= VBB_MAX_CLIPS) {
          toast(`最多 ${VBB_MAX_CLIPS} 段`);
          return;
        }
        const next = normalizeVbbMark(vbbDraftStart, t);
        if (!next) {
          toast(`终点至少距起点 ${VBB_MIN_SPAN} 秒`);
          return;
        }
        vbbMarks.push(next);
        vbbMarks.sort((a, b) => a.start - b.start);
        vbbDraftStart = null;
        persistActiveVbbMarks();
        paintVbbManualUi();
        toast(`已添加 · ${(next.end - next.start).toFixed(1)}s`);
      }
  
      function undoVbbMark() {
        if (vbbDraftStart != null) {
          vbbDraftStart = null;
          persistActiveVbbMarks();
          paintVbbManualUi();
          toast("已取消起点");
          return;
        }
        if (!vbbMarks.length) {
          toast("没有可取消的标记");
          return;
        }
        const last = vbbMarks[vbbMarks.length - 1];
        if (last?.end != null && last?.start != null) {
          vbbMarks.pop();
          vbbDraftStart = last.start;
          persistActiveVbbMarks();
          paintVbbManualUi();
          toast("已取消上一段终点");
          return;
        }
        vbbMarks.pop();
        persistActiveVbbMarks();
        paintVbbManualUi();
        toast("已删除上一段");
      }
  
      function nudgeVbbPreview(delta) {
        if (!vbbVideo?.src) return;
        seekVbbPreview(vbbMarkTime() + Number(delta || 0));
      }
  
      function isVbbBatchMode() {
        return vbbBatchFiles.length > 1;
      }

      function makeVbbEditState(duration, srcW, srcH) {
        const d = Math.max(0, Number(duration) || 0);
        const w = Math.max(1, Math.round(Number(srcW) || 1));
        const h = Math.max(1, Math.round(Number(srcH) || 1));
        return {
          trimStart: 0,
          trimEnd: d,
          cutouts: [],
          cropOn: false,
          crop: { x: 0, y: 0, w, h },
        };
      }

      function ensureVbbItemEdit(item) {
        if (!item) return null;
        if (!item.edit) {
          item.edit = makeVbbEditState(item.duration, item.srcW, item.srcH);
        }
        if (!Array.isArray(item.edit.cutouts)) item.edit.cutouts = [];
        // 半开片尾按片源 fps；编辑器提交时也会写 edit.srcFps
        const fps = Number(item.srcFps) || Number(item.edit.srcFps) || 0;
        if (fps >= 5) item.edit.srcFps = fps;
        return item.edit;
      }

      /** keep 计算前带上 fps，避免固定 1/25 在高帧率片上片尾多几帧 */
      function vbbEditWithSrcFps(edit, item) {
        const e = edit && typeof edit === "object" ? { ...edit } : {};
        let fps = Number(e.srcFps) || Number(item?.srcFps) || 0;
        if (!(fps >= 5)) {
          try {
            const active = getActiveVbbEditItem();
            const file = item?.file || null;
            // 批量编码另一条时，禁止借当前预览条的 fps（无表时 1/fps 接点会差帧）
            if (!file || !active?.file || active.file === file) {
              fps = Number(active?.srcFps) || Number(active?.edit?.srcFps) || 0;
            }
          } catch (_) {
            fps = 0;
          }
        }
        if (fps >= 5) e.srcFps = fps;
        return e;
      }

      function vbbNormalizeCutouts(list, trimStart, trimEnd) {
        const fn = window.DevToolsVtrimEditor?.normalizeCutouts;
        if (typeof fn === "function") return fn(list, trimStart, trimEnd);
        const a = Math.max(0, Number(trimStart) || 0);
        const b = Math.max(a + 0.5, Number(trimEnd) || 0);
        return (Array.isArray(list) ? list : [])
          .map((c) => ({
            start: Math.max(a, Number(c?.start) || 0),
            end: Math.min(b, Number(c?.end) || 0),
          }))
          .filter((c) => c.end - c.start >= 0.2)
          .sort((x, y) => x.start - y.start);
      }

      function vbbPreviewSeekForKeepRanges(keeps, t, opts) {
        const fn = window.DevToolsVtrimEditor?.previewSeekForKeepRanges;
        const o = opts || {};
        const endKeep =
          Number(o.endKeepSec) > 0
            ? Number(o.endKeepSec)
            : typeof window.DevToolsVtrimEditor?.resolveEndKeepSec === "function"
              ? window.DevToolsVtrimEditor.resolveEndKeepSec(o.srcFps || o.edit || 0)
              : 1 / 30;
        if (typeof fn === "function") return fn(keeps, t, { ...o, endKeepSec: endKeep });
        if (!Array.isArray(keeps) || !keeps.length) return null;
        const paused = Boolean(o.paused);
        const time = Number(t);
        if (!Number.isFinite(time)) return null;
        const first = keeps[0];
        const last = keeps[keeps.length - 1];
        const endEps = 0.0005;
        const startEps = 0.0005;
        const headSeek = (k) => {
          const start = Number(k?.start);
          const frame = endKeep > 0 ? endKeep : 1 / 30;
          const into = Math.min(frame * 0.45, Math.max(frame * 0.25, 0.0005));
          return Math.max(0, start || 0) + into;
        };
        // 与 vtrim 一致：末帧播到半开上界再回绕；片头/接点进帧内，不贴裸 CTS
        for (let i = 0; i < keeps.length; i++) {
          const k = keeps[i];
          const endLimit = k.end - endEps;
          if (time >= k.start - startEps && time < endLimit) return null;
        }
        if (time < first.start - startEps) return headSeek(first);
        for (let i = 0; i < keeps.length; i++) {
          const nxt = keeps[i + 1];
          if (nxt && time < nxt.start) return headSeek(nxt);
        }
        if (paused) {
          const ctsApprox = Math.max(last.start, last.end - endKeep);
          const room = Math.max(0, last.end - endEps - ctsApprox);
          const into = Math.min(room, Math.max(endEps * 4, endKeep * 0.25));
          return ctsApprox + into;
        }
        return headSeek(first);
      }

      /**
       * 外预览落在 keep 首帧内部（≡ GIF startF），不要停在裸 CTS。
       * Android 上 currentTime=CTS 或 +0.1ms 会画出上一帧，片头比黄柄/GIF 早一帧。
       */
      function vbbKeepHeadSeekSec(keeps, timeline, fps) {
        const start = Number(keeps?.[0]?.start);
        const fallback = Number.isFinite(start) ? start : 0;
        const api = window.DevToolsMp4Timeline;
        const startF = Number(keeps?.[0]?.startF);
        if (
          timeline?.ctsSec?.length &&
          Number.isFinite(startF) &&
          typeof api?.frameSeekSec === "function"
        ) {
          const t = api.frameSeekSec(timeline, startF);
          if (Number.isFinite(t)) return Math.max(0, t);
        }
        if (
          timeline?.ctsSec?.length &&
          typeof api?.inclusiveSampleAtSec === "function" &&
          typeof api?.frameSeekSec === "function"
        ) {
          const t = api.frameSeekSec(timeline, api.inclusiveSampleAtSec(timeline, fallback));
          if (Number.isFinite(t)) return Math.max(0, t);
        }
        const frame = 1 / Math.max(5, Number(fps) || Number(timeline?.fps) || 30);
        const into = Math.min(frame * 0.45, Math.max(frame * 0.25, 0.0005));
        return fallback + into;
      }

      function vbbKeepRangesFromEdit(edit, duration) {
        const stamped = vbbEditWithSrcFps(edit);
        const fn = window.DevToolsVtrimEditor?.keepRangesFromEdit;
        if (typeof fn === "function") return fn(stamped, duration);
        // 回退：无 vtrim 时用 1/fps 近似半开（正式路径走源帧时钟）
        const d = Math.max(0, Number(duration) || 0);
        const trimStart = Math.max(0, Number(stamped?.trimStart) || 0);
        const trimEnd = Math.min(d, Math.max(trimStart + VBB_MIN_SPAN, Number(stamped?.trimEnd) || d));
        const cuts = vbbNormalizeCutouts(stamped?.cutouts, trimStart, trimEnd);
        const keeps = [];
        let cursor = trimStart;
        const resolveEnd = window.DevToolsVtrimEditor?.resolveEndKeepSec;
        const fps = Number(stamped?.srcFps) || 0;
        const endKeep =
          typeof resolveEnd === "function"
            ? resolveEnd(stamped)
            : fps >= 5 && fps <= 240
              ? 1 / fps
              : 1 / 30;
        for (const c of cuts) {
          const cutStart = Math.max(trimStart, Number(c.start) || 0);
          const cutEnd = Math.min(trimEnd, Number(c.end) || 0);
          // 闭区间删：上一段止于 cut.start。勿把 end 抬到 cursor+0.05，否则短于 50ms 的接点会伸进红段。
          const keepEnd = cutStart;
          const resumeAt = Math.min(trimEnd, cutEnd + endKeep);
          if (keepEnd > cursor + 1e-4) keeps.push({ start: cursor, end: keepEnd });
          cursor = Math.max(cursor, resumeAt);
        }
        if (trimEnd > cursor + 1e-4) keeps.push({ start: cursor, end: trimEnd });
        if (!keeps.length && !cuts.length) keeps.push({ start: trimStart, end: trimEnd });
        return keeps;
      }

      /**
       * 按「这份 file」取采样表，禁止批量时误用当前预览条目的表。
       * hint 优先；再 batch 同 file；再单文件缓存；最后才允许同 file 的 active。
       */
      function resolveVbbTimelineForFile(file, hint) {
        if (hint?.ctsSec?.length) return hint;
        try {
          if (file && isVbbBatchMode() && Array.isArray(vbbBatchFiles)) {
            for (let i = 0; i < vbbBatchFiles.length; i++) {
              const it = vbbBatchFiles[i];
              if (it?.file === file && it.timeline?.ctsSec?.length) return it.timeline;
            }
          }
        } catch (_) {}
        if (!isVbbBatchMode() && vbbSingleTimeline?.ctsSec?.length) {
          if (!file || file === vbbSourceFile) return vbbSingleTimeline;
        }
        try {
          const active = getActiveVbbEditItem();
          // 必须 file 对得上。漏传 file 时若走 !file，批量会串用当前预览条的表。
          if (active?.timeline?.ctsSec?.length && file && active.file === file) {
            return active.timeline;
          }
        } catch (_) {}
        return null;
      }

      /** 把校准表写回对应 item / 单文件缓存（按 file 对齐，勿写错批量子项） */
      function cacheVbbTimelineForFile(file, timeline) {
        if (!timeline?.ctsSec?.length) return;
        try {
          if (file && isVbbBatchMode() && Array.isArray(vbbBatchFiles)) {
            for (let i = 0; i < vbbBatchFiles.length; i++) {
              if (vbbBatchFiles[i]?.file === file) {
                vbbBatchFiles[i].timeline = timeline;
                return;
              }
            }
          }
        } catch (_) {}
        if (!isVbbBatchMode()) {
          vbbSingleTimeline = timeline;
          try {
            const active = getActiveVbbEditItem();
            if (active && (!file || active.file === file)) active.timeline = timeline;
          } catch (_) {}
        }
      }

      /** 成片 keep ≡ 预览 keep（源帧半开窗，不再叠垫） */
      function vbbKeepRangesForEncode(edit, duration, timeline, file) {
        const tl = resolveVbbTimelineForFile(file || null, timeline || null);
        const stamped = vbbEditWithSrcFps(edit, {
          file: file || null,
          srcFps: Number(tl?.fps) >= 5 ? Number(tl.fps) : 0,
        });
        const fn = window.DevToolsVtrimEditor?.keepRangesForEncode;
        if (typeof fn === "function") return fn(stamped, duration, tl || undefined);
        return vbbKeepRangesFromEdit(stamped, duration);
      }

      /**
       * 探测 + 校准片源时间轴，挂到 item / 单文件缓存。
       * 外预览 enforce、GIF materialize 与编辑器 keep 必须同表，否则删中间接点会差帧。
       */
      async function ensureVbbSourceTimeline(item, videoEl) {
        if (!item?.file) return null;
        if (item.timeline?.ctsSec?.length) {
          if (!isVbbBatchMode()) vbbSingleTimeline = item.timeline;
          return item.timeline;
        }
        try {
          if (!window.DevToolsMp4Timeline?.probeMp4VideoTimeline && window.DevToolsLazy?.loadScript) {
            await window.DevToolsLazy.loadScript("./lib/mp4-timeline.js", {
              timeoutMs: 12000,
              label: "片源时间轴",
            }).catch(() => null);
          }
          const probe = window.DevToolsMp4Timeline?.probeMp4VideoTimeline;
          if (typeof probe !== "function") return null;
          const tl = await probe(item.file);
          if (!tl?.ok || !(tl.ctsSec && tl.ctsSec.length)) return null;
          const el = videoEl || vbbVideo;
          const cal = window.DevToolsMp4Timeline?.calibrateToElement;
          if (typeof cal === "function" && el) {
            try {
              await cal(tl, el);
            } catch (_) {}
          }
          item.timeline = tl;
          if (tl.fps >= 5) {
            item.srcFps = tl.fps;
            if (item.edit && !(Number(item.edit.srcFps) >= 5)) item.edit.srcFps = tl.fps;
          }
          if (!isVbbBatchMode()) {
            vbbSingleTimeline = tl;
            if (tl.fps >= 5) vbbSingleSrcFps = tl.fps;
          }
          return tl;
        } catch (_) {
          return null;
        }
      }

      function vbbEditIsDirty(edit, duration, srcW, srcH) {
        if (!edit) return false;
        const d = Math.max(0, Number(duration) || 0);
        const fullTrim =
          Math.abs(Number(edit.trimStart) || 0) < 0.05 &&
          Math.abs((Number(edit.trimEnd) || 0) - d) < 0.05;
        const cuts = vbbNormalizeCutouts(edit.cutouts, edit.trimStart, edit.trimEnd);
        if (!fullTrim || cuts.length) return true;
        if (!edit.cropOn) return false;
        const c = edit.crop || {};
        const w = Math.max(1, Math.round(Number(srcW) || 1));
        const h = Math.max(1, Math.round(Number(srcH) || 1));
        return !(
          Math.abs(Number(c.x) || 0) < 2 &&
          Math.abs(Number(c.y) || 0) < 2 &&
          Math.abs((Number(c.w) || 0) - w) < 2 &&
          Math.abs((Number(c.h) || 0) - h) < 2
        );
      }

      function vbbEditBadge(edit, duration, srcW, srcH, file, timeline) {
        if (!vbbEditIsDirty(edit, duration, srcW, srcH)) return "";
        const bits = [];
        const d = Math.max(0, Number(duration) || 0);
        const fullTrim =
          Math.abs(Number(edit.trimStart) || 0) < 0.05 &&
          Math.abs((Number(edit.trimEnd) || 0) - d) < 0.05;
        // 与外预览 / GIF 同一套 keep。不带表时删中间接点按 1/fps，标签秒数会和成片差一截。
        const keeps = vbbKeepRangesForEncode(edit, d, timeline || null, file || null);
        const keepSpan = keeps.reduce((s, k) => s + Math.max(0, k.end - k.start), 0);
        const cuts = vbbNormalizeCutouts(edit.cutouts, edit.trimStart, edit.trimEnd);
        if (!fullTrim || cuts.length) {
          bits.push(`裁 ${keepSpan.toFixed(1)}s`);
        }
        if (cuts.length) bits.push(`删${cuts.length}段`);
        if (edit.cropOn) bits.push("裁画面");
        return bits.join(" · ");
      }

      function getActiveVbbEditItem() {
        if (isVbbBatchMode()) {
          if (vbbEditBatchIdx < 0 || vbbEditBatchIdx >= vbbBatchFiles.length) return null;
          return vbbBatchFiles[vbbEditBatchIdx];
        }
        if (!vbbSourceFile || !vbbVideo?.src) return null;
        if (!vbbSingleEdit) {
          vbbSingleEdit = makeVbbEditState(
            Number(vbbVideo.duration) || 0,
            vbbVideo.videoWidth || 0,
            vbbVideo.videoHeight || 0
          );
        }
        const srcFps =
          Number(vbbSingleEdit?.srcFps) ||
          Number(vbbSingleSrcFps) ||
          0;
        return {
          file: vbbSourceFile,
          duration: Number(vbbVideo.duration) || 0,
          srcW: vbbVideo.videoWidth || 0,
          srcH: vbbVideo.videoHeight || 0,
          srcFps: srcFps >= 5 ? srcFps : 0,
          edit: vbbSingleEdit,
          timeline: vbbSingleTimeline || null,
          contentSig: vbbSourceContentSig || "",
        };
      }

      function canShowVbbFileEdit() {
        if (vbbBusy) return false;
        if (isVbbManualMode() || isVbbSplitMode()) return false;
        if (isVbbBatchMode()) return vbbEditBatchIdx >= 0 && Boolean(vbbBatchFiles[vbbEditBatchIdx]);
        return Boolean(vbbSourceFile) && vbbWorkflow === "single";
      }

      function clampVbbEdit(edit, duration, srcW, srcH) {
        if (!edit) return;
        const d = Math.max(0, Number(duration) || 0);
        let start = Math.max(0, Math.min(d, Number(edit.trimStart) || 0));
        let end = Math.max(0, Math.min(d, Number(edit.trimEnd) || d));
        if (end - start < VBB_MIN_SPAN) {
          if (start + VBB_MIN_SPAN <= d) end = start + VBB_MIN_SPAN;
          else {
            end = d;
            start = Math.max(0, end - VBB_MIN_SPAN);
          }
        }
        edit.trimStart = start;
        edit.trimEnd = end;
        edit.cutouts = vbbNormalizeCutouts(edit.cutouts, start, end);
        const w = Math.max(1, Math.round(Number(srcW) || 1));
        const h = Math.max(1, Math.round(Number(srcH) || 1));
        const c = edit.crop || { x: 0, y: 0, w, h };
        let cx = Math.max(0, Math.round(Number(c.x) || 0));
        let cy = Math.max(0, Math.round(Number(c.y) || 0));
        let cw = Math.max(2, Math.round(Number(c.w) || w));
        let ch = Math.max(2, Math.round(Number(c.h) || h));
        if (cx + cw > w) cw = Math.max(2, w - cx);
        if (cy + ch > h) ch = Math.max(2, h - cy);
        if (cw > w) {
          cw = w;
          cx = 0;
        }
        if (ch > h) {
          ch = h;
          cy = 0;
        }
        edit.crop = { x: cx, y: cy, w: cw, h: ch };
      }

      function resolveVbbEncodeEdits(item, file, duration, srcW, srcH) {
        const editRaw = item?.edit || (item === null ? vbbSingleEdit : null);
        // 预览播放 ≡ 成片：同一套 keep（带 srcFps），禁止再分「预览 keep / 编码 keep」
        const edit = editRaw ? vbbEditWithSrcFps(editRaw, item) : null;
        let startSec = 0;
        let span = Math.max(0, Number(duration) || 0);
        let keepRanges = [{ start: 0, end: span }];
        if (edit) {
          clampVbbEdit(edit, duration, srcW, srcH);
          if (editRaw && edit.srcFps && !editRaw.srcFps) editRaw.srcFps = edit.srcFps;
          // 必须按本条 file 取表：批量编码时 active 可能是另一条
          keepRanges = vbbKeepRangesForEncode(
            edit,
            duration,
            item?.timeline || null,
            item?.file || file || null
          );
          startSec = Number(keepRanges[0]?.start) || 0;
          const last = keepRanges[keepRanges.length - 1];
          const end = Number(last?.end) || duration;
          // 单段 keep 时沿用旧语义；多段 keep 由 materialize 拼成一条再编
          if (keepRanges.length === 1) {
            span = Math.max(VBB_MIN_SPAN, end - startSec);
            if (startSec + span > duration) span = Math.max(VBB_MIN_SPAN, duration - startSec);
          } else {
            span = vbbKeepSpanSec(keepRanges);
          }
        }
        return { startSec, span, edit, keepRanges, previewKeeps: keepRanges };
      }

      /** 多段 keep 总时长（秒）；压缩时长倍速必须按此算，禁止回退原片整段。 */
      function vbbKeepSpanSec(keeps) {
        if (!Array.isArray(keeps) || !keeps.length) return 0;
        return keeps.reduce((s, k) => s + Math.max(0, (Number(k.end) || 0) - (Number(k.start) || 0)), 0);
      }

      /**
       * 拼接后上报时长：优先 export 返回值，缺/离谱（≈原片整段）时用 keep 总和。
       * 若误用原片 duration 算倍速，成片会明显短于「压缩时长」目标。
       */
      function vbbMaterializedKeepDuration(reported, keepSpan, fullDuration) {
        const keep = Math.max(0.05, Number(keepSpan) || 0.05);
        const rep = Number(reported);
        const full = Math.max(0, Number(fullDuration) || 0);
        // 编码窗不得超过 keep：预裁/拼接上报偏长时若用 rep，GIF 会比预览多几帧
        // 也不得明显短于 keep：上报若按「帧数÷整片平均 fps」算短，GIF 窗会截掉后几段（宁可少出帧，不丢内容）
        const shortTol = Math.max(0.25, keep * 0.02);
        if (rep > 0.05 && rep <= keep + 0.05 && rep >= keep - shortTol) return rep;
        // 禁止：缺 duration / 回退成原片整段 → 倍速按长片算、短拼接片被压得过短
        if (full > 0 && Math.abs(rep - full) < 0.05 && keep < full * 0.9) return keep;
        return keep;
      }

      /**
       * 先导出编辑后的视频（trim+删中间），再交给黑盒做 GIF——避免对原片叠 start/span。
       * 单段 keep 也会导出（不再早退原片）。
       * @returns {Promise<{ file: File, duration: number, srcW: number, srcH: number, materialized: boolean, segmentSpans: number[] }>}
       */
      async function materializeVbbKeepVideo(
        file,
        edit,
        srcW,
        srcH,
        duration,
        onProgress,
        ffmpegLease,
        timelineHint
      ) {
        try {
          const cutN = Array.isArray(edit?.cutouts) ? edit.cutouts.length : 0;
          vbbLog(`[vbb] materialize begin · ${file?.name || ""} · cuts=${cutN}`);
        } catch (_) {}
        // 校准可信 → ffmpeg frameRaw 快切；否则预览帧；再 ffmpeg 兜底
        if (!window.DevToolsVtrimEditor?.exportKeepByChromeDisplay) {
          await ensureVbbVtrimEditor().catch(() => null);
        }
        // 按本 file 取表（批量勿串用当前预览条），删中间接点才 ≡ 外预览 / 编辑器
        let matTimeline = resolveVbbTimelineForFile(file, timelineHint || null);
        let matVideo = null;
        let matUrl = null;
        const ensureMatVideo = async () => {
          if (matVideo) return matVideo;
          matVideo = document.createElement("video");
          matVideo.muted = true;
          matVideo.playsInline = true;
          matVideo.preload = "auto";
          matUrl = URL.createObjectURL(file);
          matVideo.src = matUrl;
          await new Promise((resolve, reject) => {
            const to = setTimeout(() => reject(new Error("预览视频加载超时")), 20000);
            matVideo.onloadeddata = () => {
              clearTimeout(to);
              resolve();
            };
            matVideo.onerror = () => {
              clearTimeout(to);
              reject(new Error("预览视频加载失败"));
            };
          });
          return matVideo;
        };
        const cleanupMatVideo = () => {
          if (matUrl) {
            try {
              URL.revokeObjectURL(matUrl);
            } catch (_) {}
            matUrl = null;
          }
          if (matVideo) {
            try {
              matVideo.removeAttribute("src");
              matVideo.load();
            } catch (_) {}
            matVideo = null;
          }
        };
        if (!matTimeline?.ctsSec?.length) {
          try {
            if (!window.DevToolsMp4Timeline?.probeMp4VideoTimeline && window.DevToolsLazy?.loadScript) {
              await window.DevToolsLazy.loadScript("./lib/mp4-timeline.js", {
                timeoutMs: 12000,
                label: "片源时间轴",
              }).catch(() => null);
            }
            const probe = window.DevToolsMp4Timeline?.probeMp4VideoTimeline;
            if (typeof probe === "function") {
              onProgress?.(0.03, "校准显示时钟…");
              matTimeline = await probe(file);
              if (matTimeline?.ok) {
                try {
                  const v = await ensureMatVideo();
                  const cal = window.DevToolsMp4Timeline?.calibrateToElement;
                  if (typeof cal === "function") {
                    await cal(matTimeline, v);
                    // 未锚上才重试；mid 抖动现已 soft 应用 t0，不再当失败
                    const m = String(matTimeline.calibrateMethod || "");
                    if (m === "failed-no-frame" || m === "out-of-range" || m === "mid-check-fail") {
                      matTimeline.calibrated = false;
                      await cal(matTimeline, v);
                    }
                  }
                } catch (_) {}
                // 回写到「这份 file」对应 item，禁止写到当前预览的另一条
                cacheVbbTimelineForFile(file, matTimeline);
              } else {
                matTimeline = null;
              }
            }
          } catch (_) {
            matTimeline = null;
          }
        }
        // 有表用表算 keep（删中间下一段起点 = 下一采样）；无表才退回 1/fps。
        // 只算一次：第二次若不盖 srcFps，缺 fps 时会和这里分叉。
        const keeps = vbbKeepRangesForEncode(edit, duration, matTimeline, file);
        const matKeeps = keeps;
        const tlFps = Number(matTimeline?.fps) || 0;
        const keepFps =
          tlFps >= 5
            ? tlFps
            : typeof window.DevToolsVtrimEditor?.resolveKeepFps === "function"
              ? window.DevToolsVtrimEditor.resolveKeepFps(edit)
              : Number(edit?.srcFps) >= 5
                ? Number(edit.srcFps)
                : 24;
        const keepSpan = vbbKeepSpanSec(keeps);
        let segmentSpans = keeps.map((k) => {
          const span = Math.max(0, (Number(k.end) || 0) - (Number(k.start) || 0));
          // 单帧接点可以短于 50ms。抬到 0.05 会让上报时长 > 预览 keep。
          return span > 1e-4 ? span : 0.05;
        });
        if (!keeps.length) {
          cleanupMatVideo();
          return { file, duration, srcW, srcH, materialized: false, segmentSpans: [] };
        }
        const pinOut = async (outFile) => {
          try {
            if (
              typeof pinLocalMediaFile === "function" &&
              outFile &&
              !isPinnedLocalMediaFile?.(outFile)
            ) {
              return await pinLocalMediaFile(outFile, () => {});
            }
          } catch (_) {}
          return outFile;
        };
        const finishMat = async (out, method) => {
          if (!(out?.file || out?.blob?.size > 0)) return null;
          let outFile = out.file || new File([out.blob], "edit.mp4", { type: "video/mp4" });
          outFile = await pinOut(outFile);
          const spanN = (matKeeps && matKeeps.length) || keeps.length;
          if (Array.isArray(out.segmentSpans) && out.segmentSpans.length === spanN) {
            segmentSpans = out.segmentSpans.map((s) => Math.max(0.05, Number(s) || 0));
          }
          const matDur = vbbMaterializedKeepDuration(out.duration, keepSpan, duration);
          vbbLog(
            `[vbb-mat] ${out.exportMethod || method} 上报${Number(out.duration).toFixed(3)}s · keep ${keepSpan.toFixed(3)}s → 用${matDur.toFixed(3)}s · ${segmentSpans.length}段`
          );
          return {
            file: outFile,
            duration: matDur,
            srcW: out.srcW || srcW,
            srcH: out.srcH || srcH,
            materialized: true,
            segmentSpans,
            exportMethod: out.exportMethod || method,
          };
        };
        // 有采样表即默认快切；对齐预览帧只作异常兜底
        const ffFirst = Boolean(
          window.DevToolsMp4Timeline?.canFfmpegFirst?.(matTimeline) ||
            (matTimeline?.ctsSec && matTimeline.ctsSec.length)
        );
        const exp = window.DevToolsVtrimEditor?.exportKeepVideo;
        if (ffFirst && typeof exp === "function") {
          try {
            onProgress?.(0.05, "快速切片编辑片…");
            const out = await exp(file, edit, duration, {
              srcW,
              srcH,
              applyCrop: false,
              keeps: matKeeps,
              timeline: matTimeline || undefined,
              onProgress,
              ffmpeg: ffmpegLease || null,
            });
            const done = await finishMat(out, "ffmpeg");
            if (done) {
              cleanupMatVideo();
              return done;
            }
          } catch (_) {}
        }
        try {
          const chromeExp = window.DevToolsVtrimEditor?.exportKeepByChromeDisplay;
          if (typeof chromeExp === "function" && file) {
            onProgress?.(
              0.08,
              ffFirst
                ? "异常：快切未成，改预览帧…"
                : `异常：按预览帧导出…（时钟=${matTimeline?.calibrateMethod || "未校准"}）`
            );
            const v = await ensureMatVideo();
            const out = await chromeExp(v, matKeeps, {
              keepFps: Number(matTimeline?.fps) >= 5 ? matTimeline.fps : keepFps,
              srcW,
              srcH,
              applyCrop: false,
              timeline: matTimeline || undefined,
              filenameBase: String(file.name || "video"),
              onProgress,
              ffmpeg: ffmpegLease || null,
            });
            const done = await finishMat(out, "chrome-VideoFrame");
            if (done) {
              cleanupMatVideo();
              return done;
            }
          }
        } catch (_) {}
        if (!ffFirst && typeof exp === "function") {
          try {
            onProgress?.(0.1, "编码器切片编辑片…");
            const out = await exp(file, edit, duration, {
              srcW,
              srcH,
              applyCrop: false,
              keeps: matKeeps,
              timeline: matTimeline || undefined,
              onProgress,
              ffmpeg: ffmpegLease || null,
            });
            const done = await finishMat(out, "ffmpeg");
            if (done) {
              cleanupMatVideo();
              return done;
            }
          } catch (_) {
            // 继续走本地拼接兜底
          }
        }
        cleanupMatVideo();
        const ffmpeg =
          ffmpegLease ||
          (typeof getFfmpegInstance === "function"
            ? await getFfmpegInstance((r, t) => onProgress?.(r, t || "准备拼接编辑…"))
            : null);
        if (!ffmpeg) throw new Error("无法加载编码器以应用「删中间」");
        const ext = typeof v2gSourceExt === "function" ? v2gSourceExt(file) : "mp4";
        const inName = await ensureFfmpegInputWritten(ffmpeg, file, () => onProgress?.(0.05, "载入视频…"));
        const W = Math.max(2, Math.round((Number(srcW) || 720) / 2) * 2);
        const H = Math.max(2, Math.round((Number(srcH) || 404) / 2) * 2);
        const toFrame =
          typeof window.DevToolsVtrimEditor?.displayFrameAtSec === "function"
            ? (t) => window.DevToolsVtrimEditor.displayFrameAtSec(t, keepFps)
            : typeof window.DevToolsVtrimEditor?.secToFrame === "function"
              ? (t) => window.DevToolsVtrimEditor.secToFrame(t, keepFps)
              : (t) => Math.round(Math.max(0, Number(t) || 0) * keepFps);
        // 预览 currentTime=PTS：默认不要先 fps=（手机 VFR 上会切偏）；frameGrid 回退才抽格
        const scalePad = `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p`;
        const MIN_PART_BYTES = 512;
        const fmtSec = (t) => {
          const n = Math.max(0, Number(t) || 0);
          return (Math.round(n * 1e6) / 1e6).toFixed(6);
        };
        const tryPart = async (start0, end0, out, mode, sampleFrames) => {
          const useGrid = mode === "frameGrid";
          const useFrame = mode === "frame" || mode === "frameRaw" || mode === "frameGrid";
          // 有表 frameRaw：用 keep 的采样帧号（demux 计）；时间×平均fps 在 VFR 上会切到别的帧
          const raw = useFrame && !useGrid && sampleFrames;
          let startF = raw ? sampleFrames.startF : toFrame(start0);
          let endF = raw ? sampleFrames.endF : toFrame(end0);
          if (endF <= startF) endF = startF + 1;
          const dur = Math.max(0.05, end0 - start0);
          // 与 exportKeepVideo 同序：先 trim 再 setpts（禁 trim 前 setpts）
          const trimVf = useFrame
            ? `trim=start_frame=${startF}:end_frame=${endF},setpts=PTS-STARTPTS,`
            : mode === "sec"
              ? `trim=start=${fmtSec(start0)}:end=${fmtSec(end0)},setpts=PTS-STARTPTS,`
              : "";
          const head = useGrid ? `fps=${keepFps}:round=up,` : "";
          const args =
            mode === "ss"
              ? [
                  "-i",
                  inName,
                  "-ss",
                  fmtSec(start0),
                  "-t",
                  fmtSec(dur),
                  "-an",
                  "-vf",
                  `setpts=PTS-STARTPTS,${head}${scalePad}`,
                ]
              : ["-i", inName, "-an", "-vf", `${head}${trimVf}${scalePad}`];
          // 全 I 帧：中间段 concat 后不因 B 帧丢首尾
          args.push(
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-crf",
            "18",
            "-bf",
            "0",
            "-g",
            "1",
            "-keyint_min",
            "1",
            "-sc_threshold",
            "0",
            "-pix_fmt",
            "yuv420p",
            "-vsync",
            "vfr",
            "-movflags",
            "+faststart",
            "-y",
            out
          );
          const code = await ffmpeg.exec(args).catch(() => 1);
          if (code !== 0) return false;
          try {
            const data = await ffmpeg.readFile(out);
            const n = data instanceof Uint8Array ? data.byteLength : Number(data?.length) || 0;
            return n >= MIN_PART_BYTES;
          } catch (_) {
            return false;
          }
        };
        const parts = [];
        for (let i = 0; i < keeps.length; i++) {
          if (abortVbb || abortV2g) throw new Error("已取消");
          onProgress?.(0.08 + (i / keeps.length) * 0.5, `应用删中间 ${i + 1}/${keeps.length}`);
          const k = keeps[i];
          const start0 = Math.max(0, Number(k.start) || 0);
          const endKeep = Math.max(start0, Number(k.end) || 0);
          // 有采样表时 frameGrid 的 toFrame(end) 会跟着被抬高的 end 多切一帧；0.05 只留给无表 sec 切
          const end0 = matTimeline?.ctsSec?.length ? endKeep : Math.max(start0 + 0.05, endKeep);
          const out = `keep${i}.mp4`;
          // 有采样表：只走 demux 帧号。ctsSec 可能已校准到 Chrome 域，sec/ss 切会偏
          const modes = matTimeline?.ctsSec?.length
            ? ["frameRaw", "frameGrid"]
            : ["sec", "ss", "frameRaw", "frameGrid"];
          const tlApi = window.DevToolsMp4Timeline;
          const toDemux = (f) =>
            typeof tlApi?.toDemuxFrameIndex === "function" ? tlApi.toDemuxFrameIndex(matTimeline, f) : f;
          const sampleFrames =
            matTimeline?.ctsSec?.length && Number.isFinite(Number(k.startF)) && Number.isFinite(Number(k.endF))
              ? { startF: toDemux(Math.round(Number(k.startF))), endF: toDemux(Math.round(Number(k.endF))) }
              : null;
          let ok = false;
          for (const mode of modes) {
            ok = await tryPart(start0, end0, out, mode, sampleFrames);
            if (ok) break;
          }
          if (!ok) throw new Error(`删中间切片失败（段 ${i + 1}/${keeps.length}）`);
          parts.push(out);
        }
        onProgress?.(0.65, "拼接保留段…");
        const merged = "keep-merged.mp4";
        const norm = parts
          .map((_, i) => `[${i}:v]format=yuv420p,setsar=1[v${i}]`)
          .join(";");
        const cat = parts.map((_, i) => `[v${i}]`).join("") + `concat=n=${parts.length}:v=1:a=0[v]`;
        const runConcat = async (filter) => {
          const concatArgs = [];
          parts.forEach((p) => concatArgs.push("-i", p));
          concatArgs.push(
            "-filter_complex",
            filter,
            "-map",
            "[v]",
            "-an",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-crf",
            "18",
            "-bf",
            "0",
            "-g",
            "1",
            "-keyint_min",
            "1",
            "-sc_threshold",
            "0",
            "-pix_fmt",
            "yuv420p",
            "-vsync",
            "vfr",
            "-movflags",
            "+faststart",
            "-y",
            merged
          );
          return ffmpeg.exec(concatArgs).catch(() => 1);
        };
        let code = await runConcat(`${norm};${cat}`);
        if (code !== 0) {
          code = await runConcat(parts.map((_, i) => `[${i}:v]`).join("") + `concat=n=${parts.length}:v=1:a=0[v]`);
        }
        if (code !== 0) throw new Error(`删中间拼接失败（${parts.length} 段）`);
        const data = await ffmpeg.readFile(merged);
        const raw = data instanceof Uint8Array ? data : new Uint8Array(data);
        const bytes = new Uint8Array(raw.byteLength);
        bytes.set(raw);
        let outFile = new File([bytes], (file.name || "edit").replace(/\.[^.]+$/, "") + "-cut.mp4", {
          type: "video/mp4",
        });
        try {
          if (typeof pinLocalMediaFile === "function") {
            outFile = await pinLocalMediaFile(outFile, () => {});
          }
        } catch (_) {}
        for (const p of parts) {
          try {
            await ffmpeg.deleteFile(p);
          } catch (_) {}
        }
        try {
          await ffmpeg.deleteFile(merged);
        } catch (_) {}
        return {
          file: outFile,
          duration: vbbMaterializedKeepDuration(keepSpan, keepSpan, duration),
          srcW: W,
          srcH: H,
          materialized: true,
          segmentSpans,
        };
      }

      /** 编辑是否改变时间轴（需先导出再 GIF） */
      function vbbEditNeedsExport(edit, duration, file, timeline) {
        if (!edit) return false;
        const d = Math.max(0, Number(duration) || 0);
        const keeps = vbbKeepRangesForEncode(edit, d, timeline || null, file || null);
        if (keeps.length > 1) return true;
        if ((edit.cutouts || []).length) return true;
        if (keeps.length === 1) {
          const k = keeps[0];
          if ((Number(k.start) || 0) > 0.02) return true;
          if (d > 0 && (Number(k.end) || 0) < d - 0.02) return true;
        }
        return false;
      }

      /**
       * 打点/切片窗 → 单段 keep edit，复用 materializeVbbKeepVideo 的校准+frameRaw。
       * 勿塞进用户编辑（cutouts/crop），避免打点误带上整片删中间。
       */
      function vbbSyntheticKeepEdit(startSec, span, srcFps) {
        const start = Math.max(0, Number(startSec) || 0);
        const end = start + Math.max(VBB_MIN_SPAN, Number(span) || VBB_MIN_SPAN);
        const fps = Number(srcFps) || 0;
        return {
          trimStart: start,
          trimEnd: end,
          cutouts: [],
          cropOn: false,
          crop: { x: 0, y: 0, w: 0, h: 0 },
          ...(fps >= 5 && fps <= 240 ? { srcFps: fps } : {}),
        };
      }

      /**
       * 仅「明显裁短」才预裁：避免轻微 trim / 整段路径多一次重编码。
       * 例：30s→7s 会触发；剪掉 1s、或保留大半段 → 仍走旧 start/span。
       */
      function shouldPrecutVbbWindow(fullDur, startSec, span) {
        const d = Math.max(0, Number(fullDur) || 0);
        const s = Math.max(0, Number(startSec) || 0);
        const len = Math.max(0, Number(span) || 0);
        if (!(d >= 16) || !(len >= VBB_MIN_SPAN)) return false;
        const leftover = d - len;
        // 至少砍掉 8s，且保留段不超过原片 55%（偶发超长场景）
        if (leftover < 8 - 1e-6) return false;
        if (len > d * 0.55 + 1e-6) return false;
        return s > 0.05 || leftover >= 8;
      }

      function vbbPrecutClipCacheKey(file, startSec, span, srcW, srcH) {
        const id = file
          ? `${file.name || ""}|${Number(file.size) || 0}|${Number(file.lastModified) || 0}`
          : "";
        return `${id}|${Number(startSec).toFixed(3)}|${Number(span).toFixed(3)}|${Math.round(Number(srcW) || 0)}x${Math.round(Number(srcH) || 0)}`;
      }

      function rememberVbbPrecutClip(key, result) {
        if (!key || !result?.file) return;
        if (vbbPrecutClipCache.has(key)) vbbPrecutClipCache.delete(key);
        vbbPrecutClipCache.set(key, result);
        while (vbbPrecutClipCache.size > VBB_PRECUT_CACHE_MAX) {
          const oldest = vbbPrecutClipCache.keys().next().value;
          vbbPrecutClipCache.delete(oldest);
        }
      }

      function clearVbbPrecutClipCache() {
        vbbPrecutClipCache.clear();
      }

      /**
       * 把 [startSec, startSec+span) 先裁成短片再进阶梯（仅 shouldPrecut 为真时调用）。
       * 用精确重编码（-i 后再 -ss/-t），不用 copy：copy 会按关键帧提前，片头可能多出未裁内容。
       * 分辨率保持调用方传入，避免影响去色边/seed。
       * 同会话同窗命中缓存则直接复用（字节与参数不变，不降精度）。
       */
      async function materializeVbbTrimClip(file, startSec, span, srcW, srcH, onProgress, ffmpegLease) {
        const start = Math.max(0, Number(startSec) || 0);
        // span 已来自 keep（含黄柄半开）；禁止再减半帧，否则长片预裁路径 GIF 会短于编辑预览
        const dur = Math.max(0.05, Number(span) || 0.05);
        const keepW = Math.max(1, Math.round(Number(srcW) || 1));
        const keepH = Math.max(1, Math.round(Number(srcH) || 1));
        const cacheKey = vbbPrecutClipCacheKey(file, start, dur, keepW, keepH);
        const cached = vbbPrecutClipCache.get(cacheKey);
        if (cached?.file && Number(cached.file.size) > 1024) {
          vbbLog(`[vbb] 预裁切缓存命中 ${dur.toFixed(2)}s @ ${start.toFixed(2)}s`);
          onProgress?.(0.12, `复用预裁切 ${dur.toFixed(1)}s`);
          return {
            file: cached.file,
            duration: Number(cached.duration) || dur,
            srcW: keepW,
            srcH: keepH,
            materialized: true,
            fromCache: true,
          };
        }
        const ffmpeg =
          ffmpegLease ||
          (typeof getFfmpegInstance === "function"
            ? await getFfmpegInstance((r, t) => onProgress?.(r, t || "预裁切片段…"))
            : null);
        if (!ffmpeg) throw new Error("无法加载编码器以预裁切片段");
        onProgress?.(0.04, `预裁切 ${dur.toFixed(1)}s…`);
        const inName = await ensureFfmpegInputWritten(ffmpeg, file, () => onProgress?.(0.06, "载入视频…"));
        const out = `trim-${Date.now().toString(36)}.mp4`;
        // 精确半开窗（PTS≡预览）；勿 -r cfr。trim 失败再 -ss/-t 重编码
        let args = [
          "-i",
          inName,
          "-an",
          "-vf",
          `trim=start=${start}:end=${start + dur},setpts=PTS-STARTPTS,format=yuv420p`,
          "-c:v",
          "libx264",
          "-preset",
          "ultrafast",
          "-crf",
          "18",
          "-pix_fmt",
          "yuv420p",
          "-vsync",
          "vfr",
          "-movflags",
          "+faststart",
          "-y",
          out,
        ];
        let code = await ffmpeg.exec(args).catch(() => 1);
        if (code !== 0) {
          args = [
            "-i",
            inName,
            "-ss",
            String(start),
            "-t",
            String(dur),
            "-an",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            "-y",
            out,
          ];
          code = await ffmpeg.exec(args).catch(() => 1);
        }
        if (code !== 0) throw new Error("预裁切片段失败");
        const data = await ffmpeg.readFile(out);
        const raw = data instanceof Uint8Array ? data : new Uint8Array(data);
        if (!(raw.byteLength > 1024)) throw new Error("预裁切输出过小");
        const bytes = new Uint8Array(raw.byteLength);
        bytes.set(raw);
        let outFile = new File([bytes], (file.name || "edit").replace(/\.[^.]+$/, "") + "-trim.mp4", {
          type: "video/mp4",
        });
        try {
          if (typeof pinLocalMediaFile === "function") {
            outFile = await pinLocalMediaFile(outFile, () => {});
          }
        } catch (_) {}
        try {
          await ffmpeg.deleteFile(out);
        } catch (_) {}
        vbbLog(
          `[vbb] 预裁切(保守) ${dur.toFixed(2)}s @ ${start.toFixed(2)}s → ${formatKb(outFile.size)}（明显裁短才启用）`
        );
        onProgress?.(0.12, `已预裁切 ${dur.toFixed(1)}s`);
        // 宽高跟样返回，避免去色边/seed 坐标系漂移
        const result = { file: outFile, duration: dur, srcW: keepW, srcH: keepH, materialized: true };
        rememberVbbPrecutClip(cacheKey, result);
        return result;
      }

      /**
       * 编码前：有时间编辑则先导出编辑片，GIF 只吃导出片（startSec=0）。
       * 打点/切片窗（fromMark）：合成单段 keep，走与编辑相同的校准+frameRaw；失败再回退秒切。
       * @returns {Promise<{ file: File, startSec: number, span: number, srcW: number, srcH: number, edit: any, cutNote: string, exportedEdit: boolean, segmentSpans: number[] }>}
       */
      async function prepareVbbEncodeSource(file, edit, srcW, srcH, duration, opts = {}) {
        const fromMark = Boolean(opts.fromMark);
        let startSec = Math.max(0, Number(opts.startSec) || 0);
        let span = Math.max(VBB_MIN_SPAN, Number(opts.span) || VBB_MIN_SPAN);
        let outFile = file;
        let outW = Math.max(1, Math.round(Number(srcW) || 1));
        let outH = Math.max(1, Math.round(Number(srcH) || 1));
        let cutNote = "";
        let alreadyMaterialized = false;
        let exportedEdit = false;
        let segmentSpans = [];
        const fullDur = Math.max(0, Number(duration) || 0);
        const fpsHint =
          Number(opts.srcFps) ||
          Number(edit?.srcFps) ||
          Number(file?.srcFps) ||
          0;
        if (!fromMark && edit && vbbEditNeedsExport(edit, duration, file, opts.timeline || null)) {
          // 导出切片与预览共用源帧时钟：编码前把探测到的 srcFps 写进 edit
          if (fpsHint >= 5 && !(Number(edit.srcFps) >= 5)) {
            try {
              edit.srcFps = fpsHint;
            } catch (_) {}
          }
          const fileTl = resolveVbbTimelineForFile(file, opts.timeline || null);
          const keeps = vbbKeepRangesForEncode(edit, duration, fileTl, file);
          if (!keeps.length) throw new Error("没有可保留的片段");
          const keepSpan = vbbKeepSpanSec(keeps);
          const cuts = vbbNormalizeCutouts(edit.cutouts, edit.trimStart, edit.trimEnd);
          opts.onProgress?.(0.04, keeps.length > 1 ? "先导出编辑片（删中间）…" : "先导出编辑片…");
          const mat = await materializeVbbKeepVideo(
            file,
            edit,
            srcW,
            srcH,
            duration,
            opts.onProgress,
            opts.ffmpeg || null,
            fileTl
          );
          if (mat.materialized) {
            outFile = mat.file;
            startSec = 0;
            span = Math.max(
              VBB_MIN_SPAN,
              vbbMaterializedKeepDuration(mat.duration, keepSpan || span, fullDur)
            );
            outW = mat.srcW;
            outH = mat.srcH;
            segmentSpans = Array.isArray(mat.segmentSpans) ? mat.segmentSpans : [];
            cutNote = cuts.length
              ? `删${cuts.length}段`
              : keeps.length > 1
                ? "删中间"
                : `裁 ${span.toFixed(1)}s`;
            alreadyMaterialized = true;
            exportedEdit = true;
          } else if (keeps.length === 1) {
            startSec = Number(keeps[0].start) || startSec;
            span = Math.max(VBB_MIN_SPAN, (Number(keeps[0].end) || 0) - startSec);
            segmentSpans = [span];
            if (cuts.length) cutNote = `删${cuts.length}段`;
          }
        } else if (!fromMark && edit) {
          const keeps = vbbKeepRangesForEncode(
            edit,
            duration,
            resolveVbbTimelineForFile(file, opts.timeline || null),
            file
          );
          if (keeps.length === 1) {
            startSec = Number(keeps[0].start) || startSec;
            span = Math.max(VBB_MIN_SPAN, (Number(keeps[0].end) || 0) - startSec);
          }
        } else if (fromMark) {
          // 打点/切片：勿用用户整片 edit（会误带 cutouts）；合成单窗走校准导出
          const markSpan = span;
          try {
            const syn = vbbSyntheticKeepEdit(startSec, span, fpsHint);
            opts.onProgress?.(0.04, "按预览对齐切片…");
            const mat = await materializeVbbKeepVideo(
              file,
              syn,
              srcW,
              srcH,
              duration,
              opts.onProgress,
              opts.ffmpeg || null
            );
            if (mat.materialized) {
              outFile = mat.file;
              startSec = 0;
              span = Math.max(
                VBB_MIN_SPAN,
                vbbMaterializedKeepDuration(mat.duration, markSpan, fullDur)
              );
              outW = mat.srcW;
              outH = mat.srcH;
              segmentSpans = Array.isArray(mat.segmentSpans)
                ? mat.segmentSpans
                : [span];
              alreadyMaterialized = true;
              exportedEdit = true;
              cutNote = `打点 ${span.toFixed(1)}s`;
            }
          } catch (err) {
            vbbLog(`[vbb] 打点对齐失败，回退秒切：${err?.message || err}`);
            opts.onProgress?.(0.06, "对齐失败 · 回退秒切…");
          }
        }
        // 未走导出时：明显裁短仍预裁成短片，再 GIF。
        // 优先走与打点相同的校准+frameRaw；sec 预裁仅无表/失败兜底，且不标 exportedEdit
        // （校准后 keep 秒已不在容器时钟，sec 切再当 exact 会让 GIF≠预览）
        const requestedSpan = span;
        if (!alreadyMaterialized && shouldPrecutVbbWindow(fullDur, startSec, span)) {
          let precutDone = false;
          try {
            const syn = vbbSyntheticKeepEdit(startSec, span, fpsHint);
            const fileTl = resolveVbbTimelineForFile(outFile, opts.timeline || null);
            opts.onProgress?.(0.04, "预裁切（对齐预览）…");
            const matKeep = await materializeVbbKeepVideo(
              outFile,
              syn,
              outW,
              outH,
              fullDur > 0 ? fullDur : startSec + span,
              opts.onProgress,
              opts.ffmpeg || null,
              fileTl
            );
            if (matKeep.materialized) {
              outFile = matKeep.file;
              startSec = 0;
              span = Math.max(
                VBB_MIN_SPAN,
                vbbMaterializedKeepDuration(matKeep.duration, requestedSpan, fullDur)
              );
              outW = matKeep.srcW;
              outH = matKeep.srcH;
              segmentSpans = Array.isArray(matKeep.segmentSpans)
                ? matKeep.segmentSpans
                : [span];
              alreadyMaterialized = true;
              exportedEdit = true;
              if (!cutNote) cutNote = `裁 ${span.toFixed(1)}s`;
              precutDone = true;
            }
          } catch (err) {
            vbbLog(`[vbb] 预裁切对齐失败，回退秒切：${err?.message || err}`);
          }
          if (!precutDone) {
            try {
              const mat = await materializeVbbTrimClip(
                outFile,
                startSec,
                span,
                outW,
                outH,
                opts.onProgress,
                opts.ffmpeg || null
              );
              outFile = mat.file;
              startSec = 0;
              // 禁止用上报时长撑长编码窗（编码器常略长于半开 keep → GIF 多几帧）
              const reported = Number(mat.duration) || 0;
              span = Math.max(
                VBB_MIN_SPAN,
                reported > 0.05 ? Math.min(requestedSpan, reported) : requestedSpan
              );
              outW = mat.srcW;
              outH = mat.srcH;
              segmentSpans = [span];
              // sec 预裁：勿标 exportedEdit/exact——时钟可能已漂，留给 GIF 正常 trim
              if (!cutNote) cutNote = `裁 ${span.toFixed(1)}s`;
            } catch (err) {
              vbbLog(`[vbb] 预裁切失败，回退整片 seek：${err?.message || err}`);
              opts.onProgress?.(0.08, "预裁切失败 · 回退整片编码…");
            }
          }
        }
        if (!segmentSpans.length) segmentSpans = [span];
        return {
          file: outFile,
          startSec,
          span,
          srcW: outW,
          srcH: outH,
          edit,
          cutNote,
          exportedEdit,
          segmentSpans,
        };
      }

      /** 绿框 ∩ 去色边：手动裁保留用户框，仍去掉框内残留 letterbox */
      function intersectVbbCrops(a, b) {
        if (!a) return b || null;
        if (!b) return a;
        const x1 = Math.max(Number(a.x) || 0, Number(b.x) || 0);
        const y1 = Math.max(Number(a.y) || 0, Number(b.y) || 0);
        const x2 = Math.min((Number(a.x) || 0) + (Number(a.w) || 0), (Number(b.x) || 0) + (Number(b.w) || 0));
        const y2 = Math.min((Number(a.y) || 0) + (Number(a.h) || 0), (Number(b.y) || 0) + (Number(b.h) || 0));
        const w = Math.floor(x2 - x1);
        const h = Math.floor(y2 - y1);
        if (w < 8 || h < 8) return a;
        return { x: Math.round(x1), y: Math.round(y1), w, h };
      }

      async function resolveVbbEncodeCrop(file, edit, srcW, srcH, duration) {
        let manual = null;
        if (edit?.cropOn && edit.crop) {
          const m = normalizeV2gCrop(edit.crop, srcW, srcH);
          if (
            m &&
            (m.w < Math.max(1, Number(srcW) || 0) - 4 ||
              m.h < Math.max(1, Number(srcH) || 0) - 4)
          ) {
            manual = m;
          }
        }
        // 去色边开着：即使绿框裁过，也要再叠自动边框（否则上下黑边会留在绿框里）
        const auto = await vbbResolveCrop(file, srcW, srcH, duration);
        if (manual && auto) return intersectVbbCrops(manual, auto);
        if (manual) return manual;
        return auto;
      }

      function paintVbbEditStatusLabel(el, { badge, name, batch }) {
        if (!el) return;
        el.replaceChildren();
        if (badge) {
          const tag = document.createElement("span");
          tag.className = "vbb-edit-badge";
          tag.textContent = `已编辑 · ${badge}`;
          if (batch) {
            el.append(`「${name || "视频"}」 `, tag);
          } else {
            el.append(tag, " · 可裁时长 / 画面 / 删中间");
          }
        } else if (batch) {
          el.textContent = `「${name || "视频"}」 · 未编辑`;
        } else {
          el.textContent = "未编辑 · 默认可裁片头片尾，绿框可裁画面 / 删中间";
        }
      }

      function syncVbbEditUi() {
        const show = canShowVbbFileEdit();
        if (vbbFileEdit) {
          vbbFileEdit.hidden = !show;
          if (!show) vbbFileEdit.classList.remove("is-edited");
        }
        if (!show) return;
        const item = getActiveVbbEditItem();
        if (!item) return;
        const edit = ensureVbbItemEdit(item);
        clampVbbEdit(edit, item.duration, item.srcW, item.srcH);
        const badge = vbbEditBadge(edit, item.duration, item.srcW, item.srcH, item.file, item.timeline);
        const name = item.file?.name || "视频";
        const dirty = Boolean(badge);
        if (vbbFileEdit) vbbFileEdit.classList.toggle("is-edited", dirty);
        paintVbbEditStatusLabel(vbbFileEditLabel, {
          badge,
          name,
          batch: isVbbBatchMode(),
        });
        const enabled = !vbbBusy && !vbbEditOpening;
        if (vbbEditOpen) vbbEditOpen.disabled = !enabled;
        if (vbbEditReset) vbbEditReset.disabled = !enabled || !vbbEditIsDirty(edit, item.duration, item.srcW, item.srcH);
      }

      async function ensureVbbVtrimEditor() {
        if (window.DevToolsVtrimEditor?.open) return window.DevToolsVtrimEditor;
        const load = window.DevToolsLazy?.loadScript;
        if (typeof load !== "function") throw new Error("脚本加载器不可用");
        const loadP = Promise.resolve()
          .then(() => load("./lib/mp4-timeline.js", { timeoutMs: 12000, label: "片源时间轴" }))
          .then(() => load("./lib/vtrim-editor.js", { timeoutMs: 20000, label: "视频编辑器" }))
          .then(() => {
            if (!window.DevToolsVtrimEditor?.open) throw new Error("视频编辑器加载失败");
            return window.DevToolsVtrimEditor;
          });
        const timed = new Promise((_, reject) => {
          window.setTimeout(() => reject(new Error("编辑器加载超时（约 15 秒），请硬刷后再试")), 15000);
        });
        return Promise.race([loadP, timed]);
      }

      function prefetchVbbVtrimEditor() {
        ensureVbbVtrimEditor().catch(() => {});
      }

      function resetStaleVbbEditOpening(reason) {
        vbbEditOpening = false;
        vbbEditOpenStartedAt = 0;
        try {
          document.querySelectorAll(".vtrim-editor-boot").forEach((el) => el.remove());
        } catch (_) {}
        try {
          syncVbbEditUi();
          renderVbbBatchList({ keepSelection: true });
        } catch (_) {}
        if (reason) toast(reason);
      }

      function unlockVbbEditBootScroll(lockY, shell, shellY) {
        document.body.classList.remove("vtrim-editor-open");
        document.body.style.position = "";
        document.body.style.top = "";
        document.body.style.left = "";
        document.body.style.right = "";
        document.body.style.width = "";
        document.body.style.overflow = "";
        if (shell) {
          shell.style.overflow = "";
          shell.scrollTop = shellY;
        }
        window.scrollTo(0, lockY);
      }

      async function openVbbEditEditor(targetItem) {
        // 上次打开挂死：超过 20s 强制解锁，避免按钮一直 disabled / 静默 return
        if (vbbEditOpening && vbbEditOpenStartedAt && Date.now() - vbbEditOpenStartedAt > 20000) {
          resetStaleVbbEditOpening("上次打开编辑超时，已重置");
        }
        if (vbbBusy) {
          toast("正在处理中，请稍后再点编辑");
          return;
        }
        if (vbbEditOpening) {
          toast("正在打开编辑，请稍候…");
          return;
        }
        const item = targetItem || getActiveVbbEditItem();
        if (!item?.file) {
          toast("请先选择视频");
          return;
        }
        ensureVbbItemEdit(item);
        clampVbbEdit(item.edit, item.duration, item.srcW, item.srcH);
        const draftFps =
          Number(item.edit?.srcFps) || Number(item.srcFps) || Number(vbbSingleSrcFps) || 0;
        const draft = {
          trimStart: item.edit.trimStart,
          trimEnd: item.edit.trimEnd,
          cutouts: Array.isArray(item.edit.cutouts)
            ? item.edit.cutouts.map((c) => ({ start: c.start, end: c.end }))
            : [],
          cropOn: Boolean(item.edit.cropOn),
          crop: item.edit.crop ? { ...item.edit.crop } : { x: 0, y: 0, w: item.srcW, h: item.srcH },
          // 备份/导入还原的 srcFps 一并带进编辑器（成片时钟锚点）
          ...(draftFps >= 5 && draftFps <= 240 ? { srcFps: draftFps } : {}),
        };
        vbbEditOpening = true;
        vbbEditOpenStartedAt = Date.now();
        // 编辑只用浏览器播放器，不需要 FFmpeg；先停预热，否则「加载 FFmpeg」会抢主线程把整页卡死
        try {
          window.DevToolsExtraMedia?.pauseFfmpegForInteractiveUi?.(90000);
        } catch (_) {}
        try {
          document.activeElement?.blur?.();
        } catch (_) {}
        // 仅遮罩提示，不锁 body 滚动——脚本慢时用户仍可滑页/取消；真正锁位交给 editor.open
        const boot = document.createElement("div");
        boot.className = "vtrim-editor-boot";
        boot.setAttribute("aria-busy", "true");
        boot.style.cssText =
          "position:fixed;inset:0;z-index:9195;display:grid;place-items:center;background:rgba(11,18,32,0.55);";
        boot.innerHTML = `<div class="vtrim-editor-boot-card" style="padding:0.85rem 1.15rem;border-radius:12px;background:#121826;color:#e8eefc;font-size:0.95rem;text-align:center;line-height:1.45;"><span data-vbb-edit-boot-text>正在打开编辑…</span><br/><button type="button" data-vbb-edit-boot-cancel style="margin-top:0.65rem;padding:0.35rem 0.85rem;border-radius:8px;border:1px solid #3a4660;background:#1a2236;color:#e8eefc;font-size:0.85rem;">取消</button></div>`;
        let bootCancelled = false;
        let bootWatch = 0;
        const bootText = () => boot.querySelector("[data-vbb-edit-boot-text]");
        const onBootCancel = () => {
          bootCancelled = true;
          try {
            boot.remove();
          } catch (_) {}
        };
        boot.querySelector("[data-vbb-edit-boot-cancel]")?.addEventListener("click", onBootCancel);
        document.body.appendChild(boot);
        bootWatch = window.setInterval(() => {
          if (bootCancelled || !boot.isConnected) {
            window.clearInterval(bootWatch);
            return;
          }
          const sec = Math.round((Date.now() - vbbEditOpenStartedAt) / 1000);
          const el = bootText();
          if (el) el.textContent = sec >= 8 ? `仍在打开编辑…已 ${sec}s` : "正在打开编辑…";
          if (sec >= 25) {
            window.clearInterval(bootWatch);
            bootCancelled = true;
            resetStaleVbbEditOpening("打开编辑超时，请再点一次「编辑」");
          }
        }, 1000);
        syncVbbEditUi();
        renderVbbBatchList({ keepSelection: true });
        let editorOpened = false;
        try {
          const editor = await ensureVbbVtrimEditor();
          if (bootCancelled) return;
          pauseVbbPreview();
          // open 同步挂上真正编辑层后再撤 boot，中间不露底层
          // 不阻塞打开：已有 srcFps 立刻用；否则后台探测写入 item，编辑器内也会自探
          const openSrcFps = Number(item.srcFps) || Number(item.edit?.srcFps) || Number(vbbSingleSrcFps) || 0;
          if (!(openSrcFps >= 5) && typeof detectSourceFps === "function" && item.file) {
            detectSourceFps(item.file)
              .then((f) => {
                const n = Number(f) || 0;
                if (n >= 5) {
                  item.srcFps = n;
                  if (!isVbbBatchMode()) vbbSingleSrcFps = n;
                  if (item.edit && !(Number(item.edit.srcFps) >= 5)) item.edit.srcFps = n;
                }
              })
              .catch(() => {});
          }
          // 打开前尽量挂上外预览表，编辑器 keepRangesLocal ≡ 外预览 enforce ≡ GIF
          try {
            await ensureVbbSourceTimeline(item, vbbVideo);
          } catch (_) {}
          const openP = editor.open({
            file: item.file,
            title: item.file.name || "视频",
            initial: draft,
            initialMode: "trim",
            srcFps: openSrcFps >= 5 ? openSrcFps : 0,
            timeline: resolveVbbTimelineForFile(item.file, item.timeline || null),
          });
          editorOpened = true;
          boot.remove();
          const next = await openP;
          if (next) {
            // 编辑器可能新建/再校准了表：按 file 回写，禁止外预览另持一张
            if (next.__vbbTimeline?.ctsSec?.length) {
              cacheVbbTimelineForFile(item.file, next.__vbbTimeline);
              item.timeline = next.__vbbTimeline;
              try {
                delete next.__vbbTimeline;
              } catch (_) {
                next.__vbbTimeline = undefined;
              }
            }
            const nextFps = Number(next.srcFps) || Number(item.srcFps) || Number(vbbSingleSrcFps) || 0;
            item.edit = {
              trimStart: Number(next.trimStart) || 0,
              trimEnd: Number(next.trimEnd) || item.duration,
              cutouts: Array.isArray(next.cutouts)
                ? next.cutouts.map((c) => ({
                    start: Number(c.start) || 0,
                    end: Number(c.end) || 0,
                  }))
                : [],
              cropOn: Boolean(next.cropOn),
              crop: next.crop
                ? { ...next.crop }
                : { x: 0, y: 0, w: item.srcW, h: item.srcH },
              ...(nextFps >= 5 ? { srcFps: nextFps } : {}),
            };
            if (nextFps >= 5) {
              item.srcFps = nextFps;
              if (!isVbbBatchMode()) vbbSingleSrcFps = nextFps;
            }
            clampVbbEdit(item.edit, item.duration, item.srcW, item.srcH);
            if (!isVbbBatchMode()) vbbSingleEdit = item.edit;
            // 完成即落盘：先算内容指纹，再写 LS 并回读校验（防刷新后套不上）
            try {
              const sig = await ensureVbbItemContentSig(item);
              if (sig && !isVbbBatchMode()) vbbSourceContentSig = sig;
            } catch (_) {}
            // 编辑器关掉后，外预览按同表跳删中间接点
            try {
              await ensureVbbSourceTimeline(item, vbbVideo);
            } catch (_) {}
            const dirtyNow = vbbEditIsDirty(item.edit, item.duration, item.srcW, item.srcH);
            // 无改动 → prune 掉本片旧草稿；有改动 → upsert
            const savedN = saveVbbEditDraftsSync({ pruneSession: !dirtyNow });
            let verified = savedN > 0;
            if (verified && dirtyNow) {
              try {
                const payload = readVbbEditDraftPayload();
                const hit = findVbbEditDraftForItem(
                  {
                    file: item.file,
                    duration: item.duration,
                    srcW: item.srcW,
                    srcH: item.srcH,
                    contentSig: item.contentSig || vbbSourceContentSig || "",
                  },
                  payload?.items || [],
                  new Set()
                );
                verified = Boolean(hit?.edit);
              } catch (_) {
                verified = false;
              }
            }
            // 外预览落点与成片 keep 首帧一致（所见即所得）：帧内点，勿裸 CTS
            const encodeKeeps = vbbKeepRangesForEncode(
              item.edit,
              item.duration,
              item.timeline || null,
              item.file || null
            );
            const seekTo = encodeKeeps.length
              ? vbbKeepHeadSeekSec(encodeKeeps, item.timeline, item.edit?.srcFps || item.srcFps)
              : Number(item.edit.trimStart) || 0;
            applyVbbSeek(seekTo, {
              keepPlaying: false,
            });
            syncVbbEditPreview();
            // 立刻按 keep 校正一次，避免落在删段内
            enforceVbbEditPlaybackWindow();
            if (!dirtyNow) {
              toast("已恢复为原片范围");
            } else if (verified) {
              toast("已保存编辑 · 刷新后重选同片会自动套用");
            } else {
              toast("编辑已应用，但本机草稿未写入（隐私模式/存储满？可用「备份编辑」）");
            }
          } else {
            toast("已关闭，未保存本次改动");
          }
        } catch (err) {
          if (!bootCancelled) {
            const msg = err?.message || String(err);
            setError(vbbError, msg);
            toast(msg || "打开编辑失败");
          }
        } finally {
          try {
            window.clearInterval(bootWatch);
          } catch (_) {}
          try {
            boot.remove();
          } catch (_) {}
          vbbEditOpening = false;
          vbbEditOpenStartedAt = 0;
          syncVbbEditUi();
          // finally 后再同步一次外预览，避免中间状态清掉 crop/keep
          syncVbbEditPreview();
          if (!isVbbManualMode()) enforceVbbEditPlaybackWindow();
          renderVbbBatchList({ keepSelection: true });
          syncVbbBatchMeta();
          // 编辑结束再恢复编码器预热（转换仍需要）
          try {
            if (!bootCancelled && editorOpened) window.DevToolsExtraMedia?.armFfmpegPrewarmAfterPick?.();
          } catch (_) {}
        }
      }

      function resetActiveVbbEdit() {
        const item = getActiveVbbEditItem();
        if (!item) return;
        try {
          if (item.file && vbbDraftConsumed) vbbDraftConsumed.delete(item.file);
        } catch (_) {}
        item.edit = makeVbbEditState(item.duration, item.srcW, item.srcH);
        item.draftOrigins = null;
        if (!isVbbBatchMode()) {
          vbbSingleEdit = item.edit;
          vbbSourceDraftOrigins = null;
        }
        try {
          saveVbbEditDraftsSync({ pruneSession: true });
        } catch (_) {}
        syncVbbEditUi();
        syncVbbEditPreview();
        applyVbbSeek(0, { keepPlaying: false });
        renderVbbBatchList({ keepSelection: true });
        syncVbbBatchMeta();
        toast("已重置该视频的编辑");
      }

      /**
       * 清掉本机自动保存的编辑草稿（localStorage）。
       * resetCurrent=true 时同时把当前已选视频的裁剪/打点还原成未编辑。
       */
      function clearVbbStoredEditDrafts({ resetCurrent = true } = {}) {
        try {
          localStorage.removeItem(VBB_EDIT_DRAFT_LS_KEY);
        } catch (_) {}
        if (resetCurrent) {
          if (isVbbBatchMode() && vbbBatchFiles.length) {
            vbbBatchFiles.forEach((item) => {
              if (!item) return;
              item.edit = makeVbbEditState(item.duration, item.srcW, item.srcH);
              item.marks = [];
              item.draftStart = null;
            });
          } else if (vbbSourceFile || vbbSingleEdit) {
            const item = getActiveVbbEditItem();
            const d = Number(item?.duration) || Number(vbbVideo?.duration) || 0;
            const w = Number(item?.srcW) || Number(vbbVideo?.videoWidth) || 0;
            const h = Number(item?.srcH) || Number(vbbVideo?.videoHeight) || 0;
            vbbSingleEdit = makeVbbEditState(d, w, h);
            if (item) item.edit = vbbSingleEdit;
            clearVbbMarks();
          }
          syncVbbEditUi();
          syncVbbEditPreview();
          renderVbbBatchList({ keepSelection: true });
          syncVbbBatchMeta();
          applyVbbSeek(0, { keepPlaying: false });
        }
        toast(resetCurrent ? "已清除本机草稿，并重置当前编辑" : "已清除本机草稿");
        return true;
      }

      function clearVbbEditPreviewStyles() {
        const video = vbbVideo;
        const wrap = vbbPreviewWrap;
        if (video) {
          video.style.clipPath = "";
          video.style.webkitClipPath = "";
          video.style.transform = "";
          video.style.transformOrigin = "";
        }
        wrap?.classList.remove("is-edit-preview", "is-edit-crop");
      }

      /** 主预览跟随当前编辑：keep 跳过删中间 + 裁画面 clip/放大到绿框 */
      function syncVbbEditPreview() {
        const item = getActiveVbbEditItem();
        const video = vbbVideo;
        const wrap = vbbPreviewWrap;
        if (!video) return;
        if (!item?.edit || !vbbEditIsDirty(item.edit, item.duration, item.srcW, item.srcH)) {
          clearVbbEditPreviewStyles();
          return;
        }
        wrap?.classList.add("is-edit-preview");
        const edit = item.edit;
        if (edit.cropOn && edit.crop && item.srcW > 0 && item.srcH > 0) {
          wrap?.classList.add("is-edit-crop");
          const c = edit.crop;
          const srcW = item.srcW;
          const srcH = item.srcH;
          const left = Math.max(0, Number(c.x) || 0) / srcW;
          const top = Math.max(0, Number(c.y) || 0) / srcH;
          const rw = Math.max(0.02, (Number(c.w) || srcW) / srcW);
          const rh = Math.max(0.02, (Number(c.h) || srcH) / srcH);
          const right = Math.max(0, 1 - left - rw);
          const bottom = Math.max(0, 1 - top - rh);
          const scale = Math.min(1 / rw, 1 / rh);
          const ox = (left + rw / 2) * 100;
          const oy = (top + rh / 2) * 100;
          video.style.transformOrigin = `${ox}% ${oy}%`;
          video.style.transform = `translate(${50 - ox}%, ${50 - oy}%) scale(${scale})`;
          const inset = `inset(${top * 100}% ${right * 100}% ${bottom * 100}% ${left * 100}%)`;
          video.style.clipPath = inset;
          video.style.webkitClipPath = inset;
        } else {
          wrap?.classList.remove("is-edit-crop");
          video.style.clipPath = "";
          video.style.webkitClipPath = "";
          video.style.transform = "";
          video.style.transformOrigin = "";
        }
      }

      function lockVbbPlayUi(ms) {
        vbbPlayUiLock = true;
        window.clearTimeout(vbbPlayUiUnlockTimer);
        vbbPlayUiUnlockTimer = window.setTimeout(() => {
          vbbPlayUiLock = false;
          vbbPlayUiUnlockTimer = 0;
          // 解锁后按真实播放态校正一次文案
          vbbPlaying = Boolean(vbbVideo && !vbbVideo.paused);
          if (vbbPlay) vbbPlay.textContent = vbbPlaying ? "暂停" : "播放";
        }, Math.max(80, Number(ms) || 280));
      }

      function enforceVbbEditPlaybackWindow(mediaTime) {
        if (isVbbManualMode() || vbbBusy || !vbbVideo?.src || vbbEditSkipBusy) return;
        const item = getActiveVbbEditItem();
        if (!item?.edit || !vbbEditIsDirty(item.edit, item.duration, item.srcW, item.srcH)) return;
        // 与成片同一套 keep，预览接点才不会比 GIF 少跳/多带帧
        const keeps = vbbKeepRangesForEncode(
          item.edit,
          item.duration,
          item.timeline || null,
          item.file || null
        );
        if (!keeps.length) {
          // 删空：停住。当成「没有约束」会把红柄已删的画面播出去
          if (!vbbVideo.paused) {
            try {
              vbbVideo.pause();
            } catch (_) {}
          }
          return;
        }
        if (vbbVideo.paused && vbbVideo.ended && !vbbLoopFromFileEnd) {
          // 播完自停：pause 事件还没到，交给 pause 监听回绕。
          // 否则是暂停时拖到末尾（不派 pause，ended 事件也时有时无）：往下按暂停态停 keep 末帧，绝不续播
          if (vbbMediaPlaying) return;
          // 末帧已在 keep 里就不动：无音轨片 seek 进末帧 Chrome 也报 ended，再停一次会 seek↔ended 打转
          const n = item.timeline?.ctsSec?.length || 0;
          const lastKeep = keeps[keeps.length - 1];
          if (n > 0 ? Number(lastKeep?.endF) >= n : Number(lastKeep?.end) >= vbbVideoDuration() - 0.001) return;
        }
        const clock = Number(vbbVideo.currentTime) || 0;
        // 根因同编辑器：currentTime 滞后于已绘帧；截断跟 max(clock, presented)，勿盲目减帧
        // 回绕后 rVFC 仍报片尾：currentTime 已在片头时丢掉它，否则会 seek 回末帧再画一次
        let presented = Number.isFinite(mediaTime)
          ? mediaTime
          : Number.isFinite(vbbLastPresentedMediaTime)
            ? vbbLastPresentedMediaTime
            : clock;
        const srcFps = Number(item.edit?.srcFps) || Number(item.srcFps) || 0;
        const fps = Math.max(5, srcFps >= 5 && srcFps <= 240 ? srcFps : 30);
        const frame = 1 / fps;
        const exclusive = Number(keeps[keeps.length - 1]?.end);
        if (
          Number.isFinite(presented) &&
          Number.isFinite(exclusive) &&
          presented - clock > Math.max(0.12, frame * 3) &&
          exclusive - clock > Math.max(0.12, frame * 3)
        ) {
          presented = clock;
        }
        const t = Math.max(clock, Number.isFinite(presented) ? presented : clock);
        // 暂停态一律「停帧」不续播；只有 pause 监听认定的「播到文件尾自停」才回绕并 play
        const holding = Boolean(vbbVideo.paused) && !vbbLoopFromFileEnd;
        const next = vbbPreviewSeekForKeepRanges(keeps, t, {
          paused: holding,
          edit: item.edit,
          srcFps,
          timeline: item.timeline || null,
        });
        if (next == null || !Number.isFinite(next)) {
          vbbEditEnforceAcceptTarget = null;
          return;
        }
        // 与编辑内 clipPlayWindow 对齐：已到位才放弃；勿用 2 帧偏早容忍把删段尾当成「到了」
        const delta = next - t; // >0 还需往后 seek；<0 已越过目标
        if (Math.abs(delta) < 0.001) return;
        // 越过停帧：暂停态才给 pastSlop，且只到停帧那一帧的真实时长内（停帧点在帧内 25%，+35% 仍不出这帧）；
        // 1/平均fps 在录屏 VFR 上能盖住密集段一两帧，暂停画面会停在 keep 外。播放态越过必须拉回
        const tl = item.timeline;
        const mp4 = window.DevToolsMp4Timeline;
        const parkSpan =
          tl?.ctsSec?.length && typeof mp4?.sampleSpanSec === "function"
            ? mp4.sampleSpanSec(tl, mp4.sampleIndexAtSec(tl, next))
            : frame;
        const pastSlop = holding ? Math.max(0.012, 0.35 * parkSpan) : 0;
        if (delta < 0 && -delta < pastSlop) return;
        const now =
          typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
        if (
          vbbEditEnforceAcceptTarget != null &&
          Math.abs(vbbEditEnforceAcceptTarget - next) < frame &&
          now < vbbEditEnforceAcceptUntil &&
          delta >= 0 &&
          delta < Math.max(0.75, 15 * frame)
        ) {
          // seek 后关键帧常偏早：650ms 内同目标不重入，防按钮狂切；不代替准跳
          return;
        }
        vbbEditSeekKeepTarget(next, keeps, item, srcFps, !holding, now);
      }

      /** 换到 keep 目标：先停再 seek；keepPlaying 时落稳再播（关键帧偏早落在接点前补推一次） */
      function vbbEditSeekKeepTarget(next, keeps, item, srcFps, keepPlaying, now) {
        // 先停再 seek：播放越过片尾时若带着 keepPlaying 改 currentTime，会多画几帧
        if (keepPlaying && !vbbVideo.paused) {
          try {
            vbbVideo.pause();
          } catch (_) {}
        }
        vbbEditSkipBusy = true;
        vbbEditEnforceAcceptTarget = next;
        vbbEditEnforceAcceptUntil = now + 650;
        lockVbbPlayUi(420);
        if (vbbEditEndCutTimer) {
          clearTimeout(vbbEditEndCutTimer);
          vbbEditEndCutTimer = 0;
        }
        // 即将换点：丢掉片尾 mediaTime，避免 seeked/timeupdate 再把它当成「还在结尾」
        vbbLastPresentedMediaTime = NaN;
        const armPaint = () =>
          keepPlaying && typeof window.DevToolsVtrimEditor?.armFramePainted === "function"
            ? window.DevToolsVtrimEditor.armFramePainted(vbbVideo)
            : null;
        let paint = armPaint();
        applyVbbSeek(next, { keepPlaying: false });
        let watch = 0;
        const finish = () => {
          // seek 未落稳：再等，勿把中间态当成窗外停播
          if (vbbVideo.seeking) {
            window.clearTimeout(watch);
            watch = window.setTimeout(finish, 360);
            return;
          }
          vbbVideo.removeEventListener("seeked", finish);
          window.clearTimeout(watch);
          vbbEditSkipBusy = false;
          if (!keepPlaying) return;
          const land = Number(vbbVideo.currentTime) || 0;
          const again = vbbPreviewSeekForKeepRanges(keeps, land, {
            paused: false,
            edit: item.edit,
            srcFps,
            timeline: item.timeline || null,
          });
          const gap = Number(again) - land;
          // 关键帧偏早落在下一段 start 前：按本次偏差再推一次（≤0.5s），勿停在接点上
          if (again != null && Number.isFinite(again) && Math.abs(gap) >= 0.001) {
            if (!finish._bumped && gap > 0 && gap <= 0.5) {
              finish._bumped = true;
              vbbEditSkipBusy = true;
              vbbEditEnforceAcceptTarget = null;
              vbbEditEnforceAcceptUntil = 0;
              lockVbbPlayUi(650);
              // 勿走 applyVbbSeek/displaySeek：帧内吸附会抵消 again+gap 的偏早补偿
              const bumpTo = again + gap;
              const dur = vbbVideoDuration();
              paint = armPaint();
              try {
                vbbVideo.currentTime =
                  dur > 0 ? Math.min(dur, Math.max(0, bumpTo)) : Math.max(0, bumpTo);
              } catch (_) {}
              watch = window.setTimeout(finish, 360);
              vbbVideo.addEventListener("seeked", finish);
              return;
            }
            return;
          }
          if (!paint) {
            vbbVideo.play().catch(() => {});
            return;
          }
          // 等的这一下里用户拖进度 / 换片 / 又在换点：不续播
          const resumeAt = land;
          paint.wait(120).then(() => {
            if (!vbbVideo || vbbBusy || !vbbVideo.paused || vbbEditSkipBusy || vbbEditHold) return;
            if (Math.abs((Number(vbbVideo.currentTime) || 0) - resumeAt) > 0.001) return;
            vbbVideo.play().catch(() => {});
          });
        };
        watch = window.setTimeout(finish, 360);
        vbbVideo.addEventListener("seeked", finish);
      }

      /**
       * 末帧的 mediaTime 停在该帧 CTS，不会自己走到半开上界。
       * 已落在最后一枚保留采样上就预约（勿死卡 remain≤1/fps）；文件尾 ended 仍要切断。
       */
      function scheduleVbbEditEndCut(mt) {
        if (vbbEditEndCutTimer || vbbEditSkipBusy || vbbBusy || !vbbVideo) return;
        if (vbbVideo.paused && !vbbVideo.ended) return;
        const item = getActiveVbbEditItem();
        if (!item?.edit || !vbbEditIsDirty(item.edit, item.duration, item.srcW, item.srcH)) return;
        const keeps = vbbKeepRangesForEncode(
          item.edit,
          item.duration,
          item.timeline || null,
          item.file || null
        );
        const end = Number(keeps[keeps.length - 1]?.end);
        const srcFps = Number(item.edit?.srcFps) || Number(item.srcFps) || 0;
        const fps = Math.max(5, srcFps >= 5 && srcFps <= 240 ? srcFps : 30);
        const step = 1 / fps;
        const shave = Math.min(0.004, step * 0.2);
        if (!Number.isFinite(mt) || !Number.isFinite(end) || !(mt < end - shave)) return;
        const remain = end - shave - mt;
        let onLastKept = remain <= step * 1.05;
        if (!onLastKept && item.timeline?.ctsSec?.length) {
          const api = window.DevToolsMp4Timeline;
          const lastKeep = keeps[keeps.length - 1];
          // edit 没有 start/end 字段（是 trimStart/trimEnd）。用末段 keep 的 endF，
          // 不要 sampleRange(0, …) 把片头裁掉的帧算进「末帧」。
          let endF = Number(lastKeep?.endF);
          if (!Number.isFinite(endF) && typeof api?.sampleRangeForKeep === "function") {
            const fr = api.sampleRangeForKeep(
              item.timeline,
              Number(lastKeep?.start) || 0,
              Number(lastKeep?.end) || end
            );
            endF = Number(fr?.endF);
          }
          if (Number.isFinite(endF) && typeof api?.sampleIndexAtSec === "function") {
            const idx = api.sampleIndexAtSec(item.timeline, mt);
            onLastKept = idx >= Math.round(endF) - 1;
          }
        }
        if (!onLastKept || remain < 0) return;
        const rate = Math.max(0.05, Number(vbbVideo.playbackRate) || 1);
        const waitMs = Math.max(0, (remain / rate) * 1000);
        vbbEditEndCutTimer = window.setTimeout(() => {
          vbbEditEndCutTimer = 0;
          if (!vbbVideo || vbbBusy || vbbEditSkipBusy) return;
          const pastEnd =
            Boolean(vbbVideo.ended) || (Number(vbbVideo.currentTime) || 0) >= end - shave;
          if (vbbVideo.paused && !pastEnd) return;
          enforceVbbEditPlaybackWindow(end);
        }, waitMs);
      }

      /**
       * 播到某段 keep 的最后一帧就地停住，补足该帧剩余显示时长再跳下一段 / 回片头（≡ 编辑器 holdAtKeepBoundary）。
       * 等删段首帧 / 片尾外一帧呈现了再 enforce，外预览会比 GIF 多闪一帧。
       */
      function holdVbbEditAtKeepBoundary(mt, meta) {
        if (isVbbManualMode() || vbbBusy || vbbEditSkipBusy || vbbEditHold || !vbbVideo?.src || vbbVideo.paused) {
          return false;
        }
        const holdAt = window.DevToolsVtrimEditor?.keepBoundaryHold;
        const item = getActiveVbbEditItem();
        if (typeof holdAt !== "function" || !item?.edit || !item.timeline?.ctsSec?.length) return false;
        if (!vbbEditIsDirty(item.edit, item.duration, item.srcW, item.srcH)) return false;
        const keeps = vbbKeepRangesForEncode(item.edit, item.duration, item.timeline, item.file || null);
        const hold = holdAt(keeps, item.timeline, mt);
        if (!hold) return false;
        const srcFps = Number(item.edit?.srcFps) || Number(item.srcFps) || 0;
        if (vbbEditEndCutTimer) {
          clearTimeout(vbbEditEndCutTimer);
          vbbEditEndCutTimer = 0;
        }
        const gen = ++vbbEditHoldGen;
        vbbEditHold = { gen };
        vbbEditSkipBusy = true;
        vbbLastPresentedMediaTime = NaN;
        const rate = Math.max(0.05, Number(vbbVideo.playbackRate) || 1);
        const shownAt = Number(meta?.expectedDisplayTime) || 0;
        const lateMs = shownAt > 0 ? Math.max(0, performance.now() - shownAt) : 0;
        const waitMs = Math.max(0, (hold.remainSec / rate) * 1000 - lateMs);
        lockVbbPlayUi(waitMs + 700);
        try {
          vbbVideo.pause();
        } catch (_) {}
        // 回锁末保留帧帧内，丢掉已入队的删段帧（early 则先钉到末帧再等）
        if (Number.isFinite(hold.parkSec)) {
          try {
            const dur = vbbVideoDuration();
            const park = Number(hold.parkSec);
            vbbVideo.currentTime = dur > 0 ? Math.min(dur, Math.max(0, park)) : Math.max(0, park);
          } catch (_) {}
        }
        vbbEditEndCutTimer = window.setTimeout(() => {
          vbbEditEndCutTimer = 0;
          if (!vbbEditHold || vbbEditHold.gen !== gen) return;
          vbbEditHold = null;
          vbbEditSkipBusy = false;
          if (!vbbVideo || vbbBusy || !vbbVideo.paused) return;
          vbbEditSeekKeepTarget(hold.seekSec, keeps, item, srcFps, true, performance.now());
        }, waitMs);
        return true;
      }

      /** 停帧中被暂停 / 拖进度 / 手动播放 / 换片：取消自动续播 */
      function cancelVbbEditHold() {
        if (!vbbEditHold) return;
        vbbEditHold = null;
        vbbEditHoldGen += 1;
        if (vbbEditEndCutTimer) {
          clearTimeout(vbbEditEndCutTimer);
          vbbEditEndCutTimer = 0;
        }
        vbbEditSkipBusy = false;
        lockVbbPlayUi(80);
      }

      function armVbbEditFrameWatch() {
        if (typeof vbbVideo?.requestVideoFrameCallback !== "function") return;
        const onFrame = (_now, meta) => {
          if (!vbbVideo || vbbVideo.paused || vbbBusy) return;
          const mt = Number(meta?.mediaTime);
          if (Number.isFinite(mt)) vbbLastPresentedMediaTime = mt;
          // 先 hold（含倒数第二帧提前臂），再 enforce——漏 hold 时 enforce 按帧号清删段
          if (holdVbbEditAtKeepBoundary(mt, meta)) return;
          enforceVbbEditPlaybackWindow(Number.isFinite(mt) ? mt : undefined);
          if (!vbbVideo.paused) {
            if (Number.isFinite(mt)) scheduleVbbEditEndCut(mt);
            try {
              vbbVideo.requestVideoFrameCallback(onFrame);
            } catch (_) {}
          }
        };
        try {
          vbbVideo.requestVideoFrameCallback(onFrame);
        } catch (_) {}
      }

      async function selectVbbBatchItem(idx, { force = false } = {}) {
        if (!isVbbBatchMode()) return;
        if (!force && idx === vbbEditBatchIdx && vbbVideo?.src) {
          syncVbbEditUi();
          paintVbbManualUi();
          return;
        }
        const item = vbbBatchFiles[idx];
        if (!item) return;
        persistActiveVbbMarks();
        pauseVbbPreview();
        const prevUrl = vbbObjectUrl;
        vbbEditBatchIdx = idx;
        vbbSourceFile = item.file;
        ensureVbbItemEdit(item);
        loadItemVbbMarks(item);
        // 先挂新 URL，再 revoke 旧的，避免预览短暂指向已失效地址
        vbbObjectUrl = URL.createObjectURL(item.file);
        attachLocalVideoPreview(vbbVideo, vbbObjectUrl);
        if (prevUrl && prevUrl !== vbbObjectUrl) {
          try {
            URL.revokeObjectURL(prevUrl);
          } catch (_) {}
        }
        await waitVideoMetadata(vbbVideo);
        if (vbbVideo) {
          vbbVideo.hidden = false;
          vbbVideo.controls = false;
        }
        syncVbbPreviewHint();
        syncVbbEditPreview();
        // 批量预览也要采样表：删中间接点与 GIF 同窗
        try {
          await ensureVbbSourceTimeline(item, vbbVideo);
        } catch (_) {}
        const edit = item.edit;
        clampVbbEdit(edit, item.duration, item.srcW, item.srcH);
        let seekTo = 0;
        if (isVbbManualMode()) {
          seekTo =
            vbbDraftStart != null
              ? vbbDraftStart
              : completeVbbMarks()[0]?.start ?? 0;
        } else {
          const encodeKeeps = vbbKeepRangesForEncode(
            edit,
            item.duration,
            item.timeline,
            item.file
          );
          seekTo = encodeKeeps.length
            ? vbbKeepHeadSeekSec(encodeKeeps, item.timeline, edit?.srcFps || item.srcFps)
            : Number(edit.trimStart) || 0;
        }
        applyVbbSeek(seekTo, { keepPlaying: false });
        renderVbbBatchList({ keepSelection: true });
        syncVbbEditUi();
        syncVbbEditPreview();
        if (!isVbbManualMode()) enforceVbbEditPlaybackWindow();
        paintVbbManualUi();
        setVbbButtons();
      }

      /** 多选手动排序：from → to（含两端），保持当前预览条目 */
      function moveVbbBatchItem(from, to) {
        if (vbbBusy || vbbEditOpening) return false;
        const n = vbbBatchFiles.length;
        if (!isVbbBatchMode() || n < 2) return false;
        if (
          !Number.isFinite(from) ||
          !Number.isFinite(to) ||
          from < 0 ||
          to < 0 ||
          from >= n ||
          to >= n ||
          from === to
        ) {
          return false;
        }
        persistActiveVbbMarks();
        const active = vbbEditBatchIdx >= 0 ? vbbBatchFiles[vbbEditBatchIdx] : null;
        const [item] = vbbBatchFiles.splice(from, 1);
        vbbBatchFiles.splice(to, 0, item);
        if (active) {
          const next = vbbBatchFiles.indexOf(active);
          vbbEditBatchIdx = next >= 0 ? next : Math.min(from, vbbBatchFiles.length - 1);
        }
        renderVbbBatchList({ keepSelection: true });
        syncVbbBatchMeta();
        setVbbButtons();
        return true;
      }

      /** 从多选列表移除一条：释放预览 URL、清 edit/marks；余 1 条时退回单文件模式 */
      async function removeVbbBatchItem(idx) {
        if (vbbBusy || vbbEditOpening) return;
        if (idx < 0 || idx >= vbbBatchFiles.length) return;
        const removing = vbbBatchFiles[idx];
        if (!removing) return;
        const wasActive = idx === vbbEditBatchIdx;
        if (!wasActive) persistActiveVbbMarks();
        else {
          pauseVbbPreview();
          if (vbbObjectUrl) {
            try {
              URL.revokeObjectURL(vbbObjectUrl);
            } catch (_) {}
            vbbObjectUrl = "";
          }
          vbbMarks = [];
          vbbDraftStart = null;
        }
        removing.edit = null;
        removing.marks = null;
        removing.draftStart = null;
        vbbBatchFiles.splice(idx, 1);

        if (!vbbBatchFiles.length) {
          clearVbb();
          toast("已移除该视频");
          return;
        }

        if (vbbBatchFiles.length === 1) {
          const only = vbbBatchFiles[0];
          const savedEdit = only.edit ? { ...only.edit, crop: only.edit.crop ? { ...only.edit.crop } : null } : null;
          const savedMarks = Array.isArray(only.marks) ? only.marks.map((m) => ({ start: m.start, end: m.end })) : [];
          const savedDraft = only.draftStart != null ? Number(only.draftStart) : null;
          const keepWorkflow = vbbWorkflow === "manual" ? "manual" : "single";
          const file = only.file;
          await loadVbbFile(file);
          vbbWorkflow = keepWorkflow;
          if (savedEdit) {
            const cutouts = Array.isArray(savedEdit.cutouts)
              ? savedEdit.cutouts.map((c) => ({
                  start: Number(c.start) || 0,
                  end: Number(c.end) || 0,
                }))
              : [];
            const fps = Number(savedEdit.srcFps) || Number(only.srcFps) || 0;
            vbbSingleEdit = {
              trimStart: Number(savedEdit.trimStart) || 0,
              trimEnd: Number(savedEdit.trimEnd) || Number(vbbVideo?.duration) || 0,
              cutouts,
              cropOn: Boolean(savedEdit.cropOn),
              crop: savedEdit.crop
                ? { ...savedEdit.crop }
                : makeVbbEditState(Number(vbbVideo?.duration) || 0, vbbVideo?.videoWidth || 0, vbbVideo?.videoHeight || 0).crop,
              ...(fps >= 5 && fps <= 240 ? { srcFps: fps } : {}),
            };
            if (fps >= 5 && fps <= 240) vbbSingleSrcFps = fps;
            else if (Number(only.srcFps) >= 5) vbbSingleSrcFps = Number(only.srcFps);
          }
          if (only.draftOrigins) vbbSourceDraftOrigins = only.draftOrigins;
          vbbMarks = savedMarks;
          vbbDraftStart = Number.isFinite(savedDraft) ? savedDraft : null;
          syncVbbWorkflowUi();
          syncVbbEditUi();
          setVbbButtons();
          toast("已移除 · 余 1 个视频");
          return;
        }

        let nextIdx = vbbEditBatchIdx;
        if (wasActive) nextIdx = Math.min(idx, vbbBatchFiles.length - 1);
        else if (idx < vbbEditBatchIdx) nextIdx = vbbEditBatchIdx - 1;
        vbbEditBatchIdx = -1;
        await selectVbbBatchItem(Math.max(0, nextIdx), { force: true });
        syncVbbBatchMeta();
        syncVbbWorkflowUi();
        toast("已移除该视频");
      }
  
      function vbbGifBaseName(file) {
        const name = String(file?.name || "clip");
        return name.replace(/\.[^.]+$/i, "").replace(/[^\w\u4e00-\u9fff.-]+/g, "_") || "clip";
      }
  
      function vbbGifDownloadName(clip, idx) {
        if (clip?.sourceName) return `${clip.sourceName}.gif`;
        return `bb-${String((idx ?? 0) + 1).padStart(2, "0")}.gif`;
      }

      /** 每个 GIF 编码完成后立刻下载（默认关；与打包 zip / 合并不冲突） */
      const VBB_AUTO_DL_EACH_KEY = "devtools-vbb-auto-dl-each-v1";

      function isVbbAutoDlEachEnabled() {
        try {
          return localStorage.getItem(VBB_AUTO_DL_EACH_KEY) === "1";
        } catch (_) {
          return false;
        }
      }

      function setVbbAutoDlEachEnabled(on) {
        try {
          localStorage.setItem(VBB_AUTO_DL_EACH_KEY, on ? "1" : "0");
        } catch (_) {}
      }

      function maybeAutoDownloadVbbGif(clip, idx) {
        if (!isVbbAutoDlEachEnabled() || !clip?.gifBlob) return false;
        if (clip.error || clip.gifBlob.size > V2G_BLACKBOX_MAX_BYTES) return false;
        try {
          triggerLocalDownload(clip.gifBlob, vbbGifDownloadName(clip, idx));
          return true;
        } catch (_) {
          return false;
        }
      }

      /** 当前「压缩时长」对应的加速倍率（相对该段 span） */
      function vbbSpeedFactorForSpan(span) {
        const lim = vbbSpeedLimitSec();
        if (typeof resolveBlackboxSpeed === "function") {
          return resolveBlackboxSpeed(span, lim).speed;
        }
        const s = Number(span) || 0;
        if (lim > 0 && s > lim) return Math.max(1, Math.min(48, s / lim));
        return 1;
      }
  
      function isLikelyVideoFile(file) {
        if (!file) return false;
        if (String(file.type || "").startsWith("video/")) return true;
        return /\.(mp4|webm|mov|m4v)$/i.test(String(file.name || ""));
      }
  
      function isLikelyMobileBrowser() {
        return (
          window.matchMedia("(max-width: 900px)").matches ||
          /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || "")
        );
      }
  
      function shouldPinVbbScroll() {
        return isLikelyMobileBrowser();
      }
  
      let vbbScrollGuardReady = false;
      let vbbUserScrollUntil = 0;
      let vbbProgrammaticScroll = false;
  
      function markVbbUserScroll() {
        if (vbbProgrammaticScroll) return;
        vbbUserScrollUntil = Date.now() + 480;
      }
  
      function isVbbUserScrolling() {
        return Date.now() < vbbUserScrollUntil;
      }
  
      function ensureVbbScrollGuard() {
        if (vbbScrollGuardReady) return;
        vbbScrollGuardReady = true;
        const opts = { passive: true, capture: true };
        window.addEventListener("touchstart", markVbbUserScroll, opts);
        window.addEventListener("touchmove", markVbbUserScroll, opts);
        window.addEventListener("wheel", markVbbUserScroll, opts);
        const shell = document.querySelector(".shell");
        if (shell) {
          shell.addEventListener("touchstart", markVbbUserScroll, opts);
          shell.addEventListener("touchmove", markVbbUserScroll, opts);
          shell.addEventListener("wheel", markVbbUserScroll, opts);
          shell.addEventListener("scroll", markVbbUserScroll, opts);
        }
      }
  
      function vbbScrollRoot() {
        const shell = document.querySelector(".shell");
        if (window.matchMedia("(min-width: 901px)").matches && shell) return shell;
        return document.scrollingElement || document.documentElement;
      }
  
      function readVbbScrollTop(root) {
        if (!root || root === document.documentElement || root === document.scrollingElement) {
          return window.scrollY || 0;
        }
        return root.scrollTop || 0;
      }
  
      function writeVbbScrollTop(root, top) {
        const y = Math.max(0, Number(top) || 0);
        if (!root || root === document.documentElement || root === document.scrollingElement) {
          window.scrollTo({ top: y, left: 0, behavior: "auto" });
          return;
        }
        root.scrollTop = y;
      }
  
      function restoreVbbScrollLater(top) {
        const root = vbbScrollRoot();
        const apply = () => {
          if (isVbbUserScrolling() || vbbBusy) return;
          vbbProgrammaticScroll = true;
          writeVbbScrollTop(root, top);
          requestAnimationFrame(() => {
            vbbProgrammaticScroll = false;
          });
        };
        requestAnimationFrame(() => {
          apply();
          requestAnimationFrame(apply);
        });
      }
  
      function pinVbbViewport(mutator) {
        if (!shouldPinVbbScroll() || isVbbUserScrolling()) return mutator();
        const top = readVbbScrollTop(vbbScrollRoot());
        const out = mutator();
        restoreVbbScrollLater(top);
        return out;
      }
  
      function runVbbLayoutUpdate(mutator, { pin = false } = {}) {
        // 编码中禁止把滚动钉回去，否则处理时整页像卡死、滑不动
        if (vbbBusy) return mutator();
        if (pin && shouldPinVbbScroll() && !isVbbUserScrolling()) return pinVbbViewport(mutator);
        return mutator();
      }
  
      function blurVbbActionButton(el) {
        if (!shouldPinVbbScroll() || !el) return;
        requestAnimationFrame(() => {
          try {
            el.blur();
          } catch (_) {}
        });
      }
  
      async function probeVbbVideoFile(file, videoEl = vbbVideo) {
        if (!file || !videoEl) throw new Error("无法读取视频");
        let pinned = file;
        try {
          if (!isPinnedLocalMediaFile(file)) {
            pinned = await pinLocalMediaFile(file, (ratio, text) => {
              if (vbbMeta) vbbMeta.textContent = formatLocalPickMeta(file, text || "锁定本地副本…");
            });
          }
        } catch (err) {
          throw new Error(friendlyLocalFileError(err, `${file.name || "视频"}：无法读取`));
        }
        const url = URL.createObjectURL(pinned);
        try {
          attachLocalVideoPreview(videoEl, url);
          await waitVideoMetadata(videoEl);
          const duration = Number(videoEl.duration) || 0;
          const srcW = videoEl.videoWidth || 0;
          const srcH = videoEl.videoHeight || 0;
          if (!(duration >= VBB_MIN_SPAN)) throw new Error(`${pinned.name || "视频"}：太短，至少约 ${VBB_MIN_SPAN} 秒`);
          if (!srcW) throw new Error(`${pinned.name || "视频"}：无法读取尺寸`);
          return { file: pinned, duration, srcW, srcH };
        } finally {
          // 探测用临时 URL：先卸 src 再 revoke，避免 video 仍引用已撤销地址
          try {
            videoEl.pause?.();
            videoEl.removeAttribute("src");
            videoEl.load?.();
            videoEl.hidden = true;
          } catch (_) {}
          try {
            URL.revokeObjectURL(url);
          } catch (_) {}
        }
      }

      function markVbbNeedReselect(err) {
        if (isLocalFileUnreadableError(err)) {
          vbbNeedReselect = true;
          return true;
        }
        const msg = String(err && (err.message || err) || "");
        if (msg.includes("请重新选择") || msg.includes("引用已失效")) {
          vbbNeedReselect = true;
          return true;
        }
        return false;
      }

      function vbbFriendlyErr(err) {
        return friendlyLocalFileError(err, err?.message || String(err));
      }
  
      function renderVbbBatchList(opts = {}) {
        if (!vbbBatchList) return;
        if (!isVbbBatchMode()) {
          vbbBatchList.hidden = true;
          vbbBatchList.innerHTML = "";
          return;
        }
        vbbBatchList.hidden = false;
        vbbBatchList.innerHTML = "";
        vbbBatchFiles.forEach((item, idx) => {
          ensureVbbItemEdit(item);
          const row = document.createElement("div");
          row.className = "vbb-batch-row hint tight" + (idx === vbbEditBatchIdx ? " is-active" : "");
          row.dataset.vbbBatchIdx = String(idx);
          const main = document.createElement("div");
          main.className = "vbb-batch-row-main";
          const name = document.createElement("span");
          name.className = "vbb-batch-row-name";
          name.textContent = `${idx + 1}. ${item.file.name}`;
          const meta = document.createElement("span");
          meta.className = "vbb-batch-row-meta";
          const badge = vbbEditBadge(
            item.edit,
            item.duration,
            item.srcW,
            item.srcH,
            item.file,
            item.timeline
          );
          const markCount =
            idx === vbbEditBatchIdx ? completeVbbMarks().length : completeMarksList(item.marks).length;
          const markBadge = markCount > 0 ? `${markCount} 段打点` : "";
          const baseMeta = [`${item.duration.toFixed(1)}s`, formatKb(item.file.size), `${item.srcW}×${item.srcH}`]
            .filter(Boolean)
            .join(" · ");
          meta.append(baseMeta);
          if (markBadge) {
            meta.append(" · ", markBadge);
          } else if (badge) {
            const tag = document.createElement("span");
            tag.className = "vbb-edit-badge";
            tag.textContent = `已编辑 · ${badge}`;
            meta.append(" · ", tag);
            row.classList.add("is-edited");
          } else if (!isVbbManualMode()) {
            meta.append(" · 未编辑");
          }
          main.appendChild(name);
          main.appendChild(meta);
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "secondary-btn";
          btn.textContent = "编辑";
          btn.disabled = vbbBusy || vbbEditOpening || isVbbManualMode();
          btn.hidden = isVbbManualMode();
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            blurVbbActionButton(btn);
            openVbbEditEditor(item).catch((err) => setError(vbbError, err.message || String(err)));
          });
          const previewBtn = document.createElement("button");
          previewBtn.type = "button";
          previewBtn.className = "ghost-btn";
          previewBtn.textContent = idx === vbbEditBatchIdx ? "预览中" : "预览";
          previewBtn.disabled = vbbBusy;
          previewBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            selectVbbBatchItem(idx).catch((err) => setError(vbbError, err.message || String(err)));
          });
          const upBtn = document.createElement("button");
          upBtn.type = "button";
          upBtn.className = "ghost-btn vbb-batch-row-move";
          upBtn.setAttribute("aria-label", "上移");
          upBtn.title = "上移";
          upBtn.textContent = "↑";
          upBtn.disabled = vbbBusy || vbbEditOpening || idx === 0;
          upBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            if (moveVbbBatchItem(idx, idx - 1)) toast(`已上移到第 ${idx} 位`);
          });
          const downBtn = document.createElement("button");
          downBtn.type = "button";
          downBtn.className = "ghost-btn vbb-batch-row-move";
          downBtn.setAttribute("aria-label", "下移");
          downBtn.title = "下移";
          downBtn.textContent = "↓";
          downBtn.disabled = vbbBusy || vbbEditOpening || idx >= vbbBatchFiles.length - 1;
          downBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            if (moveVbbBatchItem(idx, idx + 1)) toast(`已下移到第 ${idx + 2} 位`);
          });
          const removeBtn = document.createElement("button");
          removeBtn.type = "button";
          removeBtn.className = "ghost-btn vbb-batch-row-remove";
          removeBtn.setAttribute("aria-label", `移除 ${item.file.name || "视频"}`);
          removeBtn.title = "从多选中移除";
          removeBtn.textContent = "×";
          removeBtn.disabled = vbbBusy || vbbEditOpening;
          removeBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            removeVbbBatchItem(idx).catch((err) => setError(vbbError, err.message || String(err)));
          });
          const handle = document.createElement("span");
          handle.className = "vbb-batch-row-handle";
          handle.title = "拖拽排序";
          handle.setAttribute("aria-hidden", "true");
          handle.textContent = "⋮⋮";
          const actions = document.createElement("div");
          actions.className = "vbb-batch-row-actions";
          actions.appendChild(upBtn);
          actions.appendChild(downBtn);
          actions.appendChild(previewBtn);
          if (!isVbbManualMode()) actions.appendChild(btn);
          actions.appendChild(removeBtn);
          row.draggable = !(vbbBusy || vbbEditOpening);
          row.appendChild(handle);
          row.appendChild(main);
          row.appendChild(actions);
          row.addEventListener("click", () => {
            if (vbbBusy) return;
            selectVbbBatchItem(idx).catch((err) => setError(vbbError, err.message || String(err)));
          });
          vbbBatchList.appendChild(row);
        });
        if (!opts.keepSelection && vbbEditBatchIdx < 0 && vbbBatchFiles.length) {
          // 首次渲染由调用方 select；此处不自动异步选中，避免重复
        }
      }
  
      function syncVbbBatchMeta() {
        if (!vbbMeta) return;
        if (!isVbbBatchMode()) return;
        const totalDur = vbbBatchFiles.reduce((sum, item) => sum + item.duration, 0);
        const totalSize = vbbBatchFiles.reduce((sum, item) => sum + (item.file.size || 0), 0);
        const edited = vbbBatchFiles.filter((item) =>
          vbbEditIsDirty(item.edit, item.duration, item.srcW, item.srcH)
        ).length;
        const marked = countVbbBatchManualSegments();
        const tip = isVbbManualMode()
          ? ` · 打点仅作用于当前视频${marked ? ` · 共 ${marked} 段` : ""} · ↑↓/拖拽排序 · 点 × 可移除`
          : ` · ↑↓/拖拽排序 · 点「编辑」裁时长/画面 · 点 × 可移除`;
        vbbMeta.replaceChildren();
        vbbMeta.append(
          `已选 ${vbbBatchFiles.length} 个视频 · 共 ${totalDur.toFixed(1)}s · ${formatKb(totalSize)}`
        );
        if (edited && !isVbbManualMode()) {
          const tag = document.createElement("span");
          tag.className = "vbb-edit-badge";
          tag.textContent = `已编辑 ${edited} 个`;
          vbbMeta.append(" · ", tag);
        }
        vbbMeta.append(tip);
      }
  
      /** 总进度条与各片段进度并存 */
      function vbbFfmpegPhaseText(raw) {
        const t = String(raw || "").trim();
        if (!t) return "";
        return t
          .replace(/准备\s*FFmpeg\s*引擎/gi, "准备引擎")
          .replace(/载入本地编码器[^…]*/g, "载入编码器")
          .replace(/加载引擎/g, "载入引擎")
          .replace(/双通道调色板编码/g, "调色板编码")
          .replace(/分析调色板/g, "分析调色板")
          .replace(/写入\s*GIF\s*帧/g, "写入帧")
          .replace(/读取\s*GIF/g, "读取结果")
          .replace(/本地载入/g, "载入视频")
          .replace(/抽取片段/g, "截取片段")
          .replace(/导出\s*RGBA(?:\s*帧)?/gi, "导出帧")
          .replace(/准备编码/g, "准备编码")
          .replace(/编码中请稍候/g, "编码中")
          .trim();
      }

      /**
       * 把底层编码器杂讯收成用户可读阶段：
       * ①准备/预裁/删中间 → ②试档 → ③出帧/写GIF → ④加宽/压缩
       * 不改变任何编码策略，只改展示文案。
       */
      function vbbStageText(text) {
        const t0 = String(text || "").trim();
        if (!t0) return "";
        // 已带阶段前缀的，轻度规范化后直接用
        if (/^[①②③④]/.test(t0) && t0.length <= 36) {
          return t0.replace(/\s*·\s*/g, " · ").trim();
        }
        // 短状态原样返回；勿把「编码 GIF…」误当成终态「编码」
        if (/^(完成|失败|等待|合并|分析|整段转换|批量转换)$/.test(t0)) return t0;
        if (/^(完成|失败|等待|合并|分析|整段转换|批量转换)\b/.test(t0) && t0.length <= 24) return t0;

        let t = t0;
        let m;

        // —— ① 准备 / 预裁 / 删中间 ——
        if (/复用预裁|预裁切缓存/.test(t)) return "①预裁 · 复用短片";
        if (/预裁切失败/.test(t)) return "①预裁失败 · 改整片编码";
        if (/预裁切|已预裁切/.test(t)) {
          const sec = t.match(/(\d+(?:\.\d+)?)\s*s/i);
          return sec ? `①预裁 · ${sec[1]}s` : "①预裁中";
        }
        if (/先导出编辑片|导出编辑片/.test(t)) return "①导出编辑片…";
        if (/删中间|应用删中间|拼接保留段|准备拼接编辑/.test(t)) {
          const step = t.match(/(\d+)\s*\/\s*(\d+)/);
          return step ? `①删中间 · ${step[1]}/${step[2]}` : "①删中间";
        }
        if (
          /首次准备本地编码器|编码器资源|后台缓存编码器|本地已存|准备引擎|载入引擎|加载引擎|准备 FFmpeg|连接本机|载入本地编码器|载入编码器|载入视频/.test(
            t
          )
        ) {
          const mb = t.match(/(\d+(?:\.\d+)?\s*\/\s*\d+(?:\.\d+)?\s*MB)/i);
          return mb ? `①准备编码器 · ${mb[1]}` : "①准备编码器…";
        }
        if (/准备编码|并行编码|等待重跑|清理内存/.test(t)) {
          if (/清理内存/.test(t)) return "①清理内存…";
          if (/等待重跑/.test(t)) return "①等待重跑…";
          return "①准备中…";
        }

        // —— ② 试档（帧率 / 宽度 / 画质）——
        // 底层 stageLabel：15FPS·宽420·q3 / 尝试 15FPS·宽420
        if (
          (m = t.match(/(?:尝试\s*)?(\d+)\s*FPS\s*[·.]\s*宽\s*(\d+)(?:\s*[·.]\s*q\s*(\d+))?/i)) &&
          !/压缩|加宽|导出|写入|RGBA|gifski|硬闸/i.test(t)
        ) {
          const bits = [`②试档 · ${m[1]}帧/秒`, `宽${m[2]}`];
          if (m[3]) bits.push(`画质${m[3]}`);
          return bits.join(" · ");
        }
        if ((m = t.match(/^黑盒编码\s*·\s*(\d+)\s*FPS/i))) {
          const w = t.match(/宽\s*(\d+)/);
          const q = t.match(/画质\s*(\d+)/) || t.match(/\bq\s*(\d+)/i);
          const bits = [`②试档 · ${m[1]}帧/秒`];
          if (w) bits.push(`宽${w[1]}`);
          if (q) bits.push(`画质${q[1]}`);
          return bits.join(" · ");
        }
        if ((m = t.match(/^试\s*(\d+)\s*帧\/秒/i))) return `②试档 · ${m[1]}帧/秒`;
        if ((m = t.match(/(\d+)\s*FPS/i)) && /试|编码|黑盒/.test(t) && !/压缩|加宽|导出|写入|RGBA|gifski/i.test(t)) {
          const w = t.match(/宽\s*(\d+)/) || t.match(/(\d+)\s*px/i);
          const q = t.match(/画质\s*(\d+)/) || t.match(/gq\s*(\d+)/i) || t.match(/\bq\s*(\d+)/i);
          const bits = [`②试档 · ${m[1]}帧/秒`];
          if (w) bits.push(`宽${w[1]}`);
          if (q) bits.push(`画质${q[1]}`);
          return bits.join(" · ");
        }
        if (/完整阶梯/.test(t)) return "②试档";
        if (/^沿用帧率/.test(t) || /^沿用方案/.test(t)) return `②沿用方案`;
        if ((m = t.match(/^沿用后超限降宽\s*·\s*(\d+)/i))) return `②方案超限 · 降宽${m[1]}`;
        if (/抬质/.test(t)) return "②试档 · 抬画质";
        if (/降宽/.test(t)) {
          const w = t.match(/→\s*(\d+)/) || t.match(/宽\s*(\d+)/) || t.match(/(\d+)\s*px/);
          return w ? `②试档 · 降宽${w[1]}` : "②试档 · 降宽";
        }

        // —— ④ 加宽 / 压缩（先于③，避免「压缩」被误判）——
        if ((m = t.match(/^黑盒加宽\s*·\s*(\d+)/i)) || (m = t.match(/^加宽至\s*(\d+)/i)) || (m = t.match(/加宽.*?(\d+)\s*px/i))) {
          return `④加宽 · ${m[1]}px`;
        }
        if (/加宽/.test(t)) return "④加宽中";
        if ((m = t.match(/^黑盒压缩\s*·\s*(\d+)\s*FPS(?:\s*·\s*(.+))?$/i))) {
          return `④压缩 · ${m[1]}帧/秒`;
        }
        if ((m = t.match(/^压缩\s*(\d+)\s*FPS/i))) return `④压缩 · ${m[1]}帧/秒`;
        if (/压缩|轻压|O3|lossy/i.test(t) && !/导出|RGBA|写入/.test(t)) return "④压缩中";

        // —— ③ 出帧 / 写 GIF ——
        if (/收尾/.test(t) && /RGBA|出帧|导出/.test(t)) {
          const sec = t.match(/收尾\s*(\d+)\s*s/);
          return sec ? `③出帧收尾 · ${sec[1]}s` : "③出帧收尾";
        }
        if (/读取帧|读帧|复用\s*RGBA/.test(t)) {
          const sec = t.match(/已\s*(\d+)\s*s/);
          return sec ? `③读帧 · ${sec[1]}s` : "③读帧";
        }
        if (/导出\s*RGBA|导出帧|抽帧|截取片段|抽取片段/.test(t)) {
          const pct = t.match(/(\d+)\s*%/);
          const frac = t.match(/(\d+)\s*\/\s*(\d+)/);
          if (pct) return `③出帧 · ${pct[1]}%`;
          if (frac) return `③出帧 · ${frac[1]}/${frac[2]}`;
          const sec = t.match(/已\s*(\d+)\s*s/);
          if (sec) return `③出帧 · 已${sec[1]}s`;
          return "③出帧中";
        }
        if (/写入\s*GIF|编码\s*GIF|GIF\s*…|GIF\s*\.\.\.|gifski|调色板|写入帧|本机编码\s*GIF/i.test(t)) {
          const pct = t.match(/(\d+)\s*%/);
          const n = t.match(/(\d+)\s*帧/);
          if (pct) return `③写GIF · ${pct[1]}%`;
          if (n) return `③写GIF · ${n[1]}帧`;
          return "③写GIF中";
        }
        if (/读取\s*GIF|读取结果|封装/.test(t)) return "③收尾";

        if (/^(完成|失败|等待|合并|分析|压缩|降宽)$/.test(t)) return t;
        if (/样片|分析/.test(t)) return t.replace(/编码样片/, "样片").replace(/分析中\s*[·.]?\s*/, "分析 ");

        if ((m = t.match(/^(\d+)FPS\s*·\s*(.+)$/i))) {
          const head = vbbFfmpegPhaseText(m[2].split("·")[0]?.trim());
          const mapped = head ? vbbStageText(head) : "";
          if (mapped) return mapped;
          return head ? `②试档 · ${m[1]}帧/秒 · ${head}` : `②试档 · ${m[1]}帧/秒`;
        }

        const cleaned = t
          .replace(/超限→黑盒|仍超限[，,]?\s*改走黑盒/g, "超限")
          .replace(/清晰 GIF|锐度 GIF/g, (x) => x.replace(" GIF", ""))
          .replace(/时长黑盒|手动黑盒|批量黑盒|黑盒回退|黑盒完成|黑盒编码|改走黑盒|压黑盒|黑盒压缩|黑盒加宽|符合黑盒|黑盒/g, "")
          .replace(/\s*·\s*/g, " · ")
          .replace(/(^·|·$)/g, "")
          .trim();
        return cleaned || t0;
      }

      function formatVbbJobStage(text) {
        const raw = String(text || "").trim();
        if (!raw) return "①准备中…";
        return vbbTickerLine(raw) || vbbStageText(raw) || raw;
      }

      function bumpVbbEncodeProgress(ratio, main, stageText, opts = {}) {
        const stage = formatVbbJobStage(stageText);
        setVbbProgress(true, ratio, main, { sub: stage, busy: opts.busy !== false });
        return stage;
      }
  
      function vbbTickerLine(text) {
        const t = String(text || "").trim();
        if (!t) return "";
        // 已是阶段文案：保留
        if (/^[①②③④]/.test(t)) return vbbStageText(t) || t;
        if (/已用时|%\s*·|编码中|请稍候/.test(t)) {
          const elapsed = t.match(/已用时\s*(\d+)\s*s/i);
          const pct = t.match(/(\d+)\s*%/);
          const phaseRaw = t.split("·")[0]?.trim() || "";
          const phase = vbbStageText(vbbFfmpegPhaseText(phaseRaw) || phaseRaw);
          const stalled = /编码中|请稍候/.test(t);
          const parts = [];
          if (phase) parts.push(phase);
          else if (phaseRaw && !/^\d+%?$/.test(phaseRaw)) parts.push(vbbStageText(phaseRaw) || phaseRaw.slice(0, 16));
          if (pct) parts.push(`${pct[1]}%`);
          if (elapsed) parts.push(`${elapsed[1]}s`);
          if (stalled && (!pct || Number(pct[1]) < 99) && !/③|④/.test(phase || "")) parts.push("进行中");
          if (parts.length) return parts.join(" · ");
        }
        return vbbStageText(t) || t;
      }
  
      function formatVbbProgressLine(main, sub, pct) {
        const m = vbbStageText(String(main || "").trim());
        const rawSub = String(sub || "").trim();
        const s = rawSub ? (/已用时|%\s*·|编码中|请稍候/.test(rawSub) ? vbbTickerLine(rawSub) : vbbStageText(rawSub) || rawSub) : "";
        const bits = [];
        if (m) bits.push(m);
        if (s && s !== m && !m.includes(s)) bits.push(s);
        const line = bits.join(" · ");
        return line || (pct != null ? `${pct}%` : "");
      }
  
      /** 进度「沿用」只代表还在走 seed；编码器报完整阶梯后关掉 */
      function vbbTrackSeedReuse(fromCache) {
        let on = Boolean(fromCache);
        return {
          on() {
            return on;
          },
          see(text) {
            if (/完整阶梯/.test(String(text || ""))) on = false;
            return on;
          },
        };
      }

      /** 结果「沿用方案」：seed 在预算内交付才算，掉进完整阶梯不算 */
      function vbbEncodeUsedSeed(encoded) {
        return Boolean(encoded && encoded.seedDelivered);
      }

      function vbbClipProgressLine(i, total, { reuse = false } = {}) {
        const bits = [`${i + 1}/${total}`];
        if (reuse) bits.push("沿用");
        return bits.join(" · ");
      }
  
      function setVbbProgress(visible, ratio, text, opts = {}) {
        if (!vbbProgress) return;
        // 一键黑盒：进度只放在每个 GIF 卡片里，总进度条不显示
        if (vbbSuppressGlobalProgress) {
          if (!vbbProgress.hidden) {
            vbbProgress.hidden = true;
            if (vbbProgressFill) {
              vbbProgressFill.style.width = "0%";
              vbbProgressFill.classList.remove("is-active", "is-busy");
            }
            if (vbbProgressPct) vbbProgressPct.hidden = true;
            if (vbbProgressSub) {
              vbbProgressSub.hidden = true;
              vbbProgressSub.classList.remove("is-empty");
            }
          }
          return;
        }
        // 进度 UI 节流：中间态最多 ~90ms 刷一次，隐藏/0/100% 等重要更新不节流（省手机 CPU/防卡顿）
        const r = Number(ratio) || 0;
        const important = !visible || r <= 0 || r >= 1;
        const now = Date.now();
        if (!important && now - (setVbbProgress._last || 0) < 90) return;
        setVbbProgress._last = now;
        const pin = Boolean(visible && vbbProgress.hidden);
        runVbbLayoutUpdate(() => {
          vbbProgress.hidden = !visible;
          if (!visible) {
            if (vbbProgressFill) {
              vbbProgressFill.style.width = "0%";
              vbbProgressFill.classList.remove("is-active", "is-busy");
            }
            if (vbbProgressPct) vbbProgressPct.hidden = true;
            if (vbbProgressSub) {
              vbbProgressSub.hidden = true;
              vbbProgressSub.classList.remove("is-empty");
            }
            return;
          }
          const pct = Math.max(0, Math.min(100, Math.round((ratio || 0) * 100)));
          const busy = Boolean(opts.busy) || (pct > 0 && pct < 100);
          if (vbbProgressFill) {
            vbbProgressFill.style.width = `${Math.max(pct, busy && pct < 8 ? 8 : pct)}%`;
            vbbProgressFill.classList.toggle("is-active", busy);
            vbbProgressFill.classList.toggle("is-busy", Boolean(opts.busy));
          }
          if (vbbProgressPct) {
            vbbProgressPct.textContent = `${pct}%`;
            vbbProgressPct.hidden = false;
          }
          const line = formatVbbProgressLine(text, opts.sub, pct);
          if (vbbProgressText) vbbProgressText.textContent = line;
          if (vbbProgressSub) {
            vbbProgressSub.hidden = true;
            vbbProgressSub.classList.remove("is-empty");
          }
        }, { pin });
      }
  
      function hideVbbMergedBlock() {
        if (vbbMergedUrl) {
          try {
            URL.revokeObjectURL(vbbMergedUrl);
          } catch (_) {}
        }
        vbbMergedUrl = "";
        if (vbbMergedPreview) {
          vbbMergedPreview.hidden = true;
          vbbMergedPreview.removeAttribute("src");
        }
        if (vbbMergedDl) {
          vbbMergedDl.hidden = true;
          vbbMergedDl.removeAttribute("href");
        }
        if (vbbMergedBlock) vbbMergedBlock.hidden = true;
        if (vbbMergedMeta) vbbMergedMeta.textContent = "";
      }
  
      function showVbbMergedBlock(blob, info = {}) {
        hideVbbMergedBlock();
        vbbMergedUrl = URL.createObjectURL(blob);
        if (vbbMergedPreview) {
          vbbMergedPreview.src = vbbMergedUrl;
          vbbMergedPreview.hidden = false;
        }
        if (vbbMergedDl) {
          vbbMergedDl.href = vbbMergedUrl;
          vbbMergedDl.download = info.downloadName || "blackbox-merged.gif";
          vbbMergedDl.hidden = false;
        }
        if (vbbMergedBlock) vbbMergedBlock.hidden = false;
        if (vbbMergedMeta) {
          const bits = [formatKb(blob.size)];
          if (info.beforeSize && info.beforeSize > blob.size) {
            bits.push(`${formatKb(info.beforeSize)} → ${formatKb(blob.size)}`);
          }
          if (info.compressRounds > 0) bits.push(`已压 ${info.compressRounds} 轮`);
          bits.push(blob.size <= V2G_BLACKBOX_MAX_BYTES ? `≤${blackboxBudgetLabel()}` : `仍超 ${blackboxBudgetLabel()}`);
          vbbMergedMeta.textContent = bits.join(" · ");
        }
        if (vbbResultBlock) vbbResultBlock.hidden = false;
      }
  
      function setVbbClipJob(idx, patch = {}) {
        const c = vbbClips[idx];
        if (!c) return;
        if (patch.status != null) {
          c.jobStatus = patch.status;
          if (patch.status === "running" && !c.jobStartedAt) {
            c.jobStartedAt = Date.now();
          }
          if (patch.status === "done" || patch.status === "error") {
            if (c.jobStartedAt) {
              c.encodeMs = Math.max(0, Date.now() - c.jobStartedAt);
              c.jobEndedAt = Date.now();
              // 保留 jobStartedAt，诊断才能还原墙钟；勿清零
            } else if (!c.jobEndedAt) {
              c.jobEndedAt = Date.now();
            }
          }
          if (patch.status === "pending") {
            c.jobStartedAt = 0;
            c.jobEndedAt = 0;
            c.encodeMs = 0;
          }
          if (patch.status === "running" && patch.stallHint) {
            c.stallHintCount = (Number(c.stallHintCount) || 0) + 1;
            c.lastStallStage = String(patch.text || c.jobText || "").slice(0, 80);
          }
        }
        if (patch.progress != null) c.jobProgress = Math.max(0, Math.min(1, Number(patch.progress) || 0));
        if (patch.text != null) {
          c.jobText = vbbStageText(String(patch.text || "")) || String(patch.text || "");
        }
        const row = vbbList?.querySelector(`[data-vbb-clip="${idx}"]`);
        if (row && !(vbbBusy && isVbbUserScrolling() && patch.status !== "done" && patch.status !== "error")) {
          syncClipProgressDom(row.querySelector(".vsplit-clip-progress"), c);
        }
        if (c.jobStatus === "pending" || c.jobStatus === "running") startVbbWaitClock();
      }

      function clearVbbClipJobs() {
        stopVbbWaitClock();
        vbbClips.forEach((c) => {
          c.jobStatus = "";
          c.jobProgress = 0;
          c.jobText = "";
          c.jobStartedAt = 0;
          c.jobEndedAt = 0;
          c.jobQueuedAt = 0;
          c.encodeMs = 0;
          c.stallHintCount = 0;
          c.lastStallStage = "";
          c.seedAttempted = false;
          c.seedDelivered = false;
          c.encodePath = "";
          c.schemeKey = "";
          c.fallbackNote = "";
        });
      }

      let vbbWaitClockTimer = 0;
      function stopVbbWaitClock() {
        if (vbbWaitClockTimer) {
          clearInterval(vbbWaitClockTimer);
          vbbWaitClockTimer = 0;
        }
      }
      function startVbbWaitClock() {
        if (vbbWaitClockTimer) return;
        vbbWaitClockTimer = setInterval(() => {
          if (typeof isVbbUserScrolling === "function" && isVbbUserScrolling()) return;
          let live = false;
          vbbClips.forEach((c, i) => {
            if (c.jobStatus !== "pending" && c.jobStatus !== "running") return;
            live = true;
            const progressText =
              typeof formatClipProgressText === "function"
                ? formatClipProgressText(c)
                : formatPendingWaitText(c);
            if (!progressText) return;
            const row = vbbList?.querySelector(`[data-vbb-clip="${i}"]`);
            if (!row) return;
            const textEl = row.querySelector(".vsplit-clip-progress-text");
            if (textEl) textEl.textContent = progressText;
            const meta = row.querySelector(".vbb-clip-meta");
            if (meta && !c.gifBlob) {
              if (c.jobStatus === "pending") {
                meta.textContent = formatPendingWaitText(c) || progressText;
              } else {
                const stage = String(c.jobText || "").trim();
                meta.textContent = stage && stage !== "等待中…" ? stage : progressText;
              }
            }
          });
          if (!live) stopVbbWaitClock();
        }, 250);
      }
      function vbbPendingJobFields() {
        return {
          jobStatus: "pending",
          jobProgress: 0,
          jobText: "等待中…",
          jobQueuedAt: Date.now(),
          jobStartedAt: 0,
          encodeMs: 0,
        };
      }
  
      function resetVbbAbort() {
        abortVbb = false;
        abortV2g = false;
      }

      /**
       * 每条 GIF 后释放试算堆。
       * 桌面默认只清 RGBA、保留 FFmpeg Worker（换文件靠 ensureFfmpegInputWritten 按键改写）；
       * 手机 / OOM / 显式 recycle 才 terminate + 清输入索引 + 短歇预热——避免「单条快、批量每条冷启动」。
       */
      async function releaseVbbEncodeHeapAfterClip({
        serial = true,
        lease = null,
        restMs = null,
        prewarm = null,
        label = "",
        recycleFfmpeg = null,
        clearInput = null,
      } = {}) {
        try {
          clearVbbRgbaTrialCache?.();
        } catch (_) {}
        const mobile = typeof isLikelyMobileBrowser === "function" && isLikelyMobileBrowser();
        const doRecycle =
          recycleFfmpeg != null
            ? Boolean(recycleFfmpeg)
            : Boolean(serial && !lease && mobile);
        const doClearInput = clearInput != null ? Boolean(clearInput) : doRecycle;
        if (doClearInput) {
          try {
            if (typeof clearFfmpegInputCache === "function") {
              clearFfmpegInputCache(lease || undefined);
            }
          } catch (_) {}
        }
        if (doRecycle && serial && !lease) {
          try {
            terminateFfmpegInstance({ revokeAssets: false });
          } catch (_) {}
        }
        const wait =
          restMs != null
            ? Math.max(0, Number(restMs) || 0)
            : doRecycle
              ? mobile
                ? 280
                : 120
              : 16;
        if (label) {
          try {
            vbbLog(
              `[vbb] release heap · ${label} · recycle=${doRecycle ? 1 : 0} · wait=${wait}ms`
            );
          } catch (_) {}
        }
        if (wait > 0) {
          await new Promise((r) => setTimeout(r, wait));
          // rAF / scheduler.yield 在后台页可能永不回调，不能让整批停在这里
          if (typeof yieldToUi === "function") await vbbAwaitWithCap(yieldToUi(), 2000);
        }
        const doPrewarm =
          prewarm != null ? Boolean(prewarm) : Boolean(doRecycle && serial && !lease && !abortVbb);
        let prewarmHow = "skip";
        if (doPrewarm && serial && !lease && !abortVbb) {
          // ffmpeg.load 在 terminate 后可能永远不回；超时必须放弃 Worker 再进下一条
          prewarmHow = await vbbAwaitWithCap(prewarmFfmpegEngine(), 50000);
          if (prewarmHow === "timeout" || prewarmHow === "err") {
            // 失败的 load 若还占着单例，下一条 getFfmpegInstance 会接着挂
            try {
              window.DevToolsExtraMedia?.abandonFfmpegWarmLoad?.();
            } catch (_) {}
            try {
              terminateFfmpegInstance({ revokeAssets: false });
            } catch (_) {}
            if (prewarmHow === "timeout") {
              vbbLog("[vbb] prewarm timeout · 放弃本次重建，继续下一条");
            }
          }
        }
        if (label || prewarmHow === "timeout" || prewarmHow === "err") {
          try {
            vbbLog(`[vbb] release heap done · prewarm=${prewarmHow}`);
          } catch (_) {}
        }
      }

      /** 等待 promise，到点就继续。挂死的 ffmpeg.load / rAF 不能拖住整批。 */
      function vbbAwaitWithCap(promise, ms) {
        return new Promise((resolve) => {
          let done = false;
          const finish = (how) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve(how);
          };
          const timer = setTimeout(() => finish("timeout"), Math.max(1, Number(ms) || 1));
          Promise.resolve(promise).then(
            () => finish("ok"),
            (err) => finish(/超时/.test(String(err?.message || err)) ? "timeout" : "err")
          );
        });
      }

      /** 开始可取消长任务；返回 epoch，结束时交给 finishVbbJob */
      function beginVbbJob() {
        abortVbb = false;
        abortV2g = false;
        vbbCancelToastShown = false;
        vbbBusy = true;
        vbbJobActiveEpoch = ++vbbJobEpoch;
        return vbbJobActiveEpoch;
      }

      /** 仅当仍是当前任务时解锁；被 forceAbort 作废后为 no-op */
      function finishVbbJob(epoch) {
        if (epoch !== vbbJobActiveEpoch) return false;
        vbbJobActiveEpoch = 0;
        vbbBusy = false;
        vbbSuppressGlobalProgress = false;
        resetVbbAbort();
        if (vbbAbort) {
          vbbAbort.hidden = true;
          vbbAbort.disabled = false;
          vbbAbort.textContent = "取消";
        }
        try {
          setVbbButtons();
        } catch (_) {}
        return true;
      }

      function toastVbbCancelled(msg = "已取消") {
        if (vbbCancelToastShown) return;
        vbbCancelToastShown = true;
        toast(msg);
      }

      function vbbFileDraftKey(file) {
        if (!file) return "";
        return `${file.name || ""}|${Number(file.size) || 0}|${Number(file.lastModified) || 0}`;
      }

      /** 手机重选常丢 lastModified：用 文件名+大小 作软键 */
      function vbbFileDraftSoftKey(fileOrDraft) {
        if (!fileOrDraft) return "";
        const name = fileOrDraft.name || fileOrDraft.file?.name || "";
        const size = Number(fileOrDraft.size ?? fileOrDraft.file?.size) || 0;
        return `${name}|${size}`;
      }

      /** 时长容差：Android 重读 metadata 常差 0.3–1s，过严会导致套不上草稿 */
      function vbbDraftDurationClose(a, b) {
        const x = Number(a) || 0;
        const y = Number(b) || 0;
        if (!(x > 0) || !(y > 0)) return true;
        const tol = Math.max(1.25, Math.min(3, Math.max(x, y) * 0.03));
        return Math.abs(x - y) <= tol;
      }

      /**
       * 文件内容指纹（前 256KB）：重选后 size/mtime 漂移仍能认回同片。
       * @param {Blob|File} file
       */
      async function vbbFileContentSig(file) {
        if (!file || typeof file.slice !== "function") return "";
        const total = Number(file.size) || 0;
        const n = Math.min(262144, total);
        if (!(n > 0)) return "";
        try {
          const buf = await file.slice(0, n).arrayBuffer();
          if (globalThis.crypto?.subtle?.digest) {
            const dig = await crypto.subtle.digest("SHA-256", buf);
            const u8 = new Uint8Array(dig);
            let hex = "";
            for (let i = 0; i < 8; i++) hex += u8[i].toString(16).padStart(2, "0");
            return `s256:${n}:${total}:${hex}`;
          }
          const u8 = new Uint8Array(buf);
          let h = 5381;
          for (let i = 0; i < u8.length; i++) h = (h * 33) ^ u8[i];
          return `djb:${n}:${total}:${(h >>> 0).toString(16)}`;
        } catch (_) {
          return "";
        }
      }

      async function ensureVbbItemContentSig(item) {
        if (!item?.file) return "";
        if (item.contentSig) return String(item.contentSig);
        const sig = await vbbFileContentSig(item.file);
        if (sig) item.contentSig = sig;
        return sig || "";
      }

      /**
       * 匹配草稿：精确 key → 内容指纹 → 名+大小 → 名+时长 → 唯一文件名。
       * used 避免同名同大小多文件抢同一份草稿。
       */
      function findVbbEditDraftForItem(item, drafts, used) {
        if (!item?.file || !Array.isArray(drafts) || !drafts.length) return null;
        const mark = (i) => {
          used.add(i);
          return drafts[i];
        };
        const exact = vbbFileDraftKey(item.file);
        for (let i = 0; i < drafts.length; i++) {
          if (used.has(i)) continue;
          if (String(drafts[i]?.key || "") === exact) return mark(i);
        }
        const sig = String(item.contentSig || "").trim();
        if (sig) {
          for (let i = 0; i < drafts.length; i++) {
            if (used.has(i)) continue;
            if (String(drafts[i]?.contentSig || "") === sig) return mark(i);
          }
        }
        const soft = vbbFileDraftSoftKey(item.file);
        const softIdx = [];
        for (let i = 0; i < drafts.length; i++) {
          if (used.has(i)) continue;
          if (vbbFileDraftSoftKey(drafts[i]) === soft) softIdx.push(i);
        }
        if (softIdx.length === 1) return mark(softIdx[0]);
        if (softIdx.length > 1) {
          const dur = Number(item.duration) || 0;
          const w = Number(item.srcW) || 0;
          const h = Number(item.srcH) || 0;
          const ranked = softIdx.filter((i) => {
            const d = drafts[i];
            const dd = Number(d?.duration) || 0;
            const dw = Number(d?.srcW) || 0;
            const dh = Number(d?.srcH) || 0;
            if (!vbbDraftDurationClose(dur, dd)) return false;
            if (w > 0 && dw > 0 && w !== dw) return false;
            if (h > 0 && dh > 0 && h !== dh) return false;
            return true;
          });
          return mark((ranked.length ? ranked : softIdx)[0]);
        }
        // 名 + 时长（size 漂移）
        const name = String(item.file.name || "");
        if (!name) return null;
        const dur = Number(item.duration) || 0;
        const byNameDur = [];
        for (let i = 0; i < drafts.length; i++) {
          if (used.has(i)) continue;
          if (String(drafts[i]?.name || "") !== name) continue;
          const dd = Number(drafts[i]?.duration) || 0;
          if (!vbbDraftDurationClose(dur, dd)) continue;
          byNameDur.push(i);
        }
        if (byNameDur.length === 1) return mark(byNameDur[0]);
        // 末档：草稿里该文件名唯一（手机相册重导出常改 size/时长）
        const byNameOnly = [];
        for (let i = 0; i < drafts.length; i++) {
          if (used.has(i)) continue;
          if (String(drafts[i]?.name || "") === name) byNameOnly.push(i);
        }
        if (byNameOnly.length === 1) return mark(byNameOnly[0]);
        return null;
      }

      function serializeVbbEditDraft(edit) {
        if (!edit) return null;
        const srcFps = Number(edit.srcFps) || 0;
        return {
          trimStart: Number(edit.trimStart) || 0,
          trimEnd: Number(edit.trimEnd) || 0,
          cutouts: Array.isArray(edit.cutouts)
            ? edit.cutouts.map((c) => ({
                start: Number(c.start) || 0,
                end: Number(c.end) || 0,
              }))
            : [],
          cropOn: Boolean(edit.cropOn),
          crop: edit.crop
            ? {
                x: Number(edit.crop.x) || 0,
                y: Number(edit.crop.y) || 0,
                w: Number(edit.crop.w) || 0,
                h: Number(edit.crop.h) || 0,
              }
            : null,
          ...(srcFps >= 5 && srcFps <= 240 ? { srcFps } : {}),
        };
      }

      /** 当前会话里正在打开的源文件（用于合并草稿时只替换这些键） */
      function vbbEditDraftSessionFiles() {
        /** @type {File[]} */
        const files = [];
        if (isVbbBatchMode() && vbbBatchFiles.length) {
          vbbBatchFiles.forEach((it) => {
            if (it?.file) files.push(it.file);
          });
        } else if (vbbSourceFile) {
          files.push(vbbSourceFile);
        }
        return files;
      }

      /** 编辑+打点签名：出片成功后同签名不再写草稿 */
      function vbbDraftConsumeSig(edit, marks, draftStart) {
        try {
          return JSON.stringify([
            serializeVbbEditDraft(edit) || null,
            Array.isArray(marks)
              ? marks.map((m) => [Number(m?.start) || 0, Number(m?.end) || 0])
              : [],
            draftStart != null && Number.isFinite(Number(draftStart)) ? Number(draftStart) : null,
          ]);
        } catch (_) {
          return "";
        }
      }

      function markVbbFileDraftConsumed(file, edit, marks, draftStart) {
        if (!file || !vbbDraftConsumed) return;
        const sig = vbbDraftConsumeSig(edit, marks, draftStart);
        if (sig) vbbDraftConsumed.set(file, sig);
      }

      function isVbbItemDraftConsumed(item) {
        if (!item?.file || !vbbDraftConsumed) return false;
        const prev = vbbDraftConsumed.get(item.file);
        if (!prev) return false;
        return prev === vbbDraftConsumeSig(item.edit, item.marks, item.draftStart);
      }

      /**
       * 该源视频是否已全部出 GIF 成功（看当前结果列表）。
       * 真正「别再写草稿」以消费签名为准，避免清结果后 pagehide 复活。
       */
      function isVbbFileEncodeFullyDone(file) {
        if (!file || !Array.isArray(vbbClips) || !vbbClips.length) return false;
        if (!isVbbBatchMode()) {
          return vbbSourceFile === file && vbbClips.every((c) => Boolean(c?.gifBlob));
        }
        const key = vbbFileDraftKey(file);
        const name = String(file.name || "");
        const related = vbbClips.filter((c) => {
          if (key && c?.sourceKey && String(c.sourceKey) === key) return true;
          if (!c?.sourceKey && String(c?.sourceFile || "") === name) return true;
          return false;
        });
        if (!related.length) return false;
        return related.every((c) => Boolean(c?.gifBlob));
      }

      /** 恢复时记下的旧 key，供 prune / 替换时删掉 size 漂移后的原条目 */
      function vbbCollectDraftOriginSets() {
        const exact = new Set();
        const soft = new Set();
        const add = (o) => {
          if (!o) return;
          const k = String(o.exact || "").trim();
          const s = String(o.soft || "").trim();
          if (k) exact.add(k);
          if (s) soft.add(s);
        };
        if (isVbbBatchMode() && vbbBatchFiles.length) {
          vbbBatchFiles.forEach((it) => add(it?.draftOrigins));
        } else {
          add(vbbSourceDraftOrigins);
        }
        return { exact, soft };
      }

      /** 出片成功后按 File 列表剔除草稿（拼接源片等） */
      function pruneVbbEditDraftsForFiles(files) {
        try {
          const list = (files || []).filter(Boolean);
          if (!list.length) return 0;
          const prev = readVbbEditDraftPayload()?.items || [];
          if (!prev.length) return 0;
          const exact = new Set(list.map((f) => vbbFileDraftKey(f)).filter(Boolean));
          const soft = new Set(list.map((f) => vbbFileDraftSoftKey(f)).filter(Boolean));
          list.forEach((f) => {
            try {
              if (vbbDraftConsumed) vbbDraftConsumed.delete(f);
            } catch (_) {}
          });
          const next = prev.filter((d) => {
            const key = String(d?.key || "");
            const s = vbbFileDraftSoftKey(d);
            if (key && exact.has(key)) return false;
            if (s && soft.has(s)) return false;
            return true;
          });
          if (!next.length) {
            localStorage.removeItem(VBB_EDIT_DRAFT_LS_KEY);
            return 0;
          }
          localStorage.setItem(
            VBB_EDIT_DRAFT_LS_KEY,
            JSON.stringify({ v: 1, at: Date.now(), items: next })
          );
          return next.length;
        } catch (err) {
          vbbLog(`[vbb] 剔除源片草稿失败：${err?.message || err}`);
          return 0;
        }
      }

      /** 有裁剪/打点才值得进草稿；全片未改的不要写回，否则「清除草稿」会被 pagehide 立刻复活 */
      function vbbDraftPayloadWorthSaving(edit, duration, srcW, srcH, marks, draftStart) {
        if (vbbEditIsDirty(edit, duration, srcW, srcH)) return true;
        if (Array.isArray(marks) && marks.length > 0) return true;
        if (draftStart != null && Number.isFinite(Number(draftStart))) return true;
        return false;
      }

      /** 只收集「还没生成成功」且确有编辑内容的草稿；已成功 / 已清空的自动排除 */
      /**
       * 收集可写入草稿 / 备份的编辑项。
       * @param {{ forBackup?: boolean }} [opts]
       * - forBackup:true：忽略「已出片消费 / 已全部成功」门闩，仍导出当前删段/裁剪
       *   （否则出片后「备份编辑」items 恒空，导入像没反应；用户备份 items:[]）
       */
      function collectVbbEditDraftItems(opts = {}) {
        const forBackup = Boolean(opts.forBackup);
        /** @type {any[]} */
        const items = [];
        if (isVbbBatchMode() && vbbBatchFiles.length) {
          persistActiveVbbMarks();
          vbbBatchFiles.forEach((item) => {
            if (!item?.file) return;
            if (!forBackup && isVbbItemDraftConsumed(item)) return;
            if (!forBackup && isVbbFileEncodeFullyDone(item.file)) return;
            const marks = Array.isArray(item.marks)
              ? item.marks.map((m) => ({ start: Number(m.start) || 0, end: Number(m.end) || 0 }))
              : [];
            const draftStart =
              item.draftStart != null && Number.isFinite(Number(item.draftStart))
                ? Number(item.draftStart)
                : null;
            if (
              !vbbDraftPayloadWorthSaving(
                item.edit,
                item.duration,
                item.srcW,
                item.srcH,
                marks,
                draftStart
              )
            ) {
              return;
            }
            items.push({
              key: vbbFileDraftKey(item.file),
              name: item.file.name || "",
              size: Number(item.file.size) || 0,
              lastModified: Number(item.file.lastModified) || 0,
              duration: Number(item.duration) || 0,
              srcW: Number(item.srcW) || 0,
              srcH: Number(item.srcH) || 0,
              contentSig: String(item.contentSig || "").trim() || undefined,
              edit: serializeVbbEditDraft(item.edit),
              marks,
              draftStart,
            });
          });
        } else if (vbbSourceFile) {
          const edit = vbbSingleEdit || getActiveVbbEditItem()?.edit || null;
          const marks = Array.isArray(vbbMarks)
            ? vbbMarks.map((m) => ({ start: Number(m.start) || 0, end: Number(m.end) || 0 }))
            : [];
          const draftStart =
            vbbDraftStart != null && Number.isFinite(Number(vbbDraftStart)) ? Number(vbbDraftStart) : null;
          if (
            !forBackup &&
            isVbbItemDraftConsumed({
              file: vbbSourceFile,
              edit,
              marks,
              draftStart,
            })
          ) {
            return items;
          }
          if (!forBackup && isVbbFileEncodeFullyDone(vbbSourceFile)) return items;
          const duration = Number(vbbVideo?.duration) || 0;
          const srcW = Number(vbbVideo?.videoWidth) || 0;
          const srcH = Number(vbbVideo?.videoHeight) || 0;
          if (!vbbDraftPayloadWorthSaving(edit, duration, srcW, srcH, marks, draftStart)) return items;
          items.push({
            key: vbbFileDraftKey(vbbSourceFile),
            name: vbbSourceFile.name || "",
            size: Number(vbbSourceFile.size) || 0,
            lastModified: Number(vbbSourceFile.lastModified) || 0,
            duration,
            srcW,
            srcH,
            contentSig: String(vbbSourceContentSig || "").trim() || undefined,
            edit: serializeVbbEditDraft(edit),
            marks,
            draftStart,
          });
        }
        return items;
      }

      /**
       * 同步写入 localStorage（取消/切后台/刷新前保住未完成裁剪；不含视频文件）。
       * @param {{ pruneSession?: boolean }} [opts]
       * - 默认：只替换 fresh 里同 key 的旧条目；会话有文件但 fresh 空时**不删**草稿
       *   （防：同一次选文件双投递 → clearVbb 把待恢复草稿擦掉）
       * - pruneSession:true：剔除整个会话文件对应草稿（重置编辑 / 出片成功 / 完成且无改动）
       */
      function saveVbbEditDraftsSync(opts = {}) {
        try {
          const pruneSession = Boolean(opts.pruneSession);
          const fresh = collectVbbEditDraftItems();
          const sessionFiles = vbbEditDraftSessionFiles();
          const prev = readVbbEditDraftPayload()?.items || [];
          if (!sessionFiles.length && !fresh.length) {
            // 无会话且无新草稿（刷新后 clearVbb / 空 pagehide）：不动已有 LS
            return prev.length;
          }
          const sessionExact = new Set(sessionFiles.map((f) => vbbFileDraftKey(f)).filter(Boolean));
          const sessionSoft = new Set(sessionFiles.map((f) => vbbFileDraftSoftKey(f)).filter(Boolean));
          const freshExact = new Set(fresh.map((d) => String(d?.key || "")).filter(Boolean));
          const freshSoft = new Set(fresh.map((d) => vbbFileDraftSoftKey(d)).filter(Boolean));
          // 恢复时记下的旧 key：重选后 size/mtime 变了也能替换/剔除
          const origins = vbbCollectDraftOriginSets();
          origins.exact.forEach((k) => freshExact.add(k));
          origins.soft.forEach((s) => freshSoft.add(s));
          if (pruneSession) {
            origins.exact.forEach((k) => sessionExact.add(k));
            origins.soft.forEach((s) => sessionSoft.add(s));
          }
          const kept = prev.filter((d) => {
            const key = String(d?.key || "");
            const soft = vbbFileDraftSoftKey(d);
            // fresh 有同片 → 用新条目替换
            if (key && freshExact.has(key)) return false;
            if (soft && freshSoft.has(soft)) return false;
            // 仅显式 prune 时才清「会话里有、但本轮不写草稿」的片
            if (pruneSession) {
              if (key && sessionExact.has(key)) return false;
              if (soft && sessionSoft.has(soft)) return false;
            }
            return true;
          });
          const items = kept.concat(fresh);
          if (!items.length) {
            localStorage.removeItem(VBB_EDIT_DRAFT_LS_KEY);
            return 0;
          }
          const payload = { v: 1, at: Date.now(), items };
          localStorage.setItem(VBB_EDIT_DRAFT_LS_KEY, JSON.stringify(payload));
          return items.length;
        } catch (err) {
          vbbLog(`[vbb] 保存编辑草稿失败：${err?.message || err}`);
          return 0;
        }
      }

      function readVbbEditDraftPayload() {
        try {
          const raw = localStorage.getItem(VBB_EDIT_DRAFT_LS_KEY);
          if (!raw) return null;
          const data = JSON.parse(raw);
          if (!data || !Array.isArray(data.items)) return null;
          return data;
        } catch (_) {
          return null;
        }
      }

      function applyVbbEditDraftToItem(item, draft) {
        if (!item || !draft) return false;
        let changed = false;
        if (draft.edit) {
          const fps = Number(draft.edit.srcFps) || Number(item.srcFps) || 0;
          item.edit = {
            trimStart: Number(draft.edit.trimStart) || 0,
            trimEnd: Number(draft.edit.trimEnd) || item.duration,
            cutouts: Array.isArray(draft.edit.cutouts)
              ? draft.edit.cutouts.map((c) => ({
                  start: Number(c.start) || 0,
                  end: Number(c.end) || 0,
                }))
              : [],
            cropOn: Boolean(draft.edit.cropOn),
            crop: draft.edit.crop
              ? { ...draft.edit.crop }
              : { x: 0, y: 0, w: item.srcW, h: item.srcH },
            ...(fps >= 5 && fps <= 240 ? { srcFps: fps } : {}),
          };
          if (fps >= 5 && fps <= 240) item.srcFps = fps;
          clampVbbEdit(item.edit, item.duration, item.srcW, item.srcH);
          changed = true;
        }
        if (Array.isArray(draft.marks) && draft.marks.length) {
          item.marks = draft.marks.map((m) => ({
            start: Number(m.start) || 0,
            end: Number(m.end) || 0,
          }));
          changed = true;
        }
        if (draft.draftStart != null && Number.isFinite(Number(draft.draftStart))) {
          item.draftStart = Number(draft.draftStart);
          changed = true;
        }
        return changed;
      }

      /** 重选文件时恢复裁剪/打点（指纹 / 名+大小 / 名+时长 / 唯一文件名） */
      function restoreVbbEditDrafts(probed) {
        const data = readVbbEditDraftPayload();
        if (!data?.items?.length || !probed?.length) return 0;
        const used = new Set();
        let n = 0;
        probed.forEach((item) => {
          const d = findVbbEditDraftForItem(item, data.items, used);
          if (d && applyVbbEditDraftToItem(item, d)) {
            if (d.contentSig && !item.contentSig) item.contentSig = String(d.contentSig);
            item.draftOrigins = {
              exact: String(d.key || "").trim() || undefined,
              soft: vbbFileDraftSoftKey(d) || undefined,
            };
            n += 1;
          }
        });
        return n;
      }

      /** 组装「编辑草稿 + 撞档库」备份；任一有内容即可导出 */
      async function buildVbbBackupPayload() {
        saveVbbEditDraftsSync();
        if (typeof vbbEnsureSchemeReady === "function") await vbbEnsureSchemeReady();
        // 出片后 LS 可能已 prune；仍用 forBackup 收当前内存里的删段/裁剪
        const fresh = collectVbbEditDraftItems({ forBackup: true });
        const stored = readVbbEditDraftPayload()?.items || [];
        const byKey = new Map();
        for (const d of stored) {
          const k = String(d?.key || "").trim() || vbbFileDraftSoftKey(d) || "";
          if (k) byKey.set(k, d);
          else byKey.set(`anon:${byKey.size}`, d);
        }
        for (const d of fresh) {
          const k = String(d?.key || "").trim() || vbbFileDraftSoftKey(d) || "";
          if (k) byKey.set(k, d);
          else byKey.set(`fresh:${byKey.size}`, d);
        }
        const items = [...byKey.values()];
        const schemes = exportVbbFeatureSchemesMap();
        return {
          v: 2,
          at: Date.now(),
          items,
          schemes,
        };
      }

      /** 仅撞档库（IndexedDB）导出外壳 */
      function buildVbbSchemeDbPayload() {
        const schemes = exportVbbFeatureSchemesMap();
        return {
          v: 2,
          kind: "vbb-scheme-db",
          at: Date.now(),
          schemes,
        };
      }

      async function downloadVbbEditDraftsJson() {
        const payload = await buildVbbBackupPayload();
        const itemN = Array.isArray(payload.items) ? payload.items.length : 0;
        const schemeN = payload.schemes ? Object.keys(payload.schemes).length : 0;
        if (!itemN && !schemeN) {
          toast("当前没有可备份的内容（无未完成编辑、也无撞档记录）");
          return false;
        }
        const blob = new Blob([JSON.stringify(payload, null, 2)], {
          type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `vbb-backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => {
          try {
            URL.revokeObjectURL(url);
          } catch (_) {}
        }, 2000);
        const parts = [];
        if (itemN) parts.push(`编辑 ${itemN}`);
        if (schemeN) parts.push(`撞档 ${schemeN}`);
        toast(`已下载备份（${parts.join(" · ")}）· 对方点「导入备份」可合并撞档`);
        return true;
      }

      async function downloadVbbSchemeDbJson() {
        if (typeof vbbEnsureSchemeReady === "function") await vbbEnsureSchemeReady();
        const payload = buildVbbSchemeDbPayload();
        const schemeN = payload.schemes ? Object.keys(payload.schemes).length : 0;
        if (!schemeN) {
          toast("撞档库为空，先成功出几条 GIF 再导出");
          return false;
        }
        const blob = new Blob([JSON.stringify(payload, null, 2)], {
          type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `vbb-scheme-db-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => {
          try {
            URL.revokeObjectURL(url);
          } catch (_) {}
        }, 2000);
        toast(`已导出撞档库 ${schemeN} 条（浏览器数据库）· 对方用「导入撞档库」合并`);
        return true;
      }

      /** 诊断用：只留 File 元数据，不含内容 */
      function summarizeVbbDiagFile(file) {
        if (!file) return null;
        return {
          name: String(file.name || ""),
          size: Number(file.size) || 0,
          type: String(file.type || ""),
          lastModified: Number(file.lastModified) || 0,
        };
      }

      function summarizeVbbDiagEdit(edit) {
        if (!edit || typeof edit !== "object") return null;
        const cutouts = Array.isArray(edit.cutouts)
          ? edit.cutouts.map((c) => ({
              start: Number(c?.start) || 0,
              end: Number(c?.end) || 0,
            }))
          : [];
        return {
          trimStart: Number(edit.trimStart) || 0,
          trimEnd: Number(edit.trimEnd) || 0,
          cutouts,
          cropOn: Boolean(edit.cropOn),
          crop: edit.crop
            ? {
                x: Number(edit.crop.x) || 0,
                y: Number(edit.crop.y) || 0,
                w: Number(edit.crop.w) || 0,
                h: Number(edit.crop.h) || 0,
              }
            : null,
          srcFps: Number(edit.srcFps) || 0,
        };
      }

      function summarizeVbbDiagTimeline(tl) {
        if (!tl || typeof tl !== "object") return null;
        const ctsLen = Array.isArray(tl.ctsSec)
          ? tl.ctsSec.length
          : tl.ctsSec?.length
            ? Number(tl.ctsSec.length) || 0
            : 0;
        const mediaCtsLen = Array.isArray(tl.mediaCtsSec)
          ? tl.mediaCtsSec.length
          : tl.mediaCtsSec?.length
            ? Number(tl.mediaCtsSec.length) || 0
            : 0;
        const frames =
          ctsLen ||
          (Array.isArray(tl.frames) ? tl.frames.length : Number(tl.frameCount) || 0);
        let canFf = null;
        try {
          canFf = Boolean(window.DevToolsMp4Timeline?.canFfmpegFirst?.(tl));
        } catch (_) {
          canFf = null;
        }
        return {
          frameCount: frames,
          ctsLen,
          mediaCtsLen,
          durationSec: Number(tl.durationSec) || Number(tl.duration) || 0,
          timescale: Number(tl.timescale) || 0,
          calibrated: Boolean(tl.calibrated),
          calibrateMethod: String(tl.calibrateMethod || ""),
          chromeOffsetSec: Number(tl.chromeOffsetSec) || 0,
          canFfmpegFirst: canFf,
        };
      }

      function summarizeVbbDiagItem(item, idx) {
        if (!item) return null;
        const marks = Array.isArray(item.marks)
          ? item.marks.map((m) => ({
              start: Number(m?.start) || 0,
              end: Number(m?.end) || 0,
            }))
          : [];
        const edit = item.edit || null;
        const dirty = edit
          ? Boolean(vbbEditIsDirty(edit, item.duration, item.srcW, item.srcH))
          : false;
        return {
          idx,
          file: summarizeVbbDiagFile(item.file),
          duration: Number(item.duration) || 0,
          srcW: Number(item.srcW) || 0,
          srcH: Number(item.srcH) || 0,
          srcFps: Number(item.srcFps) || 0,
          contentSig: String(item.contentSig || "").slice(0, 80),
          draftKey: vbbFileDraftKey(item.file) || "",
          softKey: typeof vbbFileDraftSoftKey === "function" ? vbbFileDraftSoftKey(item.file) || "" : "",
          edit: summarizeVbbDiagEdit(edit),
          editDirty: dirty,
          marks,
          draftStart: item.draftStart == null ? null : Number(item.draftStart),
          timeline: summarizeVbbDiagTimeline(item.timeline),
        };
      }

      function summarizeVbbDiagClip(c, idx) {
        if (!c) return null;
        const gifBytes = c.gifBlob ? Number(c.gifBlob.size) || 0 : Number(c.gifBytes) || 0;
        const budget =
          typeof V2G_BLACKBOX_MAX_BYTES === "number" && V2G_BLACKBOX_MAX_BYTES > 0
            ? V2G_BLACKBOX_MAX_BYTES
            : 10 * 1024 * 1024;
        return {
          idx,
          start: Number(c.start) || 0,
          span: Number(c.span) || 0,
          sourceName: String(c.sourceName || ""),
          sourceFile: String(c.sourceFile || ""),
          sourceKey: String(c.sourceKey || ""),
          srcW: Number(c.srcW) || 0,
          srcH: Number(c.srcH) || 0,
          jobStatus: String(c.jobStatus || ""),
          jobProgress: Number(c.jobProgress) || 0,
          jobText: String(c.jobText || ""),
          jobQueuedAt: Number(c.jobQueuedAt) || 0,
          jobStartedAt: Number(c.jobStartedAt) || 0,
          jobEndedAt: Number(c.jobEndedAt) || 0,
          encodeMs: Number(c.encodeMs) || 0,
          stallHintCount: Number(c.stallHintCount) || 0,
          lastStallStage: String(c.lastStallStage || ""),
          gifNote: String(c.gifNote || ""),
          gifDuration: Number(c.gifDuration) || 0,
          gifOutW: Number(c.gifOutW) || 0,
          gifOutH: Number(c.gifOutH) || 0,
          /** 结果卡展示用目标档 fps */
          gifFps: Number(c.gifFps) || 0,
          /** 编码选用的目标 fps（与 gifFps 通常相同；排查展示偏差时对照） */
          encodeFps: Number(c.encodeFps) || Number(c.gifFps) || 0,
          playbackFps: Number(c.playbackFps) || 0,
          gifSpeed: Number(c.gifSpeed) || 1,
          gifskiQuality: Number(c.gifskiQuality) || 0,
          gifQualityLadder: Number(c.gifQualityLadder) || 0,
          gifMaxColors: Number(c.gifMaxColors) || 0,
          gifEngine: String(c.gifEngine || ""),
          compressRounds: Number(c.compressRounds) || 0,
          maxW: Number(c.maxW) || 0,
          frameCount: Number(c.frameCount) || 0,
          seedAttempted: Boolean(c.seedAttempted),
          seedDelivered: Boolean(c.seedDelivered),
          encodePath: String(c.encodePath || ""),
          schemeKey: String(c.schemeKey || ""),
          exportedEdit: Boolean(c.exportedEdit),
          fallbackNote: String(c.fallbackNote || ""),
          hasGif: Boolean(c.gifBlob),
          gifBytes,
          nearBudget: gifBytes > 0 ? gifBytes / budget >= 0.95 : false,
          error: String(c.error || ""),
        };
      }

      /** 组装完整诊断包（无视频字节 / 无 GIF 二进制） */
      function buildVbbDiagPayload() {
        try {
          saveVbbEditDraftsSync();
        } catch (_) {}
        const active = getActiveVbbEditItem?.() || null;
        const perf =
          typeof currentMediaPerf === "function"
            ? currentMediaPerf()
            : typeof mediaPerfProfile === "function"
              ? mediaPerfProfile()
              : null;
        const schemes = (() => {
          try {
            return exportVbbFeatureSchemesMap();
          } catch (_) {
            return {};
          }
        })();
        const schemeKeys = Object.keys(schemes || {});
        const draftPayload = (() => {
          try {
            return readVbbEditDraftPayload?.() || null;
          } catch (_) {
            return null;
          }
        })();
        let ua = "";
        let lang = "";
        let hw = null;
        try {
          ua = String(navigator.userAgent || "");
          lang = String(navigator.language || "");
          hw = {
            hardwareConcurrency: Number(navigator.hardwareConcurrency) || 0,
            deviceMemory: Number(navigator.deviceMemory) || 0,
            maxTouchPoints: Number(navigator.maxTouchPoints) || 0,
            platform: String(navigator.platform || ""),
          };
        } catch (_) {}
        const uiError = (() => {
          try {
            return String(vbbError?.textContent || "").trim();
          } catch (_) {
            return "";
          }
        })();
        const videoSnap = (() => {
          try {
            if (!vbbVideo) return null;
            return {
              srcHas: Boolean(vbbVideo.src),
              currentTime: Number(vbbVideo.currentTime) || 0,
              duration: Number(vbbVideo.duration) || 0,
              videoWidth: Number(vbbVideo.videoWidth) || 0,
              videoHeight: Number(vbbVideo.videoHeight) || 0,
              paused: Boolean(vbbVideo.paused),
              readyState: Number(vbbVideo.readyState) || 0,
            };
          } catch (_) {
            return null;
          }
        })();
        const jobsSnap = (() => {
          try {
            if (!isVbbBatchMode()) return null;
            return buildVbbBatchJobs().map((j, i) => ({
              idx: i,
              sourceName: j.sourceName,
              startSec: Number(j.startSec) || 0,
              span: Number(j.span) || 0,
              fromMark: Boolean(j.fromMark),
              file: summarizeVbbDiagFile(j.item?.file),
              edit: summarizeVbbDiagEdit(j.edit),
            }));
          } catch (err) {
            return { error: String(err?.message || err) };
          }
        })();
        const logLines = typeof getVbbLogRing === "function" ? getVbbLogRing() : [];
        return {
          v: 2,
          kind: "vbb-diag",
          at: Date.now(),
          atIso: new Date().toISOString(),
          env: {
            toolsVersion: String(TOOLS_VERSION || window.TOOLS_VERSION || ""),
            href: String(location.href || ""),
            ua,
            lang,
            hw,
            coarsePointer: typeof isCoarsePointer === "function" ? Boolean(isCoarsePointer()) : null,
            mobileLikely:
              typeof isLikelyMobileBrowser === "function" ? Boolean(isLikelyMobileBrowser()) : null,
            perf,
            blackboxMaxMb: typeof blackboxMaxMb === "function" ? blackboxMaxMb() : null,
            qualityFirst: vbbQualityFirstOn(),
            autoCrop: typeof vbbAutoCropEnabled === "function" ? vbbAutoCropEnabled() : null,
            speedLimitSec: typeof vbbSpeedLimitSec === "function" ? vbbSpeedLimitSec() : null,
            debugLogToConsole: Boolean(VBB_DEBUG),
            featureSchemeVer:
              typeof VBB_FEATURE_SCHEME_VER === "number" ? VBB_FEATURE_SCHEME_VER : null,
            schemeIdbLoaded:
              typeof vbbSchemeIdbLoaded === "boolean" ? vbbSchemeIdbLoaded : null,
          },
          session: {
            busy: Boolean(vbbBusy),
            abort: Boolean(abortVbb),
            needReselect: Boolean(vbbNeedReselect),
            workflow: String(vbbWorkflow || ""),
            mode: String(vbbMode || ""),
            batchMode: Boolean(isVbbBatchMode()),
            manualMode: Boolean(isVbbManualMode()),
            splitMode: Boolean(isVbbSplitMode()),
            editBatchIdx: Number(vbbEditBatchIdx),
            editOpening: Boolean(vbbEditOpening),
            editOpenStartedAt: Number(vbbEditOpenStartedAt) || 0,
            jobEpoch: Number(vbbJobEpoch) || 0,
            jobActiveEpoch: Number(vbbJobActiveEpoch) || 0,
            previewIdx: Number(vbbPreviewIdx),
            cropFailReason: String(vbbCropFailReason || ""),
            uiError,
            liveFfmpegPool: Array.isArray(vbbLiveFfmpegPool) ? vbbLiveFfmpegPool.length : 0,
            precutCache: vbbPrecutClipCache?.size || 0,
          },
          source: {
            single: summarizeVbbDiagFile(vbbSourceFile),
            singleSrcFps: Number(vbbSingleSrcFps) || 0,
            singleEdit: summarizeVbbDiagEdit(vbbSingleEdit),
            singleTimeline: summarizeVbbDiagTimeline(vbbSingleTimeline),
            contentSig: String(vbbSourceContentSig || "").slice(0, 80),
            marks: Array.isArray(vbbMarks)
              ? vbbMarks.map((m) => ({
                  start: Number(m?.start) || 0,
                  end: Number(m?.end) || 0,
                }))
              : [],
            draftStart: vbbDraftStart == null ? null : Number(vbbDraftStart),
            video: videoSnap,
            activeItem: active ? summarizeVbbDiagItem(active, vbbEditBatchIdx) : null,
          },
          batchFiles: Array.isArray(vbbBatchFiles)
            ? vbbBatchFiles.map((it, i) => summarizeVbbDiagItem(it, i))
            : [],
          jobs: jobsSnap,
          clips: Array.isArray(vbbClips) ? vbbClips.map((c, i) => summarizeVbbDiagClip(c, i)) : [],
          clipsSummary: (() => {
            const list = Array.isArray(vbbClips) ? vbbClips : [];
            const budget =
              typeof V2G_BLACKBOX_MAX_BYTES === "number" && V2G_BLACKBOX_MAX_BYTES > 0
                ? V2G_BLACKBOX_MAX_BYTES
                : 10 * 1024 * 1024;
            const encodeMsSum = list.reduce((s, c) => s + (Number(c?.encodeMs) || 0), 0);
            const engines = {};
            const paths = {};
            let nearBudget = 0;
            let seedDelivered = 0;
            let seedAttempted = 0;
            let stallHints = 0;
            for (const c of list) {
              if (c?.seedDelivered) seedDelivered += 1;
              if (c?.seedAttempted) seedAttempted += 1;
              stallHints += Number(c?.stallHintCount) || 0;
              const eng = String(c?.gifEngine || "").trim() || (c?.gifBlob ? "unknown" : "");
              if (eng) engines[eng] = (engines[eng] || 0) + 1;
              const path = String(c?.encodePath || "").trim();
              if (path) paths[path] = (paths[path] || 0) + 1;
              const bytes = c?.gifBlob ? Number(c.gifBlob.size) || 0 : 0;
              if (bytes > 0 && bytes / budget >= 0.95) nearBudget += 1;
            }
            return {
              total: list.length,
              done: list.filter((c) => c?.gifBlob).length,
              error: list.filter((c) => c?.error && !c?.gifBlob).length,
              pending: list.filter((c) => !c?.gifBlob && !c?.error).length,
              running: list.filter((c) => String(c?.jobStatus || "") === "running").length,
              encodeMsSum,
              encodeSecSum: Math.round(encodeMsSum / 1000),
              seedAttempted,
              seedDelivered,
              nearBudget,
              stallHints,
              engines,
              encodePaths: paths,
            };
          })(),
          analysis: vbbAnalysis
            ? {
                duration: Number(vbbAnalysis.duration) || 0,
                srcW: Number(vbbAnalysis.srcW) || 0,
                srcH: Number(vbbAnalysis.srcH) || 0,
                bps15: Number(vbbAnalysis.bps15) || 0,
                sampleBytes: Number(vbbAnalysis.sampleBytes) || 0,
                sampleSpan: Number(vbbAnalysis.sampleSpan) || 0,
                activeCount: Array.isArray(vbbAnalysis.active?.ranges)
                  ? vbbAnalysis.active.ranges.length
                  : 0,
              }
            : null,
          drafts: {
            storedCount: Array.isArray(draftPayload?.items) ? draftPayload.items.length : 0,
            storedAt: Number(draftPayload?.at) || 0,
          },
          schemes: {
            count: schemeKeys.length,
            ver: typeof VBB_FEATURE_SCHEME_VER === "number" ? VBB_FEATURE_SCHEME_VER : null,
            idbLoaded: typeof vbbSchemeIdbLoaded === "boolean" ? vbbSchemeIdbLoaded : null,
            /** 只给键+摘要，避免诊断文件过大；完整库用「导出撞档库」 */
            sample: schemeKeys.slice(0, 40).map((k) => {
              const hit = schemes[k];
              return {
                key: k,
                ver: Number(hit?.ver) || 0,
                fps: Number(hit?.fps) || 0,
                maxW: Number(hit?.maxW) || 0,
                at: Number(hit?.at) || 0,
                srcFps: Number(hit?.srcFps) || 0,
                srcW: Number(hit?.srcW) || 0,
                srcH: Number(hit?.srcH) || 0,
                effW: Number(hit?.effW) || 0,
                effH: Number(hit?.effH) || 0,
                fileBytes: Number(hit?.fileBytes) || 0,
                qualityFirst: Boolean(hit?.qualityFirst),
                compressRounds: Number(hit?.compressRounds) || 0,
              };
            }),
          },
          logs: {
            count: logLines.length,
            max: typeof VBB_LOG_RING_MAX === "number" ? VBB_LOG_RING_MAX : 3000,
            lines: logLines,
          },
        };
      }

      async function downloadVbbDiagJson() {
        if (typeof vbbEnsureSchemeReady === "function") await vbbEnsureSchemeReady();
        vbbLog(`[vbb] export diag · clips=${vbbClips.length} · batch=${vbbBatchFiles.length}`);
        const payload = buildVbbDiagPayload();
        const blob = new Blob([JSON.stringify(payload, null, 2)], {
          type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `vbb-diag-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => {
          try {
            URL.revokeObjectURL(url);
          } catch (_) {}
        }, 2000);
        const sum = payload.clipsSummary || {};
        const logN = payload.logs?.count || 0;
        toast(
          `已下载诊断（片段 ${sum.done || 0}/${sum.total || 0} · 失败 ${sum.error || 0} · 日志 ${logN}）· 可发给开发排查`
        );
        return true;
      }

      /**
       * 从「备份编辑」的 JSON 写回本机草稿，并合并撞档库（同键保留较新 at）。
       * 兼容旧版只含 items、或只含 schemes 的文件。
       */
      async function importVbbEditDraftsFromFile(file) {
        if (!file) return { drafts: 0, schemes: null };
        let data;
        try {
          const text = await file.text();
          data = JSON.parse(text);
        } catch (_) {
          throw new Error("备份文件不是有效 JSON");
        }
        if (!data || typeof data !== "object") {
          throw new Error("备份文件格式无效");
        }
        const hasItems = Array.isArray(data.items) && data.items.length > 0;
        const hasSchemes =
          data.schemes && typeof data.schemes === "object" && !Array.isArray(data.schemes)
            ? Object.keys(data.schemes).length > 0
            : false;
        if (!hasItems && !hasSchemes) {
          throw new Error("备份里没有可还原的编辑或撞档");
        }

        let draftRestored = 0;
        if (hasItems) {
          const payload = { v: 1, at: Date.now(), items: data.items };
          localStorage.setItem(VBB_EDIT_DRAFT_LS_KEY, JSON.stringify(payload));
          if (isVbbBatchMode() && vbbBatchFiles.length) {
            // 出片后 WeakMap 记了消费，导入须先解开才能继续改/再备份
            try {
              vbbBatchFiles.forEach((it) => {
                if (it?.file && vbbDraftConsumed) vbbDraftConsumed.delete(it.file);
              });
            } catch (_) {}
            draftRestored = restoreVbbEditDrafts(vbbBatchFiles);
            renderVbbBatchList({ keepSelection: true });
            syncVbbBatchMeta();
            syncVbbEditUi();
            syncVbbEditPreview();
          } else if (vbbSourceFile) {
            try {
              if (vbbDraftConsumed) vbbDraftConsumed.delete(vbbSourceFile);
            } catch (_) {}
            const probe = {
              file: vbbSourceFile,
              duration: Number(vbbVideo?.duration) || 0,
              srcW: Number(vbbVideo?.videoWidth) || 0,
              srcH: Number(vbbVideo?.videoHeight) || 0,
              edit: vbbSingleEdit,
              marks: Array.isArray(vbbMarks) ? vbbMarks.slice() : [],
            };
            draftRestored = restoreVbbEditDrafts([probe]);
            if (draftRestored > 0) {
              vbbSingleEdit = probe.edit;
              if (Array.isArray(probe.marks) && probe.marks.length) vbbMarks = probe.marks.slice();
              if (probe.draftStart != null) vbbDraftStart = probe.draftStart;
              syncVbbEditUi();
              syncVbbEditPreview();
            }
          }
        }

        let schemeMerge = null;
        if (hasSchemes) {
          schemeMerge =
            typeof mergeVbbFeatureSchemesAndFlush === "function"
              ? await mergeVbbFeatureSchemesAndFlush(data.schemes)
              : mergeVbbFeatureSchemes(data.schemes);
        }

        const bits = [];
        if (hasItems) {
          if (draftRestored > 0) bits.push(`编辑还原 ${draftRestored}`);
          else if (vbbSourceFile || (isVbbBatchMode() && vbbBatchFiles.length)) {
            bits.push(
              `编辑 ${data.items.length} 条已存，未匹配当前视频（文件名/大小不一致时请重选同源片）`
            );
          } else {
            bits.push(`编辑 ${data.items.length} 条已写入（先选对应视频可套上）`);
          }
        } else if (hasSchemes) {
          bits.push("备份无编辑草稿（请用新版在出片后重备，或出片前备份）");
        }
        if (schemeMerge) {
          bits.push(
            `撞档 +${schemeMerge.added}/更${schemeMerge.updated}（共 ${schemeMerge.total}）`
          );
        }
        toast(`已导入：${bits.join(" · ")}`);
        return {
          drafts: hasItems ? data.items.length : 0,
          draftRestored,
          schemes: schemeMerge,
        };
      }

      /** 仅导入/合并撞档库（兼容完整备份 JSON 或 kind=vbb-scheme-db） */
      async function importVbbSchemeDbFromFile(file) {
        if (!file) return null;
        let data;
        try {
          const text = await file.text();
          data = JSON.parse(text);
        } catch (_) {
          throw new Error("撞档库文件不是有效 JSON");
        }
        if (!data || typeof data !== "object") throw new Error("撞档库格式无效");
        const schemes =
          data.schemes && typeof data.schemes === "object" && !Array.isArray(data.schemes)
            ? data.schemes
            : data && !Array.isArray(data) && !data.items
              ? data
              : null;
        if (!schemes || !Object.keys(schemes).length) {
          throw new Error("文件里没有可合并的撞档记录");
        }
        const schemeMerge =
          typeof mergeVbbFeatureSchemesAndFlush === "function"
            ? await mergeVbbFeatureSchemesAndFlush(schemes)
            : mergeVbbFeatureSchemes(schemes);
        toast(
          `撞档库已合并：+${schemeMerge.added}/更${schemeMerge.updated}/跳${schemeMerge.skipped}（共 ${schemeMerge.total}）`
        );
        return schemeMerge;
      }

      function destroyVbbLiveFfmpegPool() {
        while (vbbLiveFfmpegPool.length) {
          const ff = vbbLiveFfmpegPool.pop();
          try {
            destroyFfmpegInstance?.(ff);
          } catch (_) {
            try {
              ff?.terminate?.();
            } catch (_) {}
          }
        }
      }

      /** 强制取消：杀单例 + 并行池；落盘编辑；解锁界面（不改任何裁剪数据） */
      function forceAbortVbb(opts = {}) {
        abortVbb = true;
        abortV2g = true;
        // 作废进行中的任务：旧 finally 的 finishVbbJob 变成 no-op，避免误清新任务
        vbbJobActiveEpoch = 0;
        vbbJobEpoch += 1;
        const saved = saveVbbEditDraftsSync();
        try {
          terminateFfmpegInstance({ revokeAssets: false });
        } catch (_) {}
        destroyVbbLiveFfmpegPool();
        try {
          scheduleFfmpegPrewarm?.();
        } catch (_) {}
        // 只改任务状态文案：已完成的 GIF 保留；编辑方案绝不清空
        try {
          vbbClips.forEach((c, i) => {
            if (!c) return;
            if (c.jobStatus === "pending" || c.jobStatus === "running") {
              if (!c.gifBlob) c.error = "已取消";
              setVbbClipJob(i, { status: "error", progress: 0, text: "已取消" });
            }
          });
        } catch (_) {}
        if (vbbAbort) {
          vbbAbort.textContent = "正在停止…";
          vbbAbort.disabled = true;
        }
        const unlockUi = () => {
          vbbBusy = false;
          vbbSuppressGlobalProgress = false;
          try {
            setVbbProgress(false, 0, "");
          } catch (_) {}
          if (vbbAbort) {
            vbbAbort.hidden = true;
            vbbAbort.disabled = false;
            vbbAbort.textContent = "取消";
          }
          try {
            setVbbButtons();
            renderVbbResults();
          } catch (_) {}
        };
        // 引擎已杀，多数路径马上进 finally；手机 wasm 更易假死，稍早解锁并再踢一脚 terminate
        const unlockMs = opts.silent ? 0 : isLikelyMobileBrowser() ? 280 : 500;
        window.setTimeout(() => {
          unlockUi();
          if (isLikelyMobileBrowser()) {
            try {
              terminateFfmpegInstance({ revokeAssets: false });
            } catch (_) {}
          }
        }, unlockMs);
        if (opts.silent) return saved;
        vbbCancelToastShown = true;
        const mobile = isLikelyMobileBrowser();
        toast(
          saved > 0
            ? mobile
              ? `已停止 · 编辑已留在本机（${saved}）· 别刷新，直接再点「一键黑盒」；若已刷新请重新选同一批视频`
              : `已停止转换 · 编辑已保存（${saved}）· 可直接再点转换，无需重裁；刷新后请重选相同文件恢复`
            : mobile
              ? "已停止 · 可再点「一键黑盒」"
              : "已停止转换 · 可再点转换"
        );
        return saved;
      }
  
      function formatVbbClock(sec) {
        const s = Math.max(0, Number(sec) || 0);
        const m = Math.floor(s / 60);
        const r = Math.floor(s % 60);
        const tenths = Math.round((s - Math.floor(s)) * 10);
        const tail = tenths ? `.${tenths}` : "";
        return `${m}:${String(r).padStart(2, "0")}${tail}`;
      }
  
      /** GIF 实际播放时长（秒）：优先编码目标 span（含压缩时长后的成片秒数） */
      function vbbEncodedGifDurationSec(encoded) {
        if (!encoded) return 0;
        const span = Number(encoded.span) || 0;
        const play =
          Number(encoded.playbackFps) ||
          (typeof gifEffectivePlaybackFps === "function"
            ? gifEffectivePlaybackFps(encoded.fps)
            : 0) ||
          Number(encoded.fps) ||
          15;
        const fps = Math.max(1, play);
        const frames = Number(encoded.frameCount) || 0;
        // 一圈 ≈ 帧数 × 每帧 delay；与 GIF 厘秒量化后的有效 fps 对齐
        const byFrames = frames > 0 ? frames / fps : 0;
        if (span > 0.05 && byFrames > 0) {
          // 与目标相差不大时用目标（压缩时长到 N 秒）；差太多说明少帧，如实报
          if (Math.abs(byFrames - span) / span <= 0.14) return span;
          return byFrames;
        }
        if (span > 0.05) return span;
        return byFrames || 0;
      }
  
      function attachVbbEncodedMeta(clip, encoded) {
        if (!clip || !encoded) return;
        clip.gifOutW = Number(encoded.outW) || 0;
        clip.gifOutH = Number(encoded.outH) || 0;
        // 结果卡跟编码目标 fps。GIF 厘秒会把 15 收成 ≈14.3，那不是另一档。
        const play = Number(encoded.playbackFps) || (typeof gifEffectivePlaybackFps === "function" ? gifEffectivePlaybackFps(encoded.fps) : 0);
        const encodeFps = Number(encoded.fps) || 0;
        clip.encodeFps = encodeFps;
        clip.playbackFps = play || 0;
        clip.gifFps =
          (typeof blackboxDisplayFps === "function" ? blackboxDisplayFps(encoded) : 0) ||
          encodeFps ||
          play ||
          0;
        clip.gifSpeed = Math.max(1, Number(encoded.speed) || 1);
        clip.gifDuration = vbbEncodedGifDurationSec(encoded);
        // 画质独立挂字段：桥 ffmpeg-palette 时 engine≠gifski，但仍带 gifskiQuality
        const gq = Number(encoded.gifskiQuality);
        clip.gifskiQuality = Number.isFinite(gq) && gq > 0 ? gq : 0;
        clip.gifQualityLadder = Number(encoded.quality) > 0 ? Number(encoded.quality) : 0;
        clip.gifMaxColors = Number(encoded.maxColors) > 0 ? Number(encoded.maxColors) : 0;
        clip.gifEngine = String(encoded.engine || "");
        clip.compressRounds = Number(encoded.compressRounds) || 0;
        clip.maxW = Number(encoded.maxW) || 0;
        clip.frameCount = Number(encoded.frameCount) || 0;
        clip.seedDelivered = Boolean(encoded.seedDelivered);
        if (!clip.encodePath) {
          clip.encodePath = encoded.seedDelivered
            ? "seed"
            : clip.seedAttempted
              ? "seed-miss-ladder"
              : "ladder";
        }
        if (encoded.engine === "ffmpeg" && /回退|不足|fallback/i.test(String(encoded.note || encoded.vbbPickNote || ""))) {
          clip.fallbackNote = String(encoded.note || encoded.vbbPickNote || "ffmpeg-fallback").slice(0, 120);
        }
      }

      /** 编码前挂诊断线索：撞档键 / 是否尝试过 seed / 是否已 materialize */
      function attachVbbEncodeDiagHints(clip, { span, speed, meta, seed, exportedEdit } = {}) {
        if (!clip) return;
        try {
          clip.schemeKey =
            typeof vbbSpanSchemeKey === "function" && meta
              ? String(vbbSpanSchemeKey(span, speed, meta) || "")
              : String(clip.schemeKey || "");
        } catch (_) {
          clip.schemeKey = String(clip.schemeKey || "");
        }
        clip.seedAttempted = Boolean(seed?.fps);
        clip.exportedEdit = Boolean(exportedEdit);
        clip.seedDelivered = false;
        clip.encodePath = clip.seedAttempted ? "seed-pending" : "ladder";
      }

      /** 结果卡画质文案：优先字段，避免只靠 gifNote 被白名单滤掉 */
      function formatVbbQualityBit(c) {
        const gq = Number(c?.gifskiQuality);
        if (Number.isFinite(gq) && gq > 0) {
          const ladder = Number(c.gifQualityLadder);
          return `画质 ${gq}${ladder > 1 ? `(档${ladder})` : ""}`;
        }
        const colors = Number(c?.gifMaxColors);
        if (Number.isFinite(colors) && colors > 0) return `${colors} 色`;
        return "";
      }
  
      function simplifyVbbGifNote(note, { mobile = false } = {}) {
        const raw = String(note || "").trim();
        if (!raw || !mobile) return raw;
        const out = [];
        for (const part of raw.split(" · ").filter(Boolean)) {
          if (/^沿用/.test(part)) {
            out.push("沿用");
            continue;
          }
          if (/超限/.test(part)) {
            out.push("超限");
            continue;
          }
          const fps = part.match(/^(\d+)FPS$/);
          if (fps) {
            out.push(`${fps[1]}FPS`);
            continue;
          }
          const dim = part.match(/^(\d+)×\d+$/);
          if (dim) {
            out.push(`${dim[1]}宽`);
            continue;
          }
          if (/^宽≤/.test(part) || /^已压 /.test(part)) continue;
          const qm = part.match(/^画质\s*(\d+)/);
          if (qm) {
            out.push(`画质${qm[1]}`);
            continue;
          }
          if (/^已降宽/.test(part)) {
            out.push(part.replace("已降宽", "降宽"));
            continue;
          }
          if (out.length < 2) out.push(part);
        }
        return out.slice(0, 3).join(" · ");
      }
  
      function formatVbbClipTitle(c, idx) {
        if (c.sourceFile) return c.sourceFile;
        if (c.sourceName) return c.sourceName;
        const n = `#${String(idx + 1).padStart(2, "0")}`;
        if (!(Number(c.start) > 0) && vbbWorkflow === "single" && !isVbbBatchMode()) {
          return vbbSourceFile?.name || "整段 GIF";
        }
        return `${n}  ${formatVbbClock(c.start)}–${formatVbbClock(c.start + c.span)}`;
      }
  
      /** 紧凑体积：6.00 MB → 10MB / 55.7 KB → 56KB */
      function fmtShortBytes(n) {
        const b = Math.max(0, Number(n) || 0);
        if (b >= 1024 * 1024) {
          const mb = b / 1024 / 1024;
          return `${mb >= 10 ? Math.round(mb) : Math.round(mb * 10) / 10}`.replace(/\.0$/, "") + "MB";
        }
        return `${Math.max(1, Math.round(b / 1024))}KB`;
      }

      /** 编码墙钟耗时（jobStartedAt→done）；挂结果描述末尾 */
      function formatVbbEncodeElapsed(ms) {
        const sec = Math.max(0, Number(ms) || 0) / 1000;
        if (!(sec >= 0.05)) return "";
        if (sec < 10) return `耗时 ${sec.toFixed(1)}秒`;
        return `耗时 ${Math.round(sec)}秒`;
      }

      function formatVbbClipMeta(c, { mobile = false } = {}) {
        if (c.error && !c.gifBlob) return c.error;
        if (!c.gifBlob) {
          if (c.jobStatus === "pending") {
            return formatPendingWaitText(c) || c.jobText || "";
          }
          if (c.jobStatus === "running") {
            const stage = String(c.jobText || "").trim();
            if (stage && stage !== "等待中…") return stage;
            return typeof formatClipProgressText === "function"
              ? formatClipProgressText(c)
              : stage || "";
          }
          return c.error || "";
        }
        // 顺序固定：帧率 · 尺寸 · 体积 · 时长 · 画质 · 耗时
        const bits = [];
        const fps = Number(c.gifFps) || 0;
        const speed = Math.max(1, Number(c.gifSpeed) || 1);
        if (fps) {
          if (speed > 1.02) {
            bits.push(`${fps}FPS·${speed.toFixed(1)}×倍速`);
          } else {
            bits.push(`${fps}FPS`);
          }
        }
        const w = Number(c.gifOutW) || 0;
        const h = Number(c.gifOutH) || 0;
        if (w && h) bits.push(`${w}×${h}`);
        bits.push(fmtShortBytes(c.gifBlob.size));
        const videoSec = Number(c.gifDuration) > 0 ? Number(c.gifDuration) : Number(c.span) || 0;
        if (videoSec > 0) bits.push(formatVsplitSpanSec(videoSec));
        const qBit = formatVbbQualityBit(c);
        if (qBit) bits.push(qBit);
        const elapsedBit = formatVbbEncodeElapsed(c.encodeMs);
        if (elapsedBit) bits.push(elapsedBit);
        const extra = simplifyVbbGifNote(c.gifNote, { mobile });
        if (extra) {
          extra.split(" · ").forEach((part) => {
            if (!part) return;
            if (/^\d+\s*×\s*\d+$/.test(part) || /^GIF\s*\d+×\d+$/.test(part)) return; // 尺寸已在前面
            if (/^\d+\s*FPS$/i.test(part)) return; // 帧率已在最前
            if (/^宽/.test(part)) return; // 宽度不再展示
            if (/^画质|^\d+\s*色/.test(part)) return; // 画质已用字段展示
            if (/^耗时/.test(part)) return; // 耗时已用 encodeMs
            if (/^已压|^超限|^已抽稀|^降宽|^沿用|^加速|^已重启/.test(part)) bits.push(part);
          });
        }
        if (c.error) bits.push(c.error);
        return bits.join(" · ");
      }
  
      function applyVbbClipEncoded(clip, encoded, extraBits = []) {
        if (!clip || !encoded?.blob) return;
        // 硬闸：超上限绝不挂成功下载（编码层也会抛错；此处双保险）
        if (encoded.blob.size > V2G_BLACKBOX_MAX_BYTES) {
          clip.gifBlob = null;
          clip.gifUrl = "";
          clip.error = `超过 ${blackboxBudgetLabel()}（${formatKb(encoded.blob.size)}）· 未交付下载`;
          clip.gifNote = "";
          attachVbbEncodedMeta(clip, encoded);
          return;
        }
        clip.error = "";
        clip.gifBlob = encoded.blob;
        clip.gifUrl = "";
        attachVbbEncodedMeta(clip, encoded);
        const bits = [];
        extraBits.forEach((b) => {
          if (b) bits.push(b);
        });
        const fpsLabel =
          typeof formatBlackboxFpsLabel === "function"
            ? formatBlackboxFpsLabel(encoded)
            : encoded.fps
              ? `${encoded.fps} FPS`
              : "";
        if (fpsLabel) bits.push(fpsLabel.replace(/FPS$/i, "FPS"));
        if (encoded.outW && encoded.outH) bits.push(`${encoded.outW}×${encoded.outH}`);
        // 质量档位：有 gifskiQuality 就标画质（含桥 ffmpeg-palette）；否则色数
        const qBit = formatVbbQualityBit(clip);
        if (qBit) bits.push(qBit);
        else if (encoded.maxColors) bits.push(`${encoded.maxColors} 色`);
        if (encoded.vbbPickNote) bits.push(encoded.vbbPickNote);
        if (encoded.compressRounds > 0) bits.push(`已压 ${encoded.compressRounds} 轮`);
        if (encoded.maxW) bits.push(`宽≤${encoded.maxW}`);
        if (encoded.framesCapped && encoded.frameCount) bits.push(`已抽稀 ${encoded.frameCount} 帧`);
        if (encoded.speedCapped) {
          const sec = Number(encoded.span) || 0;
          bits.push(sec > 0 ? `加速达上限·约${sec >= 10 ? Math.round(sec) : sec.toFixed(1)}s` : "加速达上限");
        }
        clip.gifNote = bits.filter(Boolean).join(" · ");
      }
  
      function clearVbbResults() {
        stopVbbWaitClock();
        vbbClips.forEach((c) => {
          try {
            if (c.gifUrl) URL.revokeObjectURL(c.gifUrl);
          } catch (_) {}
        });
        vbbClips = [];
        vbbPreviewIdx = -1;
        if (vbbList) vbbList.innerHTML = "";
        if (vbbZipUrl) {
          try {
            URL.revokeObjectURL(vbbZipUrl);
          } catch (_) {}
        }
        vbbZipUrl = "";
        hideVbbMergedBlock();
        if (vbbZip) vbbZip.disabled = true;
        if (vbbResultBlock) vbbResultBlock.hidden = true;
        if (vbbResultSummary) {
          vbbResultSummary.textContent = "";
          vbbResultSummary.hidden = true;
        }
      }
  
      function setVbbButtons() {
        const hasVideo = isVbbBatchMode()
          ? vbbBatchFiles.length > 0
          : Boolean(vbbVideo?.src && vbbSourceFile);
        const hasPlan = Boolean(vbbAnalysis?.active?.ranges?.length);
        const manualCount = completeVbbMarks().length;
        const gifCount = vbbClips.filter((c) => c.gifBlob).length;
        if (vbbOneclick) {
          // 多选不强制每条都有打点（未打点的走整段/编辑）；单文件手动模式仍需至少一段
          const manualNeedMarks = isVbbManualMode() && !isVbbBatchMode() && manualCount < 1;
          vbbOneclick.hidden = isVbbSplitMode();
          vbbOneclick.disabled = !hasVideo || vbbBusy || manualNeedMarks || isVbbSplitMode();
          if (isVbbBatchMode()) {
            if (isVbbManualMode()) {
              const segs = countVbbBatchManualSegments();
              vbbOneclick.textContent = segs > 0
                ? `一键黑盒（${vbbBatchFiles.length} 个 · ${segs} 段）`
                : `一键黑盒（${vbbBatchFiles.length} 个）`;
            } else {
              vbbOneclick.textContent = `一键黑盒（${vbbBatchFiles.length} 个）`;
            }
          } else if (isVbbManualMode()) {
            vbbOneclick.textContent = manualCount > 0 ? `一键黑盒（${manualCount} 段）` : "一键黑盒";
          } else {
            vbbOneclick.textContent = "一键黑盒";
          }
        }
        if (vbbAnalyze) vbbAnalyze.disabled = !hasVideo || vbbBusy || isVbbBatchMode() || isVbbManualMode();
        const mergeVideoBtn = $("#vbb-merge-video");
        if (mergeVideoBtn) {
          // 仅在「整段视频」流程（含多选整段）出现；切片/打点模式隐藏
          mergeVideoBtn.hidden = isVbbSplitMode() || isVbbManualMode();
          mergeVideoBtn.disabled = !isVbbBatchMode() || vbbBusy;
        }
        if (vbbRun) {
          vbbRun.disabled = !hasPlan || vbbBusy || isVbbBatchMode() || isVbbManualMode();
          vbbRun.classList.toggle("is-ready", hasPlan && !vbbBusy && isVbbSplitMode());
        }
        // 合并 GIF：只要有 ≥2 个已生成的 GIF 就能合并（批量模式下同样可用）
        if (vbbMerge) vbbMerge.disabled = gifCount < 2 || vbbBusy;
        if (vbbZip) vbbZip.disabled = gifCount < 1 || vbbBusy;
        const retryBtn = $("#vbb-retry-failed");
        if (retryBtn) {
          const failN = vbbClips.filter((c) => c && !c.gifBlob && (c.error || c.jobStatus === "error")).length;
          // 仅批量：有失败/取消项时可重跑；成功项保留不动
          retryBtn.hidden = !(isVbbBatchMode() && failN > 0);
          retryBtn.disabled = !isVbbBatchMode() || vbbBusy || failN < 1;
          if (failN > 0) retryBtn.textContent = `重跑失败（${failN}）`;
          else retryBtn.textContent = "重跑失败";
        }
        if (isVbbManualMode()) paintVbbManualControls();
      }
  
      function syncVbbWorkflowUi() {
        const batch = isVbbBatchMode();
        const workflowRow = document.querySelector(".blackbox-workflow-row");
        if (workflowRow) workflowRow.hidden = false;
        const splitBtn = $("#vbb-workflow-split");
        if (splitBtn) {
          // 多选时隐藏「长视频切片」入口（非 disabled）；单文件长视频仍显示
          splitBtn.hidden = batch;
          splitBtn.disabled = false;
          splitBtn.title = "";
          if (batch && vbbWorkflow === "split") vbbWorkflow = "single";
        }
        $("#vbb-workflow-single")?.classList.toggle("is-active", vbbWorkflow === "single");
        $("#vbb-workflow-split")?.classList.toggle("is-active", vbbWorkflow === "split");
        $("#vbb-workflow-manual")?.classList.toggle("is-active", vbbWorkflow === "manual");
        const showSplit = isVbbSplitMode();
        if (vbbSplitPanel) vbbSplitPanel.hidden = !showSplit;
        if (vbbWorkflowHint) {
          if (batch && isVbbManualMode()) {
            vbbWorkflowHint.textContent = VBB_BATCH_MANUAL_HINT;
          } else if (batch) {
            vbbWorkflowHint.textContent = isCoarsePointer()
              ? `多选下请用整段或手动打点。点「编辑」单独裁时长/裁画面；可切到「手动打点」按当前视频打点。手机一次只转一路，性能全给当前任务。`
              : `多选下请用整段或手动打点。点「编辑」单独裁时长/裁画面；可切到「手动打点」按当前视频打点。旗舰/桌面可并行 ${Math.max(1, Number(currentMediaPerf().batchConcurrency) || 1)} 路（均衡/省电仍逐个）。`;
          } else {
            vbbWorkflowHint.textContent = VBB_WORKFLOW_HINTS[vbbWorkflow] || VBB_WORKFLOW_HINTS.single;
          }
        }
        if (vbbAdvanced) vbbAdvanced.hidden = isVbbManualMode() || batch;
        // 压时长对所有流程生效/显示（整段 / 手动打点 / 长视频切片 / 拼接后转黑盒）
        const speedRow = $("#vbb-speed-row");
        if (speedRow) speedRow.hidden = false;
        paintVbbManualUi();
        syncVbbEditUi();
        if (batch) {
          renderVbbBatchList({ keepSelection: true });
          syncVbbBatchMeta();
        }
        setVbbButtons();
      }
  
      async function packDownloadVbbGifs({ auto = false } = {}) {
        const gifs = vbbClips.map((c, i) => ({ c, i })).filter((x) => x.c.gifBlob);
        if (!gifs.length) {
          if (!auto) toast("请先生成 GIF");
          return false;
        }
        const packed = await zipBlobs(
          gifs.map((x) => ({ name: vbbGifDownloadName(x.c, x.i), blob: x.c.gifBlob })),
          "blackbox-clips.zip"
        );
        if (vbbZipUrl) {
          try {
            URL.revokeObjectURL(vbbZipUrl);
          } catch (_) {}
        }
        vbbZipUrl = packed.url;
        triggerLocalDownload(packed.blob, packed.name);
        if (!auto) toast(`已打包 ${gifs.length} 个 GIF`);
        setVbbButtons();
        return true;
      }
  
      function syncVbbModeUi() {
        $("#vbb-mode-custom")?.classList.toggle("is-active", vbbMode === "custom");
        if (vbbCustomRow) vbbCustomRow.hidden = vbbMode !== "custom";
      }
  
      function isVbbEqualize() {
        return Boolean(vbbEqualize?.checked);
      }
  
      function buildVbbRanges(duration, targetSpan, equalize) {
        const d = Number(duration) || 0;
        const part = Math.max(VBB_MIN_SPAN, Number(targetSpan) || VBB_MIN_SPAN);
        if (!(d > 0)) throw new Error("无法读取视频时长");
        const needed = Math.max(1, Math.ceil(d / part - 1e-9));
        const useEqual = Boolean(equalize) || needed > VBB_MAX_CLIPS;
        // 均分，或触顶段数上限：每段等长
        if (useEqual) {
          const n = Math.min(VBB_MAX_CLIPS, needed);
          const ranges = [];
          for (let i = 0; i < n; i++) {
            const start = (i * d) / n;
            const end = ((i + 1) * d) / n;
            ranges.push({ start, span: end - start });
          }
          return ranges;
        }
        const ranges = [];
        let start = 0;
        while (start < d - 1e-9) {
          const remaining = d - start;
          // 剩余不足一段、或切完会留下过短尾巴：并入末段
          if (remaining <= part + 1e-6 || remaining - part < VBB_MIN_SPAN) {
            ranges.push({ start, span: remaining });
            break;
          }
          ranges.push({ start, span: part });
          start += part;
        }
        if (!ranges.length) ranges.push({ start: 0, span: d });
        return ranges;
      }
  
      function typicalVbbSpan(ranges, fallback) {
        if (!ranges?.length) return Math.max(VBB_MIN_SPAN, Number(fallback) || VBB_MIN_SPAN);
        const avg = ranges.reduce((sum, r) => sum + r.span, 0) / ranges.length;
        const first = ranges[0].span;
        if (ranges.every((r) => Math.abs(r.span - first) < 0.08)) return avg;
        return first;
      }
  
      function formatVbbRangesSpanTip(ranges, equalize = false) {
        if (!ranges?.length) return "";
        const avg = ranges.reduce((sum, r) => sum + r.span, 0) / ranges.length;
        const first = ranges[0].span;
        const last = ranges[ranges.length - 1].span;
        if (equalize || ranges.length === 1 || ranges.every((r) => Math.abs(r.span - first) < 0.08)) {
          return `每段 ${avg.toFixed(1)}s`;
        }
        if (Math.abs(last - first) < 0.08) {
          return `每段 ${first.toFixed(1)}s`;
        }
        return `前${ranges.length - 1}段 ${first.toFixed(1)}s · 末段 ${last.toFixed(1)}s`;
      }
  
      function syncVbbEqualizeUi(active) {
        const equalize = isVbbEqualize();
        if (vbbTargetLabel) {
          vbbTargetLabel.textContent = equalize ? "每段时长（秒）" : "目标段时长（秒）";
        }
        if (vbbEqualizeHint) {
          vbbEqualizeHint.textContent = equalize
            ? "各段等长；滑块数值与下方预估一致"
            : "默认关：前面按目标时长切，末段吃剩余";
        }
        if (!vbbTargetSpan || !vbbTargetRange) return;
        if (equalize && active?.ranges?.length) {
          const span = Number(active.typicalSpan ?? typicalVbbSpan(active.ranges, active.maxSpan));
          if (!(span > 0)) return;
          const shown = Number(span.toFixed(1));
          vbbTargetSpan.value = String(shown);
          vbbTargetRange.value = String(shown);
          return;
        }
        const shown = Number((vbbSegmentTarget || Number(vbbTargetSpan.value) || VBB_MIN_SPAN).toFixed(1));
        vbbTargetSpan.value = String(shown);
        vbbTargetRange.value = String(shown);
      }
  
      function vbbWidthLadder(srcW) {
        const hard = srcW > 0 ? srcW : V2G_BLACKBOX_WIDTH_HARD_FALLBACK;
        const start = Math.min(V2G_BLACKBOX_BASE_W, hard);
        const list = [];
        for (let w = start; w <= hard + 0.1; w += V2G_BLACKBOX_WIDTH_STEP) {
          list.push(Math.min(hard, Math.round(w)));
        }
        if (!list.length) list.push(Math.max(64, hard || V2G_BLACKBOX_BASE_W));
        const last = list[list.length - 1];
        if (last < hard) list.push(hard);
        return [...new Set(list)];
      }
  
      function vbbSampleBaseWidth(srcW) {
        return Math.min(V2G_BLACKBOX_BASE_W, srcW > 0 ? srcW : V2G_BLACKBOX_BASE_W);
      }
  
      function estimateVbbBytesAtWidth(bps15, span, width, srcW) {
        const s = Math.max(VBB_MIN_SPAN, Number(span) || VBB_MIN_SPAN);
        const baseW = vbbSampleBaseWidth(srcW);
        const w = Math.max(64, Number(width) || baseW);
        const scale = (w / Math.max(1, baseW)) ** 2;
        return Math.round(bps15 * s * scale);
      }
  
      function estimateVbbBytesAtFpsWidth(bps15, span, fps, width, srcW) {
        const f = Math.max(1, Number(fps) || 15);
        return Math.round(estimateVbbBytesAtWidth(bps15, span, width, srcW) * (f / 15));
      }
  
        function resolveBlackboxEstimateFpsList(span) {
          // 与 resolveBlackboxFpsList 保持一致，否则预估与实际不符
          return resolveBlackboxFpsList(span, 0);
        }
  
      /**
       * 对齐 encodeBlackboxClip 加宽：仅当当前体积 < 5MB 才尝试加宽，
       * 并取仍 ≤预算的最大宽（加宽重编码不带压缩）。
       */
      function resolveVbbWidenWidthForEst(bps15, span, fps, srcW, startBytes, startW) {
        const budget = V2G_BLACKBOX_MAX_BYTES;
        const widenGate = V2G_BLACKBOX_WIDEN_BYTES;
        let best = Math.max(64, Number(startW) || vbbSampleBaseWidth(srcW));
        let bestBytes = Math.max(1, Number(startBytes) || estimateVbbBytesAtFpsWidth(bps15, span, fps, best, srcW));
        if (bestBytes >= widenGate) return { maxW: best, bytes: bestBytes };
        for (const w of vbbWidthLadder(srcW)) {
          if (w <= best) continue;
          const est = estimateVbbBytesAtFpsWidth(bps15, span, fps, w, srcW);
          if (est <= budget) {
            best = w;
            bestBytes = est;
          } else break;
        }
        return { maxW: best, bytes: bestBytes };
      }
  
      /**
       * 对齐 encodeBlackboxClip：
       * - ≤24s 从 15 起；≈30s 从 12 起（20 仅短片余量提帧，估算不预判）
       * - 每档先 420 宽；超限轻柔压缩；体积有余再加宽
       */
      function estimateVbbBlackboxPlan(bps15, span, srcW) {
        const s = Math.max(VBB_MIN_SPAN, Number(span) || VBB_MIN_SPAN);
        const maxBytes = V2G_BLACKBOX_MAX_BYTES;
        const baseW = vbbSampleBaseWidth(srcW);
        const fpsList = resolveBlackboxEstimateFpsList(s);
  
        for (let i = 0; i < fpsList.length; i++) {
          const fps = fpsList[i];
          const isLast = i >= fpsList.length - 1;
          const atBase = estimateVbbBytesAtFpsWidth(bps15, s, fps, baseW, srcW);
  
          if (atBase <= maxBytes) {
            const wide = resolveVbbWidenWidthForEst(bps15, s, fps, srcW, atBase, baseW);
            return { bytes: wide.bytes, fps, compressRounds: 0, maxW: wide.maxW };
          }
  
          const soft = Math.round(atBase * VBB_SOFT_COMPRESS_KEEP);
          if (soft <= maxBytes) {
            // 实装：轻压进预算后若有余量，会用不带压缩的更宽重编码加宽（compressRounds 归零）
            if (soft < V2G_BLACKBOX_WIDEN_BYTES) {
              const wide = resolveVbbWidenWidthForEst(bps15, s, fps, srcW, soft, baseW);
              if (wide.maxW > baseW) {
                return { bytes: wide.bytes, fps, compressRounds: 0, maxW: wide.maxW };
              }
            }
            return {
              bytes: Math.min(maxBytes, Math.max(soft, Math.round(maxBytes * 0.88))),
              fps,
              compressRounds: 1,
              maxW: baseW,
            };
          }
  
          if (isLast) {
            return { bytes: maxBytes, fps, compressRounds: 2, maxW: baseW };
          }
        }
  
        return { bytes: maxBytes, fps: 12, compressRounds: 2, maxW: baseW };
      }
  
      function estimateVbbBytesBlackbox(bps15, span, srcW) {
        return estimateVbbBlackboxPlan(bps15, span, srcW).bytes;
      }
  
      function estimateVbbFps(bps15, span, mode, width, srcW) {
        if (mode !== "duration" && mode !== "blackbox") return 15;
        return estimateVbbBlackboxPlan(bps15, span, srcW).fps;
      }
  
      function estimateVbbCompressRounds(bps15, span, mode, srcW) {
        if (mode !== "duration" && mode !== "blackbox") return 0;
        return estimateVbbBlackboxPlan(bps15, span, srcW).compressRounds;
      }
  
      function estimateVbbBytes(bps15, span, mode, width, srcW) {
        const s = Math.max(VBB_MIN_SPAN, Number(span) || VBB_MIN_SPAN);
        if (mode === "duration" || mode === "blackbox") {
          return estimateVbbBytesBlackbox(bps15, s, srcW);
        }
        return estimateVbbBytesAtWidth(bps15, s, width || vbbSampleBaseWidth(srcW), srcW);
      }
  
      function formatVbbFpsTip(fps) {
        return `${fps || 15}FPS`;
      }
  
      function resolveVbbWidthForSpan(bps15, span, srcW) {
        const budget = V2G_BLACKBOX_MAX_BYTES * VBB_SAFETY;
        let best = vbbSampleBaseWidth(srcW);
        for (const w of vbbWidthLadder(srcW)) {
          if (estimateVbbBytesAtWidth(bps15, span, w, srcW) <= budget) best = w;
          else break;
        }
        return best;
      }
  
      function resolveVbbSpanForWidth(bps15, width, srcW) {
        const baseW = vbbSampleBaseWidth(srcW);
        const scale = (Math.max(baseW, Number(width) || baseW) / Math.max(1, baseW)) ** 2;
        const span = (V2G_BLACKBOX_MAX_BYTES * VBB_SAFETY) / Math.max(1, bps15 * scale);
        return Math.max(VBB_MIN_SPAN, Math.min(VBB_CLARITY_MAX_SPAN, span));
      }
  
      function describeVbbExpect(mode, targetSpan, clarityMax, durationMax, maxW, estFps, compressRounds) {
        const fps = estFps || 15;
        const compressTip = compressRounds > 0 ? `，预计压${compressRounds}轮` : "";
        if (mode === "clarity") return `不压缩 · ≤${blackboxBudgetLabel()}`;
        if (mode === "sharp") return `缩短加宽 · 不压缩 · ≤${blackboxBudgetLabel()}`;
        if (mode === "duration")
          return `≤${blackboxBudgetLabel()}${compressTip}`;
        if (targetSpan < clarityMax - 0.05) {
          return `短于清晰档 · 目标宽${maxW || "?"} · 不压缩`;
        }
        if (targetSpan <= clarityMax + 0.05) return "接近清晰优先 · 尽量不压缩";
        if (targetSpan <= durationMax + 0.05) {
          return `超过清晰安全时长 · 走黑盒（预计 ${fps}FPS${compressTip}）`;
        }
        return `目标偏长 · 走黑盒（预计 ${fps}FPS${compressTip}），个别段可能接近 ${blackboxBudgetLabel()} 上限`;
      }
  
      function annotateVbbPlan(plan, bps15, srcW) {
        const avgSpan = plan.avgSpan;
        const typicalSpan = plan.typicalSpan || typicalVbbSpan(plan.ranges, avgSpan);
        const maxW = plan.maxW || vbbSampleBaseWidth(srcW);
        const capped = plan.count >= VBB_MAX_CLIPS && typicalSpan > plan.maxSpan * 1.02;
        let note = plan.note;
        let encode = plan.encode;
        let unsafe = false;
        if (capped) {
          unsafe = true;
          note = `${note} · 已达 ${VBB_MAX_CLIPS} 段上限，单段约 ${typicalSpan.toFixed(1)}s`;
        }
        const estMode = encode === "blackbox" ? "duration" : "clarity";
        let estBytes;
        let estFps;
        let estCompressRounds = 0;
        let outMaxW = maxW;
        if (estMode === "duration") {
          const bb = estimateVbbBlackboxPlan(bps15, typicalSpan, srcW);
          estBytes = bb.bytes;
          estFps = bb.fps;
          estCompressRounds = bb.compressRounds;
          outMaxW = bb.maxW || maxW;
        } else {
          estBytes = estimateVbbBytes(bps15, typicalSpan, estMode, maxW, srcW);
          estFps = 15;
        }
        if ((encode === "clarity" || encode === "sharp") && estBytes > V2G_BLACKBOX_MAX_BYTES) {
          unsafe = true;
          note = `${note} · 预估超 ${blackboxBudgetLabel()}`;
        }
        if ((encode === "clarity" || encode === "sharp") && typicalSpan > plan.maxSpan * 1.05) {
          unsafe = true;
          note = `${note} · 实际单段长于安全时长`;
        }
        return {
          ...plan,
          typicalSpan,
          note,
          encode,
          unsafe,
          maxW: outMaxW,
          estBytes,
          estFps,
          estCompressRounds,
        };
      }
  
      function makeVbbPlanVariant(key, label, duration, maxSpan, bps15, note, opts = {}) {
        const hardCap = key === "duration" ? VBB_DURATION_MAX_SPAN : VBB_CLARITY_MAX_SPAN;
        const safeMax = Math.max(VBB_MIN_SPAN, Math.min(maxSpan, hardCap));
        const ranges = buildVbbRanges(duration, safeMax, isVbbEqualize());
        const avgSpan = ranges.reduce((a, r) => a + r.span, 0) / Math.max(1, ranges.length);
        const typicalSpan = typicalVbbSpan(ranges, safeMax);
        const encode = opts.encode || (key === "duration" ? "blackbox" : key === "sharp" ? "sharp" : "clarity");
        const srcW = opts.srcW || 0;
        const maxW = opts.maxW || vbbSampleBaseWidth(srcW);
        return annotateVbbPlan(
          {
            key,
            label,
            maxSpan: safeMax,
            ranges,
            count: ranges.length,
            avgSpan,
            typicalSpan,
            estBytes: estimateVbbBytes(bps15, typicalSpan, encode === "blackbox" ? "duration" : "clarity", maxW, srcW),
            note,
            encode,
            maxW,
          },
          bps15,
          srcW
        );
      }
  
      function makeSharpPlan(duration, bps15, srcW, clarityMax) {
        const ladder = vbbWidthLadder(srcW);
        const topW = ladder[ladder.length - 1] || vbbSampleBaseWidth(srcW);
        let targetSpan = resolveVbbSpanForWidth(bps15, topW, srcW);
        targetSpan = Math.max(VBB_MIN_SPAN, Math.min(clarityMax, targetSpan));
        const wideAtClarity = resolveVbbWidthForSpan(bps15, clarityMax, srcW);
        if (wideAtClarity > vbbSampleBaseWidth(srcW) + 1) {
          const spanForTop = resolveVbbSpanForWidth(bps15, topW, srcW);
          if (spanForTop >= clarityMax - 0.05) {
            targetSpan = clarityMax;
          } else {
            targetSpan = Math.max(VBB_MIN_SPAN, Math.min(clarityMax, spanForTop));
          }
        }
        const maxW = resolveVbbWidthForSpan(bps15, targetSpan, srcW);
        return makeVbbPlanVariant(
          "sharp",
          "锐度优先",
          duration,
          targetSpan,
          bps15,
          `宽${maxW} · 缩短加宽 · 不压缩 · ≤${blackboxBudgetLabel()}`,
          { encode: "sharp", maxW, srcW }
        );
      }
  
      function rebuildVbbDerivedPlans() {
        if (!vbbAnalysis) return;
        const { duration, bps15, srcW, clarityMax, durationMax } = vbbAnalysis;
        if (!(duration > 0) || !(bps15 > 0) || !(clarityMax > 0)) return;
        vbbAnalysis.clarity = makeVbbPlanVariant(
          "clarity",
          "清晰优先",
          duration,
          clarityMax,
          bps15,
          `宽420 · 贴紧${blackboxBudgetLabel()} · 不压缩`,
          { encode: "clarity", maxW: V2G_BLACKBOX_BASE_W, srcW }
        );
        vbbAnalysis.sharp = makeSharpPlan(duration, bps15, srcW, clarityMax);
        vbbAnalysis.durationPlan = makeVbbPlanVariant(
          "duration",
          "时长优先",
          duration,
          durationMax,
          bps15,
          "可降帧/压缩 · 段更长、段数更少",
          { encode: "blackbox", maxW: V2G_BLACKBOX_BASE_W, srcW }
        );
      }
  
      function resolveActiveVbbPlan() {
        if (!vbbAnalysis) return null;
        const { duration, bps15, clarity, sharp, durationPlan, srcW } = vbbAnalysis;
        if (vbbMode === "clarity") return { ...clarity, encode: clarity.encode || "clarity", maxW: clarity.maxW || vbbSampleBaseWidth(srcW) };
        if (vbbMode === "sharp") return { ...sharp, encode: "sharp", maxW: sharp.maxW || vbbSampleBaseWidth(srcW) };
        if (vbbMode === "duration") return { ...durationPlan, encode: "blackbox", maxW: durationPlan.maxW || vbbSampleBaseWidth(srcW) };
        let target = Number(vbbSegmentTarget || vbbTargetSpan?.value);
        if (!(target > 0)) target = clarity.maxSpan;
        target = Math.max(VBB_MIN_SPAN, Math.min(VBB_DURATION_MAX_SPAN, target));
        const ranges = buildVbbRanges(duration, target, isVbbEqualize());
        const avgSpan = ranges.reduce((a, r) => a + r.span, 0) / Math.max(1, ranges.length);
        const typicalSpan = typicalVbbSpan(ranges, target);
        if (typicalSpan > clarity.maxSpan + 0.05) {
          const estPlan = estimateVbbBlackboxPlan(bps15, typicalSpan, srcW);
          return annotateVbbPlan(
            {
              key: "custom",
              label: "自定义时长",
              maxSpan: target,
              ranges,
              count: ranges.length,
              avgSpan,
              typicalSpan,
              estBytes: estPlan.bytes,
              estFps: estPlan.fps,
              estCompressRounds: estPlan.compressRounds,
              note: describeVbbExpect(
                "custom",
                typicalSpan,
                clarity.maxSpan,
                durationPlan.maxSpan,
                V2G_BLACKBOX_BASE_W,
                estPlan.fps,
                estPlan.compressRounds
              ),
              encode: "blackbox",
              maxW: V2G_BLACKBOX_BASE_W,
            },
            bps15,
            srcW
          );
        }
        const maxW = resolveVbbWidthForSpan(bps15, typicalSpan, srcW);
        const encode = maxW > vbbSampleBaseWidth(srcW) + 1 ? "sharp" : "clarity";
        const estFps = 15;
        return annotateVbbPlan(
          {
            key: "custom",
            label: "自定义时长",
            maxSpan: target,
            ranges,
            count: ranges.length,
            avgSpan,
            typicalSpan,
            estBytes: estimateVbbBytes(bps15, typicalSpan, "clarity", maxW, srcW),
            estFps,
            estCompressRounds: 0,
            note: describeVbbExpect("custom", typicalSpan, clarity.maxSpan, durationPlan.maxSpan, maxW, estFps, 0),
            encode,
            maxW,
          },
          bps15,
          srcW
        );
      }
  
      function paintVbbPlan() {
        const planWasHidden = Boolean(vbbPlan?.hidden);
        const willShowPlan = Boolean(vbbAnalysis);
        const pin = planWasHidden && willShowPlan;
        runVbbLayoutUpdate(() => {
          if (!vbbAnalysis) {
            if (vbbPlan) vbbPlan.hidden = true;
            setVbbButtons();
            return;
          }
          const active = resolveActiveVbbPlan();
          vbbAnalysis.active = active;
          if (vbbPlan) vbbPlan.hidden = false;
          if (vbbAdvanced) vbbAdvanced.open = true;
          syncVbbModeUi();
  
          if (vbbPlanSummary && active) {
            const widthTip = active.maxW ? ` · 目标宽 ${active.maxW}` : "";
            const fpsTip = ` · ${formatVbbFpsTip(active.estFps || 15, active.estCompressRounds || 0)}`;
            const warn = active.unsafe ? " ⚠ 可能超预算，执行时超限会降宽或改走黑盒。" : "";
            vbbPlanSummary.textContent = `将生成 ${active.count} 个切片 · ${formatVbbRangesSpanTip(active.ranges, isVbbEqualize())}${widthTip}${fpsTip} · 预估约 ${formatKb(active.estBytes)}/段 · ${active.note}（体积为估算；各段预览在生成后显示）${warn}`;
          }
  
          if (vbbPlanList) vbbPlanList.innerHTML = "";
  
          if (vbbTargetSpan && vbbTargetRange && vbbAnalysis) {
            const min = VBB_MIN_SPAN;
            const max = Math.max(
              vbbAnalysis.clarity.maxSpan,
              vbbAnalysis.sharp?.maxSpan || 0,
              vbbAnalysis.durationPlan.maxSpan
            );
            vbbTargetRange.min = String(Number(min.toFixed(1)));
            vbbTargetRange.max = String(Number(max.toFixed(1)));
            let cur = Number(vbbTargetSpan.value);
            if (!(cur >= min && cur <= max)) {
              cur = Math.min(max, Math.max(min, vbbAnalysis.clarity.maxSpan));
              vbbSegmentTarget = cur;
              vbbTargetSpan.value = String(Number(cur.toFixed(1)));
            }
            vbbTargetRange.value = String(Number(cur.toFixed(1)));
            vbbTargetSpan.min = vbbTargetRange.min;
            vbbTargetSpan.max = vbbTargetRange.max;
          }
  
          syncVbbEqualizeUi(active);
  
          setVbbButtons();
        }, { pin });
      }
  
      function syncVbbResultSummary() {
        const gifCount = vbbClips.filter((c) => c.gifBlob).length;
        const failCount = vbbClips.filter((c) => c.error && !c.gifBlob).length;
        if (vbbResultBlock) vbbResultBlock.hidden = vbbClips.length === 0;
        if (vbbResultSummary && vbbClips.length) {
          const totalBytes = vbbClips.reduce((sum, c) => sum + (c.gifBlob?.size || 0), 0);
          const bits = [`${vbbClips.length} 段`];
          if (gifCount) bits.push(`${gifCount} 个 GIF · ${formatKb(totalBytes)}`);
          if (failCount) bits.push(`${failCount} 段失败`);
          vbbResultSummary.textContent = bits.join(" · ");
          vbbResultSummary.hidden = bits.length === 0;
        } else if (vbbResultSummary) {
          vbbResultSummary.hidden = true;
        }
      }
  
      function buildVbbClipPreviewWrap(c, idx) {
        if (!c.gifBlob || vbbPreviewIdx !== idx) return null;
        if (!c.gifUrl) c.gifUrl = URL.createObjectURL(c.gifBlob);
        const wrap = document.createElement("div");
        wrap.className = "vbb-clip-preview-wrap";
        const img = document.createElement("img");
        img.className = "vsplit-clip-gif";
        img.alt = `片段 ${idx + 1}`;
        img.loading = "lazy";
        img.decoding = "async";
        img.src = c.gifUrl;
        wrap.appendChild(img);
        return wrap;
      }
  
      function buildVbbClipActions(c, idx) {
        const actions = document.createElement("div");
        actions.className = "btn-row";
        if (!c.gifBlob) return actions;
        const shareOk = typeof preferShareToGallery === "function" && preferShareToGallery();
        const dlBtn = document.createElement("button");
        dlBtn.type = "button";
        dlBtn.className = "secondary-btn";
        dlBtn.textContent = shareOk ? "分享到相册" : "下载 GIF";
        dlBtn.title = shareOk ? "调起系统分享，可选存到相册" : "";
        dlBtn.addEventListener("click", () => {
          if (!c.gifBlob) return;
          if (shareOk && typeof shareMediaBlob === "function") {
            shareMediaBlob(c.gifBlob, vbbGifDownloadName(c, idx), {
              title: vbbGifDownloadName(c, idx),
              fallbackDownload: true,
            }).then((r) => {
              if (r.shared) toast("已调起系统分享 · 可选存到相册");
            });
            return;
          }
          triggerLocalDownload(c.gifBlob, vbbGifDownloadName(c, idx));
        });
        actions.appendChild(dlBtn);
        const previewBtn = document.createElement("button");
        previewBtn.type = "button";
        previewBtn.className = "ghost-btn vbb-preview-btn";
        previewBtn.textContent = vbbPreviewIdx === idx ? "收起预览" : "预览";
        previewBtn.addEventListener("click", () => toggleVbbClipPreview(idx));
        actions.appendChild(previewBtn);
        return actions;
      }
  
      function buildVbbClipRow(c, idx) {
        const row = document.createElement("div");
        row.className = "gif-frame vsplit-clip";
        row.dataset.vbbClip = String(idx);
        const top = document.createElement("div");
        top.className = "vsplit-clip-top";
        const head = document.createElement("div");
        head.className = "vbb-clip-head";
        const title = document.createElement("strong");
        title.className = "vbb-clip-title";
        title.textContent = formatVbbClipTitle(c, idx);
        head.appendChild(title);
        const metaText = formatVbbClipMeta(c, { mobile: isLikelyMobileBrowser() });
        if (metaText) {
          const meta = document.createElement("span");
          meta.className = "hint tight vbb-clip-meta";
          meta.textContent = metaText;
          head.appendChild(meta);
        }
        top.append(head, buildVbbClipActions(c, idx));
        row.appendChild(top);
        const progressBox = buildClipProgressDom();
        row.appendChild(progressBox);
        syncClipProgressDom(progressBox, c);
        const preview = buildVbbClipPreviewWrap(c, idx);
        if (preview) row.appendChild(preview);
        return row;
      }
  
      function toggleVbbClipPreview(idx) {
        const next = vbbPreviewIdx === idx ? -1 : idx;
        const prev = vbbPreviewIdx;
        vbbPreviewIdx = next;
        if (prev >= 0 && prev !== next) {
          vbbList?.querySelector(`[data-vbb-clip="${prev}"]`)?.querySelector(".vbb-clip-preview-wrap")?.remove();
          const prevBtn = vbbList?.querySelector(`[data-vbb-clip="${prev}"] .vbb-preview-btn`);
          if (prevBtn) prevBtn.textContent = "预览";
        }
        if (next < 0) return;
        const c = vbbClips[next];
        const row = vbbList?.querySelector(`[data-vbb-clip="${next}"]`);
        if (!row || !c?.gifBlob) return;
        row.querySelector(".vbb-clip-preview-wrap")?.remove();
        const preview = buildVbbClipPreviewWrap(c, next);
        if (preview) row.appendChild(preview);
        const btn = row.querySelector(".vbb-preview-btn");
        if (btn) btn.textContent = "收起预览";
      }
  
      function refreshVbbClipRow(idx) {
        const c = vbbClips[idx];
        const row = vbbList?.querySelector(`[data-vbb-clip="${idx}"]`);
        if (!c || !row) return;
        const title = row.querySelector(".vbb-clip-title");
        if (title) title.textContent = formatVbbClipTitle(c, idx);
        const head = row.querySelector(".vbb-clip-head");
        const metaText = formatVbbClipMeta(c, { mobile: isLikelyMobileBrowser() });
        let meta = row.querySelector(".vbb-clip-meta");
        if (metaText) {
          if (!meta && head) {
            meta = document.createElement("span");
            meta.className = "hint tight vbb-clip-meta";
            head.appendChild(meta);
          }
          if (meta) meta.textContent = metaText;
        } else if (meta) {
          meta.remove();
        }
        const top = row.querySelector(".vsplit-clip-top");
        const oldActions = row.querySelector(".vsplit-clip-top .btn-row");
        const nextActions = buildVbbClipActions(c, idx);
        if (oldActions) oldActions.replaceWith(nextActions);
        else if (top) top.appendChild(nextActions);
        syncClipProgressDom(row.querySelector(".vsplit-clip-progress"), c);
        syncVbbResultSummary();
        setVbbButtons();
      }
  
      function renderVbbResults() {
        if (!vbbList) return;
        const prevCount = vbbList.childElementCount;
        const blockWasHidden = Boolean(vbbResultBlock?.hidden);
        const pin = blockWasHidden || prevCount !== vbbClips.length;
        runVbbLayoutUpdate(() => {
          vbbList.innerHTML = "";
          syncVbbResultSummary();
          vbbClips.forEach((c, idx) => {
            vbbList.appendChild(buildVbbClipRow(c, idx));
          });
          setVbbButtons();
          if (vbbClips.some((c) => c.jobStatus === "pending" || c.jobStatus === "running")) startVbbWaitClock();
        }, { pin });
      }
  
      function clearVbb() {
        try {
          saveVbbEditDraftsSync();
        } catch (_) {}
        if (vbbBusy || vbbJobActiveEpoch) {
          forceAbortVbb({ silent: true });
        }
        vbbBusy = false;
        vbbJobActiveEpoch = 0;
        vbbLiveFfmpegPool = [];
        clearVbbPrecutClipCache();
        vbbNeedReselect = false;
        vbbSourceFile = null;
        vbbSourceContentSig = "";
        vbbSourceDraftOrigins = null;
        vbbBatchFiles = [];
        vbbEditBatchIdx = -1;
        vbbSingleEdit = null;
        vbbSingleSrcFps = 0;
        vbbSingleTimeline = null;
        vbbAnalysis = null;
        clearVbbResults();
        if (vbbObjectUrl) {
          URL.revokeObjectURL(vbbObjectUrl);
          vbbObjectUrl = "";
        }
        if (vbbVideo) {
          vbbVideo.pause?.();
          vbbVideo.removeAttribute("src");
          vbbVideo.load?.();
          vbbVideo.hidden = true;
          vbbVideo.controls = false;
        }
        syncVbbPreviewHint();
        clearVbbEditPreviewStyles();
        vbbEditSkipBusy = false;
        if (vbbFile) vbbFile.value = "";
        if (vbbAbort) vbbAbort.hidden = true;
        if (vbbPlan) vbbPlan.hidden = true;
        if (vbbPlanList) vbbPlanList.innerHTML = "";
        clearVbbMarks();
        clearTimeout(vbbSeekTimer);
        vbbSeekTimer = 0;
        vbbPendingSeek = null;
        flushVbbScrubSeek();
        setVbbProgress(false, 0, "");
        setError(vbbError, "");
        if (vbbMeta) vbbMeta.textContent = VBB_DEFAULT_META;
        renderVbbBatchList();
        syncVbbEditUi();
        resetVbbAbort();
        syncVbbWorkflowUi();
        setVbbButtons();
      }
  
      async function loadVbbFiles(fileList) {
        const files = [...(fileList || [])].filter(isLikelyVideoFile);
        if (!files.length) {
          setError(vbbError, "未识别为视频文件，请选择 MP4 / WebM / MOV 等格式");
          toast("未识别为视频文件");
          return;
        }
        // document capture + input change 会用同一批 File 投递两次；第二次会 clear 掉刚要恢复的草稿
        if (vbbIngestedFiles && files.length && files.every((f) => vbbIngestedFiles.has(f))) {
          return;
        }
        if (vbbIngestedFiles) files.forEach((f) => vbbIngestedFiles.add(f));
        if (files.length === 1) {
          await loadVbbFile(files[0]);
          return;
        }
        const loadEpoch = ++vbbLoadEpoch;
        clearVbb();
        vbbWorkflow = "single";
        syncVbbWorkflowUi();
        setError(vbbError, "");
        toast(`已选择 ${files.length} 个视频，仅本机处理，不会上传`);
        vbbLog(
          `[vbb] select batch n=${files.length} · ${files
            .slice(0, 8)
            .map((f) => `${f.name}:${Math.round((Number(f.size) || 0) / 1024)}KB`)
            .join(", ")}${files.length > 8 ? "…" : ""}`
        );
        const probed = [];
        for (const file of files) {
          if (loadEpoch !== vbbLoadEpoch) return;
          const item = await probeVbbVideoFile(file);
          ensureVbbItemEdit(item);
          probed.push(item);
        }
        if (loadEpoch !== vbbLoadEpoch) return;
        vbbBatchFiles = probed;
        for (const it of vbbBatchFiles) {
          try {
            await ensureVbbItemContentSig(it);
          } catch (_) {}
        }
        if (loadEpoch !== vbbLoadEpoch) return;
        const restored = restoreVbbEditDrafts(vbbBatchFiles);
        renderVbbBatchList();
        syncVbbBatchMeta();
        setVbbButtons();
        await selectVbbBatchItem(0, { force: true });
        if (loadEpoch !== vbbLoadEpoch) return;
        prefetchVbbVtrimEditor();
        toast(
          restored > 0
            ? `全部视频已就绪 · 已恢复 ${restored} 个草稿编辑 · 可再「一键黑盒」`
            : "全部视频已就绪 · 可逐个预览/打点或「编辑」，点 × 可移除，再「一键黑盒」"
        );
      }
  
      async function loadVbbFile(file) {
        if (!file) return;
        const loadEpoch = ++vbbLoadEpoch;
        const keepSession =
          vbbNeedReselect &&
          !vbbBusy &&
          Boolean(
            vbbAnalysis?.active ||
              vbbAnalysis?.clarity ||
              vbbAnalysis?.durationPlan ||
              vbbSingleEdit ||
              (typeof completeVbbMarks === "function" && completeVbbMarks().length) ||
              (vbbClips && vbbClips.length)
          );

        if (vbbMeta) vbbMeta.textContent = formatLocalPickMeta(file, "正在锁定本地副本…");
        const pinned = await pinLocalMediaFile(file, (ratio, text) => {
          if (vbbMeta) vbbMeta.textContent = formatLocalPickMeta(file, text || "锁定本地副本…");
        });
        if (loadEpoch !== vbbLoadEpoch) return;

        if (keepSession) {
          const oldUrl = vbbObjectUrl;
          vbbSourceFile = pinned;
          vbbObjectUrl = URL.createObjectURL(pinned);
          attachLocalVideoPreview(vbbVideo, vbbObjectUrl);
          await waitVideoMetadata(vbbVideo);
          if (loadEpoch !== vbbLoadEpoch) return;
          // 新预览挂好后再 revoke 旧 URL，避免中间态黑屏/读失败
          if (oldUrl && oldUrl !== vbbObjectUrl) {
            try {
              URL.revokeObjectURL(oldUrl);
            } catch (_) {}
          }
          vbbNeedReselect = false;
          setError(vbbError, "");
          if (vbbMeta) {
            const duration = Number(vbbVideo.duration) || 0;
            vbbMeta.textContent = formatLocalPickMeta(
              pinned,
              duration > 0
                ? `${duration.toFixed(1)}s · ${vbbVideo.videoWidth}×${vbbVideo.videoHeight}`
                : "已重新锁定"
            );
          }
          setVbbButtons();
          toast("已重新锁定视频，可继续「一键黑盒」/「按方案生成」");
          return;
        }

        clearVbb();
        vbbBatchFiles = [];
        vbbEditBatchIdx = -1;
        renderVbbBatchList();
        vbbSourceFile = pinned;
        vbbNeedReselect = false;
        setError(vbbError, "");
        if (vbbMeta) vbbMeta.textContent = formatLocalPickMeta(pinned, "正在读取时长…");
        toast("已选择，仅本机处理，不会上传");
        vbbObjectUrl = URL.createObjectURL(pinned);
        attachLocalVideoPreview(vbbVideo, vbbObjectUrl);
        await waitVideoMetadata(vbbVideo);
        if (loadEpoch !== vbbLoadEpoch) return;
        const duration = Number(vbbVideo.duration) || 0;
        if (!(duration > 0) || !vbbVideo.videoWidth) throw new Error("视频时长或尺寸无效");
        if (duration < VBB_MIN_SPAN) throw new Error(`视频太短，至少约 ${VBB_MIN_SPAN} 秒`);
        vbbSingleEdit = makeVbbEditState(duration, vbbVideo.videoWidth, vbbVideo.videoHeight);
        let restored = 0;
        {
          const probe = {
            file: pinned,
            duration,
            srcW: vbbVideo.videoWidth,
            srcH: vbbVideo.videoHeight,
            edit: vbbSingleEdit,
            marks: [],
          };
          try {
            probe.contentSig = await vbbFileContentSig(pinned);
            if (probe.contentSig) vbbSourceContentSig = probe.contentSig;
          } catch (_) {}
          if (loadEpoch !== vbbLoadEpoch) return;
          restored = restoreVbbEditDrafts([probe]);
          if (restored > 0) {
            vbbSingleEdit = probe.edit;
            if (Array.isArray(probe.marks) && probe.marks.length) vbbMarks = probe.marks.slice();
            if (probe.draftStart != null) vbbDraftStart = probe.draftStart;
            if (probe.contentSig) vbbSourceContentSig = probe.contentSig;
            vbbSourceDraftOrigins = probe.draftOrigins || null;
          } else {
            vbbSourceDraftOrigins = null;
          }
        }
        // 外预览与 GIF 共用采样表（删中间接点半开窗）
        try {
          await ensureVbbSourceTimeline(
            {
              file: pinned,
              duration,
              srcW: vbbVideo.videoWidth,
              srcH: vbbVideo.videoHeight,
              edit: vbbSingleEdit,
            },
            vbbVideo
          );
        } catch (_) {}
        if (vbbMeta) {
          vbbMeta.textContent = formatLocalPickMeta(
            pinned,
            `${duration.toFixed(1)}s · ${vbbVideo.videoWidth}×${vbbVideo.videoHeight}`
          );
        }
        if (isVbbManualMode() && duration >= VBB_LONG_VIDEO_SEC) {
          toast("长视频手动打点：拖动时自动暂停，建议少播放；也可先在「视频切分」打点");
        }
        syncVbbScrubFromVideo();
        syncVbbWorkflowUi();
        syncVbbEditUi();
        syncVbbEditPreview();
        if (restored > 0 && !isVbbManualMode()) {
          const encodeKeeps = vbbKeepRangesForEncode(
            vbbSingleEdit,
            duration,
            vbbSingleTimeline,
            pinned
          );
          const seekTo = encodeKeeps.length
            ? vbbKeepHeadSeekSec(
                encodeKeeps,
                vbbSingleTimeline,
                vbbSingleEdit?.srcFps || vbbSingleSrcFps
              )
            : Number(vbbSingleEdit?.trimStart) || 0;
          applyVbbSeek(seekTo, {
            keepPlaying: false,
          });
          enforceVbbEditPlaybackWindow();
        }
        setVbbButtons();
        prefetchVbbVtrimEditor();
        toast(
          restored > 0
            ? "已恢复上次编辑 · 可继续改或「一键黑盒」"
            : vbbWorkflow === "single"
              ? "视频已就绪 · 可点「编辑」裁时长/画面，再「一键黑盒」"
              : "视频已就绪，点「一键黑盒」即可"
        );
      }
  
      async function runVbbManualBlackbox() {
        if (!vbbSourceFile || !vbbVideo?.src || vbbBusy) return;
        const ranges = computeVbbManualRanges();
        const srcW = vbbVideo.videoWidth || 0;
        const srcH = vbbVideo.videoHeight || 0;
        // 开跑前落盘：中途失败/刷新仍能恢复打点
        try {
          saveVbbEditDraftsSync();
        } catch (_) {}
        const jobEpoch = beginVbbJob();
        setVbbButtons();
        if (vbbAbort) vbbAbort.hidden = false;
        setError(vbbError, "");
        clearVbbResults();
        vbbClips = ranges.map((r) => ({
          start: r.start,
          span: r.span,
          srcW,
          srcH,
          gifBlob: null,
          gifUrl: "",
          gifNote: "",
          gifDuration: 0,
          error: "",
          ...vbbPendingJobFields(),
        }));
        renderVbbResults();
        if (vbbClips.length) {
          setVbbClipJob(0, { status: "running", progress: 0.01, text: "①准备编码器…" });
        }
        try {
          await prewarmFfmpegEngine().catch(() => {});
          const fileBytes = vbbSourceFile?.size || 0;
          const hugeFile = fileBytes >= 120 * 1024 * 1024;
          const mobile = isLikelyMobileBrowser();
          if (mobile && (hugeFile || ranges.some((r) => r.span >= 90))) {
            toast("长片段在手机上易内存不足，建议每段控制在 30s 内或用电脑");
          }
          if (hugeFile || ranges.length >= 4) {
            try {
              const ff = await getFfmpegInstance();
              await ensureFfmpegInputWritten(ff, vbbSourceFile, () => {});
            } catch (_) {}
          }
          const vbbCrop = await vbbResolveCrop(
            vbbSourceFile,
            srcW,
            srcH,
            Number(vbbVideo?.duration) || 0
          );
          let singleSrcFps =
            Number(vbbSingleEdit?.srcFps) ||
            Number(getActiveVbbEditItem()?.srcFps) ||
            Number(vbbSingleSrcFps) ||
            0;
          if (!(singleSrcFps >= 5) && typeof detectSourceFps === "function" && vbbSourceFile) {
            singleSrcFps = Number(await detectSourceFps(vbbSourceFile).catch(() => 0)) || 0;
          }
          const singleMeta = buildVbbFeatureMeta({
            srcW,
            srcH,
            srcFps: singleSrcFps,
            fileBytes: vbbSourceFile?.size || 0,
            qualityFirst: vbbQualityFirstOn(),
            crop: vbbCrop,
          });
          const duration = Number(vbbVideo?.duration) || 0;
          if (typeof vbbEnsureSchemeReady === "function") await vbbEnsureSchemeReady();
          for (let i = 0; i < ranges.length; i++) {
            if (abortVbb) throw new Error("已取消");
            const r = ranges[i];
            const reuse = resolveVbbSegmentReuse(
              ranges,
              i,
              null,
              "blackbox",
              vbbSpeedFactorForSpan(r.span),
              singleMeta
            );
            const seedReuse = vbbTrackSeedReuse(reuse.fromCache);
            setVbbClipJob(i, { status: "running", progress: 0.02, text: formatVbbJobStage("准备编码…") });
            setVbbProgress(true, i / ranges.length, vbbClipProgressLine(i, ranges.length, { reuse: seedReuse.on() }), {
              sub: `${formatVbbClock(r.start)}–${formatVbbClock(r.start + r.span)}`,
              busy: true,
            });
            // 打点窗：与编辑同路校准导出；失败 prepare 内回退秒切
            const prepared = await prepareVbbEncodeSource(
              vbbSourceFile,
              null,
              srcW,
              srcH,
              duration,
              {
                fromMark: true,
                startSec: r.start,
                span: r.span,
                srcFps: singleSrcFps,
                onProgress: (local, text) => {
                  const p = (i + Math.min(0.12, Number(local) || 0) * 0.12) / ranges.length;
                  const stage = bumpVbbEncodeProgress(
                    p,
                    vbbClipProgressLine(i, ranges.length, { reuse: seedReuse.on() }),
                    text || "按预览对齐…"
                  );
                  setVbbClipJob(i, {
                    status: "running",
                    progress: Math.min(0.12, 0.02 + Math.min(0.1, Number(local) || 0) * 0.1),
                    text: stage,
                  });
                },
              }
            );
            if (abortVbb) throw new Error("已取消");
            // 结果卡仍显示打点起点（prepared.startSec 常为 0）
            vbbClips[i].start = r.start;
            vbbClips[i].span = prepared.span;
            const encoded = await encodeBlackboxClip({
              file: prepared.file,
              startSec: prepared.startSec,
              span: prepared.span,
              srcW: prepared.srcW,
              srcH: prepared.srcH,
              qualityFirst: vbbQualityFirstOn(),
              isAborted: () => abortVbb,
              seed: reuse.seed || undefined,
              speedLimitSec: vbbSpeedLimitSec(),
              crop: vbbCrop,
              forceAccurateCut: Boolean(prepared.cutNote) || prepared.startSec > 0.05,
              keepAligned: true,
              exportedEdit: Boolean(prepared.exportedEdit),
              exactKeepFrames: Boolean(prepared.exportedEdit) || prepared.startSec <= 0.0005,
              segmentSpans: prepared.segmentSpans,
              srcFps: singleSrcFps,
              onProgress: (local, text) => {
                seedReuse.see(text);
                const p = (i + Math.min(0.98, 0.12 + Math.min(0.86, Number(local) || 0) * 0.86)) / ranges.length;
                const stage = bumpVbbEncodeProgress(p, vbbClipProgressLine(i, ranges.length, { reuse: seedReuse.on() }), text);
                setVbbClipJob(i, {
                  status: "running",
                  progress: Math.min(0.98, 0.12 + Math.min(0.86, Number(local) || 0) * 0.86),
                  text: stage,
                });
              },
            });
            if (abortVbb) throw new Error("已取消");
            applyVbbClipEncoded(
              vbbClips[i],
              encoded,
              [
                ...(vbbEncodeUsedSeed(encoded) ? ["沿用方案"] : []),
                ...(prepared.cutNote ? [prepared.cutNote] : []),
                ...(vbbCrop ? ["去色边"] : []),
              ].filter(Boolean)
            );
            if (vbbClips[i].error || !vbbClips[i].gifBlob) {
              setVbbClipJob(i, { status: "error", progress: 1, text: "失败" });
              refreshVbbClipRow(i);
              await releaseVbbEncodeHeapAfterClip({
                serial: true,
                recycleFfmpeg: mobile,
                clearInput: mobile,
                restMs: mobile ? 200 : 16,
                prewarm: mobile && i < ranges.length - 1,
                label: "失败后清理 · 准备下一段…",
              });
              continue;
            }
            saveVbbSpanScheme(
              r.span,
              snapshotVbbEncodeSeed(encoded, {
                srcW,
                srcH,
                effW: singleMeta.effW,
                effH: singleMeta.effH,
                srcFps: singleSrcFps || Number(encoded.srcFps) || 0,
                fileBytes: singleMeta.fileBytes,
                qualityFirst: singleMeta.qualityFirst,
              }),
              "blackbox"
            );
            setVbbClipJob(i, { status: "done", progress: 1, text: "完成" });
            notifyVbbProgress(i, ranges.length);
            maybeAutoDownloadVbbGif(vbbClips[i], i);
            refreshVbbClipRow(i);
            const moreMarks = i < ranges.length - 1 && !abortVbb;
            await releaseVbbEncodeHeapAfterClip({
              serial: true,
              recycleFfmpeg: mobile,
              clearInput: mobile,
              restMs: mobile ? (hugeFile ? 300 : 180) : 16,
              prewarm: mobile && moreMarks,
              label: moreMarks ? (mobile ? "重建编码器 · 准备下一段…" : "清试算缓存…") : "",
            });
          }
          const allOk = vbbClips.length > 0 && vbbClips.every((c) => Boolean(c?.gifBlob));
          if (allOk) {
            markVbbFileDraftConsumed(vbbSourceFile, vbbSingleEdit, vbbMarks, vbbDraftStart);
            try {
              saveVbbEditDraftsSync({ pruneSession: true });
            } catch (_) {}
          } else {
            try {
              saveVbbEditDraftsSync();
            } catch (_) {}
          }
          setVbbProgress(true, 1, `完成 · ${ranges.length} 段`);
          toast(
            isVbbAutoDlEachEnabled()
              ? `已完成 ${ranges.length} 段 · 已逐个自动下载`
              : `已完成 ${ranges.length} 段 · 可逐条下载或打包`
          );
        } catch (err) {
          if (String(err?.message) !== "已取消") {
            markVbbNeedReselect(err);
            setError(vbbError, vbbFriendlyErr(err));
            try {
              saveVbbEditDraftsSync();
            } catch (_) {}
          } else toastVbbCancelled();
          setVbbProgress(false, 0, "");
        } finally {
          try {
            saveVbbEditDraftsSync();
          } catch (_) {}
          finishVbbJob(jobEpoch);
        }
      }
  
      // 目标时长（秒）：0=不压缩时长；源更长则加速到该时长内
      function vbbSpeedLimitSec() {
        try {
          if (!$("#vbb-speed-limit")?.checked) return 0;
          const sec = Number($("#vbb-speed-sec")?.value);
          if (!(sec > 0)) return 0;
          return Math.max(3, Math.min(120, sec));
        } catch (_) {
          return 0;
        }
      }

      /** 完成通知：按范围设置决定「每个」还是「仅全部完成」 */
      function notifyVbbProgress(index, total) {
        try {
          DN.unlockAudio?.(); // 长任务后音频常被挂起，响前再解锁一次
          if (DN.scope?.() === "done") {
            if (Number(index) >= Number(total) - 1) DN.notifyDone?.();
          } else {
            DN.notifyDone?.();
          }
        } catch (_) {}
      }

      /** 处理期间防息屏 + 首次点击解锁提示音，结束后释放 */
      function withVbbWake(fn) {
        try { DN.unlockAudio?.(); } catch (_) {}
        try { DN.acquire?.(); } catch (_) {}
        return Promise.resolve()
          .then(fn)
          .finally(() => {
            try { DN.release?.(); } catch (_) {}
          });
      }

      // ---- 自动裁剪纯色边框（视频版「去色边」） ----
      const vbbCropCache = new Map();
      /** 去色边失败原因（给用户可见提示）；成功则清空 */
      let vbbCropFailReason = "";

      function vbbAutoCropEnabled() {
        const el = $("#vbb-auto-crop");
        if (el) return Boolean(el.checked);
        // DOM 未挂上时仍认 localStorage（手机懒加载/面板重建时避免误关）
        try {
          return localStorage.getItem("devtools-vbb-auto-crop") !== "0";
        } catch (_) {
          return true;
        }
      }

      function vbbColorsNear(a, b, tol) {
        return Math.abs(a.r - b.r) <= tol && Math.abs(a.g - b.g) <= tol && Math.abs(a.b - b.b) <= tol;
      }

      /** 从一帧里估算边框，返回保留区域（不含边框）；无边则 null。
       *  两套策略：
       *  1) 上下 letterbox：按暗像素占比吃边（允许字幕噪点）
       *  2) 左右 pillarbox：仅平坦纯黑（夜景暗内容不误裁）
       *  3) 非暗纯色边（白/灰/绿…）：严纯度，防雾气误裁
       *  单边 ≤25%；暗边映射不回退并多吃 1px；非暗边回退 1px。
       *  各边独立（仅左右 / 仅上下 / 三边 / 四边均可）。
       *  与 tools/lib/vbb-auto-crop.js 同步（v14）。 */
      function detectFrameContentRect(img, tol) {
        const w = img.width;
        const h = img.height;
        const data = img.data;
        const px = (x, y) => {
          const i = (y * w + x) * 4;
          return { r: data[i], g: data[i + 1], b: data[i + 2] };
        };
        const near = (a, b) =>
          Math.abs(a.r - b.r) <= tol && Math.abs(a.g - b.g) <= tol && Math.abs(a.b - b.b) <= tol;
        const OUTLIER_RATIO = 0.012;
        /** 暗边：通道峰值 ≤32 算暗像素 */
        const DARK_CH = 32;
        const DARK_RATIO = 0.9;
        const DARK_EDGE_AVG = 36;
        const SOFT_CH = 48;
        const SOFT_RATIO = 0.82;
        const MAX_SIDE_RATIO = 0.25;
        const lineStats = (get, n) => {
          let r = 0;
          let g = 0;
          let b = 0;
          let dark = 0;
          let soft = 0;
          const cols = [];
          for (let i = 0; i < n; i++) {
            const p = get(i);
            cols.push(p);
            r += p.r;
            g += p.g;
            b += p.b;
            const mx = Math.max(p.r, p.g, p.b);
            if (mx <= DARK_CH) dark += 1;
            if (mx <= SOFT_CH) soft += 1;
          }
          const avg = { r: r / n, g: g / n, b: b / n };
          const limit = Math.max(1, Math.floor(n * OUTLIER_RATIO));
          let bad = 0;
          let maxDev = 0;
          for (let i = 0; i < n; i++) {
            const p = cols[i];
            const dr = Math.abs(p.r - avg.r);
            const dg = Math.abs(p.g - avg.g);
            const db = Math.abs(p.b - avg.b);
            maxDev = Math.max(maxDev, dr, dg, db);
            if (!near(p, avg)) bad += 1;
          }
          return {
            avg,
            pure: bad <= limit && maxDev <= tol + 6,
            darkRatio: dark / n,
            softRatio: soft / n,
            avgMax: Math.max(avg.r, avg.g, avg.b),
            maxDev,
          };
        };
        /** 左右：平坦纯黑才认 pillarbox（夜景暗内容不误裁） */
        const isFlatBlackBar = (st) => st.avgMax <= 14 && st.darkRatio >= 0.96 && st.pure;
        const isStillFlatBlack = (st) =>
          (st.avgMax <= 16 && st.darkRatio >= 0.94 && st.pure) ||
          (st.avgMax <= 12 && st.darkRatio >= 0.97);
        /** 上下 letterbox：允许底条字幕噪点 */
        const isLetterboxRow = (st) =>
          (st.avgMax <= 14 && st.darkRatio >= 0.92) || (st.avgMax <= 8 && st.darkRatio >= 0.85);
        const isStillLetterbox = (st) =>
          (st.avgMax <= 18 && st.darkRatio >= 0.9) || (st.avgMax <= 12 && st.darkRatio >= 0.82);
        const rowAt = (y) => (i) => px(i, y);
        const colAt = (x) => (i) => px(x, i);
        /** 从一边往里扫，返回裁掉的像素数 + 是否走了暗边模式 */
        const scanSide = (isCol, fromStart, maxN) => {
          const length = isCol ? h : w;
          const span = isCol ? w : h;
          const lineAt = isCol ? colAt : rowAt;
          const edgeIdx = fromStart ? 0 : span - 1;
          const st0 = lineStats(lineAt(edgeIdx), length);
          const darkStart = isCol ? isFlatBlackBar(st0) : isLetterboxRow(st0);
          if (darkStart) {
            let trim = 0;
            let idx = edgeIdx;
            while (trim < maxN) {
              const st = lineStats(lineAt(idx), length);
              const keep = isCol ? isStillFlatBlack(st) : isStillLetterbox(st);
              if (keep) {
                trim += 1;
                idx = fromStart ? idx + 1 : idx - 1;
                continue;
              }
              break;
            }
            // 宁可留一丝边，也不裁进有画面像素（映射阶段再补吃暗边）
            return { trim, dark: true };
          }
          if (st0.pure) {
            const c0 = st0.avg;
            let trim = 0;
            let idx = edgeIdx;
            while (trim < maxN) {
              const st = lineStats(lineAt(idx), length);
              if (!st.pure || !near(st.avg, c0)) break;
              trim += 1;
              idx = fromStart ? idx + 1 : idx - 1;
            }
            // 整幅近纯色：扫到 max 仍同色 → 不是色边
            if (trim >= maxN) return { trim: 0, dark: false };
            if (trim > 0) {
              const stStop = lineStats(lineAt(idx), length);
              if (stStop.pure && near(stStop.avg, c0)) return { trim: 0, dark: false };
            }
            return { trim, dark: false };
          }
          return { trim: 0, dark: false };
        };
        const maxTop = Math.floor(h * MAX_SIDE_RATIO);
        const maxBottom = Math.floor(h * MAX_SIDE_RATIO);
        const maxLeft = Math.floor(w * MAX_SIDE_RATIO);
        const maxRight = Math.floor(w * MAX_SIDE_RATIO);
        const leftScan = scanSide(true, true, maxLeft);
        const rightScan = scanSide(true, false, maxRight);
        const topScan = scanSide(false, true, maxTop);
        const bottomScan = scanSide(false, false, maxBottom);
        const left = leftScan.trim;
        const top = topScan.trim;
        const right = w - 1 - rightScan.trim;
        const bottom = h - 1 - bottomScan.trim;
        if (right <= left || bottom <= top) return null;
        if (top === 0 && left === 0 && right === w - 1 && bottom === h - 1) return null;
        return {
          left,
          top,
          right,
          bottom,
          w,
          h,
          darkLeft: leftScan.dark && left > 0,
          darkRight: rightScan.dark && rightScan.trim > 0,
          darkTop: topScan.dark && top > 0,
          darkBottom: bottomScan.dark && bottomScan.trim > 0,
        };
      }

      /** 缩略内容框 → 源分辨率 crop；与 tools/lib/vbb-auto-crop.js mapThumbCropToSource 对齐 */
      function mapAccToSourceCrop(acc, vw, vh) {
        if (!acc || !(vw > 0) || !(vh > 0)) return null;
        const sx = vw / acc.w;
        const sy = vh / acc.h;
        let x = acc.left > 0 ? Math.max(0, Math.ceil(acc.left * sx)) : 0;
        let y = acc.top > 0 ? Math.max(0, Math.ceil(acc.top * sy)) : 0;
        let x2 = Math.min(vw, Math.floor((acc.right + 1) * sx));
        let y2 = Math.min(vh, Math.floor((acc.bottom + 1) * sy));
        // 非暗边回退 1px 保画面；暗边不回退并多吃 1px，清发丝黑线/底条
        if (x > 0 && !acc.darkLeft) x -= 1;
        if (y > 0 && !acc.darkTop) y -= 1;
        if (x2 < vw && !acc.darkRight) x2 += 1;
        if (y2 < vh && !acc.darkBottom) y2 += 1;
        if (acc.darkLeft && x > 0) x = Math.min(vw - 8, x + 1);
        if (acc.darkTop && y > 0) y = Math.min(vh - 8, y + 1);
        if (acc.darkRight && x2 < vw) x2 = Math.max(x + 8, x2 - 1);
        if (acc.darkBottom && y2 < vh) y2 = Math.max(y + 8, y2 - 1);
        let w = x2 - x;
        let h = y2 - y;
        if (x + w > vw) w = vw - x;
        if (y + h > vh) h = vh - y;
        if (w >= 8 && h >= 8 && (w < vw - 2 || h < vh - 2)) return { x, y, w, h };
        return null;
      }

      function fullFrameContentRect(w, h) {
        return {
          left: 0,
          top: 0,
          right: Math.max(0, w - 1),
          bottom: Math.max(0, h - 1),
          w,
          h,
          darkLeft: false,
          darkRight: false,
          darkTop: false,
          darkBottom: false,
        };
      }

      /** 多帧合并（与 lib/vbb-auto-crop.mergeContentRects 对齐）：该边全体有色边才裁 */
      function mergeCropRects(rects) {
        const list = (rects || []).filter((r) => r && r.w > 0 && r.h > 0);
        if (!list.length) return null;
        const w = list[0].w;
        const h = list[0].h;
        const n = list.length;
        const sideTrim = (trimOf, darkFlag) => {
          const allTrims = [];
          let darkN = 0;
          for (const r of list) {
            const t = Math.max(0, trimOf(r) | 0);
            allTrims.push(t);
            if (r[darkFlag] && t > 0) darkN += 1;
          }
          const trim = Math.min(...allTrims);
          return { trim, dark: trim > 0 && darkN === n };
        };
        const leftS = sideTrim((r) => r.left, "darkLeft");
        const topS = sideTrim((r) => r.top, "darkTop");
        const rightS = sideTrim((r) => r.w - 1 - r.right, "darkRight");
        const bottomS = sideTrim((r) => r.h - 1 - r.bottom, "darkBottom");
        const L = leftS.trim;
        const T = topS.trim;
        const Rt = rightS.trim;
        const Bt = bottomS.trim;
        if (L === 0 && T === 0 && Rt === 0 && Bt === 0) return null;
        const right = w - 1 - Rt;
        const bottom = h - 1 - Bt;
        if (right <= L || bottom <= T) return null;
        return {
          left: L,
          top: T,
          right,
          bottom,
          w,
          h,
          darkLeft: leftS.dark && L > 0,
          darkRight: rightS.dark && Rt > 0,
          darkTop: topS.dark && T > 0,
          darkBottom: bottomS.dark && Bt > 0,
        };
      }

      /** 抽帧失败时常整幅近黑；不当作有效边框样本 */
      function frameLooksDecoded(imgData) {
        const data = imgData?.data;
        if (!data || data.length < 16) return false;
        const nPix = data.length >> 2;
        const step = Math.max(1, Math.floor(nPix / 2500));
        let dark = 0;
        let n = 0;
        let maxCh = 0;
        for (let p = 0; p < nPix; p += step) {
          const i = p * 4;
          const mx = Math.max(data[i], data[i + 1], data[i + 2]);
          maxCh = Math.max(maxCh, mx);
          if (mx <= 8) dark += 1;
          n += 1;
        }
        if (!(n > 0)) return false;
        // 几乎全黑且峰值也不亮 → 未解码/seek 失败
        if (dark / n >= 0.97 && maxCh <= 16) return false;
        return true;
      }

      /** 起 / 中 / 末三取样（与 lib/vbb-auto-crop.cropSampleMarks 对齐） */
      function cropSampleMarks(dur) {
        const d = Number(dur) || 0;
        if (!(d > 0.2)) return [0];
        const start = Math.min(0.08, Math.max(0, d * 0.02));
        const mid = d * 0.5;
        const end = Math.max(start + 0.05, d - Math.min(0.12, Math.max(0.04, d * 0.04)));
        const marks = [start, mid, end];
        const out = [];
        for (const t of marks) {
          const clamped = Math.min(Math.max(0, t), Math.max(0, d - 0.02));
          if (!out.length || Math.abs(out[out.length - 1] - clamped) >= 0.04) out.push(clamped);
        }
        return out.length ? out : [0];
      }

      async function unlockVideoForSeek(v) {
        try {
          v.muted = true;
          const p = v.play();
          if (p && typeof p.then === "function") await p.catch(() => {});
          try {
            v.pause();
          } catch (_) {}
        } catch (_) {}
      }

      async function seekVideoEl(v, t) {
        const target = Math.max(0, Number(t) || 0);
        if (Math.abs((Number(v.currentTime) || 0) - target) < 0.02) return true;
        let ok = false;
        await new Promise((resolve) => {
          const to = setTimeout(() => resolve(), 5000);
          const onSeeked = () => {
            ok = true;
            clearTimeout(to);
            v.removeEventListener("seeked", onSeeked);
            resolve();
          };
          v.addEventListener("seeked", onSeeked);
          try {
            v.currentTime = target;
          } catch (_) {
            clearTimeout(to);
            v.removeEventListener("seeked", onSeeked);
            resolve();
          }
        });
        return ok || Math.abs((Number(v.currentTime) || 0) - target) < 0.35;
      }

      /** 从已就绪的 video 元素采样并映射 crop */
      async function sampleCropFromVideoEl(v, vw, vh) {
        if (!v || !(vw >= 16) || !(vh >= 16)) return null;
        await unlockVideoForSeek(v);
        const cw = Math.min(960, vw);
        const ch = Math.max(1, Math.round(vh * (cw / vw)));
        const canvas = document.createElement("canvas");
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return null;
        ctx.imageSmoothingEnabled = false;
        const dur = Number.isFinite(v.duration) ? v.duration : 0;
        const samples = [];
        let decoded = 0;
        for (const t of cropSampleMarks(dur)) {
          await seekVideoEl(v, t);
          try {
            ctx.drawImage(v, 0, 0, cw, ch);
          } catch (_) {
            continue;
          }
          const img = ctx.getImageData(0, 0, cw, ch);
          if (!frameLooksDecoded(img)) continue;
          decoded += 1;
          // 无边也记整幅样本，避免「仅片头有边」被当成全程边框
          samples.push(detectFrameContentRect(img, 14) || fullFrameContentRect(cw, ch));
        }
        if (!(decoded > 0)) return { crop: null, reason: "html5-blank" };
        const acc = mergeCropRects(samples);
        if (!acc) return { crop: null, reason: "html5-no-border" };
        const crop = mapAccToSourceCrop(acc, vw, vh);
        return { crop, reason: crop ? "" : "html5-map-empty", acc };
      }

      /** 手机 HTML5 seek 常失败：用已加载的 ffmpeg.wasm 抽 RGBA 帧（与编码同引擎） */
      async function detectVideoCropViaFfmpeg(file, vw, vh, dur) {
        if (!file || typeof getFfmpegInstance !== "function") return null;
        if (!(vw >= 16) || !(vh >= 16)) return null;
        const ffmpeg = await getFfmpegInstance(() => {});
        if (!ffmpeg) return null;
        const inName = await ensureFfmpegInputWritten(ffmpeg, file, () => {});
        const cw = Math.min(960, vw);
        const ch = Math.max(1, Math.round(vh * (cw / vw)));
        // 偶数尺寸，避免部分 wasm scale 异常
        const outW = Math.max(2, cw - (cw % 2));
        const outH = Math.max(2, ch - (ch % 2));
        const samples = [];
        for (const t of cropSampleMarks(dur)) {
          const rawName = `vbb-crop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}.rgba`;
          const args = [
            "-ss",
            String(Math.max(0, t)),
            "-i",
            inName,
            "-frames:v",
            "1",
            "-vf",
            `scale=${outW}:${outH}:flags=neighbor`,
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgba",
            "-y",
            rawName,
          ];
          const code = await ffmpeg.exec(args).catch(() => 1);
          if (code !== 0) {
            try {
              await ffmpeg.deleteFile(rawName);
            } catch (_) {}
            continue;
          }
          let data;
          try {
            data = await ffmpeg.readFile(rawName);
          } catch (_) {
            continue;
          } finally {
            try {
              await ffmpeg.deleteFile(rawName);
            } catch (_) {}
          }
          const u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
          const need = outW * outH * 4;
          if (u8.byteLength < need) continue;
          const img = {
            width: outW,
            height: outH,
            data: new Uint8ClampedArray(u8.buffer, u8.byteOffset, need),
          };
          if (!frameLooksDecoded(img)) continue;
          samples.push(detectFrameContentRect(img, 14) || fullFrameContentRect(outW, outH));
        }
        const acc = mergeCropRects(samples);
        if (!acc) return null;
        return mapAccToSourceCrop(acc, vw, vh);
      }

      /**
       * 起/中/末三取样，各边取最小裁量；手机优先预览 video + ffmpeg 回退。
       * v14：三帧该边都有色边才裁；左右仅平坦纯黑；无边帧记整幅；单边～四边独立。
       */
      async function detectVideoCrop(file, hintW, hintH, hintDur) {
        if (!file) return null;
        const cacheKey = `v14|${file.name}|${file.size}|${file.lastModified || 0}`;
        if (vbbCropCache.has(cacheKey)) return vbbCropCache.get(cacheKey);
        let result = null;
        let failReason = "";
        const forceHtml5Fail = (() => {
          try {
            if (typeof window !== "undefined" && window.__VBB_FORCE_CROP_HTML5_FAIL) return true;
            return localStorage.getItem("devtools-vbb-force-crop-html5-fail") === "1";
          } catch (_) {
            return false;
          }
        })();

        const tryHtml5 = async () => {
          if (forceHtml5Fail) return { crop: null, reason: "forced-html5-fail" };
          // 1) 已挂载的预览（手机上通常已解码，比新建 video 可靠）
          if (
            vbbVideo &&
            vbbSourceFile === file &&
            (vbbVideo.videoWidth || 0) >= 16 &&
            (vbbVideo.videoHeight || 0) >= 16
          ) {
            const fromPreview = await sampleCropFromVideoEl(
              vbbVideo,
              vbbVideo.videoWidth,
              vbbVideo.videoHeight
            );
            if (fromPreview?.crop) return fromPreview;
            if (fromPreview?.reason) failReason = fromPreview.reason;
          }
          // 2) 独立 video 元素（批量/无预览）
          const url = URL.createObjectURL(file);
          const v = document.createElement("video");
          v.muted = true;
          v.playsInline = true;
          v.setAttribute("playsinline", "");
          v.setAttribute("webkit-playsinline", "");
          v.preload = "auto";
          v.src = url;
          try {
            await new Promise((resolve, reject) => {
              const to = setTimeout(() => reject(new Error("读取视频超时")), 20000);
              const done = () => {
                clearTimeout(to);
                resolve();
              };
              v.onloadeddata = done;
              v.onloadedmetadata = () => {
                if ((v.videoWidth || 0) >= 16) done();
              };
              v.onerror = () => {
                clearTimeout(to);
                reject(new Error("无法读取视频"));
              };
            });
            await unlockVideoForSeek(v);
            let vw = v.videoWidth || 0;
            let vh = v.videoHeight || 0;
            if (vw < 16 || vh < 16) {
              vw = Number(hintW) || 0;
              vh = Number(hintH) || 0;
            }
            if (vw < 16 || vh < 16) return { crop: null, reason: "html5-no-size" };
            return await sampleCropFromVideoEl(v, vw, vh);
          } finally {
            try {
              URL.revokeObjectURL(url);
            } catch (_) {}
            try {
              v.removeAttribute("src");
              v.load();
            } catch (_) {}
          }
        };

        try {
          const html5 = await tryHtml5();
          if (html5?.crop) {
            result = html5.crop;
            vbbLog(
              `[vbb-crop] html5 ${hintW || "?"}x${hintH || "?"} → crop=${result.w}x${result.h}+${result.x}+${result.y}`
            );
          } else if (html5?.reason) {
            failReason = html5.reason;
          }
        } catch (err) {
          failReason = `html5:${err?.message || err || "error"}`;
          vbbLog(`[vbb-crop] html5 fail: ${failReason}`);
        }

        if (!result) {
          const vw = Number(hintW) || (vbbVideo && vbbSourceFile === file ? vbbVideo.videoWidth : 0) || 0;
          const vh = Number(hintH) || (vbbVideo && vbbSourceFile === file ? vbbVideo.videoHeight : 0) || 0;
          const dur =
            Number(hintDur) ||
            (vbbVideo && vbbSourceFile === file && Number.isFinite(vbbVideo.duration) ? vbbVideo.duration : 0) ||
            0;
          try {
            const ffCrop = await detectVideoCropViaFfmpeg(file, vw, vh, dur);
            if (ffCrop) {
              result = ffCrop;
              failReason = "";
              vbbLog(
                `[vbb-crop] ffmpeg-fallback ${vw}x${vh} → crop=${result.w}x${result.h}+${result.x}+${result.y}` +
                  (forceHtml5Fail ? " ·forcedHtml5Fail" : "")
              );
            } else if (!failReason) {
              failReason = "ffmpeg-no-crop";
            }
          } catch (err) {
            failReason = failReason || `ffmpeg:${err?.message || err || "error"}`;
            vbbLog(`[vbb-crop] ffmpeg fail: ${failReason}`);
          }
        }

        if (result) {
          vbbLog(
            `[vbb-crop] ${hintW || result.w} → final crop=${result.w}x${result.h}+${result.x}+${result.y}（L${result.x}/R${(Number(hintW) || 0) - result.x - result.w}）`
          );
        }
        vbbCropFailReason = result ? "" : failReason || "unknown";
        vbbCropCache.set(cacheKey, result);
        return result;
      }

      /** 按开关取裁剪矩形（关闭时 null）；失败时留下可见提示 */
      async function vbbResolveCrop(file, hintW, hintH, hintDur) {
        vbbCropFailReason = "";
        if (!vbbAutoCropEnabled()) return null;
        let crop = null;
        try {
          crop = await detectVideoCrop(file, hintW, hintH, hintDur);
        } catch (err) {
          vbbCropFailReason = `detect:${err?.message || err || "error"}`;
          crop = null;
        }
        if (!crop) {
          const why = vbbCropFailReason || "未检出边框";
          vbbLog(`[vbb-crop] 开关开着但未得到 crop：${why}`);
          try {
            toast(`去色边未生效：${why}（成片可能仍有黑边）`);
          } catch (_) {}
        }
        return crop;
      }

      /**
       * 拼接中间片帧率：保留片源帧率（常见 25/30），不要压成黑盒主档 20。
       * 旧逻辑 blackboxPrimaryFps(总时长) 会把 25fps 源抽成 20 → 预览/GIF 都「一顿一顿」。
       * 抽到黑盒目标帧率只在转 GIF 时做一次。
       */
      async function resolveVbbMergeFps(items) {
        let maxFps = 0;
        await Promise.all(
          (items || []).map(async (item) => {
            let f = Number(item?.srcFps) || 0;
            if (!(f >= 5) && item?.file && typeof detectSourceFps === "function") {
              f = Number(await detectSourceFps(item.file).catch(() => 0)) || 0;
              if (f >= 5) item.srcFps = f;
            }
            if (f > maxFps) maxFps = f;
          })
        );
        if (!(maxFps >= 12)) maxFps = 30; // 探测失败时用 30，避免默认 20 误伤 25 源
        // 片源已是清晰整数（25/30）时直接用，勿再「就近吸附」误收到 24
        const rounded = Math.round(maxFps);
        if (Math.abs(maxFps - rounded) <= 0.6) {
          return Math.max(12, Math.min(60, rounded));
        }
        const common = [24, 25, 30, 50, 60];
        let best = rounded;
        let bestDist = Infinity;
        for (const c of common) {
          const d = Math.abs(maxFps - c);
          if (d <= 1.25 && d < bestDist - 1e-9) {
            best = c;
            bestDist = d;
          }
        }
        return Math.max(12, Math.min(60, best));
      }

      // 把已选的多个视频按顺序拼接成一个 MP4，再走单段黑盒。
      // 产品硬约定：始终「多段 → 一条中间 MP4 → 一条 GIF」；不分段各出一条 GIF。
      // 只要画面；中间片保留源帧率（25/30…），转 GIF 时再抽到黑盒档，避免双重/错误抽帧顿挫。
      // 各段若做过「编辑」（裁时长/裁画面），拼接时一并带上。
      async function mergeVbbVideosToOne() {
        if (!isVbbBatchMode() || vbbBusy) return;
        const jobEpoch = beginVbbJob();
        setVbbButtons();
        if (vbbAbort) vbbAbort.hidden = false;
        setError(vbbError, "");
        const items = vbbBatchFiles.slice();
        const sourceFiles = items.map((it) => it?.file).filter(Boolean);
        const total = items.length;
        const names = [];
        /** 拼接用到的 ffmpeg 引用；finally 只删文件，勿再 getFfmpegInstance 重建 worker */
        let mergeFf = null;
        try {
          await prewarmFfmpegEngine().catch(() => {});
          const ffmpeg = await getFfmpegInstance();
          mergeFf = ffmpeg;
          for (let i = 0; i < total; i++) {
            if (abortVbb) throw new Error("已取消");
            setVbbProgress(true, (i / total) * 0.45, `拼接 · 写入 ${i + 1}/${total}`, {
              sub: items[i].file.name,
              busy: true,
            });
            const ext = v2gSourceExt(items[i].file);
            const nm = `mj${i}.${ext}`;
            await ffmpeg.writeFile(nm, await fetchFileBytes(items[i].file));
            names.push(nm);
          }
          const W = Math.max(2, Math.round((items[0].srcW || 1280) / 2) * 2);
          const H = Math.max(2, Math.round((items[0].srcH || 720) / 2) * 2);
          const wins = [];
          for (let i = 0; i < total; i++) {
            const item = items[i];
            ensureVbbItemEdit(item);
            const win = resolveVbbEncodeEdits(item, item.file, item.duration, item.srcW, item.srcH);
            let startSec = win.startSec;
            let span = win.span;
            if ((win.keepRanges?.length || 0) > 1) {
              setVbbProgress(true, 0.42 + (i / total) * 0.05, `拼接 · 应用删中间 ${i + 1}/${total}`, {
                sub: item.file.name,
                busy: true,
              });
              const mat = await materializeVbbKeepVideo(
                item.file,
                win.edit,
                item.srcW,
                item.srcH,
                item.duration,
                (p, t) =>
                  setVbbProgress(
                    true,
                    0.42 + (i / total) * 0.05 + Math.min(0.04, p * 0.04),
                    t || "删中间…",
                    { busy: true }
                  ),
                null,
                item.timeline || null
              );
              startSec = 0;
              span = vbbMaterializedKeepDuration(
                mat.duration,
                vbbKeepSpanSec(win.keepRanges),
                item.duration
              );
              const extM = v2gSourceExt(mat.file);
              const nmM = `mj${i}.${extM}`;
              await ffmpeg.writeFile(nmM, await fetchFileBytes(mat.file));
              try {
                await ffmpeg.deleteFile(names[i]);
              } catch (_) {}
              names[i] = nmM;
            }
            // 绿框 + 去色边统一走 resolve（内部会取交集，避免只认绿框留下上下黑边）
            const crop = await resolveVbbEncodeCrop(
              item.file,
              win.edit,
              item.srcW,
              item.srcH,
              item.duration
            );
            wins.push({ ...win, startSec, span, crop });
          }
          setVbbProgress(true, 0.48, "拼接 · 探测片源帧率…", { busy: true });
          const mergeFps = await resolveVbbMergeFps(items);
          const vparts = names
            .map((_, i) => {
              const win = wins[i];
              const start = Math.max(0, Number(win.startSec) || 0);
              const span = Math.max(0.05, Number(win.span) || 0.05);
              const crop = win.crop
                ? `crop=${Math.max(2, win.crop.w)}:${Math.max(2, win.crop.h)}:${Math.max(0, win.crop.x)}:${Math.max(0, win.crop.y)},`
                : "";
              // span 已是 keep 半开窗；勿再减半帧，否则拼接成片短于单段预览
              const mergeDur = Math.max(0.05, span);
              // fps 放 trim/setpts 之后：先按源时间裁切，再统一到保留的片源帧率
              return (
                `[${i}:v]trim=start=${start}:duration=${mergeDur},setpts=PTS-STARTPTS,` +
                `${crop}scale=${W}:${H}:force_original_aspect_ratio=decrease,` +
                `pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,fps=${mergeFps}[v${i}]`
              );
            })
            .join(";");
          const vlist = names.map((_, i) => `[v${i}]`).join("");
          const baseArgs = [];
          names.forEach((nm) => baseArgs.push("-i", nm));
          const filter = `${vparts};${vlist}concat=n=${total}:v=1:a=0[v]`;
          const args = [
            ...baseArgs,
            "-filter_complex",
            filter,
            "-map",
            "[v]",
            "-an",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            "-y",
            "merged.mp4",
          ];
          setVbbProgress(true, 0.5, `拼接编码中（保留 ${mergeFps}fps）…`, { busy: true });
          vbbLog(
            `[vbb-phase] 拼接中间片 ${mergeFps}fps（片源 ${items
              .map((it) => Number(it.srcFps) || "?")
              .join("+")}，不再压成黑盒主档）`
          );
          const code = await ffmpeg.exec(args).catch(() => 1);
          if (abortVbb) throw new Error("已取消");
          if (code !== 0) throw new Error(`拼接失败（code=${code}）`);
          const data = await ffmpeg.readFile("merged.mp4");
          const raw = data instanceof Uint8Array ? data : new Uint8Array(data);
          const bytes = new Uint8Array(raw.byteLength);
          bytes.set(raw);
          const blob = new Blob([bytes], { type: "video/mp4" });
          if (!blob.size) throw new Error("拼接结果为空");
          const mergedFile = new File([blob], `merged-${Date.now()}.mp4`, { type: "video/mp4" });
          // GIF 阶段前立刻释放 MEMFS：源片 + merged，避免与试档叠峰
          try {
            for (const nm of names) {
              try {
                await ffmpeg.deleteFile(nm);
              } catch (_) {}
            }
            try {
              await ffmpeg.deleteFile("merged.mp4");
            } catch (_) {}
            names.length = 0;
          } catch (_) {}
          setVbbProgress(true, 0.92, `拼接完成 · ${formatKb(blob.size)} · 开始转黑盒 GIF…`);
          // 拼接阶段结束，交给整段黑盒（新 job）；避免旧 finally 误清新任务
          finishVbbJob(jobEpoch);
          await loadVbbFile(mergedFile);
          toast("已拼接，开始生成黑盒 GIF…");
          const gifOk = await runVbbSingleBlackbox();
          if (gifOk) {
            // 合并片草稿已在单段成功时清；源片编辑也一并剔除，避免重选旧片复活
            pruneVbbEditDraftsForFiles(sourceFiles);
          }
        } catch (err) {
          if (String(err?.message) !== "已取消") setError(vbbError, err.message || String(err));
          else toastVbbCancelled();
          setVbbProgress(false, 0, "");
        } finally {
          try {
            const ff = mergeFf;
            if (ff) {
              for (const nm of names) {
                try {
                  await ff.deleteFile(nm);
                } catch (_) {}
              }
              try {
                await ff.deleteFile("merged.mp4");
              } catch (_) {}
            }
          } catch (_) {}
          finishVbbJob(jobEpoch);
        }
      }

      function isLikelyMemoryError(err) {
        const msg = String(err && (err.message || err) || "");
        return /memory|OOM|out of memory|Allocation failed|Array buffer allocation|Cannot allocate|oom/i.test(msg);
      }

      function reportVbbEncodeError(err, clip) {
        const msg = vbbFriendlyErr(err);
        markVbbNeedReselect(err);
        if (clip) clip.error = msg;
        return msg;
      }

      function buildVbbBatchJobs() {
        /** @type {{ item: any, startSec: number, span: number, edit: any, sourceName: string, fromMark: boolean }[]} */
        const jobs = [];
        vbbBatchFiles.forEach((item) => {
          ensureVbbItemEdit(item);
          const marks = completeMarksList(item.marks);
          if (vbbWorkflow === "manual" && marks.length) {
            marks.forEach((m, mi) => {
              jobs.push({
                item,
                startSec: m.start,
                span: Math.max(VBB_MIN_SPAN, m.end - m.start),
                edit: item.edit,
                sourceName: `${vbbGifBaseName(item.file)}-${String(mi + 1).padStart(2, "0")}`,
                fromMark: true,
              });
            });
            return;
          }
          const win = resolveVbbEncodeEdits(item, item.file, item.duration, item.srcW, item.srcH);
          jobs.push({
            item,
            startSec: win.startSec,
            span: win.span,
            edit: win.edit,
            sourceName: vbbGifBaseName(item.file),
            fromMark: false,
          });
        });
        return jobs;
      }

      function makeVbbBatchClipShell(job) {
        return {
          start: job.startSec,
          span: job.span,
          sourceName: job.sourceName,
          sourceFile: job.item.file.name || "video",
          sourceKey: vbbFileDraftKey(job.item.file) || "",
          srcW: Number(job.item?.srcW) || 0,
          srcH: Number(job.item?.srcH) || 0,
          gifBlob: null,
          gifUrl: "",
          gifNote: "",
          gifDuration: 0,
          error: "",
          ...vbbPendingJobFields(),
        };
      }

      async function runVbbBatchBlackbox(opts = {}) {
        if (!isVbbBatchMode() || vbbBusy) return;
        const retryFailed = Boolean(opts.retryFailed);
        persistActiveVbbMarks();
        saveVbbEditDraftsSync();
        const jobEpoch = beginVbbJob();
        vbbSuppressGlobalProgress = true; // 只留卡片进度
        setVbbButtons();
        if (vbbAbort) vbbAbort.hidden = false;
        setError(vbbError, "");
        const jobs = buildVbbBatchJobs();
        const total = jobs.length;
        if (!total) {
          finishVbbJob(jobEpoch);
          toast("没有可转换的片段");
          return;
        }
        vbbLog(
          `[vbb] batch start · jobs=${total} · files=${vbbBatchFiles.length} · workflow=${vbbWorkflow} · retryFailed=${retryFailed ? 1 : 0} · qf=${vbbQualityFirstOn() ? 1 : 0}`
        );
        /** 已有成功 GIF 的下标：重跑失败时跳过，绝不重编码成功项 */
        const skipOk = new Set();
        if (retryFailed) {
          if (vbbClips.length !== total) {
            finishVbbJob(jobEpoch);
            toast("列表已变，请重新「一键黑盒」");
            return;
          }
          let failN = 0;
          for (let i = 0; i < total; i++) {
            if (vbbClips[i]?.gifBlob) {
              skipOk.add(i);
              continue;
            }
            failN += 1;
            vbbClips[i] = makeVbbBatchClipShell(jobs[i]);
            setVbbClipJob(i, { status: "pending", progress: 0, text: "等待重跑…" });
          }
          if (!failN) {
            finishVbbJob(jobEpoch);
            toast("没有失败项可重跑");
            return;
          }
          toast(`重跑失败 ${failN} 项 · 已成功的 ${skipOk.size} 项保留不动`);
          renderVbbResults();
        } else {
          clearVbbResults();
          vbbClips = jobs.map((job) => makeVbbBatchClipShell(job));
          renderVbbResults();
        }
        let ok = skipOk.size;
        let doneCount = skipOk.size;
        const finishedIdx = new Set(skipOk);
        const pool = [];
        let conc = 1;
        // 队首立刻标准备中，勿在 FFmpeg 预热阶段整表「排队」
        const firstLive = jobs.findIndex((_, i) => !skipOk.has(i));
        if (firstLive >= 0) {
          setVbbClipJob(firstLive, { status: "running", progress: 0.01, text: "①准备编码器…" });
        }
        try {
          await prewarmFfmpegEngine().catch(() => {});
          conc = resolveBatchConcurrency(total);
          // 删中间要走单例拼接/裁剪：并行会互踢卡住第二路 → 强制串行
          const needsMaterialize = jobs.some((j) => {
            const cuts = Array.isArray(j.edit?.cutouts) ? j.edit.cutouts.length : 0;
            const keeps = j.edit
              ? vbbKeepRangesForEncode(
                  j.edit,
                  j.item.duration,
                  j.item?.timeline || null,
                  j.item?.file || null
                )
              : [];
            return cuts > 0 || keeps.length > 1;
          });
          if (needsMaterialize && conc > 1) {
            conc = 1;
            vbbLog(`[vbb] batch force serial: cutouts/materialize`);
          }
          // 旗舰/桌面：预开 N 路独立 FFmpeg Worker；gifski/gifsicle 仍上锁串行
          if (conc > 1 && typeof createFfmpegInstance === "function") {
            try {
              for (let s = 0; s < conc; s++) {
                if (abortVbb) throw new Error("已取消");
                pool.push(await createFfmpegInstance());
              }
              vbbLiveFfmpegPool = pool.slice();
              toast(`并行 ${conc} 路转换 · ${currentMediaPerf().label}`);
              vbbLog(`[vbb] batch parallel concurrency=${conc} total=${total}`);
            } catch (err) {
              vbbLog(`[vbb] parallel pool fail → serial: ${err?.message || err}`);
              while (pool.length) {
                try {
                  destroyFfmpegInstance?.(pool.pop());
                } catch (_) {}
              }
              vbbLiveFfmpegPool = [];
              conc = 1;
              toast("并行引擎启动失败 · 改为逐个转换");
            }
          }

          // 单条只等用户取消或真正完成：无进度时仅提示，绝不因 stall/硬超时 skip
          const VBB_STALL_HINT_MS = 120000;
          const VBB_STALL_HINT_EVERY_MS = 30000;

          const encodeOne = async (i, ffmpegLease) => {
            if (abortVbb) throw new Error("已取消");
            if (skipOk.has(i) || vbbClips[i]?.gifBlob) {
              if (!finishedIdx.has(i)) {
                finishedIdx.add(i);
                doneCount += 1;
              }
              return { ok: true, skipped: true };
            }
            const job = jobs[i];
            const item = job.item;
            try {
              const cutN = Array.isArray(job.edit?.cutouts) ? job.edit.cutouts.length : 0;
              vbbLog(`[vbb] #${i + 1} start ${item?.file?.name || ""} · cutouts=${cutN}`);
            } catch (_) {}
            setVbbClipJob(i, {
              status: "running",
              progress: 0.02,
              text: formatVbbJobStage(conc > 1 ? "并行编码…" : "准备编码…"),
            });
              const win = { startSec: job.startSec, span: job.span, edit: job.edit };
              if (!(Number(item.srcFps) >= 5) && item.file && typeof detectSourceFps === "function") {
                const f = Number(await detectSourceFps(item.file).catch(() => 0)) || 0;
                if (f >= 5) item.srcFps = f;
              }
              const t0 = performance.now();
              let lastRealProgressAt = Date.now();
              let lastLocal = 0;
              let lastStallHintAt = 0;
              let lastProgressText = "";
              let memoryFail = false;
              const itemAborted = () => abortVbb;
              const watchdog = window.setInterval(() => {
                if (itemAborted()) return;
                const stalled = Date.now() - lastRealProgressAt;
                if (stalled < VBB_STALL_HINT_MS) return;
                if (Date.now() - lastStallHintAt < VBB_STALL_HINT_EVERY_MS) return;
                lastStallHintAt = Date.now();
                const sec = Math.round(stalled / 1000);
                const wall = Math.max(1, Math.round((performance.now() - t0) / 1000));
                // 不是跳过：只刷新阶段文案；已用时由进度条两行展示（手机完整可见）
                const lastStage = formatVbbJobStage(lastProgressText) || "②试档";
                setVbbClipJob(i, {
                  status: "running",
                  progress: Math.min(0.98, Math.max(0.02, 0.12 + Math.min(0.86, lastLocal) * 0.86)),
                  text: lastStage,
                  stallHint: true,
                });
                vbbLog(`[vbb] #${i + 1} stall ${sec}s wall=${wall}s stage=${lastStage}`);
              }, 2000);
              try {
                const prepared = await prepareVbbEncodeSource(
                  item.file,
                  win.edit,
                  item.srcW,
                  item.srcH,
                  item.duration,
                  {
                    fromMark: job.fromMark,
                    startSec: win.startSec,
                    span: win.span,
                    srcFps: Number(item.srcFps) || Number(item.edit?.srcFps) || 0,
                    timeline: item.timeline || null,
                    ffmpeg: ffmpegLease || null,
                    onProgress: (local, text) => {
                      if (itemAborted()) return;
                      const n = Number(local) || 0;
                      const t = String(text || "");
                      // 任意回调（含心跳文案）都算存活，避免百分比顶满后误报「1800s 无进度」
                      if (n > lastLocal + 0.0005 || t !== lastProgressText) {
                        lastRealProgressAt = Date.now();
                      }
                      if (n > lastLocal) lastLocal = n;
                      lastProgressText = t;
                      setVbbClipJob(i, {
                        status: "running",
                        progress: Math.min(0.12, 0.02 + Math.min(0.1, n) * 0.1),
                        text: formatVbbJobStage(text || "应用删中间…"),
                      });
                    },
                  }
                );
                if (itemAborted()) throw new Error("已取消");
                setVbbClipJob(i, { status: "running", progress: 0.12, text: "②试档 · 开始…" });
                // crop 相对原片坐标（与改前一致）；预裁只加速解码，不改取样坐标系
                const vbbCrop = await resolveVbbEncodeCrop(
                  item.file,
                  win.edit,
                  item.srcW,
                  item.srcH,
                  item.duration
                );
                if (itemAborted()) throw new Error("已取消");
                const itemMeta = buildVbbFeatureMeta({
                  srcW: Number(item.srcW) || 0,
                  srcH: Number(item.srcH) || 0,
                  srcFps: Number(item.srcFps) || 0,
                  fileBytes: item.file?.size || 0,
                  qualityFirst: vbbQualityFirstOn(),
                  crop: vbbCrop,
                });
                const speedFac = vbbSpeedFactorForSpan(prepared.span);
                if (typeof vbbEnsureSchemeReady === "function") await vbbEnsureSchemeReady();
                const seedForItem = loadVbbSpanScheme(prepared.span, speedFac, itemMeta);
                attachVbbEncodeDiagHints(vbbClips[i], {
                  span: prepared.span,
                  speed: speedFac,
                  meta: itemMeta,
                  seed: seedForItem,
                  exportedEdit: prepared.exportedEdit,
                });
                const encoded = await encodeBlackboxClip({
                  file: prepared.file,
                  startSec: prepared.startSec,
                  span: prepared.span,
                  srcW: prepared.srcW,
                  srcH: prepared.srcH,
                  qualityFirst: vbbQualityFirstOn(),
                  seed: seedForItem || undefined,
                  speedLimitSec: vbbSpeedLimitSec(),
                  crop: vbbCrop,
                  forceAccurateCut: Boolean(prepared.cutNote) || prepared.startSec > 0.05 || speedFac > 1.01,
                  keepAligned: true,
                  exportedEdit: Boolean(prepared.exportedEdit),
                  exactKeepFrames: Boolean(prepared.exportedEdit) || prepared.startSec <= 0.0005,
                  segmentSpans: prepared.segmentSpans,
                  srcFps: Number(item.srcFps) || Number(item.edit?.srcFps) || 0,
                  ffmpeg: ffmpegLease || null,
                  isAborted: itemAborted,
                  onProgress: (local, text) => {
                    if (itemAborted()) return;
                    const n = Number(local) || 0;
                    const t = String(text || "");
                    if (n > lastLocal + 0.0005 || t !== lastProgressText) {
                      lastRealProgressAt = Date.now();
                    }
                    if (n > lastLocal) lastLocal = n;
                    lastProgressText = t;
                    const stage = formatVbbJobStage(text || (conc > 1 ? "并行编码" : "编码"));
                    setVbbClipJob(i, {
                      status: "running",
                      progress: Math.min(0.98, 0.12 + Math.min(0.86, n) * 0.86),
                      text: stage,
                    });
                    const overall = (doneCount + Math.min(0.95, n)) / total;
                    setVbbProgress(true, overall, `批量转换 · ${doneCount}/${total}${conc > 1 ? ` · ${conc}路` : ""}`, {
                      sub: `${item.file.name} · ${stage}`,
                      busy: true,
                    });
                  },
                });
                if (abortVbb) throw new Error("已取消");
                const usedSeed = vbbEncodeUsedSeed(encoded);
                applyVbbClipEncoded(
                  vbbClips[i],
                  encoded,
                  usedSeed ? ["沿用方案"] : []
                );
                if (encoded && encoded.fps) {
                  saveVbbSpanScheme(
                    prepared.span,
                    snapshotVbbEncodeSeed(encoded, {
                      srcW: itemMeta.srcW,
                      srcH: itemMeta.srcH,
                      effW: itemMeta.effW,
                      effH: itemMeta.effH,
                      srcFps: itemMeta.srcFps || Number(encoded.srcFps) || 0,
                      fileBytes: itemMeta.fileBytes,
                      qualityFirst: itemMeta.qualityFirst,
                    }),
                    "blackbox"
                  );
                }
                const elapsedSec = (performance.now() - t0) / 1000;
                const editBits = [];
                if (job.fromMark) editBits.push("打点");
                if (prepared.startSec > 0.05 || Math.abs(prepared.span - item.duration) > 0.05) {
                  editBits.push(`裁 ${prepared.span.toFixed(1)}s`);
                }
                if (prepared.cutNote) editBits.push(prepared.cutNote);
                if (win.edit?.cropOn) editBits.push("裁画面");
                if (vbbCrop) editBits.push("去色边");
                vbbClips[i].gifNote = [
                  vbbClips[i].gifNote,
                  ...editBits,
                  encoded.speed > 1 ? `加速${Number(encoded.speed).toFixed(1)}×` : "",
                  conc > 1 ? `${conc}路并行` : "",
                ]
                  .filter(Boolean)
                  .join(" · ");
                setVbbClipJob(i, { status: "done", progress: 1, text: "完成" });
                notifyVbbProgress(i, total);
                ok += 1;
                maybeAutoDownloadVbbGif(vbbClips[i], i);
                refreshVbbClipRow(i);
                // 该源片全部成功则消费签名 + 从草稿剔除；未完成的继续留着
                if (isVbbFileEncodeFullyDone(job.item.file)) {
                  markVbbFileDraftConsumed(
                    job.item.file,
                    job.item.edit,
                    job.item.marks,
                    job.item.draftStart
                  );
                }
                try {
                  saveVbbEditDraftsSync({ pruneSession: true });
                } catch (_) {}
                vbbLog(
                  `[vbb] #${i + 1} ${usedSeed ? "seed" : "ladder"} ${Math.round(elapsedSec * 1000)}ms · ${encoded.fps}FPS · ${encoded.outW}×${encoded.outH} · ${formatKb(encoded.blob.size)} · ${encoded.compressRounds || 0}轮 · conc=${conc}`
                );
                return { ok: true };
            } catch (err) {
              // 强制杀进程后错误文案常不是「已取消」——一律按取消收尾，避免标成失败并继续跑
              if (abortVbb || String(err?.message || err || "") === "已取消") {
                if (vbbClips[i] && !vbbClips[i].gifBlob) {
                  vbbClips[i].error = "已取消";
                  setVbbClipJob(i, { status: "error", progress: 0, text: "已取消" });
                  refreshVbbClipRow(i);
                }
                throw new Error("已取消");
              }
              const elapsedSec = (performance.now() - t0) / 1000;
              const msg = reportVbbEncodeError(err, vbbClips[i]);
              vbbLog(`[vbb] #${i + 1} FAIL ${Math.round(elapsedSec * 1000)}ms · ${msg}`);
              setVbbClipJob(i, { status: "error", progress: 0, text: "失败" });
              refreshVbbClipRow(i);
              memoryFail = isLikelyMemoryError(err);
              return { ok: false, memory: memoryFail, err };
            } finally {
              window.clearInterval(watchdog);
              if (!finishedIdx.has(i)) {
                finishedIdx.add(i);
                doneCount += 1;
              }
              const moreLeft = doneCount < total && !abortVbb;
              setVbbProgress(true, doneCount / total, `批量转换 · ${doneCount}/${total}${conc > 1 ? ` · ${conc}路` : ""}`, {
                busy: moreLeft,
              });
              // 桌面：只清 RGBA，保留 Worker（换片按输入键改写）。手机/OOM 才拆重建。
              const mobile = typeof isLikelyMobileBrowser === "function" && isLikelyMobileBrowser();
              const recycle = Boolean(memoryFail) || (conc <= 1 && !ffmpegLease && mobile);
              await releaseVbbEncodeHeapAfterClip({
                serial: conc <= 1,
                lease: ffmpegLease || null,
                recycleFfmpeg: recycle,
                clearInput: recycle,
                restMs: recycle
                  ? mobile
                    ? doneCount >= 4
                      ? 420
                      : 260
                    : 120
                  : conc <= 1
                    ? 16
                    : 0,
                prewarm: recycle && moreLeft,
                label: moreLeft
                  ? recycle
                    ? "重建编码器 · 准备下一条…"
                    : "清试算缓存…"
                  : "",
              });
            }
          };

          if (conc <= 1) {
            for (let i = 0; i < total; i++) {
              if (abortVbb) throw new Error("已取消");
              if (skipOk.has(i)) continue;
              await encodeOne(i, null);
            }
          } else {
            let nextIdx = 0;
            let forceSerialRest = false;
            const workers = Array.from({ length: conc }, (_, slot) =>
              (async () => {
                const lease = pool[slot] || null;
                while (true) {
                  if (abortVbb) throw new Error("已取消");
                  if (forceSerialRest) return;
                  let i = -1;
                  while (nextIdx < total) {
                    const cand = nextIdx++;
                    if (!skipOk.has(cand)) {
                      i = cand;
                      break;
                    }
                  }
                  if (i < 0) return;
                  const result = await encodeOne(i, lease);
                  // 并行中途 OOM：停掉后续并行，剩余改串行（本 worker 退出；主流程再扫失败项）
                  if (result && result.memory) {
                    forceSerialRest = true;
                    vbbLog(`[vbb] parallel OOM at #${i + 1} → stop new parallel work`);
                    return;
                  }
                }
              })()
            );
            await Promise.all(workers);
            // 若 OOM 中断：对仍 pending 的条目串行补跑
            if (forceSerialRest) {
              toast("内存紧张 · 剩余改为逐个转换");
              while (pool.length) {
                try {
                  destroyFfmpegInstance?.(pool.pop());
                } catch (_) {}
              }
              vbbLiveFfmpegPool = [];
              conc = 1;
              for (let i = 0; i < total; i++) {
                if (abortVbb) throw new Error("已取消");
                if (vbbClips[i]?.gifBlob || vbbClips[i]?.jobStatus === "done") continue;
                if (vbbClips[i]?.error && !isLikelyMemoryError({ message: vbbClips[i].error })) continue;
                // 内存失败或未跑的：清错重试
                vbbClips[i].error = "";
                finishedIdx.delete(i);
                setVbbClipJob(i, { status: "pending", progress: 0, text: "串行补跑…" });
                await encodeOne(i, null);
              }
            }
          }

          if (abortVbb) throw new Error("已取消");
          renderVbbResults();
          setVbbProgress(true, 1, `批量完成 · ${ok}/${total}`);
          if (ok > 0) {
            const autoDl = isVbbAutoDlEachEnabled();
            toast(
              ok === total
                ? autoDl
                  ? `批量完成 · ${ok} 个 · 已逐个自动下载（仍可合并/打包）`
                  : `批量完成 · ${ok} 个 · 可在下方逐条下载或点「打包下载」`
                : autoDl
                  ? `批量完成 · 成功 ${ok}/${total} · 成功项已自动下载`
                  : `批量完成 · 成功 ${ok}/${total} · 可在下方逐条下载或点「打包下载」`
            );
          } else {
            throw new Error("全部转换失败，请查看各条错误信息");
          }
        } catch (err) {
          if (String(err?.message) !== "已取消") setError(vbbError, err.message || String(err));
          else toastVbbCancelled();
          setVbbProgress(false, 0, "");
        } finally {
          while (pool.length) {
            try {
              destroyFfmpegInstance?.(pool.pop());
            } catch (_) {}
          }
          // 仅本任务仍有效时清全局池引用；被取消作废后勿动新任务的池
          if (jobEpoch === vbbJobActiveEpoch) vbbLiveFfmpegPool = [];
          try {
            saveVbbEditDraftsSync();
          } catch (_) {}
          finishVbbJob(jobEpoch);
        }
      }

        async function runVbbSingleBlackbox() {
          if (!vbbSourceFile || !vbbVideo?.src || vbbBusy) return false;
          const duration = Number(vbbVideo.duration) || 0;
          if (!(duration >= VBB_MIN_SPAN)) throw new Error(`视频太短，至少约 ${VBB_MIN_SPAN} 秒`);
          const srcW = vbbVideo.videoWidth || 0;
          const srcH = vbbVideo.videoHeight || 0;
          if (!vbbSingleEdit) vbbSingleEdit = makeVbbEditState(duration, srcW, srcH);
          // 开跑前先落盘：生成失败/刷新后仍能恢复裁剪与删段
          try {
            saveVbbEditDraftsSync();
          } catch (_) {}
          const win = resolveVbbEncodeEdits({ edit: vbbSingleEdit, duration, srcW, srcH }, vbbSourceFile, duration, srcW, srcH);
          vbbLog(
            `[vbb] single start · ${vbbSourceFile.name} · ${Math.round((Number(vbbSourceFile.size) || 0) / 1024)}KB · ${duration.toFixed(1)}s · ${srcW}x${srcH} · enc ${win.startSec.toFixed(2)}+${win.span.toFixed(2)}s · qf=${vbbQualityFirstOn() ? 1 : 0}`
          );
          const jobEpoch = beginVbbJob();
          vbbSuppressGlobalProgress = true; // 只留卡片进度
          setVbbButtons();
        if (vbbAbort) vbbAbort.hidden = false;
        setError(vbbError, "");
        clearVbbResults();
        vbbClips = [
          {
            start: win.startSec,
            span: win.span,
            sourceName: vbbGifBaseName(vbbSourceFile),
            srcW,
            srcH,
            gifBlob: null,
            gifUrl: "",
            gifNote: "",
            gifDuration: 0,
            error: "",
            ...vbbPendingJobFields(),
          },
        ];
        renderVbbResults();
        // 预热前就标 running：避免空队列却显示「排队 1 分+」
        setVbbClipJob(0, { status: "running", progress: 0.01, text: "①准备编码器…" });
        let durationLabel = `${win.span.toFixed(1)}s`;
        let encodeOk = false;
        try {
          await prewarmFfmpegEngine().catch(() => {});
          bumpVbbEncodeProgress(0.03, "整段转换", "准备编码器…");
          setVbbClipJob(0, { status: "running", progress: 0.02, text: formatVbbJobStage("准备编码…") });
          const hintFps =
            Number(win.edit?.srcFps) ||
            Number(getActiveVbbEditItem()?.srcFps) ||
            Number(vbbSingleSrcFps) ||
            0;
          const prepared = await prepareVbbEncodeSource(
            vbbSourceFile,
            win.edit,
            srcW,
            srcH,
            duration,
            {
              startSec: win.startSec,
              span: win.span,
              srcFps: hintFps,
              timeline: vbbSingleTimeline || null,
              onProgress: (local, text) => {
                const stage = bumpVbbEncodeProgress(Math.min(0.12, local * 0.12), "整段转换", text || "应用删中间…");
                setVbbClipJob(0, { status: "running", progress: Math.min(0.12, local * 0.12), text: stage });
              },
            }
          );
          setVbbClipJob(0, { status: "running", progress: 0.12, text: "②试档 · 开始…" });
          durationLabel = `${prepared.span.toFixed(1)}s`;
          // 预裁后 prepared.startSec 常为 0：展示仍用编辑窗起点，避免结果卡时间轴跳到 0
          vbbClips[0].start = win.startSec;
          vbbClips[0].span = prepared.span;
          const vbbCrop = await resolveVbbEncodeCrop(
            vbbSourceFile,
            win.edit,
            srcW,
            srcH,
            duration
          );
          const singleMeta = buildVbbFeatureMeta({
            srcW: prepared.srcW || srcW,
            srcH: prepared.srcH || srcH,
            srcFps: hintFps || Number(prepared.srcFps) || Number(vbbSingleSrcFps) || 0,
            fileBytes: vbbSourceFile?.size || 0,
            qualityFirst: vbbQualityFirstOn(),
            crop: vbbCrop,
          });
          const speedFac = vbbSpeedFactorForSpan(prepared.span);
          if (typeof vbbEnsureSchemeReady === "function") await vbbEnsureSchemeReady();
          const seedForSingle = loadVbbSpanScheme(prepared.span, speedFac, singleMeta);
          attachVbbEncodeDiagHints(vbbClips[0], {
            span: prepared.span,
            speed: speedFac,
            meta: singleMeta,
            seed: seedForSingle,
            exportedEdit: prepared.exportedEdit,
          });
          const encoded = await encodeBlackboxClip({
            file: prepared.file,
            startSec: prepared.startSec,
            span: prepared.span,
            srcW: prepared.srcW,
            srcH: prepared.srcH,
            qualityFirst: vbbQualityFirstOn(),
            seed: seedForSingle || undefined,
            speedLimitSec: vbbSpeedLimitSec(),
            crop: vbbCrop,
            forceAccurateCut: Boolean(prepared.cutNote) || prepared.startSec > 0.05,
            keepAligned: true,
            exportedEdit: Boolean(prepared.exportedEdit),
            exactKeepFrames: Boolean(prepared.exportedEdit) || prepared.startSec <= 0.0005,
            segmentSpans: prepared.segmentSpans,
            srcFps: hintFps || Number(prepared.srcFps) || 0,
            isAborted: () => abortVbb,
            onProgress: (local, text) => {
              const p = Math.min(0.98, 0.12 + Math.min(0.86, local) * 0.86);
              const stage = bumpVbbEncodeProgress(p, "整段转换", text);
              setVbbClipJob(0, {
                status: "running",
                progress: Math.min(0.98, 0.12 + Math.min(0.86, local) * 0.86),
                text: stage,
              });
            },
          });
          if (abortVbb) throw new Error("已取消");
          const usedSeed = vbbEncodeUsedSeed(encoded);
          applyVbbClipEncoded(vbbClips[0], encoded, usedSeed ? ["沿用方案"] : []);
          if (encoded?.fps && vbbClips[0]?.gifBlob) {
            try {
              saveVbbSpanScheme(
                prepared.span,
                snapshotVbbEncodeSeed(encoded, {
                  srcW: singleMeta.srcW,
                  srcH: singleMeta.srcH,
                  effW: singleMeta.effW,
                  effH: singleMeta.effH,
                  srcFps: singleMeta.srcFps || Number(encoded.srcFps) || 0,
                  fileBytes: singleMeta.fileBytes,
                  qualityFirst: singleMeta.qualityFirst,
                }),
                "blackbox"
              );
            } catch (_) {}
          }
          // 无 gifBlob（超限等）不算成功：勿标 done / 勿 prune，否则删中间草稿被清光
          if (!vbbClips[0]?.gifBlob) {
            const failMsg =
              String(vbbClips[0]?.error || "").trim() ||
              "未产出 GIF（可能超大小上限）";
            setVbbClipJob(0, { status: "error", progress: 0, text: "失败" });
            refreshVbbClipRow(0);
            throw new Error(failMsg);
          }
          const editBits = [];
          if (prepared.startSec > 0.05 || Math.abs(prepared.span - duration) > 0.05) {
            editBits.push(`裁 ${prepared.span.toFixed(1)}s`);
          }
          if (prepared.cutNote) editBits.push(prepared.cutNote);
          if (win.edit?.cropOn) editBits.push("裁画面");
          if (vbbCrop) editBits.push("去色边");
          vbbClips[0].gifNote = [
            vbbClips[0].gifNote,
            ...editBits,
            encoded.speed > 1 ? `加速${Number(encoded.speed).toFixed(1)}×` : "",
          ]
            .filter(Boolean)
            .join(" · ");
          setVbbClipJob(0, { status: "done", progress: 1, text: "完成" });
          notifyVbbProgress(0, 1);
          maybeAutoDownloadVbbGif(vbbClips[0], 0);
          refreshVbbClipRow(0);
          markVbbFileDraftConsumed(vbbSourceFile, vbbSingleEdit, vbbMarks, vbbDraftStart);
          try {
            saveVbbEditDraftsSync({ pruneSession: true }); // 确有 GIF 才清草稿
          } catch (_) {}
          encodeOk = true;
          const doneBits = [
            formatKb(encoded.blob.size),
            encoded.fps ? `${encoded.fps} FPS` : "",
            encoded.outW && encoded.outH ? `${encoded.outW}×${encoded.outH}` : "",
          ].filter(Boolean);
          setVbbProgress(true, 1, `完成 · ${doneBits.join(" · ")}`, { sub: `时长 ${durationLabel}` });
          toast(
            isVbbAutoDlEachEnabled()
              ? `已完成 · ${formatKb(encoded.blob.size)} · 已自动下载`
              : `已完成 · ${formatKb(encoded.blob.size)} · 可点下方「下载 GIF」`
          );
        } catch (err) {
          if (abortVbb || String(err?.message) === "已取消") {
            if (vbbClips[0] && !vbbClips[0].gifBlob) {
              vbbClips[0].error = "已取消";
              setVbbClipJob(0, { status: "error", progress: 0, text: "已取消" });
            }
            toastVbbCancelled();
          } else {
            setError(vbbError, err.message || String(err));
            // 失败也提示：编辑已留在本机，刷新重选同片可恢复
            try {
              if (saveVbbEditDraftsSync() > 0) {
                toast("生成失败 · 编辑已保存，刷新后重选同片可继续");
              }
            } catch (_) {}
          }
          setVbbProgress(false, 0, "");
        } finally {
          try {
            await releaseVbbEncodeHeapAfterClip({
              serial: true,
              recycleFfmpeg: false,
              clearInput: false,
              restMs: 16,
              prewarm: false,
            });
          } catch (_) {}
          try {
            saveVbbEditDraftsSync();
          } catch (_) {}
          finishVbbJob(jobEpoch);
        }
        return encodeOk;
      }

      async function runVbbOneClick() {
        if (vbbBusy) return;
        if (isVbbBatchMode()) {
          await runVbbBatchBlackbox().catch((err) => setError(vbbError, err.message || String(err)));
          return;
        }
        if (!vbbSourceFile) return;
        if (isVbbSplitMode()) {
          toast("长视频切片请先「分析切分方案」，确认后再「按方案生成 GIF」");
          return;
        }
        if (vbbWorkflow === "single") {
          await runVbbSingleBlackbox().catch((err) => setError(vbbError, err.message || String(err)));
          return;
        }
        if (vbbWorkflow === "manual") {
          await runVbbManualBlackbox().catch((err) => setError(vbbError, err.message || String(err)));
        }
      }
  
      async function runVbbAnalyze() {
        if (!vbbSourceFile || !vbbVideo?.src || vbbBusy) return;
        const jobEpoch = beginVbbJob();
        setVbbButtons();
        if (vbbAbort) vbbAbort.hidden = false;
        setError(vbbError, "");
        clearVbbResults();
        try {
          const duration = Number(vbbVideo.duration) || 0;
          if (!(duration >= VBB_MIN_SPAN)) throw new Error(`视频太短，至少约 ${VBB_MIN_SPAN} 秒`);
          const srcW = vbbVideo.videoWidth || 0;
          const srcH = vbbVideo.videoHeight || 0;
          const sampleSpan = Math.min(VBB_SAMPLE_SPAN, Math.max(VBB_MIN_SPAN, duration));
          const sampleStart = Math.max(0, Math.min(Math.max(0, duration - sampleSpan), duration * 0.4));
          setVbbProgress(true, 0.08, "分析样片", {
            sub: `${sampleSpan.toFixed(1)}s`,
            busy: true,
          });
          if (vbbMeta) vbbMeta.textContent = `分析中 · 样片 ${sampleSpan.toFixed(1)}s…`;
          await prewarmFfmpegEngine().catch(() => {});
          const sample = await encodeBlackboxGif({
            file: vbbSourceFile,
            fps: 15,
            maxW: V2G_BLACKBOX_BASE_W,
            quality: V2G_BLACKBOX_QUALITY,
            startSec: sampleStart,
            span: sampleSpan,
            srcW,
            srcH,
            skipWatermark: true,
            skipBright: true,
            brightness: 0,
            isAborted: () => abortVbb,
            stageLabel: "样片",
            onProgress: (local, text) => {
              const pct = 0.08 + Math.min(0.82, local * 0.82);
              setVbbProgress(true, pct, "分析样片", {
                sub: vbbTickerLine(text) || `${sampleSpan.toFixed(1)}s`,
                busy: true,
              });
              if (vbbMeta) vbbMeta.textContent = `分析中 · ${vbbTickerLine(text) || "样片"}`;
            },
          });
          if (abortVbb) throw new Error("已取消");
          if (!sample?.blob?.size) throw new Error("样片编码失败");
          const bps15 = sample.blob.size / Math.max(0.5, sample.span || sampleSpan);
          const clarityMax = Math.max(
            VBB_MIN_SPAN,
            Math.min(VBB_CLARITY_MAX_SPAN, (V2G_BLACKBOX_MAX_BYTES * VBB_CLARITY_FILL) / bps15)
          );
          const durationMax = Math.max(
            clarityMax,
            Math.min(
              VBB_DURATION_MAX_SPAN,
              (V2G_BLACKBOX_MAX_BYTES * 0.92) / Math.max(1, bps15 * (10 / 15) * 0.55)
            )
          );
          const clarity = makeVbbPlanVariant(
            "clarity",
            "清晰优先",
            duration,
            clarityMax,
            bps15,
            `宽420 · 贴紧${blackboxBudgetLabel()} · 不压缩`,
            { encode: "clarity", maxW: V2G_BLACKBOX_BASE_W, srcW }
          );
          const sharp = makeSharpPlan(duration, bps15, srcW, clarityMax);
          const durationPlan = makeVbbPlanVariant(
            "duration",
            "时长优先",
            duration,
            durationMax,
            bps15,
            "可降帧/压缩 · 段更长、段数更少",
            { encode: "blackbox", maxW: V2G_BLACKBOX_BASE_W, srcW }
          );
          vbbAnalysis = {
            duration,
            srcW,
            srcH,
            bps15,
            sampleBytes: sample.blob.size,
            sampleSpan: sample.span || sampleSpan,
            clarityMax,
            durationMax,
            clarity,
            sharp,
            durationPlan,
            active: null,
          };
          if (vbbTargetSpan) vbbTargetSpan.value = String(Number(clarity.maxSpan.toFixed(1)));
          if (vbbTargetRange) vbbTargetRange.value = vbbTargetSpan.value;
          vbbSegmentTarget = clarity.maxSpan;
          vbbMode = "duration";
          paintVbbPlan();
          setVbbProgress(
            true,
            1,
            `分析完成 · ${formatKb(sample.blob.size)} / ${vbbAnalysis.sampleSpan.toFixed(1)}s`
          );
          toast(`分析完成 · 默认 ${durationPlan.count} 段 · 可调整方案后点「② 按方案生成 GIF」`);
          if (isLikelyMobileBrowser() && (duration >= 90 || (vbbSourceFile?.size || 0) >= 200 * 1024 * 1024)) {
            toast("大视频在手机上易内存不足。已优化分段写入；仍建议少段处理或用电脑。");
          }
        } catch (err) {
          if (String(err && err.message) !== "已取消") {
            markVbbNeedReselect(err);
            setError(vbbError, vbbFriendlyErr(err));
          } else toastVbbCancelled("已取消分析");
          if (String(err && err.message) === "已取消") setVbbProgress(false, 0, "");
        } finally {
          finishVbbJob(jobEpoch);
        }
      }
  
      async function runVbbExecute() {
        const plan = resolveActiveVbbPlan();
        if (!vbbSourceFile || !plan?.ranges?.length || vbbBusy) return;
        vbbAnalysis.active = plan;
        const jobEpoch = beginVbbJob();
        setVbbButtons();
        if (vbbAbort) vbbAbort.hidden = false;
        setError(vbbError, "");
        clearVbbResults();
        const srcW = vbbVideo?.videoWidth || vbbAnalysis?.srcW || 0;
        const srcH = vbbVideo?.videoHeight || vbbAnalysis?.srcH || 0;
        const isAborted = () => abortVbb;
        const mobile = isLikelyMobileBrowser();
        const fileBytes = vbbSourceFile?.size || 0;
        const hugeFile = fileBytes >= 120 * 1024 * 1024;
        const longJob = (vbbAnalysis?.duration || 0) >= 90 || plan.ranges.length >= 8 || hugeFile;
        if (mobile && longJob) {
          toast(
            hugeFile
              ? "源视频较大：已改为整片只写入一次并按段抽取，仍可能因内存不足失败。"
              : "视频较长：手机可能因内存不足白屏。已改为按需预览；建议分段处理或用电脑。"
          );
        }
        try {
          await prewarmFfmpegEngine().catch(() => {});
          // 大文件先写入一次，后续片段复用，避免每段再 arrayBuffer 整文件
          if (hugeFile || plan.ranges.length >= 4) {
            try {
              const ff = await getFfmpegInstance();
              await ensureFfmpegInputWritten(ff, vbbSourceFile, () => {});
            } catch (_) {}
          }
          vbbClips = plan.ranges.map((r) => ({
            start: r.start,
            span: r.span,
            srcW,
            srcH,
            gifBlob: null,
            gifUrl: "",
            gifNote: "",
            gifDuration: 0,
            error: "",
            ...vbbPendingJobFields(),
          }));
          renderVbbResults();
          const vbbCrop = await vbbResolveCrop(
            vbbSourceFile,
            srcW,
            srcH,
            Number(vbbVideo?.duration) || Number(vbbAnalysis?.duration) || 0
          );
          let execSrcFps = Number(vbbAnalysis?.srcFps) || 0;
          if (!(execSrcFps >= 5) && typeof detectSourceFps === "function" && vbbSourceFile) {
            execSrcFps = Number(await detectSourceFps(vbbSourceFile).catch(() => 0)) || 0;
          }
          const execMeta = buildVbbFeatureMeta({
            srcW,
            srcH,
            srcFps: execSrcFps,
            fileBytes: vbbSourceFile?.size || 0,
            qualityFirst: vbbQualityFirstOn(),
            crop: vbbCrop,
          });
          const execDuration =
            Number(vbbVideo?.duration) || Number(vbbAnalysis?.duration) || 0;
          if (typeof vbbEnsureSchemeReady === "function") await vbbEnsureSchemeReady();
          for (let i = 0; i < plan.ranges.length; i++) {
            if (abortVbb) throw new Error("已取消");
            const r = plan.ranges[i];
            const clip = vbbClips[i];
            const reuse = resolveVbbSegmentReuse(
              plan.ranges,
              i,
              null,
              plan.encode,
              vbbSpeedFactorForSpan(r.span),
              execMeta
            );
            const reuseSeed = reuse.seed;
            const seedReuse = vbbTrackSeedReuse(reuse.fromCache);
            const activeEncode = reuse.fromCache && reuse.encode ? reuse.encode : plan.encode;
            const isWide = activeEncode === "clarity" || activeEncode === "sharp";
            const encodeTag = activeEncode === "sharp" ? "锐度" : activeEncode === "clarity" ? "清晰" : "";
            const clipLine = (extra = {}) =>
              vbbClipProgressLine(i, plan.ranges.length, {
                reuse: seedReuse.on(),
                ...extra,
              });
            const timeRange = `${formatVbbClock(r.start)}–${formatVbbClock(r.start + r.span)}`;
            const mainLine = () => (encodeTag ? `${clipLine()} · ${encodeTag}` : clipLine());
            const bumpProgress = (localP, sub = timeRange) =>
              setVbbProgress(true, (i + localP) / plan.ranges.length, mainLine(), { sub, busy: true });
            setVbbClipJob(i, { status: "running", progress: 0.02, text: encodeTag ? `${encodeTag}…` : "编码…" });
            setVbbProgress(true, i / plan.ranges.length, mainLine(), { sub: timeRange, busy: true });
            try {
              // 切片窗：与编辑/打点同路校准导出；失败则 prepare 内回退秒切
              const prepared = await prepareVbbEncodeSource(
                vbbSourceFile,
                null,
                srcW,
                srcH,
                execDuration,
                {
                  fromMark: true,
                  startSec: r.start,
                  span: r.span,
                  srcFps: execSrcFps,
                  onProgress: (local, text) => {
                    const p = Math.min(0.12, 0.02 + Math.min(0.1, Number(local) || 0) * 0.1);
                    const stage = vbbTickerLine(text) || "按预览对齐…";
                    setVbbClipJob(i, { status: "running", progress: p, text: stage });
                    bumpProgress(p, stage);
                  },
                }
              );
              if (abortVbb) throw new Error("已取消");
              clip.start = r.start;
              clip.span = prepared.span;
              const encFile = prepared.file;
              const encStart = prepared.startSec;
              const encSpan = prepared.span;
              const encW = prepared.srcW;
              const encH = prepared.srcH;
              const encAlign = {
                keepAligned: true,
                exportedEdit: Boolean(prepared.exportedEdit),
                exactKeepFrames: Boolean(prepared.exportedEdit) || encStart <= 0.0005,
                forceAccurateCut: Boolean(prepared.cutNote) || encStart > 0.05,
                segmentSpans: prepared.segmentSpans,
                srcFps: execSrcFps,
              };
              let encoded;
              let usedFallback = false;
              let usedWidth = reuseSeed && !reuseSeed.usedFallback
                ? reuseSeed.maxW
                : plan.maxW || V2G_BLACKBOX_BASE_W;
              if (isWide && !(reuseSeed && reuseSeed.usedFallback)) {
                const tryEncodeWide = async (maxW, localBase, localSpan) =>
                  encodeBlackboxGif({
                    file: encFile,
                    fps: reuseSeed?.fps || 15,
                    maxW,
                    quality: V2G_BLACKBOX_QUALITY,
                    startSec: encStart,
                    span: encSpan,
                    srcW: encW,
                    srcH: encH,
                    speed: vbbSpeedFactorForSpan(encSpan),
                    crop: vbbCrop,
                    skipWatermark: true,
                    skipBright: true,
                    brightness: 0,
                    isAborted,
                    stageLabel: `#${i + 1}`,
                    ...encAlign,
                    onProgress: (local, text) => {
                      const p = localBase + Math.min(1, local) * localSpan;
                      const stage = vbbTickerLine(text) || `宽${maxW}`;
                      setVbbClipJob(i, { status: "running", progress: Math.min(0.98, p), text: stage });
                      bumpProgress(p, stage);
                    },
                  });
  
                encoded = await tryEncodeWide(usedWidth, 0.12, 0.43);
                if (!encoded?.blob) throw new Error("未产出 GIF");
                encoded = { ...encoded, compressRounds: encoded.compressRounds || 0, maxW: usedWidth };
                while (encoded?.blob?.size > V2G_BLACKBOX_MAX_BYTES && usedWidth > V2G_BLACKBOX_BASE_W) {
                  usedWidth = Math.max(V2G_BLACKBOX_BASE_W, usedWidth - V2G_BLACKBOX_WIDTH_STEP);
                  setVbbClipJob(i, { status: "running", progress: 0.55, text: `降宽 ${usedWidth}` });
                  bumpProgress(0.55, `降宽 ${usedWidth}`);
                  encoded = await tryEncodeWide(usedWidth, 0.55, 0.25);
                  encoded = { ...encoded, compressRounds: 0, maxW: usedWidth };
                }
                if (reuseSeed && encoded?.blob?.size < V2G_BLACKBOX_WIDEN_BYTES && encoded?.blob?.size <= V2G_BLACKBOX_MAX_BYTES) {
                  const hardMax = srcW > 0 ? srcW : V2G_BLACKBOX_WIDTH_HARD_FALLBACK;
                  let nextW = usedWidth + V2G_BLACKBOX_WIDTH_STEP;
                  while (nextW <= hardMax) {
                    if (isAborted()) throw new Error("已取消");
                    const wider = await tryEncodeWide(nextW, 0.72, 0.15);
                    if (wider?.blob?.size > V2G_BLACKBOX_MAX_BYTES) break;
                    encoded = { ...wider, compressRounds: 0, maxW: nextW };
                    usedWidth = nextW;
                    if (encoded.outW > 0 && encoded.outW < nextW - 2) break;
                    nextW += V2G_BLACKBOX_WIDTH_STEP;
                  }
                }
                if (encoded?.blob?.size > V2G_BLACKBOX_MAX_BYTES) {
                  setVbbClipJob(i, { status: "running", progress: 0.8, text: "超限压缩…" });
                  bumpProgress(0.8, "超限压缩");
                  encoded = await encodeBlackboxClip({
                    file: encFile,
                    startSec: encStart,
                    span: encSpan,
                    srcW: encW,
                    srcH: encH,
                    qualityFirst: vbbQualityFirstOn(),
                    isAborted,
                    seed: reuseSeed || null,
                    speedLimitSec: vbbSpeedLimitSec(),
                    crop: vbbCrop,
                    ...encAlign,
                    onProgress: (local, text) => {
                      seedReuse.see(text);
                      const p = 0.8 + Math.min(0.18, local) * 0.18;
                      const stage = vbbTickerLine(text) || "压缩";
                      setVbbClipJob(i, { status: "running", progress: Math.min(0.98, p), text: stage });
                      bumpProgress(p, stage);
                    },
                  });
                  usedFallback = true;
                }
              } else {
                encoded = await encodeBlackboxClip({
                  file: encFile,
                  startSec: encStart,
                  span: encSpan,
                  srcW: encW,
                  srcH: encH,
                  qualityFirst: vbbQualityFirstOn(),
                  isAborted,
                  seed: reuseSeed || null,
                  speedLimitSec: vbbSpeedLimitSec(),
                  crop: vbbCrop,
                  ...encAlign,
                  onProgress: (local, text) => {
                    seedReuse.see(text);
                    const p = Math.min(0.98, 0.12 + Math.min(0.86, Number(local) || 0) * 0.86);
                    const stage = vbbTickerLine(text) || "编码…";
                    setVbbClipJob(i, { status: "running", progress: p, text: stage });
                    bumpProgress(p, stage);
                  },
                });
                if (reuseSeed?.usedFallback) usedFallback = true;
                if (encoded?.maxW) usedWidth = encoded.maxW;
              }
              if (!encoded?.blob) throw new Error("未产出 GIF");
              if (encoded.blob.size > V2G_BLACKBOX_MAX_BYTES) {
                throw new Error(`仍超 ${blackboxBudgetLabel()}（${formatKb(encoded.blob.size)}）`);
              }
              // 与整段/批量同一套：挂 meta + gifNote（含画质），勿手写漏掉 gifskiQuality
              const extraBits = [];
              // 黑盒：只有 seedDelivered。清晰/锐度直出且没掉进黑盒阶梯，才仍算沿用。
              const heldScheme =
                vbbEncodeUsedSeed(encoded) ||
                (Boolean(reuse.fromCache) && isWide && !usedFallback);
              if (heldScheme) extraBits.push("沿用方案");
              if (prepared.cutNote) extraBits.push(prepared.cutNote);
              if (usedFallback) extraBits.push("超限");
              else if (isWide && usedWidth !== (plan.maxW || V2G_BLACKBOX_BASE_W)) {
                extraBits.push(`已降宽${usedWidth}`);
              }
              if (vbbCrop) extraBits.push("去色边");
              applyVbbClipEncoded(clip, encoded, extraBits);
              const seedSnap = snapshotVbbEncodeSeed(encoded, {
                usedWidth,
                usedFallback,
                srcW,
                srcH,
                effW: execMeta.effW,
                effH: execMeta.effH,
                srcFps: execSrcFps || Number(encoded.srcFps) || 0,
                fileBytes: execMeta.fileBytes,
                qualityFirst: execMeta.qualityFirst,
              });
              saveVbbSpanScheme(r.span, seedSnap, usedFallback ? "blackbox" : activeEncode);
              setVbbClipJob(i, {
                status: "done",
                progress: 1,
                text: "完成",
              });
              notifyVbbProgress(i, plan.ranges.length);
              maybeAutoDownloadVbbGif(clip, i);
            } catch (err) {
              if (abortVbb || String(err && err.message) === "已取消") {
                if (clip && !clip.gifBlob) {
                  clip.error = "已取消";
                  setVbbClipJob(i, { status: "error", progress: 0, text: "已取消" });
                }
                throw new Error("已取消");
              }
              reportVbbEncodeError(err, clip);
              setVbbClipJob(i, { status: "error", progress: 1, text: "失败" });
            }
            // 只刷新列表元数据，不自动展开全部预览
            refreshVbbClipRow(i);
            // 同文件多段：桌面保留 Worker+输入缓存；手机才拆重建
            const moreRanges = i < plan.ranges.length - 1 && !abortVbb;
            await releaseVbbEncodeHeapAfterClip({
              serial: true,
              recycleFfmpeg: mobile,
              clearInput: mobile,
              restMs: mobile ? (hugeFile ? 320 : 200) : 16,
              prewarm: mobile && moreRanges,
              label: moreRanges ? (mobile ? "重建编码器 · 准备下一段…" : "清试算缓存…") : "",
            });
            if (moreRanges && mobile && hugeFile) {
              try {
                const ff = await getFfmpegInstance();
                await ensureFfmpegInputWritten(ff, vbbSourceFile, () => {});
              } catch (_) {}
            }
          }
          const gifs = vbbClips.map((c, i) => ({ c, i })).filter((x) => x.c.gifBlob);
          const failN = vbbClips.filter((c) => c.error || !c.gifBlob).length;
          setVbbProgress(true, 1, `完成 · 成功 ${gifs.length}/${vbbClips.length}`);
          clearVbbClipJobs();
          renderVbbResults();
          setVbbButtons();
          if (gifs.length) {
            if (isAutoPackZipEnabled()) {
              await packDownloadVbbGifs({ auto: true });
              toast(
                failN
                  ? `完成，${failN} 段有问题 · 已打包下载 GIF`
                  : `已生成 ${gifs.length} 个 GIF · 已打包下载（可点「预览」查看）`
              );
            } else {
              toast(
                failN
                  ? `完成，${failN} 段有问题 · 可点「打包下载全部 GIF」`
                  : `已生成 ${gifs.length} 个 GIF · 可点「打包下载全部 GIF」预览后自行打包`
              );
            }
            if (typeof maybeAutoShareGallery === "function") {
              await maybeAutoShareGallery(
                gifs.map((x) => ({ name: vbbGifDownloadName(x.c, x.i), blob: x.c.gifBlob })),
                { zipName: "blackbox-clips.zip", title: "黑盒 GIF", zipBlobs }
              );
            }
          } else {
            toast(failN ? `完成，${failN} 段有问题` : "未生成 GIF");
          }
        } catch (err) {
          if (String(err && err.message) !== "已取消") {
            markVbbNeedReselect(err);
            setError(vbbError, vbbFriendlyErr(err));
          } else toastVbbCancelled();
          clearVbbClipJobs();
          renderVbbResults();
        } finally {
          finishVbbJob(jobEpoch);
        }
      }
  
      async function runVbbMerge() {
        const blobs = vbbClips.map((c) => c.gifBlob).filter(Boolean);
        if (vbbBusy) return;
        if (blobs.length < 2) {
          // 原来是静默 return，点了像没反应 → 给出明确提示
          toast("至少要 2 条已生成的 GIF 才能合并");
          setError(vbbError, "至少要 2 条已生成的 GIF 才能合并");
          return;
        }
        const jobEpoch = beginVbbJob();
        setVbbButtons();
        setError(vbbError, "");
        hideVbbMergedBlock();
        try {
          let blob = await mergeGifBlobs(blobs, (ratio, text) =>
            setVbbProgress(true, ratio * 0.55, "合并 GIF", { sub: text, busy: ratio < 1 })
          );
          const mergedBefore = blob.size;
          let compressRounds = 0;
          if (blob.size > V2G_BLACKBOX_MAX_BYTES) {
            setVbbProgress(true, 0.58, "超限压缩", { busy: true });
            const compressed = await M.compressExistingGifToBlackbox(blob, (ratio, text) =>
              setVbbProgress(true, 0.58 + ratio * 0.4, "压缩", { sub: vbbTickerLine(text), busy: ratio < 1 })
            , () => abortVbb);
            blob = compressed.blob;
            compressRounds = compressed.compressRounds || 0;
            if (!compressed.ok || blob.size > V2G_BLACKBOX_MAX_BYTES) {
              setError(
                vbbError,
                `合并后仍超 ${blackboxBudgetLabel()}（${formatKb(blob.size)}）· 已压 ${compressRounds} 轮，未提供下载。建议减少段数或缩短片段`
              );
              setVbbProgress(true, 1, `合并失败 · 仍超 ${blackboxBudgetLabel()}`);
              toast(`合并失败：仍超 ${blackboxBudgetLabel()}（${formatKb(blob.size)}）`);
              return;
            }
          }
          showVbbMergedBlock(blob, {
            beforeSize: mergedBefore,
            compressRounds,
            downloadName: "blackbox-merged.gif",
          });
          setVbbProgress(true, 1, `合并完成 · ${formatKb(blob.size)} · ≤${blackboxBudgetLabel()}`);
          toast("已合并为一条 GIF");
        } catch (err) {
          setVbbProgress(false, 0, "");
          if (abortVbb || String(err?.message) === "已取消") toastVbbCancelled();
          else setError(vbbError, err.message || String(err));
        } finally {
          finishVbbJob(jobEpoch);
        }
      }
  
      function bindVbbOnce(el, key, handler) {
        if (!el || el.dataset[key]) return;
        el.dataset[key] = "1";
        el.addEventListener("click", handler);
      }
  
      bindPanel("vbb", (root) => {
        root = root || document.getElementById("vbb");
        ensureVbbScrollGuard();
        try {
          revealAutoShareGalleryUi?.();
        } catch (_) {}
        vbbFile = $("#vbb-file", root);
        vbbVideo = $("#vbb-video", root);
        vbbMeta = $("#vbb-meta", root);
        const vbbMaxMb = $("#vbb-max-mb", root);
        if (vbbMaxMb) {
          const snapMb = (raw) => {
            const n = Math.max(1, Math.min(200, Number(raw) || 10));
            if (vbbMaxMb.tagName === "SELECT") {
              const opts = [...vbbMaxMb.options].map((o) => Number(o.value)).filter((x) => x > 0);
              if (!opts.includes(n)) {
                let best = opts[0] || 10;
                let bestD = Math.abs(best - n);
                for (const o of opts) {
                  const d = Math.abs(o - n);
                  if (d < bestD) {
                    best = o;
                    bestD = d;
                  }
                }
                return best;
              }
            }
            return n;
          };
          try { vbbMaxMb.value = String(snapMb(blackboxMaxMb())); } catch (_) {}
          vbbMaxMb.addEventListener("change", () => {
            const v = setBlackboxMaxMb(snapMb(vbbMaxMb.value));
            vbbMaxMb.value = String(v);
            toast(`黑盒上限已设为 ${v} MB`);
          });
        }
        const vbbQFirst = $("#vbb-quality-first", root);
        if (vbbQFirst) {
          try {
            vbbQFirst.checked = localStorage.getItem(VBB_QUALITY_FIRST_KEY) === "1";
          } catch (_) {}
          vbbQFirst.addEventListener("change", () => {
            try {
              localStorage.setItem(VBB_QUALITY_FIRST_KEY, vbbQFirst.checked ? "1" : "0");
            } catch (_) {}
            toast(
              vbbQFirst.checked
                ? "画质优先：全程守 ≥80 再降宽/降帧"
                : "已关画质优先：长片仍保流畅（可低于80）"
            );
          });
        }
        // ---- 性能档 + 分块编码（仅手机显示分块）：建议值预填 + 记住用户改过的值 ----
        (function bindVbbPerfAndChunk() {
          const perfEl = $("#vbb-perf", root);
          if (perfEl && typeof readMediaPerfMode === "function") {
            try { perfEl.value = readMediaPerfMode(); } catch (_) { perfEl.value = "auto"; }
            const tipPerf = () => {
              try {
                const p = mediaPerfProfile();
                toast(`性能：${p.label}（${p.tier}）· 帧上限 ${p.gifskiMaxFrames} · 加宽探 ${p.widenProbes} 次`);
              } catch (_) {}
            };
            perfEl.addEventListener("change", () => {
              const mode = setMediaPerfMode(perfEl.value);
              perfEl.value = mode;
              tipPerf();
              // 切换档位后刷新分块建议
              try { vbbVideo?.dispatchEvent(new Event("loadedmetadata")); } catch (_) {}
            });
          }
          const enable = $("#vbb-chunk-enable", root);
          const countEl = $("#vbb-chunk-count", root);
          const hintEl = $("#vbb-chunk-hint", root);
          if (!enable && !countEl) return;
          // 上次编码中途被系统杀掉（OOM）→ 自动调大分块数，避免再撞同一堵墙
          try {
            if (localStorage.getItem("devtools-vbb-running")) {
              localStorage.removeItem("devtools-vbb-running");
              const prev = readVbbChunkCfg();
              const next = Math.min(64, Math.max(2, (prev.count || 1) * 2));
              saveVbbChunkCfg({ on: true, count: next });
              setTimeout(() => toast(`上次处理因内存不足被系统中断，已把分块数调到 ${next}`), 400);
            }
          } catch (_) {}
          const cfg = readVbbChunkCfg();
          let userSet = cfg.count != null; // 用户手动改过 → 不再跟随建议值
          const hasSavedOn = (() => {
            try {
              const raw = localStorage.getItem(VBB_CHUNK_KEY);
              if (!raw) return false;
              const j = JSON.parse(raw);
              return Object.prototype.hasOwnProperty.call(j, "on");
            } catch (_) {
              return false;
            }
          })();
          if (enable) {
            if (hasSavedOn) enable.checked = cfg.on;
            else enable.checked = Boolean(currentMediaPerf().preferChunkByDefault);
          }
          if (countEl && userSet) countEl.value = String(cfg.count);
          const sync = () => {
            const rec = vbbRecommendChunkCount();
            if (countEl) {
              countEl.disabled = enable ? !enable.checked : false;
              // 未手改 → 用「自动」档，由编码器按内存预算分块
              if (!userSet) countEl.value = "";
            }
            if (hintEl) {
              hintEl.textContent = "";
              hintEl.hidden = true;
            }
          };
          const persist = () => {
            const raw = String(countEl && countEl.value != null ? countEl.value : "").trim();
            const n = Math.floor(Number(raw));
            saveVbbChunkCfg({ on: enable ? enable.checked : true, count: n >= 1 ? Math.min(64, n) : null });
          };
          enable?.addEventListener("change", () => { persist(); sync(); });
          countEl?.addEventListener("change", () => {
            userSet = String(countEl.value || "").trim() !== "";
            persist();
          });
          // 每换一支视频都重新按「当前视频」自动填写建议块数（上一支手改的值不沿用到新视频）
          vbbVideo?.addEventListener("loadedmetadata", () => { userSet = false; sync(); });
          sync();
        })();
        // ---- 多图 → GIF：只有一个「每张时长」输入，宽度/质量按黑盒规则自动 ----
        (function bindVbbImages() {
          const imagesPanel = $("#vbb-images-panel", root);
          const videoBtn = $("#vbb-input-video", root);
          const imagesBtn = $("#vbb-input-images", root);
          const fileInput = $("#vbb-img-file", root);
          const dropEl = $("#vbb-img-drop", root);
          const listEl = $("#vbb-img-list", root);
          const holdRange = $("#vbb-hold", root);
          const holdNum = $("#vbb-hold-num", root);
          const previewEl = $("#vbb-img-preview", root);
          const resultEl = $("#vbb-img-result", root);
          const resultWrap = $("#vbb-img-result-wrap", root);
          const fillSel = $("#vbb-fill", root);
          const metaEl = $("#vbb-img-meta", root);
          const genBtn = $("#vbb-img-generate", root);
          const dlEl = $("#vbb-img-download", root);
          const errEl = $("#vbb-img-error", root);
          const progEl = $("#vbb-img-progress", root);
          const progFill = $("#vbb-img-progress-fill", root);
          const progPct = $("#vbb-img-progress-pct", root);
          const progText = $("#vbb-img-progress-text", root);
          if (!imagesPanel || !holdRange || !fileInput) return;

          const MAX_IMAGES = 60;
          const st = {
            items: [],
            hold: 1,
            blob: null,
            url: "",
            playTimer: 0,
            playIdx: 0,
            encTimer: 0,
            gen: 0,
            busy: false,
            autoNote: "",
            fill: "auto",
            manualDone: false,
          };
          const setErr = (m) => setError(errEl, m || "");
          const setMeta = (m) => {
            if (metaEl) metaEl.textContent = m || "";
          };
          const setProg = (on, ratio, text) => {
            if (!progEl) return;
            progEl.hidden = !on;
            const r = Math.max(0, Math.min(1, Number(ratio) || 0));
            if (progFill) progFill.style.width = `${Math.round(r * 100)}%`;
            if (progPct) progPct.textContent = `${Math.round(r * 100)}%`;
            if (progText && text) progText.textContent = text;
          };
          const bytesOf = (data) => {
            const src = data instanceof Uint8Array ? data : new Uint8Array(data);
            const copy = new Uint8Array(src.byteLength);
            copy.set(src);
            return copy;
          };
          const fmt = (n) => (typeof formatKb === "function" ? formatKb(n) : `${Math.round(n / 1024)}KB`);

          function updateButtons() {
            const has = st.items.length > 0;
            // 生成按钮始终可点：自动预览编码期间点了就作废自动任务、立刻手动生成（不再等它跑完）
            if (genBtn) genBtn.disabled = !has;
            if (dlEl) dlEl.hidden = !(st.url && st.manualDone);
          }

          const previewNoteEl = $("#vbb-img-preview-note", root);
          const setPreviewNote = (m) => {
            if (previewNoteEl) previewNoteEl.textContent = m || "";
          };

          function clearItems() {
            stopPlay();
            window.clearTimeout(st.encTimer);
            st.gen += 1; // 作废在跑的编码
            st.items.forEach((it) => {
              try {
                URL.revokeObjectURL(it.url);
              } catch (_) {}
            });
            st.items = [];
            invalidateResult();
            if (previewEl) {
              previewEl.hidden = true;
              previewEl.removeAttribute("src");
            }
            setPreviewNote("");
            setProg(false, 0);
            renderList();
            updateButtons();
          }

          /** 图片集合变化 → 作废旧结果（并恢复自动预览编码） */
          function invalidateResult() {
            st.manualDone = false;
            if (st.url) {
              try {
                URL.revokeObjectURL(st.url);
              } catch (_) {}
            }
            st.url = "";
            st.blob = null;
            if (resultWrap) resultWrap.hidden = true;
            if (resultEl) {
              resultEl.hidden = true;
              resultEl.removeAttribute("src");
            }
            if (dlEl) {
              dlEl.hidden = true;
              dlEl.removeAttribute("href");
            }
          }

          function stopPlay() {
            if (st.playTimer) {
              clearInterval(st.playTimer);
              st.playTimer = 0;
            }
          }
          function startPlay() {
            stopPlay();
            if (!previewEl || st.items.length === 0) return;
            previewEl.hidden = false;
            st.playIdx = Math.min(st.playIdx, st.items.length - 1);
            previewEl.src = st.items[st.playIdx].url;
            setPreviewNote(`第 ${st.playIdx + 1}/${st.items.length} 张 · 每张 ${st.hold}s`);
            if (st.items.length < 2) return;
            st.playTimer = setInterval(() => {
              st.playIdx = (st.playIdx + 1) % st.items.length;
              try {
                previewEl.src = st.items[st.playIdx].url;
              } catch (_) {}
              setPreviewNote(`第 ${st.playIdx + 1}/${st.items.length} 张 · 每张 ${st.hold}s`);
            }, Math.max(100, Math.round(st.hold * 1000)));
          }

          function renderList() {
            if (!listEl) return;
            listEl.innerHTML = st.items
              .map(
                (it, i) =>
                  `<div class="vbb-img-item" data-i="${i}" draggable="true">` +
                  `<img src="${it.url}" alt="" loading="lazy" />` +
                  `<span class="vbb-img-name">${escapeHtml(String(it.file.name || "").slice(0, 18))}</span>` +
                  `<span class="vbb-img-ops">` +
                  `<button type="button" class="ghost-btn" data-img-move="-1" data-i="${i}" title="前移"${
                    i === 0 ? " disabled" : ""
                  }>‹</button>` +
                  `<button type="button" class="ghost-btn" data-img-move="1" data-i="${i}" title="后移"${
                    i === st.items.length - 1 ? " disabled" : ""
                  }>›</button>` +
                  `<button type="button" class="ghost-btn" data-img-rm="${i}" title="移除">✕</button>` +
                  `</span></div>`
              )
              .join("");
          }

          function scheduleEncode(delay = 520) {
            window.clearTimeout(st.encTimer);
            if (!st.items.length) return;
            // 点过「生成」后不再自动重编码：改时长只影响下次手动生成，预览保持不动
            if (st.manualDone) return;
            st.encTimer = window.setTimeout(() => void requestEncode(false), delay);
          }

          /** 取图片边缘平均色做填充色：尺寸不一时比纯黑边好看（自动，无需用户输入） */
          function edgeColorOf(ctx, w, h) {
            try {
              const pts = [];
              const step = Math.max(1, Math.floor(Math.min(w, h) / 24));
              for (let x = 0; x < w; x += step) {
                pts.push([x, 1], [x, h - 2]);
              }
              for (let y = 0; y < h; y += step) {
                pts.push([1, y], [w - 2, y]);
              }
              let r = 0;
              let g = 0;
              let b = 0;
              let n = 0;
              for (const [x, y] of pts) {
                const d = ctx.getImageData(Math.min(w - 1, Math.max(0, x)), Math.min(h - 1, Math.max(0, y)), 1, 1).data;
                r += d[0];
                g += d[1];
                b += d[2];
                n += 1;
              }
              if (!n) return "#000";
              return `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`;
            } catch (_) {
              return "#000";
            }
          }

          async function normalizePng(item, W, H, fill) {
            const bmp = await createImageBitmap(item.file);
            const canvas = document.createElement("canvas");
            canvas.width = W;
            canvas.height = H;
            const ctx = canvas.getContext("2d");
            if (fill !== "transparent") {
              // 填充色：自动 = 该图边缘平均色（比纯黑边好看）；黑/白按选择
              let pad = "#000";
              if (fill === "white") pad = "#fff";
              else if (fill !== "black") {
                const tmp = document.createElement("canvas");
                tmp.width = bmp.width;
                tmp.height = bmp.height;
                const tctx = tmp.getContext("2d");
                tctx.drawImage(bmp, 0, 0);
                pad = edgeColorOf(tctx, bmp.width, bmp.height);
              }
              ctx.fillStyle = pad;
              ctx.fillRect(0, 0, W, H);
            }
            const scale = Math.min(W / bmp.width, H / bmp.height);
            const dw = Math.max(1, Math.round(bmp.width * scale));
            const dh = Math.max(1, Math.round(bmp.height * scale));
            ctx.drawImage(bmp, Math.round((W - dw) / 2), Math.round((H - dh) / 2), dw, dh);
            bmp.close?.();
            return await new Promise((res) => canvas.toBlob((b) => res(b), "image/png"));
          }

          /** 一次编码：多图 → 调色板 GIF（temp 文件名带 runId，避免并发互相覆盖） */
          async function encodeOnce(ff, W, H, colors, onRatio, runId, fill) {
            const rid = String(runId || 0);
            const names = [];
            for (let i = 0; i < st.items.length; i += 1) {
              const nm = `vim-${rid}-${i}.png`;
              const png = await normalizePng(st.items[i], W, H, fill);
              await ff.writeFile(nm, await fetchFileBytes(png));
              names.push(nm);
              onRatio?.(0.1 + (i / st.items.length) * 0.35, `处理图片 ${i + 1}/${st.items.length}`);
            }
            const hold = Math.max(0.1, st.hold);
            onRatio?.(0.5, "编码 GIF…");
            // 透明填充需保留 alpha（GIF 只支持 1-bit 透明）
            const vf =
              fill === "transparent"
                ? `scale=${W}:${H}:flags=lanczos,split[a][b];` +
                  `[a]palettegen=max_colors=${colors}:stats_mode=full:reserve_transparent=1[p];` +
                  `[b][p]paletteuse=dither=sierra2:alpha_threshold=128:diff_mode=rectangle`
                : `scale=${W}:${H}:flags=lanczos,split[a][b];` +
                  `[a]palettegen=max_colors=${colors}:stats_mode=full[p];` +
                  `[b][p]paletteuse=dither=sierra2:diff_mode=rectangle`;
            // 用 image2 定帧率：每帧时长 = hold（精确，不会像 concat 那样多算末帧）
            const fps = Math.max(0.02, 1 / hold);
            const outName = `vim-out-${rid}.gif`;
            const code = await ff.exec([
              "-framerate", fps.toFixed(6),
              "-start_number", "0",
              "-i", `vim-${rid}-%d.png`,
              "-vf", vf,
              "-loop", "0", "-y", outName,
            ]);
            if (code !== 0) throw new Error(`编码失败（code=${code}）`);
            const data = await ff.readFile(outName);
            let blob = new Blob([bytesOf(data)], { type: "image/gif" });
            onRatio?.(0.75, "优化 GIF…");
            try {
              blob = await compressGifBlob(blob, "standard", () => {});
            } catch (_) {}
            for (const nm of names) {
              try {
                await ff.deleteFile(nm);
              } catch (_) {}
            }
            try {
              await ff.deleteFile(outName);
            } catch (_) {}
            return blob;
          }

          // 串行化：同一时刻只跑一个编码，避免「点生成」与防抖自动编码抢 ffmpeg 实例/临时文件
          let encodeChain = Promise.resolve();
          function requestEncode(isManual) {
            const myGen = ++st.gen; // 作废在跑/排队的旧任务
            encodeChain = encodeChain
              .catch(() => {})
              .then(() => (myGen === st.gen ? encode(isManual, myGen) : null))
              .catch(() => {});
            return encodeChain;
          }

          async function encode(isManual, myGen) {
            if (!st.items.length) return;
            st.busy = true;
            updateButtons();
            setErr("");
            if (isManual) setProg(true, 0.02, "准备…");
            try {
              const W0 = V2G_BLACKBOX_BASE_W;
              const colors0 = gifQualityToMaxColors(V2G_BLACKBOX_QUALITY);
              const first = st.items[0];
              const ratio0 = first.w > 0 && first.h > 0 ? first.h / first.w : 0.5625;
              const H0 = Math.max(2, Math.round((W0 * ratio0) / 2) * 2);
              const ff = await getFfmpegInstance((ratio, text) => {
                if (isManual) setProg(true, 0.02 + (Number(ratio) || 0) * 0.08, text || "加载编码器…");
              });
              let blob = await encodeOnce(ff, W0, H0, colors0, (r, t) => {
                if (isManual) setProg(true, r, t);
              }, myGen, st.fill);
              // 超黑盒上限 → 自动降级（先降宽度，再降色数）
              const budget = blackboxMaxMb() * 1024 * 1024;
              let W = W0;
              let colors = colors0;
              let round = 0;
              while (blob.size > budget && round < 5) {
                round += 1;
                W = Math.max(120, Math.round(W0 * Math.pow(0.82, round)));
                colors = round >= 3 ? Math.max(96, Math.round(colors0 / 2)) : colors0;
                const H = Math.max(2, Math.round((W * ratio0) / 2) * 2);
                if (isManual) setProg(true, 0.8, `超上限，自动降到 ${W}px / ${colors} 色…`);
                blob = await encodeOnce(ff, W, H, colors, () => {}, myGen, st.fill);
              }
              if (myGen !== st.gen) return; // 期间又改了时长 → 丢弃这次结果
              // 体积有余（< 上限的 5/6）→ 与黑盒视频一致：自动加宽，把预算用在清晰度上
              const widenGate = Math.round(budget * (5 / 6));
              let srcMinW = 0;
              try {
                const ws = st.items.map((i) => Number(i.w) || 0).filter((w) => w > 0);
                srcMinW = ws.length ? Math.min(...ws) : 0;
              } catch (_) {}
              if (blob.size < widenGate && srcMinW > W) {
                let lo = W;
                let hi = srcMinW;
                for (let i = 0; i < 6 && hi - lo > 16; i += 1) {
                  const mid = Math.max(lo + 2, Math.round((lo + hi) / 4) * 2);
                  if (mid >= hi) break;
                  if (isManual) setProg(true, 0.86, `有余量，加宽试探 ${mid}px…`);
                  const Hm = Math.max(2, Math.round((mid * ratio0) / 2) * 2);
                  const cand = await encodeOnce(ff, mid, Hm, colors, () => {}, myGen, st.fill);
                  if (myGen !== st.gen) return;
                  if (cand.size <= budget) {
                    blob = cand;
                    W = mid;
                    lo = mid;
                  } else {
                    hi = mid;
                  }
                }
              }
              if (myGen !== st.gen) return; // 期间又改了时长 → 丢弃这次结果
              if (blob.size > budget) {
                if (isManual) {
                  setErr(`无法压到 ${Math.round(budget / (1024 * 1024))}MB（当前 ${fmt(blob.size)}）· 未提供下载`);
                  setProg(false, 0);
                }
                return;
              }
              if (st.url) {
                try {
                  URL.revokeObjectURL(st.url);
                } catch (_) {}
              }
              st.blob = blob;
              st.url = URL.createObjectURL(blob);
              if (previewEl) {
                previewEl.hidden = false;
              }
              // 只有点「生成」才显示结果图（自动预览编码不出结果，避免提前出现）
              if (isManual) {
                if (resultWrap) resultWrap.hidden = false;
                if (resultEl) {
                  resultEl.hidden = false;
                  resultEl.src = st.url;
                }
                stopPlay(); // 生成后停止轮播，省电；改时长会重新开始
                if (dlEl) {
                  dlEl.hidden = false;
                  dlEl.href = st.url;
                  dlEl.download = `images-${st.items.length}x${String(st.hold).replace(".", "_")}s.gif`;
                }
              }
              setPreviewNote(`第 ${(st.playIdx || 0) + 1}/${st.items.length} 张 · 每张 ${st.hold}s`);
              st.autoNote = `自动：宽 ${W} · ${colors} 色`;
              const fpsTxt = String(Math.round((1 / Math.max(0.1, st.hold)) * 10) / 10);
              setMeta(
                `${st.items.length} 张 · 每张 ${st.hold}s · ${fpsTxt} fps · 共 ${(st.items.length * st.hold).toFixed(1)}s · ${st.autoNote} · ${fmt(
                  blob.size
                )}${round ? ` · 已自动降级 ${round} 次` : ""}`
              );
              setProg(false, 0);
            } catch (err) {
              if (isManual) setErr(err?.message || String(err));
              setProg(false, 0);
            } finally {
              st.busy = false;
              updateButtons();
            }
          }

          function syncHold(v, fromRange) {
            let n = Number(v);
            if (!Number.isFinite(n)) n = 1;
            // 白名单 0.5 步进（与下拉档位一致）
            n = Math.max(0.5, Math.min(5, Math.round(n * 2) / 2));
            st.hold = n;
            if (fromRange && holdNum) holdNum.value = String(n);
            if (!fromRange && holdRange) holdRange.value = String(n);
            startPlay();
            scheduleEncode();
          }

          function setMode(mode) {
            const images = mode === "images";
            root.classList.toggle("is-images-mode", images);
            imagesPanel.hidden = !images;
            videoBtn?.classList.toggle("is-active", !images);
            imagesBtn?.classList.toggle("is-active", images);
            if (images) {
              startPlay();
              scheduleEncode();
            } else {
              stopPlay();
            }
          }

          videoBtn?.addEventListener("click", () => setMode("video"));
          imagesBtn?.addEventListener("click", () => setMode("images"));

          fileInput.addEventListener("change", () => {
            void addFiles(fileInput.files);
            fileInput.value = "";
          });
          $("#vbb-img-clear", root)?.addEventListener("click", () => {
            clearItems();
            setMeta("拖入图片即可");
          });
          holdRange.addEventListener("input", () => syncHold(holdRange.value, true));
          holdNum?.addEventListener("change", () => syncHold(holdNum.value, false));
          holdNum?.addEventListener("input", () => syncHold(holdNum.value, false));
          // 填充方式：自动色（默认）/ 黑 / 白 / 透明
          if (fillSel) {
            try {
              const v = localStorage.getItem("devtools-vbb-img-fill");
              if (v) fillSel.value = v;
            } catch (_) {}
            st.fill = fillSel.value || "auto";
            fillSel.addEventListener("change", () => {
              st.fill = fillSel.value || "auto";
              try {
                localStorage.setItem("devtools-vbb-img-fill", st.fill);
              } catch (_) {}
              invalidateResult();
              if (!st.manualDone) scheduleEncode(200);
            });
          }
          genBtn?.addEventListener("click", () => {
            if (!st.items.length) {
              setErr("先拖入图片再生成");
              return;
            }
            // 自动预览编码还在跑 → 直接作废它并立刻手动生成（requestEncode 会 ++gen 作废旧任务）
            st.manualDone = true; // 之后改时长不再自动重编码
            void requestEncode(true);
          });
          listEl?.addEventListener("click", (e) => {
            const rm = e.target.closest?.("[data-img-rm]");
            if (rm) {
              const i = Number(rm.dataset.imgRm);
              const it = st.items[i];
              if (it) {
                try {
                  URL.revokeObjectURL(it.url);
                } catch (_) {}
                st.items.splice(i, 1);
              }
              invalidateResult();
              renderList();
              updateButtons();
              startPlay();
              scheduleEncode(200);
              return;
            }
            const mv = e.target.closest?.("[data-img-move]");
            if (mv) {
              const i = Number(mv.dataset.i);
              const dir = Number(mv.dataset.imgMove);
              const j = i + dir;
              if (j >= 0 && j < st.items.length) {
                const [it] = st.items.splice(i, 1);
                st.items.splice(j, 0, it);
                invalidateResult();
                renderList();
                startPlay();
                scheduleEncode(200);
              }
            }
          });
          // 拖拽排序（桌面）
          listEl?.addEventListener("dragover", (e) => {
            if (e.target.closest?.(".vbb-img-item")) e.preventDefault();
          });
          listEl?.addEventListener("drop", (e) => {
            e.preventDefault();
            const from = Number(e.dataTransfer?.getData("text/plain"));
            const to = Number(e.target.closest?.(".vbb-img-item")?.dataset?.i);
            if (!Number.isFinite(from) || !Number.isFinite(to) || from === to) return;
            const [it] = st.items.splice(from, 1);
            st.items.splice(to, 0, it);
            invalidateResult();
            renderList();
            scheduleEncode(200);
          });
          listEl?.addEventListener("dragstart", (e) => {
            const it = e.target.closest?.(".vbb-img-item");
            if (!it) return;
            try {
              e.dataTransfer.setData("text/plain", it.dataset.i);
            } catch (_) {}
          });

          // 面板拖入图片
          const panelEl = $("#vbb", root) || root;
          ["dragenter", "dragover"].forEach((ev) =>
            panelEl.addEventListener(ev, (e) => {
              if (!e.dataTransfer) return;
              e.preventDefault();
              dropEl?.classList.add("is-over");
            })
          );
          panelEl.addEventListener("dragleave", (e) => {
            if (e.target === panelEl || e.target === dropEl) dropEl?.classList.remove("is-over");
          });
          panelEl.addEventListener("drop", (e) => {
            dropEl?.classList.remove("is-over");
            const files = [...(e.dataTransfer?.files || [])];
            if (!files.length) return;
            const onlyImages = files.every(
              (f) => /^image\//.test(f.type || "") || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name || "")
            );
            if (!onlyImages) return; // 视频交给原流程
            e.preventDefault();
            setMode("images");
            void addFiles(files);
          });

          async function addFiles(fileList) {
            const files = [...(fileList || [])].filter(
              (f) => /^image\//.test(f.type || "") || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name || "")
            );
            if (!files.length) {
              setErr("没有可用的图片（支持 PNG / JPG / WebP / GIF / BMP）");
              return;
            }
            setErr("");
            const room = MAX_IMAGES - st.items.length;
            if (room <= 0) {
              setErr(`最多 ${MAX_IMAGES} 张`);
              return;
            }
            if (files.length > room) setErr(`最多 ${MAX_IMAGES} 张，已忽略多余的 ${files.length - room} 张`);
            for (const f of files.slice(0, room)) {
              const url = URL.createObjectURL(f);
              let w = 0;
              let h = 0;
              try {
                const bmp = await createImageBitmap(f);
                w = bmp.width;
                h = bmp.height;
                bmp.close?.();
              } catch (_) {}
              st.items.push({ file: f, url, w, h });
            }
            invalidateResult();
            renderList();
            updateButtons();
            startPlay();
            scheduleEncode();
          }

          // 初始：按黑盒默认值
          syncHold(holdRange.value, true);
          setMeta("拖入图片即可");
        })();

        const vbbSpeedChk = $("#vbb-speed-limit", root);
        const vbbSpeedSec = $("#vbb-speed-sec", root);
        const vbbAutoDlEach = $("#vbb-auto-dl-each", root);
        if (vbbAutoDlEach) {
          try {
            vbbAutoDlEach.checked = isVbbAutoDlEachEnabled();
          } catch (_) {}
          vbbAutoDlEach.addEventListener("change", () => {
            const on = Boolean(vbbAutoDlEach.checked);
            setVbbAutoDlEachEnabled(on);
            toast(on ? "已开启：每段 GIF 完成后立刻下载" : "已关闭：需手动下载或打包");
          });
        }
        if (vbbSpeedChk) {
          try { vbbSpeedChk.checked = localStorage.getItem("devtools-vbb-speed-on") === "1"; } catch (_) {}
          vbbSpeedChk.addEventListener("change", () => {
            try { localStorage.setItem("devtools-vbb-speed-on", vbbSpeedChk.checked ? "1" : "0"); } catch (_) {}
          });
        }
        if (vbbSpeedSec) {
          const snapSpeed = (raw) => {
            const n = Math.max(3, Math.min(120, Number(raw) || 20));
            if (vbbSpeedSec.tagName !== "SELECT") return n;
            const opts = [...vbbSpeedSec.options].map((o) => Number(o.value)).filter((x) => x > 0);
            if (opts.includes(n)) return n;
            let best = opts[0] || 20;
            let bestD = Math.abs(best - n);
            for (const o of opts) {
              const d = Math.abs(o - n);
              if (d < bestD) {
                best = o;
                bestD = d;
              }
            }
            return best;
          };
          try {
            const sv = localStorage.getItem("devtools-vbb-speed-sec");
            if (sv) vbbSpeedSec.value = String(snapSpeed(sv));
          } catch (_) {}
          vbbSpeedSec.addEventListener("change", () => {
            const v = snapSpeed(vbbSpeedSec.value);
            vbbSpeedSec.value = String(v);
            try { localStorage.setItem("devtools-vbb-speed-sec", String(v)); } catch (_) {}
          });
        }
        // 完成通知 / 防息屏设置（默认全开，范围默认「每个都提示」）
        const vbbWakeChk = $("#vbb-wake-lock", root);
        const vbbSoundChk = $("#vbb-notify-sound", root);
        const vbbVibChk = $("#vbb-notify-vibrate", root);
        const vbbScopeSel = $("#vbb-notify-scope", root);
        if (vbbWakeChk) {
          vbbWakeChk.checked = DN.wakeEnabled?.() ?? true;
          vbbWakeChk.addEventListener("change", () => DN.setWakeEnabled?.(vbbWakeChk.checked));
        }
        if (vbbSoundChk) {
          vbbSoundChk.checked = DN.soundEnabled?.() ?? true;
          vbbSoundChk.addEventListener("change", () => {
            DN.setSound?.(vbbSoundChk.checked);
            if (vbbSoundChk.checked) DN.unlockAudio?.();
          });
        }
        if (vbbVibChk) {
          vbbVibChk.checked = DN.vibrateEnabled?.() ?? true;
          vbbVibChk.addEventListener("change", () => {
            DN.setVibrate?.(vbbVibChk.checked);
            if (vbbVibChk.checked) {
              try { navigator.vibrate?.([80]); } catch (_) {}
            }
          });
        }
        if (vbbScopeSel) {
          vbbScopeSel.value = DN.scope?.() === "done" ? "done" : "each";
          vbbScopeSel.addEventListener("change", () => DN.setScope?.(vbbScopeSel.value));
        }
        const vbbCropChk = $("#vbb-auto-crop", root);
        if (vbbCropChk) {
          // 默认开：未写过 localStorage 或非 "0" 都勾选（旧版默认关导致成片仍留黑边）
          try {
            const stored = localStorage.getItem("devtools-vbb-auto-crop");
            vbbCropChk.checked = stored !== "0";
            if (stored == null) localStorage.setItem("devtools-vbb-auto-crop", "1");
          } catch (_) {
            vbbCropChk.checked = true;
          }
          vbbCropChk.addEventListener("change", () => {
            try { localStorage.setItem("devtools-vbb-auto-crop", vbbCropChk.checked ? "1" : "0"); } catch (_) {}
            toast(vbbCropChk.checked ? "已开启：自动裁纯色边" : "已关闭自动裁剪");
          });
        }
        vbbError = $("#vbb-error", root);
        vbbAnalyze = $("#vbb-analyze", root);
        vbbRun = $("#vbb-run", root);
        vbbOneclick = $("#vbb-oneclick", root);
        vbbAdvanced = $("#vbb-advanced", root);
        vbbSplitPanel = $("#vbb-split-panel", root);
        vbbWorkflowHint = $("#vbb-workflow-hint", root);
        vbbMerge = $("#vbb-merge", root);
        vbbAbort = $("#vbb-abort", root);
        vbbZip = $("#vbb-zip", root);
        vbbMergedDl = $("#vbb-merged-dl", root);
        vbbMergedPreview = $("#vbb-merged-preview", root);
        vbbMergedBlock = $("#vbb-merged-block", root);
        vbbMergedMeta = $("#vbb-merged-meta", root);
        vbbResultSummary = $("#vbb-result-summary", root);
        vbbProgress = $("#vbb-progress", root);
        vbbProgressFill = $("#vbb-progress-fill", root);
        vbbProgressText = $("#vbb-progress-text", root);
        vbbProgressSub = $("#vbb-progress-sub", root);
        vbbProgressPct = $("#vbb-progress-pct", root);
        vbbPlan = $("#vbb-plan", root);
        vbbPlanSummary = $("#vbb-plan-summary", root);
        vbbPlanList = $("#vbb-plan-list", root);
        vbbList = $("#vbb-list", root);
        vbbBatchList = $("#vbb-batch-list", root);
        if (vbbBatchList && !vbbBatchList.dataset.vbbSortBound) {
          vbbBatchList.dataset.vbbSortBound = "1";
          let dragFrom = -1;
          vbbBatchList.addEventListener("dragstart", (e) => {
            const row = e.target?.closest?.(".vbb-batch-row");
            if (!row || vbbBusy || vbbEditOpening) {
              e.preventDefault();
              return;
            }
            // 点按钮时不要开拖
            if (e.target?.closest?.("button")) {
              e.preventDefault();
              return;
            }
            dragFrom = Number(row.dataset.vbbBatchIdx);
            try {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", String(dragFrom));
            } catch (_) {}
            row.classList.add("is-dragging");
          });
          vbbBatchList.addEventListener("dragend", () => {
            dragFrom = -1;
            vbbBatchList.querySelectorAll(".vbb-batch-row.is-dragging, .vbb-batch-row.is-drag-over").forEach((el) => {
              el.classList.remove("is-dragging", "is-drag-over");
            });
          });
          vbbBatchList.addEventListener("dragover", (e) => {
            const row = e.target?.closest?.(".vbb-batch-row");
            if (!row) return;
            e.preventDefault();
            try {
              e.dataTransfer.dropEffect = "move";
            } catch (_) {}
            vbbBatchList.querySelectorAll(".vbb-batch-row.is-drag-over").forEach((el) => {
              if (el !== row) el.classList.remove("is-drag-over");
            });
            row.classList.add("is-drag-over");
          });
          vbbBatchList.addEventListener("dragleave", (e) => {
            const row = e.target?.closest?.(".vbb-batch-row");
            if (row && !row.contains(e.relatedTarget)) row.classList.remove("is-drag-over");
          });
          vbbBatchList.addEventListener("drop", (e) => {
            e.preventDefault();
            const row = e.target?.closest?.(".vbb-batch-row");
            const to = Number(row?.dataset?.vbbBatchIdx);
            let from = dragFrom;
            try {
              const raw = e.dataTransfer?.getData("text/plain");
              if (raw !== "" && Number.isFinite(Number(raw))) from = Number(raw);
            } catch (_) {}
            vbbBatchList.querySelectorAll(".vbb-batch-row.is-drag-over, .vbb-batch-row.is-dragging").forEach((el) => {
              el.classList.remove("is-drag-over", "is-dragging");
            });
            if (moveVbbBatchItem(from, to)) toast(`已排到第 ${to + 1} 位`);
            dragFrom = -1;
          });
        }
        vbbResultBlock = $("#vbb-result-block", root);
        vbbCustomRow = $("#vbb-custom-row", root);
        vbbTargetSpan = $("#vbb-target-span", root);
        vbbTargetRange = $("#vbb-target-range", root);
        vbbTargetLabel = $("#vbb-target-label", root);
        vbbEqualizeHint = $("#vbb-equalize-hint", root);
        vbbEqualize = $("#vbb-equalize", root);
        vbbManualPanel = $("#vbb-manual-panel", root);
        vbbScrub = $("#vbb-scrub", root);
        vbbPlay = $("#vbb-play", root);
        vbbManualNow = $("#vbb-manual-now", root);
        vbbManualCount = $("#vbb-manual-count", root);
        vbbManualDraft = $("#vbb-manual-draft", root);
        vbbMarkTap = $("#vbb-mark-tap", root);
        vbbMarkUndo = $("#vbb-mark-undo", root);
        vbbMarkClear = $("#vbb-mark-clear", root);
        vbbNudgeM1 = $("#vbb-nudge-m1", root);
        vbbNudgeM01 = $("#vbb-nudge-m01", root);
        vbbNudgeP01 = $("#vbb-nudge-p01", root);
        vbbNudgeP1 = $("#vbb-nudge-p1", root);
        vbbScrubMarks = $("#vbb-scrub-marks", root);
        vbbMarkChips = $("#vbb-mark-chips", root);
        vbbJumpTime = $("#vbb-jump-time", root);
        vbbJumpGo = $("#vbb-jump-go", root);
        vbbLongHint = $("#vbb-long-hint", root);
        vbbPreviewWrap = $("#vbb-preview-wrap", root);
        vbbPreviewHint = $("#vbb-preview-hint", root);
        vbbFileEdit = $("#vbb-file-edit", root);
        vbbFileEditLabel = $("#vbb-file-edit-label", root);
        vbbEditOpen = $("#vbb-edit-open", root);
        vbbEditReset = $("#vbb-edit-reset", root);
        vbbEditOpen?.addEventListener("click", (ev) => {
          blurVbbActionButton(ev?.currentTarget || vbbEditOpen);
          openVbbEditEditor().catch((err) => setError(vbbError, err?.message || String(err)));
        });
        vbbEditReset?.addEventListener("click", () => resetActiveVbbEdit());
        const syncCustomTarget = (raw) => {
          if (!vbbAnalysis) return;
          const choices = [8, 10, 12, 15, 16, 20, 24, 30];
          const min = Number(vbbTargetRange?.min) || choices[0];
          const max = Number(vbbTargetRange?.max) || choices[choices.length - 1];
          let val = Math.max(min, Math.min(max, Number(raw) || min));
          // 白名单就近吸附，手机点选更稳
          let best = choices[0];
          let bestD = Math.abs(best - val);
          for (const c of choices) {
            if (c < min - 0.01 || c > max + 0.01) continue;
            const d = Math.abs(c - val);
            if (d < bestD) {
              best = c;
              bestD = d;
            }
          }
          val = best;
          vbbSegmentTarget = val;
          if (vbbTargetSpan) vbbTargetSpan.value = String(val);
          if (vbbTargetRange) vbbTargetRange.value = String(val);
          if (vbbMode !== "custom") vbbMode = "custom";
          paintVbbPlan();
        };
        if (vbbFile && !vbbFile.dataset.vbbBound) {
          vbbFile.dataset.vbbBound = "1";
          const ingestFiles = (files) => {
            const keepOnFail = vbbNeedReselect;
            return loadVbbFiles(files).catch((err) => {
              // 重选续跑失败时保留方案/打点，便于再选一次
              if (!keepOnFail && !vbbNeedReselect) clearVbb();
              setError(vbbError, vbbFriendlyErr(err));
            });
          };
          vbbFile.addEventListener("change", (e) => {
            const list = e.target.files;
            // 先吃 FileList，再清空——勿在 click 里清（安卓会拖很久才弹出系统选文件）
            if (list?.length) ingestFiles(list);
            try {
              e.target.value = "";
            } catch (_) {}
          });
          // 懒加载前 early capture 的文件：绑定时 take，之后靠事件补吃
          const pending = window.DevToolsPendingFiles?.take?.("vbb");
          if (pending?.length) ingestFiles(pending);
          const onPending = (ev) => {
            if (ev?.detail?.tool !== "vbb") return;
            const files = window.DevToolsPendingFiles?.take?.("vbb");
            if (files?.length) ingestFiles(files);
          };
          window.addEventListener("devtools:pending-files", onPending);
          window.DevToolsTemp?.registerCleanup?.(() => {
            window.removeEventListener("devtools:pending-files", onPending);
          });
        }
        $("#vbb-clear", root)?.addEventListener("click", clearVbb);
        vbbTargetSpan?.addEventListener("change", () => syncCustomTarget(vbbTargetSpan.value));
        vbbTargetSpan?.addEventListener("input", () => syncCustomTarget(vbbTargetSpan.value));
        vbbTargetRange?.addEventListener("input", () => syncCustomTarget(vbbTargetRange.value));
        vbbEqualize?.addEventListener("change", () => {
          rebuildVbbDerivedPlans();
          paintVbbPlan();
        });
        bindVbbOnce($("#vbb-mode-custom", root), "vbbModeBound", () => {
          vbbMode = "custom";
          paintVbbPlan();
        });
        const workflowRow = root.querySelector(".blackbox-workflow-row");
        if (workflowRow && !workflowRow.dataset.vbbWorkflowBound) {
          workflowRow.dataset.vbbWorkflowBound = "1";
          workflowRow.addEventListener("click", (e) => {
            const btn = e.target.closest("[data-vbb-workflow]");
            if (!btn || !workflowRow.contains(btn)) return;
            if (btn.disabled) return;
            const next = String(btn.dataset.vbbWorkflow || "").trim();
            if (!next || next === vbbWorkflow) return;
            if (isVbbBatchMode() && next === "split") {
              toast("多选时请用「整段视频」或「手动打点」");
              return;
            }
            if (isVbbBatchMode() && vbbWorkflow === "manual") persistActiveVbbMarks();
            vbbWorkflow = next;
            if (isVbbBatchMode() && next === "manual") {
              const cur = vbbBatchFiles[vbbEditBatchIdx];
              if (cur) loadItemVbbMarks(cur);
            }
            if (next === "manual") pauseVbbPreview();
            syncVbbWorkflowUi();
            if (next === "manual") {
              const d = vbbVideoDuration();
              if (d >= VBB_LONG_VIDEO_SEC) {
                toast("长视频：拖动定位即可，播放会占用更多内存");
              } else if (isVbbBatchMode()) {
                toast("打点仅作用于当前预览视频");
              }
            }
          });
        }
      // 切工具/卸载面板：先落盘再 clear（clear 内也会 save；失败时仍保住未完成编辑）
      window.DevToolsTemp?.registerCleanup(() => {
        try {
          saveVbbEditDraftsSync();
        } catch (_) {}
        clearVbb();
      });
      // 供预估准确性测试读取（不影响 UI）
      window.DevToolsVbb = {
        getBps15: () => vbbAnalysis?.bps15 ?? null,
        getSrcW: () => vbbAnalysis?.srcW ?? 0,
        getSrcH: () => vbbAnalysis?.srcH ?? 0,
        getSrcFps: () => vbbAnalysis?.srcFps ?? 0,
        getSourceFile: () => vbbSourceFile || null,
        getActivePlan: () => (vbbAnalysis ? resolveActiveVbbPlan() : null),
        getClips: () => vbbClips.slice(),
        getBatchFiles: () => vbbBatchFiles.slice(),
        /** 紧急：导出/导入/保存/清除（编辑草稿 + 撞档库；不含视频）；强制取消 */
        exportEditDrafts: () => downloadVbbEditDraftsJson(),
        exportSchemeDb: () => downloadVbbSchemeDbJson(),
        exportDiag: () => downloadVbbDiagJson(),
        getDiagPayload: () => buildVbbDiagPayload(),
        getLogRing: () => (typeof getVbbLogRing === "function" ? getVbbLogRing() : []),
        clearLogRing: () => {
          if (typeof clearVbbLogRing === "function") clearVbbLogRing();
        },
        importEditDrafts: (file) => importVbbEditDraftsFromFile(file),
        importSchemeDb: (file) => importVbbSchemeDbFromFile(file),
        saveEditDrafts: () => saveVbbEditDraftsSync(),
        clearEditDrafts: (opts) => clearVbbStoredEditDrafts(opts || { resetCurrent: true }),
        forceAbort: () => forceAbortVbb(),
        getEditDraftPayload: () => buildVbbBackupPayload(),
        exportFeatureSchemes: () => exportVbbFeatureSchemesMap(),
        mergeFeatureSchemes: (map) =>
          typeof mergeVbbFeatureSchemesAndFlush === "function"
            ? mergeVbbFeatureSchemesAndFlush(map)
            : mergeVbbFeatureSchemes(map),
        ensureSchemeReady: () =>
          typeof vbbEnsureSchemeReady === "function" ? vbbEnsureSchemeReady() : Promise.resolve(false),
        syncUi: () => {
          syncVbbEditUi();
          renderVbbBatchList({ keepSelection: true });
          syncVbbBatchMeta();
          setVbbButtons();
        },
        formatClipTitle: (c, idx) => formatVbbClipTitle(c, idx),
        formatClipMeta: (c, opts) => formatVbbClipMeta(c, opts || {}),
        /** @deprecated 旧同轮 firstSeed 已移除；保留恒 false 以免外部探测脚本崩 */
        shouldReuseFirstPlan: () => false,
        loadSpanScheme: (span, speed, meta) => loadVbbSpanScheme(span, speed, meta),
        saveSpanScheme: (span, seed, enc) => saveVbbSpanScheme(span, seed, enc),
        spanSchemeKey: (span, speed, meta) => vbbSpanSchemeKey(span, speed, meta),
        seedFitsMeta: (seed, meta) => vbbSeedFitsMeta(seed, meta),
        buildFeatureMeta: (opts) => buildVbbFeatureMeta(opts || {}),
        fileSizeBucket: (bytes) => vbbFileSizeBucket(bytes),
        spanBucket: (span) => vbbSpanBucket(span),
        estimateBlackbox: (span) => {
          if (!vbbAnalysis) return null;
          return estimateVbbBlackboxPlan(vbbAnalysis.bps15, span, vbbAnalysis.srcW);
        },
        isEqualize: () => isVbbEqualize(),
        getMode: () => vbbMode,
        setMode: (mode) => {
          if (!vbbAnalysis) return;
          vbbMode = String(mode || "duration");
          paintVbbPlan();
        },
        getWorkflow: () => vbbWorkflow,
        getMarks: () => vbbMarks.map((m) => ({ ...m })),
        getDraftStart: () => vbbDraftStart,
        computeManualRanges: () => computeVbbManualRanges(),
        previewSeekForTime: vbbPreviewSeekForKeepRanges,
        syncEditPreview: syncVbbEditPreview,
        applySavedEdit: (next) => {
          const item = getActiveVbbEditItem();
          if (!item) return false;
          ensureVbbItemEdit(item);
          const nextFps =
            Number(next?.srcFps) || Number(item.srcFps) || Number(vbbSingleSrcFps) || 0;
          item.edit = {
            trimStart: Number(next?.trimStart) || 0,
            trimEnd: Number(next?.trimEnd) || item.duration,
            cutouts: Array.isArray(next?.cutouts)
              ? next.cutouts.map((c) => ({
                  start: Number(c.start) || 0,
                  end: Number(c.end) || 0,
                }))
              : [],
            cropOn: Boolean(next?.cropOn),
            crop: next?.crop
              ? { ...next.crop }
              : { x: 0, y: 0, w: item.srcW, h: item.srcH },
            ...(nextFps >= 5 ? { srcFps: nextFps } : {}),
          };
          if (nextFps >= 5) {
            item.srcFps = nextFps;
            if (!isVbbBatchMode()) vbbSingleSrcFps = nextFps;
          }
          clampVbbEdit(item.edit, item.duration, item.srcW, item.srcH);
          if (!isVbbBatchMode()) vbbSingleEdit = item.edit;
          const encodeKeeps = vbbKeepRangesForEncode(
            item.edit,
            item.duration,
            item.timeline || null,
            item.file || null
          );
          const seekTo = encodeKeeps.length
            ? vbbKeepHeadSeekSec(encodeKeeps, item.timeline, item.edit?.srcFps || item.srcFps)
            : Number(item.edit.trimStart) || 0;
          applyVbbSeek(seekTo, {
            keepPlaying: false,
          });
          syncVbbEditPreview();
          enforceVbbEditPlaybackWindow();
          syncVbbEditUi();
          return true;
        },
      };
      vbbAnalyze?.addEventListener("click", (e) => {
        const btn = e.currentTarget;
        withVbbWake(() => runVbbAnalyze())
          .catch((err) => setError(vbbError, err.message || String(err)))
          .finally(() => blurVbbActionButton(btn));
      });
        vbbOneclick?.addEventListener("click", () => withVbbWake(() => runVbbOneClick()).catch((err) => setError(vbbError, err.message || String(err))));
      $("#vbb-retry-failed")?.addEventListener("click", () =>
        withVbbWake(() => runVbbBatchBlackbox({ retryFailed: true })).catch((err) =>
          setError(vbbError, err.message || String(err))
        )
      );
        $("#vbb-merge-video")?.addEventListener("click", () =>
          withVbbWake(() => mergeVbbVideosToOne()).catch((err) => setError(vbbError, err.message || String(err)))
        );
      vbbRun?.addEventListener("click", (e) => {
        const btn = e.currentTarget;
        withVbbWake(() => runVbbExecute())
          .catch((err) => setError(vbbError, err.message || String(err)))
          .finally(() => blurVbbActionButton(btn));
      });
      vbbMerge?.addEventListener("click", () => withVbbWake(() => runVbbMerge()).catch((err) => setError(vbbError, err.message || String(err))));
      vbbZip?.addEventListener("click", () => {
        packDownloadVbbGifs().catch((err) => setError(vbbError, err.message || String(err)));
      });
      vbbAbort?.addEventListener("click", () => {
        forceAbortVbb();
      });
      $("#vbb-export-edits")?.addEventListener("click", () => {
        downloadVbbEditDraftsJson().catch((err) => {
          setError(vbbError, err?.message || String(err));
          toast(err?.message || "导出备份失败");
        });
      });
      $("#vbb-export-schemes")?.addEventListener("click", () => {
        downloadVbbSchemeDbJson().catch((err) => {
          setError(vbbError, err?.message || String(err));
          toast(err?.message || "导出撞档库失败");
        });
      });
      $("#vbb-export-diag")?.addEventListener("click", () => {
        downloadVbbDiagJson().catch((err) => {
          setError(vbbError, err?.message || String(err));
          toast(err?.message || "导出诊断失败");
        });
      });
      $("#vbb-import-edits")?.addEventListener("change", (e) => {
        const f = e.target?.files?.[0];
        e.target.value = "";
        if (!f) return;
        importVbbEditDraftsFromFile(f).catch((err) => {
          setError(vbbError, err?.message || String(err));
          toast(err?.message || "导入失败");
        });
      });
      $("#vbb-import-schemes")?.addEventListener("change", (e) => {
        const f = e.target?.files?.[0];
        e.target.value = "";
        if (!f) return;
        importVbbSchemeDbFromFile(f).catch((err) => {
          setError(vbbError, err?.message || String(err));
          toast(err?.message || "导入撞档库失败");
        });
      });
      $("#vbb-clear-drafts")?.addEventListener("click", () => {
        const hasStored = Boolean(readVbbEditDraftPayload()?.items?.length);
        const dirtyNow = (() => {
          if (isVbbBatchMode()) {
            return vbbBatchFiles.some((it) =>
              it?.edit ? vbbEditIsDirty(it.edit, it.duration, it.srcW, it.srcH) : false
            );
          }
          const it = getActiveVbbEditItem();
          return it?.edit ? vbbEditIsDirty(it.edit, it.duration, it.srcW, it.srcH) : false;
        })();
        if (!hasStored && !dirtyNow) {
          toast("没有可清除的草稿");
          return;
        }
        if (
          !window.confirm(
            "清除本机自动保存的编辑草稿？当前视频的裁剪也会重置。此操作不可撤销。"
          )
        ) {
          return;
        }
        clearVbbStoredEditDrafts({ resetCurrent: true });
      });
      // 手机 Safari 常不走 beforeunload：切后台/杀页用 pagehide/visibility 落盘
      const persistVbbDraftsOnLeave = () => {
        try {
          saveVbbEditDraftsSync();
        } catch (_) {}
      };
      window.addEventListener("pagehide", persistVbbDraftsOnLeave);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") persistVbbDraftsOnLeave();
      });
      window.addEventListener("beforeunload", (e) => {
        const n = saveVbbEditDraftsSync();
        if (n > 0 || vbbBusy) {
          e.preventDefault();
          e.returnValue = "";
        }
      });
      vbbJumpGo?.addEventListener("click", () => {
        const t = parseVbbJumpTime(vbbJumpTime?.value);
        if (t == null) {
          toast("时间格式无效，如 2:30 或 150");
          return;
        }
        seekVbbPreview(t);
      });
      vbbJumpTime?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") vbbJumpGo?.click();
      });
      vbbPlay?.addEventListener("click", () => {
        toggleVbbPreviewPlayback();
      });
      // 外预览：双击播 / 再双击停（对齐编辑器，无大居中播放钮）
      vbbPreviewWrap?.addEventListener("dblclick", (e) => {
        if (!vbbVideo?.src || vbbVideo.hidden) return;
        e.preventDefault();
        toggleVbbPreviewPlayback();
      });
      vbbVideo?.addEventListener("play", () => {
        vbbMediaPlaying = true;
        // 停帧期间用户手动点播放：放弃自动续播（续播 play 前已清 vbbEditHold）
        if (vbbEditHold) cancelVbbEditHold();
        if (!vbbPlayUiLock) {
          vbbPlaying = true;
          if (vbbPlay) vbbPlay.textContent = "暂停";
        }
        armVbbEditFrameWatch();
      });
      vbbVideo?.addEventListener("seeking", () => {
        // 停帧期间的 seek 都不是续播发的（续播 seek 前已清 vbbEditHold）
        if (vbbEditHold) cancelVbbEditHold();
      });
      vbbVideo?.addEventListener("pause", () => {
        // 播到文件尾自停：Chrome 先置 paused/ended、派 timeupdate，最后才派 pause——只在这里回绕续播。
        // 暂停时拖到末尾也会 ended，但不派 pause
        if (vbbVideo.ended && !isVbbManualMode()) {
          vbbLoopFromFileEnd = true;
          try {
            enforceVbbEditPlaybackWindow();
          } finally {
            vbbLoopFromFileEnd = false;
          }
        }
        vbbMediaPlaying = false;
        if (vbbPlayUiLock) return;
        vbbPlaying = false;
        if (vbbPlay) vbbPlay.textContent = "播放";
      });
      vbbVideo?.addEventListener("emptied", () => {
        // 换源时浏览器直接置 paused、不派 pause
        vbbMediaPlaying = false;
      });
      vbbVideo?.addEventListener("timeupdate", () => {
        if (isVbbManualMode()) {
          if (!vbbScrubbing) paintVbbNow();
          return;
        }
        enforceVbbEditPlaybackWindow();
      });
      vbbVideo?.addEventListener("seeked", () => {
        if (isVbbManualMode()) {
          paintVbbNow();
          return;
        }
        enforceVbbEditPlaybackWindow();
      });
      vbbScrub?.addEventListener("input", () => {
        if (!vbbVideo?.src) return;
        vbbScrubbing = true;
        pauseVbbPreview();
        const t = vbbScrubValueToTime(vbbScrub.value);
        paintVbbNow();
        scheduleVbbSeek(t, { fromScrub: true, keepPlaying: false });
      });
      vbbScrub?.addEventListener("change", () => {
        vbbScrubbing = false;
        flushVbbSeek();
        paintVbbManualControls();
      });
      vbbMarkTap?.addEventListener("click", tapVbbMark);
      vbbMarkUndo?.addEventListener("click", undoVbbMark);
      vbbMarkClear?.addEventListener("click", () => {
        clearVbbMarks();
        toast("已清空标记");
      });
      vbbNudgeM1?.addEventListener("click", () => nudgeVbbPreview(-1));
      vbbNudgeM01?.addEventListener("click", () => nudgeVbbPreview(-0.1));
      vbbNudgeP01?.addEventListener("click", () => nudgeVbbPreview(0.1));
      vbbNudgeP1?.addEventListener("click", () => nudgeVbbPreview(1));
      syncVbbWorkflowUi();
      syncVbbModeUi();
      setVbbButtons();
      flushPendingFileInput(vbbFile, (files) =>
        loadVbbFiles(files).catch((err) => {
          clearVbb();
          setError(vbbError, err.message || String(err));
        })
      );
  
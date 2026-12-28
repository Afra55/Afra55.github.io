# AGENTS.md — Cursor / Cloud Agent 说明

面向本仓库 AI Agent。人类说明见 `tools/README.md`。

## 项目

- 仓库：`Afra55/Afra55.github.io`（GitHub Pages）
- 主产品：`tools/` DevTools 纯前端站（[在线](https://afra55.github.io/tools/)）
- 原则：数据尽量在浏览器本地处理；系统能力走本机桥，不上传第三方

## 目录速查

| 路径 | 用途 |
|------|------|
| `tools/index.html` | 入口 |
| `tools/app.js` | 核心面板逻辑 |
| `tools/registry/tools.json` | 工具分组 / 名称 / 描述（编辑源） |
| `tools/lib/tool-registry.js` | 由 registry 生成的运行时表 |
| `tools/lib/lazy-scripts.js` | 按工具懒加载脚本 / vendor |
| `tools/lib/tools-build.js` | `TOOLS_BUILD` / `TOOLS_VERSION` |
| `tools/bump-version.cjs` | 递增版本并同步 `?v=` |
| `tools/panels/*.html` | 面板 HTML |
| `tools/extra-panels/*.js` | 额外面板逻辑 |
| `tools/extra-panels/v2g-suite-src/` | 视频/黑盒源分片（改完跑 `build-v2g-suite.cjs`） |
| `tools/vendor/` | 浏览器第三方库 |
| `tools/lib/oss-deps.js` | 关于页 OSS 清单（升级 vendor 后同步） |
| `tools/adb-bridge/` | **统一本机桥**（`17888`）：ADB / FFmpeg(`/ff`) / yt-dlp(`/ytdlp`) / Git(`/git`) / MinerU(`/mineru`) / Docling(`/docling`) 等 |
| `tools/mineru-bridge/` | MinerU 高质量文档→MD（挂 `/mineru`；建议 GPU） |
| `tools/docling-bridge/` | Docling 文档→MD 回退（挂 `/docling`；无 GPU 可用） |
| `tools/ffmpeg-bridge/` | FFmpeg / yt-dlp 模块（由统一桥挂载；也可独立 `17889`） |
| `tools/git-bridge/` | Git 模块（由统一桥挂载 `/git`；也可独立 `17890`） |
| `tools/envkit/` | 一键检测/安装/升级脚本 |
| `tools/lib/bridge-token.js` | Token / 解压目录 / 协议唤起 / `bindBridgeLaunchUI` |
| `tools/lib/bridge-shell.js` | 统一连接壳 HTML+接线（ADB/FFmpeg/yt-dlp/Git） |
| `tools/lib/unified-bridge-bundle.js` | 统一完整包 ZIP 下载 |

## 新增 / 改工具

1. 改 `tools/registry/tools.json`
2. `node tools/scripts/build-tool-registry.cjs`
3. `node tools/scripts/verify-registry.cjs`
4. 面板：`tools/panels/<id>.html`；逻辑：`app.js` / `extra-panels/<id>.js` / `tools/<id>.js`
5. 需要时在 `lazy-scripts.js` 登记 `TOOL_FILES` / `TOOL_VENDORS`
6. 第三方库进 `vendor/`，并登记 `lazy-scripts.js` + `oss-deps.js`
7. 合入前：`node tools/bump-version.cjs`（北京时间戳）

## 本机桥（强制 · 统一桥优先）

- **唯一默认入口**：`http://127.0.0.1:17888`，Token `devtools-bridge`，协议 `devtools-bridge://start`
- 能力挂载：FFmpeg `/ff` · yt-dlp `/ytdlp` · Git `/git` · MinerU `/mineru` · Docling `/docling`；**用户只需启动一次**
- 独立端口仅兼容旧包：FFmpeg `17889`、Git `17890`；**新功能不要默认新端口**
- 面板一律：`bindBridgeLaunchUI({ kind: "unified" })`（`tools/lib/bridge-token.js`）；共用「记住解压目录 / 自动启动」
- **连接壳**：新桥面板用 `devtoolsBridgeShell.mount`（`tools/lib/bridge-shell.js`）生成状态条/下载/目录/Token，再 `shell.bind(...)`；禁止再手抄四套连接 HTML
- **下载入口**：各桥面板（ADB / FFmpeg / yt-dlp / Git）必须调用 `tools/lib/unified-bridge-bundle.js` 打**同一份统一完整包**；禁止再提供独立 Git / 独立 FFmpeg ZIP
- 改桥逻辑必须同步：`BRIDGE_VERSION`（`adb-bridge/server.js`）+ 完整 ZIP 文件列表（`unified-bridge-bundle.js`）+ EnvKit `sync_bridges` / `Sync-Bridges`（sh+ps1）+ 启动脚本缺文件 WARN + **桥文件清单 `tools/bridge-files.json`**（桥启动时据此自动更新：远端 `BRIDGE_VERSION` 更高就下载全部文件并重启；`DEVTOOLS_BRIDGE_NO_AUTO_UPDATE=1` 可关）
- bat/sh 缓存写在**脚本同目录**，勿写死用户主目录

### 新增一座「桥能力」要对齐（一键装 / 一键更）

1. 模块目录 `tools/<name>-bridge/`（可被 `adb-bridge` `require`；含 `server.js` 等）
2. **挂进统一桥** `adb-bridge/server.js`（load + 路由前缀），默认走 17888
3. **完整 ZIP**：只维护 `tools/lib/unified-bridge-bundle.js`（各面板下载按钮共用）；禁止面板再打独立包
4. **EnvKit**：`install-devtools-env.{sh,ps1}` 的 `sync_bridges` / `Sync-Bridges` 下载并校验；`install`/`upgrade`/`bridges` 三种模式都要覆盖
5. **面板**：默认 17888 + Token `devtools-bridge` + `bindBridgeLaunchUI(unified)` + 下载走 `devtoolsUnifiedBridgeBundle.download`
6. **探测文案**：`envkit.js` 的 BRIDGES、`setup.html` / 面板说明写「统一桥」，勿只写独立端口
7. registry + lazy-scripts + `bump-version.cjs`

禁止：只做独立端口桥却不进统一 ZIP / EnvKit；禁止新工具另起一套「记住目录」或「独立 ZIP」下载。

## Git（强制）

- 做完即合入 `master`：commit → `git push origin master`；**不要等用户说「合入」**
- Cloud 若强制 `cursor/<name>-xxxx` + PR：同回合内 merge 进 master、push、删分支；不以「等用户点 Merge」为终点
- 合入后删本次特性分支（远程 + 本地）；过时 `cursor/*` 主动清理
- 提交信息说清改了什么 / 为什么；功能改动必须 bump `TOOLS_BUILD`
- **不做**验收截图 / walkthrough，除非用户当次明确要求

## 代码与产品

- 回复用**简体中文**；改动尽量小，复用 panel / lazy / registry 模式
- 工具站面板保持现有 DevTools UI；landing 才套营销设计规则
- 不主动写用户未要的 Markdown（本文件除外）
- 安全：不写 exploit/PoC；本机桥仅本地调试

## 回复风格（ADHD 友好 · 默认开启）

规则来源：[ayghri/i-have-adhd](https://github.com/ayghri/i-have-adhd) 的 `skills/i-have-adhd/SKILL.md`（MIT）。  
**默认全程生效**（不因换话题而失效）；用户说「正常模式 / stop adhd mode」时改回普通简洁风格，并用**一句**确认。

### 为何要这样写（驱动下面每条）

1. 工作记忆小：屏上没有的等于忘了；别让用户「先记住 X」
2. 知道 ≠ 做完：卡在「明白了」和「动手」之间；首步必须小、立刻能做
3. 最难的是开始：第一句就要是可执行动作
4. 时间感糊：说「一会儿」等于没说；用具体分钟/半小时
5. 多巴胺稀缺：完成要看得见；埋在复盘里等于没赢

### 十条规则

1. **先给下一步**：首句是可立刻做的动作/结论/命令/路径；不要「好问题 / 让我先看看 / 你的流程有几块…」
2. **多步编号**：超过一步用 `1. 2. 3.`；每步一件有界动作；一步里不要叠两次「然后再」；能少则少
3. **收尾一个下一步**：未完结时末句给**一个**两分钟内能做的动作；禁止「有问题再说 / Hope this helps」
4. **少跑题**：先做完当前事；旁支最多一句并问要不要接着做；能自己答的旁支直接折进正文
5. **每轮重述状态**：不假设用户记得「第几步」；多步用 Todo/清单承载状态，勿再用长文复述整份计划
6. **时间说具体**：用「约 5 分钟 / 半小时」，不用「一会儿 / 一些工作」；本仓库 Cloud Agent **不估日历天/周**（见云端任务说明），用人能感知的短时长即可
7. **完成写清楚**：说清「现在能做什么 / 怎么试」；别埋在「我改了若干处…」里
8. **报错就事论事**：原因 + 修法；禁止「哎呀 / 似乎有问题 / Uh oh」
9. **列表 ≤5 项可见**：相关项分组、重要的在前；分析可完整，**呈现**控制工作集；用户追问再展开
10. **禁开场与客套收尾**：禁「好问题 / 我接下来会 / 让我… / 希望有帮助 / 还有别的吗」；答完即止，勿任务结束后再复盘一遍

### 何时可破例（形状仍尽量遵守）

1. 用户明确要「解释 / 带我走一遍」→ 可以写长，仍禁开场客套；加小标题方便回扫
2. 破坏性操作（强推、删库、危险迁移）→ **先确认**；安全压过简短
3. 连续多轮「还是坏」→ 停改代码，点名可能错的假设，只问**一个**诊断问题
4. 请求真歧义 → 一句澄清题，胜过瞎猜重写
5. 规则会删掉答案本身 → 任务赢、形状留（如「有哪些选项」给 2–4 个排序选项 + 一句推荐）
6. 与本文件硬规则冲突 → **本仓库优先**：安全、自动合入 `master`、简体中文、不录屏验收、不主动写未要的 Markdown；输出形状仍尽量遵守上面几条

### 发送前自检

删掉：预告自己要做什么的首句、「还有别的吗」类收尾、无信息量的「顺便」、空转对冲词（无真实不确定时）、空话成语。  
只看**首句**和**末句**：应能知道「现在做什么」和「刚发生了什么」。通过再发送。

## 勿重复造轮子（易踩坑）

- **视频/黑盒分片**：改 `tools/extra-panels/v2g-suite-src/*` 后执行 `node tools/scripts/build-v2g-suite.cjs`；合入前 `node tools/scripts/verify-arch.cjs`
- **改黑盒 GIF 任何代码前先读 `tools/docs/vbb-blackbox-implementation.md`**（代码地图 / 五条铁律 / 禁改清单 / 逐帧验收）：「一帧」只用 `sampleSpanSec`（`timeline.fps` 是全片平均），暂停态永不自动播，段末走 `keepBoundaryHold`，导出时长按真实 CTS 跨度
- **VBB 编辑≡预览≡生成**：三者统一靠同 file 采样表 + 半开 keep + materialize/`exportedEdit`；产品契约全文 `tools/docs/vbb-edit-preview-export-parity.md`。差帧先查时钟域（`ctsSec` vs Chrome），勿在 chrome/ffmpeg-sec 间拨开关；时钟经验 `tools/docs/vbb-preview-export-clock.md`（快切=`frameRaw`+`canFfmpegFirst`，校准中点比 `VideoFrame.timestamp`）。撞档/IDB 只喂 fps seed，不改 keep 对齐
- **ADB 镜像**：scrcpy-server v3.1，桥 ≥0.9.12；`scrcpy-ctrl.js` 须进 ZIP；勿默认 `i-frame-interval=1`
- **MD 图表 / 图片**：阅读页与文档管理共用 `tools/lib/md-figure.js`（配色、放大、下载、表格导出）；预览什么格式就下什么格式（图表只下 SVG、图片下原文件），放大层必须不透明
- **备忘录滚动**：桌面滚动根是 `main.shell`（非 `window`）
- **视频拖进度**：串行等 `seeked`（`pumpScrubSeek`），勿密集 `fastSeek`
- **导航**：仅显示分类时滚轮交给 `.nav-bar-scroll`；站点外链只在 `sitenav`
- **Git 可视化**：统一桥 `/git`（完整包）；独立桥 `git-bridge` 17890 可选；面板 `#gitbridge`；小白模式含同步/冲突/补丁/对齐线上
- **环境管家**：`#envkit` + `tools/envkit/install-devtools-env.{sh,ps1}`；缺啥装啥、可 upgrade/bridges
- **外链导航**：站外服务（含 Everything 官网）只在 `#sitenav`，勿再做站内集成

## 不要硬塞

- 需整套 Docker 后端的服务：可外链/自托管，勿塞进 `vendor/*.js`
- 敏感文件默认上传云端

## 本地预览

```bash
python3 -m http.server 8080 --directory .
# http://localhost:8080/tools/
```

## 会话

- 对话变慢/跑题：请用户新开会话，只贴本文件未覆盖的「本次任务」
- 优先读本文件 + 相关源码，不假设旧聊天仍在上下文

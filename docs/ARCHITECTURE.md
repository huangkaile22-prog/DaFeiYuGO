# 大肥鱼GO · 架构与接手说明

> 版本：源码 **v0.8.2 诊断试用版**（2026-12-22，GitHub **Pre-release**）；公开最新正式版 Release 仍为 v0.8.0（2026-12-19，tag `v0.8.0`）。产品名 **大肥鱼GO**，旧名「大肥鱼围棋」；Git 标签 `v0.2.0` = `914fa94`、`v0.3.0` = `a798847`、`v0.4.0` = `ca63e3b`、`v0.5.0` = `305ee22`、`v0.5.1` = `56ed937`、`v0.6.0` = `309004d`、`v0.6.1` = `c11890c`、`v0.7.0` = `51cf410`、`v0.7.1` = `54de889`、`v0.7.2` = `35a6a68`、`v0.8.0` = `86d5340`、`v0.8.2` = `b3301eb`（Pre-release）
> 更新：2026-12-22
> 适用对象：接手本项目的开发者 / Agent。先读本文件，再读 `docs/CONTRACT.md`（接口契约）与 `docs/CHANGELOG.md`（修改历史）。

## v0.8.2 诊断试用版（2026-12-22，GitHub Pre-release）

- **背景修正**：v0.8.0 在 19 路第 200 手后整窗无响应，原因未确认。原日志只能确认最后渲染心跳 `03:24:09.601Z`、下一次主进程 `app.metrics`（应 `03:24:22.696Z`）未出现；**不能据此区分主线程阻塞与“渲染层卡死 + 用户 13 秒内结束进程”**，也不能归因于 AMD 显卡/休眠/200 手阈值。v0.8.1 的 AMD 根因与默认软件渲染方案已撤回（见下节）。
- **目标**：下一版以“可判定的详细日志”优先，不再把未证实假设当根因。
- **独立看门狗**：`src/main/watchdog.js` 用 Worker 线程承载；主线程每 1 秒发 `beat`（含 phase），Worker 每 0.5 秒检查，≥2.5 秒无 beat 写独立 `logs/watchdog.log` 的 `main.stall.begin`/`alive`/`end`（含 phase、durationMs）；休眠/锁屏经 `power.*` 通知 Worker 重置基线；正常退出写 `watchdog.stopped`（主线程同步补一条）；启动时归档 `watchdog.log`→`watchdog-prev.log` 并把摘要写入 `main.log` 的 `watchdog/previous`；导出日志追加 `watchdog-prev.log`、`watchdog.log.1`、`watchdog.log` 末尾。
- **主进程**：`records:save` 在同步整库读写前记录 `records/save.begin`（moves/sizeBefore），完成后 `records/save.done`（elapsedMs/sizeAfter）；`records:list` 增耗时；`game.save`、`records.save/list/get/delete`、`settings.save`、`metrics`、`logs.export` 标记主线程 phase；`app.metrics` 增 `mainLoopLagMs`（≥500ms 另写 `main.loop.lag` warn）、`rendererSilentMs`、`graphics`；启动后 1.2 秒异步 `app.getGPUInfo('basic')` + `getGPUFeatureStatus()` 写 `system/gpu`（只收集，不改渲染模式）；新增 `webContents.unresponsive`，与 `window.unresponsive` 并存。
- **渲染层**：心跳 5 秒（原 15 秒），增 `rendererUptimeSec`、`proposalBusy`、`reactionInFlight`、`analysisBusy/Type`、`preEvalKey`、`lastUiAction`、`lastUiActionAgeMs`、`hidden`、`visibilityState`、`hasFocus`、`windowMode`、`engineReady`、`idleArmed`、`aiDelayPending`、`gameMenuOpen`、`settingsOpen`、`chatLogLen` 等；`ui.action` 起点日志覆盖落子、申请数子、判断、接受/拒绝提议、认输、菜单/保存退出/重开、保存棋谱、聊天；`engine.request`/`engine.request.failed`、`ai.reaction.start`、`ai.chat.start/failed`；`window.focus/blur`、`page.hide/beforeunload/freeze/resume`。
- **图形**：`graphics.js` 在 Windows 默认 `softwareRendering:false`（保留硬件加速），只追加 `--disable-features=CalculateNativeWinOcclusion` 与 `--disable-backgrounding-occluded-windows`（`reason:"windows-occlusion-fix"`）；仅 `--disable-gpu` 或 `DAFEIYU_DISABLE_GPU=1` → `disable-gpu`（软件合成）；`--enable-gpu` 不再影响默认；非 Windows 不变。此遮挡项与 AMD 无关，仅作低风险缓解尝试。
- **保留自恢复**：渲染层每 5 秒 ping；主进程 5 秒检查，可见非最小化窗口静默 ≥30 秒→`renderer.silent`→4 秒后 `forcefullyCrashRenderer()`+`loadFile(?resume=1)` 续局（每窗口一次）；`window.unresponsive` 复用。该机制只在“渲染层卡住、主进程健康”时有效；主线程卡死由 Worker 看门狗记录。`CHAT_LOG_MAX=60` 保留。
- **文档/验证**：`docs/V0.8.2-DIAGNOSTICS.md` 含字段说明与判读表；单测新增 `backend-v082-watchdog.test.js`（含真实 Worker 同步阻塞模拟），图形单测改为默认 GPU；验证结果见 `deliverables/DaFeiYuGO-0.8.2-修复与验证记录.md`。
- **交付/发布**：`deliverables\DaFeiYuGO-0.8.2-*`；发布提交 `b3301eb`，tag `v0.8.2`，GitHub Pre-release id `492239820`（2026-12-22T04:15:19Z）；`main`、`v0.8.2-dev`、`v0.8.0-dev` 已推送；`releases/latest` 仍为 v0.8.0。三资产 setup/zip/update.json 加 SHA256、`TRIAL-GUIDE.md`、`VERIFICATION.md` 已上传，digest 与本地一致；详见 CHANGELOG 发布记录。

## v0.8.1 稳定性修复（2026-12-21，本地试验，已撤回/被 v0.8.2 取代）

> **重要更正**：本节原写的“问题定位为 Chromium 遮挡跟踪或 AMD 集显硬件合成冻结”“Windows 默认软件合成”均证据不足，已撤回；v0.8.1 未交付。保留此节仅作历史记录，以 v0.8.2 文档为准。

- **问题**：v0.8.0 用户 19 路收官卡死、Windows「应用程序没有响应」；日志 200 手正常、0 错误、心跳/指标准时到最后一拍后主进程与所有状态同时静默，无 unresponsive/gone 事件。用户环境 Windows 11 26300 + AMD Radeon 890M + Electron 32.3.3 + 全屏。
- **定位**：开发机多场景复现矩阵全部通过（棋局/申请数子/判断/停一手/认输/聊天/保存退出/25 手续下），排除业务逻辑；指向 Chromium 原生窗口遮挡跟踪（`CalculateNativeWinOcclusion`）主线程停等或 AMD 集显硬件合成冻结。无法在本机 AMD 硬件直接验证，按已知 Electron/Windows 问题做兼容 + 自愈双保险。
- **实现**：
  - `src/main/graphics.js`（新增纯函数模块）+ `main.js` 顶层：Windows 默认 `app.disableHardwareAcceleration()`，追加 `--disable-features=CalculateNativeWinOcclusion` 与 `--disable-backgrounding-occluded-windows`；`--enable-gpu` / `DAFEIYU_ENABLE_GPU=1` 恢复硬件加速；`--disable-gpu` 优先；非 Windows 不变。`system.summary.data.graphics`、`window.loaded`、`app.metrics` 记录模式。
  - 渲染层 `startRendererDiagnostics` 每 5 秒 `rendererPing`（preload `renderer:ping`）；`main.js` 每 5 秒看门狗（`startRendererWatchdog`）：可见窗口 ≥30 秒无任何渲染层消息 → `renderer.silent` → 4 秒后 `window.recovery.reload` → `forcefullyCrashRenderer()` + `loadFile(index.html?resume=1)` 从自动存档续局；每窗口只恢复一次；`win.on('unresponsive')` 复用 `recoverRendererSoon`；`rendererLastSeenAt` / `rendererSilentMs` 进入指标。
  - `powerMonitor` 记录 suspend/resume/lock-screen/unlock-screen，resume/unlock 调用 `webContents.invalidate()`；渲染层记录 `visibility.change` 并在回到前台时重绘对局。
  - `app.js` 聊天 DOM 与 `state.chatLog` 共用 `CHAT_LOG_MAX=60` 上限，修复长局 DOM 无界增长。
- **验证**：单测 203/203（新增 `test/unit/backend-v081-graphics.test.js` 9 项）；源码与最终打包核心 e2e 各 338/338、63 图；200 手续局矩阵、25 手自动续下 + DOM 封顶、注入渲染层无限循环约 35 秒检测/约 40 秒恢复 `history:200` 均通过。便携目录、zip 解压、`/S` 安装、桌面快捷方式启动实测通过。
- **交付/状态**：`deliverables\DaFeiYuGO-0.8.1-*`（具体哈希见 `docs/V0.8.1-HOTFIX.md` 与 `deliverables\DaFeiYuGO-0.8.1-SHA256.txt`）。**未提交、未推送、未发布**；公开最新仍为 v0.8.0。

## v0.8.0 打包 / 启动 / 安装修复（2026-12-19 21:15）

- **问题**：v0.8 初次交付把 `大肥鱼GO.exe` 作为单文件 Electron 核心并移除启动器；交付目录、setup、zip 继承 workspace 的 Low integrity 标签，直接双击会被 SmartScreen/权限拦截；安装器脚本还会在解压后误删 `DafeiyuGo-core.exe`。
- **修复**：恢复 `大肥鱼GO.exe`（131 KB C# WinExe 启动器，清 `ELECTRON_RUN_AS_NODE` 后启动核心）+ `DafeiyuGo-core.exe`（186 MB Electron 核心）+ `resources` 的完整目录；新增 `scripts/assemble-portable.ps1` 复现组装；`scripts/build-installer.nsi` 保留核心、只清旧 `启动大肥鱼GO.cmd`，`installer-files.js` 用 `${__FILEDIR__}` 定位且脚本保留 UTF-8 BOM；交付物统一 `icacls /setintegritylevel M`。
- **交付**：setup 231,302,261 B `74B194CB…AE8F3`；zip 231,345,190 B `4AC65C6C…5B26F`；update 442 B `44C1B031…F98E3`；portable 91 文件 / 444,065,180 B（启动器 `BC0CB7CB…691A`、核心 `2B7489…703F2`、asar `6110194F…7CEF`）。
- **验证**：Medium 下免安装启动器（干净 env 与 `ELECTRON_RUN_AS_NODE=1`）、zip 解压版、`/S` 安装（6 秒，exit 0；安装 92 文件 / 444,231,146 B）及安装后启动/桌面快捷方式启动均成功；未改 `src/`，未跑内容测试；已随 v0.8.0 提交、推送并发布（tag `v0.8.0`）。
- **发布**：GitHub Release [https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.8.0](https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.8.0)（id `489112715`，published `2026-12-19T13:30:56Z`）；发布提交 `86d5340`，annotated tag `v0.8.0` → `86d5340`；三资产 digest 与本地一致（setup `74B194CB…AE8F3`、zip `4AC65C6C…5B26F`、update `44C1B031…F98E3`），`releases/latest` 已指向 `v0.8.0`。
- 完整根因、哈希、验证与重建命令见 `docs/PACKAGING-v0.8.0-FIX.md`。

## v0.8.0 智能复盘

- 主进程 main.js 延迟创建 review.js。前台落子和形势判断与复盘各用独立的 KataGo 请求通道。后台只开一个搜索线程和一个 Eigen 线程，按局面串行调用，单次超时 60 秒。失败重启重试一次，仍失败时保留进度供继续。两进程仍共享 CPU 和内存。
- 复盘页 study.js 管理棋谱、棋盘与导航。smart.js 管理进度、Canvas、报告、讲解和独立变化分支。smart.css 沿用宣纸、印章与角色栏。app.js 接结算入口，game-evaluation.js 和 kata-position.js 分别封装评估与形势判断。
- 每次切谱或退出会失效旧任务。暂停允许当前局面算完。取消和退出放弃未完成进度。完整结果写入 userData/review-cache，临时文件写完后改名。键包含格式版本、模型与配置摘要、精度和访问预算、路数、中国规则、贴目、初始子和有序着法。未设置缓存容量上限。
- SGF 保留 RE，针对 AP[foxwq] 的中国规则 KM[375] 换算为 7.5 目。旧谱、存档、设置和题库进度沿用既有结构。密钥加密不可用时仅保留内存副本。

## 开发版 · KataGo 形势判断

- 对局和复盘通过 `src/renderer/kata-position.js` 生成 GoGame 快照，经 `window.dafeiyu.judgePosition` 进入主进程。`KataGoEngine.judgePosition` 复用常驻分析进程并独立组装请求，单次固定黑方视角。普通选点、复盘候选和局势判断继续采用行棋方视角。
- 目差直接来自 `rootInfo.scoreLead`。归属图以点为单位，黑正白负，透明度按归属值的平方映射。同色棋子上不重复标记，空盘不画归属。删除原本的邻点过滤、死子计数与本地领先计算。
- 页面持有请求序号。关闭、切换或更新局面使旧请求失效。对局在落子、停一手、悔棋和 AI 应手后刷新，复盘试摆后刷新，导航切手时收起。协议详见 CONTRACT 第 33 节。

## v0.7.2 发布记录（2026-12-19 13:28，用户“推送吧”批准）

- 发布提交 `35a6a68`；annotated tag `v0.7.2` → `35a6a68`；已 push `main`、`v0.7.1-dev`、`v0.7.2-dev`、tag `v0.7.2`。
- GitHub Release：[https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.7.2](https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.7.2)（id 488802601）；资产 `DaFeiYuGO-0.7.2-setup.exe`（184,367,445 B，sha256 `8da7bbf7…c303`）、`DaFeiYuGO-0.7.2-win-x64.zip`（231,338,062 B，`14181967…a791`）、`update.json`（416 B，`59f3bf04…38b`，内嵌 setup hash 一致）；GitHub digest 与本地 SHA-256 一致。
- tag 指向发布提交 `35a6a68`；发布后文档验证由后续 docs commit 补充（main/dev 前进，tag 不动）。

## 0.0.9 v0.7.2 审核修订 6（2026-12-19 中午，用户：“没让你改界面啊，只是让你改形势判断的效果，恢复之前的界面”）

- **纠正**：rev5 把形势判断小窗换成了 LizzieYzy Next 橄榄绿大窗+黑白圆点+表格+「关闭判断／停止判断·自动判断／数子模式·数目模式／⚙」按钮，超出用户要求。rev6 **恢复 rev4 旧界面**：宣纸底 `.analysis-panel`/`study-analysis-panel`、深色标题栏、×、可拖动、`<p>` 正文两行 + 小字；删除 `estimate-mode`、`.estimate-table`、`.estimate-btn`、`.estimate-lead-*`、`.estimate-stone`、`.estimate-settings-note`、`panelHtml`、`estimateAuto/estimateArea`、`dafeiyu-estimate-area`、按钮委托与相关 `#estimate-*` 元素；`index.html`/复盘正文恢复 `<p>`。
- **旧行为恢复**：对局/复盘小窗开着时落子/摆子/AI 应手后自动重算（`invalidateGameAnalysisForMove` → `盘面已变化，正在重新判断…` → `refreshOpenAnalysis`），无自动判断开关；复盘切手/导航先关小窗（移除 `autoEst`/`keepOpen`）；关闭=×、再次点同类型、ESC、切换类型。界面固定数目模式；数子公式保留在 `go-estimate.js` 与单测中但不再暴露切换。
- **保留效果**：`go-estimate.js`（阈值0.4/四邻/死子归对方/数目模式盘面领先不含贴目）；对局 `.ownership-square--b/w`（z4）与复盘 `.review-estimate-square--b/w`（z3 盖棋子、z5 候选下）不透明实心方块（半格、无圆角）；空盘全 0；单黑子 `黑 盘面领先:0目`、0 方块；满盘 9 路 1–3 目、方块 9–10。
- **旧小窗正文=新效果数值**：body=`黑/白 盘面领先:N目`（`leadText`）；territory=`领地：黑 B / 白 W · 死子：黑 B / 白 W · 差值：黑 B / 白 W`（`rowsText`；`rowsHtml` 包 `.estimate-detail-part{white-space:nowrap}` 分段避免把“差值”拆行，textContent 仍等于 rowsText）；note=`LizzieYzy Next 同款形势判断（阈值 0.4 · 四邻过滤 · 死子归对方）· N 路 · 当前轮到黑/白棋 · 盘面领先不含贴目；实心方块=归属地/对方死子（实时估算，仅供参考）`。无 scoreLead/含贴目/盘面分差/旧小圆点/`territoryStats`/`go-territory.js`。
- **差别**：归属仍用主 KataGo ownership（260 visits），未接独立 `kata-raw-nn 0`/Zen7 形势引擎、无引擎/阈值设置；算法/实心方块一致，数值可能与原生 raw-net 略有差异。
- **测试/交付**：单测 186/186；资产 184；e2e 325/325、59 图 × dev2/pack/installed/launcher；重新打包/覆盖安装/文档/截图见 CHANGELOG 与交付说明。已发布（见下方“v0.7.2 发布记录”）。

## 0.0.8 v0.7.2 审核修订 5（2026-12-19 上午，用户要求“和 LizzieYzy Next 一模一样的形势判断”）

- **依据**：`wimi321/lizzieyzy-next` tag `next-2026-06-13.3` 的经典 `形势判断`（`KataEstimate.java`/`EstimateResults.java`/`BoardRenderer_0613.java` \+ Kenming 博客截图）。参考文件放在 `test-results/lizzieyzy-ref-0613/` 与 `test-results/lizzieyzy-next-territory.webp`（只读研究，GPL，未复制代码/素材）。用户要的是经典形势判断窗 + 实心方块归属图，**不是**新版「Kata形势」透明热图。
- **新模块 `src/renderer/go-estimate.js`**：`THRESHOLD=0.4`；ownership 行棋方→黑正白负；空点四邻（盘内存在）全同向才算地；死子归对方并计入对方领地；己方活子不盖方块；数目模式 `领地/死子/差值`，`盘面领先=|(黑领地+黑提白+白死子)-(白领地+白提黑+黑死子)|`（不含贴目）；数子模式 `领地/活子/合计`，`|合计差|/2子` + 括号目数（白方行棋+1，原公式）；`leadText`/`panelHtml` 生成两页同构内容。计算纯函数（Node 可 require）。
- **对局（app.js）**：删 `normalizeOwnership/ownershipConfidenceValue/renderOwnership`；新 `renderEstimateOverlay(render,g)` 在 `#board-ownership` 画 `.ownership-square--b/w`（不透明、无圆角、宽高半格、`z-index:4`、仅画领地/死子，盖棋子）；`runEstimate` 调算法并填面板；`requestAnalysis('position')` 空盘直接全 0；260 visits ownership；`situation` 保持胜率文字；`estimateAuto` 默认 true（保留原自动刷新验收；按钮「停止判断」→「自动判断」单次模式）；`estimateArea` 切换重算+localStorage；panel 事件委托 `[data-estimate-action]`（close/auto/area/settings）；`getState` 暴露 `estimate/estimateSquares/estimateAuto/estimateArea`；`hideAnalysis` 清 `estimate-mode`/overlay/结果。
- **复盘（study.js）**：`reviewRunEstimate/reviewApplyEstimatePanel` 复用算法与 `panelHtml(prefix='review-estimate')`；`.review-estimate-square--b/w` 画在每个 `.review-point`（z3，盖棋子 z2、候选圆 z5 之下）；删除旧小圆点 helpers；`requestReviewAnalysis(type,{keepOpen})` 新增 opts 防“再次点击=关闭”；空盘/单黑子同算法；`afterReviewBoardChange`/`navigateReview` 在 auto 模式下自动重新请求；按钮事件委托；`closeReviewAnalysis` 清结果/overlay。
- **样式**：`styles.css` `.board-ownership`→方块、`.analysis-panel.estimate-mode` 橄榄绿窗/表格/按钮/设置说明；`study.css` `.review-estimate-square` 替换 `.review-own-dot`。无 `ownership-dot`/`review-own-dot`/`go-territory.js`/`territoryStats`。`index.html` 在 `study.js` 前引入 `go-estimate.js`。
- **结果（对真实 260 visits）**：9 路 E5/D5 2 子通常 0（搜索归属变化，回合可能 0–4）；19 路单黑 Q16 轮白：`黑 盘面领先:0目`、0 方块；数子 `0.5子(0目)`（活子 1/0）。满盘 9 路测试局面：`黑 盘面领先:2目`、领地 6/4、方块 10（黑 6 白 4）。
- **与 LizzieYzy Next 差别**：用现有主 KataGo ownership（260 visits），不另起 `kata-raw-nn 0`/Zen7 形势引擎；无独立“形势判断引擎/阈值”设置对话框，⚙ 展示固定阈值 0.4 规则说明。规则/两模式/形状/窗口/按钮一致，数值可能与 raw-net 原生略有差异。
- **测试**：单测 186/186（新增 `backend-v072-rev5.test.js` 5 条）；e2e 328/328、61 图（dev/pack/installed/launcher）；资产 184；重新打包/覆盖安装/文档/截图见 CHANGELOG 与交付说明。**仍未 commit/push/tag/Release。**

## 0.0.7 v0.7.2 审核修订 4（2026-12-19 11:15，用户反馈“一个黑子为什么白领先0.9目”）

- **核实**：直接 KataGo 探针（19 路仅黑 Q16、轮白、komi7.5、260 visits）：`currentPlayer=W, winrate=0.5397, scoreLead=+0.857`（白方视角）→ 白领先0.86；komi=0 同盘：`winrate=0.2241, scoreLead=-5.777` → 黑领先约5.8；空盘轮黑：`scoreLead=-0.68`。一颗黑子盘面约6目 < 贴目7.5 → 含贴目白领先0.9。v0.7.1 同公式/同 SIDETOMOVE，旧截图 `test-results/v071-dev-run6/shots/27-review-position.png` 单黑Q16 显示黑47%/白53%、白领先0.8；旧版 localScore 摊派行（单黑子183.8/184.7）不恢复。**不翻转/篡改引擎判定**。
- **显示改动**：`app.js`/`study.js` position：body 标 `（含贴目 K 目）`；第二行显示 `盘面分差（未计贴目）`=`scoreLead+komi` 换算（黑视角；`state.analysis.boardLead`）；note 写 `当前轮到黑/白棋`、`领先取引擎 scoreLead（含贴目 K 目）`、`盘面分差 = scoreLead + 贴目（估算）`。空盘不变（仅贴目、无点）。例：单黑Q16轮白7.5 → 白领先0.9（含贴目）/ 盘面黑领先6.6（未计贴目）。
- **保留**：ownership 小圆点、候选圆形+胜率%、死活题书桌 UI、气泡、音频等；不恢复 `黑方约/白方约` 自算行；无 `territoryStats`/`ownership-tile`/`go-territory.js`。
- **测试/交付**：单测 181、资产 184、e2e **307/307、58 图**（`v072-rev4-dev1`、`v072-rev4-pack-run1`、`v072-rev4-installed-run1`、`v072-rev4-launcher-run1` 均过）；重新打包 rev4：93 文件 / 444,024,112 B；核心 `114CA802…856D`、asar `0F453176…C751`（136,489,586 B）、启动器 `3CAD9B31…F7BD`；setup `6925E8DE…A07A`（184,245,671 B）、zip `A647C39B…D3F1`（231,332,131 B）、update `811CD2AE…C4C1`（553 B）；覆盖安装后 94 文件 / 444,191,245 B、用户数据 6 文件一致；10 张截图/审查/交付说明更新为第四次交审。**仍未 commit/push**。

## 0.0.6 v0.7.2 审核修订 3（2026-12-19 上午，用户晨间验收反馈）

- **触发**：用户晨间验收指出“形势判断怎么还换形状了，不要换形状啊，恢复之前的样式，恢复 KataGo 直接给的形式判断”“复盘哪里的候选点要圆形的”。本轮撤销审核修订 2 的归属地色块/死子/数子法，恢复首轮小圆点并直接读取 KataGo；候选点改回圆形（圆内仍显示胜率%）。不改动书内 UI、气泡、音频等已验证修订；仍未 commit/push。
- **删除自算模块**：删 `src/renderer/go-territory.js`、index 引用、`territoryStats`/`evaluateOwnershipTerritory`/`evaluateReviewTerritory`；`app.js` 恢复 `normalizeOwnership`/`ownershipConfidenceValue`/`renderOwnership(ownership,g,stdev)` 输出 `.ownership-dot--b/--w`（z-index 2，`--cell*0.34`，opacity/scale 随 |v|，dataset 可测）；`study.js` 恢复 `normalizeReviewOwnership`/`reviewOwnershipValue` 输出 `.review-own-dot--b/--w`；`styles.css`/`study.css` 恢复旧圆点规则并删色块/死子规则。沿用首轮高置信+邻接去噪（|v|≥0.28、stdev≤0.24、|v|≥1.35×stdev、8 邻域支持）与空盘短路。
- **直接 KataGo**：position 只取引擎 `scoreLead`（currentPlayer 转黑视角）→ 领先目数 body；`ownership`→小圆点。不再自算“黑方/白方目数”：非空盘 `#analysis-territory`/`#review-analysis-territory` 隐藏清空；空盘仍「空棋盘·暂无归属可判断」「黑方 0 目·白方 7.5 目（仅贴目）」。note 为「KataGo 直接形势判断…scoreLead…ownership…小圆点」；`state.analysis.direct=true`；position 260 visits（situation 120）。
- **候选圆形**：`.review-candidate` 改等宽高 `clamp(26px,3.1vmin,40px)` + `aspect-ratio:1/1` + `border-radius:50%`，文本 `NN%`；列表三列/胜率排序/总计算次数保留。
- **测试/交付**：`backend-v072-rev2.test.js` 重写 4 项；总单测 181；资产 184；e2e **304/304、58 图**（`v072-rev3-dev1`、`v072-rev3-pack-run1`、`v072-rev3-installed-run1`、`v072-rev3-launcher-run1` 均过）。重新打包 rev3：93 文件 / 444,020,497 B；核心 `AC053B22…F92A`、asar `CFDE6E21…1F0C`（136,485,971 B）、启动器 `2171DB1C…AAC7`；setup `3BA42AF4…8F55`（184,270,612 B）、zip `1DA387E1…E789`（231,330,983 B）、update `8B6F8E64…D9C1`（599 B）。覆盖安装后 94 文件 / 444,187,630 B、核心 0.7.2.0、asar 一致；用户数据 6 文件安装前后一致（保留今晨正常使用变化）；截图 10 张换为 rev3；审查/交付说明已更新为第三次交审。**仍未 commit/push**。

## 0.0.5 v0.7.2 审核修订（2026-12-19，首轮人工审查反馈）

- **触发**：用户审查首轮 v0.7.2 后提出：书内只显示点开的那一册并重做 UI、书封上已有题名不要下面再重复一行、形势判断仍像有 bug 要参考对战平台、换思考音效、复盘显示计算次数与每点胜率而非优先级、去掉对话框背景保留输入框、落子声延迟/丢失与死活题音效。仍未获批准，**未 commit/push**。
- **新增 `src/renderer/go-territory.js`**：纯函数归属图（Node 可 require）。按 currentPlayer 归一 → 阈值 0.33 → 空点同向邻接≥1 成片（过滤孤立幽灵点）→ 同色连通块必须 8 邻接己方棋子（无根远端势力块不画不计）→ 死子（|own|≥0.6 & stdev≤0.28）→ 数子法（黑=活黑+黑地+白死子；白=活白+白地+黑死子+贴目；领先=黑-白；未定不计）。空盘短路。`app.js` `evaluateOwnershipTerritory`/`renderOwnership(territory,g)` 画 `.ownership-tile/.ownership-dead`（z-index 4）；`study.js` `evaluateReviewTerritory` + `.review-territory/.review-dead-mark`；request position `maxVisits:260`。移除 stdev/邻接点、localScore 摊派与 `.ownership-dot/.review-own-dot`。
- **新增 `src/renderer/audio.js`**：启动预加载 + 每文件多声部池（落子 6/色，按钮等 4，语音 2），统一 `DafeiyuAudio.play`；`app.js`/`study.js`/`puzzles.js` 接入；启动/载入清单调用 `preloadManifest`。`puzzles.js` 加 `playPuzzleStone`（玩家+自动应手+换应手）与 `playPuzzleWrong`（错着/已占/禁着），`loadPreference` 载入 sound/voice/sounds；`state.sounds.effects.wrong/wrongMature` 复用叹气音。思考提示改 `cue-thinking-soft.mp3`（源 25_按钮_玻璃悬停；CC0），`idle_nudge` 仅 `playEffect('thinkingCue')` 且不叠 voice；`voice-m-hmm.mp3` 移除；manifest effects=13。
- **复盘候选**：`buildCandidates` 按 winrate 降序；棋盘 `.review-candidate` 文本显示 `NN%`；列表表头 落点/胜率/计算次数，行有 `data-winrate/data-visits`、色点/落点/`%`/`N 次`；`#review-cand-total` 与 `#review-eval-meta` 显示总计算次数；移除 `.review-cand-rank` 渲染。
- **对话框**：`styles.css` 的 `.dialogue-panel` 透明无边框无阴影无 backdrop，`.composer` 改深色半透明胶囊（999px），聊天/角色气泡保留；学棋复盘仍无 chat。
- **死活题 UI**：`puzzles.js` shell 去掉 `.puzzle-cats`/`#puzzle-category-list`/`.puzzle-browser`，新增 `.puzzle-book-rail`（`.puzzle-book-summary` 迷你书封+标题+描述+进度、`.puzzle-rail-tools` 搜索/目录头、列表/分页/`.puzzle-rail-hint`）；`renderSidebar`/`selectCategory` 删除；`puzzleShortLabel` 去掉书名前缀；`renderBookshelf` 删除 `.puzzle-book-caption`，加 `.puzzle-book-count/.puzzle-book-kind`；`puzzles.css` 末尾整段重写书架角标 + 双栏本册书桌（332px/1fr）并覆盖旧三栏/旧 1320 媒体规则。
- **测试/文档**：新增 `backend-v072-rev2.test.js` 6 项（单测 183）；`check-assets.py` 184；e2e 更新书架/书内隔离/候选/归属/气泡/音频历史断言并重跑，**303/303、58 图**；开发版 `v072-rev2-dev6`、打包核心 `v072-rev2-pack-run1`、安装后 `v072-rev2-installed-run1`、安装版启动器 `v072-rev2-launcher-run1` 均通过。README/CHANGELOG/CONTRACT §27/本文件同步。
- **修订版交付/安装**：`dist-v072r2` → 交付 93 文件 / 444,031,242 B；核心 `89AC7B66…5C69`、asar `25453B25…5475`（136,496,716 B）、启动器 `B615573B…3D81`；setup `9BA5309F…263E`（184,272,557 B）、zip `5FBBBCC7…90B2`（231,334,176 B）、update `51CBC85D…FC14`（651 B）。覆盖安装旧审查版 → 94 文件 / 444,198,375 B、核心 0.7.2.0、asar 一致、用户数据 6 文件安装前后一致（保留了审查期间用户改的 settings.json `FE270F…`）。截图 10 张更新至 `deliverables/DaFeiYuGO-0.7.2-审查截图/`。**仍未 commit/push**。

## 0.0.4 v0.7.2（2026-12-18，人工审查版；9 项修改）

- **交付闸门**：按用户新规则，成品先不 commit/push；本机已安装 v0.7.2 供人工审查（桌面快捷方式），审查批准后才提交、打 tag、发布 Release。当前 `main`/`v0.7.1-dev` 仍为 156e889（v0.7.1 文档提交）。
- **更新提醒**：`main.js` 启动 300ms 自动 `checkForUpdates(true)`（smoke 模式仍禁用）；`app.js` 新增 `syncUpdatePopup` / `renderUpdatePopup` / `oneClickUpdate` / `ignoreUpdatePopup` / `closeUpdatePopup`，`#update-popup` 固定右下角；`localStorage['dafeiyu.update.ignoredVersion']` 按版本忽略，`updatePopupClosedVersion` 仅本次会话。`state.updateOneClick` 驱动下载→自动安装；e2e 仅有 API 测试桩（生产 `oneClickUpdate` 调真实 `state.api.downloadUpdate/installUpdate`）。
- **音频**：`manifest.json` version 0.7.2，`effects` 5 个保留 WAV + 5 个 CC0 MP3；`voices`（Q版 8 键）与 `voicesMature`（成熟版 8 键）；`playVoice` 按 `state.form` 选择。`check-assets.py` 支持混合 MP3/WAV 校验，并校验旧 `voice-*.wav` 与 5 个旧合成按键 WAV 已移除；来源见 `ATTRIBUTION-v0.7.2.md`。
- **书架**：`puzzles.js` `state.view='books'|'book'`、`BOOK_META`、`renderBookshelf`、`showBookshelf`、`openBook`、`randomPuzzle`、`handleBack`；`#puzzle-bookshelf` + `.puzzle-main[hidden]`；`assets/tsumego/book-cover.png` 由用户提供的 `棋书.png` 裁透明边缩放得到（189×720）。随机池 = `isSolvable` 题（2,476）；`#btn-puzzle-random`；19 本书/4 组；书内保留原三栏与 sidebar 分类切换。
- **复盘/学棋/设置**：`#review-board` `wheel` 140ms 防抖 → `navigateReview(prev/next)`；`learn.js` 捕获阶段 ESC（lessons→hub、hub→title；课程中 learn-root hidden 不拦截）；`storage.js`/`app.js` 去掉坐标类型与 frameless（旧值归一 letter/window）；index.html 同步删除字段。`Lessons` 格式化函数保留以兼容历史测试。
- **形势判断修复**：`katago.js` query `includeOwnershipStdev=true` 并回传 `ownershipStdev`。app.js `normalizeOwnership`/`ownershipConfidenceValue`/`renderOwnership(own,g,stdev)`；study.js `normalizeReviewOwnership`/`reviewOwnershipValue` 同步；空盘 `boardHasStones`/`reviewBoardHasStones` 短路，仅显示贴目说明，不画点。过滤条件：`|v|≥0.28`、`stdev≤0.24`、`|v|≥1.35×stdev`、8 邻域同色/邻子支持。`state.ownership` 为黑正白负归一数组（对局 9/19 路仍为 size²）。
- **判断窗状态机**：`analysisSeq`/`analysisType`/`analysisStale`；`hideAnalysis` 清状态并递增 seq；`requestAnalysis(type,{auto})` 同型再点关闭、切换类型、自动刷新；`invalidateGameAnalysisForMove` + `refreshOpenAnalysis` 在玩家落子/AI 应手/停一手后调用；`scheduleAIMove` 不再 hide/清状态；按钮禁用条件去掉 `aiThinking/analysisBusy`；`requestReviewAnalysis` 同型再点关闭、过期 seq 丢弃、`manualBusy` 期间可关闭；`updateReviewAnalysisButtons` 增加 `is-active`/`aria-pressed`。`getState()` 增 `analysisType/analysisBusy/updatePopup`。
- **版本/验证**：0.7.2；`backend-v072.test.js` 5 项；单测 177、e2e **283/283、58 图**（dev final / pack / installed 均通过；启动器安装后另测）、资产 180、KataGo/mock PASS；本机 v0.7.1→v0.7.2 静默升级 94 文件 / 444,156,681 B、asar `153E…F990`、用户数据 6 哈希不变；交付 hash 见 CHANGELOG 与 `deliverables/DaFeiYuGO-0.7.2-人工审查说明.txt`。

## 0.0.3 v0.7.1（2026-12-18，死活题完整变化树 / 多手解题）

- **背景**：v0.7.0 死活题是首手判题（`answers` 首手 + `solution` 主线；`none` 用 KataGo 180 visits 现算一手），答对即锁盘，被用户指出“所有题只有一个固定答案、只能下一步”。v0.7.1 取代该实现，旧结构仅作兼容字段保留。
- **数据（schema v2）**：`scripts/import-tsumego.js` 新增 `buildVariationTree` / `moveTreeNodeFromAst` / `liftMoveChildren` / `mergeMoveSiblings`：跳过题头/摆子/空包装节点提升着法，保留全部 SGF 分支、`pass`、`tr`、`correct`、`almost` 标志；同级相同着法分支合并（保留所有子路径）。Puzzle 新增 `tree`，`answers`/`solution` 仍输出；校验器检查节点颜色交替、坐标/pass、同级唯一、`answers` 与根节点策略一致。`catalog.json` 9,438,560 B、59,593 节点 / 11,227 叶 / 3 pass / 1,916 Correct / 160 TR / 4 Almost；2,477 题非空（含 1 道无答案原树）；2,399 题至少需做题方 2 手、2,009 题至少 3 手、仅 77 题可一手解。`assets/tsumego/README.md` 随导入器重新生成（schema 2 + 多手规则 + 边界声明）。
- **判题策略（renderer，唯一依据 `tree`）**：`explicit-correct`：做题方下一手子树含正向 Correct/Also correct 才可走；对手自动从仍含 Correct 的应手中选（可切换）；走到带 Correct 注释的节点即解出（包括对手最后一手节点），Almost 判近解。`reference-unmarked`：做题方只能走未标 TR 的下一手，对手优先非 TR；到叶节点算走完参考变化。`reference-variations` / `reference-mainline`：树内分支视为参考变化，无显式正误；到叶节点算走完参考变化。`none`：`isSolvable=false`，仅预览，**不判题且不调用 `dafeiyu.analyze` / KataGo**；4,782 题均已如此标注。
- **状态机**：`state.path` 为当前已走树节点数组，`buildGamePath` 每步用 `GoGame` 重放（落子/提子/pass）并通过 `state.game.board` 渲染真实盘面（v0.7.0 只画初始摆子）；`state.autoPick={node,siblings,index}` 支持「换对手应手」；`state.busy/autoTimer/roundToken` 管理 420ms 自动应手与导航/重做取消；`state.reveal` 仅高亮当前步 `playerOptions`；`state.hintStage` 每手重置；`markSolved` 记录 `solved`、总手数与做题方手数；`state.solved` 仅做历史标记，重选已解题不锁盘。新增 DOM：`#btn-puzzle-cycle`、`#btn-puzzle-pass`、`#puzzle-progress-badge` 文案（轮到你/大肥鱼应手中/已解出/无答案预览），`.puzzle-last-point`、`#puzzle-board[data-mode=preview]`。
- **测试**：新增 `test/unit/backend-v071-tsumego-tree.test.js` 11 项（schema/统计、树合法性、answers 一致性、ggg-easy-01/30、qjzm-a-02/qjzm-1-17 TR、qjzm-1-3、参考主线/变化、none、最短路径计数、前端无 analyze 静态断言）；`test/electron-smoke.js` 18a 段重写为多手/多分支/TR/无答案真实交互。总数 **172 单测 / 251 e2e / 52 截图**；开发版、打包核心、启动器（强制 `ELECTRON_RUN_AS_NODE=1`）、安装后均通过。
- **构建/交付**：`dist-v071` → `deliverables/DaFeiYuGO-0.7.1-win-x64`（93 文件，核心更名 `DafeiyuGo-core.exe`、重建 C# 启动器、复制 cmd）；setup `741E…7898`、zip `D931…B58F`、update.json `EB28…6E22`、asar `CF6E…3696`、核心 `1C69…5DA5`、启动器 `7841…6D82`、catalog `4974…5DC5`。真实 v0.7.0→v0.7.1 升级、静默卸载、全新重装与 6 个用户数据哈希不变均已验证。
- **环境坑（v0.7.1 复测）**：工作区 `electron.exe` 带 Low integrity，直接启动在此会话以 -2147483645 退出；把 `node_modules/electron/dist` 复制到 `%LOCALAPPDATA%\Temp`（Medium）后用同一套 `test/electron-smoke.js` 运行即可通过。工作区 NSIS 仍复制到 `%TEMP%` 后 `/S` 运行。正常用户桌面从桌面快捷方式启动不受此影响（已安装核心为 Medium）。不要把这些临时绕过参数写进产品快捷方式/启动器。
- **发布**：tag `v0.7.1`；Release 资产 `DaFeiYuGO-0.7.1-setup.exe`、`update.json`、`DaFeiYuGO-0.7.1-win-x64.zip`；v0.7.0 交付与 tag 保持不动。

## 0.0.2 v0.7.0（2026-12-18）

- **设置/版本**：`package.json`、`package-lock`、`app.getVersion()`、静态备用版本统一 0.7.0；单测 161、真实 Electron e2e 234（49 张截图）、KataGo 冒烟、DeepSeek mock、资产自检 134 全通过。
- **更新**：`src/main/updater.js`（Updater/UpdaterError/纯校验函数）只读固定 `api.github.com/.../releases/latest`，不跟随 API 重定向；`update.json` 必须与 Release 资产同名并由 `sha256`/`size` 校验；下载 stream → `.part` → SHA-256 → 原子 rename；`globalThis.fetch`（Electron 32 的 `net.fetch` 在 manual redirect 下会抛错，不能用于本流程）。`main.js` IPC `updater:check/download/install/state` 与 `updater:state-changed`；安装前重验大小+SHA，`spawn(exe,['/S','/UPDATE'],{env:{DAFEIYU_UPDATE:'1'}})` 后退出主程序。设置→关于面板展示 available/downloading/downloaded/error 状态。`scripts/make-update-manifest.js` 生成 Release 清单。
- **日志**：`src/main/logger.js` 自实现 JSONL 日志（异步不阻塞 UI 实际是同步 appendFileSync + 大小轮转，失败不抛；默认 2 MiB×3，导出上限 2 MiB），敏感键和聊天字段脱敏；`main.js` 初始化并接 IPC `logs:renderer/logs:export/logs:status`；主进程 15s `app.getAppMetrics()`；渲染 1s event-loop lag / 15s heartbeat；未响应/崩溃/console error/未捕获异常/引擎与对话失败记录；设置导出 txt。`DAFEIYU_TEST_LOGS_DIR` 仅 `--smoke-test` 导出目标。
- **安装升级**：`scripts/build-installer.nsi` 升级前 `FindWindow + WM_CLOSE`、`taskkill`、`SetRegView 64`；先 `DeleteRegKey Uninstall\大肥鱼GO`，再用“扫描只记录第一项→遍历结束删除→重扫”的循环清理历史 GUID 卸载项（不能边 EnumRegKey 边删除，否则索引重复导致死循环）；旧目录仅在含 `resources\app.asar` 时清理；不碰 `%APPDATA%`。`DAFEIYU_UPDATE=1` 静默装完 `Exec` 新版启动器。
- **规则/存储/课程**：`GoGame` 构造函数仅 9 路接受 `captureGoal` 整数 1..30，`play()` 成功后 `captures[color]>=goal` 写 `{winner,reason:'capture',captured,target}`，`toJSON/fromJSON` 持久化，`undo` 清结果；`storage` schema v2：默认 `windowMode:'fullscreen'`、`coordinateStyle:'letter'`、`captureMode:'normal'`，v1→v2 只迁移一次 window→fullscreen；records 可选 `favorite` 且缺省更新保留原值。`lessons.js` 第12课修正拆一、`setCoordinateStyle/formatCoordinateText` 对课程/提示/本地回复与 `getCourse` 统一本地化；`katago.js` 五档 visits/topN 下调（12/8,24/6,38/5,60/3,100/2），`initialPlayer` 透传供死活题动态首手；`sgf.toSgf` 增加 `RE`。
- **渲染**：`app.js` 全屏/ESC 分层、结算直达复盘、首页 Star、9 路吃子 UI/结果层、备注成绩记录名、update/log 面板与 e2e 测试钩子（`debugForceCaptureWinForTest`、`debugSetUpdaterStateForTest`）；`study.js` 记录过滤器/搜索/星标/重命名/行内 SGF 导出、复盘 SGF 导出、Ctrl+Z、ESC；`learn.js` 打开死活题；新 `puzzles.js/.css` 及 `#puzzle-root` 消费主进程 `tsumego:catalog`。
- **题库**：`scripts/import-tsumego.js` 零依赖导入 1016 SGF→7258 题（7.1MB 紧凑 JSON），跳过 zip 备份、前导英文、容错多余右括号、逐节点 AE/AB/AW（SDK 允许跨节点改色）、顶层/直属子树切分、Correct/TR/顶层变化/主线答案策略；`assets/tsumego/README.md` 记录来源、异常、授权风险。`build.files` 包含 `assets/tsumego/**/*`。
- **环境坑**：DSH 工作区目录/文件带 Low integrity 标签；从工作区直接运行 NSIS 会继承 Low IL，无法写 HKCU，升级会卡在清理循环（不是脚本逻辑错）。测试升级时把安装包复制到普通 `%TEMP%`（Medium）再 `/S` 运行；新交付物与安装包已用 `icacls /setintegritylevel` 设为 Medium。安装器注册表清理用两阶段扫描（先记录、后 `reg.exe delete /reg:64`），避免边枚举边删除的索引重复；不要再用 `DeleteRegKey`/`reg.exe` 失败时无界循环。`DAFEIYU_TEST_DIR` 应放在工作区可写目录（系统 TEMP 下 Electron 写 settings 可能 EPERM）。e2e 234 断言含截图 49 张。

## 0.0.1 v0.6.1 维护审查修复（历史；未改版本号）

- **范围**：在 `c11890c` 工作树上做全量审查与回归，未改版本号/历史标签/交付物，未推送远端。`v0.6.1-dev` 分支新增提交；`deliverables` 中 0.6.1 成品仍是修复前构建。
- **`study.js` 保存原记录**：`buildReviewRecord()` 现在在 `state.recordId` 为字符串时有条件写入 `record.id`，因此从「我的棋谱」打开或刚保存的复盘再次保存会走 `Store.saveRecord` 的同 id 更新；`clearReviewBoard/newReviewBoard/handleReviewImport` 清掉 `recordId` 后仍新建。`confirmSaveReview` 成功继续回写 `state.recordId`。e2e 在 `records` 列表打开“复盘测试棋谱”→ 加一手 → 再保存，断言列表条数不变、原 id 保留、`moves.length===2`、`source/blackName/whiteName` 保留。
- **`app.js` 终局竞态**：`finishGame()` 捕获 `gid`，`await apiAnalyze(...)`（two-pass 80 visits）和 `await state.api.clearGame()` 返回后都校验 `state.game===g && state.gameId===gid && state.screen==='game'`（后者再校验 `state.result`）；过期直接 return，禁止设置 `state.savedGame=null`、调用 `clearGame()`、`showResultOverlay()`、访问 `state.result.winner`。这防止数子等待期间从菜单「不保存退出」或「重新对局」后，旧回调删掉新局自动存档或抛 TypeError。`apiAnalyze(req)` 仅在有测试钩子延时（`analyzeDelayForTestMs`）时 `sleep`，生产默认直通 `state.api.analyze`。
- **`app.js` 聊天 pending 竞态**：`sendChatText` 在 `await state.api.chat` 返回后不再先执行 `state.pending = pending`；仅当 `unchanged`（history 长度/轮次/gameId 未变）且 `state.pending === pending`（发送时的快照）时才应用 `validDecision`（`hold_player_request` 仅在此时写 `player_request`）。否则回复照常显示，但当前 pending 由棋盘动作/AI 反应各自维护。修复两个方向：并发到达的新 `ai_request` 不被旧回复清成 null；玩家落子/停一手后旧 `ai_request` 不被旧回复复活。
- **`app.js` 保存棋谱防连点**：`saveCurrentGameRecord()` 用 `state.recordSaving` 与模块级 `saveRecordSeq`；调用即加锁并禁用 `#btn-save-record` 显示“保存中…”，失败恢复“保存棋谱”，成功“已保存到我的棋谱”；`beginGame/continueGame/showResultOverlay` 重置状态并递增令牌。`exitGameFromMenu(true)` 的 `persistGameRecord` 不变。
- **测试钩子（仅 `window.__dafeiyu`，生产 UI 无入口）**：`setPendingForTest(pending)` 仅在存在未终局对局时设置 `null|ai_request|player_request` 并重绘；`delayNextAnalyzeForTest(ms)` 设置下一次 `apiAnalyze` 的一次性延时（0–10000ms）；`debugStartTwoPassCountForTest()` 用本地 `localScore()` 写入 `reason:'two_pass'` 并调用 `finishGame()`（不 await）供 e2e 复现终局数子竞态。新增 e2e：两个聊天/悔棋并发用例 + 一个“终局延时 700ms→不保存退出 A→开 B→等 1.3s→B 仍 screen=game/无结果层/`loadGame()` 为 B 的 version 2 存档”用例。
- **e2e 当前断言 198 项、40 张截图**（`test-results/maintenance-fix2-v061-e2e.log`）：新增/加强包括连点保存只新增 1 条、原记录再保存不重复（+1 断言）、聊天并发（+2）、竞态测试局清理（+1）、终局数子竞态（+1）。`node --test test/unit` 仍 117 项；`katago-smoke`/`deepseek-mock` PASS；资产自检 134 项。本机受控终端需用 `electron.exe --no-sandbox --disable-gpu . --smoke-test`（参数只用于测试进程，不写入应用），普通桌面用 `npm run test:e2e`。

## 0.0 v0.6.1 发布时更新速查（历史；最新维护修复见 §0.0.1）

- **课程 15 节与大纲映射**：`src/main/lessons.js` 的 `COURSES` 扩为 15 节课（`listCourses()` 返回 15 项、`getCourse(id)`），覆盖 `C:\Users\29850\Desktop\goniang\课程大纲.txt` 21 个知识点：
  `board-basics` 棋盘·坐标·星位（大纲1-2）→ `liberties` 气与数气（3）→ `capture` 提子（4）→ `forbidden` 禁着点（5）→ `atari` 打吃与逃跑（6）→ `ko` 打劫（7）→ `eyes-life` 眼、活棋与双活（8-9）→ `counting` 数子与胜负（10）→ `opening` 布局：占角与星位（11-12）→ `corner-defense` 守角：小飞·大飞·单关（13）→ `approach` 挂角（14）→ `extension` 拆边与拆二（15）→ `star-joseki` 星位定式与点三三（16-18）→ `komoku` 小目与无忧角（19-20）→ `joseki-principles` 定式原则（21）。
  每课最后一步 `summary`（action:null，本课小结，显示「完成课程」）。步骤动作新增 `quiz`：`{type:'quiz', question, options:[{text, correct}]}`（恰好一个 correct）；`identify`/`play` 不变，`play` 新增可选校验 `expectAtariAt:[[x,y]]`（落子后该点所在组气数必须 === 1）。`lessons.js` 用 `quizStep(id,title,opts)` 与 `summaryStep(lines,explain)` 生成步骤，`CONCEPT_LINES` 扩展到 star/ko/eye/life/counting/opening/guard/approach/extension/joseki；`localTutorReply` 对术语返回固定解释、对题目返回 `step.explain/tutorFallback`，跑题仍使用 `course.offTopic + 当前题目` 带回课程，不提吃饭。`getLessonContext` 仍返回 `{mode:true,courseId,courseTitle,courseSummary,stepId,stepTitle,stepIndex,stepCount,phase,question,explain}`。
- **教学模式 UI/流程（app.js/index.html/styles.css）**：
  - `#lesson-bar` 结构改为 `<button id="btn-lesson-exit" class="lesson-exit-btn">‹ 退出</button>` 在左、`.lesson-bar-main`（progress/title/status/instruction）居中、`.lesson-bar-actions` 只保留 `#btn-lesson-next`（仅小结页显示「完成课程」）。exit 按钮为透明无边框、12px、低对比、位于教学条左上（不再使用红色 `.btn-action`），点击 `playEffect('uiClick'); exitLesson(false)`。
  - 引导放大：`.lesson-step-title` 25px、`.lesson-instruction` 16.5px/1.58/600、`.lesson-progress` 12px、`.lesson-status` 12px；教学模式下 `.chat-msg .bubble` 15.5px/1.65、AI 气泡加朱砂左边、`#speech-text` 17px，便于看清大肥鱼说的话。
  - **自动进入下一步**：`lessonSuccess(step,token,x,y)` 设 `phase='done'`、`busy=true`，写入正确反馈、`is-lesson-good` 标记（quiz/无坐标时不打棋盘标记）、`playEffect('notify')`，再 `state.lessonTimer = setTimeout(..., 1400)` 自动 `loadLessonStep(nextIndex)`；`#btn-lesson-next` 仅当 `phase==='done' && !busy && !step.action`（小结）显示，`advanceLesson()` 只在最后小结完成课程 → `exitLesson(true, course.title)`。`updateLessonUI` 的 done 分支对 action 步显示「答对啦 / 马上自动进入下一步……」，对 summary 显示「完成」。`lessonFail` 仍 1500ms 后 `loadLessonStep(同一步)`；quiz 错答不点棋盘、给当前选项 `.is-wrong` 并禁用所有选项。
  - **随堂弹窗**：`showLessonQuiz(step, token)` 在 body 创建 `#lesson-quiz.lesson-quiz[role=dialog]`（`.lesson-quiz-head`（随堂提问 + 按住这里可以拖动）、`.lesson-quiz-question`、`.lesson-quiz-options > button.lesson-quiz-option[data-index]`）。初始 `position:fixed`，`left = min(innerWidth-w-10, boardRect.right+18)`、`top = clamp(boardRect.top+24, 46, innerHeight-h-10)`，默认贴在棋盘右侧不挡棋盘；拖拽监听 `pointerdown`（`.lesson-quiz-head`, `cursor:grab`）+ `window pointermove/up/cancel` 并夹取在视口 10/46px 内，位置保存到 `state.lessonQuizPos` 供重试/下一步沿用（`startLesson/exitLesson/loadLessonStep` 时 `removeLessonQuiz()` 清 DOM 与拖拽监听）；`answerLessonQuiz(index)` 校验 phase/选项并调用 `lessonSuccess/lessonFail(step,token,null,null)`；`removeLessonQuiz()` 亦在退出/切步时调用。点击棋盘在 quiz 步骤被忽略（`handleLessonPointClick` 遇到 `action.type==='quiz'` 直接 return）；`handleLessonPointClick` 的 play 分支新增 `expectAtariAt` 校验。
- **复盘上一手/下一手音效**：`study.js navigateReview(kind)` 在确定 `next` 后记录 `navMove = state.moves[next-1]`，完成重放/渲染后若 `navMove.move!=='pass'` 调 `playReviewStoneSound(navMove.color, 0)`（更新 `#review-board.dataset.lastSound` 并播主题落子声）；`prev` 到 0 或 pass 不播。自下子/提子音效与上一版一致。
- **最顶返回键与标题栏拖动冲突修复**：原因 `.study-topbar` 位于 y=0..52 且返回按钮与固定 `#app-titlebar`（z-index 600，高 38px，`-webkit-app-region: drag`）重叠。`study.css` 末尾 v0.6.1 设 `.study-topbar { padding-top: calc(var(--titlebar-h,38px) + 8px); min-height: calc(var(--titlebar-h,38px) + 52px); }`，并给 `.study-back-btn/.study-topbar .st-btn/.study-game-back/.learn-exit-btn` 加 `-webkit-app-region:no-drag; position:relative; z-index:7;`；复盘页 `#btn-review-back` 原本位于 `.game-main`（已让出标题栏）保持无拖动冲突。e2e 用 `elementFromPoint` 中心点命中检测 `#btn-study-back/#btn-learn-back/#btn-review-back` 与 `rect.top>=38`。
- **按钮点击音效（v0.6.1 简单清脆）**：`scripts/generate-sounds.py` 重写 `synth_ui_click`（0.055s，窄瞬态 2200–5200Hz 衰减 0.55ms + 1320/2640/3960Hz 极短模态，无低频击体，峰值 -8.5 dBFS）与 `synth_ui_option`（0.075s，2400–5600Hz 瞬态 + 1568/3136Hz 短模态，峰值 -8.5 dBFS）；`SYNTHS` 时长同步为 0.055/0.075；重新生成 `assets/sounds/ui-click.wav`（4,896 B）、`ui-option.wav`（6,660 B）与 manifest；其余合成音效与用户落子声字节不变（脚本确定性 RNG）。`assets/sounds/README.md` 表格同步更新。
- **测试**：`test/unit/backend-v06.test.js` 的 lessons 断言改为 15 课/21 知识点/quiz 字段 + 通用 GoGame 落子验证（全部 play 动作、提子、气数、打吃）；教学对话测试改用 `liberties` 课程（`气与数气`/`第 1 / 5 步「气在哪里」`）。`test/electron-smoke.js` 新增/更新：课程列表 15 项可滚动、退出按钮位置/样式/命中、引导字号≥16/标题≥23/气泡≥15、答对无下一步自动进入第 2 步、quiz 弹窗位置/可拖动且不遮棋盘、quiz 错答批评+禁用+重试、对答自动进入落子步、落子后自动小结、完成课程链路；复盘上一手/下一手落子声与三处返回键 `elementFromPoint` 命中。

## 0.1 v0.6.0 更新速查（历史）

- **文件结构**：新增 `src/main/lessons.js`（UMD 课程数据/本地固定教学话术，Node `require` 与浏览器 `window.DafeiyuLessons` 共用）、`src/renderer/learn.js` + `learn.css`（`#learn-root` 学棋入口，`window.DafeiyuLearn.open/close/notify`）；`index.html` 新增 `learn.css`、`#learn-root`、`#title-landing` 第 6 行与 `#btn-landing-review/#btn-landing-learn`、`#lesson-bar` 与 `#lesson-progress/#lesson-step-title/#lesson-status/#lesson-instruction/#btn-lesson-exit/#btn-lesson-next`、设置对局页 `#input-player-nickname/#input-ai-nickname`；脚本顺序 `go-engine.js → sgf.js → lessons.js → study.js → learn.js → app.js`。
- **首页与复盘入口**：首页 6 行依次 `对局 / 和大肥鱼复盘 / 和大肥鱼学棋 / 我的棋谱 / 设置 / 退出`（`.landing-actions` 6 个 `.landing-row`）；底栏只留版本/测试版本/作者QQ；开局页规则徽标为「黑贴 7.5 目 · 无计时」。`#btn-landing-review` 走 `openStudyRoot('menu')`；`study.js showMenu()` 标题「和大肥鱼复盘」，仍提供 `#btn-study-open` / `#btn-study-new` 与隐藏 `#study-open-input`。`#btn-landing-learn` 走 `openLearnRoot('hub')`（`state.screen==='learn'`，`applyWindowChrome` minimal 集合含 `learn`，`switchScreen` 会关闭/隐藏 `learn-root` 与 `study-root`）。入口有 `#btn-learn-courses`「教程」与禁用的 `#btn-learn-puzzles`「死活题」；教程列表 `#learn-course-list` 的 `overflow-y:auto`，`.learn-course-item[data-course-id]` 点击触发 `onStartLesson(id)`。
- **复盘页面**：`reviewHtml()` 不再渲染「新棋盘与导入」面板（旧 `#btn-review-new-9/13/19`、`#btn-review-import`、`#review-sgf-input` 不存在）；`#review-status` 移入导航/编辑面板；`bindReviewEvents()` 对应删除。旧 `newReviewBoard/handleReviewImport/setImportButtonsBusy` 函数保留但 UI 不再生成它们的按钮（`setImportButtonsBusy` 安全空跑）。`study.js` state 增加 `themeId/themes/playerColorSetting/playerNickname/aiNickname/blackName/whiteName/reviewNamesLocked`；`DEFAULT_THEME` 为 classic 后备。`reviewTheme()` 按 `state.themeId` 从 `window.dafeiyu.getManifests().themes.themes` 选取主题；`renderReviewBoard()` 设置 `#review-board.dataset.theme/themeKind`、CSS 变量 `--review-stone-b/w/--review-line-color`、背景色/背景图；svg 主题用 `theme.boards[size]`，纹理主题用 `theme.board` + `buildReviewGridSvg(theme,size)` 叠 `.study-brd-grid`（line/circle 用 currentColor，z-index 在点/标签下）。`buildReviewGridSvg` 网格与星位按 9/13/19 路生成。
- **复盘音效/胜率/昵称**：`playReviewAt` 成功后 `playReviewStoneSound(color, captured.length)` 使用 `state.sounds.effects.stoneBlack/stoneWhite`，有提子 70ms 后 `effects.capture`；写 `#review-board.dataset.lastSound`。`study.css` 末尾 v0.6 段覆盖 `.review-board .review-stone--b/w { background-image: var(--review-stone-b/w), radial-gradient(...) }`、`.study-brd-grid` 样式、`.study-review .board-foot{justify-content:center}`、`.study-review .review-eval{flex:0 1 auto;width:min(74%,520px)}`（≤1100px 94%）。`updateEvalUI()` 用 `reviewWinrateLabel('黑'|'白', 百分数或 '--%', state.blackName/whiteName)` → `黑 47%（昵称）`。昵称解析函数：`cleanNickname / defaultReviewNames / parseNamesFromRecordName / resolveReviewNames / applyReviewFallbackNames`；`enterReview` 中调用 `resolveReviewNames(record)`；`parseSgfText` 透传 `blackName/whiteName`；`buildReviewRecord` 保存两字段；`handleStudyOpenFile/handleRecordsImport` 传入。`loadBackgroundPreference` 读取 `theme/playerColor/playerNickname/aiNickname`，若在复盘则按变化重绘/刷新标签；`loadSoundPreference` 读取 `themes`。
- **棋谱/设置字段**：`storage.js` `DEFAULT_SETTINGS` 加 `playerNickname:'你'/aiNickname:'大肥鱼'`；`_validateSetting` 用 `normalizePlayerName`（折叠空格/去控制字符，再截 12 字，空值忽略）；`getSettings()` 返回两字段。`RECORD_MAX_PLAYER_NAME=24`；`sanitizeRecordData` 仅在有值时输出 `blackName/whiteName`（旧记录形状不变），`saveRecord/listRecords` 原样持久化。`sgf.js parseSgf` 解析 `PB/PW`（根/任意节点首个）→ 返回 `blackName/whiteName`（缺省空串）；`toSgf` 有值时写入 `PB[...]/PW[...]`（与 `GN` 同样转义）。`app.js buildGameRecordObject` 按 `state.playerColor/playerNickname/aiNickname` 填黑白名。
- **打吃数据流**：`app.js collectAtariGroupsForColor(g,color)` 对 `g.board` 同色连通块 BFS（值 1 黑/2 白），只保留 `liberties.size===1` 的块，输出 `{color, stones:[GTP], liberties:[GTP], liberty, count}`；`buildPosition()` 加 `aiAtariGroups / playerAtariGroups`。`dialogue.js` 另有 `collectAtariGroupsFromRows(boardRows,size,color)`（X/O/. BFS，同结构），`normalizePosition` 返回 `blackAtariGroups/whiteAtariGroups`。`buildPositionPromptLines(p)` 追加【大肥鱼只剩一口气的棋块（黑/白）】与【玩家只剩一口气的棋块】两行，`describeAtariGroupsForPrompt` 列出每一块棋子坐标与唯一气。`analyzePlayerMessage` 的 `intent.atariWarning` 标记“被吃/被提/只剩一口气/被叫吃/保不住”等被动提醒；`intent.threat` 为真时强制 `food=false`。`threatCandidates(p,intent)` 优先最近提子，其次结合气紧块列表（`whiteAtariGroups/blackAtariGroups`）；被动提醒且无气紧/空盘时明确说没有只剩一口气的块。`chat()` 模型守卫在 threat 时拦截饭桌词并回退本地；`buildChatSystemPrompt`【玩家威胁】明确吃子=提子、要引用气紧棋块、不得反问“你打算下哪里”、不得提吃饭请客等。
- **学棋/教学模式**：`lessons.js` 课程 `go-basics` 7 步数据（见 CONTRACT v0.6）；`window.DafeiyuLessons.getLessonContext(courseId, stepIndex, phase)` 输出给对话 payload 的纯数据（`mode:true, courseId, courseTitle, courseSummary, stepId, stepTitle, stepIndex, stepCount, phase, question, explain`）。`app.js` state 新增 `lesson/lessonTimer/lessonToken/lessonLastCourse/playerNickname/aiNickname`；引擎函数集中在 `exitLearnRoot` 后：`startLesson/exitLesson/loadLessonStep/lessonAutoNext/lessonTeachStep/lessonSuccess/lessonFail/handleLessonPointClick/advanceLesson/updateLessonUI/groupLibertiesAt/renderLessonHighlights/buildLessonChatContext/lessonLocalReply`。`loadLessonStep(i)` 新建 9 路 `GoGame(initialStones: step.setup)`，设置 `playerColor=userColor`（默认 B）、`aiColor` 相反，`state.gameConfig=null`；清分析/悔棋提议/结果；`buildBoard(); renderChatLog(); updateLessonUI(); renderAllGame()`；有 `autoMoves` 时 650ms 后逐步 700ms 自动落子（按 move.color 设 `g.turn`，播 `playStoneSound`），最后 320ms 后 `lessonTeachStep`；否则直接 `lessonTeachStep`。`lessonTeachStep(token)` 校验 token，设 `phase='await'|'done'`、`busy=false`、`marks=[]`，push 教学台词，表情/气泡，刷新 UI 与棋盘。`handleLessonPointClick` 只接受 `phase==='await'&&!busy`：`identify` 看 `action.targets`；`play` 先匹配 targets 再设 `g.turn=userColor`、`g.play`，可按 `expectCaptureAt`（每点必须在 `res.captured` 中）与 `expectLibertiesAt` + `minLiberties`（`groupLibertiesAt` BFS 数气）校验。答对 `lessonSuccess`（`correct` 台词、`.is-lesson-good`、`notify`），答错 `lessonFail`（`wrong` 台词、`.is-lesson-bad`、`undo` 音效、`phase='wrong'`、`busy=true`，1500ms 后 `loadLessonStep(同 index)` 重新摆子）。`advanceLesson` 只在 `phase==='done'&&!busy` 前进；最后一步 `exitLesson(true,title)` 回 `openLearnRoot('lessons', notice)` 并清 lesson/结果/分析。`updateLessonUI` 设置 `#lesson-bar` 进度（`第 x / y 步`）、步名、状态（`讲解中/轮到你了/再试一次/完成`）、说明与 `#btn-lesson-next`（`下一步` 或最后 `完成课程`，仅 done 显示）。`body.is-lesson` CSS 隐藏 `#btn-menu/.board-tools/.board-actions/#proposal-bar`；`.point.is-lesson-good/bad` 反馈。`renderTurnStatus` 在 lesson 显示 `教学 · 步名 · 第 x / y 步`；`renderGameChrome` 显示 `你的练习/大肥鱼教学/教学`；`renderComposer` 占位「问大肥鱼关于这一课的问题…」；`renderQuickReplies` 在 await 给「再讲一遍/为什么？」、done 给「再讲一遍」。`sendChatText` 带 `lesson` 并且 lesson 分支不走对局 decision/悔棋，回复后仅刷新聊天/气泡/表情。`getState()` 暴露 `playerNickname/aiNickname/lesson` 详细结构供 e2e。
- **对话教学模式**：`dialogue.js` `normalizeLessonContext(raw)` 只接受 `raw.mode===true` 且课程存在，夹取 stepIndex/phase（详情从 `Lessons` 取，不信任 raw 的标题/说明）；`normalizeChatPayload` 返回 `lesson`（普通聊天为 undefined）。`buildLessonChatSystemPrompt(p,noTease)` 含【教学模式】【课程内容】【当前步骤】【教学规则】5 条（只教本课概念、1-2 句解释、不提悔棋/请客/索夸、吃子=提子、JSON 约束，`decision:"none"`）；`buildLessonChatUserPrompt` 含【学生提问】【课程/步骤】【身份】【完整棋盘/气紧数据】与最近聊天。`chat()` 在 `p.lesson` 时选教学提示词/用户提示词、本地兜底用 `_localLessonChat(p)`（调 `Lessons.localTutorReply`）、合法模型回复强制 `decision:'none'`、跑题饭桌词回退本地并带 error；异常 catch 同样走本地固定话术。`module.exports` 未见变化（教学上下文 helper 内部使用）。
- **开局帖**：`styles.css` 末尾 v0.6 覆盖 `.title-view--setup{width:min(100%,720px)}`、`.setup-card` padding 22 30 20、标题 30px、`.option-row` 52px 标签列/margin 13、`.seg-btn` min-height 48px/15px、`.setup-actions .btn` 44px/16px，及 `@media(max-height:820px)`、`@media(max-width:760px)` 紧凑规则。旧 ID 与 18 个选项按钮不变；`setup-rule` 文案不再含“中国规则”。

## 0.1 v0.5.1 更新速查（历史）

- **首页 5 行**：`index.html` 的 `#title-landing .landing-actions` 现在有 5 个 `.landing-row`，每行 1 个按钮，顺序为 `#btn-landing-play`（对局）→ `#btn-landing-study`（学棋）→ `#btn-landing-records`（我的棋谱）→ `#btn-landing-settings`（设置）→ `#btn-landing-exit`（退出）。设置/退出改用 `landing-btn--row`，与学棋/我的棋谱共用 Ma Shan Zheng 字体和字号；旧 `landing-btn--minor` 样式已不被首页使用。e2e 2 节断言 5 行、按钮顺序、字体/字号一致和设置/退出位于第四/第五行。
- **保存退出同时存棋谱**：`app.js` 新增 `buildGameRecordObject(g)` / `persistGameRecord(g)`，`state.savedRecordId` 在 `beginGame/continueGame` 重置，结果层 `saveCurrentGameRecord()` 与其共用持久化逻辑。对局菜单 `#menu-save-exit` 走 `exitGameFromMenu(true)`：只要有落子或已有结果，就用 `{name:'对局 N 路 · MM-DD HH:mm', source:'game', boardSize, komi, initialStones, moves, result: state.result||g.result||null}` 调 `window.dafeiyu.saveRecord`；记录成功才把返回 id 写入 `state.savedRecordId`（再次保存同一局为同 id 更新），然后照原逻辑 `flushSave()` 保存“继续上局”存档。0 手空局不写记录；记录写入失败不阻止存档退出。提示语为“已保存并退出对局，棋谱已存入「我的棋谱」”。结果层 `#btn-save-record` 仍会把 `recordSaved=true` 并禁用按钮。
- **学棋入口**：`study.js` 的 `showMenu()` 现在直接给出 `#btn-study-open`（打开棋谱）和 `#btn-study-new`（新建棋谱）两个 `.study-menu-entry`，另有隐藏 `#study-open-input[type=file][accept=.sgf]`。点 `#btn-study-open` 只触发 `input.click()`；`change` 调 `handleStudyOpenFile(file)`：同步 `readFileText(file)` → `parseSgfText` → `nameFromSgf` → `enterReview({boardSize,komi,initialStones,moves,name,source:'import'}, 'menu')`，成功后 `#review-status` 显示载入信息并 toast；失败留在菜单并 toast 原因。`#btn-study-new` 调 `enterReview(null,'menu')`（默认 19 路空盘）。旧的 `#btn-study-sgf` 已删除，e2e 已改用新入口。
- **学棋复盘改为对局同款 DOM/CSS**：`reviewHtml()` 根为 `.study-view.study-review.study-game`，含 `.game-backdrop > #review-bg.game-bg + .game-veil + .game-grain`、`<main id="study-review-view" class="game-main study-game-main">`、`.board-column`（`.board-head` + `#review-analysis-panel` + `.board-shell > .board-frame.study-board-frame > #review-board.review-board` + `.board-foot > .review-eval`）、`aside.side-column`（`.character-stage#review-character-stage` 内有 `#review-character-img.character-img`、`.character-fallback`、`#review-speech-bubble > #review-speech-text`；下方 `.review-side.study-review-scroll` 保留文件栏/导航/新棋盘与导入/候选点四个 `.review-panel`）。旧 `.study-topbar--review`、`.review-layout`、`.review-main`、`.review-board-area` 等已不再出现在复盘模板；返回按钮 `#btn-review-back` 改为对局三横线同尺寸的方形箭头按钮 `.study-game-back`。`#review-move-info` 用 `.turn-status`、`#review-move-detail` 用 `.meta-text`，新增 `#review-meta-size/#review-meta-komi`，文件标题/保存状态/保存按钮在侧栏文件栏（`#review-record-name/#review-save-state/#btn-review-save`）。旧的复盘业务 id（首手/上一手/下一手/末手、撤销/清空、9/13/19 路新棋盘、导入 SGF、候选点、胜率条、保存弹窗）全部保留，`reviewPoint` 点击与 e2e 继续使用。
- **复盘样式关键覆盖（`study.css` 末尾 v0.5.1 段）**：`.study-view.study-review { padding-top:0 }` 避免与 `.game-main` 的 `padding-top: calc(var(--titlebar-h)+12px)` 双重留白；`.study-review .game-main` 重新声明对局的两列网格/间距；`.study-review .board-shell/.board-frame` 用容器查询保持正方形棋盘；`.study-review .review-eval` 压缩为棋盘下方约 56px 的胜率条；`.study-review .side-column` 中角色 `.character-stage` 用 `flex:0 0 44%`、`.review-side` 用 `flex:1 1 0; overflow-y:auto`；`.study-review .character-stage` 显式 `pointer-events:auto; cursor:pointer`（对局 CSS 原来是 none），角色 `<img>` 仍 `pointer-events:none`；`.study-review .character-stage[data-emotion] .character-img.art-loaded` 的 charSwitch 动画被关闭，由 `.is-pressed`（scale .94 translateY 2px）与 `.is-bouncing`（studyCharBounce 560ms）负责首页同款按压/回弹。`.study-speech-bubble` 默认 opacity 0/translateY，加 `.is-visible` 显示；`#review-speech-text` 独立定义字号/行数。`.review-own-dot--b/w` 是学棋形势判断归属小点（z-index 1，在棋子 z2 与候选标记 z3 之下）。`#review-analysis-close` 单独定义了与 `#btn-analysis-close` 相同的关闭按钮样式（后者全局 CSS 是 ID 选择器，不会命中新 id）。
- **复盘背景与大肥鱼**：`loadBackgroundPreference()` 从 `getSettings()` 同时读取 `background` 与 `form`（`mature` → `03_成熟版`，否则 `02_Q版`），变更时 `applyBackgroundToDom()` + `applyReviewCharacterImage()`；`applyReviewBackground()` 给 `#review-bg` 设背景并有 golden-bay 回退；`applyReviewCharacterImage()` 按 `state.charEmotion` 设置 `#review-character-img` src、加载类 art-loaded/art-missing、失败时给 `.character-stage` 加 img-failed。`enterReview()` 在 `root.innerHTML=reviewHtml()` 后立即调用这两个函数。`TITLE_EMOTIONS` 与 `TITLE_LINES` 从首页复制（7 个可选表情 + 12 句），`onReviewCharacterClick()` 随机选一个不等于当前的表情，更新图片并加 `is-bouncing` 560ms，随机选一句不等于上一句的台词，调 `showReviewSpeech()`（显示 3600ms，淡出 260ms 后 `hidden=true`），并用 `loadSoundPreference()` 读取的 manifest 播放 `effects.uiOption` 与对应情绪语音（受 `settings.sound/voice` 控制，可静音）。`bindReviewCharacter()` 处理 pointerdown/up/cancel/leave、click、键盘 Enter/Space；`clearReviewCharTimers()`/`hideReviewSpeech()` 在 `cleanupPending()` 调用。**没有** `.dialogue-panel`、`#chat-input`、`#composer` 或聊天逻辑；不要往复盘模板里加这些。
- **学棋里的形势/局势判断**：棋盘工具新增 `#btn-review-position` / `#btn-review-situation`（span 文本 id `#btn-review-position-text/#btn-review-situation-text`）。`requestReviewAnalysis(type)` 与对局分析逻辑一致：取 `currentMovesForAnalyze()`、`currentInitialStonesGtp()`、`state.komi/boardSize` 调 `window.dafeiyu.analyze`（`maxVisits:120`，`includeOwnership: type==='position'`）；成功用 `g.localScore()` + `blackLead` 算双方目数，写入 `#review-analysis-title/#review-analysis-body/#review-analysis-territory/#review-analysis-note`；形势判断把 `res.ownership` 存到 `state.ownership` 并 `renderReviewBoard()` 在空点追加 `.review-own-dot.review-own-dot--b|w`（阈值 |v|≥0.18），局势判断只显示胜率并清空 ownership/隐藏目数。`closeReviewAnalysis(renderBoard)` 递增 `manualSeq`、清 busy/type/ownership、隐藏窗口和目数行并（默认）重绘棋盘；`cleanupPending()`、`afterReviewBoardChange()`、`navigateReview()` 调 `closeReviewAnalysis(false)`。`ensureReviewAnalysisPlacement(force)` 把 `.analysis-panel` 固定在视口内（默认 right 20/top 92，`state.manualPos` 会话内保留）；`bindReviewAnalysisDrag()` 在 `#review-analysis-panel .analysis-head` 上 pointer 拖动并夹取，排除关闭按钮；`onDocKeydown` 在 Escape 时先处理保存弹窗、再关闭复盘判断窗。`state.manualSeq/manualBusy/manualType/manualPos/ownership` 是模块私有状态，不进入全局 `getState()`。调试/e2e 通过 DOM 与按钮状态验证。
- **v0.5.1 版本与测试**：`package.json/package-lock.json` = 0.5.1；`index.html` splash/title/about 版本文案均 v0.5.1；`app.js` state 默认版本与 fallback 0.5.1。开发版完整 Electron e2e **161/161**（33 张截图），单测 108/108，KataGo 冒烟 PASS，DeepSeek mock PASS，资产检查 134 项。e2e 新增覆盖：首页 5 行顺序/字号/字体；保存退出后 `listRecords` 新增 `source:'game'`、`moves.length === savedMoveNumber`、`result === null`；学棋入口两项、`打开棋谱` 直接载入 9 路 SGF、`新建棋谱` 直接 19 路；复盘无旧顶栏/有全屏背景/大肥鱼可点击/无聊天控件/胜率条在棋盘下方/侧栏可滚动；角色按压态、点击换表情+气泡、约 4 秒自动隐藏；形势判断领先/双方目数/归属点、窗口 fixed 不挤棋盘、拖动、关闭清点；局势判断胜率/无目数无点、Escape 关闭。原有对局、设置、认输/数子、我的棋谱、SGF 导入、删除与复盘保存测试均保留；因“保存退出”现在会新增一条记录，相关记录计数断言相应 +1（最终 4 条→导入 5 条→删除 4 条）。

## 0.1 v0.5 更新速查（上一版，保留供对照）

- **首页/顶栏/字体**：`index.html` 首页 `.landing-actions` 为三行：`#btn-landing-play` + `#btn-landing-settings` + `#btn-landing-exit`（第一行）、`#btn-landing-study`（第二行）、`#btn-landing-records`（第三行）。`applyWindowChrome()` 在 `screen` 为 `title` 或 `study` 时给 `body` 加 `is-chrome-minimal`；CSS 隐藏 `.app-titlebar-brand` 并右对齐窗口按钮，首页只保留右上角窗口按钮。字体已回退 v0.3：`assets/fonts/` 为 `LXGWWenKai-Regular/Bold.ttf`（Bold 实为 Medium）、`MaShanZheng-Regular.ttf`；`styles.css` 顶部 `@font-face` / `--font-body/--font-display/--font-num` 使用 LXGW WenKai / Ma Shan Zheng。AI 速度在 `app.js` `AI_DELAY` 与 `index.html`：human 1000–5000ms、long 3000–10000ms、instant 0，默认 human。
- **形势/局势判断窗**：`#analysis-panel` 仍位于 `.board-column`，但 CSS 已是 `position:fixed` 悬浮窗（`z-index:80`，宽 306px），**不再占用流式布局、不挤棋盘**；`.analysis-head` 是拖动把手（`cursor:grab`）。`app.js`：`hideAnalysis/clearAnalysisPanel/requestAnalysis`，新增 `clampAnalysisPos/ensureAnalysisPlacement/bindAnalysisDrag`（在 `bindGlobalEvents` 调用；pointer 事件在 `.analysis-head` 上，排除关闭按钮；位置存 `state.analysisPos`；Escape 可关；窗口 resize 再夹取）。`requestAnalysis('position')` 在 `#analysis-body` 显示领先目数，`#analysis-territory` 显示“黑方约 X 目 · 白方约 Y 目（含贴目 …）”；`blackScore/whiteScore` 用 `g.localScore()` 和 `blackLead` 折算并写入 `state.analysis`。`situation` 隐藏 `#analysis-territory`。e2e 断言打开判断后 `#board` 的 x/y/w/h 不变，并模拟 pointer 拖动验证位置变化与窗口内约束。
- **认输/数子提议**：`state` 新增 `proposal/proposalBusy/aiProposalAsked/countRequestBusy/recordSaved/analysisPos`。`#proposal-bar`（棋盘列内，`#proposal-message` + `#btn-proposal-accept` + `#btn-proposal-decline`）仅在 `state.proposal` 存在、对局未结束时显示；`canPlayerAct()`、`renderGameChrome()`、`renderComposer()`、`idleAllowed()` 均会锁定/禁用。`renderProposalBar()` 在 `renderGameChrome()` 与 `renderAllGame()` 调用。`requestPreEval()` 成功后调用 `maybeAiProposal(g,gid,1-pp.winrate,-pp.lead,bw,bl)`：最少手数 9 路 7 / 13 路 10 / 19 路 16；AI 胜率 ≤0.08 且未问过认输→resign、≥0.90 且未问过数子→count；35% 概率；先 `proposalBusy=true`，通过 `fetchProposalLine` 请求 `ai_resign_request/ai_count_request` reaction，成功后 `presentProposal`。`acceptProposal()`：resign 直接 `g.resign(state.aiColor)` + `finishGame()`；count 用 `finishByCountingWithStats(g, p.blackWinrate, p.blackLead, 'count')`。`declineProposal()` 只清 proposal 并推系统聊天。`requestCount()` 由 `#btn-count` 触发：80 visits analyze，`countDecision(aiWinrate, aiLead, size)`（≥0.88 或 ≤0.12 或 |lead|≥阈值）→ `count_agree/count_refuse` 台词；同意即 `finishByCountingWithStats`。阈值在 `countLeadThreshold()`。`finishByCountingWithStats` 用 `g.localScore()` + `blackLead` 算双方分数、设 `reason:'count', engine:true`，`finishGame()` 因 reason 非 two_pass 直接走结果层；`showResultOverlay()` 对 `count` 显示“双方同意数子，终局结算”。`getState()` 暴露 `proposal/proposalBusy/countRequestBusy/aiProposalAsked/recordSaved/analysisPos`；测试钩子 `countDecisionForTest(aiWin,aiLead,size)`、`debugForceProposal(type[,blackWinrate,blackLead])`（仅测试用，会直接 `presentProposal`，不写 `aiProposalAsked`）。
- **确认认输修复**：`bindGlobalEvents` 中不要再用 `const confirmResign = $('btn-confirm-resign')`（会遮蔽外层 `confirmResign()`）。现为 `const confirmResignBtn = ...; confirmResignBtn.addEventListener('click', () => { confirmResign(); });`。e2e 15c 实际点击该按钮并等待 `state.result.reason==='resign'` + `#result-overlay` 可见。
- **保存棋谱 / 我的棋谱**：`src/main/sgf.js` UMD（Node `parseSgf/toSgf`；浏览器 `window.DafeiyuSgf`），`index.html` 在 `go-engine.js` 后加载它。`storage.js` 的 Store 新增 `listRecords/saveRecord/getRecord/deleteRecord`，文件 `records.json`；`main.js` IPC `records:list/save/get/delete`，`preload.js` 暴露同名方法（`window.dafeiyu.listRecords/saveRecord/getRecord/deleteRecord`）。`app.js` 的 `saveCurrentGameRecord()` 在结果层 `#btn-save-record` 点击时构造 `{name:'对局 N 路 · MM-DD HH:mm', source:'game', boardSize, komi, initialStones, moves, result}` 调 `saveRecord`；成功后 `state.recordSaved=true`、按钮变“已保存到我的棋谱”并禁用；`showResultOverlay()` 会重置。`records:list` 按新到旧排序，最多 300 条；`source` 只允许 `game|review|import`。记录 final 保存后点“回到棋室”(`#btn-result-home`) 回首页。
- **学棋/复盘/我的棋谱模块**：`src/renderer/study.js` + `study.css`（由前端设计师实现，约 66KB/30KB）：`window.DafeiyuStudy.open({view:'menu'|'records'|'review', onExit})`、`close()`；DOM 容器 `#study-root`（`index.html` 在 `#toast` 前，默认 hidden）。`app.js`：`openStudyRoot(view)` 切到 `screen='study'`（`switchScreen` 会隐藏 `#study-root` 并调 `DafeiyuStudy.close()` 当离开 study）并 `root.hidden=false`；`exitStudyRoot()` 回首页。`study.js` 自己管理 menu/review/records 内部导航；`#btn-study-sgf`→review；`#btn-landing-records`→records；records 里点 `.record-item`→review。复盘用 `window.DafeiyuGoRules.GoGame`；SGF 用 `window.DafeiyuSgf.parseSgf/toSgf`；分析用 `window.dafeiyu.analyze({boardSize,moves,initialStones,komi,maxVisits:80})`（260ms 防抖、20s 超时、请求序号取消）；候选标记 `.review-candidate`（前 5 非 pass，按行棋方胜率设置 `rgba(26,102,138,alpha)`，alpha=0.22+0.72*赢率）+ 侧栏 `#review-candidates .review-candidate-row`；`#review-winrate-black/#review-winrate-white`、`#review-eval-status`、`#review-eval-lead`、`#review-eval-meta` 实时刷新。关键 id：`#study-menu-view/#btn-study-sgf/#btn-study-back`、`#study-review-view/#review-board/#review-moves?`（实际移动信息 `#review-move-info/#review-move-detail`）、`#btn-review-first/prev/next/last/undo/clear/import/save/back`、`#btn-review-new-9/13/19`、`#review-sgf-input`、`#review-save-modal/#review-save-name/#btn-review-save-confirm/#btn-review-save-cancel`、`#study-records-view/#records-list/#btn-records-import/#records-sgf-input/#btn-records-back`、`.record-item[data-record-id]`、`.record-delete`。注意本模块自己绑事件并以 `root.innerHTML` 重建视图；改动 app 侧时不要覆盖 `#study-root` 内部。
- **v0.5 测试/打包**：`test/electron-smoke.js` 现为 v0.5 的 **142 项**，含新模块全流程；`test/unit` 108 项。打包时 `electron-builder --dir` 生成 `dist-v050/win-unpacked` 后把 `大肥鱼GO.exe` 改名 `DafeiyuGo-core.exe`，用 `scripts/build-launcher.ps1` 生成启动器、放入 `启动大肥鱼GO.cmd`，整体复制为交付目录。安装包不再用 electron-builder NSIS 模板，改用 `scripts/build-installer.nsi`（makensis 3.0.4.1；MUI2，安装到 `%LOCALAPPDATA%\Programs\大肥鱼GO`，写入 HKCU 卸载项与快捷方式）。`package.json` 里仍保留旧 `build.nsis` 配置供 `npm run dist` 备用，但 v0.5 交付用自定义脚本。
- **v0.5 接手坑**：`#study-root` 的脚本顺序必须是 `go-engine.js` → `sgf.js` → `study.js` → `app.js`；`study.js` 在加载时不会主动渲染，需 `DafeiyuStudy.open`。`study.js` 的状态是模块私有的，e2e/调试看 DOM 或 `window.dafeiyu.listRecords()`，不要指望 `window.__dafeiyu.getState()` 含复盘状态。`requestCount()`/`maybeAiProposal()` 的异步返回都要检查 `state.game/gameId/history.length/result/menuOpen`，不要去掉这些守卫。`renderProposalBar()` 需在 `renderGameChrome/renderAllGame` 里调用，否则冒泡条状态不刷新。AI 提议的 `fetchProposalLine` 不递增 `state.reactionSeq`，但会通过 `proposalBusy/countRequestBusy` 阻止其他输入；`invalidateAsync()` 会清空它们。`finishByCountingWithStats` 用 KataGo 黑方目数差，不是 `state.lastEval`；`showResultOverlay()` 只在 `r.reason==='count'` 时显示“双方同意数子”。

## 0.1.1 v0.4 更新速查（上一版，保留供对照）

- **设置新增「对局」页**：`index.html` 设置导航为 provider / match / image / sound / about 五页，`settings-panel-match` 含 `#opt-ai-delay`（即时/人类/长考）与 `#opt-form-settings`（Q版/成熟版）；保存按钮仍是 `#btn-save-settings`。`initialDraft()` 生成 `{theme,background,windowMode,resolution,form,aiDelay}`；选择先改 `state.draft`，保存才落盘。`saveSettingsFromModal` 用 `gameKeep` 保留进行中对局的 `boardSize/difficulty/colorMode/handicapGiver/handicapCount`，form/aiDelay 则用新值。`populateSettingsModal` 会清空 `#settings-feedback`。
- **AI 落子速度**：`storage.js` `DEFAULT_SETTINGS.aiDelay='human'`，合法值 `instant|human|long`；`app.js` `AI_DELAY`（human 3000–10000ms，long 5000–20000ms，instant 0）。`scheduleAIMove()` 在计算 `delayMs = pickAiDelayMs()` 后先 `state.aiThinking=true; renderAllGame();`，再 `await waitAiDelay(delayMs)`，被取消或 token 变化则直接返回；`invalidateAsync()` 第一时间 `cancelAiDelay()`。等待期可开菜单；`handleResign()` 不再检查 `aiThinking`。`getState()` 新增 `aiDelay/aiDelayPlannedMs/aiDelayPending/voiceStats/boardSize/settingsOpen/settingsTab/gameConfig`。新局/续局时保存 `gameConfig={size,komi,difficulty,colorMode,handicapGiver,handicapCount}`。
- **笑声降频**：`playVoice(emotion, opts)` 中 `happy/smirk/greeting/holding` 属于笑的语音；`opts.routine` 时直接 `voiceStats.routineLaughSkipped++` 并 return（`fireReaction` 使用）；其余情况 15 秒 `lastLaughAt` 冷却。其它情绪正常播放。测试钩子 `window.__dafeiyu.isRoutineLaughSkipped()` 返回是否跳过了 routine 笑。
- **判断面板**：`#analysis-panel` 已移到 `.board-column` 内 `.board-head` 与 `.board-shell` 之间（流式，非悬浮）。v0.4 CSS 覆盖 `position:relative; flex:0 0 auto; width:100%; display:flex; flex-wrap:wrap; gap:1px 14px; margin:0 0 8px`；`.analysis-head` 不换行、`.analysis-body` 占中间、`.analysis-note` 占第二行。棋盘容器 `.board-shell` 为 flex:1 + container-type:size，所以判断条出现时棋盘自动缩小，收起恢复。
- **重新对局**：`#menu-restart` 绑定 `restartGameFromMenu()`。用 `state.gameConfig` 恢复棋盘/让子；`difficulty` 用当前 `state.difficulty`；非猜先直接 `beginGame(makeConfig({}))`；猜先则清旧局/清档 → `switchScreen('title')` → `titleView='setup'` → `renderTitleView()` → `openNigiriModal()`，重新猜先。进行中的 AI 延迟/反应/存档定时器由 `invalidateAsync()` 取消。`#btn-resign` 仍不存在，认输在 `#menu-resign`。
- **形态仅设置**：`#opt-form`、`#btn-form-toggle`、`form-toggle-text`、`toggleForm` 已删；`state.form` 是全局设置，`beginGame`/`continueGame` 不再读写 `cfg.form/saved.form`（旧存档中的 form 仅保留写出但不再生效）；`renderTitle` 不再渲染形态选择；`applySettingsToState` 更新 `state.form`，保存设置后重绘标题页/对局角色。
- **字体与排版**：`assets/fonts/` 现仅 `SmileySans-Oblique.ttf`（2.6MB，内部 family “Smiley Sans”，v2.0.1）+ `NotoSansSC-VF.ttf`（17.8MB，family “Noto Sans SC”，可变字重 100–900）+ 两份 OFL；旧 LXGW/MaShan 已删除。`styles.css` 顶部 `@font-face` 与 `--font-body/--font-display/--font-num` 已改；`scripts/check-assets.py`（130 项）、`scripts/download-fonts.py`、`assets/fonts/README.md` 同步。正文常规字重由 Noto 可变字体接管，标题/大按钮用 Smiley Sans 自带斜切。
- **透明顶栏/布局**：`styles.css` v0.4 段 `.app-titlebar { background:transparent; border:0; box-shadow:none }`，`.screen { top:0 }`，`.title-main { padding-top: calc(var(--titlebar-h) + …) }`，`.game-main { padding-top: calc(var(--titlebar-h) + 12px) }`；`body.is-fullscreen { --titlebar-h:0px }`。`.game-menu { inset:0; padding-top:var(--titlebar-h) }`。若改动画高度/顶栏，注意 `.title-main`/`.game-main` 的 padding-top 需一起调。
- **图标/版本信息**：`package.json` build 顶层 `afterPack: "scripts/after-pack.js"`（不是 win 内！），`win.signAndEditExecutable:false` 保留以避免 winCodeSign 下载；`scripts/after-pack.js` 用 `scripts/tools/rcedit-x64.exe` 给 `appOutDir/大肥鱼GO.exe` 写 icon.ico + 版本字符串，失败重试 12×700ms（打包刚结束 exe 可能短暂被占用）。`scripts/build-launcher.ps1` 编译的 `大肥鱼GO.exe` 本来就是大肥鱼图标；NSIS 安装器继续用 `installerIcon`。免安装核心改名 `DafeiyuGo-core.exe` 后版本信息/图标仍保留。要重新打包：`electron-builder --dir --config.directories.output=dist-v040` 与 `electron-builder --win nsis --config.directories.output=dist-nsis-v040`。
- **装饰文案清理**：已删 `.app-titlebar-hint`、`.title-eyebrow/.title-sub`、`.title-brush`、`.tabs-foot`、`.game-menu-kicker`、stage `<small>DAFEIYU</small>`；菜单标题改为“对局暂停”；不要为“氛围”把它们加回来（用户明确嫌 AI 腔）。
- **v0.4 验证**：单测 88/88、KataGo 冒烟 PASS、资产检查 130 项；开发版 e2e 90/90（`test-results/v04-dev-final-log.txt`，16 图 `v04-dev-final/`）；打包版核心 90/90（`v04-pack-log.txt`）；启动器强制 `ELECTRON_RUN_AS_NODE=1` 下 16 图（`v04-wrapper/`）；NSIS 重试后安装 exit 0、安装后 90/90、卸载干净；安装后 exe 版本 0.4.0.0/图标哈希符合（`v04-installed-log.txt`、`test-results/icons-check/`）。哈希见 `docs/CHANGELOG.md` 与 `deliverables\DaFeiYuGO-0.4.0-交付说明.txt`。
- **v0.4 接手坑**：
  1. `afterPack` 只能写在 build 顶层，放 `win` 里 electron-builder 会报未知属性。
  2. 本机 `winCodeSign` 下载会卡在 GitHub；不要轻易把 `signAndEditExecutable` 改回 true。要改图标/版本时直接改 `scripts/after-pack.js` 的 rcedit 参数，并在构建后用 `(Get-Item exe).VersionInfo` + `Icon.ExtractAssociatedIcon` 验证。
  3. NSIS 安装包刚构建完立刻静默安装在本机会偶发一次 `0xC0000005`（System.dll），换新临时目录重跑同一 setup 成功（v0.3、v0.4 都遇到）；自动化验证脚本应重试一次，别误判安装包损坏。
  4. 开启“人类/长考”后 e2e 会真实等待 3–20 秒；测试 `scheduleAIMove` 相关断言时要用 `aiDelayPlannedMs/aiDelayPending`，不要假设立刻落子。`isRoutineLaughSkipped` 会污染一次 `voiceStats.routineLaughSkipped`，是测试钩子不是 UI。
  5. `getState()` 返回纯数据，不要把 `window.dafeiyu.getSettings()` 的 Promise 放进返回值（executeJavaScript 克隆会抛 “An object could not be cloned.”）。
  6. 重新对局/清档后 `state.gameConfig` 会更新；旧 v0.3 存档依旧可继续（缺 `gameConfig` 由 `continueGame` 重建；旧 `form` 字段忽略，改用设置里的形态）。

## 0. v0.3 改版速查（接手先读）

以下是最新结构，详细 v0.2 模块说明仍见后文；冲突处以本节为准。

- **版本 / 分支**：`package.json` 0.3.0；v0.2.0 已提交并打标签（`914fa94`），随后 `v0.3-dev` 依次提交音频、台词、界面三轮改动。Git 不跟踪 `node_modules/`、`dist*/`、`deliverables/`、`test-results/`、`assets/art_raw/`、`vendor/katago/{downloads,engine,model}/`、`vendor/themes-src/`；`vendor/katago/runtime/` 与核心 `assets/` 已跟踪。
- **主进程无边框**：`main.js` 的 `BrowserWindow` 恒定 `frame:false`（window 与 frameless 视觉一致），全屏仅 `setFullScreen`；`window:apply` 不再重建窗口（只切全屏/恢复尺寸）。窗口顶部必须留出自绘标题栏 38px（`.app-titlebar`，`-webkit-app-region: drag`；全屏 `body.is-fullscreen` 时隐藏）；`.screen` 绝对定位 `top: var(--titlebar-h)`。
- **首页**：`#screen-title` 含 `#title-landing`（默认：`.title-hero` + 文字按钮 `#btn-landing-play / #btn-landing-settings / #btn-landing-exit`）与 `#title-setup`（设置子页，`#btn-setup-back` 返回；内部沿用原 `#opt-size/#opt-difficulty/#opt-color/#opt-handicap/#opt-form/#btn-start/#btn-continue`）。`state.titleView`（landing|setup）+ `renderTitleView()` 控制；旧 `.title-topbar`、HUD、`#btn-form-toggle`、`#btn-settings` 已从 HTML 删除，`renderHud()` 对这些节点均为 null-safe。底部固定 `.title-footer-v03`（`#title-version`、QQ、规则），不再有旧的 `.title-foot`。首页/标题栏/菜单均 `user-select:none`。
- **首页点击大肥鱼**：`#title-character-img` 可聚焦可点击；`state.titleEmotion` 随机变化（`TITLE_EMOTIONS`），`TITLE_LINES` 12 条随机不重复；CSS `.is-pressed` 缩小、`.is-bouncing` 回弹；`#title-bubble` 默认 `hidden`，`showTitleBubble()` 显示并在 `titleBubbleMs`（默认 3600ms）后淡出、280ms 后隐藏；`hideTitleBubble()` 清计时器。测试钩子 `window.__dafeiyu.setTitleBubbleMs(ms)` 可缩短自动隐藏时间。
- **对局页**：旧 `.game-topbar`、`#btn-newgame`、`#btn-back`、`#btn-settings`、`#btn-form-toggle`、HUD、`#emotion-label`、`#btn-resign` 已移除；左上只有 `#btn-menu`（三横线，`.board-head-left` 内）。`#game-menu` 是黑底开屏风格全屏层；按钮 `#menu-settings / #menu-resign / #menu-save-exit / #menu-discard-exit / #menu-close`，难度 `#menu-difficulty [data-menu-difficulty]`。函数：`openGameMenu / closeGameMenu / renderGameMenu / changeGameDifficulty / exitGameFromMenu(save)`；`exitGameFromMenu(true)` 先 `invalidateAsync()` 再 `flushSave()`，随后 `state.game=null; switchScreen('title')`；`false` 则 `api.clearGame()` 且 `state.savedGame=null`。`changeGameDifficulty` 立即改 `state.difficulty`、调用 `api.saveSettings({difficulty})`、`scheduleSave()`，AI 下一手直接用新难度。
- **全屏背景 + 融入式角色**：`#game-bg` 覆盖整屏（`.game-bg` filter 轻微提亮、无 blur）；`#stage-bg/.stage-wash/.stage-grain` 已从 HTML 移除；`.character-stage` 无边框/圆角/背景/阴影、`overflow:visible`；`.character-wrap` 外扩，`.character-img` 108%×112% 底部对齐；`.speech-bubble` 圆角+小尾巴，聊天面板半透明。更多样式在 `styles.css` 末尾“v0.3 修订”块（旧规则保留但被覆盖）。
- **归属点（形势判断）**：`requestAnalysis('position')` 传 `includeOwnership:true`；`res.ownership` 长度 size²，**正数=黑方归属、负数=白方归属，索引 y*size+x**（已用真实引擎探针确认）；`state.ownership` 保存最近一次数组；`renderOwnership(ownership,g)` 只在空点 `|v|>=0.18` 生成 `.ownership-dot--b/--w`（透明度 0.26+strength*0.68，直径 0.34 cell），`#board-ownership` z-index 2 位于网格/标签/棋子之下；`hideAnalysis()` 和 `clearOwnership()` 清空。`state.analysis={type,blackLead,ownership:boolean}`。`getState().ownership/ownershipDots` 可测。
- **待落子提醒**：`IDLE_NUDGE_MS=45000`；`idleAllowed()` 要求对局屏、未终局、轮到玩家、非 AI 思考/聊天忙/统计/判断/菜单/设置/反应在途；`scheduleIdleReminder()` 在 `renderAllGame()`、`closeSettings()`、`closeGameMenu()` 等时机安排；`clearIdleReminder()` 在 `invalidateAsync()`、`switchScreen()`、`openGameMenu()`、`fireReaction()` 前等调用；触发时 `fireReaction({event:'idle_nudge',allowUndoRequest:false},{historyLen})`。测试钩子 `window.__dafeiyu.triggerIdleNudge()` 走同一链路；`getState().idleArmed`。
- **台词 v0.3**：`EVENTS` 增加 `idle_nudge`；`dialogue.js` 新增后置校验（无玩家夸奖时禁止“被夸/索夸”），chat 提示词写入身份/执色与 pending 语义表，历史仅作参考；本地聊天含 `threatWarning` 分支；`GO_KNOWLEDGE`/人设/兜底/提示词均无“海边”并明确禁止。真实 DeepSeek 复测：6 类调用成功、无海边/无被夸/身份正确；`idle_nudge` 两次实测均回退（截断/空内容，maxTokens 已 180→260），稳定由本地多句兜底。
- **音频 v0.3**：`assets/sounds/manifest.json` effects 10 键（新增 `uiOption`，`playEffect('uiOption')` 用于选项/菜单/首页按钮），voices 8 类指向用户提供的 8 条反应 WAV；真实落子声 `stone-source.wav` 复制/派生 `stone-black.wav/stone-white.wav`；旧 16 条 SAPI `voice-*.wav` 删除；来源/许可见 `ATTRIBUTION-v0.3.md`。`check-assets.py` 已同步。
- **测试**：`node --test test/unit` 88 pass；`node test/deepseek-mock.js` PASS；`node test/katago-smoke.js` PASS；`node scripts/run-electron.js --smoke-test` v0.3 **63/63 PASS**（`test-results/v03-dev*`）。`test/electron-smoke.js` 已整体重写为 v0.3 流程（旧 v0.2 测试在 git 历史中）。
- **v0.3 接手坑**：
  1. `#app-titlebar` 在开屏完成前保持 `hidden`（`state.appReady` 控制），别在 splash 阶段提前显示。
  2. `.title-character` 需要 `pointer-events:auto` 才能穿透 `.title-figure` 的 `pointer-events:none`。
  3. 无边框后要保留 `show`/最大化/最小化/关闭与 `body.is-fullscreen` 的布局切换；`toast` 目前置于自绘标题栏中央（`top:7px,z-index:700`）。
  4. ownership 的正负与索引不要猜，用 `test-results/probe-ownership.js` 的方法探测（脚本是临时产物可删）。
  5. 旧 v0.2 交付目录可能被正在运行的旧窗口占用；v0.3 产物请用新的 `DaFeiYuGO-0.3.0-*` 名称/目录，别去删旧运行目录。

---

## 1. 产品概览

大肥鱼GO 是一款 Windows 桌面围棋游戏（Electron）：用户与「大肥鱼娘」下围棋，KataGo 负责棋力、候选着法与形势/胜率判断，DeepSeek（用户自备 API Key，可选）负责把盘面、棋谱、提子与局势说成符合角色性格的台词。没有 Key 也能完整下棋，台词由主进程本地规则/模板兜底。

核心特性（v0.2）：

- 9 / 13 / 19 路，中国规则，黑贴 7.5 目（让子局贴 0.5 目）；禁自杀、位置超级劫、双停终局、认输、悔棋协商。
- 5 档 AI 难度（摸鱼 / 陪练 / 棋友 / 认真 / 全力）。
- 两种形态（Q版 / 成熟版）× 8 种情绪立绘；形态在首页选定，对局中不可更改。
- 执色：执黑 / 执白 / 猜先 / 让子（谁让谁均可，2–5 子）。
- 对局中「形势判断」（预计目数领先）与「局势判断」（胜率）。
- 6 套棋盘棋子主题（内置经典木纹 + 5 套 Sabaki 社区主题），8 张棋室背景，9 个音效 + 16 条角色语音（离线合成）。
- 开屏（黑底白字，大肥鱼GO + 小 logo + 版本号 / 测试版本 / 作者QQ）。
- 设置分四区：模型供应商、图像、声音、关于与引擎；支持自动获取模型列表、窗口/全屏/无边框、分辨率、主题、背景。
- 自动存档 / 继续上局；旧版数据迁移（含加密 API Key）。
- 本地字体（霞鹜文楷 / 马善政楷体），无外网字体、脚本、图片。

---

## 2. 目录结构

```
DafeiyuGo/
├─ package.json                版本 0.2.0、electron-builder 配置（files/extraResources/nsis）
├─ docs/
│  ├─ CONTRACT.md              v0.1 契约 + v0.2 增补契约（§10–§16 等），前后端接口以此为准
│  ├─ ARCHITECTURE.md          本文件
│  └─ CHANGELOG.md             修改历史（v0.1 → v0.2）
├─ README.md                   用户 / 开发者使用说明
├─ scripts/
│  ├─ run-electron.js          开发启动器（会删除 ELECTRON_RUN_AS_NODE）
│  ├─ prepare-assets.py        v0.1 素材清洗 / 图标生成
│  ├─ generate-sounds.py       合成音效（numpy）
│  ├─ generate-voices.ps1      Windows SAPI 离线合成语音
│  ├─ prepare-themes.py        处理 Sabaki 主题图片
│  ├─ download-fonts.py        下载字体（霞鹜文楷 / 马善政楷体）
│  ├─ make-logo.py             生成开屏 logo
│  └─ check-assets.py          122 项资产自检（主题/字体/声音/logo）
├─ src/
│  ├─ main/                    Electron 主进程
│  │  ├─ main.js               窗口、IPC、引擎生命周期、旧数据迁移、外链限制
│  │  ├─ preload.js            contextBridge 暴露的受控 API
│  │  ├─ go-engine.js          UMD 围棋规则引擎（无依赖）
│  │  ├─ katago.js             KataGo 子进程封装（分析/落子/难度/让子）
│  │  ├─ deepseek.js           DeepSeek HTTP 客户端（chatJSON / listModels）
│  │  ├─ dialogue.js           提示词、知识库、状态机、离线兜底台词
│  │  └─ storage.js            settings/secrets/savegame、DPAPI 加密、校验
│  └─ renderer/
│     ├─ index.html            单页三屏（开屏/标题/对局）+ 弹窗
│     ├─ styles.css            东方木/墨/宣纸风格，本地字体，4k+ 行
│     └─ app.js                全部渲染逻辑（经典脚本 IIFE，无构建步骤）
├─ assets/
│  ├─ art/                     v0.1 已清洗美术（角色、表情、图标、底板、棋具、背景）
│  ├─ art_raw/                 原始素材备份（不打包）
│  ├─ icons/                   icon.png / icon.ico / logo-face.png
│  ├─ themes/                  index.json + 5 个 Sabaki 主题目录（board/black/white/LICENSE）
│  ├─ backgrounds/             index.json + 8 张背景 PNG（1672×941）
│  ├─ fonts/                   霞鹜文楷 Regular/Bold、马善政楷体 + OFL 文本
│  └─ sounds/                  manifest.json + 9 个 WAV 音效 + 16 个语音 WAV
├─ vendor/katago/runtime/      katago.exe、model.txt.gz、analysis.cfg、DLL
├─ test/
│  ├─ unit/                    88 项后端 / 规则 / 提示词 / storage（含 v0.4 aiDelay）单测
│  ├─ katago-smoke.js          真实 KataGo 冒烟
│  ├─ deepseek-mock.js         本地 mock HTTP 验证 DeepSeek 客户端与状态机
│  └─ electron-smoke.js        v0.4 真实 Electron e2e（90 项，覆盖新字体/透明顶栏/对局设置/延迟/重新对局）
├─ test-results/               测试日志、截图、验收产物（不打包）
└─ deliverables/               已验证成品（免安装目录 + zip；安装包见交付说明）
```

---

## 3. 进程模型与安全边界

- **主进程**（`src/main/main.js`）：唯一持有 Node / 文件系统 / API Key / KataGo 子进程。创建窗口、注册 IPC、调度引擎与对话服务。
- **预加载**（`preload.js`）：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`；只通过 `window.dafeiyu` 暴露白名单方法，不暴露 `ipcRenderer` / `require`。
- **渲染进程**（`src/renderer/`）：无 Node 权限；`index.html` 的 CSP 为 `default-src 'self'`、`connect-src 'none'`，只加载本地文件。所有网络请求都经主进程。
- **外链**：`openExternal` 只允许 `https://platform.deepseek.com`；`will-navigate` 只允许应用自己的 `index.html`。新窗口请求一律拒绝。
- **API Key**：只存 `secrets.json`。Electron `safeStorage` 可用时加密（Windows DPAPI / Chromium OSCrypt），不可用时明文并标记 `apiKeyEncrypted: false`，之后可用时自动升级。`getSettings()`、日志、错误信息、存档、DOM 永不含明文；错误统一脱敏（`***` / `sk-***`）。key 只在主进程发请求时使用；渲染进程只在用户输入新 key 时把值交给 `settings:save`。
- **API 地址校验**：`storage.js` 与 `deepseek.js` 都只接受 `https://`；`http://` 仅允许 `localhost` / `127.0.0.1` / `::1`；拒绝 URL 内嵌用户名密码；剥离 query/hash。防止把 Key 发到明文 HTTP 远端。

### 3.1 IPC 一览（preload 方法 → 通道）

| preload | 通道 | 说明 |
|---|---|---|
| `getInfo()` | `app:getInfo` | 版本、平台、引擎状态、模型配置（无 Key） |
| `getSettings()` | `settings:get` | 脱敏设置（含 `hasApiKey/apiKeyMasked/apiKeyEncrypted`） |
| `saveSettings(patch)` | `settings:save` | 校验并合并；可含 `apiKey` / `clearApiKey` |
| `getManifests()` | `assets:manifests` | 读取 themes / backgrounds / sounds 的 JSON 清单（file:// fetch JSON 不可靠，故走 IPC） |
| `listModels({apiBase,apiKey?})` | `ai:listModels` | GET `${apiBase}/models`；未传 key 时用已保存 key；错误脱敏 |
| `analyze(payload)` / `getMove(payload)` | `ai:analyze` / `ai:getMove` | 转发 KataGo，含 `initialStones`、难度、`avoidMoves` |
| `reaction(payload)` / `chat(payload)` | `dialogue:reaction` / `dialogue:chat` | 台词与协商状态机 |
| `loadGame()` / `saveGame(state)` / `clearGame()` | `game:load/save/clear` | 存档 JSON |
| `applyWindowSettings()` | `window:apply-settings` | 应用模式/分辨率；可能重建窗口（带 `?resume=1`） |
| `minimizeWindow()` / `toggleMaximizeWindow()` / `closeWindow()` | `window:minimize/maximize/close` | 无边框窗口控制 |
| `openExternal(url)` | `shell:openExternal` | 只放行 DeepSeek 平台 |
| `onEngineStatus(cb)` | 事件 `engine:status-changed` | 引擎状态推送 |

完整字段定义见 `docs/CONTRACT.md`。

---

## 4. 主进程模块

### 4.1 `main.js`

- 启动顺序：
  1. 解析 `--smoke-test`：若存在则把 `userData` 指到临时目录（`DAFEIYU_TEST_DIR` 或系统临时目录），后续迁移跳过。
  2. **在 `app.whenReady()` 之前**调用 `migrateLegacyUserData()`：若 `%APPDATA%\大肥鱼围棋` 存在且与新目录 `%APPDATA%\大肥鱼GO` 不同，复制 `settings.json` / `secrets.json` / `savegame.json`；当确实导入旧 `secrets.json` 时**同时复制旧目录的 `Local State`**。这一步必须在 Electron / safeStorage 第一次使用之前，否则旧的 DPAPI 密文无法解密。
  3. `initServices()`：创建 `Store`、`DialogueService`。
  4. 创建窗口（按 `settings.windowMode` 与 `resolution` 决定尺寸、是否 frameless / fullscreen），加载 `renderer/index.html`（重建窗口带 `?resume=1`）。
  5. 启动 KataGo（懒启动；`ensureEngineReady()` 等待启动 Promise，失败后下次请求可重试）。
- 窗口最小 1120×720；分辨率映射：`1360x860`、`1280x720`、`1600x900`、`1920x1080`。
- 无边框模式：`frame:false`，渲染层用 `#window-controls` 调 IPC；`body.frameless` 给顶部栏让出右侧 150px。
- 引擎状态通过 `scanEngineState()` 广播给渲染层：`{ready,status,message,error,backend:'EigenAVX2 (CPU)',model:'b10c128'}`。
- 单实例锁：应用单实例运行，第二次启动聚焦现有窗口。
- 关闭窗口时退出引擎子进程。

### 4.2 `go-engine.js`

纯 JS UMD 规则引擎，无第三方依赖；浏览器端通过 `window.DafeiyuGoRules.GoGame` 加载（`index.html` 在 `app.js` 之前引用）。

- 构造：`new GoGame({size, komi, rules:'chinese', initialStones})`；`initialStones` 支持 `{color:'B',x,y}` 或 GTP 数组 `[['B','G7'], ...]`，非法/重复忽略。含初始子时 `turn='W'` 且初始子不计历史与提子。
- `play(x,y)` / `pass()` / `resign(color)` / `undo(count)` / `undoTwoForPlayer()` / `undoOneForAI()` / `legal` / `whyIllegal` / `gtpMoves()` / `initialStonesGtp()` / `localScore()` / `setFinalResult(obj|null)` / `toJSON()` / `GoGame.fromJSON(saved)`。
- 坐标：`GoGame.coordsToGtp(x, y, size)` 与 `gtpToCoords(move,size)`；列跳过 I（A–H, J–T）；`y=0` 在最上方，行号为 `size - y`；`pass` 用 `{move:'pass', x:null, y:null, captured:[]}` 记录在 `history` 中。
- 规则细节：
  - 禁自杀：先提对方再检查己方气；打劫用「棋盘 + 下一手方」位置超级劫，pass 不查劫；连续两次 pass 终局（`result.reason='two_pass'`，用本地面积计分 `localScore`：`blackScore=黑子+黑地`，`whiteScore=白子+白地+komi`）。
  - `undo` 重放剩余历史，清空 `result` 与 `passes`；初始子永远保留。
  - `localScore()` 中立地不计；`winner:'B'|'W'|'draw'`，`margin` 为分差绝对值。
- 单测覆盖：提子（单/多）、自杀、先提后生、劫、双 pass、初始让子、撤销、超级劫、JSON 往返、GTP 边界、UMD 环境等（`test/unit/backend-engine.test.js` 等）。

### 4.3 `katago.js`

`class KataGoEngine extends EventEmitter`。构造 `{runtimeDir?, workDir?}`；`runtimeDir` 默认 `DAFEIYU_KATAGO_DIR` 或 `vendor/katago/runtime`；工作目录默认 `os.tmpdir()/dafeiyu-katago`。

- `start()`：启动子进程（`katago.exe analysis -config ...`），等待 stderr 的 `ready to begin handling requests`，超时 30s；状态 `idle → starting → ready / error`。
- `analyze({boardSize,moves,komi,maxVisits,initialStones?,includeOwnership?})` → `{ok:true, root:{winrate,scoreLead,visits,currentPlayer}, moves:[{move,winrate,scoreLead,visits,prior,order,pv}]}`。`maxVisits` 夹取 1–500，默认 60；请求带 `rules:'chinese'`。
- `getMove({...,difficulty,avoidMoves?,allowPass?,initialStones?})` → `{ok:true, move, selected, analysis:{root,moves}, moveLoss, winrateLoss}`。
  - 难度表 `DIFFICULTY_VISITS`：`relaxed:24, casual:38, friendly:60, serious:100, master:160`。
  - 候选数 `DIFFICULTY_TOP_N`：`relaxed:6, casual:5, friendly:3, serious:2, master:1`；按访问数加权随机选一手（`master` 取访问最高）。这是「角色会犯错」的来源。
  - 离谱着法过滤：相对 root 的 winrate 差 > 0.30 或 scoreLead 差 > 15 目的候选不入池；全部超限时退回原候选。
  - `avoidMoves` 大小写不敏感，用于大肥鱼悔棋后重下时避开刚才那手；`allowPass` 默认 true，只有无任何非 pass 候选才 pass。
  - 初始子会写入 analysis 请求的 `initialStones`；重复坐标 / 非法 / pass 返回 `{ok:false,error}`。
- 失败恢复：单次请求 30s 超时；超时/进程退出会 reject 全部 pending 并标错、结束子进程；下次 `analyze/getMove` 自动重启（约 1.1s）。
- `stop()`/`restart()`/`getStatus()`；事件 `status`、`ready`、`error`、`log`。
- 真实启动约 1.0–1.2s；9 路空盘分析约 150ms；serious 约 300ms（Eigen CPU）。

### 4.4 `deepseek.js`

`class DeepSeekClient { chatJSON({system,user,maxTokens,temperature}), listModels({timeoutMs?}) }`。

- OpenAI 兼容 `POST ${baseUrl}/chat/completions`，`stream:false`，`response_format:{type:'json_object'}`；`GET ${baseUrl}/models` 解析 `data[].id` 去重，最多 200 条。
- 默认地址 `https://api.deepseek.com`；**默认模型 `deepseek-flash`**（2026-12 实测本机官方 `/models` 返回 `deepseek-flash`、`deepseek-v4-pro`，不见旧的 `deepseek-chat`）。
- 统一 `_request()` 处理超时/中止/网络/HTTP 错误；错误信息不含 Key；Bearer token 只在主进程拼接。
- `listModels` 没有 Key 不发起请求（`NO_API_KEY`）；空/坏响应抛中文 `BAD_RESPONSE`。

### 4.5 `storage.js`

`Store` 管理三个文件（同目录临时文件 + rename 原子写；损坏 JSON 容错）：

- `settings.json`：`DEFAULT_SETTINGS` 字段见 §5.1，逐字段白名单校验；非法值忽略保留旧值；旧版本缺字段自动补默认；`difficulty` 旧值（relaxed/friendly/serious）兼容。
- `secrets.json`：`{version:1, encrypted:boolean, data}`。`encrypted:true` 时 `data` 是 Base64(safeStorage 加密)；无 safeStorage 时明文并标识；`getApiKey()` 仅主进程内部调用。旧明文 key 在下次 `saveSettings` 且可加密时自动升级。
- `savegame.json`：任意 JSON 存档；`loadGame()` 返回对象或 null；`saveGame(state)` 对不可序列化 / 循环引用返回 `{ok:false,error}`；`clearGame()` 删除。
- 新字段：`background`（默认 `golden-bay`）、`theme`、`windowMode`、`resolution`、`provider`、`apiBase`、`deepseekModel`、`sound`、`voice`、`colorMode`、`handicapGiver`、`handicapCount`、`form`、`boardSize`、`playerColor`。

### 4.6 `dialogue.js`（约 100 KB）

`class DialogueService`：构造 `{store} ` 或 `{getConfig, clientFactory, timeoutMs, random}`。核心方法：

- `async reaction(payload)` → `{ok:true, source:'deepseek'|'fallback', emotion, line, wantsUndo, error?}`。
  - 事件：`greeting` / `player_good` / `player_blunder` / `ai_good` / `ai_blunder` / `player_pass` / `game_end`。
  - 只有 `ai_blunder` 且 `allowUndoRequest===true`，模型才被允许返回 `wantsUndo:true`；否则强制 false（渲染层还会再校验一次）。
  - `game_end` 的台词必须与胜负一致，否则退回本地台词。
  - 玩家说过「今天别笑我」后，本局 `_noTease` 生效，`player_blunder` 不接受 `smirk`；`greeting` / `game_end` 重置。
- `async chat(payload)` → `{ok:true, source, emotion, reply, decision, error?}`；决策集合 `none / accept_player_undo / decline_player_undo / hold_player_request / accept_ai_undo / decline_ai_undo`，由 `enforceDecision` 状态机最终裁决；模型越权时使用本地回复与合法 decision。
- 提示词材料：
  - `GO_KNOWLEDGE`（约 1600 字）：棋盘坐标、气/提子/劫、胜负与贴目、常见基础定式与棋形、形势判断概念等。
  - 完整棋盘：`position.boardRows`（9/13/19 行，`X` 黑、`O` 白、`.` 空）；带列字母 / 行号的文本棋盘也写入提示词。
  - 全量棋谱：`position.moves[]` 每手 `{n,color,move,captures[]}`；`lastMove`、`lastCapture`、累计提子 `captures.{black,white,player,ai}`；`initialStones`（UTC 让子 GTP 数组）。
  - `evaluation`（可选的 `blackWinrate/blackLead`）与 `opening`（normal / nigiri / handicap 参数）；`recentLines` 为避免重复的开场/近期台词。
  - `greeting` 提示词会带开局参数，要求模型围绕猜先结果 / 让子对象 / 常规执色说不同的话。
- 离线兜底：`_localReaction` / `_localChat` 按事件、情绪、难度、形态、开局、聊天气氛输出多样台词，并维护与远程一致的协商状态机；没有任何 Key 也能玩完整局。greeting 按场景轮换并避开 `_lastGreetingLine`。
- `normalizeReactionPayload` / `normalizeChatPayload` 对输入做严格清洗（长度、枚举、棋盘行数、提子列表、初始子等），所以渲染层传错字段不会把提示词污染成任意文本。

---

## 5. 渲染进程（`src/renderer/app.js`）

单文件经典 IIFE，无 bundler；`index.html` 以 `<script src="./app.js">` 引入，`GoGame` 来自 `../main/go-engine.js` 的 UMD 全局。依赖的 DOM id 见 `docs/CONTRACT.md` 与 `index.html`。

### 5.1 顶层状态（`state`）

- 屏：`screen`（splash/title/game）、`booted`、`splashLeaving`。
- 首页选项：`form`、`difficulty`、`boardSize`、`colorMode`（`B|W|nigiri|handicap`）、`handicapGiver`、`handicapCount`。
- 设置镜像：`theme`、`background`、`windowMode`、`resolution`、`sound`、`voice`、`provider`、`apiBase`、`deepseekModel`、`hasApiKey/apiKeyMasked`。
- 对局：`game`（GoGame 实例）、`gameId`、`playerColor/aiColor`、`opening`、`handicap`、`pending`（悔棋协商）、`undoRequestsLeft`、`aiUndoAskedMoves`、`aiUndoAvoidMoves`。
- 对话：`chatLog`（最多 60 条）、`recentLines`（最近 5 句）、`speech`、`emotion`、`lastGreeting`、`apiSource`。
- 并发：`aiThinking`、`chatBusy`、`reactionInFlight`、`counting`、`analysisBusy`、`analysisType`、`analysis`、`lastEval`、`preEval`、`moveEvalBefore`；`aiMoveSeq/chatSeq/reactionSeq` 代际号用于丢弃过期的异步返回。
- 设置草稿：`draft={theme, background, windowMode, resolution}`，保存时才生效；`fetchedModels`。

### 5.2 启动 / 开屏

`init()` → `bindGlobalEvents()` → `startBoot()`。`Promise.all` 拉 `getInfo/getSettings/loadGame/getManifests`，初始化主题与背景清单；任何 IPC 失败都有默认值（只保留 classic + golden-bay）。`#splash-logo`、`[data-logo]` 指向 `assets/icons/logo-face.png`；版本/测试版本/作者 QQ 由 `#splash-version` 与 `#title-version` 显示。开屏至少显示约 1.9 秒，点击可跳过（`finishSplashNow`，`is-leaving` 过渡 440ms 后隐藏）。`?resume=1` 且存在存档时启动后自动 `continueGame()`，否则进入标题。

### 5.3 标题 / 首页

`renderTitle()` 同步所有选项的 `aria-pressed/is-active`、让子面板显示、提示行、继续按钮、版本号、形态立绘。形态切换只能通过 `#btn-form-toggle`（位于 HUD，进入对局后 `hidden=true`）或 `#opt-form`；每次修改 `persistTitlePrefs()` 异步写回设置。背景应用在 `#title-bg/#game-bg/#stage-bg`。

猜先：`#btn-start` 在 `colorMode==='nigiri'` 时打开 `#nigiri-modal`；`onGuess` 用 `crypto.getRandomValues` 生成 1–9 颗白子，展示结果与执色；`startFromNigiri()` 把 `opening:{mode:'nigiri',guess,drawCount,guessedCorrect}` 交给 `beginGame`。

### 5.4 对局开始 / 继续

- `makeConfig(overrides)` 统一生成对局参数：
  - 普通：按 `playerColor`，`komi=7.5`，`opening:{mode:'normal'}`。
  - 让子：`giver=player|ai`，受让方执黑；`HANDICAP_POINTS[size].slice(0,count)` 作为 `initialStones:[{color:'B',x,y}]`；`komi=0.5`；`opening:{mode:'handicap',handicap:{giver,receiver,count}}`；白方先行。
- `beginGame(cfg)`：校验并递增 `gameId`、重置所有异步状态/聊天/悔棋计数、`new GoGame(...)`、`switchScreen('game')`、`buildBoard()`、`renderGameChrome()`、`requestGreeting()`、`scheduleSave()`；若 `g.turn===aiColor`（如玩家执白/让子白先/猜先执白）延迟 260ms 触发 `scheduleAIMove()`，否则 `schedulePreEval()`。
- `continueGame()`：`GoGame.fromJSON(saved.game)` 恢复局面；恢复 `playerColor/aiColor/difficulty/form/colorMode/opening/chatLog/pending/undoRequestsLeft/emotion/speech/...`；旧存档缺字段用默认值。恢复后若轮到 AI 自动落子，否则预评估。
- 返回按钮 `#btn-back` 会 `flushSave()` 后回标题（保留当前局存档）；`#btn-newgame` 用当前首页设置开新局；结算层的 `#btn-again` 会清掉旧局再走标题的开局流程（猜先会重新弹窗）。

### 5.5 棋盘渲染

- DOM：`#board-wood`（图片）、`#board-grid`（SVG，仅 texture 主题显示）、`#board-labels`（坐标）、`#board-points`（每个交叉点一个 `button.point`，内含 `.ghost` 与 `.last-marker`；落子后追加 `img.stone`）。
- 坐标布局：`left/top = (index+1)/(size+1)*100%`；CSS 变量 `--coord-start`、`--cell` 在 `buildBoard` 设置；列字母 `ABCDEFGHJKLMNOPQRST`（无 I）；行号由上到下 `size..1`。
- 经典主题（`kind:'svg'`）：用 `boards[size]` 的现成 SVG 棋盘，隐藏 `#board-grid`；贴图主题（`kind:'texture'`）：`board.png` 打底，再根据 `lineColor` 动态画线 + 星位（`buildGrid`）。
- 注意：`#board-grid` 是 **SVG 元素**，`el.hidden=false` 对 SVG 不生效；必须 `removeAttribute('hidden')` / `setAttribute('hidden','')`（v0.2 已踩过这个坑）。
- 棋子图片取主题 `blackStone/whiteStone`；幽灵子用 CSS 变量 `--stone-b-url` / `--stone-w-url`（内联 style 设置 url）叠加主题图片与 CSS 径向渐变；`data-stone="B|W"`、`.has-stone`、`.last-move` 控制显示。
- 悬停只读 `g.whyIllegal` 预览；点击 → `handlePointClick`。

### 5.6 玩家落子 / AI 应手 / 质量评估

- `canPlayerAct()`：在对局屏、未终局、非 AI 思考 / 统计中、轮到玩家。
- `handlePointClick(x,y)`：
  1. `whyIllegal` 拦截并 toast 中文原因；`clickBusy` 防连点。
  2. `ensurePlayerPreEval(g, gid)`：若当前局面尚未有预评估，调用 `analyze(maxVisits:40)` 并 `perspective(root, playerColor)` 存 `{key, winrate, lead}`。key = `gameId:history.length:turn`。
  3. `g.play(x,y)` → 清 pending / analysis、记录 `moveEvalBefore`、播落子/提子音效、刷新、存档，然后 `scheduleAIMove()`。
- `scheduleAIMove()`：
  - 入参：当前 `gtpMoves()`、`initialStonesGtp()`、`komi`、`difficulty`、`avoidMoves`（悔棋后）、`allowPass`（仅玩家刚 pass 且轮到 AI 时为 true）。
  - 先标记 `aiThinking=true`；返回后校验 `gameId/game/aiMoveSeq`。
  - 用 `res.analysis.root` 反推玩家这手的好坏：`before`（玩家视角）与 `after = 1 - AI视角` 比较分数差 / 胜率差；`classifyPlayerDelta` 阈值：`blunder`（≤-5 目或 ≤-12% 胜率）、`mistake`（≤-2 目或 ≤-5%）、`good`（≥+2.5 目或 ≥+6%）。
  - AI 自己的质量用 `classifyAI(moveLoss, winrateLoss, selected)`：`blunder`（moveLoss≥5 或 winrateLoss≥12%）、`mistake`（≥2 目或 ≥5%）、`good`（selected 且 moveLoss≤0.8 目、winrateLoss≤3%）。
  - 落盘：`pass` → `g.pass()`，否则 `GoGame.gtpToCoords` → `g.play`；失败 toast 并停下。
  - 若双停终局 → `finishGame()`；否则 `schedulePreEval()` 为玩家下回合准备基线；触发**一条**反应：优先 AI 自己的 `ai_good/ai_blunder`，否则若玩家这手有质量则 `player_good/player_blunder`；两者都普通则沉默。
  - `ai_blunder/ai_mistake` 且 `undoRequestsLeft>0`、该手未被问过时，向 `reaction` 请求 `allowUndoRequest:true`；模型返回 `wantsUndo:true` 且盘面未变（`historyLen` 相同、非 AI 思考、未终局、`pending===null`、轮到玩家）时，设 `pending='ai_request'`、`undoRequestsLeft--`、记录 `aiUndoAskedMoves`，弹 toast 和快捷回复。
- 评估视角：`perspective(root, expectedSide)` 用 `root.currentPlayer || expectedSide`，对方视角时就 `1-winrate`、`-scoreLead`；`updateLastEvalFromRoot` 统一换成黑方视角存入 `lastEval`。

### 5.7 形势 / 局势判断

- `requestAnalysis(type)`（`type:'position'|'situation'`）：禁用按钮、显示 `#analysis-panel`、写“正在判断…”；调用 `analyze(maxVisits:120)`；返回后校验 `gameId/game/history.length/非终局`。
- 用 `currentPlayer` 把 `winrate/scoreLead` 归一到黑方视角：
  - `position` → 「黑棋/白棋领先约 X 目」，`state.analysis={type:'position', blackLead}`。
  - `situation` → 「黑棋胜率 a% · 白棋胜率 b%（大肥鱼 c%）」，`state.analysis={type:'situation', blackWinrate}`。
- 结果同时写入 `lastEval`（下次台词提示词的 `evaluation`）。`#btn-analysis-close` 只隐藏面板；新落子 / 悔棋 / 新局清空 `analysis` 并隐藏。

### 5.8 停一手 / 认输 / 终局

- `handlePass()`：`g.pass()`；若 AI 回合则 `scheduleAIMove`（含 `allowPass:true`）；若 AI 跟停则 `finishGame()`；玩家停一手会触发 `player_pass` 反应。
- `#btn-resign` 打开 `#resign-modal`；确认后 `g.resign(state.playerColor)` → `finishGame()`。
- `finishGame()`：
  - `invalidateAsync()` 作废所有在途请求；`state.result=g.result`。
  - 双停终局再调用 `analyze(maxVisits:80)` 取 `scoreLead` 作为最终分差（`blackLead` 绝对值四舍五入到 0.1）；用本地面积分调整出 `blackScore/whiteScore`（保证两者之差等于引擎分差），`g.setFinalResult({winner,reason:'two_pass',margin,blackScore,whiteScore,engine:true})`；引擎失败则沿用本地计分。认输终局 `reason:'resign'`，无分数。
  - `api.clearGame()`、隐藏存档入口、`showResultOverlay()`、播放 win/lose 音效、`fireEndReaction()` 取与胜负一致的一句结束语（`#result-line-text`）。
  - 结算层：`#result-title`（如「白胜 3.5 目」/「和棋」）、`#result-sub`（认输 / 双停）、黑白约 X 目、`#result-note`（含贴目 + 引擎/本地估算）、`#btn-again`、`#btn-result-home`。
  - 终局后聊天 / 落子 / 判断 / 停一手 / 认输全部禁用；不能再悔棋或继续。

### 5.9 聊天、悔棋协商与存档

- `sendChatText(text, fromChip)`：最多 400 字；输入框 / 快捷回复 / 发送按钮在 `aiThinking/chatBusy/终局` 时禁用。请求 payload 含 `message`、完整 `position`、`chatHistory`（最近 20 条）、`pending`、`canPlayerUndo`、`undoRequestsLeft`、`lastMoves`、`evaluation`、`opening`（仅空盘）。
- `canPlayerUndo()`：未终局、非 AI 思考、轮到玩家、历史中存在玩家落子。
- 收到 `{reply,emotion,decision}` 后：用 `legalDecisionForContext(decision,pending,canUndo)` 二次校验；聊天请求发出后若盘面已变化（history / turn / gameId 改变）则**不执行任何悔棋决策**，只显示台词。
  - `accept_ai_undo`（须 `pending==='ai_request'`）：`g.undo(1)` 撤回 AI 最后一手，记录刚才 AI 着法到 `aiUndoAvoidMoves`，系统消息、`scheduleAIMove()`（自动避开原着）。
  - `accept_player_undo`：若最后一手是 AI 且至少两手 → `g.undo(2)`，否则 `g.undo(1)`；系统消息、清分析、重新预评估，轮到玩家。
  - `decline_*` 清 `pending`；`hold_player_request` 设 `pending='player_request'`；`none` 保持 pending 不变。
- 快捷回复由 `renderQuickReplies()` 按 pending 生成，点击等价于发送固定文本；玩家直接在棋盘落子会清掉 pending（视为不理会 AI 的悔棋请求）。
- **悔棋次数**：AI 主动请求每局最多 2 次（`undoRequestsLeft` 初始 2，发出请求即扣，无论玩家是否答应）；玩家主动请求不设次数，由模型/状态机决定是否要求先哄（`hold`）。
- 存档：`scheduleSave()` 260ms 防抖；`buildSnapshot()` 保存 `version:2`、`game.toJSON()`、形态/难度/执色/开局/让子、最近 40 条聊天、pending、次数、情绪/台词等；终局或开始新局后不保留。`continueGame` 兼容 v1 旧存档（无 initialStones/colorMode/opening 字段）。
- `showToast(msg,tone)`：`#toast` 加 `is-visible`，2.8s 自动隐藏；`tone` 可为 `ok/warn/error`（样式在 `styles.css`）。

### 5.10 设置弹窗

- `openSettings(tab)` 重置 `draft`，`populateSettingsModal()` 填入已保存设置（Key 输入框永远为空，只显示掩码占位）；`switchSettingsTab(name)` 切换 `[data-settings-panel]`（provider/image/sound/about）。
- 供应商：`#select-provider`（deepseek/custom）、`#input-api-key`（可切换明文）、`#btn-toggle-key`、`#input-api-base`、`#input-model`、`#btn-fetch-models`、`#models-status`、`#models-list`、`#model-datalist`、`#btn-get-key`、`#btn-clear-key`。
  - `fetchModelsFromModal()`：前端先校验 API 地址与长度；调用 `api.listModels({apiBase, apiKey: 输入值或 undefined})`；成功把模型 id 渲染成 `.model-option` 按钮 + datalist，点按钮填入 `#input-model`；无 Key/错误原样显示中文错误。**不会把 Key 写入状态、DOM 属性或日志**。
  - 保存：`saveSettingsFromModal()` 校验 base（`isAllowedBase`）、model 非空；收集 provider/base/model/theme/background/windowMode/resolution/sound/voice 与可选的 `apiKey`（输入框非空才带）；调用 `saveSettings`；成功后 `applySettingsToState(updated)`、重建棋盘/背景、关闭弹窗、提示“设置已保存”；若 windowMode/resolution 变化则先 `flushSave()`（对局中），再 `api.applyWindowSettings()`；如窗口被重建会带 `?resume=1` 重启渲染层。
  - 清除 Key：`#btn-clear-key` 调 `saveSettings({clearApiKey:true})`，只清 Key，不动其它设置。
- 图像：`#theme-options` 渲染 6 张 `.theme-card`（缩略图 `.theme-thumb` 16:9 + 黑白子叠加 + 名称/作者）；`#background-options` 渲染 8 张 `.bg-card`（`data-background`）；`#opt-window-mode [data-mode]`（window/fullscreen/frameless）；`#select-resolution`。
  - 注意：`.theme-card` 是 `button` 且 `display:flex; flex-direction:column`，`.theme-thumb` 必须显式 `width:100%; align-self:stretch`，否则按钮的 UA `align-items:flex-start` 会让绝对定位的子元素撑不出宽度，缩略图高度变 0（v0.2 修过）。
- 声音：`#chk-sound`、`#chk-voice`；保存时写入 settings。
- 关于与引擎：版本、`#engine-info` / `#engine-info-title` / `#engine-info-msg`、API Key 获取入口、作者 QQ 与第三方致谢（文案在 index.html）。
- 快捷键：Esc 依次关闭设置 / 猜先 / 认输弹窗；点击遮罩关闭设置。

### 5.11 音效与语音

- `assets/sounds/manifest.json`：`effects{stoneBlack,stoneWhite,capture,uiClick,uiOpen,undo,notify,win,lose}`，`voices{greeting,happy,smirk,coquettish,surprised,pout,thinking,holding}`，每个 voice 2 个 WAV。
- `playEffect(key)` / `playVoice(emotion)`：`new Audio(SOUND_BASE+file)`，`volume` 语音 0.55、音效 0.5；受 `settings.sound` / `settings.voice` 控制；`welcome` 情绪映射到 `greeting` 语音；同一语音优先不连续重复。
- 落子 `playStoneSound(color, captures)`：先播黑/白子声，提子时 80ms 后再播 `capture`。
- 当前未验证真实听感（文件级校验通过；WAV 16-bit/44.1k 音效、16k 语音），也没有做系统静音/混音设备的真实人工试听。

### 5.12 测试钩子

`window.__dafeiyu`：

- `getState()`：返回 `screen/gameId/form/difficulty/colorMode/theme/background/windowMode/pending/turn/moveNumber/historyLength/aiThinking/chatBusy/chatLog/result/analysis/lastGreeting/hasApiKey/apiSource/engineReady/playerColor/aiColor`。
- `getGameSnapshot()`：`state.game ? state.game.toJSON() : null`。
- 预加载桥 `window.dafeiyu` 暴露 §3.1 的方法；e2e 通过 `win.webContents.executeJavaScript` 调用它们与点击 DOM。

---

## 6. 资源清单

| 资源 | 位置 | 说明 |
|---|---|---|
| 角色立绘 | `assets/art/02_Q版`, `03_成熟版` | 各 8 张透明 PNG：迎接 / 高兴 / 偷笑 / 撒娇 / 思考 / 惊讶 / 鼓脸 / 执子 |
| 背景 | `assets/backgrounds/*.png` + `index.json` | 8 张 1672×941：金色海湾 / 晴晨白帆 / 听雨海湾 / 月下灯塔 / 棋院静午 / 江南听荷 / 雪岭壁炉 / 云端夜咖 |
| 主题 | `assets/themes/index.json` + 5 个目录 | classic（SVG 棋盘 + 原棋子）、woodstone、cartoon、subdued、baduktv、happy-stones；每个社区主题有 `LICENSE.txt`，署名在 `assets/themes/ATTRIBUTION.md` |
| 字体 | `assets/fonts/` | `LXGWWenKai-Regular.ttf`、`LXGWWenKai-Bold.ttf`（上游 Medium，以 700 字重绑定）、`MaShanZheng-Regular.ttf` + OFL |
| 音效/语音 | `assets/sounds/` | 9 音效 + 16 语音 + `manifest.json`；语音由本机 Windows SAPI（Microsoft Huihui Desktop zh-CN）离线合成，可替换真录音（详见 `assets/sounds/README.md`） |
| 图标/logo | `assets/icons/` | `icon.png` / `icon.ico`（v0.1 清洗图标）、`logo-face.png`（开屏小 logo，来自 Q版迎接） |
| 引擎 | `vendor/katago/runtime/` | 打包时 `extraResources` 复制到 `resources/katago` |

主题缩略图、背景卡片路径都直接使用清单里的 `../../assets/...` 相对路径（从 `src/renderer/index.html` 解析）；经 IPC 读取清单是因为 `file://` 下 `fetch` 本地 JSON 受 CORS 限制。

---

## 7. 测试与已验证结果（v0.2 基础；v0.3 最新结果见本节末与 §0）

| 命令 | 结果 | 说明 |
|---|---|---|
| `node --test test/unit`（v0.3） | **88 pass / 0 fail** | 含 v0.3 `backend-dialogue-v03.test.js`：自然台词、身份/悔棋方向、threatWarning、idle_nudge、无海边 |
| `node test/katago-smoke.js` | PASS | 真实 KataGo 启动 / 分析 / 5 档难度 / initialStones / avoidMoves / 13 路 / 重启 |
| `node test/deepseek-mock.js` | PASS | 25 次本地 mock 请求，覆盖完整 v0.2 提示词、错误回退、状态机校正 |
| `node scripts/run-electron.js --smoke-test` | **ALL 73 CHECKS PASSED** | 开屏 → 标题 → 形态切换 → 设置/无 Key 获取模型提示/主题与背景/保存 → 9 路对局 → 落子/AI 应手 → 贴图棋盘网格显示 → 判断 → 聊天求悔棋 → 悔棋成功 → 刷新继续 → 对局中形态锁定 → 让子 → 猜先 → 回标题；详见 `test-results/v02-dev3-log.txt` 与 `test-results/v02-dev3/` 截图 |
| 真实 DeepSeek 复测 | 5/5 成功 | 用旧版本机 Key 的隔离副本、在真实 Electron 中运行；greeting / 提子反应 / AI 求悔棋 / 聊天答应悔棋 / 聊天问“两颗子被提” 均 `source=deepseek`，其中可以明确说出「A9、B9 被你端走了……两颗呢」；同时实测 `/models` 返回 `deepseek-flash`, `deepseek-v4-pro` |
| 真实 Key 解密迁移 | 已验证 | 旧目录的 `secrets.json` 必须配合同一目录的 `Local State` 才能被 safeStorage 解密；`main.js` 已在 ready 前同时迁移 |
| 资产自检 | 122 项通过 | `scripts/check-assets.py`（W9 交付时） |
| 独立验收 | 73/73（开发版与打包版各一次） | 项目审查独立验收，见 `test-results/review-v02*`；指出 2 处“海边”残留（P1）、引擎失败后卡死（P2）、旧 `deepseek-chat` 迁移（P2）、toast 遮挡/残留（P3）等，均已在 `-fixed` 构建中修复 |
| 审查修复版 e2e | **ALL 73 CHECKS PASSED** | 修复版免安装目录 `DafeiYuGo-core.exe --smoke-test`（`test-results/v02-fixed-log.txt`） |
| 审查修复版安装包 | 安装成功 → 安装后 e2e **73/73** → 卸载成功 | `test-results/v02-fixed-installed-log.txt`；setup 位于 `deliverables\DaFeiYuGO-0.2.0-setup.exe` |
| v0.3 开发版 e2e | **ALL 63 CHECKS PASSED** | `test-results/v03-dev-log.txt` 与 `test-results/v03-dev/` 截图；覆盖 §0 所列新界面与交互 |
| v0.3 真实 DeepSeek | 6 类 prompt 调用 `source=deepseek`；idle_nudge 两次回退本地 | 隔离 Key 副本、不打印 Key；回复无海边/无凭空被夸/身份方向正确 |
| v0.3 打包版核心 e2e | **ALL 63 CHECKS PASSED** | `test-results\v03-pack-log.txt`、`test-results\v03-pack\` |
| v0.3 打包启动器 | 退出正常、12 张截图 | 强制 `ELECTRON_RUN_AS_NODE=1` 下拉起 `大肥鱼GO.exe --smoke-test`，`test-results\v03-wrapper\` |
| v0.3 安装包 | 安装 exit 0 → 安装后 e2e **63/63** → 卸载 exit 0，残留 0/快捷方式/注册表项清除 | `test-results\v03-installed-log.txt`、`test-results\v03-installed\`；首次即时安装曾遇一次瞬态 `0xC0000005`，换新目录重试成功 |
| v0.4 开发版 e2e | **ALL 90 CHECKS PASSED** | `test-results\v04-dev-final-log.txt`、`test-results\v04-dev-final\`（16 张截图） |
| v0.4 打包版核心 e2e | **ALL 90 CHECKS PASSED** | `test-results\v04-pack-log.txt`、`test-results\v04-pack\`；打包启动器强制 `ELECTRON_RUN_AS_NODE=1` 下 16 张图（`v04-wrapper\`） |
| v0.4 安装包 | 重试后安装 exit 0 → 安装后 e2e **90/90** → 卸载 exit 0 残留 0 | `test-results\v04-installed-log.txt`、`v04-installed\`；安装后 `大肥鱼GO.exe` 版本 0.4.0.0/图标为 大肥鱼（`icons-check\v04-installed-app.png`）；首次即时安装仍偶发一次 `0xC0000005` |

未验证 / 已知限制：

- NSIS 安装包在本机构建环境受 `winCodeSign` 符号链接权限影响，项目统一使用 `signAndEditExecutable:false`；历史上曾出现生成的 setup 启动即 `0xC0000005`，v0.2（修复版）与 v0.3 均已通过“构建后稍等/重试一次静默安装 → 安装后 e2e → 卸载”验证。v0.3 首次构建后立即安装出现一次瞬态 `0xC0000005`，换新临时目录重跑同一 setup 成功；该现象未复现，交付说明中已写明。安装包只在真实安装启动验证通过后才算可交付。
- 语音 / 音效只做文件级校验，未做真实人工听感；语音为系统 SAPI 合成（机械感较强），可按 `assets/sounds/README.md` 替换真录音。
- 13/19 路界面与实际鼠标完整流程、AI 主动悔棋的 UI 协商、无边框/全屏真实重建、旧版 v0.1 真实存档继续（用 mock/结构验证）在 e2e 中只覆盖了 9 路主路径；需要时按 `test/electron-smoke.js` 模式补测。
- 终局胜负为 KataGo 形势判断 / 本地面积估算，不含人工死活确认。
- 无联机、无棋谱导入导出 / 复盘、单机单人单存档；仅 Windows x64。
- 真实模型行为受模型版本影响；`ai_blunder` 是否 `wantsUndo` 由 DeepSeek 决定并受 `allowUndoRequest` 强制约束；台词质量依赖用户 Key 与余额。

---

## 8. 打包与交付注意（Electron / Windows）

- 已按 `electron-win-delivery` 技能的教训操作（v0.2 最终结果：独立审查修复后的 `dist-v02b\win-unpacked` 免安装版与 `dist-nsis2\DaFeiYuGO-0.2.0-setup.exe` 安装包都真实运行通过，`deliverables\` 下已放好交付物和说明）：
  - **先备份已验证的免安装成品**，再尝试构建安装包；不要让失败的安装包覆盖可用成品。
  - 免安装版使用“启动器 exe + 核心 exe”双文件结构（v0.2 最终交付）：
    - `大肥鱼GO.exe`（约 131 KB，由 `scripts/launcher/DafeiyuGoLauncher.cs` 编译的 WinExe 启动器）先清除 `ELECTRON_RUN_AS_NODE`，再启动同目录的 `DafeiyuGo-core.exe`；启动失败会弹 Windows 消息框，不再静默无反应。编译脚本 `scripts/build-launcher.ps1`（文件名用字符码拼出，保持脚本纯 ASCII，避免 Windows PowerShell 5.1 无 BOM 时中文乱码）。
    - `DafeiyuGo-core.exe` 是 electron-builder 产出的原 Electron 主程序（仅重命名）。启动器用 `Directory.GetFiles(dir, "*-core.exe")` 查找它。
    - `启动大肥鱼GO.cmd` 保留为备用入口；它会跳过 `*-core.exe`，只启动启动器。**不要**再用 `for %%F in ("*.exe")` 无差别启动，否则会同时拉起启动器和核心两个实例。
    - 已实测：在 `ELECTRON_RUN_AS_NODE=1` 预设环境下，双击/启动 `大肥鱼GO.exe` 与 `启动大肥鱼GO.cmd` 均能弹出标题为“大肥鱼GO”的可见窗口。
  - **含中文文件名的 zip 用 .NET `System.IO.Compression.ZipFile.CreateFromDirectory(src, zip, Optimal, true, Encoding.UTF8)` 生成**（本仓库最终 zip 即如此）。Windows 的 `tar.exe -tf` 在控制台按系统代码页显示中文名时可能看起来是乱码，不能据此判断 zip 内容坏掉；最终必须用 .NET `ZipFile.OpenRead / ExtractToDirectory` 或解压后的 Node `fs.readdirSync` 核对真实文件名，已确认最终 zip 内 `大肥鱼GO.exe`、`启动大肥鱼GO.cmd` 名称正确。
  - 打包后成品必须用 `大肥鱼GO.exe --smoke-test` 真实跑一遍（设置 `DAFEIYU_SHOT_DIR`、使用临时 userData），并查看新截图；只有开发版通过不算交付。
  - 安装包必须真实安装、启动、卸载验证；v0.2 已在本机临时目录完成 NSIS 静默安装 → 安装后的 `大肥鱼GO.exe --smoke-test` 73 项通过 → 静默卸载（快捷方式与卸载注册表项均清除、只剩空目录并已清理）；因此 v0.2 安装包可作为正式交付（未签名，SmartScreen 提示属预期）。
- `package.json` 关键项：`files` 已包含 `src/**/*`、全部 `assets/**`（除 `art_raw`）、`test/electron-smoke.js`；`extraResources` 把 `vendor/katago/runtime` 复制为 `resources/katago`；`win.signAndEditExecutable:false`（绕过 winCodeSign 解压符号链接失败，但会导致生成的安装器启动崩溃风险，见上）；`artifactName: 'DaFeiYuGO-${version}-setup.${ext}'`。
- 实际交付物（独立审查修复后的最终版）：`deliverables\DaFeiYuGO-0.2.0-win-x64-fixed\`（免安装目录，含启动器 `大肥鱼GO.exe`（sha256 BAABEB63C4D572FF3E553FA031007B856BF06A9984B2E10898B9023927B8DEB9）、核心 `DafeiyuGo-core.exe`（sha256 1D65E83201C8200EAB5A2FC1DE6E920B40FCCC8142B0EA2880015656627C3E03）、`启动大肥鱼GO.cmd`）、`deliverables\DaFeiYuGO-0.2.0-win-x64-fixed-portable.zip`（sha256 26997B32347903F3633C558650AFC965849081D7DD2F148CEF0F4FCCF2C630CA）、`deliverables\DaFeiYuGO-0.2.0-setup.exe`（sha256 9339C3D5AE5397627E75050E3B11E4C387D5CAA7B99AF494085E27ED80A24244）、`deliverables\DaFeiYuGO-0.2.0-交付说明.txt`。首次交付的 `deliverables\DaFeiYuGO-0.2.0-win-x64\` 与同名 zip 是审查前构建；编辑交付时该目录里的核心/asar 正被用户运行中的窗口占用，无法覆盖，因此修复版用 `-fixed` 后缀另放（旧目录程序关闭后可删除/替换）。`dist-v02`/`dist-v02b` 与 `dist-nsis`/`dist-nsis2` 为不同轮构建输出。安装包安装后的仍是原始 Electron exe（未加启动器），从桌面/开始菜单快捷方式启动不会继承 `ELECTRON_RUN_AS_NODE`，资源管理器属性里的图标/版本信息可能仍是 Electron 默认值。
- v0.3 交付物：`deliverables\DaFeiYuGO-0.3.0-win-x64\`（启动器 `大肥鱼GO.exe` sha256 `4F98EA7889446708EFD4ED5F07B090FC7A27E9B2396345234C907D83DEAA5A77`；核心 `DafeiyuGo-core.exe` sha256 `08EE0FD1194A77E7F9E8622020657EB9D3EB27E4A2CDAE4F1E97F3AC3C43E355`）、`deliverables\DaFeiYuGO-0.3.0-win-x64-portable.zip`（230,323,968 字节，sha256 `02C7F14E21F2D4824973505A9EFC1CC16F96B65E4C03E262A241E092D89704C6`）、`deliverables\DaFeiYuGO-0.3.0-setup.exe`（190,164,694 字节，sha256 `D542C695D48C38B59A702236641A80F1729C0DC0B87E627B37843BA53BF60F39`）、`deliverables\DaFeiYuGO-0.3.0-交付说明.txt`。构建来源 `dist-v030`/`dist-nsis-v030`；验证记录 `test-results\v03-{pack,installed,wrapper,dev-final}*`。
- 旧版 v0.1 成品保留在 `deliverables\DaFeiYuGo-1.0.0-win-x64\` 与对应 zip，不要覆盖。

---

## 9. 接手清单 / 常见坑

1. **先跑测试再改**：`node --test test/unit`、`node test/katago-smoke.js`、`node test/deepseek-mock.js`、`node scripts/run-electron.js --smoke-test`。e2e 会真实启动 KataGo、截 11 张图，约 20–30 秒。
2. **开发启动**用 `npm start`（`scripts/run-electron.js` 会删 `ELECTRON_RUN_AS_NODE`）；直接调用 electron.exe 时记得清这个环境变量，否则 `require('electron')` 不是 API。
3. **新增设置字段**：`storage.js` 的 `DEFAULT_SETTINGS` + 白名单校验 + `app.js` 的 `applySettingsToState()` + `index.html` 控件 + `docs/CONTRACT.md` + 单测同步改；保存时只发合法字段。
4. **新增/改主题**：改 `assets/themes/index.json` 与 `storage.js` 的 `THEMES` 集合、主题卡片会自动出现；若改主题 id 还需迁就旧 settings（非法 id 会回退 classic 首项）。
5. **改提示词/台词素材**：全部在 `dialogue.js`（`GO_KNOWLEDGE`、`buildReactionUserPrompt`、`buildChatUserPrompt`、`_localReaction`、`_localChat`）；mock 测试会核对 v0.2 全量棋谱/提子/知识是否进入请求，改格式时同步看 `test/deepseek-mock.js` 与 `test/unit/backend-dialogue.test.js`。
6. **改棋盘渲染**：注意 `#board-grid` 是 SVG（用属性隐藏）、`.theme-thumb` 是 button 内 flex 子项（需宽 100%）、`GoGame` 坐标 y=0 在顶部而行号是 `size-y`、列跳过 I。
7. **改存档/迁移**：v1 旧存档没有 `colorMode/opening/initialStones`；`GoGame.fromJSON` 与 `continueGame` 有默认值。旧用户数据迁移必须在 app ready 前完成，并连同 `Local State` 一起复制（否则 DPAPI 解密失败）。
8. **API Key 安全**：不要把 Key 放进 React/Vue state、URL、日志、本地存储、测试夹具；`test-results/real-v02-deepseek.js` 只是临时脚本且不打印 Key，正式提交前可删除 `test-results/` 下的测试残留（它不参与打包）。
9. **默认模型**：`deepseek-flash` 是 2026-12 实测可用的官方模型；若未来官方变更，设置里「获取模型列表」可自动发现并点选新模型；如改默认同步 `storage.js` / `deepseek.js` / `main.js` / `app.js` / `index.html` / 测试。
10. **文档同步**：每次改动更新 `docs/CHANGELOG.md`；接口/字段改动更新 `docs/CONTRACT.md`；本文件的模块/坑位说明也应更新，避免下一个 Agent 重新踩坑。

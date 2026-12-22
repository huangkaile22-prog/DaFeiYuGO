# 修改历史（CHANGELOG）

> 产品：大肥鱼GO（v0.1 时名为「大肥鱼围棋」）  
> 记录日期：2026-12-17

---

## v0.8.2 · 2026-12-22（诊断试用版；GitHub Pre-release）

- **定位调整**：v0.8.0 卡死原因仍未确认；**撤回 v0.8.1 的“AMD 集显/硬件合成根因”结论与“Windows 默认软件渲染”方案**（依据仅为 CPU 型号串与不匹配的公开 issue，用户无需知道显卡型号）。现有日志只能确定卡死发生在 `03:24:09.601–03:24:22.696Z` 之间，无法区分“主线程/整窗阻塞”与“渲染层卡死且用户在 13 秒内结束进程”；4 小时空档不能证明休眠；200 手不是代码阈值。
- **本次目标**：不再猜测根因，把下一次现场完整记下来；同时保留低风险兼容项与渲染层自恢复。
- **新增独立看门狗（`src/main/watchdog.js`）**：主线程每 1 秒向 Worker 发 beat（含阶段）；Worker 独立每 0.5 秒检查，主线程 ≥2.5 秒无 beat 即写 `logs/watchdog.log` 的 `main.stall.begin/alive/end`（含 `phase`、`durationMs`），不经过主线程与普通日志器；正常退出写 `watchdog.stopped`；休眠/锁屏/唤醒记 `power.*` 且不误报；启动时归档上次 `watchdog.log` 为 `watchdog-prev.log` 并把摘要写入 `main.log` 的 `watchdog/previous`；导出日志时追加两个看门狗文件。
- **主进程日志**：`records/save.begin`（同步整库 IO 之前）→ `save.done`（`elapsedMs`、大小）；`records/list.*`；主线程阶段标记（`records.save/list/get/delete`、`game.save/clear`、`settings.save`、`metrics`、`logs.export`）；`app.metrics` 增 `mainLoopLagMs`、`rendererSilentMs`、`graphics`；启动后异步记录 `system/gpu`（`getGPUInfo('basic')` + `getGPUFeatureStatus()`，仅收集）；补 `webContents.unresponsive`。
- **渲染层日志**：心跳 15s→5s，新增 `proposalBusy`、`reactionInFlight`、`analysisBusy/Type`、`preEvalKey`、`lastUiAction`、`hidden/visibilityState/hasFocus`、`engineReady`、`idleArmed`、`aiDelayPending`、`menu/settings` 等现场；新增 `ui.action` 起点日志（落子、数子、判断、认输、菜单/保存退出、聊天等）；新增 `engine.request` / `engine.request.failed`、`ai.reaction.start`、`ai.chat.start/failed`；新增 focus/blur/pagehide/beforeunload/freeze/resume 日志。
- **图形策略修正**：Windows 默认**保留硬件加速**（不调用 `disableHardwareAcceleration`），只关闭 `CalculateNativeWinOcclusion` + 遮挡后台化（与显卡无关的 Windows 通用兼容项）；仅显式 `--disable-gpu` 或 `DAFEIYU_DISABLE_GPU=1` 才软件合成；`--enable-gpu` 不再必要；非 Windows 不变。
- **保留**：渲染层每 5 秒 ping，主进程 5 秒检查、可见窗口静默 ≥30 秒→`renderer.silent`→4 秒后强制重载并从自动存档续局（只对渲染层卡住且主进程健康有效，文档已明示局限）；`powerMonitor` 休眠/锁屏日志与重绘；`visibility` 重绘；聊天 state/DOM 上限 60。
- **文档**：新增 `docs/V0.8.2-DIAGNOSTICS.md`（日志字段、看门狗判读表、给用户的抓日志步骤）；`docs/V0.8.1-HOTFIX.md` 标注撤回与取代。
- **验证/交付**：见 `deliverables/DaFeiYuGO-0.8.2-修复与验证记录.md` 与 `DaFeiYuGO-0.8.2-SHA256.txt`。
- **发布**：以 **Pre-release** 发布（tag `v0.8.2`）；公开最新正式版仍为 v0.8.0，不会经应用内更新推送给全部用户。发布提交、Release id 与资产 digest 见文末 v0.8.2 发布记录。
- **GitHub Release（2026-12-22 04:15:19Z）**：[大肥鱼GO v0.8.2（诊断试用版）](https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.8.2)，Release id `492239820`，**prerelease=true**、draft=false；`releases/latest` 仍为 `v0.8.0`（id `489112715`）。发布提交 `b3301eb7035d34b8241ea1e5ee1d606ebccad69c`；annotated tag `v0.8.2`（tag object `522b65ecd06ed14dc8a31594942fd07ada00d24b`）→ `b3301eb`；`main`、`v0.8.2-dev`、`v0.8.0-dev` 已推送。
  - 资产：`DaFeiYuGO-0.8.2-setup.exe` 231,314,234 B `sha256:10923e61…7d79`（asset 919476191）；`DaFeiYuGO-0.8.2-win-x64.zip` 231,355,258 B `sha256:92717f14…389e2`（919476217）；`update.json` 557 B `sha256:e9ed40b3…2f5fb`（919476192）；另有 `DaFeiYuGO-0.8.2-SHA256.txt`、`DaFeiYuGO-0.8.2-TRIAL-GUIDE.md`（诊断试用说明）、`DaFeiYuGO-0.8.2-VERIFICATION.md`（修复与验证记录）。GitHub 资产 digest 与本地 setup/zip/update/SHA/说明文件实测一致。
  - 说明：v0.8.2 标为 `Pre-release` 是有意的——它是诊断试用版而非已确认根因修复的正式版，避免自动推送给全部 v0.8.0 用户；需要试用的用户由 Release 页面手动下载。发布后的 docs commit 只更新记录，不影响 tag。

## v0.8.1 · 2026-12-21（收官阶段无响应修复；本地构建，未推送/未发布）

> **已撤回/被 v0.8.2 取代**：本节的“AMD 集显根因”与“Windows 默认软件合成”证据不足，已撤回；v0.8.1 未交付给用户。请以 v0.8.2 与 `docs/V0.8.2-DIAGNOSTICS.md` 为准。

- **问题**：v0.8.0 用户反馈 19 路收官阶段多次卡死、Windows 弹「应用程序没有响应」须重启。运行日志（662 条）显示 200 手全部正常、全程 0 warn/error，心跳与进程指标每 15 秒准时到 `03:24:09.601Z`，随后主进程日志与所有指标同时停止；无 `window.unresponsive` / `child-process-gone` / `renderer.gone` / `before-quit`。用户机为 Windows 11 `10.0.26300` + AMD Ryzen AI 9 HX 370 w/ Radeon 890M，Electron 32.3.3/Chromium 128，全屏运行。
- **定位**：开发机复现矩阵（续局 200 手、申请数子同意/拒绝、形势/局势判断、停一手、认输、聊天、菜单保存退出、198→200 落子、25 手自动续下等）全部正常，排除棋局/引擎/对话状态机逻辑；问题定位为 Electron/Chromium 在 Windows 11 + AMD 集显全屏场景下的原生窗口遮挡跟踪（`CalculateNativeWinOcclusion`）或硬件合成/驱动冻结。详见 `docs/V0.8.1-HOTFIX.md`。
- **修复**：
  - 新增 `src/main/graphics.js`：Windows 默认 `app.disableHardwareAcceleration()` 软件合成，并加 `--disable-features=CalculateNativeWinOcclusion`、`--disable-backgrounding-occluded-windows`；`--enable-gpu` / `DAFEIYU_ENABLE_GPU=1` 可选恢复硬件加速，`--disable-gpu` 始终优先；非 Windows 保持原样；`system.summary` / `app.metrics` / `window.loaded` 记录 `graphics`。
  - 渲染层每 5 秒 `rendererPing`；主进程看门狗在可见窗口静默 ≥30 秒时记录 `renderer.silent`，4 秒后 `forcefullyCrashRenderer()` + `loadFile(?resume=1)` 自动恢复并续局（每窗口一次）；`window.unresponsive` 复用同一恢复流程；新增 `renderer.silent`、`window.recovery.*` 等诊断日志与 `rendererSilentMs` 指标。
  - `powerMonitor` 记录 suspend/resume/lock-screen/unlock-screen，resume/unlock 后 `webContents.invalidate()`；渲染层记录 `visibility.change` 并在回到前台时重绘对局。
  - 聊天 DOM 与 `state.chatLog` 共用 `CHAT_LOG_MAX=60`，修复长局只裁 state 不裁 DOM 的累积（修复后 200 手自动续下实测 60 条气泡、DOM 2109 节点）。
  - 版本升至 **0.8.1**：`package.json` / `package-lock.json`、SGF `AP[大肥鱼GO:0.8.1]`、`index.html` 四处版本、`app.js` 备用版本、`puzzles.js` 头注释、启动器程序集 `0.8.1.0`、NSIS 默认 `APP_VERSION`、单测/e2e 版本断言。
- **验证**：单测 **203/203**；源码开发版 e2e **338/338**、最终打包核心 e2e **338/338**（各 63 图，无控制台错误）；注入渲染层无限循环后约 35 秒检测、约 40 秒内自动重载并恢复 `history:200`；25 手续下与聊天 DOM 封顶通过。
- **交付（本地，全部 Medium）**：`deliverables\DaFeiYuGO-0.8.1-setup.exe` 231,306,937 B `751E85FD…F0FFA74F`；`DaFeiYuGO-0.8.1-win-x64.zip` 231,349,569 B `1E16C6E1…803219FA`；`update.json` 464 B `EEE6C7BE…D29D5`；便携目录 91 文件 / 444,078,616 B（启动器 `F56940CF…1D2E`、核心 `F2238459…F854B`、asar `FF3E2111…AED62`）。便携目录（注入环境变量）、zip 解压、`/S` 安装（92 文件 / 444,244,582 B，`DisplayVersion=0.8.1`）与桌面快捷方式启动均实测通过。
- **状态**：本地工作区改动，**未 commit / tag / push / 发布 GitHub Release**；公开最新仍为 v0.8.0。后续发布时将 `README.md` 下载链接与 `update.json` 一并更新。

## v0.8.0 发布记录 — 2026-12-19（发布提交 `86d5340`）

- **Git**：发布提交 `86d53404d780ffd9207f708daf656a3225b6009f`（`v0.8.0：智能复盘、KataGo 形势判断与打包安装修复`）；annotated tag `v0.8.0`（tag object `a0f26dcbd1e9f4cdc1173ef2a0825ec1a2eb78af`）→ `86d5340`；已 push `main`、`v0.8.0-dev`、`v0.7.2-dev`、`v0.7.1-dev` 与 tag `v0.8.0`。
- **GitHub Release**：[https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.8.0](https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.8.0)（id `489112715`，name `大肥鱼GO v0.8.0`，tag `v0.8.0`，target `main`，draft=false，prerelease=false，published `2026-12-19T13:30:56Z`）。三资产上传完成，GitHub `digest` 与本地 SHA-256 一致：
  · `DaFeiYuGO-0.8.0-setup.exe` — 231,302,261 B；`sha256:74b194cb405e197b450c5fb4504276b0e0187b979440a1894a6e6dabeb5ae8f3`（asset id 906111631）
  · `DaFeiYuGO-0.8.0-win-x64.zip` — 231,345,190 B；`sha256:4ac65c6c85f5c74a5c0f2ebbc46e97d5e66c3a8fc1f725ef250f82420415b26f`（asset id 906125968）
  · `update.json` — 442 B；`sha256:44c1b03131d499f3669d32b22e72133374138e8e3b5f2bacd4ec2bb3a00f98e3`（asset id 906107532；内嵌 setup size / sha256 与安装包资产一致；实际下载校验一致）
- **交付/验证**：免安装目录 91 文件 / 444,065,180 B（启动器 131,072 B、核心 186,416,128 B、asar 136,532,715 B）；`/S` 安装 92 文件 / 444,231,146 B；免安装（目录与 zip 解压）、安装后启动与桌面快捷方式均实测通过。修复方式见 `docs/PACKAGING-v0.8.0-FIX.md`。
- **说明**：tag `v0.8.0` 指向发布提交 `86d5340`；发布后的 docs commit 使 `main` 与 dev 分支前进到该 docs commit（tag 不变，与 v0.7.2 的发布方式一致）。`releases/latest` 已指向 `v0.8.0`。

## v0.8.0 · 2026-12-19 发布

初稿打包移除 CMD 和独立启动器；打包修复后恢复 v0.7.2 的启动器 + 核心布局（见下方补记）。卸载按程序文件清单清理，取消无界注册表扫描。

新增结算智能复盘、三档全局分析、缓存、七级评级、双曲线、编号变化、多分支试摆、讲棋和复盘报告。保留可拖动的 KataGo 宣纸判断窗，分开展示含贴目领先与未贴目盘面。修正野狐中国规则贴目、SGF 胜负与密钥加密失败处理。新增实战棋谱回归和分辨率检查。初稿未执行安装或发布；打包修复后已实测安装与启动，并随本版发布。

**打包修复补记（2026-12-19 21:15）**：恢复 v0.7.2 的 `大肥鱼GO.exe` 启动器（清除 `ELECTRON_RUN_AS_NODE`）+ `DafeiyuGo-core.exe` 核心布局；修正 NSIS 解压后误删核心；交付 portable / setup / zip / update 均设 Medium 完整性。免安装目录（含注入 env、zip 解压）与 `/S` 安装后启动实测通过：setup 新哈希 `74B194CB…AE8F3`（231,302,261 B）、zip `4AC65C6C…5B26F`（231,345,190 B）、update `44C1B031…F98E3`（442 B）；旧 setup `C3F59C0A…65BBF` / 旧 zip `AB8DC579…9DC72` 作废。详情与复现步骤见 `docs/PACKAGING-v0.8.0-FIX.md`。

## v0.8.0 开发中 · 重做形势判断

- 对局和复盘改用本地 KataGo 直接给出的贴目后目差和归属图。小窗保留拖动和关闭操作，显示实际贴目、行棋方及搜索次数。
- 支持落子、停一手、AI 应手和悔棋后重新判断。引擎失败时提示错误并清空标记，避免旧结果覆盖当前局面。
- 补充真实引擎、归属方向、空盘、让子、异常回包和小窗自动刷新测试。

## v0.7.2 发布记录 — 2026-12-19 13:28（用户“推送吧”批准后发布）

- **批准**：用户人工审查 v0.7.2 后回复“推送吧”，按规则解除 Git 闸门。
- **Git**：发布提交 `35a6a68`（`v0.7.2：…LizzieYzy 同款形势判断效果（恢复旧界面）`），annotated tag `v0.7.2` → `35a6a68`；已 push `main`、`v0.7.1-dev`、`v0.7.2-dev` 与 tag `v0.7.2`（此前 HEAD `156e889`）。
- **GitHub Release**：[https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.7.2](https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.7.2)（id `488802601`，name `大肥鱼GO v0.7.2`，draft=false，published 2026-12-19T05:20:58Z）。三资产上传完成，GitHub `digest` 与本地一致：
  · `DaFeiYuGO-0.7.2-setup.exe` — 184,367,445 B；`sha256:8da7bbf77f1e1a8f6e3e27557c0f84d1f3f990fc15f3065bfbcea611947fc303`
  · `DaFeiYuGO-0.7.2-win-x64.zip` — 231,338,062 B；`sha256:14181967e7078f60dd225b12761ba67364d3ebd32cb3ac34245d353ebae9a791`
  · `update.json` — 416 B；`sha256:59f3bf04cc776182a6ad03cc923d349e5aa8fc68cdd79a79008321caaf59138b`（内嵌 setup sha256 与安装包资产一致；下载校验一致）
- **说明**：tag `v0.7.2` 指向发布提交 `35a6a68`（该提交内文档仍是“发布前状态”）；发布后的文档/Release 记录由后续 docs commit 补充（`main`/`v0.7.2-dev`/`v0.7.1-dev` 前进到该 docs commit，tag 不变，与 v0.7.1 的发布方式一致）。

## v0.7.2 审核修订 6 — 2026-12-19 中午（用户纠正：“没让你改界面啊，只是让你改形势判断的效果，恢复之前的界面”）

> 修订 5 把「形势判断」小窗整个换成了 LizzieYzy Next 的橄榄绿大窗（黑白圆点、表格、关闭判断/自动判断/数子模式/设置按钮），超出用户要求。用户明确只让改**形势判断的效果**、恢复**之前的界面**。本轮 **撤销 rev5 的窗口/按钮/交互界面改动，恢复 rev4 的宣纸色可拖动小窗与原行为**；只保留 LizzieYzy Next 经典形势判断的**效果**（阈值 0.4 / 四邻过滤 / 死子归对方 / 数目模式盘面领先与领地·死子·差值，棋盘实心方块归属图）。（发布前状态；已获用户“推送吧”批准并发布，见顶部“v0.7.2 发布记录”。）

### 恢复的界面/行为（回到 rev4）
- 对局 `#analysis-panel`、复盘 `#review-analysis-panel` 恢复旧版样式：宣纸底、朱砂左边、深色标题栏「形势判断」+ ×、拖拽、正文 `<p>` 两行 + 小字说明；删除 `.analysis-panel.estimate-mode` 橄榄绿主题、`.estimate-table` 三行表格、`.estimate-btn` 按钮组、`.estimate-lead-row/.estimate-stone`、`.estimate-settings-note`；`index.html`/复盘 markup 恢复为旧 `<p id="analysis-body|territory|note">`。
- 删除所有 rev5 新增控件与状态：`关闭判断`、`停止判断/自动判断`、`数子模式/数目模式`、⚙ 设置说明、`estimateAuto`、`estimateArea`、`localStorage['dafeiyu-estimate-area']`、面板按钮事件委托、`panelHtml`。恢复旧关闭方式：再次点「形势判断」/「局势判断」、×、ESC。
- 恢复旧自动刷新行为：对局/复盘小窗开着时落子/摆子/AI 应手后自动重算（落子瞬间显示「盘面已变化，正在重新判断…」）；不再有“自动判断/停止判断”单次模式。复盘切手/导航仍按旧版先关闭小窗（撤销 rev5 在 auto 下自动重开的改动）。
- 默认只显示**数目模式**（领地/死子/差值）；数子模式公式保留在 `go-estimate.js` 纯函数与单测（作为原版规则校验），**界面不再提供切换**。

### 保留的“效果”（rev5 的算法/方块）
- 规则不变：`go-estimate.js` 阈值 0.4、四邻过滤（盘内存在邻点全同向）、死子归对方；数目模式 `allBlackCounts=黑领地+黑提白+白死子`、`allWhiteCounts=白领地+白提黑+黑死子`、`lead=|差|`，**不含贴目**；19 路仅黑一子轮白 → **黑 盘面领先:0目**、领地/死子/差值全 0、0 方块；满盘 9 路测试局面 → 黑 盘面领先:1–3目、领地 6/5 或 6/3、实心方块 9–10。
- 棋盘归属图不变：`.board-ownership .ownership-square--b/w`（对局）/`.review-estimate-square--b/w`（复盘）——不透明实心方块、半格、无圆角；对局 `z-index:4` 盖棋子；复盘 `z-index:3` 盖棋子、低于圆形候选 `z-index:5`。
- **旧小窗的两行正文＝新效果数值**：
  · 第一行（`#analysis-body` / `#review-analysis-body`）：`黑 盘面领先:0目`（`DafeiyuEstimate.leadText`）；
  · 第二行（`#analysis-territory` / `#review-analysis-territory`）：`领地：黑 0 / 白 0 · 死子：黑 0 / 白 0 · 差值：黑 0 / 白 0`（`rowsText`；`rowsHtml` 给每段包 `.estimate-detail-part` 的 `nowrap`，避免把“差值”拆行，`textContent` 仍与 `rowsText` 完全一致）；
  · 小字（`#analysis-note` / `#review-analysis-note`）：`LizzieYzy Next 同款形势判断（阈值 0.4 · 四邻过滤 · 死子归对方）· N 路 · 当前轮到黑/白棋 · 盘面领先不含贴目；实心方块=归属地/对方死子（实时估算，仅供参考）`。
- `局势判断` 不变（旧小窗只显示双方胜率）；不显示贴目/scoreLead/盘面分差；不恢复小圆点、`territoryStats`、`go-territory.js`。

### 与 LizzieYzy Next 的差别（沿用 rev5 的如实说明）
- 归属用现有主 KataGo ownership（260 visits），未另起独立 `kata-raw-nn 0`/Zen7 形势引擎；没有原版“选择形势判断引擎/阈值”的设置（界面已恢复为旧版，更不会新增设置窗）；数值可能与原生 raw-net 略有差异，算法/两模式公式/实心方块/盘面领先一致。

### 验证（详见交付说明与 `test-results/v072-rev6-*`）
- 单测 **186/186**（rev5 的 `backend-v072-rev5.test.js` 更新为 `leadText/rowsText/rowsHtml` 与旧两行文本断言；rev2/v072 契约改为“旧界面＋新效果”；无 `panelHtml`）。
- 资产 **184** 项。
- e2e **325/325、59 图**（`v072-rev6-dev2`、`v072-rev6-pack-run1`、`v072-rev6-installed-run1`、`v072-rev6-launcher-run1` 全部通过）：新增/更新断言——旧 `analysis-panel`/`study-analysis-panel` 类、宣纸色非橄榄绿、仅 ×、0 额外按钮、0 表格、无 `#estimate-lead`/`estimate-mode`；正文=盘面领先、第二行=领地/死子/差值、实心方块数量/不透明/无圆角/层级；满盘 9 路旧小窗+方块；空盘/单黑子旧小窗全 0；局势判断/关闭/拖动/ESC/AI 思考自动刷新回归。
- **rev6 重新打包/覆盖安装（最终值）**：便携目录 93 文件 / 444,046,181 B；核心 `050A16A9…B3C1`（186,416,128 B）、asar `603191C8…0457`（136,511,655 B）、启动器 `858B5773…9E7C`；setup **184,367,445 B** `8DA7BBF7…C303`、zip **231,338,062 B** `14181967…A791`、update **416 B** `59F3BF04…138B`（内嵌 setup hash 一致，notes 97 字）；静默覆盖安装成功，安装后 94 文件 / 444,213,314 B，核心/asar/启动器与便携目录一致，卸载登记 `大肥鱼GO | 0.7.2`；用户数据 6 文件安装前后一致；审查截图 11 张/审查说明/交付说明更新为第六次交审。**仍未 commit/push/tag/Release。**

## v0.7.2 审核修订 5 — 2026-12-19 上午（按用户要求：形势判断与 LizzieYzy Next 一模一样；恢复方块归属图 + 形势判断窗）

> 用户反馈：“我要和 LizzieYzy Next 一模一样的形势判断”（此前：“形势判断怎么还换形状了，不要换形状，恢复之前的样式”“棋盘上就一个黑棋，为什么会白棋领先0.9目，修复”）。本轮按 **LizzieYzy Next `next-2026-06-13.3`** 的经典「形势判断」（`KataEstimate` / `EstimateResults` / `BoardRenderer.drawEstimateImage`）重新实现算法、归属图样式与小窗；撤销修订 2–4 的小圆点 + scoreLead/贴目口径。**仍未 commit/push/tag/Release，等人工审查批准。**

### 参考与结论
- 参考源码：`test-results/lizzieyzy-ref-0613/KataEstimate.java`、`EstimateResults.java`、`SetEstimateParam.java`、`BoardRenderer_0613.java`（从 `wimi321/lizzieyzy-next` 的 `next-2026-06-13.3` 只读研究提取，GPL 参考，**未复制代码/素材**）；参考截图 `test-results/lizzieyzy-next-territory.webp`（Kenming 博客）。
- 用户所指是 **经典「形势判断」**：独立小窗 + 棋盘实心方块归属图（**不是** 新版「Kata形势」ownership 半透明热力图）。本轮实现经典版；如用户实际要热力图，按研究记录可另切 `Kata形势` 样式。
- **单黑子为什么以前白领先 0.9**：那是主分析引擎 `scoreLead`（含贴目）的胜率/目差信息；LizzieYzy 经典形势判断是 **不含贴目的盘面领地估算**。新算法下 19 路仅黑 Q16、轮白、260 visits：阈值 0.4 + 四邻过滤无确定领地/死子 → **黑 盘面领先:0目**（0 方块）；数子模式 → **黑 盘面领先:0.5子(0目)**（活子 1/0、合计 1/0）。不再出现“一个黑子白领先 0.9 目”。底部胜率/目差仍是主引擎信息，属「局势判断」体系，二者独立。

### 算法（`src/renderer/go-estimate.js`，新文件，纯函数可单测）
1. ownership 行棋方视角 → 黑正白负；阈值 **0.4**（`|v|<0.4` 未定→0）。
2. 空点：上下左右四邻（仅盘内存在；角 2、边 3）全部严格同向才算该方领地，否则 0。
3. 死子：黑子处归属<0 → 黑死子，归白（计白领地并盖白方块）；白子处归属>0 → 白死子，归黑（盖黑方块）；己方活子不盖。
4. 数目模式（默认）：`allBlackCounts = 黑领地 + 黑提白子 + 白死子`；`allWhiteCounts = 白领地 + 白提黑子 + 黑死子`；`lead = |allBlackCounts - allWhiteCounts|`，显示 `黑/白 盘面领先:N目`（**不含贴目**）；行：`领地 / 死子 / 差值`（死子=己方死子+己方被提；差值=领地−死子）。
5. 数子模式：`allBlackAreas = 黑活子 + 黑领地`；`allWhiteAreas = 白活子 + 白领地`；`lead = |差|/2` 子；`isBlackToPlay` 时括号目数 = 差，否则按原公式 `blackLeads = B>=W && B-(W+1)>=0` 并算括号目数；行：`领地 / 活子 / 合计`；显示 `X子(Y目)`（例：单黑子轮白 → `黑 盘面领先:0.5子(0目)`）。
6. 空盘/无归属 → 全 0（`黑 盘面领先:0目`、领地/死子/差值 0/0、0 方块），不改用旧“空棋盘·暂无归属”短路。

### UI / 交互
- **棋盘**：`#board-ownership` 画 `.ownership-square--b/w`：不透明实心方块（宽高=半格 `calc(var(--cell)*0.5)`，无圆角/无透明度），`z-index:4` 盖在棋子上层；只在 `render!=0`（领地空点/对方死子）出现。复盘 `.review-estimate-square--b/w` 在 `.review-point` 内（`z-index:3`，棋子上、圆形候选 `z-index:5` 下）。删除 `.ownership-dot*` / `.review-own-dot*`。
- **小窗**：橄榄绿 `.analysis-panel.estimate-mode`（宽 262px）；标题「形势判断」；黑/白圆点 + `#estimate-lead`；三行 `.estimate-table`；按钮「关闭判断」「停止判断/自动判断」「数子模式/数目模式」+ ⚙（切换 `#estimate-settings-note`：阈值 0.4 / 四邻 / 死子 / 两模式说明）。对局 `#analysis-*` 与复盘 `#review-analysis-*` 同构（`DafeiyuEstimate.panelHtml` 生成）。`#btn-analysis-close` / `#review-analysis-close`、`关闭判断`、再次点 `形势判断`、Esc 均可关；可拖动。
- **自动判断默认开启**（保留既有验收：“窗开着时落子自动刷新、AI 思考期间可用”）：显示「停止判断」；点击后切「自动判断」单次模式（盘面变化即收起；复盘切手/摆子也不再自动重算）；再点恢复并重算。复盘导航/摆子/撤销在 auto 下会自动重新请求；`keepOpen` 参数避免“同类型按钮再次点击=关闭”的切换。
- **数子模式**切换重算并持久化 `localStorage['dafeiyu-estimate-area']`（默认 false=数目模式）。**与 LizzieYzy Next 的差别**：数据用现有主 KataGo ownership（260 visits），不另起 `kata-raw-nn 0`/Zen7 形势引擎（无独立“形势判断引擎”设置对话框）；规则/样式/按钮相同，具体归属与原版 raw-net 可能略有差异。
- `局势判断` 保持原胜率文字（`黑棋胜率 x% · 白棋胜率 y%`），不带方块/表格/按钮；与形势判断互斥。空盘/单子结果见上。
- 顺带：`getState()` 增 `estimateSquares`、`estimate`（lead/rows/点数/死子/合计…）、`estimateAuto/estimateArea`；不再暴露 `ownershipDots` 与 `territoryStats`。
- 仍无 `go-territory.js`、`territoryStats`、旧小圆点/贴目/scoreLead 形势判断文本；保留圆形候选+胜率/计算次数、死活题书桌、气泡、音频、更新弹窗、滚轮/ESC 等全部既有功能。

### 验证（详见交付说明与 `test-results/v072-rev5-*`）
- 单测 **186/186**（新增 `test/unit/backend-v072-rev5.test.js` 5 条：阈值/四邻、行棋方符号、死子+数目模式、数子模式+原公式+空盘、面板结构）；资产 **184** 项不变。
- e2e **328/328、61 图**：`v072-rev5-dev*`、`v072-rev5-pack-run1`、`v072-rev5-installed-run1`、`v072-rev5-launcher-run1`（dev 通过后重打最终包）。
- **rev5 重新打包/覆盖安装（最终值）**：便携目录 93 文件 / 444,059,451 B；核心 `DF2FA3D2…F8E3`（186,416,128 B）、asar `16E6D85C…865E`（136,524,925 B）、启动器 `921BFF6C…54C0`；setup **184,309,646 B** `65824B6B…E669`、zip **231,339,730 B** `EB8DFB8C…D9D4`、update **437 B** `A9BB0D0C…38DD`（内嵌 setup hash 一致，notes 111 字）；静默覆盖安装成功，安装后 94 文件 / 444,226,584 B，核心/asar/启动器与便携目录一致，卸载登记 `大肥鱼GO | 0.7.2`；用户数据 6 文件安装前后一致；e2e `v072-rev5-dev5`、`pack-run1`、`installed-run1`、`launcher-run1` 全过（328/328、61 图）。**仍未 commit/push/tag/Release。**

## v0.7.2 审核修订 4 — 2026-12-19 11:15（写清贴目口径 + 盘面分差；不改 KataGo 判定；候选圆形保留）

> 用户反馈：截图 19 路仅一黑子 Q16、轮白、黑贴 7.5，形势判断显示「白棋领先约 0.9 目」——“为什么会白棋领先0.9目，修复，就按原来katago的判断就行了，0.7版本的”。本轮**没有翻转/篡改引擎判定**（探查证明 KataGo 原值就是白领先0.9；v0.7.1 同公式同结果），而是把含贴目/未计贴目口径写清：领先行标明含贴目，第二行显示盘面分差（未计贴目）= scoreLead + 贴目，并写明当前轮到谁。**仍未 commit/push。**

### 核实证据（不改引擎）
- 直接探针（19 路仅黑 Q16、轮白、komi 7.5、260 visits）：`currentPlayer=W, winrate=0.5397, scoreLead=+0.857`（行棋方白视角）→ 白领先约0.86目；候选点 54% 同为白胜率。komi=0 同盘面：`winrate=0.2241, scoreLead=-5.777` → 黑领先约5.8目。空盘轮黑 komi 7.5：`scoreLead=-0.68`。→ 一颗黑子盘面约值6目，小于7.5贴目，含贴目后白反超0.9目。
- v0.7.1 同公式 `cp==='B'?scoreLead:-scoreLead`、同 `reportAnalysisWinratesAs=SIDETOMOVE`；v0.7.1 原始截图 `test-results/v071-dev-run6/shots/27-review-position.png`：单黑子 Q16、黑47%/白53%、白领先约0.8目、候选46.9%（黑方行棋），并额外显示 localScore 摊派的「黑方约3.3目·白方约4.2目（含贴目7.5目）」；单黑子时该行会变 183.8/184.7，不恢复。

### 改动
- `app.js` position 分支：body 统一带 `（含贴目 K 目）`；计算 `boardLead = blackLead + Number(g.komi)`（黑视角）；`#analysis-territory` 重新显示 `盘面分差（未计贴目）：黑棋领先约 6.6 目` / 白领先 / 双方持平；note 含 `当前轮到黑/白棋`、`领先取引擎 scoreLead（含贴目 K 目）`、`盘面分差 = scoreLead + 贴目（估算）`；`state.analysis` 增 `boardLead`（与 blackLead 同四舍五入 0.1）。空盘短路仍为「空棋盘 · 暂无归属可判断」「黑方 0 目 · 白方 7.5 目（仅贴目）」且不画点。
- `study.js` 复盘 position 同样改：body 含贴目、`#review-analysis-territory` 显示盘面分差、note 含当前轮到与换算说明；空盘不变。
- 不改：小圆点/KataGo ownership 直接读取、候选圆形+胜率%、书内 UI、气泡、音频等；不恢复旧版“黑方约X目·白方约Y目”自算行（`黑方约/白方约` 断言不存在）。
- 测试：`backend-v072.test.js`/`backend-v072-rev2.test.js` 增加含贴目/盘面分差/boardLead/当前轮到断言；e2e game 断言领先含贴目+盘面分差+boardLead=blackLead+komi；one-stone 复盘显式断言 `白棋领先约0.9（含贴目7.5）`、`盘面分差（未计贴目）：黑棋领先约6.6`、两者之和=7.5；+3 项 → e2e **307/307**。单测 **181/181**；资产 **184**。

### 验证（修订 4）
- 单测 181/181（`v072-rev4-unit1.log`）；资产 184；e2e **307/307、58 图**（dev `v072-rev4-dev1`、pack `v072-rev4-pack-run1`、installed `v072-rev4-installed-run1`、launcher `v072-rev4-launcher-run1` 均 ALL 307 CHECKS PASSED）。
- 交付：93 文件 / 444,024,112 B；核心 `114CA802…856D`、asar `0F453176…C751`（136,489,586 B）、启动器 `3CAD9B31…F7BD`；setup 184,245,671 B `6925E8DE…A07A`、zip 231,332,131 B `A647C39B…D3F1`、update 553 B `811CD2AE…C4C1`（notes 164 字）。安装后 94 文件 / 444,191,245 B、核心 0.7.2.0、asar 一致；用户数据 6 文件安装前后一致；截图 10 张换 rev4；审查说明/交付说明改为第四次交审。**Git 仍 156e889；未提交/未推送/未发布。**

---

## v0.7.2 审核修订 3 — 2026-12-19 上午（恢复之前的小圆点 + 直接采用 KataGo 形势判断；复盘候选保持圆形）

> 用户晨间验收反馈：①“形势判断怎么还换形状了，不要换形状啊，恢复之前的样式，恢复 KataGo 直接给的形式判断”；②“复盘哪里的候选点要圆形的”。本轮据此撤销上轮 Lizzie 系归属地色块/死子/数子法，恢复首轮的小圆点与直接读取；不改动书内 UI、气泡、音频等已验证修订。**仍按规则未 commit / push，待用户验收批准。**

### 改动
- **删除自算模块**：删除 `src/renderer/go-territory.js` 并从 `index.html` 移除脚本；`app.js`/`study.js` 移除 `territoryStats`、`evaluateOwnershipTerritory`/`evaluateReviewTerritory`、`.ownership-tile/.ownership-dead/.review-territory/.review-dead-mark` 渲染与状态。
- **恢复之前的小圆点**：`app.js` 恢复 `normalizeOwnership` / `ownershipConfidenceValue` / `renderOwnership(ownership,g,stdev)`（`.ownership-dot--b/--w`，`--cell*0.34`、透明度/缩放随 |ownership|、`board-ownership` z-index 回 2）；`study.js` 恢复 `normalizeReviewOwnership` / `reviewOwnershipValue` 与 `.review-own-dot--b/--w`；`styles.css`/`study.css` 恢复原圆点样式规则、删除色块/死子规则。沿用之前的高置信+邻接去噪：`|v|≥0.28`、stdev≤0.24、`|v|≥1.35×stdev`、8 邻域支撑；空棋盘不画点、不请求（`boardHasStones`/`reviewBoardHasStones` 短路）。
- **直接采用 KataGo 形势判断**：`requestAnalysis`/`requestReviewAnalysis` 的 position 分支只取引擎直接输出：`scoreLead`（按 currentPlayer 转黑方视角）→ `黑棋领先约 X 目 / 白棋领先约 X 目 / 双方持平`；`ownership` → 小圆点。**不再用 `localScore` 或自算归属给“黑方 X 目 · 白方 Y 目”**（非空盘 `#analysis-territory`/`#review-analysis-territory` 隐藏、清空）；空盘仍显示「空棋盘 · 暂无归属可判断」「黑方 0 目 · 白方 7.5 目（仅贴目）」；note 写明「KataGo 直接形势判断 · 领先目数直接取引擎 scoreLead；ownership 已按行棋方校正黑白，只显示有把握的归属小圆点」。position `maxVisits` 仍 260（归属更稳），situation 120；不再请求/使用 `ownershipStdev` 之外的任何自算量。
- **复盘候选点恢复圆形**：`.review-candidate` 改为宽高相等（`clamp(26px,3.1vmin,40px)`、`aspect-ratio:1/1`、`border-radius:50%`），圆内仍显示该点胜率百分比（如 `47%`）；候选列表「落点 / 胜率 / 计算次数」、按胜率降序、总计算次数均保留；`data-rank/data-winrate/data-visits` 保留供测试。
- **测试/文档**：`backend-v072-rev2.test.js` 重写为 4 项（直接小圆点/圆形候选/音频/UI，删除归属图单测），单测 **181/181**；`backend-v072.test.js` 更新契约（无 go-territory、无 territoryStats、有 `.ownership-dot`/` KataGo 直接形势判断`、候选圆形 CSS）；e2e 恢复 `.ownership-dot`/`.review-own-dot` 断言与 one-stone 黑色归属点断言，新增候选圆形计算样式断言；README/CHANGELOG/CONTRACT/ARCH 与截图/交付物待重跑后更新。首轮小圆点样式截图恢复参考：`test-results/v072-dev-final/shots/09-analysis-position.png`。

### 验证（修订 3，2026-12-19 上午）
- 单测 **181/181**（`test-results/v072-rev3-unit1.log`）；资产自检 **184** 项（`v072-rev3-assets.log`）；真实 Electron e2e **304/304、58 图**：开发版 `v072-rev3-dev1/`、打包核心 `v072-rev3-pack-run1/`、安装后 `v072-rev3-installed-run1/`、安装版启动器 `v072-rev3-launcher-run1/` 全部 ALL 304 CHECKS PASSED。
- 重新打包/覆盖安装：`dist-v072r3` → 交付 93 文件 / 444,020,497 B；核心 `AC053B22…F92A`（186,416,128 B）、asar `CFDE6E21…1F0C`（136,485,971 B）、启动器 `2171DB1C…AAC7`（131,072 B）；setup 184,270,612 B `3BA42AF4…8F55`、zip 231,330,983 B `1DA387E1…E789`、update 599 B `8B6F8E64…D9C1`（notes 170 字）。安装后 94 文件 / 444,187,630 B；核心 0.7.2.0、asar 一致；用户数据 6 文件安装前后一致（保留今晨正常使用变化：records.json/settings.json；`v072-rev3-userdata-before/after-hashes.txt`）；旧版安装时未运行（0 进程）；卸载登记 `大肥鱼GO | 0.7.2`。审查截图 10 张已换为 rev3；审查说明/交付说明已重写为第三次交审；**Git 仍为 `156e889`，未提交/未推送/未发布**。

---

## v0.7.2 审核修订 — 2026-12-19（按用户首轮人工审查反馈；仍未 commit / push）

> 首轮 v0.7.2 审查版交付后，用户指出：点进死活题仍显示全部分类侧栏（应只显示所点那一册）、书架书封下重复一行书名、死活题 UI 需重做、形势判断仍有 bug（要求参考对战平台做法）、思考提示音要换、复盘要显示计算次数和每个候选点胜率而不是优先级、去掉对话框背景但保留输入框、落子声延迟/丢失且死活题没有落子与错误提示音。本轮全部按反馈修改并重新交付审查；**仍遵守“批准前不 commit、不 push”**。

### 改动
- **死活题 UI 重做（`puzzles.js` + `puzzles.css`）**：
  * 书架：书封上已有题名，删除书封下方重复的 `.puzzle-book-caption` 书名/说明行；题数、题本类型（可判题/含题面/仅题面）、已解数改为压在书封上的角标。
  * 书内：彻底移除 `.puzzle-cats` 全部分类侧栏、旧 `.puzzle-browser` 和旧三栏；改为「本册书桌」双栏（332px 本册栏 + 答题区）：左侧迷你书封、本册书名/简介/可判类型、已解进度条、本册搜索、短题名目录（去掉重复书名，如“第01题”）、已解勾、页码与「只列出当前这一册」提示；右侧答题区。换书只能回书架再点另一本；`openBook()` 后不会渲染其他册的题目或分类。
  * 顶部副标题显示当前题本；书内标题显示“本册第 N 题”，`#puzzle-title` 为短题名，完整题名放 `title` 属性。
- **形势判断重做（新增 `src/renderer/go-territory.js`，对局与复盘共用）**：
  * 参考 KataGo ownership 地盘图/Lizzie 系规则与点数法：先按 `currentPlayer` 归一黑正白负；阈值 **0.33**（`|v|<0.33` 未定、不画不计）；**同向邻接成片**（空点至少有一个上下左右邻点同向才算地，去孤立幽灵点；实测严格“四邻全同向”+0.4 在稀疏早盘会整盘无地，故改为邻接≥1 并配合 260 visits、阈值 0.33）；**成片连通块必须与己方棋子相邻（8 邻域）**，没有己方棋子的远端归属块不画不计（避免只有白子的角落涂出无根黑地）；**死子**（`|归属|≥0.6` 且 stdev≤0.28）盖对方色块并计入对方；**数子法**黑=活黑子+黑地+白死子、白=活白子+白地+黑死子+贴目、领先=黑-白、未定不计。
  * 显示从圆点改为内嵌**半透明归属地色块 + 死子盖色块**；对局 `#board-ownership .ownership-tile/.ownership-dead`（z-index 提到棋子之上、pointer-events:none），复盘 `.review-territory/.review-dead-mark`。空棋盘点位短路、不调用/不画。
  * 不再用 `localScore` 与 engine scoreLead 硬凑双方目数（修掉单子 183.8 目这类错数）；`state.analysis` 增加 `territory` 统计，`getState()` 增加 `territoryStats/ownershipTiles/ownershipDead`；263/260 visits 下 9 路早盘可见成片归属，19 路单子不出现远处幽灵点。
- **复盘候选点**：棋盘候选标记由序号改为**胜率百分比**（`data-rank` 仅保留兼容，不显示优先级）；候选列表表头改为「落点 / 胜率 / 计算次数」，每行显示 `%` 与 `N 次`，按胜率降序；候选面板与胜率条 meta 都显示「总计算 N 次」；不再出现序号/优先级列。
- **对话框去背景**：`.dialogue-panel` 去掉深色底/边框/阴影/模糊，聊天气泡直接浮在主题背景上（保留气泡自身样式与可读性描边）；只保留独立胶囊输入框（`.composer` 深色半透明胶囊 + 发送）。空状态、快捷回复、标题/来源 chip 加文字阴影。学棋复盘仍无任何对话框/输入框。
- **音频可靠性 + 死活题音效（新增 `src/renderer/audio.js`，app/study/puzzles 共用）**：
  * 旧实现每次 `new Audio(file)`（落子声读盘/解码延迟、密集落子丢声；复盘同类；死活题完全没有音效）。改为预加载 + 每文件多声部池（落子声每色 6 个，启动预载；`preloadManifest` 补全清单；连续落子取空闲声部重叠播放，池耗尽轮转，不静默吞播放）；`play()` 统一管理音量与历史，e2e 可查 `getDebugState/getHistory/clearHistory`。对局、复盘、死活题与 `playVoice` 全部走此引擎（`study` 旧 `new Audio` 主路径移除，保留无引擎时的兜底）。
  * 死活题：玩家落子与自动应手都播 `stone-black.wav/stone-white.wav`；错着/禁着/已占点播错误提示音（`effects.wrong`=Q版叹气、`effects.wrongMature`=成熟版叹气，按形态选择）；换对手应手也播落子声。
  * 思考提示音：Q/成熟两套 `thinking` 均改为轻柔单声 `cue-thinking-soft.mp3`（源 `25_按钮_玻璃悬停.mp3`，CC0）；`idle_nudge` 只播 `effects.thinkingCue`，不再叠 `notify` 深按音与 Hmm/Oh/Ah 人声；`voice-m-hmm.mp3` 不再引用并从目录移除（`voice-q-hmm` 仍用于 pout，`voice-q-oh` 仍用于 surprised，`voice-q-ah` 仍用于 pout）。manifest `effects` 增 `thinkingCue/wrong/wrongMature` 共 13 键。
- **测试**：新增 `test/unit/backend-v072-rev2.test.js`（6 项：归属图阈值/邻接成片/符号与死子/空盘与高方差保护、候选点、音频引擎与死活题音效、UI 静态契约）；更新 `backend-v072.test.js`、`electron-smoke.js` 的书架/书内/候选/归属/音频断言；`check-assets.py` 更新至 13 effects / 两套 thinking 提示音 / 新增提示音与错着音校验（184 项）。

### 验证（修订版，2026-12-19 凌晨）
- 单测 **183/183**（新增 `backend-v072-rev2.test.js` 6 项；含归属图阈值/邻接/无根块/符号死子/空盘、候选、音频、UI 契约）；资产自检 **184** 项。
- 真实 Electron e2e **303/303、58 张截图**：开发版 `test-results/v072-rev2-dev6/`；修订版打包核心 `v072-rev2-pack-run1/`；修订版安装后 `v072-rev2-installed-run1/`；安装版启动器 `v072-rev2-launcher-run1/`（均 ALL 303 CHECKS PASSED）。
- 重新打包：`dist-v072r2` → `deliverables/DaFeiYuGO-0.7.2-win-x64`（93 文件 / 444,031,242 B；核心 `89AC7B66…5C69`、asar `25453B25…5475`（136,496,716 B）、启动器 `B615573B…3D81`）；setup 184,272,557 B / `9BA5309F…263E`；zip 231,334,176 B / `5FBBBCC7…90B2`；update.json 651 B / `51CBC85D…FC14`（notes 170 字）。首轮交付同名文件已被修订版替换。
- 覆盖安装：先优雅关闭首轮审查版（用户审查期间已改 settings.json 为 `FE270F…`，保留），静默安装修订版 → 94 文件 / 444,198,375 B；核心 0.7.2.0 / asar 与修订交付一致；用户数据 6 文件修订版安装前后哈希逐一相同（`v072-rev2-userdata-before/after-hashes.txt`）；卸载登记 `大肥鱼GO | 0.7.2`。
- KataGo/DeepSeek 冒烟首轮 PASS（本轮引擎查询仅把 position 的 maxVisits 提到 260，归属已在 e2e 的真实 KataGo 中反复验证）；资产 184。人工审查入口与限制见修订版审查说明/交付说明。
- Git：仍为 `156e889`；未 commit、未 push、未打 tag、未发布 Release。

---

## v0.7.2 — 2026-12-18（人工审查版：9 项修改；按用户新规则暂不 commit / push）

### 需求与交付状态
- 用户 9 项要求：①启动自动检查更新+右下角提醒（一键更新/不再显示/关闭）②旧女性音效与合成按键音换成 `下棋音效网页版/audio` 合适素材（落子声不换）③死活题先显示带题名的书本封面，点进书内题目+随机一题 ④复盘滚轮切上下手 ⑤学棋界面 ESC 返回 ⑥移除坐标类型选项统一字母+数字 ⑦移除无边框窗口选项 ⑧修复形势判断黑白反转/幽灵点/空盘给黑势力 ⑨判断窗再点关闭、思考时可用、落子后重新判断。
- 新规则：**每次成品先不提交，待用户人工审查应用并批准后才 git push**。因此 v0.7.2 目前仅在工作区与 `deliverables/`，**没有新 commit、没有 push、没有新 tag/Release**；已在本机 v0.7.2 安装版上交付人工审查。

### 改动
- **更新提醒**：主进程启动 300ms 后自动检查；渲染层新增右下角 `#update-popup`（版本、说明、进度、错误、一键更新/不再显示/×）。`close` 只记本次会话已关闭；`不再显示` 写 localStorage `dafeiyu.update.ignoredVersion`，同版本不再弹、新版本仍弹；一键更新下载并校验完成后自动调用安装。新增 `debugSetApiForTest` / `debugResetApiForTest` / `debugClearIgnoredUpdateForTest` 仅用于 e2e（不访问网络/不真安装）。
- **音频**：删除旧 8 个女性语音与 5 个合成按键/流程 WAV，新增 17 个 CC0 语音 MP3（`voices` Q 版 / `voicesMature` 成熟版各 8 键）和 5 个 CC0 按钮 MP3；`playVoice()` 按 `state.form` 选套。落子声保留未改，`capture/win/lose` 保留。`check-assets.py` 声音检查升级为 MP3+保留 WAV 混合校验；新增 `ATTRIBUTION-v0.7.2.md`，重写 `assets/sounds/README.md` 并给旧 `ATTRIBUTION-v0.3.md` 加历史说明。
- **死活题书架**：`puzzles.js` 新增 `view='books'`、`BOOK_META`、`renderBookshelf()`、`showBookshelf()`、`openBook()`、`randomPuzzle()`；书封用 `assets/tsumego/book-cover.png`（用户图一裁透明边），每本写题本名；19 本/4 组；「随机一题」从 `answerType!=='none'` 的题中抽；书中返回/ESC 先回书架；以后再次进入仍先书架。原三栏书内界面与多手判题逻辑保留。
- **复盘滚轮**：`study.js` 的 `#review-board` 增加 `wheel`（`passive:false`）监听，上滚 `prev`、下滚 `next`，140ms 防抖；手动判断窗在切手时仍按原逻辑关闭。
- **学棋 ESC**：`learn.js` 新增捕获阶段 `onDocKeydown`：教程列表→hub、hub→退出到标题；课程对局时 learn-root 隐藏不拦截，由 app.js 原 ESC 处理。
- **设置精简**：删除 index.html 坐标类型字段与无边框按钮；`storage.js` 将 `coordinateStyle` 恒定归一 `letter`、`frameless→window`，窗口模式集合去掉 frameless；`applySettingsToState`/主进程窗口配置同步；旧的 `Lessons` 坐标格式化函数保留仅作向后兼容与单测。
- **形势判断修复（对局+复盘）**：新增 `normalizeOwnership` / `normalizeReviewOwnership` 用 `root.currentPlayer` 将 KataGo 行棋方视角转为黑正白负；`katago.js` query 增加 `includeOwnershipStdev=true`；`ownershipConfidenceValue`/`reviewOwnershipValue` 做 `|v|≥0.28`、stdev≤0.24、`|v|≥1.35×stdev` 与邻接支持过滤，空棋盘不画点并显示「空棋盘 · 暂无归属可判断」「黑方 0 目 · 白方贴目」。解决白方行棋时黑白反转、远端幽灵点、空盘噪声角地。
- **判断窗交互**：`app.js` 以 `analysisSeq`/`analysisType`/`analysisStale` 管理请求；同一按钮再点=关闭（含判断中）；AI 思考不禁用按钮、不清小窗；每次落子（含 AI 应手）后若小窗开着自动重算，过期响应由 seq 丢弃。复盘页同样支持再点关闭/切换并取消在途请求；空盘短路。窗口状态/按钮 `aria-pressed` 同步。
- **版本/测试**：package/lock/静态画面/运行时默认升至 `0.7.2`；`katago.js` 增加 stdev 查询；新增 `backend-v072.test.js`（5 项），更新旧 storage/katago 断言与 `electron-smoke.js`（新增书架/随机/ESC 双层/滚轮/更新弹窗四态/判断窗切换与思考中自动刷新/设置精简/音频新契约；原断言保留）。`test-results/v072-dev-final` 共 **283 项通过、58 张截图**。

### 验证（2026-12-18/19；全部为本地构建，未触网发布）
- 单测 **177/177**（`test-results/v072-unit.log`）；真实 KataGo 冒烟 PASS（`v072-katago-smoke.log`）；DeepSeek mock PASS（`v072-deepseek-mock.log`）；资产自检 **180** 项通过（`v072-assets-check.log`）。
- **开发版 e2e 283/283**：`test-results/v072-dev-final/out.log`（58 图）。真实打包核心 283/283：`v072-pack-run1/`；安装后 283/283：`v072-installed-run1/`；安装版启动器在强制继承 `ELECTRON_RUN_AS_NODE=1` 时 283/283：`v072-launcher-run1/`（验证启动器会清掉该变量后正常拉起核心）。
- 新增 e2e 覆盖：更新弹窗底部定位/文案/关闭后重弹/不再显示只跳同版/一键更新进度→下载→自动安装（桩）；书架 19 书/4 组/题名/随机只抽可判题/返回与 ESC 两层；复习白方行棋（黑先一手后）只有黑归属点、无孤立幽灵点；空棋盘无点；思考中打开形势判断→AI 后自动刷新；按钮再点关闭；复盘滚轮上下手；学棋列表/首页 ESC 返回；无坐标选项/无边框选项/均仍字母数字。
- **真实升级**：本机已安装 v0.7.1（94 文件、核心 0.7.1.0）→ 静默运行 v0.7.2 安装包 → 94 文件 / 444,156,681 B；核心 0.7.2.0；asar `153E08C6…F990` 与交付目录一致；卸载登记 `大肥鱼GO | 0.7.2`；用户数据 6 文件哈希升级前后一致（`v072-userdata-before-hashes.txt`）。
- **哈希**：setup `50A0E767164C66E04317EA38C8C9408A2F3C9EF3287DC9844E7EDB0C83AE29D6`（184,334,423 B）；zip `1272EB69C8761692E032FABD5F82142031C25F4B13EC8168CEFBC9DBFC19CDF1`（231,324,142 B，93 条目）；update.json `AE9C1A75F1F7CD9D6F24DECE3AA2E2462072B7AD84AABE762E9949B1401ACAE1`（547 B）；核心 `69F726B994ECEAF8E3134ACBB0B78890BE20D5288AC9C604E46FFBC595D03B45`（186,416,128 B）；asar `153E08C61EF51C81D5CB446683DFBC0BD94126C8000F59966328E81A8A04F990`（136,455,022 B）；启动器 `A08AF98C10B8B54F090D922C0D7B9D73B4D8EE1F6877F99F4B0A31C404621CDB`（131,072 B）；catalog 未变 `4974E66B…5DC5`。
- **待批准后**：按用户指示执行 git commit / push、`v0.7.2` tag 与 GitHub Release（安装包 zip update.json）并做发布后真实更新检查；当前 **未执行**。

---

## v0.7.1 — 2026-12-18（死活题完整变化树 / 多手解题 / 无答案题只标注不判题）

### 用户反馈与定性
- 用户反馈：“为什么所有死活题都只有一个固定答案，只能下一步”。复核确认这是 v0.7.0 的实现缺陷：导入器只保留首手答案 + 一条主线，`puzzles.js` 只判第一手并于答对后锁盘；4,782 道 `none` 题由 KataGo 180 visits 只取第一候选并判对错。题库本身并非只有唯一解，v0.7.0 的首手问答设计也不再保留。

### 改动
- **完整变化树**：`scripts/import-tsumego.js` schema v2；新增 `tree` 字段逐题保留全部 SGF 分支，包括错误变化、对手其他应手和 3 个 pass 节点；同级重复着法分支合并但保留所有后续路径。保留 `answers`/`solution` 兼容统计与 v0.7.0 校验。
- **数据规模**：`catalog.json` 9,438,560 B；2,477 题有非空树（2,476 有答案题 + heart-go 原树）；59,593 节点 / 11,227 叶 / 3 pass / 1,916 Correct / 160 TR / 4 Almost；按前端规则 2,399 题至少需做题方 2 手、2,009 题至少 3 手，只有 77 题可一手解出；54 题有多个可接受首手。
- **多手判题**：`src/renderer/puzzles.js` 重写判题；`state.path` 记录当前路径并用 `GoGame` 重放真实盘面（落子/提子/最新一手均显示）；用户落子后按策略自动应手并继续轮到自己，走到 Correct 节点（显式题）或叶节点（参考题）才解出。
- **多分支接受与切换**：`explicit-correct` 的每个可达 Correct/Also correct 的下一手均可走（Almost correct 判近解）；`reference-unmarked` 接受全部未标 TR 的下一手并拒绝深层 TR；`reference-variations` / `reference-mainline` 接受树内分支。对手仍有多个成立应手时自动走第一个并显示「换对手应手（i/n）」；`reference-unmarked` 对手优先非 TR 分支。新增「停一手」按钮（玩家 pass 分支出现时显示）。
- **无答案题**：`none` 4,782 题显示「无答案 · 仅题面预览」；禁用提醒/看答案/停一手/重做，点棋盘只提示不判题；`puzzles.js` 删除旧 `ensureEngineAnswer` / `engineAnswers` / `engine.request` 等全部 KataGo 判题路径，e2e 验证无 `engine.*` / `move.*` 日志。
- **提示/答案/重做**：区域提示与「看答案」作用于**当前步**，标出全部可走下一手并说明 Correct/参考分支数量；重做清空整条路径与标记但保留已解进度；选中已解题可直接再演练。来源区显示完整变化树策略；答案徽标区分公开正解、TR 参考、多分支参考、唯一参考主线和无答案预览。
- **测试/版本**：`package.json`/lock/运行时/静态版本升至 0.7.1；新增 `test/unit/backend-v071-tsumego-tree.test.js`（11 项）；`test/electron-smoke.js` 重写死活题 18a 段，保留其他全部回归；新增 3 张 e2e 截图（共 52）。

### 验证（2026-12-18）
- 单测 **172/172**（`npm test`，`test-results/v071-unit.log`）；KataGo 冒烟 PASS；DeepSeek mock PASS；资产自检 134。
- 真实 Electron e2e **251/251、52 张截图**：开发版 `test-results/v071-dev-run6/`；打包核心 `v071-pack-run1/`；启动器强制 `ELECTRON_RUN_AS_NODE=1` `v071-wrapper-run1/`；安装后 `v071-installed-run1/`，均 `ALL 251 CHECKS PASSED`。
- 多手 e2e 夹具：ggg-easy-01（唯一正解首手→自动应手→两个后续 Correct/Also correct→3 手解出）；ggg-easy-30（两个首手正解、两路对手应手切换）；qjzm-1-3（两个首手、5 手/3 次做题方落子参考变化）；qjzm-a-02（TR 首手拒绝、未标 TR 的 3 手分支解出）；ggg-other-heart-go-problem（无答案预览，无引擎调用）；四组均验证落子/提子后盘面石头数、最新一手、进度、提示、看答案、重做与已解持久化。
- 真实升级：已安装 v0.7.0（94 文件，核心 0.7.0.0）→ 静默运行最终 v0.7.1 安装包：94 文件 / 444,169,464 B；核心 0.7.1.0；asar `CF6E…3696` 与交付目录一致；预埋 `旧版残留测试.txt` / `resources\old-v070-residue.bin`、合成 GUID 卸载项与旧目录全部清除；卸载登记仅 `大肥鱼GO | 0.7.1`；桌面/开始菜单快捷方式重建；六个用户数据文件哈希与升级前基线逐一相同。
- 静默卸载：安装目录、桌面/开始菜单快捷方式、卸载项、`HKCU\Software\大肥鱼GO` 全部清除，六哈希不变；再全新静默安装 v0.7.1 成功（94 文件、核心/asar 与交付目录一致、六哈希不变）。测试环境：工作区 Electron/NSIS 受 Low integrity 限制（直接启动 electron.exe 退出码 -2147483645；NSIS 需从普通 `%TEMP%` 运行）；e2e 改用复制到 `%TEMP%` 的 Electron 发行目录通过，非产品问题。
- 哈希：setup `741E1FECAFED8308FDD19A8BEF38ADA1D89BBC13B6F45F7244D53D15F1787898`（184,148,231 B）；zip `D931B3F81AC496F95BDD0575E9F67E64A6F2529160A08AF9DCC38C4B3D33B58F`（231,186,291 B）；update.json `EB286D9D7035B999ACC622BD86F29BEBA21BBB5087A16C2FA02550BFFE946E22`（533 B）；核心 `1C69E4837AF2AE6C8C4292C81AC2E846D928F6B356EDD80A8D50E4314D2D5DA5`；asar `CF6E57D38459492064BC649840A11ED31ED33587A6427D566B9D8732DAE43696`（136,467,805 B）；启动器 `7841479AB7084DBDCFD21D6B11BE05FA70397FA812E54B554FFCF5B187286D82`（131,072 B）；catalog `4974E66BB986B588E064F538BBAF072063B5603A75E2FC61319D79A6BB185DC5`。
- GitHub：tag/提交 `v0.7.1` → `54de889`，`main` 与 `v0.7.1-dev` 已推送；Release id `488018810`（latest=v0.7.1，非 draft/prerelease），发布页 <https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.7.1>；资产 `DaFeiYuGO-0.7.1-setup.exe`、`update.json`、`DaFeiYuGO-0.7.1-win-x64.zip`（上传后 size/digest 与本地一致）。v0.7.0 交付与 tag 保持不动。
- **发布后真实更新检查**：`Updater` currentVersion=0.7.0 → update-available/latest 0.7.1/asset `DaFeiYuGO-0.7.1-setup.exe`/size 184148231/sha256 与清单一致，notes 144 字；currentVersion=0.7.1 → up-to-date（same-version）。已安装的 v0.7.1 又用隔离 user-data 的真实界面（CDP 驱动，设置→关于）实测自动检查与手动「检查更新」：均显示「当前已是最新正式版 v0.7.1。」，日志 `check.start/check.done available:false`，实际用户数据 6 文件哈希不变（截图 `test-results/v071-real-ui-update-check.png`）。本轮未再次尝试 184MB 的真实下载→自动安装整链路（此网络对 GitHub Release 下载限速约 20–25 KB/s，v0.7.0 时实测）；下载/校验/重定向/安装由 28 项 Updater 单测、e2e 面板与真实安装器升级分别覆盖。

---

## v0.7.0 — 2026-12-18（15 项需求；升级/更新/死活题/日志/吃子赛）

### 交付范围
- 版本升至 **0.7.0**（`package.json` / `package-lock` / 运行时 / 静态备用版本）。旧标签未改动；`v0.7.0-dev` 交付后合入 `main` 并打 `v0.7.0`。
- 安装升级：`scripts/build-installer.nsi` 自动请求旧窗口关闭、结束旧核心、清空旧安装目录（仅带 `resources\app.asar` marker 的目录），并按 `DisplayName=大肥鱼GO` 清理历史卸载登记（含旧 electron-builder GUID 项）；用户 `%APPDATA%` 数据不碰。支持 `/S /UPDATE` + `DAFEIYU_UPDATE=1` 静默升级后重启新版。
- 应用内更新：`src/main/updater.js` + 主进程 IPC、preload 桥、设置→关于「应用更新」面板（检查/下载进度/退出并安装）；仅 `api.github.com` 固定 latest、下载逐跳白名单、`update.json` 校验 SHA-256/大小/Release 资产一致、下载 `.part` 校验后原子落盘、安装前重验。真实发布资产需为 `DaFeiYuGO-0.7.0-setup.exe` 与 `update.json`；`scripts/make-update-manifest.js` 生成清单。**未签名**，SmartScreen 限制仍在。
- 文案/教程：主菜单「与大肥鱼复盘」「与大肥鱼学棋」；第12课「拆边与拆一」纠正空一路为拆一、空两路为拆二，相关题面/反馈/固定话术全改；设置新增「教程坐标类型」numeric/letter/hanzi（默认 letter，跳过 I），`lessons.js` 统一本地化课程、`getLessonContext` 与 `localTutorReply`，e2e 验证数字 6-4/4-4 与字母 F4/D4 切换。
- 我的棋谱：全部/收藏计数、搜索、星标收藏（`records.json` 可选 `favorite`，缺省更新保留）、行内重命名（1–60 字）、导出 SGF；对局记录名 `[昵称]vs[大肥鱼] · MM-DD HH:mm`。结算新增「让大肥鱼复盘这局」直接进复盘；复盘/棋谱行均可导出 SGF；`toSgf` 增加 `RE`。ESC 分层返回/关闭，复盘 `Ctrl/Cmd+Z` 撤销一手。新用户默认全屏（旧 schema 的默认 window 仅迁移一次）。
- 吃子模式：9 路开局可选吃 3/5 子；`GoGame.captureGoal`，提满立即 `reason:'capture'`；HUD/结算/禁用申请数子与协商；e2e 覆盖选项、目标 HUD、直接复盘（引擎提子判定由单测覆盖，e2e 用仅测试钩子注入终局）。
- 死活题：`scripts/import-tsumego.js` 解析用户本地 1016 个 SGF → `assets/tsumego/catalog.json` **7258 条 / 19 类 / 4 组**；7258 全部可预览，2476 题带参考首手（explicit 421、reference-unmarked 171、reference-variations 408、reference-mainline 1476，共 2538 个首手点、54 题多解），4782 题由本地 KataGo 180 visits 现算；SDK 5 个逐节点改色局面、13 路 heart-go、无 FF/无 SZ/前导文字/多余右括号/空过手均容错；原文/授权注意见 `assets/tsumego/README.md`。渲染 `puzzles.js/.css`：主题棋盘、坐标、旁边的角色/台词/表情、区域→坐标→看答案、重做、错题重试、搜索/分页、收藏进度 localStorage、分类计数、来源与答案类型徽标。`build.files` 纳入 `assets/tsumego/**/*`。
- 诊断与长局：`src/main/logger.js` JSONL（2 MiB×3、敏感键/聊天正文脱敏、系统摘要）+ 主进程15s 指标、渲染1s 事件循环延迟/15s 心跳、崩溃/无响应/引擎失败/未捕获异常；设置导出 txt（上限2 MiB，超出标注省略）。未主动复现可能致卡死的极端长局。
- AI 难度整体下调一档：visits/topN = 12/8、24/6、38/5、60/3、100/2；真实 `katago-smoke` 与单测已改预期。

### 验证（2026-12-18）
- **单测 161/161**（原 117 + v0.7 新增：吃子 3/5 阈值/序列化/撤销/非9路、拆一与三种坐标、收藏/设置迁移、SGF RE、Logger 10、Updater 28 等）；`node --test test/unit` 通过，Node 20/24 均通过（模块测试）。
- **KataGo 冒烟 PASS**（真实 b10c128/Eigen：启动、9/13 路、initialStones、五档、avoidMoves、stop/restart）；`DeepSeek mock PASS`；资产自检 **134**。
- **真实 Electron e2e 234/234、49 张截图**：开发版；打包核心（`test-results/v07-pack-log-*.txt`）；启动器（强制 `ELECTRON_RUN_AS_NODE=1` 验证清理，`v07-wrapper-log-201013.txt`）；安装后（`test-results/v070-installed-log.txt`、`v070-installed-shots/`）。新增 36 项覆盖死活题全流程（到动态 KataGo 首手与 ESC）、首页 Star（monkeypatch 外部打开）、更新面板各状态、日志导出文件、坐标切换、棋谱星标/搜索/重命名/导出、吃子赛 HUD/ESC/结算/直达复盘、Ctrl+Z、复盘 ESC/SGF 导出。
- **真实升级/卸载（最终安装包）**：本机已安装 v0.6.1（94 文件，核心 0.6.1.0）→ 实际静默升级 v0.7.0：94 文件 / 441,853,805 B；核心 0.7.0.0 / `5BCB…B61B`；预埋的旧版残留文件（含 `resources\old-v061-residue.bin`）与合成的旧 electron-builder GUID 卸载项/旧目录全部清理；卸载登记仅剩 `大肥鱼GO | 0.7.0`；桌面与开始菜单快捷方式重建；`%APPDATA%\大肥鱼GO` 的 settings/secrets/records/Local State/Preferences/SharedStorage 6 个文件哈希逐一不变。随后静默卸载：安装目录、快捷方式、`Software\大肥鱼GO`、卸载项全部清除，用户数据哈希仍一致；再全新静默安装最终版成功（94 文件、核心/asar 与交付目录逐字节哈希一致）。安装包验证前需复制到普通 `%TEMP%` 运行：DSH 工作区文件带 Low integrity 标签，直接运行会以 Low IL 启动、无法写 HKCU（环境限制，不是安装器逻辑）。
- **交付哈希**（最终安装包）：`DaFeiYuGO-0.7.0-setup.exe` 184,043,900 B / SHA-256 `6ABBF3035229F09BD041E2B5906F421517008F49319DDC6EFB6B280E7CD37416`；`DaFeiYuGO-0.7.0-win-x64.zip` 231,017,834 B / `403BCCA0AC5F4B0008D5CE56B14518E3CD3989A49DBA8FC58E251A5F7E8912D4`；`DaFeiYuGO-0.7.0-update.json` `3EA713182EF718243E265B575CD9A4ED39D6CB46A7161A1EDAB7EF04996B2E89`；核心 `5BCBCA383C7B932C3DF00CFC9B847D5F63570B62ECDC2CB133C452F560FDB61B`；启动器 `CB77E0AC506D7CE72A144EE291625485DF3E3590EFC732E751923B577C5838C4`；`app.asar` `F8833308C63B8A1DA5984D4EAC103726FA2D5FFF126B291B4EBDD8045B0AA474`（134,152,146 B，含 catalog）。
- GitHub：仓库 <https://github.com/huangkaile22-prog/DaFeiYuGO>，tag `v0.7.0`；Release 页 <https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.7.0> 附 `DaFeiYuGO-0.7.0-setup.exe`、`update.json`、`DaFeiYuGO-0.7.0-win-x64.zip`（Release id 487901742，latest=v0.7.0，资产 size/digest 与本地一致），`main`、`v0.7.0-dev` 与 tag 同步推送。
- **发布后真实更新检查**：Updater currentVersion=0.6.1 → `update-available/latestVersion 0.7.0/asset DaFeiYuGO-0.7.0-setup.exe/184043900/sha256 与清单一致`；currentVersion=0.7.0 → `up-to-date`。真实 184MB 下载未在本机完成：GitHub Release 下载连接速度约 20–25 KB/s 且时有重置，10 分钟仅约 13MB，手动终止并清理 `.part`；下载的流式进度、白名单逐跳、大小/哈希校验、复用/超时/清理由 28 项 Updater mock 单测覆盖，面板各状态由 e2e 覆盖，安装器真实升级/卸载已独立验证。

---

## 启动拦截排查与签名支持 — 2026-12-18（SmartScreen，未改版本号、未重新打包）

用户反馈启动时出现蓝色“Windows 已保护你的电脑 / Microsoft Defender SmartScreen 阻止了无法识别的应用启动”，且此前没有。排查结论：这是 Windows 的启动信誉检查，不是 Electron/前端代码的回归。

- 读取 `deliverables` 下 0.6.1 免安装版启动器、核心、安装包、zip 及已安装目录的 `Zone.Identifier`：均不存在；对启动器、核心、安装包和安装后副本执行 `Get-AuthenticodeSignature`：全部 `NotSigned`。Defender `Get-MpThreatDetection` 无检测记录，未发现应用崩溃事件。
- 排查时已安装的 v0.6.1（`%LOCALAPPDATA%\Programs\大肥鱼GO`，核心 SHA-256 `C937BA0A…E4E85`，13:25 构建）通过真实启动进入首页；随后从桌面快捷方式 `C:\Users\29850\Desktop\大肥鱼GO.lnk` 以 ShellExecute 再次启动成功（打开完整界面，KataGo 子进程正常）。测试实例均由测试者关闭，无残留。因此受阻的应是带来源标记（MOTW）的下载/传输副本、压缩包预览里的 exe 或安装包，而不是已安装程序本身；未在未签名安装包上尝试绕过系统提示。
- 新增可选 `scripts/sign-release.ps1`（纯 ASCII，PowerShell 5.1 可解析）：接收 `-ReleaseDir` 与可选 `-Installer`，自动选中免安装/安装目录中的启动器、`*-core.exe` 和安装包；使用 PFX（密码只从 `DAFEIYU_SIGN_PFX_PASSWORD` 环境变量读取）或 `Cert:\CurrentUser\My` 中带私钥的证书指纹，以 SHA-256 + RFC 3161 时间戳调用 Windows SDK `signtool.exe`；签名后和 `-VerifyOnly` 都要求 `Get-AuthenticodeSignature` 为 `Valid`、有签名证书和可信时间戳，否则非零退出。
- 冒烟边界：`-VerifyOnly` 对现有 0.6.1 交付物按预期报 `NotSigned` 并退出 1。仅用临时目录的 131 KB exe 副本与一次性自签名证书测试签名分支：signtool 成功写入签名并获得时间戳，脚本因证书链不受信任（`UnknownError`）正确拒绝；临时证书、临时文件和副本均已删除，未写入信任根、未给仓库或交付物签名。脚本的受信任证书成功路径尚无可用证书实测，待用户提供正式证书后需在构建副本上签完并分别安装验证。
- README 新增“启动被 Windows SmartScreen 拦截时”章节，区分已安装快捷方式、收到 ZIP/安装包与永久代码签名；不建议关闭安全防护。当前未改版本号、未重新打包、未提交新交付二进制；此前维护修复仍只在开发版工作树中。

---

## 维护审查修复 — 2026-12-18（并发时序、重复棋谱、复盘原记录更新；未改版本号）

在 v0.6.1 工作树（`c11890c`）上完成深度审查并修复；本轮不升版本号、不改历史标签、不重新打包交付物。单测仍 117 项、资产自检仍 134 项；Electron e2e 断言 193 → **198 项**。

### 修复
1. **从「我的棋谱」打开旧记录后再次保存会新建重复条目**（`src/renderer/study.js` `buildReviewRecord`）：`state.recordId` 原本只写不读。现在有 recordId 时随保存请求带 `id`，Store `saveRecord` 走同 id 更新；清空/新建/导入会清掉 recordId，仍新建记录。
2. **终局数子等待引擎期间退出/重开，旧回调破坏新局**（`src/renderer/app.js` `finishGame`）：等 `analyze` 与 `clearGame` 返回后校验 `state.game / gameId / screen / result`；过期直接返回，不再清掉新局的 `savegame.json`、不弹旧结果层，也不会在 `state.result` 已清空后访问 `winner` 抛错。新增 `apiAnalyze` 统一入口（仅测试钩子可注入一次性延时）。
3. **聊天回复乱改悔棋 pending**（`src/renderer/app.js` `sendChatText`）：不再在收到回复时先无条件写回发送时的 pending；只有棋盘与 pending 都仍停在发消息时的状态才应用 decision。修复旧回复清掉并发到达的新 AI 悔棋请求、或在玩家已落子/停一手后复活作废请求。
4. **结果层连点「保存棋谱」写出重复记录**（`src/renderer/app.js` `saveCurrentGameRecord`）：新增 `recordSaving / saveRecordSeq`；保存期间禁用按钮并显示“保存中…”，失败恢复可重试，新局/结果层重置令牌让旧回调失效。
5. **e2e 回归**（`test/electron-smoke.js`）：保存棋谱改为同一任务连点两次仍只新增 1 条；从我的棋谱打开“复盘测试棋谱”加一手再保存，断言原 id、总数不变、2 手、来源/昵称保留；新增 `setPendingForTest` 两个聊天/悔棋并发时序用例；新增 `delayNextAnalyzeForTest + debugStartTwoPassCountForTest` 终局数子竞态用例（A 局弃局后开 B 局，旧回调不破坏 B 的自动存档）；总断言 **198 项**、仍 40 张截图、0 renderer console error。

### 验证
- `node --test test/unit` 117/117；`node test/katago-smoke.js` PASS；`node test/deepseek-mock.js` PASS；`scripts/check-assets.py` 134 项。
- 开发版真实 Electron e2e **198/198 PASS**（`test-results/maintenance-fix2-v061-e2e.log`、40 张截图 `maintenance-fix2-v061-shots/`）。本机受控终端里 `npm run test:e2e` 会因无 GPU/沙箱环境立即退出，改用 `electron.exe --no-sandbox --disable-gpu . --smoke-test` 同一真窗口测试通过；常规桌面仍用 `npm run test:e2e`。两份 `--no-sandbox --disable-gpu` 仅用于本机测试环境，不写入应用启动参数。
- 未重新打包/安装/推送；`deliverables` 中的 0.6.1 成品与安装包仍是本轮修复前构建，需在下次交付时重建并重跑打包版、启动器与安装后 e2e。

---

## v0.6.1 — 2026-12-18（教学 UI/自动下一步/可拖动答题弹窗、顶部返回键、复盘导航落子声、15 节课程覆盖 21 知识点、清脆按钮音效）

基于已打标签的 `v0.6.0`（提交 `309004d`，标签 `v0.6.0`）新建分支 `v0.6.1-dev`，按用户 5 项修改要求实现，版本号 **0.6.1**。历史标签与旧交付不改。

### 主要改动
1. **教学部分 UI 与流程**（`app.js` / `index.html` / `styles.css`）
   - `#lesson-bar` 结构重排：`#btn-lesson-exit.lesson-exit-btn` 移到教学条最左（透明无边框、12px、低对比、SVG 左箭头 + “退出”，位于左上角并可被 `elementFromPoint` 命中）；右侧 `.lesson-bar-actions` 只保留 `#btn-lesson-next`（仅小结页显示「完成课程」）。`.lesson-step-title` 放大到 25px；`.lesson-instruction` 16.5px/1.58/600；教学模式下 `.chat-msg .bubble` 15.5px、AI 气泡加朱砂左边、`#speech-text` 17px，大肥鱼台词更醒目。
   - **自动下一步**：`lessonSuccess()` 设 `phase='done'`, `busy=true`，写入正确反馈并 `playEffect('notify')`，1.4 秒后自动 `loadLessonStep(nextIndex)`；`updateLessonUI` 对 action 步隐藏 `#btn-lesson-next`（状态「答对啦」/说明「答对啦！马上自动进入下一步……」）；仅小结（`step.action===null`）显示「完成课程」，由 `advanceLesson` → `exitLesson(true,title)` 回到教程列表。`lessonFail` 仍 1.5 秒后重教同一步。
   - **可拖动随堂弹窗**：`showLessonQuiz(step, token)` 在 body 创建 `#lesson-quiz`（`position:fixed; z-index:580`）：`.lesson-quiz-head`（“随堂提问”+“按住这里可以拖动”）、`.lesson-quiz-question`、`.lesson-quiz-options > .lesson-quiz-option[data-index]`。初始位置贴在棋盘右侧 `boardRect.right+18`（夹在视口内），不遮挡棋盘；拖动标题栏用 pointer 事件移动并夹在 `[10, innerWidth-w-10] × [46, innerHeight-h-10]`，位置记入 `state.lessonQuizPos`（同课重试沿用）。`answerLessonQuiz(index)` 禁用选项、正确加 `.is-correct`→`lessonSuccess(step,token,null,null)`、错误加 `.is-wrong`→`lessonFail(step,token,null,null)`；`removeLessonQuiz()` 在切步/退出/重试时移除弹窗与拖拽监听；`handleLessonPointClick` 对 quiz 步骤忽略棋盘点击，play 校验新增 `expectAtariAt`（落子后该组气数必须为 1）。
2. **复盘导航音效**（`study.js`）
   - `navigateReview(kind)` 记录 `navMove = state.moves[next-1]`，渲染后若 `navMove.move!=='pass'` 且颜色 B/W 则 `playReviewStoneSound(navMove.color, 0)`：点上一手/下一手/首手/末手切到有棋子的手数时播放对应落子声并更新 `#review-board.dataset.lastSound`；切到 0 手或停一手不播。
3. **顶部返回键与拖动冲突**（`study.css`）
   - `.study-topbar` 新增 `padding-top: calc(var(--titlebar-h,38px) + 8px); min-height: calc(var(--titlebar-h,38px) + 52px);`，把学棋/复盘/教程顶栏的返回按钮移到透明标题栏下方；`.study-back-btn/.study-topbar .st-btn/.study-game-back/.learn-exit-btn` 加 `-webkit-app-region:no-drag; position:relative; z-index:7;`。修复返回键与 `#app-titlebar`（z600，高 38px，drag 区）重叠导致偶尔点不到的问题；复盘页 `.game-main` 已让出标题栏，返回键保持可点。e2e 用中心点 `elementFromPoint` 对 `#btn-study-back/#btn-learn-back/#btn-review-back` 做命中与 top≥38 断言。
4. **课程扩到 15 节，覆盖课程大纲 21 个知识点**（`src/main/lessons.js`、unit/e2e 更新）
   - `COURSES` 15 节：`board-basics` 棋盘·坐标·星位（大纲 1-2）、`liberties` 气与数气（3）、`capture` 提子（4）、`forbidden` 禁着点（5）、`atari` 打吃与逃跑（6）、`ko` 打劫（7）、`eyes-life` 眼、活棋与双活（8-9）、`counting` 数子与胜负（10）、`opening` 布局：占角与星位（11-12）、`corner-defense` 守角：小飞·大飞·单关（13）、`approach` 挂角（14）、`extension` 拆边与拆二（15）、`star-joseki` 星位定式与点三三（16-18）、`komoku` 小目与无忧角（19-20）、`joseki-principles` 定式原则（21）。
   - 新增 `quizStep` 生成 `action:{type:'quiz',question,options:[{text,correct}]}`；`summaryStep` 生成每课末尾 `summary`（action:null）。课程含棋盘识别/落子与概念选择题混合：气/斜线/共享气/堵气，提一子/提两子，禁着点与提子例外，制造打吃（`expectAtariAt`）、逃跑（`expectLibertiesAt+minLiberties`），真假眼（4 白占眼角假眼棋形）、数子与贴目、13 路星位/空角、13 路拆二 `(5,3)`、点三三 `(2,2)`、小目 `(3,2)/(2,3)` 等。`CONCEPT_LINES` 扩到全部主题；`localTutorReply` 术语查询给固定解释、题目给 `explain/tutorFallback`、饭桌跑题仍带回当前题目；`getLessonContext` 形状不变，首课回退 `board-basics`。
   - `dialogue.js buildLessonChatSystemPrompt` 的课程内容改为取 `L.courseTitle/courseSummary`（不再写死旧 7 步概念），并允许「数子与胜负」课讲数子/贴目/胜负，仍禁悔棋/认输/请客/饭桌词。
5. **按钮点击音效重合成**（`scripts/generate-sounds.py`、`assets/sounds/`）
   - `synth_ui_click` 改为 0.055s 单颗高频短“嗒”：窄瞬态 2200–5200Hz（0.55ms 衰减）+ 1320/2640/3960Hz 极短模态，去掉低频击体与长尾，峰值 -8.5 dBFS（`ui-click.wav` 4,896 B）；`synth_ui_option` 改为 0.075s（2400–5600Hz 瞬态 0.70ms + 1568/3136Hz 短模态），峰值 -8.5 dBFS（`ui-option.wav` 6,660 B）；`SYNTHS` 时长同步更新，manifest 键名/文件名不变；`assets/sounds/README.md` 表格更新。其余音效与用户落子声确定性重生成后字节不变。

### 开发版验证
- `node --test test/unit`：**117/117 通过**（lessons 测试更新为 15 课/大纲覆盖/quiz 字段 + 全部 play 动作 GoGame 合法性；教学对话改用 `liberties`/气与数气）。
- `node test/katago-smoke.js` PASS；`node test/deepseek-mock.js` PASS；`scripts/check-assets.py` **134 项通过**（新 ui-click/ui-option 时长/格式通过）。
- 开发版完整 Electron e2e：**193/193 通过**，40 张截图（`test-results/v061-dev-e2e.log`、`test-results/v061-dev-shots/`，0 renderer console error）。新增覆盖：15 项课程可滚动列表；退出按钮透明小号且命中；引导字号 16.5/标题 25/气泡 15.5；答对无下一步自动进入下一题；`#lesson-quiz` 固定定位、不挡棋盘、grab 光标、拖动 (+10,+46) 生效且保持不遮棋盘；quiz 错答 `.is-wrong`+禁用+状态再试一次+1.5s 重出且位置保留；答对 `.is-correct`+自动切落子步并移除弹窗；落子后自动小结且仅显示「完成课程」；完成回列表 toast「气与数气」；复盘上一手/下一手落子声（黑/白）与三处返回键鼠标命中；原对局/复盘/棋谱/设置/昵称/打吃/主题等流程全部保留。

### 打包/启动器/安装与最终验证
- 打包版核心（`deliverables\DaFeiYuGO-0.6.1-win-x64\DafeiyuGo-core.exe`，186,416,128 B，文件版本 0.6.1.0，交付目录 93 个文件）：**193/193 通过**，40 张截图（`test-results/v061-pack-log.txt` 20,653 B、`v061-pack-shots/`）。
- 启动器（`大肥鱼GO.exe`，131,072 B，强制 `ELECTRON_RUN_AS_NODE=1` 验证）：成功拉起核心并 **193/193 通过**，40 张截图，核心进程全部退出（`test-results/v061-wrapper-log.txt` 20,651 B、`v061-wrapper-shots/`）。
- 安装包 `deliverables\DaFeiYuGO-0.6.1-setup.exe`（183,642,129 B，文件版本 0.6.1.0）：安装向导可打开（标题「安装 大肥鱼GO」）；静默安装退出码 0（安装目录 94 个文件、核心 0.6.1.0、桌面快捷方式、开始菜单文件夹「大肥鱼GO」与卸载快捷方式、HKCU 卸载项 DisplayVersion 0.6.1 均齐全）；安装后核心 e2e **193/193 通过**，40 张截图（`test-results/v061-installed-log.txt` 20,652 B、`v061-installed-shots/`）；静默卸载退出码 0 后安装目录、桌面快捷方式、开始菜单文件夹和对应卸载注册表项全部清除。
- SHA-256：安装包 `CD20482F2AAC5C8E85C6FC8463C0BC6EEA313B31825E698E94CC79EAFE618BBD`；核心 `C937BA0A09F2F59E63B7D66EBC2A68E47F8E02CF3C7CDC5AA32B91BDDB4E4E85`；启动器 `1BA877A72A74158ACF7EEC529E0F0BC0C82B79C288C9606FEA97A116B681CAAF`。开发版、打包版核心、启动器、安装后 e2e 全部 **193/193、40 张截图**。

---

## v0.6.0 — 2026-12-18（复盘去新棋盘/导入并同步主题/落子音效/短胜率条/括号昵称，打吃气紧信息，首页学棋入口与围棋规则互动课，开局帖优化）

基于已打标签的 `v0.5.1`（提交 `56ed937`，标签 `v0.5.1`）新建分支 `v0.6-dev`，按用户 7 项更新要求实现，版本号 **0.6.0**。历史标签不变；旧 v0.5.1 的存档、棋谱与设置兼容。

### 主要改动（对应 7 条）
1. **复盘去掉“新棋盘与导入”**：`study.js` 的 `reviewHtml()` 删除整个「新棋盘与导入」面板与 `#review-status` 原位置（状态移到导航/编辑面板），`bindReviewEvents()` 删除 `#btn-review-new-9/13/19`、`#btn-review-import`、`#review-sgf-input` 绑定；复盘画面里不再有这些元素。新棋盘仍可从复盘入口「新建棋谱」（默认 19 路）进入，导入仍可从「打开棋谱」或「我的棋谱 → 导入外部棋谱」进行；旧 `newReviewBoard/handleReviewImport` 函数保留但无界面入口。
2. **复盘同步主题/落子音效，胜率条缩短，黑白方括号显示昵称**：
   - `study.js` 新增 `DEFAULT_THEME`、`reviewTheme()`、`buildReviewGridSvg(theme,size)`、`reviewWinrateLabel()`、`playReviewStoneSound()`；state 增加 `themeId/themes/playerColorSetting/playerNickname/aiNickname/blackName/whiteName/reviewNamesLocked`。`loadBackgroundPreference()` 读取设置里的 `theme / playerColor / playerNickname / aiNickname`，变化时刷新背景、角色、复盘棋盘与胜率标签；`loadSoundPreference()` 读取 `getManifests().themes.themes` 到 `state.themes`，在复盘时重画棋盘。
   - `renderReviewBoard()` 按主题设置 `#review-board.dataset.theme/themeKind`、`--review-stone-b/w`、`--review-line-color`、背景色与背景图；`kind:'svg'` 用主题 `boards[size]`，纹理主题用 `theme.board` 并用 `buildReviewGridSvg` 画 9/13/19 路网格与星位。`playReviewAt` 成功后调用 `playReviewStoneSound(color, captured.length)`：落子播 `effects.stoneBlack/stoneWhite`，有提子 70ms 后播 `effects.capture`，并写 `#review-board.dataset.lastSound` 供测试；已有 `state.sound` 开关生效。
   - 复盘胜率条样式收窄并居中：`study.css` v0.6 覆盖 `.study-review .board-foot{justify-content:center}`、`.study-review .review-eval{flex:0 1 auto;width:min(74%,520px)}`（≤1100px 为 94%）；黑白标签改为 `黑 47%（昵称）` / `白 53%（昵称）`，未分析时同样带括号显示 `黑 --%（昵称）`。
   - 昵称读写：`storage.js` `DEFAULT_SETTINGS` 增加 `playerNickname:'你'`、`aiNickname:'大肥鱼'`；`_validateSetting` 清洗控制字符/折叠空格并截断 12 字（空值忽略保留旧值）；`getSettings()` 返回两字段。`index.html` 设置 → 对局 页新增 `#input-player-nickname`、`#input-ai-nickname`（maxlength=12）；`app.js` 的 `initialDraft/populateSettingsModal/saveSettingsFromModal/applySettingsToState` 接入。`storage.js` 新增 `normalizePlayerName`（≤24 字），`sanitizeRecordData` 允许可选 `blackName/whiteName`（无昵称时不输出旧字段形状不变）；`sgf.js` `parseSgf` 读取根/任意节点的 `PB/PW` 返回 `blackName/whiteName`，`toSgf` 在有值时输出 `PB[...]`/`PW[...]`。`app.js buildGameRecordObject`、`study.js handleStudyOpenFile/handleRecordsImport/buildReviewRecord` 传递昵称；`study.js parseSgfText` 也透传 PB/PW。
   - 复盘昵称解析顺序：SGF/记录自带 `blackName/whiteName` → 记录名 `[黑方]vs[白方]` 解析 → 当前设置的执色与昵称回退（`playerColorSetting==='W'` 时黑方=大肥鱼、白方=你；否则相反）；来自记录/SGF 的名字锁定，不被随后到达的设置回调覆盖。
3. **大肥鱼得到所有自己颜色“只剩一口气”的棋块信息，并正确理解被打吃**：
   - `app.js` 新增 `collectAtariGroupsForColor(g,color)`，`buildPosition()` 增加 `aiAtariGroups`（大肥鱼执色）与 `playerAtariGroups`（玩家执色），每块含 `{color, stones:[GTP...], liberties:[GTP], liberty, count}`。
   - `dialogue.js` 顶部 `require('./lessons')`；新增 `collectAtariGroupsFromRows(boardRows,size,color)`，`normalizePosition()` 返回 `blackAtariGroups/whiteAtariGroups`；`describeAtariGroupsForPrompt()` 与 `buildPositionPromptLines()` 追加两行：`【大肥鱼只剩一口气的棋块（黑/白）】共 N 块：第1块（白）：E6，唯一的气是 E7；…`、`【玩家只剩一口气的棋块】…`（不截断，列出所有块）。
   - `TOKENS.threat` 新增“你要被吃/你要被提/要被吃子/要被提子/只剩一口气/只剩1口气/只有一口气/快被吃/要被屠/要保不住…”等；`analyzePlayerMessage` 增加 `intent.atariWarning`；`intent.threat` 时 `intent.food=false`（修复“你要被吃子了哦”被当吃饭）。
   - `threatCandidates(p,intent)` 用 `whiteAtariGroups/blackAtariGroups` 的坐标与唯一气生成结合盘面的回复；被动提醒（“你要被吃子了哦”）且没有气紧棋块时明确说没有只剩一口气的块，不再承认不存在的危险；空盘时也有对应回复。`_pickThreatReply` 传入 `intent`。`buildChatSystemPrompt()` 的【玩家威胁】规则明确按围棋提子理解、读【大肥鱼只剩一口气的棋块】、不得提吃饭/请客/布丁/奶茶/夜宵；`chat()` 的模型守卫在 `intent.threat` 时若回复含请客/布丁/奶茶/零食/吃饭/夜宵/走不动路/请我吃/吃一顿等，回退本地台词（`error:'模型把吃子威胁误解成吃东西，已使用本地台词'`）。
4. **底部栏不再显示规则**：`index.html` `.title-footer-v03` 只保留版本、测试版本、作者QQ；`#title-setup .setup-rule` 改为“黑贴 7.5 目 · 无计时”；e2e 断言底栏不再含 中国规则/禁自杀/禁全局同形再现/允许停一手。
5. **原“和大肥鱼学棋”改为“和大肥鱼复盘”**：`study.js showMenu()` 标题改为「和大肥鱼复盘」，入口仍直接给出 `#btn-study-open`「打开棋谱」/`#btn-study-new`「新建棋谱」；首页按钮 id 改为 `#btn-landing-review`（文字 和大肥鱼复盘）。
6. **首页新增“和大肥鱼学棋”与围棋规则互动课**：
   - 首页 `.landing-actions` 改为 6 行（每行 1 个按钮）：`#btn-landing-play` 与大肥鱼对局 → `#btn-landing-review` 和大肥鱼复盘 → `#btn-landing-learn` 和大肥鱼学棋 → `#btn-landing-records` 我的棋谱 → `#btn-landing-settings` 设置 → `#btn-landing-exit` 退出；复盘/学棋/我的棋谱/设置/退出共用 `landing-btn--row` 同字体字号。
   - 新建 `src/renderer/learn.js` + `learn.css` 与 `index.html #learn-root`：`window.DafeiyuLearn.open({view:'hub'|'lessons', onExit, onStartLesson, notice}) / close() / notify(text)`。hub 标题「和大肥鱼学棋」，`#btn-learn-courses`「教程」、`#btn-learn-puzzles`「死活题」默认 `disabled aria-disabled="true"` 并灰显“暂未开放”，`#btn-learn-back` 返回；lessons 顶栏 `#btn-lessons-back`，`#learn-course-list` 为 `overflow-y:auto` 的滚动列表（`.learn-course-item[data-course-id]` 来自 `DafeiyuLessons.listCourses()`，当前仅「围棋规则」），点项调用 `onStartLesson('go-basics')`。`app.js applyWindowChrome` 的 minimal 判定包含 `learn`；`switchScreen` 清理 study/learn 根；新增 `openLearnRoot(view, notice)` / `exitLearnRoot()`；首页绑定改为 `#btn-landing-review`→复盘、`#btn-landing-learn`→学棋 hub。
   - 新建 `src/main/lessons.js`（UMD：Node `require('./lessons')`，渲染进程 `window.DafeiyuLessons`），导出 `courses / conceptLines / listCourses / getCourse / getStep / getLessonContext / localTutorReply`。课程 `go-basics`「围棋规则」7 步：`liberties 气`（自动 W(4,4)，点四个相邻气之一）→ `count-liberties 数气`（W(4,4)+B(3,4)(5,4)，点上下两气）→ `escape 被包围时逃跑`（B(4,4)+W 三面，下 (4,5)，校验 `expectLibertiesAt:[[4,4]] / minLiberties:2`）→ `capture 吃子`（W(4,4)+B 三面，下 (4,5)，校验 `expectCaptureAt:[[4,4]]`）→ `forbidden 禁入点`（四白围中，点 (4,4)）→ `territory 围地盘`（黑围一圈，点 (4,4)）→ `summary 本课小结`（无动作，完成课程）。每步含 `teach / question / action / correct / wrong / explain / tutorFallback`；动作类型 `identify` / `play`，并预留 `targets / expectCaptureAt / expectLibertiesAt / minLiberties` 扩展；`localTutorReply({message,courseId,stepIndex,phase})` 只用固定句子与当前步骤提示，返回 `{emotion,reply}`。
   - `app.js` 新增整套教学引擎：`lessonModule/lessonCourse/lessonStep/clearLessonTimer/lessonLocalReply/buildLessonChatContext/startLesson/exitLesson/updateLessonUI/groupLibertiesAt/renderLessonHighlights/lessonTeachStep/lessonAutoNext/loadLessonStep/lessonSuccess/lessonFail/handleLessonPointClick/advanceLesson`。`startLesson(courseId)` 设置 `state.lesson`、加 `body.is-lesson`、`switchScreen('game')` 并 `loadLessonStep(0)`；每次进入步骤新建 `GoGame({size:9,komi:7.5,rules:'chinese',initialStones:step.setup})`，有 `autoMoves` 则 650ms/700ms 自动落子（白子先放中心）后进入讲解，无 `autoMoves` 直接讲解；动作阶段只允许点目标/合法落子，答错 `lessonFail` 推入批评台词（pout/undo）、标 `.is-lesson-bad`、禁用下一步，1.5 秒后 `loadLessonStep(同一步)` 重新摆子重教；答对推入 `correct` 台词、标 `.is-lesson-good`、`#btn-lesson-next` 可点（最后一步显示「完成课程」），完成后回到学棋教程列表并 toast。`index.html #screen-game .board-head` 后新增 `#lesson-bar`（`#lesson-progress/#lesson-step-title/#lesson-status/#lesson-instruction/#btn-lesson-exit/#btn-lesson-next`）；`body.is-lesson` 隐藏 `#btn-menu / .board-tools / .board-actions / #proposal-bar`；`styles.css` 新增 `.lesson-bar`、`.point.is-lesson-good/bad` 样式与 `@media` 紧凑样式。`renderTurnStatus` 显示 `教学 · 步名 · 第 x / y 步`，`renderGameChrome` 显示 `你的练习 / 大肥鱼教学 / 教学`，`renderComposer` 占位「问大肥鱼关于这一课的问题…」，`renderQuickReplies` 在 await 给「再讲一遍 / 为什么？」、done 给「再讲一遍」。`getState()` 暴露 `playerNickname/aiNickname/lesson:{courseId,courseTitle,stepId,stepTitle,stepIndex,stepCount,phase,busy}`。
   - `dialogue.js` 新增 `normalizeLessonContext(raw)`（校验 `mode===true`、课程存在、夹取 stepIndex/phase）、`normalizeChatPayload` 输出 `lesson`、`buildLessonChatSystemPrompt/buildLessonChatUserPrompt`、`_localLessonChat(p)`；`chat()` 在 `p.lesson` 时使用教学提示词/用户提示词，无 Key 或校验失败/异常走 `Lessons.localTutorReply` 固定话术；模型合法回复强制 `decision:'none'`，含请客/布丁/奶茶/零食/吃饭/夜宵/走不动路等则回退固定话术。`app.js sendChatText` 带 `lesson: buildLessonChatContext()`，教学模式忽略悔棋协商且不写对局 pending；无桥接/无回复时 `lessonLocalReply` 兜底。
7. **开局帖（开局设置页）大小与 UI 优化**：`styles.css` 底部新增 v0.6 `.title-view--setup` 覆盖：最大宽度 720px、卡片 padding 22px 30px 20px、标题 30px、规则徽标带浅描边、选项行 52px 标签列/13px 行距、`.seg-btn` 最小高度 48px 字号 15px、底部 `.setup-actions .btn` 最小高度 44px 字号 16px；`@media (max-height:820px)` 与 `@media (max-width:760px)` 自动收紧；保留全部旧 ID 与 18 个选项按钮。设置昵称输入样式 `.nickname-grid/.nickname-field` 同处新增。

### 验证（开发版）
- `node --test test/unit`：**117/117 通过**（原 108 项 + 新增 `test/unit/backend-v06.test.js` 9 项：课程结构与动作合法、固定话术不接饭桌、GoGame 逐步摆子/逃跑/提子/禁入点/地盘、打吃语义、本地兜底气紧棋块、提示词棋块与饭桌守卫、教学模式提示词/固定话术/decision none、昵称设置清洗、棋谱昵称字段与 SGF PB/PW 读写）。
- `node test/katago-smoke.js`：**PASS**（真实 KataGo 分析/落子/停止重启）；`node test/deepseek-mock.js`：**PASS**；`scripts/check-assets.py`：**134 项通过**。
- 开发版真实 Electron e2e：**184/184 通过**（`test-results/v060-dev-e2e.log`，40 张截图 `test-results/v060-dev-shots/`，0 renderer console error）。新增覆盖：设置里选 woodstone 主题与昵称阿飞/鱼鱼；首页 6 行顺序与相同字体、底栏只留版本/QQ；复盘标题「和大肥鱼复盘」、打开带 `PB/PW` 的 SGF 同步主题（board/stone 资源、网格线）与括号昵称、胜率条短于棋盘且居中、打开/新建复盘均无新棋盘与导入控件、自下子写 `dataset.lastSound` 落子音效、保存复盘记录带昵称/主题；学棋入口教程/灰显死活题/不可点、可滚动教程列表、进入围棋规则第 1 步白子自动落中心、答错批评标记并 1.5 秒重教、逐步完成 7 步（数气/逃跑/吃子提子/禁入点/围地盘/小结）、无 Key 提问走固定本地话术、完成课程回列表与返回链路。原对局/AI/悔棋/认输/数子/我的棋谱流程全部保留。

- 打包版核心 `DafeiYuGo-core.exe --smoke-test`：**184/184 通过**（`test-results/v060-pack-log.txt`，40 张截图 `test-results/v060-pack-shots/`；核心文件版本 **0.6.0.0**，产品名 大肥鱼GO）。
- 启动器强制 `ELECTRON_RUN_AS_NODE=1`：`DaFeiYuGO-0.6.0-win-x64\大肥鱼GO.exe --smoke-test` 成功拉起核心并完成 **184/184、40 张截图**（`test-results/v060-wrapper-log.txt`、`test-results/v060-wrapper-shots/`；核心进程最终全部退出）。
- 安装包 `DaFeiYuGO-0.6.0-setup.exe`（183,721,855 B，文件版本 0.6.0.0）：向导窗口可打开，标题「安装 大肥鱼GO」；静默安装到临时目录退出码 0，目录 94 文件、核心版本 0.6.0.0、桌面快捷方式与开始菜单文件夹（含卸载快捷方式）、HKCU 卸载项齐全；安装后的核心 e2e **184/184 通过**（`test-results/v060-installed-log.txt`，40 张截图 `test-results/v060-installed-shots/`）；静默卸载退出码 0，安装目录、桌面快捷方式、开始菜单文件夹与卸载注册表项全部清除。
- SHA-256：启动器 `860B54796FAD7731F89328255D2C66B19BD4B76E5E6CACEADB60E907A5E1879E`；核心 `494D44247B9D82B887FCE6219002D68259515E1A0F4238EC8A9F374377BC9EDD`；安装包 `661D7476B91AB2C1EC97AE8345432E4F253BADA19C2BA31833EA4501BBC5F605`。完整交付清单与 Git/标签核验见 `deliverables/DaFeiYuGO-0.6.0-交付说明.txt`。

---

## v0.5.1 — 2026-12-18（保存退出写入我的棋谱、首页设置/退出第四五行、学棋复盘沿用对局界面并保留形势/局势判断、学棋入口打开棋谱/新建棋谱）

基于已打标签的 `v0.5.0`（提交 `305ee22`，标签 `v0.5.0`）新建分支 `v0.5.1-dev`，按用户 3 项修复要求实现，版本号 **0.5.1**。未改动主进程 `sgf.js` / `storage.js` / `main.js` / `preload.js` / `dialogue.js` 与 108 项单测，也未改动历史标签。

### 主要改动（对应 3 条）
1. **保存退出也把棋谱存入「我的棋谱」；首页设置/退出位于第四、第五行且字体统一**
   - `app.js` 新增 `buildGameRecordObject(g)` / `persistGameRecord(g)`：`exitGameFromMenu(true)` 在已有落子或结果时先以 `{name:'对局 N 路 · MM-DD HH:mm', source:'game', boardSize, komi, initialStones, moves, result: state.result||g.result||null}` 调 `saveRecord`，再按原逻辑 `flushSave()` 保存“继续上局”存档；记录保存成功 toast 为“已保存并退出对局，棋谱已存入「我的棋谱」”。新增 `state.savedRecordId` 并在 `beginGame/continueGame` 清空，结果层「保存棋谱」与保存退出共用持久化逻辑，同一局再次保存按同 id 更新；0 手空局不写记录，写记录失败不阻止存档退出。保存退出产生的未终局记录 `result:null`。
   - `index.html` 首页 `.landing-actions` 改为 5 行且每行 1 个按钮：`与大肥鱼对局`（第一行）、`和大肥鱼学棋`（第二行）、`我的棋谱`（第三行）、`设置`（第四行）、`退出`（第五行）。设置、退出改用与学棋/我的棋谱相同的 `landing-btn--row`（Ma Shan Zheng 字体、同一字号），不再使用旧的 `landing-btn--minor`。e2e 新增按钮顺序、5 行结构、字体/字号一致与设置/退出位于我的棋谱之下的断言。
2. **学棋复盘页改为对局同款界面（背景/棋盘/大肥鱼），保留形势/局势判断，无聊天**
   - `study.js` 的 `reviewHtml()` 重写为 `.study-view.study-review.study-game`：全屏对局背景 `.game-backdrop > #review-bg.game-bg + .game-veil + .game-grain`；`main#study-review-view.game-main` 内分 `.board-column` 与 `aside.side-column`。棋盘列含对局同款返回按钮（`.study-game-back`，沿用三横线菜单按钮尺寸）、手数/最后一手信息、棋盘工具（`#btn-review-position`/`#btn-review-situation`，`#review-meta-size/#review-meta-komi`）、固定悬浮的形势/局势判断窗 `#review-analysis-panel`（`#review-analysis-title/body/territory/note/#review-analysis-close`）、对局木框 `.board-shell > .board-frame.study-board-frame > #review-board`、棋盘下方胜率条。侧栏上方为对局同款无框大肥鱼 `.character-stage#review-character-stage`（读取设置中的 Q 版/成熟版形态立绘与情绪图片，加载失败回退）和 `#review-speech-bubble > #review-speech-text`；下方 `.review-side.study-review-scroll` 保留文件栏（`#review-record-name/#review-save-state/#btn-review-save`）、首手/上一手/下一手/末手、撤销/清空、9/13/19 路新棋盘、导入 SGF、状态提示、候选点列表与滚动。旧复盘顶栏 `.study-topbar--review`、`.review-layout`、`.review-main`、`.review-board-area` 等已从复盘模板移除，所有既有业务 id 保留。
   - 复盘页内**没有** `.dialogue-panel`、`#chat-input`、`#composer`、`.chat-log`，不能与复盘页的大肥鱼对话；`#review-character-stage` 的 computed pointer-events 为 `auto`。点击角色按首页逻辑反应：`pointerdown` 加 `.is-pressed` 缩小（scale .94 + translateY 2px），松开移除并回弹（`.is-bouncing` 560ms `studyCharBounce` 动画），同时从 `TITLE_EMOTIONS` 随机切换一个不同于当前的表情、从 `TITLE_LINES` 随机取一句不同于上一句的短句、显示气泡（`showReviewSpeech()`：显示 3600ms、260ms 淡出后 `hidden=true`），并播放 `uiOption` 与对应语音（经 `getManifests()` + 设置里的 sound/voice 开关，可静音）；Enter/Space 等价点击。`hideReviewSpeech()`、`clearReviewCharTimers()` 挂入 `cleanupPending()`。
   - 学棋的形势/局势判断新增 `requestReviewAnalysis(type)` / `closeReviewAnalysis(renderBoard)` / `ensureReviewAnalysisPlacement()` / `bindReviewAnalysisDrag()` / `updateReviewAnalysisButtons()`：调用 KataGo `analyze`（`maxVisits:120`，形势判断 `includeOwnership:true`，带复盘初始摆子）；形势判断用 `g.localScore()` + `blackLead` 折算双方目数，显示“黑方约 X 目 · 白方约 Y 目（含贴目 … 目）”，并把 `ownership` 存到 `state.ownership`，在 `renderReviewBoard()` 对空点追加 `.review-own-dot.review-own-dot--b|w`（|v|≥0.18，越确定越深）；局势判断显示黑/白胜率、隐藏目数并清除归属点。判断窗沿用全局 `.analysis-panel` 的 fixed 小窗（`state.manualPos` 会话内保留），标题栏可拖动、不挤压棋盘，Escape/× 可关闭并清点；棋盘/导航变化时清除旧判断并重绘。相关私有状态：`manualSeq/manualBusy/manualType/manualPos/ownership`。
   - `study.css` 末尾新增 v0.5.1 覆盖段：`.study-view.study-review{padding-top:0}` 避免双重顶栏留白；`.study-review .game-main` 沿用对局两列（右侧 `clamp(390px,34vw,500px)`）；角色 stage `flex:0 0 44%`、`pointer-events:auto; cursor:pointer`；`.review-side` 独立滚动；`.review-eval` 压缩在棋盘下方；`#review-analysis-close` 独立关闭按钮样式；`.review-own-dot` 层级位于棋子与候选标记之下；`#review-speech-text`、`.study-speech-bubble` 动画与按压/回弹样式。
3. **学棋入口直接提供「打开棋谱 / 新建棋谱」**
   - `showMenu()` 只保留两个 `.study-menu-entry`：`#btn-study-open`「打开棋谱」、`#btn-study-new`「新建棋谱」，另有隐藏 `#study-open-input[type=file]`；旧 `#btn-study-sgf` 已删除。点“打开棋谱”即触发文件选择框，`change` 时同步 `readFileText` → `parseSgfText` → `nameFromSgf` → `enterReview(record,'menu')`，选中 `.sgf` 后立即进入复盘并写 `#review-status`/toast；解析失败留在菜单并提示原因。点“新建棋谱”直接进入 19 路空盘复盘（可在侧栏切换 9/13 路）。“我的棋谱”列表仍可点击记录进入复盘。

### 验证
- 开发版完整 Electron e2e：**161/161 通过**（`test-results/v051-dev-final-log.txt`，33 张截图 `test-results/v051-dev-final/`）。新增覆盖：首页 5 行顺序/结构/字体/位置；保存退出后 `listRecords()` 新增 `source:'game'`、`moves.length === savedMoveNumber`、`result===null`；学棋入口两项、打开棋谱直接进入 9 路复盘、新建棋谱直接进入 19 路；对局同款全屏背景、角色可点击无聊天控件、旧顶栏/旧布局不存在、胜率条在棋盘下方、侧栏滚动；角色按压态/点击换表情+气泡/约 4 秒自动消失；形势判断领先目数+双方目数+归属点、固定悬浮不挤棋盘、可拖动、关闭清点；局势判断只显示胜率且无归属点、Escape 关闭。旧流程全部保留；因保存退出新增一条记录，相关记录数量断言整体 +1（最终 4 条→导入 5 条→删除 4 条）。
- 单测 `node --test test/unit`：**108/108 通过**；KataGo 冒烟 **PASS**；DeepSeek mock **PASS**；资产检查 `scripts/check-assets.py`：**134 项通过**。
- 打包版核心 `DafeiyuGo-core.exe --smoke-test`：**161/161 通过**（`test-results/v051-pack-log.txt`，33 张截图 `test-results/v051-pack/`；核心文件版本 0.5.1.0）。
- 启动器强制 `ELECTRON_RUN_AS_NODE=1`：`大肥鱼GO.exe --smoke-test` 成功拉起核心并完成 33 张流程截图（`test-results/v051-wrapper/`；启动器无控制台，未逐项捕获 stdout；进程退出码 0）。
- 安装包 `DaFeiYuGO-0.5.1-setup.exe`：向导窗口可打开（标题“安装 大肥鱼GO”，文件版本 0.5.1.0）；静默安装到临时目录退出码 0，核心文件版本 0.5.1.0、桌面/开始菜单快捷方式与 HKCU 卸载项齐全；安装后的核心 e2e **161/161 通过**（`test-results/v051-installed-log.txt`，33 张截图 `test-results/v051-installed-shots/`）；静默卸载退出码 0，安装目录、桌面/开始菜单快捷方式与卸载注册表项全部清除。

### 文件哈希与产物
- `deliverables/DaFeiYuGO-0.5.1-win-x64/`：
  - 启动器 `大肥鱼GO.exe` 131,072 B，sha256 `436DBC85A751EC2A14562BDDADF8D6165343E9249068CCC8EFDA61FEDB705A6D`
  - 核心 `DafeiyuGo-core.exe` 186,416,128 B，sha256 `7E65F87B66C691C2540B91AFDAE300426A43BDD4A39C25E420DCAC510BEAB631`，文件版本 0.5.1.0、产品名“大肥鱼GO”
- `deliverables/DaFeiYuGO-0.5.1-setup.exe`：183,609,884 B，sha256 `AD083967A6FDB32C44ED075648E90D9748F91AFA961775D68A8B5412DB9AD3B7`，文件版本 0.5.1.0（由 `scripts/build-installer.nsi` + 缓存 makensis 3.0.4.1 编译）。
- 交付目录：新增 v0.5.1 免安装文件夹、安装包与 `DaFeiYuGO-0.5.1-交付说明.txt`；保留原有 v0.2.0 / v0.3.0 / v0.4.0 / v0.5.0 文件夹及 v0.5.0 安装包/说明（v0.5.0 的 `app.asar` 被运行中的用户实例/宿主进程占用，未移动或删除，避免部分移动损坏）。三个旧隐藏占位目录（`DaFeiYuGO-0.2.0-win-x64-fixed`、`DaFeiYuGO-0.4.0-win-x64-portable`、`DaFeiYuGo-1.0.0-win-x64`）仍为隐藏+系统属性，不属于交付版本。旧归档仍在 `test-results/_old-deliverables-20261218/`。

## v0.5.0 — 2026-12-18（可拖动判断窗与双方目数、交付整理与安装包、首页顶栏、字体回退、速度调整、认输/数子提议、确认认输修复、学棋复盘、我的棋谱）

基于已打标签的 `v0.4.0`（提交 `ca63e3b`）新建分支 `v0.5-dev`，按用户本轮 9 条要求实现。说明：用户称本轮为“v0.4 版本更新”，但上一批 8 条已作为 `v0.4.0` 交付并打标签，因此本轮交付版本号定为 **v0.5.0**（未改动历史标签）。

### 主要改动（对应 9 条）
1. **形势/局势判断统一为可拖动悬浮窗 + 双方目数**：`src/renderer/app.js` 新增 `clampAnalysisPos / ensureAnalysisPlacement / bindAnalysisDrag`，`#analysis-panel` 用 `position:fixed` 悬浮，拖动 `.analysis-head` 移动、`state.analysisPos` 在会话内保持，窗口 resize 重新夹取；打开/关闭互不影响棋盘尺寸。`requestAnalysis('position')` 用 `g.localScore()` + KataGo `blackLead` 计算双方估算目数并显示在 `#analysis-territory`（“黑方约 X 目 · 白方约 Y 目（含贴目 …）”）；`situation` 只显示胜率且隐藏目数行。CSS 恢复悬浮窗口样式并保留 v0.4 的归属小点。
2. **交付目录整理与安装包**：`deliverables/` 清理为每个免安装版本唯一文件夹（0.2.0 保留已验证修复版内容并去掉 `-fixed`；去掉重复的 `DaFeiYuGO-0.4.0-win-x64-portable` 嵌套目录、遗留 `DaFeiYuGo-1.0.0-win-x64`、全部 zip、旧安装包与旧交付说明）。新增 `scripts/build-installer.nsi`：最小 NSIS 安装向导（MUI2，用户目录安装、可选目录、桌面/开始菜单快捷方式、卸载注册表项），用缓存 makensis 3.0.4.1 编译；绕开旧 electron-builder NSIS 模板的 System 插件瞬态 `0xC0000005`。本轮验证了安装向导窗口可打开、静默安装/卸载与快捷方式/注册表清理。
3. **首页顶栏融入背景**：`applyWindowChrome()` 对 `title`/`study` 屏幕切换 `body.is-chrome-minimal`；CSS 在首页、学棋/我的棋谱/复盘页隐藏 `.app-titlebar-brand` 并右对齐窗口按钮，背景从窗口顶端铺满；对局页仍保留透明品牌顶栏。
4. **字体恢复 v0.3**：`cc93c12` 恢复 `assets/fonts/`（LXGW WenKai Regular + Medium 重命名 Bold、Ma Shan Zheng）与许可/README；`scripts/check-assets.py`、`scripts/download-fonts.py` 回到 v0.3 内容。`styles.css` 顶部 `@font-face` 与 `--font-body/--font-display/--font-num` 恢复为霞鹜文楷/马善政；资源检查 134 项通过。
5. **落子速度**：`AI_DELAY` 与设置页文案改为 人类 1000–5000ms（默认）、长考 3000–10000ms、即时 0；标题/设置/入门测试同步更新。
6. **大肥鱼申请认输/数子 + 玩家申请数子**：
   - 后端 `2e41329` 在 `dialogue.js` 新增 `ai_resign_request / ai_count_request / count_agree / count_refuse` 四类 reaction 事件及本地 Q/成熟×难度台词、DeepSeek 提示词/校验；`test/unit/backend-dialogue-v05.test.js` 覆盖。
   - `app.js` 新增 `countDecision()`（AI 胜率 ≥0.88 或 ≤0.12，或目数差 ≥ 19 路 10 / 13 路 7 / 9 路 4.5 目即同意），`fetchProposalLine/presentProposal/maybeAiProposal/acceptProposal/declineProposal/requestCount/finishByCountingWithStats`。AI 胜率 ≤8%（认输）或 ≥90%（数子）、最少 7/10/16 手后按 35% 概率提出；`requestPreEval` 中调用 `maybeAiProposal`。棋盘上方 `#proposal-bar` 显示台词与“同意认输/再下下”或“同意数子/继续下”；提议期间锁住落子/停一手/数子按钮。`#btn-count`「申请数子」调用 KataGo `maxVisits:80` 现场判断并回台词，同意即数子结算。`invalidateAsync()` 清零 proposal 状态，`getState()` 暴露 `proposal/proposalBusy/countRequestBusy/aiProposalAsked`，新增测试钩子 `countDecisionForTest/debugForceProposal`。
7. **修复确认认输**：`bindGlobalEvents` 原 `const confirmResign = $('btn-confirm-resign'); ... addEventListener('click', confirmResign)` 局部变量遮蔽函数；改为 `confirmResignBtn` + `() => { confirmResign(); }`。e2e 实际点击确认并断言结果层出现。
8. **和大肥鱼学棋 / 棋谱复盘**：新增 `src/main/sgf.js`（UMD `parseSgf/toSgf`，`0fa6140`）与 `src/renderer/study.js`、`study.css`。`app.js` 增加 `openStudyRoot/exitStudyRoot`，首页第二行 `#btn-landing-study`；学棋菜单只有「棋谱」入口；复盘页可自下子（GoGame 规则：提子/禁入点/黑白交替）、9/13/19 路新棋盘、撤销/清空/首手/上一手/下一手/末手、导入 SGF（含 AB/AW 初始摆子/贴目/大小）、保存到我的棋谱；每次变化 260ms 防抖调用 `window.dafeiyu.analyze(maxVisits:80)`，显示前 5 个非 pass 候选标记（颜色透明度随候选胜率）与侧栏列表，实时黑/白胜率条、领先目数、分析状态/错误；`DafeiyuStudy.open({view:'menu'|'records',onExit})/close()`。
9. **保存棋谱 / 我的棋谱**：`storage.js` 新增 records 存取（`records.json`，上限 300 条、字段清洗、原子写、损坏容错），`main.js/preload.js` 新增 `records:list/save/get/delete` IPC（`0fa6140`）；`app.js` 结果层新增 `#btn-save-record`「保存棋谱」调用 `saveCurrentGameRecord()`，保存 `source:'game'`、moves/initialStones/result；首页第三行 `#btn-landing-records` 打开「我的棋谱」，列表显示来源标签/路数/手数/时间，支持导入外部 SGF、点击进入复盘、两次点击删除；复盘保存记录可回溯。

### 验证
- 开发版模块单测：**108/108 通过**（`node --test test/unit`，含 v0.5 新增 SGF/records/dialogue 测试）；KataGo 冒烟 PASS；DeepSeek mock PASS；资产检查 **134 项通过**。
- 开发版完整 Electron e2e：**142/142 通过**（`test-results/v05-dev-final-log.txt`，截图 `test-results/v05-dev-final/`）。新增覆盖：可拖动判断窗/不挤棋盘/形势判断双方目数；确认认输实际点击；申请数子判定与早盘真实 KataGo 拒绝；AI 认输/数子提议提示条与拒绝、同意数子→结果层→保存棋谱；学棋菜单单一入口；19 路真实分析、自下子/撤销/前后手、9 路新棋盘、13 路含初始摆子 SGF 导入、候选点/实时胜率/颜色深浅随胜率；我的棋谱列表/点开进复盘/导入外部 SGF/删除。
- 打包版核心 `DafeiyuGo-core.exe --smoke-test`：**142/142 通过**（`test-results/v05-pack-log.txt`，截图 `test-results/v05-pack/`，打包核心版本 0.5.0.0）。
- 打包启动器强制 `ELECTRON_RUN_AS_NODE=1`：`大肥鱼GO.exe --smoke-test` 成功清除环境、拉起核心并跑完 28 张流程截图（`test-results/v05-wrapper/`，含新增学棋/复盘/我的棋谱流程；启动器无控制台，未捕获逐项 stdout 日志）。
- 安装包：`DaFeiYuGO-0.5.0-setup.exe` 安装向导窗口可打开（标题“安装 大肥鱼GO”，文件版本 0.5.0.0）；静默安装到 `test-results/v05-installed2` 退出码 0，文件/快捷方式/卸载项齐全；安装后的核心执行 e2e **142/142 通过**（`test-results/v05-installed-log.txt`，28 图 `test-results/v05-installed/`）；静默卸载后安装目录、桌面快捷方式、开始菜单目录、HKCU 卸载项在 2 秒内全部清除。

### 文件哈希与产物
- `deliverables/DaFeiYuGO-0.5.0-win-x64/`：
  - 启动器 `大肥鱼GO.exe` 131,072 B，sha256 `70FAFD8A2654E598ED95C2C1D584248466721E06A87743F4271EFA1D4320758B`
  - 核心 `DafeiyuGo-core.exe` 186,416,128 B，sha256 `801D44114A54D085884A62904AAC92363B6067D63D6E7AF1C58872BA5FF9C963`，文件版本 0.5.0.0、产品名“大肥鱼GO”
- `deliverables/DaFeiYuGO-0.5.0-setup.exe`：183,643,881 B，sha256 `B48CDDA4E7083C3409F5D70337A230A12CE31B475CCC6407E8341C41DCA30EB7`（最小 NSIS 脚本编译；安装后 e2e 142/142，卸载清理通过）。
- 交付目录清理：旧 zip、旧安装包、旧交付说明、`DaFeiYuGO-0.4.0-win-x64-portable` 嵌套重复目录、`DaFeiYuGo-1.0.0-win-x64` 遗留目录与原 v0.2 未修复版本已移入 `test-results/_old-deliverables-20261218/`；v0.2.0 唯一目录已用归档的 fixed 便携包重新完整恢复（93 个文件，核心 sha256 前 16 位 `1D65E83201C8200E`、启动器 `BAABEB63C4D572FF`，与归档 fixed zip 逐文件哈希一致）。清理时 3 个旧占位目录（`DaFeiYuGO-0.2.0-win-x64-fixed`、`DaFeiYuGO-0.4.0-win-x64-portable`、`DaFeiYuGo-1.0.0-win-x64`）的 `app.asar` 被运行中的 DeepSeek Harness 宿主进程占用，无法移动或删除；已将它们设为隐藏+系统属性，常规资源管理器视图中不可见、不影响使用，宿主进程重启后可手动删除。最终 `deliverables/` 常规视图：`DaFeiYuGO-0.2.0-win-x64`、`0.3.0`、`0.4.0`、`0.5.0` 四个免安装文件夹 + `DaFeiYuGO-0.5.0-setup.exe`。

## v0.4.0 — 2026-12-18（落子节奏、判断条不遮棋盘、重新对局、换字与图标）

基于已打标签的 `v0.3.0`（提交 `a798847`）新建分支 `v0.4-dev`，按用户 8 条更新要求实现。

### 1) 落子速度设置（默认人类）+ 笑声降频
- `storage.js`：新增 `aiDelay` 设置（`instant | human | long`，默认 `human`），校验/持久化/`getSettings` 输出；v0.2/v0.3 旧 `settings.json` 缺该字段时自动补默认 `human`。
- 设置弹窗新增「对局」页（第 2 个标签）：**大肥鱼落子速度** 即时 / 人类（3–10 秒）/ 长考（5–20 秒），默认人类。保存后立即生效；对局中从菜单「设置」进入也默认打开「对局」页。
- `app.js`：`AI_DELAY` 映射 + `pickAiDelayMs()`（人类 3000–10000ms、长考 5000–20000ms、即时 0）；`scheduleAIMove()` 先置 `aiThinking=true` 并显示思考态，再等待随机时长后调用 KataGo；`invalidateAsync()` 调 `cancelAiDelay()` 取消等待（保存/不保存退出、认输、重新对局、新局等不会残留旧 AI 落子）。`handleResign` 不再因 `aiThinking` 拒绝打开认输确认，确认后 `finishGame` 取消等待。`getState` 增加 `aiDelay/aiDelayPlannedMs/aiDelayPending/voiceStats`。
- 笑声：`playVoice(emotion, opts)` 中「happy/smirk/greeting/holding」归为笑的语音；`fireReaction` 的常规对局反应传 `{routine:true}`，直接跳过笑的语音（其它情绪仍发声）；非 routine 的笑声全局 15 秒冷却，最多偶尔笑一次。`voiceStats` 记录 `laughPlayed/otherPlayed/routineLaughSkipped`；测试钩子 `isRoutineLaughSkipped()`。

### 2) 形势/局势判断不再遮棋盘
- `#analysis-panel` 从 `.board-column` 末尾（原 `position:absolute; top:46px; right:6px` 悬浮右上、会盖住棋盘）移到 `.board-head` 与 `.board-shell` 之间；v0.4 样式改为 `position:relative; flex:0 0 auto; width:100%` 的流式信息条（标题+结论一行、说明一行），出现时 `.board-shell` 自动缩小让位，隐藏后恢复；不放 `pointer-events:none`，关闭按钮可点。KataGo 归属点与判断数据逻辑未变。

### 3) 对局菜单「重新对局」
- 菜单新增 `#menu-restart`（紧跟在“设置”后），按钮顺序：设置、重新对局、认输、不保存退出、保存退出、继续对局。
- `beginGame` / `continueGame` 记录 `state.gameConfig`（本局棋盘、让子方/子数、模式；continue 时从存档恢复）。`restartGameFromMenu()`：取消当前异步/等待与判断、清掉旧存档和状态；非猜先按原棋盘/执色/让子设置 + **当前难度**直接 `beginGame(makeConfig({}))`；猜先则清档回 `title-setup` 并调用 `openNigiriModal()`，重新猜先后开新局。`getState.gameConfig` 可查。

### 4) 字体换新（减少 AI/古风感）
- 删除 `assets/fonts/` 中霞鹜文楷（LXGWWenKai Regular/Bold）与马善政楷体（MaShanZheng）及对应 OFL；新增 **得意黑 Smiley Sans** `SmileySans-Oblique.ttf`（v2.0.1，2,629,764 字节，OFL）与 **Noto Sans SC** 可变字体 `NotoSansSC-VF.ttf`（17,772,300 字节，OFL，100–900 字重），许可 `OFL-SmileySans.txt`、`OFL-NotoSansSC.txt`。
- `styles.css` 顶部 `@font-face/--font-body/--font-display/--font-num` 改为 Noto Sans SC（正文/界面）+ Smiley Sans（标题/大字/主按钮）；v0.4 段重新调整标题字号（`clamp(68px,9vw,124px)`）、着陆按钮字族与间距、标题/分析/设置/对局菜单标题字距，去掉书法笔触感。
- `scripts/check-assets.py` 字体校验改为新字体/新许可（130 项全过）；`scripts/download-fonts.py` 改为下载 Smiley Sans release zip（提取 TTF）+ Noto Sans SC raw 分块 + 两份 OFL；`assets/fonts/README.md` 重写。字体用 `document.fonts.check` 实测已加载。

### 5) 顶栏透明融入背景
- 设置 `--titlebar-h:38px`（全屏 0）；`.app-titlebar` 去掉背景渐变、下边框与阴影（`background:transparent; border:0; box-shadow:none`），品牌与窗口按钮加文字/图标阴影保证可读；`.screen` 从 `top:var(--titlebar-h)` 改为 `top:0` 铺满，`.title-main` 与 `.game-main` 用 `padding-top: calc(var(--titlebar-h) + …)` 保留内容位置；背景图/背景滤镜延伸到顶栏后面。对局菜单黑底也铺到顶栏后（`inset:0; padding-top:var(--titlebar-h)`）。e2e 断言计算样式透明、screen top=0、背景图 top=0 覆盖整屏。

### 6) 打包 exe 图标与版本信息
- 保留 `signAndEditExecutable:false`（避免 winCodeSign 在线下载不稳定），新增顶层 `build.afterPack: "scripts/after-pack.js"`；脚本用随项目的 `scripts/tools/rcedit-x64.exe`（rcedit，MIT，`rcedit-LICENSE.txt`）给 `appOutDir/大肥鱼GO.exe` 写入 `assets/icons/icon.ico` 以及版本信息（ProductName/FileDescription/CompanyName=大肥鱼GO，FileVersion/ProductVersion=0.4.0.0，OriginalFilename=大肥鱼GO.exe，LegalCopyright 等），并在 exe 刚打包后被短时占用时重试（`Unable to commit changes` 重试，12×700ms）。
- afterPack 同时作用于免安装构建与 NSIS 构建：免安装版随后把已写图标的 exe 重命名为 `DafeiyuGo-core.exe`；NSIS 安装包内嵌的 `大肥鱼GO.exe` 也带图标/版本信息。启动器由 `build-launcher.ps1` 用同一 `icon.ico` 编译；NSIS 安装程序继续用 `installerIcon`。
- 验证：`(Get-Item ...).VersionInfo` 产品名/公司/描述均为大肥鱼GO、版本 0.4.0.0；`Icon.ExtractAssociatedIcon` 提取的 32×32 图标与启动器/应用图标哈希一致（PNG sha256 E1BF8E89…）。安装后的 `大肥鱼GO.exe` 同样验证。

### 7) 去掉装饰性小字/水印
- `index.html` 删除：标题栏 `<div class="app-titlebar-hint">手谈与闲话</div>`、起始页 `.title-eyebrow`（“手谈 · 闲话 · 一局棋”）与 `.title-sub`（“摆开一局棋，听她说说这一手的好与坏。”）、标题区 `.title-brush`（“手谈”）、设置侧栏 `.tabs-foot`（“鱼 手谈与闲话”）、对局菜单 `.game-menu-kicker`（“大肥鱼GO · 对局暂停”）与角色名下的 `DAFEIYU`。
- 对局菜单标题从“先歇一口气？”改为“对局暂停”；设置侧栏标签改为「模型供应商 / 对局 / 图像 / 声音 / 关于」；关于页导语由抒情句改为“大肥鱼GO 的版本、素材与引擎信息。”；起始页仅保留“大肥鱼GO”标题与三个文字菜单按钮。e2e 检查首页/设置/对局/菜单无这些装饰文字。

### 8) Q版/成熟版只在设置修改
- `#title-setup` 移除 `#opt-form` 形态整行；`renderTitle/bindTitleOptions/toggleForm` 中的 `opt-form`、`form-toggle-text`、`btn-form-toggle` 逻辑移除（旧元素已不存在，`renderHud` 原本 null-safe）。
- 设置 → 对局新增「大肥鱼形态」`#opt-form-settings`（`data-settings-form=q|mature`）；选择先写入 `state.draft.form`，点「保存设置」后落盘并立即应用（标题页角色/对局头像同步；对局中也会更新），关闭/取消不生效。`initialDraft()` 统一管理设置草稿。`saveSettingsFromModal` 保存期间保留当前对局的 `boardSize/difficulty/colorMode/handicapGiver/handicapCount`，避免设置写回覆盖续局状态（form/aiDelay 则取新值）。
- 形态改为全局设置（`state.form`）：`beginGame` 不再接收/覆盖 `cfg.form`，`continueGame` 不再从旧存档恢复 `saved.form`（旧存档 `form` 字段仍写入但不再生效）；旧页面/对局内均不显示形态文字，只有设置面板里有选择器。测试迁移：v0.4 e2e 在起始页设置里切换为成熟版并保存，随后开局/续局/暂停菜单/猜先重开全程无形态文字；设置里改形态需保存确认。

### v0.4 测试与实跑验证
- `node --test test/unit`：**88 pass / 0 fail**（`backend-storage.test.js` 的默认/保存/非法值断言加入 `aiDelay`）。
- `node scripts/run-electron.js --smoke-test`（开发版）：**ALL 90 CHECKS PASSED**（`test-results/v04-dev-final-log.txt`、16 张截图 `test-results/v04-dev-final/`）。新增覆盖：透明顶栏、新字体加载、无装饰小字、设置「对局」页与草稿保存、形态移入设置、默认人类速度真实等待（plan 3000–10000ms 且 1.3s 内 AI 未落子）、笑声 routine 跳过/全局冷却、判断条不与棋盘重叠（形势与局势各一次）、游戏内设置打开「对局」页、重新对局（普通局与猜先局）、nigiri 重开清档/重新猜先等。
- 打包版（免安装）核心 `DafeiyuGo-core.exe --smoke-test`：**ALL 90 CHECKS PASSED**（`test-results/v04-pack-log.txt`、16 张截图 `test-results/v04-pack/`）。
- 启动器：在强制 `ELECTRON_RUN_AS_NODE=1` 环境下运行 `大肥鱼GO.exe --smoke-test`，正常退出并生成 16 张截图（`test-results/v04-wrapper/`）。
- NSIS：安装包 `deliverables\DaFeiYuGO-0.4.0-setup.exe` 首次在构建后立即静默安装同样遇到一次瞬态 NSIS System.dll `0xC0000005`；换新临时目录重跑同一安装包 **exit 0** → 桌面/开始菜单快捷方式存在 → 安装后 `大肥鱼GO.exe` 版本信息=大肥鱼GO / 0.4.0.0，图标哈希与启动器一致 → `--smoke-test` **ALL 90 CHECKS PASSED**（`test-results/v04-installed-log.txt`、16 张截图）→ 静默卸载 exit 0、文件残留 0、快捷方式/卸载项清除（记录 `test-results/v04-install-dir.txt`）。
- 构造与哈希（`dist-v040` / `dist-nsis-v040`）：
  - `deliverables\DaFeiYuGO-0.4.0-win-x64\`：启动器 `大肥鱼GO.exe` 131,072 B sha256 `A3BDD576BEEA50B273A600C109611B4946CF25CB60E190F582D14D694F0D8592`；核心 `DafeiyuGo-core.exe` 186,416,128 B sha256 `6F5DD65E1009D9CA40304E6CAA75D04E483BF1424D13AC663E90D642D4C6FBF3`。
  - `deliverables\DaFeiYuGO-0.4.0-win-x64-portable.zip`：213,313,196 B，93 条目，sha256 `D9F6F422C1D15BEC95739E45268944E23411E67402FCF410F3492DEA8F9004D9`。
  - `deliverables\DaFeiYuGO-0.4.0-setup.exe`：175,177,712 B，sha256 `2C3C47BE3A8E22A2245FE11CF956D2D6A38AA20ACE5FF2F7051F28D13C6FA518`。
- 真实 DeepSeek 未新增调用（v0.4 后端提示词/状态机未改动；沿用 v0.3 的 6/7 复测结果）。

### v0.4 已知限制 / 未逐项覆盖
- e2e 只实际跑了默认「人类」速度；「即时」「长考」的分支由同一 `pickAiDelayMs` 映射与存储单测覆盖，未分别做整局 e2e。
- 人类/长考等待期间沿用 `aiThinking` 锁定棋盘与聊天输入（与 AI 正在计算时一致）；菜单仍可打开、设置、认输、保存/不保存退出或重新对局，退出/重开时取消等待。
- 重新对局丢弃当前进度，不弹确认（与“不保存退出”一致的设计）；猜先局会回到开局设置子页并弹出猜先弹窗，而不是直接沿用旧执色。难度取当前值而非本局开局值。
- 字体：Smiley Sans 是得意黑仅有的 Oblique 字形，界面正文用 Noto Sans SC；字体体积较 v0.3 减小约 37MB（两个旧文楷 25.9/25.8MB + 马善政 5.86MB 被替换成一个可变 Noto 17.8MB + 一个得意黑 2.6MB）。未逐一检查所有生僻字（常用界面/聊天已检查）；未做真实用户审美验收。
- 自绘标题栏拖动/双击最大化/边缘缩放/全屏切换仍未做自动化 e2e；13/19 路整局、AI 主动悔棋 UI 协商未重跑。
- 首次 NSIS 静默安装的瞬态 0xC0000005 仍出现一次（重跑成功）；安装包未签名，Windows 仍可能 SmartScreen 提示。
- 音频只做格式/清单/引用校验（同 v0.3），未人工听感验收；笑声“降频”通过跳过常规反应笑声与 15 秒冷却实现，未更改语音素材本身。
- 第一阶段 electron-builder `signAndEditExecutable:true` 尝试因本机无法访问 GitHub 的 winCodeSign-2.6.0.7z 失败，改用 `afterPack` + 本地 `rcedit-x64.exe`；rcedit 无法签数字签名，只写图标/版本资源。

---

## v0.3.0 — 2026-12-17（自然台词、全屏融入式界面、对局菜单与新音频）

v0.2.0 已先提交 Git 并打标签 `v0.2.0`（提交 `914fa94`），随后在 `v0.3-dev` 分支完成本版本。用户 12 条需求逐项落地：

### 1) 台词自然化：不再无端“被夸”、不再每句索要夸奖
- `dialogue.js`：reaction/chat 提示词与本地兜底加入“事实边界”——只有玩家明确说过/夸过才算，`recentLines` 仅用于避免重复，不得当作玩家行为；新增后置校验（`PRAISE_CLAIM` / `PRAISE_REQUEST` 检测），模型凭空声称被夸或索要夸奖时自动改用本地台词。
- 本地兜底与提示词删除“快夸我/先夸我一句”式表达；ai_good 本地台词改为自然自评；玩家主动夸奖时只道谢，不继续索要。悔棋协商中的“先哄一哄”仍保留（属于玩家主动请求悔棋时的条件，不是每句索夸）。

### 2) 听得懂吃子威胁 + 太久没落子的提醒
- `chat` 优先回应玩家最新一句；本地意图 `analyzePlayerMessage` 新增 `threatWarning`（吃/提/断/围/征/杀/紧气/收气 + 目标），回复结合棋盘/威胁，不再问“你打算下哪里”；提示词要求威胁/提子时直面回应。
- 新增 reaction 事件 `idle_nudge`：`EVENTS`、本地分形态/难度多句、提示词、mock 全支持；该事件 `wantsUndo` 恒 false。
- 渲染层 `idleAllowed()` / `scheduleIdleReminder()` / `clearIdleReminder()`：轮到玩家 45 秒无操作时触发 `idle_nudge` 反应（toast/短音 + 气泡/聊天），玩家操作、AI 思考、聊天、分析、菜单、设置、终局时暂停/重置；`getState().idleArmed` 可测。

### 3) 对局背景全屏 + 大肥鱼融入背景
- `.game-bg` 不再模糊/压暗重滤，`.game-veil` 改为轻遮罩，整屏显示棋室背景；`#stage-bg` 等局部小背景从 DOM 移除。
- `.character-stage` 去边框/圆角/底色/阴影/裁剪；`.character-wrap` 扩到 `-16px/-18px`，立绘宽 108% / 高 112% 自底部对齐；气泡改为圆角「对话气泡」并加尾巴；状态切换有轻微入场动画。

### 4) 形势判断显示占领范围
- `requestAnalysis('position')` 向 KataGo 传 `includeOwnership:true`（后端 `analyze` 原本已支持 `ownership/ownershipStdev` 透传）。
- 新增 `#board-ownership` 覆盖层与 `.ownership-dot--b/--w`：只在空交叉点画小圆点（黑=黑方归属、白=白方归属），透明度与大小随 `|ownership|` 变化，不遮棋子；关闭判断/新落子/悔棋/新局时自动清除。已用真实引擎探针确认 ownership 为黑方视角（正=黑，行序 y*size+x）。

### 5) 对局菜单：左上三横线 + 黑底开屏式全屏层
- 删除对局旧顶栏（新对局/引擎/DeepSeek/设置）与棋盘上的认输按钮；左上 `#btn-menu`（三条横线）打开 `#game-menu`：黑底、logo、巨大水印、渐入动画（开屏风格）。
- 菜单含：设置（打开设置弹窗）、认输（沿用二次确认弹窗）、中途修改难度（5 档，立即生效并写设置/存档，下一手起按新难度走）、不保存退出（清档回起始页，继续上局禁用）、保存退出（存档回起始页，可继续上局）、继续对局（关闭）。Esc 可关闭。

### 6) 首页起始页 + 对局设置子页
- 起始页默认只显示大标题与文字按钮「与大肥鱼对局 / 设置 / 退出」；「与大肥鱼对局」进入 `#title-setup` 子页（原开局帖，含 9/13/19 路、5 档难度、执色/猜先/让子、形态、开始/继续）；左上返回按钮回起始页。
- 去掉右上角设置与整条旧标题顶栏；版本/测试版本/作者QQ/规则信息移到底部 `.title-footer-v03` 并居中；版本号升为 0.3.0（package/lock/开屏/关于）。

### 7) 首页点击大肥鱼互动
- 默认不显示气泡；点击 `#title-character-img`：按下 `is-pressed` 缩小、松开 `is-bouncing` 回弹，随机切换 7 种表情与 12 条本地短句（`TITLE_LINES`），显示圆角气泡 3.6 秒后自动淡出隐藏；支持键盘 Enter/Space；点击音效 `uiOption` + 对应语音。
- 首页与菜单文字全部 `user-select:none`（含标题、按钮、页脚），满足“鼠标拖动不能选中”。

### 8) 新音效与语音
- 接入用户素材（C:\...\goniang\音效）：8 个少女反应 WAV（惊讶×2、高兴×2、伤心×2、害怕×2）映射为 8 类语音（greeting/happy/smirk/coquettish/surprised/pout/thinking/holding），1 个真实围棋落子声用于黑白子；**弃用旧 SAPI 合成女声**并移除旧 16 个 `voice-*.wav`。
- 重新合成清脆音效：`ui-option.wav`（新增，选项点击）、更短促的 `ui-click.wav`、`capture.wav`、`ui-open.wav`、`undo.wav`、`notify.wav`、`win.wav`、`lose.wav`；`manifest.json` effects 10 键、voices 8 类。脚本 `scripts/prepare-audio-v03.py`，说明/署名在 `assets/sounds/README.md`、`ATTRIBUTION-v0.3.md`（効果音ラボ、Pocket Sound）；`scripts/check-assets.py` 同步适配。

### 9) 首页文本不可选中
- `.screen-title, .screen-title *` 与 `.app-titlebar`、`.game-menu` 禁用选择；聊天记录/输入框不受影响。

### 10) 去掉 Windows 原生顶栏，自绘标题栏
- 主进程 `win.frame` 恒为 `false`（window/frameless 一致）；全屏仍走 fullscreen。`window:apply` 不再重建窗口，按需切全屏/设内容尺寸。
- 顶部固定 `#app-titlebar`（38px，`-webkit-app-region: drag`）：左 logo+大肥鱼GO，中淡色“手谈与闲话”，右自绘最小化/最大化/关闭；`body.is-fullscreen` 时隐藏。所有 `.screen` 从标题栏下方铺满；Toast 移到标题栏中央空白处。

### 11) 去“海边”残留 + 分清谁悔棋
- `dialogue.js` 全部本地台词、人设、知识块、chat 提示词不再含“海边/海景棋室”等旧称，并明文禁止模型提及；重启后真实 DeepSeek 复测确认回复只称“棋室”。
- chat 提示词写明：玩家=人类、大肥鱼=AI 及各自执色；`pending='ai_request'` 是**大肥鱼请求玩家允许大肥鱼悔棋**（玩家才有权 accept/decline），`pending='player_request'` 是**玩家请求大肥鱼允许玩家悔棋**（大肥鱼决定，可 accept/decline/hold）。本地状态机方向不变；mock 与真实复测均校验了两种请求下的决策方向。
- 真实 DeepSeek（旧 Key 隔离副本，不打印 Key）v0.3 复测：greeting / 无玩家夸奖时的 player_good / “你是谁” / “我要提你的子了” / 玩家允许大肥鱼悔棋 / 玩家求悔棋并夸她 等 6 类均 `source=deepseek`，无“海边”、无凭空被夸、无索夸；方向语义正确（如 `ai_request` 下玩家答应 → `accept_ai_undo`，`player_request` 下玩家哄夸 → `accept_player_undo`）。`idle_nudge` 两次真实复测均回退（先 JSON 截断、后返回空内容；已把该事件 `maxTokens` 180→260），最终由本地 idle_nudge 多句台词兜底，提醒功能与自然度不受影响。

### 12) 右上角表情文字移除
- `#emotion-label` 从 DOM 删除，立绘仍随情绪变化；`.stage-top` 只保留角色名。

### v0.3 测试与验证
- `node --test test/unit`：**88 pass / 0 fail**（新增 `backend-dialogue-v03.test.js` 等）。
- `node test/deepseek-mock.js`：PASS（25 次请求，提示词/状态机/v0.3 断言）。
- `node test/katago-smoke.js`：PASS。
- 重写 `test/electron-smoke.js` 为 v0.3 流程，开发版实跑：**ALL 63 CHECKS PASSED**（`test-results/v03-dev-log.txt`，截图 `test-results/v03-dev/`）：开屏→起始页/页脚/不可选中/自绘标题栏→点击大肥鱼气泡/表情/自动消失→设置→对局设置子页与返回→对局全屏背景/无框角色/三横线→落子与 AI→归属点与清除→聊天不含海边/不说教/威胁回应→idle_nudge→菜单改难度/设置/认输/保存退出/继续/不保存退出→音频清单→无 renderer console error。
- 真实 DeepSeek v0.3 提示词复测（隔离 Key 副本）：结果见上；`GO_KNOWLEDGE`、全部本地兜底与提示词无“海边”。

### v0.3 已知限制 / 未验证
- 无边框自绘标题栏的拖动/双击最大化依赖 Chromium drag region；未做真实鼠标拖拽/缩放 e2e；窗口最大化/最小化/关闭按钮已绑定原有 IPC。
- 全屏模式会隐藏自绘标题栏，需通过对局菜单或首页「设置」切回窗口模式；未做全屏实机 e2e。
- 归属小点为 KataGo ownership 的 UI 估计（阈值 0.18），仅画空点；不是正式地盘确认；关闭判断面板会同时清除小点。
- 新增音频未做人工听感验收（格式、清单与引用文件已校验）；旧语音合成脚本仍留在 scripts 但旧 WAV 已从资产移除。
- 首页气泡、45 秒待落子提醒的真实长等待由测试钩子/同一链路验证，未实际空等 45 秒；空闲时若浏览器处于冻结状态，提醒会顺延到下一个活跃时机。

### v0.3 交付打包与实跑验证（2026-12-17）
- 免安装目录：`deliverables\DaFeiYuGO-0.3.0-win-x64\`，启动器 `大肥鱼GO.exe` 131,072 字节（sha256 `4F98EA7889446708EFD4ED5F07B090FC7A27E9B2396345234C907D83DEAA5A77`），核心 `DafeiyuGo-core.exe` 186,328,576 字节（sha256 `08EE0FD1194A77E7F9E8622020657EB9D3EB27E4A2CDAE4F1E97F3AC3C43E355`）。
- 免安装 zip：`deliverables\DaFeiYuGO-0.3.0-win-x64-portable.zip`，230,323,968 字节，93 条，sha256 `02C7F14E21F2D4824973505A9EFC1CC16F96B65E4C03E262A241E092D89704C6`；实际解压后启动器/核心哈希与目录版一致。
- 打包版核心 `DafeiyuGo-core.exe --smoke-test`：**ALL 63 CHECKS PASSED**（`test-results\v03-pack-log.txt`、`test-results\v03-pack\`）。打包版启动器在强制 `ELECTRON_RUN_AS_NODE=1` 环境下跑 `大肥鱼GO.exe --smoke-test`：退出正常、12 张截图齐全（`test-results\v03-wrapper\`），确认启动器清环境/传参/拉起核心。
- NSIS 安装包：`deliverables\DaFeiYuGO-0.3.0-setup.exe` 190,164,694 字节，sha256 `D542C695D48C38B59A702236641A80F1729C0DC0B87E627B37843BA53BF60F39`（来自 `dist-nsis-v030`）。本机首次构建后立即安装曾遇到一次 NSIS System.dll 瞬态 `0xC0000005`（退出 -1073741819，目录未写入），改用新临时目录重新运行同一安装包即正常：静默安装退出 0 → 桌面/开始菜单快捷方式存在 → 安装后 `大肥鱼GO.exe --smoke-test` **ALL 63 CHECKS PASSED**（`test-results\v03-installed-log.txt`、`test-results\v03-installed\`）→ 静默卸载退出 0 → 文件残留 0、快捷方式删除、卸载注册表项清除。
- 交付说明：`deliverables\DaFeiYuGO-0.3.0-交付说明.txt`（含文件哈希、启动方式、12 项逐条结果、验证、音频署名、已知限制）。旧 v0.2 的 `-fixed` 目录/zip/交付说明保留未动；旧 v0.2 正在运行的窗口不受影响。

---

## v0.2.0 — 2026-12-17（产品更名「大肥鱼GO」）

本次版本按用户 9 项需求 + 临时背景需求完成整轮改版与重建。以下按主题记录「改了什么 / 涉及文件 / 验证」。

### 交付后修复：免安装版双击无法启动（v0.2.0 收尾）

- **用户反馈**：双击免安装版仍无法启动。
- **根因**：直接双击 Electron 主程序 `大肥鱼GO.exe` 时，如果启动环境（某些终端 / Agent 工具）注入了 `ELECTRON_RUN_AS_NODE=1`，Electron 会退化成 Node 运行并以退出码 0 静默结束，表现为“双击没反应、没有窗口”。（排查中另确认本机 `tar.exe -tf` 显示中文名会受控制台代码页影响，故最终 zip 改用 .NET `ZipFile` + UTF-8 生成，并已解压核对真实文件名正确。）
- **修复**：
  1. 新增 WinExe 启动器 `scripts/launcher/DafeiyuGoLauncher.cs`（编译脚本 `scripts/build-launcher.ps1`，产物约 131 KB）。启动器 `大肥鱼GO.exe` 清除 `ELECTRON_RUN_AS_NODE` 后启动同目录的 `*-core.exe`（原 Electron 主程序重命名为 `DafeiyuGo-core.exe`）；找不到核心或启动失败时弹出说明对话框。
  2. `启动大肥鱼GO.cmd` 改为跳过 `*-core.exe`，只启动启动器，避免两个实例。
  3. 便携版 zip 用 .NET `ZipFile.CreateFromDirectory(..., Encoding.UTF8)` 重新生成并验证中文文件名正确。
- **验证**：在 `ELECTRON_RUN_AS_NODE=1` 预设下启动 `大肥鱼GO.exe` 和 `启动大肥鱼GO.cmd`，均出现可见的“大肥鱼GO”窗口（核心进程组 + KataGo 正常启动，窗口数为 1）；用 .NET 读取并解压 zip，Node 实际读取到 `大肥鱼GO.exe`、`DafeiyuGo-core.exe`、`启动大肥鱼GO.cmd` 三个正确文件名。核心 exe 二进制哈希与已通过 73 项 e2e 的打包版完全一致。

### 独立验收后的修复（最终修订，2026-12-17 晚）

项目审查独立验收结论为“有条件建议交付”，所有自动测试通过，但提出以下问题；最终修订均已处理并重新打包：

- **【P1】残留“海边棋室”文案 / 模型人设**：`dialogue.js` 中两处（本地聊天“这个海边棋室的主人”、`PERSONA_CORE` 的“住在海边棋室里”）改为中性的“棋室”；新增 `test/unit/backend-wording.test.js` 回归（本地“你是谁”回复、greeting、`GO_KNOWLEDGE` 均不得含“海边”）。全 `src/` 检索“海边”已为 0 处。
- **【P2】引擎一次失败后对局卡死**：`app.js` 的 `scheduleAIMove` 在 `getMove` 失败或返回非法着法时，用 `fallbackAIMove` 随机选一个 `g.legal` 合法点（无合法点则停一手）并继续，toast 说明“引擎暂时没有回应，大肥鱼先随手应了一手”；不会再停在 AI 回合无法操作。
- **【P2】旧版设置里的 `deepseek-chat` 默认模型迁移**：`main.js` 迁移旧 `settings.json` 时，若仍是官方接口（默认 `https://api.deepseek.com` / provider=deepseek）且模型为旧默认 `deepseek-chat`，升级为 `deepseek-flash`；自定义接口/自定义模型保持不动。
- **【P3】toast 遮挡工具条 & 返回标题残留**：`.toast` 从 `top:64px` 移到 `top:6px`（顶栏空白处），`switchScreen` 统一调用 `hideToast()` 清除定时器与可见状态。
- **【P3】版本锁文件**：`package-lock.json` 顶层与 `packages[""].version` 改为 0.2.0（与 `package.json` 一致）。
- **单测**：`node --test test/unit` 更新为 **83 pass / 0 fail**；`node test/deepseek-mock.js` PASS。
- **重新打包与验证**：
  - 修复版免安装目录 `deliverables\DaFeiYuGO-0.2.0-win-x64-fixed\`：`DafeiyuGo-core.exe --smoke-test` **ALL 73 CHECKS PASSED**（`test-results/v02-fixed-log.txt`）；启动器 `大肥鱼GO.exe` 131,072 字节，sha256 `BAABEB63C4D572FF3E553FA031007B856BF06A9984B2E10898B9023927B8DEB9`；核心 sha256 `1D65E83201C8200EAB5A2FC1DE6E920B40FCCC8142B0EA2880015656627C3E03`。
  - 修复版压缩包 `deliverables\DaFeiYuGO-0.2.0-win-x64-fixed-portable.zip`：sha256 `26997B32347903F3633C558650AFC965849081D7DD2F148CEF0F4FCCF2C630CA`（.NET ZipFile + UTF-8）。
  - 修复版安装包 `deliverables\DaFeiYuGO-0.2.0-setup.exe`（来自 `dist-nsis2`）：sha256 `9339C3D5AE5397627E75050E3B11E4C387D5CAA7B99AF494085E27ED80A24244`；临时目录静默安装 → 安装后 `大肥鱼GO.exe --smoke-test` **ALL 73 CHECKS PASSED**（`test-results/v02-fixed-installed-log.txt`）→ 静默卸载成功（无残留文件、快捷方式和卸载项已清除）。
  - 说明：首次交付的 `deliverables\DaFeiYuGO-0.2.0-win-x64\`（以及同名旧 zip）是审查前构建。编辑交付时该目录的核心/asar 被用户正在运行的窗口占用，无法覆盖或重命名，因此修复版目录与 zip 以 `-fixed` 后缀存放；关闭正在运行的旧窗口后，可改用 `-fixed`，旧目录可删除。安装包已直接更新为修复版。
  - 未做的项：打包/安装后 exe 的文件版本信息与资源管理器图标仍是 Electron 默认（`signAndEditExecutable:false` 的既有限制；免安装启动器外壳已带大肥鱼图标）；引擎失败兜底仅为代码路径修复，未新增单独 e2e；旧 `deepseek-chat` 自动升级只针对“直接从未修改的 v0.1 迁移”的场景，已迁移到中间版本的老设置不会再次自动改写（可在设置里获取模型列表选新模型）。

### 1. DeepSeek 真正看懂整盘棋

- **棋盘与历史进入提示词**：`src/main/dialogue.js`
  - `normalizePosition` / `buildPositionText` 等把 `boardRows`（带列字母与行号）渲染成文本棋盘，把 `moves[]` 渲染成完整棋谱（每手含 `captures[]` 提子列表），把 `captures.{black,white,player,ai}`、`lastMove`、`lastCapture`、`initialStones` 与 `evaluation` 全部交给模型。
  - 新增 `GO_KNOWLEDGE` 围棋常识/基础定式知识块，允许并鼓励模型识别定式、提子与形势。
  - 渲染层 `buildPosition()`（`src/renderer/app.js`）每次落子、聊天、判断、终局都会构造完整 `position` 并经 IPC 送入。
- **实测**（用户真实 Key，隔离副本）：
  - 问「刚才你是不是被提了两颗子？」→ 回复中明确出现「A9、B9 就这样被你端走了……两颗呢，我心疼」。
  - 提子反应、AI 求悔棋、聊天答应悔棋、开场 4 类调用均 `source=deepseek`（5/5 成功，0.8–2.0s）。

### 2. 开场白多样化

- 去掉固定「猜先！不许偷看我手里！」。
- 后端 `DialogueService.reaction({event:'greeting'})` 按 形态 / 难度 / 开局（普通、猜先、让子、让子方）/ `opening` 参数 / 近期台词 `recentLines` 生成不同开场；本地兜底每场景多句轮换，DeepSeek 可用时由提示词约束并避开上一句。
- 渲染层每次新开局都重新请求 greeting（不再跨局缓存同一句）；开局参数通过 `opening` 传入。

### 3. 首页设置与执色扩展

- **形态不可中途改**：`#btn-form-toggle` 只在标题页 HUD 显示；进入对局后隐藏；点击「新对局」沿用首页选中的形态。e2e 断言对局中不可见并尝试修改无效。
- **执色 4 模式**：执黑 / 执白 / 猜先 / 让子。
  - 猜先：`#nigiri-modal` 显示 1–9 颗白子，单双猜对者执黑；`opening.mode='nigiri'` 带入 greeting。
  - 让子：谁让谁都可以（`#opt-handicap [data-giver=player|ai]`），2–5 子（`[data-handicap-count]`）；受让方执黑、初始黑子直接摆盘（`initialStones`），白方先行，贴 0.5 目；`opening.mode='handicap'` 带入 greeting。
  - `go-engine.js` 新增 `initialStones` 构造支持、`initialStonesGtp()`、让子/提掉初始子/撤销/计分/JSON 往返。
  - `katago.js` 分析/落子支持 `initialStones`。
  - `storage.js` 持久化 `colorMode/handicapGiver/handicapCount`。
- **5 档难度**：`relaxed` 摸鱼 / `casual` 陪练 / `friendly` 棋友 / `serious` 认真 / `master` 全力。
  - `katago.js`：`DIFFICULTY_VISITS={24,38,60,100,160}`，`DIFFICULTY_TOP_N={6,5,3,2,1}`（按访问数加权随机，master 取最优），并过滤离谱候选（胜率差 > 0.30 或目差 > 15 的候选不入池）。
  - `dialogue.js` 5 档语气差异；首页 `#opt-difficulty` 5 个按钮；`storage.js` 白名单。
- **去掉「海边」「海边棋室」字样**：标题页、设置、对局页、文案全部不再出现；e2e 检查标题/设置/对局三处 `innerText` 不含「海边」。项目内部代码/素材目录名（`04_海景棋室` 等）保留仅为路径，不出现在玩家可见文本。

### 4. 形势判断 / 局势判断

- 对局工具条新增 `#btn-position`「形势判断」与 `#btn-situation`「局势判断」（`index.html`）。
- `app.js requestAnalysis()` 调用 KataGo `analyze(maxVisits:120)`：
  - 形势判断显示「黑棋/白棋领先约 X 目」；
  - 局势判断显示「黑棋胜率 a% · 白棋胜率 b%（大肥鱼 c%）」。
  - 结果面板 `#analysis-panel` 可关闭，不改变棋局；下次落子/悔棋/新局自动清空。
- `e2e` 验证两个按钮、显示百分比/目数与 `state.analysis` 类型。

### 5. Sabaki 主题与设置分区

- 新增 5 套 Sabaki 社区主题（另保留经典木纹，共 6 套）：`woodstone` 木与石（geovens）、`cartoon` 卡通（geovens）、`subdued` 素木（Fohristiwhirl）、`baduktv` 转播棋盘（upsided）、`happy-stones` 欢乐玻璃子（upsided）。
  - 资产位于 `assets/themes/<id>/`（board.png 1024²、black/white.png 256²、LICENSE.txt），`index.json` 含 kind/board/boards/lineColor/backgroundColor/source 等；`assets/themes/ATTRIBUTION.md` 署名；生成脚本 `scripts/prepare-themes.py`。
  - 渲染层支持两种主题形态：`svg`（经典三路棋盘）与 `texture`（贴图 + 动态网格/星位）；主题影响棋盘背景、线条颜色、坐标颜色、棋子与预览。**修复**：贴图主题的 `#board-grid` 是 SVG，隐藏状态要用属性而非 `el.hidden`；`.theme-thumb` 是 button flex 子项，补 `width:100%; align-self:stretch` 后才显示缩略图。e2e 断言 `.theme-thumb` 高度 ≥ 40 且贴图网格 ≥ 10 条线。
- **设置分区**（弹窗 tab）：模型供应商 / 图像 / 声音 / 关于·引擎。
  - 供应商：`#select-provider`、`#input-api-key`、`#btn-toggle-key`、`#input-api-base`、`#input-model`、`#btn-fetch-models` 自动获取模型列表（列出并可点选）、`#models-status`、`#model-datalist`、`#btn-clear-key`、`#btn-get-key`；错误全部脱敏。
  - 图像：主题卡片 6 张（`#theme-options`）、背景卡片 8 张（`#background-options`）、窗口模式 window/fullscreen/frameless（`#opt-window-mode`）、分辨率 4 档（`#select-resolution`）。
  - 声音：`#chk-sound` 音效、`#chk-voice` 语音。
  - 关于：版本、引擎状态、API Key 获取链接、作者 QQ。
- 主进程新增 `window:apply-settings`（模式/分辨率变更；必要时重建窗口带 `?resume=1`）、无边框窗口控制、`ai:listModels`、`assets:manifests`（通过 IPC 读取素材清单，避免 `file://` fetch JSON 的 CORS 问题）。
- `storage.js` 主题/窗口/分辨率/背景白名单与 `getSettings` 输出；`preload.js` 新增对应方法。

### 6. 视觉、字体与 UI 改版

- 重写 `src/renderer/styles.css`（约 4344 行）与 `src/renderer/index.html`（约 590 行）：东方木/墨/宣纸/朱砂风格，减少常见的“AI 渐变卡片感”，增加印刷感标题、细线、纸张噪点与克制阴影。
- 全局字体改用本地字体：正文「霞鹜文楷」（`LXGWWenKai-Regular.ttf` / `LXGWWenKai-Bold.ttf`，后者实为上游 Medium 并以 700 字重绑定）、标题/大字「马善政楷体」（`MaShanZheng-Regular.ttf`）；`@font-face` 全部本地路径，无外网字体。
- 重写 `src/renderer/app.js`（约 99 KB）：三屏（开屏/标题/对局）、角色表情、聊天、设置、猜先/认输弹窗、无边框控制、判断面板、结算层、完整棋盘渲染与输入交互。

### 7. 音效与语音

- 新增 `assets/sounds/`：9 个音效（`stone-black/white` 为带木石质感的落子咔哒声、`capture`、`ui-click/open`、`undo`、`notify`、`win`、`lose`；44.1kHz / 16-bit / mono；由 `scripts/generate-sounds.py` 合成）与 16 条角色语音（8 类 × 2：greeting/happy/smirk/coquettish/surprised/pout/thinking/holding；16kHz / 16-bit；Windows SAPI Microsoft Huihui Desktop zh-CN 离线合成；脚本 `scripts/generate-voices.ps1`）；`manifest.json` 与说明 `assets/sounds/README.md`。
- 渲染层 `playEffect/playVoice/playStoneSound`；情绪→语音键映射（welcome→greeting）；设置可关闭音效 / 语音；音效/语音文件级自检通过。

### 8. 开屏

- `index.html` 新增 `#screen-splash`：纯黑底、白字「大肥鱼GO」、小 logo（`assets/icons/logo-face.png`，512² 透明，来自 Q版迎接立绘）、底部 `v0.2.0 · 测试版本 · 作者QQ：2985039856`；至少显示 1.9 秒，点击可跳过。
- 启动加载失败时显示 `#splash-error` 与 `#btn-splash-retry`。
- 打包/开发启动时标题栏、窗口标题同步为「大肥鱼GO」；`icon.ico` 沿用清洗后图标。

### 9. 文档与可维护性

- 新增本文件 `docs/CHANGELOG.md` 与 `docs/ARCHITECTURE.md`，更新 `README.md` 为 v0.2；`docs/CONTRACT.md` 追加 §10–§16 等 v0.2 契约（设置字段、IPC、payload position/opening/evaluation、UI id、资产、文档、e2e）。
- 代码内对本轮踩坑（SVG hidden、主题缩略图 flex 宽度、旧 Key 迁移的 Local State、默认模型等）做了注释与文档记录。

### 临时追加：8 张背景

- 把用户新放入的 7 张背景连同原「金色海湾」接入 `assets/backgrounds/`（8 张，1672×941）：`golden-bay` 金色海湾（默认）、`morning-sails` 晴晨白帆、`rainy-bay` 听雨海湾、`moon-lighthouse` 月下灯塔、`quiet-dojo` 棋院静午、`lotus-garden` 江南听荷、`snow-fireplace` 雪岭壁炉、`cloud-cafe` 云端夜咖；`index.json`、`storage.js` 白名单、`package.json files`、`app.js` 背景卡片与背景应用（标题/对局/角色舞台）、e2e 断言 8 张及保存生效。

### 关键缺陷修复（v0.2 集成期间）

1. **旧版 API Key 迁移后无法解密**：Chromium OSCrypt/safeStorage 的加密主密钥存于 userData 的 `Local State`，只复制 `secrets.json` 会导致 `decryptString` 失败。`main.js` 现在在 `app.whenReady()` 之前迁移，并在导入旧 secrets 时同时复制旧 `Local State`；实测旧目录副本的 35 字符 Key 可成功解密。
2. **贴图主题棋盘没有网格**：SVG 元素设置 `.hidden=false` 不生效，改用 `removeAttribute('hidden')` / `setAttribute('hidden','')`。
3. **主题卡片缩略图不显示**：`.theme-thumb` 显式 `width:100%; align-self:stretch`。
4. **默认模型与当前官方列表不符**：真实 `/models` 返回 `deepseek-flash`、`deepseek-v4-pro`，无 `deepseek-chat`；默认改为 `deepseek-flash`（storage/deepseek/main/app/UI/单测同步），设置中的获取模型列表仍可发现新模型。
5. 旧单测默认设置期望缺 `background` 字段导致 1 项失败：补齐。
6. 背景清单加载改为 IPC（`assets:manifests`），避免 `file://` fetch JSON 的兼容问题。

### v0.2 验证结果

- `node --test test/unit`：**83 pass / 0 fail**（最终修订后）。
- `node test/katago-smoke.js`：PASS（含 initialStones / 5 档 / avoidMoves / 重启）。
- `node test/deepseek-mock.js`：PASS（25 次 mock 请求，覆盖 v0.2 提示词与状态机）。
- 真实 Electron e2e（开发版）：**ALL 73 CHECKS PASSED**。日志 `test-results/v02-dev3-log.txt`，截图 `test-results/v02-dev3/`（01-splash 至 11-title-end）。
- 真实 DeepSeek（本机旧 Key 的隔离副本）：greeting / 提子反应 / AI 求悔棋 / 聊天答应悔棋 / 聊天问提子 5 次全部 `source=deepseek`；`/models` 实测 2 个模型。
- 素材自检：`scripts/check-assets.py` 122 项通过（W9）。
- 独立验收：项目审查（详见最终交付说明与 `test-results/review-v02*`）。
- 打包交付验证（2026-12-17）：
  - 免安装版 `dist-v02\win-unpacked\大肥鱼GO.exe --smoke-test`：**ALL 73 CHECKS PASSED**（截图 `test-results/v02-pack/`）；`deliverables\DaFeiYuGO-0.2.0-win-x64\` 与 `-portable.zip` 已生成；启动脚本在 `ELECTRON_RUN_AS_NODE=1` 预设下实测能拉起 5 个应用/引擎进程。
  - NSIS 安装包构建成功：`dist-nsis\DaFeiYuGO-0.2.0-setup.exe`（189,746,941 字节）；本机临时目录静默安装成功 → 安装后的 `大肥鱼GO.exe --smoke-test` **ALL 73 CHECKS PASSED**（日志 `test-results/v02-installed-log.txt`，截图 `test-results/v02-installed/`）→ 静默卸载成功（快捷方式和卸载注册表项已清除）→ 已复制到 `deliverables\DaFeiYuGO-0.2.0-setup.exe`。
  - 说明：v0.1 时 NSIS 曾因 winCodeSign 符号链接失败/强制关闭签名编辑后启动崩溃；v0.2 在 `signAndEditExecutable:false` 下构建成功且安装运行正常。安装包未做数字签名。

### v0.2 已知限制 / 未完成

- 应用内暂不提供“从文件导入旧数据”的可视化入口，迁移自动在首次启动进行；若旧目录被删除或 `Local State` 缺失，旧 Key 将无法解密（设置里重新填写即可）。
- 音效/语音未做真实人工听感验收；语音为本地 SAPI 合成。
- 13/19 路实际鼠标全流程、AI 主动发起悔棋后的快捷回复 UI 全流程、无边框/全屏真实重建、旧 v0.1 真实存档继续仅做了代码/结构验证或局部 e2e，未全部纳入自动 e2e。
- 终局为 KataGo 形势判断 / 本地面积估算，不含人工确认死活。
- NSIS 安装包未签名（SmartScreen 可能提示未知发布者）；v0.2 已真实安装、启动、卸载验证通过，交付包含免安装版与安装包。

---

## v0.1.0 — 早期版本（首版，产品名「大肥鱼围棋」）

- 建立 Electron + KataGo v1.19.0（EigenAVX2 CPU，b10c128）+ DeepSeek（用户自备 Key）基础架构。
- 规则引擎 `go-engine.js`：9/13/19 路、中国规则、黑贴 7.5 目、自杀/劫/双 pass、认输、悔棋、JSON 存档、GTP 坐标。
- `katago.js`：子进程封装、分析、落子、3 档难度（relaxed/friendly/serious）、`avoidMoves`、超时重启。
- `deepseek.js` / `dialogue.js`：OpenAI 兼容客户端；基础提示词与角色台词、状态机悔棋（`accept/decline/hold`）、本地兜底、`ignore`/“今天别笑我”等。
- `storage.js`：settings/secrets/savegame；safeStorage 加密 Key、明文回退与自动升级、原子写、损坏容错。
- 渲染层：Q版/成熟版各 8 种表情、标题/对局/结果/设置、聊天与快捷回复、存档继续；UI 为深色海边棋室风格；落子/提示音为 WebAudio 合成（无语音）。
- 资产：清洗 `assets/art`（61 个文件）、`icon.png` / `icon.ico`；`docs/CONTRACT.md` v0.1；58 项单测、KataGo/DeepSeek mock、Electron e2e 23 项通过；免安装版 `deliverables\DaFeiYuGo-1.0.0-win-x64\` + zip 已验证可运行（含启动脚本）。
- 已知问题：NSIS 安装包因构建机无法创建 winCodeSign 符号链接未生成；`signAndEditExecutable:false` 产出的 setup 启动崩溃 `0xC0000005`，未交付；13/19 路与部分协商流程未做 e2e；真实 DeepSeek 曾用用户 Key 手工验证基础反应；UI 多处被用户反馈“AI 感重 / 立绘不显示 / 免安装版双击打不开”，已在 v0.2 重做与改用启动脚本。

# 大肥鱼围棋 — 团队开发契约（v1）

项目目录：`C:\Users\29850\Desktop\goniang\DafeiyuGo`
产品名：**大肥鱼围棋**（海边棋室 · 会聊天会撒娇的围棋娘）

## v0.8.2 诊断试用版契约（2026-12-22，GitHub Pre-release）

- **版本**：源码/产品 `0.8.2`；SGF `AP[大肥鱼GO:0.8.2]`；启动器程序集 `0.8.2.0`；安装器 `0.8.2`；v0.8.2 以 **Pre-release** 发布，公开最新正式版仍为 v0.8.0。
- **定位**：诊断试用版；v0.8.1 的“AMD 根因/默认软件合成”已撤回。不再要求用户判断显卡；默认保留硬件加速。
- **Windows 图形默认值**：`buildGraphicsPlan()` 在 `win32` 上默认 `softwareRendering:false`、`reason:"windows-occlusion-fix"`、`disabledFeatures:["CalculateNativeWinOcclusion"]`、`switches:["disable-backgrounding-occluded-windows"]`；只有 `--disable-gpu` 或 `DAFEIYU_DISABLE_GPU=1` → `softwareRendering:true`、`reason:"disable-gpu"`（仍加遮挡开关）；`--enable-gpu` 不影响默认；非 Windows 默认 `softwareRendering:false`、无附加开关。必须在 `app ready` 前调用 `applyGraphicsPlan(app, plan)`。`mergeDisabledFeatures` 保留原 `disable-features` 并去重。
- **独立主线程看门狗（`src/main/watchdog.js`）**：启动时归档旧 `watchdog.log`→`watchdog-prev.log` 并返回摘要（写 `watchdog/previous`）。Worker 线程接收主线程每 1 秒 `beat`（含 phase）；每 0.5 秒检查，≥2.5 秒无 beat → 写 `logs/watchdog.log` 的 `main.stall.begin`；持续每 5 秒写 `main.stall.alive`；恢复写 `main.stall.end`（`durationMs`、`phase`、`reason`）；正常退出写 `watchdog.stopped`（主线程 stop 时同步补写）；休眠/锁屏/唤醒经 `power` 消息写 `power.*` 并重置基线。文件 JSONL，单文件 2MB 轮转 `.1`。导出日志时追加 `watchdog-prev.log`、`watchdog.log.1`、`watchdog.log`（各末尾最多 64KB，仅追加，不改主日志）。
- **主线程 phase**：`records.save`、`records.list`、`records.get`、`records.delete`、`game.save`、`game.clear`、`settings.save`、`metrics`、`logs.export`，其余 `idle`；`watchdog.stall.begin.phase` 记录最后阶段。
- **主进程日志**：`records/save.begin`（moves、sizeBefore）→ `save.done`（ok、elapsedMs、sizeAfter）或 `save.failed`；`records/list.done|failed`；`system/gpu`（`app.getGPUInfo('basic')` 的 devices/auxAttributes + `getGPUFeatureStatus()`；失败 `system/gpu.failed`）；`diagnostics/app.metrics` 增 `mainLoopLagMs`、`rendererSilentMs`、`graphics`，≥500ms 另写 `diagnostics/main.loop.lag`；`window/webContents.unresponsive`；`power/*`；`renderer.silent`、`window.recovery.*`。
- **渲染层日志**：`heartbeat` 每 5000ms，新增 `rendererUptimeSec`、`proposalBusy`、`reactionInFlight`、`analysisBusy`、`analysisType`、`preEvalKey`、`lastUiAction`、`lastUiActionAgeMs`、`hidden`、`visibilityState`、`hasFocus`、`windowMode`、`engineReady`、`idleArmed`、`aiDelayPending`、`gameMenuOpen`、`settingsOpen`、`chatLogLen`；`ui.action`（`board.click`、`count.request`、`analysis.request`、`proposal.accept|decline`、`resign.open|confirm`、`menu.open|saveExit|discardExit|restart`、`record.save`、`chat.send`）；`engine.request`（purpose/maxVisits/auto/historyLength）、`engine.request.failed`、`ai.reaction.start`、`ai.chat.start|failed`；`window.focus|blur`、`page.hide|beforeunload|freeze|resume`。不记录聊天正文（只记长度）。
- **存活看门狗（渲染层）**：保持 v0.8.1 语义：每 5 秒 `rendererPing()`；主进程每 5 秒检查；可见非最小化窗口 ≥30,000 ms 无任何渲染层消息 → `renderer.silent` → 4 秒后 `forcefullyCrashRenderer()` + `loadFile(index.html, {query:{resume:'1'}})`；每窗口一次。仅对渲染层卡住而主进程健康有效，不宣称修复主线程卡死。
- **聊天上限**：`CHAT_LOG_MAX=60`；`state.chatLog` 与 `#chat-log .chat-msg` 均不超过 60。
- **测试基线**：`node --test test/unit`（含新增 `backend-v082-watchdog.test.js` 4 项、更新后的 graphics 9 项）；e2e 见验证记录。
- **交付/发布**：`deliverables\DaFeiYuGO-0.8.2-*`（哈希见 SHA256 文件与验证记录）；发布提交 `b3301eb`、tag `v0.8.2`、已推送 `main`/`v0.8.2-dev`/`v0.8.0-dev`；GitHub Pre-release id `492239820`（prerelease=true，2026-12-22T04:15:19Z）含 setup / zip / update.json / SHA256 / `TRIAL-GUIDE.md` / `VERIFICATION.md` 六资产，digest 与本地一致；`releases/latest` 仍为 v0.8.0。

## v0.8.1 稳定性修复契约（2026-12-21，本地试验，已撤回/被 v0.8.2 取代）

> **已撤回**：以下“默认软件合成、AMD 归因”等描述不再有效；未交付、未发布。以 v0.8.2 契约为准。

## v0.8.0 打包 / 启动 / 安装修复契约（2026-12-19 21:15，覆盖 v0.8 单 exe 打包描述）

- **交付形态**：免安装与安装后的可执行入口均为 `大肥鱼GO.exe` 启动器（131,072 B，0.8.0.0，清 `ELECTRON_RUN_AS_NODE` 后启动同目录 `*-core.exe`）；Electron 核心命名为 `DafeiyuGo-core.exe`（186,416,128 B）；两者与 `resources\` 必须同目录保留。
- **安装器**：`scripts/build-installer.nsi` 使用 `File /r` 完整复制 APP_SRC（含启动器 + 核心），**不得**在解压后删除 `DafeiyuGo-core.exe`；只清理旧版 `启动大肥鱼GO.cmd`；快捷方式、结束页「启动」与 `DAFEIYU_UPDATE=1` 自动重启均指向 `$INSTDIR\大肥鱼GO.exe`（启动器）；`installer-files.js` 用 `${__FILEDIR__}` 定位，脚本保持 UTF-8 BOM。
- **完整性**：最终交付的 portable 目录（递归）、setup、zip、update.json 必须为 Medium Mandatory Level；Low 标签下双击会被 SmartScreen/权限拦截。zip 解压到普通目录（桌面/下载/%TEMP%）自然为 Medium。
- **构建**：`scripts/assemble-portable.ps1 -Src <win-unpacked> -OutDir <new dir>` 组装；`scripts/build-launcher.ps1` 生成启动器；`makensis` 构建安装包；`update.json` 的 sha256/size 必须与新 setup 一致。
- **最终值**：setup 231,302,261 B `74B194CB…AE8F3`；zip 231,345,190 B `4AC65C6C…5B26F`；update.json 442 B `44C1B031…F98E3`；portable 91 文件 / 444,065,180 B；安装 92 文件 / 444,231,146 B。旧 setup `C3F59C0A…65BBF` / 旧 zip `AB8DC579…9DC72` 作废。
- **验证记录**：Medium 免安装（env 注入）、zip 解压、`/S` 安装、安装后启动与桌面快捷方式启动均通过；未改游戏内容、未跑内容测试；已随 v0.8.0 提交、推送并发布（tag `v0.8.0`）。详见 `docs/PACKAGING-v0.8.0-FIX.md`。
- **发布**：GitHub Release [https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.8.0](https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.8.0)（id `489112715`，published `2026-12-19T13:30:56Z`）；发布提交 `86d5340`，tag `v0.8.0` → `86d5340`；三资产 digest 与本地一致（setup `74b194cb…ae8f3` / zip `4ac65c6c…5b26f` / update `44c1b031…f98e3`），`releases/latest` 已指向 `v0.8.0`。

## v0.8.0 复盘接口与统计口径

preload 仅暴露 review(action, payload)，对应 review:task。open 接收 id、record、precision，返回 cached 及命中时的 points 和 rows。step 以 id 请求下一局面，返回 point、row 和可选 warning。stop 按 id 停止。explain 发送当前问题和棋局事实，只采用预设角度和提示。错误通过 error 返回。规则引擎逐手验证候选，遇非法手截断。最多 2000 手。

N 手取 N+1 个局面。w 为黑胜率，d 为含贴目黑领先，未贴目盘面为 d 加贴目。向行棋方换算前后差，负损失取零。L 为目损，W 为胜率损失百分点，G 为第一与第二候选目差的非负差，缺少第二候选时取零。H 为命中首选。C = min(1, 与首选相差不超过 1.5 目的候选数 / 6 + 2w(1-w))，使用落子前 w。综合代价 = (L + W/6 + 未命中时的 0.35×min(G,L)) / (1 + 0.25C)。

行棋方胜率从至少 50% 跌至下风且 W≥22、L≥3 为败着。其余依次按代价 ≥10、≥5、≥2 判为恶手、失误、疑问手。命中首选且 G≥2、C≥0.4、代价低于 0.8、非停一手为妙手。其余命中且代价低于 1 为好手，剩下为正常。

双方按各自行棋手数算平均 L 和 H 比例，阶段按全谱手数三等分。失误榜取代价至少 2 的前五，精彩榜取妙手和好手按 G 降序、代价升序前五。行棋方从不落后转为落后或 W≥15 标为转折。空榜不补数。胜负取记录，胜率为引擎预测。短局的末段未必是官子，浅搜噪声会改变评级，败着标签不证明最终输因。

## 1. 角色与目标

用户要一个可安装、可双击运行的 Electron 桌面应用：
- 玩家与「大肥鱼」下围棋（KataGo 负责棋力与判断）。
- 每步棋按好坏触发大肥鱼的反应与台词（好棋惊讶/夸奖，玩家失误偷笑，自己失误惊讶→撒娇，可能提出悔棋）。
- 玩家可以在聊天框用文字和大肥鱼说话、夸她、撒娇、请求悔棋；大肥鱼根据上下文答应、拒绝或让玩家再哄哄她。
- DeepSeek 使用**用户自己填写的 API Key**（OpenAI 兼容接口，默认 `https://api.deepseek.com`，模型 `deepseek-flash`）。Key 只保存在本机主进程，绝不进入渲染进程、日志或项目文件。
- 没有 API Key 或网络失败时，用内置本地台词与本地悔棋判定兜底，游戏仍可完整游玩。
- 最终打包为 Windows Electron 应用（NSIS 安装包 + 可运行目录）。

原始美术素材：`assets/art_raw/大肥鱼_设计与美术/`（`simple任务执行员` 负责清洗输出到 `assets/art/`）。
KataGo 运行时：`vendor/katago/runtime/`（`katago.exe`、DLL、`model.txt.gz`、`analysis.cfg`）。

## 2. 目录与文件归属

```
DafeiyuGo/
  package.json               主管
  README.md                  主管
  docs/CONTRACT.md           主管
  assets/art/**              simple任务执行员（清洗后的 UI 素材）
  assets/icons/icon.ico|png  simple任务执行员
  vendor/katago/runtime/**   主管（katago.exe, *.dll, model.txt.gz, analysis.cfg）
  src/main/main.js           主管（Electron 主进程、窗口、IPC、装配）
  src/main/preload.js        主管（contextBridge）
  src/main/go-engine.js      后端工程师（UMD：Node 与浏览器共用）
  src/main/katago.js         后端工程师（KataGo 子进程管理）
  src/main/deepseek.js       后端工程师（DeepSeek HTTP 客户端）
  src/main/dialogue.js       后端工程师（人设提示词 + 反应/聊天 + 本地兜底）
  src/main/storage.js        后端工程师（设置、Key 加密存储、棋局存档）
  src/renderer/index.html    前端设计师
  src/renderer/styles.css    前端设计师
  src/renderer/app.js        前端设计师（经典脚本，非 ES module）
  test/**                    各人自测；项目审查独立补充验收
```

所有人在同一目录工作，**只改自己归属的文件**，不要覆盖他人文件；需要改契约时先告知主管。
Node 24 / npm 11 / Electron 32.3.3（已缓存）。不要引入需要联网的运行时资源（字体、CDN、外链脚本一律禁止）；所有资源本地化。
前端可用素材目录（清洗后）：`assets/art/01_原始人设/` … `assets/art/09_原始图集/`，文件名与原始一致（见原始目录清单）。

## 3. 通用约定

- 棋盘棋子：`0` 空，`1` 黑，`2` 白；坐标 `(x, y)` 以左上角为 `(0,0)`，`x` 向右、`y` 向下。
- 颜色：`'B'` 黑、`'W'` 白。`komi = 7.5`，规则 `chinese`（中国规则面积计子，贴 7.5 目；禁自杀、禁全局同形再现，允许停一手）。
- GTP 坐标：列 `ABCDEFGHJKLMNOPQRST`（无 I），行号从下往上 `1..size`；停一手为 `'pass'`。
- 情绪键（英文键，UI 映射素材）：
  `welcome`(迎接) `happy`(高兴) `smirk`(偷笑) `coquettish`(撒娇)
  `thinking`(思考) `surprised`(惊讶) `pout`(鼓脸) `holding`(执子)
  文件：Q 版 `02_Q版/0N_*.png`，成熟版 `03_成熟版/0N_*.png`，编号 01..08 对应上述顺序。
- 形态：`'q'`（Q 版）与 `'mature'`（成熟版）。
- 难度：`'relaxed'`（摸鱼） / `'friendly'`（棋友） / `'serious'`（认真）。
- 聊天记录元素：`{role:'player'|'ai'|'system', text:string}`。

## 4. 共享规则引擎 `src/main/go-engine.js`（后端工程师）

必须写成 UMD：Node `require()` 返回 `{ GoGame }`；浏览器 `<script>` 后暴露 `window.DafeiyuGoRules.GoGame`。纯 JS、无依赖、无 Node/Electron API。

```js
class GoGame {
  constructor({ size = 9, komi = 7.5, rules = 'chinese' } = {})
  // 只读使用，不要外部直接改：
  // board: number[][] (size x size), turn: 'B'|'W',
  // captures: {B:number, W:number}  // 各方提掉的对方子数
  // passes: number  // 当前连续停手数
  // history: Array<{color, move, x, y, captured:[[x,y],...]}>
  // moveNumber, result: null | {winner:'B'|'W'|'draw', reason:'two_pass'|'resign'|'score', margin?:number, blackScore?:number, whiteScore?:number}
  legal(x, y) -> boolean
  whyIllegal(x, y) -> null | string（中文简短原因，如 '这里已经有棋子' '不能自杀' '不能全局同形再现'）
  play(x, y) -> {ok:true, color, move, captured:[[x,y],...]} | {ok:false, error:'occupied'|'suicide'|'superko'|'game_over'|'out_of_range', message}
  pass() -> {ok:true, move:'pass'} | {ok:false, error, message}   // 连续两次 pass 设置 result = {winner, reason:'two_pass', margin?（本地计分）}
  resign(color) -> {ok:true}                                      // 设置 result {winner: 对方, reason:'resign'}
  setFinalResult(result)                                          // 应用 KataGo 判分结果
  undo(count = 1) -> {ok:true, undone:...} | {ok:false,error}     // 重放历史，清除 result 与 passes
  undoTwoForPlayer() / undoOneForAI() 可按需提供；撤销逻辑也可由调用方用 undo 完成
  gtpMoves() -> [['B','D4'], ...]
  localScore() -> {blackStones, whiteStones, blackTerritory, whiteTerritory, komi, blackScore, whiteScore, winner, margin}
                                     // 面积计分兜底：空区仅邻黑/仅邻白算地，双方都邻的中立；不提死子
  toJSON() -> {size, komi, rules, history:[['B','D4'],...], result}
  static fromJSON(saved) -> GoGame
  static coordsToGtp(x, y, size)
  static gtpToCoords(move, size) -> {x, y} | null（pass 返回 null）
  static colsFor(size) 等辅助随意
}
```

要点：提子后检查自身气（禁自杀）；对**落子**做位置超级劫（全局同形再现）检查，pass 不受该检查限制；`play` 后清空 `passes`；任何非法落子不改变状态/轮次；`undo` 重放保证提子、气、劫记录正确。测试覆盖提子、自杀、打劫/同形、pass 结束、撤销后重建、双 pass 计分、GTP 坐标边界（I 列跳过）。

## 5. 主进程 ↔ 渲染进程 IPC（preload 暴露为 `window.dafeiyu`）

主进程 `main.js`/`preload.js` 由主管实现；后端提供 `katago.js`、`deepseek.js`、`dialogue.js`、`storage.js` 供其装配。下方返回格式是**最终 IPC 返回值**。

| `window.dafeiyu` 方法 | 说明 |
|---|---|
| `getInfo()` | → `{version, platform, isPackaged, engine:{ready,status,message,backend,model}, hasApiKey}` |
| `getSettings()` | → 见下「设置对象」 |
| `saveSettings(patch)` | patch 可含设置字段、`apiKey`（新 key，空串忽略）、`clearApiKey:true`；→ 更新后的设置对象 |
| `loadGame()` | → 存档对象或 `null`（主进程只存不解析） |
| `saveGame(state)` | → `{ok:true}` 或 `{ok:false,error}`（state 为渲染层存档，须可 JSON 序列化） |
| `clearGame()` | → `{ok:true}` |
| `engineStatus()` | → `{ready, status:'idle'|'starting'|'ready'|'error'|'restarting', message, backend, model}` |
| `analyze({boardSize, moves, komi, maxVisits, includeOwnership})` | → `{ok:true, root:{winrate,scoreLead,visits,currentPlayer}, moves:[{move,winrate,scoreLead,visits,prior,order,pv}]}` 或 `{ok:false,error}` |
| `getMove({boardSize, moves, komi, difficulty, avoidMoves, allowPass})` | → `{ok:true, move:'D4'|'pass', selected, analysis:{root, moves}, moveLoss, winrateLoss}` 或 `{ok:false,error}`。`moveLoss = max(0, root.scoreLead - selected.scoreLead)`（均为轮到走棋方视角），`winrateLoss = max(0, root.winrate - selected.winrate)`；`selected` 可为 null（只可能选择 pass 时）。`avoidMoves` 是本次不可选的 GTP 着法列表。 |
| `reaction(payload)` | → `{ok:true, source:'deepseek'|'fallback', emotion, line, wantsUndo:boolean, error?:string}` |
| `chat(payload)` | → `{ok:true, source, emotion, reply, decision, error?:string}` |
| `onEngineStatus(cb)` | 订阅引擎状态变化 `{ready,status,message,...}`，返回取消订阅函数 |
| `openExternal(url)` | 仅允许 `https://platform.deepseek.com/...`（外链打开 API Key 页面）；→ `{ok:true}` |

`moves` 入参一律 GTP 着法数组 `[['B','D4'], ...]`，允许 `'pass'`。
`komi` 缺省 7.5；`boardSize` 9/13/19；`maxVisits` 缺省 60（引擎内部再夹到合理范围）。

### 设置对象（sanitized，不含 Key）

```js
{
  difficulty: 'relaxed'|'friendly'|'serious',  // 默认 relaxed
  form: 'q'|'mature',                          // 默认 q
  sound: true,
  boardSize: 9|13|19,                          // 默认 9
  playerColor: 'B'|'W',                        // 默认 'B'
deepseekModel: 'deepseek-flash',
  apiBase: 'https://api.deepseek.com',
  hasApiKey: false,
  apiKeyMasked: ''                             // 例如 '••••abcd'，没有则空
}
```

### reaction payload

```js
{
  event: 'greeting'|'player_good'|'player_blunder'|'ai_good'|'ai_blunder'|'player_pass'|'game_end',
  form: 'q'|'mature', difficulty, boardSize,
  moveNumber: number,
  playerColor: 'B'|'W', aiColor: 'B'|'W',
  allowUndoRequest: boolean,     // 仅 ai_blunder 且本局还有悔棋请求额度时可为 true
  undoRequestsLeft: number,
  quality?: 'good'|'mistake'|'blunder'|'normal',
  lastMoves?: string[],          // 最近几手人类可读，如 ['黑 D4','白 F5']
  scoreContext?: { playerLead?: number, aiLead?: number }, // 可选，从各视角的约数
  result?: { winner:'player'|'ai', margin?: number, reason?: string },
  recentLines?: string[]         // 大肥鱼最近几句台词，避免重复
}
```

返回 `emotion` 必须是第 3 节情绪键之一；`line` 为中文短句（1–60 字）。`wantsUndo` 只有在 `event==='ai_blunder' && allowUndoRequest===true` 时才可能为 true，其余一律 false。
`game_end` 的 line 要符合胜负（`result.winner`）。无 Key / 请求失败 → 本地台词（`source:'fallback'`，可带 `error`）。

### chat payload

```js
{
  message: string,                    // 玩家输入
  form, difficulty, boardSize,
  playerColor, aiColor,
  moveNumber,
  pending: null | 'ai_request' | 'player_request',
  canPlayerUndo: boolean,             // 玩家现在请求悔棋在棋局上是否可行
  undoRequestsLeft: number,
  lastMoves?: string[],
  chatHistory: [{role:'player'|'ai'|'system', text}],   // 最近 ≤ 20 条
  result?: {winner:'player'|'ai', margin?: number, reason?: string} | null
}
```

返回 `{ok:true, source, emotion, reply, decision, error?}`，`decision` 只能取：
- `'none'`：普通聊天 / 未决（pending 保持不变）。
- `'accept_ai_undo'`：答应**大肥鱼**挂起的悔棋请求（只能当 `pending==='ai_request'`）。
- `'decline_ai_undo'`：拒绝大肥鱼挂起的请求。
- `'accept_player_undo'`：答应**玩家**的悔棋请求（仅当 `canPlayerUndo===true` 且 pending 为 `null`/`'player_request'`）。
- `'decline_player_undo'`：拒绝玩家请求（或玩家说“算了”取消）。
- `'hold_player_request'`：玩家在求悔棋/哄她，但还没松口；pending 应为/变为 `'player_request'`。

语义规则（后端必须保证，解析模型输出后要按状态机校正）：
- `pending==='ai_request'` → 只允许 `accept_ai_undo` / `decline_ai_undo` / `none`；`none` 时保持挂起。用户明确接受/拒绝才落 decision。
- `pending==='player_request'` → 允许 `accept_player_undo` / `decline_player_undo` / `hold_player_request`；`canPlayerUndo===false` 时不得返回 accept。
- `pending===null` → 普通聊天 `none`；玩家文字求悔棋时：`canPlayerUndo===false` 则只能 `none`（解释不行）；可行时给 accept / decline / hold_player_request。
- 玩家说“算了/不悔了/继续下”之类 → `decline_player_undo`（挂起为 player_request 时）或对 ai_request 表达拒绝/接受由语义判定。
- 确保游戏性：玩家请悔棋时大肥鱼不是每次都立刻答应；可以撒娇、提条件、要夸奖（hold），下一次再判定。没 API 时的本地兜底也要实现这套状态机（关键词判定），方便离线试玩与自动化测试。

`chat` 与 `reaction` 的 DeepSeek 调用由后端在 `dialogue.js` 里构造系统提示词与 JSON 输出约束，解析失败/超时/HTTP 错误都回退本地台词并保留 error 字段。DeepSeek 请求不要无限等待（≤ 20s，主进程设置超时）。

## 6. 后端模块另外要求

- `katago.js`：`class KataGoEngine`（EventEmitter），构造接收 `{ runtimeDir, workDir? }`；`workDir` 为可写工作目录（默认 `os.tmpdir()/dafeiyu-katago`，主进程会传入 `app.getPath('userData')/katago`），负责创建目录并以它为 `cwd` 启动子进程，这样配置里的相对 `logDir = logs` 不会写到只读的安装目录；`start()` 启动 `katago.exe analysis -model <runtimeDir>/model.txt.gz -config <runtimeDir>/analysis.cfg`（exe 用 runtimeDir 下路径）；逐行解析 stdout JSON，按 id 匹配 pending；超时/进程退出要 reject 所有 pending 并允许上层重启；stderr 仅记录有限长度日志（不刷屏）；`analyze()` 带 `rules:'chinese'`；`getMove()` 含难度策略（建议 relaxed: maxVisits≈28，在靠前候选中按访问数加权随机；friendly≈60，取 top3 加权；serious≈120，取最优，避免选出离谱/自杀着法，调用方已保证合法）；`avoidMoves` 生效；`allowPass===false` 时排除 pass，允许时保留 pass（仅剩 pass 才选 pass）。`env.DAFEIYU_KATAGO_DIR` 或构造参数可覆盖 runtimeDir 便于测试。给 `logDir` 指到 runtimeDir 下 logs；打包目录可能只读，日志失败不应影响引擎（把 logs 放 `os.tmpdir()` 也可，或主进程传 runtimeDir 的副本；最终主进程会用可写路径）。
  注意：KataGo 启动固定 1–3 秒；`analysis_example.cfg` 已给出可参考配置，runtime `analysis.cfg` 已调好并通过实测（9x9 100 visits 约 0.5s）。
- `deepseek.js`：`class DeepSeekClient`，构造 `{ apiKey, baseUrl, model, timeoutMs }`；`chatJSON({system, user, maxTokens, temperature})` → 解析后的对象；Authorization: Bearer；`/chat/completions`；校验 HTTP/JSON；错误信息不得包含 key；可注入 `fetchImpl` 供测试。
- `storage.js`：`class Store`，构造 `{ dir, safeStorage, appVersion? }`；管理 `settings.json`、`secrets.json`、`savegame.json`；`getSettings()` 返回第 5 节 sanitized 对象（含 hasApiKey/apiKeyMasked）；`saveSettings(patch)` 校验/夹取合法值；`getApiKey()` 返回明文（仅主进程用）；`loadGame()/saveGame(state)/clearGame()`；写入原子（临时文件+rename）并容错损坏 JSON。safeStorage 可用时用 `safeStorage.encryptString` 存 base64，否则明文存储并在设置里能标识（可接受）。永远不要把 key 返回给 renderer，也不要写日志。
- `dialogue.js`：`class DialogueService`，构造注入 `{ store }`（或函数 `getConfig()`）和可选 `clientFactory`；导出 `reaction(payload)`、`chat(payload)` 为 async，返回第 5 节格式；含人设提示词、输出 JSON schema、状态机校正、本地兜底与情绪/长度清洗。人设来自 `assets/art_raw/大肥鱼_设计与美术/00_大肥鱼设计计划.md` 第 02 节：嘴馋、好胜、爱抓话柄、珍惜认真下出的好棋；被戳穿先嘴硬半句再承认小心思；可以拒绝也懂收住玩笑；Q 版更活泼，成熟版更从容；不让模型编造没给出的棋局细节。返回台词是 JSON，不输出 markdown。

## 7. 渲染进程要求（前端设计师）

- 文件：`index.html`（经典 `<script src="../main/go-engine.js"></script>` 再 `app.js`，不用 ES module/CDN），`styles.css`，`app.js`。只通过 `window.dafeiyu` 访问后端；所有图片/图标用本地 `../../assets/art/...`。
- 视觉：采用设计计划配色（深海蓝 `#203564`、珍珠白 `#F7F8FC`、香槟金 `#D6AD71`）和素材里的金色海湾背景、棋室、角色表情、界面底板与图标。布局参考「左棋盘、右角色、下方对话」，窗口 1360×860（最小约 1120×720）仍要可读；不遮挡棋盘。角色根据情绪切换 `02_Q版`/`03_成熟版` 表情图，形态可切换。要有加载/引擎未就绪/DeepSeek 未配置/错误/游戏结束等状态。禁止显示空白破图；图片缺失时有优雅兜底。
- 画面与流程：
  1. **标题页**：背景 `04_海景棋室/01_金色海湾.png`；标题「大肥鱼」；选项：棋盘 9/13/19 路、难度 摸鱼/棋友/认真、执黑/执白、形态切换；按钮「开始对局」「继续上局」（无存档禁用/隐藏）「设置」；说明「DeepSeek 需要你自己的 API Key，可在设置中填写」；引擎状态药丸（准备中/已就绪/失败）。开始对局时清空旧存档并开新局；执白时 AI 先手。
  2. **对局页**：顶栏含返回棋室、新对局、形态切换、设置、引擎/API 状态。左侧棋盘用 `08_棋具/05/06/07_*.svg` 作为木纹棋盘，叠加黑/白棋子图（`01_黑子.png`/`02_白子.png`）；鼠标悬停落子预览、最后一手标记、坐标可读可选、提子数、轮次指示。右侧上方大肥鱼角色（半身图，按状态/情绪切换），下方对话框（可用 `07_界面底板/01_对话框.png` 或自绘面板）+ 聊天气泡记录 + 输入框/发送按钮 + 情境快捷回复。操作按钮：停一手（全称）、认输（二次确认）、新对局、返回。AI 思考时显示「大肥鱼正在想……」并锁盘/锁输入；DeepSeek 思考时显示「大肥鱼正在琢磨……」。
  3. **规则与流程**：用 `GoGame` 做落子/提子/禁着/停一手/认输/终局；玩家点击非法点用 toast 说明原因。玩家落子后调用 `getMove` 让 AI 走棋，再根据前后评估给玩家这手棋和 AI 这手棋定级（见下）。两次停一手或认输终局；终局尽力用 `analyze` 计算最终盘面差（黑方视角）并显示「黑胜 X 目/白胜 X 目」；引擎不可用时退回 `localScore()`。终局后清存档并显示结果层（再来一盘/回到棋室），并触发 `reaction({event:'game_end', result})`。
  4. **走棋质量**：至少能区分 good / normal / mistake / blunder。建议：`relaxed` 等低访问下用前后评估的分数差与胜率差（例如玩家分数损失 ≥ 5 目或胜率损失 ≥ 12% 记 blunder，≥ 2 目或 ≥ 5% 记 mistake；玩家收益 ≥ 2.5 目或胜率提升 ≥ 6% 记 good），AI 自己这手直接用 `getMove` 返回的 `moveLoss/winrateLoss`（或同标准）定级。若评估失败按 normal 处理，不阻塞下棋。阈值可按体验微调但需一致。
  5. **反应与文字**：玩家失误（mistake/blunder）→ 情绪先切 `smirk`/`happy`，调用 `reaction({event:'player_blunder', quality,...})`；玩家好棋 → `surprised`，事件 `player_good`；AI 失误（非 normal/good）→ 事件 `ai_blunder`，若本局还有 AI 悔棋额度（默认 2 次，同一手不重复）则传 `allowUndoRequest:true`、`undoRequestsLeft`；AI 好棋 → 事件 `ai_good`。普通棋不调用 DeepSeek（可只切换思考/执子表情）。反应返回的 `emotion/line` 追加到对话记录并更新气泡；若 `wantsUndo` 且棋盘未变、仍是 AI 刚下完那一手 → `pending='ai_request'`，显示快捷回复「好呀，重下吧」「不行，自己救」并允许自由输入。若玩家在回应前直接落子/停一手，则视为不理会，清除挂起。请求返回时若局面已变，丢弃 wantsUndo（台词仍可显示）。加入 `typing` 指示，历史请求用令牌防串台。避免复读：向 `reaction` 传 `recentLines`（最近 5 句）。
  6. **聊天与悔棋**：输入框常驻，回车发送。调用 `chat` 时把 `pending`、`canPlayerUndo`、`undoRequestsLeft`、最近棋局与最近聊天记录传入。按返回 `decision` 执行：
     - `accept_ai_undo`：撤销 AI 的最后一手（`undo(1)`），清挂起，回到 AI 回合自动重下（传给 `getMove` 的 `avoidMoves` 包含被撤那手），不能连续无限悔棋（每局 AI 请求上限 2）。
     - `decline_ai_undo`：清挂起，继续下棋。
     - `accept_player_undo`：撤销到玩家上一手之前（若 AI 已应手通常 `undo(2)`，若 AI 尚未应手则 `undo(1)`；要按实际历史判断），清挂起，回到玩家落子；显示系统提示「棋盘退回了两手」。
     - `decline_player_undo`：清挂起，继续。
     - `hold_player_request`：`pending='player_request'`，显示快捷回复（如「大肥鱼最可爱了，拜托嘛」「算了，不悔了」）。
     - `none`：仅聊天；挂起保持不变。
     没有 API Key 或后台回退时也能靠本地兜底台词跑通「玩家文字求悔棋→撒娇/拒绝/答应」与「AI 求悔棋→玩家文字答应/拒绝」。`canPlayerUndo` 的计算：未终局、至少下过一手玩家棋子（含 pass 也可，但需玩家最近有可撤的着法），并且轮到玩家（AI 没在下）；如果 AI 还没应手，则撤 1 手；已应手撤 2 手。AI 悔棋请求挂起时玩家也可以直接落子忽略它。
7. **设置弹窗**：DeepSeek API Key 输入（password，留空表示不修改，可显示/隐藏、保存、清除，显示 `apiKeyMasked` 与配置状态）、API 地址（默认 `https://api.deepseek.com`）、模型（默认 `deepseek-flash`）、音效开关、引擎状态与「获取 API Key」外链（`window.dafeiyu.openExternal('https://platform.deepseek.com/api_keys')`）。Key 保存后仅显示掩码；绝不在 UI/控制台/页面源码打印明文 Key。保存后刷新状态。提示：Key 仅保存在本机。
  8. **音效**：用 WebAudio 合成简单的落子/点击/胜负提示音（无外部音频文件），遵守设置开关，首次用户手势后初始化。
  9. **存档**：每次落子/聊天/形态/选项/挂起变化后调用 `saveGame(snapshot)`（可 300ms 防抖）；存档包含 `game: game.toJSON()`、`form`、`difficulty`、`playerColor`、`boardSize`、`chatLog`（最近 40 条）、`pending`、`undoRequestsLeft`、`aiUndoAskedMoves`（用于同手不重复请求）、`version:1`。恢复时用 `GoGame.fromJSON`。开始新对局/终局后 `clearGame()`。恢复时若是已结束的旧局（一般不会保存）直接回标题。
- **稳定测试钩子**（供项目审查 e2e）：
  - 主要元素给出稳定 `id`：`screen-title`、`screen-game`、`btn-start`、`btn-continue`、`btn-settings`、`opt-size`（容器内按钮 `[data-size="9"]` 等）、`opt-difficulty`（`[data-difficulty]`）、`opt-color`（`[data-color]`）、`btn-form-toggle`、`board`、`.point[data-x][data-y]`、`turn-status`、`engine-pill`、`btn-pass`、`btn-resign`、`btn-newgame`、`btn-back`、`character-img`、`speech-text`、`chat-log`、`chat-input`、`btn-send`、`quick-replies`、`typing`、`settings-modal`、`input-api-key`、`input-api-base`、`btn-save-settings`、`btn-close-settings`、`btn-clear-key`、`chk-sound`、`result-overlay`、`result-title`、`btn-again`、`btn-result-home`、`toast`。文字用中文。
  - 暴露只读调试对象 `window.__dafeiyu`（仅用于测试）：至少含 `getState()`（返回当前屏幕、`form`、`pending`、`turn`、`moveNumber`、`historyLength`、`aiThinking`、`chatLog`、`result` 等可判定字段）与 `getGameSnapshot()`（`game.toJSON()`）。不要暴露 API key。
- 无 API Key 时聊天框/设置弹窗要有提示，但不强迫配置；离线也要能开始游戏（本地兜底台词）。

## 8. e2e 冒烟脚本（项目审查/主管）

`npm run test:e2e` = `electron . --smoke-test`，主进程加载窗口后调用 `test/electron-smoke.js` 的 `module.exports = async ({ app, win, run, wait, screenshot }) => {...}`，脚本里通过 `win.webContents.executeJavaScript()` 点击 UI、等待引擎响应，至少验证：启动窗口→标题页渲染→开始 9 路对局→AI/玩家交互（执黑先下，AI 应手）→聊天本地兜底与悔棋文本流程→设置弹窗保存/清除（不调用真实 DeepSeek）→存档继续→截图。`--smoke-test` 使用临时 userData 目录(`DAFEIYU_TEST_DIR` 或 `%TEMP%\dafeiyu-go-e2e-*`)避免污染真实用户存档，并禁用真实外网调用（可以打开设置但不要保存真实 key）。主管负责写好该脚本骨架或安排项目审查执行。

## 9. 质量门槛

- `npm test`：规则引擎 + 后端服务单测全过。
- `npm run test:katago`：真实 KataGo 引擎能启动、分析、给棋（无需 API Key）。
- `npm run test:deepseek`：本地 mock HTTP 验证 DeepSeek 客户端、JSON 解析、状态机与失败回退。
- `npm run test:e2e`：真实 Electron 窗口跑通核心流程并截图。
- `npm run dist`：产出可安装的 Windows 安装包与 win-unpacked 目录；打包后再次启动 exe 验证引擎路径与素材路径正确。
- 真实 DeepSeek 调用无法在无 Key 环境验证，交付时如实说明；用 mock 与离线兜底覆盖逻辑。

---

# v0.2 增补契约（版本 0.2.0，产品名：大肥鱼GO）

产品名改为 **大肥鱼GO**（window title、标题页、打包 productName、版本 0.2.0）；界面中所有「海边棋室」「海边围棋」「DAFEIYU GO · 海边棋室」等字样全部去掉。作者信息：测试版本，作者QQ：2985039856。

## 10. GoGame 棋盘初始子 / 让子

- 构造函数新增 `initialStones`：`new GoGame({ size, komi, rules, initialStones: [{color:'B', x, y}, ...] })`。`initialStones` 为已在盘上的让子（一般全为黑），不计入 `history` 与 `moveNumber`；设了初始黑子且无历史时 `turn='W'`（白方先行）。`board`、`captures`、`undo`、`localScore`、`toJSON/fromJSON` 都要正确处理；`toJSON()` 增加 `initialStones: [{color,x,y}]`（同时可保留 `history`）。
- 新增 `initialStonesGtp()` → `[['B','G3'], ...]`；`gtpMoves()` 仍只返回实际落子历史（含 pass）。
- 让子规则：受让方执黑，开局前在星位预置让子（2–5 子），白方先行，贴目 0.5。让子方向：
  - `handicapGiver='player'`（我让大肥鱼）：大肥鱼受让执黑，玩家执白先行；AI 为黑。
  - `handicapGiver='ai'`（大肥鱼让我）：玩家受让执黑，白方（AI）先行。
  - 星位顺序（`size` 为 9/13/19，先 2 子再加到 5 子）：2 子 = 右上、左下；3 子 = +右下；4 子 = +左上；5 子 = +天元（9 路 (6,2),(2,6),(6,6),(2,2),(4,4)；13 路 (9,3),(3,9),(9,9),(3,3),(6,6)；19 路 (15,3),(3,15),(15,15),(3,3),(9,9)；坐标原点左上）。
- KataGo 请求支持 `initialStones`（GTP 数组 `[['B','G3'],...]`）：`analyze` 与 `getMove` 的入参都增加可选 `initialStones`，非空时写入请求 JSON 的 `initialStones` 字段；KataGo v1.19 analysis 已实测支持，9 路 2 子示例 `currentPlayer=W`。

## 11. 设置对象 v0.2（在主进程 storage.js 校验/夹取）

在旧字段基础上新增/修改：

```js
{
  difficulty: 'relaxed'|'casual'|'friendly'|'serious'|'master', // 摸鱼/陪练/棋友/认真/全力；默认 relaxed
  form: 'q'|'mature',
  sound: true,
  voice: true,                    // 新增：大肥鱼语音开关（与 sound 独立，sound=false 时全静音）
  boardSize: 9|13|19,
  playerColor: 'B'|'W',           // 兼容保留：实际执色（默认 B；新对局由 colorMode 解析后更新）
  colorMode: 'B'|'W'|'nigiri'|'handicap', // 新增，默认 'B'；标题页选择
  handicapGiver: 'player'|'ai',   // 新增，默认 'ai'（大肥鱼让我）
  handicapCount: 2|3|4|5,         // 新增，默认 2
  provider: 'deepseek'|'custom',  // 新增，默认 'deepseek'
deepseekModel: 'deepseek-flash', // 保持字段名（模型 id）；v0.2 收尾时实测官方 /models 返回 deepseek-flash、deepseek-v4-pro
  apiBase: 'https://api.deepseek.com',
  theme: 'classic'|'woodstone'|'cartoon'|'subdued'|'baduktv'|'happy-stones', // 新增，默认 'classic'
  background: 'golden-bay'|'morning-sails'|'rainy-bay'|'moon-lighthouse'|'quiet-dojo'|'lotus-garden'|'snow-fireplace'|'cloud-cafe', // 新增（用户追加的背景），默认 'golden-bay'
  windowMode: 'window'|'fullscreen'|'frameless', // 新增，默认 'window'
  resolution: '1360x860'|'1280x720'|'1600x900'|'1920x1080', // 新增，默认 '1360x860'
  hasApiKey: false, apiKeyMasked: '',
  // 可额外保留 apiKeyEncrypted
}
```

- `apiBase` 校验：只允许 `https://`；`http://` 仅允许 localhost / 127.0.0.1 / ::1（本地代理）。非法地址忽略保留原值；`deepseek.js` 同样拒绝非本地 http。`provider` 只是界面/标记；请求统一走 OpenAI 兼容接口。
- 旧设置文件缺少新字段时补默认值；旧 `difficulty` 值继续合法；`theme` 等非法值回退默认。
- `background` 校验上述 8 个 id，非法回退默认 `golden-bay`；与棋盘主题 `theme` 相互独立（背景是棋室场景，主题是棋盘棋子皮肤）。
- 主进程 `main.js`：产品名改为 大肥鱼GO 后，首次启动把旧用户数据目录 `%APPDATA%\大肥鱼围棋` 的 `settings.json`/`secrets.json`/`savegame.json` 复制到新目录 `%APPDATA%\大肥鱼GO`（新目录已存在对应文件则不覆盖；smoke 模式用临时目录跳过迁移）。

## 12. 新增 IPC / 扩展数据

- `window.dafeiyu.listModels({ apiBase?, apiKey? })` → `{ok:true, models:string[]}` 或 `{ok:false,error}`。按钮「获取模型列表」调用它；`apiKey` 可传设置框里刚输入但未保存的 Key（空串则用已保存的 Key）；主进程用 `DeepSeekClient.listModels()` 请求 `${apiBase}/models`（Bearer），超时 15s，返回去重后的模型 id（≤200），永不记录/返回 Key。无 Key 或缺 `models` 返回中文错误。
- `window.dafeiyu.applyWindowSettings()`：按已保存的 windowMode/resolution 应用窗口。主进程规则：fullscreen 用 `setFullScreen(true)`，取消全屏回到窗口并 `setContentSize`；从/向 `frameless` 切换（框架有无变化）需要重建窗口，重建后加载 URL 带 `?resume=1`；renderer 见到 `resume=1` 且存在存档时应自动继续上局。调用前 renderer 必须先保存当前对局（建议 `saveGame` 成功后调用）。返回 `{ok:true}`（重建时旧页面会关闭）。
- `window.dafeiyu.minimizeWindow()` / `toggleMaximizeWindow()` / `closeWindow()`：无边框窗口的自定义标题栏按钮使用；preload 暴露同名方法，主进程 `ipcMain.handle('window:minimize'|'window:toggle-maximize'|'window:close')`。
- DeepSeek `ai.reaction` payload 新增（向后兼容，旧字段 `lastMoves`、`quality` 等保留）：
  - `opening`（仅 greeting）：`{mode:'normal'|'nigiri'|'handicap', guess?:'odd'|'even', drawCount?:1..9, guessedCorrect?:boolean, handicap?:{giver:'player'|'ai', receiver:'player'|'ai', count:number}}`；payload 里 `playerColor`/`aiColor` 已是本局解析后的实际颜色。
  - `position`（所有事件）：
    ```js
    {
      rules:'chinese', komi, size,
      boardRows: string[], // size 行，每行 size 个字符，X=黑、O=白、.=空，row0=顶部
      moves: [{n:1, color:'B'|'W', move:'D4'|'pass', captures:['E5','F5']}], // 全量历史；captures=该手提掉的对方子 GTP 坐标
      captures: {black:number, white:number, player:number, ai:number}, // 黑/白/玩家/AI 累计提子数
      lastMove: null | {color:'B'|'W', move:string, captures:string[], wasPass:boolean, byPlayer:boolean},
      lastCapture: null | {byColor:'B'|'W', by:'player'|'ai', count:number, stones:string[]}, // 最近一手产生的提子
      initialStones: [['B','G3'], ...]
    }
    ```
  - `evaluation`（可选，有则传）：`{blackWinrate?: number(0..1), blackLead?: number(黑方领先目数，可为负)}`，来自最近一次 KataGo 分析（黑方视角）。
  - `ai.chat` payload 同样新增 `position`（可选 `evaluation`），旧的 `lastMoves` 等字段保留。
- `ai.reaction` 的 `greeting`：每次新开一局都必须重新调用（不得复用缓存开场白）；提示词携带 opening 信息，让 DeepSeek 生成与开局方式（普通/猜先结果/让子方向与子数）匹配的开场话；离线兜底也要按 opening 场景给出多种候选并随机/避重选择，**不得只有一句固定台词**。`_noTease` 在 greeting 时重置。
- DeepSeek 提示词（`dialogue.js`）：
  - 新增 `GO_KNOWLEDGE`（内置围棋常识 1500–3000 字）：基本规则、气/提子/连接/切断/征子/枷/双打吃/做眼/破眼/死活/劫/双活/先手后手/厚势实空/星位小目三三天元/中国流等常见布局；常见定式名称与基本走法（星位小飞挂、一间低夹、二间高夹、大飞挂、小飞守角、点三三、小目一间低挂等）；9 路常见布局理念；形势判断基础。提示词要求模型用这些知识识别盘面，但**只有当棋谱确实对应时才可点名定式**，不确定就含蓄描述，不编造。
  - 每次 reaction/chat 的用户提示词都包含：完整棋盘 `boardRows`（带列字母与行号，X=黑/O=白/.=空）、全量落子历史（编号、颜色、坐标、该手提子清单）、累计提子数、最近一手/最近提子、让子初始子（若有）、当前评估（若有）、开局信息（greeting）。必须让模型能引用「你刚才提掉我 N 颗子」等具体事实，并要求若 `lastCapture.by==='ai'`（大肥鱼刚提子）或 `lastCapture.by==='player'`（玩家刚提掉大肥鱼的子）时自然结合事件反应，允许像「哎呀，我这两颗子被你提掉了？等等，我刚才明明算过的……」这样说，但数字只能来自数据。
  - 诚实规则更新为「只依据给出的完整棋盘、历史、提子、评估说话；可以据此识别定式与提子，但不编造未给出的数字/死子/胜负」。
  - 5 档难度语气的提示词：relaxed 摸鱼、casual 陪练（会留机会、轻松）、friendly 棋友、serious 认真、master 全力（收起玩笑、锋芒毕露但欣赏好手）。
  - 其余情绪键、decision 状态机、防重复、`wantsUndo` 约束、长度校验保持不变。
- `katago.js`：`DIFFICULTY_VISITS` 调整为 5 档：relaxed≈24、casual≈38、friendly≈60、serious≈100、master≈160；各档候选手数/加权策略单调递进（摸鱼 top6 加权随机 → 陪练 top5 → 棋友 top3 → 认真 top2 → 全力最优）；`moveLoss/winrateLoss` 公式不变。
- 存储/测试同步更新：所有旧测试仍通过，新增 handicap 初始子、5 难度、新设置校验、listModels、greeting 场景、提子/全历史/棋盘提示词的断言。

## 13. 界面 v0.2 要求（前端设计师）

**整体风格**：去掉「AI 味」——不要紫色霓虹、蓝紫渐变堆叠、发光圆角卡片、无意义胶囊标签。改为有编辑感的东方棋室风格：温暖木色/墨色/宣纸底色、克制细线、印刷感标题、少量朱砂红点缀、真实纸张/木纹质感；保留用户素材里的角色与场景。全局字体换成 **霞鹜文楷**（`assets/fonts/LXGWWenKai-Regular.ttf`/`-Bold.ttf`）正文 + **马善政楷体**（`assets/fonts/MaShanZheng-Regular.ttf`）标题/大字（`@font-face` 本地加载，回退到 `KaiTi, STKaiti, Noto Serif SC, serif`）。界面文字全部中文，无「海边棋室/海边围棋」字样，产品名为「大肥鱼GO」。

1. **开屏**：`#screen-splash` 全屏纯黑底、白字。显示「大肥鱼GO」，旁边或左上是小巧的大肥鱼 logo（`assets/icons/logo-face.png`，`#splash-logo`），底部显示 `v0.2.0 · 测试版本 · 作者QQ：2985039856`（`#splash-version`）。启动至少展示约 1.8–2.2 秒（可点击跳过），淡出后进入标题页；应用启动期间一直显示它。
2. **标题页**：
   - 品牌「大肥鱼GO」；去掉海边字样；保留开局卡。
   - 棋盘 9/13/19 路；难度 5 档按钮 `#opt-difficulty [data-difficulty="relaxed|casual|friendly|serious|master"]` 文案 摸鱼/陪练/棋友/认真/全力，提示同步；执色 `#opt-color [data-color="B|W|nigiri|handicap"]`（执黑/执白/猜先/让子）。
   - 选「让子」时显示 `#opt-handicap`：谁让谁按钮 `[data-giver="player|ai"]`（我让大肥鱼 / 大肥鱼让我）；让子数 `[data-handicap-count="2|3|4|5"]`；说明「受让方执黑先摆子，白方先行，贴 0.5 目」。提示文本按选择动态更新。
   - 选「猜先」点开始 → 打开 `#nigiri-modal`：第一步「大肥鱼抓了一把白子，猜单还是双？」按钮 `#btn-guess-odd` / `#btn-guess-even`；随后揭示抓子数 1–9 与结果（`#nigiri-result` 文本）：猜对玩家执黑、猜错大肥鱼执黑；按钮 `#btn-nigiri-start`（开始对局）、`#btn-nigiri-cancel`（返回）。不进入对局不显示猜先结果。
   - 形态选择 `#opt-form [data-form="q|mature"]` 与 HUD 的形态按钮只在标题页可用；进入对局后隐藏/禁用 `#btn-form-toggle`，对局中不得改变形态；读取已有设置。
   - 「继续上局」「设置」保留；版本号动态显示 0.2。
3. **对局页**：
   - `#btn-form-toggle` 在对局页不可见/不可用；HUD 可以只保留状态药丸+设置。
   - 棋盘主题：读取 `assets/themes/index.json`（见 §14），渲染当前 `settings.theme` 的棋盘与棋子。`classic` 为按棋盘尺寸切换的原始棋盘 SVG（`kind:'svg'`）；其余内置主题 `kind:'texture'`：用主题 `board.png` 作棋盘底图，叠加由前端按尺寸绘制的 SVG 网格线+星位（线色取 manifest 的 `lineColor`，行列几何：边距= `1/(size+1)`，交叉点位置 `(i+1)/(size+1)`，与现有棋盘一致），黑白子使用主题的 `black.png` / `white.png`；落子点 `.point[data-x][data-y]`、悬停预览、最后一手标记、提子数等保留可用。切换主题通过设置保存+刷新生效（或即时生效，自由实现）。
   - 规则与流程：用 GoGame 支持 `initialStones`；主题/难度/形态均从设置读取。开局解析 `colorMode`：
     - 让子：`initialStones` 取星位前 N 子（黑），`komi=0.5`，受让方执黑，白方先行；`handicapGiver='ai'` → 玩家执黑、AI 执白先行（AI 首手）；`handicapGiver='player'` → 玩家执白、AI 执黑（玩家先行，AI 已预置黑子）。
     - 猜先：`nigiri-modal` 结果决定执色；玩家执白时 AI 执黑先行。
     - 普通：`B`/`W` 直接。
     - 棋盘元信息按实际显示（让子显示「让 N 子 · 贴 0.5 目」，普通「黑贴 7.5 目」），`#meta-size` 等保留。
   - 每次新对局（含继续/新对局/再来一盘）都必须重新调用 `reaction({event:'greeting', opening:...})`，传入解析后的 playerColor/aiColor/opening 信息；不得复用上一局缓存问候语。DeepSeek 未配置/失败时由后端兜底给出多样化开场，前端不要再硬编码固定「猜先！不许偷看我手里！」。对局中「新对局」沿用当前设置（含形态），同样重新取开场白。
   - 走棋/聊天调用 payload 都加上 §12 的 `position`（完整 `moves`/`boardRows`/`captures`/`lastMove`/`lastCapture`/`initialStones`）及可选 `evaluation`；`evaluation` 可由最近一次 KataGo 分析的 rootInfo 换算为黑方视角（`blackWinrate`、`blackLead`），没有就不传。旧 `lastMoves` 保留。
   - 新增按钮：`#btn-position`「形势判断」、`#btn-situation`「局势判断」。点击后禁用按钮/显示「判断中…」，调用 `window.dafeiyu.analyze({boardSize, moves: g.gtpMoves(), initialStones: g.initialStonesGtp(), komi:g.komi, maxVisits: 120})`；用 rootInfo 换算黑方视角（若 `root.currentPlayer` 或 `g.turn` 为黑则直接用，白则取反/`1-winrate`；以 `g.turn` 为准与引擎一致）：形势判断展示黑/白领先目数（如「黑棋领先约 3.2 目」/「白棋领先约 1.8 目」），局势判断展示黑棋胜率与白棋胜率及大肥鱼胜率（整数百分比）。结果展示在 `#analysis-panel`（含 `#analysis-title`、`#analysis-body`、`#btn-analysis-close`），有 loading/错误态，不影响棋局/聊天/存档；新落子/切换界面时清除结果。测试钩子 `#analysis-panel`、标题与内容文本可读，`window.__dafeiyu.getState().analysis` 可返回最近结果（`{type:'position'|'situation', blackLead?, blackWinrate?}` 或 null）。
   - 其余对局流程、悔棋、存档、聊天、结束层保留；存档 snapshot 增加 `colorMode`/`handicapGiver`/`handicapCount`/`initialStones` 已在 `game.toJSON()` 里，恢复需正确建立 GoGame（有让子时 `turn='W'` 等）与已解析的 playerColor/aiColor；继续对局不重新问候。
4. **设置弹窗**（高级感、分区）：
   - 用分页/侧栏分区，至少：`[data-settings-tab="provider"]` 模型供应商、`[data-settings-tab="image"]` 图像、`[data-settings-tab="sound"]` 声音、`[data-settings-tab="about"]` 关于/引擎。默认打开供应商页或上次页均可；元素 id 稳定：
     - 供应商：`#select-provider`（DeepSeek 官方 / 自定义 OpenAI 兼容），`#input-api-key`（password，支持显示/隐藏，留空不修改），`#input-api-base`，`#input-model`（文本输入 + `<datalist id="model-datalist">`），`#btn-fetch-models`（获取模型列表），`#models-status`，`#api-status`，`#btn-get-key`，`#btn-save-settings`，`#btn-clear-key`，`#btn-close-settings`。获取模型：取当前输入框的 apiBase 和 apiKey（有输入则传），调 `listModels`；loading 禁止重复点击，成功填充 datalist 与 `#models-status`（显示数量并可点击选项填入模型），失败显示中文错误；保存后刷新 `#api-status`/`#api-pill`（本地台词 vs DeepSeek/模型）。API 地址按 https（本地代理可 http）校验并提示。Key 永不在任何界面/控制台/DOM 暴露明文（password 输入除外）。
     - 图像：主题选择 `#theme-options` 内 `[data-theme="<id>"]`（至少 classic + 5 个 Sabaki 主题；显示主题名/作者与棋盘/黑白子预览缩略图，选中态明确，列表来自 assets/themes/index.json）；窗口模式 `#opt-window-mode [data-mode="window|fullscreen|frameless"]`（窗口/全屏/无边框）；分辨率 `#select-resolution`（1360x860、1280x720、1600x900、1920x1080）。保存设置并调用 `applyWindowSettings()`；窗口模式变更可重建窗口（见 §12，先保存当前对局；重建后 `?resume=1` 自动继续）。
       - **背景选择**：图像分区内增加 `#background-options`，按 `assets/backgrounds/index.json` 渲染 8 个背景卡片 `[data-background="<id>"]`（带缩略图与中文名：金色海湾/晴晨白帆/听雨海湾/月下灯塔/棋院静午/江南听荷/雪岭壁炉/云端夜咖）；默认 `golden-bay`。设置保存到 `background`，并即时/保存后应用到标题页背景、对局页背景、角色舞台 `stage-bg` 等所有棋室场景（保留压暗蒙层与文字可读性）；背景图加载失败回退 golden-bay。该设置与棋盘主题 `theme` 独立，可分别更换。测试钩子暴露 `window.__dafeiyu.getState().background`。
     - 声音：`#chk-sound` 音效总开关、`#chk-voice` 大肥鱼语音开关；说明本地合成，不联网。
     - 关于/引擎：`#engine-info`（引擎状态/模型/后端），版本 0.2.0，测试版本，作者QQ：2985039856，KataGo/主题/字体/语音来源与许可说明；保留「获取 API Key」链接（`https://platform.deepseek.com/api_keys`）。
   - 设置弹窗需适配小窗口/无边框窗口，可滚动。
5. **窗口交互**：无边框窗口模式下，`body` 加 `frameless` 类；`#window-controls` 显示三个按钮 `#win-min` / `#win-max` / `#win-close`，点击分别调 `minimizeWindow`/`toggleMaximizeWindow`/`closeWindow`；顶部有可拖拽区域（`-webkit-app-region: drag`）且按钮等可交互元素设 `no-drag`；窗口模式切换通过设置保存生效。全屏模式下无自定义控制条。若因重建窗口带 `?resume=1`：boot 完成后若有存档自动恢复对局（跳过标题页/不重发问候）；否则正常到标题页。
6. **音效/语音**（`assets/sounds/manifest.json`，见 §14）：落子播放 `stoneBlack`/`stoneWhite`（真实木石「咔哒」声），提子播放 `capture`，按钮/弹窗/终局用 `uiClick`/`uiOpen`/`win`/`lose`；语音按 reaction 的 emotion/event 从 `voices` 随机播放（避免连续重复），如 greeting/happy/smirk/coquettish/surprised/pout/thinking/holding；sound=false 全部静音；voice=false 只停语音，音效保留；播放失败静默不影响游戏；可缓存音频对象。开场/请求悔棋等也可播放对应短语音（如「嗯？」「哼」）。不要用外部网络音频。
7. **测试钩子**：保留旧 id（除形态按钮在对局中应隐藏）；新增 splash、nigiri、handicap、analysis、settings、theme、window 控件等如上。`window.__dafeiyu.getState()` 至少包含：`screen, form, difficulty, colorMode, theme, windowMode, pending, turn, moveNumber, historyLength, aiThinking, chatLog, result, analysis, lastGreeting, hasApiKey, apiSource`。`getGameSnapshot()` 保留。`window.__dafeiyu` 不暴露 key。所有关键按钮/字段 id 与上述一致；冒烟脚本后续会按这些 id 更新。

## 14. 资产 v0.2（simple任务执行员）

全部输出到 `assets/`（原 `assets/art`, `assets/icons` 不动；`assets/art_raw` 只读、不打包）。

1. **主题** `assets/themes/`：从已下载的 Sabaki 主题源码 `vendor/themes-src/`（photorealistic、geovens、subdued、billhails、upsided）选取至少 5 个做成内置主题：`woodstone`（geovens Wood Stone）、`cartoon`（geovens Cartoon）、`subdued`（subdued）、`baduktv`（upsided BadukTV）、`happy-stones`（upsided Happy Stones）。每个主题目录 `assets/themes/<id>/board.png`（正方形、至少 800×800 或保持原质量；非正方形底板用居中 cover 裁成正方形；如原图带透明/尺寸异常请检查）、`black.png`、`white.png`（透明背景，建议方形 ≤512，等比缩放，保留完整形体，不要裁掉阴影/边缘；原图若带多枚变体只取一张主图）。生成 `assets/themes/index.json`：
   ```json
   { "themes": [
     { "id":"classic", "name":"经典木纹", "author":"大肥鱼GO", "license":"项目素材", "kind":"svg", "boards":{"9":"../../assets/art/08_棋具/05_9路棋盘.svg","13":"../../assets/art/08_棋具/06_13路棋盘.svg","19":"../../assets/art/08_棋具/07_19路棋盘.svg"}, "blackStone":"../../assets/art/08_棋具/01_黑子.png", "whiteStone":"../../assets/art/08_棋具/02_白子.png", "lineColor":"#3a2a1a", "backgroundColor":"#e6b877", "source":"" },
     { "id":"woodstone", "name":"木与石", "author":"geovens", "license":"免费使用并署名作者", "kind":"texture", "board":"../../assets/themes/woodstone/board.png", "blackStone":"../../assets/themes/woodstone/black.png", "whiteStone":"../../assets/themes/woodstone/white.png", "lineColor":"#955908", "backgroundColor":"#d1ae84", "source":"https://github.com/geovens/Sabaki-Theme" }
     // …其余 4 个主题同构：subdued（lineColor 取主题色/深色 #2e2e2e 或合适值，backgroundColor #d2ac76）、baduktv（lineColor #3c392f, backgroundColor 从底图估计）、happy-stones（合适深色线）
   ] }
   ```
   并写 `assets/themes/ATTRIBUTION.md`，逐主题记录作者、来源、许可/署名要求。注意 geovens readme 要求可用于其它围棋应用但必须署名作者。保留下载的许可文本到对应主题目录 `LICENSE.txt`（可汇总）。主题资源会被 electron-builder 打进 `assets/themes/**/*`，控制每张图 ≤ ~2MB（可压缩 PNG/缩放至 1024 以内），总大小 < 15MB。
2. **字体** `assets/fonts/`：下载开源字体（OFL）并落盘：
   - `LXGWWenKai-Regular.ttf`（霞鹜文楷 Regular，最新版；如发布无该文件名，取同义 Regular 字体文件重命名）
   - `LXGWWenKai-Bold.ttf`（Bold；若拿不到可用 Medium/Bold 任一同族粗体重命名）
   - `MaShanZheng-Regular.ttf`（马善政楷体；Google Fonts 仓库 `https://raw.githubusercontent.com/google/fonts/main/ofl/mashanzheng/MaShanZheng-Regular.ttf`，已确认可下载）
   - 许可文本 `OFL-LXGWWenKai.txt`、`OFL-MaShanZheng.txt`（取各自仓库 LICENSE/OFL）；把下载脚本存 `scripts/download-fonts.*`。
   - 字体下载慢时可放后台，不要阻塞主题/音效。
3. **声音与语音** `assets/sounds/`（用脚本 `scripts/generate-sounds.py` / `scripts/generate-voices.ps1` 留档）：
   - 音效（16-bit PCM WAV，单声道 44.1kHz 或 32kHz，短促≤0.6s，音量适中、自然不电子）：`stone-black.wav`、`stone-white.wav`（真实木石落子「咔哒」——噪声脉冲+木质共振/低通衰减，两个略有音高/力度差异）、`capture.wav`（迅速连续的 2–4 下轻碰/提子声）、`ui-click.wav`（柔和木质点击）、`ui-open.wav`（轻纸/木开合）、`undo.wav`（轻微回退声）、`notify.wav`、`win.wav`、`lose.wav`。尽量衰减快、无长尾，不要用纯正弦「叮」。
   - 语音：本机 Windows PowerShell 5.1 的 `System.Speech.Synthesis` 已装中文女声 **Microsoft Huihui Desktop (zh-CN)**，用它离线合成短促非语义/拟声词，保存 WAV（建议 16kHz/16-bit mono；比 44.1k 更轻），每个类别 2–3 个变体，语速可略快（Rate +2~+4）：greeting（「来啦」「嗯？坐吧」）、happy（「嘿嘿」「好耶」）、smirk（「哼哼」「嘻嘻」）、coquettish（「嗯～」「拜托嘛」）、surprised（「哎呀」「咦？」）、pout（「哼」「唔」）、thinking（「嗯……」「让我想想」）、holding（「好」「嗯」）。文件名 `voice-<key>-<n>.wav`，例如 `voice-greeting-1.wav`。写好 `assets/sounds/manifest.json`：
     ```json
     {
       "effects": {"stoneBlack":"stone-black.wav","stoneWhite":"stone-white.wav","capture":"capture.wav","uiClick":"ui-click.wav","uiOpen":"ui-open.wav","undo":"undo.wav","notify":"notify.wav","win":"win.wav","lose":"lose.wav"},
       "voices": {"greeting":["voice-greeting-1.wav","voice-greeting-2.wav"], "happy":[...], "smirk":[...], "coquettish":[...], "surprised":[...], "pout":[...], "thinking":[...], "holding":[...]}
     }
     ```
     每类至少 2 个文件。确认所有 WAV 头有效、时长 0.2–1.5s、有非静音样本；写 `assets/sounds/README.md` 说明来源（本地 Huihui TTS 合成，可替换为真人录音）。生成脚本要能重跑。
4. **开屏 logo**：`assets/icons/logo-face.png`（256×256 或 512×512 透明背景；从清洗后的 `assets/art/02_Q版/01_迎接.png` 取头/上半部分裁成方形，含呆毛与耳鳍，小尺寸清晰；用于开屏与页头 logo 小图）。保持现有 icon.png/icon.ico。
5. 完成后报告：主题清单与体积、字体文件/大小、声音文件数量/时长统计、logo 路径，自检（图片可读、WAV 可读、字体文件有效 TTF/OTF）。

**追加背景资产（主管已落盘）**：用户新增 8 张 1672×941 背景图，已由主管从 `大肥鱼_设计与美术\04_海景棋室` 复制并重命名为 `assets/backgrounds/{golden-bay,morning-sails,rainy-bay,moon-lighthouse,quiet-dojo,lotus-garden,snow-fireplace,cloud-cafe}.png` 并写好 `assets/backgrounds/index.json`（中文名依次为 金色海湾、晴晨白帆、听雨海湾、月下灯塔、棋院静午、江南听荷、雪岭壁炉、云端夜咖，路径相对 renderer 为 `../../assets/backgrounds/<file>.png`）。simple 不要覆盖这些文件；如愿意可在 LATER 做 PNG→高压缩/WebP 优化但保持路径与文件名不变（本轮优先不改）。

## 15. 文档 v0.2（主管 + 各模块作者）

- 项目下新增 `docs/ARCHITECTURE.md`（完整架构：进程/模块/数据流/IPC/状态机/棋盘主题/窗口/存储/构建/测试；便于其他 Agent 接手，含文件地图和关键约束）与 `docs/CHANGELOG.md`（v0.1.0 初始版、v0.2.0 全部修改历史与已知限制）。更新 README（产品名 大肥鱼GO、版本 0.2.0、新功能、主题/字体/语音署名、升级说明、旧数据迁移、测试与打包）。

## 16. e2e / 验收 v0.2

- 冒烟/独立验收至少覆盖：开屏→标题（版本/QQ）；不出现海边字样；形态仅标题可选、对局中隐藏；5 难度可选；猜先流程（单/双→结果→开局执色正确）；让子（两种方向、让 2 子、贴 0.5、初始黑子在盘、白方先行/AI 先行正确）；开场白多样化（无 API 时两次不同随机/或 DeepSeek 时 source=deepseek 且包含 opening 语境）；对局中点击形势判断/局势判断出结果（非空中文/百分比）；设置中供应商区可获取模型列表（可用本地 mock 或无 Key 错误路径）、主题选择（至少 5 Sabaki + classic）、窗口模式/分辨率设置（窗口/全屏/无边框、分辨率落盘，重建带 resume）；音效/语音开关与文件可加载；完整历史/棋盘/提子 payload 传给后端（单元测试可断言 prompt 含棋盘、全部手数、提子信息；用 mock DeepSeek 或直接测 dialogue.js）；新的文本求悔棋/悔棋等原功能回归；打包后免安装版可启动并跑通关键流程。

## 17. v0.3 契约增补（用户 12 条需求，2026-12-17）

> 基线：v0.2.0 Git tag `914fa94`；本版本在 `v0.3-dev` 分支。版本号 0.3.0。旧字段/接口保持兼容。

### 17.1 主进程窗口
- `BrowserWindow` 恒 `frame:false`（window / frameless 视觉一致）；`fullscreen` 模式用 `fullscreen:true` / `win.setFullScreen`。`window:apply` 立即生效、不再重建窗口：fullscreen → `setFullScreen(true)`；其他 → `setFullScreen(false)` + `setContentSize(w,h)`（如最大化先还原）；返回 `{ok:true, recreated:false}`。
- 自绘标题栏由渲染层负责（38px，`-webkit-app-region: drag`；窗口控制按钮 `no-drag`）；全屏时隐藏；主进程仍用 `window:minimize / window:toggle-maximize / window:close` IPC。

### 17.2 渲染层新增 DOM/状态（供测试与其他成员）
- 标题：`#app-titlebar`（`[data-logo]`、`#window-controls`），`#title-landing`（`#btn-landing-play`、`#btn-landing-settings`、`#btn-landing-exit`），`#title-setup`（`#btn-setup-back` + 原设置表单），`.title-footer-v03`（`#title-version`、QQ、规则），`#title-bubble`（默认 `hidden`；`#title-speech`），`#title-character-img`（可点击/键盘）。
- 对局：`#btn-menu`（三横线）打开 `#game-menu`（`#game-menu-meta`、`#menu-difficulty [data-menu-difficulty=relaxed|casual|friendly|serious|master]`、`#menu-settings`、`#menu-resign`、`#menu-discard-exit`、`#menu-save-exit`、`#menu-close`）。`#board-ownership` 归属点覆盖层（`.ownership-dot--b/--w`）。旧 `.game-topbar/#btn-newgame/#btn-back/#btn-resign/#emotion-label` 等已移除。
- `window.__dafeiyu.getState()` 追加：`titleView`、`titleEmotion`、`titleBubbleVisible`、`gameMenuOpen`、`idleArmed`、`ownership`、`ownershipDots`、`appTitlebarVisible`、`titlebarCustom`、`reactionInFlight`。测试钩子：`setTitleBubbleMs(ms)`（100–10000，默认 3600）、`triggerIdleNudge()`（仅 `idleAllowed()` 时走同一 `fireReaction` 链路）。
- 新设置/状态字段：无新增 storage 字段；难度中途修改复用 `difficulty` 并 `saveSettings({difficulty})` + `scheduleSave()`。

### 17.3 DialogueService v0.3
- `EVENTS` 追加 `idle_nudge`。reaction 返回结构不变；`idle_nudge` 恒 `wantsUndo=false`、`allowUndoRequest` 无效。
- `reaction` 提示词/后置校验：当本次 reaction 内没有玩家发言时，模型不得声称“被玩家夸/玩家说过…”或索要夸奖（违规 → 改用本地台词并返回 `error`）。`recentLines` 仅用于避免重复，不得当作玩家行为。
- `chat` 提示词明确玩家=人类、大肥鱼=AI 及执色；pending 语义固定：
  - `ai_request`：大肥鱼请求玩家允许大肥鱼悔棋；玩家答应= `accept_ai_undo`，玩家拒绝=`decline_ai_undo`。
  - `player_request`：玩家请求大肥鱼允许玩家悔棋；大肥鱼可 `accept_player_undo` / `decline_player_undo` / `hold_player_request`。
  - `pending=null`：`decision=none`，除玩家提出悔棋且 `canPlayerUndo=true`；`canPlayerUndo=false` 时必须拒绝但不得状态越权（渲染层仍二次校验）。
- 本地意图 `threatWarning`（吃/提/断/围/征/杀/紧气/收气 + 目标）：回复应直面威胁，不问“你打算下哪里”；本地/提示词/兜底/知识块不得出现“海边/海边棋室/海景棋室”。
- `reaction` 的 `maxTokens`：`idle_nudge` 为 260，其余 180；`chat` 260。

### 17.4 音频资产
- `assets/sounds/manifest.json`：`effects` 10 键（含 `uiOption: "ui-option.wav"`）；`voices` 8 类，映射为用户提供录音：`greeting=[voice-happy-giggle.wav]`、`happy=[voice-happy-laugh.wav,voice-happy-giggle.wav]`、`smirk=[voice-happy-giggle.wav,voice-happy-laugh.wav]`、`coquettish=[voice-surprised-soft.wav,voice-sad-choke.wav]`、`surprised=[voice-surprised-short.wav,voice-surprised-soft.wav]`、`pout=[voice-sad-sob.wav,voice-sad-choke.wav]`、`thinking=[voice-surprised-soft.wav]`、`holding=[voice-happy-giggle.wav]`。
- 旧 16 个 SAPI `voice-*.wav` 删除；来源/许可 `assets/sounds/ATTRIBUTION-v0.3.md`（効果音ラボ、Pocket Sound），**任何再分发须保留署名与链接，不得单独提供原音素材**。

### 17.5 验收要点（v0.3 e2e）
- 起始页文字按钮、底部信息、不可选中、旧右上设置/顶栏消失；点击大肥鱼缩小/回弹/表情变化/气泡自动隐藏；设置子页与返回；自绘标题栏及窗口控制。
- 对局：全屏背景（cover/无 blur）、角色无框且放大、左上三横线、无旧顶栏/表情文字/底部认输；落子与 AI；形势判断归属点（含关闭清除、ownership 长度 81）与局势判断；聊天无海边/无被夸/威胁回应；idle_nudge；菜单改难度落盘/继续/认输确认/保存退出→继续上局/不保存退出清档。
- 音频清单（10 effects + 8 voices）；无 renderer console error；打包免安装版与安装包各实跑一遍。v0.3 开发版 e2e = 63 项（`test/electron-smoke.js` 已重写）。

## 18. v0.4 契约增补（2026-12-18，用户 8 条更新）

> 基线：v0.3.0（提交 `a798847`，标签 `v0.3.0`）。v0.4 在分支 `v0.4-dev`。版本号 0.4.0。

### 18.1 设置与存储
- `storage.js` 新增字段 `aiDelay: 'instant' | 'human' | 'long'`，**默认 `'human'`**；非法值忽略保留旧值；旧 `settings.json` 缺字段时补默认。`getSettings()` 返回该字段；`saveSettings({aiDelay})` 接受合法值。
- 设置 UI：`data-settings-tab="match"` 对应 `#settings-panel-match`（「对局」页）；`#opt-ai-delay [data-ai-delay=instant|human|long]` 与 `#opt-form-settings [data-settings-form=q|mature]`。点击只修改 `state.draft.aiDelay/form`（active/aria-pressed 同步），点 `#btn-save-settings` 后才落盘；`openSettings('match')` 为对局菜单「设置」入口。`initialDraft()` 是唯一草稿形状。
- 形态（Q版/成熟版）只在此设置页展示；`#title-setup` 不再有 `#opt-form` 或 `data-form` 按钮；其它页面/菜单文字不得出现“Q 版 / 成熟版 / 形态”。`state.form` 为全局设置；`beginGame` 不接收 `form`，`continueGame` 不恢复 `saved.form`；保存设置后立即应用到标题页/对局角色。
- 保存设置时若对局进行中，`boardSize/difficulty/colorMode/handicapGiver/handicapCount` 不被设置对象覆盖；`form/aiDelay/theme/background/windowMode/resolution/sound/voice/provider/API` 正常更新。

### 18.2 落子节奏与笑声
- `AI_DELAY = { instant:{minMs:0,maxMs:0}, human:{minMs:3000,maxMs:10000}, long:{minMs:5000,maxMs:20000} }`；`pickAiDelayMs()` 在范围内均匀随机（`min + randInt(max-min+1)`）。`scheduleAIMove()` 在调用 `getMove` 前等待；等待中 `aiThinking=true` 且 `getState().aiDelayPending=true`、`aiDelayPlannedMs=delay`。`invalidateAsync()` 取消等待并 resolve(false)；被取消的旧 AI 请求不得落子。`handleResign()` 允许在 AI 思考/等待时打开确认框；确认后 `finishGame()` 取消等待。
- 笑的语音（`happy`/`smirk`/`greeting`/`holding`）：`fireReaction` 常规对局反应调用 `playVoice(emo,{routine:true})` 时直接跳过并计入 `voiceStats.routineLaughSkipped`；其余调用受 15 秒全局 `lastLaughAt` 冷却（超时才会再播并计入 `voiceStats.laughPlayed`）；`otherPlayed` 统计非笑语音。调试钩子 `window.__dafeiyu.isRoutineLaughSkipped()` 返回本次是否被跳过（测试用，会增加一次 skipped 计数）。

### 18.3 判断面板与对局菜单
- `#analysis-panel` 必须位于 `.board-column` 内 `.board-head` 与 `.board-shell` 之间，以流式布局占位，不得使用 `position:absolute` 覆盖棋盘；e2e 通过矩形相交判断验证形势/局势判断面板与 `#board` 不相交。
- 对局菜单按钮顺序：`#menu-settings` 设置、`#menu-restart` 重新对局、`#menu-resign` 认输、`#menu-discard-exit` 不保存退出、`#menu-save-exit` 保存退出、`#menu-close` 继续对局。菜单标题 `#game-menu-title` 为“对局暂停”，无 kicker/装饰文案。
- `restartGameFromMenu()`：记 `state.gameConfig`（棋盘、让子方/子数、colorMode；continue 时重建）；保留当前 `state.difficulty` 与 `state.form`。非猜先：清掉异步/分析后直接 `beginGame(makeConfig({}))`（棋盘、执色/让子与原来一致；chat/greeting 重置；gameId 自增）。猜先：清旧局并 `clearGame()`，切回 `title-setup` 并 `openNigiriModal()`；猜完由 `startFromNigiri()` 开新局。取消猜先则停在开局设置子页（可改设置后重新开始）。重新对局不弹确认，会清掉当前未保存进度。

### 18.4 字体 / 顶栏 / 装饰文字 / 图标
- 字体资产固定为：`assets/fonts/SmileySans-Oblique.ttf`（内部 family `Smiley Sans`，v2.0.1，OFL）与 `assets/fonts/NotoSansSC-VF.ttf`（family `Noto Sans SC`，可变 100–900，OFL），许可 `OFL-SmileySans.txt` / `OFL-NotoSansSC.txt`；不得恢复旧 LXGW/MaShan 文件或 `@font-face` 引用。CSS `--font-body` 以 Noto Sans SC 开头，`--font-display` 以 Smiley Sans 开头。
- 自绘标题栏 `.app-titlebar` 在 v0.4 必须保持透明融合：`backgroundColor` 计算值为 `rgba(0, 0, 0, 0)`、`backgroundImage:none`、无下边框/阴影、`height:38px`；`.screen` `top:0`；页面内容通过 `padding-top: calc(var(--titlebar-h) + …)` 避开顶栏；全屏 `--titlebar-h:0px`、顶栏隐藏。背景图（`.game-bg`）top=0 且覆盖整屏。Toast 仍位于顶栏中央（`z-index:700`）。
- 以下 DOM/文案必须不存在：`.app-titlebar-hint`、`.title-eyebrow`、`.title-sub`、`.title-brush`、`.tabs-foot`、`.game-menu-kicker`、stage 名下的 `<small>DAFEIYU</small>`、文案“手谈”“闲话”“摆开一局棋”“先歇一口气”。设置页导语/关于页可保留必要功能说明但不得重新加入古风/抒情装饰短句。
- 打包图标/版本：build 顶层 `"afterPack":"scripts/after-pack.js"`、`win.signAndEditExecutable:false`；`scripts/tools/rcedit-x64.exe` 随项目。afterPack 必须把 `assets/icons/icon.ico` 与版本信息写入 `appOutDir/大肥鱼GO.exe`：`ProductName/CompanyName/FileDescription=大肥鱼GO`、`FileVersion/ProductVersion=0.4.0.0`、`OriginalFilename=大肥鱼GO.exe`；写入失败（exe 短暂占用）时重试若干次。免安装目录中该 exe 随后改名 `DafeiyuGo-core.exe`（版本信息/图标不变）；NSIS 包内安装的 `大肥鱼GO.exe` 需为已打补丁版本；`大肥鱼GO.exe` 启动器与安装包继续显示大肥鱼图标。

### 18.5 调试状态与验收
- `window.__dafeiyu.getState()` v0.4 追加：`aiDelay`、`aiDelayPlannedMs`、`aiDelayPending`、`voiceStats`、`gameConfig`、`boardSize`、`settingsOpen`、`settingsTab`。
- v0.4 `test/electron-smoke.js` 共 **90 项**：除 v0.3 核心流程外，覆盖透明顶栏、Smiley/Noto 字体加载、装饰文字/水印移除、设置「对局」页（3 档速度默认人类、2 档形态仅在设置、草稿修改需保存）、形态移入设置后的标题/开局/对局/续局/猜先重开全程隐藏、人类速度真实等待与延迟范围、routine 笑声跳过与统计、判断条与棋盘不相交（形势/局势）、游戏内设置默认打开「对局」页、普通重新对局与猜先重新对局、安装包/图标在构建链验证（另由 PowerShell 脚本核对）。单测 `node --test test/unit` = 88 项；`check-assets.py` = 130 项。

## 19. v0.5 契约增补（2026-12-18，用户 9 条更新）

> 基线：`v0.4.0`（提交 `ca63e3b`，标签 `v0.4.0`），分支 `v0.5-dev`；版本号 **0.5.0**。**本节覆盖 §18 中与本节冲突的旧约定**（字体、AI 速度、判断面板布局等）；第一节至 §17 的接口如未冲突仍有效。

### 19.1 版本、字体、首页与顶栏
- 字体资产恢复 v0.3：`assets/fonts/LXGWWenKai-Regular.ttf`、`LXGWWenKai-Bold.ttf`（v1.530 Medium 重命名为 Bold）、`MaShanZheng-Regular.ttf` + 两份 OFL + README；不得再引用 `SmileySans`/`NotoSansSC-VF`。`styles.css` 顶部 `@font-face` 的 family 为 `LXGW WenKai` 与 `Ma Shan Zheng`，`--font-body` 以 LXGW WenKai 开头、`--font-display` 以 Ma Shan Zheng 开头、`--font-num` 为 Georgia 系。
- 首页 `.landing-actions` 三行：第一行 `#btn-landing-play`（与大肥鱼对局）、`#btn-landing-settings`（设置，次要）、`#btn-landing-exit`（退出，次要）；第二行 `#btn-landing-study`（和大肥鱼学棋）；第三行 `#btn-landing-records`（我的棋谱）。`.landing-row` 三组；仍不得出现“手谈/闲话/摆开”等装饰文字。
- `applyWindowChrome()` 在 `state.screen==='title'|'study'` 时给 `body` 加 `is-chrome-minimal`；此时 `.app-titlebar` 透明并右对齐窗口按钮、`.app-titlebar-brand` 隐藏（首页/学棋/我的棋谱/复盘只看见右上角窗口按钮）。对局页保持透明品牌顶栏。`is-fullscreen` 时顶栏仍隐藏。
- `AI_DELAY = { instant:{0,0}, human:{1000,5000}, long:{3000,10000} }`，默认 human；设置页文案「人类：每手 1–5 秒」「长考：每手 3–10 秒」。

### 19.2 形势/局势判断悬浮窗与双方目数
- `#analysis-panel` 与 `#analysis-territory`（形势判断的双方目数）在 `.board-column` 内；CSS 必须 `position:fixed`、`z-index:80`，作为悬浮窗且**不得挤占 `.board-shell` 尺寸**。`.analysis-head` 为拖动把手（`cursor:grab`），内含 `#analysis-title` 与 `#btn-analysis-close`。
- `app.js`：`clampAnalysisPos/ensureAnalysisPlacement/bindAnalysisDrag`；`state.analysisPos={left,top}` 在会话内保持，拖动/窗口大小变化后夹在视口内；`requestAnalysis('position'|'situation')` 共用同一个 `#analysis-panel`。`position` 时 `#analysis-body` 显示领先目数、`#analysis-territory` 显示“黑方约 X 目 · 白方约 Y 目（含贴目 …）”，由 `g.localScore()` 与 `blackLead` 折算；`situation` 隐藏 `#analysis-territory`。关闭/Escape `hideAnalysis()` 需清理归属点并隐藏目数行；`getState()` 暴露 `analysisPos`。

### 19.3 对话事件、提议与数子
- `dialogue.js` `EVENTS` 新增 `ai_resign_request`、`ai_count_request`、`count_agree`、`count_refuse`，带本地台词与提示词/校验，reaction 返回结构不变且 `wantsUndo:false`。
- `app.js` 新状态：`proposal:{type:'resign'|'count',line,blackWinrate?,blackLead?}|null`、`proposalBusy`、`aiProposalAsked:{resign,count}`、`countRequestBusy`、`recordSaved`。`#proposal-bar`（在棋盘列、`.board-shell` 前）显示 `#proposal-message` 与 `#btn-proposal-accept`/`#btn-proposal-decline`；resign 按钮文案“同意认输/再下下”，count 按钮“同意数子/继续下”。提议/等待期间 `canPlayerAct()` 为 false、`#btn-count`/`#btn-pass` 禁用、输入框锁定、不触发 idle。
- AI 主动提议：`requestPreEval()` 成功后在玩家回合调用 `maybeAiProposal`，最少手数 9 路 7 / 13 路 10 / 19 路 16；`aiWinrate<=0.08` 且未问过认输 → resign，`aiWinrate>=0.90` 且未问过数子 → count；以 35% 概率提出，每类每局最多一次；通过 `reaction` 取台词，`presentProposal` 推聊天/语音/气泡并显示条。同意 resign 调 `g.resign(state.aiColor)`；同意 count / 玩家申请数子被同意都走 `finishByCountingWithStats(g,blackWinrate,blackLead,'count')`，设置 `g.result={reason:'count',engine:true,...}` 并进入结果层（结果副标题“双方同意数子，终局结算”）；拒绝仅清 proposal/推系统消息并继续对局。
- `#btn-count`（申请数子）只在玩家回合且无其他锁定时可用；点击后 `analyze({maxVisits:80})`，用 AI 视角的 `aiWinrate/aiLead` 判定：`aiWinrate>=0.88 || aiWinrate<=0.12 || |aiLead|>=阈值`，阈值 `countLeadThreshold(size)= size>=19?10 : size>=13?7 : 4.5`；同意/拒绝台词来自 `count_agree/count_refuse`，同意立即数子结算，拒绝继续。判定纯函数名 `countDecision`。
- 测试钩子：`window.__dafeiyu.countDecisionForTest(aiWin,aiLead,size)`、`window.__dafeiyu.debugForceProposal(type[,blackWinrate,blackLead])`。`getState()` v0.5 追加 `proposal`、`proposalBusy`、`countRequestBusy`、`aiProposalAsked`、`recordSaved`、`analysisPos`。   *注意：`debugForceProposal` 直接呈现提议，不消耗概率、不写 `aiProposalAsked`。*
- 确认认输：`#btn-confirm-resign` 的监听必须调用外层 `confirmResign()`（v0.4 因同名局部变量遮蔽导致无反应；v0.5 已改名 `confirmResignBtn`）。e2e 必须真实点击并验证结果层。

### 19.4 棋谱库、学棋、复盘与我的棋谱
- `src/main/sgf.js` UMD：`parseSgf(text)` 解析 SGF 主线，返回 `{boardSize:9|13|19, komi, initialStones:[{color:'B'|'W',x,y}], moves:[{color,move:'D4'|'pass',x,y|null}], name?}`；支持 `SZ`、`KM`、`GN`、`AB/AW`、`B/W`（含 `[]` pass），不解析变化图；非法抛中文错误。`toSgf(record)` 输出合法 SGF。浏览器名 `window.DafeiyuSgf`。
- `storage.js` Store 新增棋谱库：`records.json`；`listRecords()` 新到旧深拷贝；`saveRecord(record)` 校验（`boardSize∈{9,13,19}`、`komi` 有限 0–50、`name`≤60 字默认“未命名棋谱”、`source∈{game,review,import}`、`initialStones≤25`、`moves≤1000`、`move` 合法 GTP/`pass`）返回 `{ok:true,record}|{ok:false,error}`，最多保留 300 条；`getRecord(id)`、`deleteRecord(id)`（不存在返回 `{ok:false,error}`）；`main.js` IPC `records:list/save/get/delete`；`preload.js` 暴露 `window.dafeiyu.listRecords/saveRecord/getRecord/deleteRecord`。正常对局结果层 `#btn-save-record` 保存 `source:'game'`、自动名 `对局 N 路 · MM-DD HH:mm`、moves/initialStones/result；保存成功 `recordSaved=true` 且按钮禁用为“已保存到我的棋谱”。
- `src/renderer/study.js`/`study.css`：`window.DafeiyuStudy.open({view:'menu'|'records'|'review',onExit})`、`close()`；根 `#study-root` 在 index.html 中默认 hidden，`#study-root` 内 `#study-menu-view`（仅 `#btn-study-sgf` 棋谱入口）、`#study-review-view`、`#study-records-view`。最外层返回调用 `onExit`。app.js 的 `openStudyRoot(view)` 切 `screen='study'` 并由 `switchScreen` 离开时隐藏 root/调用 `close()`。
- 复盘：可用 GoGame 规则自下子；9/13/19 新棋盘、撤销/清空/首手/上一手/下一手/末手；导入 SGF（`#review-sgf-input`）；保存弹窗 `#review-save-modal/#review-save-name/#btn-review-save-confirm/#btn-review-save-cancel`，记录 `source` 在导入保存时为 `import`、否则 `review`。每次变化（260ms 防抖、20s 超时、序号取消）调用 `window.dafeiyu.analyze({boardSize,moves,initialStones?,komi,maxVisits:80})`；`currentPlayer/winrate/scoreLead` 换算为黑方视角；在 `#review-board` 上渲染前 5 个非 pass 候选 `.review-candidate[data-rank][data-move][data-winrate]`，背景 `rgba(26,102,138,alpha)`，`alpha=clamp(0.22+0.72*winrate,0.18,0.94)`（候选胜率相同的对称局面颜色相同）；侧栏 `#review-candidates .review-candidate-row`；`#review-winrate-black/#review-winrate-white`、`#review-winrate-fill-black`、`#review-eval-status`（等待分析/分析中…/分析完成/分析不可用）、`#review-eval-lead`、`#review-eval-meta`、`#review-move-info`（`第 X / Y 手`）、`#review-move-detail`。测试用文件输入可通过 DataTransfer + change 事件注入 File。
- 我的棋谱：`#records-list .record-item[data-record-id]`（含 `.record-name`、`.record-meta`、`.record-tag`、`.record-delete`），`.record-delete` 第一次点击文案变“确认删除”，第二次才实际调用 `deleteRecord`；`#btn-records-import` + `#records-sgf-input` 导入外部 SGF（保存 `source:'import'`，名字取 `GN`/文件名/时间）；点击 `.record-item` 进入复盘（origin='records'），复盘返回回到列表。来源标签：`game=对局、review=复盘、import=导入`。

### 19.5 测试、构建、交付与已知边界
- `test/electron-smoke.js` v0.5 共 **142 项**：覆盖 v0.4 流程 + §19.2 悬浮窗拖动/不挤棋盘/双方目数、确认认输真实点击、申请数子判定与早盘真实拒绝、AI 认输/数子提议（debug 钩子）接受/拒绝、结果层保存棋谱、学棋菜单单一入口、19 路真实分析/自下子/撤销/前后手、9 路新棋盘、13 路含初始摆子 SGF 导入、保存到我的棋谱、我的棋谱列表/点击进复盘/导入外部 SGF/二次确认删除。`node --test test/unit` = **108 项**；`check-assets.py` = **134 项**。
- 打包/交付：`electron-builder --dir --config.directories.output=dist-v050` → `win-unpacked\大肥鱼GO.exe` 改名 `DafeiyuGo-core.exe` → `scripts/build-launcher.ps1 -OutDir …` 生成启动器 `大肥鱼GO.exe`（131,072 B）→ 放入 `启动大肥鱼GO.cmd` → 整体复制为 `deliverables\DaFeiYuGO-0.5.0-win-x64`。安装包用 `scripts/build-installer.nsi` + 缓存 `makensis.exe` 3.0.4.1 编译（`/DAPP_VERSION=0.5.0 /DAPP_SRC=<folder> /DOUT_FILE=<exe> /DICON_FILE=<icon.ico>`），输出 `deliverables\DaFeiYuGO-0.5.0-setup.exe`；安装到 `%LOCALAPPDATA%\Programs\大肥鱼GO`（RequestExecutionLevel user、可改目录、快捷方式/卸载项 HKCU）。
- `deliverables/` 的最终约定：仅保留 `DaFeiYuGO-0.2.0-win-x64`（内容为 v0.2 fixed 修复版，来自归档 fixed zip 的完整恢复）、`DaFeiYuGO-0.3.0-win-x64`、`DaFeiYuGO-0.4.0-win-x64`、`DaFeiYuGO-0.5.0-win-x64` 四个免安装文件夹 + `DaFeiYuGO-0.5.0-setup.exe` + `DaFeiYuGO-0.5.0-交付说明.txt`；不再保留 zip、旧安装包、旧交付说明、`-portable` 嵌套目录、`DaFeiYuGo-1.0.0-win-x64` 遗留目录。旧文件已移入 `test-results/_old-deliverables-20261218`（不参与交付）。注意：`DaFeiYuGO-0.2.0-win-x64-fixed`、`DaFeiYuGO-0.4.0-win-x64-portable`、`DaFeiYuGo-1.0.0-win-x64` 三个旧占位目录的 `app.asar` 被运行中的 DeepSeek Harness 宿主进程占用，无法移动/删除，已设为隐藏+系统属性（不在常规视图显示，宿主重启后可删除）；不要把它们当成交付版本。
- 已知边界：AI 主动申请认输/数子的真实触发随机性未在自动化中等待自然出现（用 `debugForceProposal` 测 UI/接受/拒绝路径）；`maybeAiProposal` 仅在 `requestPreEval` 成功后、玩家回合调用，且要求无 pending/提议/聊天/分析进行中，可能因时机跳过；SGF 导入只取主线、不解析变化/注释；复盘候选点对称局面颜色相同；安装包与程序未数字签名。v0.5 打包版、安装后的 e2e 与哈希以 `deliverables\DaFeiYuGO-0.5.0-交付说明.txt` 和 `docs/CHANGELOG.md` 的最终记录为准。

## 20. v0.5.1 契约增补（2026-12-18，用户 3 项修复）

> 基线：已打标签的 `v0.5.0`（提交 `305ee22`，标签 `v0.5.0`），从它新建 `v0.5.1-dev` 分支；版本号 **0.5.1**。**本节覆盖 §19.1 的首页三行约定与 §19.4 中“学棋菜单只有棋谱 / 复盘独立布局”的旧约定**；其余接口如未冲突继续有效。后端 `sgf.js`、`storage.js`、`main.js`、`preload.js`、`dialogue.js` 与 108 项单测未改动。

### 20.1 首页、设置/退出与保存退出
- 首页 `.landing-actions` 固定 5 个 `.landing-row`，每行 1 个按钮：`#btn-landing-play`（与大肥鱼对局，`landing-btn--primary`）、`#btn-landing-study`（和大肥鱼学棋）、`#btn-landing-records`（我的棋谱）、`#btn-landing-settings`（设置）、`#btn-landing-exit`（退出）；后四行均用 `landing-btn--row`，字体/字号一致。不得再把设置/退出塞回第一行或改用小号正文字体。
- `app.js` 新增 `buildGameRecordObject(g)` / `persistGameRecord(g)`；状态新增 `savedRecordId:null`，在 `beginGame()`/`continueGame()` 清空。`saveCurrentGameRecord()` 与 `exitGameFromMenu(true)` 共用 `persistGameRecord`：记录字段 `{name:'对局 N 路 · MM-DD HH:mm', source:'game', boardSize:g.size, komi:g.komi, initialStones, moves, result: state.result||g.result||null}`；如 `state.savedRecordId` 已存在则带 `id` 更新同一条。`exitGameFromMenu(true)` 在 `flushSave()` 前调用它（仅当 `g.history.length>0 || state.result || g.result`），成功后 toast 含“棋谱已存入「我的棋谱」”；失败/0 手不影响退出存档。`getState()` 不新增必测字段；e2e 用 `window.dafeiyu.listRecords()` 断言。

### 20.2 学棋入口（覆盖 §19.4 的 `#btn-study-sgf`）
- `study.js` 的 `showMenu()` 仅有两个 `.study-menu-entry`：`#btn-study-open`「打开棋谱」、`#btn-study-new`「新建棋谱」，另有隐藏 `#study-open-input[type=file]`（`accept=".sgf,.SGF,text/plain"`）。旧 `#btn-study-sgf` 必须不再存在。点击打开棋谱触发 input；`change` 时同步调用 `handleStudyOpenFile(file)`（先 `readFileText`，再解析），成功立即 `enterReview(record,'menu')` 并设置 `#review-status`、toast；失败留在菜单并 toast 原因。新建棋谱直接 `enterReview(null,'menu')`，默认 19 路空盘。`window.DafeiyuStudy.open({view:'menu'|'records'|'review',onExit})/close()` 形状不变；`records` 列表仍走 `open({view:'records'})`。

### 20.3 复盘模板、样式与交互（覆盖 §19.4 的独立复盘页描述）
- `reviewHtml()` 根 `.study-view.study-review.study-game`：`.game-backdrop > img#review-bg.game-bg + .game-veil + .game-grain`；`main#study-review-view.game-main.study-game-main` 内分 `.board-column` 与 `aside.side-column`。棋盘列含 `.board-head.study-review-head`（`#btn-review-back.study-game-back`、`#review-move-info.turn-status`、`#review-move-detail.meta-text`、`#btn-review-position/#btn-review-situation`、`#review-meta-size/#review-meta-komi`）、`#review-analysis-panel.analysis-panel`（`#review-analysis-title/#review-analysis-body/#review-analysis-territory/#review-analysis-note/#review-analysis-close`）、`.board-shell > .board-frame.study-board-frame > #review-board.review-board`、`.board-foot > .review-eval`（胜率 ids 不变）。侧栏上方 `.character-stage#review-character-stage[role=button][tabindex=0]` 内 `#review-character-img.character-img` + fallback + `#review-speech-bubble.hidden > #review-speech-text`；下方 `.review-side.study-review-scroll` 的四个 `.review-panel`：文件栏（`#review-record-name/#review-save-state/#btn-review-save`）、导航（首手/上一手/下一手/末手、撤销/清空）、新棋盘与导入（9/13/19、`#btn-review-import/#review-sgf-input/#review-status`）、候选点（`#review-candidates`）。旧复盘顶层 `.study-topbar--review`、`.review-layout`、`.review-main`、`.review-board-area`、`.review-board-frame` 不得再出现在 review 模板；业务 id 全部保留。
- 复盘页内不得存在 `.dialogue-panel`、`#chat-input`、`#composer`、`.chat-log` 等聊天控件或聊天发送逻辑；`#review-character-stage` 的 computed `pointer-events` 不能是 `none`，角色图片本身仍可 `pointer-events:none`。点击角色：`pointerdown` 加 `.is-pressed`（缩放 .94 + translateY 2px），`pointerup/cancel/leave` 移除，`click` 更换 `state.charEmotion`（从 `TITLE_EMOTIONS` 随机且不等于当前）、调用 `applyReviewCharacterImage()`、加 `.is-bouncing` 560ms、随机取不等于上一句的 `TITLE_LINES` 并 `showReviewSpeech()`（显示 3600ms、淡出 260ms 后 `hidden=true`），同时按 `getManifests()` 的 `sounds.effects.uiOption` / `sounds.voices[emotion|greeting]` 播放音频（受 settings.sound/voice 约束）；键盘 Enter/Space 等价点击。`hideReviewSpeech()`、`clearReviewCharTimers()` 必须挂入 `cleanupPending()`。`loadBackgroundPreference()` 读取 settings.background 与 settings.form；`applyReviewBackground()` 更新 `#review-bg`（golden-bay 回退）；`applyReviewCharacterImage()` 更新 `#review-character-img` 并负责 art-loaded/art-missing 与 stage img-failed；`enterReview()` 在 innerHTML 后立即调用二者。
- `requestReviewAnalysis(type)` 语义与对局分析一致但使用复盘 GoGame：`window.dafeiyu.analyze({boardSize, moves: currentMovesForAnalyze(), initialStones?: currentInitialStonesGtp(), komi, maxVisits:120, includeOwnership: type==='position'})`；`position` 用 `blackLead` + `g.localScore()` 计算双方目数并在 `#review-analysis-territory` 显示 `黑方约 X 目 · 白方约 Y 目（含贴目 … 目）`，`res.ownership` 长度等于 `size*size` 时存入 `state.ownership`，`renderReviewBoard()` 在无子点追加 `.review-own-dot.review-own-dot--b|w`（|v|≥0.18）；`situation` 只显示 `黑棋胜率 X% · 白棋胜率 Y%`，隐藏目数行并清空 ownership/dots。`#review-analysis-panel` 为全局 `.analysis-panel` 的 fixed 小窗（`state.manualPos` 会话内保留），`bindReviewAnalysisDrag()` 在 `.analysis-head` pointer 拖动并夹在视口内；`ensureReviewAnalysisPlacement()` 防止出界；`closeReviewAnalysis(renderBoard)` 清 busy/type/ownership、隐藏面板/目数、更新按钮并按需重绘；`cleanupPending()`、`afterReviewBoardChange()`、`navigateReview()` 调用 `closeReviewAnalysis(false)`；Escape 在保存弹窗未打开时优先关闭判断窗。`updateReviewAnalysisButtons()` 在忙时禁用两按钮并显示当前“判断中…”，无 `state.game` 时禁用。`requestReviewAnalysis` 的异步回调必须核对 `state.active/state.view==='review'/state.manualSeq/state.viewIndex/state.game`。
- `study.css` v0.5.1 覆盖：`.study-view.study-review{padding-top:0}`（只让 `.game-main` 让出标题栏）；`.study-review .game-main` 沿用对局两列（右列 clamp(390px,34vw,500px)）；`.study-review .character-stage{flex:0 0 44%; pointer-events:auto; cursor:pointer; ...}`、角色图片关闭旧 charSwitch 动画并由 `.is-pressed/.is-bouncing` 控制；`.review-eval` 在 `.board-foot` 内；`#review-analysis-close` 需独立样式（全局 `#btn-analysis-close` 是 ID 选择器）；`.review-own-dot` z-index 1 位于 `.review-stone`(z2) 与 `.review-candidate`(z3) 之下。E2E 期望 1360×860 下棋盘约 670×670 正方形、胜率条在棋盘下方、侧栏 `.study-review-scroll` `overflow-y:auto`，角色高度 >150px 且自然宽度 >0。

### 20.4 测试、构建与交付
- `test/electron-smoke.js` v0.5.1 共 **161 项**（33 张流程截图），覆盖上述全部新增与旧流程；因保存退出新增一条 `source:'game'` 记录，§19 的记录数量断言整体 +1（保存退出后 1 条、数子保存后 2 条、认输保存后 3 条、复盘保存后 4 条、我的棋谱列表 4 条、再导入外部 SGF 后 5 条、删除后 4 条）。`node --test test/unit` 仍 **108 项**；KataGo 冒烟 PASS；DeepSeek mock PASS；`scripts/check-assets.py` **134 项**。
- 版本号：`package.json`、`package-lock.json`、`index.html` splash/title/about、`app.js` fallback 均为 0.5.1；`package.json` 的 `build.productName` 等旧构建链配置保留。打包输出 `dist-v051/win-unpacked`，`afterPack` 写入文件版本 0.5.1.0；重命名核心 → `scripts/build-launcher.ps1 -OutDir …` 生成启动器 → 放 `启动大肥鱼GO.cmd` → 复制为 `deliverables\DaFeiYuGO-0.5.1-win-x64`；NSIS 用 `scripts/build-installer.nsi` 和缓存 makensis 生成 `deliverables\DaFeiYuGO-0.5.1-setup.exe`（`/DAPP_VERSION=0.5.1`）。
- 交付目录约定：新增 `DaFeiYuGO-0.5.1-win-x64`、`DaFeiYuGO-0.5.1-setup.exe` 与 `DaFeiYuGO-0.5.1-交付说明.txt`；`deliverables/` 中已有的 `DaFeiYuGO-0.2.0-win-x64`、`DaFeiYuGO-0.3.0-win-x64`、`DaFeiYuGO-0.4.0-win-x64`、`DaFeiYuGO-0.5.0-win-x64`（连同 v0.5.0 安装包/说明）保留，使每个版本各有一个免安装文件夹；不再保留 zip、`-portable` 嵌套目录或 `DaFeiYuGo-1.0.0-win-x64` 旧占位目录。v0.5.0 的 `app.asar` 在交付时被运行中的用户实例/宿主进程占用，因此不对其移动或删除，避免部分移动损坏；三个旧的隐藏占位目录（`DaFeiYuGO-0.2.0-win-x64-fixed`、`DaFeiYuGO-0.4.0-win-x64-portable`、`DaFeiYuGo-1.0.0-win-x64`）仍保持隐藏+系统属性，不得当成交付版本。旧归档仍在 `test-results/_old-deliverables-20261218/`。哈希、Git 提交/标签与最终验证记录见 `deliverables\DaFeiYuGO-0.5.1-交付说明.txt` 与 `docs/CHANGELOG.md`。

---

## 21. v0.6.0 接口契约（覆盖/补充前文对应条目）

### 21.1 版本与首页
- 版本号统一为 **0.6.0**：`package.json`、`package-lock.json` 顶层与根包、`index.html` `#splash-version/#title-version/#about-version`、`app.js` `state.info.version` 与 `startBoot` fallback。历史标签与旧交付不改。
- `#title-landing .landing-actions` 固定 6 行（每行 1 个按钮），顺序：`#btn-landing-play`「与大肥鱼对局」→ `#btn-landing-review`「和大肥鱼复盘」→ `#btn-landing-learn`「和大肥鱼学棋」→ `#btn-landing-records`「我的棋谱」→ `#btn-landing-settings`「设置」→ `#btn-landing-exit`「退出」；后 5 个共用 `.landing-btn--row`（Ma Shan Zheng 同字体同字号）。旧 `#btn-landing-study` 不再存在。`.title-footer-v03` 只显示版本 / 测试版本 / 作者QQ，禁止出现 中国规则/禁自杀/禁全局同形再现/允许停一手。开局页 `#title-setup .setup-rule` 为「黑贴 7.5 目 · 无计时」。
- `app.js` 新增 `openLearnRoot(view, notice)` / `exitLearnRoot()`；`switchScreen` 维护 `#study-root` 与 `#learn-root` 的 hidden，离开 `study`/`learn` 时调用对应模块 `close()`；`applyWindowChrome()` 的 minimal 条件为 `title|study|learn`。

### 21.2 复盘（覆盖 §20.3 的“新棋盘与导入”）
- 复盘页必须不再存在：`#btn-review-new-9`、`#btn-review-new-13`、`#btn-review-new-19`、`#btn-review-import`、`#review-sgf-input` 以及「新棋盘与导入」文案；`#review-status` 保留并放在导航/编辑 panel（位于清空/撤销按钮后），`.review-status` 样式沿用。`showMenu()` 标题为「和大肥鱼复盘」，`#btn-study-open`「打开棋谱」、`#btn-study-new`「新建棋谱」不变；「我的棋谱」仍可导入外部 SGF。
- `#review-board` 属性：`data-size`、`data-theme`（主题 id，如 `classic/woodstone/...`）、`data-theme-kind`（`svg|texture`）、`data-last-sound`（最近一次复盘落子/提子播放的文件名，如 `stone-black.wav`；仅自下子触发）。CSS 变量 `--review-stone-b`/`--review-stone-w` 为 `url("主题棋子路径")`，`--review-line-color` 为主题线色；`renderReviewBoard` 对 svg 主题用 `theme.boards[size]` 背景图，对 texture 主题用 `theme.board` 背景图 + `<svg class="study-brd-grid" viewBox="0 0 1000 1000">` 画网格线与星位（9 路 18 条线、13 路 26 条、19 路 38 条）。`.review-board .review-stone--b/w` 必须优先使用 `var(--review-stone-b/w, url(旧默认))` 覆盖旧固定图片。
- 复盘 `loadBackgroundPreference()` 的 settings 依赖含 `theme/playerColor/playerNickname/aiNickname/background/form`；`loadSoundPreference()` 的 `getManifests().themes.themes` 写入 `state.themes`，无主题时用内置 `DEFAULT_THEME`（classic）。`playReviewStoneSound(color,capturedCount)` 受 `state.sound` 控制；无提子只播落子，提子 70ms 后补 `capture.wav`。
- 胜率标签 `#review-winrate-black/#review-winrate-white` 文本格式：有胜率 `黑 47%（昵称）` / `白 53%（昵称）`；loading/error/idle 为 `黑 --%（昵称）` / `白 --%（昵称）`。胜率条 `.study-review .review-eval` 宽度 `min(74%,520px)` 且 `flex:0 1 auto`、`.board-foot` `justify-content:center`（≤1100px 宽屏宽 94%）；e2e 断言宽度 < 棋盘宽 85% 且水平居中。
- 昵称来源优先级：记录/SGF 的 `blackName/whiteName`（非空）→ 记录名 `[A]vs[B]` → 当前设置回退（`playerColorSetting==='W'` 则黑=aiNickname、白=playerNickname；否则黑=playerNickname、白=aiNickname）。`resolveReviewNames(record)` 同时设置 `state.blackName/whiteName/reviewNamesLocked`；设置异步回调只调用 `applyReviewFallbackNames()`（锁定则不动）。
- 客户端 `parseSgfText(text)` 返回 `{boardSize,komi,initialStones,moves,name,blackName,whiteName}`（`blackName/whiteName` 取自 SGF `PB/PW`，清洗折叠空白并截 24 字）。`window.DafeiyuStudy` 对外的 `open/close` 形状不变。

### 21.3 设置、昵称与棋谱/SGF
- `DEFAULT_SETTINGS` 增加：`playerNickname:'你'`、`aiNickname:'大肥鱼'`。`getSettings()` 返回两字段；`saveSettings({playerNickname, aiNickname})` 只接受字符串，清洗控制字符、折叠空白、`Array.from` 截 12 字；空/非法忽略（保留旧值）；不改 `apiKey` 边界。
- 设置 → 对局 panel 的昵称控件：`#input-player-nickname`、`#input-ai-nickname`（`maxlength=12`、`autocomplete=off`、外层 `.nickname-grid > .nickname-field`，标签为 `你`/`大肥鱼`）；`saveSettingsFromModal` 读值清洗，空回退 `你`/`大肥鱼` 后随 patch 一起保存；`state.playerNickname/aiNickname` 立即更新并可被 `getState()` 读取。`initialDraft()` 含两字段。
- 棋谱记录可选字段：`blackName`（string ≤24 字）、`whiteName`（string ≤24 字），由 `normalizePlayerName` 清洗；`sanitizeRecordData` 仅当非空时输出字段，空时不输出（旧行为形状保持）。`listRecords/getRecord` 原样返回；旧记录无字段合法。`app.js buildGameRecordObject(g)` 写入：`blackName = playerColor==='B' ? playerNickname : aiNickname`、`whiteName = playerColor==='B' ? aiNickname : playerNickname`；复盘保存由 `buildReviewRecord` 写 `state.blackName/whiteName`；导入 `handleRecordsImport` 写 parsed `PB/PW`。
- `sgf.js`：`parseSgf(text)` 增加返回 `blackName`、`whiteName`（SGF `PB`/`PW`，取根/任意节点的首个，缺省 `''`；转义/换行按现有 SGF 解析器规则）；`toSgf(record)` 仅当 `record.blackName/whiteName` 为非空字符串（trim 后）时在根节点输出 `PB[...]` / `PW[...]`，值按现有 `escapeSgfValue` 规则转义；不提供时输出与旧版一致（无空 PB/PW）。`boardSize/komi/initialStones/moves/name` 行为不变；AP 标记可保持 `大肥鱼GO:0.5`。

### 21.4 打吃信息（对话/引擎）
- 渲染进程 `buildPosition()` 新增：`aiAtariGroups: Array<AtariGroup>`、`playerAtariGroups: Array<AtariGroup>`。`AtariGroup = { color:'B'|'W', stones:string[] (GTP 坐标，如 'E6'), liberties:string[] (仅一个), liberty:string, count:number }`。只包含**同色连通块在 `g.board` 上气数恰为 1** 的块；`count` 为该块棋子数。BFS 4 邻域，不把已有同色子解为气。对话侧 `normalizePosition` 另行输出 `blackAtariGroups/whiteAtariGroups`（由 `boardRows` X/O/. 推导，同结构），不要求外部 payload 提供该字段也成立。
- `analyzePlayerMessage(message)` 返回值增加 `atariWarning:boolean`；`threat` 兼容原有“我要提你子/吃你大龙”等，同时覆盖“你要被吃子了哦 / 你要被提了 / 只剩一口气 / 只有 1 口气 / 快被吃 / 被叫吃 / 要被屠 / 要保不住 / 你的子要被…”等被动提醒；任何 `threat===true` 时 `food===false`。`intent.food` 只在真正进食/请客语义（布丁、奶茶、吃饭等）下为真。
- 对话提示词（普通聊天，README/架构的 `buildPositionPromptLines`）必须追加两行（有 position 时）：`【大肥鱼只剩一口气的棋块（黑|白）】共 N 块：第1块（黑|白）：棋子坐标列表，唯一的气是 XX；…` 与 `【玩家只剩一口气的棋块（黑|白）】共 N 块：…`；无块时写 `共 0 块：无（当前没有只剩一口气的棋块）`。所有块均列出，不截断；坐标必须来自当前盘面。
- `buildChatSystemPrompt` 的【玩家威胁】必须：理解为围棋提子；引用【大肥鱼只剩一口气的棋块】至少一块的坐标或唯一气；无气紧时不得承认不存在的危险；不得反问“你打算下哪里”；不得使用请客/布丁/奶茶/夜宵/吃饭/走不动路等饭桌联想。
- `threatCandidates(p,intent)` 在气紧块存在时立即给出含 `aiAtariGroups` 详细坐标/唯一气的本地句并优先；被动提醒且无气紧块时给出“没有只剩一口气的块”类句子；`_pickThreatReply` 必须传 `intent`。`chat()` 的后置守卫：若 `intent.threat` 且模型 reply 命中 `/(请客|布丁|奶茶|甜点|零食|好吃|吃货|吃饭|夜宵|宵夜|走不动路|下完(这盘|这局).{0,4}吃|请我吃|吃一顿)/`，返回 `{ok:true, source:'fallback', emotion:local.emotion, reply:local.reply, decision:local.decision, error:'模型把吃子威胁误解成吃东西，已使用本地台词'}`。

### 21.5 教学模式（课程数据、渲染进程 API、对话）
- `src/main/lessons.js`（UMD）导出：`courses`（原数组）、`conceptLines`（`liberties/escape/capture/forbidden/territory` 固定句）、`listCourses()`（`[{id,title,summary,stepCount}]`）、`getCourse(id)`、`getStep(course,index)`、`getLessonContext(courseId,stepIndex,phase)`、`localTutorReply({message,courseId,stepIndex,phase})`。课程 `go-basics`：title「围棋规则」、7 步，顺序与 id：`liberties(气)`、`count-liberties(数气)`、`escape(被包围时逃跑)`、`capture(吃子)`、`forbidden(禁入点)`、`territory(围地盘)`、`summary(本课小结)`。步骤字段：`id,title,setup:[{color,x,y}],autoMoves?,userColor(default 'B'),teach:string[],question,action:null|{type:'identify'|'play', targets?:[[x,y]], expectCaptureAt?:[[x,y]], expectLibertiesAt?:[[x,y]], minLiberties?:number}, correct:string[], wrong:string[], explain:string, tutorFallback:string`。当前数据：`liberties` autoMoves `[{W,4,4}]`、identify targets 四邻；`count-liberties` setup `W(4,4),B(3,4),B(5,4)`、identify `[[4,3],[4,5]]`；`escape` setup `B(4,4),W(3,4),W(5,4),W(4,3)`、play `targets:[[4,5]], expectLibertiesAt:[[4,4]], minLiberties:2`；`capture` setup `W(4,4),B(3,4),B(5,4),B(4,3)`、play `targets:[[4,5]], expectCaptureAt:[[4,4]]`；`forbidden` setup 四周 W、identify `[[4,4]]`；`territory` setup B 外圈 8 子、identify `[[4,4]]`；`summary` action `null`。`localTutorReply` 只返回固定字符串/当前步骤提示（情绪属于 8 种情绪），支持关键词 气/数气/逃跑/打吃/吃子/提子/禁入点/围地盘/再讲/为什么/点哪里/谢谢 等；跑题（天气/吃饭/请客/布丁/奶茶等）必须带回当前课程步骤，绝不邀请吃饭。
- `#learn-root`：`window.DafeiyuLearn.open({view:'hub'|'lessons', onExit?, onStartLesson?(courseId), notice?})`、`close()`、`notify(text)`；hub 标题 `.study-hero-title` 为「和大肥鱼学棋」、`#btn-learn-courses` `#btn-learn-puzzles`、`#learn-hub-view`；puzzles 必须 `disabled` 且 `aria-disabled="true"` + `.learn-menu-entry--disabled` 灰显，标签含「暂未开放」。lessons 视图：`#learn-lessons-view`、`#btn-lessons-back`（回 hub）、`#learn-course-list`（`overflow-y:auto`，`role="list"`）、`.learn-course-item[data-course-id]`（来自 `DafeiyuLessons.listCourses()`，点击调用 `onStartLesson(id)`）；当前仅 `go-basics`「围棋规则」。`#learn-toast` 为通知条（3 秒自动隐藏）；hub 返回按钮 `#btn-learn-back` 调 `onExit`。`#learn-root` 样式见 `learn.css`，复用 `study.css` 的 `.study-view/.study-bg-wrap/.study-bg/.study-veil/.study-topbar/.study-menu-entry/.study-hero-title`。
- 教学对局页面沿用 `#screen-game`：不新增独立屏幕；`body.is-lesson` 时隐藏 `#btn-menu`、`.board-tools`、`.board-actions`、`#proposal-bar`。`#lesson-bar`（在 `.board-head` 之后）含 `#lesson-progress`（`第 x / y 步`）、`#lesson-step-title`、`#lesson-status`（`讲解中|轮到你了|再试一次|完成`）、`#lesson-instruction`、`#btn-lesson-exit`（任何时候可退出回 lessons 列表）、`#btn-lesson-next`（仅 `phase==='done' && !busy` 显示且可用；最后一步文本「完成课程」，否则「下一步」）。`#turn-status` 在教学中显示 `教学 · {stepTitle} · 第 x / y 步`；`#me-color-label`「你的练习」、`#ai-color-label`「大肥鱼教学」、`#meta-komi`「教学」；`#chat-input` placeholder「问大肥鱼关于这一课的问题…」，`#quick-replies` 在 await 给「再讲一遍」「为什么？」、done 给「再讲一遍」。`.point.is-lesson-good` / `.is-lesson-bad` 为答对/答错标记（bad 点带叉号伪元素）。
- 教学状态机：`getState().lesson` 为 `null` 或 `{courseId, courseTitle, stepIndex, stepTitle, stepId, stepCount, phase, busy}`；`phase` ∈ `intro|await|wrong|done`。`startLesson(courseId)`：校验 GoGame 与课程 → 清计时器/异步/结果/分析 → `state.lesson` 初始化（`stepIndex:0, phase:'intro', busy:true, marks:[], autoQueue:[], autoIndex:0, attempt:0`）→ 清 `chatLog/recentLines`、`state.pending/proposal/result` 等 → `document.body.classList.add('is-lesson')` → `switchScreen('game')` → `loadLessonStep(0)`。`loadLessonStep(index)`：`state.lessonToken++`，清计时器和异步；`invalidateAsync()`；重置分析/提议/结果/aiThinking/chatBusy/reactionInFlight；`playerColor=step.userColor || 'B'`、`aiColor=other`；9 路 `new GoGame({size:9,komi:7.5,rules:'chinese',initialStones:step.setup||[]})`；`buildBoard(); renderChatLog(); updateLessonUI(); renderAllGame(); renderLessonHighlights()`。若 `step.autoMoves` 非空，`phase='intro', busy=true`，650ms 后 `lessonAutoNext(token)` 逐步落子（每次 700ms 间隔，落子前 `g.turn=move.color`，成功则 `playStoneSound(res.color, res.captured.length)`，最后 320ms 后 `lessonTeachStep(token)`）；否则直接 `lessonTeachStep(token)`。`lessonTeachStep`：仅 token 匹配时执行，设 `phase = step.action ? 'await' : 'done'`、`busy=false`、`marks=[]`，依次 `pushChatEntry('ai', step.teach...)`，设置 `speech` 与 `emotion`（有动作 thinking，无动作 happy），刷新 UI/棋盘/标记。`lessonSuccess(step,token,x,y)`：`phase='done'`、`busy=false`、`marks=[{x,y,cls:'is-lesson-good'}]`、push `correct` 台词、speech/情绪 happy、`playEffect('notify')`、刷新。`lessonFail(step,token,x,y)`：`phase='wrong'`、`busy=true`、`marks=[{x,y,cls:'is-lesson-bad'}]`、取 `wrong[attempt++ % len]`（或默认句）push、emotion pout、`playEffect('undo')`、刷新；1500ms 后同 token 校验下 `loadLessonStep(stepIndex)` 重教；期间 `#btn-lesson-next` 保持隐藏/不可用。`handleLessonPointClick(x,y)` 仅在 `phase==='await' && !busy` 处理：identify 命中 targets → success 否则 fail；play 需 target 命中且设 `g.turn` 后 `g.play(x,y)` 成功，再验证 `expectCaptureAt`（每坐标在 `res.captured`）与 `expectLibertiesAt`（每坐标所在块气数 ≥ `minLiberties ?? 2`，BFS `groupLibertiesAt`）→ success 否则 fail；其他情况 fail。`advanceLesson()` 仅 `phase==='done'&&!busy`：最后一步 → `exitLesson(true, course.title)`；否则 `loadLessonStep(stepIndex+1)`。`exitLesson(completed,title)`：清计时器、token++、lesson=null、移除 `is-lesson`、`invalidateAsync()`、清结果/分析/对局/聊天状态、关弹窗、`openLearnRoot('lessons', completed ? '「title」这一课完成啦，想再练随时进来。' : '')`。`lessonLocalReply(text)` 调 `Lessons.localTutorReply`（无模块时给固定句）。
- `sendChatText` 在教学模式：payload 加 `lesson: buildLessonChatContext()`（即 `Lessons.getLessonContext(courseId, stepIndex, phase)`，phase∈intro/await/done，其中 intro 归入返回 `'intro'` 或按模块规则）；`pending` 强制 `null`、`canUndo=false`；回复为空/异常时用 `lessonLocalReply(msg)` 的情绪/文本；收到回复后只设置 `apiSource/chatLog/speech/emotion/pending=null`，`playVoice` + `renderAllGame()`，不执行任何悔棋/认输/数子 decision、不落子。对局和教学互斥（进入教学会清空对局状态；退出教学恢复到学棋 lessons 列表，`state.game=null`）。
- 对话服务 `chat(payload)` 当 `payload.lesson={mode:true,courseId,stepIndex,phase}` 合法时：`normalizeChatPayload` 生成内部 `p.lesson`（从 `Lessons.getCourse` 派生 `courseTitle/courseSummary/stepId/stepTitle/stepCount/question/explain`，夹取 stepIndex 和 phase：`done|await|intro`，其余归 `await`；未传/`mode!==true`/课程不存在则忽略按普通聊天处理）；`system` 用 `buildLessonChatSystemPrompt(p,noTease)`（含【教学模式】、课程名、`第 x / y 步「步名」`、5 条教学规则、`decision 必须为 "none"`、`noTease` 加第 6 条）；`user` 用 `buildLessonChatUserPrompt(p)`（含【学生提问】“原文”、【课程】、身份、可用的完整棋盘/气紧行、最近聊天、只输出 JSON）。模型返回合法 JSON 时：若 reply 命中饭桌词（请客/布丁/奶茶/甜点/零食/吃饭/夜宵/宵夜/走不动路）→ 回退本地固定话术并 `error:'教学模式回复跑题，已使用本地固定话术'`；否则直接 `{ok:true,source:'deepseek',emotion:rawEmotion,reply,decision:'none'}`（忽略模型给的任何 decision）。无 Key/客户端异常/JSON 非法/校验失败一律走 `_localLessonChat(p)`：`Lessons.localTutorReply({message:p.message,courseId,stepIndex,phase})`，返回 `{emotion(合法情绪或 thinking), reply, decision:'none'}`，错误信息沿用原脱敏 error。

### 21.6 测试/验收与交付约定
- 单测新增 `test/unit/backend-v06.test.js`；全量 `node --test test/unit` 共 **117 项**（原 108 项全部保留）。e2e `test/electron-smoke.js` 更新为 v0.6 共 **184 项**、40 张流程截图（开发版/打包版/安装后均应 184/184）；资产检查 134 项、KataGo 冒烟 PASS、DeepSeek mock PASS 必须保持。
- e2e 关键断言：首页 6 行/同字体/底栏无规则；设置保存 `theme:'woodstone'`、`playerNickname:'阿飞'`、`aiNickname:'鱼鱼'`；复盘标题「和大肥鱼复盘」；打开带 `PB/PW` SGF 后 `#review-board.dataset.theme==='woodstone'`、`--review-stone-b/w` 含主题图片路径、网格线≥18（19 路≥38）、标签含 `（执剑人kl）`/`（涯ya）`、胜率条宽度 <85% 棋盘且居中、无新棋盘/导入控件、自下子 `dataset.lastSound` 为 `stone-black.wav`；新建复盘继承主题与设置昵称；保存复盘记录 `source:'review'`、`blackName/whiteName` 正确；学棋 hub 教程/禁用死活题、滚动列表仅 `go-basics`；开始课程进入 `screen:game` + `body.is-lesson` + 第 1 步白子 (4,4)、`#lesson-bar`、工具隐藏、提问固定话术；答错出现「不对」、`.is-lesson-bad`、状态「再试一次」、next 隐藏，约 1.5s 后同一步重教；逐步完成 7 步后回到 `learn` 的 lessons 列表且有课程完成 toast；`#learn-toast` 含「围棋规则」；完成后无 `is-lesson` 且 `state.lesson===null`。
- 版本/交付：`package.json`/`package-lock.json`/`index.html`/`app.js` 全为 **0.6.0**；打包输出建议 `dist-v060/win-unpacked`，核心改名 `DafeiyuGo-core.exe` 后用 `scripts/build-launcher.ps1` 生成启动器，复制启动 cmd，整体到 `deliverables/DaFeiYuGO-0.6.0-win-x64/`；NSIS 用缓存 makensis `/DAPP_VERSION=0.6.0 /DAPP_SRC=… /DOUT_FILE=…` 生成 `DaFeiYuGO-0.6.0-setup.exe`，安装向导、静默安装/卸载、安装后 e2e 需验证并记入 `deliverables/DaFeiYuGO-0.6.0-交付说明.txt`。旧版本交付目录/安装包/标签全部保留，不移动或删除正在占用的旧 `app.asar`；隐藏占位目录不属于交付。

---

## 22. v0.6.1 接口契约（补充/覆盖前文对应条目）

### 22.1 版本与范围
- 版本统一 **0.6.1**（`package.json`、`package-lock.json`、`index.html` 三处版本文本、`app.js state.info.version` 与 `startBoot` fallback、e2e 注释/断言）。基于 v0.6.0 标签（`309004d`）新建 `v0.6.1-dev` 分支；不改历史标签。
- 本轮范围：教学 UI/流程、复盘导航音效、最顶返回键可点性、15 节课程（课程大纲 21 知识点）、UI 点击音效重合成。v0.6.0 的对局/复盘/我的棋谱/首页/设置/昵称/打吃数据等行为保持。

### 22.2 课程数据（`src/main/lessons.js`，覆盖 §21.5 的 7 步旧课）
- `listCourses()` 必须返回 **15** 项，顺序与 id 固定为：
  1 `board-basics`「棋盘·坐标·星位」；2 `liberties`「气与数气」；3 `capture`「提子」；4 `forbidden`「禁着点」；5 `atari`「打吃与逃跑」；6 `ko`「打劫」；7 `eyes-life`「眼、活棋与双活」；8 `counting`「数子与胜负」；9 `opening`「布局：占角与星位」；10 `corner-defense`「守角：小飞·大飞·单关」；11 `approach`「挂角」；12 `extension`「拆边与拆二」；13 `star-joseki`「星位定式与点三三」；14 `komoku`「小目与无忧角」；15 `joseki-principles`「定式原则」。
- 每课必须有 ≥4 步且最后一步为 `id:'summary', action:null, title:'本课小结'`。所有步骤必须有 `teach[]`（≥1 句）、`explain`、`tutorFallback`、`question`；`wrong[]` 用于答错批评（默认与新增题至少含明确的否定/提示语，如「不对哦」）。
- 动作类型：`identify`（`targets:[[x,y]...]` 任一点命中；允许目标点上有棋子，如点击对方星位/被打吃棋块）；`play`（同 targets，目标不能事先被 setup 占住；`expectCaptureAt:[[x,y]...]` 每个坐标必须出现在 `res.captured`；`expectLibertiesAt:[[x,y]...]` + `minLiberties` 要求每点所在组气数 ≥ min，默认 2；v0.6.1 新增 `expectAtariAt:[[x,y]...]` 要求每点所在组气数 === 1）；新增 `quiz`：
  `{ type:'quiz', question:string, options:[{text:string, correct:boolean}] }`，`options.length>=2` 且恰好一个 `correct:true`；`step.question` 与 `action.question` 文本一致。所有 play 动作必须能被 `new GoGame({size:step.boardSize||9,komi:7.5,rules:'chinese',initialStones:step.setup||[]})` + `autoMoves` + 目标落子合法执行并通过校验（单测/文档已验证）。
- 当前课程交互速览：`board-basics`（quiz×3 + 9 路星位 identify + summary）；`liberties`（自动 W(4,4) + identify 气；斜角 identify；共享气 quiz；堵气 play；summary）；`capture`（找被打吃白子 identify；提一子/提两子 play；提子规则 quiz）；`forbidden`（禁着点 identify；定义/能提子 quiz；提子 play）；`atari`（最后一口气 identify；制造打吃 play `expectAtariAt:[4,4]`；逃跑 play `expectLibertiesAt:[[4,4]] minLiberties:2`；逃跑 quiz）；`ko`（3 个 quiz：不能马上提回/找劫材/哪步是找劫材）；`eyes-life`（真眼与假眼 identify；两眼活棋、死棋与双活 quiz）；`counting`（数子/贴目 quiz；黑围地盘 identify；空点计入 quiz）；`opening`（布局优先级 quiz；13 路星位 identify；星位特点/小目对比 quiz）；`corner-defense`（守角/小飞/大飞/单关 4 个 quiz）；`approach`（挂角目的/小飞挂/守角与挂角 quiz + 找对方星位 identify）；`extension`（拆边作用 quiz；13 路星位旁拆二 play target `(5,3)`；安定/根据地 quiz）；`star-joseki`（小飞应/单关应 quiz；13 路点三三 play target `(2,2)`；实地与外势 quiz）；`komoku`（13 路小目 identify `(3,2)/(2,3)` + 3 个特点/无忧角 quiz）；`joseki-principles`（定式/不要死背/定式后看全局 quiz + 13 路空角星位 identify `(9,3)/(3,9)/(9,9)`）。所有 13 路 boardSize 必须为 13。
- `localTutorReply({message,courseId,stepIndex,phase})` 仍返回 `{emotion, reply}`；术语查询优先返回 `CONCEPT_LINES` 对应固定解释（气/打吃/吃子/禁着点/打劫/眼/死活/数子/布局/守角/挂角/拆边/定式/星位）；问“为什么/再讲/答案”等给 `step.explain` 或 `step.tutorFallback`；饭桌/天气跑题返回 `course.offTopic + 当前题目/标题`；绝不输出请客/布丁/奶茶/吃饭等邀请。`getLessonContext` 形状保持 §21.5，stepCount 取新课程实际步数；无效 course 回退到首课 `board-basics`。

### 22.3 教学 UI/流程（覆盖 §21.5 的旧 7 步行为）
- `index.html` `#lesson-bar` 子节点顺序：`#btn-lesson-exit.lesson-exit-btn`（左，含箭头 SVG + `退出`；透明无边框、12px、低对比、可点 `elementFromPoint` 命中，位于教学条左上）→ `.lesson-bar-main`（`#lesson-progress/#lesson-step-title/#lesson-status/#lesson-instruction`）→ `.lesson-bar-actions`（仅 `#btn-lesson-next`，初始 hidden，文本「完成课程」）。旧 `.btn-ink-outline.btn-action` 退出按钮不再使用。
- CSS v0.6.1：`.lesson-step-title` 25px；`.lesson-instruction` 16.5px / line-height 1.58 / font-weight 600；`.lesson-progress` 12px；`.lesson-status` 12px；`body.is-lesson .chat-log .chat-msg .bubble` 15.5px/1.65（AI 气泡朱砂左边）、`body.is-lesson #speech-text` 17px。e2e 断言 instruction ≥16px、title ≥23px、bubble ≥15px、exit fontSize ≤12.5 且透明无边框、位于 bar 左≤14px/上≤20px。
- `updateLessonUI()`：`#btn-lesson-next` 仅在 `phase==='done' && !busy && step.action===null`（summary）显示并可点；**所有 action 步骤成功后不显示下一步按钮**。status 文案：`wrong→再试一次`、`done`+非 summary→`答对啦`、`done`+summary→`完成`、intro/busy→`讲解中`、await→quiz 时 `请选择答案` 否则 `轮到你了`；instruction 在 done 非 summary 为「答对啦！马上自动进入下一步……」；summary 为「这一课学完啦。看完小结就点『完成课程』回到教程。」。
- `lessonSuccess(step,token,x,y)`：`phase='done'`, `busy=true`；只有 x/y 都是整数时才加 `.is-lesson-good` 棋盘标记（quiz 为 `marks=[]`）；写入 `step.correct` 台词、`state.emotion='happy'`、`playEffect('notify')`；启动 `state.lessonTimer = setTimeout(..., 1400)` 自动 `loadLessonStep(stepIndex+1)`（若超出则 `exitLesson(true,title)`）；同一计时器在 `lessonFail/exitLesson/loadLessonStep` 前清理。`advanceLesson()` 只在 summary（action null）被 `#btn-lesson-next` 调用 → `exitLesson(true,course.title)`；不用于 action 步。
- `lessonFail(step,token,x,y)`：`phase='wrong'`, `busy=true`；仅 x/y 整数时打 `.is-lesson-bad`；写 `step.wrong` 台词、`state.emotion='pout'`、`playEffect('undo')`；1500ms 后 `loadLessonStep(同一步)` 重新出题/摆子；同一计时器。
- `handleLessonPointClick(x,y)`：仅 `phase==='await' && !busy`；`action.type==='quiz'` 直接 return（棋盘不接受 quiz 作答）；`identify` 命中 targets → success 否则 fail；`play` 命中 target 并设 `g.turn=userColor` 后 `g.play`，依次校验 `expectCaptureAt`、`expectLibertiesAt`（≥`minLiberties||2`）、`expectAtariAt`（===1）→ success 否则 fail；其他 → fail。
- `#lesson-quiz`（`showLessonQuiz(step,token)` / `answerLessonQuiz(index)` / `removeLessonQuiz()`）：挂在 `document.body`，`position:fixed; z-index:580`，结构 `.lesson-quiz > .lesson-quiz-head(.lesson-quiz-kicker 随堂提问 + .lesson-quiz-drag-hint 按住这里可以拖动) + .lesson-quiz-question + .lesson-quiz-options > button.lesson-quiz-option[data-index]`；初始位置 `left=min(innerWidth-w-10, boardRect.right+18)`、`top=clamp(boardRect.top+24, 46, innerHeight-h-10)`，默认在棋盘右侧不遮挡棋盘；`.lesson-quiz-head` pointerdown 开始拖拽（`window pointermove/up/cancel`），位置夹在 `[10, innerWidth-w-10] × [46, innerHeight-h-10]` 并记录到 `state.lessonQuizPos`（同一课重试沿用，`startLesson/exitLesson` 重置）。`answerLessonQuiz`：只在 `phase==='await' && !busy`；点击后禁用全部选项；正确项加 `.is-correct` → `lessonSuccess(step,token,null,null)`；错误项加 `.is-wrong` → `lessonFail(step,token,null,null)`；1.5 秒重试时重建弹窗（无 `.is-wrong`、选项可点、沿用拖动位置）。切步/退出/重载必须移除 `#lesson-quiz` 与拖拽监听。e2e 断言 `position:fixed`、左≥棋盘右-1、右≤视口-4、`cursor:grab`、拖动 (+10,+46) 生效且仍在视口内并不遮棋盘、错答 `is-wrong=1`/全部 disabled/status `再试一次`、重试无 wrong、答对 `is-correct=1`/disabled/status `答对啦`，自动切到下一步时 `#lesson-quiz` 被移除。

### 22.4 复盘导航音效
- `study.js navigateReview(kind)`（prev/next/first/last）在非空切换且 `next>0` 时取 `navMove = state.moves[next-1]`；渲染完成后若 `navMove.move!=='pass'` 且颜色 B/W，调用 `playReviewStoneSound(navMove.color, 0)`，从而更新 `#review-board.dataset.lastSound` 为 `stone-black.wav` 或 `stone-white.wav` 并受 `state.sound` 约束。切到 0 手或 pass 不播；自下子/提子的落子与提子音效不变。e2e 在导入 2 手 SGF（B,W）后断言 prev→`第 1 / 2 手` 且 `lastSound==='stone-black.wav'`、next→`第 2 / 2 手` 且 `lastSound==='stone-white.wav'`。

### 22.5 返回键与顶部拖动
- `.study-topbar` 必须在标题栏下方：`padding-top: calc(var(--titlebar-h,38px) + 8px); min-height: calc(var(--titlebar-h,38px) + 52px)`；`.study-back-btn/.study-topbar .st-btn/.study-game-back/.learn-exit-btn` 必须 `-webkit-app-region:no-drag; position:relative; z-index:7`。`#btn-study-back`、`#btn-learn-back`、`#btn-review-back` 的 bounding top 必须 ≥38（窗口模式）且其中心 `document.elementFromPoint` 必须命中自身（`closest('#btn-…')` 非空），不能被 `#app-titlebar` 拖动区拦截。

### 22.6 点击音效文件与资产
- `scripts/generate-sounds.py`：`synth_ui_click` 生成 0.055s（44.1kHz/16-bit mono，峰值 -8.5 dBFS，窄瞬态 2200–5200Hz 衰减 0.55ms + 1320/2640/3960Hz 短模态，无低频击体/长尾）；`synth_ui_option` 生成 0.075s（峰值 -8.5 dBFS，瞬态 2400–5600Hz 衰减 0.70ms + 1568/3136Hz 短模态）；`SYNTHS` 时长参数必须与函数输出字节数一致；`assets/sounds/ui-click.wav`（4,896 B）、`ui-option.wav`（6,660 B）重新生成并保持 manifest effects 键名/文件名不变（10 键）。`scripts/check-assets.py` 134 项必须通过。

### 22.7 测试/验收（v0.6.1）
- 单测仍 `node --test test/unit` 117 项全部通过（lessons 测试更新为 15 课/大纲覆盖/quiz 字段 + 全部 play 动作 GoGame 合法性；教学对话测试改用 liberties/气与数气）。KataGo 冒烟 PASS；DeepSeek mock PASS；资产检查 134 项。
- e2e `test/electron-smoke.js` v0.6.1 共 **193 项**、40 张截图；开发版、打包核心、启动器、安装后均 **193/193 通过**（`test-results/v061-dev-e2e.log`、`v061-pack-log.txt`、`v061-wrapper-log.txt`、`v061-installed-log.txt`），新增覆盖见 §22.2-22.6，其余 v0.6.0 对局/复盘/记录流程保留。版本与交付目录为 `0.6.1` / `DaFeiYuGO-0.6.1-win-x64`（93 文件）/ `DaFeiYuGO-0.6.1-setup.exe`（183,642,129 B）/ `deliverables/DaFeiYuGO-0.6.1-交付说明.txt`；旧交付与历史标签保留。安装向导、静默安装/卸载已验证（94 文件→卸载清空）；SHA-256：setup `CD20482F2AAC5C8E85C6FC8463C0BC6EEA313B31825E698E94CC79EAFE618BBD`，核心 `C937BA0A09F2F59E63B7D66EBC2A68E47F8E02CF3C7CDC5AA32B91BDDB4E4E85`，启动器 `1BA877A72A74158ACF7EEC529E0F0BC0C82B79C288C9606FEA97A116B681CAAF`。

---

## 23. v0.6.1 维护审查修复（2026-12-18；未改版本号，补充/覆盖前文对应语义）

### 23.1 复盘保存原记录
- `study.js buildReviewRecord(name)`：当 `state.recordId` 为非空字符串时返回对象包含 `id`；`window.dafeiyu.saveRecord(record)` 带原 id 时，Store 更新同 id 记录而不新增。`enterReview(record)` 从记录读入 `recordId`，`confirmSaveReview` 成功后回写 `res.record.id`；`clearReviewBoard / newReviewBoard / handleReviewImport` 与导入口均把 `recordId` 清为 `null`，这些路径保存仍新建。`source` 仍为 `originSource==='import' ? 'import' : 'review'`（从对局记录打开再编辑保存会更新原条目并把来源改为复盘）。
- 回归：`test/electron-smoke.js` 从「我的棋谱」打开“复盘测试棋谱”（19 路、1 手、`woodstone` 主题、昵称 阿飞/鱼鱼）→ 在 `(15,15)` 再下一手 → 打开保存弹窗确认预填名 → 保存后断言 `listRecords()` 条数仍为 4、该 id 仍在且唯一、`moves.length===2`、`source==='review'`、`blackName==='阿飞'`、`whiteName==='鱼鱼'`。

### 23.2 终局结算过期回调
- `app.js finishGame()` 捕获当前 `gid`；在 `await apiAnalyze(...)`（`reason==='two_pass'` 且未带 engine 时 80 visits 数子）与 `await state.api.clearGame()` 之后都验证 `state.game===g && state.gameId===gid && state.screen==='game'`（`clearGame` 之后还要求 `state.result` 非空）。任一不满足立即 return，不写 `state.savedGame`、不调用 `clearGame`、不 `showResultOverlay/renderAllGame/playEffect/fireEndReaction`。`finishGame` 入口先 `invalidateAsync()` 的既有行为保留。
- `apiAnalyze(req)` 为 `app.js` 内部统一分析入口（6 处调用），生产等价于 `state.api.analyze(req)`；仅 `window.__dafeiyu.delayNextAnalyzeForTest(ms)` 设置的一次性 0–10000ms 延时会先 `sleep`，延时值读取后立即清零。

### 23.3 聊天回复与悔棋 pending
- `sendChatText` 的聊天请求在途时，`pending`、history/turn 快照与 `canUndo` 仅代表发消息时刻。回复返回时：先显示回复与情绪；只有 `unchanged`（`g.history.length===historySnapshot && g.turn===turnSnapshot && state.gameId===gid`）且 `state.pending===pendingSnapshot` 才应用 `legalDecisionForContext` 的 decision 并更新 pending；否则不改 pending、不撤棋、不复位悔棋计数。该路径不改变 `undoRequestsLeft` 的既有扣减时机（AI 请求真正建立时扣减；玩家请求由状态机）。
- 回归钩子 `window.__dafeiyu.setPendingForTest(pending)`：仅接受 `null|'ai_request'|'player_request'`，需存在未终局对局，写 pending 后重绘；生产 UI 无入口。e2e 用例：发聊天后同步注入 `ai_request`，回复到达后 pending 仍为 `ai_request` 且快捷回复“好呀，重下吧/不行，自己救”仍在；带 `ai_request` 发聊天后同步点 `#btn-pass`，回复到达后 pending 仍为 `null`（不复活的旧请求）。

### 23.4 结果层保存棋谱防连点
- `state.recordSaving` 与模块级 `saveRecordSeq`：`saveCurrentGameRecord()` 发现 `recordSaving` 或 `recordSaved` 为真直接返回；进入时置真、禁用 `#btn-save-record` 并显示“保存中…”，`persistGameRecord` 返回后仅在令牌未过期且仍为同一局/仍有结果时更新 UI；失败恢复可点“保存棋谱”，成功“已保存到我的棋谱”。`beginGame/continueGame/showResultOverlay` 重置 `recordSaving=false` 并递增令牌，旧异步回调不会修改新对局/新结果层按钮。
- e2e 在结果层同一任务连点两次 `#btn-save-record`，`listRecords()` 仍只新增 1 条（共 2 条）。

### 23.5 测试钩子与验收（维护修复后）
- `window.__dafeiyu` 新增 `setPendingForTest(pending)`、`delayNextAnalyzeForTest(ms)`、`debugStartTwoPassCountForTest()`（用 `g.localScore()` 写本地 `reason:'two_pass'` 并调用 `finishGame()` 以便确定性复现过期回调；仅调试/e2e 使用）。
- e2e **198 项**、40 张截图：原 193 项全部保留，新增/加强见 §23.1–23.4；终局竞态用例：A 局写入两停终局 → 注入 700ms 延时并开始数子 → 立刻不保存退出并开 B 局 → 等 1.3s 后断言仍为 B 局（`screen==='game'`、`gameId` 为 B、无结果层）且 `window.dafeiyu.loadGame()` 返回 B 的 version 2 自动存档（history 为空）。单测 `node --test test/unit` 仍 117 项；`katago-smoke` / `deepseek-mock` PASS；`scripts/check-assets.py` 134 项；开发版真实 Electron e2e 198/198（`test-results/maintenance-fix2-v061-e2e.log`）。
- 本机验收命令差异：受控无 GPU 终端直接 `npm run test:e2e` 会立即退出（退出码 -2147483645）；以 `electron.exe --no-sandbox --disable-gpu . --smoke-test`（仅临时测试进程参数）运行同一 e2e 通过。正常桌面环境仍以 `npm run test:e2e` 为入口；不要把这些 Chromium 参数写入产品快捷方式/启动器。
- 本轮未重建安装包/免安装版、未提交到 origin；`deliverables/DaFeiYuGO-0.6.1-*` 对应修复前构建。下次发版需重建并用打包核心、启动器、安装后分别重跑 198 项 e2e 后更新 README/CHANGELOG 哈希与计数。

---

## 24. v0.7.0 契约增量（2026-12-18，优先级高于前文对应旧描述）

### 24.1 版本、窗口与设置
- 版本 0.7.0。`DEFAULT_SETTINGS.windowMode='fullscreen'`、`coordinateStyle='letter'`、`captureMode='normal'`；settings schema v2，v1 中 windowMode=window 仅迁移一次。合法坐标 `numeric|letter|hanzi`，合法吃子 `normal|capture3|capture5`（仅 9 路生效）。标题栏在 fullscreen 隐藏（`body.is-fullscreen` / `--titlebar-h:0px`），e2e 全屏预期相应更新。

### 24.2 更新与日志 IPC
- preload 新增：`getTsumegoCatalog()`、`exportSgf({suggestedName,text})`、`exportLogs()`、`logsStatus()`、`logEvent(payload)`、`updaterState()`、`checkForUpdates()`、`downloadUpdate()`、`installUpdate()`、`onUpdaterState(cb)`。主进程 IPC：`tsumego:catalog`、`export:sgf`、`logs:renderer/logs:export/logs:status`、`updater:state/check/download/install`；事件 `updater:state-changed`。`--smoke-test` 下导出走 `DAFEIYU_TEST_EXPORT_DIR` / `DAFEIYU_TEST_LOGS_DIR`，否则系统保存对话框/文档目录。`exportLogs` 返回 `{ok,canceled,fileName,path,bytes,truncated}`；日志导出成功 UI `#logs-export-status`，SGF 成功 UI `#review-status` / `#records-status`。
- `Updater`: 仅 `updateAvailable:true` 可下载；更新清单 `update.json`（`{version,asset,sha256,size,notes?}`）必须为最新正式 Release 的资产；下载包先大小后 SHA-256 再原子 rename，已有有效包 reused。`installPendingUpdate()` 重验 size/SHA 后 `spawn(installer,['/S','/UPDATE'], {detached,env.DAFEIYU_UPDATE='1'})`，500ms 后 app.quit。安装器静默完成若收到 DAFEIYU_UPDATE=1 自动启动新版。
- 日志采用 JSONL：`%APPDATA%\大肥鱼GO\logs\main.log` 2 MiB×3，主/渲染事件带 `scope/event/data`；聊天正文/密钥脱敏；`logs:export` 上限 2 MiB、超出省略最旧条目。不要在普通 data 中用 `message/text/reply/content` 记录聊天原文（会被 Logger 替换为 `[chat content omitted]`），错误用 `{error}`/`{detail}`。

### 24.3 棋谱与复盘
- Store record 可带 `favorite:boolean`；`saveRecord` 更新时若 payload 无 favorite 保留旧值，false 会移除。对局记录名 `[玩家昵称]vs[AI昵称] · MM-DD HH:mm`。`buildGameRecordObject` 附 `blackName/whiteName`；`toSgf` 在有无 `result` 时写 `RE`（`R/Capture/数子差/0`）。`my records` 左侧全部/收藏 + 搜索（名称/黑白方/来源/路数 AND 分词）；行内 `data-record-action=favorite|rename|rename-save|rename-cancel|export`；`#records-search`、`.records-filter`、`.record-rename-input`。重命名 trim 后 1–60 字；收藏/重命名不改原 id。复盘导出 `#btn-review-export-sgf`；结果层 `#btn-review-game` 直接 `openStudyRoot('review',{reviewRecord})`，不强制保存记录。
- ESC 分层：设置/认输/让子/对局菜单/结算层/教学/死活题/复盘子窗或返回；Ctrl/Cmd+Z 仅 study review 非输入态撤销一手。全局按键在 app.js；study.js 自身 keydown 先处理 study。`#puzzle-root` 与 app screen 'puzzles' 互斥，退出回学棋 hub。

### 24.4 吃子模式
- `new GoGame({size:9,captureGoal:3|5})` 才启用；`play()` 成功且 `captures[color]>=captureGoal` 立即 `result={winner:color,reason:'capture',captured,target}`；`toJSON/fromJSON` 保存 `captureGoal`；`undo` 清 result。UI `#opt-capture-mode [data-capture-mode=normal|capture3|capture5]` 仅 9 路显示；`gameConfig.captureMode/captureGoal`；HUD `#meta-komi` 显示目标、`#btn-count` 禁用并写“吃子模式”；结算标题「X胜 · 吃子胜」、副标题目标、副分提子数、note 目标；`reviewCurrentGame` 同普通终局。debug `debugForceCaptureWinForTest()` 仅测试注入结算。

### 24.5 死活题
- catalog schemaVersion 1：`{schemaVersion,generatedAt,total,groups:[{id,title,categories:[{id,title,description,count,source,answerInfo}]}],puzzles:[{id,categoryId,title,sourceFile,sourceIndex,boardSize,turn:'B'|'W',komi,stones:[{c,x,y}],answers:[[x,y]],answerType,answerNote,solution:[{c,x,y}]}]}`；总 7258、19 类、4 组、answerType `explicit-correct421/reference-unmarked171/reference-variations408/reference-mainline1476/none4782`。坐标 `x` 右、`y` 下、0 起。`answers=[]` 为动态题；KataGo 请求 `initialPlayer`（由 `initialStones` + turn），180 visits，取访问/胜率最高合法首手缓存于会话。`localStorage['dafeiyu.tsumego.solved.v1']` 只存已解 id；会话题“重做”只清本轮不删进度。`GoGame` 仅用于首手合法性；题目无对局结果结算。
- UI DOM 契约：`#puzzle-root`、`#puzzle-category-list .puzzle-cat-btn[data-category-id]`、`#puzzle-list .puzzle-item[data-puzzle-id]`、`#puzzle-board .review-point[data-x][data-y]`（`has-stone` 等）、`#puzzle-answer-point/.puzzle-correct-point/.puzzle-wrong-point`、`#btn-puzzle-hint`、`#btn-puzzle-reveal`、`#btn-puzzle-retry`、`#btn-puzzle-next`、`#puzzle-answer-badge[data-type]`、`#puzzle-feedback`、`#puzzle-speech-text`、`#puzzle-solved-total`、`#puzzle-total-total`。ESC 回调 app 回学棋 hub。`learn.js` `btn-learn-puzzles` 启用并传 `onOpenPuzzles`。

### 24.6 安装与发布验收
- v0.7.0 交付：`deliverables/DaFeiYuGO-0.7.0-win-x64/`（启动器/核心/cmd）、`DaFeiYuGO-0.7.0-setup.exe`、`update.json`（Release 资产必须叫 update.json）与 zip。`scripts/make-update-manifest.js` 计算 size/SHA 生成；发布 Release tag `v0.7.0` 且附 installer + update.json，`version`/tag 一致。安装脚本 `SetRegView 64`，不得在 EnumRegKey 循环中删除当前项；当前安装目录旧文件靠 marker `resources\app.asar` 判断后整目录清理，用户数据不删。`/S` 静默安装、`DAFEIYU_UPDATE=1` 自动重启。
- 已实测（以最终 `test-results/v07-*` 与交付说明为准）：单测 161、e2e 234、KataGo mock PASS、DeepSeek mock PASS、资产 134；开发版/打包核心/启动器/安装后 e2e；真实旧 0.6.1→0.7.0 升级与静默卸载、再全新安装。**测试环境**：工作区 Low integrity 标签会让直接从工作区启动的 NSIS 无法写 HKCU；需将安装包复制到普通 `%TEMP%`（Medium）执行（交付物标签已设 Medium）。未复现可能卡死长局；无受信任证书，NotSigned。

---

## 25. v0.7.1 契约增量（2026-12-18；覆盖 §24.5 的死活题首手/KataGo 判题语义）

### 25.1 版本与范围
- 版本 **0.7.1**（`package.json` / lock / 运行时 / 静态备用版本同步）。v0.7.0 的全部非死活题行为保持；本文与 README/CHANGELOG/ARCHITECTURE 的 v0.7.1 描述优先于 §24.5 旧语义。

### 25.2 catalog schema v2
- `catalog.json`：`schemaVersion=2`，顶层仍 `{schemaVersion,generatedAt,total,groups,puzzles}`；`puzzles[]` 在 `answers`/`solution`/`answerNote` 等字段之外新增 `tree`，所有数组字段必填（`tree` 可为 `[]`）。
- `tree` 节点：`{c:'B'|'W', x?:int, y?:int, pass?:true, children?:Node[], tr?:true, correct?:true, almost?:true}`。`pass:true` 时无 x/y；`children` 省略即叶；`tr` 来自源节点 TR；`correct` 来自正向 `Correct`/`Also correct`（排除 Almost/否定）；`almost` 来自 `Almost correct`。同级重复着法在导入时合并并保留所有子路径。颜色必须自 `turn` 起交替（已验证全部 59,593 节点）。
- 数据统计（确定性，重复导入一致）：2,477 题非空树；59,593 节点 / 11,227 叶 / 3 pass / 1,916 Correct / 160 TR / 4 Almost；2,476 题 `answers.length>0`（54 题多首手），`none` 4,782 题 `answers=[]`。`answers` 必须等于按 `answerType` 从 `tree` 根节点推导的可接受首手（`explicit-correct`：子树含 Correct；`reference-unmarked`：根节点 `!tr`；`reference-variations/mainline`：全部非 pass；`none`：空）。`none` 可带原树（heart-go 114 节点）但永不参与判题。
- 导入策略：`buildVariationTree(astRoot,size,context)` 跳过非着法包装节点，保留全部分支；校验器检查颜色交替/同级着法唯一/坐标范围/pass 无坐标/首手集合一致。

### 25.3 前端多手判题（`src/renderer/puzzles.js`）
- `isSolvable(p) = p.answerType !== 'none' && p.tree.length>0`。`none`：`playerOptions=[]`；提醒/看答案/停一手/重做禁用；点击棋盘只回“无答案标注，不判题”，不落子、不调用 `dafeiyu.analyze`；不得出现 `engine.request/engine.answer/move.*` 日志。
- 当前路径 `state.path: Node[]`；`currentNode()`=最后节点；无路径时根候选为 `p.tree`。做题方候选 `playerOptions(p)` 按 `answerType`：explicit→`nodeHasCorrect(node)`；reference-unmarked→`!node.tr`；reference-variations/mainline→全部；且 `node.c===p.turn`。对手应手 `opponentOptions(p,node)`：explicit→子树含 Correct 的子节点（无则退回全部）；reference-unmarked→非 TR 子节点（无则退回全部）；其余→全部。
- 用户点击：先检查 `state.busy || state.roundSolved` 忽略；`none` 直接提示；已有子/非法点提示；仅当命中 `playerOptions` 的非 pass 点才 `commitPlayerNode`。未命中→`markWrong`：Almost 提示近解；explicit 提示非正解变化；reference-unmarked 的 TR 节点提示 TR 错误；reference-variations/mainline 提示不在参考变化/仅一条主线。错误不落子、进度不变。`onPass` 仅当 `playerOptions` 含 pass 节点可用（按钮 `#btn-puzzle-pass`）。
- 合法落子：`buildGamePath(p,path)` 用 `GoGame` 重放（可提子/pass；每步后 `result=null`，不触发两停计分），`state.path.push(node)`；若 `isSolvedNode`（explicit=节点 `correct`；其余=无 children）→`markSolved`；否则若下一层为对手颜色→`scheduleAutoReply`（420ms，busy=true）→`autoPlayOpponent` 选对手候选首个可合法重放的分支→`finishAutoState`。`finishAutoState` 设置 `state.autoPick={node,siblings,index}`；若 siblings.length>1 显示 `#btn-puzzle-cycle`，点击按循环顺序尝试合法兄弟节点并重放（`onCycleOpponent`）。`state.roundToken` / `session` / `current` 防止过期定时器作用于新题/重做。
- 提示/答案：`onHint` 对 `playerOptions(p)`；第一阶段给首个可走点的区域提示（pass 单独文案），第二阶段 `revealAnswer` 标出当前全部可走点（均可多个），`state.reveal=true`，棋盘 `.puzzle-answer-point` 为这些点；不自动落子。`onReveal` 同理。答对后 `state.reveal=false`，只在最后一步显示 `.puzzle-correct-point` 与 ✓，不显示下一手答案。`onRetry` 清空 path/autoPick/busy/reveal/wrong/hintStage 并重建初始盘面；`localStorage['dafeiyu.tsumego.solved.v1']` 不清。重选已解题不自动 roundSolved，允许直接再演练。
- 盘面：`renderBoard` 从 `state.game.board`（1=B、2=W）生成 `stoneMap`，因此落子、提子、自动应手均可视；`state.path` 最后非 pass 节点加 `.puzzle-last-point`（金牌描边）。`#puzzle-progress-badge` 文案：`无答案 · 仅预览` / `轮到你 · 已走 N 手` / `大肥鱼应手中…` / `已解出 · 共 N 手`。来源区显示 `policySuffix(p)` 说明当前判题边界。

### 25.4 版本、测试与验收
- 单测新增 `test/unit/backend-v071-tsumego-tree.test.js` 11 项；`npm test` 总 **172/172**。e2e 18a 段覆盖 ggg-easy-01（自动应手+两个后续 Correct→3 手解出）、ggg-easy-30（两个正解首手+两路对手应手切换）、qjzm-1-3（两首手+5 手参考变化）、qjzm-a-02（TR 首手拒绝+3 手未标 TR 分支）、heart-go（无答案，无引擎/落子日志）及全部旧回归；总 **251/251、52 张截图**；开发版、打包核心、启动器（强制 `ELECTRON_RUN_AS_NODE=1`）、安装后均通过。
- 真实 v0.7.0→v0.7.1 升级、残留与合成 GUID 清理、卸载、新装和用户数据 6 文件哈希不变；交付物为 `deliverables/DaFeiYuGO-0.7.1-*`（setup 184,148,231 B / zip 231,186,291 B / update.json 533 B / 93 文件免安装目录）；Release 资产名必须含 `update.json`。哈希/证据以 `deliverables/DaFeiYuGO-0.7.1-交付说明.txt` 与 CHANGELOG 为准。NotSigned 与题库授权限制同 §24.6；本机 e2e 以 `%TEMP%` Medium Electron 副本运行（工作区 `electron.exe` 为 Low integrity，直接启动退出 -2147483645）。

---

## 26. v0.7.2 契约增量（2026-12-18；人工审查版，未 commit / 未 push）

### 26.1 版本与流程
- 版本 **0.7.2**（package/lock/静态版本/运行时备用默认）。**按用户新规则：人工审查应用并批准前不 commit、不 push、不打 tag、不创建 Release**；`main`/`v0.7.1-dev` 此时仍为 `156e889`。
- v0.7.1 所有契约（完整变化树、多手解题、无答案题不判题、升级/卸载等）保持；以下覆盖 v0.7.1 的旧女性音效/合成按键音、坐标类型设置、无边框模式、空盘/归属判断与判断窗交互。

### 26.2 启动更新提醒
- 主进程 `app.whenReady` 后约 300ms 自动 `checkForUpdates(true)`（smoke 模式不自动触发）。`state.update` 状态仍为 `checking|available|downloading|downloaded|installing|error|up-to-date|ignored|idle`。
- 渲染层 `#update-popup`：`status=available` 且未忽略、未在本次会话关闭时显示；位于视口右下角 fixed。版本/notes 来自 `info`；`一键更新` 调 `downloadUpdate`→`downloaded` 后自动 `installUpdate`；下载/校验/安装期间显示进度且按钮/忽略/关闭锁定。
- `关闭`：写 `state.updatePopupClosedVersion=latestVersion`，仅本次会话隐藏；状态仍 available；下次启动（状态重置）仍显示。
- `不再显示`：写 `localStorage['dafeiyu.update.ignoredVersion']=latestVersion`；同版本不再弹，新版本（latestVersion 不同）仍弹。
- `debugSetUpdaterStateForTest(view)` 仍存在；新增 `debugSetApiForTest` / `debugResetApiForTest` / `debugClearIgnoredUpdateForTest`（测试专用）。`getState().updatePopup` 暴露 visible/version/status/ignoredVersion/closedVersion/oneClick。

### 26.3 音频 v0.7.2
- `manifest.version='0.7.2'`；`effects` 10 键：`stoneBlack/stoneWhite` 原 WAV 不动；`capture/win/lose` 保留；`uiClick=button-ui-click.mp3`、`uiOption=button-crisp-tap.mp3`、`uiOpen=button-toggle-on.mp3`、`undo=button-toggle-off.mp3`、`notify=button-deep-press.mp3`。
- `voices`（Q 版）与 `voicesMature`（成熟版）各 8 情绪键，1–3 个 MP3 变体；`playVoice` 按 `state.form==='mature'` 选择 `voicesMature`，否则 `voices`。旧 `voice-*.wav`（包括 fear 备用）和 5 个旧合成按键 WAV 不得存在；`stone-source.wav` 保留备用。素材清单与授权见 `assets/sounds/README.md`、`ATTRIBUTION-v0.7.2.md`（Freesound CC0）；旧 v0.3 文档仅作保留 WAV 的历史来源。

### 26.4 死活题书架
- `state.view='books'` 为 `open()` 默认；书架构件 `#puzzle-bookshelf` 显示 19 `.puzzle-book-card`（4 组）+ `#btn-puzzle-random`；`.puzzle-main` 在书架态 hidden；`#btn-puzzles-back` 在书内先 `showBookshelf()`，书架再返回学棋；ESC 同语义。
- 每本书 `data-book-id` 对应 catalog category，封面为 `assets/tsumego/book-cover.png` + `BOOK_META` 题名；`openBook(id)` 进入 `view='book'`，显示该分类题目并选中首题；之后仍可用 `#puzzle-category-list` 切书。
- `randomPuzzle()` 仅从 `isSolvable(p)`（`answerType!=='none'` 且 tree 非空；当前 2,476 题）中均匀随机，设分类/翻页并 `selectPuzzle`，不打开无答案题。提示文案 `随机抽到：…`。
- 书内原有 `#puzzle-list`、搜索、分页、题面、多手判题、已解存储等契约不变。

### 26.5 复盘滚轮 / 学棋 ESC / 设置精简
- `#review-board` `wheel`：`deltaY<0` → `navigateReview('prev')`，`deltaY>0` → `navigateReview('next')`；140ms 防抖；`passive:false`；仍走原导航（更新移动信息、盘面、关闭手动判断窗、自动候选分析）。`saveModalOpen` 时不处理；横滚忽略。
- `learn.js` capture ESC：`state.view==='lessons'`→`show('hub')`；`hub`→`handleExit()`（回标题）；当 learn-root 隐藏（课程中）不拦截，由 app.js `state.lesson` ESC 分支处理。
- `storage.js`：`coordinateStyle` 任何输入/旧值都归一 `'letter'`；`windowMode` 合法集 `window|fullscreen`，旧 `frameless` 归一 `'window'`；默认仍 fullscreen/letter。`index.html` 不包含 `#opt-coordinate-style`/`data-coordinate-style`/`data-mode="frameless"`/“坐标类型”/“无边框”文案。`#opt-window-mode` 只有 window/fullscreen 两项。`Lessons.formatCoordinateText/setCoordinateStyle` 保留用于历史兼容，应用固定传 letter。

### 26.6 形势判断（对局 + 复盘）
- KataGo 请求 `includeOwnership=true` 时同时 `includeOwnershipStdev=true`；主进程 `_formatAnalysis` 原样回传 `ownership`/`ownershipStdev`（可为缺省）。ownership 原始值以 `root.currentPlayer` 为正方向，前端必须乘 `cp==='W' ? -1 : 1` 归一为黑正白负；不得直接把原始值当黑正。
- 空棋盘（无任何棋子）时形势判断不发引擎请求，不画任何归属点；显示 `空棋盘 · 暂无归属可判断` 与 `黑方 0 目 · 白方 {komi} 目（仅贴目）`，note 明确不显示归属小点。复盘中同样。
- 非空盘：只显示 `abs(v)≥0.28` 且（stdev 可数时）`stdev≤0.24` 且 `abs(v)≥1.35×stdev`、且 8 邻域存在同色棋/同号可信邻点的空点；其余不渲染。`state.ownership` 为归一后的 size² 数组，`state.ownershipDots` 为实际渲染点数；复盘 `#review-board .review-own-dot--b/--w` 规则一致。
- 归属点只画在空交叉点（不盖棋子）；形勢判断目数仍为 `localScore` 与引擎 lead 的既有估算，计入贴目；不同盘面数可能偏大，属于估算展示。

### 26.7 判断窗交互（对局）
- `requestAnalysis(type,{auto})`：`!auto` 且当前已打开同型 → 关闭并清空（包括 busy 中）；打开异型 → 切换；`state.analysisType` 为当前打开型，`state.analysisBusy` 仅当前请求进行中。
- 按钮禁用不含 `state.aiThinking`/`analysisBusy`；AI 思考期间仍可打开/切换/关闭。`#btn-position/#btn-situation` 设 `aria-pressed` 与 `is-active`；文本在 busy 同型时为 `判断中…`。
- `scheduleAIMove()` 开始不再 hide/清小窗；玩家落子、AI 应手、停一手后调用 `invalidateGameAnalysisForMove()`（旧结果失效、清归属、保留小窗与类型）与 `refreshOpenAnalysis()`（若仍开则 `requestAnalysis(type,{auto:true})`）。AI 应手完成后自动按新盘面重新判断；打开期间请求返回必须校验 `analysisSeq/gameId/history length/analysisType/analysisBusy`，过期丢弃。旧 `≤4000ms` 自动检查延迟改为 300ms。
- 复盘 `requestReviewAnalysis(type)`：同型再点关闭；判断中也可关闭/切换（seq 递增取消在途）；`updateReviewAnalysisButtons` 不因 busy 禁用，增加 `aria-pressed/is-active`；导航离手仍关闭手动判断窗并清归属（原契约）。空盘短路同上。

### 26.8 验收参考（本地，未发布）
- 单测 177/177；开发打包安装 e2e 各 283/283、58 图；资产 180；KataGo/mock PASS；启动器安装后另测（见 `v072-launcher-run1`）；真实 v0.7.1→v0.7.2 升级 94 文件/444,156,681 B、核心 0.7.2.0、asar `153E…F990`、用户数据 6 文件哈希不变。交付哈希/证据以 CHANGELOG 与 `deliverables/DaFeiYuGO-0.7.2-人工审查说明.txt` 为准。**发布相关（commit/push/tag/Release/发布后真实更新检查）在人工审查批准后才进行。**

---

## 27. v0.7.2 审核修订契约（2026-12-19；覆盖 §26.3/26.4/26.6/26.7 中相应旧描述；仍未 commit / push）

### 27.1 死活题书架 / 本册书桌
- 书架：19 张 `.puzzle-book-card` 只有书封（`book-cover.png` + 标题 + `死活` 印章 + 角标 `.puzzle-book-count` 题数 / `.puzzle-book-kind` 类型 / `.puzzle-book-solved` 已解）；**不得有 `.puzzle-book-caption` 或书封下重复题名行**。
- 书内：不得出现 `#puzzle-category-list`、`.puzzle-cats`、`.puzzle-browser` 或其它册的分类/题目；`<main class="puzzle-main">` 为双栏 `.puzzle-book-rail` + `.puzzle-stage`。`renderList` 只取 `state.categoryId` 当前册；`puzzleShortLabel(p, cat)` 去掉书名前缀得到短题名；左侧栏显示本册 mini 书封/`#puzzle-category-title`/`#puzzle-category-desc`/`#puzzle-book-progress-fill`/`#puzzle-book-progress-text`/`#puzzle-list-count`/本册搜索/题号列表/分页；搜索占位含「在本册」；`#puzzle-list-count` 为 `共 N 题 · 已解 M`（搜索态为 `筛出 N 题`）。`randomPuzzle()` 逻辑不变，只抽 `isSolvable`；进入随机题仍带所属册、可回书架。
- 返回：书内 `#btn-puzzles-back`/ESC → 书架；书架 → 学棋。`#puzzle-topbar-sub` 显示题本书架/当前题本。

### 27.2 形势判断归属图（go-territory.js 为唯一算法）
- `DafeiyuTerritory.evaluate({board,size,ownership,ownershipStdev,currentPlayer,komi,threshold})`：`board` 为 0/1/2；返回 `own`（黑正白负）、`owner`（±1/0）、`territory`（±1/0，空点成片地）、`dead`（布尔，死子）、`blackArea/whiteArea/blackScore/whiteScore/lead/blackTerritory/whiteTerritory/deadBlack/deadWhite/undecided/marked`。
- 规则：①空棋盘（无棋子）直接返回全无归属、`undecided=size²`、`lead=-komi`；②`|own|<0.33` 未定；③空点 `owner!=0` 且上下左右邻点中至少一个 `owner` 同向 → 计为该方 `territory`（孤立幽灵点不画）；③b 同色空点 4 邻接成连通块，只保留至少有一个点与**同色棋子** 8 邻接的块，否则整块 `territory=0`（无己方棋子的远端势力块不画不计）；④死子：棋子所在点 `owner` 为对方、`|own|≥0.6` 且 stdev 缺失或 `≤0.28`；⑤点数：黑=活黑子+黑地+白死子；白=活白子+白地+黑死子+贴目；领先=黑-白。**不再使用 localScore 或引擎 scoreLead 计算展示目数**（引擎 scoreLead 仅保留在 lastEval 内部供旧逻辑/人格使用，不用于形势判断面板）；归属图是“已确定地盘”估算，不能与引擎最优目差混为一谈。
- 请求：对局/复盘 `type==='position'` 用 `maxVisits: 260`、`includeOwnership:true`（同时请求 `ownershipStdev`）；`situation` 仍 120。`renderOwnership(territory, g)`：空点画 `.ownership-tile--b/--w`，死子画 `.ownership-dead--b/--w`（对局层 z-index 4、pointer-events none）；复盘在点内画 `.review-territory--b/--w` 与 `.review-dead-mark--b/--w`；不画任何 `ownership-dot`/`review-own-dot`。
- 面板：非空盘 `#analysis-body`/`#review-analysis-body` 为 `黑棋领先约 X 目` / `白棋领先约 X 目` / `双方点数持平`（来自 territory.lead）；`#analysis-territory` 为 `黑方 X 目 · 白方 Y 目（含贴目 K 目）`；note 含 `KataGo 归属图`、`点数法`、`未定 N 点不计`、`阈值 0.33 + 同向邻接成片且连着己方棋子`。空盘：`空棋盘 · 暂无归属可判断`、`黑方 0 目 · 白方 K 目（仅贴目）`、note 含 `不显示归属点`。归属图缺失时回退只显示引擎目差并隐藏 territory；`state.analysis.territory` 为统计摘要；`getState().territoryStats` 可查，`ownershipDots` 为 `.ownership-tile + .ownership-dead` 数（`ownershipTiles`/`ownershipDead` 分列）。

### 27.3 复盘候选点
- 不再显示序号/优先级：棋盘 `.review-candidate` 文本为 `Math.round(winrate*100)+'%'`（`data-rank` 保留兼容、不显示）；候选列表表头为 `（色点）落点 / 胜率 / 计算次数`，行 `.review-candidate-row[data-move][data-winrate][data-visits]` 含 `.review-cand-dot/.review-cand-move/.review-cand-wr/.review-cand-visits`（`N 次`）；候选按 `winrate` 降序（并列看 visits/order）；`#review-cand-total` 为 `行棋方胜率 · 本轮总计算 N 次`；`#review-eval-meta` 含 `总计算 N 次`。`MAX_CANDIDATES` 仍 1..5。

### 27.4 对话框与气泡
- `#screen-game .dialogue-panel` 计算样式：背景透明（`rgba(0,0,0,0)`/`background-image:none`）、无边框、无阴影、无 backdrop；`.chat-msg .bubble` 保留自己的纸张/玩家气泡底色与圆角并直接浮在主题背景上；`.composer` 保留为深色半透明胶囊（圆角 999px），`#chat-input`、`#btn-send`、快捷回复保留；`.speech-bubble` 角色气泡样式保留。学棋复盘 `.study-review` 仍不得出现 `#chat-input`/`.dialogue-panel`/`#composer`/`.chat-log`。

### 27.5 音频（audio.js 统一引擎）
- 新增 `src/renderer/audio.js`（在 `study.js` 之前加载），`window.DafeiyuAudio = {play, preload, preloadManifest, getDebugState, getHistory, clearHistory}`。启动即预加载落子/提子/胜败/按钮/思考提示池（`IMMEDIATE_PRELOAD`），`app.js` 启动清单到达后、`study.js`/`puzzles.js` 载入清单时调用 `preloadManifest`；每文件按名维护 Audio 元素池（`STONE_POOL=6`、默认 4、语音 2），`play(file,{voice,volume})` 优先取空闲已加载声部、必要时轮转复用，不静默丢请求。对局 `playAudio`、复盘 `playStudyAudio`、死活题 `playPuzzleEffect/Stone/Wrong` 都走该引擎（app/study 保留旧 Audio 仅作引擎缺失兜底）。
- 死活题：`commitPlayerNode` 成功且非 pass → 落子声按 `node.c`；`autoPlayOpponent`/`onCycleOpponent` 非 pass → 对手落子声按对方颜色；`markWrong`、已占点、禁着 → `wrong`（Q 版 `voice-q-sigh.mp3`）/`wrongMature`（成熟版 `voice-m-sigh.mp3`）；无答案预览点击不响错误音。历史可从 `DafeiyuAudio.getHistory()` 验证（`{file,voice,at}`）。
- 思考提示：manifest `voices.thinking` 与 `voicesMature.thinking` 均为 `['cue-thinking-soft.mp3']`；`voices`/`voicesMature` 其余键规则不变。`cue-thinking-soft.mp3` 源为 `25_按钮_玻璃悬停.mp3`（CC0）；`voice-m-hmm.mp3` 已移除。`idle_nudge` 仅 `playEffect('thinkingCue')` 并跳过后续 voice；对局/聊天的其它 thinking 音色走 `voices.thinking` 的轻柔提示音。`effects` 13 键（新增 thinkingCue/wrong/wrongMature）。`check-assets.py` 184 项须全过。

### 27.6 版本与状态
- 版本仍 0.7.2（审查版修订；未发新版本号/未 commit）。单测 **183/183**、新增 `backend-v072-rev2.test.js` 6 项；e2e 在修订版上重新通过并附新截图；交付物/哈希在重新打包安装后更新（见 `deliverables/DaFeiYuGO-0.7.2-*` 与 CHANGELOG 补记）。**批准前不得 commit/push/tag/Release。**

---

## 28. v0.7.2 审核修订 3 契约（2026-12-19 上午；覆盖 §27.2 形势判断与 §27.3 候选形状；仍未 commit/push）

### 28.1 形势判断恢复小圆点 + 直接读取 KataGo
- **删除** `src/renderer/go-territory.js` 及 `index.html` 引用；不得再有 `ownership-tile`/`ownership-dead`/`review-territory`/`review-dead-mark`/`territoryStats`/`evaluateOwnershipTerritory`/`evaluateReviewTerritory`；不得再以自算归属/点数法/死子覆盖 KataGo 显示。§27.2 的阈值 0.33/同向邻接/无根块/死子/数子法全部废弃。
- 对局：`normalizeOwnership(raw,cp)` 把 ownership 从行棋方视角归一黑正白负；`ownershipConfidenceValue(own,stdev,g,x,y)` 沿用首轮规则（空点、|v|≥0.28、stdev≤0.24、|v|≥1.35×stdev、8 邻域有同色棋子或同号可信邻点）；`renderOwnership(ownership,g,stdev)` 在 `#board-ownership` 画 `.ownership-dot--b/--w`（圆形，大小/透明度随 |v|，`dataset.x/y/side` 可测）；`boardHasStones` 为 false 时不请求/不画。
- 复盘：`normalizeReviewOwnership(raw,cp)` + `reviewOwnershipValue(own,stdev,g,x,y)` 同规则；`renderReviewBoard` 在空点输出 `.review-own-dot--b/--w`（带 `data-x/y/side`、透明度随 |v|）；`reviewBoardHasStones` 空盘短路。
- 文本：position 的 `#analysis-body`（对局）/`#review-analysis-body`（复盘）= 引擎 `scoreLead` 按 currentPlayer 转黑方视角：`黑棋领先约 X 目` / `白棋领先约 X 目` / `双方持平`；**不再显示自算“黑方 X 目 · 白方 Y 目”**——非空盘 `#analysis-territory`/`#review-analysis-territory` 隐藏且文本为空。空盘仍：`空棋盘 · 暂无归属可判断`、`黑方 0 目 · 白方 K 目（仅贴目）`、note 含 `不显示归属小点`。
- note：`KataGo 直接形势判断 · {size} 路 · 领先目数直接取引擎 scoreLead；ownership 已按行棋方校正黑白，只显示有把握的归属小圆点（估算，仅供参考）`；未返回 ownership 时说明未画归属点。`state.analysis = {type:'position', blackLead, ownership: bool, currentPlayer, direct:true}`；`getState().ownership` 为归一数组、`ownershipDots` 为 `.ownership-dot` 数量；无 `territoryStats`。
- position `maxVisits` 仍 260（situation 120）；ownership 视角与 scoreLead 均按 currentPlayer 归一；不得再引入 localScore/自算分差。

### 28.2 复盘候选点圆形
- `.review-candidate` 必须圆形：等宽等高（`clamp(26px,3.1vmin,40px)`、`aspect-ratio:1/1`、`border-radius:50%`、非 999px 胶囊）；文本为 `Math.round(winrate*100)+'%'`；保持 `data-rank/data-move/data-x/y/data-winrate/data-visits`、`title` 含完整胜率与计算次数。列表契约不变（落点/胜率/计算次数、按胜率降序、总计算次数）。

### 28.3 测试/状态
- `backend-v072-rev2.test.js` 现 4 项；总单测 **181/181**；`check-assets.py` 184 项通过；e2e **304/304、58 图**（dev `v072-rev3-dev1`、pack `v072-rev3-pack-run1`、installed `v072-rev3-installed-run1`、launcher `v072-rev3-launcher-run1` 均通过），断言 `.ownership-dot`/`.review-own-dot`、one-stone（白方行棋）仅黑点且近黑子、无自算 territory 文本、候选圆形计算样式（border-radius 50%、宽高相等）。
- 版本仍 0.7.2；**未 commit/push/tag/Release**。修订 3 交付：93 文件 / 444,020,497 B；核心 `AC053B22…F92A`、asar `CFDE6E21…1F0C`、启动器 `2171DB1C…AAC7`；setup 184,270,612 B `3BA42AF4…8F55`、zip 231,330,983 B `1DA387E1…E789`、update 599 B `8B6F8E64…D9C1`；覆盖安装后 94 文件 / 444,187,630 B、用户数据 6 文件安装前后一致。审查说明/交付说明/10 张截图已更新为第三次交审。

---

## 29. v0.7.2 审核修订 4 契约（2026-12-19 11:15；贴目口径/盘面分差；覆盖 §28.1 中“第二行隐藏/无盘面分差”的部分；仍未 commit/push）

### 29.1 事实口径（不得篡改引擎判定）
- 19 路仅黑 Q16、轮白、komi 7.5：KataGo 原始 `currentPlayer=W, winrate=0.5397, scoreLead=+0.857`（行棋方白视角）→ 白领先约0.9；候选54%为白方胜率。komi=0 同盘面 `winrate=0.2241, scoreLead=-5.777`（黑领先约5.8）。空盘轮黑 komi7.5 `scoreLead=-0.68`。v0.7.1 同公式 `cp==='B'?scoreLead:-scoreLead`、同 SIDETOMOVE；旧截图 `test-results/v071-dev-run6/shots/27-review-position.png` 单黑子Q16 为黑47%/白53%、白领先约0.8目。
- **不得把 scoreLead 翻转/改成黑领先**；v0.7.1 的“黑方约X目·白方约Y目”localScore 摊派行（单黑子 183.8/184.7）不得恢复。

### 29.2 对局/复盘 position 显示
- body（对局 `#analysis-body` / 复盘 `#review-analysis-body`）：`黑棋领先约 X 目（含贴目 K 目）` / `白棋领先约 X 目（含贴目 K 目）` / `双方持平（含贴目 K 目）`；X = 按 currentPlayer 转黑视角的 `scoreLead`（保留1位）。空盘仍「空棋盘 · 暂无归属可判断」。
- 第二行（对局 `#analysis-territory` / 复盘 `#review-analysis-territory`）**必须显示**：`盘面分差（未计贴目）：黑棋领先约 B 目` / `...白棋领先约 B 目` / `...双方持平`，其中 `boardLead(黑视角) = blackLead + komi`，B 为 boardLead 绝对值（1位）；这是同一 scoreLead 加回贴目的换算解释（估算），不是独立自算形势。对局 `state.analysis.boardLead` 记录 boardLead（0.1 精度）；空盘仍「黑方 0 目 · 白方 K 目（仅贴目）」。
- note：`KataGo 直接形势判断 · {size} 路 · 当前轮到黑棋|白棋 · 领先取引擎 scoreLead（含贴目 K 目）；盘面分差 = scoreLead + 贴目（估算）；ownership 已校正黑白，仅显示有把握的归属小圆点`；未返回 ownership 时改说未画归属点。空盘 note 仍含 `不显示归属小点`。
- 例（单黑 Q16 轮白 komi7.5）：body `白棋领先约 0.9 目（含贴目 7.5 目）`；territory `盘面分差（未计贴目）：黑棋领先约 6.6 目`；两者之和 ≈ 7.5（允许四舍五入 ±0.11）。
- 保持：ownership 小圆点（§28.1 的归一/置信/邻接规则）、候选圆形+胜率%（§28.2）、空盘不画点、无 `territoryStats`/`ownership-tile`/`go-territory.js`。

### 29.3 测试/交付
- 单测 **181/181**（新增含贴目/盘面分差/boardLead/当前轮到断言）；资产 **184**；e2e **307/307、58 图**（`v072-rev4-dev1`、`v072-rev4-pack-run1`、`v072-rev4-installed-run1`、`v072-rev4-launcher-run1`）；one-stone 显式断言白领先0.9/盘面黑领先6.6/和为7.5。
- 修订 4 交付：93 文件 / 444,024,112 B；核心 `114CA802…856D`、asar `0F453176…C751`（136,489,586 B）、启动器 `3CAD9B31…F7BD`；setup 184,245,671 B `6925E8DE…A07A`、zip 231,332,131 B `A647C39B…D3F1`、update 553 B `811CD2AE…C4C1`（notes 164 字）；安装后 94 文件 / 444,191,245 B、用户数据 6 文件一致；截图 10 张/审查说明/交付说明已更新为第四次交审。**仍未 commit/push/tag/Release。**

## 30. v0.7.2 审核修订 5 契约（2026-12-19 上午；LizzieYzy Next 经典形势判断；覆盖 §29 的形势判断显示/算法/样式，§29 的探查与「局势判断/胜率」事实保留）

### 30.1 来源与目标
- 用户要求：“我要和 LizzieYzy Next 一模一样的形势判断”。以 `wimi321/lizzieyzy-next` 标签 `next-2026-06-13.3` 的经典 `形势判断`（`KataEstimate`/`EstimateResults`/`BoardRenderer.drawEstimateImage`）为准（**不是** 新版 `Kata形势` ownership 热力图）。研究素材在 `test-results/lizzieyzy-ref-0613/`；只读参考，不复制 GPL 代码/图片。
- 形势判断 = 独立于主引擎胜率/贴目的 **盘面领地估算**：阈值 0.4、四邻过滤、死子归对方、数目模式/数子模式两套公式；**不含贴目**。
- 单黑 Q16 轮白 komi7.5、260 visits：数目模式 `黑 盘面领先:0目`、领地 0/0、死子 0/0、差值 0/0、0 方块；数子模式 `黑 盘面领先:0.5子(0目)`、领地 0/0、活子 1/0、合计 1/0。不得再出现“白领先 0.9 目/含贴目/盘面分差”的形势判断文本。

### 30.2 算法契约（`src/renderer/go-estimate.js`；对局/复盘共用）
- `THRESHOLD=0.4`；`norm`：KataGo ownership 按 `currentPlayer` 转黑正白负（W 取反）；`|v|<T` → 0。
- 空点四邻：仅检查盘内存在的上/下/左/右邻点；四邻必须全部严格同号（>0 或 <0）才保留该点归属，否则 0。
- 死子：黑子处 count<0 → `blackPrisoner++`、`whitePoints++`，render 保持负（白方块）；白子处 count>0 → `whitePrisoner++`、`blackPoints++`，render 保持正（黑方块）；己方活子 render=0；死子仍保留在 count 数组供邻接判定。
- 数目模式（`area=false`，默认）：`allBlackCounts=blackPoints+captures.B+whitePrisoner`；`allWhiteCounts=whitePoints+captures.W+blackPrisoner`；`lead=|差|`，`leadSide` 黑当且仅当 B>=W；行 `领地`=blackPoints/whitePoints、`死子`=blackPrisoner+captures.W / whitePrisoner+captures.B、`差值`=领地−死子；显示 `{黑|白} 盘面领先:{lead}目`。
- 数子模式（`area=true`）：`allBlackAreas=blackAlive+blackPoints`；`allWhiteAreas=whiteAlive+whitePoints`；`extra=currentPlayer==='B'?0:1`；`blackLeads = B>=W && B-(W+extra)>=0`；`leadSub=|B-W|/2`；`leadPts = blackLeads ? B-(W+extra) : (W+extra)-B`；显示 `{黑|白} 盘面领先:{leadSub}子({leadPts}目)`；行 `领地 / 活子 / 合计`。
- `captures.B`=黑提白子数、`captures.W`=白提黑子数（`g.captures`）；render 数组正值画黑方块、负值画白方块、0 不画；`squares=render非零数`。
- `panelHtml(result,{prefix,auto,area})` 生成两页同构内容（prefix=`estimate` / `review-estimate`）。

### 30.3 UI 契约
- 对局 `#board-ownership .ownership-square--b/w`：不透明、无圆角、`width/height=calc(var(--cell)*0.5)`、`z-index:4`（高于棋子/棋盘点，位于 `.board-ownership` 整层）；复盘 `.review-point .review-estimate-square--b/w`：`width/height:50%`、`z-index:3`（高于 `.review-stone` 2、低于 `.review-candidate` 5）。无 `.ownership-dot*` / `.review-own-dot*`；无透明度/小圆点。
- 小窗 `.analysis-panel.estimate-mode`（橄榄绿，262px，可拖动，fixed，不挤棋盘）；`#estimate-lead` 文本与 `leadText()` 一致；`#analysis-territory`/`#review-analysis-territory` 3 行 `.estimate-table`（`data-row=territory|captured|difference` 或 `territory|alive|sum`，`data-est-side=b|w`）；按钮 ID：`estimate-btn-close/-auto/-area/-settings-btn`（复盘前缀 `review-estimate-`）；文本随状态：`关闭判断`、`停止判断↔自动判断`、`数子模式↔数目模式`；⚙ 切换 `estimate-settings-note`/`review-estimate-settings-note` 说明（阈值 0.4/四邻/死子），不新增引擎设置对话框。
- 状态：`estimateAuto` 默认 true（auto 下开窗落子/AI 应手自动重算；复盘切手/摆子/撤销 auto 下重算；false 时盘面变化收起）；`estimateArea` 默认 false，切换写 `localStorage['dafeiyu-estimate-area']`；`estimateResult`/`state.analysis={type:'position',estimate:summary,...}`（对局 `getState().estimate/estimateSquares/estimateAuto/estimateArea`）。
- 空盘直接全 0（不请求引擎）；单黑子结果见 §30.1；`局势判断` 仍为胜率文字，无方块/表格/按钮；关闭/×/关闭判断/Esc 清空 `#board-ownership`/`.review-estimate-square` 并隐藏小窗；无 `territoryStats`/`ownership-tile`/`go-territory.js`/旧 scoreLead 形势文本。

### 30.4 测试/交付
- 单测 **186/186**（`backend-v072-rev5.test.js` 5 条 + 更新 rev2/v072 契约）；资产 **184**；e2e **328/328、61 图** × dev/pack/installed/launcher 四环境。
- rev5 交付：93 文件 / 444,059,451 B；核心 `DF2FA3D2…F8E3`、asar `16E6D85C…865E`（136,524,925 B）、启动器 `921BFF6C…54C0`；setup 184,309,646 B `65824B6B…E669`、zip 231,339,730 B `EB8DFB8C…D9D4`、update 437 B `A9BB0D0C…38DD`（内嵌 setup hash 一致，notes 111 字）；安装后 94 文件 / 444,226,584 B、卸载登记 `大肥鱼GO | 0.7.2`、用户数据 6 文件一致；截图 12 张/审查说明/交付说明更新为第五次交审。**仍不得 commit/push/tag/Release**，须等用户审查批准。

## 31. v0.7.2 审核修订 6 契约（2026-12-19 中午；只改形势判断效果、恢复之前界面；覆盖 §30.3 的 UI/按钮/交互与 §30.4 的交付数字；§30.1/30.2 的算法与效果保留）

### 31.1 用户纠正与原则
- 用户：“没让你改界面啊，只是让你改形势判断的效果，恢复之前的界面”。rev5 的橄榄绿形势判断窗/表格/额外按钮/自动或数子切换/设置说明属于超范围界面改动，全部撤销；恢复 rev4 旧宣纸色可拖动小窗（`.analysis-panel` / `.analysis-panel.study-analysis-panel`）、深色标题栏、×、`<p>` 正文两行 + 小字说明。只保留 LizzieYzy Next 规则、数值与实心方块归属图作为“效果”。

### 31.2 界面/行为恢复（必须）
- 删除 `estimate-mode`、`.estimate-table`、`.estimate-btn`、`.estimate-lead-*`、`.estimate-stone`、`.estimate-settings-note`、`panelHtml`、按钮事件委托、`estimateAuto`、`estimateArea`、`dafeiyu-estimate-area`、`#estimate-*` / `#review-estimate-*` 按钮与 `#estimate-lead`；对局 `#analysis-panel` 仅旧 ×；复盘面板为 `analysis-panel study-analysis-panel`，仅旧 ×；不得出现“关闭判断/停止判断/自动判断/数子模式/数目模式/⚙/阈值说明面板”。
- 恢复旧自动刷新行为：对局/复盘小窗开着时落子/摆子/AI 应手后自动重算（`invalidateGameAnalysisForMove` → `盘面已变化，正在重新判断…` → `refreshOpenAnalysis`）；不再有自动/单次切换。复盘切手/导航继续先关闭小窗（撤销 rev5 的 autoEst 重开逻辑与 `keepOpen`）。关闭方式：×、再次点同类型按钮、ESC、切另一类型。
- 界面固定**数目模式**。数子模式公式可留在 `go-estimate.js` 纯函数与单测（原版规则校验），但 UI 不显示、不切换。

### 31.3 保留的“效果”（与 §30.1/30.2 一致）
- `go-estimate.js`：阈值 0.4、四邻过滤、死子归对方、数目模式盘面领先不含贴目；对局 `.ownership-square--b/w` 与复盘 `.review-estimate-square--b/w` 不透明实心方块（半格、无圆角；对局 z4 盖棋子；复盘 z3 盖棋子、z5 候选之下）；空盘全 0；19 路单黑子轮白 → `黑 盘面领先:0目`、0 方块、领地/死子/差值全 0；满盘 9 路测试局面 → 黑 盘面领先 1–3目、方块 9–10。
- 旧小窗正文：body = `黑/白 盘面领先:N目`（`leadText`）；territory = `领地：黑 B / 白 W · 死子：黑 B / 白 W · 差值：黑 B / 白 W`（`rowsText` / `rowsHtml` 的 `.estimate-detail-part { white-space: nowrap; }` 分段，textContent 与 rowsText 一致）；note = `LizzieYzy Next 同款形势判断（阈值 0.4 · 四邻过滤 · 死子归对方）· N 路 · 当前轮到黑/白棋 · 盘面领先不含贴目；实心方块=归属地/对方死子（实时估算，仅供参考）`。不得出现 scoreLead/含贴目/盘面分差/归属小圆点/`territoryStats`/`go-territory.js`。
- 与 LizzieYzy Next 差别同 §30：用现有主 KataGo ownership（260 visits），未接独立 raw-net/Zen7 形势引擎、无引擎/阈值设置。

### 31.4 测试/交付
- 单测 **186/186**；资产 **184**；e2e **325/325、59 图** × `v072-rev6-dev2` / `pack-run1` / `installed-run1` / `launcher-run1`；断言覆盖旧面板 class/配色/仅 ×/0 额外按钮/0 表格/无 estimate-lead/无 estimate-mode、旧两行文本数值、实心方块、空盘与单黑子、AI 应手自动刷新、局势判断/关闭/拖动/ESC 回归。
- rev6 最终包/哈希/安装结果见交付说明与 `test-results/v072-rev6-*`。（发布前约束；2026-12-19 13:18 已获用户“推送吧”批准并发布，见 §32。）

## 32. v0.7.2 发布记录（2026-12-19 13:28；用户“推送吧”批准后解除 Git 闸门）

- GitHub Release：[https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.7.2](https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.7.2)（id `488802601`，tag `v0.7.2`，target `main`，name `大肥鱼GO v0.7.2`，draft=false，published 2026-12-19T05:20:58Z）。
- 三资产（GitHub digest 与本地 SHA-256 校验一致）：`DaFeiYuGO-0.7.2-setup.exe` 184,367,445 B `8da7bbf77f1e1a8f6e3e27557c0f84d1f3f990fc15f3065bfbcea611947fc303`；`DaFeiYuGO-0.7.2-win-x64.zip` 231,338,062 B `14181967e7078f60dd225b12761ba67364d3ebd32cb3ac34245d353ebae9a791`；`update.json` 416 B `59f3bf04cc776182a6ad03cc923d349e5aa8fc68cdd79a79008321caaf59138b`（内嵌 setup sha256 一致，下载校验一致）。
- Git：发布提交 `35a6a68`；annotated tag `v0.7.2` → `35a6a68`；已 push `main`、`v0.7.1-dev`、`v0.7.2-dev` 与 tag。tag 内文档为发布前状态；本发布记录由后续 docs commit 补充（tag 不变）。

## 33. 开发版 · KataGo 形势判断（替代第 30、31 节的形势算法与显示口径）

- `judgePosition({boardSize, komi, turn, initialStones, moves})` 对应 `engine:position`。初始子和手顺为 GTP 二元组，保留 pass，空手顺时 initialPlayer 取当前行棋方。中国规则，maxVisits 为 160，单次查询覆盖 reportAnalysisWinratesAs 为 BLACK。
- 成功返回 `{ok:true, blackLead, ownership, currentPlayer, moveNumber, boardSize, komi, visits}`。blackLead 是含贴目的 scoreLead，正数黑优，负数白优。ownership 按行排列，左上为起点。小窗目差保留一位小数，接近零显示预计双方持平。
- 手数、行棋方、目差、搜索次数及归属数组均需校验。失败返回 `{ok:false,error}`，页面清空旧归属并允许重新请求。局势判断和最终结算独立于该接口。

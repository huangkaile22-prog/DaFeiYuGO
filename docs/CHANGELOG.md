# 修改历史（CHANGELOG）

> 产品：大肥鱼GO（v0.1 时名为「大肥鱼围棋」）  
> 记录日期：2026-12-17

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

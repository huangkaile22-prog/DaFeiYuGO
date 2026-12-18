# 大肥鱼GO v0.5

一款和「大肥鱼娘」下棋的桌面围棋游戏：她嘴馋、好胜、偶尔撒娇悔棋，也会在你下错时偷笑。  
**KataGo** 负责棋力、候选着法与形势/胜率判断；**DeepSeek**（使用你自己的 API Key，可选）负责把棋盘、完整棋谱、提子与局面说成她的话。没有 Key 也能完整下棋、复盘与保存棋谱，台词由内置本地台词兜底。

> 本应用是非官方同人作品；DeepSeek、KataGo、Electron、効果音ラボ、Pocket Sound、Sabaki 主题作者与字体作者的权利归各自所有。  
> 当前版本：**v0.5.0** · 测试版本 · 作者QQ：**2985039856**  
> 版本说明：用户上一批 8 条更新已作为 **v0.4.0** 交付并打标签；本轮 9 条更新在此基础上开发，版本号为 **v0.5.0**（`v0.4-dev` 上已有 v0.4.0，`v0.5-dev` 基于 `v0.4.0`）。

## 运行

Windows 10/11 x64。

- **免安装版（推荐）**：打开 `deliverables\DaFeiYuGO-0.5.0-win-x64\`，双击 **`大肥鱼GO.exe`**（启动器会清除 `ELECTRON_RUN_AS_NODE` 后启动同目录 `DafeiyuGo-core.exe`）。也可双击 `启动大肥鱼GO.cmd`；不要直接运行 `DafeiyuGo-core.exe`，整个文件夹必须放在一起，不要只拖出单个 exe。
- **安装包**：`deliverables\DaFeiYuGO-0.5.0-setup.exe`。这是本项目的最小 NSIS 安装脚本 `scripts/build-installer.nsi` 生成的安装向导（不再是旧版 electron-builder NSIS 模板），按用户目录安装到 `%LOCALAPPDATA%\Programs\大肥鱼GO`，不需要管理员权限，会创建桌面与开始菜单快捷方式；可在向导里修改安装目录。未签名，Windows SmartScreen 可能提示“未知发布者”，请点“更多信息 → 仍要运行”。卸载用开始菜单“卸载 大肥鱼GO”或安装目录里的 `uninstall.exe`。
- 开发运行：项目根目录 `npm install` 后 `npm start`。
- 启动先显示约 2 秒开屏；若看到“正在唤醒 KataGo…”稍等 1–2 秒即可（CPU 推理，不需要独立显卡）。

**如果双击没有反应**：免安装版请确认运行的是完整目录里的 `大肥鱼GO.exe`（不是 `DafeiyuGo-core.exe`、不是压缩包预览）并保留整个目录；启动器找不到核心或启动失败会弹窗说明。安装包若被 SmartScreen 拦住，请按上面的“更多信息 → 仍要运行”。仍失败请把“双击了哪个文件、是否已解压或安装、具体现象”告诉开发者。

## v0.5 更新（9 条）

1. **判断窗口统一、可拖动、不挤棋盘**：形势判断与局势判断共用同一个固定悬浮小窗 `#analysis-panel`，拖标题栏移动，位置在本次运行内保留；打开时不再改变棋盘尺寸，窗口限制在应用窗口内。**形势判断**新增 `#analysis-territory`：在领先目数之外显示“黑方约 X 目 · 白方约 Y 目（含贴目 …）”；**局势判断**只显示胜率。两者都继续使用 KataGo 真实分析。
2. **整理免安装版本与修复安装包**：`deliverables/` 已清理为每个版本一个干净文件夹（`DaFeiYuGO-0.2.0-win-x64`、`0.3.0`、`0.4.0`、`0.5.0`），不再保留 zip；v0.2.0 的唯一文件夹内容换成了已验证的修复版；去掉重复的 v0.4 解压目录、遗留的 `DaFeiYuGo-1.0.0` 旧目录、旧安装包与旧交付说明。v0.5.0 安装包改用自带的轻量 NSIS 脚本构建，避开旧模板的插件瞬态崩溃；已在临时目录实际安装、验证快捷方式与卸载清理。旧版安装包已从交付目录移除，只保留 v0.5.0 安装包。
3. **首页顶部栏融入背景**：首页（以及学棋/我的棋谱、复盘页）只保留右上角的窗口最小化/最大化/关闭按钮，应用名/Logo 不再出现在标题栏，背景图从窗口最顶部铺满，没有独立栏体或分隔线；对局页仍保留透明顶栏与品牌。
4. **字体恢复上一版（v0.3）**：移除 Noto Sans SC 与得意黑，恢复 **霞鹜文楷 LXGW WenKai**（正文，Regular/Medium 文件命名为 Bold）+ **马善政楷体 Ma Shan Zheng**（标题/大字）；字体文件、许可、下载脚本与资产自检一并回退。
5. **落子速度调整**：设置 → 对局 → 大肥鱼落子速度：**即时**、**人类 每手 1–5 秒（默认）**、**长考 每手 3–10 秒**。
6. **大肥鱼会申请认输/数子 + 申请数子按钮**：大肥鱼在胜率明显落后（≤8%）或明显领先（≥90%）、达到最少手数后，会“可能”发起认输/数子申请，并附带一句符合形态/难度的语音与聊天（DeepSeek 优先，本地兜底）；对局棋盘上方显示 `#proposal-bar` 提示条，玩家可同意或拒绝。新增 `#btn-count`「申请数子」：点击后用 KataGo 现场分析，若大肥鱼胜率 ≥88% 或 ≤12%、或目数差达到阈值（19 路 10 目 / 13 路 7 目 / 9 路 4.5 目）就同意并进入数子结算；局势不明朗则拒绝并继续下。认输、数子的处理分别实现于 `acceptProposal/declineProposal/requestCount/countDecision/finishByCountingWithStats`。
7. **修复“确认认输没反应”**：`bindGlobalEvents` 里原先把按钮元素以同名变量传给 `addEventListener('click', confirmResign)`，变量遮蔽了函数，监听器没有调用函数；已改名为 `confirmResignBtn` 并绑定 `() => confirmResign()`。e2e 现在会真实打开认输确认、点击“确认认输”，断言结果层出现。
8. **和大肥鱼学棋 → 棋谱复盘**：首页第二行新增「和大肥鱼学棋」，进入后目前只有「棋谱」一个入口；复盘页支持：
   - 自下子复盘（GoGame 规则，黑先白后，提子/禁入点有效），9/13/19 路新棋盘、撤销一手、清空、上一手/下一手/首手/末手导航（在中间落子会截断后续变化）；
   - 导入 SGF（`DafeiyuSgf.parseSgf`，支持棋盘大小、贴目、AB/AW 初始摆子、主线落子与停一手），以及保存到「我的棋谱」；
   - 每次棋盘/导航变化后防抖调用 KataGo 分析（`maxVisits: 80`），棋盘上显示前 5 个非 pass 候选点的序号标记，**标记颜色深浅随候选胜率（行棋方胜率）变化**；侧栏列出序号/坐标/胜率/访问数，棋盘下方实时显示黑/白胜率百分比、胜率条、领先目数与分析状态。局面左右对称时各候选胜率相同，颜色也会相同，这是按胜率着色的正常结果。
9. **保存棋谱与「我的棋谱」**：正常对局终局结果层新增「保存棋谱」按钮，保存当前对局（棋盘、贴目、初始摆子、完整落子、结果）到 `records.json`；首页第三行新增「我的棋谱」，列出所有已保存棋谱，支持导入外部 SGF、查看来源标签（对局/复盘/导入）、删除（两次点击确认），点击任意一条直接进入复盘页。复盘页「保存到我的棋谱」会把当前复盘（含导入棋谱）存入同一列表。

### v0.4 / 更早已包含的功能（保留）

- 落子速度可改（即时/人类/长考），对局中常规应手不再逐手播放笑声；形态只在设置里改；`#btn-settings` 与页脚装饰文案已移除。
- 对局三横线菜单：设置、重新对局、认输、中途改难度、不保存退出、保存退出、继续对局；重新对局保留原棋盘/执色/难度（猜先局重新猜先）。
- 透明标题栏、全屏棋室背景、融入式无框大肥鱼、首页点击角色缩小回弹并弹短句、首页文字不可选中。
- 台词自然（不索夸、不编造被夸、无“海边”），提子/威胁回应结合盘面，45 秒 `idle_nudge` 提醒；玩家与 AI 的悔棋协商语义分清。
- 归属小点、9/13/19 路中国规则、黑贴 7.5 目、让子 2–5 子、猜先、5 档难度、6 套主题、8 张背景、自动存档/继续上局、旧版数据迁移；用户提供的语音/落子声与清脆 UI 音效。
- v0.4 的图标修复：`scripts/after-pack.js` 用 rcedit 离线写入大肥鱼图标与版本信息（v0.5 为 0.5.0.0），启动器与安装包使用同一图标。

## 接入 DeepSeek

1. 首页点“设置” → “模型供应商”。
2. 地址默认 `https://api.deepseek.com`，模型默认 `deepseek-flash`。
3. 点“获取模型列表”可自动发现当前账号可用模型（也可点“获取 API Key”打开 DeepSeek 官方平台创建 Key）。
4. 粘贴 Key 并保存（可点“显示”核对）；界面只显示 `••••尾号` 掩码。保存后点“获取模型列表”可确认账号可用模型。
5. 自定义 OpenAI 兼容接口：供应商切换为“自定义”，填完整地址（通常以 `/v1` 结尾）与模型 id。

**Key 的保存与边界**：只存本机 `%APPDATA%\大肥鱼GO\secrets.json`，用 Electron `safeStorage`（Windows DPAPI/Chromium OSCrypt）加密；只在主进程发起 HTTPS 请求；错误脱敏；不进入页面、日志或存档。API 地址只允许 `https://`（`http://` 仅限本机 `localhost/127.0.0.1/::1` 代理），拒绝 URL 内嵌账号密码。没有 Key、Key 失效或网络失败时自动退回本地台词与本地协商，棋盘不会卡住。旧版“大肥鱼围棋”数据首次启动会在 ready 前复制 `settings.json / secrets.json / savegame.json`；如导入旧 `secrets.json`，会连同旧目录的 Chromium `Local State` 一起复制，否则旧 Key 无法解密。旧目录保留不删。若 Key 曾在聊天/截图中泄露，建议去 DeepSeek 平台轮换。

## 开发与测试

环境：Node.js 20+ / npm 10+ / Windows x64；Electron 32.3.3，electron-builder 25.1.8。

```powershell
cd C:\Users\29850\Desktop\goniang\DafeiyuGo
npm install
npm start                 # 启动开发版（脚本会清理 ELECTRON_RUN_AS_NODE）
npm test                  # 108 项规则/后端/台词/存储单测
npm run test:katago       # 真实 KataGo 冒烟
npm run test:deepseek     # 本地 mock HTTP：提示词、模型列表、状态机
npm run test:e2e          # 真实 Electron 窗口冒烟（v0.5: 142 项；临时 userData）
npm run pack              # 打包免安装目录到 dist/win-unpacked
npm run dist              # 打包 Windows NSIS 安装包（旧 electron-builder 模板）
```

**v0.5 交付打包流程**（本轮实际使用）：

1. `electron-builder --dir --config.directories.output=dist-v050`（`CSC_IDENTITY_AUTO_DISCOVERY=false`；`afterPack` 写入图标/版本 0.5.0.0）。
2. 在 `dist-v050\win-unpacked` 中把已写资源的 `大肥鱼GO.exe` 改名为 `DafeiyuGo-core.exe`，运行 `powershell -ExecutionPolicy Bypass -File scripts\build-launcher.ps1 -OutDir dist-v050\win-unpacked` 生成启动器 `大肥鱼GO.exe`，放入 `启动大肥鱼GO.cmd`；把该目录整体复制为 `deliverables\DaFeiYuGO-0.5.0-win-x64\`。
3. 用缓存里的 makensis 编译 `scripts\build-installer.nsi`（脚本顶部有用法注释）生成 `DaFeiYuGO-0.5.0-setup.exe`；安装脚本默认装到 `%LOCALAPPDATA%\Programs\大肥鱼GO`。本轮实际验证：安装向导能打开；静默安装退出码 0、文件/快捷方式/卸载注册表项齐全；静默卸载后安装目录、桌面与开始菜单快捷方式、注册表项全部清除；安装后 exe 版本/图标待交付说明记录。
4. `test-results/` 下保留本轮开发版、打包版、安装后的 e2e 日志与截图。

e2e 截图与日志在 `test-results/`（`DAFEIYU_SHOT_DIR` 可指定目录）。CI/本地自动测试默认不访问真实 DeepSeek；真实调用只会在用户填了自己的 Key 后发生。e2e 默认使用「人类」落子速度：会真实等待 1–5 秒再让 AI 应手，并断言“人类速度下 AI 不会立即落子”。

**v0.5.0 成品验证**：开发版、打包版核心、安装后的 e2e 均 **142/142 通过**（含新增的判断窗拖动/目数、申请数子拒绝、大肥鱼提议、确认认输实际点击、保存棋谱、学棋/复盘/我的棋谱、SGF 导入、19 路真实 KataGo 分析与候选点颜色深浅）；启动器在强制 `ELECTRON_RUN_AS_NODE=1` 下成功拉起核心并跑完 28 张流程截图；安装向导可打开、静默安装退出码 0、安装后的 e2e 142/142、卸载后目录/快捷方式/卸载项全部清除。单测 108/108；KataGo 冒烟 PASS；DeepSeek mock PASS；资产检查 134 项。哈希与完整记录见 `deliverables\DaFeiYuGO-0.5.0-交付说明.txt` 及 `docs/CHANGELOG.md`。

## 目录

```
src/main/         main.js / preload.js / go-engine.js / katago.js / deepseek.js / dialogue.js / storage.js / sgf.js
src/renderer/     index.html / styles.css / app.js / study.js / study.css
assets/art/       角色立绘、表情、场景、图标、底板、棋具
assets/icons/     app 图标（icon.ico/icon.png）、开屏 logo
assets/themes/    6 套棋盘棋子主题（+ LICENSE / ATTRIBUTION）
assets/backgrounds/ 8 张棋室背景 + index.json
assets/fonts/     霞鹜文楷（Regular + Medium 存为 Bold）、马善政楷体 + OFL 文本
assets/sounds/    10 个音效 + 反应语音 + manifest / ATTRIBUTION-v0.3.md
vendor/katago/runtime/ KataGo exe / DLL / b10c128 模型 / cfg
docs/             CONTRACT.md / ARCHITECTURE.md / CHANGELOG.md
scripts/          启动器、build-installer.nsi、资产/音频处理、after-pack 图标版本写入、自检脚本
test/             单测、引擎冒烟、DeepSeek mock、Electron e2e
test-results/     测试截图、日志（不参与打包）
deliverables/     已验证交付成品（v0.2 / v0.3 / v0.4 / v0.5，各版本一个免安装文件夹）
```

## 已知限制

- 真实 DeepSeek 回复受模型版本/账号影响；本地自动化用 mock 与本地兜底验证。大肥鱼主动申请认输/数子的随机时机（35% 概率）在自动化里通过测试钩子覆盖提示条与接受/拒绝路径，真实对局中出现的时机可能不同。
- 终局为 KataGo 形势判断/本地面积估算或认输/数子判定，不提供人工确认死活流程。归属小点是 KataGo `ownership` 的可视化估计（阈值 0.18，仅空点），不是正式地盘确认。
- 人类/长考速度是等待时间模拟，等待期间不接受落子与聊天；设置里改为「即时」可恢复原版节奏。笑声降频是播放层策略，没有逐条重录语音。
- 「重新对局」保留本局原棋盘、执色/让子、形态设置，难度使用当前值；猜先局会重新猜先；重新对局会丢弃当前未保存进度（与不保存退出类似，不弹确认）。
- 复盘候选点是 KataGo 分析前 5 个非 pass 候选，颜色透明度按行棋方胜率计算；空棋盘等对称局面的候选胜率相同，颜色会一致。导入 SGF 只取主线，不解析变化图/注释。复盘保存时“导入”来源会记为 `import`，“复盘”来源记为 `review`。
- 自绘标题栏的鼠标拖动、双击最大化、边缘缩放及全屏切换设置未做完整自动化 e2e；全屏时标题栏隐藏，需从设置/对局菜单切回窗口。13/19 路整局流程、AI 主动请求悔棋后的完整 UI 协商未全部重跑 e2e。
- 音效/语音只做格式、清单、引用完整性校验，未做真实人工听感验收。
- 安装包与程序未做数字签名（SmartScreen 可能拦截）；Windows 文件属性里的数字签名仍为空。v0.5 的轻量 NSIS 安装包已在临时目录验证 GUI 打开、静默安装/卸载；是否在所有杀毒软件/系统策略下都能打开仍取决于本机环境，若受阻请改用免安装版。
- `deliverables/` 常规视图只有 4 个版本文件夹与 v0.5 安装包；另有 3 个被 DeepSeek Harness 宿主进程句柄占用的旧占位目录（`DaFeiYuGO-0.2.0-win-x64-fixed`、`DaFeiYuGO-0.4.0-win-x64-portable`、`DaFeiYuGo-1.0.0-win-x64`）已设为隐藏+系统属性，待宿主进程重启后可删除；旧 zip/旧安装包/旧交付说明/原 v0.2 未修复版本归档在 `test-results/_old-deliverables-20261218/`（不参与交付）。
- Git 不跟踪 `node_modules/`、`dist*/`、`deliverables/`、`test-results/`、`assets/art_raw/`、`vendor/katago/{downloads,engine,model}/`、`vendor/themes-src/`；其余源码、核心资产、字体、音效、脚本、文档与 `vendor/katago/runtime` 已跟踪。v0.2.0、v0.3.0、v0.4.0、v0.5.0 均已打标签（v0.5.0 在 `v0.5-dev` 分支）。

## 授权与致谢

- KataGo v1.19.0 — lightvector/KataGo（见 `vendor/katago/runtime/LICENSE-KataGo.txt`）；公开网络来自 [katagotraining.org](https://katagotraining.org/)。
- Sabaki 棋盘/棋子主题：geovens（木与石、卡通）、Fohristiwhirl（素木，MIT）、upsided（转播棋盘、欢乐玻璃子，MIT）；署名与许可见 `assets/themes/LICENSE` 与 `ATTRIBUTION.md`。
- 字体：霞鹜文楷 LXGW WenKai v1.530（SIL OFL 1.1，Regular + Medium 重命名为 Bold）与马善政楷体 Ma Shan Zheng（SIL OFL 1.1）；许可原文在 `assets/fonts/OFL-*.txt`。
- 反应语音：**効果音ラボ** — <https://soundeffect-lab.info/sound/voice/line-girl1.html>，许可 <https://soundeffect-lab.info/agreement/>（按用户提供素材使用；不单独再分发原音频）。
- 围棋落子声：**Pocket Sound（効果音：ポケットサウンド）** — <https://pocket-se.info/archives/1664/>，规则 <https://pocket-se.info/rules/>，仅随本作品使用、不单独分发原音频。
- 其他界面/提子/胜负提示音由本项目脚本合成；角色与场景素材来自用户提供的《大肥鱼_设计与美术》；rcedit（MIT）随 `scripts/tools/` 用于离线写入 exe 图标与版本信息。
- Electron（MIT）、electron-builder（MIT）；DeepSeek 为可选外部服务，使用用户自己的账号与 Key。

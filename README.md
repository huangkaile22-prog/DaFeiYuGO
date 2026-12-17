# 大肥鱼GO v0.3

一款放在棋室里、和「大肥鱼娘」下棋的桌面围棋游戏：她嘴馋、好胜、偶尔会撒娇悔棋，也会在你下错时偷笑。  
**KataGo** 负责棋力、候选着法与形势/胜率判断；**DeepSeek**（使用你自己的 API Key，可选）负责把棋盘、完整棋谱、提子与局势说成她的话。没有 Key 也能完整下棋，台词由内置本地台词兜底。

> 本应用是非官方同人作品；DeepSeek、KataGo、Electron、効果音ラボ、Pocket Sound、Sabaki 主题作者与字体作者的权利归各自所有。  
> 当前版本：**v0.3.0** · 测试版本 · 作者QQ：**2985039856**

## 运行

Windows 10/11 x64。

- **免安装版（推荐，实跑验证）**：
  - 打开已解压的 `deliverables\DaFeiYuGO-0.3.0-win-x64\`，直接双击 **`大肥鱼GO.exe`**（约 131 KB 启动器；会清除 `ELECTRON_RUN_AS_NODE` 后启动同目录 `DafeiyuGo-core.exe`，全屏/窗口都使用自绘标题栏）。
  - 也可双击同目录 `启动大肥鱼GO.cmd`；**不要**直接运行 `DafeiyuGo-core.exe`。
  - 压缩包 `deliverables\DaFeiYuGO-0.3.0-win-x64-portable.zip`：先右键“全部解压缩”，再双击 `大肥鱼GO.exe`；不要在压缩包预览里运行或只拖出单个 exe。整个文件夹（两个 exe、`resources\`、`locales\`、DLL）必须放在一起。
- **安装包（实跑验证）**：`deliverables\DaFeiYuGO-0.3.0-setup.exe`。支持选择安装目录，创建桌面与开始菜单快捷方式。未签名，SmartScreen 可能提示“未知发布者”，选择“更多信息 → 仍要运行”。本机曾出现一次构建后立刻安装的 NSIS 瞬态闪退，重新运行同一安装包即成功；若你也遇到，重试一次或改用免安装版。
- 开发运行：项目根目录 `npm install` 后 `npm start`。
- 启动先显示约 2 秒黑色开屏；若看到“正在唤醒 KataGo…”稍等 1–2 秒即可（CPU 推理，不需要独立显卡）。

**如果双击没有反应**：确认运行的是完整解压目录里的 `大肥鱼GO.exe`（不是 `DafeiyuGo-core.exe`，不是压缩包预览），并保留整个目录；启动器找不到核心或启动失败会弹窗说明。仍失败请把“双击了哪个文件、是否已解压、具体现象（无反应/闪退/弹窗/被拦截）”告诉开发者。

## v0.3 更新（按用户 12 条）

1. **台词更自然**：不再凭空“被玩家夸了”、不再每句索要夸奖；`recentLines` 只用于避免重复；模型凭空声称被夸/索夸时会被后置校验改回本地台词；本地兜底同样去掉“快夸我”式句子。
2. **听得懂吃子威胁 / 太久没落子会提醒**：聊天优先回应你最新一句（如“我要提你的子了”）；轮到玩家 45 秒未操作会收到 `idle_nudge` 提醒或打趣（每轮可暂停/重置）。
3. **全屏背景 + 融入式大肥鱼**：棋室背景铺满对局整页；大肥鱼去掉边框、底色、阴影与裁剪，立绘放大并融入背景；对白改为带小尾巴的圆角气泡。
4. **形势判断显示占领范围**：点“形势判断”后，在空交叉点叠上小黑点/小白点，颜色深浅和大小表示归属把握（越深越确定）；关闭、落子、悔棋、新局自动清除。
5. **左上三横线对局菜单**：去掉旧对局顶栏和棋盘上的认输按钮。点左上三横线打开黑底开屏式全屏菜单：**设置、认输、修改难度（中途立即生效）、不保存退出、保存退出、继续对局**。
6. **新首页**：默认只显示“与大肥鱼对局 / 设置 / 退出”三个文本按钮和底部版本/QQ/规则；点“与大肥鱼对局”进入开局设置子页（左上“返回”回起始页）；旧右上角设置与旧顶栏已移除。
7. **首页点击大肥鱼**：气泡默认隐藏；点击大肥鱼会先缩小、松开回弹，随机换表情并弹出一句本地短句（12 条），3.6 秒后自动淡出；再点可再次触发。
8. **新音频**：接入你提供的 `goniang\音效`——少女反应声（惊讶/高兴/伤心/害怕共 8 条）映射为 8 类语音，真实围棋落子声用于黑白子；缺失的界面/提示音重新合成得更清脆短促，并新增选项点击 `uiOption`。
9. **首页文本不可拖动选中**：起始页、设置子页、自绘标题栏与对局菜单都禁用文本选择；输入框和聊天记录不受影响。
10. **自绘窗口标题栏**：不再显示 Windows 原生顶栏（窗口模式 `frame:false`）；顶部是应用自己的 38px 标题栏（logo、大肥鱼GO、最小化/最大化/关闭）；全屏时隐藏。
11. **不再说“海边棋室”、分清谁悔棋**：所有台词/提示词/知识块移除“海边”旧称并禁止模型提及；提示词明确玩家=人类、大肥鱼=AI 及各自执色；`ai_request` 只表示“大肥鱼请求玩家让她悔棋”，`player_request` 只表示“玩家请求大肥鱼让他悔棋”。
12. **右上角表情文字已移除**：立绘仍随情绪变化，但不再显示情绪标签。

## 其他保留特性（v0.2 已交付）

- 棋盘 9 / 13 / 19 路，中国规则，黑贴 7.5 目；禁自杀、位置超级劫、连续两次停一手终局、认输、悔棋协商；让子局贴 0.5 目。
- 5 档难度：摸鱼 / 陪练 / 棋友 / 认真 / 全力（对局中可在菜单里改）。
- 执色：执黑 / 执白 / 猜先（猜单双，猜对执黑）/ 让子（你让大肥鱼或她让你，2–5 子；受让方执黑摆子，白方先行）。
- 形态 Q 版 / 成熟版：首页设置子页切换，对局中不可改。
- 6 套棋盘棋子主题（经典木纹 + 5 套 Sabaki 社区主题）；8 张棋室背景；设置分供应商 / 图像 / 声音 / 关于。
- 设置里可填 DeepSeek API Key、自定义 API 地址与模型，点“获取模型列表”自动发现当前可用模型（默认 `deepseek-flash`）；默认地址 `https://api.deepseek.com`。
- 自动存档 / 继续上局；旧版“大肥鱼围棋”数据自动迁移（含 API Key 的 Chromium `Local State`）。
- 本地字体“霞鹜文楷”与“马善政楷体”；无外网字体/图片/脚本依赖。

## 操作说明

- **首页**：`与大肥鱼对局` → 开局设置（棋盘/难度/执色/形态/开始对局/继续上局）；`设置` → 供应商、主题/背景/窗口/分辨率、声音开关、关于与引擎；`退出` 关闭应用。
- **首页角色**：点大肥鱼有按下缩小 + 回弹 + 表情变化 + 随机气泡；按 Enter/Space 也可触发。
- **对局**：轮到你时点空交叉点落子；底部可“停一手”；认输、改难度、设置、退出都在左上三横线菜单里。菜单“保存退出”后可从头像页“与大肥鱼对局 → 继续上局”接着下；“不保存退出”会清掉本局存档。
- **形势判断**（目数领先 + 空点归属小点）；**局势判断**（双方胜率）。判断只读，不改变棋局。
- **聊天**：随时夸她、逗她、提醒她、求悔棋。她可能直接答应、拒绝，或让你先哄哄/给好处（`hold`）。快捷回复用于答应/拒绝她主动提出的悔棋；直接落子视为不理会她的请求。悔棋次数：**她每局最多主动请求 2 次**；你的请求没有次数限制，但由她决定是否答应。
- 悔棋规则：撤回请求方最近的一手（你请求且她已应手时通常退两手：你的上一手 + 她的应手；她请求时退她刚下的一手，她重下时会避开原着法）。被提子、停一手都可一起撤回；胜负已定后不能再悔棋。

## 接入 DeepSeek

1. 首页点“设置” → “模型供应商”。
2. 地址默认 `https://api.deepseek.com`，模型默认 `deepseek-flash`。
3. 点“获取 API Key”打开 DeepSeek 官方平台，创建你自己的 Key（账号需有余额）。
4. 粘贴 Key 并保存（可点“显示”核对）；界面只显示 `••••尾号` 掩码。
5. 想确认当前账号可用模型：粘贴 Key 后点“获取模型列表”，点列表里的模型填入“模型”再保存。2026-12 本机实测官方列表为 `deepseek-flash`、`deepseek-v4-pro`（旧的 `deepseek-chat` 已不在列表中）。
6. 自定义 OpenAI 兼容接口：供应商切换为“自定义”，填完整地址（通常以 `/v1` 结尾）与模型 id。

**Key 的保存与边界**：只存本机 `%APPDATA%\大肥鱼GO\secrets.json`，用 Electron `safeStorage`（Windows DPAPI/Chromium OSCrypt）加密；只在主进程发起 HTTPS 请求；错误脱敏；不进入页面、日志或存档。API 地址只允许 `https://`（`http://` 仅本机 `localhost/127.0.0.1/::1` 代理），拒绝 URL 内嵌账号密码。没有 Key、Key 失效或网络失败时自动退回本地台词与本地协商，棋盘不会卡住。旧版“大肥鱼围棋”数据首次启动会在 ready 前复制 `settings.json / secrets.json / savegame.json`；如导入旧 `secrets.json`，会连同旧目录的 Chromium `Local State` 一起复制，否则旧 Key 无法解密。旧目录保留不删。

> 想把 Key 换掉：在设置里粘贴新 Key 保存，或点“清除 Key”。若 Key 曾在聊天/截图中泄露，建议去 DeepSeek 平台轮换。

## 开发与测试

环境：Node.js 20+ / npm 10+ / Windows x64；Electron 32.3.3，electron-builder 25.1.8。

```powershell
cd C:\Users\29850\Desktop\goniang\DafeiyuGo
npm install
npm start                 # 启动开发版（脚本会清理 ELECTRON_RUN_AS_NODE）
npm test                  # v0.3: 88 项规则/后端/台词单测
npm run test:katago       # 真实 KataGo 冒烟
npm run test:deepseek     # 本地 mock HTTP：提示词、模型列表、状态机、v0.3 断言
npm run test:e2e          # 真实 Electron 窗口冒烟（v0.3: 63 项；临时 userData）
npm run pack              # 打包免安装目录到 dist/win-unpacked
npm run dist              # 打包 Windows NSIS 安装包
```

e2e 截图与日志在 `test-results/`（`DAFEIYU_SHOT_DIR` 可指定目录）。CI/本地自动测试默认不访问真实 DeepSeek；真实调用只会在用户填了自己的 Key 后发生。本机另外用旧 Key 的隔离副本做过 v0.3 真实调用复测（结果见 `docs/CHANGELOG.md`）。

**v0.3.0 成品验证**：开发版 e2e、打包版核心 e2e、安装后 e2e 均 **63/63 通过**；打包启动器在强制 `ELECTRON_RUN_AS_NODE=1` 下启动并完成 12 张截图；NSIS 安装/卸载干净（本机首次即时安装一次瞬态 `0xC0000005`，重试成功）；zip 实际解压校验哈希一致。单测 88 项、DeepSeek mock 25 次请求、KataGo 冒烟均通过。文件哈希与逐项说明见 `deliverables\DaFeiYuGO-0.3.0-交付说明.txt`。

架构、模块、IPC、渲染层状态机、打包与接手注意事项见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)；修改历史见 [`docs/CHANGELOG.md`](docs/CHANGELOG.md)；接口契约见 [`docs/CONTRACT.md`](docs/CONTRACT.md)。

## 目录

```
src/main/         main.js / preload.js / go-engine.js / katago.js / deepseek.js / dialogue.js / storage.js
src/renderer/     index.html / styles.css / app.js
assets/art/       已清洗的角色立绘、表情、场景、图标、底板、棋具
assets/icons/     app 图标、开屏 logo
assets/themes/    6 套棋盘棋子主题（+ LICENSE / ATTRIBUTION）
assets/backgrounds/ 8 张棋室背景 + index.json
assets/fonts/     霞鹜文楷、马善政楷体 + OFL 文本
assets/sounds/    10 个音效 + 反应语音 + manifest.json + ATTRIBUTION-v0.3.md + README
vendor/katago/runtime/ KataGo exe / DLL / b10c128 模型 / cfg（打包时 extraResources 到 resources/katago）
docs/             CONTRACT.md / ARCHITECTURE.md / CHANGELOG.md
scripts/          启动器、资产处理、音频处理、自检脚本
test/             单测、引擎冒烟、DeepSeek mock、Electron e2e
test-results/     测试截图、日志（不参与打包）
deliverables/     已验证交付成品（v0.1 / v0.2 / v0.3）
```

## 已知限制

- 真实 DeepSeek 回复受模型版本/账号影响；本地自动化用 mock 与本地兜底验证，真实调用通过用户 Key 单测。`idle_nudge` 两次真实复测均由本地多句兜底（截断/空内容，已调高 maxTokens），提醒与自然度不受影响。
- 终局为 KataGo 形势判断/本地面积估算或认输判定，不提供人工确认死活流程。
- 归属小点是 KataGo `ownership` 的可视化估计（阈值 0.18，仅空点），不是正式领地确认；颜色越深只代表模型越确定。
- 自绘标题栏的拖动/双击最大化与边缘缩放、全屏切换、真实鼠标交互未全部纳入自动 e2e；菜单按钮已绑定最小化/最大化/关闭/全屏设置。全屏时自绘标题栏隐藏，从对局菜单或首页设置切回。
- 13/19 路整局、AI 主动请求悔棋后的完整 UI 协商、无边框窗口真实重建/分辨率切换未做 e2e；9 路主流程、归属点、菜单、存档覆盖。
- 音效/语音只做格式、清单、引用完整性校验，未做真实人工听感；语音来自用户提供的 8 条动漫少女反应声，可能很“夸张”，可在设置关闭语音。
- 安装包未签名（SmartScreen 可能拦截）；安装后的 Electron 原始 exe 在资源管理器里可能仍显示 Electron 默认图标/版本信息（快捷方式用大肥鱼图标）。免安装版启动器毫秒级清环境变量后启动核心。
- Git 已跟踪 `src/`、`assets/` 核心素材、`vendor/katago/runtime`、`scripts/`、`test/`、`docs/` 与 `README.md`；不跟踪 `node_modules/`、`dist*/`、`deliverables/`、`test-results/`、`assets/art_raw/`、`vendor/katago/{downloads,engine,model}/`、`vendor/themes-src/`。v0.2.0 已打标签，v0.3 在 `v0.3-dev` 分支。

## 授权与致谢

- KataGo v1.19.0 — lightvector/KataGo（见 `vendor/katago/runtime/LICENSE-KataGo.txt`）；公开网络来自 [katagotraining.org](https://katagotraining.org/)。
- Sabaki 棋盘/棋子主题：geovens（木与石、卡通）、Fohristiwhirl（素木，MIT）、upsided（转播棋盘、欢乐玻璃子，MIT）；署名与许可见 `assets/themes/LICENSE` 与 `ATTRIBUTION.md`。
- 字体：霞鹜文楷 LXGW WenKai（SIL OFL 1.1）、马善政楷体 Ma Shan Zheng（SIL OFL 1.1）。
- 反应语音：**効果音ラボ** — <https://soundeffect-lab.info/sound/voice/line-girl1.html>，许可 <https://soundeffect-lab.info/agreement/>（按用户提供素材使用；不单独再分发原音频）。
- 围棋落子声：**Pocket Sound（効果音：ポケットサウンド）** — <https://pocket-se.info/archives/1664/>，规则 <https://pocket-se.info/rules/>，仅随本作品使用、不单独分发原音频。
- 其他界面/提子/胜负提示音由本项目脚本合成；角色与场景素材来自用户提供的《大肥鱼_设计与美术》。
- Electron（MIT）、electron-builder（MIT）；DeepSeek 为可选外部服务，使用用户自己的账号与 Key。

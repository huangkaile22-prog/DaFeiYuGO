# 大肥鱼GO v0.2

一款放在棋室里、和「大肥鱼娘」下棋的桌面围棋游戏：她嘴馋、好胜、偶尔会撒娇悔棋，也会在你下错时偷笑。  
**KataGo** 负责棋力、候选着法与形势/胜率判断；**DeepSeek**（使用你自己的 API Key，可选）负责把棋盘、完整棋谱、提子与局势说成她的话。没有 Key 也能完整下棋，台词由内置本地台词兜底。

> 本应用是非官方同人作品；DeepSeek、KataGo、Electron 归各自作者所有。  
> 当前版本：**v0.2.0** · 测试版本 · 作者QQ：**2985039856**

## 运行

Windows 10/11 x64。

- **免安装版（推荐，已验证）**：
  - **直接双击 `deliverables\DaFeiYuGO-0.2.0-win-x64-fixed\大肥鱼GO.exe`**。它是免安装版的小启动器（约 131 KB），会先清除被终端/工具注入的 `ELECTRON_RUN_AS_NODE` 环境变量，再启动同目录的 `DafeiyuGo-core.exe`（真正的 Electron 主程序）；因此即使从注入了该变量的工具里双击也能弹出窗口。`-fixed` 是独立验收后修复了“海边”残句、引擎失败兜底等问题的最新构建。
  - 也可以双击同目录的 `启动大肥鱼GO.cmd`，效果相同（脚本会自动跳过 `DafeiyuGo-core.exe`）。
  - 压缩包：`deliverables\DaFeiYuGO-0.2.0-win-x64-fixed-portable.zip`（**先完整解压**后使用；不要把单个 exe 拖出，也不要直接在压缩包预览里双击）。
  - 整个文件夹必须保持完整：`大肥鱼GO.exe`（启动器）、`DafeiyuGo-core.exe`（核心）、`resources\`（含 `app.asar\`、`katago\`）、`locales\` 和各个 DLL 放在同一目录。缺少 `DafeiyuGo-core.exe` 时启动器会弹窗提示，而不是静默无反应。
- **安装包（已验证）**：`deliverables\DaFeiYuGO-0.2.0-setup.exe`（v0.2 已成功构建为 NSIS 安装器，并在本机临时目录完成静默安装 → 启动 → 卸载全流程验证）。支持选择安装目录，创建桌面 / 开始菜单快捷方式；未签名，SmartScreen 可能提示“未知发布者”，选择“仍要运行”即可。交付说明与哈希见 `deliverables\DaFeiYuGO-0.2.0-交付说明.txt`。
- 说明：`deliverables\DaFeiYuGO-0.2.0-win-x64\`（旧 zip 同名）是首次交付的构建；独立审查时该目录中的程序正被一个运行中的窗口占用、无法覆盖，因此修复版放在带 `-fixed` 的独立目录 / zip 中。安装包 `DaFeiYuGO-0.2.0-setup.exe` 已更新为修复版。正在运行的旧窗口关闭后，可以改用 `-fixed` 目录，旧目录可自行删除。
- 开发运行：在项目根目录 `npm install` 后 `npm start`。
- 首次打开会停约 2 秒黑色开屏；若看到「正在唤醒 KataGo…」稍等 1–2 秒即可。CPU 推理，无需独立显卡。

**如果双击没有反应**：请确认你运行的是文件夹完整解压后的 `大肥鱼GO.exe`（131 KB 启动器），而不是 `DafeiyuGo-core.exe`，也不是在压缩包预览窗口里直接双击。启动器会在找不到核心程序或启动失败时弹窗说明原因；若窗口被 SmartScreen 拦截，点「更多信息 → 仍要运行」。仍打不开时请把“双击了哪个文件、是否已完整解压、具体现象（无反应/闪退/弹窗/被拦截）”告诉开发者。

## v0.2 新内容

- **DeepSeek 看懂整盘**：每次台词请求都带完整文本棋盘（带列字母/行号）、全量棋谱（每手含提子列表）、双方累计提子、开局参数与形势评估；内置围棋常识与基础定式知识，能识别「被你提了两颗子」「刚刚成定式」并据此说话。
- **开场白不再固定**：普通 / 猜先 / 让子 / 让子方不同开场；本地兜底多句轮换，DeepSeek 可用时由模型生成并避开最近说过的句子。
- **首页选形态，对局中锁定**：Q版 / 成熟版只能在开局前切换。
- **执色**：执黑 / 执白 / **猜先**（猜单双，猜对执黑）/ **让子**（你让大肥鱼或她让你，2–5 子；可让子方受让执黑，白方先行，贴 0.5 目）。
- **5 档难度**：摸鱼 / 陪练 / 棋友 / 认真 / 全力。
- **形势判断 / 局势判断**：对局中一键看预计目数领先与双方胜率。
- **6 套棋盘棋子主题**：经典木纹 + 5 套 Sabaki 社区主题（木与石、卡通、素木、转播棋盘、欢乐玻璃子），设置里切换。
- **8 张棋室背景**：金色海湾 / 晴晨白帆 / 听雨海湾 / 月下灯塔 / 棋院静午 / 江南听荷 / 雪岭壁炉 / 云端夜咖，设置里切换。
- **设置分区**：模型供应商（含「获取模型列表」按钮，自动列出并点选模型）、图像（主题、背景、窗口 / 全屏 / 无边框、4 档分辨率）、声音、关于与引擎。
- **全新视觉**：去掉「海边 / 海边棋室」字样；本地字体「霞鹜文楷」+ 标题「马善政楷体」；木、墨、朱砂的东方编辑风格；开屏黑底白字。
- **音效与语音**：落子木石「咔哒」声、提子、按钮、悔棋、提示、胜负音效 9 个；角色语音 16 条（8 类 × 2，系统离线合成）。
- **自动存档 / 继续上局**，旧版「大肥鱼围棋」的棋局、设置与加密 API Key 自动迁移（含 Chromium `Local State`）。

## 接入 DeepSeek

1. 点界面右上角「设置」→「模型供应商」。
2. 地址默认 `https://api.deepseek.com`，模型默认 `deepseek-flash`。
3. 点「获取 API Key」打开 DeepSeek 官方平台，创建你自己的 Key（账号需有可用余额）。
4. 把 Key 粘贴到「API Key」输入框并保存（输入框可点「显示」核对）。界面只显示 `••••尾号` 的掩码。
5. 想确认当前账号可用模型：粘贴 Key 后点「获取模型列表」，点列表里的模型即可填入「模型」；保存即可。
6. 也可以继续用自定义 OpenAI 兼容接口：供应商切到「自定义」，填完整地址（通常以 `/v1` 结尾）与模型 id。安全限制见下。

> 本机 2026-12 实测官方 `/models` 返回 `deepseek-flash`、`deepseek-v4-pro`；旧的 `deepseek-chat` 已不在列表里，因此默认模型改为 `deepseek-flash`。若官方以后改名，先点「获取模型列表」再选新的即可。

### Key 的保存与使用

- 只保存在本机用户目录的 `secrets.json`，用 Electron `safeStorage`（Windows DPAPI / Chromium OSCrypt）加密；`safeStorage` 不可用时明文保存并标识，之后可用时自动升级为加密。
- 只在**主进程**发起 HTTPS 请求；渲染页面、日志、错误信息、存档里都不含明文 Key；错误信息会脱敏（`***` / `sk-***`）。
- API 地址只允许 `https://`；`http://` 仅允许 `localhost` / `127.0.0.1` / `::1` 的本机代理，避免把 Key 明文发到远端。含用户名/密码的 URL 会被拒绝。
- 不随项目文件、安装包、存档分发；卸载应用后可在 `%APPDATA%\大肥鱼GO` 中自行删除 `secrets.json`。
- 没填 Key、Key 失效或网络失败时，自动退回本地台词与本地悔棋判定，棋盘不会卡住。

### 旧版本数据迁移

旧版「大肥鱼围棋」的数据在 `%APPDATA%\大肥鱼围棋`。v0.2 首次启动时会在 Electron 初始化安全存储之前自动复制：

- `settings.json`、`secrets.json`、`savegame.json`；
- 若导入了旧 `secrets.json`，还会一并复制旧目录的 Chromium `Local State`（旧 API Key 加密主密钥就在其中；只搬 `secrets.json` 会导致 Key 无法解密）。

新数据位于 `%APPDATA%\大肥鱼GO`。迁移只在目标文件不存在时进行，不覆盖新版本已有设置；旧目录保留不删。若你不希望迁移，启动前移走旧目录即可。旧 v0.1 存档（无让子/执色模式字段）可直接继续。

## 怎么玩

| 场景 | 大肥鱼的反应 |
|---|---|
| 你下出好手 | 惊讶、夸你，或收起笑容认真评价 |
| 你失误 / 漏看 | 偷笑、开心，或抓你的话柄（说「今天别笑我」可让她本局收敛） |
| 她下出好棋 | 高兴、得意 |
| 她自己下错 | 惊讶 → 撒娇，可能提出悔棋请求（每局最多主动请求 2 次；发出即计） |
| 她提出悔棋 | 用快捷回复或自由输入答应 / 拒绝；直接落子视为不理会，请求自动作废 |
| 你想悔棋 | 在聊天框跟她说，例如「大肥鱼，求求你了，让我悔一步好不好呀～」；她可能直接答应、拒绝，或让你先哄夸她（hold） |
| 认输 / 双停 | 终局结算，说一句与胜负一致的结束语；可以「再来一盘」 |

悔棋规则：请求方要重下自己最近的一手。她的请求被答应 → 撤回她刚下的一手，由她避开原着重下；你的请求被答应 → 通常撤回你的上一手和她之后的应手（共两手），轮到你重新落子；已经被提掉、停一手都可一起撤回；输赢已定后不能再悔棋。

聊天框随时可以说：夸她、逗她、问她刚才怎么想、求她让一手。她会记得本局最近聊过的内容。没有 Key 时用本地台词 + 本地协商；有 Key 时由 DeepSeek 生成（模型返回的抽象决策还会经主进程状态机二次校验，防止“说一套做一套”）。

## 棋力与 AI

- **KataGo v1.19.0**（EigenAVX2，纯 CPU 后端）随应用本地运行，不需要联网或另装。
- 模型：`b10c128`（KataGo 公开训练网络）。
- 5 档难度通过搜索访问量与候选手数调节：

| 档位 | 访问量 | 候选手数 | 风格 |
|---|---:|---:|---|
| 摸鱼 relaxed | 24 | 6 | 爱吃子、容易漏看，适合边聊边下 |
| 陪练 casual | 38 | 5 | 会留一点机会，偶有随手 |
| 棋友 friendly | 60 | 3 | 肯联络也敢战斗 |
| 认真 serious | 100 | 2 | 收起玩笑，计算更稳 |
| 全力 master | 160 | 1 | 取访问最高，锋芒毕露 |

- 每一手后应用会比较落子前后的 KataGo 形势判断（目差与胜率差）来判定这手好坏，再交给 DeepSeek / 本地台词生成反应；终局用 KataGo 形势判断估算胜负与差距，引擎不可用时退回本地面积计分。
- 低访问量会带来随机性与评估误差，她有时会“误判”自己或你的棋——这既是被你抓话柄的部分，也是角色的一部分；当前版本没有正式数子确认与死活题流程。
- 让子局：受让方执黑先摆 2–5 颗星位黑子，白方先行，贴 0.5 目；初始黑子不计入棋谱与提子统计，但可被提掉、参与计分与劫争。

## 开发与测试

环境：Node.js 20+ / npm 10+ / Windows x64；Electron 32.3.3，electron-builder 25.1.8。

```powershell
cd C:\Users\29850\Desktop\goniang\DafeiyuGo
npm install
npm start                 # 启动开发版窗口（脚本会处理 ELECTRON_RUN_AS_NODE）
npm test                  # 规则引擎与后端单测（v0.2: 83 pass）
npm run test:katago       # 真实 KataGo 子进程冒烟
npm run test:deepseek     # 本地 mock HTTP 验证 DeepSeek 客户端、提示词与状态机
npm run test:e2e          # 真实 Electron 窗口端到端冒烟（v0.2: 73 项）
npm run pack              # 打包免安装目录到 dist/win-unpacked
npm run dist              # 打包 Windows 安装包（见“已知限制”）
```

e2e 截图与日志在 `test-results/`（用环境变量 `DAFEIYU_SHOT_DIR` 可改输出目录）；开发版 e2e 的最新产物是 `test-results/v02-dev3-log.txt` 与 `v02-dev3/`，审查修复版便携目录冒烟为 `test-results/v02-fixed-log.txt`，修复版安装包冒烟为 `test-results/v02-fixed-installed-log.txt`。CI 或本地自动测试默认不访问真实 DeepSeek；真实调用只在用户填入自己的 Key 后才发生（本机开发时另外用旧 Key 的隔离副本做过 5 类真实调用验证，结果见 `docs/CHANGELOG.md`）。

架构、模块职责、IPC 列表、渲染层状态机与接手注意事项见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)；完整修改历史见 [`docs/CHANGELOG.md`](docs/CHANGELOG.md)；前后端接口契约见 [`docs/CONTRACT.md`](docs/CONTRACT.md)。

## 目录

```
src/main/        主进程：main.js、preload.js、go-engine.js、katago.js、deepseek.js、dialogue.js、storage.js
src/renderer/    界面：index.html、styles.css、app.js
assets/art/      已清洗的角色、表情、场景、图标、底板、棋具素材
assets/icons/    应用图标、开屏 logo
assets/themes/   6 套棋盘棋子主题（含 LICENSE / ATTRIBUTION）
assets/backgrounds/ 8 张背景 + index.json
assets/fonts/    霞鹜文楷、马善政楷体 + OFL 文本
assets/sounds/   9 个音效 + 16 条语音 + manifest.json
vendor/katago/runtime/  KataGo 可执行文件、DLL、模型与配置（打包时随 extraResources 分发）
docs/            CONTRACT.md、ARCHITECTURE.md、CHANGELOG.md
scripts/         启动器、素材处理、字体下载、音效/语音生成、资产自检
test/            单测、KataGo 冒烟、DeepSeek mock、Electron e2e
test-results/    测试截图、日志、验收产物（不参与打包）
deliverables/    已验证交付成品（见“运行”）
```

## 已知限制

- 本机自动测试不访问真实 DeepSeek；真实回复风格依赖用户 Key、余额与模型版本，不能说每次都会符合预期。真实调用在本机已用旧 Key 的隔离副本验证过（v0.2 的 5 类调用），但测试脚本不在打包产物内。
- 终局结果采用 KataGo 形势判断作为估算（双停）或认输判定，不提供人工确认死子流程，可能与正式数子有细微差别。
- 音效与语音仅做了文件格式/时长/清单校验，尚未做真实人工听感；语音是 Windows SAPI 合成，机械感较强，可按 `assets/sounds/README.md` 替换真录音。
- 只支持单机单人对 AI、单存档、Windows x64；没有联机、棋谱导入/导出、复盘打谱。
- 13/19 路与部分边界流程（13/19 路整局鼠标流程、AI 主动请求悔棋后的快捷回复完整 UI 路径、无边框/全屏窗口重建、旧 v0.1 真实存档继续）在自动 e2e 中未全覆盖，已做代码审查与规则层单测；需要时可仿照 `test/electron-smoke.js` 补测。
- 安装包未签名（SmartScreen 可能拦截首次运行）；安装器为 NSIS，卸载可从系统“设置 → 应用”或开始菜单进行。
- 安装包安装后的 `大肥鱼GO.exe` 仍是 electron-builder 产出的原始 Electron 程序（未包启动器），其资源管理器属性里的文件版本/公司信息与图标可能仍显示 Electron 默认值；桌面/开始菜单快捷方式显示的是大肥鱼图标。免安装版的 `大肥鱼GO.exe` 启动器已带大肥鱼图标，核心 `DafeiyuGo-core.exe` 仍是 Electron 默认图标/版本信息。
- 素材中的角色原始主体略有半透明，打包前已做透明通道标准化（见 `assets/art/README.md`）。

## 授权与致谢

- KataGo v1.19.0 — lightvector/KataGo，许可证见 `vendor/katago/runtime/LICENSE-KataGo.txt`；模型来自 [katagotraining.org](https://katagotraining.org/) 的公开网络。
- 棋盘/棋子主题来自 Sabaki 社区：geovens（木与石、卡通）、Fohristiwhirl（素木，MIT）、upsided（转播棋盘、欢乐玻璃子，MIT）；各主题 `LICENSE.txt` 与 `assets/themes/ATTRIBUTION.md` 保留署名与许可。Sabaki 主题目录指南：<https://github.com/SabakiHQ/Sabaki/blob/v0.60.2/docs/guides/theme-directory.md>。
- 字体：霞鹜文楷（LXGW WenKai，SIL OFL 1.1）、马善政楷体（Ma Shan Zheng，SIL OFL 1.1），许可证在 `assets/fonts/`。
- 角色与美术素材「大肥鱼」来自用户提供的《大肥鱼_设计与美术》素材包。
- Electron（MIT）、electron-builder（MIT）；DeepSeek 为可选外部对话服务，使用用户自己的账号与 API Key。

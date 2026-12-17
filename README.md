# 大肥鱼GO v0.4

一款和「大肥鱼娘」下棋的桌面围棋游戏：她嘴馋、好胜、偶尔撒娇悔棋，也会在你下错时偷笑。  
**KataGo** 负责棋力、候选着法与形势/胜率判断；**DeepSeek**（使用你自己的 API Key，可选）负责把棋盘、完整棋谱、提子与局势说成她的话。没有 Key 也能完整下棋，台词由内置本地台词兜底。

> 本应用是非官方同人作品；DeepSeek、KataGo、Electron、効果音ラボ、Pocket Sound、Sabaki 主题作者与字体作者的权利归各自所有。  
> 当前版本：**v0.4.0** · 测试版本 · 作者QQ：**2985039856**

## 运行

Windows 10/11 x64。

- **免安装版（推荐，实跑验证）**：
  - 打开已解压的 `deliverables\DaFeiYuGO-0.4.0-win-x64\`，直接双击 **`大肥鱼GO.exe`**（启动器会清除 `ELECTRON_RUN_AS_NODE` 后启动同目录 `DafeiyuGo-core.exe`）。
  - 也可双击同目录 `启动大肥鱼GO.cmd`；**不要**直接运行 `DafeiyuGo-core.exe`。
  - 压缩包 `deliverables\DaFeiYuGO-0.4.0-win-x64-portable.zip`：先右键“全部解压缩”，再双击 `大肥鱼GO.exe`；不要在压缩包预览里运行或只拖出单个 exe。整个文件夹（两个 exe、`resources\`、`locales\`、DLL）必须放在一起。
- **安装包（实跑验证）**：`deliverables\DaFeiYuGO-0.4.0-setup.exe`。支持选择安装目录，创建桌面与开始菜单快捷方式“大肥鱼GO”。未签名，SmartScreen 可能提示“未知发布者”，选择“更多信息 → 仍要运行”。本机在构建后立刻首次安装时，NSIS 偶发一次瞬态 `0xC0000005` 闪退，重新运行同一安装包即成功；若遇到重试一次或改用免安装版。
- 开发运行：项目根目录 `npm install` 后 `npm start`。
- 启动先显示约 2 秒开屏；若看到“正在唤醒 KataGo…”稍等 1–2 秒即可（CPU 推理，不需要独立显卡）。

**如果双击没有反应**：确认运行的是完整解压目录里的 `大肥鱼GO.exe`（不是 `DafeiyuGo-core.exe`，不是压缩包预览），并保留整个目录；启动器找不到核心或启动失败会弹窗说明。仍失败请把“双击了哪个文件、是否已解压、具体现象”告诉开发者。

## v0.4 更新（8 条）

1. **大肥鱼落子速度可改 + 笑声降频**：设置 → 对局 → 大肥鱼落子速度：
   - **即时**：立刻落子（原版手感）
   - **人类**：每手随机等待 3–10 秒（**默认**）
   - **长考**：每手随机等待 5–20 秒  
   等待时状态栏、气泡区和输入框都提示“大肥鱼正在想……”，到点后才调用 KataGo；退出/重开/认输会取消等待。对局中的常规应手反应不再逐手播放“笑的语音”，全局笑的语音也有 15 秒冷却，只留偶尔一次。
2. **判断面板不再挡棋盘**：形势判断 / 局势判断从悬浮在棋盘右上角改为棋盘上方的流式信息条；出现时棋盘自动让出位置，关闭后自动恢复，已实测判断条与棋盘不重叠。
3. **对局菜单新增「重新对局」**：按本局原设置（棋盘、执色/让子、形态）直接开新局；难度沿用当前值（含对局中修改后的值）。如果是**猜先**开局，会按原设置回到开局设置子页并重新弹出猜先，再开新局。
4. **换字体**：移除霞鹜文楷与马善政楷体，改用 **得意黑 Smiley Sans**（标题/大字）+ **Noto Sans SC**（正文/界面）；重新调整字号、字距与标题留白，减少古风/书法感和 AI 模板感。全部为本地 OFL 字体，仍可离线运行。
5. **顶栏融入背景**：自绘标题栏去掉独立底色、边线与投影，透明覆盖在页面/对局背景上，文字与窗口按钮带轻微描边阴影保证可读；页面从顶部铺满，内容仍排在顶栏下方。
6. **打包 exe 也换成大肥鱼图标**：通过 `scripts/after-pack.js` 在打包后离线写入 `assets/icons/icon.ico`，并同时写入文件版本信息（产品名“大肥鱼GO”、版本 0.4.0.0）；免安装版核心、安装后程序、启动器与安装包都显示大肥鱼图标，资源管理器里不再显示 Electron 默认原子图标/版本。
7. **去掉无用装饰小字**：移除顶部栏“手谈与闲话”、起始页“手谈 · 闲话 · 一局棋”“摆开一局棋…”眉题与副标题、标题水印“手谈”、设置侧栏“手谈与闲话”、对局菜单“大肥鱼GO · 对局暂停 / 先歇一口气？”与角色英文小字等；对局菜单标题改为直白的“对局暂停”。只保留版本、作者、规则、功能说明等必要文字。
8. **形态只在设置里改**：Q 版 / 成熟版 从开局设置子页移除，只在「设置 → 对局 → 大肥鱼形态」出现；保存后立即生效（开局页、起始页与对局过程中都不再显示形态选项或文字），对局中也可在设置里切换。

### v0.3 已包含的功能（保留）

- **台词自然**：不凭空“被玩家夸”、不每句索要夸奖；说“要提你的子了”会直面回应；45 秒不落子有 `idle_nudge` 提醒/打趣。
- **全屏棋室背景 + 融入式大肥鱼**：角色无边框/底色，圆角气泡，生命感表情；点击首页角色会缩小、回弹、换表情并弹随机短句。
- **对局三横线菜单**：设置、重新对局、认输、中途改难度、不保存退出、保存退出、继续对局；对局页无旧顶栏、无表情文字。（v0.4 保留这些并按第 3/7 条扩展。）
- **归属点**：形势判断时在空交叉点叠小黑点/小白点，越深越大越确定；关闭判断/落子/悔棋/新局自动清除。
- **首页**：文字按钮“与大肥鱼对局 / 设置 / 退出”，底部版本/QQ/规则；文字不可拖动选中。
- **自绘无边框窗口**：窗口与全屏都自绘标题栏；有最小化/最大化/关闭按钮。
- **新音频**：用户提供的 8 条少女反应语音与真实围棋落子声；重新合成的清脆界面/提子/胜负提示音；新增选项音 `uiOption`；旧 SAPI 合成女声已移除。
- **身份与悔棋语义**：所有台词/提示词不含“海边/海景”；明确玩家=人类、大肥鱼=AI 及双方执色；分清“大肥鱼请求玩家允许她悔棋”（`ai_request`）与“玩家请求大肥鱼允许玩家悔棋”（`player_request`）。
- 棋盘 9/13/19 路，中国规则，黑贴 7.5 目；禁自杀、位置超级劫、连续两次停一手终局、认输、悔棋协商；让子 2–5 子（受让方执黑摆子，白方先行，贴 0.5 目）；猜先；5 档难度；6 套棋盘棋子主题；8 张棋室背景；自动存档/继续上局；旧版“大肥鱼围棋”数据迁移。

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
npm test                  # 88 项规则/后端/台词/存储单测
npm run test:katago       # 真实 KataGo 冒烟
npm run test:deepseek     # 本地 mock HTTP：提示词、模型列表、状态机
npm run test:e2e          # 真实 Electron 窗口冒烟（v0.4: 90 项；临时 userData）
npm run pack              # 打包免安装目录到 dist/win-unpacked
npm run dist              # 打包 Windows NSIS 安装包
```

e2e 截图与日志在 `test-results/`（`DAFEIYU_SHOT_DIR` 可指定目录）。CI/本地自动测试默认不访问真实 DeepSeek；真实调用只会在用户填了自己的 Key 后发生（v0.3 曾用旧 Key 的隔离副本做过复测，结果见 `docs/CHANGELOG.md`）。e2e 默认使用「人类」落子速度：会真实等待 3–10 秒再让 AI 应手，并断言“人类速度下 AI 不会立即落子”。

**v0.4.0 成品验证**：开发版 e2e、打包版核心 e2e、安装后 e2e 均 **90/90 通过**；打包启动器在强制 `ELECTRON_RUN_AS_NODE=1` 下启动并完成 16 张截图；zip 实际解压校验哈希一致；NSIS 安装/卸载干净（本机首次即时安装一次瞬态 `0xC0000005`，重新运行成功）；安装后主程序图标已确认为大肥鱼图标、版本信息 0.4.0.0。具体哈希与逐项记录见 `deliverables\DaFeiYuGO-0.4.0-交付说明.txt`。

## 目录

```
src/main/         main.js / preload.js / go-engine.js / katago.js / deepseek.js / dialogue.js / storage.js
src/renderer/     index.html / styles.css / app.js
assets/art/       角色立绘、表情、场景、图标、底板、棋具
assets/icons/     app 图标（icon.ico/icon.png）、开屏 logo
assets/themes/    6 套棋盘棋子主题（+ LICENSE / ATTRIBUTION）
assets/backgrounds/ 8 张棋室背景 + index.json
assets/fonts/     得意黑 Smiley Sans、Noto Sans SC（可变）+ OFL 文本
assets/sounds/    10 个音效 + 反应语音 + manifest / ATTRIBUTION-v0.3.md
vendor/katago/runtime/ KataGo exe / DLL / b10c128 模型 / cfg
docs/             CONTRACT.md / ARCHITECTURE.md / CHANGELOG.md
scripts/          启动器、资产/音频处理、after-pack 图标版本写入、自检脚本
test/             单测、引擎冒烟、DeepSeek mock、Electron e2e
test-results/     测试截图、日志（不参与打包）
deliverables/     已验证交付成品（v0.2 / v0.3 / v0.4）
```

## 已知限制

- 真实 DeepSeek 回复受模型版本/账号影响；本地自动化用 mock 与本地兜底验证。`idle_nudge` 在真实模型返回异常/空内容时回退本地多句台词（两次复测均回退，不影响提醒）。
- 终局为 KataGo 形势判断/本地面积估算或认输判定，不提供人工确认死活流程。归属小点是 KataGo `ownership` 的可视化估计（阈值 0.18，仅空点），不是正式地盘确认。
- 人类/长考速度是等待时间模拟，等待期间不接受落子与聊天；设置里改为「即时」可恢复原版节奏。笑声降频是播放层策略，没有逐条重录语音。
- 「重新对局」保留本局原棋盘、执色/让子、形态设置，难度使用当前值；猜先局会重新猜先，而不是沿用上局执色。重新对局会丢弃当前未保存进度（与「不保存退出」类似，不弹确认）。
- 自绘标题栏的鼠标拖动、双击最大化、边缘缩放及全屏切换设置未做完整自动化 e2e；全屏时标题栏隐藏，需从设置/对局菜单切回窗口。13/19 路整局、AI 主动请求悔棋后的完整 UI 协商未全部重跑 e2e。
- 音效/语音只做格式、清单、引用完整性校验，未做真实人工听感验收。
- 安装包未签名（SmartScreen 可能拦截）；NSIS 安装包在刚构建完立刻安装时偶发一次瞬态 `0xC0000005`，重跑同一安装包正常（v0.3/v0.4 均出现一次）。安装后的应用 exe 已由 rcedit 写入大肥鱼图标与 0.4.0.0 版本信息，不再是 Electron 默认图标；但 Windows 文件属性里的数字签名仍为空。
- Git 不跟踪 `node_modules/`、`dist*/`、`deliverables/`、`test-results/`、`assets/art_raw/`、`vendor/katago/{downloads,engine,model}/`、`vendor/themes-src/`；其余源码、核心资产、字体、音效、脚本、文档与 `vendor/katago/runtime` 已跟踪。v0.2.0、v0.3.0、v0.4.0 均已打标签（v0.4 在 `v0.4-dev` 分支）。

## 授权与致谢

- KataGo v1.19.0 — lightvector/KataGo（见 `vendor/katago/runtime/LICENSE-KataGo.txt`）；公开网络来自 [katagotraining.org](https://katagotraining.org/)。
- Sabaki 棋盘/棋子主题：geovens（木与石、卡通）、Fohristiwhirl（素木，MIT）、upsided（转播棋盘、欢乐玻璃子，MIT）；署名与许可见 `assets/themes/LICENSE` 与 `ATTRIBUTION.md`。
- 字体：Smiley Sans 得意黑 v2.0.1（atelier-anchor，SIL OFL 1.1）；Noto Sans SC 可变字重（Adobe/Google，SIL OFL 1.1）。许可原文在 `assets/fonts/OFL-*.txt`。
- 反应语音：**効果音ラボ** — <https://soundeffect-lab.info/sound/voice/line-girl1.html>，许可 <https://soundeffect-lab.info/agreement/>（按用户提供素材使用；不单独再分发原音频）。
- 围棋落子声：**Pocket Sound（効果音：ポケットサウンド）** — <https://pocket-se.info/archives/1664/>，规则 <https://pocket-se.info/rules/>，仅随本作品使用、不单独分发原音频。
- 其他界面/提子/胜负提示音由本项目脚本合成；角色与场景素材来自用户提供的《大肥鱼_设计与美术》；rcedit（MIT）随 `scripts/tools/` 用于离线写入 exe 图标与版本信息。
- Electron（MIT）、electron-builder（MIT）；DeepSeek 为可选外部服务，使用用户自己的账号与 Key。

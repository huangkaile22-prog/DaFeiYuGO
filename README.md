# 大肥鱼GO v0.8.2（诊断试用版）

> 和「大肥鱼娘」下棋的 Windows 桌面围棋游戏。**KataGo** 负责棋力、候选点与形势判断；**DeepSeek**（可选）负责把棋盘、棋谱与提子说成她的话。没有 API Key 也能完整下棋、复盘、做题与保存棋谱。

[v0.8.2 诊断试用版（Pre-release）](https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.8.2) · [公开正式版 v0.8.0](https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.8.0) · [v0.8.2 诊断试用说明](docs/V0.8.2-DIAGNOSTICS.md) · [更新日志](docs/CHANGELOG.md) · [架构与接手](docs/ARCHITECTURE.md) · [接口契约](docs/CONTRACT.md)

> 非官方同人作品；DeepSeek、KataGo、Electron、Sabaki 主题作者、字体与音频作者的权利归各自所有。当前源码版本 **v0.8.2 诊断试用版**（Windows x64，2026-12-22）；以 **Pre-release** 发布，公开最新正式版仍为 v0.8.0（v0.8.2 不会通过应用内更新推送给全部 v0.8.0 用户）。

> 界面预览截图仍取自 v0.7.2 安装版；v0.8.0 已换用 KataGo 直接预估贴目后的目差与棋盘归属，并新增智能复盘、胜率/目差曲线、变化试摆、大肥鱼讲棋与复盘报告，详见[更新日志](docs/CHANGELOG.md)。

> **v0.8.0 打包修复（2026-12-19 21:15）**：免安装版恢复「`大肥鱼GO.exe` 启动器 + `DafeiyuGo-core.exe` 核心」布局，交付目录/安装包/zip 设为 Medium 完整性；setup 已实测安装成功，免安装版与安装后均能默认启动。详见 [打包修复记录](docs/PACKAGING-v0.8.0-FIX.md)。

> **v0.8.2 诊断试用版（2026-12-22）**：v0.8.0 在 19 路第 200 手后出现一次整窗「应用程序没有响应」且日志中断；目前根因未定，**v0.8.1 曾写成的“AMD 集显/默认软件合成”归因证据不足，已撤回**。v0.8.2 不再默认关闭硬件加速，改为补全现场日志：新增独立 Worker 看门狗（主线程被同步 IO 堵住时仍写 `logs/watchdog.log`，记录阶段与时长）、保存棋谱/存档起止与耗时、用户动作与引擎请求开始日志、5 秒增强心跳、GPU 适配器信息、主循环延迟、休眠/锁屏/焦点诊断；保留渲染层静默 30 秒自动重载续局、Windows 遮挡跟踪兼容项与聊天 DOM 封顶。**试用时若再卡死，请看 [诊断试用说明](docs/V0.8.2-DIAGNOSTICS.md) 导出日志。**

## 界面预览

<table>
<tr>
<td width="50%"><img src="docs/screenshots/01-home.jpg" alt="首页"><br><sub>首页 · 大肥鱼</sub></td>
<td width="50%"><img src="docs/screenshots/02-game.jpg" alt="对局"><br><sub>对局 · 落子与聊天</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/03-position-single.jpg" alt="形势判断-盘面领先"><br><sub>形势判断 · 盘面领先（单黑子：黑领先 0 目）</sub></td>
<td width="50%"><img src="docs/screenshots/04-position-squares.jpg" alt="形势判断-实心方块"><br><sub>形势判断 · 实心方块归属图</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/05-situation.jpg" alt="局势判断"><br><sub>局势判断 · 双方胜率</sub></td>
<td width="50%"><img src="docs/screenshots/06-review.jpg" alt="复盘"><br><sub>复盘 · 圆形候选、胜率与计算次数</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/07-puzzles-bookshelf.jpg" alt="死活题书架"><br><sub>死活题 · 书本封面书架</sub></td>
<td width="50%"><img src="docs/screenshots/08-puzzles-quiz.jpg" alt="死活题本册"><br><sub>死活题 · 本册书桌与多手解题</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/09-learn.jpg" alt="学棋"><br><sub>学棋 · 互动课程</sub></td>
<td width="50%"><img src="docs/screenshots/10-update.jpg" alt="更新弹窗"><br><sub>应用内更新 · 启动提醒与关于面板</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/11-records.jpg" alt="我的棋谱"><br><sub>我的棋谱 · 对局与复盘存档</sub></td>
<td width="50%"><img src="docs/screenshots/12-capture.jpg" alt="吃子赛"><br><sub>吃子赛</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/13-settings.jpg" alt="设置"><br><sub>设置 · 模型、对局、图像、声音与关于</sub></td>
<td width="50%"><img src="docs/screenshots/14-lessons.jpg" alt="课程列表"><br><sub>学棋 · 15 节课程</sub></td>
</tr>
</table>

<sub>界面预览取自 v0.7.2 安装版（1920×1080 实机画面，缩为 JPEG 便于浏览）；v0.8.0 新增功能见更新日志。</sub>

## 功能

- **对局**：9 / 13 / 19 路；中国规则、黑贴 7.5 目、让子 2–5 子、猜先；5 档难度；6 套棋盘棋子主题、8 张棋室背景；自动存档、保存退出、继续上局、重新对局。
- **会聊天的大肥鱼**：Q 版 / 成熟版双形态；按落子质量触发表情、语音与气泡，可文字聊天、请求悔棋、认输、申请数子；主动提出悔棋、认输或数子。没有 API Key 或网络失败时使用本地台词与本地协商，棋局不会卡住。
- **形势判断与复盘**　对局和复盘共用本地 KataGo。形势判断小窗显示预计领先方、目差、实际贴目、轮到方和搜索次数。黑白方块越清晰，该点归属倾向越强。局势判断显示胜率。复盘候选点为**圆形**、圆内显示胜率百分比，列表显示落点 / 胜率 / 计算次数并按胜率排序；支持滚轮切手、SGF 导入导出、保存到我的棋谱。
- **学棋与死活题**：15 节互动课程（21 个知识点，棋盘互动 + 随堂选择题，答对自动进下一步）；19 册 / 4 组 / **7,258 题**死活题；书本封面书架、本册书桌、搜索、进度与随机一题；完整变化树多手解题、多分支切换、TR 错解提示、无答案题仅预览不判题。
- **声音**：预载音频池；黑白各 6 声部落子声；Q 版 / 成熟版语音；按键音、错着提示与思考提示音；保留清晰的落子与流程提示。
- **更新与诊断**：启动后自动检查 GitHub 最新正式版，右下角弹窗提供「一键更新 / 不再显示 / 关闭」；设置 → 关于内可手动检查、下载、校验 SHA-256 并安装；日志自动轮转/脱敏，可在设置内导出最近日志。

## 下载与安装

公开最新**正式版** Release 是 **[v0.8.0](https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.8.0)**（2026-12-19）。

**[v0.8.2 诊断试用版](https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.8.2)**（2026-12-22）以 **Pre-release** 发布，用于给遇到「应用程序没有响应」的用户试用并收集详细日志；不会通过应用内更新推送给全部 v0.8.0 用户。**v0.8.1 未发布、已撤回，请勿使用。**

- 安装包：`DaFeiYuGO-0.8.2-setup.exe`（231,314,234 B，SHA-256 `10923E61D44F61A9728CFAC3F396897F5744ACE7875EDA27B281909FA89E7D79`）
- 免安装压缩包：`DaFeiYuGO-0.8.2-win-x64.zip`（231,355,258 B，SHA-256 `92717F1434813C5BB1E3D05BCE1D735AF58E7F6684A96D93287078226D0389E2`）
- 哈希清单：`DaFeiYuGO-0.8.2-SHA256.txt`；用户试用步骤见 Release 资产 `DaFeiYuGO-0.8.2-TRIAL-GUIDE.md`（中文名 `DaFeiYuGO-0.8.2-诊断试用说明.md` 留在本地 `deliverables\`，不入库）

免安装版：完整解压 `DaFeiYuGO-0.8.2-win-x64.zip`，双击 **`大肥鱼GO.exe`**。它是启动器（131 KB），会清除 `ELECTRON_RUN_AS_NODE` 后启动同目录的 `DafeiyuGo-core.exe`（Electron 核心，186 MB）；请保留整个文件夹，勿改名或单独移动核心。安装/升级前请保存棋局并关闭游戏。安装包未签名（SmartScreen 时点「更多信息 → 仍要运行」），已实测 `/S` 安装与安装后启动；用户数据仍在 `%APPDATA%\大肥鱼GO`，升级不会清除棋局、棋谱、设置或密钥。日志字段与卡死后操作见 [docs/V0.8.2-DIAGNOSTICS.md](docs/V0.8.2-DIAGNOSTICS.md)；打包/启动/安装方式沿用 [docs/PACKAGING-v0.8.0-FIX.md](docs/PACKAGING-v0.8.0-FIX.md)。**v0.8.2 是诊断试用版，不宣称已修复 v0.8.0 的卡死根因。**

## 智能复盘

从结算页进入「智能复盘」，或在复盘页选精度、点「全局分析」。快速、标准、深度分别使用 24、96、320 次访问预算。分析可暂停、继续或取消，完整结果按棋谱和精度自动缓存。复盘时切换黑胜率和目差曲线，悬停查看数值，点击曲线、评级列表或报告里的棋步跳转。点候选看编号变化，点「实战对比」从实战前一手比较两条分支。试摆支持停一手和分支切换，点「回实战」返回。

「让大肥鱼讲解」支持问最大失误、胜负转折，或者带坐标提问，如“D4 能活吗”。配置 API 后，会把问题、棋盘、手顺及分析数据发送给选定的服务。模型选择讲解方向与建议，棋步和数字由程序填入。无密钥或服务不可用时改用本地讲解。死活提示基于气数与归属估计。指标详见 docs/CONTRACT.md。

## 快速上手

1. 安装并启动，首页选择「开始对局」「与大肥鱼学棋」「复盘」「我的棋谱」或「设置」。
2. 对局中点上方「形势判断」看已计贴目的预计目差和棋盘归属，点「局势判断」看双方胜率；小窗可拖动，落子/AI 应手后自动刷新，× / 再次点击 / ESC 关闭。
3. 复盘页点棋盘落子或滚轮切手；候选点与候选列表实时更新，可导出 SGF 或保存到「我的棋谱」。
4. 「与大肥鱼学棋」可进入 15 节课程或死活题书架；死活题按变化树判题，无答案题只作题面预览。
5. 「设置 → 关于」可检查更新、查看版本与引擎状态、导出日志。

## 接入 DeepSeek（可选）

- 打开「设置 → 模型供应商」；默认 API 地址 `https://api.deepseek.com`，默认模型 `deepseek-flash`。
- 可点「获取模型列表」自动发现可用模型；也可以切换到「自定义」OpenAI 兼容接口，填写完整地址与模型 id。
- Key 只保存在本机 `%APPDATA%\大肥鱼GO\secrets.json`，用 Electron `safeStorage`（Windows DPAPI / Chromium OSCrypt）加密，加密不可用时新 Key 仅在本次运行有效；只存掩码显示，不进入页面/日志/存档，只由主进程发起 HTTPS 请求（`http://` 仅限本机代理）。
- 没有 Key、Key 失效或网络失败时自动使用本地台词与本地协商；棋局、复盘与死活题不依赖 Key。

## 开发与测试

环境：Node.js 20+ / npm 10+ / Windows x64；Electron 32.3.3、electron-builder 25.1.8。

```powershell
npm install
npm start                 # 开发运行
npm test                  # 单元测试：见交付测试报告
npm run test:e2e          # 真实 Electron 窗口 e2e：可设置 DAFEIYU_REAL_SGF 加测实战谱（临时 userData）
npm run test:katago       # 真实 KataGo 冒烟
npm run test:deepseek     # 本地 mock HTTP：提示词/模型列表/状态机
npm run pack              # 打包免安装目录
```

- v0.7.2 发布时验证：单测 **186/186**；资产自检 **184** 项；e2e **325/325、59 图**，在源码开发版、便携包核心、安装后程序与启动器四个环境通过。
- v0.8.0 验证：单测 **194/194**；真实 KataGo 与 DeepSeek mock 通过；源码版、最终打包核心各 **344/344** e2e、各 67 图（详见交付报告）。本次打包修复实机验证：免安装目录（含 `ELECTRON_RUN_AS_NODE=1`）、zip 解压、`/S` 安装（6 秒、exit 0、92 文件 / 444,231,146 B）与安装后启动 / 桌面快捷方式均通过；未重跑内容 e2e。
- v0.8.2 诊断试用版验证：单测 **207/207**（新增 4 项看门狗测试；graphics 9 项改为默认保留硬件加速）；源码开发版 e2e **338/338**（补第 339 条导出日志断言前）、最终打包核心 **339/339**、各 63 张截图；真实 Electron 主线程同步阻塞 1200ms 实测看门狗记录 `main.stall.begin` → `main.stall.end.durationMs=1214`；安装版/便携目录/zip 解压版启动与正常关闭、二次启动 `watchdog/previous.cleanStop=true`、`/S` 安装（92 文件 / 444,267,437 B，`DisplayVersion=0.8.2`）均通过。详见 Release 资产 `DaFeiYuGO-0.8.2-VERIFICATION.md`（本地中文名 `DaFeiYuGO-0.8.2-修复与验证记录.md`）与 [docs/V0.8.2-DIAGNOSTICS.md](docs/V0.8.2-DIAGNOSTICS.md)。
- v0.8.1 为本地试验、未发布并已撤回（“AMD 集显根因/默认软件合成”证据不足）；历史记录见 [docs/V0.8.1-HOTFIX.md](docs/V0.8.1-HOTFIX.md)，请勿把 v0.8.1 交付物发给用户。
- 安装包与免安装版由 `scripts/assemble-portable.ps1`、`scripts/build-installer.nsi`（NSIS 3.0.4.1，zlib）与 `scripts/build-launcher.ps1` 生成；v0.8.0 交付已按 [docs/PACKAGING-v0.8.0-FIX.md](docs/PACKAGING-v0.8.0-FIX.md) 恢复启动器布局并设为 Medium 完整性。打包产物、测试日志与截图不入库。
- e2e 可用 `DAFEIYU_TEST_DIR`、`DAFEIYU_SHOT_DIR`、`DAFEIYU_TEST_EXPORT_DIR`、`DAFEIYU_TEST_LOGS_DIR` 指定临时数据/截图/SGF 导出/日志导出目录（`--smoke-test` 下生效）。

## 目录

```
src/main/         Electron 主进程、preload、Go 规则、KataGo、DeepSeek、对话/存储/SGF/课程/日志/更新
src/renderer/     首页、对局、复盘、学棋、死活题、音频引擎与样式
assets/           角色立绘与表情、主题、背景、字体、音效/语音、死活题题库（7,258 题）
vendor/katago/    KataGo 运行时与 b10c128 模型
scripts/          打包、启动器、NSIS、音效/资产处理、图标与自检
docs/             CHANGELOG / ARCHITECTURE / CONTRACT / screenshots（本 README 展示图）
test/             单元测试、KataGo 冒烟、DeepSeek mock、Electron e2e
```

## 已知限制

- **形势判断的含义**　预计目差来自 KataGo 的 `scoreLead`，已计入当前对局贴目。开局和未定型区域的估计会随搜索与落子变化。归属图仅供参考，方块数量不能用来计算领先目数。终局仍沿用原有结算流程。
- **DeepSeek 可选且非确定性**：回复受模型版本/账号/网络影响；本地台词为兜底，不代表真实模型输出。应用内自动下载/安装受网络限速影响，失败时请从 Release 手动下载安装包。
- **死活题**：题库为本地快照（7,258 题，来自 GoGameGuru / 经典合集等）；`reference-*` 判对表示走完参考变化，不保证唯一正解；`none` 题仅预览不判题；经典合集在公开分发/商业化前请复核授权。进度保存在当前设备 localStorage。
- **复盘**：SGF 仅取主线，不解析变化图/注释；全局分析按中国规则，最多验证 8 条候选、每条 24 手；候选颜色按行棋方胜率映射。
- **安装包未签名**：SmartScreen 可能拦截；自动更新下载也会触发同样提示。请核对 Release 页 SHA-256，并只从本项目 Release 获取 `update.json` 与安装包。
- **诊断试用版日志（v0.8.2）**：日志默认开启且比正式版详细，可能记录操作动作名、棋盘坐标、手数、耗时与错误信息，不记录聊天正文；导出前请自行检查。**Windows 默认保留硬件加速**，仅关闭 Chromium 原生窗口遮挡跟踪（`CalculateNativeWinOcclusion`）；只有显式 `--disable-gpu` 或 `DAFEIYU_DISABLE_GPU=1` 才切到软件合成，用于对照排查。看门狗只能记录/恢复“渲染层卡住而主进程仍健康”，对主线程卡死无效（由 Worker 看门狗负责记录）。详见 [诊断试用说明](docs/V0.8.2-DIAGNOSTICS.md)。
- 音效/语音已完成格式、清单与引用完整性校验，未做真实人工听感验收；日志可能包含棋盘尺寸、手数、路径与错误堆栈，导出前请自行检查是否含不希望分享的信息。

## 授权与致谢

- **KataGo v1.19.0** — lightvector/KataGo（`vendor/katago/runtime/LICENSE-KataGo.txt`）；公开网络来自 [katagotraining.org](https://katagotraining.org/)。旧版 v0.7.2 曾使用 **LizzieYzy Next**（`next-2026-06-13.3`）经典形势判断规则作为独立重写参考，未复制代码或素材。
- **Sabaki 棋盘/棋子主题**：geovens（木与石、卡通）、Fohristiwhirl（素木，MIT）、upsided（转播棋盘、欢乐玻璃子，MIT）；详见 `assets/themes/ATTRIBUTION.md` 与各主题 `LICENSE.txt`。
- **字体**：霞鹜文楷 LXGW WenKai v1.530（SIL OFL 1.1；Regular + Medium 存为 Bold）、马善政楷体 Ma Shan Zheng（SIL OFL 1.1）；许可见 `assets/fonts/OFL-*.txt`。
- **声音**：反应语音来自 **効果音ラボ**（<https://soundeffect-lab.info/sound/voice/line-girl1.html>）；落子声来自 **Pocket Sound**（<https://pocket-se.info/archives/1664/>）；按键音/提示音/部分语音为项目内使用素材（见 `assets/sounds/ATTRIBUTION-v0.7.2.md`、`README.md` 与 `manifest.json`），不单独再分发原音频。
- **角色与场景**：《大肥鱼_设计与美术》项目素材；**Electron**（MIT）、**electron-builder**（MIT）、**rcedit**（MIT）；**DeepSeek** 为可选外部服务，使用个人账号与 Key。

更多细节：[CHANGELOG](docs/CHANGELOG.md) · [ARCHITECTURE](docs/ARCHITECTURE.md) · [CONTRACT](docs/CONTRACT.md) · [Releases](https://github.com/huangkaile22-prog/DaFeiYuGO/releases)

# 大肥鱼GO v0.7.2

> 和「大肥鱼娘」下棋的 Windows 桌面围棋游戏。**KataGo** 负责棋力、候选点与形势判断；**DeepSeek**（可选）负责把棋盘、棋谱与提子说成她的话。没有 API Key 也能完整下棋、复盘、做题与保存棋谱。

[下载 v0.7.2](https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.7.2) · [更新日志](docs/CHANGELOG.md) · [架构与接手](docs/ARCHITECTURE.md) · [接口契约](docs/CONTRACT.md)

> 非官方同人作品；DeepSeek、KataGo、Electron、Sabaki 主题作者、字体与音频作者的权利归各自所有。当前版本 **v0.7.2**（Windows x64 测试版本）。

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

<sub>截图取自最终 v0.7.2 安装版（1920×1080 实机画面，缩为 JPEG 便于浏览）。</sub>

## 功能

- **对局**：9 / 13 / 19 路；中国规则、黑贴 7.5 目、让子 2–5 子、猜先；5 档难度；6 套棋盘棋子主题、8 张棋室背景；自动存档、保存退出、继续上局、重新对局。
- **会聊天的大肥鱼**：Q 版 / 成熟版双形态；按落子质量触发表情、语音与气泡，可文字聊天、请求悔棋、认输、申请数子；主动提出悔棋、认输或数子。没有 API Key 或网络失败时使用本地台词与本地协商，棋局不会卡住。
- **形势判断与复盘**：形势判断采用 LizzieYzy Next 经典规则（阈值 0.4、四邻过滤、死子归对方、盘面领先不含贴目），棋盘显示不透明**实心方块**归属图，旧式宣纸色可拖动小窗显示 `黑/白 盘面领先` 与 `领地 / 死子 / 差值`；局势判断显示胜率。复盘候选点为**圆形**、圆内显示胜率百分比，列表显示落点 / 胜率 / 计算次数并按胜率排序；支持滚轮切手、SGF 导入导出、保存到我的棋谱。
- **学棋与死活题**：15 节互动课程（21 个知识点，棋盘互动 + 随堂选择题，答对自动进下一步）；19 册 / 4 组 / **7,258 题**死活题；书本封面书架、本册书桌、搜索、进度与随机一题；完整变化树多手解题、多分支切换、TR 错解提示、无答案题仅预览不判题。
- **声音**：预载音频池；黑白各 6 声部落子声；Q 版 / 成熟版语音；按键音、错着提示与思考提示音；保留清晰的落子与流程提示。
- **更新与诊断**：启动后自动检查 GitHub 最新正式版，右下角弹窗提供「一键更新 / 不再显示 / 关闭」；设置 → 关于内可手动检查、下载、校验 SHA-256 并安装；日志自动轮转/脱敏，可在设置内导出最近日志。

## 下载与安装

最新版见 **[GitHub Release v0.7.2](https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.7.2)**：

| 文件 | 大小 | 说明 |
|---|---:|---|
| `DaFeiYuGO-0.7.2-setup.exe` | 184,367,445 B | Windows x64 安装包（推荐）；覆盖安装保留棋谱、设置与 Key |
| `DaFeiYuGO-0.7.2-win-x64.zip` | 231,338,062 B | 免安装完整目录 |
| `update.json` | 416 B | 应用内更新清单；请与安装包保持同一 Release，不要改名或修改 |

- 系统：Windows 10 / 11 x64；安装后约 444 MB。Release 页附每个文件的 SHA-256，下载后可核对。
- 安装包**未做数字签名**，Windows SmartScreen 可能拦截：点「更多信息 → 仍要运行」。请只从本仓库的 Releases 下载。
- 已有 v0.7.0 / v0.7.1 可在「设置 → 关于」检查更新，或等待启动后的右下角提醒；`update.json` 内嵌安装包 SHA-256，下载后会校验。
- 本机数据位于 `%APPDATA%\大肥鱼GO`（存档、棋谱、设置、加密的 Key、日志）；安装/覆盖升级不会清空。

## 快速上手

1. 安装并启动，首页选择「开始对局」「与大肥鱼学棋」「复盘」「我的棋谱」或「设置」。
2. 对局中点上方「形势判断」看盘面领地估算，点「局势判断」看双方胜率；小窗可拖动，落子/AI 应手后自动刷新，× / 再次点击 / ESC 关闭。
3. 复盘页点棋盘落子或滚轮切手；候选点与候选列表实时更新，可导出 SGF 或保存到「我的棋谱」。
4. 「与大肥鱼学棋」可进入 15 节课程或死活题书架；死活题按变化树判题，无答案题只作题面预览。
5. 「设置 → 关于」可检查更新、查看版本与引擎状态、导出日志。

## 接入 DeepSeek（可选）

- 打开「设置 → 模型供应商」；默认 API 地址 `https://api.deepseek.com`，默认模型 `deepseek-flash`。
- 可点「获取模型列表」自动发现可用模型；也可以切换到「自定义」OpenAI 兼容接口，填写完整地址与模型 id。
- Key 只保存在本机 `%APPDATA%\大肥鱼GO\secrets.json`，用 Electron `safeStorage`（Windows DPAPI / Chromium OSCrypt）加密；只存掩码显示，不进入页面/日志/存档，只由主进程发起 HTTPS 请求（`http://` 仅限本机代理）。
- 没有 Key、Key 失效或网络失败时自动使用本地台词与本地协商；棋局、复盘与死活题不依赖 Key。

## 开发与测试

环境：Node.js 20+ / npm 10+ / Windows x64；Electron 32.3.3、electron-builder 25.1.8。

```powershell
npm install
npm start                 # 开发运行
npm test                  # 单元测试：186 / 186
npm run test:e2e          # 真实 Electron 窗口 e2e：325 项、59 张截图（临时 userData）
npm run test:katago       # 真实 KataGo 冒烟
npm run test:deepseek     # 本地 mock HTTP：提示词/模型列表/状态机
npm run pack              # 打包免安装目录
```

- 最新验证：单测 **186/186**；资产自检 **184** 项；e2e **325/325、59 图**，在源码开发版、便携包核心、安装后程序与启动器四个环境通过。
- 安装包由 `scripts/build-installer.nsi`（NSIS 3.0.4.1，LZMA）与 `scripts/build-launcher.ps1` 生成；打包产物、测试日志与截图不入库。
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

- **AI 估算不是正式数子**：形势判断按 LizzieYzy Next 经典规则独立重写（阈值 0.4、四邻、死子归对方、不含贴目），棋盘实心方块为归属估算；归属来自本机主 KataGo ownership（260 visits），未接独立 raw-net/Zen7 形势引擎，数值可能与原生 raw-net 略有差异；终局不提供人工确认死活流程。
- **DeepSeek 可选且非确定性**：回复受模型版本/账号/网络影响；本地台词为兜底，不代表真实模型输出。应用内真实 184 MB 自动下载/安装受网络限速影响，失败时请从 Release 手动下载安装包。
- **死活题**：题库为本地快照（7,258 题，来自 GoGameGuru / 经典合集等）；`reference-*` 判对表示走完参考变化，不保证唯一正解；`none` 题仅预览不判题；经典合集在公开分发/商业化前请复核授权。进度保存在当前设备 localStorage。
- **复盘**：SGF 仅取主线，不解析变化图/注释；候选为 KataGo 前 5 个非 pass 候选；候选颜色按行棋方胜率映射。
- **安装包未签名**：SmartScreen 可能拦截；自动更新下载也会触发同样提示。请核对 Release 页 SHA-256，并只从本项目 Release 获取 `update.json` 与安装包。
- 音效/语音已完成格式、清单与引用完整性校验，未做真实人工听感验收；日志可能包含棋盘尺寸、手数、路径与错误堆栈，导出前请自行检查是否含不希望分享的信息。

## 授权与致谢

- **KataGo v1.19.0** — lightvector/KataGo（`vendor/katago/runtime/LICENSE-KataGo.txt`）；公开网络来自 [katagotraining.org](https://katagotraining.org/)。**LizzieYzy Next**（`next-2026-06-13.3`）经典形势判断规则作为独立重写参考，未复制代码或素材。
- **Sabaki 棋盘/棋子主题**：geovens（木与石、卡通）、Fohristiwhirl（素木，MIT）、upsided（转播棋盘、欢乐玻璃子，MIT）；详见 `assets/themes/ATTRIBUTION.md` 与各主题 `LICENSE.txt`。
- **字体**：霞鹜文楷 LXGW WenKai v1.530（SIL OFL 1.1；Regular + Medium 存为 Bold）、马善政楷体 Ma Shan Zheng（SIL OFL 1.1）；许可见 `assets/fonts/OFL-*.txt`。
- **声音**：反应语音来自 **効果音ラボ**（<https://soundeffect-lab.info/sound/voice/line-girl1.html>）；落子声来自 **Pocket Sound**（<https://pocket-se.info/archives/1664/>）；按键音/提示音/部分语音为项目内使用素材（见 `assets/sounds/ATTRIBUTION-v0.7.2.md`、`README.md` 与 `manifest.json`），不单独再分发原音频。
- **角色与场景**：《大肥鱼_设计与美术》项目素材；**Electron**（MIT）、**electron-builder**（MIT）、**rcedit**（MIT）；**DeepSeek** 为可选外部服务，使用个人账号与 Key。

更多细节：[CHANGELOG](docs/CHANGELOG.md) · [ARCHITECTURE](docs/ARCHITECTURE.md) · [CONTRACT](docs/CONTRACT.md) · [Releases](https://github.com/huangkaile22-prog/DaFeiYuGO/releases)

# 大肥鱼GO · 字体（assets/fonts）

> 全部为 OFL 1.1 开源中文字体，本地落盘、离线使用；下载脚本 `scripts/download-fonts.py` 可重跑。
> `@font-face` 约定：`LXGWWenKai-Regular.ttf`（正文 Regular）、`LXGWWenKai-Bold.ttf`（正文粗体/强调）、`MaShanZheng-Regular.ttf`（标题/大字）。

| 文件 | 字体 | 版本 / 字重 | 大小 | 来源 | 许可文本 |
|---|---|---|---:|---|---|
| `LXGWWenKai-Regular.ttf` | LXGW WenKai（霞鹜文楷） | v1.530 / Regular | 25,928,940 bytes | https://github.com/lxgw/LxgwWenKai （release v1.530；仓库 `fonts/TTF/LXGWWenKai-Regular.ttf`） | `OFL-LXGWWenKai.txt` |
| `LXGWWenKai-Bold.ttf` | LXGW WenKai（霞鹜文楷） | v1.530 / **Medium**（重命名） | 25,800,076 bytes | https://github.com/lxgw/LxgwWenKai （release v1.530；仓库 `fonts/TTF/LXGWWenKai-Medium.ttf`） | `OFL-LXGWWenKai.txt` |
| `MaShanZheng-Regular.ttf` | Ma Shan Zheng（马善政楷体） | Regular | 5,857,936 bytes | https://github.com/google/fonts/tree/main/ofl/mashanzheng | `OFL-MaShanZheng.txt` |
| `OFL-LXGWWenKai.txt` | LXGW WenKai OFL 1.1 许可原文 | — | 5,171 bytes | 仓库 `OFL.txt` | — |
| `OFL-MaShanZheng.txt` | Ma Shan Zheng OFL 1.1 许可原文 | — | 4,397 bytes | google/fonts `ofl/mashanzheng/OFL.txt` | — |

## 说明

- **关于 `LXGWWenKai-Bold.ttf`**：上游 lxgw/LxgwWenKai 最新 release（v1.530）只提供 Light / Regular / Medium 三个字重，没有 Bold 字重文件。按契约 §14「若拿不到可用 Medium/Bold 任一同族粗体重命名」，这里下载 `LXGWWenKai-Medium.ttf` 并重命名为 `LXGWWenKai-Bold.ttf`。字体内部 family/style 仍为 `LXGW WenKai` / `Medium`（用 Pillow 读取验证）；前端 `@font-face { font-family: "LXGWWenKai"; src: url("...LXGWWenKai-Bold.ttf"); font-weight: 700; }` 即可把它当粗体使用。
- 三个 TTF 文件头均为 `00 01 00 00`（TrueType），可被 Pillow/FreeType 正常加载并渲染中文（已渲染「大肥鱼GO 棋」样例验证有字形）。
- 字体文件体积较大（霞鹜文楷完整版约 25MB/个），这是完整中文字符集的正常大小；如需减小安装包，可在打包前用字体子集化工具裁剪，但需保留界面常用字。
- 下载校验（`scripts/download-fonts.py`）：TTF 头 `00 01 00 00`/`OTTO`、文件大小下限（LXGW ≥15MB、马善政 ≥1MB）、许可文本含 `SIL OPEN FONT LICENSE`；所有文件下载后校验通过。GitHub raw 单连接限速时脚本自动改用 10 并发 Range 分块下载（每块独立重试、校验总大小后落盘）。

## 重跑

```powershell
python scripts/download-fonts.py            # 已存在且校验通过则跳过
python scripts/download-fonts.py --force    # 强制重新下载
```

只依赖 Python 标准库；只写入 `assets/fonts/`。

## 许可摘要

- **LXGW WenKai（霞鹜文楷）**：SIL Open Font License 1.1，Copyright 2021-2025 LXGW；许可原文见 `OFL-LXGWWenKai.txt`（https://github.com/lxgw/LxgwWenKai/blob/main/OFL.txt）。
- **Ma Shan Zheng（马善政楷体）**：SIL Open Font License 1.1，Copyright 2018 The Ma Shan Zheng Project Authors；许可原文见 `OFL-MaShanZheng.txt`（https://github.com/google/fonts/blob/main/ofl/mashanzheng/OFL.txt）。
- OFL 允许自由使用、修改、再分发（包括随应用打包），要求保留版权与许可声明，且不得单独出售字体文件。

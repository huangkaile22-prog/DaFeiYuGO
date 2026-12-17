# 大肥鱼GO · 字体（assets/fonts）

> v0.4 换字：去掉原先的毛笔书法/古风感，改用 **得意黑 Smiley Sans**（标题/大字）搭配 **Noto Sans SC**（正文/界面）。
> 全部为 SIL OFL 1.1 开源字体，本地落盘、离线使用；重跑脚本为 `scripts/download-fonts.py`。
> `@font-face` 约定：`NotoSansSC-VF.ttf`（正文，可变字重 100–900）、`SmileySans-Oblique.ttf`（标题/大字，字体自带斜切）。

| 文件 | 字体 | 版本 / 字重 | 大小 | 来源 | 许可文本 |
|---|---|---|---:|---|---|
| `SmileySans-Oblique.ttf` | Smiley Sans（得意黑，Oblique） | v2.0.1 | 2,629,764 bytes | https://github.com/atelier-anchor/smiley-sans （release v2.0.1 zip 内的 `SmileySans-Oblique.ttf`） | `OFL-SmileySans.txt` |
| `NotoSansSC-VF.ttf` | Noto Sans SC（可变字重） | 100–900（Thin–Black） | 17,772,300 bytes | https://github.com/google/fonts/tree/main/ofl/notosanssc （`NotoSansSC[wght].ttf`） | `OFL-NotoSansSC.txt` |
| `OFL-SmileySans.txt` | Smiley Sans OFL 1.1 许可原文 | — | 4,422 bytes | 仓库根目录 `LICENSE` | — |
| `OFL-NotoSansSC.txt` | Noto Sans SC OFL 1.1 许可原文 | — | 4,388 bytes | google/fonts `ofl/notosanssc/OFL.txt` | — |

## 说明

- `SmileySans-Oblique.ttf` 是得意黑唯一的斜体字重（文件本身倾斜，不是 CSS 伪斜体），标题、按钮大字里直接用 `font-family: "Smiley Sans"`。它覆盖 GB2312 常用字，界面与聊天内容均可正常显示。
- `NotoSansSC-VF.ttf` 是可变字体，单个文件覆盖 100–900 字重；`@font-face` 中声明 `font-weight: 100 900`，界面里的 500/600 粗体与 400 正文都能直接取用。
- 两个 TTF 文件头均为 `00 01 00 00`，已用 Pillow/FreeType 验证可加载并渲染中文；`scripts/check-assets.py` 会自动检查字体头、大小、内部族名与中文墨迹。
- v0.2 的霞鹜文楷（LXGW WenKai）与马善政楷体（Ma Shan Zheng）已移除，不再随包；git 历史中仍可追溯。

## 重跑

```powershell
python scripts/download-fonts.py            # 已存在且校验通过则跳过
python scripts/download-fonts.py --force    # 强制重新下载
```

脚本会从 Google Fonts 仓库 raw 链接以 10 并发 Range 分块下载 Noto Sans SC（单连接限速时也能完成），从 GitHub release 下载得意黑 zip 并提取其中的 TTF，同时保存两份 OFL 原文；只写入 `assets/fonts/`。

## 许可摘要

- **Smiley Sans（得意黑）**：SIL Open Font License 1.1，Copyright 2022–2024 atelierAnchor；许可原文见 `OFL-SmileySans.txt`（https://github.com/atelier-anchor/smiley-sans/blob/main/LICENSE）。
- **Noto Sans SC**：SIL Open Font License 1.1，Copyright 2014–2021 Adobe（Reserved Font Name 'Source'）；许可原文见 `OFL-NotoSansSC.txt`（https://github.com/google/fonts/blob/main/ofl/notosanssc/OFL.txt）。
- OFL 允许自由使用、修改、再分发（包括随应用打包），要求保留版权与许可声明，且不得单独出售字体文件。

# 大肥鱼GO · 棋盘主题（assets/themes）

> 由 `scripts/prepare-themes.py` 从 `vendor/themes-src/` 生成；原始源码只读，不改 `assets/art/`、`assets/art_raw/`、`src/`。

## 产出

- `index.json`：主题清单，共 **6** 个主题（`classic` 为 `kind:'svg'`，其余 5 个为 `kind:'texture'`）。路径均为相对 `src/renderer/` 的 `../../assets/...` 格式。
- 每个纹理主题目录：`board.png`（1024×1024 不透明 RGB 棋盘底图）、`black.png` / `white.png`（256×256 透明方形 RGBA 棋子，居中，主体约占画布 88–98%）、`LICENSE.txt`。
- 5 套纹理主题图片合计 **3.01 MB**（仅计 board/black/white 图片，不含许可文本；目标 < 15 MB）。

| id | 名称 | 作者 | 许可 | lineColor | backgroundColor | board.png | black.png | white.png | 小计 |
|---|---|---|---|---|---|---:|---:|---:|---:|
| `woodstone` | 木与石 | geovens | 免费使用并署名作者 | `#955908` | `#d1ae84` | 915 KB | 47 KB | 46 KB | 1008 KB |
| `cartoon` | 卡通 | geovens | 免费使用并署名作者 | `#795616` | `#d1ae84` | 4 KB | 19 KB | 26 KB | 50 KB |
| `subdued` | 素木 | Fohristiwhirl | MIT | `#2e2e2e` | `#d2ac76` | 457 KB | 12 KB | 19 KB | 487 KB |
| `baduktv` | 转播棋盘 | upsided | MIT | `#3c392f` | `#c3ac6e` | 569 KB | 38 KB | 40 KB | 647 KB |
| `happy-stones` | 欢乐玻璃子 | upsided | MIT | `#6b4201` | `#e9ba62` | 749 KB | 67 KB | 69 KB | 885 KB |

`classic`：`kind:'svg'`，按 9/13/19 路使用 `assets/art/08_棋具/05_9路棋盘.svg`、`06_13路棋盘.svg`、`07_19路棋盘.svg`，黑白子为 `01_黑子.png` / `02_白子.png`，`lineColor:#3a2a1a`、`backgroundColor:#e6b877`。

## 来源与处理

### 木与石（`woodstone`）

- 作者 / 来源 / 许可：geovens，https://github.com/geovens/Sabaki-Theme，免费使用并署名作者（详见 `ATTRIBUTION.md` 与 `woodstone/LICENSE.txt`）。
- 处理：geovens Wood Stone v0.40：棋盘 400×400 木质底图 Lanczos 放大到 1024×1024；棋子取主图 black1.png / white1.png（98×98）放大到 256×256，保留透明圆角。
- 棋子来源文件：black1.png (98, 98) → (256, 256)；white1.png (98, 98) → (256, 256)。

### 卡通（`cartoon`）

- 作者 / 来源 / 许可：geovens，https://github.com/geovens/Sabaki-Theme，免费使用并署名作者（详见 `ATTRIBUTION.md` 与 `cartoon/LICENSE.txt`）。
- 处理：geovens Cartoon v0.40：棋盘 400×400 平涂木色底图 Lanczos 放大到 1024×1024；棋子取主图 black1.png / white1.png（92×92）放大到 256×256，保留透明圆角与描边。
- 棋子来源文件：black1.png (92, 92) → (256, 256)；white1.png (92, 92) → (256, 256)。

### 素木（`subdued`）

- 作者 / 来源 / 许可：Fohristiwhirl，https://github.com/fohristiwhirl/sabaki_subdued_theme_40，MIT（详见 `ATTRIBUTION.md` 与 `subdued/LICENSE.txt`）。
- 处理：subdued v2.0.0：原底板 subdued_board.png 为 319×578 的竖长条木质纹理（非正方形，无边框装饰），按契约 §14「非正方形底板居中 cover 裁成正方形」：取中部 319×319 居中裁切，Lanczos 放大到 1024×1024，并做轻微 UnsharpMask 保留木纹颗粒；棋子 black_stone.png / white_stone.png（264×264）缩到 256×256。
- 棋子来源文件：black_stone.png (264, 264) → (256, 256)；white_stone.png (264, 264) → (256, 256)。

### 转播棋盘（`baduktv`）

- 作者 / 来源 / 许可：upsided，https://github.com/upsided/Upsided-Sabaki-Themes，MIT（详见 `ATTRIBUTION.md` 与 `baduktv/LICENSE.txt`）。
- 处理：upsided BadukTV：棋盘 goban_texture_smooth.png（1024×1024）保持原尺寸；原图 alpha 为 254/255 的近不透明像素，先压平到取样底色再存为 RGB PNG。棋子按主题 styles.css 的默认规则取 glass_black2.png / glass_white3.png（441×441，其余 black/white 变体为随机装饰，只取一张主图）缩到 256×256。
- 棋子来源文件：glass_black2.png (441, 441) → (256, 256)；glass_white3.png (441, 441) → (256, 256)。

### 欢乐玻璃子（`happy-stones`）

- 作者 / 来源 / 许可：upsided，https://github.com/upsided/Upsided-Sabaki-Themes，MIT（详见 `ATTRIBUTION.md` 与 `happy-stones/LICENSE.txt`）。
- 处理：upsided Happy Stones：棋盘 goban_texture_fancy_orange.png（1024×1024）保持原尺寸，原图底部边缘 alpha≈0 的像素先压平到取样底色再存为 RGB PNG。棋子原图是 Sabaki 的 200% 弹出动画精灵：256×256 画布中棋子主体（alpha≥200）只有 126×126 且偏左上（12,12–138,138），并带很长的右下柔影；直接使用会偏小偏左上。这里以棋子主体中心为中心重新取方形窗口（含近身柔影）放大到 256×256，使棋子主体约占画布 88%，画布边缘 8px 做 alpha 渐隐避免硬边；主体边缘完整、未裁切。
- 棋子来源文件：glass_black.png (256, 256) → (256, 256)；glass_white.png (256, 256) → (256, 256)。

> happy-stones 归一化参数：原图棋子主体（alpha≥200）bbox = (12, 12, 139, 139)，边长 127px；输出中主体边长约占画布 88%。

## 颜色取值

- `woodstone`：lineColor / backgroundColor 直接取主题 `styles.css` 的 `--shudan-board-foreground-color: #955908` 与 `--shudan-board-background-color: #D1AE84`。
- `cartoon`：lineColor `#795616`、backgroundColor `#D1AE84`，取主题 `styles.css`。
- `subdued`：backgroundColor `#d2ac76` 取主题 `styles.css`；主题未指定线色，按契约建议取深色 `#2e2e2e`。
- `baduktv`：lineColor `#3c392f` 取 `styles.css` 的 `--shudan-board-foreground-color`；backgroundColor 为底图中心区域（去掉 15% 边缘）像素中位数取样 `#c3ac6e`。
- `happy-stones`：lineColor `#6b4201` 取 `styles.css` 的 `.shudan-gridline { fill: rgba(107,66,1,1) }`；backgroundColor 为底图中位数取样 `#e9ba62`。
- `classic`：按契约 §14 示例 `lineColor:#3a2a1a`、`backgroundColor:#e6b877`。

## 前端使用说明

- 读取 `assets/themes/index.json`（相对 renderer 为 `../../assets/themes/index.json`）。`kind:'svg'` 的 classic 用 `boards[boardSize]` 切换原棋盘 SVG；`kind:'texture'` 用 `board` 作正方形底图，再按契约 §13 的几何（边距 `1/(size+1)`、交叉点 `(i+1)/(size+1)`）叠加网格线与星位，线色用 `lineColor`。
- 黑白子图片为透明方形 PNG，棋子主体已居中：woodstone/cartoon/subdued/baduktv 的棋子主体基本铺满画布（约 92–98%），happy-stones 主体约占 88% 并带近身柔影。前端把 `blackStone`/`whiteStone` 等比居中绘制在交叉点上即可。
- 主题 `board.png` 均为不透明 RGB，无透明角；`backgroundColor` 可用于棋盘外框/加载占位。

## 重跑

```powershell
python scripts/prepare-themes.py
```

依赖 Pillow 与 numpy；只读取 `vendor/themes-src/`，只写入 `assets/themes/`。

# 主题素材署名与许可（ATTRIBUTION）

本项目 `assets/themes/` 下的 5 套纹理主题素材来自以下开源 Sabaki 主题仓库（原始源码保存在 `vendor/themes-src/`，只读引用；
`vendor/` 不进入最终安装包，实际打包的是 `assets/themes/` 下处理后的图片与许可文本）。

| 主题 id | 显示名 | 作者 | 来源 | 许可 / 署名要求 | 本目录许可文本 |
|---|---|---|---|---|---|
| `woodstone` | 木与石 | geovens | https://github.com/geovens/Sabaki-Theme | 免费使用并署名作者 | `woodstone/LICENSE.txt` |
| `cartoon` | 卡通 | geovens | https://github.com/geovens/Sabaki-Theme | 免费使用并署名作者 | `cartoon/LICENSE.txt` |
| `subdued` | 素木 | Fohristiwhirl | https://github.com/fohristiwhirl/sabaki_subdued_theme_40 | MIT | `subdued/LICENSE.txt` |
| `baduktv` | 转播棋盘 | upsided | https://github.com/upsided/Upsided-Sabaki-Themes | MIT | `baduktv/LICENSE.txt` |
| `happy-stones` | 欢乐玻璃子 | upsided | https://github.com/upsided/Upsided-Sabaki-Themes | MIT | `happy-stones/LICENSE.txt` |

## 逐主题说明

### 木与石（`woodstone`）

- 作者：**geovens**（必须署名）
- 来源：https://github.com/geovens/Sabaki-Theme
- 使用许可：免费使用并署名作者；许可原文见 `assets/themes/woodstone/LICENSE.txt`。
- 采用文件：`geovens/Sabaki-Theme-master/woodstone/pack_v0.40/board.png`、`geovens/Sabaki-Theme-master/woodstone/pack_v0.40/black1.png`、`geovens/Sabaki-Theme-master/woodstone/pack_v0.40/white1.png`。
- 处理：geovens Wood Stone v0.40：棋盘 400×400 木质底图 Lanczos 放大到 1024×1024；棋子取主图 black1.png / white1.png（98×98）放大到 256×256，保留透明圆角。

### 卡通（`cartoon`）

- 作者：**geovens**（必须署名）
- 来源：https://github.com/geovens/Sabaki-Theme
- 使用许可：免费使用并署名作者；许可原文见 `assets/themes/cartoon/LICENSE.txt`。
- 采用文件：`geovens/Sabaki-Theme-master/cartoon/pack_v0.40/board.png`、`geovens/Sabaki-Theme-master/cartoon/pack_v0.40/black1.png`、`geovens/Sabaki-Theme-master/cartoon/pack_v0.40/white1.png`。
- 处理：geovens Cartoon v0.40：棋盘 400×400 平涂木色底图 Lanczos 放大到 1024×1024；棋子取主图 black1.png / white1.png（92×92）放大到 256×256，保留透明圆角与描边。

### 素木（`subdued`）

- 作者：**Fohristiwhirl**（必须署名）
- 来源：https://github.com/fohristiwhirl/sabaki_subdued_theme_40
- 使用许可：MIT；许可原文见 `assets/themes/subdued/LICENSE.txt`。
- 采用文件：`subdued/sabaki_subdued_theme_40-master/subdued/subdued_board.png`、`subdued/sabaki_subdued_theme_40-master/subdued/black_stone.png`、`subdued/sabaki_subdued_theme_40-master/subdued/white_stone.png`。
- 处理：subdued v2.0.0：原底板 subdued_board.png 为 319×578 的竖长条木质纹理（非正方形，无边框装饰），按契约 §14「非正方形底板居中 cover 裁成正方形」：取中部 319×319 居中裁切，Lanczos 放大到 1024×1024，并做轻微 UnsharpMask 保留木纹颗粒；棋子 black_stone.png / white_stone.png（264×264）缩到 256×256。

### 转播棋盘（`baduktv`）

- 作者：**upsided**（必须署名）
- 来源：https://github.com/upsided/Upsided-Sabaki-Themes
- 使用许可：MIT；许可原文见 `assets/themes/baduktv/LICENSE.txt`。
- 采用文件：`upsided/Upsided-Sabaki-Themes-main/baduktv/goban_texture_smooth.png`、`upsided/Upsided-Sabaki-Themes-main/baduktv/glass_black2.png`、`upsided/Upsided-Sabaki-Themes-main/baduktv/glass_white3.png`。
- 处理：upsided BadukTV：棋盘 goban_texture_smooth.png（1024×1024）保持原尺寸；原图 alpha 为 254/255 的近不透明像素，先压平到取样底色再存为 RGB PNG。棋子按主题 styles.css 的默认规则取 glass_black2.png / glass_white3.png（441×441，其余 black/white 变体为随机装饰，只取一张主图）缩到 256×256。

### 欢乐玻璃子（`happy-stones`）

- 作者：**upsided**（必须署名）
- 来源：https://github.com/upsided/Upsided-Sabaki-Themes
- 使用许可：MIT；许可原文见 `assets/themes/happy-stones/LICENSE.txt`。
- 采用文件：`upsided/Upsided-Sabaki-Themes-main/happy-stones/goban_texture_fancy_orange.png`、`upsided/Upsided-Sabaki-Themes-main/happy-stones/glass_black.png`、`upsided/Upsided-Sabaki-Themes-main/happy-stones/glass_white.png`。
- 处理：upsided Happy Stones：棋盘 goban_texture_fancy_orange.png（1024×1024）保持原尺寸，原图底部边缘 alpha≈0 的像素先压平到取样底色再存为 RGB PNG。棋子原图是 Sabaki 的 200% 弹出动画精灵：256×256 画布中棋子主体（alpha≥200）只有 126×126 且偏左上（12,12–138,138），并带很长的右下柔影；直接使用会偏小偏左上。这里以棋子主体中心为中心重新取方形窗口（含近身柔影）放大到 256×256，使棋子主体约占画布 88%，画布边缘 8px 做 alpha 渐隐避免硬边；主体边缘完整、未裁切。

## geovens 署名要求（重要）

geovens 的 Sabaki Theme 仓库（Wood Stone、Cartoon）没有正式 LICENSE 文件，作者在 `readme.md` 中明确写明：

> Feel free to use these artworks in your own Go/Weiqi/Baduk app as long as you credit me.

即：**可以用于其它围棋应用，但必须署名作者 geovens**。本项目已在 `assets/themes/index.json`（`author: "geovens"`）、
本文件、各主题 `LICENSE.txt` 与 `assets/themes/README.md` 中署名；请前端在设置界面/关于页展示主题作者信息
（取自 `index.json` 的 `author` 字段）并保留 geovens 署名。

## subdued 与 upsided 的 MIT 许可

- `subdued`：MIT License，Copyright (c) 2015-2020 Yichuan Shen（主题作者 Fohristiwhirl，仓库 `fohristiwhirl/sabaki_subdued_theme_40`）。
- `baduktv`、`happy-stones`：MIT License，Copyright (c) 2021 upsided（仓库 `upsided/Upsided-Sabaki-Themes`）。
- MIT 许可要求保留版权声明与许可声明，原文完整保存在对应主题目录的 `LICENSE.txt`。

## 其它素材

- `classic`（经典木纹）使用项目自有素材 `assets/art/08_棋具/*`，作者「大肥鱼GO」，许可「项目素材」。
- 本目录只包含棋盘底图与棋子图；未使用 photorealistic 主题（只有棋子、没有棋盘）。

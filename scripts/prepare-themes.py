#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
大肥鱼GO v0.2 — 棋盘主题构建脚本（simple任务执行员）

从 vendor/themes-src（只读）提取 5 套 Sabaki 主题素材，输出到 assets/themes/：
  woodstone, cartoon, subdued, baduktv, happy-stones
每个主题目录：
  board.png   1024×1024 不透明 RGB（棋盘底图，供前端叠加 SVG 网格线）
  black.png   256×256 透明方形 RGBA（黑子主图）
  white.png   256×256 透明方形 RGBA（白子主图）
  LICENSE.txt 原始许可 / 署名要求
并生成：
  assets/themes/index.json     主题清单（classic + 5 个 texture 主题；路径相对 src/renderer）
  assets/themes/ATTRIBUTION.md 逐主题作者 / 来源 / 许可 / 处理说明
  assets/themes/README.md      来源、处理方式、尺寸与体积、重跑方法

用法: python scripts/prepare-themes.py
依赖: Pillow、numpy。不修改 vendor/、src/、现有 assets/art、assets/art_raw。
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
VENDOR = ROOT / "vendor" / "themes-src"
OUT = ROOT / "assets" / "themes"

BOARD_SIZE = 1024
STONE_SIZE = 256

GEOVENS = "geovens/Sabaki-Theme-master"
SUBDUED = "subdued/sabaki_subdued_theme_40-master"
UPSIDED = "upsided/Upsided-Sabaki-Themes-main"

THEMES = [
    {
        "id": "woodstone",
        "name": "木与石",
        "author": "geovens",
        "license": "免费使用并署名作者",
        "license_file": "woodstone/LICENSE.txt",
        "source": "https://github.com/geovens/Sabaki-Theme",
        "board": f"{GEOVENS}/woodstone/pack_v0.40/board.png",
        "black": f"{GEOVENS}/woodstone/pack_v0.40/black1.png",
        "white": f"{GEOVENS}/woodstone/pack_v0.40/white1.png",
        "lineColor": "#955908",
        "backgroundColor": "#d1ae84",
        "board_mode": "upscale",
        "stone_mode": "resize",
        "note": "geovens Wood Stone v0.40：棋盘 400×400 木质底图 Lanczos 放大到 1024×1024；"
                "棋子取主图 black1.png / white1.png（98×98）放大到 256×256，保留透明圆角。",
    },
    {
        "id": "cartoon",
        "name": "卡通",
        "author": "geovens",
        "license": "免费使用并署名作者",
        "license_file": "cartoon/LICENSE.txt",
        "source": "https://github.com/geovens/Sabaki-Theme",
        "board": f"{GEOVENS}/cartoon/pack_v0.40/board.png",
        "black": f"{GEOVENS}/cartoon/pack_v0.40/black1.png",
        "white": f"{GEOVENS}/cartoon/pack_v0.40/white1.png",
        "lineColor": "#795616",
        "backgroundColor": "#d1ae84",
        "board_mode": "upscale",
        "stone_mode": "resize",
        "note": "geovens Cartoon v0.40：棋盘 400×400 平涂木色底图 Lanczos 放大到 1024×1024；"
                "棋子取主图 black1.png / white1.png（92×92）放大到 256×256，保留透明圆角与描边。",
    },
    {
        "id": "subdued",
        "name": "素木",
        "author": "Fohristiwhirl",
        "license": "MIT",
        "license_file": "subdued/LICENSE.txt",
        "source": "https://github.com/fohristiwhirl/sabaki_subdued_theme_40",
        "board": f"{SUBDUED}/subdued/subdued_board.png",
        "black": f"{SUBDUED}/subdued/black_stone.png",
        "white": f"{SUBDUED}/subdued/white_stone.png",
        "lineColor": "#2e2e2e",
        "backgroundColor": "#d2ac76",
        "board_mode": "subdued",
        "stone_mode": "resize",
        "note": "subdued v2.0.0：原底板 subdued_board.png 为 319×578 的竖长条木质纹理（非正方形，无边框装饰），"
                "按契约 §14「非正方形底板居中 cover 裁成正方形」：取中部 319×319 居中裁切，Lanczos 放大到 1024×1024，"
                "并做轻微 UnsharpMask 保留木纹颗粒；棋子 black_stone.png / white_stone.png（264×264）缩到 256×256。",
    },
    {
        "id": "baduktv",
        "name": "转播棋盘",
        "author": "upsided",
        "license": "MIT",
        "license_file": "baduktv/LICENSE.txt",
        "source": "https://github.com/upsided/Upsided-Sabaki-Themes",
        "board": f"{UPSIDED}/baduktv/goban_texture_smooth.png",
        "black": f"{UPSIDED}/baduktv/glass_black2.png",
        "white": f"{UPSIDED}/baduktv/glass_white3.png",
        "lineColor": "#3c392f",
        "backgroundColor": "sample",
        "board_mode": "flatten",
        "stone_mode": "resize",
        "note": "upsided BadukTV：棋盘 goban_texture_smooth.png（1024×1024）保持原尺寸；原图 alpha 为 254/255 的近不透明像素，"
                "先压平到取样底色再存为 RGB PNG。棋子按主题 styles.css 的默认规则取 glass_black2.png / glass_white3.png（441×441，"
                "其余 black/white 变体为随机装饰，只取一张主图）缩到 256×256。",
    },
    {
        "id": "happy-stones",
        "name": "欢乐玻璃子",
        "author": "upsided",
        "license": "MIT",
        "license_file": "happy-stones/LICENSE.txt",
        "source": "https://github.com/upsided/Upsided-Sabaki-Themes",
        "board": f"{UPSIDED}/happy-stones/goban_texture_fancy_orange.png",
        "black": f"{UPSIDED}/happy-stones/glass_black.png",
        "white": f"{UPSIDED}/happy-stones/glass_white.png",
        "lineColor": "#6b4201",
        "backgroundColor": "sample",
        "board_mode": "flatten",
        "stone_mode": "happy",
        "note": "upsided Happy Stones：棋盘 goban_texture_fancy_orange.png（1024×1024）保持原尺寸，原图底部边缘 alpha≈0 的像素"
                "先压平到取样底色再存为 RGB PNG。棋子原图是 Sabaki 的 200% 弹出动画精灵：256×256 画布中棋子主体（alpha≥200）"
                "只有 126×126 且偏左上（12,12–138,138），并带很长的右下柔影；直接使用会偏小偏左上。"
                "这里以棋子主体中心为中心重新取方形窗口（含近身柔影）放大到 256×256，使棋子主体约占画布 88%，"
                "画布边缘 8px 做 alpha 渐隐避免硬边；主体边缘完整、未裁切。",
    },
]

LICENSE_GEOVENS = """Wood Stone / Cartoon — Sabaki Theme
Author: geovens (Geovens)
Source: https://github.com/geovens/Sabaki-Theme

License / attribution requirement
---------------------------------
The upstream repository (vendor/themes-src/geovens/Sabaki-Theme-master/readme.md) does not
ship a formal LICENSE file. Its author states:

    "Feel free to use these artworks in your own Go/Weiqi/Baduk app as long as you credit me."

即：可用于其它围棋/五子棋/围棋应用，但必须署名作者 geovens。

Attribution for 大肥鱼GO:
    棋盘与棋子素材来自 geovens 的 Sabaki Theme（Wood Stone / Cartoon）
    作者：geovens
    来源：https://github.com/geovens/Sabaki-Theme

Modifications by 大肥鱼GO: board upscaled to 1024×1024; stones resampled to 256×256.
"""


def log(msg):
    print(msg, flush=True)


def hex_of(rgb):
    return "#%02x%02x%02x" % tuple(int(round(float(v))) for v in rgb)


def median_color(im_rgb, border=0.15):
    arr = np.array(im_rgb.convert("RGB"), dtype=np.float32)
    h, w, _ = arr.shape
    core = arr[int(h * border):int(h * (1 - border)), int(w * border):int(w * (1 - border))].reshape(-1, 3)
    return hex_of(np.median(core, axis=0))


def flatten_rgba(im, bg_hex):
    rgb = tuple(int(bg_hex[i:i + 2], 16) for i in (1, 3, 5))
    base = Image.new("RGBA", im.size, rgb + (255,))
    return Image.alpha_composite(base, im.convert("RGBA")).convert("RGB")


def resize_premultiplied(im, size):
    if im.size == (size, size):
        return im.convert("RGBA")
    return im.convert("RGBA").convert("RGBa").resize((size, size), Image.LANCZOS).convert("RGBA")


def build_board(im, mode, bg_hex):
    """返回 1024×1024 RGB 棋盘底图。"""
    im = im.convert("RGBA")
    if mode == "upscale":
        rgb = flatten_rgba(im, median_color(im))
        return rgb.resize((BOARD_SIZE, BOARD_SIZE), Image.LANCZOS)
    if mode == "subdued":
        rgb = flatten_rgba(im, median_color(im))
        w, h = rgb.size
        if w == h:
            sq = rgb
        elif w < h:
            top = (h - w) // 2
            sq = rgb.crop((0, top, w, top + w))
        else:
            left = (w - h) // 2
            sq = rgb.crop((left, 0, left + h, h))
        out = sq.resize((BOARD_SIZE, BOARD_SIZE), Image.LANCZOS)
        return out.filter(ImageFilter.UnsharpMask(radius=2, percent=55, threshold=2))
    if mode == "flatten":
        rgb = flatten_rgba(im, bg_hex)
        if rgb.size != (BOARD_SIZE, BOARD_SIZE):
            rgb = rgb.resize((BOARD_SIZE, BOARD_SIZE), Image.LANCZOS)
        return rgb
    raise ValueError(mode)


def build_happy_stone(im, size=STONE_SIZE):
    """把 Sabaki 弹出精灵归一化为居中的透明棋子方图（主体约占 88%），保留近身柔影。"""
    rgba = im.convert("RGBA")
    arr = np.array(rgba)
    alpha = arr[..., 3]
    ys, xs = np.nonzero(alpha >= 200)
    x0, x1, y0, y1 = int(xs.min()), int(xs.max()) + 1, int(ys.min()), int(ys.max()) + 1
    body = max(x1 - x0, y1 - y0)
    cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
    target_body = 0.88 * size
    scale = target_body / body  # 输出像素 / 原图像素
    half_src = (size / 2.0) / scale
    left, top = cx - half_src, cy - half_src
    right, bottom = cx + half_src, cy + half_src
    # 以浮点坐标精确重采样：先把原图放大到足够高分辨率再裁窗口，避免整数裁剪误差
    big = scale
    big_im = rgba.convert("RGBa").resize(
        (int(round(rgba.width * big)), int(round(rgba.height * big))), Image.LANCZOS
    ).convert("RGBA")
    bx0 = int(round(left * big))
    by0 = int(round(top * big))
    bw = int(round((right - left) * big))
    bh = int(round((bottom - top) * big))
    # 需要多大的高分辨率窗口：取整到 size*4 以内，最后再缩到 size
    hi = 4
    bx0, by0, bw, bh = bx0 * hi, by0 * hi, bw * hi, bh * hi
    big_hi = big_im.convert("RGBa").resize((big_im.width * hi, big_im.height * hi), Image.LANCZOS).convert("RGBA")
    win = big_hi.crop((bx0, by0, bx0 + bw, by0 + bh)).resize((size, size), Image.LANCZOS)
    # 画布边缘 8px alpha 渐隐，避免投影被画布硬切
    out = np.array(win)
    fade = 8
    yy, xx = np.mgrid[0:size, 0:size]
    dist = np.minimum(np.minimum(xx, size - 1 - xx), np.minimum(yy, size - 1 - yy)).astype(np.float32)
    t = np.clip(dist / fade, 0.0, 1.0)
    mask = (t * t * (3 - 2 * t)).astype(np.float32)
    out[..., 3] = np.rint(out[..., 3].astype(np.float32) * mask).astype(np.uint8)
    # 四角清零
    out[0, 0, 3] = out[0, -1, 3] = out[-1, 0, 3] = out[-1, -1, 3] = 0
    return Image.fromarray(out), {
        "body_bbox": (x0, y0, x1, y1),
        "body_size": body,
        "target_body_ratio": target_body / size,
    }


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:  # noqa: BLE001
        pass
    if not VENDOR.is_dir():
        raise SystemExit(f"缺少 vendor/themes-src: {VENDOR}")
    OUT.mkdir(parents=True, exist_ok=True)

    stats = []
    index_themes = []
    happy_info = None

    for t in THEMES:
        tid = t["id"]
        d = OUT / tid
        d.mkdir(parents=True, exist_ok=True)
        src_board = VENDOR / t["board"]
        src_black = VENDOR / t["black"]
        src_white = VENDOR / t["white"]
        for p in (src_board, src_black, src_white):
            if not p.is_file():
                raise SystemExit(f"缺少源文件: {p}")

        # 背景色：sample = 从底图取样
        bg_hex = t["backgroundColor"]
        board_im = Image.open(src_board)
        board_im.load()
        if bg_hex == "sample":
            bg_hex = median_color(board_im.convert("RGB"))
        board_out = build_board(board_im, t["board_mode"], bg_hex)
        board_out.save(d / "board.png", format="PNG", optimize=True)

        # 棋子
        stone_notes = []
        for color, src_p in (("black", src_black), ("white", src_white)):
            sim = Image.open(src_p)
            sim.load()
            if t["stone_mode"] == "happy":
                sim_out, info = build_happy_stone(sim)
                happy_info = info
            else:
                sim_out = resize_premultiplied(sim, STONE_SIZE)
            sim_out.save(d / f"{color}.png", format="PNG", optimize=True)
            stone_notes.append(f"{src_p.name} {sim.size} → {sim_out.size}")

        # 许可文本
        if tid in ("subdued",):
            lic = (VENDOR / SUBDUED / "LICENSE.md").read_text(encoding="utf-8")
            lic = ("Sabaki Subdued Theme (subdued) v2.0.0\nAuthor: Fohristiwhirl\n"
                   "Source: https://github.com/fohristiwhirl/sabaki_subdued_theme_40\n\n" + lic)
        elif tid in ("baduktv", "happy-stones"):
            lic = (VENDOR / UPSIDED / "LICENSE").read_text(encoding="utf-8")
            lic = (f"upsided Sabaki Theme — {tid}\nAuthor: upsided\n"
                   "Source: https://github.com/upsided/Upsided-Sabaki-Themes\n\n" + lic)
        else:
            lic = LICENSE_GEOVENS
        (d / "LICENSE.txt").write_text(lic, encoding="utf-8", newline="\n")

        files = {n: (d / n).stat().st_size for n in ("board.png", "black.png", "white.png")}
        stats.append({
            "id": tid, "name": t["name"], "author": t["author"], "license": t["license"],
            "bg": bg_hex, "line": t["lineColor"], "files": files,
            "bytes": sum(files.values()), "note": t["note"], "stones": stone_notes,
        })
        index_themes.append({
            "id": tid, "name": t["name"], "author": t["author"], "license": t["license"],
            "kind": "texture",
            "board": f"../../assets/themes/{tid}/board.png",
            "blackStone": f"../../assets/themes/{tid}/black.png",
            "whiteStone": f"../../assets/themes/{tid}/white.png",
            "lineColor": t["lineColor"],
            "backgroundColor": bg_hex,
            "source": t["source"],
        })
        log(f"[{tid}] board={board_out.size} {files['board.png']:,}B  black={files['black.png']:,}B  white={files['white.png']:,}B  bg={bg_hex} line={t['lineColor']}")

    classic = {
        "id": "classic", "name": "经典木纹", "author": "大肥鱼GO", "license": "项目素材", "kind": "svg",
        "boards": {
            "9": "../../assets/art/08_棋具/05_9路棋盘.svg",
            "13": "../../assets/art/08_棋具/06_13路棋盘.svg",
            "19": "../../assets/art/08_棋具/07_19路棋盘.svg",
        },
        "blackStone": "../../assets/art/08_棋具/01_黑子.png",
        "whiteStone": "../../assets/art/08_棋具/02_白子.png",
        "lineColor": "#3a2a1a",
        "backgroundColor": "#e6b877",
        "source": "",
    }
    index = {"themes": [classic] + index_themes}
    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")

    total_bytes = sum(s["bytes"] for s in stats)
    # ---------- ATTRIBUTION.md ----------
    A = []
    A.append("# 主题素材署名与许可（ATTRIBUTION）")
    A.append("")
    A.append("本项目 `assets/themes/` 下的 5 套纹理主题素材来自以下开源 Sabaki 主题仓库（原始源码保存在 `vendor/themes-src/`，只读引用；")
    A.append("`vendor/` 不进入最终安装包，实际打包的是 `assets/themes/` 下处理后的图片与许可文本）。")
    A.append("")
    A.append("| 主题 id | 显示名 | 作者 | 来源 | 许可 / 署名要求 | 本目录许可文本 |")
    A.append("|---|---|---|---|---|---|")
    for s in stats:
        t = next(x for x in THEMES if x["id"] == s["id"])
        A.append(f"| `{s['id']}` | {s['name']} | {s['author']} | {t['source']} | {s['license']} | `{s['id']}/LICENSE.txt` |")
    A.append("")
    A.append("## 逐主题说明")
    A.append("")
    for s in stats:
        t = next(x for x in THEMES if x["id"] == s["id"])
        A.append(f"### {s['name']}（`{s['id']}`）")
        A.append("")
        A.append(f"- 作者：**{s['author']}**（必须署名）")
        A.append(f"- 来源：{t['source']}")
        A.append(f"- 使用许可：{s['license']}；许可原文见 `assets/themes/{s['id']}/LICENSE.txt`。")
        A.append(f"- 采用文件：`{t['board']}`、`{t['black']}`、`{t['white']}`。")
        A.append(f"- 处理：{s['note']}")
        A.append("")
    A.append("## geovens 署名要求（重要）")
    A.append("")
    A.append("geovens 的 Sabaki Theme 仓库（Wood Stone、Cartoon）没有正式 LICENSE 文件，作者在 `readme.md` 中明确写明：")
    A.append("")
    A.append("> Feel free to use these artworks in your own Go/Weiqi/Baduk app as long as you credit me.")
    A.append("")
    A.append("即：**可以用于其它围棋应用，但必须署名作者 geovens**。本项目已在 `assets/themes/index.json`（`author: \"geovens\"`）、")
    A.append("本文件、各主题 `LICENSE.txt` 与 `assets/themes/README.md` 中署名；请前端在设置界面/关于页展示主题作者信息")
    A.append("（取自 `index.json` 的 `author` 字段）并保留 geovens 署名。")
    A.append("")
    A.append("## subdued 与 upsided 的 MIT 许可")
    A.append("")
    A.append("- `subdued`：MIT License，Copyright (c) 2015-2020 Yichuan Shen（主题作者 Fohristiwhirl，仓库 `fohristiwhirl/sabaki_subdued_theme_40`）。")
    A.append("- `baduktv`、`happy-stones`：MIT License，Copyright (c) 2021 upsided（仓库 `upsided/Upsided-Sabaki-Themes`）。")
    A.append("- MIT 许可要求保留版权声明与许可声明，原文完整保存在对应主题目录的 `LICENSE.txt`。")
    A.append("")
    A.append("## 其它素材")
    A.append("")
    A.append("- `classic`（经典木纹）使用项目自有素材 `assets/art/08_棋具/*`，作者「大肥鱼GO」，许可「项目素材」。")
    A.append("- 本目录只包含棋盘底图与棋子图；未使用 photorealistic 主题（只有棋子、没有棋盘）。")
    A.append("")
    (OUT / "ATTRIBUTION.md").write_text("\n".join(A), encoding="utf-8", newline="\n")

    # ---------- README.md ----------
    R = []
    R.append("# 大肥鱼GO · 棋盘主题（assets/themes）")
    R.append("")
    R.append("> 由 `scripts/prepare-themes.py` 从 `vendor/themes-src/` 生成；原始源码只读，不改 `assets/art/`、`assets/art_raw/`、`src/`。")
    R.append("")
    R.append("## 产出")
    R.append("")
    R.append(f"- `index.json`：主题清单，共 **6** 个主题（`classic` 为 `kind:'svg'`，其余 5 个为 `kind:'texture'`）。路径均为相对 `src/renderer/` 的 `../../assets/...` 格式。")
    R.append("- 每个纹理主题目录：`board.png`（1024×1024 不透明 RGB 棋盘底图）、`black.png` / `white.png`（256×256 透明方形 RGBA 棋子，居中，主体约占画布 88–98%）、`LICENSE.txt`。")
    R.append(f"- 5 套纹理主题图片合计 **{total_bytes/1024/1024:.2f} MB**（仅计 board/black/white 图片，不含许可文本；目标 < 15 MB）。")
    R.append("")
    R.append("| id | 名称 | 作者 | 许可 | lineColor | backgroundColor | board.png | black.png | white.png | 小计 |")
    R.append("|---|---|---|---|---|---|---:|---:|---:|---:|")
    for s in stats:
        f = s["files"]
        R.append(f"| `{s['id']}` | {s['name']} | {s['author']} | {s['license']} | `{s['line']}` | `{s['bg']}` | {f['board.png']/1024:.0f} KB | {f['black.png']/1024:.0f} KB | {f['white.png']/1024:.0f} KB | {s['bytes']/1024:.0f} KB |")
    R.append("")
    R.append("`classic`：`kind:'svg'`，按 9/13/19 路使用 `assets/art/08_棋具/05_9路棋盘.svg`、`06_13路棋盘.svg`、`07_19路棋盘.svg`，黑白子为 `01_黑子.png` / `02_白子.png`，`lineColor:#3a2a1a`、`backgroundColor:#e6b877`。")
    R.append("")
    R.append("## 来源与处理")
    R.append("")
    for s in stats:
        t = next(x for x in THEMES if x["id"] == s["id"])
        R.append(f"### {s['name']}（`{s['id']}`）")
        R.append("")
        R.append(f"- 作者 / 来源 / 许可：{s['author']}，{t['source']}，{s['license']}（详见 `ATTRIBUTION.md` 与 `{s['id']}/LICENSE.txt`）。")
        R.append(f"- 处理：{s['note']}")
        R.append(f"- 棋子来源文件：{'；'.join(s['stones'])}。")
        R.append("")
    if happy_info:
        R.append(f"> happy-stones 归一化参数：原图棋子主体（alpha≥200）bbox = {happy_info['body_bbox']}，边长 {happy_info['body_size']}px；输出中主体边长约占画布 {happy_info['target_body_ratio']*100:.0f}%。")
        R.append("")
    R.append("## 颜色取值")
    R.append("")
    R.append("- `woodstone`：lineColor / backgroundColor 直接取主题 `styles.css` 的 `--shudan-board-foreground-color: #955908` 与 `--shudan-board-background-color: #D1AE84`。")
    R.append("- `cartoon`：lineColor `#795616`、backgroundColor `#D1AE84`，取主题 `styles.css`。")
    R.append("- `subdued`：backgroundColor `#d2ac76` 取主题 `styles.css`；主题未指定线色，按契约建议取深色 `#2e2e2e`。")
    R.append("- `baduktv`：lineColor `#3c392f` 取 `styles.css` 的 `--shudan-board-foreground-color`；backgroundColor 为底图中心区域（去掉 15% 边缘）像素中位数取样 `" + next(s['bg'] for s in stats if s['id'] == 'baduktv') + "`。")
    R.append("- `happy-stones`：lineColor `#6b4201` 取 `styles.css` 的 `.shudan-gridline { fill: rgba(107,66,1,1) }`；backgroundColor 为底图中位数取样 `" + next(s['bg'] for s in stats if s['id'] == 'happy-stones') + "`。")
    R.append("- `classic`：按契约 §14 示例 `lineColor:#3a2a1a`、`backgroundColor:#e6b877`。")
    R.append("")
    R.append("## 前端使用说明")
    R.append("")
    R.append("- 读取 `assets/themes/index.json`（相对 renderer 为 `../../assets/themes/index.json`）。`kind:'svg'` 的 classic 用 `boards[boardSize]` 切换原棋盘 SVG；`kind:'texture'` 用 `board` 作正方形底图，再按契约 §13 的几何（边距 `1/(size+1)`、交叉点 `(i+1)/(size+1)`）叠加网格线与星位，线色用 `lineColor`。")
    R.append("- 黑白子图片为透明方形 PNG，棋子主体已居中：woodstone/cartoon/subdued/baduktv 的棋子主体基本铺满画布（约 92–98%），happy-stones 主体约占 88% 并带近身柔影。前端把 `blackStone`/`whiteStone` 等比居中绘制在交叉点上即可。")
    R.append("- 主题 `board.png` 均为不透明 RGB，无透明角；`backgroundColor` 可用于棋盘外框/加载占位。")
    R.append("")
    R.append("## 重跑")
    R.append("")
    R.append("```powershell")
    R.append("python scripts/prepare-themes.py")
    R.append("```")
    R.append("")
    R.append("依赖 Pillow 与 numpy；只读取 `vendor/themes-src/`，只写入 `assets/themes/`。")
    R.append("")
    (OUT / "README.md").write_text("\n".join(R), encoding="utf-8", newline="\n")

    log("")
    log(f"主题图片合计 {total_bytes:,} bytes ({total_bytes/1024/1024:.2f} MB); index.json 主题数 = {len(index['themes'])}")
    log("写入: index.json / ATTRIBUTION.md / README.md / 各主题 LICENSE.txt")


if __name__ == "__main__":
    main()

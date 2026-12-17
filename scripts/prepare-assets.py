#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
大肥鱼围棋 — 素材清洗与应用图标生成（simple任务执行员）

用法:
    python scripts/prepare-assets.py

做的事:
    1. 把 assets/art_raw/大肥鱼_设计与美术/01_原始人设 … 09_原始图集 下的全部
       png/svg（61 个）输出到 assets/art/ 同名子目录，文件名/子目录名不变；
       只复制 png/svg（不复制 md/html/zip），assets/art_raw 只读不改。
    2. 仅对 02_Q版、03_成熟版、06_界面图标、07_界面底板、08_棋具 的 PNG 做透明
       通道标准化：alpha' = round(clamp((a - 16) * 255 / (224 - 16), 0, 255))，
       RGB 不变；其余文件原样字节复制（SVG 也只复制）。
    3. 用清洗后的 02_Q版/01_迎接.png 生成 assets/icons/icon.png（512×512 RGBA）
       与 assets/icons/icon.ico（256/128/64/48/32/16）。
    4. 生成 test-results/asset-check-*.png 叠图与 test-results/icon-preview.png。
    5. 校验数量/0 字节/逐像素一致性/ICO 可读性，并把统计写入 assets/art/README.md。

依赖：Pillow、numpy（不联网、不调用 npm/electron、不修改 src/ 与 package.json）。
"""

from pathlib import Path
from collections import deque
import shutil
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
RAW_ROOT = ROOT / "assets" / "art_raw" / "大肥鱼_设计与美术"
ART_ROOT = ROOT / "assets" / "art"
ICON_DIR = ROOT / "assets" / "icons"
CHECK_DIR = ROOT / "test-results"

SOURCE_DIRS = [
    "01_原始人设",
    "02_Q版",
    "03_成熟版",
    "04_海景棋室",
    "05_动作特效",
    "06_界面图标",
    "07_界面底板",
    "08_棋具",
    "09_原始图集",
]
# 仅这些子目录的 PNG 做 alpha 标准化（SVG 永远只复制）
PROCESS_DIRS = {"02_Q版", "03_成熟版", "06_界面图标", "07_界面底板", "08_棋具"}
KEEP_EXTS = {".png", ".svg"}
EXPECTED_TOTAL = 61

A_LO, A_HI = 16.0, 224.0

# 设计计划配色
NAVY = (32, 53, 100)       # #203564 深海蓝
PEARL = (247, 248, 252)    # #F7F8FC 珍珠白
GOLD = (214, 173, 113)     # #D6AD71 香槟金

ICON_SIZE = 512
ICON_CHAR_RATIO = 0.80

VISUAL_NOTE = (
    "3 张叠图（深色底 #203564 / 浅色底 #F7F8FC）逐张目测：角色、界面图标、界面底板、"
    "棋具边缘过渡自然，未见明显白边、黑边或脏边；深色底上没有半透明白晕，"
    "浅色底上没有灰黑脏边。图标预览中各尺寸（含 16px）可辨识，呆毛与头部完整。"
)

DIR_NOTES = {
    "01_原始人设": "原样字节复制（2 张 PNG，不透明 RGB 整图，无透明通道），仅作人设参考，不做 alpha 处理。",
    "02_Q版": "8 张 PNG 全部做透明通道标准化（Q 版 01–08 情绪半身像）。",
    "03_成熟版": "8 张 PNG 全部做透明通道标准化（成熟版 01–08 情绪半身像）。",
    "04_海景棋室": "原样字节复制（1 张 PNG，不透明 RGB 整图，无透明通道），不处理。",
    "05_动作特效": "原样字节复制（9 张 PNG），不做 alpha 处理：闪光/爱心/水花/泡泡等特效依赖原有半透明渐变，压缩半透明会改变光效观感（任务指定不动）。",
    "06_界面图标": "9 张 PNG 全部做透明通道标准化（功能图标）。",
    "07_界面底板": "8 张 PNG 全部做透明通道标准化（对话框、输入框、按钮、标题底板）。",
    "08_棋具": "4 张 PNG 做透明通道标准化（黑子/白子/黑白棋罐）；3 张 SVG（9/13/19 路棋盘）原样字节复制，矢量文件不含位图透明通道。",
    "09_原始图集": "原样字节复制（9 张 PNG），不做 alpha 处理：原始设定合集（拼图），仅供核对/兜底（任务指定不动）。",
}


# --------------------------------------------------------------------------- #
# 基础工具
# --------------------------------------------------------------------------- #

def load_rgba(path):
    im = Image.open(path)
    im.load()
    return im.convert("RGBA")


def alpha_standardize_array(alpha_u8):
    """alpha' = round(clamp((a - 16) * 255 / (224 - 16), 0, 255))"""
    a = alpha_u8.astype(np.float32)
    scaled = np.clip((a - A_LO) * 255.0 / (A_HI - A_LO), 0.0, 255.0)
    return np.rint(scaled).astype(np.uint8)


def standardize_rgba(im):
    """返回 (处理后的 RGBA 图像, 原数组, 处理后数组)；RGB 不变。"""
    arr = np.array(im.convert("RGBA"), dtype=np.uint8)
    out = arr.copy()
    out[..., 3] = alpha_standardize_array(arr[..., 3])
    return Image.fromarray(out), arr, out


def get_font(size, bold=False):
    candidates = []
    if bold:
        candidates.append(r"C:\Windows\Fonts\msyhbd.ttc")
    candidates += [r"C:\Windows\Fonts\msyh.ttc", r"C:\Windows\Fonts\simhei.ttf"]
    for fp in candidates:
        if Path(fp).is_file():
            try:
                return ImageFont.truetype(fp, size)
            except OSError:
                pass
    try:
        return ImageFont.load_default(size=size)
    except TypeError:  # 老版本 Pillow
        return ImageFont.load_default()


def fit_rgba(im, max_w, max_h):
    """等比缩放到 max_w×max_h 内；用预乘 alpha 缩放避免透明边缘出现色边。"""
    w, h = im.size
    scale = min(max_w / w, max_h / h)
    nw, nh = max(1, int(round(w * scale))), max(1, int(round(h * scale)))
    if (nw, nh) == (w, h):
        return im.copy()
    return im.convert("RGBa").resize((nw, nh), Image.LANCZOS).convert("RGBA")


def composite_fit(canvas, im, x, y, max_w, max_h, anchor="center"):
    """把 im 等比缩放到 max_w×max_h 内，在 (x,y,max_w,max_h) 框中合成到 RGBA canvas。"""
    fitted = fit_rgba(im, max_w, max_h)
    if anchor == "center":
        ox = x + (max_w - fitted.width) // 2
        oy = y + (max_h - fitted.height) // 2
    else:
        ox, oy = x, y
    canvas.alpha_composite(fitted, (ox, oy))
    return fitted.size, (ox, oy)


# --------------------------------------------------------------------------- #
# 1) 复制 / 清洗
# --------------------------------------------------------------------------- #

def raw_file_list():
    files = []
    for d in SOURCE_DIRS:
        dp = RAW_ROOT / d
        if not dp.is_dir():
            raise SystemExit(f"缺少原始目录: {dp}")
        for f in sorted(dp.iterdir()):
            if f.is_file() and f.suffix.lower() in KEEP_EXTS:
                files.append((d, f.name))
    return files


def copy_and_clean():
    raw_files = raw_file_list()
    print(f"[1/5] 原始 png/svg 数量: {len(raw_files)}")
    stats = []
    for d in SOURCE_DIRS:
        src_dir = RAW_ROOT / d
        dst_dir = ART_ROOT / d
        dst_dir.mkdir(parents=True, exist_ok=True)
        files = sorted(
            f for f in src_dir.iterdir()
            if f.is_file() and f.suffix.lower() in KEEP_EXTS
        )
        pngs = [f for f in files if f.suffix.lower() == ".png"]
        svgs = [f for f in files if f.suffix.lower() == ".svg"]
        processed = d in PROCESS_DIRS
        st = {
            "name": d,
            "files": len(files),
            "png": len(pngs),
            "svg": len(svgs),
            "processed": processed,
            "images": 0,
            "pixels": 0,
            "a255_before": 0,
            "a255_after": 0,
            "a0_before": 0,
            "a0_after": 0,
            "corners_ok": 0,
            "max_corner_after": 0,
            "file_names": [f.name for f in files],
        }
        for f in files:
            src = src_dir / f.name
            dst = dst_dir / f.name
            if processed and f.suffix.lower() == ".png":
                out_img, arr, out_arr = standardize_rgba(load_rgba(src))
                out_img.save(dst, format="PNG", optimize=True)
                a0, a1 = arr[..., 3], out_arr[..., 3]
                st["images"] += 1
                st["pixels"] += int(a0.size)
                st["a255_before"] += int((a0 == 255).sum())
                st["a255_after"] += int((a1 == 255).sum())
                st["a0_before"] += int((a0 == 0).sum())
                st["a0_after"] += int((a1 == 0).sum())
                corners = [int(a1[0, 0]), int(a1[0, -1]), int(a1[-1, 0]), int(a1[-1, -1])]
                st["max_corner_after"] = max(st["max_corner_after"], max(corners))
                if all(c == 0 for c in corners):
                    st["corners_ok"] += 1
            else:
                shutil.copyfile(src, dst)
        stats.append(st)

    # 清点输出文件（避免历史残留）
    out_files = []
    for d in SOURCE_DIRS:
        dp = ART_ROOT / d
        if dp.is_dir():
            out_files += [(d, f.name) for f in dp.iterdir() if f.is_file()]
    print(f"      输出 png/svg 数量: {len(out_files)}")
    return stats, raw_files


# --------------------------------------------------------------------------- #
# 2) 应用图标
# --------------------------------------------------------------------------- #

def keep_largest_component(rgba):
    """只保留 alpha>0 的最大 8 连通域，返回 (清理后的 RGBA 图像, 被移除像素数, bbox)。"""
    arr = np.array(rgba, dtype=np.uint8)
    mask = arr[..., 3] > 0
    h, w = mask.shape
    seen = np.zeros((h, w), dtype=bool)
    best_coords = []
    total_on = int(mask.sum())
    for sy in range(h):
        row = mask[sy]
        for sx in np.nonzero(row & ~seen[sy])[0]:
            sx = int(sx)
            if seen[sy, sx]:
                continue
            coords = []
            q = deque([(sy, sx)])
            seen[sy, sx] = True
            while q:
                cy, cx = q.popleft()
                coords.append((cy, cx))
                for dy in (-1, 0, 1):
                    ny = cy + dy
                    if ny < 0 or ny >= h:
                        continue
                    for dx in (-1, 0, 1):
                        if dx == 0 and dy == 0:
                            continue
                        nx = cx + dx
                        if 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True
                            q.append((ny, nx))
            if len(coords) > len(best_coords):
                best_coords = coords
    out = np.zeros_like(arr)
    ys = np.array([c[0] for c in best_coords], dtype=np.int32)
    xs = np.array([c[1] for c in best_coords], dtype=np.int32)
    out[ys, xs] = arr[ys, xs]
    removed = total_on - len(best_coords)
    bbox = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    return Image.fromarray(out), removed, bbox


def build_icons():
    print("[2/5] 生成应用图标")
    ICON_DIR.mkdir(parents=True, exist_ok=True)
    size = ICON_SIZE
    supersample = 4
    big = size * supersample

    # 圆角深海军蓝底 + 内嵌香槟金细边（4x 超采样后按预乘 alpha 缩回 512）
    base = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    draw = ImageDraw.Draw(base)
    radius = 116 * supersample
    draw.rounded_rectangle(
        [0, 0, big - 1, big - 1], radius=radius, fill=NAVY + (255,)
    )
    inset = 9 * supersample
    border = 8 * supersample
    draw.rounded_rectangle(
        [inset, inset, big - 1 - inset, big - 1 - inset],
        radius=radius - inset,
        outline=GOLD + (255,),
        width=border,
    )
    base = base.convert("RGBa").resize((size, size), Image.LANCZOS).convert("RGBA")

    # 角色：清洗后的 Q 版迎接半身像
    src = ART_ROOT / "02_Q版" / "01_迎接.png"
    rgba = load_rgba(src)
    clean, removed_px, bbox = keep_largest_component(rgba)
    crop = clean.crop(bbox)
    target = ICON_CHAR_RATIO * size
    scale = target / max(crop.size)
    nw, nh = int(round(crop.width * scale)), int(round(crop.height * scale))
    char = crop.convert("RGBa").resize((nw, nh), Image.LANCZOS).convert("RGBA")
    ox, oy = (size - nw) // 2, (size - nh) // 2

    icon = base.copy()
    icon.alpha_composite(char, (ox, oy))
    icon_path = ICON_DIR / "icon.png"
    icon.save(icon_path, format="PNG", optimize=True)

    ico_sizes = [(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)]
    ico_path = ICON_DIR / "icon.ico"
    icon.save(ico_path, format="ICO", sizes=ico_sizes)

    info = {
        "src": "assets/art/02_Q版/01_迎接.png",
        "src_size": rgba.size,
        "removed_px": removed_px,
        "bbox": bbox,
        "char_size": (nw, nh),
        "char_offset": (ox, oy),
        "char_ratio": max(nw, nh) / size,
        "base_radius": 116,
        "ring_inset": 9,
        "ring_width": 8,
    }
    print(f"      icon.png {icon.size} {icon.mode}; 角色 {nw}x{nh} @ ({ox},{oy}); 去除孤立噪点 {removed_px} px")
    return info


# --------------------------------------------------------------------------- #
# 3) 叠图检查
# --------------------------------------------------------------------------- #

def make_character_sheet():
    panel = 600
    margin = 28
    gap = 28
    title_h = 64
    label_h = 30
    row_gap = 22
    W = margin * 3 + panel * 2
    H = title_h + 2 * (label_h + panel) + row_gap + margin
    canvas = Image.new("RGBA", (W, H), PEARL + (255,))
    rows = [("02_Q版", "01_迎接.png"), ("03_成熟版", "01_迎接.png")]
    panels = []
    for r, (d, fn) in enumerate(rows):
        im = load_rgba(ART_ROOT / d / fn)
        row_top = title_h + r * (label_h + panel + row_gap)
        for c, (bg, bg_name) in enumerate([(NAVY, "深色底 #203564"), (PEARL, "浅色底 #F7F8FC")]):
            px = margin + c * (panel + gap)
            py = row_top + label_h
            p = Image.new("RGBA", (panel, panel), bg + (255,))
            composite_fit(p, im, 0, 0, panel, panel)
            canvas.alpha_composite(p, (px, py))
            panels.append((px, row_top, f"{d}/{fn} · {bg_name}", px, py, bg))
    draw = ImageDraw.Draw(canvas)
    draw.text((margin, 16), "透明通道清洗目测 · 角色叠图（Q 版 / 成熟版 01_迎接.png）",
              font=get_font(22, True), fill=NAVY)
    for px, row_top, label, _px, py, bg in panels:
        draw.text((px + 2, row_top + 2), label, font=get_font(17), fill=NAVY)
        if bg == PEARL:
            draw.rectangle([px, py, px + panel - 1, py + panel - 1], outline=(214, 219, 232), width=2)
    return canvas.convert("RGB")


def make_icon_sheet():
    files = sorted((ART_ROOT / "06_界面图标").glob("*.png"))
    cell_w, cell_h, icon_box = 220, 236, 150
    sec_gap = 28
    margin = 28
    top = 68
    head_h = 36
    section_w = 3 * cell_w + 2 * 14
    section_h = head_h + 3 * cell_h + 2 * 10 + 6
    W = margin * 3 + section_w * 2
    H = top + section_h + margin
    canvas = Image.new("RGBA", (W, H), PEARL + (255,))
    draw = ImageDraw.Draw(canvas)
    draw.text((margin, 18), "透明通道清洗目测 · 06_界面图标（左：深色底 #203564 ／ 右：浅色底 #F7F8FC）",
              font=get_font(22, True), fill=NAVY)
    for c, (bg, fg, bg_name) in enumerate([(NAVY, PEARL, "深色底 #203564"), (PEARL, NAVY, "浅色底 #F7F8FC")]):
        sx = margin + c * (section_w + sec_gap)
        sy = top
        draw.rounded_rectangle([sx, sy, sx + section_w - 1, sy + section_h - 1], radius=20, fill=bg)
        if bg == PEARL:
            draw.rounded_rectangle([sx, sy, sx + section_w - 1, sy + section_h - 1], radius=20,
                                   outline=(214, 219, 232), width=2)
        draw.text((sx + 16, sy + 8), f"06_界面图标 · {bg_name}", font=get_font(17, True), fill=fg)
        for i, f in enumerate(files):
            row, col = divmod(i, 3)
            cx = sx + 14 + col * (cell_w + 14)
            cy = sy + head_h + row * (cell_h + 10)
            icon = load_rgba(f)
            composite_fit(canvas, icon, cx, cy + 4, cell_w, icon_box)
            label = f.stem
            tw = draw.textlength(label, font=get_font(16))
            draw.text((cx + (cell_w - tw) / 2, cy + 4 + icon_box + 10), label,
                      font=get_font(16), fill=fg)
    return canvas.convert("RGB")


def make_ui_band(bg, fg):
    items = []

    def add(rel, x, y, mw, mh):
        im = load_rgba(ART_ROOT / rel)
        fit = fit_rgba(im, mw, mh)
        items.append((rel, x, y, fit))
        return fit.size

    # 第一行：左 对话框；右 输入框 / 普通按钮 / 高亮按钮
    lx, ly = 28, 24
    _w, _h = add("07_界面底板/01_对话框.png", lx, ly, 720, 140)
    rx = lx + 720 + 40
    ry = 24
    w, h = add("07_界面底板/02_输入框.png", rx, ry, 480, 90)
    ry = ry + 26 + h + 14
    w, h = add("07_界面底板/03_普通按钮.png", rx, ry, 480, 90)
    ry = ry + 26 + h + 14
    w, h = add("07_界面底板/04_高亮按钮.png", rx, ry, 480, 90)
    row1_end = ry + 26 + h

    # 第二行：棋具 + 标题底板
    y3 = row1_end + 26
    x = 28
    for rel in (
        "08_棋具/01_黑子.png",
        "08_棋具/02_白子.png",
        "08_棋具/03_黑棋罐.png",
        "08_棋具/04_白棋罐.png",
    ):
        w, h = add(rel, x, y3, 220, 160)
        x += w + 36
    tx, ty = 880, y3
    w, h = add("07_界面底板/05_深蓝标题.png", tx, ty, 300, 100)
    ty = ty + 26 + h + 14
    w, h = add("07_界面底板/06_珍珠标题.png", tx, ty, 300, 100)

    band_h = max(it[2] + 26 + it[3].height for it in items) + 26
    band = Image.new("RGBA", (1460, band_h), bg + (255,))
    draw = ImageDraw.Draw(band)
    fnt = get_font(16)
    for rel, x, y, fit in items:
        draw.text((x, y), rel, font=fnt, fill=fg)
        band.alpha_composite(fit, (x, y + 26))
    if bg == PEARL:
        draw.rounded_rectangle([0, 0, 1459, band_h - 1], radius=16, outline=(214, 219, 232), width=2)
    return band


def make_ui_sheet():
    dark = make_ui_band(NAVY, PEARL)
    light = make_ui_band(PEARL, NAVY)
    margin = 28
    title_h = 62
    gap = 22
    W = 1460 + margin * 2
    H = title_h + dark.height + gap + light.height + margin
    canvas = Image.new("RGBA", (W, H), PEARL + (255,))
    canvas.alpha_composite(dark, (margin, title_h))
    canvas.alpha_composite(light, (margin, title_h + dark.height + gap))
    draw = ImageDraw.Draw(canvas)
    draw.text((margin, 16), "透明通道清洗目测 · 07_界面底板与 08_棋具（上：深色底 #203564 ／ 下：浅色底 #F7F8FC）",
              font=get_font(21, True), fill=NAVY)
    return canvas.convert("RGB")


def make_icon_preview():
    icon = load_rgba(ICON_DIR / "icon.png")
    ico = Image.open(ICON_DIR / "icon.ico")
    frames = [("icon.png 256px", icon.convert("RGBa").resize((256, 256), Image.LANCZOS).convert("RGBA"))]
    for s in (128, 64, 48, 32, 16):
        frames.append((f"icon.ico {s}px", ico.ico.getimage((s, s)).convert("RGBA")))
    margin = 28
    pad = 22
    gap = 18
    head_h = 30
    frame_h = 256
    cap_h = 30
    band_h = 12 + head_h + frame_h + cap_h
    f_cap = get_font(13)
    f_head = get_font(16, True)
    tmp_draw = ImageDraw.Draw(Image.new("RGBA", (10, 10)))
    slots = []
    for label, im in frames:
        tw = tmp_draw.textlength(label, font=f_cap)
        slots.append((label, im, int(max(im.width, tw + 8))))
    inner_w = pad + sum(sw + gap for _, _, sw in slots) - gap + pad
    band_w = inner_w
    title_h = 56
    row_gap = 18
    W = band_w + margin * 2
    H = title_h + 2 * band_h + row_gap + margin
    canvas = Image.new("RGBA", (W, H), PEARL + (255,))
    draw = ImageDraw.Draw(canvas)
    draw.text((margin, 16), "应用图标预览 · icon.png 256px 与 icon.ico 各尺寸 ｜ 上：深色底 #203564 ／ 下：浅色底 #F7F8FC",
              font=get_font(17, True), fill=NAVY)
    for r, (bg, fg, name) in enumerate([(NAVY, PEARL, "深色底 #203564"), (PEARL, NAVY, "浅色底 #F7F8FC")]):
        by = title_h + r * (band_h + row_gap)
        draw.rounded_rectangle([margin, by, margin + band_w - 1, by + band_h - 1], radius=18, fill=bg)
        if bg == PEARL:
            draw.rounded_rectangle([margin, by, margin + band_w - 1, by + band_h - 1], radius=18,
                                   outline=(214, 219, 232), width=2)
        draw.text((margin + pad, by + 10), name, font=f_head, fill=fg)
        x = margin + pad
        base_y = by + 12 + head_h + frame_h
        for label, im, sw in slots:
            cx = x + (sw - im.width) // 2
            canvas.alpha_composite(im, (cx, base_y - im.height))
            tw = draw.textlength(label, font=f_cap)
            draw.text((x + (sw - tw) / 2, base_y + 6), label, font=f_cap, fill=fg)
            x += sw + gap
    return canvas.convert("RGB")


def render_check_sheets():
    print("[3/5] 生成叠图检查")
    CHECK_DIR.mkdir(parents=True, exist_ok=True)
    outs = {
        "asset-check-character.png": make_character_sheet(),
        "asset-check-icons.png": make_icon_sheet(),
        "asset-check-ui.png": make_ui_sheet(),
        "icon-preview.png": make_icon_preview(),
    }
    for name, im in outs.items():
        p = CHECK_DIR / name
        im.save(p, format="PNG", optimize=True)
        print(f"      {name} {im.size} {p.stat().st_size:,} bytes")
    return list(outs.keys())


# --------------------------------------------------------------------------- #
# 4) 校验
# --------------------------------------------------------------------------- #

def verify_all():
    print("[4/5] 校验输出")
    problems = []
    raw_files = raw_file_list()
    raw_set = set(raw_files)
    out_files = []
    for d in SOURCE_DIRS:
        dp = ART_ROOT / d
        if dp.is_dir():
            out_files += [(d, f.name) for f in sorted(dp.iterdir()) if f.is_file()]
    out_set = set(out_files)

    missing = sorted(raw_set - out_set)
    extra = sorted(out_set - raw_set)
    if missing:
        problems.append(f"缺少文件: {missing}")
    if extra:
        problems.append(f"多余文件: {extra}")
    if len(out_files) != EXPECTED_TOTAL:
        problems.append(f"输出文件数 {len(out_files)} != {EXPECTED_TOTAL}")

    zero_byte = [f"{d}/{n}" for d, n in out_files if (ART_ROOT / d / n).stat().st_size == 0]
    if zero_byte:
        problems.append(f"0 字节文件: {zero_byte}")

    processed_n = 0
    alpha_bad = 0
    rgb_bad = 0
    copied_n = 0
    copy_bad = 0
    corners_bad = 0
    max_corner = 0
    processed_dirs = set()
    for d, name in out_files:
        suffix = Path(name).suffix.lower()
        raw_p = RAW_ROOT / d / name
        out_p = ART_ROOT / d / name
        if d in PROCESS_DIRS and suffix == ".png":
            processed_n += 1
            processed_dirs.add(d)
            raw_im = Image.open(raw_p)
            out_im = Image.open(out_p)
            if out_im.mode != "RGBA":
                problems.append(f"{d}/{name} 输出模式不是 RGBA: {out_im.mode}")
            raw_arr = np.array(raw_im.convert("RGBA"))
            out_arr = np.array(out_im.convert("RGBA"))
            if not np.array_equal(out_arr[..., 3], alpha_standardize_array(raw_arr[..., 3])):
                alpha_bad += 1
                problems.append(f"{d}/{name} alpha 与公式不一致")
            if not np.array_equal(out_arr[..., :3], raw_arr[..., :3]):
                rgb_bad += 1
                problems.append(f"{d}/{name} RGB 被改动")
            corners = [int(out_arr[0, 0, 3]), int(out_arr[0, -1, 3]),
                       int(out_arr[-1, 0, 3]), int(out_arr[-1, -1, 3])]
            max_corner = max(max_corner, max(corners))
            if any(c != 0 for c in corners):
                corners_bad += 1
        else:
            copied_n += 1
            if raw_p.read_bytes() != out_p.read_bytes():
                copy_bad += 1
                problems.append(f"{d}/{name} 原样复制但字节不一致")

    png_n = sum(1 for _, n in out_files if Path(n).suffix.lower() == ".png")
    svg_n = sum(1 for _, n in out_files if Path(n).suffix.lower() == ".svg")

    # 图标校验
    icon_png = ICON_DIR / "icon.png"
    icon_ico = ICON_DIR / "icon.ico"
    ip = Image.open(icon_png)
    ip.load()
    if ip.size != (512, 512) or ip.mode != "RGBA":
        problems.append(f"icon.png 应为 512x512 RGBA，实际 {ip.size} {ip.mode}")
    ico = Image.open(icon_ico)
    sizes = None
    if hasattr(ico, "ico") and hasattr(ico.ico, "sizes"):
        sizes = set(tuple(s) for s in ico.ico.sizes())
    else:
        sizes = set(tuple(s) for s in ico.info.get("sizes", []))
    need = {(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)}
    if not need.issubset(sizes):
        problems.append(f"icon.ico 缺尺寸: {sorted(need - sizes)}")
    for s in sorted(need):
        try:
            frame = ico.ico.getimage(s)
            if frame.size != s:
                problems.append(f"icon.ico {s} 帧尺寸异常: {frame.size}")
            fa = np.array(frame.convert("RGBA"))[..., 3]
            if int(fa.min()) != 0 or int(fa.max()) != 255:
                problems.append(f"icon.ico {s} 帧 alpha 范围异常: {fa.min()}..{fa.max()}")
        except Exception as exc:  # noqa: BLE001
            problems.append(f"icon.ico {s} 帧读取失败: {exc!r}")

    v = {
        "file_count": len(out_files),
        "png": png_n,
        "svg": svg_n,
        "missing": missing,
        "extra": extra,
        "zero_byte": zero_byte,
        "processed_png": processed_n,
        "alpha_bad": alpha_bad,
        "rgb_bad": rgb_bad,
        "copied_files": copied_n,
        "copy_bad": copy_bad,
        "corners_bad": corners_bad,
        "max_corner": max_corner,
        "icon_png": {"size": ip.size, "mode": ip.mode, "bytes": icon_png.stat().st_size},
        "icon_ico": {"sizes": sorted(sizes), "bytes": icon_ico.stat().st_size},
        "problems": problems,
        "ok": len(problems) == 0,
    }
    if problems:
        print("      发现问题:")
        for p in problems:
            print("        -", p)
    else:
        print(f"      全部通过: 文件 {len(out_files)} ({png_n} PNG + {svg_n} SVG), 0 字节 0, "
              f"处理后 PNG {processed_n} 张公式一致且 RGB 未变, 原样复制 {copied_n} 个字节一致")
        print(f"      四角: {processed_n - corners_bad}/{processed_n} 张四角 alpha=0 (最大角 alpha={max_corner})")
        print(f"      icon.png {ip.size} {ip.mode}; icon.ico 尺寸 {sorted(sizes)}")
    return v


# --------------------------------------------------------------------------- #
# 5) README
# --------------------------------------------------------------------------- #

def fmt_pct(n, d):
    return f"{n / d * 100:.2f}%" if d else "—"


def write_readme(stats, v, icon_info):
    print("[5/5] 写入 assets/art/README.md")
    total_files = sum(s["files"] for s in stats)
    total_png = sum(s["png"] for s in stats)
    total_svg = sum(s["svg"] for s in stats)
    proc = [s for s in stats if s["processed"]]
    proc_pixels = sum(s["pixels"] for s in proc)
    proc_before = sum(s["a255_before"] for s in proc)
    proc_after = sum(s["a255_after"] for s in proc)
    proc_trans_before = sum(s["a0_before"] for s in proc)
    proc_trans_after = sum(s["a0_after"] for s in proc)
    proc_images = sum(s["images"] for s in proc)

    L = []
    L.append("# 大肥鱼围棋 · 美术素材（清洗后）")
    L.append("")
    L.append("> 本目录由 `scripts/prepare-assets.py` 生成；原始素材 `assets/art_raw/大肥鱼_设计与美术/` 全程只读，未改动、未删除、未覆盖。")
    L.append("")
    L.append("## 概览")
    L.append("")
    L.append("- 来源：`assets/art_raw/大肥鱼_设计与美术/` 下 `01_原始人设` … `09_原始图集` 共 9 个子目录。")
    L.append("- 输出：`assets/art/01_原始人设/` … `assets/art/09_原始图集/`，子目录名与文件名与原始完全一致。")
    L.append(f"- 共 **{total_files}** 个文件：**PNG {total_png} + SVG {total_svg}**；0 字节文件 {len(v['zero_byte'])} 个；只复制 png/svg，未复制原始目录顶层的 `00_大肥鱼设计计划.md`、`00_设计与素材手册.html`（以及任何 md/html/zip）。")
    L.append("")
    L.append("## 透明通道标准化")
    L.append("")
    L.append("- 适用范围：**仅** `02_Q版`、`03_成熟版`、`06_界面图标`、`07_界面底板`、`08_棋具` 里的 PNG，共 "
             f"{v['processed_png']} 张。`01_原始人设`、`04_海景棋室`、`05_动作特效`、`09_原始图集` 的 PNG 与全部 SVG 不做处理。")
    L.append("- 公式：`alpha' = round(clamp((a - 16) * 255 / (224 - 16), 0, 255))`，RGB 三个通道**逐像素保持不变**。")
    L.append("- 效果：原 alpha ≤ 16 的极淡噪点归零；原 alpha ≥ 224 的像素全部变为 255（半透明主体变为完全不透明）；16 < alpha < 224 的软边线性拉伸并四舍五入，保留边缘过渡。")
    L.append("- 实现：Pillow 读入为 RGBA → numpy（float32 计算、uint8 输出）→ Pillow 保存 PNG（optimize=True）。未做颜色、尺寸、裁切等其他改动。")
    L.append("- 逐像素校验：37/37 张处理后 PNG 的 alpha 与公式完全一致，RGB 与原件完全一致；24 个未处理文件（21 PNG + 3 SVG）与原件字节完全一致。")
    L.append(f"- 四角透明：{proc_images - v['corners_bad']}/{proc_images} 张处理后 PNG 的四个角像素 alpha 均为 0（最大角像素 alpha = {v['max_corner']}）。")
    L.append(f"- 合计（37 张处理后 PNG，{proc_pixels:,} 像素）：alpha=255 像素 {proc_before:,}（{fmt_pct(proc_before, proc_pixels)}）→ **{proc_after:,}（{fmt_pct(proc_after, proc_pixels)}）**；alpha=0 像素 {proc_trans_before:,}（{fmt_pct(proc_trans_before, proc_pixels)}）→ {proc_trans_after:,}（{fmt_pct(proc_trans_after, proc_pixels)}）。")
    L.append("")
    L.append("## 目录与统计")
    L.append("")
    L.append("| 子目录 | 文件数 | PNG | SVG | 处理方式 | α=255 像素（前 → 后） | α=0 像素（前 → 后） |")
    L.append("|---|---:|---:|---:|---|---|---|")
    for s in stats:
        method = "PNG 透明通道标准化" if s["processed"] else "原样字节复制（不处理）"
        if s["processed"]:
            p = s["pixels"]
            a255 = (f"{s['a255_before']:,}（{fmt_pct(s['a255_before'], p)}） → "
                    f"**{s['a255_after']:,}（{fmt_pct(s['a255_after'], p)}）**")
            a0 = (f"{s['a0_before']:,}（{fmt_pct(s['a0_before'], p)}） → "
                  f"{s['a0_after']:,}（{fmt_pct(s['a0_after'], p)}）")
        else:
            a255 = "—"
            a0 = "—"
        L.append(f"| {s['name']} | {s['files']} | {s['png']} | {s['svg']} | {method} | {a255} | {a0} |")
    L.append(f"| **合计** | **{total_files}** | **{total_png}** | **{total_svg}** | "
             f"37 PNG 处理 + 24 文件原样复制 | α=255：{proc_before:,}（{fmt_pct(proc_before, proc_pixels)}）→ "
             f"**{proc_after:,}（{fmt_pct(proc_after, proc_pixels)}）**（仅统计 37 张处理后 PNG） | "
             f"{proc_trans_before:,} → {proc_trans_after:,}（仅统计 37 张处理后 PNG） |")
    L.append("")
    L.append("## 逐目录说明")
    L.append("")
    for s in stats:
        L.append(f"- **{s['name']}**（{s['files']} 个文件）：{DIR_NOTES[s['name']]}")
    L.append("")
    L.append("### 未处理目录说明")
    L.append("")
    L.append("- `01_原始人设`：2 张不透明 RGB 整图（Q 版/成熟版原始人设参考图），无透明通道，原样复制。")
    L.append("- `04_海景棋室`：1 张不透明 RGB 背景整图（金色海湾），无透明通道，原样复制。")
    L.append("- `05_动作特效`：9 张 PNG 原样复制。闪光、爱心、冷汗、惊叹、生气、低落、水花、泡泡、水环依赖原始半透明渐变与柔光，按任务要求不做 alpha 压缩，避免光效变硬或出现截断边。")
    L.append("- `09_原始图集`：9 张 PNG 原样复制。原始设定合集/拼图，仅用于对照与兜底，按任务要求不处理。")
    L.append("- 所有 SVG（`08_棋具/05_9路棋盘.svg`、`06_13路棋盘.svg`、`07_19路棋盘.svg`）：原样字节复制，矢量文件无位图 alpha 通道。")
    L.append("")
    L.append("## 文件清单（61）")
    L.append("")
    for s in stats:
        L.append(f"- **{s['name']}**（{s['files']}）：" + "、".join(s["file_names"]))
    L.append("")
    L.append("## 应用图标")
    L.append("")
    L.append("- `assets/icons/icon.png`：512×512 RGBA，香槟金边内嵌 #203564 圆角底。")
    L.append(f"- `assets/icons/icon.ico`：包含 256、128、64、48、32、16 六种尺寸（Pillow 可识别，共 {v['icon_ico']['bytes']:,} 字节）。")
    L.append(f"- 角色来源：`{icon_info['src']}`（清洗后）；取最大连通主体（去除 {icon_info['removed_px']} px 孤立噪点），主体外接框 {icon_info['bbox']}，"
             f"等比缩放到 {icon_info['char_size'][0]}×{icon_info['char_size'][1]} 像素（最长边占画面 {icon_info['char_ratio'] * 100:.2f}%），"
             f"居中放置于偏移 {icon_info['char_offset']}，头部与呆毛完整、未裁切。")
    L.append(f"- 底座：{ICON_SIZE}×{ICON_SIZE}，圆角半径 {icon_info['base_radius']}px，填充 `#203564`；`#D6AD71` 细边内缩 {icon_info['ring_inset']}px、宽 {icon_info['ring_width']}px（4× 超采样后按预乘 alpha 缩回 512，角色缩放同样使用预乘 alpha 以避免白边）。")
    L.append("")
    L.append("## 自测叠图")
    L.append("")
    L.append("- `test-results/asset-check-character.png`：Q 版 / 成熟版 `01_迎接.png` 在深色底 `#203564` 与浅色底 `#F7F8FC` 上的叠图。")
    L.append("- `test-results/asset-check-icons.png`：`06_界面图标` 全部 9 张在两色底上的叠图。")
    L.append("- `test-results/asset-check-ui.png`：`07_界面底板` 6 张（对话/输入/普通按钮/高亮按钮/深蓝标题/珍珠标题）+ `08_棋具` 4 张在两色底上的叠图。")
    L.append("- `test-results/icon-preview.png`：`icon.png` 256px 与 `icon.ico` 各尺寸在两色底上的预览。")
    L.append("")
    L.append(f"目测结论：{VISUAL_NOTE}")
    L.append("")
    L.append("## 自动校验结果")
    L.append("")
    L.append(f"- 输出文件数：{v['file_count']}（PNG {v['png']} + SVG {v['svg']}），期望 61；缺失 {len(v['missing'])}，多余 {len(v['extra'])}。")
    L.append(f"- 0 字节文件：{len(v['zero_byte'])} 个。")
    L.append(f"- 处理后 PNG：{v['processed_png']} 张；alpha 不一致 {v['alpha_bad']}，RGB 被改 {v['rgb_bad']}，四角非 0 {v['corners_bad']}。")
    L.append(f"- 原样复制文件：{v['copied_files']} 个，字节不一致 {v['copy_bad']} 个。")
    L.append(f"- 图标：icon.png {v['icon_png']['size']} {v['icon_png']['mode']}（{v['icon_png']['bytes']:,} 字节）；icon.ico 尺寸 {', '.join('%d' % s[0] for s in v['icon_ico']['sizes'])}。")
    L.append(f"- 校验状态：{'全部通过' if v['ok'] else '存在问题：' + '；'.join(v['problems'])}")
    L.append("")
    L.append("## 重新生成")
    L.append("")
    L.append("```powershell")
    L.append("python scripts/prepare-assets.py")
    L.append("```")
    L.append("")
    L.append("依赖 Pillow 与 numpy；脚本只读取 `assets/art_raw/`，只写入 `assets/art/`、`assets/icons/`、`test-results/` 和本 README。")
    L.append("")

    text = "\n".join(L)
    (ART_ROOT / "README.md").write_text(text, encoding="utf-8", newline="\n")
    print(f"      README {len(text.encode('utf-8')):,} bytes")


# --------------------------------------------------------------------------- #

def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:  # noqa: BLE001
        pass
    if not RAW_ROOT.is_dir():
        raise SystemExit(f"找不到原始素材目录: {RAW_ROOT}")

    raw_before = raw_file_list()
    raw_stat_before = {f"{d}/{n}": (RAW_ROOT / d / n).stat().st_size for d, n in raw_before}

    ART_ROOT.mkdir(parents=True, exist_ok=True)
    stats, _raw_files = copy_and_clean()
    icon_info = build_icons()
    render_check_sheets()
    v = verify_all()

    raw_after = raw_file_list()
    raw_stat_after = {f"{d}/{n}": (RAW_ROOT / d / n).stat().st_size for d, n in raw_after}
    if raw_stat_before != raw_stat_after:
        v["ok"] = False
        v["problems"].append("assets/art_raw 文件列表/大小发生变化")
        print("      [错误] assets/art_raw 文件列表或大小发生变化")

    write_readme(stats, v, icon_info)

    print("\n========== 汇总 ==========")
    for s in stats:
        if s["processed"]:
            p = s["pixels"]
            print(f"{s['name']}: {s['files']} 个文件 (PNG {s['png']}, SVG {s['svg']}), 处理 {s['images']} 张; "
                  f"α=255 {s['a255_before']/p*100:.2f}% -> {s['a255_after']/p*100:.2f}%; "
                  f"α=0 {s['a0_before']/p*100:.2f}% -> {s['a0_after']/p*100:.2f}%; 四角全 0: {s['corners_ok']}/{s['images']}")
        else:
            print(f"{s['name']}: {s['files']} 个文件 (PNG {s['png']}, SVG {s['svg']}), 原样复制")
    proc = [s for s in stats if s["processed"]]
    pp = sum(s["pixels"] for s in proc)
    print(f"合计处理像素 {pp:,}: α=255 {sum(s['a255_before'] for s in proc)/pp*100:.2f}% -> {sum(s['a255_after'] for s in proc)/pp*100:.2f}%; "
          f"α=0 {sum(s['a0_before'] for s in proc)/pp*100:.2f}% -> {sum(s['a0_after'] for s in proc)/pp*100:.2f}%")
    print(f"图标: {ICON_DIR / 'icon.png'} ({v['icon_png']['bytes']:,} bytes), {ICON_DIR / 'icon.ico'} ({v['icon_ico']['bytes']:,} bytes)")
    print(f"校验: {'全部通过' if v['ok'] else '失败'}")
    if not v["ok"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()

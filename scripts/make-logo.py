#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
大肥鱼GO v0.2 — 开屏 / 页头小 logo（assets/icons/logo-face.png）

从清洗后的 assets/art/02_Q版/01_迎接.png 取「头部 + 上半身」方形裁切（含呆毛与两侧耳鳍），
只保留最大连通主体（去掉 1px 孤立噪点），按预乘 alpha 缩放到 512×512 透明背景 PNG。

- 裁切：源图 627×627，取 x∈[68,596)、y∈[0,528) 的 528×528 方形（水平覆盖耳鳍 x=80–589，
  顶部覆盖呆毛 y=7），输出 512×512。
- 用法: python scripts/make-logo.py
依赖 Pillow、numpy；只读 assets/art，只写 assets/icons/logo-face.png（不改 icon.png / icon.ico）。
"""

from __future__ import annotations

import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "art" / "02_Q版" / "01_迎接.png"
DST = ROOT / "assets" / "icons" / "logo-face.png"
CROP_X0, CROP_Y0, CROP_SIZE, OUT_SIZE = 68, 0, 528, 512


def keep_largest_component(rgba):
    arr = np.array(rgba, dtype=np.uint8)
    mask = arr[..., 3] > 0
    h, w = mask.shape
    seen = np.zeros((h, w), dtype=bool)
    best = []
    for sy in range(h):
        for sx in np.nonzero(mask[sy] & ~seen[sy])[0]:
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
            if len(coords) > len(best):
                best = coords
    out = np.zeros_like(arr)
    ys = np.array([c[0] for c in best], dtype=np.int32)
    xs = np.array([c[1] for c in best], dtype=np.int32)
    out[ys, xs] = arr[ys, xs]
    removed = int(mask.sum()) - len(best)
    return Image.fromarray(out), removed


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:  # noqa: BLE001
        pass
    if not SRC.is_file():
        raise SystemExit(f"缺少源图: {SRC}")
    rgba = Image.open(SRC).convert("RGBA")
    clean, removed = keep_largest_component(rgba)
    box = (CROP_X0, CROP_Y0, CROP_X0 + CROP_SIZE, CROP_Y0 + CROP_SIZE)
    crop = clean.crop(box)
    out = crop.convert("RGBa").resize((OUT_SIZE, OUT_SIZE), Image.LANCZOS).convert("RGBA")
    DST.parent.mkdir(parents=True, exist_ok=True)
    out.save(DST, format="PNG", optimize=True)

    arr = np.array(out)
    a = arr[..., 3]
    ys, xs = np.nonzero(a > 0)
    print(f"logo-face.png: {out.size} {out.mode} {DST.stat().st_size:,} bytes (去除孤立噪点 {removed} px)")
    print(f"  裁切源区域: {box} ({CROP_SIZE}×{CROP_SIZE})")
    print(f"  内容 bbox: ({xs.min()},{ys.min()})-({xs.max()+1},{ys.max()+1}); 四角 alpha = "
          f"{[int(a[0,0]), int(a[0,-1]), int(a[-1,0]), int(a[-1,-1])]}; 透明像素占比 {(a==0).mean()*100:.1f}%")


if __name__ == "__main__":
    main()

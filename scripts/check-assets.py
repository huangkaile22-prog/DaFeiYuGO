#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
大肥鱼GO v0.2 — 资产自检脚本（simple任务执行员）

校验 assets/themes、assets/fonts、assets/sounds、assets/icons/logo-face.png：
  - 主题：index.json 结构 / 6 个主题 / 路径相对 src/renderer 存在 / 图片可读+尺寸 / 许可与署名文件 / 体积
  - 字体：TTF 头（00 01 00 00 或 OTTO）/ 大小 / Pillow FreeType 可加载并渲染中文 / OFL 许可文本
  - 声音（v0.3）：manifest.json 引用文件全部存在 / WAV 头 RIFF+WAVE / PCM 16-bit mono / 时长 / 非静音；
    effects 10 键（含 uiOption）、voices 8 类（用户提供的 8 个反应语音）、旧 SAPI 合成语音已移除、
    仅允许文档声明的备用文件（stone-source.wav / voice-fear-*.wav）不被 manifest 引用
  - logo：透明方图 256 或 512、可读
用法: python scripts/check-assets.py   （全部通过退出码 0，否则 1）
"""

from __future__ import annotations

import json
import sys
import wave
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
THEMES = ROOT / "assets" / "themes"
FONTS = ROOT / "assets" / "fonts"
SOUNDS = ROOT / "assets" / "sounds"
ICONS = ROOT / "assets" / "icons"
RENDERER = ROOT / "src" / "renderer"

problems = []
infos = []


def ok(msg):
    infos.append(msg)
    print("  [OK] " + msg)


def bad(msg):
    problems.append(msg)
    print("  [FAIL] " + msg)


def check(cond, ok_msg, bad_msg):
    if cond:
        ok(ok_msg)
    else:
        bad(bad_msg)
    return cond


def hex_color(s):
    if not isinstance(s, str) or len(s) != 7 or not s.startswith("#"):
        return False
    try:
        int(s[1:], 16)
        return True
    except ValueError:
        return False


# --------------------------------------------------------------------------- #
def check_themes():
    print("\n== 主题 assets/themes ==")
    idx_p = THEMES / "index.json"
    if not check(idx_p.is_file(), f"index.json 存在 ({idx_p.stat().st_size if idx_p.is_file() else 0:,} bytes)", "缺少 index.json"):
        return
    try:
        data = json.loads(idx_p.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        bad(f"index.json 解析失败: {exc!r}")
        return
    themes = data.get("themes")
    if not check(isinstance(themes, list), f"index.json 含 themes 数组（{len(themes) if isinstance(themes, list) else 0} 项）", "themes 不是数组"):
        return
    ids = [t.get("id") for t in themes]
    need_ids = ["classic", "woodstone", "cartoon", "subdued", "baduktv", "happy-stones"]
    check(all(i in ids for i in need_ids), f"主题 id 齐全: {ids}", f"缺少主题: {[i for i in need_ids if i not in ids]}")
    check(len(themes) >= 6, f"主题数 = {len(themes)}（classic + 5 texture）", f"主题数不足: {len(themes)}")

    img_total = 0
    for t in themes:
        tid = t.get("id", "?")
        for key in ("name", "author", "license", "kind", "blackStone", "whiteStone", "lineColor", "backgroundColor", "source"):
            if key not in t:
                bad(f"{tid} 缺少字段 {key}")
        check(hex_color(t.get("lineColor", "")), f"{tid} lineColor={t.get('lineColor')}", f"{tid} lineColor 非法: {t.get('lineColor')!r}")
        check(hex_color(t.get("backgroundColor", "")), f"{tid} backgroundColor={t.get('backgroundColor')}", f"{tid} backgroundColor 非法: {t.get('backgroundColor')!r}")

        def resolve(rel):
            return (RENDERER / rel).resolve()

        if t.get("kind") == "svg":
            boards = t.get("boards") or {}
            check(set(boards.keys()) >= {"9", "13", "19"}, f"{tid} boards 含 9/13/19", f"{tid} boards 不全: {list(boards.keys())}")
            for k, rel in boards.items():
                p = resolve(rel)
                check(p.is_file() and p.stat().st_size > 0, f"{tid} boards[{k}] -> {rel} ({p.stat().st_size if p.is_file() else 0:,} bytes)", f"{tid} 棋盘 SVG 缺失: {rel} -> {p}")
            for key in ("blackStone", "whiteStone"):
                p = resolve(t.get(key, ""))
                check(p.is_file() and p.stat().st_size > 0, f"{tid} {key} -> {t.get(key)}", f"{tid} {key} 缺失: {t.get(key)}")
            continue

        if t.get("kind") != "texture":
            bad(f"{tid} kind 非 svg/texture: {t.get('kind')!r}")
            continue
        # 纹理主题
        for key in ("board", "blackStone", "whiteStone"):
            rel = t.get(key, "")
            if not check(isinstance(rel, str) and rel.startswith("../../assets/"), f"{tid} {key} 路径格式 {rel}", f"{tid} {key} 路径格式错误: {rel!r}"):
                continue
            p = resolve(rel)
            if not p.is_file():
                bad(f"{tid} {key} 文件不存在: {p}")
                continue
            try:
                im = Image.open(p)
                im.load()
            except Exception as exc:  # noqa: BLE001
                bad(f"{tid} {key} 图片无法读取: {exc!r}")
                continue
            size = p.stat().st_size
            img_total += size
            if key == "board":
                ok_msg = f"{tid} board {im.size} {im.mode} {size/1024:.0f} KB"
                good = im.width == im.height and im.width >= 800 and im.mode in ("RGB", "RGBA") and size <= 2 * 1024 * 1024
                check(good, ok_msg, f"{tid} board 不合规: {im.size} {im.mode} {size} bytes（需正方形 ≥800 且 ≤2MB）")
                if im.mode == "RGBA":
                    a = np.array(im)[..., 3]
                    check(int(a.min()) == 255, f"{tid} board 全不透明", f"{tid} board 含透明像素（min alpha={int(a.min())}）")
            else:
                arr = np.array(im.convert("RGBA"))
                a = arr[..., 3]
                ys, xs = np.nonzero(a >= 128)
                centered = False
                if len(xs):
                    cx, cy = (xs.min() + xs.max()) / 2.0, (ys.min() + ys.max()) / 2.0
                    centered = abs(cx - im.width / 2) <= im.width * 0.08 and abs(cy - im.height / 2) <= im.height * 0.08
                good = (im.width == im.height and im.width <= 512 and im.mode == "RGBA"
                        and int(a.min()) == 0 and int(a.max()) == 255 and centered)
                check(good, f"{tid} {key} {im.size} RGBA {size/1024:.0f} KB 主体居中，透明/不透明像素齐全",
                      f"{tid} {key} 不合规: {im.size} {im.mode} alpha {int(a.min())}..{int(a.max())} centered={centered}")
        lic = THEMES / tid / "LICENSE.txt"
        check(lic.is_file() and lic.stat().st_size > 50, f"{tid} LICENSE.txt 存在 ({lic.stat().st_size if lic.is_file() else 0:,} bytes)", f"{tid} 缺少 LICENSE.txt")

    check(img_total < 15 * 1024 * 1024, f"主题图片总体积 {img_total/1024/1024:.2f} MB < 15 MB", f"主题图片总体积超限: {img_total/1024/1024:.2f} MB")
    for name in ("ATTRIBUTION.md", "README.md"):
        p = THEMES / name
        check(p.is_file() and p.stat().st_size > 200, f"assets/themes/{name} 存在 ({p.stat().st_size if p.is_file() else 0:,} bytes)", f"缺少 assets/themes/{name}")
    # 未使用的 photorealistic 说明
    att = (THEMES / "ATTRIBUTION.md").read_text(encoding="utf-8") if (THEMES / "ATTRIBUTION.md").is_file() else ""
    check("geovens" in att and "MIT" in att, "ATTRIBUTION.md 含 geovens 署名要求与 MIT 许可说明", "ATTRIBUTION.md 缺少署名/许可信息")


# --------------------------------------------------------------------------- #
def check_fonts():
    print("\n== 字体 assets/fonts ==")
    expected = {
        "LXGWWenKai-Regular.ttf": (15_000_000, "LXGW WenKai"),
        "LXGWWenKai-Bold.ttf": (15_000_000, "LXGW WenKai"),
        "MaShanZheng-Regular.ttf": (1_000_000, "Ma Shan Zheng"),
    }
    for name, (min_bytes, family) in expected.items():
        p = FONTS / name
        if not check(p.is_file(), f"{name} 存在", f"缺少字体 {name}"):
            continue
        size = p.stat().st_size
        head = p.read_bytes()[:4]
        check(head in (b"\x00\x01\x00\x00", b"OTTO"), f"{name} TTF 头 = {head.hex()}", f"{name} 字体头异常: {head!r}")
        check(size >= min_bytes, f"{name} 大小 {size:,} bytes", f"{name} 文件过小: {size}")
        try:
            ft = ImageFont.truetype(str(p), 30)
            fam, style = ft.getname()
            im = Image.new("L", (420, 64), 255)
            ImageDraw.Draw(im).text((4, 4), "大肥鱼GO 棋 嘿 嗯", font=ft, fill=0)
            ink = int((np.array(im) < 128).sum())
            good = family.lower() in (fam or "").lower() and ink > 100
            check(good, f"{name} FreeType 可加载: family='{fam}', style='{style}', 中文样例墨迹 {ink} px", f"{name} 加载/渲染异常: family={fam!r} style={style!r} ink={ink}")
        except Exception as exc:  # noqa: BLE001
            bad(f"{name} Pillow/FreeType 加载失败: {exc!r}")
    for lic, kw in (("OFL-LXGWWenKai.txt", "LXGW"), ("OFL-MaShanZheng.txt", "Ma Shan Zheng")):
        p = FONTS / lic
        if not check(p.is_file() and p.stat().st_size > 2000, f"{lic} 存在 ({p.stat().st_size if p.is_file() else 0:,} bytes)", f"缺少许可文本 {lic}"):
            continue
        text = p.read_text(encoding="utf-8", errors="replace")
        check("SIL OPEN FONT LICENSE" in text.upper(), f"{lic} 为 OFL 文本", f"{lic} 不是 OFL 文本")
    p = FONTS / "README.md"
    check(p.is_file(), f"assets/fonts/README.md 存在 ({p.stat().st_size if p.is_file() else 0:,} bytes)", "缺少 assets/fonts/README.md")


# --------------------------------------------------------------------------- #
def read_wav(p):
    with wave.open(str(p), "rb") as w:
        ch = w.getnchannels()
        sw = w.getsampwidth()
        sr = w.getframerate()
        n = w.getnframes()
        comp = w.getcomptype()
        raw = w.readframes(n)
    x = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
    return ch, sw, sr, n, comp, x


def check_sounds():
    print("\n== 声音 assets/sounds（v0.7.2：CC0 语音/按键音替换，落子声保留）==")
    mp = SOUNDS / "manifest.json"
    if not check(mp.is_file(), f"manifest.json 存在 ({mp.stat().st_size if mp.is_file() else 0:,} bytes)", "缺少 manifest.json"):
        return
    try:
        man = json.loads(mp.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        bad(f"manifest.json 解析失败: {exc!r}")
        return
    effects = man.get("effects", {})
    voices = man.get("voices", {})
    voices_mature = man.get("voicesMature", {})
    need_eff = {
        "stoneBlack": "stone-black.wav", "stoneWhite": "stone-white.wav", "capture": "capture.wav",
        "uiClick": "button-ui-click.mp3", "uiOption": "button-crisp-tap.mp3", "uiOpen": "button-toggle-on.mp3",
        "undo": "button-toggle-off.mp3", "notify": "button-deep-press.mp3",
        "thinkingCue": "cue-thinking-soft.mp3", "wrong": "voice-q-sigh.mp3", "wrongMature": "voice-m-sigh.mp3",
        "win": "win.wav", "lose": "lose.wav",
    }
    check(effects == need_eff, f"effects 键与文件名符合 v0.7.2 审核修订（{len(effects)} 项，含 thinkingCue/wrong/wrongMature）", f"effects 与 v0.7.2 审核修订不一致: {effects}")
    check(man.get("version") == "0.7.2", "manifest.version 为 0.7.2", f"manifest.version 不是 0.7.2: {man.get('version')}")
    need_voice_keys = ["greeting", "happy", "smirk", "coquettish", "surprised", "pout", "thinking", "holding"]
    check(set(voices.keys()) == set(need_voice_keys), "voices（Q 版）8 个情绪键齐全", f"voices 键不匹配: {list(voices.keys())}")
    check(set(voices_mature.keys()) == set(need_voice_keys), "voicesMature（成熟版）8 个情绪键齐全", f"voicesMature 键不匹配: {list(voices_mature.keys())}")

    def mp3_ok(p):
        b = p.read_bytes()
        return len(b) > 800 and (b[:3] == b"ID3" or (len(b) > 2 and b[0] == 0xFF and (b[1] & 0xE0) == 0xE0))

    referenced = set()
    eff_total = 0.0
    mp3_effects = 0
    for key, fname in effects.items():
        p = SOUNDS / fname
        referenced.add(fname)
        if not p.is_file():
            bad(f"effect {key} 文件缺失: {fname}")
            continue
        if fname.endswith(".mp3"):
            good = mp3_ok(p)
            mp3_effects += 1
            check(good, f"{fname} MP3 存在（{p.stat().st_size:,} bytes；CC0 按钮音）", f"effect {fname} 不是有效 MP3")
            continue
        head = p.read_bytes()[:12]
        riff_ok = head[:4] == b"RIFF" and head[8:12] == b"WAVE"
        try:
            ch, sw, sr, n, comp, x = read_wav(p)
        except Exception as exc:  # noqa: BLE001
            bad(f"effect {fname} WAV 读取失败: {exc!r}")
            continue
        dur = n / sr
        peak = float(np.abs(x).max()) if len(x) else 0.0
        rms = float(np.sqrt(np.mean(x ** 2))) if len(x) else 0.0
        eff_total += dur
        good = riff_ok and comp == "NONE" and ch == 1 and sw == 2 and sr in (44100, 32000) and 0.05 <= dur <= 0.6 and peak > 0.05 and rms > 0.003
        check(good, f"{fname} RIFF/WAVE PCM {sr}Hz {sw*8}bit {ch}ch {dur:.3f}s peak={20*np.log10(peak+1e-12):.1f}dB rms={20*np.log10(rms+1e-12):.1f}dB",
              f"effect {fname} 不合规: riff={riff_ok} {sr}Hz {sw*8}bit {ch}ch {dur:.3f}s peak={peak:.4f} rms={rms:.5f}")

    voice_files = 0
    vmin, vmax = 9.0, 0.0
    for label, table in (("voices", voices), ("voicesMature", voices_mature)):
        for key in need_voice_keys:
            lst = table.get(key, [])
            extra_note = "（Q 版）" if label == "voices" else "（成熟版）"
            check(1 <= len(lst) <= 3, f"{label}[{key}] 有 {len(lst)} 个变体{extra_note}", f"{label}[{key}] 变体数量不在 1–3: {lst}")
            for fname in lst:
                p = SOUNDS / fname
                referenced.add(fname)
                if not p.is_file():
                    bad(f"{label}[{key}] 文件缺失: {fname}")
                    continue
                dur_ok = mp3_ok(p)
                thinking_cue = (key == "thinking" and fname == "cue-thinking-soft.mp3")
                voice_name = fname.startswith(("voice-q-", "voice-m-")) or thinking_cue
                good = fname.endswith(".mp3") and dur_ok and voice_name
                if good:
                    voice_files += 1
                check(good, f"{fname} MP3 存在（{p.stat().st_size:,} bytes；{label}[{key}]）", f"{label}[{key}] 文件不合规: {fname}")

    audio_on_disk = {p.name for p in SOUNDS.iterdir() if p.is_file() and p.suffix.lower() in (".wav", ".mp3")}
    known_extras = {"stone-source.wav"}
    extra = sorted(audio_on_disk - referenced - known_extras)
    missing = sorted(referenced - audio_on_disk)
    check(not missing, "manifest 引用的音频全部存在", f"manifest 引用了不存在的文件: {missing}")
    check(not extra, f"目录中只有 manifest 引用音频与声明备用文件（共 {len(audio_on_disk)} 个音频；备用 {len(known_extras)} 个）", f"存在未声明且未被 manifest 引用的音频: {extra}")
    check(known_extras <= audio_on_disk, f"备用文件存在: {sorted(known_extras)}", f"缺少备用文件: {sorted(known_extras - audio_on_disk)}")
    old_voice = sorted(p.name for p in SOUNDS.glob("voice-*.wav"))
    check(not old_voice, "旧 v0.3 女性语音（voice-*.wav，含备用 fear）已全部移除", f"仍存在旧女性语音: {old_voice}")
    old_ui = [n for n in ("ui-click.wav", "ui-option.wav", "ui-open.wav", "undo.wav", "notify.wav") if (SOUNDS / n).exists()]
    check(not old_ui, "旧合成按键/流程音 WAV 已移除并替换为 CC0 按钮音", f"仍存在旧合成按键音: {old_ui}")
    check((SOUNDS / "cue-thinking-soft.mp3").is_file(), "审核修订：思考提示 cue-thinking-soft.mp3 存在（25 按钮・玻璃悬停）", "缺少 cue-thinking-soft.mp3")
    check(not (SOUNDS / "voice-m-hmm.mp3").exists(), "审核修订：未再引用的 voice-m-hmm.mp3 已移除", "仍存在未引用的 voice-m-hmm.mp3")
    check((SOUNDS / "stone-black.wav").is_file() and (SOUNDS / "stone-white.wav").is_file(), "落子声 stone-black/white.wav 保留", "落子声缺失")
    voice_set = {v for table in (voices, voices_mature) for lst in table.values() for v in lst}
    allowed_voice = {n for n in voice_set if n.endswith(".mp3") and (n.startswith(("voice-q-", "voice-m-")) or n == "cue-thinking-soft.mp3")}
    check(allowed_voice == voice_set, "voices/voicesMature 只引用新 CC0 语音与审核修订思考提示", f"语音清单含非预期文件: {sorted(voice_set - allowed_voice)}")
    check(voices.get("thinking") == ["cue-thinking-soft.mp3"] and voices_mature.get("thinking") == ["cue-thinking-soft.mp3"], "Q/成熟两套 thinking 均改用 cue-thinking-soft.mp3（不再用 Hmm/Oh/Ah 人声）", f"thinking 映射未替换: Q={voices.get('thinking')} M={voices_mature.get('thinking')}")
    check(effects.get("wrong") == "voice-q-sigh.mp3" and effects.get("wrongMature") == "voice-m-sigh.mp3", "死活题错着提示音：Q 版/成熟版分别复用叹气语音", f"wrong 映射异常: {effects.get('wrong')} / {effects.get('wrongMature')}")
    zero = [p.name for p in SOUNDS.iterdir() if p.is_file() and p.stat().st_size == 0]
    check(not zero, "assets/sounds 无 0 字节文件", f"0 字节文件: {zero}")
    print(f"  [统计] 音效 {len(effects)} 个（保留 WAV {len(effects) - mp3_effects} 个 / 新 MP3 {mp3_effects} 个，保留 WAV 总时长 {eff_total:.2f}s）；语音 {voice_files} 个（Q 版 + 成熟版），均为新 CC0 MP3")

    rp = SOUNDS / "README.md"
    check(rp.is_file() and rp.stat().st_size > 500, f"assets/sounds/README.md 存在 ({rp.stat().st_size if rp.is_file() else 0:,} bytes)", "缺少 assets/sounds/README.md")
    if rp.is_file():
        rt = rp.read_text(encoding="utf-8", errors="replace")
        for kw in ("v0.7.2", "ATTRIBUTION-v0.7.2.md", "CC0 1.0", "落子声", "voicesMature"):
            check(kw in rt, f"README.md 含 {kw}", f"README.md 缺少 {kw} 说明")
    ap2 = SOUNDS / "ATTRIBUTION-v0.7.2.md"
    if check(ap2.is_file() and ap2.stat().st_size > 300, f"ATTRIBUTION-v0.7.2.md 存在 ({ap2.stat().st_size if ap2.is_file() else 0:,} bytes)", "缺少 ATTRIBUTION-v0.7.2.md"):
        at2 = ap2.read_text(encoding="utf-8", errors="replace")
        for kw in ("Freesound", "Creative Commons 0", "CC0 1.0", "s/862451", "s/878236", "s/878244", "s/878243", "s/878235"):
            check(kw in at2, f"ATTRIBUTION-v0.7.2.md 含 {kw}", f"ATTRIBUTION-v0.7.2.md 缺少 {kw}")
    ap3 = SOUNDS / "ATTRIBUTION-v0.3.md"
    if check(ap3.is_file() and ap3.stat().st_size > 300, f"ATTRIBUTION-v0.3.md 历史文件存在 ({ap3.stat().st_size if ap3.is_file() else 0:,} bytes)", "缺少 ATTRIBUTION-v0.3.md"):
        at3 = ap3.read_text(encoding="utf-8", errors="replace")
        for kw in ("Pocket Sound", "pocket-se.info/archives/1664/", "ポケットサウンド", "单独再分发", "仅随本项目"):
            check(kw in at3, f"ATTRIBUTION-v0.3.md 含 {kw}", f"ATTRIBUTION-v0.3.md 缺少 {kw}")
        check("v0.7.2" in at3 and "移除" in at3, "ATTRIBUTION-v0.3.md 已注明 v0.7.2 移除旧语音/按键音", "ATTRIBUTION-v0.3.md 缺少 v0.7.2 历史说明")


# --------------------------------------------------------------------------- #
def check_logo():
    print("\n== 开屏 logo 与既有图标 ==")
    p = ICONS / "logo-face.png"
    if not check(p.is_file(), f"logo-face.png 存在 ({p.stat().st_size if p.is_file() else 0:,} bytes)", "缺少 assets/icons/logo-face.png"):
        return
    try:
        im = Image.open(p)
        im.load()
        arr = np.array(im.convert("RGBA"))
        a = arr[..., 3]
        good = im.width == im.height and im.width in (256, 512) and im.mode == "RGBA" and int(a.min()) == 0 and int(a.max()) == 255
        check(good, f"logo-face.png {im.size} {im.mode} alpha {int(a.min())}..{int(a.max())} 透明占比 {(a==0).mean()*100:.1f}%",
              f"logo-face.png 不合规: {im.size} {im.mode} alpha {int(a.min())}..{int(a.max())}")
    except Exception as exc:  # noqa: BLE001
        bad(f"logo-face.png 无法读取: {exc!r}")
    for name in ("icon.png", "icon.ico"):
        q = ICONS / name
        check(q.is_file() and q.stat().st_size > 0, f"既有 {name} 保留（{q.stat().st_size if q.is_file() else 0:,} bytes）", f"既有图标缺失: {name}")


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:  # noqa: BLE001
        pass
    print("大肥鱼GO v0.2 资产自检")
    check_themes()
    check_fonts()
    check_sounds()
    check_logo()
    print("\n========== 结果 ==========")
    if problems:
        print(f"失败 {len(problems)} 项：")
        for p in problems:
            print("  - " + p)
        raise SystemExit(1)
    print(f"全部通过（{len(infos)} 项检查）")


if __name__ == "__main__":
    main()

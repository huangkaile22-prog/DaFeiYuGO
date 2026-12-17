#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
大肥鱼GO v0.2 — 本地合成音效 + 声音清单（simple任务执行员）

生成 assets/sounds/ 下的 9 个音效 WAV（16-bit PCM、单声道 44.1kHz、短促 ≤0.6s）：
  stone-black.wav  stone-white.wav  capture.wav  ui-click.wav  ui-open.wav
  undo.wav  notify.wav  win.wav  lose.wav
并写出 assets/sounds/manifest.json（effects + voices；voices 由 generate-voices.ps1 生成后扫描文件名）。

设计：不用纯正弦电子音——每个声音由「短噪声脉冲 + 多个非谐波阻尼模态（木质/木条共振）+
低频击体 + 少量回声/二次触碰」组成，快速衰减，接近木石落子、木片轻敲的质感。
全部由 numpy 合成，可重复运行（固定随机种子），不联网、不引用外部音频。

用法: python scripts/generate-sounds.py
"""

from __future__ import annotations

import json
import sys
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "sounds"
SR = 44100
VOICE_KEYS = ["greeting", "happy", "smirk", "coquettish", "surprised", "pout", "thinking", "holding"]

EFFECTS = {
    "stoneBlack": "stone-black.wav",
    "stoneWhite": "stone-white.wav",
    "capture": "capture.wav",
    "uiClick": "ui-click.wav",
    "uiOpen": "ui-open.wav",
    "undo": "undo.wav",
    "notify": "notify.wav",
    "win": "win.wav",
    "lose": "lose.wav",
}


# --------------------------------------------------------------------------- #
# 基础 DSP
# --------------------------------------------------------------------------- #

def db(x):
    return 10.0 ** (x / 20.0)


def fft_band(x, lo, hi, order=2):
    """FFT 域平滑带通（Butterworth 形状），避免低/高频刺耳。"""
    n = len(x)
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(n, 1.0 / SR)
    f[0] = 1e-3
    g = 1.0 / np.sqrt((1.0 + (lo / f) ** (2 * order)) * (1.0 + (f / hi) ** (2 * order)))
    return np.fft.irfft(X * g, n)


def modes(t, freqs, amps, decays, phases):
    y = np.zeros_like(t)
    for f, a, d, p in zip(freqs, amps, decays, phases):
        y += a * np.exp(-t / d) * np.sin(2.0 * np.pi * f * t + p)
    return y


def fade_edges(x, fin_ms=0.6, fout_ms=8.0):
    n = len(x)
    ni = min(n, max(1, int(SR * fin_ms / 1000.0)))
    no = min(n, max(1, int(SR * fout_ms / 1000.0)))
    x[:ni] *= np.linspace(0.0, 1.0, ni, endpoint=False) ** 2
    x[-no:] *= np.linspace(1.0, 0.0, no) ** 2
    return x


def finish(x, dur, peak_db, fin_ms=0.6, fout_ms=10.0, seed=None):
    """截断/补零到 dur 秒，做首尾淡入淡出，并按峰值 dBFS 归一化。"""
    n = int(round(SR * dur))
    if len(x) < n:
        x = np.concatenate([x, np.zeros(n - len(x))])
    x = x[:n].astype(np.float64).copy()
    x -= np.mean(x) * 0.0  # 保留直流极小；不做强去直流以免削掉击体
    x = fade_edges(x, fin_ms, fout_ms)
    peak = np.max(np.abs(x))
    if peak > 0:
        x = x / peak * db(peak_db)
    return x


def place(buf, x, start_s, gain=1.0):
    """把 x 按增益叠加到 buf 的 start_s 秒处。"""
    i = int(round(start_s * SR))
    if i >= len(buf):
        return
    j = min(len(buf), i + len(x))
    buf[i:j] += x[: j - i] * gain


def write_wav(path, x):
    pcm = np.clip(np.rint(x * 32767.0), -32768, 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


# --------------------------------------------------------------------------- #
# 音效合成
# --------------------------------------------------------------------------- #

def wood_hit(rng, dur, f_body, click_center, click_gain=1.0, body_gain=1.0,
             click_decay=0.0018, body_decay=0.040, thump_gain=0.35,
             bounce_gain=0.14, bounce_s=0.013, tick_gain=0.8):
    """一次木质/石质轻碰：高频噪声点击 + 非谐波阻尼模态 + 低频击体 + 轻微二次回弹。"""
    n = int(round(SR * dur))
    t = np.arange(n) / SR

    # 高频噪声点击（带通，极快衰减）
    nz = rng.standard_normal(n)
    click = fft_band(nz, click_center * 0.55, click_center * 2.4, order=2) * np.exp(-t / click_decay)
    # 极短宽带 tick，让起音更「实」
    tick = fft_band(rng.standard_normal(n), 1100.0, 7500.0, order=2) * np.exp(-t / 0.00085)

    # 木质模态：基频与 4 个非谐波泛音（略微随机失谐）
    ratios = np.array([1.0, 2.17, 3.61, 5.24, 7.86])
    jitter = rng.uniform(0.97, 1.03, size=len(ratios))
    freqs = f_body * ratios * jitter
    amps = np.array([1.0, 0.62, 0.40, 0.25, 0.14]) * rng.uniform(0.9, 1.1, size=len(ratios))
    decays = body_decay * np.array([1.35, 1.0, 0.68, 0.46, 0.30])
    phases = rng.uniform(0.0, 0.35, size=len(ratios))
    body = modes(t, freqs, amps, decays, phases)

    # 低频击体（被手/棋盘吸收的闷响）
    thump = thump_gain * np.exp(-t / (body_decay * 1.25)) * np.sin(2.0 * np.pi * f_body * 0.43 * t + 0.4)
    thump += 0.35 * thump_gain * np.exp(-t / 0.012) * np.sin(2.0 * np.pi * f_body * 0.71 * t + 1.1)

    x = (tick_gain * tick + 0.9 * click_gain * click + body_gain * body + thump)

    # 轻微二次回弹（棋子/木片在盘面轻弹一下）
    if bounce_gain > 0 and bounce_s > 0:
        k = int(round(bounce_s * SR))
        if k < n - 16:
            b = x[: n - k].copy()
            # 回弹更轻、更闷
            b *= np.exp(-np.arange(len(b)) / SR / 0.035)
            x[k:] += bounce_gain * b
    return x


def synth_stone_black(rng):
    dur = 0.20
    x = wood_hit(rng, dur, f_body=315.0, click_center=2450.0, click_gain=1.0, body_gain=1.0,
                 click_decay=0.0019, body_decay=0.046, thump_gain=0.42,
                 bounce_gain=0.15, bounce_s=0.0145, tick_gain=0.9)
    return finish(x, dur, -2.0, fout_ms=16.0)


def synth_stone_white(rng):
    dur = 0.20
    x = wood_hit(rng, dur, f_body=392.0, click_center=3100.0, click_gain=1.0, body_gain=0.85,
                 click_decay=0.0017, body_decay=0.036, thump_gain=0.28,
                 bounce_gain=0.11, bounce_s=0.0115, tick_gain=0.85)
    return finish(x, dur, -2.5, fout_ms=16.0)


def synth_capture(rng):
    dur = 0.34
    buf = np.zeros(int(round(SR * dur)))
    # 迅速连续的 3 下轻碰（把被提的棋子拿起来）
    specs = [(0.000, 360.0, 2900.0, 0.85, 0.036),
             (0.058, 430.0, 3300.0, 0.68, 0.030),
             (0.108, 505.0, 3700.0, 0.52, 0.026)]
    for i, (st, f0, cc, g, bd) in enumerate(specs):
        hit = wood_hit(rng, 0.11, f_body=f0, click_center=cc, click_gain=0.9, body_gain=0.8,
                       click_decay=0.0014, body_decay=bd, thump_gain=0.18,
                       bounce_gain=0.06, bounce_s=0.008, tick_gain=0.8)
        hit = finish(hit, 0.11, -6.0 - i * 1.5, fout_ms=16.0)
        place(buf, hit, st, gain=g)
    return finish(buf, dur, -4.5, fout_ms=14.0)


def synth_ui_click(rng):
    dur = 0.20
    x = wood_hit(rng, dur, f_body=560.0, click_center=1900.0, click_gain=0.75, body_gain=1.0,
                 click_decay=0.0014, body_decay=0.017, thump_gain=0.12,
                 bounce_gain=0.0, bounce_s=0.0, tick_gain=0.55)
    return finish(x, dur, -9.0, fout_ms=12.0)


def synth_ui_open(rng):
    dur = 0.30
    n = int(round(SR * dur))
    t = np.arange(n) / SR
    # 纸张/木盖轻掀：带通噪声，中心频率随时间由低到高滑动（用两段带通交叉淡化模拟）
    nz = rng.standard_normal(n)
    lo = fft_band(nz, 500.0, 1500.0, order=2)
    hi = fft_band(nz, 900.0, 2600.0, order=2)
    mix = np.clip(t / 0.12, 0.0, 1.0)
    whoosh = (lo * (1.0 - mix) + hi * mix * 0.85)
    # 包络：20ms 起音，随后自然衰减
    env = np.minimum(t / 0.022, 1.0) * np.exp(-np.maximum(t - 0.022, 0.0) / 0.075)
    whoosh = whoosh * env
    # 起始处一声很轻的木沿轻触 + 末端一声更轻的合上声
    tap = finish(wood_hit(rng, 0.06, f_body=430.0, click_center=1700.0, click_gain=0.5, body_gain=0.7,
                          click_decay=0.0012, body_decay=0.013, thump_gain=0.1, bounce_gain=0.0,
                          tick_gain=0.35), 0.06, -12.0, fout_ms=10.0)
    buf = np.zeros(n)
    place(buf, whoosh / max(1e-9, np.max(np.abs(whoosh))), 0.0, gain=0.75)
    place(buf, tap, 0.0, gain=0.55)
    place(buf, tap, 0.195, gain=0.35)
    return finish(buf, dur, -10.0, fout_ms=18.0)


def synth_undo(rng):
    dur = 0.24
    buf = np.zeros(int(round(SR * dur)))
    # 一声轻「回退」：柔和的带通噪声由高到低 + 两下很轻的木片声（音高下行）
    n = len(buf)
    t = np.arange(n) / SR
    nz = rng.standard_normal(n)
    lo = fft_band(nz, 350.0, 1200.0, order=2)
    hi = fft_band(nz, 700.0, 2100.0, order=2)
    mix = np.clip(t / 0.16, 0.0, 1.0)
    sw = (hi * (1.0 - mix) + lo * mix)
    env = np.minimum(t / 0.03, 1.0) * np.exp(-np.maximum(t - 0.03, 0.0) / 0.065)
    sw = sw * env
    place(buf, sw / max(1e-9, np.max(np.abs(sw))), 0.0, gain=0.55)
    for i, (st, f0) in enumerate([(0.020, 520.0), (0.095, 395.0)]):
        tap = finish(wood_hit(rng, 0.085, f_body=f0, click_center=1700.0, click_gain=0.45, body_gain=0.9,
                              click_decay=0.0012, body_decay=0.020, thump_gain=0.12, bounce_gain=0.0,
                              tick_gain=0.3), 0.085, -11.0 - i * 2.0, fout_ms=12.0)
        place(buf, tap, st, gain=0.75)
    return finish(buf, dur, -10.0, fout_ms=16.0)


def kalimba_note(rng, freq, dur, decay=0.16, bright=1.0):
    """木条/拇指琴式音色：基频 + 非谐波泛音 + 极短拨片噪声。"""
    n = int(round(SR * dur))
    t = np.arange(n) / SR
    ratios = np.array([1.0, 2.0, 3.92, 6.15, 9.1])
    amps = np.array([1.0, 0.30 * bright, 0.22 * bright, 0.10 * bright, 0.05 * bright])
    decays = decay * np.array([1.0, 0.55, 0.32, 0.20, 0.12])
    phases = rng.uniform(0.0, 0.25, size=len(ratios))
    tone = modes(t, freq * ratios * rng.uniform(0.997, 1.003, size=len(ratios)), amps, decays, phases)
    # 起音：极短的木片/拨片噪声
    pluck = fft_band(rng.standard_normal(n), 1400.0, 5200.0, order=2) * np.exp(-t / 0.0035)
    x = tone + 0.22 * pluck
    # 轻微的低八度暖底
    x += 0.18 * np.exp(-t / (decay * 1.1)) * np.sin(2.0 * np.pi * freq * 0.5 * t + 0.2)
    return x


def synth_notify(rng):
    dur = 0.46
    buf = np.zeros(int(round(SR * dur)))
    n1 = finish(kalimba_note(rng, 783.99, 0.40, decay=0.11, bright=0.9), 0.40, -8.0, fout_ms=24.0)
    n2 = finish(kalimba_note(rng, 1046.50, 0.32, decay=0.085, bright=0.8), 0.32, -9.5, fout_ms=20.0)
    place(buf, n1, 0.0, gain=1.0)
    place(buf, n2, 0.115, gain=0.85)
    return finish(buf, dur, -7.5, fout_ms=20.0)


def synth_win(rng):
    dur = 0.60
    buf = np.zeros(int(round(SR * dur)))
    notes = [(0.000, 523.25, 0.34, 0.14, -7.0),
             (0.085, 659.25, 0.30, 0.13, -7.5),
             (0.170, 783.99, 0.30, 0.13, -8.0),
             (0.255, 1046.50, 0.345, 0.16, -6.5)]
    for st, f, d, dec, pk in notes:
        note = finish(kalimba_note(rng, f, d, decay=dec, bright=1.0), d, pk, fout_ms=26.0)
        place(buf, note, st, gain=1.0)
    # 最后一音加一点高八度泛音余韵（仍在 0.6s 内）
    tail = finish(kalimba_note(rng, 1567.98, 0.22, decay=0.075, bright=0.6), 0.22, -13.0, fout_ms=18.0)
    place(buf, tail, 0.255, gain=0.6)
    return finish(buf, dur, -5.0, fout_ms=26.0)


def synth_lose(rng):
    dur = 0.60
    buf = np.zeros(int(round(SR * dur)))
    notes = [(0.000, 440.00, 0.36, 0.15, -8.5),
             (0.115, 349.23, 0.34, 0.15, -9.0),
             (0.230, 293.66, 0.37, 0.17, -8.5)]
    for st, f, d, dec, pk in notes:
        note = finish(kalimba_note(rng, f, d, decay=dec, bright=0.55), d, pk, fout_ms=26.0)
        place(buf, note, st, gain=1.0)
    # 低八度暖底轻轻托住
    n = len(buf)
    t = np.arange(n) / SR
    pad = 0.10 * np.exp(-t / 0.25) * (np.sin(2 * np.pi * 146.83 * t + 0.3) + 0.4 * np.sin(2 * np.pi * 220.0 * t + 1.0))
    pad *= np.minimum(t / 0.08, 1.0)
    buf += pad
    return finish(buf, dur, -6.5, fout_ms=30.0)


# --------------------------------------------------------------------------- #

SYNTHS = [
    ("stone-black.wav", synth_stone_black, 0.20),
    ("stone-white.wav", synth_stone_white, 0.20),
    ("capture.wav", synth_capture, 0.34),
    ("ui-click.wav", synth_ui_click, 0.20),
    ("ui-open.wav", synth_ui_open, 0.30),
    ("undo.wav", synth_undo, 0.24),
    ("notify.wav", synth_notify, 0.46),
    ("win.wav", synth_win, 0.60),
    ("lose.wav", synth_lose, 0.60),
]


def scan_voices():
    voices = {}
    for key in VOICE_KEYS:
        files = sorted(
            p.name for p in OUT_DIR.glob(f"voice-{key}-*.wav")
            if p.name[len(f"voice-{key}-"):-4].isdigit()
        )
        voices[key] = files
    return voices


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:  # noqa: BLE001
        pass
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    print("== 合成音效（44.1kHz / 16-bit / mono）==")
    for i, (name, fn, dur) in enumerate(SYNTHS):
        rng = np.random.default_rng(20261217 + i * 97)
        x = fn(rng)
        assert len(x) == int(round(SR * dur)), (name, len(x), dur)
        path = OUT_DIR / name
        write_wav(path, x)
        rms = float(np.sqrt(np.mean(x ** 2)))
        print(f"  {name:16s} {len(x)/SR:.3f}s peak={20*np.log10(np.max(np.abs(x))+1e-12):6.2f} dBFS "
              f"rms={20*np.log10(rms+1e-12):6.2f} dBFS {path.stat().st_size:,} bytes")

    voices = scan_voices()
    missing = [k for k, v in voices.items() if len(v) < 2]
    manifest = {"effects": EFFECTS, "voices": voices}
    mpath = OUT_DIR / "manifest.json"
    mpath.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"  manifest.json 已写入：effects {len(EFFECTS)} 项，voices {sum(len(v) for v in voices.values())} 个文件")
    if missing:
        print(f"  [提示] 以下语音类别不足 2 个文件（请先运行 scripts/generate-voices.ps1）: {missing}")
    else:
        print("  语音文件齐全（每类 ≥2 个）")


if __name__ == "__main__":
    main()

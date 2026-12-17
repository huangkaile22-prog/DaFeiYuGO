#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
大肥鱼GO v0.3 — 本地合成音效 + 声音清单（simple任务执行员）

v0.3 变化：
  - effects 键在 v0.2 的 9 个基础上新增 uiOption（选项/设置项点击的清脆声），共 10 键；
  - stoneBlack / stoneWhite 改用用户提供的围棋落子声（由 scripts/prepare-audio-v03.py 从
    用户素材生成 stone-black.wav / stone-white.wav），本脚本不再合成棋子声；
  - capture / undo / notify / win / lose / uiClick / uiOpen / uiOption 重新合成为「清脆、短促、
    不刺耳」的音色：高频噪声瞬态干净、木质/木琴/玻璃模态非谐波、快速衰减、无长混响；
  - voices 映射改为用户提供的 8 个反应语音（真人素材，见 ATTRIBUTION-v0.3.md），不再使用
    SAPI 合成女声；本脚本只把映射写入 manifest.json，不生成语音。
  - 输出 16-bit PCM、单声道 44.1kHz WAV；manifest 固定引用 assets/sounds/ 下的文件名。

用法: python scripts/generate-sounds.py      （只重新合成 8 个合成音效并写 manifest.json）
      python scripts/prepare-audio-v03.py    （导入用户语音/落子声 + 自动调用本脚本）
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

# manifest effects：10 个键（保持 v0.2 的 9 个顺序，uiOption 追加在 uiClick 之后）
EFFECTS = {
    "stoneBlack": "stone-black.wav",
    "stoneWhite": "stone-white.wav",
    "capture": "capture.wav",
    "uiClick": "ui-click.wav",
    "uiOption": "ui-option.wav",
    "uiOpen": "ui-open.wav",
    "undo": "undo.wav",
    "notify": "notify.wav",
    "win": "win.wav",
    "lose": "lose.wav",
}

# manifest voices：8 个情绪键，全部指向用户提供的 8 个反应语音（4 个文件可复用）
VOICES = {
    "greeting": ["voice-happy-giggle.wav"],
    "happy": ["voice-happy-laugh.wav", "voice-happy-giggle.wav"],
    "smirk": ["voice-happy-giggle.wav", "voice-happy-laugh.wav"],
    "coquettish": ["voice-surprised-soft.wav", "voice-sad-choke.wav"],
    "surprised": ["voice-surprised-short.wav", "voice-surprised-soft.wav"],
    "pout": ["voice-sad-sob.wav", "voice-sad-choke.wav"],
    "thinking": ["voice-surprised-soft.wav"],
    "holding": ["voice-happy-giggle.wav"],
}

VOICE_KEYS = list(VOICES.keys())
STONE_FILES = ("stone-black.wav", "stone-white.wav")


# --------------------------------------------------------------------------- #
# 基础 DSP（短促、干净、不刺耳）
# --------------------------------------------------------------------------- #

def db(x):
    return 10.0 ** (x / 20.0)


def fft_band(x, lo, hi, order=2):
    """FFT 域平滑带通（Butterworth 形状）。"""
    n = len(x)
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(n, 1.0 / SR)
    f[0] = 1e-3
    g = 1.0 / np.sqrt((1.0 + (lo / f) ** (2 * order)) * (1.0 + (f / hi) ** (2 * order)))
    return np.fft.irfft(X * g, n)


def fft_lowpass(x, cutoff, order=2):
    n = len(x)
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(n, 1.0 / SR)
    g = 1.0 / np.sqrt(1.0 + (f / cutoff) ** (2 * order))
    return np.fft.irfft(X * g, n)


def peak_norm(x, peak=1.0):
    m = float(np.max(np.abs(x)))
    return x * (peak / m) if m > 0 else x


def fade_edges(x, fin_ms=0.5, fout_ms=8.0):
    n = len(x)
    ni = min(n, max(1, int(SR * fin_ms / 1000.0)))
    no = min(n, max(1, int(SR * fout_ms / 1000.0)))
    x[:ni] *= np.linspace(0.0, 1.0, ni, endpoint=False) ** 2
    x[-no:] *= np.linspace(1.0, 0.0, no) ** 2
    return x


def finish(x, dur, peak_db, fin_ms=0.5, fout_ms=10.0, lp=9000.0):
    """低通去毛刺 → 截断/补零到 dur → 首尾淡入淡出 → 峰值归一化。"""
    n = int(round(SR * dur))
    x = np.asarray(x, dtype=np.float64)
    if len(x) < n:
        x = np.concatenate([x, np.zeros(n - len(x))])
    x = x[:n].copy()
    x = fft_lowpass(x, lp, order=2)
    x = fade_edges(x, fin_ms, fout_ms)
    pk = float(np.max(np.abs(x)))
    if pk > 0:
        x = x / pk * db(peak_db)
    return x


def place(buf, x, start_s, gain=1.0):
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
# 清脆音色元件
# --------------------------------------------------------------------------- #

def clean_tick(rng, dur, tick_lo, tick_hi, tick_decay, modes, tick_gain=1.0,
               low=None, lp=9000.0):
    """干净的瞬态点击：带通噪声脉冲 + 若干短衰减非谐波模态 + 可选低频击体。
    modes: [(freq, amp, decay_s), ...]；low: (freq, amp, decay_s)。"""
    n = int(round(SR * dur))
    t = np.arange(n) / SR
    nz = fft_band(rng.standard_normal(n), tick_lo, tick_hi, order=2)
    nz = nz / max(1e-9, float(np.max(np.abs(nz))))
    y = tick_gain * nz * np.exp(-t / tick_decay)
    for f, a, d in modes:
        y += a * np.exp(-t / d) * np.sin(2.0 * np.pi * f * t + rng.uniform(0.0, 0.3))
    if low is not None:
        f, a, d = low
        y += a * np.exp(-t / d) * np.sin(2.0 * np.pi * f * t + 0.5)
    return fft_lowpass(y, lp, order=2)


def chime(rng, freq, dur, decay, bright=1.0, kind="bell", lp=9000.0):
    """清脆的铃/木琴式单音：基频 + 非谐波泛音 + 极短拨片噪声，快速衰减。"""
    n = int(round(SR * dur))
    t = np.arange(n) / SR
    if kind == "bell":  # 玻璃/铃：1 : 2.756 : 5.404 : 8.933
        ratios = [1.0, 2.756, 5.404, 8.933]
        amps = [1.0, 0.22 * bright, 0.07 * bright, 0.025 * bright]
        dscale = [1.0, 0.55, 0.35, 0.22]
    else:               # 木琴/木条：1 : 2 : 3.92 : 6.1
        ratios = [1.0, 2.0, 3.92, 6.1]
        amps = [1.0, 0.30 * bright, 0.11 * bright, 0.04 * bright]
        dscale = [1.0, 0.60, 0.40, 0.28]
    y = np.zeros(n)
    for r, a, ds in zip(ratios, amps, dscale):
        f = freq * r * (1.0 + rng.uniform(-0.0015, 0.0015))
        if f > 9500.0:
            continue
        y += a * np.exp(-t / (decay * ds)) * np.sin(2.0 * np.pi * f * t + rng.uniform(0.0, 0.25))
    nz = fft_band(rng.standard_normal(n), 1800.0, 5500.0, order=2)
    nz = nz / max(1e-9, float(np.max(np.abs(nz))))
    y += 0.10 * nz * np.exp(-t / 0.0022)
    return fft_lowpass(y, lp, order=2)


# --------------------------------------------------------------------------- #
# 8 个合成音效
# --------------------------------------------------------------------------- #

def synth_ui_click(rng):
    """按钮轻点：短促木质点击，约 45ms 主体 + 静音尾。"""
    dur = 0.08
    x = clean_tick(rng, dur, 1400.0, 5200.0, 0.0013,
                   modes=[(740.0, 0.55, 0.011), (1720.0, 0.30, 0.006), (3150.0, 0.14, 0.0035)],
                   tick_gain=1.0, low=(260.0, 0.16, 0.010))
    return finish(x, dur, -10.0, fout_ms=8.0, lp=8500.0)


def synth_ui_option(rng):
    """选项/设置项点击：比 uiClick 更高、更清亮的一颗短促玻璃木琴点（约 70ms 主体）。"""
    dur = 0.12
    x = clean_tick(rng, dur, 2600.0, 6800.0, 0.0010,
                   modes=[(1568.0, 0.50, 0.030), (3136.0, 0.20, 0.015), (4700.0, 0.07, 0.007)],
                   tick_gain=1.0, low=(420.0, 0.07, 0.008))
    return finish(x, dur, -10.0, fout_ms=14.0, lp=9500.0)


def synth_capture(rng):
    """提子：三下迅速连续的清脆轻碰（约 0.25s），逐次变轻变高，无长尾。"""
    dur = 0.25
    buf = np.zeros(int(round(SR * dur)))
    specs = [(0.000, 1100.0, 1.00), (0.048, 1300.0, 0.82), (0.090, 1520.0, 0.64)]
    for st, f0, g in specs:
        tick = clean_tick(rng, 0.075, 2200.0, 6500.0, 0.0009,
                          modes=[(f0, 0.45, 0.012), (f0 * 2.0, 0.22, 0.008), (f0 * 3.0, 0.09, 0.005)],
                          tick_gain=1.0, low=(f0 * 0.28, 0.10, 0.008))
        tick = finish(tick, 0.075, -7.0, fout_ms=14.0, lp=9000.0)
        place(buf, tick, st, gain=g)
    return finish(buf, dur, -7.0, fout_ms=14.0)


def synth_undo(rng):
    """悔棋/回退：轻气声 + 两下音高下行的清脆小木片（约 0.22s）。"""
    dur = 0.22
    n = int(round(SR * dur))
    buf = np.zeros(n)
    t = np.arange(n) / SR
    nz = fft_band(rng.standard_normal(n), 1900.0, 5000.0, order=2)
    nz = nz / max(1e-9, float(np.max(np.abs(nz))))
    env = np.minimum(t / 0.018, 1.0) * np.exp(-np.maximum(t - 0.018, 0.0) / 0.055)
    place(buf, nz * env, 0.0, gain=0.42)
    for st, f0, g in ((0.015, 1320.0, 0.95), (0.085, 990.0, 0.80)):
        tick = clean_tick(rng, 0.07, 2000.0, 5600.0, 0.0011,
                          modes=[(f0, 0.55, 0.016), (f0 * 2.0, 0.22, 0.009), (f0 * 3.0, 0.08, 0.005)],
                          tick_gain=0.9, low=(f0 * 0.30, 0.10, 0.009))
        tick = finish(tick, 0.07, -10.0, fout_ms=14.0, lp=9000.0)
        place(buf, tick, st, gain=g)
    return finish(buf, dur, -11.0, fout_ms=16.0)


def synth_ui_open(rng):
    """弹窗/开合：短促干净的轻「噗」+ 很短的空气感（约 0.20s）。"""
    dur = 0.20
    n = int(round(SR * dur))
    buf = np.zeros(n)
    t = np.arange(n) / SR
    nz = rng.standard_normal(n)
    lo = fft_band(nz, 900.0, 2400.0, order=2)
    hi = fft_band(nz, 1800.0, 4800.0, order=2)
    lo = lo / max(1e-9, float(np.max(np.abs(lo))))
    hi = hi / max(1e-9, float(np.max(np.abs(hi))))
    mix = np.clip(t / 0.075, 0.0, 1.0)
    sw = (lo * (1.0 - mix) + hi * mix * 0.85)
    env = np.minimum(t / 0.012, 1.0) * np.exp(-np.maximum(t - 0.012, 0.0) / 0.060)
    place(buf, sw * env, 0.0, gain=0.55)
    pop = clean_tick(rng, 0.06, 1500.0, 4800.0, 0.0012,
                     modes=[(880.0, 0.50, 0.014), (1760.0, 0.22, 0.008)],
                     tick_gain=0.8, low=(520.0, 0.20, 0.018))
    pop = finish(pop, 0.06, -11.0, fout_ms=12.0, lp=8500.0)
    place(buf, pop, 0.0, gain=0.70)
    return finish(buf, dur, -11.0, fout_ms=18.0)


def synth_notify(rng):
    """提示：两颗清脆的铃/木琴音 C6 → E6（约 0.36s），短衰减。"""
    dur = 0.36
    buf = np.zeros(int(round(SR * dur)))
    n1 = finish(chime(rng, 1046.5, 0.30, 0.075, bright=0.9, kind="bell"), 0.30, -9.0, fout_ms=22.0)
    n2 = finish(chime(rng, 1318.5, 0.27, 0.080, bright=0.8, kind="bell"), 0.27, -10.5, fout_ms=20.0)
    place(buf, n1, 0.0, gain=1.0)
    place(buf, n2, 0.085, gain=0.85)
    return finish(buf, dur, -9.0, fout_ms=22.0, lp=9000.0)


def synth_win(rng):
    """胜局：上行四音 C5–E5–G5–C6 清脆木琴/铃音（0.56s），起音干净、衰减快。"""
    dur = 0.56
    buf = np.zeros(int(round(SR * dur)))
    notes = [(0.000, 523.25, 0.30, 0.110, -8.0),
             (0.075, 659.25, 0.28, 0.105, -8.5),
             (0.150, 783.99, 0.28, 0.105, -9.0),
             (0.225, 1046.50, 0.335, 0.135, -7.0)]
    for st, f, d, dec, pk in notes:
        note = finish(chime(rng, f, d, dec, bright=1.0, kind="bell"), d, pk, fout_ms=24.0, lp=9000.0)
        place(buf, note, st, gain=1.0)
    tail = finish(chime(rng, 1567.98, 0.20, 0.070, bright=0.6, kind="bell"), 0.20, -14.0, fout_ms=18.0)
    place(buf, tail, 0.225, gain=0.55)
    return finish(buf, dur, -6.5, fout_ms=24.0, lp=9000.0)


def synth_lose(rng):
    """败局：下行三音 A4–F4–D4 柔和清脆木琴音（0.54s），亮度较低、不刺耳。"""
    dur = 0.54
    buf = np.zeros(int(round(SR * dur)))
    notes = [(0.000, 440.00, 0.32, 0.130, -9.5),
             (0.100, 349.23, 0.32, 0.135, -10.0),
             (0.200, 293.66, 0.34, 0.160, -9.5)]
    for st, f, d, dec, pk in notes:
        note = finish(chime(rng, f, d, dec, bright=0.55, kind="wood"), d, pk, fout_ms=24.0, lp=8000.0)
        place(buf, note, st, gain=1.0)
    return finish(buf, dur, -8.5, fout_ms=28.0, lp=8500.0)


# --------------------------------------------------------------------------- #

SYNTHS = [
    ("capture.wav", synth_capture, 0.25),
    ("ui-click.wav", synth_ui_click, 0.08),
    ("ui-option.wav", synth_ui_option, 0.12),
    ("ui-open.wav", synth_ui_open, 0.20),
    ("undo.wav", synth_undo, 0.22),
    ("notify.wav", synth_notify, 0.36),
    ("win.wav", synth_win, 0.56),
    ("lose.wav", synth_lose, 0.54),
]


def wav_stats(path):
    with wave.open(str(path), "rb") as w:
        n, sr, ch, sw = w.getnframes(), w.getframerate(), w.getnchannels(), w.getsampwidth()
        x = np.frombuffer(w.readframes(n), dtype="<i2").astype(np.float32) / 32768.0
    peak = float(np.max(np.abs(x))) if len(x) else 0.0
    rms = float(np.sqrt(np.mean(x ** 2))) if len(x) else 0.0
    return {"dur": n / sr, "sr": sr, "ch": ch, "bits": sw * 8, "peak_db": 20 * np.log10(peak + 1e-12),
            "rms_db": 20 * np.log10(rms + 1e-12)}


def write_manifest():
    manifest = {"effects": EFFECTS, "voices": VOICES}
    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
                                           encoding="utf-8", newline="\n")
    return manifest


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:  # noqa: BLE001
        pass
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    print("== 合成 v0.3 清脆音效（44.1kHz / 16-bit / mono）==")
    for i, (name, fn, dur) in enumerate(SYNTHS):
        rng = np.random.default_rng(2026121703 + i * 131)
        x = fn(rng)
        assert len(x) == int(round(SR * dur)), (name, len(x), dur)
        write_wav(OUT_DIR / name, x)
        st = wav_stats(OUT_DIR / name)
        # 高频能量占比（>6kHz），用于确认不刺耳
        spec = np.abs(np.fft.rfft(x)) ** 2
        freqs = np.fft.rfftfreq(len(x), 1.0 / SR)
        hf = float(spec[freqs > 6000].sum() / max(1e-12, spec.sum()))
        cent = float((np.sqrt(spec) * freqs).sum() / max(1e-12, np.sqrt(spec).sum()))
        print(f"  {name:15s} {st['dur']:.3f}s peak={st['peak_db']:6.2f} dBFS rms={st['rms_db']:6.2f} dBFS "
              f"centroid={cent:6.0f}Hz >6k={hf*100:4.1f}% {((OUT_DIR/name).stat().st_size):,} bytes")

    missing = [f for f in STONE_FILES if not (OUT_DIR / f).is_file()]
    if missing:
        print(f"  [警告] 缺少用户落子声派生的 {missing}，请先运行 scripts/prepare-audio-v03.py")
    else:
        for f in STONE_FILES:
            st = wav_stats(OUT_DIR / f)
            print(f"  {f:15s} {st['dur']:.3f}s peak={st['peak_db']:6.2f} dBFS（用户落子声派生，本脚本不覆盖）")

    # 检查 manifest 引用的语音文件
    voice_missing = sorted({v for lst in VOICES.values() for v in lst if not (OUT_DIR / v).is_file()})
    manifest = write_manifest()
    print(f"  manifest.json 已写入：effects {len(manifest['effects'])} 项；voices {len(manifest['voices'])} 类 / "
          f"{sum(len(v) for v in manifest['voices'].values())} 个引用")
    if voice_missing:
        print(f"  [警告] manifest 引用的语音文件缺失: {voice_missing}（请先运行 scripts/prepare-audio-v03.py）")
    else:
        print("  语音文件齐全")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
大肥鱼GO v0.3 — 用户提供音频整合脚本（simple任务执行员）

从用户提供的本地目录（默认 C:\\Users\\29850\\Desktop\\goniang\\音效）导入 9 个 WAV：
  - 8 个少女反应语音 → assets/sounds/voice-*.wav（ASCII 文件名，见 MAPPING）
  - 围棋落子声 → assets/sounds/stone-source.wav（原始文件字节复制，仅留档/溯源，manifest 不引用）
                  并由它派生 stone-black.wav / stone-white.wav（轻微增益与短版差异，不变调）
处理只做：裁剪首尾静音、短淡入淡出、峰值归一化（不改变音高/语速，不重采样）。
同时删除已弃用的旧 SAPI 合成语音（16 个 voice-<key>-<n>.wav），然后调用
scripts/generate-sounds.py 重新合成 v0.3 清脆音效并写 manifest.json。

用法: python scripts/prepare-audio-v03.py [--src <用户音效目录>] [--skip-synth]
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "sounds"
DEFAULT_SRC = Path(r"C:\Users\29850\Desktop\goniang\音效")
SR_OUT = 44100

# 用户文件 → 输出文件（保持顺序）
MAPPING = [
    ("01 惊讶·短促惊呼.wav", "voice-surprised-short.wav", "voice"),
    ("02 惊讶·轻声.wav", "voice-surprised-soft.wav", "voice"),
    ("03 高兴·笑出声.wav", "voice-happy-laugh.wav", "voice"),
    ("04 高兴·轻笑.wav", "voice-happy-giggle.wav", "voice"),
    ("05 伤心·抽泣.wav", "voice-sad-sob.wav", "voice"),
    ("06 伤心·哽咽.wav", "voice-sad-choke.wav", "voice"),
    ("07 害怕·尖叫.wav", "voice-fear-scream.wav", "voice"),
    ("08 害怕·强烈惊叫.wav", "voice-fear-strong.wav", "voice"),
    ("09 围棋·落子.wav", "stone-source.wav", "stone-source"),
]

# 旧 SAPI 合成语音（v0.2，已弃用，v0.3 删除）
OLD_SAPI_KEYS = ["greeting", "happy", "smirk", "coquettish", "surprised", "pout", "thinking", "holding"]
OLD_SAPI_FILES = [f"voice-{k}-{i}.wav" for k in OLD_SAPI_KEYS for i in (1, 2)]


def log(msg):
    print(msg, flush=True)


def read_wav(path):
    with wave.open(str(path), "rb") as w:
        ch, sw, sr, n, comp = w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes(), w.getcomptype()
        raw = w.readframes(n)
    if comp != "NONE" or sw != 2:
        raise SystemExit(f"不支持的 WAV 格式（需 16-bit PCM）: {path} ({sw*8}bit, {comp})")
    x = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
    if ch > 1:
        x = x.reshape(-1, ch).mean(axis=1)
    return x.astype(np.float64), sr


def write_wav(path, x, sr=SR_OUT):
    pcm = np.clip(np.rint(x * 32767.0), -32768, 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())


def active_bounds(x, sr, thr=0.003):
    idx = np.nonzero(np.abs(x) > thr)[0]
    if len(idx) == 0:
        return 0, len(x)
    return int(idx[0]), int(idx[-1]) + 1


def fade_edges(x, sr, fin_ms=3.0, fout_ms=12.0):
    n = len(x)
    ni = min(n, max(1, int(sr * fin_ms / 1000.0)))
    no = min(n, max(1, int(sr * fout_ms / 1000.0)))
    x[:ni] *= np.linspace(0.0, 1.0, ni, endpoint=False) ** 2
    x[-no:] *= np.linspace(1.0, 0.0, no) ** 2
    return x


def normalize_peak(x, peak_db):
    x = x - float(np.mean(x))
    pk = float(np.max(np.abs(x)))
    if pk > 0:
        x = x / pk * (10.0 ** (peak_db / 20.0))
    return x


def process_voice(src, dst, pre_ms=15.0, post_ms=90.0, peak_db=-2.0, fin_ms=3.0, fout_ms=12.0):
    x, sr = read_wav(src)
    if sr != SR_OUT:
        raise SystemExit(f"意外的采样率 {sr}Hz（脚本按 44.1kHz 原样保留，不重采样）: {src}")
    s, e = active_bounds(x, sr)
    s = max(0, s - int(sr * pre_ms / 1000.0))
    e = min(len(x), e + int(sr * post_ms / 1000.0))
    y = x[s:e].copy()
    y = normalize_peak(y, peak_db)
    y = fade_edges(y, sr, fin_ms, fout_ms)
    write_wav(dst, y, sr)
    return y, sr


def process_stone(src, dst_dir, peak_black_db=-1.5, peak_white_db=-3.5):
    """从用户落子声派生 black / white：黑子=完整短尾、略响；白子=更短尾、略轻。均不变调。"""
    x, sr = read_wav(src)
    if sr != SR_OUT:
        raise SystemExit(f"意外的采样率 {sr}Hz: {src}")
    s0, e0 = active_bounds(x, sr)
    results = {}
    for name, post_ms, peak_db, fout in (("stone-black.wav", 70.0, peak_black_db, 12.0),
                                         ("stone-white.wav", 35.0, peak_white_db, 10.0)):
        s = max(0, s0 - int(sr * 0.005))
        e = min(len(x), e0 + int(sr * post_ms / 1000.0))
        y = x[s:e].copy()
        y = normalize_peak(y, peak_db)
        y = fade_edges(y, sr, 0.5, fout)
        write_wav(dst_dir / name, y, sr)
        results[name] = y
    return results, sr


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:  # noqa: BLE001
        pass
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=str(DEFAULT_SRC), help="用户提供的音效目录")
    ap.add_argument("--skip-synth", action="store_true", help="只导入用户音频，不调用 generate-sounds.py")
    args = ap.parse_args()
    src_dir = Path(args.src)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    if not src_dir.is_dir():
        log(f"[错误] 找不到用户音效目录: {src_dir}")
        log("       已整合的音频与 manifest 仍保留在 assets/sounds/；如需重跑请用 --src 指定目录。")
        raise SystemExit(1)

    missing_src = [s for s, _d, _k in MAPPING if not (src_dir / s).is_file()]
    if missing_src:
        raise SystemExit(f"用户音效目录缺少文件: {missing_src}")

    log("== 1) 导入用户提供的 8 个反应语音 + 1 个落子声 ==")
    for sname, dname, kind in MAPPING:
        src = src_dir / sname
        dst = OUT_DIR / dname
        if kind == "voice":
            y, sr = process_voice(src, dst)
            pk = 20 * np.log10(float(np.max(np.abs(y))) + 1e-12)
            log(f"  {sname}  →  {dname}   {len(y)/sr:.3f}s  {sr}Hz 16bit mono  peak={pk:.2f} dBFS")
        else:
            shutil.copyfile(src, dst)
            log(f"  {sname}  →  {dname}   {dst.stat().st_size:,} bytes（原始文件字节复制，仅留档）")

    results, sr = process_stone(src_dir / "09 围棋·落子.wav", OUT_DIR)
    for name, y in results.items():
        pk = 20 * np.log10(float(np.max(np.abs(y))) + 1e-12)
        log(f"  09 围棋·落子.wav  →  {name}   {len(y)/sr:.3f}s  {sr}Hz 16bit mono  peak={pk:.2f} dBFS")

    log("== 2) 删除已弃用的旧 SAPI 合成语音 ==")
    removed = 0
    for name in OLD_SAPI_FILES:
        p = OUT_DIR / name
        if p.is_file():
            p.unlink()
            removed += 1
    log(f"  已删除 {removed} 个旧合成语音文件（voice-<key>-<n>.wav）")

    if not args.skip_synth:
        log("== 3) 调用 generate-sounds.py 重新合成清脆音效并写 manifest.json ==")
        rc = subprocess.call([sys.executable, str(ROOT / "scripts" / "generate-sounds.py")])
        if rc != 0:
            raise SystemExit(rc)
    log("完成。")


if __name__ == "__main__":
    main()

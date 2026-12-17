#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
大肥鱼GO v0.4 — 字体下载脚本

下载 2 个 OFL 中文字体到 assets/fonts/，并保存对应 OFL 许可文本：
  SmileySans-Oblique.ttf   得意黑 Smiley Sans v2.0.1（atelier-anchor/smiley-sans release zip 内）
  NotoSansSC-VF.ttf        Noto Sans SC 可变字重（google/fonts：ofl/notosanssc）
  OFL-SmileySans.txt       得意黑 OFL 1.1 许可
  OFL-NotoSansSC.txt       Noto Sans SC OFL 1.1 许可

用法:
  python scripts/download-fonts.py            # 已存在且校验通过则跳过
  python scripts/download-fonts.py --force    # 强制重新下载

只依赖 Python 标准库；不修改其他目录。GitHub raw 单连接限速时自动改用 10 并发 Range 分块下载
（每块独立重试、校验总大小后落盘）。下载内容校验：TTF 头 00 01 00 00、文件大小下限、
许可文本含 SIL OPEN FONT LICENSE。
"""

from __future__ import annotations

import concurrent.futures
import hashlib
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FONT_DIR = ROOT / "assets" / "fonts"

USER_AGENT = "dafeiyu-go-assets/0.4 (+offline desktop app font fetcher)"
SMILEY_ZIP = "https://github.com/atelier-anchor/smiley-sans/releases/download/v2.0.1/smiley-sans-v2.0.1.zip"

# (目标文件名, [URL 候选...], 最小字节数, 类型)
FILES = [
    (
        "SmileySans-Oblique.ttf",
        [SMILEY_ZIP],
        2_000_000,
        "smiley",
    ),
    (
        "NotoSansSC-VF.ttf",
        ["https://raw.githubusercontent.com/google/fonts/main/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf"],
        15_000_000,
        "ttf",
    ),
    (
        "OFL-SmileySans.txt",
        ["https://raw.githubusercontent.com/atelier-anchor/smiley-sans/main/LICENSE"],
        2_000,
        "license",
    ),
    (
        "OFL-NotoSansSC.txt",
        ["https://raw.githubusercontent.com/google/fonts/main/ofl/notosanssc/OFL.txt"],
        2_000,
        "license",
    ),
]


def log(msg):
    print(msg, flush=True)


def validate(path, min_bytes, kind):
    """返回 (ok, 说明)。"""
    if not path.is_file():
        return False, "不存在"
    size = path.stat().st_size
    if size < min_bytes:
        return False, f"文件过小 ({size} < {min_bytes})"
    head = path.read_bytes()[:4]
    if kind == "ttf":
        if head not in (b"\x00\x01\x00\x00", b"OTTO", b"true", b"ttcf"):
            return False, f"不是有效 TTF/OTF 头: {head!r}"
        return True, f"{size:,} bytes, header={head.hex()}"
    if kind == "license":
        text = path.read_text(encoding="utf-8", errors="replace")
        if "SIL OPEN FONT LICENSE" not in text.upper():
            return False, "许可文本中找不到 SIL OPEN FONT LICENSE"
        if "<html" in text[:500].lower():
            return False, "返回了 HTML 错误页"
        return True, f"{size:,} bytes, OFL text ok"
    return True, f"{size:,} bytes"


def download(url, dst, retries=4):
    """流式下载到 dst.part，成功后原子替换 dst。返回字节数。"""
    part = dst.with_name(dst.name + ".part")
    last_err = None
    for attempt in range(1, retries + 1):
        try:
            if part.exists():
                part.unlink()
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "*/*"})
            t0 = time.time()
            with urllib.request.urlopen(req, timeout=60) as resp, open(part, "wb") as f:
                total = 0
                last_log = time.time()
                while True:
                    chunk = resp.read(1 << 16)
                    if not chunk:
                        break
                    f.write(chunk)
                    total += len(chunk)
                    if time.time() - last_log > 8:
                        log(f"      ... {dst.name}: {total/1048576:.1f} MB ({time.time()-t0:.0f}s)")
                        last_log = time.time()
            part.replace(dst)
            log(f"      下载完成 {dst.name}: {total:,} bytes, {time.time()-t0:.1f}s")
            return total
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            log(f"      第 {attempt}/{retries} 次失败 {dst.name}: {exc!r}")
            if part.exists():
                try:
                    part.unlink()
                except OSError:
                    pass
            if attempt < retries:
                time.sleep(min(10, 2 * attempt))
    raise RuntimeError(f"下载失败 {url}: {last_err}")


def probe_range(url, timeout=30):
    """返回 (总大小, 是否支持 Range)。"""
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Range": "bytes=0-0",
                                               "Accept-Encoding": "identity"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        cr = resp.headers.get("Content-Range")
        if cr and "/" in cr:
            return int(cr.rsplit("/", 1)[1]), True
        cl = resp.headers.get("Content-Length")
        return (int(cl) if cl else None), False


def download_parallel(url, dst, workers=10, chunk_size=512 * 1024, retries=5):
    """GitHub raw 单连接限速时，用多线程 Range 分块下载（每块独立重试），校验总大小后落盘。"""
    total, ranged = probe_range(url)
    if not ranged or total is None:
        log("      (该地址不支持 Range，改用单连接下载)")
        return download(url, dst)
    chunks = []
    start = 0
    while start < total:
        end = min(total - 1, start + chunk_size - 1)
        chunks.append((len(chunks), start, end))
        start = end + 1
    log(f"      分块下载: {total:,} bytes, {len(chunks)} 块 × {chunk_size // 1024} KB, {workers} 并发")
    t0 = time.time()

    def get_chunk(item):
        idx, s, e = item
        last = None
        for attempt in range(1, retries + 1):
            try:
                req = urllib.request.Request(url, headers={
                    "User-Agent": USER_AGENT, "Range": f"bytes={s}-{e}", "Accept-Encoding": "identity"})
                with urllib.request.urlopen(req, timeout=90) as resp:
                    data = resp.read()
                if len(data) != e - s + 1:
                    raise IOError(f"块长度异常 {len(data)} != {e - s + 1}")
                return idx, data
            except Exception as exc:  # noqa: BLE001
                last = exc
                time.sleep(min(8, 1.5 * attempt))
        raise RuntimeError(f"分块 {idx} ({s}-{e}) 下载失败: {last}")

    parts = {}
    done = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
        futs = [ex.submit(get_chunk, c) for c in chunks]
        for fut in concurrent.futures.as_completed(futs):
            idx, data = fut.result()
            parts[idx] = data
            done += 1
            if done % 5 == 0 or done == len(chunks):
                got = sum(len(v) for v in parts.values())
                log(f"      ... {dst.name}: {got/1048576:.1f}/{total/1048576:.1f} MB ({done}/{len(chunks)} 块, {time.time()-t0:.0f}s)")
    part = dst.with_name(dst.name + ".part")
    with open(part, "wb") as f:
        for i in range(len(chunks)):
            f.write(parts[i])
    if part.stat().st_size != total:
        part.unlink()
        raise RuntimeError(f"合并后大小 {part.stat().st_size} != {total}")
    part.replace(dst)
    log(f"      下载完成 {dst.name}: {total:,} bytes, {time.time()-t0:.1f}s")
    return total


def download_any(urls, dst):
    last_err = None
    for i, url in enumerate(urls):
        log(f"[下载] {dst.name} <- {url}" + (f"  (候选 {i+1}/{len(urls)})" if i else ""))
        try:
            if url.startswith("https://raw.githubusercontent.com/"):
                return download_parallel(url, dst)
            return download(url, dst)
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            log(f"[失败] {dst.name} 来源 {i+1}: {exc}")
    raise RuntimeError(f"所有来源均失败 {dst.name}: {last_err}")


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:  # noqa: BLE001
        pass
    force = "--force" in sys.argv[1:]
    FONT_DIR.mkdir(parents=True, exist_ok=True)
    ok_all = True
    for name, urls, min_bytes, kind in FILES:
        dst = FONT_DIR / name
        if not force and dst.exists():
            ok, msg = validate(dst, min_bytes, kind)
            if ok:
                log(f"[跳过] {name}: 已存在且有效 ({msg}) sha256={sha256_of(dst)[:16]}...")
                continue
            log(f"[重下] {name}: 现有文件无效 - {msg}")
        try:
            if kind == "smiley":
                import zipfile
                zip_tmp = FONT_DIR / "_smiley-sans.zip"
                download_any(urls, zip_tmp)
                with zipfile.ZipFile(zip_tmp) as zf:
                    member = next((n for n in zf.namelist() if n.endswith("SmileySans-Oblique.ttf")), None)
                    if not member:
                        raise RuntimeError("zip 中找不到 SmileySans-Oblique.ttf")
                    data = zf.read(member)
                dst.write_bytes(data)
                zip_tmp.unlink(missing_ok=True)
                log(f"      已从 zip 提取 {dst.name}: {len(data):,} bytes")
            else:
                download_any(urls, dst)
        except Exception as exc:  # noqa: BLE001
            ok_all = False
            log(f"[失败] {name}: {exc}")
            continue
        ok, msg = validate(dst, min_bytes, "ttf" if kind == "smiley" else kind)
        if not ok:
            ok_all = False
            log(f"[无效] {name}: {msg}")
            try:
                dst.unlink()
            except OSError:
                pass
        else:
            log(f"[有效] {name}: {msg} sha256={sha256_of(dst)[:16]}...")
    log("")
    log("结果: " + ("全部字体与许可文件就绪" if ok_all else "存在失败项，请查看上方日志"))
    if not ok_all:
        raise SystemExit(1)


if __name__ == "__main__":
    main()

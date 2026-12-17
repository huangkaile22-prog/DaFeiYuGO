#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
大肥鱼GO v0.2 — 字体下载脚本（simple任务执行员）

下载 3 个 OFL 中文字体到 assets/fonts/，并保存对应 OFL 许可文本：
  LXGWWenKai-Regular.ttf   霞鹜文楷 Regular（lxgw/LxgwWenKai 最新 release v1.530；仓库 fonts/TTF 下为同版文件）
  LXGWWenKai-Bold.ttf      霞鹜文楷 Medium（上游 release 没有 Bold 字重；按契约 §14 允许用
                           同族 Medium 粗体文件重命名为 LXGWWenKai-Bold.ttf）
  MaShanZheng-Regular.ttf  马善政楷体（google/fonts）
  OFL-LXGWWenKai.txt       LXGW WenKai 的 OFL 1.1 许可
  OFL-MaShanZheng.txt      Ma Shan Zheng 的 OFL 1.1 许可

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

USER_AGENT = "dafeiyu-go-assets/0.2 (+offline desktop app font fetcher)"
LXGW_VERSION = "v1.530"

# (目标文件名, [URL 候选...], 最小字节数, 类型)
FILES = [
    (
        "LXGWWenKai-Regular.ttf",
        [
            "https://raw.githubusercontent.com/lxgw/LxgwWenKai/main/fonts/TTF/LXGWWenKai-Regular.ttf",
            f"https://gh-proxy.com/https://github.com/lxgw/LxgwWenKai/releases/download/{LXGW_VERSION}/LXGWWenKai-Regular.ttf",
        ],
        15_000_000,
        "ttf",
    ),
    (
        "LXGWWenKai-Bold.ttf",
        [
            "https://raw.githubusercontent.com/lxgw/LxgwWenKai/main/fonts/TTF/LXGWWenKai-Medium.ttf",
            f"https://gh-proxy.com/https://github.com/lxgw/LxgwWenKai/releases/download/{LXGW_VERSION}/LXGWWenKai-Medium.ttf",
        ],
        15_000_000,
        "ttf",
    ),
    (
        "MaShanZheng-Regular.ttf",
        ["https://raw.githubusercontent.com/google/fonts/main/ofl/mashanzheng/MaShanZheng-Regular.ttf"],
        1_000_000,
        "ttf",
    ),
    (
        "OFL-LXGWWenKai.txt",
        ["https://raw.githubusercontent.com/lxgw/LxgwWenKai/main/OFL.txt"],
        2_000,
        "license",
    ),
    (
        "OFL-MaShanZheng.txt",
        ["https://raw.githubusercontent.com/google/fonts/main/ofl/mashanzheng/OFL.txt"],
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
            download_any(urls, dst)
        except Exception as exc:  # noqa: BLE001
            ok_all = False
            log(f"[失败] {name}: {exc}")
            continue
        ok, msg = validate(dst, min_bytes, kind)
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

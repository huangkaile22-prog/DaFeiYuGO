#!/usr/bin/env node
'use strict';

// 发布辅助：为 GitHub Release 生成 update.json（自动更新只接受与安装包 SHA-256/大小严格相符的清单）。
// 用法：
//   node scripts/make-update-manifest.js --version 0.7.0 --installer deliverables/DaFeiYuGO-0.7.0-setup.exe --notes "更新说明" --out deliverables/update.json
// 随后将安装包与 update.json 一并上传到 tag 与 version 相同的 GitHub Release。

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (!key.startsWith('--')) throw new Error('无法识别的参数：' + key);
    const val = argv[i + 1];
    if (val === undefined || val.startsWith('--')) throw new Error('参数缺少值：' + key);
    out[key.slice(2)] = val;
    i++;
  }
  return out;
}

function sha256File(file) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.allocUnsafe(1024 * 1024);
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) hash.update(buf.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const version = String(args.version || '').replace(/^v/i, '');
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) throw new Error('--version 必须是语义化版本号');
  if (!args.installer) throw new Error('缺少 --installer');
  const installer = path.resolve(args.installer);
  if (!fs.existsSync(installer) || !fs.statSync(installer).isFile()) throw new Error('安装包不存在：' + installer);
  const fileName = path.basename(installer);
  if (!/^[\x20-\x7e]+\.exe$/i.test(fileName)) throw new Error('安装包文件名必须是 ASCII 单层 .exe（自动更新要求）');
  const size = fs.statSync(installer).size;
  const sha256 = sha256File(installer);
  const manifest = { version, asset: fileName, sha256, size };
  if (args.notes !== undefined) manifest.notes = String(args.notes).slice(0, 12000);
  const outPath = path.resolve(args.out || path.join(path.dirname(installer), 'update.json'));
  fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify({ ok: true, outPath, version, asset: fileName, size, sha256, notesLength: manifest.notes ? manifest.notes.length : 0 }));
}

if (require.main === module) {
  try { main(); } catch (err) { console.error('生成 update.json 失败：' + (err && err.message ? err.message : err)); process.exit(1); }
}

module.exports = { sha256File };

'use strict';

// electron-builder afterPack hook：给打包出的主程序 exe（以及后续安装包/免安装版）
// 写入大肥鱼图标与中文版本信息。
// 本机 winCodeSign 在线下载不稳定，所以保留 signAndEditExecutable:false，
// 改用随仓库携带的 rcedit-x64.exe 离线修改 PE 资源（图标/版本信息）。

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

module.exports = async function afterPack(context) {
  const appOutDir = context.appOutDir;
  const exeName = context.packager.appInfo.productFilename + '.exe';
  const exePath = path.join(appOutDir, exeName);
  if (!fs.existsSync(exePath)) {
    console.warn('[after-pack] 未找到主程序 exe，跳过图标写入:', exePath);
    return;
  }
  // One native Electron entry point, even from shells that export ELECTRON_RUN_AS_NODE.
  const {flipFuses, FuseVersion, FuseV1Options} = require('@electron/fuses');
  await flipFuses(exePath, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false
  });
  const rcedit = path.join(__dirname, 'tools', 'rcedit-x64.exe');
  const icon = path.join(__dirname, '..', 'assets', 'icons', 'icon.ico');
  if (!fs.existsSync(rcedit) || !fs.existsSync(icon)) {
    throw new Error('[after-pack] 缺少 rcedit 或 icon.ico: ' + rcedit + ' / ' + icon);
  }
  const rawVersion = String(context.packager.appInfo.version || '0.4.0');
  const version = /^\d+(\.\d+){2}$/.test(rawVersion) ? rawVersion + '.0' : rawVersion;
  const args = [
    exePath,
    '--set-icon', icon,
    '--set-file-version', version,
    '--set-product-version', version,
    '--set-version-string', 'CompanyName', '大肥鱼GO',
    '--set-version-string', 'FileDescription', '大肥鱼GO',
    '--set-version-string', 'ProductName', '大肥鱼GO',
    '--set-version-string', 'OriginalFilename', exeName,
    '--set-version-string', 'LegalCopyright', 'Copyright © 2026 DaFeiYu',
    '--set-version-string', 'InternalName', '大肥鱼GO',
  ];
  let lastErr = null;
  for (let attempt = 1; attempt <= 12; attempt++) {
    try {
      execFileSync(rcedit, args, { stdio: attempt === 12 ? 'inherit' : 'ignore' });
      console.log('[after-pack] 已写入大肥鱼图标与版本信息:', exePath, version, attempt > 1 ? `(retry ${attempt})` : '');
      return;
    } catch (err) {
      lastErr = err;
      // 刚打包完成的 exe 可能被安全软件/打包进程短暂占用，稍等后重试。
      await new Promise((r) => setTimeout(r, 700));
    }
  }
  throw lastErr;
};

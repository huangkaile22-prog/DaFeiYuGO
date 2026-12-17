'use strict';

// 启动开发版 Electron。某些 Agent 环境会设置 ELECTRON_RUN_AS_NODE=1，
// 那样 electron.exe 会退化成 Node，这里显式去掉它再启动 GUI。
const { spawn } = require('node:child_process');
const path = require('node:path');
const electronPath = require('electron');

const root = path.join(__dirname, '..');
const extraArgs = process.argv.slice(2);
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(electronPath, ['.', ...extraArgs], {
  cwd: root,
  env,
  stdio: 'inherit',
  windowsHide: false,
});

child.on('error', (err) => {
  console.error('[run-electron] failed to start Electron:', err.message);
  process.exit(1);
});
child.on('exit', (code, signal) => {
  if (signal) {
    console.error('[run-electron] Electron exited with signal', signal);
    process.exit(1);
  }
  process.exit(code ?? 0);
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  summarizeWatchdogFile,
  archivePreviousWatchdog,
  buildWatchdogExportSection,
  startMainWatchdog,
} = require('../../src/main/watchdog');

function tempDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'dafeiyu-watchdog-test-')); }
function removeDir(dir) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ } }
function wait(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

test('v0.8.2 看门狗：摘要解析 stall.begin/alive/end 与 cleanStop', () => {
  const dir = tempDir();
  try {
    const file = path.join(dir, 'watchdog.log');
    const lines = [
      { ts: '2026-12-22T01:00:00.000Z', event: 'watchdog.started', pid: 123 },
      { ts: '2026-12-22T01:00:10.000Z', event: 'main.stall.begin', silentMs: 2700, phase: 'records.save', lastBeatSeq: 9, lastBeatAt: '2026-12-22T01:00:07.300Z' },
      { ts: '2026-12-22T01:00:15.000Z', event: 'main.stall.alive', silentMs: 7700, phase: 'records.save' },
      { ts: '2026-12-22T01:00:17.000Z', event: 'main.stall.end', durationMs: 9600, phase: 'records.save', reason: 'beat' },
      { ts: '2026-12-22T01:00:30.000Z', event: 'watchdog.alive', phase: 'idle' },
      { ts: '2026-12-22T01:01:00.000Z', event: 'watchdog.stopped', reason: 'before-quit' },
    ];
    fs.writeFileSync(file, lines.map((x) => JSON.stringify(x)).join('\n') + '\n');
    const summary = summarizeWatchdogFile(file);
    assert.equal(summary.lines, 6);
    assert.equal(summary.cleanStop, true);
    assert.equal(summary.stalls.length, 1);
    assert.equal(summary.stalls[0].phase, 'records.save');
    assert.equal(summary.stalls[0].durationMs, 9600);
    assert.equal(summary.stalls[0].unfinished, undefined);
    assert.equal(summary.lastEvent.event, 'watchdog.stopped');
  } finally { removeDir(dir); }
});

test('v0.8.2 看门狗：未结束 stall 标记 unfinished，未 cleanStop 可判断异常结束', () => {
  const dir = tempDir();
  try {
    const file = path.join(dir, 'watchdog.log');
    fs.writeFileSync(file, [
      JSON.stringify({ ts: '2026-12-22T01:00:00.000Z', event: 'watchdog.started' }),
      JSON.stringify({ ts: '2026-12-22T01:00:15.000Z', event: 'main.stall.begin', silentMs: 2700, phase: 'game.save', lastBeatSeq: 20 }),
      JSON.stringify({ ts: '2026-12-22T01:00:20.000Z', event: 'main.stall.alive', silentMs: 7700, phase: 'game.save' }),
    ].join('\n') + '\n');
    const summary = summarizeWatchdogFile(file);
    assert.equal(summary.cleanStop, false);
    assert.equal(summary.stalls.length, 1);
    assert.equal(summary.stalls[0].unfinished, true);
    assert.equal(summary.stalls[0].phase, 'game.save');
    assert.equal(summary.stalls[0].lastSeenSilentMs, 7700);
    assert.equal(summarizeWatchdogFile(path.join(dir, 'missing.log')), null);
  } finally { removeDir(dir); }
});

test('v0.8.2 看门狗：启动前归档 old watchdog.log，导出含 prev 与当前文本', () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, 'watchdog.log'), JSON.stringify({ ts: '2026-12-22T01:00:00.000Z', event: 'watchdog.stopped' }) + '\n');
    const prev = archivePreviousWatchdog(dir);
    assert.ok(prev && prev.cleanStop === true && prev.archived === true && prev.archivedName === 'watchdog-prev.log');
    assert.equal(fs.existsSync(path.join(dir, 'watchdog.log')), false);
    assert.equal(fs.existsSync(path.join(dir, 'watchdog-prev.log')), true);
    fs.writeFileSync(path.join(dir, 'watchdog.log'), JSON.stringify({ ts: '2026-12-22T02:00:00.000Z', event: 'watchdog.started' }) + '\n');
    const section = buildWatchdogExportSection(dir);
    assert.ok(section.includes('独立看门狗日志'));
    assert.ok(section.includes('watchdog-prev.log'));
    assert.ok(section.includes('watchdog.log'));
    assert.ok(section.includes('watchdog.stopped'));
    assert.ok(section.includes('watchdog.started'));
    assert.equal(buildWatchdogExportSection(tempDir()), '');
  } finally { removeDir(dir); }
});

test('v0.8.2 看门狗：真实 Worker 在主线程被同步阻塞时仍写 main.stall.begin/end', async () => {
  const dir = tempDir();
  const errors = [];
  const ctl = startMainWatchdog({
    logDir: dir, stallMs: 150, checkMs: 30, aliveMs: 5000, beatIntervalMs: 40,
    onError: (err) => errors.push(String(err && err.message || err)),
  });
  try {
    await wait(150);
    const busyFor = 650;
    const t0 = Date.now();
    while (Date.now() - t0 < busyFor) { /* 模拟主线程同步 IO/JSON/fsync 阻塞 */ }
    await wait(350);
    const file = path.join(dir, 'watchdog.log');
    const raw = fs.readFileSync(file, 'utf8');
    assert.ok(raw.includes('watchdog.started'), 'worker writes started');
    assert.ok(raw.includes('main.stall.begin'), 'worker detects main-thread stall while main is blocked');
    assert.ok(raw.includes('main.stall.end'), 'worker records stall end after main resumes');
    const summary = summarizeWatchdogFile(file);
    assert.ok(summary && summary.stalls.length >= 1, 'summary contains stall');
    assert.ok(summary.stalls[0].durationMs >= 300, 'stall duration approximates busy time: ' + (summary.stalls[0] && summary.stalls[0].durationMs));
    assert.equal(errors.length, 0);
    ctl.stop('test-done');
    await wait(500);
    const after = fs.readFileSync(file, 'utf8');
    assert.ok(after.includes('watchdog.stopped'), 'worker records clean stop');
    assert.equal(summarizeWatchdogFile(file).cleanStop, true);
  } finally {
    try { ctl.stop('finally'); } catch { /* ignore */ }
    await wait(350);
    removeDir(dir);
  }
});

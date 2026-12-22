'use strict';

/**
 * v0.8.2 诊断试用版：独立看门狗（Worker 线程）。
 *
 * 目的：下一次卡死时，把“主进程事件循环到底有没有被堵、堵在哪一步、堵了多久”
 * 变成可判定的事实，而不是再从日志缺失去猜。
 *
 * - 主线程每 1 秒向 Worker 发一次 beat，并附带当前阶段（records.save / game.save / metrics ...）。
 * - Worker 有独立事件循环；主线程被同步 IO/JSON/fsync 堵住时，Worker 仍能每 0.5 秒检查，
 *   超过 stallMs 就把 `main.stall.begin` 写到独立的 logs/watchdog.log（不经过主线程/logger）。
 * - 主线程恢复后，下一次 beat 让 Worker 写 `main.stall.end`（含 durationMs）。
 * - 正常退出时写 `watchdog.stopped`；下次启动如果没有 stopped，就可判断上次是非正常结束。
 * - 每次启动把上一次的 watchdog.log 归档为 watchdog-prev.log，并把摘要写入 main.log。
 * - 导出日志时把两个 watchdog 文件追加到导出文本末尾。
 *
 * 该 Worker 只能证明/记录主进程事件循环阻塞；若整机休眠、进程被强杀或 GPU 卡死但主循环仍在跑，
 * 它不会产生 stall（或会看到 power.* 事件），这本身就是有价值的区分信息。
 */

const fs = require('node:fs');
const path = require('node:path');
const { Worker } = require('node:worker_threads');

const WORKER_SOURCE = [
  "'use strict';",
  "const { parentPort, workerData } = require('node:worker_threads');",
  "const fs = require('node:fs');",
  "const path = require('node:path');",
  'const logPath = workerData.logPath;',
  'const STALL_MS = Number(workerData.stallMs) || 2500;',
  'const CHECK_MS = Number(workerData.checkMs) || 500;',
  'const ALIVE_MS = Number(workerData.aliveMs) || 60000;',
  'const MAX_BYTES = Number(workerData.maxBytes) || 2097152;',
  'let lastBeatAt = Date.now();',
  'let lastBeat = null;',
  "let currentPhase = 'boot';",
  'let inStall = false;',
  'let stallStartAt = 0;',
  'let stallLastBeat = null;',
  'let lastAliveAt = Date.now();',
  "let lastPower = '';",
  'let stopped = false;',
  'function write(event, data) {',
  '  try {',
  '    fs.mkdirSync(path.dirname(logPath), { recursive: true });',
  '    try { if (fs.statSync(logPath).size > MAX_BYTES) fs.renameSync(logPath, logPath + \'.1\'); } catch {}',
  "    fs.appendFileSync(logPath, JSON.stringify(Object.assign({ ts: new Date().toISOString(), event }, data || {})) + '\\n', 'utf8');",
  '  } catch {}',
  '}',
  'function endStall(now, reason) {',
  '  if (!inStall) return;',
  '  inStall = false;',
  '  const durationMs = now - stallStartAt;',
  "  write('main.stall.end', { durationMs, silentMs: durationMs, phase: (stallLastBeat && stallLastBeat.phase) || '', lastBeatSeq: stallLastBeat && stallLastBeat.seq || null, reason: reason || 'beat', uptimeSec: Math.round(process.uptime()) });",
  '}',
  "parentPort.on('message', (msg) => {",
  "  if (!msg || typeof msg !== 'object') return;",
  "  if (msg.type === 'beat') {",
  '    const now = Date.now();',
  '    lastBeatAt = now;',
  '    lastBeat = { seq: msg.seq, phase: msg.phase || currentPhase, ts: msg.ts || now, rendererSilentMs: msg.rendererSilentMs, uptimeSec: msg.uptimeSec };',
  '    if (msg.phase) currentPhase = String(msg.phase).slice(0, 120);',
  "    if (inStall) endStall(now, 'beat');",
  "  } else if (msg.type === 'phase') {",
  "    currentPhase = String(msg.phase || '').slice(0, 120);",
  "  } else if (msg.type === 'power') {",
  "    lastPower = String(msg.name || '');",
  "    if (['suspend', 'resume', 'lock-screen', 'unlock-screen'].includes(lastPower)) {",
  '      // 系统休眠/锁屏会让主线程和 Worker 一起停摆，不能误报成主线程阻塞；醒来时重置基线。',
  '      lastBeatAt = Date.now();',
  "      if (inStall) endStall(Date.now(), 'power:' + lastPower);",
  "      write('power.' + lastPower, {});",
  '    }',
  "  } else if (msg.type === 'stop') {",
  '    stopped = true;',
  '    try { clearInterval(timer); } catch {}',
  "    endStall(Date.now(), 'stop');",
  "    write('watchdog.stopped', { reason: msg.reason || 'stop', uptimeSec: Math.round(process.uptime()) });",
  '    try { parentPort.close(); } catch {}',
  '  }',
  '});',
  'const timer = setInterval(() => {',
  '  try {',
  '    if (stopped) return;',
  '    const now = Date.now();',
  '    const silentMs = now - lastBeatAt;',
  '    if (!inStall && silentMs >= STALL_MS) {',
  '      inStall = true;',
  '      stallStartAt = lastBeatAt;',
  '      stallLastBeat = lastBeat;',
  "      write('main.stall.begin', { silentMs, phase: currentPhase || (lastBeat && lastBeat.phase) || '', lastBeatSeq: lastBeat && lastBeat.seq || null, lastBeatAt: new Date(lastBeatAt).toISOString(), lastBeatPhase: lastBeat && lastBeat.phase || '', lastPower, uptimeSec: Math.round(process.uptime()) });",
  '    }',
  '    if (inStall && now - lastAliveAt >= 5000) {',
  '      lastAliveAt = now;',
  "      write('main.stall.alive', { silentMs: now - lastBeatAt, phase: currentPhase || '', lastBeatSeq: lastBeat && lastBeat.seq || null, uptimeSec: Math.round(process.uptime()) });",
  '    }',
  '    if (!inStall && now - lastAliveAt >= ALIVE_MS) {',
  '      lastAliveAt = now;',
  "      write('watchdog.alive', { phase: currentPhase || '', lastBeatSeq: lastBeat && lastBeat.seq || null, uptimeSec: Math.round(process.uptime()) });",
  '    }',
  '  } catch {}',
  '}, CHECK_MS);',
  "write('watchdog.started', { pid: process.pid, stallMs: STALL_MS, checkMs: CHECK_MS, aliveMs: ALIVE_MS });",
].join('\n');

function readTailText(file, maxBytes) {
  try {
    const st = fs.statSync(file);
    const size = Number(st.size) || 0;
    const cap = Math.max(1024, Number(maxBytes) || 131072);
    if (size <= cap) return fs.readFileSync(file, 'utf8');
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.allocUnsafe(cap);
      fs.readSync(fd, buf, 0, cap, size - cap);
      return '…（仅显示末尾 ' + cap + ' 字节）\n' + buf.toString('utf8');
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return '';
  }
}

function summarizeWatchdogFile(file) {
  let raw = '';
  try { raw = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const lines = raw.split(/\r?\n/).filter(Boolean);
  const events = [];
  for (const line of lines) {
    if (events.length > 400) events.shift();
    try {
      const obj = JSON.parse(line);
      if (obj && typeof obj === 'object' && typeof obj.event === 'string') events.push(obj);
    } catch { /* 忽略坏行 */ }
  }
  const stalls = [];
  let open = null;
  for (const e of events) {
    if (e.event === 'main.stall.begin') {
      if (open) stalls.push(Object.assign({}, open, { unfinished: true }));
      open = { startedAt: e.ts, phase: e.phase || '', lastBeatSeq: e.lastBeatSeq == null ? null : e.lastBeatSeq, lastBeatPhase: e.lastBeatPhase || '', lastBeatAt: e.lastBeatAt || null, lastPower: e.lastPower || '' };
    } else if (e.event === 'main.stall.alive' && open) {
      open.lastSeenSilentMs = e.silentMs;
    } else if (e.event === 'main.stall.end' && open) {
      open.endedAt = e.ts;
      open.durationMs = e.durationMs == null ? null : e.durationMs;
      open.endReason = e.reason || '';
      stalls.push(open);
      open = null;
    }
  }
  if (open) stalls.push(Object.assign({}, open, { unfinished: true }));
  const last = events.length ? events[events.length - 1] : null;
  let bytes = 0;
  try { bytes = fs.statSync(file).size; } catch { /* ignore */ }
  return {
    bytes,
    lines: lines.length,
    cleanStop: !!(last && last.event === 'watchdog.stopped'),
    lastEvent: last || null,
    stalls: stalls.slice(-12),
    events: events.slice(-30),
  };
}

/** 启动前归档上一次的 watchdog.log，并返回摘要；摘要会写入 main.log 的 watchdog.previous。 */
function archivePreviousWatchdog(logDir) {
  const file = path.join(logDir, 'watchdog.log');
  if (!fs.existsSync(file)) return null;
  const summary = summarizeWatchdogFile(file);
  let archived = false;
  try {
    fs.renameSync(file, path.join(logDir, 'watchdog-prev.log'));
    archived = true;
  } catch { /* 归档失败不阻断启动；仍可读原文件 */ }
  return { ...(summary || {}), archived, archivedName: archived ? 'watchdog-prev.log' : null };
}

function buildWatchdogExportSection(logDir, options = {}) {
  const maxBytes = Math.max(4096, Number(options.maxBytes) || 65536);
  const parts = [];
  for (const name of ['watchdog-prev.log', 'watchdog.log.1', 'watchdog.log']) {
    const file = path.join(logDir, name);
    if (!fs.existsSync(file)) continue;
    const tail = readTailText(file, maxBytes);
    if (!tail) continue;
    const label = name === 'watchdog.log' ? '本次运行' : (name === 'watchdog-prev.log' ? '上次运行' : '本次运行（轮转旧档）');
    parts.push('--- ' + name + '（' + label + '；独立 Worker 线程写入） ---\n' + tail.replace(/\s+$/, '') + '\n');
  }
  if (!parts.length) return '';
  return '\n============================================================\n 独立看门狗日志（主线程被堵时仍可写入）\n============================================================\n' + parts.join('');
}

/**
 * 启动主进程看门狗控制器。
 * @param {{logDir:string, stallMs?:number, checkMs?:number, aliveMs?:number, beatIntervalMs?:number, getRendererSilentMs?:()=>number|null, onError?:(err:any)=>void}} options
 */
function startMainWatchdog(options = {}) {
  const logDir = options.logDir;
  if (!logDir) throw new Error('watchdog logDir required');
  const logPath = path.join(logDir, 'watchdog.log');
  let previous = null;
  try { previous = archivePreviousWatchdog(logDir); } catch { previous = null; }
  let phase = 'boot';
  let seq = 0;
  let worker = null;
  let beatTimer = null;
  let stopped = false;
  try {
    worker = new Worker(WORKER_SOURCE, {
      eval: true,
      workerData: {
        logPath,
        stallMs: Number(options.stallMs) || 2500,
        checkMs: Number(options.checkMs) || 500,
        aliveMs: Number(options.aliveMs) || 60000,
        maxBytes: 2 * 1024 * 1024,
      },
    });
    worker.unref();
    worker.on('error', (err) => { try { if (typeof options.onError === 'function') options.onError(err); } catch { /* ignore */ } });
  } catch (err) {
    try { if (typeof options.onError === 'function') options.onError(err); } catch { /* ignore */ }
  }
  if (worker) {
    try {
      beatTimer = setInterval(() => {
        if (stopped) return;
        seq++;
        let rendererSilentMs = null;
        try { rendererSilentMs = typeof options.getRendererSilentMs === 'function' ? options.getRendererSilentMs() : null; } catch { /* ignore */ }
        try { worker.postMessage({ type: 'beat', seq, phase, ts: Date.now(), rendererSilentMs, uptimeSec: Math.round(process.uptime()) }); } catch { /* ignore */ }
      }, Number(options.beatIntervalMs) > 0 ? Number(options.beatIntervalMs) : 1000);
      if (typeof beatTimer.unref === 'function') beatTimer.unref();
    } catch { /* ignore */ }
  }
  return {
    previous,
    setPhase(next) {
      const p = String(next == null ? '' : next).slice(0, 120);
      if (p === phase) return;
      phase = p;
      try { if (worker) worker.postMessage({ type: 'phase', phase }); } catch { /* ignore */ }
    },
    power(name) {
      try { if (worker) worker.postMessage({ type: 'power', name: String(name || '') }); } catch { /* ignore */ }
    },
    stop(reason) {
      if (stopped) return;
      stopped = true;
      if (beatTimer) { clearInterval(beatTimer); beatTimer = null; }
      try { if (worker) worker.postMessage({ type: 'stop', reason: reason || 'quit' }); } catch { /* ignore */ }
      // 主线程同步再落一条 stopped：避免应用退出太快、Worker 来不及收到 stop 消息而被误判为异常结束。
      try {
        fs.mkdirSync(logDir, { recursive: true });
        fs.appendFileSync(logPath, JSON.stringify({ ts: new Date().toISOString(), event: 'watchdog.stopped', reason: reason || 'quit', source: 'main-sync' }) + '\n', 'utf8');
      } catch { /* ignore */ }
      const w = worker;
      setTimeout(() => { try { if (w) w.terminate(); } catch { /* ignore */ } }, 300).unref?.();
    },
    state() { return { seq, phase, hasWorker: !!worker }; },
  };
}

module.exports = {
  WORKER_SOURCE,
  summarizeWatchdogFile,
  archivePreviousWatchdog,
  buildWatchdogExportSection,
  startMainWatchdog,
};

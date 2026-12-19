'use strict';

/**
 * KataGo 分析引擎子进程管理（EventEmitter）。
 *
 * - 常驻 `katago.exe analysis -model <runtimeDir>/model.txt.gz -config <runtimeDir>/analysis.cfg`。
 * - 以可写 workDir 作为 cwd 启动（analysis.cfg 里 logDir=logs 是相对路径，日志落在 workDir/logs），
 *   安装目录（resources/katago）只读时也不受影响。
 * - 逐行解析 stdout JSON，按 id 匹配 pending；进程退出 / 超时 reject 所有 pending，可再次 start()。
 * - 对外：start() / stop() / restart() / analyze() / getMove() / getStatus() / getInfo()，
 *   事件：'status'（{ready,status,message,backend,model}）、'ready'、'error'（仅当有监听者时触发）、'log'。
 */

const { EventEmitter } = require('node:events');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { GoGame } = require('./go-engine');

// v0.7：用户反馈整体偏难，五档战力整体向下平移一档。
// 新「摸鱼」比原摸鱼更轻（12 visits、候选取前 8），新「全力」只到原「认真」的强度（100 visits、前 2），
// 不再使用原来的 160 visits / top1 最高强度。
const DIFFICULTY_VISITS = { relaxed: 12, casual: 24, friendly: 38, serious: 60, master: 100 };
// 候选手数：新摸鱼 top8 → 新陪练（原摸鱼）top6 → 新棋友（原陪练）top5 → 新认真（原棋友）top3 → 新全力（原认真）top2
const DIFFICULTY_TOP_N = { relaxed: 8, casual: 6, friendly: 5, serious: 3, master: 2 };
const RELAXED_TOP_N = 8;
const CASUAL_TOP_N = 6;
const FRIENDLY_TOP_N = 5;
const SERIOUS_TOP_N = 3;
const MASTER_TOP_N = 2;
// 避免选出过于离谱的着法：与 root 的差距超过以下阈值时不进入候选池（全部超限时退回原始候选）
const MAX_CANDIDATE_WINRATE_LOSS = 0.3;
const MAX_CANDIDATE_SCORE_LOSS = 15;
const DEFAULT_MAX_VISITS = 60;
const MIN_VISITS = 1;
const MAX_VISITS_LIMIT = 500;
const DEFAULT_START_TIMEOUT_MS = 30000;
const DEFAULT_REQUEST_TIMEOUT_MS = 30000;
const STDERR_TAIL_LIMIT = 6000;
const MAX_ERROR_LENGTH = 320;

function makeError(message, code) {
  const err = new Error(message);
  if (code) err.code = code;
  return err;
}

function positiveNumber(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function finiteOr(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function intOr(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function normalizeMoveToken(move) {
  if (typeof move !== 'string') return '';
  const s = move.trim();
  if (!s) return '';
  if (s.toLowerCase() === 'pass') return 'pass';
  return s.toUpperCase();
}

class KataGoEngine extends EventEmitter {
  /**
   * @param {object} [options]
   * @param {string} [options.runtimeDir] 含 katago.exe / model.txt.gz / analysis.cfg 的目录
   * @param {string} [options.workDir] 可写工作目录（cwd），默认 os.tmpdir()/dafeiyu-katago
   */
  constructor(options = {}) {
    super();
    const opts = options && typeof options === 'object' ? options : {};
    const envDir = process.env.DAFEIYU_KATAGO_DIR;
    this.runtimeDir = opts.runtimeDir || envDir || path.resolve(__dirname, '..', '..', 'vendor', 'katago', 'runtime');
    this.workDir = opts.workDir || path.join(os.tmpdir(), 'dafeiyu-katago');
    const exeName = process.platform === 'win32' ? 'katago.exe' : 'katago';
    this.exePath = opts.exePath || path.join(this.runtimeDir, exeName);
    this.modelPath = opts.modelPath || path.join(this.runtimeDir, 'model.txt.gz');
    this.configPath = opts.configPath || path.join(this.runtimeDir, 'analysis.cfg');
    this.startTimeoutMs = positiveNumber(opts.startTimeoutMs, DEFAULT_START_TIMEOUT_MS);
    this.requestTimeoutMs = positiveNumber(opts.requestTimeoutMs, DEFAULT_REQUEST_TIMEOUT_MS);
    this.random = typeof opts.random === 'function' ? opts.random : Math.random;

    this.backend = opts.backend || 'Eigen (CPU)';
    this.model = opts.model || 'b10c128';

    this.ready = false;
    this.status = 'idle';
    this.message = '引擎尚未启动';

    this._child = null;
    this._startPromise = null;
    this._pendingStart = null;
    this._pending = new Map();
    this._nextId = 1;
    this._stdoutBuffer = '';
    this._stderrBuffer = '';
    this._stderrTail = '';
    this._stopping = false;
    this._expectedKill = false;
  }

  // ------------------------------------------------------------------ 状态

  getStatus() {
    return {
      ready: this.ready,
      status: this.status,
      message: this.message,
      backend: this.backend,
      model: this.model
    };
  }

  /** getStatus 的别名，便于主进程装配。 */
  getInfo() {
    return this.getStatus();
  }

  _setStatus(status, message) {
    this.status = status;
    this.ready = status === 'ready';
    this.message = message || '';
    const payload = this.getStatus();
    this.emit('status', payload);
  }

  _emitError(err) {
    if (this.listenerCount('error') > 0) {
      try {
        this.emit('error', err);
      } catch {
        /* 监听者内部错误不应影响引擎 */
      }
    }
  }

  _stderrSummary() {
    const tail = this._stderrTail.replace(/\r/g, '').trim();
    if (!tail) return '';
    const lines = tail.split('\n').filter(Boolean);
    const last = lines[lines.length - 1] || '';
    return last.length > 200 ? last.slice(-200) : last;
  }

  _errorText(err) {
    let msg = String((err && err.message) || err || '未知错误').replace(/\s+/g, ' ').trim();
    if (!msg) msg = '未知错误';
    if (msg.length > MAX_ERROR_LENGTH) msg = msg.slice(0, MAX_ERROR_LENGTH) + '…';
    return msg;
  }

  // ------------------------------------------------------------------ 启动 / 停止

  start() {
    if (this.ready && this._child && this._child.exitCode === null && !this._child.killed) {
      return Promise.resolve(this.getStatus());
    }
    if (this._startPromise) return this._startPromise;
    const p = this._doStart();
    this._startPromise = p;
    const clear = () => {
      if (this._startPromise === p) this._startPromise = null;
    };
    p.then(clear, clear);
    return p;
  }

  async restart() {
    await this.stop();
    return this.start();
  }

  async _doStart() {
    // 清理遗留进程（例如上一次超时后尚未退出的）
    if (this._child) {
      const old = this._child;
      this._child = null;
      try {
        old.kill();
      } catch {
        /* 忽略 */
      }
    }
    this._expectedKill = false;
    this._stopping = false;

    const wasError = this.status === 'error';
    this._setStatus(wasError ? 'restarting' : 'starting', wasError ? '正在重启 KataGo…' : '正在启动 KataGo…');

    // 文件检查：给出友好、可定位的错误
    const checks = [
      [this.exePath, 'KataGo 引擎文件（katago.exe）'],
      [this.modelPath, 'KataGo 模型文件（model.txt.gz）'],
      [this.configPath, 'KataGo 配置文件（analysis.cfg）']
    ];
    for (const [file, label] of checks) {
      let exists = false;
      try {
        exists = fs.existsSync(file);
      } catch {
        exists = false;
      }
      if (!exists) {
        const err = makeError(`找不到${label}：${file}`, 'ENOENT');
        this._setStatus('error', err.message);
        this._emitError(err);
        throw err;
      }
    }

    try {
      fs.mkdirSync(this.workDir, { recursive: true });
    } catch (err) {
      const wrapped = makeError('无法创建 KataGo 工作目录：' + this._errorText(err), 'WORKDIR');
      this._setStatus('error', wrapped.message);
      this._emitError(wrapped);
      throw wrapped;
    }
    try {
      // 日志目录失败不应影响引擎启动（analysis.cfg 的 logDir=logs 相对 cwd）
      fs.mkdirSync(path.join(this.workDir, 'logs'), { recursive: true });
    } catch {
      /* 忽略：让 KataGo 自行处理日志目录 */
    }

    let child;
    try {
      child = spawn(this.exePath, ['analysis', '-model', this.modelPath, '-config', this.configPath], {
        cwd: this.workDir,
        env: { ...process.env },
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      });
    } catch (err) {
      const wrapped = makeError('无法启动 KataGo：' + this._errorText(err), 'SPAWN');
      this._setStatus('error', wrapped.message);
      this._emitError(wrapped);
      throw wrapped;
    }

    this._child = child;
    this._stdoutBuffer = '';
    this._stderrBuffer = '';
    this._stderrTail = '';

    return new Promise((resolve, reject) => {
      const startState = { resolve, reject, timer: null, done: false };
      startState.timer = setTimeout(() => {
        if (startState.done) return;
        this._failStart(child, makeError(`KataGo 启动超时（${Math.round(this.startTimeoutMs / 1000)} 秒）`, 'TIMEOUT'));
      }, this.startTimeoutMs);
      if (startState.timer && typeof startState.timer.unref === 'function') startState.timer.unref();
      this._pendingStart = startState;

      if (child.stdout) {
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (chunk) => this._onStdout(child, chunk));
      }
      if (child.stderr) {
        child.stderr.setEncoding('utf8');
        child.stderr.on('data', (chunk) => this._onStderr(child, chunk));
      }
      if (child.stdin) {
        child.stdin.on('error', () => {
          /* 进程退出后写入会 EPIPE；由 exit 处理逻辑统一报告 */
        });
      }
      child.on('error', (err) => {
        const wrapped = makeError('KataGo 进程启动失败：' + this._errorText(err), 'SPAWN');
        if (this._pendingStart && this._child === child) {
          this._failStart(child, wrapped);
          return;
        }
        if (this._child === child) {
          // 运行中出错：按进程失败处理，reject 所有 pending 并允许重新 start()
          this._child = null;
          this._rejectAllPending(wrapped);
          this._setStatus('error', wrapped.message);
          this._emitError(wrapped);
          try {
            child.kill();
          } catch {
            /* 忽略 */
          }
        }
      });
      child.on('exit', (code, signal) => this._onChildExit(child, code, signal));
    });
  }

  _startSucceeded(child) {
    const st = this._pendingStart;
    if (!st || st.done || this._child !== child) return;
    st.done = true;
    if (st.timer) clearTimeout(st.timer);
    this._pendingStart = null;
    this._setStatus('ready', 'KataGo 已就绪');
    this.emit('ready', this.getStatus());
    try {
      st.resolve(this.getStatus());
    } catch {
      /* 忽略 */
    }
  }

  _failStart(child, err) {
    const st = this._pendingStart;
    if (st && !st.done) {
      st.done = true;
      if (st.timer) clearTimeout(st.timer);
      this._pendingStart = null;
      this._setStatus('error', this._errorText(err));
      this._emitError(err);
      try {
        st.reject(err);
      } catch {
        /* 忽略 */
      }
    }
    if (this._child === child && child) {
      // 启动失败：终止子进程；exit 事件不再重复报告
      this._expectedKill = true;
      this._child = null;
      this._rejectAllPending(makeError('KataGo 引擎启动失败', 'START_FAILED'));
      try {
        child.kill();
      } catch {
        /* 忽略 */
      }
    }
  }

  /**
   * 停止引擎：reject 所有 pending，关闭 stdin 并结束子进程（2 秒后仍未退出则强杀）。
   */
  async stop() {
    this._stopping = true;
    const err = makeError('KataGo 引擎已停止', 'STOPPED');
    const child = this._child;

    const st = this._pendingStart;
    if (st && !st.done) {
      st.done = true;
      if (st.timer) clearTimeout(st.timer);
      this._pendingStart = null;
      try {
        st.reject(err);
      } catch {
        /* 忽略 */
      }
    }
    this._rejectAllPending(err);

    if (!child) {
      if (this.status !== 'idle') this._setStatus('idle', '引擎已停止');
      this._stopping = false;
      return;
    }

    await new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          /* 忽略 */
        }
        finish();
      }, 2000);
      if (timer && typeof timer.unref === 'function') timer.unref();
      child.once('exit', finish);
      child.once('close', finish);
      try {
        if (child.stdin && !child.stdin.destroyed) child.stdin.end();
      } catch {
        /* 忽略 */
      }
      try {
        child.kill();
      } catch {
        /* 忽略 */
      }
    });

    if (this._child === child) {
      this._child = null;
      this._stdoutBuffer = '';
      this._stderrBuffer = '';
    }
    if (this.status !== 'idle') this._setStatus('idle', '引擎已停止');
    this._stopping = false;
  }

  _onStdout(child, chunk) {
    if (this._child !== child) return;
    this._stdoutBuffer += String(chunk);
    let index;
    while ((index = this._stdoutBuffer.indexOf('\n')) >= 0) {
      const line = this._stdoutBuffer.slice(0, index).replace(/\r$/, '').trim();
      this._stdoutBuffer = this._stdoutBuffer.slice(index + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        // 非 JSON 输出（极少见）仅记录到 stderr 尾部，不刷屏
        this._appendStderr(line);
        continue;
      }
      this._handleMessage(msg);
    }
    if (this._stdoutBuffer.length > 1024 * 1024) this._stdoutBuffer = '';
  }

  _appendStderr(line) {
    const text = String(line || '');
    this._stderrTail += text + '\n';
    if (this._stderrTail.length > STDERR_TAIL_LIMIT) {
      this._stderrTail = this._stderrTail.slice(-STDERR_TAIL_LIMIT);
    }
  }

  _onStderr(child, chunk) {
    if (this._child !== child) return;
    this._stderrBuffer += String(chunk);
    let index;
    while ((index = this._stderrBuffer.indexOf('\n')) >= 0) {
      const line = this._stderrBuffer.slice(0, index).replace(/\r$/, '');
      this._stderrBuffer = this._stderrBuffer.slice(index + 1);
      this._handleStderrLine(child, line);
    }
    if (this._stderrBuffer.length > 16384) {
      // 超长无换行输出：截断保留尾部
      this._appendStderr(this._stderrBuffer.slice(-2048));
      this._stderrBuffer = '';
    }
  }

  _handleStderrLine(child, line) {
    if (!line) return;
    this._appendStderr(line);
    if (this.listenerCount('log') > 0) {
      try {
        this.emit('log', line);
      } catch {
        /* 忽略监听者错误 */
      }
    }
    const modelMatch = /Model name:\s*([A-Za-z0-9_.-]+)/.exec(line);
    if (modelMatch) {
      const shortName = modelMatch[1].split('-')[0];
      if (shortName) this.model = shortName;
    }
    if (!this.ready && this._pendingStart && this._child === child && /ready to begin handling requests/i.test(line)) {
      this._startSucceeded(child);
    }
  }

  _handleMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    const id = msg.id;
    if (id === undefined || id === null) return;
    const pending = this._pending.get(id);
    if (!pending) return;
    // 搜索中间结果（若配置开启 reportDuringSearchEvery）不算最终结果
    if (msg.isDuringSearch === true) return;

    this._pending.delete(id);
    if (pending.timer) clearTimeout(pending.timer);
    if (typeof msg.error === 'string' && msg.error) {
      pending.reject(makeError('KataGo 分析失败：' + msg.error.slice(0, 200), 'ENGINE_ERROR'));
    } else if (msg.warning && !msg.rootInfo && !Array.isArray(msg.moveInfos)) {
      pending.reject(makeError('KataGo 警告：' + String(msg.warning).slice(0, 200), 'ENGINE_ERROR'));
    } else if (!msg.rootInfo) {
      pending.reject(makeError('KataGo 返回了不完整的分析结果', 'BAD_RESPONSE'));
    } else {
      pending.resolve(msg);
    }
  }

  _onChildExit(child, code, signal) {
    if (this._child !== child) return;
    this._child = null;
    this._stdoutBuffer = '';
    this._stderrBuffer = '';
    const exitInfo = `code=${code === null ? 'null' : code}${signal ? ', signal=' + signal : ''}`;

    const st = this._pendingStart;
    if (st && !st.done) {
      st.done = true;
      if (st.timer) clearTimeout(st.timer);
      this._pendingStart = null;
      const intentional = this._stopping;
      const err = makeError(intentional ? 'KataGo 引擎已停止' : `KataGo 启动失败：进程退出（${exitInfo}）`, intentional ? 'STOPPED' : 'PROCESS_EXIT');
      this._rejectAllPending(err);
      if (intentional) {
        this._setStatus('idle', '引擎已停止');
      } else {
        const tail = this._stderrSummary();
        this._setStatus('error', err.message + (tail ? '：' + tail : ''));
        this._emitError(err);
      }
      try {
        st.reject(err);
      } catch {
        /* 忽略 */
      }
      this._expectedKill = false;
      return;
    }

    const intentional = this._stopping;
    const wasExpectedKill = this._expectedKill;
    this._expectedKill = false;
    const err = makeError(
      intentional ? 'KataGo 引擎已停止' : `KataGo 进程意外退出（${exitInfo}）`,
      intentional ? 'STOPPED' : 'PROCESS_EXIT'
    );
    this._rejectAllPending(err);

    if (intentional) {
      if (this.status !== 'idle') this._setStatus('idle', '引擎已停止');
    } else if (wasExpectedKill) {
      // 已经由超时/失败路径设置过 error 状态，不重复报告
    } else {
      const tail = this._stderrSummary();
      this._setStatus('error', err.message + (tail ? '：' + tail : ''));
      this._emitError(err);
    }
  }

  _rejectAllPending(err) {
    const entries = Array.from(this._pending.entries());
    this._pending.clear();
    for (const [, pending] of entries) {
      if (pending.timer) clearTimeout(pending.timer);
      try {
        pending.reject(err);
      } catch {
        /* 忽略 */
      }
    }
  }

  _onRequestTimeout(id, pending, err) {
    if (this._pending.get(id) !== pending) return;
    // 响应超时：reject 所有 pending，标记错误并终止卡死的进程，允许上层重新 start()
    this._rejectAllPending(err);
    const st = this._pendingStart;
    if (st && !st.done) {
      st.done = true;
      if (st.timer) clearTimeout(st.timer);
      this._pendingStart = null;
      try {
        st.reject(err);
      } catch {
        /* 忽略 */
      }
    }
    this._setStatus('error', err.message);
    this._emitError(err);
    const child = this._child;
    if (child) {
      this._expectedKill = true;
      try {
        child.kill();
      } catch {
        /* 忽略 */
      }
    }
  }

  // ------------------------------------------------------------------ 请求

  async _ensureReady() {
    if (this.ready && this._child) return;
    if (this._startPromise) {
      await this._startPromise;
      return;
    }
    await this.start();
  }

  _sendQuery(query) {
    return new Promise((resolve, reject) => {
      const child = this._child;
      if (!this.ready || !child || !child.stdin || child.stdin.destroyed) {
        reject(makeError('KataGo 引擎未就绪', 'NOT_READY'));
        return;
      }
      const id = 'q' + this._nextId++;
      const pending = { resolve, reject, timer: null };
      pending.timer = setTimeout(() => {
        const err = makeError(`KataGo 响应超时（${Math.round(this.requestTimeoutMs / 1000)} 秒）`, 'TIMEOUT');
        this._onRequestTimeout(id, pending, err);
      }, this.requestTimeoutMs);
      if (pending.timer && typeof pending.timer.unref === 'function') pending.timer.unref();
      this._pending.set(id, pending);
      try {
        child.stdin.write(JSON.stringify({ id, ...query }) + '\n');
      } catch (err) {
        if (this._pending.get(id) === pending) {
          this._pending.delete(id);
          if (pending.timer) clearTimeout(pending.timer);
        }
        reject(makeError('向 KataGo 发送请求失败：' + this._errorText(err), 'WRITE_FAILED'));
      }
    });
  }

  _normalizeBoardSize(value) {
    const n = value === undefined || value === null ? 9 : Number(value);
    if (!Number.isInteger(n) || n < 2 || n > 19) {
      throw makeError('无效的棋盘大小：' + String(value), 'BAD_REQUEST');
    }
    return n;
  }

  _normalizeKomi(value) {
    if (value === undefined || value === null) return 7.5;
    const n = Number(value);
    return Number.isFinite(n) ? n : 7.5;
  }

  _normalizeMoves(moves, size) {
    if (moves === undefined || moves === null) return [];
    if (!Array.isArray(moves)) throw makeError('moves 必须是 [["B","D4"], ...] 数组', 'BAD_REQUEST');
    const out = [];
    for (const item of moves) {
      if (!Array.isArray(item) || item.length < 2) throw makeError('moves 中的着法格式错误', 'BAD_REQUEST');
      let color = String(item[0]).trim().toUpperCase();
      if (color !== 'B' && color !== 'W') throw makeError('moves 中的颜色必须是 B 或 W', 'BAD_REQUEST');
      let move = String(item[1]).trim();
      if (move.toLowerCase() === 'pass') {
        out.push([color, 'pass']);
        continue;
      }
      const coords = GoGame.gtpToCoords(move, size);
      if (!coords) throw makeError('moves 中有非法着法：' + move, 'BAD_REQUEST');
      out.push([color, GoGame.coordsToGtp(coords.x, coords.y, size)]);
    }
    return out;
  }

  _normalizeRequest(input, options = {}) {
    const req = input && typeof input === 'object' ? input : {};
    const size = this._normalizeBoardSize(req.boardSize);
    const moves = this._normalizeMoves(req.moves, size);
    const initialStones = this._normalizeInitialStones(req.initialStones, size);
    let maxVisits = Math.floor(finiteOr(req.maxVisits, DEFAULT_MAX_VISITS));
    maxVisits = Math.min(MAX_VISITS_LIMIT, Math.max(MIN_VISITS, maxVisits));
    const query = {
      moves,
      rules: 'chinese',
      komi: this._normalizeKomi(req.komi),
      boardXSize: size,
      boardYSize: size,
      maxVisits
    };
    if (initialStones.length) query.initialStones = initialStones;
    if (req.initialPlayer === 'B' || req.initialPlayer === 'W') query.initialPlayer = req.initialPlayer;
    if (options.includeOwnership) {
      query.includeOwnership = true;
      query.includeOwnershipStdev = true;
    }
    return { size, moves, komi: query.komi, maxVisits, initialStones, query };
  }

  _normalizeInitialStones(stones, size) {
    if (stones === undefined || stones === null) return [];
    if (!Array.isArray(stones)) throw makeError('initialStones 必须是 [["B","G3"], ...] 数组', 'BAD_REQUEST');
    const out = [];
    const seen = new Set();
    for (const item of stones) {
      if (!Array.isArray(item) || item.length < 2) {
        throw makeError('initialStones 中的初始子格式错误', 'BAD_REQUEST');
      }
      const color = String(item[0]).trim().toUpperCase();
      if (color !== 'B' && color !== 'W') {
        throw makeError('initialStones 中的颜色必须是 B 或 W', 'BAD_REQUEST');
      }
      const move = String(item[1]).trim();
      if (move.toLowerCase() === 'pass') {
        throw makeError('initialStones 中不能有 pass', 'BAD_REQUEST');
      }
      const coords = GoGame.gtpToCoords(move, size);
      if (!coords) throw makeError('initialStones 中有非法坐标：' + move, 'BAD_REQUEST');
      const key = coords.y * size + coords.x;
      if (seen.has(key)) throw makeError('initialStones 中有重复坐标：' + move.toUpperCase(), 'BAD_REQUEST');
      seen.add(key);
      out.push([color, GoGame.coordsToGtp(coords.x, coords.y, size)]);
    }
    return out;
  }

  _formatAnalysis(msg, size, moves, includeOwnership, hasInitialStones) {
    const rootInfo = msg && msg.rootInfo && typeof msg.rootInfo === 'object' ? msg.rootInfo : {};
    // 普通对局黑先；有让子初始子时白先
    const basePlayer = hasInitialStones ? 'W' : 'B';
    const expectedPlayer = moves.length % 2 === 0 ? basePlayer : basePlayer === 'B' ? 'W' : 'B';
    const currentPlayer = rootInfo.currentPlayer === 'B' || rootInfo.currentPlayer === 'W' ? rootInfo.currentPlayer : expectedPlayer;
    const root = {
      winrate: finiteOr(rootInfo.winrate, 0),
      scoreLead: finiteOr(rootInfo.scoreLead, 0),
      visits: intOr(rootInfo.visits, 0),
      currentPlayer
    };
    const infos = Array.isArray(msg && msg.moveInfos) ? msg.moveInfos : [];
    const movesOut = infos
      .filter((m) => m && typeof m === 'object' && typeof m.move === 'string')
      .map((m, index) => ({
        move: normalizeMoveToken(m.move),
        winrate: finiteOr(m.winrate, 0),
        scoreLead: finiteOr(m.scoreLead, 0),
        visits: intOr(m.visits, 0),
        prior: finiteOr(m.prior, 0),
        order: intOr(m.order, index),
        pv: Array.isArray(m.pv) ? m.pv.map((x) => normalizeMoveToken(x)).filter(Boolean) : []
      }))
      .sort((a, b) => a.order - b.order || b.visits - a.visits);

    const result = { root, moves: movesOut };
    if (includeOwnership) {
      if (Array.isArray(msg && msg.ownership)) result.ownership = msg.ownership.slice();
      if (Array.isArray(msg && msg.ownershipStdev)) result.ownershipStdev = msg.ownershipStdev.slice();
    }
    return result;
  }

  /**
   * 分析局面。
   * @param {object} input {boardSize, moves, komi, maxVisits, includeOwnership}
   * @returns {Promise<{ok:true, root, moves, ownership?}|{ok:false, error}>}
   */
  async analyze(input) {
    try {
      const req = input && typeof input === 'object' ? input : {};
      const normalized = this._normalizeRequest(req, { includeOwnership: !!req.includeOwnership });
      await this._ensureReady();
      const msg = await this._sendQuery(normalized.query);
      const analysis = this._formatAnalysis(
        msg,
        normalized.size,
        normalized.moves,
        !!req.includeOwnership,
        normalized.initialStones.length > 0
      );
      return { ok: true, ...analysis };
    } catch (err) {
      return { ok: false, error: this._errorText(err) };
    }
  }

  // 形势判断使用独立的查询配置。仅本请求固定黑方视角，其他分析和选点仍按行棋方返回。
  async judgePosition(input) {
    try {
      const { turn, boardSize, komi, moves, initialStones } = input || {};
      if (!['B', 'W'].includes(turn) || ![9, 13, 19].includes(boardSize) ||
          !Number.isFinite(komi) || !Array.isArray(moves)) {
        throw new Error('棋局参数不完整');
      }
      const { query } = this._normalizeRequest({ boardSize, moves, komi, initialStones, maxVisits: 160 });
      query.initialPlayer = query.moves.length ? query.moves[0][0] : turn;
      query.overrideSettings = { reportAnalysisWinratesAs: 'BLACK' };
      query.includeOwnership = true;
      await this._ensureReady();
      const reply = await this._sendQuery(query);
      const root = reply.rootInfo;
      if (!root || root.currentPlayer !== turn || reply.turnNumber !== moves.length) {
        throw new Error('KataGo 返回的手数或行棋方与当前棋局不符');
      }
      if (!Number.isFinite(root.scoreLead) || !Number.isInteger(root.visits) || root.visits < 1) {
        throw new Error('KataGo 未返回有效的目差');
      }
      if (!Array.isArray(reply.ownership) || reply.ownership.length !== boardSize * boardSize ||
          !reply.ownership.every(v => Number.isFinite(v) && Math.abs(v) <= 1)) {
        throw new Error('KataGo 归属图不完整');
      }
      return {
        ok: true, blackLead: root.scoreLead, ownership: reply.ownership, visits: root.visits,
        currentPlayer: root.currentPlayer, moveNumber: reply.turnNumber, komi, boardSize,
      };
    } catch (err) {
      return { ok: false, error: this._errorText(err) };
    }
  }

  /**
   * 选择一手棋（含难度策略）。
   * @param {object} input {boardSize, moves, komi, difficulty, avoidMoves, allowPass}
   * @returns {Promise<{ok:true, move, selected, analysis:{root,moves}, moveLoss, winrateLoss}|{ok:false, error}>}
   */
  async getMove(input) {
    try {
      const req = input && typeof input === 'object' ? input : {};
      const difficulty = Object.prototype.hasOwnProperty.call(DIFFICULTY_VISITS, req.difficulty) ? req.difficulty : 'relaxed';
      const maxVisits = DIFFICULTY_VISITS[difficulty];
      const allowPass = req.allowPass !== false;
      const normalized = this._normalizeRequest({ ...req, maxVisits }, { includeOwnership: false });

      const avoid = new Set();
      if (Array.isArray(req.avoidMoves)) {
        for (const m of req.avoidMoves) {
          const token = normalizeMoveToken(m);
          if (token) avoid.add(token.toLowerCase());
        }
      }

      await this._ensureReady();
      const msg = await this._sendQuery({ ...normalized.query, maxVisits });
      const analysis = this._formatAnalysis(
        msg,
        normalized.size,
        normalized.moves,
        false,
        normalized.initialStones.length > 0
      );
      const root = analysis.root;
      const allMoves = analysis.moves.filter((m) => !avoid.has(String(m.move).toLowerCase()));
      const isPass = (m) => String(m.move).toLowerCase() === 'pass';
      const passMoves = allMoves.filter(isPass);
      let nonPass = allMoves.filter((m) => !isPass(m));
      let pool = nonPass.filter((m) => m.visits > 0);
      if (!pool.length) pool = nonPass;

      let chosen = null;
      let passChosen = false;

      if (pool.length) {
        const sorted = pool.slice().sort((a, b) => b.visits - a.visits || a.order - b.order);
        // 避免选出过于离谱的着法：与 root 的差距过大者不进入候选（全部超限则退回全部）
        const sane = sorted.filter(
          (m) =>
            root.winrate - m.winrate <= MAX_CANDIDATE_WINRATE_LOSS &&
            root.scoreLead - m.scoreLead <= MAX_CANDIDATE_SCORE_LOSS
        );
        const basis = sane.length ? sane : sorted;
        const topN = DIFFICULTY_TOP_N[difficulty] || RELAXED_TOP_N;
        if (topN <= 1) {
          chosen = basis[0];
        } else {
          chosen = this._weightedPick(basis.slice(0, topN));
        }
      } else if (allowPass && passMoves.length) {
        // 仅当没有任何可下的非 pass 着法时才会选择 pass
        chosen = null;
        passChosen = true;
      } else {
        return {
          ok: false,
          error: allowPass ? 'KataGo 没有返回任何可选的着法' : '没有可选的着法（allowPass=false 且所有候选被排除）'
        };
      }

      const move = passChosen ? 'pass' : chosen.move;
      let moveLoss;
      let winrateLoss;
      if (passChosen) {
        const passInfo = passMoves[0];
        if (passInfo) {
          moveLoss = Math.max(0, root.scoreLead - passInfo.scoreLead);
          winrateLoss = Math.max(0, root.winrate - passInfo.winrate);
        } else {
          moveLoss = 0;
          winrateLoss = 0;
        }
      } else {
        moveLoss = Math.max(0, root.scoreLead - chosen.scoreLead);
        winrateLoss = Math.max(0, root.winrate - chosen.winrate);
      }

      return {
        ok: true,
        move,
        selected: passChosen ? null : { ...chosen },
        analysis: { root, moves: analysis.moves },
        moveLoss,
        winrateLoss
      };
    } catch (err) {
      return { ok: false, error: this._errorText(err) };
    }
  }

  _weightedPick(candidates) {
    if (!candidates.length) return null;
    const weights = candidates.map((m) => Math.max(1, m.visits));
    const total = weights.reduce((a, b) => a + b, 0);
    let r = this.random();
    if (!Number.isFinite(r)) r = 0;
    r = Math.min(Math.max(r, 0), 0.999999999);
    const target = r * total;
    let acc = 0;
    for (let i = 0; i < candidates.length; i++) {
      acc += weights[i];
      if (target < acc) return candidates[i];
    }
    return candidates[candidates.length - 1];
  }
}

KataGoEngine.DIFFICULTY_VISITS = DIFFICULTY_VISITS;
KataGoEngine.DIFFICULTY_TOP_N = DIFFICULTY_TOP_N;
KataGoEngine.DEFAULT_MAX_VISITS = DEFAULT_MAX_VISITS;
KataGoEngine.RELAXED_TOP_N = RELAXED_TOP_N;
KataGoEngine.CASUAL_TOP_N = CASUAL_TOP_N;
KataGoEngine.FRIENDLY_TOP_N = FRIENDLY_TOP_N;
KataGoEngine.SERIOUS_TOP_N = SERIOUS_TOP_N;
KataGoEngine.MASTER_TOP_N = MASTER_TOP_N;
KataGoEngine.MAX_CANDIDATE_WINRATE_LOSS = MAX_CANDIDATE_WINRATE_LOSS;
KataGoEngine.MAX_CANDIDATE_SCORE_LOSS = MAX_CANDIDATE_SCORE_LOSS;

module.exports = { KataGoEngine, DIFFICULTY_VISITS, DIFFICULTY_TOP_N };

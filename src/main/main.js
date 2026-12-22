'use strict';

const { app, BrowserWindow, ipcMain, Menu, shell, safeStorage, dialog, net, powerMonitor } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { AppLogger } = require('./logger');
const { buildGraphicsPlan, applyGraphicsPlan, describeGraphicsPlan } = require('./graphics');
const { startMainWatchdog, buildWatchdogExportSection } = require('./watchdog');

// v0.8.1：必须在 app ready 之前应用。Windows 上关闭 Chromium 原生窗口遮挡跟踪
// （与显卡品牌无关的 Windows 已知卡死来源），默认仍保留硬件加速。
const graphicsPlan = buildGraphicsPlan();
applyGraphicsPlan(app, graphicsPlan);

const isSmoke = process.argv.includes('--smoke-test');
let smokeDir = null;

if (isSmoke) {
  smokeDir = process.env.DAFEIYU_TEST_DIR || path.join(os.tmpdir(), 'dafeiyu-go-e2e-' + Date.now());
  fs.mkdirSync(smokeDir, { recursive: true });
  app.setPath('userData', smokeDir);
}

// 旧版「大肥鱼围棋」数据迁移必须在 app ready / safeStorage 第一次使用之前完成，
// 否则 Chromium OSCrypt 会用新目录的随机密钥，导致旧 secrets.json 里的 API Key 无法解密。
migrateLegacyUserData();

let mainWindow = null;
let store = null;
let engine = null;
let dialogue = null;
let engineStartPromise = null;
let logger = null;
let metricsTimer = null;
let lastMetricLogAt = 0;
let tsumegoCatalogCache = null;
let updater = null;
let pendingUpdate = null;
let updaterState = { status: 'idle', currentVersion: '', info: null, progress: null, downloaded: null, error: null };
let updaterCheckStarted = false;

// v0.8.1：渲染进程存活观测 + 无响应自动恢复。
let rendererLastSeenAt = 0;
let rendererLastEvent = '';
let rendererSilenceLoggedAt = 0;
let rendererUnresponsive = false;
let rendererRecoveryTimer = null;
let rendererRecoveryAttempted = false;
let rendererWatchTimer = null;
let mainWatchdog = null;

const RESOLUTIONS = {
  '1360x860': [1360, 860],
  '1280x720': [1280, 720],
  '1600x900': [1600, 900],
  '1920x1080': [1920, 1080],
};

const ENGINE_INFO = {
  backend: 'EigenAVX2 (CPU)',
  model: 'b10c128',
};

let engineState = {
  ready: false,
  status: 'idle',
  message: '正在准备棋盘…',
  error: null,
  ...ENGINE_INFO,
};

function scanEngineState() {
  return {
    ready: !!engineState.ready,
    status: engineState.status,
    message: engineState.message || '',
    error: engineState.error ? String(engineState.error) : null,
    backend: ENGINE_INFO.backend,
    model: ENGINE_INFO.model,
  };
}

function publishEngineState(patch) {
  engineState = { ...engineState, ...patch };
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.webContents.send('engine:status-changed', scanEngineState());
    } catch {
      /* 窗口正在关闭时忽略 */
    }
  }
}

function friendlyEngineError(err) {
  const raw = String((err && err.message) || err || '未知错误');
  if (/ENOENT/i.test(raw)) return '找不到 KataGo 引擎文件，请重新安装应用。';
  if (/timeout|timed out|超时/i.test(raw)) return 'KataGo 响应超时，稍等片刻会恢复。';
  if (/model|network|load/i.test(raw)) return 'KataGo 模型加载失败，请检查安装文件是否完整。';
  return raw.length > 180 ? raw.slice(0, 180) + '…' : raw;
}

function resolveRuntimeDir() {
  if (app.isPackaged) return path.join(process.resourcesPath, 'katago');
  return path.join(app.getAppPath(), 'vendor', 'katago', 'runtime');
}

function getEngine() {
  if (engine) return engine;
  const { KataGoEngine } = require('./katago');
  const runtimeDir = resolveRuntimeDir();
  const workDir = path.join(app.getPath('userData'), 'katago');
  fs.mkdirSync(workDir, { recursive: true });
  engine = new KataGoEngine({ runtimeDir, workDir });
  if (typeof engine.on === 'function') {
    engine.on('status', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const status = payload.status || engineState.status;
      publishEngineState({
        status,
        ready: typeof payload.ready === 'boolean' ? payload.ready : status === 'ready',
        message: payload.message || engineState.message,
      });
    });
    engine.on('error', (err) => {
      if (engineState.status === 'ready') {
        publishEngineState({
          ready: false,
          status: 'error',
          message: friendlyEngineError(err),
          error: friendlyEngineError(err),
        });
      }
    });
  }
  return engine;
}

async function ensureEngineReady() {
  if (!engineStartPromise) {
    engineStartPromise = (async () => {
      const eng = getEngine();
      publishEngineState({ status: 'starting', ready: false, message: '正在唤醒 KataGo…', error: null });
      try {
        await eng.start();
        publishEngineState({ status: 'ready', ready: true, message: 'KataGo 已就绪', error: null });
      } catch (err) {
        const msg = friendlyEngineError(err);
        publishEngineState({ status: 'error', ready: false, message: msg, error: msg });
        throw new Error(msg);
      }
    })();
  }
  try {
    await engineStartPromise;
  } catch (err) {
    engineStartPromise = null;
    throw err;
  }
  return engine;
}

function migrateLegacyUserData() {
  if (isSmoke) return;
  try {
    const oldDir = path.join(app.getPath('appData'), '大肥鱼围棋');
    const newDir = app.getPath('userData');
    if (oldDir === newDir || !fs.existsSync(oldDir)) return;
    fs.mkdirSync(newDir, { recursive: true });
    const oldSecrets = path.join(oldDir, 'secrets.json');
    const newSecrets = path.join(newDir, 'secrets.json');
    const importingSecrets = fs.existsSync(oldSecrets) && !fs.existsSync(newSecrets);
    const oldSettings = path.join(oldDir, 'settings.json');
    const newSettings = path.join(newDir, 'settings.json');
    const importingSettings = fs.existsSync(oldSettings) && !fs.existsSync(newSettings);
    for (const name of ['settings.json', 'secrets.json', 'savegame.json']) {
      const src = path.join(oldDir, name);
      const dst = path.join(newDir, name);
      if (fs.existsSync(src) && !fs.existsSync(dst)) {
        fs.copyFileSync(src, dst);
      }
    }
    // Electron 的 safeStorage（Chromium OSCrypt）把加密主密钥放在 userData 的
    // 「Local State」里；只搬 secrets.json 不搬它，Key 会变成无法解密的密文。
    if (importingSecrets) {
      const oldLocalState = path.join(oldDir, 'Local State');
      const newLocalState = path.join(newDir, 'Local State');
      if (fs.existsSync(oldLocalState)) {
        fs.copyFileSync(oldLocalState, newLocalState);
      }
    }
    // 旧版默认模型 deepseek-chat 已不在当前官方 /models 列表中；仅在导入旧设置且仍使用
    // 官方接口 + 旧默认模型时升级为 deepseek-flash，自定义接口的用户设置保持不动。
    if (importingSettings) {
      try {
        const raw = JSON.parse(fs.readFileSync(newSettings, 'utf8'));
        const officialBase = !raw.apiBase || raw.apiBase === 'https://api.deepseek.com';
        const officialProvider = !raw.provider || raw.provider === 'deepseek';
        if (raw.deepseekModel === 'deepseek-chat' && officialBase && officialProvider) {
          raw.deepseekModel = 'deepseek-flash';
          fs.writeFileSync(newSettings, JSON.stringify(raw, null, 2) + '\n', 'utf8');
        }
      } catch { /* 损坏/非 JSON 设置不处理，交给 Store 容错 */ }
    }
  } catch (err) {
    console.error('[migrate] legacy user data migration failed:', String(err && err.message || err).slice(0, 200));
  }
}

function initServices() {
  migrateLegacyUserData();
  initLogger();
  const { Store } = require('./storage');
  const { DialogueService } = require('./dialogue');
  store = new Store({ dir: app.getPath('userData'), safeStorage });
  dialogue = new DialogueService({ store });
  appLog('info', 'app', 'services.ready', { version: app.getVersion(), userData: app.getPath('userData') });
  try {
    const { Updater } = require('./updater');
    updater = new Updater({
      currentVersion: app.getVersion(),
      downloadDir: path.join(app.getPath('userData'), 'updates'),
      fetchImpl: globalThis.fetch,
    });
    updaterState.currentVersion = app.getVersion();
  } catch (err) {
    updater = null;
    appLog('warn', 'updater', 'init.failed', { error: err });
  }
}

function initLogger() {
  try {
    logger = new AppLogger({
      dir: path.join(app.getPath('userData'), 'logs'),
      appVersion: app.getVersion(),
      appName: '大肥鱼GO',
      isPackaged: app.isPackaged,
      level: 'info',
      autoSystemSummary: false,
    });
    logger.writeSystemSummary({
      mainPid: process.pid,
      versions: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node },
      platform: process.platform,
      arch: process.arch,
      userData: app.getPath('userData'),
      graphics: describeGraphicsPlan(graphicsPlan),
    });
    appLog('info', 'app', 'logger.ready', { logDir: path.join(app.getPath('userData'), 'logs') });
  } catch (err) {
    logger = null;
    console.error('[logger] init failed:', safeError(err));
  }
}

function appLog(level, scope, event, data) {
  if (!logger) return;
  try {
    const fn = typeof logger[level] === 'function' ? logger[level] : logger.info;
    fn.call(logger, scope, event, data && typeof data === 'object' ? data : { detail: String(data || '') });
  } catch { /* 日志失败不能影响游戏 */ }
}

function setMainPhase(name) {
  try { if (mainWatchdog) mainWatchdog.setPhase(name); } catch { /* 诊断失败不影响游戏 */ }
}

function startMetricsLogging() {
  if (metricsTimer) return;
  let expectedAt = Date.now() + 15000;
  metricsTimer = setInterval(() => {
    const tickAt = Date.now();
    const mainLoopLagMs = Math.max(0, tickAt - expectedAt);
    expectedAt = tickAt + 15000;
    setMainPhase('metrics');
    if (!logger) return;
    try {
      const metrics = app.getAppMetrics().map((m) => ({
        pid: m.pid,
        type: m.type,
        cpu: m.cpu && Number.isFinite(m.cpu.percentCPUUsage) ? Math.round(m.cpu.percentCPUUsage * 10) / 10 : null,
        workingSetKB: m.memory && m.memory.workingSetSize ? m.memory.workingSetSize : null,
        privateBytesKB: m.memory && m.memory.privateBytes ? m.memory.privateBytes : null,
      }));
      appLog('info', 'diagnostics', 'app.metrics', {
        uptimeSec: Math.round(process.uptime()),
        processes: metrics,
        rendererSilentMs: rendererLastSeenAt ? Math.max(0, Date.now() - rendererLastSeenAt) : null,
        graphics: graphicsPlan.reason,
        mainLoopLagMs: Math.round(mainLoopLagMs),
      });
      if (mainLoopLagMs >= 500) {
        appLog('warn', 'diagnostics', 'main.loop.lag', { lagMs: Math.round(mainLoopLagMs), uptimeSec: Math.round(process.uptime()) });
      }
      lastMetricLogAt = Date.now();
    } catch (err) {
      appLog('warn', 'diagnostics', 'metrics.failed', { error: err });
    } finally {
      setMainPhase('idle');
    }
  }, 15000);
  if (typeof metricsTimer.unref === 'function') metricsTimer.unref();
}

// 只收集实际图形适配器信息，供下一次故障判断使用；不据此归因，也不改变渲染模式。
async function logGpuInfo() {
  try {
    const gpu = await app.getGPUInfo('basic');
    const featureStatus = typeof app.getGPUFeatureStatus === 'function' ? app.getGPUFeatureStatus() : null;
    const devices = gpu && Array.isArray(gpu.gpuDevice)
      ? gpu.gpuDevice.map((d) => ({ vendorId: d.vendorId, deviceId: d.deviceId, active: !!d.active }))
      : [];
    appLog('info', 'system', 'gpu', { devices, auxAttributes: gpu && gpu.auxAttributes ? gpu.auxAttributes : null, featureStatus });
  } catch (err) {
    appLog('warn', 'system', 'gpu.failed', { error: err });
  }
}

function updaterPublicState() {
  return {
    status: updaterState.status || 'idle',
    currentVersion: updaterState.currentVersion || app.getVersion(),
    info: updaterState.info || null,
    progress: updaterState.progress || null,
    downloaded: updaterState.downloaded || null,
    error: updaterState.error || null,
  };
}

function broadcastUpdaterState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try { mainWindow.webContents.send('updater:state-changed', updaterPublicState()); } catch { /* 窗口关闭中 */ }
}

function summarizeUpdateResult(result) {
  const r = result && typeof result === 'object' ? result : {};
  const rel = r.release && typeof r.release === 'object' ? r.release : null;
  return {
    available: !!r.updateAvailable,
    status: r.status || 'unknown',
    reason: r.reason || null,
    latestVersion: r.latestVersion || null,
    notes: typeof r.notes === 'string' ? r.notes.slice(0, 1200) : '',
    release: rel ? { tag: rel.tag || '', name: rel.name || '', url: rel.url || '', publishedAt: rel.publishedAt || null } : null,
    asset: r.asset ? { name: r.asset.name || '', size: r.asset.size || 0, sha256: r.asset.sha256 || '' } : null,
  };
}

let updaterCheckPromise = null;
async function checkForUpdates(auto) {
  if (!updater) return { ok: false, error: '更新模块尚未就绪', code: 'NOT_READY' };
  if (updaterState.status === 'downloading' || updaterState.status === 'installing') {
    return { ok: false, error: '当前正在处理更新，请稍候', code: 'BUSY' };
  }
  if (updaterCheckPromise) return updaterCheckPromise;
  pendingUpdate = null;
  updaterState = { status: 'checking', currentVersion: app.getVersion(), info: updaterState.info, progress: null, downloaded: null, error: null };
  appLog('info', 'updater', 'check.start', { auto: !!auto, currentVersion: app.getVersion() });
  broadcastUpdaterState();
  updaterCheckPromise = (async () => {
    try {
      const result = await updater.checkForUpdate();
      const info = summarizeUpdateResult(result);
      if (info.available) {
        pendingUpdate = result;
        updaterState.status = 'available';
      } else {
        updaterState.status = info.status === 'ignored' ? 'ignored' : 'up-to-date';
      }
      updaterState.info = info;
      updaterState.error = null;
      appLog('info', 'updater', 'check.done', { available: info.available, latestVersion: info.latestVersion, status: info.status, reason: info.reason });
      broadcastUpdaterState();
      return { ok: true, ...updaterPublicState() };
    } catch (err) {
      updaterState.status = 'error';
      updaterState.info = null;
      updaterState.error = (err && err.message) || '检查更新失败，请稍后再试。';
      appLog('warn', 'updater', 'check.failed', { code: err && err.code, error: err });
      broadcastUpdaterState();
      return { ok: false, ...updaterPublicState(), code: err && err.code };
    }
  })();
  try { return await updaterCheckPromise; } finally { updaterCheckPromise = null; }
}

let updaterDownloadPromise = null;
async function downloadPendingUpdate() {
  if (!updater || !pendingUpdate || !pendingUpdate.updateAvailable) return { ok: false, error: '请先检查并确认有可用更新。' };
  if (updaterDownloadPromise) return updaterDownloadPromise;
  if (updaterState.status === 'installing') return { ok: false, error: '正在安装更新，请稍候。' };
  updaterState.status = 'downloading';
  updaterState.error = null;
  updaterState.progress = { phase: 'download', loaded: 0, total: pendingUpdate.asset ? pendingUpdate.asset.size : 0, percent: 0, reused: false };
  broadcastUpdaterState();
  appLog('info', 'updater', 'download.start', { version: pendingUpdate.latestVersion, asset: pendingUpdate.asset && pendingUpdate.asset.name, size: pendingUpdate.asset && pendingUpdate.asset.size });
  updaterDownloadPromise = (async () => {
    try {
      let lastBroadcastAt = 0;
      const dl = await updater.downloadUpdate(pendingUpdate, {
        onProgress(ev) {
          updaterState.progress = { phase: ev.phase, loaded: ev.loaded, total: ev.total, percent: ev.percent, reused: !!ev.reused };
          const now = Date.now();
          if (now - lastBroadcastAt >= 120 || ev.phase !== 'download' || ev.percent >= 100) { lastBroadcastAt = now; broadcastUpdaterState(); }
        },
      });
      updaterState.status = 'downloaded';
      updaterState.progress = { phase: 'done', loaded: dl.size, total: dl.size, percent: 100, reused: !!dl.reused };
      updaterState.downloaded = { fileName: dl.fileName, size: dl.size, sha256: dl.sha256, reused: !!dl.reused, version: dl.version };
      updaterState.error = null;
      appLog('info', 'updater', 'download.done', { version: dl.version, size: dl.size, reused: !!dl.reused });
      broadcastUpdaterState();
      return { ok: true, ...updaterPublicState() };
    } catch (err) {
      updaterState.status = 'error';
      updaterState.progress = null;
      updaterState.error = (err && err.message) || '下载更新失败，请稍后再试。';
      appLog('warn', 'updater', 'download.failed', { code: err && err.code, error: err });
      broadcastUpdaterState();
      return { ok: false, ...updaterPublicState(), code: err && err.code };
    }
  })();
  try { return await updaterDownloadPromise; } finally { updaterDownloadPromise = null; }
}

let updaterInstallPromise = null;
async function installPendingUpdate() {
  if (!updater || !pendingUpdate || !updaterState.downloaded) return { ok: false, error: '还没有已下载并校验通过的更新包。' };
  if (process.platform !== 'win32') return { ok: false, error: '当前仅支持在 Windows 内安装更新。' };
  if (updaterInstallPromise) return updaterInstallPromise;
  updaterInstallPromise = (async () => {
    try {
      const { sha256File } = require('./updater');
      const filePath = updater.downloadPathFor(pendingUpdate.manifest.asset);
      const stat = await fs.promises.stat(filePath);
      if (stat.size !== pendingUpdate.asset.size) throw new Error('更新包大小与发布信息不一致，请重新下载。');
      const hash = await sha256File(filePath);
      if (hash.toLowerCase() !== pendingUpdate.manifest.sha256.toLowerCase()) throw new Error('更新包 SHA-256 校验失败，已拒绝安装，请重新检查更新。');
      updaterState.status = 'installing';
      updaterState.error = null;
      appLog('info', 'updater', 'install.spawn', { version: pendingUpdate.latestVersion, fileName: pendingUpdate.asset.name, size: stat.size });
      broadcastUpdaterState();
      const child = spawn(filePath, ['/S', '/UPDATE'], {
        detached: true, stdio: 'ignore', windowsHide: true, cwd: path.dirname(filePath),
        env: Object.assign({}, process.env, { DAFEIYU_UPDATE: '1' }),
      });
      child.once('error', (err) => { appLog('error', 'updater', 'install.spawn.failed', { error: err }); });
      child.unref();
      setTimeout(() => { app.quit(); }, 500);
      return { ok: true, ...updaterPublicState() };
    } catch (err) {
      updaterState.status = 'error';
      updaterState.downloaded = null;
      updaterState.progress = null;
      updaterState.error = (err && err.message) || '安装更新失败，请重新下载后再试。';
      appLog('error', 'updater', 'install.failed', { error: err });
      broadcastUpdaterState();
      return { ok: false, ...updaterPublicState() };
    }
  })();
  try { return await updaterInstallPromise; } finally { updaterInstallPromise = null; }
}

function getWindowConfig() {
  let settings = {};
  try {
    settings = store.getSettings();
  } catch {
    settings = {};
  }
  // v0.7.2：仅保留窗口/全屏；无边框选项已移除，旧值按窗口处理。
  const windowMode = settings.windowMode === 'window' || settings.windowMode === 'frameless' ? 'window' : 'fullscreen';
  const [width, height] = RESOLUTIONS[settings.resolution] || RESOLUTIONS['1360x860'];
  // v0.3：所有窗口模式都用应用自绘标题栏（不再显示 Windows 原生顶栏）。
  return { windowMode, width, height, framed: false };
}

// ------------------------------------------------------------------ v0.8.1：存活诊断 / 自动恢复
const RENDERER_SILENCE_RECOVER_MS = 30000;
function rendererDiagnostics() {
  return {
    rendererSilentMs: rendererLastSeenAt ? Math.max(0, Date.now() - rendererLastSeenAt) : null,
    lastRendererEvent: rendererLastEvent || null,
    unresponsive: rendererUnresponsive,
    graphics: graphicsPlan.reason,
    softwareRendering: !!graphicsPlan.softwareRendering,
  };
}
function clearRendererRecoveryTimer() {
  if (rendererRecoveryTimer) {
    clearTimeout(rendererRecoveryTimer);
    rendererRecoveryTimer = null;
  }
}
function noteRendererActivity(scope, event, quiet) {
  rendererLastSeenAt = Date.now();
  if (!quiet) rendererLastEvent = String(scope || 'renderer') + '/' + String(event || 'event');
  if (rendererUnresponsive) {
    rendererUnresponsive = false;
    clearRendererRecoveryTimer();
  }
}
function recoverRendererSoon(win) {
  if (!win || rendererRecoveryAttempted || rendererRecoveryTimer) return;
  rendererRecoveryTimer = setTimeout(() => {
    rendererRecoveryTimer = null;
    if (!mainWindow || mainWindow !== win || win.isDestroyed() || !rendererUnresponsive) return;
    rendererRecoveryAttempted = true;
    appLog('warn', 'window', 'window.recovery.reload', rendererDiagnostics());
    const recoveryIndex = path.join(__dirname, '..', 'renderer', 'index.html');
    const loadRecovered = () => {
      if (!mainWindow || mainWindow !== win || win.isDestroyed()) return;
      try {
        const pending = win.loadFile(recoveryIndex, { query: { resume: '1' } });
        if (pending && typeof pending.catch === 'function') {
          pending.catch((err) => appLog('error', 'window', 'window.recovery.failed', { error: err }));
        }
      } catch (err) {
        appLog('error', 'window', 'window.recovery.failed', { error: err });
      }
    };
    // 渲染进程死循环时普通 loadFile 会等旧进程确认卸载而卡住；先强制结束旧渲染进程再加载。
    let crashed = false;
    try {
      if (win.webContents && typeof win.webContents.forcefullyCrashRenderer === 'function') {
        win.webContents.forcefullyCrashRenderer();
        crashed = true;
      }
    } catch (err) {
      appLog('warn', 'window', 'window.recovery.crash_failed', { error: err });
    }
    if (crashed) setTimeout(loadRecovered, 350);
    else loadRecovered();
  }, 4000);
}
function startRendererWatchdog() {
  if (rendererWatchTimer) return;
  rendererWatchTimer = setInterval(() => {
    try {
      const win = mainWindow;
      if (!win || win.isDestroyed() || !rendererLastSeenAt) return;
      // 最小化/不可见时不触发恢复，避免把后台省电误判为卡死。
      if (typeof win.isVisible === 'function' && !win.isVisible()) return;
      if (typeof win.isMinimized === 'function' && win.isMinimized()) return;
      const silentMs = Date.now() - rendererLastSeenAt;
      // 渲染层每 5 秒发一次轻量 ping；30 秒无任何信号（含日志/心跳）视为静默卡死。
      // Windows 上 Electron 的 unresponsive 事件依赖输入/挂起检测；这里不依赖该事件兜底。
      if (silentMs >= RENDERER_SILENCE_RECOVER_MS && !rendererRecoveryAttempted && !rendererRecoveryTimer) {
        if (rendererSilenceLoggedAt < rendererLastSeenAt) {
          rendererSilenceLoggedAt = Date.now();
          appLog('warn', 'diagnostics', 'renderer.silent', {
            silentMs: Math.round(silentMs), lastEvent: rendererLastEvent || null, action: 'reload',
          });
        }
        rendererUnresponsive = true;
        recoverRendererSoon(win);
      }
    } catch { /* 诊断失败不影响游戏 */ }
  }, 5000);
  if (typeof rendererWatchTimer.unref === 'function') rendererWatchTimer.unref();
}
function registerPowerDiagnostics() {
  try {
    if (!powerMonitor || typeof powerMonitor.on !== 'function') return;
    for (const name of ['suspend', 'resume', 'lock-screen', 'unlock-screen']) {
      powerMonitor.on(name, () => {
        try { if (mainWatchdog) mainWatchdog.power(name); } catch { /* ignore */ }
        appLog('info', 'power', name, rendererDiagnostics());
        if (name === 'resume' || name === 'unlock-screen') {
          try {
            if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.invalidate();
          } catch { /* 忽略重绘失败 */ }
        }
      });
    }
  } catch (err) {
    appLog('warn', 'power', 'monitor.failed', { error: err });
  }
}

function createWindow(options = {}) {
  const cfg = getWindowConfig();
  const iconPath = path.join(app.getAppPath(), 'assets', 'icons', 'icon.png');
  clearRendererRecoveryTimer();
  rendererLastSeenAt = Date.now();
  rendererSilenceLoggedAt = 0;
  rendererUnresponsive = false;
  rendererRecoveryAttempted = false;
  const win = new BrowserWindow({
    width: cfg.width,
    height: cfg.height,
    minWidth: 1120,
    minHeight: 720,
    useContentSize: true,
    show: false,
    frame: false,
    fullscreen: cfg.windowMode === 'fullscreen',
    backgroundColor: '#0b0a09',
    title: '大肥鱼GO',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  win.__framed = false;
  win.__windowMode = cfg.windowMode;
  mainWindow = win;
  appLog('info', 'window', 'window.created', { windowMode: cfg.windowMode, width: cfg.width, height: cfg.height });

  win.once('ready-to-show', () => {
    if (isSmoke) {
      try { win.showInactive(); } catch {}
      try { win.setPosition(40, 40); } catch {}
    } else {
      win.show();
    }
    if (cfg.windowMode === 'fullscreen') {
      try { win.setFullScreen(true); } catch {}
    }
  });

  const contents = win.webContents;
  contents.on('unresponsive', () => {
    if (mainWindow !== win) return;
    appLog('warn', 'window', 'webContents.unresponsive', rendererDiagnostics());
  });
  contents.on('render-process-gone', (_event, details) => {
    appLog('error', 'window', 'renderer.gone', {
      reason: details && details.reason, exitCode: details && details.exitCode, windowId: win.id,
    });
  });
  contents.on('console-message', (_event, level, message, line, sourceId) => {
    if (level < 2) return;
    appLog(level >= 3 ? 'error' : 'warn', 'renderer-console', 'console.message', {
      level: level, detail: String(message || '').slice(0, 1200), source: path.basename(String(sourceId || '')), line: line,
    });
  });
  win.on('unresponsive', () => {
    if (mainWindow !== win) return;
    rendererUnresponsive = true;
    appLog('warn', 'window', 'window.unresponsive', Object.assign({
      seconds: Math.round((Date.now() - lastMetricLogAt) / 1000),
    }, rendererDiagnostics()));
    // v0.8.1：渲染层连续卡死时，等 4 秒后若仍未恢复，自动重载渲染层并从最近一次自动存档续局；
    // 每个窗口只尝试一次，避免无限刷新。主进程/GPU 整进程卡死时该定时器也不会被调度。
    recoverRendererSoon(win);
  });
  win.on('responsive', () => {
    if (mainWindow !== win) return;
    rendererUnresponsive = false;
    clearRendererRecoveryTimer();
    appLog('info', 'window', 'window.responsive', {});
  });
  const indexFile = path.join(__dirname, '..', 'renderer', 'index.html');
  const indexUrl = pathToFileURL(indexFile).href;
  contents.on('did-finish-load', () => {
    if (mainWindow !== win) return;
    rendererLastSeenAt = Date.now();
    rendererLastEvent = 'window/did-finish-load';
    rendererUnresponsive = false;
    appLog('info', 'window', 'window.loaded', { windowId: win.id, graphics: graphicsPlan.reason });
  });

  contents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternal(url)) shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    const allowed = url === indexUrl || url.startsWith(indexUrl + '?') || url.startsWith(indexUrl + '#');
    if (!allowed) {
      event.preventDefault();
      if (isAllowedExternal(url)) shell.openExternal(url).catch(() => {});
    }
  });

  win.on('closed', () => {
    clearRendererRecoveryTimer();
    if (mainWindow === win) mainWindow = null;
  });

  win.loadFile(indexFile, options.resume ? { query: { resume: '1' } } : undefined);

  if (isSmoke) {
    contents.once('did-finish-load', () => {
      runSmokeTest().catch((err) => {
        console.error('[SMOKE] FAIL', err && err.stack ? err.stack : err);
        app.exit(1);
      });
    });
  }
  return win;
}

function recreateWindow(resume) {
  const old = mainWindow;
  const next = createWindow({ resume });
  if (old && !old.isDestroyed()) {
    setTimeout(() => {
      try { old.destroy(); } catch {}
    }, 200);
  }
  return next;
}

async function runSmokeTest() {
  const smokePath = path.join(app.getAppPath(), 'test', 'electron-smoke.js');
  if (!fs.existsSync(smokePath)) throw new Error('missing test/electron-smoke.js');
  const runner = require(smokePath);
  let shotIndex = 0;
  const run = (code) => mainWindow.webContents.executeJavaScript(code, true);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const shotDir = process.env.DAFEIYU_SHOT_DIR || path.join(app.getAppPath(), 'test-results');
  fs.mkdirSync(shotDir, { recursive: true });
  const screenshot = async (name) => {
    if (!mainWindow || mainWindow.isDestroyed()) return null;
    try {
      if (!mainWindow.isVisible()) mainWindow.showInactive();
      mainWindow.focus();
      mainWindow.webContents.invalidate();
      await run("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))");
    } catch {}
    await wait(260);
    const data = await mainWindow.webContents.capturePage();
    const file = path.join(shotDir, `${String(++shotIndex).padStart(2, '0')}-${name || 'shot'}.png`);
    fs.writeFileSync(file, data.toPNG());
    return file;
  };
  try {
    await runner({ app, win: mainWindow, run, wait, screenshot, testDir: smokeDir, mainWindow });
  } catch (err) {
    try { await screenshot('smoke-failure'); } catch {}
    throw err;
  }
  console.log('[SMOKE] OK');
  app.exit(0);
}

function isAllowedExternal(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    if (u.hostname === 'platform.deepseek.com') return true;
    if (u.hostname !== 'github.com') return false;
    const p = u.pathname.replace(/\/+$/, '').toLowerCase();
    return p === '/huangkaile22-prog/dafeiyugo' || p.startsWith('/huangkaile22-prog/dafeiyugo/');
  } catch {
    return false;
  }
}

function isAllowedApiBase(raw) {
  try {
    const u = new URL(String(raw || ''));
    if (u.protocol === 'https:') return true;
    if (u.protocol === 'http:') return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(u.hostname);
    return false;
  } catch {
    return false;
  }
}

function safeError(err) {
  const msg = String((err && err.message) || err || '未知错误');
  return msg.length > 240 ? msg.slice(0, 240) + '…' : msg;
}

function safeExportFileName(raw, fallback) {
  let base = String(raw === undefined || raw === null ? '' : raw)
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim();
  base = Array.from(base).slice(0, 80).join('') || fallback || '棋谱';
  return base;
}

async function exportSgfFile(payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const text = typeof p.text === 'string' ? p.text : '';
  if (!text || text.length > 2000000) return { ok: false, error: 'SGF 内容为空或过大。' };
  let fileName = safeExportFileName(p.suggestedName, '棋谱');
  if (!/\.sgf$/i.test(fileName)) fileName += '.sgf';
  try {
    let target = '';
    const testDir = isSmoke && process.env.DAFEIYU_TEST_EXPORT_DIR ? process.env.DAFEIYU_TEST_EXPORT_DIR : '';
    if (testDir) {
      fs.mkdirSync(testDir, { recursive: true });
      target = path.join(testDir, fileName);
    } else {
      const result = await dialog.showSaveDialog(mainWindow, {
        title: '导出为 SGF',
        defaultPath: path.join(app.getPath('documents'), fileName),
        filters: [{ name: 'SGF 棋谱', extensions: ['sgf'] }],
      });
      if (result.canceled || !result.filePath) return { ok: true, canceled: true };
      target = /\.sgf$/i.test(result.filePath) ? result.filePath : result.filePath + '.sgf';
    }
    await fs.promises.writeFile(target, text, 'utf8');
    return { ok: true, canceled: false, fileName: path.basename(target), path: target };
  } catch (err) {
    return { ok: false, error: '导出 SGF 失败：' + safeError(err) };
  }
}

function readJsonAsset(rel) {
  try {
    return JSON.parse(fs.readFileSync(path.join(app.getAppPath(), 'assets', rel), 'utf8'));
  } catch {
    return null;
  }
}

async function exportLogFile() {
  if (!logger) return { ok: false, error: '日志系统尚未就绪。' };
  setMainPhase('logs.export');
  try {
    const bundle = logger.exportLogs();
    if (!bundle || bundle.ok !== true) return { ok: false, error: '生成日志导出文件失败。' };
    // v0.8.2：把独立 Worker 看门狗日志（主线程被堵时仍可写入）一并追加到导出文本。
    const watchdogSection = buildWatchdogExportSection(path.join(app.getPath('userData'), 'logs'));
    const exportText = bundle.text + watchdogSection;
    let target = '';
    const testDir = isSmoke && process.env.DAFEIYU_TEST_LOGS_DIR ? process.env.DAFEIYU_TEST_LOGS_DIR : '';
    if (testDir) {
      fs.mkdirSync(testDir, { recursive: true });
      target = path.join(testDir, bundle.filename);
    } else {
      const result = await dialog.showSaveDialog(mainWindow, {
        title: '导出诊断日志',
        defaultPath: path.join(app.getPath('documents'), bundle.filename),
        filters: [{ name: '诊断日志', extensions: ['txt'] }],
      });
      if (result.canceled || !result.filePath) return { ok: true, canceled: true };
      target = result.filePath;
    }
    await fs.promises.writeFile(target, exportText, 'utf8');
    return {
      ok: true, canceled: false, fileName: path.basename(target), path: target,
      bytes: Buffer.byteLength(exportText, 'utf8'), truncated: !!bundle.truncated,
      watchdogBytes: Buffer.byteLength(watchdogSection, 'utf8'),
    };
  } catch (err) {
    return { ok: false, error: '导出日志失败：' + safeError(err) };
  } finally {
    setMainPhase('idle');
  }
}

function getTsumegoCatalog() {
  if (tsumegoCatalogCache) return tsumegoCatalogCache;
  const file = path.join(app.getAppPath(), 'assets', 'tsumego', 'catalog.json');
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!parsed || !Array.isArray(parsed.puzzles) || !parsed.puzzles.length) throw new Error('死活题题库为空或格式无效');
  tsumegoCatalogCache = parsed;
  return parsed;
}

function registerIpc() {
  ipcMain.handle('app:info', () => {
    const settings = store.getSettings();
    return {
      version: app.getVersion(),
      platform: process.platform,
      isPackaged: app.isPackaged,
      hasApiKey: settings.hasApiKey,
      engine: scanEngineState(),
    };
  });
  ipcMain.on('logs:renderer', (_event, payload) => {
    if (!logger || !payload || typeof payload !== 'object') return;
    const level = ['debug', 'info', 'warn', 'error'].includes(payload.level) ? payload.level : 'info';
    const scope = String(payload.scope || 'renderer').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 40) || 'renderer';
    const event = String(payload.event || 'event').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 80) || 'event';
    const data = payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data) ? payload.data : {};
    noteRendererActivity(scope, event);
    appLog(level, scope, event, data);
  });
  ipcMain.on('renderer:ping', () => {
    noteRendererActivity('renderer', 'ping', true);
  });
  ipcMain.handle('logs:export', () => exportLogFile());
  ipcMain.handle('logs:status', () => {
    if (!logger) return { ok: false, error: '日志系统尚未就绪。' };
    try {
      const s = logger.getStatus();
      return { ok: true, dir: s.dir, fileName: path.basename(s.file || 'main.log'), fileCount: Array.isArray(s.files) ? s.files.length : 0, totalBytes: s.totalBytes || 0 };
    } catch (err) { return { ok: false, error: safeError(err) }; }
  });
  ipcMain.handle('updater:state', () => updaterPublicState());
  ipcMain.handle('updater:check', () => checkForUpdates(false));
  ipcMain.handle('updater:download', () => downloadPendingUpdate());
  ipcMain.handle('updater:install', () => installPendingUpdate());
  ipcMain.handle('tsumego:catalog', () => {
    try {
      return getTsumegoCatalog();
    } catch (err) {
      appLog('error', 'tsumego', 'catalog.load.failed', { error: err });
      return { ok: false, error: '读取死活题题库失败：' + safeError(err) };
    }
  });

  ipcMain.handle('settings:get', () => store.getSettings());
  ipcMain.handle('assets:manifests', () => ({
    themes: readJsonAsset('themes/index.json'),
    backgrounds: readJsonAsset('backgrounds/index.json'),
    sounds: readJsonAsset('sounds/manifest.json'),
  }));
  ipcMain.handle('settings:save', (_event, patch) => {
    setMainPhase('settings.save');
    try { return store.saveSettings(patch && typeof patch === 'object' ? patch : {}); }
    finally { setMainPhase('idle'); }
  });

  ipcMain.handle('game:load', () => store.loadGame());
  ipcMain.handle('game:save', (_event, state) => {
    setMainPhase('game.save');
    try {
      return store.saveGame(state);
    } catch (err) {
      return { ok: false, error: safeError(err) };
    } finally {
      setMainPhase('idle');
    }
  });
  ipcMain.handle('game:clear', () => {
    setMainPhase('game.clear');
    try {
      store.clearGame();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: safeError(err) };
    } finally {
      setMainPhase('idle');
    }
  });

  // v0.5 棋谱库（只操作本地 records.json，不涉及 API Key / 网络）
  ipcMain.handle('records:list', () => {
    const started = Date.now();
    setMainPhase('records.list');
    try {
      const list = store.listRecords();
      appLog('info', 'records', 'list.done', { count: Array.isArray(list) ? list.length : 0, elapsedMs: Date.now() - started });
      return list;
    } catch (err) {
      appLog('warn', 'records', 'list.failed', { elapsedMs: Date.now() - started, error: err });
      return [];
    } finally {
      setMainPhase('idle');
    }
  });
  ipcMain.handle('records:save', (_event, record) => {
    const started = Date.now();
    setMainPhase('records.save');
    try {
      let sizeBefore = null;
      try { sizeBefore = fs.statSync(store.recordsPath).size; } catch { /* 首次保存 */ }
      // 先落一条 begin：若主进程在整库同步读写 + fsync 时卡住，日志能直接指出断点。
      appLog('info', 'records', 'save.begin', { moves: record && Array.isArray(record.moves) ? record.moves.length : 0, sizeBefore });
      const result = store.saveRecord(record);
      let sizeAfter = null;
      try { sizeAfter = fs.statSync(store.recordsPath).size; } catch { /* 忽略 */ }
      appLog(result && result.ok ? 'info' : 'warn', 'records', 'save.done', { ok: !!(result && result.ok), elapsedMs: Date.now() - started, sizeAfter });
      return result;
    } catch (err) {
      appLog('error', 'records', 'save.failed', { elapsedMs: Date.now() - started, error: err });
      return { ok: false, error: safeError(err) };
    } finally {
      setMainPhase('idle');
    }
  });
  ipcMain.handle('records:get', (_event, id) => {
    setMainPhase('records.get');
    try {
      return store.getRecord(id);
    } catch {
      return null;
    } finally {
      setMainPhase('idle');
    }
  });
  ipcMain.handle('records:delete', (_event, id) => {
    setMainPhase('records.delete');
    try {
      return store.deleteRecord(id);
    } catch (err) {
      return { ok: false, error: safeError(err) };
    } finally {
      setMainPhase('idle');
    }
  });

  ipcMain.handle('export:sgf', (_event, payload) => exportSgfFile(payload));

  ipcMain.handle('engine:status', () => scanEngineState());

  ipcMain.handle('engine:analyze', async (_event, req) => {
    const started = Date.now();
    const r = req && typeof req === 'object' ? req : {};
    try {
      const eng = await ensureEngineReady();
      const result = await eng.analyze(req || {});
      appLog(result && result.ok === false ? 'warn' : 'info', 'engine', 'analyze.done', {
        ok: !!(result && result.ok), elapsedMs: Date.now() - started, boardSize: r.boardSize, moveCount: Array.isArray(r.moves) ? r.moves.length : 0, maxVisits: r.maxVisits,
      });
      return result;
    } catch (err) {
      appLog('error', 'engine', 'analyze.failed', { elapsedMs: Date.now() - started, error: err });
      return { ok: false, error: safeError(err) };
    }
  });

  let review;
  let stopping = Promise.resolve();
  app.on('before-quit', () => review?.stop());
  ipcMain.handle('review:task', async (_, action, payload) => {
    try {
      if (!review) {
        const { Review } = require('./review');
        review = new Review(resolveRuntimeDir(), path.join(app.getPath('userData'), 'review-cache'), store);
      }
      if (action === 'stop') {
        if (review.job?.id === payload.id) stopping = review.stop();
        await stopping;
        return {};
      }
      await stopping;
      if (action === 'open') return await review.open(payload);
      if (action === 'step') return await review.step(payload);
      if (action === 'explain') return await review.explain(payload);
      throw Error('未知复盘请求');
    } catch (err) { return {error:safeError(err)}; }
  });

  ipcMain.handle('engine:position', async (_event, req) => {
    const started = Date.now();
    try {
      const eng = await ensureEngineReady();
      const result = await eng.judgePosition(req);
      appLog(result.ok ? 'info' : 'warn', 'engine', 'position.done', {
        ok: result.ok, elapsedMs: Date.now() - started, boardSize: result.boardSize,
        moveNumber: result.moveNumber, visits: result.visits, error: result.error,
      });
      return result;
    } catch (err) {
      return { ok: false, error: safeError(err) };
    }
  });

  ipcMain.handle('engine:move', async (_event, req) => {
    const started = Date.now();
    const r = req && typeof req === 'object' ? req : {};
    try {
      const eng = await ensureEngineReady();
      const result = await eng.getMove(req || {});
      appLog(result && result.ok === false ? 'warn' : 'info', 'engine', 'move.done', {
        ok: !!(result && result.ok), elapsedMs: Date.now() - started, boardSize: r.boardSize, moveCount: Array.isArray(r.moves) ? r.moves.length : 0, difficulty: r.difficulty,
      });
      return result;
    } catch (err) {
      appLog('error', 'engine', 'move.failed', { elapsedMs: Date.now() - started, error: err });
      return { ok: false, error: safeError(err) };
    }
  });

  ipcMain.handle('ai:reaction', async (_event, payload) => {
    const started = Date.now();
    try {
      const result = await dialogue.reaction(payload || {});
      appLog('info', 'ai', 'reaction.done', { elapsedMs: Date.now() - started, ok: !!(result && result.ok), source: result && result.source, event: payload && payload.event });
      return result;
    } catch (err) {
      appLog('error', 'ai', 'reaction.failed', { elapsedMs: Date.now() - started, error: err });
      return {
        ok: false,
        source: 'fallback',
        emotion: 'thinking',
        line: '唔……刚才走神了一下。',
        wantsUndo: false,
        error: safeError(err),
      };
    }
  });

  ipcMain.handle('ai:chat', async (_event, payload) => {
    const started = Date.now();
    try {
      const result = await dialogue.chat(payload || {});
      appLog('info', 'ai', 'chat.done', { elapsedMs: Date.now() - started, ok: !!(result && result.ok), source: result && result.source, decision: result && result.decision, replyLength: result && typeof result.reply === 'string' ? result.reply.length : 0 });
      return result;
    } catch (err) {
      appLog('error', 'ai', 'chat.failed', { elapsedMs: Date.now() - started, error: err });
      return {
        ok: false,
        source: 'fallback',
        emotion: 'thinking',
        reply: '唔……我刚刚没听清，你再说一遍好不好？',
        decision: 'none',
        error: safeError(err),
      };
    }
  });

  ipcMain.handle('ai:listModels', async (_event, payload) => {
    try {
      const p = payload && typeof payload === 'object' ? payload : {};
      const settings = store.getSettings();
      const apiBase = typeof p.apiBase === 'string' && p.apiBase.trim() ? p.apiBase.trim() : settings.apiBase;
      const apiKey = typeof p.apiKey === 'string' && p.apiKey.trim() ? p.apiKey.trim() : store.getApiKey();
      if (!apiKey) return { ok: false, error: '请先填写或保存 API Key，再获取模型列表。' };
      if (!isAllowedApiBase(apiBase)) {
        return { ok: false, error: 'API 地址必须使用 https（本机代理可用 http://localhost 或 127.0.0.1）。' };
      }
      const { DeepSeekClient } = require('./deepseek');
    const client = new DeepSeekClient({ apiKey, baseUrl: apiBase, model: settings.deepseekModel || 'deepseek-flash' });
      if (typeof client.listModels !== 'function') {
        return { ok: false, error: '当前版本暂不支持自动获取模型列表。' };
      }
      const models = await client.listModels();
      return { ok: true, models: Array.isArray(models) ? models : [] };
    } catch (err) {
      return { ok: false, error: safeError(err) };
    }
  });

  ipcMain.handle('app:openExternal', async (_event, url) => {
    if (!isAllowedExternal(url)) return { ok: false, error: '仅支持打开 DeepSeek 官方页面或本项目 GitHub 仓库' };
    try {
      await shell.openExternal(url);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: safeError(err) };
    }
  });

  ipcMain.handle('window:apply', () => {
    try {
      if (!mainWindow || mainWindow.isDestroyed()) return { ok: false, error: '窗口不存在' };
      const cfg = getWindowConfig();
      const [w, h] = [cfg.width, cfg.height];
      if (cfg.windowMode === 'fullscreen') {
        mainWindow.setFullScreen(true);
        return { ok: true, recreated: false };
      }
      if (mainWindow.isFullScreen()) mainWindow.setFullScreen(false);
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      mainWindow.setContentSize(w, h);
      return { ok: true, recreated: false };
    } catch (err) {
      return { ok: false, error: safeError(err) };
    }
  });

  ipcMain.handle('window:minimize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
    return { ok: true };
  });
  ipcMain.handle('window:toggle-maximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    }
    return { ok: true };
  });
  ipcMain.handle('window:close', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
    return { ok: true };
  });
}

function startEngineInBackground() {
  ensureEngineReady().catch((err) => {
    console.error('[engine] start failed:', safeError(err));
  });
}

const gotLock = isSmoke ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    appLog('info', 'app', 'second-instance', {});
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    if (process.platform === 'win32') app.setAppUserModelId('com.dafeiyu.go');
    Menu.setApplicationMenu(null);
    initServices();
    try {
      mainWatchdog = startMainWatchdog({
        logDir: path.join(app.getPath('userData'), 'logs'),
        getRendererSilentMs: () => (rendererLastSeenAt ? Math.max(0, Date.now() - rendererLastSeenAt) : null),
        onError: (err) => appLog('warn', 'watchdog', 'worker.error', { error: err }),
      });
      if (mainWatchdog.previous) {
        appLog(mainWatchdog.previous.cleanStop ? 'info' : 'warn', 'watchdog', 'previous', mainWatchdog.previous);
      }
    } catch (err) {
      appLog('warn', 'watchdog', 'start.failed', { error: err });
    }
    registerIpc();
    createWindow();
    startEngineInBackground();
    startMetricsLogging();
    startRendererWatchdog();
    registerPowerDiagnostics();
    const gpuTimer = setTimeout(() => { logGpuInfo().catch(() => {}); }, 1200);
    if (gpuTimer && typeof gpuTimer.unref === 'function') gpuTimer.unref();
    if (!isSmoke) {
      // v0.7.2：每次启动直接自动检查最新正式版（右下角提醒由渲染层展示）。
      const timer = setTimeout(() => { checkForUpdates(true).catch(() => {}); }, 300);
      if (timer && typeof timer.unref === 'function') timer.unref();
    }
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('before-quit', () => {
    appLog('info', 'app', 'before-quit', { uptimeSec: Math.round(process.uptime()) });
    try { if (mainWatchdog) { mainWatchdog.stop('before-quit'); mainWatchdog = null; } } catch { /* ignore */ }
    if (metricsTimer) { clearInterval(metricsTimer); metricsTimer = null; }
    if (engine && typeof engine.stop === 'function') {
      try { engine.stop(); } catch {}
    }
  });

  app.on('window-all-closed', () => {
    appLog('info', 'app', 'window-all-closed', {});
    if (process.platform !== 'darwin') app.quit();
  });
  app.on('child-process-gone', (_event, details) => {
    appLog('error', 'app', 'child-process.gone', { type: details && details.type, serviceName: details && details.serviceName, reason: details && details.reason, exitCode: details && details.exitCode });
  });

  process.on('uncaughtException', (err) => {
    console.error('[main] uncaughtException:', safeError(err));
    appLog('error', 'main', 'uncaughtException', { error: err });
  });
  process.on('unhandledRejection', (err) => {
    console.error('[main] unhandledRejection:', safeError(err));
    appLog('error', 'main', 'unhandledRejection', { error: err });
  });
}

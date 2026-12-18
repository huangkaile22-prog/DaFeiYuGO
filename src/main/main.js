'use strict';

const { app, BrowserWindow, ipcMain, Menu, shell, safeStorage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { pathToFileURL } = require('node:url');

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
  const { Store } = require('./storage');
  const { DialogueService } = require('./dialogue');
  store = new Store({ dir: app.getPath('userData'), safeStorage });
  dialogue = new DialogueService({ store });
}

function getWindowConfig() {
  let settings = {};
  try {
    settings = store.getSettings();
  } catch {
    settings = {};
  }
  const windowMode = ['window', 'fullscreen', 'frameless'].includes(settings.windowMode) ? settings.windowMode : 'window';
  const [width, height] = RESOLUTIONS[settings.resolution] || RESOLUTIONS['1360x860'];
  // v0.3：所有窗口模式都用应用自绘标题栏（不再显示 Windows 原生顶栏）。
  return { windowMode, width, height, framed: false };
}

function createWindow(options = {}) {
  const cfg = getWindowConfig();
  const iconPath = path.join(app.getAppPath(), 'assets', 'icons', 'icon.png');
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
  const indexFile = path.join(__dirname, '..', 'renderer', 'index.html');
  const indexUrl = pathToFileURL(indexFile).href;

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
    return u.protocol === 'https:' && u.hostname === 'platform.deepseek.com';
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

function readJsonAsset(rel) {
  try {
    return JSON.parse(fs.readFileSync(path.join(app.getAppPath(), 'assets', rel), 'utf8'));
  } catch {
    return null;
  }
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

  ipcMain.handle('settings:get', () => store.getSettings());
  ipcMain.handle('assets:manifests', () => ({
    themes: readJsonAsset('themes/index.json'),
    backgrounds: readJsonAsset('backgrounds/index.json'),
    sounds: readJsonAsset('sounds/manifest.json'),
  }));
  ipcMain.handle('settings:save', (_event, patch) => {
    return store.saveSettings(patch && typeof patch === 'object' ? patch : {});
  });

  ipcMain.handle('game:load', () => store.loadGame());
  ipcMain.handle('game:save', (_event, state) => {
    try {
      return store.saveGame(state);
    } catch (err) {
      return { ok: false, error: safeError(err) };
    }
  });
  ipcMain.handle('game:clear', () => {
    try {
      store.clearGame();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: safeError(err) };
    }
  });

  // v0.5 棋谱库（只操作本地 records.json，不涉及 API Key / 网络）
  ipcMain.handle('records:list', () => {
    try {
      return store.listRecords();
    } catch {
      return [];
    }
  });
  ipcMain.handle('records:save', (_event, record) => {
    try {
      return store.saveRecord(record);
    } catch (err) {
      return { ok: false, error: safeError(err) };
    }
  });
  ipcMain.handle('records:get', (_event, id) => {
    try {
      return store.getRecord(id);
    } catch {
      return null;
    }
  });
  ipcMain.handle('records:delete', (_event, id) => {
    try {
      return store.deleteRecord(id);
    } catch (err) {
      return { ok: false, error: safeError(err) };
    }
  });

  ipcMain.handle('engine:status', () => scanEngineState());

  ipcMain.handle('engine:analyze', async (_event, req) => {
    try {
      const eng = await ensureEngineReady();
      return await eng.analyze(req || {});
    } catch (err) {
      return { ok: false, error: safeError(err) };
    }
  });

  ipcMain.handle('engine:move', async (_event, req) => {
    try {
      const eng = await ensureEngineReady();
      return await eng.getMove(req || {});
    } catch (err) {
      return { ok: false, error: safeError(err) };
    }
  });

  ipcMain.handle('ai:reaction', async (_event, payload) => {
    try {
      return await dialogue.reaction(payload || {});
    } catch (err) {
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
    try {
      return await dialogue.chat(payload || {});
    } catch (err) {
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
    if (!isAllowedExternal(url)) return { ok: false, error: '仅支持打开 DeepSeek 官方页面' };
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
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    if (process.platform === 'win32') app.setAppUserModelId('com.dafeiyu.go');
    Menu.setApplicationMenu(null);
    initServices();
    registerIpc();
    createWindow();
    startEngineInBackground();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('before-quit', () => {
    if (engine && typeof engine.stop === 'function') {
      try { engine.stop(); } catch {}
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  process.on('uncaughtException', (err) => {
    console.error('[main] uncaughtException:', safeError(err));
  });
  process.on('unhandledRejection', (err) => {
    console.error('[main] unhandledRejection:', safeError(err));
  });
}

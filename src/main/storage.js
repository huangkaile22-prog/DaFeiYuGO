'use strict';

/**
 * 本地存储：settings.json / secrets.json / savegame.json。
 *
 * - API Key 只保存在 secrets.json；safeStorage 可用时用 encryptString 加密并存 base64，
 *   否则明文保存（设置对象里以 apiKeyEncrypted 标识）。任何对外方法都不会返回明文 Key，
 *   也不会写日志。
 * - 所有写入使用“同目录临时文件 + rename”的原子写入。
 * - 损坏/缺失的 JSON 不会抛出异常，回退到默认值/null。
 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const DEFAULT_SETTINGS = Object.freeze({
  difficulty: 'relaxed',
  form: 'q',
  aiDelay: 'human',
  sound: true,
  voice: true,
  boardSize: 9,
  playerColor: 'B',
  colorMode: 'B',
  handicapGiver: 'ai',
  handicapCount: 2,
  provider: 'deepseek',
  deepseekModel: 'deepseek-flash',
  apiBase: 'https://api.deepseek.com',
  theme: 'classic',
  background: 'golden-bay',
  windowMode: 'window',
  resolution: '1360x860'
});

const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS);
const DIFFICULTIES = new Set(['relaxed', 'casual', 'friendly', 'serious', 'master']);
const FORMS = new Set(['q', 'mature']);
const AI_DELAYS = new Set(['instant', 'human', 'long']);
const BOARD_SIZES = new Set([9, 13, 19]);
const COLORS = new Set(['B', 'W']);
const COLOR_MODES = new Set(['B', 'W', 'nigiri', 'handicap']);
const HANDICAP_GIVERS = new Set(['player', 'ai']);
const HANDICAP_COUNTS = new Set([2, 3, 4, 5]);
const PROVIDERS = new Set(['deepseek', 'custom']);
const THEMES = new Set(['classic', 'woodstone', 'cartoon', 'subdued', 'baduktv', 'happy-stones']);
const BACKGROUNDS = new Set(['golden-bay', 'morning-sails', 'rainy-bay', 'moon-lighthouse', 'quiet-dojo', 'lotus-garden', 'snow-fireplace', 'cloud-cafe']);
const WINDOW_MODES = new Set(['window', 'fullscreen', 'frameless']);
const RESOLUTIONS = new Set(['1360x860', '1280x720', '1600x900', '1920x1080']);

function safeErrorMessage(err, fallback) {
  const msg = String((err && err.message) || err || fallback || '未知错误')
    .replace(/\s+/g, ' ')
    .trim();
  return msg.length > 160 ? msg.slice(0, 160) + '…' : msg || fallback || '未知错误';
}

function normalizeModelName(value) {
  if (typeof value !== 'string') return undefined;
  const s = value.trim();
  if (!s || s.length > 80) return undefined;
  if (!/^[A-Za-z0-9][A-Za-z0-9._/:+-]*$/.test(s)) return undefined;
  return s;
}

function normalizeApiBase(value) {
  if (typeof value !== 'string') return undefined;
  const s = value.trim();
  if (!s || s.length > 300) return undefined;
  let url;
  try {
    url = new URL(s);
  } catch {
    return undefined;
  }
  // 只允许 https；http 仅限本机回环（本地代理），防止把 API Key 明文发到远端
  if (url.protocol === 'http:') {
    const host = url.hostname.toLowerCase();
    if (host !== 'localhost' && host !== '127.0.0.1' && host !== '::1' && host !== '[::1]') return undefined;
  } else if (url.protocol !== 'https:') {
    return undefined;
  }
  if (url.username || url.password) return undefined;
  url.hash = '';
  url.search = '';
  let out = url.toString().replace(/\/+$/, '');
  if (!out) return undefined;
  return out;
}

function isValidApiKey(key) {
  if (typeof key !== 'string') return false;
  if (key.length < 3 || key.length > 256) return false;
  if (/\s/.test(key)) return false;
  return true;
}

function maskApiKey(key) {
  if (typeof key !== 'string' || !key) return '';
  return '••••' + key.slice(-4);
}

class Store {
  /**
   * @param {object} options
   * @param {string} options.dir 数据目录（Electron app.getPath('userData')）
   * @param {object} [options.safeStorage] Electron safeStorage 或同接口假对象
   * @param {string} [options.appVersion]
   */
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    this.dir = typeof opts.dir === 'string' && opts.dir ? opts.dir : path.join(os.tmpdir(), 'dafeiyu-go-data');
    this.safeStorage = opts.safeStorage || null;
    this.appVersion = typeof opts.appVersion === 'string' ? opts.appVersion : '';

    this.settingsPath = path.join(this.dir, 'settings.json');
    this.secretsPath = path.join(this.dir, 'secrets.json');
    this.savegamePath = path.join(this.dir, 'savegame.json');

    this._initError = null;
    try {
      fs.mkdirSync(this.dir, { recursive: true });
    } catch (err) {
      this._initError = err;
    }

    this._settings = this._sanitizeSettings(this._loadJson(this.settingsPath));
    this._secret = this._loadSecret();
  }

  // ------------------------------------------------------------------ 内部

  _loadJson(file) {
    try {
      const raw = fs.readFileSync(file, 'utf8');
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  _sanitizeSettings(raw) {
    const out = { ...DEFAULT_SETTINGS };
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const source = raw.settings && typeof raw.settings === 'object' && !Array.isArray(raw.settings) ? raw.settings : raw;
      for (const key of SETTING_KEYS) {
        if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
        const v = this._validateSetting(key, source[key]);
        if (v !== undefined) out[key] = v;
      }
    }
    return out;
  }

  _validateSetting(key, value) {
    switch (key) {
      case 'difficulty':
        return typeof value === 'string' && DIFFICULTIES.has(value) ? value : undefined;
      case 'form':
        return typeof value === 'string' && FORMS.has(value) ? value : undefined;
      case 'aiDelay':
        return typeof value === 'string' && AI_DELAYS.has(value) ? value : undefined;
      case 'sound':
        return typeof value === 'boolean' ? value : undefined;
      case 'voice':
        return typeof value === 'boolean' ? value : undefined;
      case 'boardSize': {
        const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
        return Number.isInteger(n) && BOARD_SIZES.has(n) ? n : undefined;
      }
      case 'playerColor':
        return typeof value === 'string' && COLORS.has(value) ? value : undefined;
      case 'colorMode':
        return typeof value === 'string' && COLOR_MODES.has(value) ? value : undefined;
      case 'handicapGiver':
        return typeof value === 'string' && HANDICAP_GIVERS.has(value) ? value : undefined;
      case 'handicapCount': {
        const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
        return Number.isInteger(n) && HANDICAP_COUNTS.has(n) ? n : undefined;
      }
      case 'provider':
        return typeof value === 'string' && PROVIDERS.has(value) ? value : undefined;
      case 'deepseekModel':
        return normalizeModelName(value);
      case 'apiBase':
        return normalizeApiBase(value);
      case 'theme':
        return typeof value === 'string' && THEMES.has(value) ? value : undefined;
      case 'background':
        return typeof value === 'string' && BACKGROUNDS.has(value) ? value : undefined;
      case 'windowMode':
        return typeof value === 'string' && WINDOW_MODES.has(value) ? value : undefined;
      case 'resolution':
        return typeof value === 'string' && RESOLUTIONS.has(value) ? value : undefined;
      default:
        return undefined;
    }
  }

  _loadSecret() {
    const raw = this._loadJson(this.secretsPath);
    if (!raw) return null;
    const data = typeof raw.data === 'string' ? raw.data : typeof raw.key === 'string' ? raw.key : '';
    if (!data) return null;
    return { encrypted: raw.encrypted === true, data };
  }

  _canEncrypt() {
    try {
      const ss = this.safeStorage;
      return !!(
        ss &&
        typeof ss.isEncryptionAvailable === 'function' &&
        ss.isEncryptionAvailable() &&
        typeof ss.encryptString === 'function' &&
        typeof ss.decryptString === 'function'
      );
    } catch {
      return false;
    }
  }

  _atomicWrite(file, text, mode) {
    const tmp =
      file + '.' + process.pid + '.' + Date.now().toString(36) + '.' + Math.random().toString(36).slice(2, 8) + '.tmp';
    let fd = null;
    try {
      fd = fs.openSync(tmp, 'w', mode === undefined ? 0o600 : mode);
      fs.writeFileSync(fd, text, 'utf8');
      try {
        fs.fsyncSync(fd);
      } catch {
        /* 某些文件系统不支持 fsync，忽略 */
      }
      fs.closeSync(fd);
      fd = null;
      try {
        fs.renameSync(tmp, file);
      } catch (err) {
        if (process.platform === 'win32' && (err.code === 'EPERM' || err.code === 'EACCES' || err.code === 'EEXIST')) {
          try {
            fs.unlinkSync(file);
          } catch {
            /* 忽略 */
          }
          fs.renameSync(tmp, file);
        } else {
          throw err;
        }
      }
      if (mode !== undefined) {
        try {
          fs.chmodSync(file, mode);
        } catch {
          /* Windows 上忽略 */
        }
      }
    } catch (err) {
      if (fd !== null) {
        try {
          fs.closeSync(fd);
        } catch {
          /* 忽略 */
        }
      }
      try {
        fs.unlinkSync(tmp);
      } catch {
        /* 忽略 */
      }
      throw err;
    }
  }

  _writeSecretFile(apiKey) {
    if (!apiKey) {
      this._secret = null;
      try {
        fs.unlinkSync(this.secretsPath);
      } catch (err) {
        if (err && err.code !== 'ENOENT') throw err;
      }
      return;
    }
    let encrypted = false;
    let data = apiKey;
    if (this._canEncrypt()) {
      try {
        const buf = this.safeStorage.encryptString(apiKey);
        data = Buffer.from(buf).toString('base64');
        encrypted = true;
      } catch {
        encrypted = false;
        data = apiKey;
      }
    }
    this._atomicWrite(this.secretsPath, JSON.stringify({ version: 1, encrypted, data }), 0o600);
    this._secret = { encrypted, data };
  }

  // ------------------------------------------------------------------ 设置

  /** 返回 sanitized 设置对象（永不含明文 Key）。 */
  getSettings() {
    const apiKey = this.getApiKey();
    const encrypted = !!(apiKey && this._secret && this._secret.encrypted);
    return {
      difficulty: this._settings.difficulty,
      form: this._settings.form,
      aiDelay: this._settings.aiDelay,
      sound: this._settings.sound,
      voice: this._settings.voice,
      boardSize: this._settings.boardSize,
      playerColor: this._settings.playerColor,
      colorMode: this._settings.colorMode,
      handicapGiver: this._settings.handicapGiver,
      handicapCount: this._settings.handicapCount,
      provider: this._settings.provider,
      deepseekModel: this._settings.deepseekModel,
      apiBase: this._settings.apiBase,
      theme: this._settings.theme,
      background: this._settings.background,
      windowMode: this._settings.windowMode,
      resolution: this._settings.resolution,
      hasApiKey: !!apiKey,
      apiKeyMasked: apiKey ? maskApiKey(apiKey) : '',
      apiKeyEncrypted: encrypted
    };
  }

  /**
   * 保存设置补丁：仅接受合法值（非法值忽略保留旧值）。
   * patch 可含 apiKey（非空新 key；空串忽略）、clearApiKey:true（清除已存 key）。
   */
  saveSettings(patch) {
    const p = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
    const next = { ...this._settings };
    for (const key of SETTING_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(p, key)) continue;
      const v = this._validateSetting(key, p[key]);
      if (v !== undefined) next[key] = v;
    }

    let keyTouched = false;
    if (p.clearApiKey === true) {
      this._writeSecretFile('');
      keyTouched = true;
    } else if (typeof p.apiKey === 'string') {
      const k = p.apiKey.trim();
      if (k && isValidApiKey(k)) {
        this._writeSecretFile(k);
        keyTouched = true;
      }
    }

    // 旧版本遗留的明文 key：在 safeStorage 可用时顺带升级为加密存储
    if (!keyTouched && this._secret && !this._secret.encrypted && this._canEncrypt()) {
      const plain = this.getApiKey();
      if (plain) {
        try {
          this._writeSecretFile(plain);
        } catch {
          /* 加密失败不影响已有明文 key 的可用性 */
        }
      }
    }

    const fileObj = { version: 1, ...next };
    if (this.appVersion) fileObj.appVersion = this.appVersion;
    this._atomicWrite(this.settingsPath, JSON.stringify(fileObj, null, 2));
    this._settings = next;
    return this.getSettings();
  }

  /** 仅主进程内部使用：返回明文 Key（没有/无法解密时返回 ''）。 */
  getApiKey() {
    const sec = this._secret;
    if (!sec || typeof sec.data !== 'string' || !sec.data) return '';
    if (!sec.encrypted) return sec.data;
    if (!this._canEncrypt()) return '';
    try {
      const buf = Buffer.from(sec.data, 'base64');
      const plain = this.safeStorage.decryptString(buf);
      return typeof plain === 'string' ? plain : '';
    } catch {
      return '';
    }
  }

  hasApiKey() {
    return !!this.getApiKey();
  }

  // ------------------------------------------------------------------ 棋局存档

  /** 返回存档对象或 null（损坏/缺失均返回 null）。 */
  loadGame() {
    const data = this._loadJson(this.savegamePath);
    if (!data) return null;
    return data;
  }

  /** state 必须可 JSON 序列化。返回 {ok:true} 或 {ok:false,error}。 */
  saveGame(state) {
    let json;
    try {
      json = JSON.stringify(state);
    } catch (err) {
      const raw = String((err && err.message) || err || '');
      const message = /circular/i.test(raw) ? '存档包含循环引用，无法保存' : '存档无法序列化';
      return { ok: false, error: message };
    }
    if (typeof json !== 'string') {
      return { ok: false, error: '存档无法序列化' };
    }
    try {
      this._atomicWrite(this.savegamePath, json);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: '保存存档失败：' + safeErrorMessage(err) };
    }
  }

  /** 清除存档文件（不存在视为成功）。 */
  clearGame() {
    try {
      fs.unlinkSync(this.savegamePath);
      return { ok: true };
    } catch (err) {
      if (err && err.code === 'ENOENT') return { ok: true };
      return { ok: false, error: '清除存档失败：' + safeErrorMessage(err) };
    }
  }
}

Store.DEFAULT_SETTINGS = DEFAULT_SETTINGS;
Store.maskApiKey = maskApiKey;

module.exports = { Store, DEFAULT_SETTINGS };

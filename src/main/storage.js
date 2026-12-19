'use strict';

/**
 * 本地存储：settings.json / secrets.json / savegame.json。
 *
 * - API Key 只保存在 secrets.json；safeStorage 可用时用 encryptString 加密并存 base64，
 *   否则仅限当前会话（设置对象里以 apiKeyEncrypted 标识）。任何对外方法都不会返回明文 Key，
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
  windowMode: 'fullscreen',
  resolution: '1360x860',
  playerNickname: '你',
  aiNickname: '大肥鱼',
  coordinateStyle: 'letter',
  captureMode: 'normal'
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
const WINDOW_MODES = new Set(['window', 'fullscreen']);
const RESOLUTIONS = new Set(['1360x860', '1280x720', '1600x900', '1920x1080']);
const CAPTURE_MODES = new Set(['normal', 'capture3', 'capture5']);
const RECORD_SOURCES = new Set(['game', 'review', 'import']);
const RECORD_SIZES = new Set([9, 13, 19]);
const RECORD_MAX_COUNT = 300;
const RECORD_MAX_MOVES = 1000;
const RECORD_MAX_STONES = 25;
const RECORD_MAX_NAME = 60;
const RECORD_MAX_PLAYER_NAME = 24;
const SETTINGS_SCHEMA_VERSION = 2; // v0.7：旧版默认窗口 → 默认全屏（仅迁移一次）

function normalizePlayerName(value) {
  if (typeof value !== 'string') return '';
  const s = value.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  return Array.from(s).slice(0, RECORD_MAX_PLAYER_NAME).join('');
}
const GTP_COLUMNS = 'ABCDEFGHJKLMNOPQRST';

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

// ---------------------------------------------------------------------------
// 棋谱库（records.json）校验/清洗辅助
// ---------------------------------------------------------------------------

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function normalizeGtpMove(raw, boardSize) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;
  if (s.toLowerCase() === 'pass') return 'pass';
  const m = /^([A-Za-z])(\d{1,2})$/.exec(s);
  if (!m) return null;
  const col = GTP_COLUMNS.indexOf(m[1].toUpperCase());
  const row = Number(m[2]);
  if (col < 0 || col >= boardSize || !Number.isInteger(row) || row < 1 || row > boardSize) return null;
  return GTP_COLUMNS.charAt(col) + String(row);
}

function isValidRecordId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 120 && !/[\u0000-\u001f\u007f]/.test(value);
}

function sanitizeRecordData(record, existing, stored) {
  if (!isPlainObject(record)) return { ok: false, error: '棋谱数据无效' };
  if (!Number.isInteger(record.boardSize) || !RECORD_SIZES.has(record.boardSize)) {
    return { ok: false, error: '棋盘大小必须是 9、13 或 19' };
  }
  const boardSize = record.boardSize;

  let komi;
  if (record.komi === undefined || record.komi === null || (typeof record.komi === 'string' && !record.komi.trim())) {
    komi = 7.5;
  } else {
    komi = Number(record.komi);
    if (!Number.isFinite(komi)) komi = 7.5;
  }
  komi = Math.max(0, Math.min(50, komi));

  let name = record.name === undefined || record.name === null ? '' : String(record.name);
  name = name.replace(/\s+/g, ' ').trim();
  name = Array.from(name).slice(0, RECORD_MAX_NAME).join('');
  if (!name) name = '未命名棋谱';

  const source = RECORD_SOURCES.has(record.source) ? record.source : 'review';
  const blackName = normalizePlayerName(record.blackName);
  const whiteName = normalizePlayerName(record.whiteName);
  let favorite = false;
  if (record.favorite === true) favorite = true;
  else if (record.favorite !== false && existing && existing.favorite === true) favorite = true;

  const stones = [];
  if (Array.isArray(record.initialStones)) {
    const seen = new Set();
    for (const s of record.initialStones) {
      if (stones.length >= RECORD_MAX_STONES) break;
      if (!isPlainObject(s)) continue;
      if (s.color !== 'B' && s.color !== 'W') continue;
      if (!Number.isInteger(s.x) || !Number.isInteger(s.y)) continue;
      if (s.x < 0 || s.y < 0 || s.x >= boardSize || s.y >= boardSize) continue;
      const key = s.x + ',' + s.y;
      if (seen.has(key)) continue;
      seen.add(key);
      stones.push({ color: s.color, x: s.x, y: s.y });
    }
  }

  let movesInput;
  if (record.moves === undefined || record.moves === null) movesInput = [];
  else if (Array.isArray(record.moves)) movesInput = record.moves;
  else return { ok: false, error: 'moves 必须是数组' };
  const moves = [];
  const moveLimit = Math.min(movesInput.length, RECORD_MAX_MOVES);
  for (let i = 0; i < moveLimit; i++) {
    const m = movesInput[i];
    if (!isPlainObject(m)) return { ok: false, error: '第 ' + (i + 1) + ' 手数据无效' };
    if (m.color !== 'B' && m.color !== 'W') {
      return { ok: false, error: '第 ' + (i + 1) + ' 手颜色必须是 B 或 W' };
    }
    const normalized = normalizeGtpMove(m.move, boardSize);
    if (!normalized) {
      return { ok: false, error: '第 ' + (i + 1) + ' 手着法非法：' + String(m.move) };
    }
    const move = { color: m.color, move: normalized };
    if (
      normalized !== 'pass' &&
      Number.isInteger(m.x) &&
      Number.isInteger(m.y) &&
      m.x >= 0 && m.y >= 0 && m.x < boardSize && m.y < boardSize
    ) {
      move.x = m.x;
      move.y = m.y;
    }
    moves.push(move);
  }

  let result = null;
  if (isPlainObject(record.result)) {
    try {
      const cloned = cloneJson(record.result);
      if (isPlainObject(cloned)) result = cloned;
    } catch {
      result = null;
    }
  }

  const createdNum = Number(record.createdAt);
  let createdAt;
  if (Number.isFinite(createdNum) && createdNum > 0) createdAt = Math.trunc(createdNum);
  else if (existing && Number.isFinite(existing.createdAt) && existing.createdAt > 0) createdAt = existing.createdAt;
  else createdAt = stored ? 0 : Date.now();

  const data = {
    name,
    createdAt,
    source,
    boardSize,
    komi,
    initialStones: stones,
    moves,
    result
  };
  if (blackName) data.blackName = blackName;
  if (whiteName) data.whiteName = whiteName;
  if (favorite) data.favorite = true;
  return {
    ok: true,
    data
  };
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
    this.recordsPath = path.join(this.dir, 'records.json');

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
    const legacySchema = !!(raw && typeof raw === 'object' && !Array.isArray(raw) && !(Number(raw.version) >= SETTINGS_SCHEMA_VERSION));
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const source = raw.settings && typeof raw.settings === 'object' && !Array.isArray(raw.settings) ? raw.settings : raw;
      for (const key of SETTING_KEYS) {
        if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
        const v = this._validateSetting(key, source[key]);
        if (v !== undefined) out[key] = v;
      }
    }
    // v0.7 要求默认全屏。旧文件没有 schema 版本，无法区分旧默认值和用户主动选择，
    // 因此仅在从旧 schema 升级的这一次把 window 迁到 fullscreen；之后用户仍可自由选回窗口。
    if (legacySchema && out.windowMode === 'window') out.windowMode = 'fullscreen';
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
        // v0.7.2：移除「无边框」选项；旧版 frameless 自动迁移为普通窗口。
        if (value === 'frameless') return 'window';
        return typeof value === 'string' && WINDOW_MODES.has(value) ? value : undefined;
      case 'resolution':
        return typeof value === 'string' && RESOLUTIONS.has(value) ? value : undefined;
      case 'playerNickname':
      case 'aiNickname': {
        const label = Array.from(normalizePlayerName(value)).slice(0, 12).join('');
        return label || undefined;
      }
      case 'coordinateStyle':
        // v0.7.2：坐标一律字母 + 数字，不再持久化其他坐标类型。
        return 'letter';
      case 'captureMode':
        return typeof value === 'string' && CAPTURE_MODES.has(value) ? value : undefined;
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
    if (!encrypted) {
      // 加密服务不可用时只留在本进程，移除可能残留的旧密钥。
      try { fs.unlinkSync(this.secretsPath); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      this._secret = { encrypted: false, data: apiKey };
      return;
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
      playerNickname: this._settings.playerNickname || '你',
      aiNickname: this._settings.aiNickname || '大肥鱼',
      coordinateStyle: this._settings.coordinateStyle || 'letter',
      captureMode: this._settings.captureMode || 'normal',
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

    const fileObj = { version: SETTINGS_SCHEMA_VERSION, ...next };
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

  // ------------------------------------------------------------------ 棋谱库

  _readRecords() {
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(this.recordsPath, 'utf8'));
    } catch {
      return [];
    }
    let rawList;
    if (Array.isArray(parsed)) rawList = parsed;
    else if (parsed && typeof parsed === 'object' && Array.isArray(parsed.records)) rawList = parsed.records;
    else return [];

    const out = [];
    for (const raw of rawList) {
      if (!isPlainObject(raw)) continue;
      const id = typeof raw.id === 'string' ? raw.id.trim() : '';
      if (!isValidRecordId(id)) continue;
      const cleaned = sanitizeRecordData(raw, null, true);
      if (!cleaned.ok) continue;
      out.push({ id, ...cleaned.data });
    }
    if (out.length <= RECORD_MAX_COUNT) return out;

    // 文件被手工写入超过上限时，按新到旧保留最新 300 条，同时维持原插入顺序。
    const indexed = out.map((record, index) => ({ record, index }));
    indexed.sort((a, b) => b.record.createdAt - a.record.createdAt || b.index - a.index);
    const keep = new Set(indexed.slice(0, RECORD_MAX_COUNT).map((item) => item.index));
    return out.filter((record, index) => keep.has(index));
  }

  _writeRecords(list) {
    this._atomicWrite(this.recordsPath, JSON.stringify(list, null, 2));
  }

  /** 新到旧排序的棋谱数组（深拷贝）。 */
  listRecords() {
    const list = this._readRecords();
    const indexed = list.map((record, index) => ({ record, index }));
    indexed.sort((a, b) => b.record.createdAt - a.record.createdAt || b.index - a.index);
    return indexed.map((item) => cloneJson(item.record));
  }

  /** 保存/更新棋谱。成功 → {ok:true, record}；非法或写入失败 → {ok:false, error}。 */
  saveRecord(record) {
    if (!isPlainObject(record)) return { ok: false, error: '棋谱数据无效' };
    const list = this._readRecords();
    let rawId = typeof record.id === 'string' ? record.id.trim() : '';
    if (rawId && !isValidRecordId(rawId)) rawId = '';
    const existingIndex = rawId ? list.findIndex((item) => item.id === rawId) : -1;
    const existing = existingIndex >= 0 ? list[existingIndex] : null;
    const cleaned = sanitizeRecordData(record, existing, false);
    if (!cleaned.ok) return { ok: false, error: cleaned.error };

    let id = rawId;
    if (!id) {
      if (existing) {
        id = existing.id;
      } else {
        do {
          id = 'rec-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8).padEnd(6, '0');
        } while (list.some((item) => item.id === id));
      }
    }
    const saved = { id, ...cleaned.data };

    if (existing) {
      list[existingIndex] = saved;
    } else {
      // “新存先删最旧”：超限时始终移出现有最旧记录，再追加本次新记录。
      while (list.length >= RECORD_MAX_COUNT) {
        let oldestIndex = 0;
        for (let i = 1; i < list.length; i++) {
          if (list[i].createdAt < list[oldestIndex].createdAt) oldestIndex = i;
        }
        list.splice(oldestIndex, 1);
      }
      list.push(saved);
    }

    try {
      this._writeRecords(list);
    } catch (err) {
      return { ok: false, error: '保存棋谱失败：' + safeErrorMessage(err) };
    }
    return { ok: true, record: cloneJson(saved) };
  }

  /** 按 id 取棋谱（深拷贝）；不存在/损坏返回 null。 */
  getRecord(id) {
    if (typeof id !== 'string' || !id) return null;
    const found = this._readRecords().find((record) => record.id === id);
    return found ? cloneJson(found) : null;
  }

  /** 删除棋谱；不存在或写入失败返回 {ok:false,error}。 */
  deleteRecord(id) {
    if (typeof id !== 'string' || !id) return { ok: false, error: '棋谱不存在' };
    const list = this._readRecords();
    const index = list.findIndex((record) => record.id === id);
    if (index < 0) return { ok: false, error: '棋谱不存在' };
    list.splice(index, 1);
    try {
      this._writeRecords(list);
    } catch (err) {
      return { ok: false, error: '删除棋谱失败：' + safeErrorMessage(err) };
    }
    return { ok: true };
  }
}

Store.DEFAULT_SETTINGS = DEFAULT_SETTINGS;
Store.maskApiKey = maskApiKey;

module.exports = { Store, DEFAULT_SETTINGS };

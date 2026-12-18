'use strict';

/**
 * DaFeiYuGO v0.7 —— 主进程运行日志（纯 Node，零第三方依赖）
 * ============================================================================
 * 设计要点：
 * - 每条日志用 appendFileSync 立即追加到 `<日志目录>/main.log`（JSONL，一行一条），
 *   不需要 flush / close；进程异常退出也不会丢掉已经写下的行。
 * - 按大小轮转：写入前若「当前文件大小 + 本行字节数」超过 maxBytes，则把 main.log
 *   轮转为 main.log.1，旧档依次后移（main.log.1 → .2 → …），只保留 maxFiles 个旧档。
 *   默认 maxBytes = 2 MiB、maxFiles = 3（即 main.log + main.log.1..3）。
 * - 每行结构固定：{ ts, level, scope, event, data }。ts 为 ISO 8601 UTC 时间；
 *   level 为 debug/info/warn/error；scope/event 为短标签；data 为脱敏、限长后的对象。
 * - 脱敏：
 *     · 键名（apiKey / api_key / "api key" / token / accessToken / password /
 *       authorization / secret 等）→ 值替换为 [REDACTED]；布尔值与 null 保留
 *       （例如 hasApiKey: true 不会泄露任何内容）。
 *     · 任意字符串值中的 `Bearer xxx`、`Basic xxx`、`sk-...`、JWT、URL 中的
 *       `user:pass@`、`apiKey=... / token: ... / password=...` 片段 → 替换为 [REDACTED]。
 *     · Error 对象保留 name / message / stack / code / cause（用于排障），
 *       其中 message / stack 同样会做密钥脱敏与限长。
 * - 聊天内容默认不落盘：键 message / messages / msg / reply / line / text / content /
 *   chatHistory / history / prompt / userMessage / lesson 等的字符串、数组、对象值
 *   默认替换为 `[chat content omitted]`；布尔/数字等非内容值保留。
 *   如确有需要，构造时传 `includeChatContent: true` 才允许原文落入日志（密钥仍然脱敏）。
 * - 限长：字符串 maxStringLength、对象深度 maxDepth、数组长度 maxArrayLength、
 *   对象键数 maxObjectKeys、单条 data 的 JSON 字节 maxDataBytes、单行字节
 *   maxEntryBytes（默认取 maxDataBytes + 1 KiB，且不超过 maxBytes）。超限时用
 *   `…[truncated]` / `[MaxDepth]` / `[Circular]` / `[+N more items]` /
 *   `{ _truncated: true, _originalBytes, preview }` 等标记，绝不让单条日志无限膨胀。
 * - 读盘（tail / export）时会再次做结构脱敏与限长（纵深防御：即便磁盘上的旧日志
 *   是历史版本或被人为改写的，也不会把密钥/聊天原文带到渲染进程或导出文本）。
 * - 任何日志/文件系统错误都不会抛出到业务代码：写失败时方法返回 null 并记录
 *   lastError；tail 返回 []；export 返回带错误说明的文本。close() 为空操作。
 *
 * 典型用法（main.js）：
 *   const { AppLogger } = require('./logger');
 *   const logger = new AppLogger({
 *     dir: path.join(app.getPath('userData'), 'logs'), // 或 userDataDir: app.getPath('userData')
 *     appVersion: app.getVersion(), appName: '大肥鱼GO', isPackaged: app.isPackaged,
 *     level: 'info',
 *   }); // 构造时默认自动写一条 system/system.summary
 *   logger.info('ai', 'chat.request', { model, messageCount: 3, elapsedMs: 120 });
 *   logger.error('ai', 'chat.failed', { error: err, elapsedMs: 120 });
 *   const entries = logger.tail(200);          // 最近 200 条（旧 → 新）
 *   const text = logger.exportText();          // 带表头 + 系统信息 + 全部留存日志的文本（有上限）
 *   const res = logger.exportLogs();           // { ok, text, filename, bytes, truncated, ... }
 *   logger.close();                             // 空操作
 *
 * 注意（调用方约定）：
 * - 不要把用户聊天原文放到底名不明确的字段里（例如 `{ user: payload.message }`
 *   或直接传字符串）；记录聊天事件时请只传元数据（长度、模型、耗时、来源、
 *   source/decision/emotion 等）。
 * - 记录错误请传 `{ error: err }`、`{ errorMessage: '...' }`、`{ reason: '...' }`
 *   或 `{ detail: '...' }`；`message` / `msg` 默认被视为聊天内容而省略。
 * - 记录 API Key 请用 `apiKey` / `token` / `password` / `authorization` 等字段名，
 *   或直接写成 `sk-...` / `Bearer ...`，脱敏器会自动替换。
 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// ---------------------------------------------------------------------------
// 常量
// ---------------------------------------------------------------------------

const LOG_LEVELS = Object.freeze({ debug: 10, info: 20, warn: 30, error: 40 });
const LEVEL_ALIASES = Object.freeze({
  warning: 'warn',
  err: 'error',
  fatal: 'error',
  trace: 'debug',
  verbose: 'debug',
  log: 'info',
});

const REDACTED = '[REDACTED]';
const CHAT_OMITTED = '[chat content omitted]';
const TRUNCATED_SUFFIX = '…[truncated]';
const MAX_SCOPE_LENGTH = 64;
const MAX_EVENT_LENGTH = 120;
const MAX_KEY_LENGTH = 80;
const DEFAULT_TAIL = 100;
const MAX_TAIL = 5000;
const MAX_EXPORT_BYTES_HARD = 32 * 1024 * 1024;
const LOGGER_VERSION = '1.0.0';

const DEFAULT_LOGGER_OPTIONS = Object.freeze({
  fileName: 'main.log',
  maxBytes: 2 * 1024 * 1024, // 2 MiB；达到上限前轮转
  maxFiles: 3, // 保留 main.log.1 ... main.log.3
  level: 'debug', // 最低写入级别（默认全部写入；main.js 可设为 'info'）
  includeChatContent: false, // 默认不记录聊天原文
  autoSystemSummary: true, // 构造时写一条 system.summary
  mirrorConsole: false, // 同时打印到控制台（默认关闭，避免和既有 console 重复）
  maxStringLength: 2000,
  maxDepth: 5,
  maxArrayLength: 50,
  maxObjectKeys: 60,
  maxDataBytes: 16 * 1024,
  exportMaxBytes: 2 * 1024 * 1024,
});

// ---------------------------------------------------------------------------
// 键名判断：密钥 / 聊天内容
// ---------------------------------------------------------------------------

/** 把键名归一化为小写字母数字（`apiKey`、`api_key`、`api key`、`X-API-KEY` → `apikey`）。 */
function normalizeKeyName(key) {
  return String(key == null ? '' : key)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * 判断对象键名是否属于“密钥类”字段。
 * 注意不要误伤 LLM 用量字段（maxTokens / prompt_tokens / tokenCount / tokensUsed 等）。
 */
function isSecretKey(key) {
  const n = normalizeKeyName(key);
  if (!n) return false;
  if (
    n.includes('apikey') ||
    n.includes('authorization') ||
    n.includes('password') ||
    n.includes('passwd') ||
    n.includes('passphrase') ||
    n.includes('secret') ||
    n.includes('credential') ||
    n.includes('cookie') ||
    n.includes('privatekey') ||
    n.includes('accesskey') ||
    n.includes('sessionkey') ||
    n.includes('encryptionkey')
  ) {
    return true;
  }
  if (n === 'auth' || n === 'authheader' || n === 'bearer') return true;
  if (n.includes('token')) {
    // 令牌用量/数量类字段不是密钥
    if (/(?:count|counts|usage|limit|budget|size|length|total|num|number|used|left|remaining|estimate|estimated)$/.test(n)) return false;
    if (/^(?:max|min|num|total|prompt|completion|input|output|context|cached|reasoning|estimated?|used|remaining|left)/.test(n) && n.endsWith('tokens')) return false;
    if (n === 'tokens' || n === 'maxtokens' || n === 'maxtoken') return false;
    // tokenValue / tokenId / refreshToken / accessTokens 等任何其它含 token 的键都按密钥对待。
    return true;
  }
  return false;
}

/**
 * 聊天内容字段（归一化后的键名）。默认这些字段的字符串 / 数组 / 对象值会被省略。
 * 只放“确定可能承载聊天/课件原文”的键；像 messageCount、replyLength、messageId、
 * errorMessage、detail、reason、note 等元数据不受影响。
 */
const CHAT_CONTENT_KEYS = new Set([
  'message', 'messages', 'msg', 'msgs',
  'chat', 'chats', 'chatcontent', 'chattext', 'chatmessage', 'chatmessages',
  'chathistory', 'chathistorytext', 'chatlog', 'chatlogs', 'chatmsg',
  'history', 'conversation', 'conversations', 'conversationhistory', 'dialogue',
  'prompt', 'prompts', 'systemprompt', 'userprompt',
  'usermessage', 'usermessages', 'usertext', 'userinput', 'playerinput',
  'playermessage', 'playermessages', 'playertext',
  'reply', 'replies', 'aireply', 'assistantreply', 'assistantmessage', 'assistantmessages',
  'botreply', 'botmessage', 'replytext', 'rawreply', 'fullreply', 'lastreply', 'latestreply',
  'line', 'text', 'content', 'answer', 'completion', 'completions',
  'rawtext', 'rawcontent', 'fulltext', 'lastmessage', 'latestmessage', 'lesson',
]);

/** 该值是否可能承载聊天原文（空字符串 / 空数组 / 空对象本身不含内容，保留结构更有用）。 */
function hasChatContentValue(value) {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.length > 0;
  if (value instanceof Error) return true;
  if (Array.isArray(value)) return value.length > 0;
  if (value instanceof Map || value instanceof Set) return value.size > 0;
  if (typeof value === 'object') {
    try {
      return Object.keys(value).length > 0;
    } catch {
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// 字符串级脱敏（密钥）
// ---------------------------------------------------------------------------

// Bearer 后允许任意非空白/非分隔符内容（冒号等也可），并显式识别已脱敏标记以保证幂等。
const BEARER_TOKEN_RE = /\bBearer\s+(?:\[REDACTED\]|[^\s"',;}\]]+)/gi;
const BASIC_AUTH_RE = /\bBasic\s+(?:\[REDACTED\]|[A-Za-z0-9+/=]{8,})/gi;
// `sk-` 前缀的密钥：至少 3 位（测试/短样例如 sk-abc 也会被替换；正式 Key 更长）。
const SK_KEY_RE = /\bsk-[A-Za-z0-9_-]{3,}(?![A-Za-z0-9_-])/gi;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?![A-Za-z0-9_-])/g;
const URL_USERINFO_RE = /\b([a-z][a-z0-9+.-]*:\/\/)([^/\s:@]+):([^@\s/]+)@/gi;

// key=value / key: value / "key": "value" 形式（用于自由文本，例如错误信息、请求摘要）。
const SECRET_TEXT_KEY_SOURCE = [
  'api[ _-]?key',
  'access[ _-]?key',
  'secret[ _-]?key',
  'private[ _-]?key',
  'access[ _-]?token',
  'refresh[ _-]?token',
  'auth[ _-]?token',
  'id[ _-]?token',
  'session[ _-]?token',
  'client[ _-]?secret',
  'api[ _-]?secret',
  'password',
  'passwd',
  'passphrase',
  'authorization',
  'proxy[ _-]?authorization',
  'bearer',
  'token',
  'secret',
].join('|');
const SECRET_KV_RE = new RegExp(
  '((?:' +
    SECRET_TEXT_KEY_SOURCE +
    ')["\'`]?\\s*[:=]\\s*)(?:"(?:[^"\\\\]|\\\\.)*"|\'(?:[^\'\\\\]|\\\\.)*\'|`[^`]*`|(?:Bearer |Basic |sk-)?\\[REDACTED\\]|[^\\s,;&}]+)',
  'gi'
);

/**
 * Error 诊断上下文键：这些键下面的 `message` / `msg` 属于错误信息而不是聊天原文，
 * 读取旧日志重新脱敏时也要保留（例如 { error: { name, message, stack } }、{ cause: { message } }）。
 */
const ERROR_CONTEXT_KEYS = new Set(['error', 'errors', 'err', 'cause', 'exception', 'failure', 'lasterror']);

/** 已序列化的 Error 形状（name + message + stack），用于读盘后重新脱敏时识别诊断上下文。 */
function looksLikeErrorObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    return (
      typeof value.stack === 'string' &&
      typeof value.message === 'string' &&
      (typeof value.name === 'string' || typeof value.code === 'string')
    );
  } catch {
    return false;
  }
}

/**
 * 对任意字符串做密钥脱敏。幂等：重复调用不会破坏 `[REDACTED]` 标记。
 * @param {*} value
 * @returns {string}
 */
function redactText(value) {
  let s = String(value == null ? '' : value);
  s = s.replace(BEARER_TOKEN_RE, 'Bearer ' + REDACTED);
  s = s.replace(BASIC_AUTH_RE, 'Basic ' + REDACTED);
  s = s.replace(JWT_RE, REDACTED);
  s = s.replace(SK_KEY_RE, 'sk-' + REDACTED);
  s = s.replace(URL_USERINFO_RE, '$1$2:' + REDACTED + '@');
  s = s.replace(SECRET_KV_RE, '$1' + REDACTED);
  return s;
}

// 仅用于“无法解析的坏行”兜底文本：尽量把疑似聊天字段也抹掉。
const CHAT_TEXT_KEY_SOURCE = [
  'message', 'messages', 'msg', 'msgs', 'chat', 'chatcontent', 'chattext', 'chatmessage',
  'chatmessages', 'chathistory', 'history', 'conversation', 'conversations', 'dialogue',
  'prompt', 'prompts', 'systemprompt', 'userprompt', 'usermessage', 'usertext', 'userinput',
  'playerinput', 'playermessage', 'playertext', 'reply', 'replies', 'aireply',
  'assistantreply', 'assistantmessage', 'botreply', 'botmessage', 'replytext', 'line', 'text',
  'content', 'answer', 'completion', 'rawtext', 'rawreply', 'rawcontent', 'lesson',
].join('|');
const CHAT_KV_RE = new RegExp(
  '((?:' + CHAT_TEXT_KEY_SOURCE + ')["\'`]?\\s*[:=]\\s*)(?:"(?:[^"\\\\]|\\\\.)*"|\'(?:[^\'\\\\]|\\\\.)*\'|`[^`]*`|[^\\s,;&}\\]]+)',
  'gi'
);

function redactChatText(value) {
  return String(value == null ? '' : value).replace(CHAT_KV_RE, '$1' + CHAT_OMITTED);
}

// ---------------------------------------------------------------------------
// 小工具
// ---------------------------------------------------------------------------

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

/** 按 Unicode 码点截断字符串，追加 `…[truncated]`。 */
function boundText(value, maxLength) {
  const s = String(value == null ? '' : value);
  const chars = Array.from(s);
  if (chars.length <= maxLength) return s;
  return chars.slice(0, maxLength).join('') + TRUNCATED_SUFFIX;
}

/** 按 UTF-8 字节数截断字符串（不会切坏多字节字符）。 */
function truncateToBytes(value, maxBytes) {
  const s = String(value == null ? '' : value);
  if (maxBytes <= 0) return '';
  if (Buffer.byteLength(s, 'utf8') <= maxBytes) return s;
  let out = '';
  let used = 0;
  for (const ch of s) {
    const size = Buffer.byteLength(ch, 'utf8');
    if (used + size > maxBytes) break;
    out += ch;
    used += size;
  }
  return out;
}

/** 清洗 scope / event / ts 之类的短标签：脱敏、去控制字符、限长、空值回退。 */
function cleanLabel(value, maxLength, fallback) {
  let s;
  try {
    s = value === undefined || value === null ? '' : String(value);
  } catch {
    s = '';
  }
  const hardLimit = maxLength * 4 + 100;
  if (s.length > hardLimit) s = s.slice(0, hardLimit);
  s = redactText(s)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return fallback;
  return boundText(s, maxLength);
}

function clampInt(value, fallback, min, max) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(num)));
}

function normalizeLevel(level, fallback) {
  const key = typeof level === 'string' ? level.trim().toLowerCase() : '';
  const mapped = LEVEL_ALIASES[key] || key;
  return Object.prototype.hasOwnProperty.call(LOG_LEVELS, mapped) ? mapped : fallback;
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / (1024 * 1024)).toFixed(2) + ' MB';
}

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

/** 本地时间文件名片段：YYYYMMDD-HHmmss（给保存对话框当默认文件名）。 */
function formatLocalStamp(date) {
  return (
    date.getFullYear() +
    pad2(date.getMonth() + 1) +
    pad2(date.getDate()) +
    '-' +
    pad2(date.getHours()) +
    pad2(date.getMinutes()) +
    pad2(date.getSeconds())
  );
}

function safeStringify(value) {
  try {
    const s = JSON.stringify(value);
    return typeof s === 'string' ? s : 'null';
  } catch {
    return '{"_unserializable":true}';
  }
}

function safeUnlink(filePath) {
  try {
    fs.unlinkSync(filePath);
  } catch (err) {
    if (!err || err.code !== 'ENOENT') throw err;
  }
}

function safeCall(fn, fallback) {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

function tryElectronApp() {
  try {
    // 在 Electron 主进程里 require('electron') 返回 API；在纯 Node 单测里返回 exe 路径字符串。
    // eslint-disable-next-line global-require
    const electron = require('electron');
    if (electron && electron.app && typeof electron.app.getPath === 'function') return electron.app;
  } catch {
    /* 非 Electron 环境 */
  }
  return null;
}

let cachedPackageMeta;
function readPackageMeta() {
  if (cachedPackageMeta !== undefined) return cachedPackageMeta;
  try {
    // eslint-disable-next-line global-require
    const pkg = require('../../package.json');
    cachedPackageMeta = {
      version: typeof pkg.version === 'string' ? pkg.version : '',
      productName: typeof pkg.productName === 'string' ? pkg.productName : '',
      name: typeof pkg.name === 'string' ? pkg.name : '',
    };
  } catch {
    cachedPackageMeta = { version: '', productName: '', name: '' };
  }
  return cachedPackageMeta;
}

function sanitizeFileName(value) {
  let name = typeof value === 'string' ? value.trim() : '';
  if (!name) return 'main.log';
  name = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');
  name = path.basename(name).replace(/^\.+/, '');
  if (!name) return 'main.log';
  if (name.length > 80) name = name.slice(0, 80);
  return name;
}

/**
 * 解析日志目录：
 * 1. options.dir（别名 options.logDir）—— 就是日志目录本身；
 * 2. options.userDataDir —— 使用 `<userDataDir>/logs`；
 * 3. Electron 主进程里默认 `app.getPath('userData')/logs`；
 * 4. 环境变量 DAFEIYU_LOG_DIR（日志目录本身）；
 * 5. 纯 Node 环境兜底 `<os.tmpdir()>/dafeiyu-go-logs`。
 */
function resolveLogDir(options) {
  const opts = options || {};
  for (const key of ['dir', 'logDir', 'logsDir']) {
    const val = opts[key];
    if (val !== undefined && val !== null && typeof val !== 'string') {
      throw new TypeError('AppLogger 的 ' + key + ' 必须是字符串路径');
    }
    if (typeof val === 'string' && val.trim()) return path.resolve(val.trim());
  }
  const userDataValue = opts.userDataDir !== undefined ? opts.userDataDir : opts.userData;
  if (userDataValue !== undefined && userDataValue !== null && typeof userDataValue !== 'string') {
    throw new TypeError('AppLogger 的 userDataDir 必须是字符串路径');
  }
  if (typeof userDataValue === 'string' && userDataValue.trim()) {
    return path.join(path.resolve(userDataValue.trim()), 'logs');
  }
  const electronApp = tryElectronApp();
  if (electronApp) {
    const base = safeCall(() => electronApp.getPath('userData'), '');
    if (typeof base === 'string' && base.trim()) return path.join(base, 'logs');
  }
  const envDir = process.env.DAFEIYU_LOG_DIR;
  if (typeof envDir === 'string' && envDir.trim()) return path.resolve(envDir.trim());
  return path.join(os.tmpdir(), 'dafeiyu-go-logs');
}

// ---------------------------------------------------------------------------
// AppLogger
// ---------------------------------------------------------------------------

class AppLogger {
  /**
   * @param {object|string} [options] 传字符串等价于 { dir: 字符串 }
   * @param {string} [options.dir] 日志目录（直接放 main.log；推荐 path.join(app.getPath('userData'), 'logs')）
   * @param {string} [options.logDir] options.dir 的别名（logsDir 亦可）
   * @param {string} [options.userDataDir] 若传此项则使用 `<userDataDir>/logs`（userData 亦可作别名）
   * @param {string} [options.fileName='main.log']
   * @param {number} [options.maxBytes=2097152] 单文件轮转阈值（字节）
   * @param {number} [options.maxFiles=3] 保留的旧档数量（main.log.1 ... main.log.N）；0 表示不留旧档
   * @param {'debug'|'info'|'warn'|'error'} [options.level='debug'] 最低写入级别
   * @param {boolean} [options.includeChatContent=false] 是否允许聊天/课件原文落盘（默认禁止）
   * @param {boolean} [options.autoSystemSummary=true] 构造时自动写 system.summary
   * @param {boolean} [options.mirrorConsole=false] 同时输出到控制台
   * @param {number} [options.maxStringLength=2000]
   * @param {number} [options.maxDepth=5]
   * @param {number} [options.maxArrayLength=50]
   * @param {number} [options.maxObjectKeys=60]
   * @param {number} [options.maxDataBytes=16384]
   * @param {number} [options.maxEntryBytes] 单行字节上限（默认 min(maxDataBytes + 1024, maxBytes)）
   * @param {number} [options.exportMaxBytes=2097152] 导出文本字节上限
   * @param {Function} [options.now] 注入时钟（返回 Date / 时间戳，测试用）
   * @param {string} [options.appName]
   * @param {string} [options.appVersion]
   * @param {boolean} [options.isPackaged]
   * @param {object} [options.systemInfo] 额外系统信息（会并入 getSystemInfo / 导出表头）
   */
  constructor(options = {}) {
    // 允许直接传日志目录字符串：new AppLogger('D:/.../logs')。
    if (typeof options === 'string') options = { dir: options };
    if (options === null || typeof options !== 'object' || Array.isArray(options)) {
      throw new TypeError('AppLogger 的 options 必须是对象或日志目录字符串');
    }
    this.dir = resolveLogDir(options);
    this.fileName = sanitizeFileName(options.fileName);
    this.filePath = path.join(this.dir, this.fileName);

    this.maxBytes = clampInt(options.maxBytes, DEFAULT_LOGGER_OPTIONS.maxBytes, 512, 256 * 1024 * 1024);
    this.maxFiles = clampInt(options.maxFiles, DEFAULT_LOGGER_OPTIONS.maxFiles, 0, 64);
    this.level = normalizeLevel(options.level, 'debug');
    this.includeChatContent = options.includeChatContent === true;
    this.autoSystemSummary = options.autoSystemSummary !== false;
    this.mirrorConsole = options.mirrorConsole === true;

    this.maxStringLength = clampInt(options.maxStringLength, DEFAULT_LOGGER_OPTIONS.maxStringLength, 32, 100000);
    this.maxDepth = clampInt(options.maxDepth, DEFAULT_LOGGER_OPTIONS.maxDepth, 0, 20);
    this.maxArrayLength = clampInt(options.maxArrayLength, DEFAULT_LOGGER_OPTIONS.maxArrayLength, 1, 1000);
    this.maxObjectKeys = clampInt(options.maxObjectKeys, DEFAULT_LOGGER_OPTIONS.maxObjectKeys, 1, 500);
    this.maxDataBytes = clampInt(options.maxDataBytes, DEFAULT_LOGGER_OPTIONS.maxDataBytes, 512, 512 * 1024);
    this.maxEntryBytes = clampInt(
      options.maxEntryBytes,
      Math.min(this.maxDataBytes + 1024, this.maxBytes),
      256,
      this.maxBytes
    );
    this.exportMaxBytes = clampInt(options.exportMaxBytes, DEFAULT_LOGGER_OPTIONS.exportMaxBytes, 512, MAX_EXPORT_BYTES_HARD);

    this._clock =
      typeof options.now === 'function'
        ? options.now
        : typeof options.clock === 'function'
          ? options.clock
          : () => new Date();
    this._appNameOverride = typeof options.appName === 'string' ? options.appName : '';
    this._appVersionOverride = typeof options.appVersion === 'string' ? options.appVersion : '';
    this._isPackagedOverride = typeof options.isPackaged === 'boolean' ? options.isPackaged : null;
    this.systemInfo = isPlainObject(options.systemInfo) ? { ...options.systemInfo } : {};

    this.lastError = null;
    this._size = 0;

    this._init();
    if (this.autoSystemSummary) {
      try {
        this.writeSystemSummary();
      } catch (err) {
        this._recordError(err);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 初始化 / 写盘内部
  // -------------------------------------------------------------------------

  _recordError(err) {
    let msg = '未知错误';
    try {
      msg = String((err && err.message) || err || '未知错误');
    } catch {
      /* ignore */
    }
    msg = redactText(msg);
    const code = err && err.code ? ' (' + String(err.code) + ')' : '';
    this.lastError = boundText(msg, 300) + code;
    if (this.mirrorConsole) {
      try {
        console.warn('[logger] ' + this.lastError);
      } catch {
        /* ignore */
      }
    }
  }

  _statFile(filePath) {
    try {
      const st = fs.statSync(filePath);
      return st.isFile() ? st : null;
    } catch {
      return null;
    }
  }

  _fileSize(filePath) {
    const st = this._statFile(filePath === undefined ? this.filePath : filePath);
    return st ? st.size : 0;
  }

  _archivePath(index) {
    return this.filePath + '.' + index;
  }

  _init() {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      this._pruneArchives();
      this._ensureTrailingNewline();
      this._size = this._fileSize();
    } catch (err) {
      this._recordError(err);
    }
  }

  /** 删除超出 maxFiles 的陈旧旧档（例如上次运行配置更大后调小了保留数）。 */
  _pruneArchives() {
    try {
      const names = fs.readdirSync(this.dir);
      const prefix = this.fileName + '.';
      for (const name of names) {
        if (!name.startsWith(prefix)) continue;
        const suffix = name.slice(prefix.length);
        if (!/^\d+$/.test(suffix)) continue;
        const index = Number(suffix);
        if (Number.isInteger(index) && index > this.maxFiles) {
          safeUnlink(path.join(this.dir, name));
        }
      }
    } catch (err) {
      this._recordError(err);
    }
  }

  /** 若上次进程在行中间崩溃（文件末尾没有 \n），先补一个换行，避免两行粘在一起。 */
  _ensureTrailingNewline() {
    try {
      const st = fs.statSync(this.filePath);
      if (!st.isFile() || st.size === 0) return;
      const fd = fs.openSync(this.filePath, 'r+');
      try {
        const buf = Buffer.alloc(1);
        fs.readSync(fd, buf, 0, 1, st.size - 1);
        if (buf[0] !== 0x0a) fs.writeSync(fd, '\n', st.size, 'utf8');
      } finally {
        fs.closeSync(fd);
      }
    } catch (err) {
      if (!err || err.code !== 'ENOENT') this._recordError(err);
    }
  }

  /**
   * 轮转：main.log.N 丢弃 → main.log.N-1 → .N … → main.log → main.log.1。
   * 失败时尽量用复制+截断兜底，仍失败则保持文件可用（宁可略超大小也不丢后续日志）。
   */
  _rotate() {
    try {
      if (this.maxFiles <= 0) {
        safeUnlink(this.filePath);
        return;
      }
      safeUnlink(this._archivePath(this.maxFiles));
      for (let i = this.maxFiles - 1; i >= 1; i--) {
        const from = this._archivePath(i);
        if (this._statFile(from)) fs.renameSync(from, this._archivePath(i + 1));
      }
      if (this._statFile(this.filePath)) fs.renameSync(this.filePath, this._archivePath(1));
    } catch (err) {
      this._recordError(err);
      try {
        if (this.maxFiles >= 1 && this._statFile(this.filePath)) {
          // 兜底：覆盖最旧档后清空当前文件，保证后续日志继续写入且大小受控。
          fs.copyFileSync(this.filePath, this._archivePath(1));
          fs.truncateSync(this.filePath, 0);
        } else if (this.maxFiles <= 0) {
          fs.truncateSync(this.filePath, 0);
        }
      } catch (fallbackErr) {
        this._recordError(fallbackErr);
      }
    } finally {
      this._size = this._fileSize();
    }
  }

  /**
   * 追加一行（含轮转检查）。同步写；失败只记录 lastError，不抛异常。
   * @returns {boolean}
   */
  _writeLine(line) {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const lineBytes = Buffer.byteLength(line, 'utf8') + 1; // + '\n'
      let size = this._fileSize();
      if (size > 0 && size + lineBytes > this.maxBytes) {
        this._rotate();
        size = this._fileSize();
      }
      fs.appendFileSync(this.filePath, line + '\n', 'utf8');
      this._size = this._fileSize();
      return true;
    } catch (err) {
      this._recordError(err);
      return false;
    }
  }

  // -------------------------------------------------------------------------
  // 脱敏 / 限长
  // -------------------------------------------------------------------------

  _nowDate() {
    try {
      const raw = this._clock();
      const date = raw instanceof Date ? raw : new Date(raw);
      if (!Number.isNaN(date.getTime())) return date;
    } catch {
      /* ignore */
    }
    return new Date();
  }

  _newState() {
    return {
      includeChatContent: this.includeChatContent,
      maxStringLength: this.maxStringLength,
      maxDepth: this.maxDepth,
      maxArrayLength: this.maxArrayLength,
      maxObjectKeys: this.maxObjectKeys,
      // 结构遍历的工作预算：防止嵌套很宽的超大对象在脱敏阶段消耗过多 CPU。
      budget: Math.max(2048, this.maxDataBytes * 2),
      seen: new WeakSet(),
    };
  }

  /**
   * 递归脱敏 + 限长。永不抛异常，且不修改入参。
   * @param {*} value
   * @param {object} state
   * @param {number} depth
   * @param {boolean} allowChat 是否允许聊天内容（Error 诊断字段内部允许；根数据默认跟随 includeChatContent）
   */
  _sanitizeValue(value, state, depth, allowChat) {
    if (value === null || value === undefined) return null;
    const type = typeof value;

    if (type === 'string') {
      if (state.budget <= 0) return '[Truncated]';
      let s = value;
      // 超长字符串先截断再跑正则，避免在 10MB 文本上做昂贵替换。
      const hardLimit = this.maxStringLength * 2 + 64;
      if (s.length > hardLimit) s = s.slice(0, hardLimit);
      s = boundText(redactText(s), this.maxStringLength);
      state.budget -= s.length;
      return s;
    }
    if (type === 'number') return Number.isFinite(value) ? value : String(value);
    if (type === 'boolean') return value;
    if (type === 'bigint') return boundText(redactText(value.toString()), 64);
    if (type === 'symbol') return boundText(String(value), 100);
    if (type === 'function') return '[Function ' + boundText(value.name || 'anonymous', 40) + ']';
    if (type !== 'object') return boundText(String(value), 200);

    if (value instanceof Error) return this._sanitizeError(value, state, depth, allowChat);
    if (depth > state.maxDepth) return '[MaxDepth]';
    if (state.seen.has(value)) return '[Circular]';
    if (state.budget <= 0) return '[Truncated]';

    if (value instanceof Date) {
      const time = value.getTime();
      return Number.isNaN(time) ? 'Invalid Date' : value.toISOString();
    }
    if (value instanceof RegExp) return boundText(redactText(String(value)), this.maxStringLength);
    if (typeof URL !== 'undefined' && value instanceof URL) {
      return boundText(redactText(String(value)), this.maxStringLength);
    }
    if (typeof Buffer !== 'undefined' && Buffer.isBuffer(value)) return '[Buffer ' + value.length + ' bytes]';
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
      const bytes = typeof value.byteLength === 'number' ? value.byteLength : 0;
      const name = (value.constructor && value.constructor.name) || 'Binary';
      return '[' + name + ' ' + bytes + ' bytes]';
    }
    if (value instanceof Set) {
      const out = [];
      let count = 0;
      for (const item of value) {
        if (count >= state.maxArrayLength || state.budget <= 0) break;
        out.push(this._sanitizeValue(item, state, depth + 1, allowChat));
        count++;
      }
      if (value.size > count) out.push('[+' + (value.size - count) + ' more items]');
      return out;
    }
    if (value instanceof Map) return '[Map size=' + value.size + ']';

    state.seen.add(value);
    state.budget -= 8;
    try {
      if (Array.isArray(value)) {
        const out = [];
        const length = Math.min(value.length, this.maxArrayLength);
        for (let i = 0; i < length; i++) {
          if (state.budget <= 0) {
            out.push('[Truncated]');
            break;
          }
          let item;
          try {
            item = value[i];
          } catch {
            item = '[Unreadable]';
          }
          out.push(this._sanitizeValue(item, state, depth + 1, allowChat));
        }
        if (value.length > length) out.push('[+' + (value.length - length) + ' more items]');
        return out;
      }

      let keys;
      try {
        keys = Object.keys(value);
      } catch {
        return '[Unserializable]';
      }
      const out = {};
      const maxKeys = Math.min(keys.length, this.maxObjectKeys);
      // Error 形状的对象（写入时序列化出来的 { name, message, stack }）内部 message 是诊断信息，
      // 读盘重新脱敏时不能被当作聊天内容省略。
      const errorLike = looksLikeErrorObject(value);
      for (let i = 0; i < maxKeys; i++) {
        if (state.budget <= 0) {
          out._truncated = 'budget exhausted';
          break;
        }
        const key = keys[i];
        if (key === '__proto__') continue;
        let safeKey;
        try {
          safeKey = boundText(redactText(String(key)), MAX_KEY_LENGTH) || 'key';
        } catch {
          safeKey = 'key';
        }
        let val;
        try {
          val = value[key];
        } catch {
          val = '[Unreadable]';
        }
        if (val === undefined) continue;

        // 1) 密钥类字段：整个值替换（布尔 / null 不含有秘密，保留）
        if (isSecretKey(key)) {
          out[safeKey] = val === null || typeof val === 'boolean' ? val : REDACTED;
          state.budget -= 16;
          continue;
        }
        // 2) 聊天内容字段：默认整体省略（Error 诊断上下文除外）
        if (!allowChat && !errorLike && !ERROR_CONTEXT_KEYS.has(normalizeKeyName(key)) && CHAT_CONTENT_KEYS.has(normalizeKeyName(key)) && hasChatContentValue(val)) {
          out[safeKey] = CHAT_OMITTED;
          state.budget -= CHAT_OMITTED.length;
          continue;
        }
        // error / cause / errors 等键下方允许 message 等诊断字段（密钥仍会脱敏）。
        const childAllowChat = allowChat || errorLike || ERROR_CONTEXT_KEYS.has(normalizeKeyName(key));
        out[safeKey] = this._sanitizeValue(val, state, depth + 1, childAllowChat);
      }
      if (keys.length > maxKeys) out._truncated = '+' + (keys.length - maxKeys) + ' keys';
      return out;
    } catch {
      return '[Unserializable]';
    } finally {
      state.seen.delete(value);
    }
  }

  /**
   * Error 专用序列化：保留排障所需的 name / message / stack / code / cause。
   * message 与 stack 走密钥脱敏与限长，但不会被“聊天内容省略”误伤（错误信息属于诊断数据）。
   */
  _sanitizeError(err, state, depth, allowChat) {
    if (depth > state.maxDepth) return '[MaxDepth]';
    if (state.seen.has(err)) return '[Circular]';
    state.seen.add(err);
    try {
      let name = 'Error';
      let message = '';
      let stack = '';
      try {
        name = String(err.name || 'Error');
      } catch {
        /* ignore */
      }
      try {
        message = String(err.message === undefined || err.message === null ? '' : err.message);
      } catch {
        message = '[Unreadable message]';
      }
      try {
        stack = typeof err.stack === 'string' ? err.stack : '';
      } catch {
        stack = '';
      }
      const out = {
        name: boundText(redactText(name), 80),
        message: boundText(redactText(message), this.maxStringLength),
      };
      state.budget -= out.message.length + 16;

      for (const key of ['code', 'errno', 'syscall', 'status', 'statusCode', 'path', 'type']) {
        let val;
        try {
          val = err[key];
        } catch {
          continue;
        }
        if (val === undefined || val === null) continue;
        if (typeof val === 'number' || typeof val === 'boolean') out[key] = val;
        else if (typeof val === 'string') out[key] = boundText(redactText(val), 200);
      }

      if (stack) {
        const boundStack = boundText(redactText(stack), this.maxStringLength);
        out.stack = boundStack;
        state.budget -= boundStack.length;
      }

      let cause;
      try {
        cause = err.cause;
      } catch {
        cause = undefined;
      }
      if (cause !== undefined && cause !== null) {
        out.cause =
          cause instanceof Error
            ? this._sanitizeError(cause, state, depth + 1, true)
            : this._sanitizeValue(cause, state, depth + 1, true);
      }

      let nestedErrors;
      try {
        nestedErrors = Array.isArray(err.errors) ? err.errors : null;
      } catch {
        nestedErrors = null;
      }
      if (nestedErrors) {
        const list = [];
        for (let i = 0; i < nestedErrors.length && i < this.maxArrayLength; i++) {
          const item = nestedErrors[i];
          list.push(
            item instanceof Error
              ? this._sanitizeError(item, state, depth + 1, true)
              : this._sanitizeValue(item, state, depth + 1, true)
          );
        }
        if (nestedErrors.length > this.maxArrayLength) list.push('[+' + (nestedErrors.length - this.maxArrayLength) + ' more items]');
        out.errors = list;
      }
      return out;
    } catch {
      return '[Unserializable Error]';
    } finally {
      state.seen.delete(err);
    }
  }

  /**
   * 把任意 data 归一化为可 JSON 序列化的对象并脱敏：
   * - undefined / null → {}
   * - plain object → 脱敏后的对象
   * - Error → { error: { name, message, stack, ... } }
   * - Array → { items: [...] }
   * - 字符串 → { detail: '...' }（按诊断信息处理；聊天内容请用已知字段名并保持默认省略）
   * - 其它原始值 → { value: ... }
   */
  _prepareData(data) {
    const state = this._newState();
    const allowChat = this.includeChatContent;
    let out;
    try {
      if (data === undefined || data === null) out = {};
      else if (data instanceof Error) out = { error: this._sanitizeError(data, state, 0, true) };
      else if (Array.isArray(data)) out = { items: this._sanitizeValue(data, state, 0, allowChat) };
      else if (isPlainObject(data)) out = this._sanitizeValue(data, state, 0, allowChat);
      else if (typeof data === 'string') out = { detail: this._sanitizeValue(data, state, 0, allowChat) };
      else if (typeof data === 'object') {
        const val = this._sanitizeValue(data, state, 0, allowChat);
        out = isPlainObject(val) ? val : { value: val };
      } else out = { value: this._sanitizeValue(data, state, 0, allowChat) };
    } catch {
      out = { _unserializable: true };
    }
    if (!isPlainObject(out)) out = { value: out };
    return this._boundData(out);
  }

  /** 对 data 的 JSON 总字节数设上限；超限时替换为带预览的截断对象。 */
  _boundData(data) {
    let serialized;
    try {
      serialized = JSON.stringify(data);
    } catch {
      serialized = '{"_unserializable":true}';
      data = { _unserializable: true };
    }
    if (typeof serialized !== 'string') {
      data = {};
      serialized = '{}';
    }
    const bytes = Buffer.byteLength(serialized, 'utf8');
    if (bytes <= this.maxDataBytes) return data;

    const target = Math.max(256, Math.min(this.maxDataBytes, this.maxEntryBytes - 360));
    const wrapper = { _truncated: true, _originalBytes: bytes, preview: '' };
    let allowance = Math.max(32, target - 80);
    for (let i = 0; i < 24; i++) {
      wrapper.preview = truncateToBytes(serialized, Math.max(0, allowance));
      const size = Buffer.byteLength(JSON.stringify(wrapper), 'utf8');
      if (size <= target || allowance <= 0) break;
      allowance = Math.floor(allowance * 0.7);
      if (allowance < 24) allowance = 0;
    }
    return wrapper;
  }

  /**
   * 组装 entry 并保证单行字节数 ≤ maxEntryBytes；极端情况下把 data 压成预览对象。
   * @returns {{entry: object, line: string}}
   */
  _fitEntry(parts) {
    let entry = {
      ts: parts.ts,
      level: parts.level,
      scope: parts.scope,
      event: parts.event,
      data: parts.data,
    };
    let line = safeStringify(entry);
    let bytes = Buffer.byteLength(line, 'utf8');
    if (bytes <= this.maxEntryBytes) return { entry, line };

    let original;
    try {
      original = JSON.stringify(parts.data);
    } catch {
      original = '{}';
    }
    if (typeof original !== 'string') original = '{}';
    const originalBytes = Buffer.byteLength(original, 'utf8');
    let allowance = Math.max(32, this.maxEntryBytes - 480);
    let preview = '';
    for (let i = 0; i < 24; i++) {
      preview = truncateToBytes(original, Math.max(0, allowance));
      entry = {
        ts: parts.ts,
        level: parts.level,
        scope: parts.scope,
        event: parts.event,
        data: { _truncated: true, _originalBytes: originalBytes, preview },
      };
      line = safeStringify(entry);
      bytes = Buffer.byteLength(line, 'utf8');
      if (bytes <= this.maxEntryBytes || allowance <= 0) break;
      allowance = Math.floor(allowance * 0.7);
      if (allowance < 24) allowance = 0;
    }
    if (bytes > this.maxEntryBytes) {
      // 最后兜底：进一步压缩 scope / event / 预览（正常情况下 maxBytes ≥ 512 时不会走到这里）。
      entry = {
        ts: parts.ts,
        level: parts.level,
        scope: boundText(parts.scope, 24) || 'app',
        event: boundText(parts.event, 48) || 'log',
        data: { _truncated: true, _originalBytes: originalBytes, preview: '' },
      };
      line = safeStringify(entry);
    }
    return { entry, line };
  }

  // -------------------------------------------------------------------------
  // 写入 API
  // -------------------------------------------------------------------------

  /**
   * 核心写入：level 过滤 → 脱敏/限长 → 轮转检查 → 同步追加。
   * @returns {object|null} 实际写入的 entry；被级别过滤或写盘失败时返回 null
   */
  _write(level, scope, event, data, meta) {
    const lvl = normalizeLevel(level, 'info');
    const force = !!(meta && meta.force);
    if (!force && LOG_LEVELS[lvl] < LOG_LEVELS[this.level]) return null;

    const ts = this._nowDate().toISOString();
    const cleanScope = cleanLabel(scope, MAX_SCOPE_LENGTH, 'app');
    const cleanEvent = cleanLabel(event, MAX_EVENT_LENGTH, 'log');
    const prepared = this._prepareData(data);
    const { entry, line } = this._fitEntry({
      ts,
      level: lvl,
      scope: cleanScope,
      event: cleanEvent,
      data: prepared,
    });
    if (this.mirrorConsole) {
      try {
        const target = lvl === 'error' ? console.error : lvl === 'warn' ? console.warn : console.log;
        target('[' + ts + '] ' + lvl.toUpperCase() + ' ' + cleanScope + ' ' + cleanEvent + ' ' + safeStringify(entry.data));
      } catch {
        /* ignore */
      }
    }
    return this._writeLine(line) ? entry : null;
  }

  /** 通用写入：logger.log(level, scope, event, data) */
  log(level, scope, event, data) {
    return this._write(level, scope, event, data);
  }

  debug(scope, event, data) {
    return this._write('debug', scope, event, data);
  }

  info(scope, event, data) {
    return this._write('info', scope, event, data);
  }

  warn(scope, event, data) {
    return this._write('warn', scope, event, data);
  }

  error(scope, event, data) {
    return this._write('error', scope, event, data);
  }

  // -------------------------------------------------------------------------
  // 系统信息 / 初始系统摘要
  // -------------------------------------------------------------------------

  /**
   * 当前系统与运行环境摘要（结构化）。extra 会覆盖同名字段；
   * 结果已脱敏与限长，可直接进日志或导出表头。
   */
  getSystemInfo(extra) {
    try {
      const electronApp = tryElectronApp();
      const pkg = readPackageMeta();
      const cpus = safeCall(() => os.cpus(), []) || [];
      const firstCpu = cpus.length ? safeCall(() => cpus[0].model, '') : '';
      const resolved = safeCall(() => Intl.DateTimeFormat().resolvedOptions(), {}) || {};
      const now = this._nowDate();

      const info = {
        appName:
          this._appNameOverride ||
          (electronApp ? safeCall(() => electronApp.getName(), '') : '') ||
          pkg.productName ||
          'DaFeiYuGO',
        appVersion:
          this._appVersionOverride ||
          (electronApp ? safeCall(() => electronApp.getVersion(), '') : '') ||
          pkg.version ||
          'unknown',
        electronVersion: process.versions.electron || 'n/a',
        nodeVersion: process.version,
        chromeVersion: process.versions.chrome || 'n/a',
        platform: process.platform,
        arch: process.arch,
        osType: safeCall(() => os.type(), ''),
        osRelease: safeCall(() => os.release(), ''),
        locale: resolved.locale || '',
        timezone: resolved.timeZone || '',
        cpuModel: String(firstCpu || '').trim(),
        cpuCount: cpus.length,
        totalMemoryMB: Math.round(safeCall(() => os.totalmem(), 0) / 1048576),
        freeMemoryMB: Math.round(safeCall(() => os.freemem(), 0) / 1048576),
        pid: process.pid,
        logDir: this.dir,
        logFile: this.filePath,
        loggerVersion: LOGGER_VERSION,
        generatedAt: now.toISOString(),
      };

      const packaged =
        this._isPackagedOverride !== null
          ? this._isPackagedOverride
          : electronApp && typeof electronApp.isPackaged === 'boolean'
            ? electronApp.isPackaged
            : undefined;
      if (typeof packaged === 'boolean') info.isPackaged = packaged;

      const extraInfo = isPlainObject(extra) ? extra : {};
      const merged = Object.assign({}, info, this.systemInfo, extraInfo);
      const state = this._newState();
      state.budget = Math.max(state.budget, this.maxDataBytes * 4);
      const sanitized = this._sanitizeValue(merged, state, 0, false);
      if (isPlainObject(sanitized)) return sanitized;
      return { appName: info.appName, appVersion: info.appVersion, nodeVersion: info.nodeVersion };
    } catch {
      return {
        appName: this._appNameOverride || 'DaFeiYuGO',
        appVersion: this._appVersionOverride || 'unknown',
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
      };
    }
  }

  /**
   * 写一条系统摘要（scope='system', event='system.summary', level='info'）。
   * extra 会并入本实例保存的系统信息，因此之后 getSystemInfo()/export 表头都会包含它。
   * 系统摘要不受 level 阈值过滤（即 level='warn' 也会写）。
   * @param {object} [extra] 例如 { appVersion, isPackaged, featureFlags: {...} }
   * @returns {object|null} 写入的 entry；失败时 null
   */
  writeSystemSummary(extra) {
    if (isPlainObject(extra)) this.systemInfo = { ...this.systemInfo, ...extra };
    const info = this.getSystemInfo();
    return this._write('info', 'system', 'system.summary', info, { force: true });
  }

  // -------------------------------------------------------------------------
  // 读盘：tail / export
  // -------------------------------------------------------------------------

  _readEntriesFromFile(filePath) {
    let raw;
    try {
      raw = fs.readFileSync(filePath, 'utf8');
    } catch (err) {
      if (!err || err.code !== 'ENOENT') this._recordError(err);
      return [];
    }
    const entries = [];
    const lines = raw.replace(/^\uFEFF/, '').split(/\r?\n/);
    for (const line of lines) {
      const text = line.trim();
      if (!text) continue;
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        continue; // 损坏 / 半行跳过；export 会以 [unparsed] 保留
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
      const entry = this._sanitizeStoredEntry(parsed);
      if (entry) entries.push(entry);
    }
    return entries;
  }

  /** 把磁盘上读到的对象重新校验/脱敏/限长（纵深防御，不信任文件内容）。 */
  _sanitizeStoredEntry(obj) {
    try {
      const ts = cleanLabel(obj.ts, 40, '');
      const level = normalizeLevel(obj.level, 'info');
      const scope = cleanLabel(obj.scope, MAX_SCOPE_LENGTH, 'app');
      const event = cleanLabel(obj.event, MAX_EVENT_LENGTH, 'log');
      const data = this._prepareData(obj.data);
      return this._fitEntry({ ts, level, scope, event, data }).entry;
    } catch {
      return null;
    }
  }

  /**
   * 最近 n 条日志（按时间从旧到新排列，最后一个是当前 main.log 的最后一行）。
   * 只返回能解析的 JSON 行；损坏行会被跳过。读取时会再次脱敏/限长。
   * @param {number} [n=100] 1..5000；≤0 返回 []
   * @returns {object[]}
   */
  tail(n = DEFAULT_TAIL) {
    try {
      let want = Number(n);
      if (!Number.isFinite(want)) want = DEFAULT_TAIL;
      want = Math.floor(want);
      if (want <= 0) return [];
      if (want > MAX_TAIL) want = MAX_TAIL;

      const newestFirst = [this.filePath];
      for (let i = 1; i <= this.maxFiles; i++) newestFirst.push(this._archivePath(i));

      const collected = []; // 新 → 旧
      for (const filePath of newestFirst) {
        const entries = this._readEntriesFromFile(filePath);
        for (let i = entries.length - 1; i >= 0 && collected.length < want; i--) {
          collected.push(entries[i]);
        }
        if (collected.length >= want) break;
      }
      collected.reverse(); // 旧 → 新
      return collected;
    } catch (err) {
      this._recordError(err);
      return [];
    }
  }

  /** 读取所有留存文件（旧 → 新）：main.log.N … main.log.1 → main.log。 */
  _listRetainedFiles() {
    const list = [];
    for (let i = this.maxFiles; i >= 1; i--) {
      const p = this._archivePath(i);
      const st = this._statFile(p);
      if (st) list.push({ name: path.basename(p), path: p, size: st.size });
    }
    const mainStat = this._statFile(this.filePath);
    if (mainStat) list.push({ name: path.basename(this.filePath), path: this.filePath, size: mainStat.size });
    return list;
  }

  /**
   * 读取所有留存日志并重新脱敏，得到导出用的有序行（旧 → 新）。
   * 损坏/无法解析的行以 `[unparsed] ...` 形式保留（同样做脱敏、聊天字段兜底与限长）。
   */
  _collectForExport() {
    const items = [];
    const files = [];
    const readErrors = [];
    let validEntries = 0;
    let unparsedLines = 0;

    for (const file of this._listRetainedFiles()) {
      let raw;
      try {
        raw = fs.readFileSync(file.path, 'utf8');
      } catch (err) {
        const code = err && err.code;
        if (code !== 'ENOENT') readErrors.push(file.name);
        continue;
      }
      files.push({ name: file.name, size: file.size });
      const lines = raw.replace(/^\uFEFF/, '').split(/\r?\n/);
      for (const line of lines) {
        if (!line.trim()) continue;
        let parsed;
        try {
          parsed = JSON.parse(line);
        } catch {
          parsed = undefined;
        }
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const entry = this._sanitizeStoredEntry(parsed);
          if (entry) {
            validEntries++;
            items.push({ rendered: safeStringify(entry), entry, raw: false });
            continue;
          }
        }
        unparsedLines++;
        const safeRaw = boundText(redactChatText(redactText(line)), 1000);
        items.push({ rendered: '[unparsed] ' + safeRaw, entry: null, raw: true });
      }
    }
    return { items, files, readErrors, validEntries, unparsedLines };
  }

  _buildExportHeader(opts) {
    const info = this.getSystemInfo();
    const lines = [];
    lines.push('============================================================');
    lines.push(' DaFeiYuGO 运行日志导出');
    lines.push('============================================================');
    lines.push('导出时间: ' + opts.generatedAt);
    lines.push('应用: ' + String(info.appName || 'DaFeiYuGO') + ' ' + String(info.appVersion || ''));
    lines.push(
      '运行环境: Electron ' +
        String(info.electronVersion || 'n/a') +
        ' / Node ' +
        String(info.nodeVersion || 'n/a') +
        ' / Chromium ' +
        String(info.chromeVersion || 'n/a')
    );
    lines.push(
      '操作系统: ' +
        String(info.osType || '') +
        ' ' +
        String(info.osRelease || '') +
        ' (' +
        String(info.platform || '') +
        ' ' +
        String(info.arch || '') +
        ')'
    );
    lines.push('语言与时区: ' + String(info.locale || '') + ' / ' + String(info.timezone || ''));
    lines.push(
      '日志设置: 最低级别 ' +
        this.level +
        '；单文件上限 ' +
        formatBytes(this.maxBytes) +
        '；轮转保留 ' +
        this.maxFiles +
        ' 个旧档'
    );
    lines.push('日志目录: ' + this.dir);

    let fileList;
    if (!opts.files.length) fileList = '（无）';
    else if (opts.files.length <= 8) {
      fileList = opts.files.map((f) => f.name + ' (' + formatBytes(f.size) + ')').join(', ');
    } else {
      fileList =
        opts.files
          .slice(0, 6)
          .map((f) => f.name + ' (' + formatBytes(f.size) + ')')
          .join(', ') +
        ' … 等共 ' +
        opts.files.length +
        ' 个文件';
    }
    lines.push(
      '留存日志: ' +
        opts.files.length +
        ' 个文件，共 ' +
        opts.totalEntries +
        ' 条；本次导出 ' +
        opts.includedEntries +
        ' 条' +
        (opts.omittedEntries > 0 ? '，省略较早 ' + opts.omittedEntries + ' 条' : '')
    );
    lines.push('日志文件: ' + fileList);
    if (opts.readErrors && opts.readErrors.length) lines.push('读取失败: ' + opts.readErrors.join(', ') + '（可能被占用或无权限）');
    if (opts.omittedEntries > 0) {
      lines.push(
        '说明: 为控制导出大小（上限 ' +
          formatBytes(opts.maxBytes) +
          '），已省略较早的 ' +
          opts.omittedEntries +
          ' 条日志；以下内容仍按时间从旧到新排列。'
      );
    }
    lines.push('------------------------------------------------------------');
    lines.push('[系统信息]');
    for (const key of Object.keys(info)) {
      let val;
      try {
        val = info[key];
      } catch {
        val = '';
      }
      let text;
      if (typeof val === 'string') text = val;
      else if (typeof val === 'number' || typeof val === 'boolean' || val === null || val === undefined) text = String(val);
      else text = safeStringify(val);
      text = text.replace(/\r?\n/g, ' ');
      if (Array.from(text).length > 300) text = boundText(text, 300);
      lines.push(key + ': ' + text);
    }
    lines.push('------------------------------------------------------------');
    lines.push('[日志内容 JSONL，旧 → 新]');
    lines.push('');
    return lines.join('\n') + '\n';
  }

  /**
   * 构建“所有留存日志 + 表头 + 系统信息”的合并导出文本（有字节上限；超限时保留最新日志）。
   * 永不抛异常：内部错误时返回带“导出失败”说明的短文本。
   * @param {{maxBytes?: number}} [options] maxBytes 覆盖本次导出上限（默认 exportMaxBytes）
   * @returns {string}
   */
  exportText(options) {
    return this.exportLogs(options).text;
  }

  /**
   * 同 exportText，但返回结构化结果，便于主进程 IPC 写保存对话框：
   * { ok, text, filename, bytes, maxBytes, truncated, totalEntries, includedEntries,
   *   omittedEntries, validEntries, unparsedLines, fileCount, files, generatedAt }
   * filename 形如 `DaFeiYuGO-logs-20261218-190502.txt`（默认建议名，仅供保存对话框使用）。
   * @param {{maxBytes?: number}} [options]
   */
  exportLogs(options = {}) {
    const generated = this._nowDate();
    const generatedAt = generated.toISOString();
    const filename = 'DaFeiYuGO-logs-' + formatLocalStamp(generated) + '.txt';
    const budget = clampInt(
      options && typeof options === 'object' ? options.maxBytes : undefined,
      this.exportMaxBytes,
      512,
      MAX_EXPORT_BYTES_HARD
    );

    try {
      const collected = this._collectForExport();
      const items = collected.items;
      const totalEntries = items.length;

      // 第一轮：先用“全部省略”的表头估算可用空间，从最新一条向前装入。
      let header = this._buildExportHeader({
        generatedAt,
        files: collected.files,
        readErrors: collected.readErrors,
        totalEntries,
        includedEntries: 0,
        omittedEntries: totalEntries,
        maxBytes: budget,
      });
      let start = totalEntries;
      let available = budget - Buffer.byteLength(header, 'utf8') - 24;
      for (let i = totalEntries - 1; i >= 0 && available > 0; i--) {
        const lineBytes = Buffer.byteLength(items[i].rendered, 'utf8') + 1;
        if (lineBytes > available) break;
        available -= lineBytes;
        start = i;
      }

      // 第二轮：用真实计数重建表头；若仍超上限，从最旧的已选条目开始丢，直到符合上限。
      let text = '';
      let includedEntries = 0;
      let omittedEntries = totalEntries;
      let headerTruncated = false;
      for (let guard = 0; guard < 2000; guard++) {
        includedEntries = totalEntries - start;
        omittedEntries = start;
        header = this._buildExportHeader({
          generatedAt,
          files: collected.files,
          readErrors: collected.readErrors,
          totalEntries,
          includedEntries,
          omittedEntries,
          maxBytes: budget,
        });
        let body = '';
        for (let i = start; i < totalEntries; i++) body += items[i].rendered + '\n';
        text = header + body;
        if (Buffer.byteLength(text, 'utf8') <= budget) break;
        if (start < totalEntries) {
          start++;
          continue;
        }
        // 表头本身就超过预算（预算被设得极小时）：截断为合法上限内。
        text = truncateToBytes(text, budget);
        includedEntries = 0;
        omittedEntries = totalEntries;
        headerTruncated = true;
        break;
      }

      return {
        ok: true,
        text,
        filename,
        bytes: Buffer.byteLength(text, 'utf8'),
        maxBytes: budget,
        truncated: omittedEntries > 0 || headerTruncated,
        totalEntries,
        includedEntries,
        omittedEntries,
        headerTruncated,
        validEntries: collected.validEntries,
        unparsedLines: collected.unparsedLines,
        fileCount: collected.files.length,
        files: collected.files.map((f) => ({ name: f.name, size: f.size })),
        generatedAt,
      };
    } catch (err) {
      let message = '未知错误';
      try {
        message = boundText(redactText(String((err && err.message) || err || '未知错误')), 300);
      } catch {
        /* ignore */
      }
      const text =
        'DaFeiYuGO 运行日志导出\n' + '导出时间: ' + generatedAt + '\n' + '导出失败: ' + message + '\n';
      return {
        ok: false,
        error: message,
        text,
        filename,
        bytes: Buffer.byteLength(text, 'utf8'),
        maxBytes: budget,
        truncated: false,
        totalEntries: 0,
        includedEntries: 0,
        omittedEntries: 0,
        validEntries: 0,
        unparsedLines: 0,
        fileCount: 0,
        files: [],
        generatedAt,
      };
    }
  }

  // -------------------------------------------------------------------------
  // 状态 / 清空 / 关闭
  // -------------------------------------------------------------------------

  /**
   * 当前日志状态（给 UI 展示路径 / 大小 / 错误用；不含任何日志内容）。
   * files 顺序：main.log, main.log.1, ...
   */
  getStatus() {
    const files = [];
    let totalBytes = 0;
    const names = [this.fileName];
    for (let i = 1; i <= this.maxFiles; i++) names.push(this.fileName + '.' + i);
    for (const name of names) {
      const st = this._statFile(path.join(this.dir, name));
      if (st) {
        files.push({ name, size: st.size, mtimeMs: Math.round(st.mtimeMs || 0) });
        totalBytes += st.size;
      }
    }
    return {
      dir: this.dir,
      file: this.filePath,
      fileName: this.fileName,
      level: this.level,
      maxBytes: this.maxBytes,
      maxFiles: this.maxFiles,
      maxEntryBytes: this.maxEntryBytes,
      maxDataBytes: this.maxDataBytes,
      includeChatContent: this.includeChatContent,
      exportMaxBytes: this.exportMaxBytes,
      files,
      totalBytes,
      exists: files.some((f) => f.name === this.fileName),
      lastError: this.lastError,
    };
  }

  /**
   * 清空所有留存日志（main.log + 旧档），随后写入一条新的系统摘要。
   * @returns {{ok: boolean, removed: string[], errors: string[]}}
   */
  clear() {
    const removed = [];
    const errors = [];
    const names = [this.fileName];
    for (let i = 1; i <= this.maxFiles; i++) names.push(this.fileName + '.' + i);
    try {
      fs.mkdirSync(this.dir, { recursive: true });
    } catch (err) {
      this._recordError(err);
    }
    for (const name of names) {
      const p = path.join(this.dir, name);
      try {
        if (fs.existsSync(p)) {
          fs.unlinkSync(p);
          removed.push(name);
        }
      } catch (err) {
        errors.push(name);
        this._recordError(err);
      }
    }
    this._size = 0;
    try {
      this._write('info', 'system', 'system.summary', this.getSystemInfo({ cleared: true }), { force: true });
    } catch (err) {
      this._recordError(err);
    }
    return { ok: errors.length === 0, removed, errors };
  }

  /**
   * 空操作：每条日志都是同步追加落盘的，没有需要 flush / 关闭的句柄。
   * 调用 close() 之后仍可继续写日志（方便热重载/退出流程里无脑调用）。
   */
  close() {
    /* no-op */
  }
}

module.exports = {
  AppLogger,
  LOG_LEVELS,
  DEFAULT_LOGGER_OPTIONS,
  DEFAULT_TAIL,
  REDACTED,
  CHAT_OMITTED,
  redactText,
  isSecretKey,
  normalizeKeyName,
};

'use strict';

/**
 * DaFeiYuGO v0.7 —— GitHub Releases 自动更新后端（纯 Node，零第三方依赖）
 * ============================================================================
 * 兼容 Node 20 / Electron 32 主进程。只做「检查 + 下载 + 校验」，不落日志、不弹窗、
 * 不执行安装包（调用方拿到校验通过的绝对路径后自行 shell.openPath / 启动安装器）。
 *
 * 发布约定（huangkaile22-prog/DaFeiYuGO）：
 *   - GitHub Release 标签形如 v0.7.0，`/releases/latest` 返回最新正式版；
 *   - Release 资产里必须有 `update.json` 清单和清单指向的 Windows 安装包（.exe）；
 *   - 清单结构（JSON）：
 *       {
 *         "version": "0.7.0",                      // 必须与 Release 标签版本一致
 *         "asset":   "DaFeiYuGO-0.7.0-setup.exe",  // 单层安全文件名，必须以 .exe 结尾
 *         "sha256":  "<64 位十六进制>",             // 安装包 SHA-256（大小写不敏感）
 *         "size":    12345678,                     // 安装包字节数（正整数，≤ MAX_INSTALLER_BYTES）
 *         "notes":   "可选更新说明"                 // 可选字符串，≤ MAX_NOTES_LENGTH 字符
 *       }
 *
 * 典型用法（main.js）：
 *   const { Updater, UpdaterError } = require('./updater');
 *   const updater = new Updater({
 *     currentVersion: app.getVersion(),                             // 必填，如 '0.6.1'
 *     downloadDir: path.join(app.getPath('userData'), 'updates'),   // 建议显式传入
 *   });
 *   const info = await updater.checkForUpdate();                    // 只读检查，不写盘
 *   if (info.updateAvailable) {
 *     const file = await updater.downloadUpdate(info, {
 *       onProgress: (ev) => mainWindow.webContents.send('update:progress', ev),
 *     });
 *     // file = { path, filePath, fileName, version, size, sha256, reused }
 *     await shell.openPath(file.path);                              // 由调用方决定何时执行
 *   }
 *
 * 安全模型（纵深防御）：
 *   1. 只允许 HTTPS。API 地址固定为 RELEASES_LATEST_URL，且请求不跟随任何重定向。
 *   2. 清单 / 安装包的 browser_download_url 必须在 ALLOWED_DOWNLOAD_HOSTS 内；
 *      github.com 主机还必须严格匹配 `/<owner>/<repo>/releases/download/<tag>/<asset>`；
 *      不接受 userinfo、非默认端口、#fragment、长度超限，github.com 不接受查询串。
 *   3. 下载时 fetch 使用 redirect:'manual' 逐跳跟随并校验每个 Location；任何一跳落到
 *      白名单外（或 HTTP 降级、其它仓库、其它资产名）立即以 REDIRECT_NOT_ALLOWED 拒绝；
 *      同时复核 response.url / response.redirected，防止 fetch 实现自动跟随重定向。
 *   4. 清单元数据严格校验：版本必须是语义化版本、资产名不得含路径分隔符 / `..` / 盘符 /
 *      冒号 ADS / Windows 保留设备名等（仅 ASCII 单层 `.exe` 文件名）、sha256 64 位 hex、
 *      size 为正整数且有上限；清单响应体最多 MAX_MANIFEST_BYTES 字节。
 *   5. 版本比较遵循 SemVer 2.0.0：相等或本地更新时不会提示更新；downloadUpdate 再次
 *      校验「清单版本必须高于当前版本」，否则以 DOWNGRADE 拒绝（不降级）。
 *   6. 下载写入 `<downloadDir>/<asset>.part`，实时统计字节并回调进度；总大小超出 /
 *      不足、Content-Length 与清单不符、SHA-256 回读校验不符都会删除 .part 并以
 *      SIZE_MISMATCH / HASH_MISMATCH 拒绝，只有校验通过后才原子 rename 为最终文件。
 *   7. 已存在的 `<downloadDir>/<asset>` 只有「普通文件 + 大小一致 + SHA-256 一致」才会
 *      被复用（不发起网络请求）；否则删除并重新下载。绝不把一个校验失败的文件留在最终路径。
 *   8. 全程不 console.log、不写文件日志、不发送 Authorization / Cookie。错误信息只包含
 *      固定中文文案 / HTTP 状态码 / 校验数值，不拼接 URL、签名查询串、响应体或底层异常
 *      文本；不保留带 URL 的 cause，避免签名或密钥被日志/渲染层间接带出。
 *
 * 可注入性（测试友好）：
 *   - options.fetchImpl（或 options.fetch）可注入假 fetch，默认 globalThis.fetch；
 *   - 响应只通过标准 Response 接口消费（status / ok / headers / body.getReader /
 *     body 的 async iterator / arrayBuffer / text / url / redirected），因此测试既可直接
 *     使用 Node 20 的全局 Response，也可用任意 Response-like 对象；
 *   - 全程使用注入的 fetch，不会绕过它去发真实网络请求。
 *
 * 错误：所有预期失败都抛出 UpdaterError（extends Error），带 `code`（见 ERROR_CODES）、
 * 可读中文 `message`，部分错误带 `status` / `expectedSize` / `actualSize` /
 * `expectedSha256` / `actualSha256` / `systemCode` 等安全附加字段。取消 → 'ABORTED'。
 *
 * 进度回调：onProgress(ev)，ev = { phase, loaded, total, percent, reused }
 *   - phase === 'download'：开始下载（loaded=0）及每写入一块数据后回调；percent 为 0..100 整数；
 *   - phase === 'verify'：  开始校验（下载完成后回读 SHA-256，或校验已存在文件）；
 *   - phase === 'done'：    校验通过且最终文件已就位；reused=true 表示复用了已有文件。
 *   回调抛出的异常会被吞掉，不影响下载；非函数忽略。
 */

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

// ---------------------------------------------------------------------------
// 常量
// ---------------------------------------------------------------------------

const GITHUB_OWNER = 'huangkaile22-prog';
const GITHUB_NAME = 'DaFeiYuGO';
const GITHUB_REPO = GITHUB_OWNER + '/' + GITHUB_NAME;
const RELEASES_LATEST_URL = 'https://api.github.com/repos/' + GITHUB_REPO + '/releases/latest';
const MANIFEST_ASSET_NAME = 'update.json';

/**
 * 允许下载清单 / 安装包的主机（仅 HTTPS）：
 * - github.com：Release 资产原始地址（必须严格匹配本仓库的 /releases/download/<tag>/<asset>）；
 * - objects.githubusercontent.com / release-assets.githubusercontent.com /
 *   github-releases.githubusercontent.com：GitHub 资产 302 之后的签名 CDN 地址（路径不透明）。
 */
const ALLOWED_DOWNLOAD_HOSTS = Object.freeze([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com'
]);
const ALLOWED_DOWNLOAD_HOST_SET = new Set(ALLOWED_DOWNLOAD_HOSTS);

const MAX_MANIFEST_BYTES = 64 * 1024; // update.json 响应体上限
const MAX_RELEASE_BYTES = 1024 * 1024; // /releases/latest JSON 上限
const MAX_INSTALLER_BYTES = 1024 * 1024 * 1024; // 1 GiB，安装包大小上限
const MAX_NOTES_LENGTH = 20000; // 更新说明最多保留/接受的字符数
const MAX_VERSION_LENGTH = 64;
const MAX_ASSET_NAME_LENGTH = 180;
const MAX_URL_LENGTH = 4096;
const MAX_RELEASE_ASSETS = 200;
const MAX_REDIRECTS = 5;
const MAX_REDIRECTS_HARD_LIMIT = 10;
const DEFAULT_TIMEOUT_MS = 15000; // API / 清单 / 下载响应头等待时间
const DEFAULT_STALL_TIMEOUT_MS = 60000; // 下载流「无新数据」的最长等待时间；0 关闭
const MAX_TIMEOUT_MS = 10 * 60 * 1000;
const DEFAULT_DOWNLOAD_DIR = path.join(os.tmpdir(), 'dafeiyu-go-updates');
const USER_AGENT = 'DaFeiYuGO-Updater';
const GITHUB_API_VERSION = '2022-11-28';

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const SHA256_RE = /^[0-9a-fA-F]{64}$/;

// SemVer 2.0.0 官方正则（https://semver.org/#is-there-a-suggested-regular-expression-regex-to-check-a-semver-string）
const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

// 安装包文件名：只允许 ASCII 字母数字开头，后续仅字母数字和 . _ + -；单层文件名。
const ASSET_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,179}$/;
const WINDOWS_RESERVED_STEM_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** 所有 UpdaterError.code 的取值（便于调用方 switch / 测试断言，避免魔法字符串）。 */
const ERROR_CODES = Object.freeze({
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  INVALID_VERSION: 'INVALID_VERSION',
  NO_FETCH: 'NO_FETCH',
  ABORTED: 'ABORTED',
  TIMEOUT: 'TIMEOUT',
  NETWORK: 'NETWORK',
  HTTP_ERROR: 'HTTP_ERROR',
  RATE_LIMITED: 'RATE_LIMITED',
  NO_RELEASE: 'NO_RELEASE',
  REDIRECT_NOT_ALLOWED: 'REDIRECT_NOT_ALLOWED',
  TOO_MANY_REDIRECTS: 'TOO_MANY_REDIRECTS',
  BAD_REDIRECT: 'BAD_REDIRECT',
  BAD_RESPONSE: 'BAD_RESPONSE',
  RESPONSE_TOO_LARGE: 'RESPONSE_TOO_LARGE',
  BAD_RELEASE: 'BAD_RELEASE',
  MANIFEST_MISSING: 'MANIFEST_MISSING',
  BAD_MANIFEST: 'BAD_MANIFEST',
  VERSION_MISMATCH: 'VERSION_MISMATCH',
  ASSET_NOT_FOUND: 'ASSET_NOT_FOUND',
  ASSET_MISMATCH: 'ASSET_MISMATCH',
  UNSAFE_URL: 'UNSAFE_URL',
  UNSAFE_ASSET_NAME: 'UNSAFE_ASSET_NAME',
  NO_UPDATE: 'NO_UPDATE',
  DOWNGRADE: 'DOWNGRADE',
  BAD_DOWNLOAD_RESULT: 'BAD_DOWNLOAD_RESULT',
  DOWNLOAD_IN_PROGRESS: 'DOWNLOAD_IN_PROGRESS',
  SIZE_MISMATCH: 'SIZE_MISMATCH',
  HASH_MISMATCH: 'HASH_MISMATCH',
  STORAGE_ERROR: 'STORAGE_ERROR'
});

// ---------------------------------------------------------------------------
// 错误类型与基础工具
// ---------------------------------------------------------------------------

class UpdaterError extends Error {
  /**
   * @param {string} message 面向用户的可读中文错误（不得包含 URL / 密钥 / 原始响应体）
   * @param {string} code 见 ERROR_CODES
   * @param {object} [extra] 安全的附加字段（status / expectedSize / actualSize 等）
   */
  constructor(message, code, extra) {
    super(String(message || '更新失败'));
    this.name = 'UpdaterError';
    this.code = code || 'UPDATER_ERROR';
    if (extra && typeof extra === 'object') {
      for (const key of Object.keys(extra)) {
        if (extra[key] !== undefined) this[key] = extra[key];
      }
    }
    if (Error.captureStackTrace) Error.captureStackTrace(this, UpdaterError);
  }
}
UpdaterError.CODES = ERROR_CODES;

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isAbortedSignal(signal) {
  return !!(signal && typeof signal === 'object' && signal.aborted === true);
}

function abortedError() {
  return new UpdaterError('已取消更新操作', 'ABORTED');
}

function timeoutError(kind) {
  if (kind === 'stall') {
    return new UpdaterError('下载更新超时：长时间没有收到数据，请检查网络后重试', 'TIMEOUT');
  }
  return new UpdaterError('连接 GitHub 更新服务超时，请检查网络后重试', 'TIMEOUT');
}

function networkError() {
  return new UpdaterError('无法连接 GitHub 更新服务，请检查网络后重试', 'NETWORK');
}

/** 把文件系统异常转换成安全、可读的 STORAGE_ERROR（不携带路径与原始 message）。 */
function storageError(err) {
  const systemCode = err && typeof err.code === 'string' ? err.code : '';
  let message = '保存更新安装包失败，请检查磁盘空间与目录权限';
  if (systemCode === 'ENOSPC') message = '磁盘空间不足，无法保存更新安装包';
  else if (systemCode === 'EACCES' || systemCode === 'EPERM' || systemCode === 'EROFS') {
    message = '没有权限写入更新下载目录，请检查目录权限后重试';
  } else if (systemCode === 'ENOENT') message = '更新下载目录不存在或已被移除，请重试';
  else if (systemCode === 'EEXIST') message = '更新下载目录中存在同名冲突，无法保存安装包';
  return new UpdaterError(message, 'STORAGE_ERROR', systemCode ? { systemCode } : undefined);
}

// ---------------------------------------------------------------------------
// SemVer 2.0.0
// ---------------------------------------------------------------------------

/**
 * 严格解析裸语义化版本号（不接受前导 v、空白、两段式版本）。
 * @param {any} value
 * @returns {{raw:string, major:number, minor:number, patch:number, prerelease:string[], build:string[]}|null}
 */
function parseVersion(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_VERSION_LENGTH) return null;
  const m = SEMVER_RE.exec(value);
  if (!m) return null;
  const major = Number(m[1]);
  const minor = Number(m[2]);
  const patch = Number(m[3]);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) return null;
  const prerelease = m[4] ? m[4].split('.') : [];
  const build = m[5] ? m[5].split('.') : [];
  for (const id of prerelease) {
    if (/^\d+$/.test(id) && !Number.isSafeInteger(Number(id))) return null;
  }
  return { raw: value, major, minor, patch, prerelease, build };
}

/**
 * 接受带可选 v/V 前缀的版本文本（用于 Release 标签、currentVersion、manifest.version），
 * 返回归一化后的裸版本号（不带 v），无效返回 null。
 */
function normalizeVersionText(value) {
  if (typeof value !== 'string' || value.length < 2) return null;
  const candidate = value[0] === 'v' || value[0] === 'V' ? value.slice(1) : value;
  const parsed = parseVersion(candidate);
  return parsed ? parsed.raw : null;
}

/** 解析 Release 标签（v0.7.0 / 0.7.0），返回 parseVersion 对象；无效返回 null。 */
function parseTagVersion(tagName) {
  if (typeof tagName !== 'string' || tagName.length < 2) return null;
  const candidate = tagName[0] === 'v' || tagName[0] === 'V' ? tagName.slice(1) : tagName;
  return parseVersion(candidate);
}

function comparePrereleaseIdentifiers(a, b) {
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0) return 1; // 正式版 > 预发布
  if (b.length === 0) return -1;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (i >= a.length) return -1;
    if (i >= b.length) return 1;
    const x = a[i];
    const y = b[i];
    const xNumeric = /^\d+$/.test(x);
    const yNumeric = /^\d+$/.test(y);
    if (xNumeric && yNumeric) {
      const nx = Number(x);
      const ny = Number(y);
      if (nx !== ny) return nx < ny ? -1 : 1;
    } else if (xNumeric !== yNumeric) {
      return xNumeric ? -1 : 1; // 数字标识符 < 字母数字标识符
    } else if (x !== y) {
      return x < y ? -1 : 1; // ASCII 字典序
    }
  }
  return 0;
}

function compareParsedVersions(a, b) {
  if (a.major !== b.major) return a.major < b.major ? -1 : 1;
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1;
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1;
  return comparePrereleaseIdentifiers(a.prerelease, b.prerelease);
}

/**
 * 按 SemVer 2.0.0 优先级比较两个版本号（忽略 build metadata）。
 * @param {string} a
 * @param {string} b
 * @returns {-1|0|1} a<b → -1；a==b → 0；a>b → 1
 * @throws {UpdaterError} code=INVALID_VERSION
 */
function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) {
    throw new UpdaterError('版本号格式无效（需要 X.Y.Z 形式的语义化版本号）', 'INVALID_VERSION');
  }
  return compareParsedVersions(pa, pb);
}

// ---------------------------------------------------------------------------
// URL / 资产名校验
// ---------------------------------------------------------------------------

function parseUrlSafe(value) {
  if (value instanceof URL) {
    return value.href.length <= MAX_URL_LENGTH ? value : null;
  }
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_URL_LENGTH) return null;
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/**
 * 是否为唯一允许的 GitHub API 检查地址（https、api.github.com、精确仓库路径、无 query/hash/
 * userinfo/自定义端口）。
 * @param {string|URL} value
 * @returns {boolean}
 */
function isAllowedApiUrl(value) {
  const url = parseUrlSafe(value);
  if (!url) return false;
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  if (url.search || url.hash) return false;
  if (url.hostname.toLowerCase() !== 'api.github.com') return false;
  return url.pathname.toLowerCase() === '/repos/' + GITHUB_REPO.toLowerCase() + '/releases/latest';
}

/** 供 github.com 路径段使用的严格单段校验（已解码）。 */
function isSafePathSegment(segment) {
  if (typeof segment !== 'string' || segment.length === 0 || segment.length > 200) return false;
  if (segment === '.' || segment === '..' || segment.indexOf('..') !== -1) return false;
  // 禁止路径分隔符、控制字符、URL 保留符号与 Windows 非法字符
  return !/[\/\\\u0000-\u001f\u007f?#%<>:"|*]/.test(segment);
}

/**
 * 校验下载地址（清单 / 安装包 / 重定向目标）是否在允许列表内。
 * @param {string|URL} value
 * @param {object} [options]
 * @param {string} [options.assetName] 若给出，github.com 地址的最后一段必须精确等于该文件名
 * @param {string} [options.tag]       若给出，github.com 地址的 tag 段必须精确等于该值
 * @returns {boolean}
 *
 * 规则：
 *  - 必须 https；拒绝 userinfo、非默认端口、#fragment；总长 ≤ MAX_URL_LENGTH；
 *  - host（小写）必须在 ALLOWED_DOWNLOAD_HOSTS；
 *  - github.com：pathname 必须恰好是 /<owner>/<repo>/releases/download/<tag>/<asset>（解码后逐段
 *    校验，大小写不敏感的 owner/repo，不接受 query）；
 *  - 三个 GitHub 资产 CDN 主机：路径不透明，仅要求非根路径且 https（允许签名查询串）。
 */
function isAllowedDownloadUrl(value, options) {
  const url = parseUrlSafe(value);
  if (!url) return false;
  const opts = isPlainObject(options) ? options : {};
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return false;
  const host = url.hostname.toLowerCase();
  if (!ALLOWED_DOWNLOAD_HOST_SET.has(host)) return false;

  const assetName = opts.assetName === undefined || opts.assetName === null ? null : opts.assetName;
  const tag = opts.tag === undefined || opts.tag === null ? null : opts.tag;
  if (assetName !== null && !isSafePathSegment(assetName)) return false;
  if (tag !== null && !isSafePathSegment(tag)) return false;

  if (host === 'github.com') {
    if (url.search) return false;
    const rawSegments = url.pathname.split('/');
    if (rawSegments.length !== 7 || rawSegments[0] !== '') return false;
    let segments;
    try {
      segments = rawSegments.slice(1).map((seg) => decodeURIComponent(seg));
    } catch {
      return false;
    }
    if (segments[0].toLowerCase() !== GITHUB_OWNER.toLowerCase()) return false;
    if (segments[1].toLowerCase() !== GITHUB_NAME.toLowerCase()) return false;
    if (segments[2] !== 'releases' || segments[3] !== 'download') return false;
    if (!isSafePathSegment(segments[4]) || !isSafePathSegment(segments[5])) return false;
    if (assetName !== null && segments[5] !== assetName) return false;
    if (tag !== null && segments[4] !== tag) return false;
    return true;
  }

  // GitHub 资产 CDN：路径形如 /github-production-release-asset-.../<id>/<id>?<签名>，不透明。
  return url.pathname.length > 1;
}

/**
 * 安装包文件名是否安全（仅单层 ASCII .exe 文件）：
 *  - 长度 1..180，首字符字母数字，其余仅字母数字与 . _ + -；
 *  - 禁止 `..`、路径分隔符、盘符、冒号（ADS）、空白、控制字符、Unicode 等；
 *  - 必须以 .exe 结尾（大小写不敏感），且不是 update.json；
 *  - 拒绝 Windows 保留设备名（CON / PRN / AUX / NUL / COM1-9 / LPT1-9，含 CON.xxx.exe）。
 * @param {any} name
 * @returns {boolean}
 */
function isSafeAssetName(name) {
  if (typeof name !== 'string' || name.length === 0 || name.length > MAX_ASSET_NAME_LENGTH) return false;
  if (!ASSET_NAME_RE.test(name)) return false;
  if (name.indexOf('..') !== -1) return false;
  if (!/\.exe$/i.test(name)) return false;
  if (name.toLowerCase() === MANIFEST_ASSET_NAME) return false;
  const stem = name.split('.')[0];
  if (WINDOWS_RESERVED_STEM_RE.test(stem)) return false;
  return true;
}

/**
 * 校验并返回安全安装包文件名；不合法抛出 UNSAFE_ASSET_NAME。
 * @param {any} name
 * @returns {string}
 */
function sanitizeAssetName(name) {
  if (!isSafeAssetName(name)) {
    throw new UpdaterError(
      '安装包文件名不安全或不受支持（仅允许单层 .exe 文件名，不得包含路径或特殊字符）',
      'UNSAFE_ASSET_NAME'
    );
  }
  return name;
}

// ---------------------------------------------------------------------------
// 更新清单（update.json）校验
// ---------------------------------------------------------------------------

function normalizeNotesText(text) {
  return String(text)
    .replace(/\u0000/g, '')
    // 去掉除 \n \t 之外的控制字符
    .replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\r\n?/g, '\n')
    .trim();
}

/**
 * 校验并归一化 update.json 清单（纯函数，不访问网络/磁盘）。
 * @param {any} raw 解析后的 JSON 值
 * @param {object} [options]
 * @param {string} [options.expectedVersion] 预期版本（Release 标签解析结果）；给出时要求清单版本与之一致
 * @returns {{version:string, asset:string, sha256:string, size:number, notes:string}}
 * @throws {UpdaterError} BAD_MANIFEST / UNSAFE_ASSET_NAME / VERSION_MISMATCH
 */
function validateManifest(raw, options) {
  const opts = isPlainObject(options) ? options : {};
  if (!isPlainObject(raw)) throw new UpdaterError('更新清单格式无效（必须是 JSON 对象）', 'BAD_MANIFEST');

  const version = typeof raw.version === 'string' ? normalizeVersionText(raw.version) : null;
  if (!version) throw new UpdaterError('更新清单的 version 不是有效的语义化版本号', 'BAD_MANIFEST');

  if (opts.expectedVersion !== undefined && opts.expectedVersion !== null) {
    const expected = normalizeVersionText(opts.expectedVersion);
    if (!expected) throw new UpdaterError('预期发布版本号无效', 'INVALID_VERSION');
    if (version !== expected) {
      throw new UpdaterError('更新清单的版本与 Release 发布版本不一致，已拒绝本次更新', 'VERSION_MISMATCH');
    }
  }

  if (typeof raw.asset !== 'string' || raw.asset.length === 0) {
    throw new UpdaterError('更新清单缺少 asset 安装包文件名', 'BAD_MANIFEST');
  }
  if (!isSafeAssetName(raw.asset)) {
    throw new UpdaterError('更新清单的 asset 不是安全的安装包文件名', 'UNSAFE_ASSET_NAME');
  }

  if (typeof raw.sha256 !== 'string' || !SHA256_RE.test(raw.sha256)) {
    throw new UpdaterError('更新清单的 sha256 无效（需要 64 位十六进制字符串）', 'BAD_MANIFEST');
  }

  if (!Number.isSafeInteger(raw.size) || raw.size <= 0) {
    throw new UpdaterError('更新清单的 size 无效（需要正整数字节数）', 'BAD_MANIFEST');
  }
  if (raw.size > MAX_INSTALLER_BYTES) {
    throw new UpdaterError('更新清单的安装包大小超出允许上限', 'BAD_MANIFEST');
  }

  let notes = '';
  if (raw.notes !== undefined && raw.notes !== null) {
    if (typeof raw.notes !== 'string') throw new UpdaterError('更新清单的 notes 必须是字符串', 'BAD_MANIFEST');
    if (raw.notes.length > MAX_NOTES_LENGTH) throw new UpdaterError('更新清单的 notes 过长', 'BAD_MANIFEST');
    notes = normalizeNotesText(raw.notes);
  }

  return {
    version,
    asset: raw.asset,
    sha256: raw.sha256.toLowerCase(),
    size: raw.size,
    notes
  };
}

// ---------------------------------------------------------------------------
// 响应 / 流 / 中止控制辅助
// ---------------------------------------------------------------------------

/** 读取响应头（兼容 Headers 实例与普通对象；名称大小写不敏感）。 */
function getHeader(response, name) {
  const headers = response && response.headers;
  if (!headers) return null;
  if (typeof headers.get === 'function') {
    const value = headers.get(name);
    return value === undefined || value === null ? null : String(value);
  }
  if (typeof headers === 'object') {
    const lower = String(name).toLowerCase();
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === lower) {
        const value = headers[key];
        return value === undefined || value === null ? null : String(value);
      }
    }
  }
  return null;
}

function responseStatus(response) {
  const n = Number(response && response.status);
  return Number.isFinite(n) ? n : 0;
}

/** 成功判定：标准 HTTP 200 才算成功（下载只接受完整 200，不接受 206 部分内容）。 */
function isResponseOk(response) {
  if (!response || typeof response !== 'object') return false;
  const status = responseStatus(response);
  if (status !== 0) return status === 200;
  return response.ok === true;
}

function cancelResponseBody(response) {
  try {
    const body = response && response.body;
    if (body && typeof body.cancel === 'function') {
      const p = body.cancel();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch {
    /* 取消失败不影响主流程 */
  }
}

function chunkToBuffer(chunk) {
  if (Buffer.isBuffer(chunk)) return chunk;
  if (typeof chunk === 'string') return Buffer.from(chunk, 'utf8');
  if (chunk instanceof ArrayBuffer) return Buffer.from(chunk);
  if (ArrayBuffer.isView(chunk)) return Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
  throw new UpdaterError('GitHub 更新服务返回了无法读取的数据', 'BAD_RESPONSE');
}

/**
 * 逐块读取响应体（web ReadableStream / Node 异步可迭代对象 / arrayBuffer() / text() 兜底）。
 * 中止/超时会 cancel reader，使挂起的 read() 结束。调用方在循环结束后检查 ctx 状态。
 */
async function* responseChunks(response, ctx) {
  const body = response && response.body;
  if (body && typeof body.getReader === 'function') {
    const reader = body.getReader();
    const onAbort = () => {
      try {
        const p = reader.cancel();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {
        /* 忽略 */
      }
    };
    ctx.signal.addEventListener('abort', onAbort, { once: true });
    try {
      while (true) {
        if (ctx.signal.aborted) break;
        const { done, value } = await reader.read();
        if (done) break;
        if (value !== undefined && value !== null) yield chunkToBuffer(value);
        if (ctx.signal.aborted) break;
      }
    } finally {
      ctx.signal.removeEventListener('abort', onAbort);
      try {
        reader.releaseLock();
      } catch {
        /* 忽略 */
      }
    }
    return;
  }
  if (body && typeof body[Symbol.asyncIterator] === 'function') {
    for await (const value of body) {
      if (ctx.signal.aborted) break;
      if (value !== undefined && value !== null) yield chunkToBuffer(value);
    }
    return;
  }
  if (body === null || body === undefined) {
    if (response && typeof response.arrayBuffer === 'function') {
      const ab = await response.arrayBuffer();
      if (ab && ab.byteLength > 0) yield chunkToBuffer(ab);
      return;
    }
    if (response && typeof response.text === 'function') {
      const text = await response.text();
      if (text) yield Buffer.from(text, 'utf8');
      return;
    }
    return; // 无响应体
  }
  throw new UpdaterError('GitHub 更新服务返回了无法读取的数据', 'BAD_RESPONSE');
}

/**
 * 中止/超时上下文：把外部 AbortSignal 与内部超时合并到一个 controller；
 * 计时器只在请求/下载进行期间存在（结束、失败、取消都会清除）；使用它的时候不 unref，
 * 这样“只等超时”的挂起请求也能正常触发 TIMEOUT（Node 20 的事件循环不会提前退出）。
 */
function createAbortContext(externalSignal) {
  const controller = new AbortController();
  const hasExternal = !!(externalSignal && typeof externalSignal.addEventListener === 'function');
  let externalAborted = false;
  let timeoutKind = null; // 'request' | 'stall' | null
  let timer = null;

  const onExternalAbort = () => {
    externalAborted = true;
    try {
      controller.abort();
    } catch {
      /* 忽略 */
    }
  };
  if (hasExternal) {
    if (externalSignal.aborted) {
      externalAborted = true;
      try {
        controller.abort();
      } catch {
        /* 忽略 */
      }
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const clearTimer = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  return {
    signal: controller.signal,
    isAborted: () => externalAborted || isAbortedSignal(externalSignal),
    timedOut: () => timeoutKind !== null,
    timedOutKind: () => timeoutKind,
    setTimer(ms, kind) {
      clearTimer();
      if (!Number.isFinite(ms) || ms <= 0) return;
      // 注意：这里刻意不 unref —— 请求/下载尚未完成时，超时计时器应让事件循环保持存活，
      // 否则纯 Node 环境下（尤其测试里挂着 mock fetch 时）进程可能在超时前就因无其他句柄而退出。
      // 计时器在每次成功/失败/取消时都由 clearTimer()/dispose() 清除，不会长期滞留。
      timer = setTimeout(() => {
        timer = null;
        if (timeoutKind === null) timeoutKind = kind || 'request';
        try {
          controller.abort();
        } catch {
          /* 忽略 */
        }
      }, ms);
    },
    clearTimer,
    dispose() {
      clearTimer();
      if (hasExternal) externalSignal.removeEventListener('abort', onExternalAbort);
    }
  };
}

/**
 * 读取有上限的响应体到 Buffer。
 * 先检查 Content-Length（未压缩且声明值超限时立即拒绝），实际字节也严格计数。
 */
async function readBodyBuffer(response, maxBytes, ctx, tooLargeMessage) {
  const lengthHeader = getHeader(response, 'content-length');
  const encoding = (getHeader(response, 'content-encoding') || '').toLowerCase();
  if (lengthHeader && /^\d+$/.test(lengthHeader.trim()) && (!encoding || encoding === 'identity')) {
    const announced = Number(lengthHeader.trim());
    if (Number.isSafeInteger(announced) && announced > maxBytes) {
      cancelResponseBody(response);
      throw new UpdaterError(tooLargeMessage, 'RESPONSE_TOO_LARGE');
    }
  }
  const chunks = [];
  let total = 0;
  try {
    for await (const chunk of responseChunks(response, ctx)) {
      total += chunk.length;
      if (total > maxBytes) {
        cancelResponseBody(response);
        throw new UpdaterError(tooLargeMessage, 'RESPONSE_TOO_LARGE');
      }
      chunks.push(chunk);
    }
  } catch (err) {
    if (err instanceof UpdaterError) throw err;
    if (ctx.isAborted()) throw abortedError();
    if (ctx.timedOut()) throw timeoutError(ctx.timedOutKind());
    throw new UpdaterError('读取 GitHub 更新服务响应失败，请检查网络后重试', 'NETWORK');
  }
  if (ctx.isAborted()) throw abortedError();
  if (ctx.timedOut()) throw timeoutError(ctx.timedOutKind());
  return Buffer.concat(chunks, total);
}

// ---------------------------------------------------------------------------
// 文件系统辅助
// ---------------------------------------------------------------------------

/**
 * 流式计算文件 SHA-256（小写 hex）。
 * @param {string} filePath
 * @returns {Promise<string>}
 */
async function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const stream = fs.createReadStream(filePath);
  try {
    for await (const chunk of stream) hash.update(chunk);
  } finally {
    stream.destroy();
  }
  return hash.digest('hex');
}

async function removeFileBestEffort(filePath) {
  try {
    await fsp.unlink(filePath);
  } catch {
    /* 不存在或无权限：忽略 */
  }
}

/** 将 Buffer 全部写入 FileHandle（处理短写）。写盘错误转为 STORAGE_ERROR。 */
async function writeAll(handle, chunk) {
  let offset = 0;
  while (offset < chunk.length) {
    let result;
    try {
      result = await handle.write(chunk, offset, chunk.length - offset);
    } catch (err) {
      throw storageError(err);
    }
    const written = result && typeof result.bytesWritten === 'number' ? result.bytesWritten : 0;
    if (!(written > 0)) {
      throw new UpdaterError('写入更新安装包失败，请检查磁盘空间后重试', 'STORAGE_ERROR');
    }
    offset += written;
  }
}

/** 原子移动 .part → 最终文件；Windows 上目标被占用/已存在时按需先删目标再重试。 */
async function moveIntoPlace(partPath, finalPath) {
  try {
    await fsp.rename(partPath, finalPath);
    return;
  } catch (err) {
    const code = err && err.code;
    if (process.platform === 'win32' && (code === 'EPERM' || code === 'EACCES' || code === 'EEXIST')) {
      try {
        await fsp.unlink(finalPath);
      } catch (unlinkErr) {
        if (!unlinkErr || unlinkErr.code !== 'ENOENT') throw err;
      }
      await fsp.rename(partPath, finalPath);
      return;
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// 常量小工具
// ---------------------------------------------------------------------------

function apiHeaders() {
  return {
    Accept: 'application/vnd.github+json',
    'User-Agent': USER_AGENT,
    'X-GitHub-Api-Version': GITHUB_API_VERSION
  };
}

function downloadHeaders() {
  return {
    Accept: 'application/octet-stream, */*;q=0.8',
    'User-Agent': USER_AGENT
  };
}

function sanitizeSingleLine(text, maxLength) {
  const s = String(text)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > maxLength ? s.slice(0, maxLength - 1) + '…' : s;
}

/** 从 Release JSON 构造安全、有限长度的展示信息（URL 固定由仓库与 tag 生成）。 */
function buildReleaseInfo(release, version) {
  const tag = typeof release.tag_name === 'string' && release.tag_name ? release.tag_name : 'v' + version;
  const name = typeof release.name === 'string' && release.name ? sanitizeSingleLine(release.name, 200) : '';
  const notes =
    typeof release.body === 'string' ? normalizeNotesText(release.body).slice(0, MAX_NOTES_LENGTH) : '';
  let publishedAt = null;
  if (typeof release.published_at === 'string' && release.published_at.length <= 40) {
    const timestamp = Date.parse(release.published_at);
    if (!Number.isNaN(timestamp)) publishedAt = release.published_at;
  }
  return {
    tag,
    name,
    url: 'https://github.com/' + GITHUB_REPO + '/releases/tag/' + encodeURIComponent(tag),
    publishedAt,
    notes
  };
}

// ---------------------------------------------------------------------------
// Updater
// ---------------------------------------------------------------------------

class Updater {
  /**
   * @param {object} options
   * @param {string} options.currentVersion 当前应用版本（如 app.getVersion() 的 '0.6.1'；可带 v 前缀）
   * @param {string} [options.downloadDir] 下载目录（Electron 建议 path.join(app.getPath('userData'),'updates')）；
   *                                       缺省为 DEFAULT_DOWNLOAD_DIR（系统临时目录下）
   * @param {Function} [options.fetchImpl] 可注入 fetch(url, init)；也接受 options.fetch；默认 globalThis.fetch
   * @param {number} [options.timeoutMs=15000] API/清单/下载响应头等待超时（毫秒，>0）
   * @param {number} [options.stallTimeoutMs=60000] 下载流无新数据的超时（毫秒；0 关闭）
   * @param {boolean} [options.allowPrerelease=false] 是否接受标记为预发布（或版本号带预发布后缀）的 Release
   * @param {number} [options.maxRedirects=5] 下载/清单请求最多跟随的重定向次数（0..10）
   */
  constructor(options) {
    const opts = isPlainObject(options) ? options : {};
    const current = normalizeVersionText(opts.currentVersion);
    if (!current) {
      throw new UpdaterError('currentVersion 必须是有效的语义化版本号（例如 0.6.1）', 'INVALID_VERSION');
    }
    this.currentVersion = current;

    if (opts.downloadDir !== undefined && opts.downloadDir !== null) {
      if (typeof opts.downloadDir !== 'string' || !opts.downloadDir.trim()) {
        throw new UpdaterError('downloadDir 必须是非空的目录路径', 'INVALID_ARGUMENT');
      }
      this.downloadDir = path.resolve(opts.downloadDir.trim());
    } else {
      this.downloadDir = DEFAULT_DOWNLOAD_DIR;
    }

    const rawTimeout = Number(opts.timeoutMs);
    this.timeoutMs =
      Number.isFinite(rawTimeout) && rawTimeout > 0
        ? Math.min(Math.floor(rawTimeout), MAX_TIMEOUT_MS)
        : DEFAULT_TIMEOUT_MS;

    const rawStall = Number(opts.stallTimeoutMs);
    this.stallTimeoutMs =
      Number.isFinite(rawStall) && rawStall >= 0
        ? Math.min(Math.floor(rawStall), MAX_TIMEOUT_MS)
        : DEFAULT_STALL_TIMEOUT_MS;

    this.allowPrerelease = opts.allowPrerelease === true;
    this.maxRedirects =
      Number.isInteger(opts.maxRedirects) && opts.maxRedirects >= 0
        ? Math.min(opts.maxRedirects, MAX_REDIRECTS_HARD_LIMIT)
        : MAX_REDIRECTS;

    let fetchImpl = null;
    if (typeof opts.fetchImpl === 'function') fetchImpl = opts.fetchImpl;
    else if (typeof opts.fetch === 'function') fetchImpl = opts.fetch;
    else if (typeof globalThis.fetch === 'function') fetchImpl = globalThis.fetch.bind(globalThis);
    this.fetchImpl = fetchImpl;

    this._activeDownload = null;
  }

  /**
   * 返回 `<downloadDir>/<asset>` 的绝对路径；文件名不安全时抛 UNSAFE_ASSET_NAME。
   * @param {string} assetName
   * @returns {string}
   */
  downloadPathFor(assetName) {
    const name = sanitizeAssetName(assetName);
    const target = path.resolve(this.downloadDir, name);
    if (path.dirname(target) !== this.downloadDir) {
      throw new UpdaterError('安装包文件名不安全，已拒绝保存', 'UNSAFE_ASSET_NAME');
    }
    return target;
  }

  // ------------------------------------------------------------------ 检查更新

  /**
   * 读取最新 Release 并评估是否有可用更新。只读（不创建目录、不写文件）。
   * @param {object} [options]
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<object>} 见文件头注释 / README：
   *   { updateAvailable, status, reason, currentVersion, latestVersion, release, manifest, asset, notes }
   * @throws {UpdaterError}
   */
  async checkForUpdate(options) {
    const opts = isPlainObject(options) ? options : {};
    const signal = opts.signal;
    if (isAbortedSignal(signal)) throw abortedError();
    const release = await this._fetchLatestReleaseJson(signal);
    return this._evaluateRelease(release, signal);
  }

  // ------------------------------------------------------------------ 下载更新

  /**
   * 下载并校验更新安装包。
   * - 仅接受 checkForUpdate() 返回的 updateAvailable:true 结果（会重新校验版本不降级、URL、文件名、
   *   大小与 sha256 的对应关系）；
   * - 复用已存在且校验通过的 `<downloadDir>/<asset>`（reused:true，不发网络请求）；
   * - 否则流式写入 `<downloadDir>/<asset>.part`，回读校验 size+sha256 后原子 rename；
   *   任何失败/取消/超时都会清理 .part，绝不会把未通过校验的文件放到最终路径。
   * @param {object} checkResult checkForUpdate() 的返回值
   * @param {object} [options]
   * @param {(event:{phase:'download'|'verify'|'done',loaded:number,total:number,percent:number,reused:boolean})=>void} [options.onProgress]
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<{path:string,filePath:string,fileName:string,version:string,size:number,sha256:string,reused:boolean}>}
   * @throws {UpdaterError}
   */
  async downloadUpdate(checkResult, options) {
    if (this._activeDownload) {
      throw new UpdaterError('已有更新正在下载，请稍候', 'DOWNLOAD_IN_PROGRESS');
    }
    const opts = isPlainObject(options) ? options : {};
    const job = this._downloadUpdate(checkResult, {
      onProgress: typeof opts.onProgress === 'function' ? opts.onProgress : null,
      signal: opts.signal
    });
    this._activeDownload = job;
    try {
      return await job;
    } finally {
      if (this._activeDownload === job) this._activeDownload = null;
    }
  }

  // ------------------------------------------------------------------ 内部：HTTP

  async _fetchLatestReleaseJson(signal) {
    const ctx = createAbortContext(signal);
    try {
      ctx.setTimer(this.timeoutMs, 'request');
      const { response } = await this._fetchFollowing(ctx, RELEASES_LATEST_URL, {
        headers: apiHeaders(),
        validateUrl: isAllowedApiUrl,
        allowRedirects: false,
        maxRedirects: 0
      });
      const status = responseStatus(response);
      if (!isResponseOk(response)) {
        cancelResponseBody(response);
        if (status === 404) {
          throw new UpdaterError('项目还没有已发布的正式版本', 'NO_RELEASE', { status: 404 });
        }
        if (status === 403 || status === 429) {
          throw new UpdaterError('GitHub 更新服务暂时限制了请求，请稍后再试', 'RATE_LIMITED', { status });
        }
        throw new UpdaterError('检查更新失败：GitHub 更新服务返回 HTTP ' + (status || '未知'), 'HTTP_ERROR', {
          status
        });
      }
      const buf = await readBodyBuffer(
        response,
        MAX_RELEASE_BYTES,
        ctx,
        'GitHub 更新服务返回的数据过大，已停止读取'
      );
      let parsed;
      try {
        parsed = JSON.parse(buf.toString('utf8'));
      } catch {
        throw new UpdaterError('GitHub 更新服务返回了无法解析的数据', 'BAD_RELEASE');
      }
      return parsed;
    } finally {
      ctx.dispose();
    }
  }

  async _fetchManifestJson(manifestUrl, releaseTag, signal) {
    const ctx = createAbortContext(signal);
    const validate = (candidate) =>
      isAllowedDownloadUrl(candidate, { assetName: MANIFEST_ASSET_NAME, tag: releaseTag });
    try {
      ctx.setTimer(this.timeoutMs, 'request');
      const { response } = await this._fetchFollowing(ctx, manifestUrl, {
        headers: downloadHeaders(),
        validateUrl: validate,
        allowRedirects: true,
        maxRedirects: this.maxRedirects
      });
      const status = responseStatus(response);
      if (!isResponseOk(response)) {
        cancelResponseBody(response);
        throw new UpdaterError('下载更新清单失败（HTTP ' + (status || '未知') + '），请稍后重试', 'HTTP_ERROR', {
          status
        });
      }
      const buf = await readBodyBuffer(response, MAX_MANIFEST_BYTES, ctx, '更新清单数据过大，已停止读取');
      if (buf.length === 0) throw new UpdaterError('更新清单为空，无法更新', 'BAD_MANIFEST');
      let parsed;
      try {
        parsed = JSON.parse(buf.toString('utf8'));
      } catch {
        throw new UpdaterError('更新清单不是有效的 JSON 数据', 'BAD_MANIFEST');
      }
      return { raw: parsed, byteLength: buf.length };
    } finally {
      ctx.dispose();
    }
  }

  /**
   * 发起一次受控 GET：
   *  - 请求本身用 fetch(url, { method:'GET', headers, redirect:'manual', signal })；
   *  - 响应先复核 response.url / response.redirected（防注入 fetch 自动跟随到危险地址）；
   *  - 3xx：allowRedirects=false 直接 REDIRECT_NOT_ALLOWED；否则解析 Location → 绝对 URL →
   *    validateUrl 白名单校验（不通过即 REDIRECT_NOT_ALLOWED）后逐跳重试（≤ maxRedirects）。
   */
  async _fetchFollowing(ctx, initialUrl, options) {
    if (typeof this.fetchImpl !== 'function') {
      throw new UpdaterError('当前环境不支持网络请求（缺少可用的 fetch）', 'NO_FETCH');
    }
    const opts = options;
    let currentUrl = String(initialUrl);
    for (let hop = 0; ; hop++) {
      ctx.setTimer(this.timeoutMs, 'request');
      let response;
      try {
        response = await this.fetchImpl(currentUrl, {
          method: 'GET',
          headers: opts.headers,
          redirect: 'manual',
          signal: ctx.signal
        });
      } catch (err) {
        if (ctx.isAborted()) throw abortedError();
        if (ctx.timedOut()) throw timeoutError(ctx.timedOutKind());
        throw networkError();
      }
      if (!response || typeof response !== 'object') {
        throw new UpdaterError('GitHub 更新服务返回了无法识别的响应', 'BAD_RESPONSE');
      }

      // 若 fetch 实现自动跟随了重定向，response.url 会变成最终地址；必须同样通过白名单。
      const finalUrl = typeof response.url === 'string' ? response.url : '';
      if (finalUrl) {
        if (!opts.validateUrl(finalUrl)) {
          cancelResponseBody(response);
          throw new UpdaterError('更新请求被重定向到了不受信任的地址，已拒绝', 'REDIRECT_NOT_ALLOWED');
        }
      } else if (response.redirected === true) {
        cancelResponseBody(response);
        throw new UpdaterError('更新请求被重定向到了不受信任的地址，已拒绝', 'REDIRECT_NOT_ALLOWED');
      }

      const status = responseStatus(response);
      if (REDIRECT_STATUSES.has(status)) {
        if (!opts.allowRedirects) {
          cancelResponseBody(response);
          throw new UpdaterError('更新请求被重定向到了不受信任的地址，已拒绝', 'REDIRECT_NOT_ALLOWED');
        }
        if (hop >= opts.maxRedirects) {
          cancelResponseBody(response);
          throw new UpdaterError('更新请求重定向次数过多，已取消', 'TOO_MANY_REDIRECTS');
        }
        const location = getHeader(response, 'location');
        cancelResponseBody(response);
        if (!location) throw new UpdaterError('更新请求返回了无效的重定向地址', 'BAD_REDIRECT');
        let nextUrl;
        try {
          nextUrl = new URL(location, currentUrl).href;
        } catch {
          throw new UpdaterError('更新请求返回了无效的重定向地址', 'BAD_REDIRECT');
        }
        if (!opts.validateUrl(nextUrl)) {
          throw new UpdaterError('更新请求被重定向到了不受信任的地址，已拒绝', 'REDIRECT_NOT_ALLOWED');
        }
        currentUrl = nextUrl;
        continue;
      }

      return { response, finalUrl: currentUrl };
    }
  }

  // ------------------------------------------------------------------ 内部：Release 评估

  async _evaluateRelease(release, signal) {
    if (!isPlainObject(release)) {
      throw new UpdaterError('GitHub 更新服务返回的发布信息格式无效', 'BAD_RELEASE');
    }
    for (const flag of ['draft', 'prerelease']) {
      if (release[flag] !== undefined && typeof release[flag] !== 'boolean') {
        throw new UpdaterError('GitHub 更新服务返回的发布信息格式无效', 'BAD_RELEASE');
      }
    }

    const parsedTag = parseTagVersion(release.tag_name);
    const trialVersion = parsedTag ? parsedTag.raw : null;
    const trialInfo = parsedTag ? buildReleaseInfo(release, parsedTag.raw) : null;
    const ignored = (reason) => ({
      updateAvailable: false,
      status: 'ignored',
      reason,
      currentVersion: this.currentVersion,
      latestVersion: trialVersion,
      release: trialInfo,
      manifest: null,
      asset: null,
      notes: trialInfo ? trialInfo.notes : ''
    });

    if (release.draft === true) return ignored('draft');
    if (release.prerelease === true && !this.allowPrerelease) return ignored('prerelease');
    if (!parsedTag) {
      throw new UpdaterError('最新发布版本的标签不是有效的语义化版本号，已取消更新', 'BAD_RELEASE');
    }
    if (parsedTag.prerelease.length > 0 && !this.allowPrerelease) return ignored('prerelease');

    const latestVersion = parsedTag.raw;
    const releaseInfo = trialInfo;
    const currentParsed = parseVersion(this.currentVersion);
    const cmp = compareParsedVersions(parsedTag, currentParsed);
    if (cmp <= 0) {
      return {
        updateAvailable: false,
        status: 'up-to-date',
        reason: cmp === 0 ? 'same-version' : 'local-newer',
        currentVersion: this.currentVersion,
        latestVersion,
        release: releaseInfo,
        manifest: null,
        asset: null,
        notes: releaseInfo.notes
      };
    }

    // 有新版本：必须找到 update.json 清单及对应安装包，并完成全部校验。
    if (!Array.isArray(release.assets)) {
      throw new UpdaterError('最新版本的发布信息缺少资产列表，已取消更新', 'BAD_RELEASE');
    }
    if (release.assets.length > MAX_RELEASE_ASSETS) {
      throw new UpdaterError('最新版本的发布资产数量异常，已取消更新', 'BAD_RELEASE');
    }
    const assets = [];
    for (const item of release.assets) {
      if (isPlainObject(item) && typeof item.name === 'string' && item.name) assets.push(item);
    }

    const manifestAssets = assets.filter((item) => item.name === MANIFEST_ASSET_NAME);
    if (manifestAssets.length === 0) {
      throw new UpdaterError('该版本缺少 update.json 更新清单，无法自动更新', 'MANIFEST_MISSING');
    }
    if (manifestAssets.length > 1) {
      throw new UpdaterError('该版本的 update.json 更新清单不唯一，已拒绝更新', 'BAD_RELEASE');
    }
    const manifestAsset = manifestAssets[0];
    const manifestUrl = manifestAsset.browser_download_url;
    if (
      typeof manifestUrl !== 'string' ||
      !isAllowedDownloadUrl(manifestUrl, { assetName: MANIFEST_ASSET_NAME, tag: release.tag_name })
    ) {
      throw new UpdaterError('更新清单的下载地址不在允许的 GitHub 范围内，已拒绝更新', 'UNSAFE_URL');
    }

    const manifestFetch = await this._fetchManifestJson(manifestUrl, release.tag_name, signal);
    if (
      Number.isSafeInteger(manifestAsset.size) &&
      manifestAsset.size > 0 &&
      manifestAsset.size !== manifestFetch.byteLength
    ) {
      throw new UpdaterError('更新清单大小与发布资产信息不一致，已拒绝更新', 'ASSET_MISMATCH');
    }
    const manifest = validateManifest(manifestFetch.raw, { expectedVersion: latestVersion });

    const installers = assets.filter((item) => item.name === manifest.asset);
    if (installers.length === 0) {
      throw new UpdaterError('发布资产中找不到更新清单指定的安装包，已拒绝更新', 'ASSET_NOT_FOUND');
    }
    if (installers.length > 1) {
      throw new UpdaterError('发布资产中存在重名的安装包，已拒绝更新', 'ASSET_MISMATCH');
    }
    const installer = installers[0];
    const installerUrl = installer.browser_download_url;
    if (
      typeof installerUrl !== 'string' ||
      !isAllowedDownloadUrl(installerUrl, { assetName: manifest.asset, tag: release.tag_name })
    ) {
      throw new UpdaterError('安装包的下载地址不在允许的 GitHub 范围内，已拒绝更新', 'UNSAFE_URL');
    }
    if (installer.size !== undefined && installer.size !== null) {
      if (!Number.isSafeInteger(installer.size) || installer.size !== manifest.size) {
        throw new UpdaterError('发布资产信息中的安装包大小与更新清单不一致，已拒绝更新', 'ASSET_MISMATCH');
      }
    }
    if (typeof installer.digest === 'string' && installer.digest) {
      const digestMatch = /^sha256:([0-9a-fA-F]{64})$/.exec(installer.digest);
      if (!digestMatch || digestMatch[1].toLowerCase() !== manifest.sha256) {
        throw new UpdaterError('发布资产摘要与更新清单不一致，已拒绝更新', 'ASSET_MISMATCH');
      }
    }

    return {
      updateAvailable: true,
      status: 'update-available',
      reason: null,
      currentVersion: this.currentVersion,
      latestVersion,
      release: releaseInfo,
      manifest,
      asset: {
        name: manifest.asset,
        url: installerUrl,
        size: manifest.size,
        sha256: manifest.sha256
      },
      notes: manifest.notes || releaseInfo.notes
    };
  }

  // ------------------------------------------------------------------ 内部：下载

  /**
   * 在真正发起下载前，重新校验调用方传入的 checkResult（纵深防御：不信任被改动过的结果）。
   * @returns {{manifest:object, assetUrl:string, releaseTag:string|undefined}}
   */
  _prepareDownload(checkResult) {
    if (!isPlainObject(checkResult)) {
      throw new UpdaterError('更新信息无效，请重新检查更新', 'BAD_DOWNLOAD_RESULT');
    }
    if (checkResult.updateAvailable !== true) {
      throw new UpdaterError('当前没有可下载的更新', 'NO_UPDATE');
    }
    if (!isPlainObject(checkResult.manifest)) {
      throw new UpdaterError('更新信息缺少更新清单，请重新检查更新', 'BAD_DOWNLOAD_RESULT');
    }

    let latestVersion = null;
    if (checkResult.latestVersion !== undefined && checkResult.latestVersion !== null) {
      latestVersion = normalizeVersionText(checkResult.latestVersion);
      if (!latestVersion) {
        throw new UpdaterError('更新信息中的版本号无效，请重新检查更新', 'BAD_DOWNLOAD_RESULT');
      }
    }
    const manifest = validateManifest(
      checkResult.manifest,
      latestVersion ? { expectedVersion: latestVersion } : undefined
    );

    // 不降级：下载前再次要求清单版本严格高于当前版本。
    if (compareVersions(manifest.version, this.currentVersion) <= 0) {
      throw new UpdaterError('已阻止降级：更新清单的版本不高于当前版本', 'DOWNGRADE');
    }

    if (!isPlainObject(checkResult.asset)) {
      throw new UpdaterError('更新信息缺少安装包信息，请重新检查更新', 'BAD_DOWNLOAD_RESULT');
    }
    const asset = checkResult.asset;
    if (asset.name !== manifest.asset) {
      throw new UpdaterError('更新信息中的安装包与更新清单不一致，请重新检查更新', 'BAD_DOWNLOAD_RESULT');
    }
    if (typeof asset.url !== 'string' || !asset.url) {
      throw new UpdaterError('更新信息缺少安装包下载地址，请重新检查更新', 'BAD_DOWNLOAD_RESULT');
    }
    if (asset.size !== undefined && asset.size !== null && asset.size !== manifest.size) {
      throw new UpdaterError('更新信息中的安装包大小与更新清单不一致，请重新检查更新', 'BAD_DOWNLOAD_RESULT');
    }
    if (
      asset.sha256 !== undefined &&
      asset.sha256 !== null &&
      String(asset.sha256).toLowerCase() !== manifest.sha256
    ) {
      throw new UpdaterError('更新信息中的安装包摘要与更新清单不一致，请重新检查更新', 'BAD_DOWNLOAD_RESULT');
    }

    let releaseTag;
    const release = checkResult.release;
    if (isPlainObject(release) && release.tag !== undefined && release.tag !== null) {
      if (typeof release.tag !== 'string' || !parseTagVersion(release.tag)) {
        throw new UpdaterError('更新信息中的发布版本号无效，请重新检查更新', 'BAD_DOWNLOAD_RESULT');
      }
      releaseTag = release.tag;
    }
    const urlOptions = releaseTag !== undefined ? { assetName: manifest.asset, tag: releaseTag } : { assetName: manifest.asset };
    if (!isAllowedDownloadUrl(asset.url, urlOptions)) {
      throw new UpdaterError('安装包下载地址不在允许的 GitHub 范围内，已拒绝下载', 'UNSAFE_URL');
    }

    return { manifest, assetUrl: asset.url, releaseTag };
  }

  async _downloadUpdate(checkResult, options) {
    const { manifest, assetUrl, releaseTag } = this._prepareDownload(checkResult);
    const onProgress = options.onProgress;
    const signal = options.signal;
    const emit = (event) => {
      if (!onProgress) return;
      try {
        onProgress(event);
      } catch {
        /* UI 回调异常不影响下载与校验 */
      }
    };
    if (isAbortedSignal(signal)) throw abortedError();

    const dir = this.downloadDir;
    const finalPath = this.downloadPathFor(manifest.asset);
    const partPath = finalPath + '.part';
    const total = manifest.size;

    try {
      await fsp.mkdir(dir, { recursive: true });
    } catch (err) {
      throw storageError(err);
    }

    // ---- 1. 复用校验：仅普通文件 + 大小一致 + SHA-256 一致才复用 -------------------------
    let existing = null;
    try {
      existing = await fsp.lstat(finalPath);
    } catch (err) {
      if (!err || err.code !== 'ENOENT') existing = null;
    }
    if (existing) {
      if (existing.isDirectory()) {
        throw new UpdaterError('更新下载目录中存在与安装包同名的文件夹，无法保存安装包', 'STORAGE_ERROR');
      }
      if (existing.isFile() && existing.size === total) {
        emit({ phase: 'verify', loaded: total, total, percent: 100, reused: true });
        let digest = null;
        try {
          digest = await sha256File(finalPath);
        } catch {
          digest = null;
        }
        if (digest === manifest.sha256) {
          if (isAbortedSignal(signal)) throw abortedError();
          await removeFileBestEffort(partPath); // 清理上次崩溃遗留的 .part
          emit({ phase: 'done', loaded: total, total, percent: 100, reused: true });
          return {
            path: finalPath,
            filePath: finalPath,
            fileName: manifest.asset,
            version: manifest.version,
            size: total,
            sha256: manifest.sha256,
            reused: true
          };
        }
        if (isAbortedSignal(signal)) throw abortedError();
        // 哈希不符：视为损坏/被篡改的旧文件，下面删除后重新下载
      }
      // 非普通文件（符号链接等）或大小/哈希不符：移除，避免复用或 rename 失败。
      // 删除失败时交给后续 rename 兜底并报告 STORAGE_ERROR。
      await removeFileBestEffort(finalPath);
    }

    // ---- 2. 下载到 .part → 校验 → 原子 rename -------------------------------------------
    let response = null;
    let handle = null;
    let createdPart = false;
    let committed = false;
    const ctx = createAbortContext(signal);
    try {
      if (ctx.isAborted()) throw abortedError();
      ctx.setTimer(this.timeoutMs, 'request');
      const fetched = await this._fetchFollowing(ctx, assetUrl, {
        headers: downloadHeaders(),
        validateUrl: (candidate) =>
          isAllowedDownloadUrl(
            candidate,
            releaseTag !== undefined
              ? { assetName: manifest.asset, tag: releaseTag }
              : { assetName: manifest.asset }
          ),
        allowRedirects: true,
        maxRedirects: this.maxRedirects
      });
      response = fetched.response;

      const status = responseStatus(response);
      if (!isResponseOk(response)) {
        cancelResponseBody(response);
        throw new UpdaterError(
          '下载安装包失败（HTTP ' + (status || '未知') + '），请稍后重试',
          'HTTP_ERROR',
          { status }
        );
      }

      // 若服务端声明了未压缩的 Content-Length，必须与清单一致（可提前失败，不创建 .part）。
      const lengthHeader = getHeader(response, 'content-length');
      const encoding = (getHeader(response, 'content-encoding') || '').toLowerCase();
      if (lengthHeader && /^\d+$/.test(lengthHeader.trim()) && (!encoding || encoding === 'identity')) {
        const announced = Number(lengthHeader.trim());
        if (Number.isSafeInteger(announced) && announced !== total) {
          cancelResponseBody(response);
          throw new UpdaterError('安装包大小与更新清单不一致，已取消下载', 'SIZE_MISMATCH', {
            expectedSize: total,
            actualSize: announced
          });
        }
      }

      // 先清理陈旧 .part，再以 'wx' 独占创建（不跟随同名符号链接）。
      await removeFileBestEffort(partPath);
      try {
        handle = await fsp.open(partPath, 'wx', 0o600);
        createdPart = true;
      } catch (err) {
        cancelResponseBody(response);
        throw storageError(err);
      }

      ctx.setTimer(this.stallTimeoutMs, 'stall');
      emit({ phase: 'download', loaded: 0, total, percent: 0, reused: false });

      let loaded = 0;
      try {
        for await (const chunk of responseChunks(response, ctx)) {
          if (ctx.isAborted()) throw abortedError();
          if (ctx.timedOut()) throw timeoutError(ctx.timedOutKind());
          loaded += chunk.length;
          if (loaded > total) {
            throw new UpdaterError('安装包大小与更新清单不一致，已取消下载', 'SIZE_MISMATCH', {
              expectedSize: total,
              actualSize: loaded
            });
          }
          await writeAll(handle, chunk);
          ctx.setTimer(this.stallTimeoutMs, 'stall');
          const percent = Math.min(100, Math.floor((loaded / total) * 100));
          emit({ phase: 'download', loaded, total, percent, reused: false });
        }
      } catch (err) {
        if (err instanceof UpdaterError) throw err;
        if (ctx.isAborted()) throw abortedError();
        if (ctx.timedOut()) throw timeoutError(ctx.timedOutKind());
        throw new UpdaterError('下载安装包时网络连接中断，请检查网络后重试', 'NETWORK');
      }
      if (ctx.isAborted()) throw abortedError();
      if (ctx.timedOut()) throw timeoutError(ctx.timedOutKind());
      if (loaded !== total) {
        throw new UpdaterError('安装包大小与更新清单不一致，已取消下载', 'SIZE_MISMATCH', {
          expectedSize: total,
          actualSize: loaded
        });
      }
      ctx.clearTimer();

      // 落盘完成：fsync（不支持则忽略）并关闭句柄；关闭失败按存储错误处理。
      try {
        await handle.sync();
      } catch {
        /* 某些文件系统不支持 fsync，忽略 */
      }
      const closingHandle = handle;
      handle = null;
      try {
        await closingHandle.close();
      } catch (err) {
        throw storageError(err);
      }

      emit({ phase: 'verify', loaded: total, total, percent: 100, reused: false });

      // ---- 3. 回读校验：大小 + SHA-256 ---------------------------------------------------
      let actualSize;
      try {
        actualSize = (await fsp.stat(partPath)).size;
      } catch (err) {
        throw storageError(err);
      }
      if (actualSize !== total) {
        throw new UpdaterError('安装包大小与更新清单不一致，已取消下载', 'SIZE_MISMATCH', {
          expectedSize: total,
          actualSize
        });
      }
      let digest;
      try {
        digest = await sha256File(partPath);
      } catch (err) {
        throw storageError(err);
      }
      if (isAbortedSignal(signal)) throw abortedError();
      if (digest !== manifest.sha256) {
        throw new UpdaterError('安装包校验失败：SHA-256 与更新清单不一致，已丢弃下载文件', 'HASH_MISMATCH', {
          expectedSha256: manifest.sha256,
          actualSha256: digest
        });
      }

      // ---- 4. 原子替换最终文件 -------------------------------------------------------------
      try {
        await moveIntoPlace(partPath, finalPath);
      } catch (err) {
        throw storageError(err);
      }
      committed = true;
      emit({ phase: 'done', loaded: total, total, percent: 100, reused: false });
      return {
        path: finalPath,
        filePath: finalPath,
        fileName: manifest.asset,
        version: manifest.version,
        size: total,
        sha256: manifest.sha256,
        reused: false
      };
    } catch (err) {
      if (response) cancelResponseBody(response);
      if (err instanceof UpdaterError) throw err;
      throw new UpdaterError('下载更新失败，请稍后重试', 'NETWORK');
    } finally {
      ctx.dispose();
      if (handle) {
        try {
          await handle.close();
        } catch {
          /* 忽略 */
        }
      }
      if (createdPart && !committed) {
        try {
          await fsp.unlink(partPath);
        } catch {
          /* 清理失败不覆盖原始错误 */
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 导出
// ---------------------------------------------------------------------------

module.exports = {
  // 类与错误
  Updater,
  UpdaterError,
  // 常量
  GITHUB_OWNER,
  GITHUB_NAME,
  GITHUB_REPO,
  RELEASES_LATEST_URL,
  MANIFEST_ASSET_NAME,
  ALLOWED_DOWNLOAD_HOSTS,
  DEFAULT_DOWNLOAD_DIR,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_STALL_TIMEOUT_MS,
  MAX_MANIFEST_BYTES,
  MAX_RELEASE_BYTES,
  MAX_INSTALLER_BYTES,
  MAX_NOTES_LENGTH,
  MAX_REDIRECTS,
  ERROR_CODES,
  // 纯函数辅助（便于独立测试 / 复用 / IPC 层做前置校验）
  parseVersion,
  compareVersions,
  isAllowedApiUrl,
  isAllowedDownloadUrl,
  isSafeAssetName,
  sanitizeAssetName,
  validateManifest,
  sha256File
};

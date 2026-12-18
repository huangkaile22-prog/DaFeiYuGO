'use strict';

// v0.7：GitHub Releases 更新后端单测。
// 全部通过注入的 mock fetch 完成，不访问真实网络；下载只写系统临时目录并在结束时清理。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');

const updaterModule = require('../../src/main/updater.js');
const {
  Updater,
  UpdaterError,
  GITHUB_REPO,
  RELEASES_LATEST_URL,
  MANIFEST_ASSET_NAME,
  ALLOWED_DOWNLOAD_HOSTS,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_STALL_TIMEOUT_MS,
  ERROR_CODES,
  parseVersion,
  compareVersions,
  isAllowedApiUrl,
  isAllowedDownloadUrl,
  isSafeAssetName,
  sanitizeAssetName,
  validateManifest,
  sha256File
} = updaterModule;

// ---------------------------------------------------------------------------
// 测试夹具与辅助
// ---------------------------------------------------------------------------

const CURRENT = '0.6.1';
const NEW_VERSION = '0.7.0';
const TAG = 'v0.7.0';
const ASSET_NAME = 'DaFeiYuGO-0.7.0-setup.exe';
const BASE_DOWNLOAD = 'https://github.com/' + GITHUB_REPO + '/releases/download/' + TAG;
const MANIFEST_URL = BASE_DOWNLOAD + '/update.json';
const INSTALLER_URL = BASE_DOWNLOAD + '/' + ASSET_NAME;
// 模拟 GitHub 302 后的签名 CDN 地址；这些 query 串绝不应出现在结果或错误信息里。
const CDN_MANIFEST_URL =
  'https://objects.githubusercontent.com/github-production-release-asset-2e65be/111/222?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=MANIFEST-SIGNATURE-SECRET&se=2099-01-01';
const CDN_INSTALLER_URL =
  'https://release-assets.githubusercontent.com/github-production-release-asset/333/444?X-Amz-Signature=INSTALLER-SIGNATURE-SECRET&se=2099-01-01';

const PAYLOAD = Buffer.alloc(24 * 1024 + 37);
for (let i = 0; i < PAYLOAD.length; i++) PAYLOAD[i] = (i * 31 + 7) & 0xff;
const PAYLOAD_SHA = sha256Hex(PAYLOAD);

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** 给响应定义一个与实际请求一致的 url（mock fetch 也会默认补上）。 */
function atUrl(response, url) {
  Object.defineProperty(response, 'url', { value: url, configurable: true, enumerable: true });
  return response;
}

function jsonResponse(value, options = {}) {
  const body = typeof value === 'string' ? value : JSON.stringify(value);
  const response = new Response(body, {
    status: options.status === undefined ? 200 : options.status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...(options.headers || {}) }
  });
  return options.url ? atUrl(response, options.url) : response;
}

function bytesResponse(buffer, options = {}) {
  const response = new Response(buffer, {
    status: options.status === undefined ? 200 : options.status,
    headers: { 'content-type': 'application/octet-stream', ...(options.headers || {}) }
  });
  return options.url ? atUrl(response, options.url) : response;
}

function redirectResponse(location, options = {}) {
  const headers = location === undefined ? {} : { location };
  const response = new Response(null, {
    status: options.status === undefined ? 302 : options.status,
    headers
  });
  return options.url ? atUrl(response, options.url) : response;
}

function webStreamOf(chunks) {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new Uint8Array(chunk));
      controller.close();
    }
  });
}

function streamResponse(chunks, options = {}) {
  const response = new Response(webStreamOf(chunks), {
    status: options.status === undefined ? 200 : options.status,
    headers: { 'content-type': 'application/octet-stream', ...(options.headers || {}) }
  });
  return options.url ? atUrl(response, options.url) : response;
}

/** 先发一个分块，然后永不 close（用于取消 / 流超时测试）。 */
function hangingStreamResponse(initialChunks) {
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of initialChunks) controller.enqueue(new Uint8Array(chunk));
    }
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'application/octet-stream' } });
}

/** pull 驱动：等 gate 放行后再发出下一块（用于并发下载测试）。 */
function gatedStreamResponse(chunks, gate) {
  let index = 0;
  const stream = new ReadableStream({
    async pull(controller) {
      await gate.promise;
      if (index < chunks.length) controller.enqueue(new Uint8Array(chunks[index++]));
      else controller.close();
    }
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'application/octet-stream' } });
}

/**
 * 构造 mock fetch：handlers 以请求 URL 为 key，值为 Response/Response-like 或 (call)=>响应。
 * 自动记录每次调用，并在响应 url 为空时补成请求 URL（模拟真实 fetch 行为；测试显式设置的 url 保留）。
 */
function makeMockFetch(handlers) {
  const calls = [];
  async function fetchImpl(url, init = {}) {
    const key = String(url);
    const call = {
      url: key,
      init,
      method: init.method,
      headers: init.headers || {},
      redirect: init.redirect,
      signal: init.signal
    };
    calls.push(call);
    let handler;
    if (Object.prototype.hasOwnProperty.call(handlers, key)) handler = handlers[key];
    else if (Object.prototype.hasOwnProperty.call(handlers, '*')) handler = handlers['*'];
    if (!handler) throw new Error('mock fetch: unexpected URL in test');
    const out = typeof handler === 'function' ? await handler(call) : handler;
    if (out instanceof Error) throw out;
    if (out && typeof out === 'object' && typeof out.url === 'string' && out.url === '') {
      try {
        atUrl(out, key);
      } catch {
        /* 冻结对象等：忽略 */
      }
    }
    return out;
  }
  fetchImpl.calls = calls;
  return fetchImpl;
}

/** 生成一个默认合法的 Release 夹具（可覆盖任意字段）。 */
function makeFixture(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const version = opts.version === undefined ? NEW_VERSION : opts.version;
  const tag = opts.tag === undefined ? 'v' + version : opts.tag;
  const payload = opts.payload === undefined ? PAYLOAD : opts.payload;
  const assetName = opts.assetName === undefined ? 'DaFeiYuGO-' + version + '-setup.exe' : opts.assetName;
  const manifest =
    opts.manifest !== undefined
      ? opts.manifest
      : {
          version,
          asset: assetName,
          sha256: sha256Hex(payload),
          size: payload.length,
          notes: '本版本修复了若干问题，并新增自动更新。'
        };
  const manifestBuf = Buffer.isBuffer(manifest)
    ? manifest
    : Buffer.from(typeof manifest === 'string' ? manifest : JSON.stringify(manifest), 'utf8');
  const baseUrl = 'https://github.com/' + GITHUB_REPO + '/releases/download/' + tag;
  const manifestUrl = opts.manifestUrl === undefined ? baseUrl + '/update.json' : opts.manifestUrl;
  const installerUrl = opts.installerUrl === undefined ? baseUrl + '/' + assetName : opts.installerUrl;
  const assets = [];
  if (opts.includeManifestAsset !== false) {
    assets.push({
      name: 'update.json',
      size: opts.manifestAssetSize === undefined ? manifestBuf.length : opts.manifestAssetSize,
      browser_download_url: manifestUrl,
      content_type: 'application/json'
    });
  }
  if (opts.includeInstallerAsset !== false) {
    const installerAsset = {
      name: opts.releaseAssetName === undefined ? assetName : opts.releaseAssetName,
      size: opts.installerAssetSize === undefined ? payload.length : opts.installerAssetSize,
      browser_download_url: installerUrl,
      content_type: 'application/octet-stream'
    };
    if (opts.digest !== undefined) installerAsset.digest = opts.digest;
    assets.push(installerAsset);
  }
  if (Array.isArray(opts.extraAssets)) assets.push(...opts.extraAssets);
  const release = {
    tag_name: tag,
    name: '大肥鱼GO ' + tag,
    draft: opts.draft === true,
    prerelease: opts.prerelease === true,
    published_at: '2026-12-18T10:00:00Z',
    html_url: 'https://github.com/' + GITHUB_REPO + '/releases/tag/' + tag,
    body: opts.body === undefined ? '发布说明：本次更新带来多项改进。' : opts.body,
    assets
  };
  if (opts.release && typeof opts.release === 'object') Object.assign(release, opts.release);
  return { version, tag, payload, assetName, manifest, manifestBuf, manifestUrl, installerUrl, release };
}

/** 用标准路由（API → 清单 → 安装包）构造 mock fetch。 */
function standardFetch(fixture, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const handlers = {};
  // 默认用工厂函数：真实 fetch 每次都会返回新的 Response，重复 checkForUpdate 才能复用 mock。
  handlers[RELEASES_LATEST_URL] =
    opts.apiResponse === undefined ? () => jsonResponse(fixture.release) : opts.apiResponse;
  if (fixture.manifestUrl) {
    handlers[fixture.manifestUrl] =
      opts.manifestResponse === undefined ? () => bytesResponse(fixture.manifestBuf) : opts.manifestResponse;
  }
  if (fixture.installerUrl) {
    handlers[fixture.installerUrl] =
      opts.installerResponse === undefined ? () => bytesResponse(fixture.payload) : opts.installerResponse;
  }
  return makeMockFetch(handlers);
}

function makeUpdater(fetchImpl, downloadDir, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  return new Updater({
    currentVersion: opts.currentVersion === undefined ? CURRENT : opts.currentVersion,
    downloadDir,
    fetchImpl,
    timeoutMs: opts.timeoutMs === undefined ? 3000 : opts.timeoutMs,
    stallTimeoutMs: opts.stallTimeoutMs === undefined ? 3000 : opts.stallTimeoutMs,
    allowPrerelease: opts.allowPrerelease === true,
    maxRedirects: opts.maxRedirects
  });
}

async function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dafeiyu-updater-'));
  try {
    return await fn(dir);
  } finally {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 25 });
    } catch {
      /* 清理失败不影响测试结论 */
    }
  }
}

/** 断言 promise 以指定 code 的 UpdaterError 拒绝，并返回该错误。 */
async function rejectsWith(promise, code) {
  let caught = null;
  try {
    await promise;
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, '应当抛出 UpdaterError（code=' + code + '），但操作成功了');
  assert.ok(caught instanceof UpdaterError, '应抛出 UpdaterError，实际为: ' + caught.name + ': ' + caught.message);
  assert.equal(caught.code, code, '错误 code 不符（message: ' + caught.message + '）');
  return caught;
}

/** 断言错误对象（message + 可枚举字段）不含指定敏感片段，且未挂带原始信息的 cause。 */
function assertSanitized(err, needles) {
  const text = String(err.message) + ' ' + JSON.stringify(err);
  for (const needle of needles) {
    assert.ok(!text.includes(needle), '错误信息不应包含 "' + needle + '": ' + text);
  }
  assert.equal(err.cause, undefined, '不应把底层异常挂到 cause（可能带 URL/密钥）');
}

/** 用标准夹具检查一个应当失败的 checkForUpdate，并返回 {err, fetchImpl}。 */
async function expectCheckError(fixture, expectedCode, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const fetchImpl = standardFetch(fixture, opts.fetchOptions || {});
  const updater = makeUpdater(fetchImpl, undefined, opts.updaterOptions || {});
  const err = await rejectsWith(updater.checkForUpdate(), expectedCode);
  return { err, fetchImpl };
}

// ---------------------------------------------------------------------------
// 1. 常量、错误类型、SemVer、URL / 文件名 / 清单校验
// ---------------------------------------------------------------------------

test('常量与错误类型：仓库、固定 API 地址、白名单、默认值与 ERROR_CODES 导出完整', () => {
  assert.equal(GITHUB_REPO, 'huangkaile22-prog/DaFeiYuGO');
  assert.equal(
    RELEASES_LATEST_URL,
    'https://api.github.com/repos/huangkaile22-prog/DaFeiYuGO/releases/latest'
  );
  assert.equal(MANIFEST_ASSET_NAME, 'update.json');
  assert.ok(Object.isFrozen(ALLOWED_DOWNLOAD_HOSTS));
  for (const host of [
    'github.com',
    'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
    'github-releases.githubusercontent.com'
  ]) {
    assert.ok(ALLOWED_DOWNLOAD_HOSTS.includes(host), '缺少允许域名: ' + host);
  }
  assert.ok(Object.isFrozen(ERROR_CODES));
  for (const code of [
    'INVALID_ARGUMENT',
    'INVALID_VERSION',
    'NO_FETCH',
    'ABORTED',
    'TIMEOUT',
    'NETWORK',
    'HTTP_ERROR',
    'RATE_LIMITED',
    'NO_RELEASE',
    'REDIRECT_NOT_ALLOWED',
    'TOO_MANY_REDIRECTS',
    'BAD_REDIRECT',
    'BAD_RESPONSE',
    'RESPONSE_TOO_LARGE',
    'BAD_RELEASE',
    'MANIFEST_MISSING',
    'BAD_MANIFEST',
    'VERSION_MISMATCH',
    'ASSET_NOT_FOUND',
    'ASSET_MISMATCH',
    'UNSAFE_URL',
    'UNSAFE_ASSET_NAME',
    'NO_UPDATE',
    'DOWNGRADE',
    'BAD_DOWNLOAD_RESULT',
    'DOWNLOAD_IN_PROGRESS',
    'SIZE_MISMATCH',
    'HASH_MISMATCH',
    'STORAGE_ERROR'
  ]) {
    assert.equal(ERROR_CODES[code], code, 'ERROR_CODES 缺少或值不一致: ' + code);
  }
  assert.equal(DEFAULT_TIMEOUT_MS, 15000);
  assert.equal(DEFAULT_STALL_TIMEOUT_MS, 60000);
  assert.equal(typeof updaterModule.DEFAULT_DOWNLOAD_DIR, 'string');
  assert.ok(updaterModule.DEFAULT_DOWNLOAD_DIR.length > 0);
  assert.equal(typeof updaterModule.sha256File, 'function');
  assert.equal(typeof updaterModule.Updater, 'function');

  const err = new UpdaterError('测试错误', 'NETWORK', { status: 503, ignored: undefined });
  assert.ok(err instanceof Error);
  assert.ok(err instanceof UpdaterError);
  assert.equal(err.name, 'UpdaterError');
  assert.equal(err.code, 'NETWORK');
  assert.equal(err.message, '测试错误');
  assert.equal(err.status, 503);
  assert.equal(Object.prototype.hasOwnProperty.call(err, 'ignored'), false);
  assert.equal(UpdaterError.CODES, ERROR_CODES);
});

test('semver：parseVersion 严格校验；compareVersions 按 SemVer 2.0.0 优先级比较且忽略 build', () => {
  const parsed = parseVersion('1.2.3-alpha.1+build.5');
  assert.deepEqual(parsed, {
    raw: '1.2.3-alpha.1+build.5',
    major: 1,
    minor: 2,
    patch: 3,
    prerelease: ['alpha', '1'],
    build: ['build', '5']
  });
  assert.deepEqual(parseVersion('0.6.1'), {
    raw: '0.6.1',
    major: 0,
    minor: 6,
    patch: 1,
    prerelease: [],
    build: []
  });
  assert.deepEqual(parseVersion('1.0.0-0.3.7'), {
    raw: '1.0.0-0.3.7',
    major: 1,
    minor: 0,
    patch: 0,
    prerelease: ['0', '3', '7'],
    build: []
  });

  const invalidVersions = [
    '',
    '1',
    '1.2',
    'v1.2.3',
    '01.2.3',
    '1.02.3',
    '1.2.03',
    '1.2.3-',
    '1.2.3+',
    '1.2.3-01',
    '1.2.3.4',
    ' 1.2.3',
    '1.2.3 ',
    '1.2.3\n',
    '9'.repeat(70) + '.0.0',
    null,
    undefined,
    123,
    {},
    ['1.0.0']
  ];
  for (const bad of invalidVersions) {
    assert.equal(parseVersion(bad), null, '应判为无效版本: ' + String(bad).slice(0, 40));
  }

  // SemVer 官方预发布优先级链：alpha < alpha.1 < alpha.beta < beta < beta.2 < beta.11 < rc.1 < 正式版
  const ordered = [
    '1.0.0-alpha',
    '1.0.0-alpha.1',
    '1.0.0-alpha.beta',
    '1.0.0-beta',
    '1.0.0-beta.2',
    '1.0.0-beta.11',
    '1.0.0-rc.1',
    '1.0.0'
  ];
  for (let i = 0; i < ordered.length - 1; i++) {
    assert.equal(compareVersions(ordered[i], ordered[i + 1]), -1, ordered[i] + ' 应 < ' + ordered[i + 1]);
    assert.equal(compareVersions(ordered[i + 1], ordered[i]), 1, ordered[i + 1] + ' 应 > ' + ordered[i]);
    assert.equal(compareVersions(ordered[i], ordered[i]), 0);
    assert.equal(compareVersions(ordered[i + 1], ordered[i + 1]), 0);
  }
  assert.equal(compareVersions('1.0.0-1', '1.0.0-alpha'), -1, '数字标识符 < 字母数字标识符');
  assert.equal(compareVersions('1.0.0-alpha', '1.0.0-alpha.1'), -1, '标识符更少者优先级更低');
  assert.equal(compareVersions('0.7.0', '0.6.1'), 1);
  assert.equal(compareVersions('0.10.0', '0.9.9'), 1);
  assert.equal(compareVersions('1.0.0+build1', '1.0.0+build2'), 0, 'build metadata 不参与优先级');
  assert.equal(compareVersions('1.0.0', '1.0.0-rc.1'), 1);
  assert.equal(compareVersions('0.7.0-beta.2', '0.7.0'), -1);

  assert.throws(
    () => compareVersions('1.0', '1.0.0'),
    (err) => err instanceof UpdaterError && err.code === 'INVALID_VERSION'
  );
  assert.throws(
    () => compareVersions('1.0.0', 'v1.0.0'),
    (err) => err instanceof UpdaterError && err.code === 'INVALID_VERSION'
  );
});

test('URL 白名单：API 仅精确地址；下载仅本仓库 Release 资产地址 + 官方 CDN', () => {
  // ---- API ----
  assert.equal(isAllowedApiUrl(RELEASES_LATEST_URL), true);
  assert.equal(isAllowedApiUrl(new URL(RELEASES_LATEST_URL)), true);
  for (const bad of [
    'http://api.github.com/repos/huangkaile22-prog/DaFeiYuGO/releases/latest',
    'https://api.github.com/repos/huangkaile22-prog/DaFeiYuGO/releases/latest?per_page=1',
    'https://api.github.com/repos/huangkaile22-prog/DaFeiYuGO/releases/latest#x',
    'https://api.github.com/repos/huangkaile22-prog/DaFeiYuGO/releases/latest/',
    'https://api.github.com/repos/huangkaile22-prog/DaFeiYuGO/releases',
    'https://api.github.com/repos/other/DaFeiYuGO/releases/latest',
    'https://api.github.com/repos/huangkaile22-prog/Other/releases/latest',
    'https://user:pass@api.github.com/repos/huangkaile22-prog/DaFeiYuGO/releases/latest',
    'https://api.github.com:8443/repos/huangkaile22-prog/DaFeiYuGO/releases/latest',
    'https://api.github.com.evil.example/repos/huangkaile22-prog/DaFeiYuGO/releases/latest',
    'https://evil.example/https://api.github.com/repos/huangkaile22-prog/DaFeiYuGO/releases/latest',
    'not a url',
    '',
    null,
    undefined,
    42
  ]) {
    assert.equal(isAllowedApiUrl(bad), false, 'API 应拒绝: ' + String(bad));
  }

  // ---- 下载：允许 ----
  assert.equal(isAllowedDownloadUrl(INSTALLER_URL), true);
  assert.equal(isAllowedDownloadUrl(INSTALLER_URL, { assetName: ASSET_NAME, tag: TAG }), true);
  assert.equal(isAllowedDownloadUrl(MANIFEST_URL, { assetName: 'update.json', tag: TAG }), true);
  assert.equal(isAllowedDownloadUrl(CDN_MANIFEST_URL), true);
  assert.equal(isAllowedDownloadUrl(CDN_INSTALLER_URL, { assetName: ASSET_NAME, tag: TAG }), true);
  assert.equal(
    isAllowedDownloadUrl('https://github-releases.githubusercontent.com/gh-release-assets/abc?signature=x'),
    true
  );
  // owner/repo 大小写不敏感（GitHub 行为），host 由 URL 解析器归一化
  assert.equal(
    isAllowedDownloadUrl(
      'https://GITHUB.COM/HUANGKAILE22-PROG/DAFEIYUGO/releases/download/v0.7.0/' + ASSET_NAME
    ),
    true
  );
  // 指定 assetName/tag 时必须精确匹配
  assert.equal(isAllowedDownloadUrl(INSTALLER_URL, { assetName: 'Other.exe' }), false);
  assert.equal(isAllowedDownloadUrl(INSTALLER_URL, { assetName: ASSET_NAME, tag: 'v0.7.1' }), false);
  assert.equal(isAllowedDownloadUrl(MANIFEST_URL, { assetName: ASSET_NAME }), false);

  // ---- 下载：拒绝 ----
  const badDownloadUrls = [
    INSTALLER_URL.replace('https://', 'http://'),
    INSTALLER_URL + '?token=abc',
    INSTALLER_URL + '#fragment',
    'https://evil.example/' + ASSET_NAME,
    'https://github.com.evil.example/huangkaile22-prog/DaFeiYuGO/releases/download/v0.7.0/' + ASSET_NAME,
    'https://github.com./huangkaile22-prog/DaFeiYuGO/releases/download/v0.7.0/' + ASSET_NAME,
    'https://github.com/attacker/DaFeiYuGO/releases/download/v0.7.0/' + ASSET_NAME,
    'https://github.com/huangkaile22-prog/Other/releases/download/v0.7.0/' + ASSET_NAME,
    'https://github.com/huangkaile22-prog/DaFeiYuGO/releases/latest/' + ASSET_NAME,
    'https://github.com/huangkaile22-prog/DaFeiYuGO/releases/download/v0.7.0/' +
      encodeURIComponent('../evil.exe'),
    'https://github.com/huangkaile22-prog/DaFeiYuGO/releases/download/v0.7.0/a/b.exe',
    'https://github.com/huangkaile22-prog/DaFeiYuGO/releases/download/v0.7.0/',
    'https://github.com@evil.example/huangkaile22-prog/DaFeiYuGO/releases/download/v0.7.0/' + ASSET_NAME,
    'https://user:pass@github.com/huangkaile22-prog/DaFeiYuGO/releases/download/v0.7.0/' + ASSET_NAME,
    'https://github.com:8443/huangkaile22-prog/DaFeiYuGO/releases/download/v0.7.0/' + ASSET_NAME,
    'https://raw.githubusercontent.com/huangkaile22-prog/DaFeiYuGO/main/' + ASSET_NAME,
    'https://api.github.com/repos/huangkaile22-prog/DaFeiYuGO/releases/assets/123',
    'https://objects.githubusercontent.com/',
    'https://objects.githubusercontent.com:444/github-production-release-asset/x',
    'https://user@objects.githubusercontent.com/github-production-release-asset/x',
    'https://objects.githubusercontent.com.evil.example/github-production-release-asset/x',
    'https://objects.githubusercontent.com/' + 'a'.repeat(4100),
    'ftp://github.com/huangkaile22-prog/DaFeiYuGO/releases/download/v0.7.0/' + ASSET_NAME,
    'javascript:alert(1)',
    'not a url',
    '',
    null,
    undefined
  ];
  for (const bad of badDownloadUrls) {
    assert.equal(isAllowedDownloadUrl(bad), false, '下载地址应拒绝: ' + String(bad).slice(0, 120));
  }
  // 非法 assetName/tag 选项直接拒绝
  assert.equal(isAllowedDownloadUrl(INSTALLER_URL, { assetName: '../evil.exe' }), false);
  assert.equal(isAllowedDownloadUrl(INSTALLER_URL, { tag: '../v0.7.0' }), false);
  assert.equal(isAllowedDownloadUrl(INSTALLER_URL, { assetName: 'a/b.exe', tag: TAG }), false);
});

test('资产名安全校验：只允许单层安全 .exe；downloadPathFor 不会逃出下载目录', () => {
  const goodNames = [
    ASSET_NAME,
    'a.exe',
    'A.EXE',
    'DaFeiYuGO-0.7.0-beta.1+build.5-setup.exe',
    'App_1.2.3.exe',
    'a'.repeat(176) + '.exe' // 180 字符边界
  ];
  for (const name of goodNames) {
    assert.equal(isSafeAssetName(name), true, '应允许: ' + name);
    assert.equal(sanitizeAssetName(name), name);
  }

  const badNames = [
    '',
    null,
    undefined,
    123,
    '../../evil.exe',
    '..\\evil.exe',
    'sub/dir.exe',
    'sub\\dir.exe',
    'C:\\evil.exe',
    'C:evil.exe',
    '/evil.exe',
    '\\\\server\\share\\evil.exe',
    '.hidden.exe',
    '..evil.exe',
    'evil..exe',
    'evil.exe ',
    ' evil.exe',
    'evil.exe.',
    'evil exe.exe',
    'evil.exe:ads',
    'evil.exe::$DATA',
    'evil<script>.exe',
    'evil.exe;rm',
    '中文.exe',
    'evil\u0000.exe',
    'evil\n.exe',
    'evil.msi',
    'evil.exe.zip',
    'evil.zip',
    'update.json',
    'CON.exe',
    'con.exe',
    'PRN.exe',
    'AUX.exe',
    'NUL.exe',
    'COM1.exe',
    'COM9.exe',
    'LPT1.exe',
    'LPT9.exe',
    'CON.backup.exe',
    'a'.repeat(177) + '.exe' // 181 字符，超长
  ];
  for (const name of badNames) {
    assert.equal(isSafeAssetName(name), false, '应拒绝: ' + String(name).slice(0, 60));
    assert.throws(
      () => sanitizeAssetName(name),
      (err) => err instanceof UpdaterError && err.code === 'UNSAFE_ASSET_NAME',
      'sanitizeAssetName 应抛 UNSAFE_ASSET_NAME: ' + String(name).slice(0, 60)
    );
  }

  const dir = path.join(os.tmpdir(), 'dafeiyu-updater-path-check');
  const updater = new Updater({ currentVersion: '0.6.1', downloadDir: dir });
  assert.equal(updater.downloadPathFor(ASSET_NAME), path.resolve(dir, ASSET_NAME));
  assert.throws(
    () => updater.downloadPathFor('../evil.exe'),
    (err) => err instanceof UpdaterError && err.code === 'UNSAFE_ASSET_NAME'
  );
  assert.throws(
    () => updater.downloadPathFor('nested/evil.exe'),
    (err) => err instanceof UpdaterError && err.code === 'UNSAFE_ASSET_NAME'
  );
});

test('validateManifest：合法清单归一化（sha 小写、notes 换行清理、版本可带 v、expectedVersion 校验）', () => {
  const digest = 'A'.repeat(64);
  const normalized = validateManifest({
    version: '0.7.0',
    asset: ASSET_NAME,
    sha256: digest,
    size: 12345,
    notes: '  第一行\r\n第二行\r第三行\u0000\u0007  '
  });
  assert.deepEqual(normalized, {
    version: '0.7.0',
    asset: ASSET_NAME,
    sha256: 'a'.repeat(64),
    size: 12345,
    notes: '第一行\n第二行\n第三行'
  });
  // 可选 notes：缺省 / null → ''
  assert.equal(
    validateManifest({ version: '0.7.0', asset: ASSET_NAME, sha256: 'b'.repeat(64), size: 1 }).notes,
    ''
  );
  assert.equal(
    validateManifest({ version: '0.7.0', asset: ASSET_NAME, sha256: 'b'.repeat(64), size: 1, notes: null }).notes,
    ''
  );
  // version 接受 v 前缀并归一化为裸版本；expectedVersion 同理
  assert.equal(
    validateManifest({ version: 'v0.7.0', asset: ASSET_NAME, sha256: 'b'.repeat(64), size: 1 }).version,
    '0.7.0'
  );
  assert.equal(
    validateManifest(
      { version: '0.7.0-beta.1', asset: ASSET_NAME, sha256: 'b'.repeat(64), size: 1 },
      { expectedVersion: 'v0.7.0-beta.1' }
    ).version,
    '0.7.0-beta.1'
  );
  // 边界值：size 上限、notes 长度上限可接受
  assert.equal(
    validateManifest({
      version: '0.7.0',
      asset: ASSET_NAME,
      sha256: 'b'.repeat(64),
      size: updaterModule.MAX_INSTALLER_BYTES
    }).size,
    updaterModule.MAX_INSTALLER_BYTES
  );
  assert.equal(
    validateManifest({
      version: '0.7.0',
      asset: ASSET_NAME,
      sha256: 'b'.repeat(64),
      size: 1,
      notes: 'x'.repeat(updaterModule.MAX_NOTES_LENGTH)
    }).notes.length,
    updaterModule.MAX_NOTES_LENGTH
  );
  assert.equal(validateManifest({ version: '0.7.0', asset: ASSET_NAME, sha256: 'b'.repeat(64), size: 1 }, {}).asset, ASSET_NAME);
});

test('validateManifest：非法 schema / 不安全路径 / 超大 size / 版本不一致均以明确 code 拒绝', () => {
  const base = {
    version: '0.7.0',
    asset: ASSET_NAME,
    sha256: 'a'.repeat(64),
    size: 100
  };
  const cases = [
    { name: 'null', input: null, code: 'BAD_MANIFEST' },
    { name: '数组', input: [], code: 'BAD_MANIFEST' },
    { name: '缺少 version', input: { ...base, version: undefined }, code: 'BAD_MANIFEST' },
    { name: 'version 非语义化', input: { ...base, version: '1.2' }, code: 'BAD_MANIFEST' },
    { name: 'version 带非法前缀', input: { ...base, version: 'release-0.7.0' }, code: 'BAD_MANIFEST' },
    { name: '缺少 asset', input: { ...base, asset: undefined }, code: 'BAD_MANIFEST' },
    { name: 'asset 路径穿越', input: { ...base, asset: '../evil.exe' }, code: 'UNSAFE_ASSET_NAME' },
    { name: 'asset 子目录', input: { ...base, asset: 'sub/dir.exe' }, code: 'UNSAFE_ASSET_NAME' },
    { name: 'asset 盘符', input: { ...base, asset: 'C:\\evil.exe' }, code: 'UNSAFE_ASSET_NAME' },
    { name: 'asset 保留名', input: { ...base, asset: 'CON.exe' }, code: 'UNSAFE_ASSET_NAME' },
    { name: 'asset 非 exe', input: { ...base, asset: 'evil.msi' }, code: 'UNSAFE_ASSET_NAME' },
    { name: 'asset 为 update.json', input: { ...base, asset: 'update.json' }, code: 'UNSAFE_ASSET_NAME' },
    { name: 'sha256 太短', input: { ...base, sha256: 'abc' }, code: 'BAD_MANIFEST' },
    { name: 'sha256 非 hex', input: { ...base, sha256: 'g'.repeat(64) }, code: 'BAD_MANIFEST' },
    { name: 'sha256 非字符串', input: { ...base, sha256: 123 }, code: 'BAD_MANIFEST' },
    { name: 'size = 0', input: { ...base, size: 0 }, code: 'BAD_MANIFEST' },
    { name: 'size 负数', input: { ...base, size: -1 }, code: 'BAD_MANIFEST' },
    { name: 'size 小数', input: { ...base, size: 1.5 }, code: 'BAD_MANIFEST' },
    { name: 'size 字符串', input: { ...base, size: '100' }, code: 'BAD_MANIFEST' },
    { name: 'size 超上限', input: { ...base, size: updaterModule.MAX_INSTALLER_BYTES + 1 }, code: 'BAD_MANIFEST' },
    { name: 'notes 非字符串', input: { ...base, notes: 123 }, code: 'BAD_MANIFEST' },
    { name: 'notes 过长', input: { ...base, notes: 'x'.repeat(updaterModule.MAX_NOTES_LENGTH + 1) }, code: 'BAD_MANIFEST' }
  ];
  for (const c of cases) {
    assert.throws(
      () => validateManifest(c.input),
      (err) => err instanceof UpdaterError && err.code === c.code,
      c.name + ' 应抛 ' + c.code
    );
  }
  assert.throws(
    () => validateManifest(base, { expectedVersion: '0.7.1' }),
    (err) => err instanceof UpdaterError && err.code === 'VERSION_MISMATCH'
  );
  assert.throws(
    () => validateManifest({ ...base, version: '0.6.0' }, { expectedVersion: '0.7.0' }),
    (err) => err instanceof UpdaterError && err.code === 'VERSION_MISMATCH'
  );
  assert.throws(
    () => validateManifest(base, { expectedVersion: 'not-a-version' }),
    (err) => err instanceof UpdaterError && err.code === 'INVALID_VERSION'
  );
});

test('sha256File：与 node:crypto 结果一致（流式读取多块数据）', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'blob.bin');
    const data = Buffer.concat([PAYLOAD, PAYLOAD, Buffer.from('tail')]);
    fs.writeFileSync(file, data);
    assert.equal(await sha256File(file), sha256Hex(data));
    assert.equal(await sha256File(file), crypto.createHash('sha256').update(data).digest('hex'));
  });
});

// ---------------------------------------------------------------------------
// 2. checkForUpdate
// ---------------------------------------------------------------------------

test('checkForUpdate：发现新版本；严格校验请求头/方法/重定向；返回完整且可序列化的清单与资产信息', async () => {
  const fixture = makeFixture({ digest: 'sha256:' + PAYLOAD_SHA });
  const fetchImpl = standardFetch(fixture);
  const updater = makeUpdater(fetchImpl);
  const res = await updater.checkForUpdate();

  assert.equal(res.updateAvailable, true);
  assert.equal(res.status, 'update-available');
  assert.equal(res.reason, null);
  assert.equal(res.currentVersion, '0.6.1');
  assert.equal(res.latestVersion, '0.7.0');
  assert.deepEqual(res.manifest, {
    version: '0.7.0',
    asset: ASSET_NAME,
    sha256: PAYLOAD_SHA,
    size: PAYLOAD.length,
    notes: '本版本修复了若干问题，并新增自动更新。'
  });
  assert.deepEqual(res.asset, {
    name: ASSET_NAME,
    url: INSTALLER_URL,
    size: PAYLOAD.length,
    sha256: PAYLOAD_SHA
  });
  assert.equal(res.release.tag, TAG);
  assert.equal(res.release.name, '大肥鱼GO ' + TAG);
  assert.equal(res.release.url, 'https://github.com/' + GITHUB_REPO + '/releases/tag/' + TAG);
  assert.equal(res.release.publishedAt, '2026-12-18T10:00:00Z');
  assert.ok(res.release.notes.includes('发布说明'));
  assert.equal(res.notes, res.manifest.notes, '顶层 notes 优先使用 manifest.notes');

  // 只请求 API + 清单，尚未下载安装包
  assert.deepEqual(
    fetchImpl.calls.map((c) => c.url),
    [RELEASES_LATEST_URL, MANIFEST_URL]
  );
  const apiCall = fetchImpl.calls[0];
  assert.equal(apiCall.method, 'GET');
  assert.equal(apiCall.redirect, 'manual');
  assert.ok(apiCall.signal instanceof AbortSignal);
  assert.equal(apiCall.headers.Authorization, undefined);
  assert.equal(apiCall.headers.authorization, undefined);
  assert.equal(apiCall.headers.Cookie, undefined);
  assert.equal(apiCall.headers.Accept, 'application/vnd.github+json');
  assert.match(apiCall.headers['User-Agent'], /DaFeiYuGO/);
  assert.equal(apiCall.headers['X-GitHub-Api-Version'], '2022-11-28');
  const manifestCall = fetchImpl.calls[1];
  assert.equal(manifestCall.method, 'GET');
  assert.equal(manifestCall.redirect, 'manual');
  assert.equal(manifestCall.headers.Authorization, undefined);
  assert.equal(manifestCall.headers.authorization, undefined);

  // 结果可 JSON 序列化（IPC 友好）且不含任何敏感数据
  const serialized = JSON.stringify(res);
  assert.ok(!/SECRET|X-Amz|Authorization|token=/i.test(serialized));

  // 可重复调用：结果一致，只读且不改变 currentVersion
  const res2 = await updater.checkForUpdate();
  assert.deepEqual(res2, res);
  assert.equal(fetchImpl.calls.length, 4);
  assert.equal(updater.currentVersion, '0.6.1');
});

test('checkForUpdate：同版本 / 本地更新不提示；本地预发布可升级到正式版；重复调用无副作用', async () => {
  // 同版本 → up-to-date，不拉清单
  let fixture = makeFixture({ version: '0.6.1', tag: 'v0.6.1' });
  let fetchImpl = standardFetch(fixture);
  let updater = makeUpdater(fetchImpl);
  let res = await updater.checkForUpdate();
  assert.equal(res.updateAvailable, false);
  assert.equal(res.status, 'up-to-date');
  assert.equal(res.reason, 'same-version');
  assert.equal(res.currentVersion, '0.6.1');
  assert.equal(res.latestVersion, '0.6.1');
  assert.equal(res.manifest, null);
  assert.equal(res.asset, null);
  assert.equal(res.release.tag, 'v0.6.1');
  assert.equal(res.notes, res.release.notes);
  assert.deepEqual(fetchImpl.calls.map((c) => c.url), [RELEASES_LATEST_URL]);

  // 本地 0.8.0 > 最新 0.7.0：不降级、不拉清单
  fixture = makeFixture({ version: '0.7.0' });
  fetchImpl = standardFetch(fixture);
  updater = makeUpdater(fetchImpl, undefined, { currentVersion: '0.8.0' });
  res = await updater.checkForUpdate();
  assert.equal(res.updateAvailable, false);
  assert.equal(res.status, 'up-to-date');
  assert.equal(res.reason, 'local-newer');
  assert.equal(res.currentVersion, '0.8.0');
  assert.equal(res.latestVersion, '0.7.0');
  assert.equal(res.manifest, null);
  assert.deepEqual(fetchImpl.calls.map((c) => c.url), [RELEASES_LATEST_URL]);
  // 重复检查仍不会降级
  const again = await updater.checkForUpdate();
  assert.equal(again.updateAvailable, false);
  assert.equal(fetchImpl.calls.length, 2);

  // 当前是预发布 0.7.0-beta.2，最新是 0.7.0 正式版 → 应升级
  fixture = makeFixture({ version: '0.7.0' });
  fetchImpl = standardFetch(fixture);
  updater = makeUpdater(fetchImpl, undefined, { currentVersion: '0.7.0-beta.2' });
  res = await updater.checkForUpdate();
  assert.equal(res.updateAvailable, true);
  assert.equal(res.reason, null);
  assert.equal(res.currentVersion, '0.7.0-beta.2');
  assert.equal(res.latestVersion, '0.7.0');

  // 当前 0.7.0 正式版 > 最新 tag 0.7.0-rc.1（未标 prerelease flag）→ 预发布默认忽略
  fixture = makeFixture({ version: '0.7.0-rc.1', prerelease: false });
  fetchImpl = standardFetch(fixture);
  updater = makeUpdater(fetchImpl, undefined, { currentVersion: '0.7.0' });
  res = await updater.checkForUpdate();
  assert.equal(res.updateAvailable, false);
  assert.equal(res.status, 'ignored');
  assert.equal(res.reason, 'prerelease');
  assert.deepEqual(fetchImpl.calls.map((c) => c.url), [RELEASES_LATEST_URL]);
});

test('checkForUpdate：忽略 draft 与预发布（flag 或版本后缀）；allowPrerelease 接受预发布但永不接受 draft', async () => {
  // draft → ignored，不拉清单
  let fixture = makeFixture({ version: '0.8.0', draft: true });
  let fetchImpl = standardFetch(fixture);
  let updater = makeUpdater(fetchImpl);
  let res = await updater.checkForUpdate();
  assert.equal(res.updateAvailable, false);
  assert.equal(res.status, 'ignored');
  assert.equal(res.reason, 'draft');
  assert.equal(res.latestVersion, '0.8.0');
  assert.equal(res.manifest, null);
  assert.equal(res.asset, null);
  assert.deepEqual(fetchImpl.calls.map((c) => c.url), [RELEASES_LATEST_URL]);

  // prerelease flag → ignored
  fixture = makeFixture({ version: '0.8.0', prerelease: true });
  fetchImpl = standardFetch(fixture);
  updater = makeUpdater(fetchImpl);
  res = await updater.checkForUpdate();
  assert.equal(res.updateAvailable, false);
  assert.equal(res.status, 'ignored');
  assert.equal(res.reason, 'prerelease');
  assert.equal(res.manifest, null);
  assert.deepEqual(fetchImpl.calls.map((c) => c.url), [RELEASES_LATEST_URL]);

  // 既不 draft 也不 prerelease flag，但 tag 带预发布后缀 → 默认仍忽略
  fixture = makeFixture({ version: '0.8.0-beta.1', prerelease: false });
  fetchImpl = standardFetch(fixture);
  updater = makeUpdater(fetchImpl);
  res = await updater.checkForUpdate();
  assert.equal(res.updateAvailable, false);
  assert.equal(res.status, 'ignored');
  assert.equal(res.reason, 'prerelease');
  assert.deepEqual(fetchImpl.calls.map((c) => c.url), [RELEASES_LATEST_URL]);

  // allowPrerelease: true → 接受预发布（读取清单并校验版本）
  fixture = makeFixture({ version: '0.8.0-beta.1', prerelease: true });
  fetchImpl = standardFetch(fixture);
  updater = makeUpdater(fetchImpl, undefined, { allowPrerelease: true });
  res = await updater.checkForUpdate();
  assert.equal(res.updateAvailable, true);
  assert.equal(res.latestVersion, '0.8.0-beta.1');
  assert.equal(res.manifest.version, '0.8.0-beta.1');
  assert.deepEqual(fetchImpl.calls.map((c) => c.url), [RELEASES_LATEST_URL, fixture.manifestUrl]);

  // allowPrerelease: true 也不接受 draft
  fixture = makeFixture({ version: '0.8.0', draft: true });
  fetchImpl = standardFetch(fixture);
  updater = makeUpdater(fetchImpl, undefined, { allowPrerelease: true });
  res = await updater.checkForUpdate();
  assert.equal(res.updateAvailable, false);
  assert.equal(res.status, 'ignored');
  assert.equal(res.reason, 'draft');
  assert.equal(res.manifest, null);
  assert.deepEqual(fetchImpl.calls.map((c) => c.url), [RELEASES_LATEST_URL]);
});

test('重定向：清单/安装包 302 到 GitHub 官方 CDN 时逐跳校验并成功下载；签名 URL 不回传', async () => {
  await withTempDir(async (dir) => {
    const fixture = makeFixture();
    const fetchImpl = makeMockFetch({
      [RELEASES_LATEST_URL]: jsonResponse(fixture.release),
      [MANIFEST_URL]: redirectResponse(CDN_MANIFEST_URL),
      [CDN_MANIFEST_URL]: bytesResponse(fixture.manifestBuf),
      [INSTALLER_URL]: redirectResponse(CDN_INSTALLER_URL),
      [CDN_INSTALLER_URL]: bytesResponse(fixture.payload)
    });
    const updater = makeUpdater(fetchImpl, dir);
    const res = await updater.checkForUpdate();
    assert.equal(res.updateAvailable, true);
    assert.equal(res.asset.url, INSTALLER_URL, '结果里只暴露 github.com 原始资产地址');
    const dl = await updater.downloadUpdate(res);
    assert.equal(dl.reused, false);
    assert.deepEqual(fs.readFileSync(dl.path), fixture.payload);
    assert.deepEqual(
      fetchImpl.calls.map((c) => c.url),
      [RELEASES_LATEST_URL, MANIFEST_URL, CDN_MANIFEST_URL, INSTALLER_URL, CDN_INSTALLER_URL]
    );
    for (const call of fetchImpl.calls) assert.equal(call.redirect, 'manual');
    const serialized = JSON.stringify(res) + JSON.stringify(dl);
    assert.ok(!serialized.includes('SIGNATURE-SECRET'), '签名查询串不得进入结果');
    assert.ok(!serialized.includes('X-Amz'), '签名参数不得进入结果');
    assert.equal(fs.existsSync(dl.path + '.part'), false);
    assert.deepEqual(fs.readdirSync(dir), [ASSET_NAME]);
  });
});

test('重定向拒绝：API 不跟随；清单重定向到非白名单/其它仓库/错误资产/HTTP/缺 Location 都拒绝；循环过多跳拒绝', async () => {
  // a) API 返回 302：不跟随，直接拒绝
  let fetchImpl = makeMockFetch({
    [RELEASES_LATEST_URL]: redirectResponse('https://evil.example/latest')
  });
  let err = await rejectsWith(makeUpdater(fetchImpl).checkForUpdate(), 'REDIRECT_NOT_ALLOWED');
  assert.equal(fetchImpl.calls.length, 1);
  assert.equal(fetchImpl.calls[0].redirect, 'manual');
  assertSanitized(err, ['evil.example', 'http', 'https']);

  // API 被 fetch 实现自动跟随到外站（response.url 不是请求 URL）
  fetchImpl = makeMockFetch({
    [RELEASES_LATEST_URL]: () => atUrl(jsonResponse(makeFixture().release), 'https://evil.example/latest')
  });
  await rejectsWith(makeUpdater(fetchImpl).checkForUpdate(), 'REDIRECT_NOT_ALLOWED');
  assert.equal(fetchImpl.calls.length, 1);

  const fixture = makeFixture();
  const cases = [
    { name: 'evil HTTPS host', location: 'https://evil.example/update.json', code: 'REDIRECT_NOT_ALLOWED' },
    { name: 'protocol-relative evil', location: '//evil.example/update.json', code: 'REDIRECT_NOT_ALLOWED' },
    {
      name: 'other repo on github.com',
      location: 'https://github.com/attacker/DaFeiYuGO/releases/download/v0.7.0/update.json',
      code: 'REDIRECT_NOT_ALLOWED'
    },
    {
      name: 'wrong asset name on github.com',
      location: 'https://github.com/huangkaile22-prog/DaFeiYuGO/releases/download/v0.7.0/other.exe',
      code: 'REDIRECT_NOT_ALLOWED'
    },
    {
      name: 'wrong tag on github.com',
      location: 'https://github.com/huangkaile22-prog/DaFeiYuGO/releases/download/v9.9.9/update.json',
      code: 'REDIRECT_NOT_ALLOWED'
    },
    {
      name: 'http downgrade',
      location: 'http://release-assets.githubusercontent.com/github-production-release-asset/x',
      code: 'REDIRECT_NOT_ALLOWED'
    },
    {
      name: 'unknown githubusercontent host',
      location: 'https://raw.githubusercontent.com/huangkaile22-prog/DaFeiYuGO/main/update.json',
      code: 'REDIRECT_NOT_ALLOWED'
    },
    {
      name: 'CDN with wrong port',
      location: 'https://release-assets.githubusercontent.com:8443/github-production-release-asset/x',
      code: 'REDIRECT_NOT_ALLOWED'
    },
    { name: 'missing Location', location: undefined, code: 'BAD_REDIRECT' }
  ];
  for (const c of cases) {
    const mock = makeMockFetch({
      [RELEASES_LATEST_URL]: jsonResponse(fixture.release),
      [MANIFEST_URL]: () => redirectResponse(c.location)
    });
    const bad = await rejectsWith(makeUpdater(mock).checkForUpdate(), c.code);
    assert.equal(mock.calls.length, 2, c.name + '：不应跟随不安全重定向');
    assertSanitized(bad, ['evil.example', 'attacker', 'raw.githubusercontent', 'http://', 'https://']);
  }

  // 响应被自动跟随到外站（response.url 非白名单）→ 拒绝
  const autoFollowed = makeMockFetch({
    [RELEASES_LATEST_URL]: jsonResponse(fixture.release),
    [MANIFEST_URL]: () => atUrl(bytesResponse(fixture.manifestBuf), 'https://evil.example/update.json')
  });
  await rejectsWith(makeUpdater(autoFollowed).checkForUpdate(), 'REDIRECT_NOT_ALLOWED');
  assert.equal(autoFollowed.calls.length, 2);

  // 循环重定向：maxRedirects=2，同一白名单地址反复 302 → TOO_MANY_REDIRECTS
  const loopFetch = makeMockFetch({
    [RELEASES_LATEST_URL]: jsonResponse(fixture.release),
    [MANIFEST_URL]: () => redirectResponse(MANIFEST_URL)
  });
  err = await rejectsWith(
    makeUpdater(loopFetch, undefined, { maxRedirects: 2 }).checkForUpdate(),
    'TOO_MANY_REDIRECTS'
  );
  assert.equal(loopFetch.calls.length, 1 + 3, 'API 1 次 + 清单最多 maxRedirects+1 次');
  assertSanitized(err, ['http']);
});

test('错误脱敏：HTTP 404/403/429/500、网络失败与超时均有明确 code，且不泄露 URL/响应体/密钥', async () => {
  const apiSecret = 'sk-unit-test-super-secret-123456';

  // 404 → NO_RELEASE
  let fetchImpl = makeMockFetch({ [RELEASES_LATEST_URL]: jsonResponse({ message: 'Not Found' }, { status: 404 }) });
  let err = await rejectsWith(makeUpdater(fetchImpl).checkForUpdate(), 'NO_RELEASE');
  assert.equal(err.status, 404);
  assertSanitized(err, ['http', 'Not Found']);

  // 403 → RATE_LIMITED（即使响应体带密钥也不回显）
  fetchImpl = makeMockFetch({
    [RELEASES_LATEST_URL]: jsonResponse(
      { message: 'API rate limit exceeded ' + apiSecret + ' https://api.github.com/?token=SECRET' },
      { status: 403, headers: { 'x-ratelimit-remaining': '0' } }
    )
  });
  err = await rejectsWith(makeUpdater(fetchImpl).checkForUpdate(), 'RATE_LIMITED');
  assert.equal(err.status, 403);
  assertSanitized(err, [apiSecret, 'SECRET', 'http', 'api.github.com', 'rate limit exceeded']);

  // 429 → RATE_LIMITED
  fetchImpl = makeMockFetch({ [RELEASES_LATEST_URL]: jsonResponse({ message: 'slow down' }, { status: 429 }) });
  err = await rejectsWith(makeUpdater(fetchImpl).checkForUpdate(), 'RATE_LIMITED');
  assert.equal(err.status, 429);
  assert.equal(fetchImpl.calls.length, 1);

  // 500 → HTTP_ERROR，响应体里的密钥/URL 不得进入错误
  fetchImpl = makeMockFetch({
    [RELEASES_LATEST_URL]: jsonResponse(
      { message: 'boom ' + apiSecret + ' https://api.github.com/?token=SECRET' },
      { status: 500 }
    )
  });
  err = await rejectsWith(makeUpdater(fetchImpl).checkForUpdate(), 'HTTP_ERROR');
  assert.equal(err.status, 500);
  assert.match(err.message, /HTTP 500/);
  assertSanitized(err, [apiSecret, 'SECRET', 'http', 'api.github.com', 'boom']);

  // 网络层抛错（底层 message 带 URL/userinfo/密钥）→ NETWORK，只给固定文案
  fetchImpl = makeMockFetch({
    [RELEASES_LATEST_URL]: () => {
      throw new Error(
        'connect ECONNREFUSED https://user:pass@api.github.com/repos/x?token=SECRET ' + apiSecret
      );
    }
  });
  err = await rejectsWith(makeUpdater(fetchImpl).checkForUpdate(), 'NETWORK');
  assertSanitized(err, [apiSecret, 'SECRET', 'http', 'api.github.com', 'ECONNREFUSED', 'user:pass']);
  assert.match(err.message, /无法连接 GitHub 更新服务/);

  // 超时 → TIMEOUT（fetch 等到 signal abort 才 reject，模拟挂起连接）
  fetchImpl = makeMockFetch({
    [RELEASES_LATEST_URL]: (call) =>
      new Promise((resolve, reject) => {
        call.signal.addEventListener(
          'abort',
          () => reject(new Error('aborted https://api.github.com/?token=SECRET')),
          { once: true }
        );
      })
  });
  err = await rejectsWith(makeUpdater(fetchImpl, undefined, { timeoutMs: 30 }).checkForUpdate(), 'TIMEOUT');
  assert.match(err.message, /超时/);
  assertSanitized(err, ['SECRET', 'http', 'api.github.com']);
});

test('checkForUpdate：Release 数据异常（坏 JSON/非对象/坏 tag/坏 flag/缺资产/缺清单/重复清单/清单 URL 非法）', async () => {
  const fixture = makeFixture();

  // API 返回非 JSON
  let fetchImpl = makeMockFetch({
    [RELEASES_LATEST_URL]: new Response('<html>oops</html>', { status: 200 })
  });
  await rejectsWith(makeUpdater(fetchImpl).checkForUpdate(), 'BAD_RELEASE');

  // API 返回数组
  let res = await expectCheckError(fixture, 'BAD_RELEASE', {
    fetchOptions: { apiResponse: jsonResponse([]) }
  });
  assert.equal(res.fetchImpl.calls.length, 1);

  // tag 非法（'latest' / 两段式）→ BAD_RELEASE，不拉清单
  res = await expectCheckError(fixture, 'BAD_RELEASE', {
    fetchOptions: { apiResponse: jsonResponse({ ...fixture.release, tag_name: 'latest' }) }
  });
  assert.equal(res.fetchImpl.calls.length, 1);
  res = await expectCheckError(fixture, 'BAD_RELEASE', {
    fetchOptions: { apiResponse: jsonResponse({ ...fixture.release, tag_name: 'v0.7' }) }
  });
  assert.equal(res.fetchImpl.calls.length, 1);

  // draft / prerelease 非布尔 → BAD_RELEASE
  for (const flag of ['draft', 'prerelease']) {
    res = await expectCheckError(fixture, 'BAD_RELEASE', {
      fetchOptions: { apiResponse: jsonResponse({ ...fixture.release, [flag]: 'false' }) }
    });
    assert.equal(res.fetchImpl.calls.length, 1, flag + ' 类型异常应直接拒绝');
  }

  // 缺少 assets 数组 → BAD_RELEASE
  res = await expectCheckError(makeFixture({ release: { assets: undefined } }), 'BAD_RELEASE');
  assert.equal(res.fetchImpl.calls.length, 1);

  // 缺 update.json → MANIFEST_MISSING，不请求任何清单
  res = await expectCheckError(makeFixture({ includeManifestAsset: false }), 'MANIFEST_MISSING');
  assert.equal(res.fetchImpl.calls.length, 1);

  // 两个 update.json → BAD_RELEASE
  res = await expectCheckError(
    makeFixture({
      extraAssets: [
        {
          name: 'update.json',
          size: fixture.manifestBuf.length,
          browser_download_url: MANIFEST_URL
        }
      ]
    }),
    'BAD_RELEASE'
  );
  assert.equal(res.fetchImpl.calls.length, 1);

  // 清单资产 URL 非法（外站 / http / 其它仓库 / 错误 tag / 非 update.json）→ UNSAFE_URL，且不请求该 URL
  const badManifestUrls = [
    'https://evil.example/update.json',
    'http://github.com/' + GITHUB_REPO + '/releases/download/' + TAG + '/update.json',
    'https://github.com/attacker/DaFeiYuGO/releases/download/' + TAG + '/update.json',
    'https://github.com/' + GITHUB_REPO + '/releases/download/v9.9.9/update.json',
    'https://github.com/' + GITHUB_REPO + '/releases/download/' + TAG + '/other.json',
    null
  ];
  for (const badUrl of badManifestUrls) {
    res = await expectCheckError(makeFixture({ manifestUrl: badUrl }), 'UNSAFE_URL');
    assert.equal(res.fetchImpl.calls.length, 1, '非法清单 URL 不应被请求: ' + String(badUrl));
    assertSanitized(res.err, ['http://', 'https://', 'evil.example', 'attacker']);
  }
});

test('checkForUpdate：清单抓取/解析/schema/大小/版本不一致全部拒绝（不降级、不信任坏清单）', async () => {
  const fixture = makeFixture();

  // 清单 HTTP 500 → HTTP_ERROR（status=500），不读取响应体内容
  let res = await expectCheckError(fixture, 'HTTP_ERROR', {
    fetchOptions: { manifestResponse: jsonResponse({ message: 'secret SECRET' }, { status: 500 }) }
  });
  assert.equal(res.err.status, 500);
  assert.equal(res.fetchImpl.calls.length, 2);
  assertSanitized(res.err, ['SECRET', 'http']);

  // 清单不是 JSON
  let r = await expectCheckError(makeFixture({ manifest: '<html>not json</html>' }), 'BAD_MANIFEST');
  assert.equal(r.fetchImpl.calls.length, 2);

  // 清单为空
  r = await expectCheckError(makeFixture({ manifest: '' }), 'BAD_MANIFEST');
  assert.equal(r.fetchImpl.calls.length, 2);

  // 清单版本与 Release 标签不一致（旧版本/未来版本都算不一致）→ VERSION_MISMATCH
  const goodManifest = fixture.manifest;
  for (const wrongVersion of ['0.6.0', '0.9.0', '0.7.0-beta.1']) {
    r = await expectCheckError(
      makeFixture({ manifest: { ...goodManifest, version: wrongVersion } }),
      'VERSION_MISMATCH'
    );
    assert.equal(r.fetchImpl.calls.length, 2);
  }

  // 清单字段非法
  const badManifests = [
    { ...goodManifest, sha256: 'abc' },
    { ...goodManifest, sha256: 'z'.repeat(64) },
    { ...goodManifest, size: 0 },
    { ...goodManifest, size: 999999999999 },
    { ...goodManifest, size: '123' },
    { ...goodManifest, asset: '../evil.exe' },
    { ...goodManifest, asset: 'CON.exe' },
    { ...goodManifest, asset: 'DaFeiYuGO-0.7.0-setup.msi' },
    { ...goodManifest, notes: 123 },
    { ...goodManifest, notes: 'x'.repeat(updaterModule.MAX_NOTES_LENGTH + 1) },
    { ...goodManifest, version: undefined }
  ];
  for (const manifest of badManifests) {
    const expected = manifest.asset === '../evil.exe' || manifest.asset === 'CON.exe' || manifest.asset === 'DaFeiYuGO-0.7.0-setup.msi'
      ? 'UNSAFE_ASSET_NAME'
      : 'BAD_MANIFEST';
    r = await expectCheckError(makeFixture({ manifest }), expected);
    assert.equal(r.fetchImpl.calls.length, 2, '坏清单应在拉取后拒绝');
  }

  // 清单实际字节超过 MAX_MANIFEST_BYTES → RESPONSE_TOO_LARGE（不解析）
  const hugeNotes = 'x'.repeat(updaterModule.MAX_MANIFEST_BYTES + 128);
  const hugeManifest = { ...goodManifest, notes: hugeNotes };
  r = await expectCheckError(makeFixture({ manifest: hugeManifest }), 'RESPONSE_TOO_LARGE');
  assert.equal(r.fetchImpl.calls.length, 2);

  // 清单 Content-Length 超限：不读取 body 直接拒绝
  r = await expectCheckError(fixture, 'RESPONSE_TOO_LARGE', {
    fetchOptions: {
      manifestResponse: bytesResponse(fixture.manifestBuf, {
        headers: { 'content-length': String(updaterModule.MAX_MANIFEST_BYTES + 1) }
      })
    }
  });
  assert.equal(r.fetchImpl.calls.length, 2);

  // Release asset.size 与清单实际字节数不一致 → ASSET_MISMATCH
  r = await expectCheckError(makeFixture({ manifestAssetSize: fixture.manifestBuf.length + 5 }), 'ASSET_MISMATCH');
  assert.equal(r.fetchImpl.calls.length, 2);

  // 当前版本高于清单版本（伪造 updateAvailable 场景）在 check 阶段：Release tag 更新但清单旧 → 不一致
  // 当前版本 0.8.0 时，最新 0.7.0 直接 up-to-date（不读清单）
  const upToDate = await makeUpdater(standardFetch(fixture), undefined, { currentVersion: '0.8.0' }).checkForUpdate();
  assert.equal(upToDate.updateAvailable, false);
  assert.equal(upToDate.status, 'up-to-date');
});

test('checkForUpdate：安装包资产校验（缺失/重名/URL 非法/size 不符/digest 不符）；合法 digest 与缺省 size 可接受', async () => {
  // 清单里的 asset 在 Release 资产里找不到
  let r = await expectCheckError(makeFixture({ includeInstallerAsset: false }), 'ASSET_NOT_FOUND');
  assert.equal(r.fetchImpl.calls.length, 2);

  // Release 资产名与清单 asset 不一致 → 找不到
  r = await expectCheckError(makeFixture({ releaseAssetName: 'Other.exe' }), 'ASSET_NOT_FOUND');
  assert.equal(r.fetchImpl.calls.length, 2);

  // 重名安装包 → ASSET_MISMATCH
  const dupFixture = makeFixture();
  r = await expectCheckError(
    makeFixture({
      extraAssets: [
        {
          name: ASSET_NAME,
          size: PAYLOAD.length,
          browser_download_url: INSTALLER_URL
        }
      ]
    }),
    'ASSET_MISMATCH'
  );
  assert.equal(r.fetchImpl.calls.length, 2);
  assert.equal(dupFixture.installerUrl, INSTALLER_URL);

  // 安装包 URL 非法 → UNSAFE_URL
  const badInstallerUrls = [
    'https://evil.example/' + ASSET_NAME,
    'http://github.com/' + GITHUB_REPO + '/releases/download/' + TAG + '/' + ASSET_NAME,
    'https://github.com/attacker/DaFeiYuGO/releases/download/' + TAG + '/' + ASSET_NAME,
    'https://github.com/' + GITHUB_REPO + '/releases/download/v9.9.9/' + ASSET_NAME,
    'https://github.com/' + GITHUB_REPO + '/releases/download/' + TAG + '/Other.exe',
    null
  ];
  for (const badUrl of badInstallerUrls) {
    r = await expectCheckError(makeFixture({ installerUrl: badUrl }), 'UNSAFE_URL');
    assert.equal(r.fetchImpl.calls.length, 2, '非法安装包 URL 不应被请求: ' + String(badUrl));
    assertSanitized(r.err, ['evil.example', 'attacker', 'http://', 'https://']);
  }

  // GitHub 资产 size 与清单 size 不一致
  r = await expectCheckError(makeFixture({ installerAssetSize: PAYLOAD.length + 1 }), 'ASSET_MISMATCH');
  assert.equal(r.fetchImpl.calls.length, 2);
  r = await expectCheckError(makeFixture({ installerAssetSize: 0 }), 'ASSET_MISMATCH');

  // GitHub 资产 digest 与清单 sha256 不一致 / digest 格式异常
  r = await expectCheckError(makeFixture({ digest: 'sha256:' + 'f'.repeat(64) }), 'ASSET_MISMATCH');
  r = await expectCheckError(makeFixture({ digest: 'md5:abc' }), 'ASSET_MISMATCH');
  r = await expectCheckError(makeFixture({ digest: 'sha256:nothex' }), 'ASSET_MISMATCH');

  // 合法 digest（大小写不敏感）→ 接受
  const good = makeFixture({ digest: 'sha256:' + PAYLOAD_SHA.toUpperCase() });
  const ok = await makeUpdater(standardFetch(good)).checkForUpdate();
  assert.equal(ok.updateAvailable, true);

  // GitHub API 未提供安装包 size 字段时仍接受（最终以清单 + 下载后的 size/hash 校验为准）
  const noSize = makeFixture();
  delete noSize.release.assets[1].size;
  const ok2 = await makeUpdater(standardFetch(noSize)).checkForUpdate();
  assert.equal(ok2.updateAvailable, true);
  assert.equal(ok2.manifest.size, PAYLOAD.length);
});

test('fetch/Response 可注入：普通对象、async iterable body、arrayBuffer()/text() 兜底与 options.fetch 别名均可用', async () => {
  const fixture = makeFixture();
  const apiLike = {
    status: 200,
    ok: true,
    headers: { 'Content-Type': 'application/json' },
    body: null,
    text: async () => JSON.stringify(fixture.release)
  };
  const manifestLike = {
    status: 200,
    ok: true,
    headers: new Headers({ 'content-type': 'application/json' }),
    body: null,
    arrayBuffer: async () =>
      fixture.manifestBuf.buffer.slice(
        fixture.manifestBuf.byteOffset,
        fixture.manifestBuf.byteOffset + fixture.manifestBuf.byteLength
      )
  };
  let installerBodyCalls = 0;
  const installerLike = {
    status: 200,
    ok: true,
    headers: {},
    get body() {
      installerBodyCalls++;
      return installerBodyCalls === 1
        ? Readable.from([fixture.payload.subarray(0, 4096), fixture.payload.subarray(4096)])
        : Readable.from([fixture.payload]);
    }
  };
  const fetchImpl = async (url) => {
    if (url === RELEASES_LATEST_URL) return apiLike;
    if (url === MANIFEST_URL) return manifestLike;
    if (url === INSTALLER_URL) return installerLike;
    throw new Error('unexpected fetch in test');
  };

  await withTempDir(async (dir) => {
    const updater = makeUpdater(fetchImpl, dir);
    const res = await updater.checkForUpdate();
    assert.equal(res.updateAvailable, true);
    assert.equal(res.latestVersion, '0.7.0');
    const dl = await updater.downloadUpdate(res);
    assert.deepEqual(fs.readFileSync(dl.path), fixture.payload);
    assert.ok(installerBodyCalls >= 1);
  });

  // options.fetch 别名：fetch 抛错时映射为脱敏 NETWORK
  const alias = new Updater({
    currentVersion: '0.6.1',
    fetch: async () => {
      throw new Error('boom https://evil.example/?token=SECRET');
    }
  });
  const err = await rejectsWith(alias.checkForUpdate(), 'NETWORK');
  assertSanitized(err, ['SECRET', 'evil.example', 'http']);
});

// ---------------------------------------------------------------------------
// 3. downloadUpdate
// ---------------------------------------------------------------------------

test('downloadUpdate：流式写 .part → 回读校验 → 原子替换；进度完整单调；二次调用复用且不再联网', async () => {
  await withTempDir(async (dir) => {
    const fixture = makeFixture();
    const chunks = [
      fixture.payload.subarray(0, 5000),
      fixture.payload.subarray(5000, 15000),
      fixture.payload.subarray(15000)
    ];
    let installerFetches = 0;
    const fetchImpl = makeMockFetch({
      [RELEASES_LATEST_URL]: jsonResponse(fixture.release),
      [MANIFEST_URL]: bytesResponse(fixture.manifestBuf),
      [INSTALLER_URL]: () => {
        installerFetches++;
        return streamResponse(chunks, { headers: { 'content-length': String(fixture.payload.length) } });
      }
    });
    const updater = makeUpdater(fetchImpl, dir);
    const check = await updater.checkForUpdate();
    assert.equal(check.updateAvailable, true);
    assert.deepEqual(fs.readdirSync(dir), [], 'checkForUpdate 是只读的，不应写盘');

    const events = [];
    const dl = await updater.downloadUpdate(check, { onProgress: (ev) => events.push(ev) });
    assert.equal(dl.reused, false);
    assert.equal(dl.path, path.join(dir, ASSET_NAME));
    assert.equal(dl.filePath, dl.path);
    assert.equal(dl.fileName, ASSET_NAME);
    assert.equal(dl.version, '0.7.0');
    assert.equal(dl.size, fixture.payload.length);
    assert.equal(dl.sha256, PAYLOAD_SHA);
    assert.deepEqual(fs.readdirSync(dir), [ASSET_NAME], '只应留下最终文件，不应有 .part');
    assert.deepEqual(fs.readFileSync(dl.path), fixture.payload);
    assert.equal(installerFetches, 1);
    assert.equal(fs.existsSync(dl.path + '.part'), false);

    // 进度：起始 0% + 每个分块 + verify + done
    const downloadEvents = events.filter((ev) => ev.phase === 'download');
    assert.ok(downloadEvents.length >= 4, '应有起始 + 至少 3 个分块进度，实际: ' + downloadEvents.length);
    assert.deepEqual(downloadEvents[0], {
      phase: 'download',
      loaded: 0,
      total: fixture.payload.length,
      percent: 0,
      reused: false
    });
    let prevLoaded = -1;
    for (const ev of downloadEvents) {
      assert.equal(ev.total, fixture.payload.length);
      assert.equal(ev.reused, false);
      assert.ok(Number.isInteger(ev.percent) && ev.percent >= 0 && ev.percent <= 100);
      assert.ok(ev.loaded >= prevLoaded, 'loaded 应单调递增');
      assert.equal(ev.percent, Math.min(100, Math.floor((ev.loaded / ev.total) * 100)));
      prevLoaded = ev.loaded;
    }
    assert.equal(prevLoaded, fixture.payload.length);
    assert.equal(downloadEvents[downloadEvents.length - 1].percent, 100);

    const verifyIndex = events.findIndex((ev) => ev.phase === 'verify');
    const doneIndex = events.findIndex((ev) => ev.phase === 'done');
    const lastDownloadIndex = events.indexOf(downloadEvents[downloadEvents.length - 1]);
    assert.ok(verifyIndex > lastDownloadIndex, 'verify 应在最后一个 download 事件之后');
    assert.ok(doneIndex > verifyIndex, 'done 应在 verify 之后');
    assert.equal(doneIndex, events.length - 1, 'done 应是最后一个事件');
    assert.deepEqual(events[verifyIndex], {
      phase: 'verify',
      loaded: fixture.payload.length,
      total: fixture.payload.length,
      percent: 100,
      reused: false
    });
    assert.deepEqual(events[doneIndex], {
      phase: 'done',
      loaded: fixture.payload.length,
      total: fixture.payload.length,
      percent: 100,
      reused: false
    });

    // 安装包请求：带 mock 注入，redirect:'manual'，没有 Authorization/Cookie
    const installerCall = fetchImpl.calls[2];
    assert.equal(installerCall.url, INSTALLER_URL);
    assert.equal(installerCall.method, 'GET');
    assert.equal(installerCall.redirect, 'manual');
    assert.equal(installerCall.headers.Authorization, undefined);
    assert.equal(installerCall.headers.authorization, undefined);
    assert.equal(installerCall.headers.Cookie, undefined);

    // 二次调用：复用已有合法文件 → 零网络请求、文件不被改写、仅 verify/done 事件
    const beforeStat = fs.statSync(dl.path);
    const callsBefore = fetchImpl.calls.length;
    const events2 = [];
    const dl2 = await updater.downloadUpdate(check, { onProgress: (ev) => events2.push(ev) });
    assert.equal(dl2.reused, true);
    assert.equal(dl2.path, dl.path);
    assert.equal(dl2.fileName, ASSET_NAME);
    assert.equal(dl2.version, '0.7.0');
    assert.equal(dl2.size, fixture.payload.length);
    assert.equal(dl2.sha256, PAYLOAD_SHA);
    assert.equal(fetchImpl.calls.length, callsBefore, '复用已有文件不应发起网络请求');
    assert.deepEqual(events2.map((ev) => ev.phase), ['verify', 'done']);
    assert.ok(events2.every((ev) => ev.reused === true && ev.percent === 100 && ev.loaded === fixture.payload.length));
    assert.equal(fs.statSync(dl.path).mtimeMs, beforeStat.mtimeMs, '复用不应改写文件');
    assert.deepEqual(fs.readdirSync(dir), [ASSET_NAME]);
  });
});

test('downloadUpdate：已存在校验通过的安装包时直接复用（网络完全不可用），并清理陈旧 .part', async () => {
  await withTempDir(async (dir) => {
    const fixture = makeFixture();
    // 先用 mock 生成合法 checkResult（check 阶段不写盘）
    const check = await makeUpdater(standardFetch(fixture), dir).checkForUpdate();
    // 预置已下载好的合法文件 + 上次崩溃遗留的 .part
    fs.writeFileSync(path.join(dir, ASSET_NAME), fixture.payload);
    fs.writeFileSync(path.join(dir, ASSET_NAME + '.part'), 'stale partial data');
    // 复用阶段网络完全不可用：任何 fetch 调用都会抛错
    let called = 0;
    const offlineFetch = async () => {
      called++;
      throw new Error('offline: should not fetch during reuse');
    };
    const updater = makeUpdater(offlineFetch, dir);
    const events = [];
    const dl = await updater.downloadUpdate(check, { onProgress: (ev) => events.push(ev) });
    assert.equal(called, 0, '复用校验通过时不应发起任何网络请求');
    assert.equal(dl.reused, true);
    assert.equal(dl.path, path.join(dir, ASSET_NAME));
    assert.equal(dl.size, fixture.payload.length);
    assert.equal(dl.sha256, PAYLOAD_SHA);
    assert.deepEqual(events.map((ev) => ev.phase), ['verify', 'done']);
    assert.ok(events.every((ev) => ev.reused === true && ev.percent === 100 && ev.loaded === fixture.payload.length));
    assert.deepEqual(fs.readdirSync(dir), [ASSET_NAME], '陈旧 .part 应被清理');
    assert.deepEqual(fs.readFileSync(dl.path), fixture.payload);
  });
});

test('downloadUpdate：旧文件哈希不符/大小不符时重新下载并覆盖；重下仍失败时不留坏文件与 .part', async () => {
  await withTempDir(async (dir) => {
    const fixture = makeFixture();
    const finalPath = path.join(dir, ASSET_NAME);
    const check = await makeUpdater(standardFetch(fixture), dir).checkForUpdate();

    // A. 同大小但内容被篡改 → 复用校验失败 → 重新下载并覆盖
    const corruptSameSize = Buffer.from(fixture.payload);
    corruptSameSize[100] ^= 0xff;
    fs.writeFileSync(finalPath, corruptSameSize);
    let fetchImpl = standardFetch(fixture);
    let events = [];
    let dl = await makeUpdater(fetchImpl, dir).downloadUpdate(check, { onProgress: (ev) => events.push(ev) });
    assert.equal(dl.reused, false);
    assert.deepEqual(fs.readFileSync(dl.path), fixture.payload);
    assert.ok(events.some((ev) => ev.phase === 'download'));
    assert.equal(fetchImpl.calls.length, 1, 'check 已单独完成，下载阶段只应请求安装包');
    assert.equal(fetchImpl.calls[0].url, INSTALLER_URL);
    assert.deepEqual(fs.readdirSync(dir), [ASSET_NAME]);

    // B. 大小不符 → 重新下载并覆盖
    fs.writeFileSync(finalPath, fixture.payload.subarray(0, 20));
    fetchImpl = standardFetch(fixture);
    events = [];
    dl = await makeUpdater(fetchImpl, dir).downloadUpdate(check, { onProgress: (ev) => events.push(ev) });
    assert.equal(dl.reused, false);
    assert.deepEqual(fs.readFileSync(dl.path), fixture.payload);
    assert.equal(fetchImpl.calls.length, 1);
    assert.deepEqual(fs.readdirSync(dir), [ASSET_NAME]);

    // C. 坏旧文件 + 新下载内容哈希也不对 → HASH_MISMATCH；坏旧文件被清理，不留 .part
    fs.writeFileSync(finalPath, corruptSameSize);
    const tampered = Buffer.from(fixture.payload);
    tampered[10] ^= 0x01;
    fetchImpl = standardFetch(fixture, { installerResponse: bytesResponse(tampered) });
    await rejectsWith(makeUpdater(fetchImpl, dir).downloadUpdate(check), 'HASH_MISMATCH');
    assert.deepEqual(fs.readdirSync(dir), [], '最终路径不得保留旧坏文件，也不得留 .part');
  });
});

test('downloadUpdate：下载内容哈希被篡改 → HASH_MISMATCH；删除 .part、不落最终文件、不触发 done', async () => {
  await withTempDir(async (dir) => {
    const fixture = makeFixture();
    const tampered = Buffer.from(fixture.payload);
    tampered[tampered.length - 1] ^= 0xff; // 等长篡改：只有 SHA-256 能发现
    const fetchImpl = standardFetch(fixture, {
      installerResponse: streamResponse([tampered.subarray(0, 9000), tampered.subarray(9000)])
    });
    const updater = makeUpdater(fetchImpl, dir);
    const check = await updater.checkForUpdate();
    const events = [];
    const err = await rejectsWith(
      updater.downloadUpdate(check, { onProgress: (ev) => events.push(ev) }),
      'HASH_MISMATCH'
    );
    assert.equal(err.expectedSha256, PAYLOAD_SHA);
    assert.equal(err.actualSha256, sha256Hex(tampered));
    assert.match(err.message, /SHA-256/);
    assert.deepEqual(fs.readdirSync(dir), [], '校验失败后目录应为空（无 .part / 无最终文件）');
    assert.ok(events.some((ev) => ev.phase === 'verify'), '应进入 verify 阶段');
    assert.ok(!events.some((ev) => ev.phase === 'done'), '校验失败不得触发 done');
    const lastDownload = events.filter((ev) => ev.phase === 'download').pop();
    assert.equal(lastDownload.loaded, tampered.length);
    assert.equal(lastDownload.percent, 100);
  });
});

test('downloadUpdate：大小不符（下载偏短/偏长/Content-Length 与清单不符）→ SIZE_MISMATCH 并清理 .part', async () => {
  await withTempDir(async (dir) => {
    const fixture = makeFixture();
    const check = await makeUpdater(standardFetch(fixture), dir).checkForUpdate();

    // A. 偏短（服务端只给一部分）
    let fetchImpl = standardFetch(fixture, {
      installerResponse: bytesResponse(fixture.payload.subarray(0, 100))
    });
    let err = await rejectsWith(makeUpdater(fetchImpl, dir).downloadUpdate(check), 'SIZE_MISMATCH');
    assert.equal(err.expectedSize, fixture.payload.length);
    assert.equal(err.actualSize, 100);
    assert.deepEqual(fs.readdirSync(dir), []);

    // B. 偏长（服务端多给数据）→ 一超过清单大小就中止
    const longer = Buffer.concat([fixture.payload, Buffer.from('extra-bytes')]);
    fetchImpl = standardFetch(fixture, { installerResponse: bytesResponse(longer) });
    err = await rejectsWith(makeUpdater(fetchImpl, dir).downloadUpdate(check), 'SIZE_MISMATCH');
    assert.equal(err.expectedSize, fixture.payload.length);
    assert.ok(err.actualSize > fixture.payload.length);
    assert.deepEqual(fs.readdirSync(dir), []);

    // C. Content-Length 与清单不符 → 不读 body、不创建 .part，提前 SIZE_MISMATCH
    let bodyRead = false;
    // highWaterMark: 0 → 只有真正调用 read() 时才会触发 pull；可据此证明未读取 body。
    const stream = new ReadableStream(
      {
        pull(controller) {
          bodyRead = true;
          controller.enqueue(new Uint8Array(fixture.payload));
          controller.close();
        }
      },
      { highWaterMark: 0 }
    );
    const lengthMismatchResponse = {
      status: 200,
      ok: true,
      headers: {
        'content-type': 'application/octet-stream',
        'content-length': String(fixture.payload.length + 10)
      },
      body: stream
    };
    fetchImpl = makeMockFetch({
      [RELEASES_LATEST_URL]: jsonResponse(fixture.release),
      [MANIFEST_URL]: bytesResponse(fixture.manifestBuf),
      [INSTALLER_URL]: lengthMismatchResponse
    });
    err = await rejectsWith(makeUpdater(fetchImpl, dir).downloadUpdate(check), 'SIZE_MISMATCH');
    assert.equal(err.expectedSize, fixture.payload.length);
    assert.equal(err.actualSize, fixture.payload.length + 10);
    assert.equal(bodyRead, false, 'Content-Length 已不符时不应读取响应体');
    assert.deepEqual(fs.readdirSync(dir), []);

    // D. 流被提前关闭（chunked，无 Content-Length）→ 按实际字节数判 SIZE_MISMATCH
    fetchImpl = standardFetch(fixture, {
      installerResponse: streamResponse([fixture.payload.subarray(0, 1000), fixture.payload.subarray(1000, 2000)])
    });
    err = await rejectsWith(makeUpdater(fetchImpl, dir).downloadUpdate(check), 'SIZE_MISMATCH');
    assert.equal(err.expectedSize, fixture.payload.length);
    assert.equal(err.actualSize, 2000);
    assert.deepEqual(fs.readdirSync(dir), []);
  });
});

test('downloadUpdate：安装包请求 HTTP 失败 / 重定向到外站或其它仓库 / 响应 URL 被自动跟随 → 拒绝且不落盘', async () => {
  await withTempDir(async (dir) => {
    const fixture = makeFixture();
    const check = await makeUpdater(standardFetch(fixture), dir).checkForUpdate();

    // 500 → HTTP_ERROR，响应体里的密钥不得泄漏
    let fetchImpl = makeMockFetch({
      [RELEASES_LATEST_URL]: jsonResponse(fixture.release),
      [MANIFEST_URL]: bytesResponse(fixture.manifestBuf),
      [INSTALLER_URL]: jsonResponse({ message: 'server error SECRET sk-unit-key' }, { status: 500 })
    });
    let err = await rejectsWith(makeUpdater(fetchImpl, dir).downloadUpdate(check), 'HTTP_ERROR');
    assert.equal(err.status, 500);
    assert.equal(fetchImpl.calls.length, 1);
    assertSanitized(err, ['SECRET', 'sk-unit-key', 'http', 'server error']);
    assert.deepEqual(fs.readdirSync(dir), []);

    // 302 → 外站
    fetchImpl = makeMockFetch({
      [RELEASES_LATEST_URL]: jsonResponse(fixture.release),
      [MANIFEST_URL]: bytesResponse(fixture.manifestBuf),
      [INSTALLER_URL]: () => redirectResponse('https://evil.example/' + ASSET_NAME)
    });
    err = await rejectsWith(makeUpdater(fetchImpl, dir).downloadUpdate(check), 'REDIRECT_NOT_ALLOWED');
    assert.equal(fetchImpl.calls.length, 1, '外站重定向不应被请求');
    assertSanitized(err, ['evil.example', 'http']);
    assert.deepEqual(fs.readdirSync(dir), []);

    // 302 → github.com 其它仓库
    fetchImpl = makeMockFetch({
      [RELEASES_LATEST_URL]: jsonResponse(fixture.release),
      [MANIFEST_URL]: bytesResponse(fixture.manifestBuf),
      [INSTALLER_URL]: () =>
        redirectResponse(
          'https://github.com/attacker/DaFeiYuGO/releases/download/' + TAG + '/' + ASSET_NAME
        )
    });
    err = await rejectsWith(makeUpdater(fetchImpl, dir).downloadUpdate(check), 'REDIRECT_NOT_ALLOWED');
    assert.equal(fetchImpl.calls.length, 1);
    assert.deepEqual(fs.readdirSync(dir), []);

    // 302 → http 降级
    fetchImpl = makeMockFetch({
      [RELEASES_LATEST_URL]: jsonResponse(fixture.release),
      [MANIFEST_URL]: bytesResponse(fixture.manifestBuf),
      [INSTALLER_URL]: () =>
        redirectResponse('http://release-assets.githubusercontent.com/github-production-release-asset/x')
    });
    err = await rejectsWith(makeUpdater(fetchImpl, dir).downloadUpdate(check), 'REDIRECT_NOT_ALLOWED');
    assert.equal(fetchImpl.calls.length, 1);

    // fetch 实现自动跟随到外站（response.url 非白名单）→ REDIRECT_NOT_ALLOWED
    fetchImpl = makeMockFetch({
      [RELEASES_LATEST_URL]: jsonResponse(fixture.release),
      [MANIFEST_URL]: bytesResponse(fixture.manifestBuf),
      [INSTALLER_URL]: () => atUrl(bytesResponse(fixture.payload), 'https://evil.example/' + ASSET_NAME)
    });
    err = await rejectsWith(makeUpdater(fetchImpl, dir).downloadUpdate(check), 'REDIRECT_NOT_ALLOWED');
    assert.equal(fetchImpl.calls.length, 1);
    assert.deepEqual(fs.readdirSync(dir), []);
  });
});

test('downloadUpdate：onProgress 抛异常不影响下载；非函数回调被忽略；取消与流超时都会清理 .part', async () => {
  const fixture = makeFixture();

  // onProgress 抛错
  await withTempDir(async (dir) => {
    const updater = makeUpdater(standardFetch(fixture), dir);
    const check = await updater.checkForUpdate();
    let callbacks = 0;
    const dl = await updater.downloadUpdate(check, {
      onProgress: () => {
        callbacks++;
        throw new Error('renderer window gone');
      }
    });
    assert.ok(callbacks > 0);
    assert.equal(dl.reused, false);
    assert.deepEqual(fs.readFileSync(dl.path), fixture.payload);
    // 非函数 onProgress 直接忽略（复用路径）
    const dl2 = await updater.downloadUpdate(check, { onProgress: 'not-a-function' });
    assert.equal(dl2.reused, true);
  });

  // 预取消的 signal：check 不发请求；download 不发请求、不写 .part
  let fetchCount = 0;
  const neverFetch = async () => {
    fetchCount++;
    throw new Error('should not fetch');
  };
  const preAborted = new AbortController();
  preAborted.abort();
  await rejectsWith(makeUpdater(neverFetch).checkForUpdate({ signal: preAborted.signal }), 'ABORTED');
  assert.equal(fetchCount, 0);
  await withTempDir(async (dir) => {
    const check = await makeUpdater(standardFetch(fixture), dir).checkForUpdate();
    const dlUpdater = makeUpdater(neverFetch, dir);
    await rejectsWith(dlUpdater.downloadUpdate(check, { signal: preAborted.signal }), 'ABORTED');
    assert.equal(fetchCount, 0);
    assert.deepEqual(fs.readdirSync(dir), []);
  });

  // 下载中取消（在 onProgress 中 abort）→ ABORTED，.part 清理、无最终文件、无 done
  await withTempDir(async (dir) => {
    const fetchImpl = makeMockFetch({
      [RELEASES_LATEST_URL]: jsonResponse(fixture.release),
      [MANIFEST_URL]: bytesResponse(fixture.manifestBuf),
      [INSTALLER_URL]: () => hangingStreamResponse([fixture.payload.subarray(0, 4096)])
    });
    const updater = makeUpdater(fetchImpl, dir, { stallTimeoutMs: 5000 });
    const check = await updater.checkForUpdate();
    const ac = new AbortController();
    const events = [];
    const err = await rejectsWith(
      updater.downloadUpdate(check, {
        signal: ac.signal,
        onProgress: (ev) => {
          events.push(ev);
          if (ev.phase === 'download' && ev.loaded > 0) ac.abort();
        }
      }),
      'ABORTED'
    );
    assert.ok(events.some((ev) => ev.phase === 'download' && ev.loaded > 0));
    assert.ok(!events.some((ev) => ev.phase === 'done'));
    assert.match(err.message, /取消/);
    assert.deepEqual(fs.readdirSync(dir), [], '取消后应清理 .part，且不得出现最终文件');
  });

  // 下载流长时间无数据 → stall TIMEOUT，.part 清理、无最终文件
  await withTempDir(async (dir) => {
    const fetchImpl = makeMockFetch({
      [RELEASES_LATEST_URL]: jsonResponse(fixture.release),
      [MANIFEST_URL]: bytesResponse(fixture.manifestBuf),
      [INSTALLER_URL]: () => hangingStreamResponse([fixture.payload.subarray(0, 4096)])
    });
    const updater = makeUpdater(fetchImpl, dir, { stallTimeoutMs: 80, timeoutMs: 3000 });
    const check = await updater.checkForUpdate();
    const events = [];
    const err = await rejectsWith(
      updater.downloadUpdate(check, { onProgress: (ev) => events.push(ev) }),
      'TIMEOUT'
    );
    assert.match(err.message, /超时/);
    assert.ok(events.some((ev) => ev.phase === 'download' && ev.loaded === 4096), '应已收到第一块数据');
    assert.ok(!events.some((ev) => ev.phase === 'done'));
    assert.deepEqual(fs.readdirSync(dir), [], '超时后应清理 .part');
    // 超时后应由 finally 释放并发锁：同实例可立即再次调用（这里复用已不存在的文件会重新联网，mock 再次给挂起流）
    assert.equal(updater._activeDownload, null);
  });
});

test('downloadUpdate：并发调用抛 DOWNLOAD_IN_PROGRESS；第一个下载完成后的结果正确', async () => {
  await withTempDir(async (dir) => {
    const fixture = makeFixture();
    const gate = deferred();
    let installerRequested = false;
    const fetchImpl = makeMockFetch({
      [RELEASES_LATEST_URL]: jsonResponse(fixture.release),
      [MANIFEST_URL]: bytesResponse(fixture.manifestBuf),
      [INSTALLER_URL]: () => {
        installerRequested = true;
        return gatedStreamResponse(
          [fixture.payload.subarray(0, 8000), fixture.payload.subarray(8000)],
          gate
        );
      }
    });
    const updater = makeUpdater(fetchImpl, dir, { stallTimeoutMs: 5000 });
    const check = await updater.checkForUpdate();
    const first = updater.downloadUpdate(check);
    const startedAt = Date.now();
    while (!installerRequested) {
      if (Date.now() - startedAt > 3000) throw new Error('download did not start in time');
      await sleep(5);
    }
    const second = updater.downloadUpdate(check);
    await rejectsWith(second, 'DOWNLOAD_IN_PROGRESS');
    assert.equal(installerRequested, true);
    gate.resolve();
    const dl = await first;
    assert.equal(dl.reused, false);
    assert.deepEqual(fs.readFileSync(dl.path), fixture.payload);
    assert.deepEqual(fs.readdirSync(dir), [ASSET_NAME]);
    assert.equal(updater._activeDownload, null);
    // 锁已释放：再次调用可复用已有文件
    const dl2 = await updater.downloadUpdate(check);
    assert.equal(dl2.reused, true);
  });
});

test('downloadUpdate：无更新/降级/伪造或错配检查结果一律拒绝，且不发起任何网络请求、不写盘', async () => {
  await withTempDir(async (dir) => {
    const fixture = makeFixture();
    let fetchCalls = 0;
    const neverFetch = async () => {
      fetchCalls++;
      throw new Error('should not fetch');
    };
    const check = await makeUpdater(standardFetch(fixture), dir).checkForUpdate();
    const base = JSON.parse(JSON.stringify(check));
    assert.equal(base.updateAvailable, true);

    const cases = [
      { name: 'null 结果', result: null, code: 'BAD_DOWNLOAD_RESULT' },
      { name: 'undefined 结果', result: undefined, code: 'BAD_DOWNLOAD_RESULT' },
      { name: '非对象结果', result: 'check-result', code: 'BAD_DOWNLOAD_RESULT' },
      { name: 'updateAvailable:false', result: { ...base, updateAvailable: false }, code: 'NO_UPDATE' },
      { name: 'updateAvailable 非严格 true', result: { ...base, updateAvailable: 'true' }, code: 'NO_UPDATE' },
      { name: '缺少 manifest', result: { ...base, manifest: null }, code: 'BAD_DOWNLOAD_RESULT' },
      { name: '缺少 asset', result: { ...base, asset: null }, code: 'BAD_DOWNLOAD_RESULT' },
      { name: '本地版本更高 → DOWNGRADE', result: base, code: 'DOWNGRADE', updaterOptions: { currentVersion: '0.8.0' } },
      { name: '本地同版本 → DOWNGRADE', result: base, code: 'DOWNGRADE', updaterOptions: { currentVersion: '0.7.0' } },
      {
        name: 'manifest 版本比 latest 旧',
        result: { ...base, manifest: { ...base.manifest, version: '0.6.0' } },
        code: 'VERSION_MISMATCH'
      },
      {
        name: 'manifest 版本比 latest 新',
        result: { ...base, manifest: { ...base.manifest, version: '0.9.0' } },
        code: 'VERSION_MISMATCH'
      },
      { name: 'latestVersion 非法', result: { ...base, latestVersion: 'latest' }, code: 'BAD_DOWNLOAD_RESULT' },
      { name: 'release.tag 非法', result: { ...base, release: { ...base.release, tag: 'latest' } }, code: 'BAD_DOWNLOAD_RESULT' },
      {
        name: 'asset.name 与清单不一致',
        result: { ...base, asset: { ...base.asset, name: 'Other.exe' } },
        code: 'BAD_DOWNLOAD_RESULT'
      },
      {
        name: 'asset.size 与清单不一致',
        result: { ...base, asset: { ...base.asset, size: base.asset.size + 1 } },
        code: 'BAD_DOWNLOAD_RESULT'
      },
      {
        name: 'asset.sha256 与清单不一致',
        result: { ...base, asset: { ...base.asset, sha256: 'f'.repeat(64) } },
        code: 'BAD_DOWNLOAD_RESULT'
      },
      {
        name: 'asset.url 为外站',
        result: { ...base, asset: { ...base.asset, url: 'https://evil.example/' + ASSET_NAME } },
        code: 'UNSAFE_URL'
      },
      {
        name: 'asset.url 为 http',
        result: {
          ...base,
          asset: { ...base.asset, url: 'http://github.com/' + GITHUB_REPO + '/releases/download/' + TAG + '/' + ASSET_NAME }
        },
        code: 'UNSAFE_URL'
      },
      {
        name: 'asset.url 为其它仓库',
        result: {
          ...base,
          asset: { ...base.asset, url: 'https://github.com/attacker/DaFeiYuGO/releases/download/' + TAG + '/' + ASSET_NAME }
        },
        code: 'UNSAFE_URL'
      },
      {
        name: 'asset.url 为错误 tag',
        result: {
          ...base,
          asset: { ...base.asset, url: 'https://github.com/' + GITHUB_REPO + '/releases/download/v9.9.9/' + ASSET_NAME }
        },
        code: 'UNSAFE_URL'
      },
      {
        name: 'asset.url 为错误文件名',
        result: {
          ...base,
          asset: { ...base.asset, url: 'https://github.com/' + GITHUB_REPO + '/releases/download/' + TAG + '/Other.exe' }
        },
        code: 'UNSAFE_URL'
      },
      {
        name: 'manifest.asset 路径穿越',
        result: { ...base, manifest: { ...base.manifest, asset: '../evil.exe' } },
        code: 'UNSAFE_ASSET_NAME'
      },
      {
        name: 'manifest.size 非法',
        result: { ...base, manifest: { ...base.manifest, size: 0 } },
        code: 'BAD_MANIFEST'
      },
      {
        name: 'manifest.sha256 非法',
        result: { ...base, manifest: { ...base.manifest, sha256: 'abc' } },
        code: 'BAD_MANIFEST'
      }
    ];

    for (const c of cases) {
      const updater = makeUpdater(neverFetch, dir, c.updaterOptions || {});
      const err = await rejectsWith(updater.downloadUpdate(c.result), c.code);
      assert.equal(fetchCalls, 0, c.name + '：不应发起下载请求');
      assert.deepEqual(fs.readdirSync(dir), [], c.name + '：不应写盘');
      assertSanitized(err, ['evil.example', 'attacker', 'http://', 'https://']);
    }
    assert.equal(updaterModule.GITHUB_REPO, GITHUB_REPO);
  });
});

test('全程无 console 日志；请求不含 Authorization/Cookie；下载结果与错误不泄露签名 URL、token 或密钥', async () => {
  await withTempDir(async (dir) => {
    const fixture = makeFixture({ digest: 'sha256:' + PAYLOAD_SHA });
    const fetchImpl = makeMockFetch({
      [RELEASES_LATEST_URL]: jsonResponse(fixture.release),
      [MANIFEST_URL]: redirectResponse(CDN_MANIFEST_URL),
      [CDN_MANIFEST_URL]: bytesResponse(fixture.manifestBuf),
      [INSTALLER_URL]: redirectResponse(CDN_INSTALLER_URL),
      [CDN_INSTALLER_URL]: bytesResponse(fixture.payload)
    });
    const methods = ['log', 'info', 'warn', 'error', 'debug'];
    const originals = {};
    const captured = [];
    for (const method of methods) {
      originals[method] = console[method];
      console[method] = (...args) => captured.push([method, ...args]);
    }
    try {
      const updater = makeUpdater(fetchImpl, dir);
      const res = await updater.checkForUpdate();
      const dl = await updater.downloadUpdate(res);
      assert.equal(dl.reused, false);
      const resultText = JSON.stringify(res) + JSON.stringify(dl);
      assert.ok(!resultText.includes('SIGNATURE-SECRET'));
      assert.ok(!resultText.includes('X-Amz'));
      assert.ok(!resultText.includes('Authorization'));
      assert.ok(!resultText.includes('Cookie'));
      for (const call of fetchImpl.calls) {
        const headerNames = Object.keys(call.headers || {}).map((name) => name.toLowerCase());
        assert.ok(!headerNames.includes('authorization'), '不应发送 Authorization');
        assert.ok(!headerNames.includes('proxy-authorization'));
        assert.ok(!headerNames.includes('cookie'));
        assert.equal(call.method, 'GET');
        assert.equal(call.redirect, 'manual');
      }
    } finally {
      for (const method of methods) console[method] = originals[method];
    }
    assert.deepEqual(captured, [], '更新模块不应向 console 输出任何日志');
    assert.deepEqual(fs.readdirSync(dir), [ASSET_NAME]);
  });

  // 失败路径（哈希错误）同样不带签名 / 原始错误文本
  await withTempDir(async (dir) => {
    const fixture = makeFixture();
    const tampered = Buffer.from(fixture.payload);
    tampered[0] ^= 0xff;
    const fetchImpl = standardFetch(fixture, { installerResponse: bytesResponse(tampered) });
    const updater = makeUpdater(fetchImpl, dir);
    const check = await updater.checkForUpdate();
    const err = await rejectsWith(updater.downloadUpdate(check), 'HASH_MISMATCH');
    assertSanitized(err, ['SIGNATURE-SECRET', 'X-Amz', 'http', 'token', 'Authorization', 'Cookie', 'sk-']);
    assert.deepEqual(fs.readdirSync(dir), []);
  });
});

test('Updater 构造与辅助：版本/目录参数校验、currentVersion 归一化、fetch 缺失 NO_FETCH、默认目录', async () => {
  assert.throws(
    () => new Updater({}),
    (err) => err instanceof UpdaterError && err.code === 'INVALID_VERSION'
  );
  assert.throws(
    () => new Updater({ currentVersion: 'abc' }),
    (err) => err instanceof UpdaterError && err.code === 'INVALID_VERSION'
  );
  assert.throws(
    () => new Updater({ currentVersion: '1.0' }),
    (err) => err instanceof UpdaterError && err.code === 'INVALID_VERSION'
  );
  assert.throws(
    () => new Updater({ currentVersion: '0.6.1', downloadDir: '' }),
    (err) => err instanceof UpdaterError && err.code === 'INVALID_ARGUMENT'
  );
  assert.throws(
    () => new Updater({ currentVersion: '0.6.1', downloadDir: 42 }),
    (err) => err instanceof UpdaterError && err.code === 'INVALID_ARGUMENT'
  );

  const dir = path.join(os.tmpdir(), 'dafeiyu-updater-ctor-check');
  const updater = new Updater({ currentVersion: 'v0.6.1', downloadDir: dir });
  assert.equal(updater.currentVersion, '0.6.1');
  assert.equal(updater.downloadDir, path.resolve(dir));
  assert.equal(updater.downloadPathFor(ASSET_NAME), path.resolve(dir, ASSET_NAME));
  assert.equal(updater.allowPrerelease, false);
  assert.equal(updater.timeoutMs, DEFAULT_TIMEOUT_MS);
  assert.equal(updater.stallTimeoutMs, DEFAULT_STALL_TIMEOUT_MS);
  assert.equal(updater.maxRedirects, updaterModule.MAX_REDIRECTS);
  // 非法 timeout / maxRedirects 回退默认；0 允许关闭 stall 超时
  const tuned = new Updater({
    currentVersion: '0.6.1',
    downloadDir: dir,
    timeoutMs: -5,
    stallTimeoutMs: 0,
    maxRedirects: 999
  });
  assert.equal(tuned.timeoutMs, DEFAULT_TIMEOUT_MS);
  assert.equal(tuned.stallTimeoutMs, 0);
  assert.equal(tuned.maxRedirects, 10);

  const defaultDir = new Updater({ currentVersion: '0.6.1' });
  assert.equal(defaultDir.downloadDir, updaterModule.DEFAULT_DOWNLOAD_DIR);

  // 没有可用 fetch（显式屏蔽 globalThis.fetch）→ NO_FETCH，且错误不含 URL
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
  try {
    Object.defineProperty(globalThis, 'fetch', { value: undefined, configurable: true, writable: true });
    const noFetch = new Updater({ currentVersion: '0.6.1', downloadDir: dir });
    assert.equal(noFetch.fetchImpl, null);
    const err = await rejectsWith(noFetch.checkForUpdate(), 'NO_FETCH');
    assertSanitized(err, ['http', 'api.github.com']);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'fetch', descriptor);
    else delete globalThis.fetch;
  }
});

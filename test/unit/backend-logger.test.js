'use strict';

/**
 * v0.7 主进程实时日志（src/main/logger.js）单测。
 * 覆盖：立即落盘、初始系统摘要、轮转与保留、密钥脱敏、聊天原文默认不落盘、
 * 长字符串/深度/循环引用/Error 限长、tail、导出（表头 + 系统信息 + 全量日志 + 上限）、
 * 读取时再脱敏、坏行容忍、磁盘异常不抛异常、clear/close。
 * 全部使用系统临时目录，不触碰真实 userData。
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  AppLogger,
  LOG_LEVELS,
  DEFAULT_LOGGER_OPTIONS,
  REDACTED,
  CHAT_OMITTED,
  redactText,
  isSecretKey,
} = require('../../src/main/logger.js');

const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;

// ---------------------------------------------------------------------------
// 测试辅助
// ---------------------------------------------------------------------------

function makeTmp(t, prefix = 'dafeiyu-logger-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
    } catch {
      /* 临时目录清理失败不影响断言 */
    }
  });
  return dir;
}

/** 每次调用前进 stepMs 的确定性时钟（ISO 字符串 / Date 皆可）。 */
function makeClock(start = '2026-12-18T11:00:00.000Z', stepMs = 1000) {
  const base = new Date(start).getTime();
  let tick = 0;
  return () => new Date(base + tick++ * stepMs);
}

function readLines(file) {
  return fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.length > 0);
}

function readEntries(file) {
  return readLines(file).map((line) => JSON.parse(line));
}

/** 按 main.log、main.log.1、main.log.2 … 排序的留存文件列表。 */
function allLogFiles(dir) {
  return fs
    .readdirSync(dir)
    .filter((name) => /^main\.log(?:\.\d+)?$/.test(name))
    .sort((a, b) => {
      const ai = a === 'main.log' ? 0 : Number(a.slice('main.log.'.length));
      const bi = b === 'main.log' ? 0 : Number(b.slice('main.log.'.length));
      return ai - bi;
    });
}

function byteLength(text) {
  return Buffer.byteLength(text, 'utf8');
}

function localStamp(date) {
  const p = (n) => (n < 10 ? '0' + n : String(n));
  return (
    date.getFullYear() +
    p(date.getMonth() + 1) +
    p(date.getDate()) +
    '-' +
    p(date.getHours()) +
    p(date.getMinutes()) +
    p(date.getSeconds())
  );
}

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

// ---------------------------------------------------------------------------
// 1. 立即落盘 / 初始系统摘要 / 条目结构 / 默认配置 / close 为空操作
// ---------------------------------------------------------------------------

test('构造即创建目录与 main.log，每条日志立即同步落盘（无需 close），含初始系统摘要', (t) => {
  const tmp = makeTmp(t);
  const logsDir = path.join(tmp, 'logs');
  const logger = new AppLogger({
    dir: logsDir,
    now: makeClock(),
    appVersion: '0.7.0-unit',
    appName: 'DaFeiYuGO Test',
    isPackaged: false,
  });
  const file = path.join(logsDir, 'main.log');

  assert.equal(logger.filePath, file);
  assert.ok(fs.existsSync(logsDir), '构造时应创建日志目录');
  assert.ok(fs.existsSync(file), '构造时应已创建 main.log 并写入初始系统摘要');

  // 不调用 close / flush，立刻可读。
  let entries = readEntries(file);
  assert.equal(entries.length, 1, '构造后应有一条 system.summary');
  const summary = entries[0];
  assert.deepEqual(Object.keys(summary), ['ts', 'level', 'scope', 'event', 'data']);
  assert.match(summary.ts, ISO_RE);
  assert.equal(summary.level, 'info');
  assert.equal(summary.scope, 'system');
  assert.equal(summary.event, 'system.summary');
  assert.equal(summary.data.appVersion, '0.7.0-unit');
  assert.equal(summary.data.appName, 'DaFeiYuGO Test');
  assert.equal(summary.data.isPackaged, false);
  assert.equal(summary.data.nodeVersion, process.version);
  assert.equal(summary.data.platform, process.platform);
  assert.equal(summary.data.arch, process.arch);
  assert.ok(summary.data.osType.length > 0);
  assert.ok(summary.data.osRelease.length > 0);
  assert.ok(Number.isFinite(summary.data.totalMemoryMB));
  assert.ok(summary.data.cpuCount >= 1);
  assert.equal(summary.data.logDir, logsDir);
  assert.equal(summary.data.logFile, file);
  assert.equal(summary.data.loggerVersion, '1.0.0');
  assert.ok(!/\bsk-[A-Za-z0-9_-]{6,}/.test(JSON.stringify(summary)), '系统摘要不应携带密钥');

  // 写入一条日志后立即读盘（没有 close）：
  const returned = logger.info('app', 'boot.ready', { version: '0.7.0-unit', ready: true });
  entries = readEntries(file);
  assert.equal(entries.length, 2);
  const first = entries[1];
  assert.deepEqual(Object.keys(first), ['ts', 'level', 'scope', 'event', 'data']);
  assert.match(first.ts, ISO_RE);
  assert.equal(first.level, 'info');
  assert.equal(first.scope, 'app');
  assert.equal(first.event, 'boot.ready');
  assert.deepEqual(first.data, { version: '0.7.0-unit', ready: true });
  assert.deepEqual(returned, first, '方法应返回实际写入的 entry（与磁盘内容一致）');

  // debug / warn / error 同样逐条立刻落盘：
  logger.debug('dbg', 'debug.event', { n: 1 });
  assert.equal(readEntries(file).length, 3);
  assert.equal(readEntries(file).at(-1).level, 'debug');
  logger.warn('warn', 'warn.event', { n: 2 });
  assert.equal(readEntries(file).length, 4);
  assert.equal(readEntries(file).at(-1).level, 'warn');
  logger.error('err', 'error.event', { n: 3 });
  assert.equal(readEntries(file).length, 5);
  assert.equal(readEntries(file).at(-1).level, 'error');
  assert.equal(logger.log('info', 'log', 'generic.event', { n: 4 }).level, 'info');
  assert.equal(readEntries(file).at(-1).event, 'generic.event');

  const raw = fs.readFileSync(file, 'utf8');
  assert.ok(raw.endsWith('\n'), 'JSONL 每行以换行结尾');
  assert.equal(raw.split('\n').filter(Boolean).length, 6, '每条日志恰好一行 JSON');

  // close() 是空操作：调用后仍可继续写。
  assert.equal(logger.close(), undefined);
  logger.info('app', 'after.close', { ok: true });
  assert.equal(readEntries(file).at(-1).event, 'after.close');

  // 默认配置：2 MiB、保留 3 个旧档、main.log、level=debug。
  const defaults = new AppLogger({ dir: path.join(tmp, 'defaults'), autoSystemSummary: false });
  const status = defaults.getStatus();
  assert.equal(status.maxBytes, DEFAULT_MAX_BYTES);
  assert.equal(status.maxFiles, 3);
  assert.equal(status.fileName, 'main.log');
  assert.equal(status.level, 'debug');
  assert.equal(DEFAULT_LOGGER_OPTIONS.maxBytes, DEFAULT_MAX_BYTES);
  assert.equal(DEFAULT_LOGGER_OPTIONS.maxFiles, 3);
  assert.equal(DEFAULT_LOGGER_OPTIONS.includeChatContent, false);
  assert.deepEqual(Object.keys(LOG_LEVELS), ['debug', 'info', 'warn', 'error']);

  // userDataDir → <userDataDir>/logs/main.log
  const fromUserData = new AppLogger({ userDataDir: path.join(tmp, 'userdata'), autoSystemSummary: false });
  assert.equal(fromUserData.dir, path.join(tmp, 'userdata', 'logs'));
  assert.equal(fromUserData.filePath, path.join(tmp, 'userdata', 'logs', 'main.log'));
  assert.ok(fs.existsSync(fromUserData.dir), '应创建 <userDataDir>/logs');

  // dir 的别名 logDir
  const alias = new AppLogger({ logDir: path.join(tmp, 'alias-logs'), autoSystemSummary: false });
  assert.equal(alias.filePath, path.join(tmp, 'alias-logs', 'main.log'));
});

// ---------------------------------------------------------------------------
// 2. writeSystemSummary(extra) / 级别过滤 / 标签归一化
// ---------------------------------------------------------------------------

test('writeSystemSummary(extra) 写入补充系统信息；level 过滤与级别别名生效；系统摘要不被过滤', (t) => {
  const tmp = makeTmp(t);

  const logger = new AppLogger({
    dir: path.join(tmp, 'logs'),
    autoSystemSummary: false,
    now: makeClock(),
    appVersion: '0.7.0-base',
  });
  const ret = logger.writeSystemSummary({
    appVersion: '0.7.0-helper',
    electronVersion: '32.3.3-test',
    featureFlags: { logging: true },
  });
  assert.equal(ret.level, 'info');
  assert.equal(ret.scope, 'system');
  assert.equal(ret.event, 'system.summary');
  assert.equal(ret.data.appVersion, '0.7.0-helper');
  assert.equal(ret.data.electronVersion, '32.3.3-test');
  assert.deepEqual(ret.data.featureFlags, { logging: true });
  assert.equal(ret.data.nodeVersion, process.version);
  assert.ok(ret.data.totalMemoryMB > 0);

  // extra 并入本实例系统信息，后续导出表头包含补充信息。
  const ex = logger.exportText();
  assert.ok(ex.includes('appVersion: 0.7.0-helper'));
  assert.ok(ex.includes('electronVersion: 32.3.3-test'));
  assert.ok(ex.includes('featureFlags: {"logging":true}'));
  assert.equal(logger.getSystemInfo().appVersion, '0.7.0-helper');

  // 级别过滤：level='warn' 时 debug/info 不写、warn/error 写；系统摘要强制写入。
  const warnOnly = new AppLogger({
    dir: path.join(tmp, 'warn'),
    level: 'warn',
    autoSystemSummary: false,
    now: makeClock(),
  });
  assert.equal(warnOnly.debug('app', 'dropped.debug', { a: 1 }), null);
  assert.equal(warnOnly.info('app', 'dropped.info', { a: 1 }), null);
  assert.deepEqual(warnOnly.tail(10), []);
  const warned = warnOnly.warn('app', 'kept.warn', { a: 2 });
  assert.ok(warned);
  const errored = warnOnly.error('app', 'kept.error', { a: 3 });
  assert.ok(errored);
  assert.deepEqual(readEntries(warnOnly.filePath).map((e) => e.event), ['kept.warn', 'kept.error']);
  const forced = warnOnly.writeSystemSummary();
  assert.ok(forced, '系统摘要不受 level 过滤');
  assert.equal(warnOnly.tail(10).at(-1).event, 'system.summary');
  assert.equal(warnOnly.getStatus().level, 'warn');

  // 级别别名：warning → warn，err → error；未知级别回退 info。
  const alias = new AppLogger({ dir: path.join(tmp, 'alias'), autoSystemSummary: false, now: makeClock() });
  assert.equal(alias.log('warning', 'app', 'alias.warning', {}).level, 'warn');
  assert.equal(alias.log('err', 'app', 'alias.err', {}).level, 'error');
  assert.equal(alias.log('not-a-level', 'app', 'alias.unknown', {}).level, 'info');

  // scope / event 清洗：去控制字符、折叠空白、限长、密钥脱敏、空值回退。
  const sanitized = alias.info('  my\nscope\t ', 'evt\tname\nline', { ok: true });
  assert.equal(sanitized.scope, 'my scope');
  assert.equal(sanitized.event, 'evt name line');
  const longScope = 'S'.repeat(200);
  const longEvent = 'E'.repeat(400);
  const bounded = alias.info(longScope, longEvent, { ok: true });
  assert.ok(Array.from(bounded.scope).length <= 64 + '…[truncated]'.length);
  assert.ok(Array.from(bounded.event).length <= 120 + '…[truncated]'.length);
  assert.ok(bounded.scope.startsWith('SSSS'));
  const fallback = alias.info('', '', { ok: true });
  assert.equal(fallback.scope, 'app');
  assert.equal(fallback.event, 'log');
  const secretEvent = alias.info('app', 'failed with sk-in-event-123456', {});
  assert.ok(!secretEvent.event.includes('sk-in-event-123456'), 'event 标签也会脱敏');
  assert.ok(secretEvent.event.includes('sk-[REDACTED]'));
});

// ---------------------------------------------------------------------------
// 3. 大小轮转与保留
// ---------------------------------------------------------------------------

test('按大小轮转并保留 maxFiles 个旧档：main.log + .1...，旧档被淘汰，单文件不超 maxBytes', (t) => {
  const tmp = makeTmp(t);
  const logger = new AppLogger({
    dir: path.join(tmp, 'logs'),
    maxBytes: 1500,
    maxFiles: 3,
    autoSystemSummary: false, // 让轮转只由本轮写入驱动，便于精确断言
    now: makeClock(),
  });

  const TOTAL = 60;
  for (let i = 0; i < TOTAL; i++) logger.info('rotate', 'rotate.tick', { seq: i, pad: 'x'.repeat(120) });

  const files = allLogFiles(logger.dir);
  assert.deepEqual(files, ['main.log', 'main.log.1', 'main.log.2', 'main.log.3'], '只保留 main.log + 3 个旧档');
  assert.ok(!fs.existsSync(path.join(logger.dir, 'main.log.4')), '最旧旧档应被删除');
  assert.ok(!fs.existsSync(path.join(logger.dir, 'main.log.5')));

  // 每个文件都 ≤ maxBytes，且每行都是合法 JSON、条数与行数一致。
  const perFile = {};
  for (const name of files) {
    const p = path.join(logger.dir, name);
    const size = fs.statSync(p).size;
    assert.ok(size > 0 && size <= 1500, name + ' 大小应 ≤ 1500，实际 ' + size);
    const entries = readEntries(p);
    assert.equal(entries.length, readLines(p).length);
    perFile[name] = entries;
  }

  // 旧 → 新：.3 → .2 → .1 → main.log；seq 连续递增。
  const ordered = ['main.log.3', 'main.log.2', 'main.log.1', 'main.log'].flatMap((name) => perFile[name]);
  const seqs = ordered.map((e) => e.data.seq);
  for (let i = 1; i < seqs.length; i++) assert.equal(seqs[i], seqs[i - 1] + 1, '留存条目应连续且有序');
  assert.equal(seqs.at(-1), TOTAL - 1, '最新一条在 main.log 末尾');
  assert.ok(seqs[0] > 0, '较旧条目应已随轮转淘汰');
  assert.ok(seqs.length < TOTAL, '留存条数应少于写入总数');
  assert.equal(perFile['main.log'].at(-1).data.seq, TOTAL - 1);
  // main.log.1 是最近一次轮转出来的旧档；它的最后一条早于 main.log 的第一条。
  assert.ok(perFile['main.log.1'].at(-1).data.seq < perFile['main.log'][0].data.seq);
  assert.ok(perFile['main.log.2'].at(-1).data.seq < perFile['main.log.1'][0].data.seq);
  assert.ok(perFile['main.log.3'].at(-1).data.seq < perFile['main.log.2'][0].data.seq);

  // tail 跨旧档读出全部留存条目，与逐文件拼接一致。
  const tailAll = logger.tail(5000);
  assert.deepEqual(tailAll.map((e) => e.data.seq), seqs);
  assert.deepEqual(tailAll.map((e) => e.ts), ordered.map((e) => e.ts));

  // 状态汇总与磁盘一致。
  const status = logger.getStatus();
  assert.deepEqual(status.files.map((f) => f.name), files);
  assert.equal(status.totalBytes, files.reduce((sum, name) => sum + fs.statSync(path.join(logger.dir, name)).size, 0));
  assert.equal(status.exists, true);
  assert.equal(status.lastError, null);

  // maxFiles = 0：只保留 main.log，轮转即清空旧内容。
  const logger0 = new AppLogger({
    dir: path.join(tmp, 'logs0'),
    maxBytes: 700,
    maxFiles: 0,
    autoSystemSummary: false,
    now: makeClock(),
  });
  for (let i = 0; i < 20; i++) logger0.info('rotate', 'zero.tick', { seq: i, pad: 'z'.repeat(100) });
  assert.deepEqual(allLogFiles(logger0.dir), ['main.log'], 'maxFiles=0 不保留旧档');
  assert.ok(fs.statSync(logger0.filePath).size <= 700);
  const zeroEntries = readEntries(logger0.filePath);
  assert.equal(zeroEntries.at(-1).data.seq, 19);
  assert.ok(zeroEntries[0].data.seq > 0, '旧内容应已被轮转丢弃');
  assert.ok(logger0.tail(1000).every((e) => e.data.pad === 'z'.repeat(100) || e.event === 'system.summary'));
});

// ---------------------------------------------------------------------------
// 4. 密钥脱敏
// ---------------------------------------------------------------------------

test('密钥脱敏：敏感键名、Bearer/sk-/apiKey=/URL userinfo，落盘、tail 与导出均不泄露', (t) => {
  const tmp = makeTmp(t);
  const logger = new AppLogger({
    dir: path.join(tmp, 'logs'),
    now: makeClock(),
    appVersion: '0.7.0-redact',
  });

  const secrets = {
    apiKey: 'sk-test-1234567890abcdef',
    bearer: 'BearerTokenValueXYZ',
    token: 'tok-abcdef-123456',
    password: 'hunter2-password',
    rawApiKey: 'raw-api-key-abc123',
    accessToken: 'secret-access-123',
    refreshToken: 'refresh-secret-456',
    tokenValue: 'opaque-token-value-999',
    innerBearer: 'inner-bearer-xyz',
    urlPass: 'user-pass-in-url',
    urlKey: 'sk-url-key-abcdef',
    errorKey: 'sk-err-secret-12345',
  };
  const data = {
    apiKey: secrets.apiKey,
    api_key: secrets.apiKey,
    nested: {
      token: secrets.token,
      password: secrets.password,
      authorization: 'Bearer ' + secrets.bearer,
      'api key': secrets.rawApiKey,
      accessToken: secrets.accessToken,
      refreshToken: secrets.refreshToken,
      tokenValue: secrets.tokenValue,
      header: 'Bearer ' + secrets.innerBearer,
      hasApiKey: true,
      tokenCount: 42,
      maxTokens: 4096,
      prompt_tokens: 128,
      safe: 'hello world',
    },
    note:
      'Authorization: Bearer ' +
      secrets.bearer +
      ' apiKey=' +
      secrets.apiKey +
      ' password=' +
      secrets.password +
      ' sk-' +
      'inline-secret-98765',
    url: 'https://alice:' + secrets.urlPass + '@example.com/path?api_key=' + secrets.urlKey + '&x=1',
    error: Object.assign(new Error('boom ' + secrets.errorKey), { code: 'E_UPSTREAM' }),
  };
  logger.error('ai', 'request.failed', data);

  const raw = fs.readFileSync(logger.filePath, 'utf8');
  for (const [name, secret] of Object.entries(secrets)) {
    assert.ok(!raw.includes(secret), '落盘原文不应包含 ' + name + ' 的明文');
  }
  assert.ok(!raw.includes('inline-secret-98765'));
  assert.ok(raw.includes(REDACTED));

  const entry = readEntries(logger.filePath).find((e) => e.event === 'request.failed');
  const d = entry.data;
  assert.equal(d.apiKey, REDACTED);
  assert.equal(d.api_key, REDACTED);
  assert.equal(d.nested.token, REDACTED);
  assert.equal(d.nested.password, REDACTED);
  assert.equal(d.nested.authorization, REDACTED);
  assert.equal(d.nested['api key'], REDACTED);
  assert.equal(d.nested.accessToken, REDACTED);
  assert.equal(d.nested.refreshToken, REDACTED);
  assert.equal(d.nested.tokenValue, REDACTED);
  assert.equal(d.nested.header, 'Bearer ' + REDACTED);
  // 布尔 / 用量字段不应被误脱敏。
  assert.equal(d.nested.hasApiKey, true);
  assert.equal(d.nested.tokenCount, 42);
  assert.equal(d.nested.maxTokens, 4096);
  assert.equal(d.nested.prompt_tokens, 128);
  assert.equal(d.nested.safe, 'hello world');
  // 自由文本中的密钥片段全部替换。
  assert.ok(!d.note.includes(secrets.apiKey));
  assert.ok(!d.note.includes(secrets.bearer));
  assert.ok(!d.note.includes(secrets.password));
  assert.ok(!d.note.includes('inline-secret-98765'));
  assert.ok(d.note.includes(REDACTED));
  assert.ok(!d.url.includes(secrets.urlPass));
  assert.ok(!d.url.includes(secrets.urlKey));
  assert.ok(d.url.includes(REDACTED));
  // Error 诊断信息保留，但密钥同样脱敏。
  assert.equal(d.error.name, 'Error');
  assert.equal(d.error.code, 'E_UPSTREAM');
  assert.ok(d.error.message.includes('boom'));
  assert.ok(d.error.message.includes(REDACTED));
  assert.ok(!d.error.message.includes(secrets.errorKey));
  assert.ok(d.error.stack.includes('boom'));
  assert.ok(!d.error.stack.includes(secrets.errorKey));

  // 读取路径（tail）与导出路径同样不泄露，且 Error.message 不被聊天省略误伤。
  const tail = logger.tail(10);
  const tailEntry = tail.find((e) => e.event === 'request.failed');
  assert.equal(tailEntry.data.nested.token, REDACTED);
  assert.ok(tailEntry.data.error.message.includes('boom'), 'Error.message 经 tail 重新脱敏后仍保留');
  assert.ok(tailEntry.data.error.message.includes(REDACTED));
  assert.equal(tailEntry.data.error.message, d.error.message);

  const exported = logger.exportText();
  for (const [name, secret] of Object.entries(secrets)) {
    assert.ok(!exported.includes(secret), '导出文本不应包含 ' + name + ' 的明文');
  }
  assert.ok(!exported.includes('inline-secret-98765'));
  assert.ok(exported.includes(REDACTED));
  assert.ok(exported.includes('boom sk-[REDACTED]'));

  // 纯函数：常见模式 + 幂等（二次脱敏不产生 `[REDACTED]]` 之类的残留）。
  assert.equal(redactText('Bearer abc123'), 'Bearer [REDACTED]');
  assert.equal(redactText('sk-abcdef123456'), 'sk-[REDACTED]');
  assert.equal(redactText('sk-abc'), 'sk-[REDACTED]', '较短的 sk- 样例同样脱敏');
  assert.equal(redactText('x-api-key: opaque-key-value'), 'x-api-key: [REDACTED]');
  for (const key of ['apiKey', 'api_key', 'api key', 'X-API-KEY', 'token', 'accessToken', 'refreshToken', 'tokenValue', 'password', 'authorization', 'secret', 'clientSecret', 'cookie', 'hasApiKey']) {
    assert.equal(isSecretKey(key), true, key + ' 应按密钥键处理');
  }
  for (const key of ['maxTokens', 'maxToken', 'tokens', 'prompt_tokens', 'completionTokens', 'tokenCount', 'tokensUsed', 'tokenUsage', 'tokenLimit', 'message', 'messageCount', 'replyLength', 'errorMessage', 'detail']) {
    assert.equal(isSecretKey(key), false, key + ' 不应被误判为密钥');
  }
  assert.equal(redactText('Bearer abc:def'), 'Bearer [REDACTED]', 'Bearer 值可含冒号等分隔符');
  assert.equal(redactText('Bearer [REDACTED]'), 'Bearer [REDACTED]', '已脱敏的 Bearer 标记保持幂等');
  assert.equal(redactText('Authorization: Bearer abc.def.ghi'), 'Authorization: [REDACTED]');
  assert.equal(redactText('password=hunter2&x=1'), 'password=[REDACTED]&x=1');
  assert.equal(redactText('apiKey=sk-abcdef123456'), 'apiKey=[REDACTED]');
  assert.equal(redactText('api key: plain-secret'), 'api key: [REDACTED]');
  const samples = [
    'Authorization: Bearer abc.def.ghi password=hunter2 api key=plain apiKey=sk-zzzzzzzzzz token: tok-123456',
    '{"apiKey":"sk-abcdef123456","token":"tok-789012","safe":true}',
    'https://alice:pass123@example.com/p?api_key=sk-url-key-abcdef&x=1',
    'Bearer [REDACTED] password=[REDACTED] sk-[REDACTED]',
  ];
  for (const sample of samples) {
    const once = redactText(sample);
    assert.equal(redactText(once), once, 'redactText 应幂等: ' + sample);
    assert.ok(!once.includes('hunter2'));
    assert.ok(!once.includes('pass123'));
    assert.ok(!once.includes('tok-123456') && !once.includes('tok-789012'));
    assert.ok(!once.includes('sk-zzzzzzzzzz') && !once.includes('sk-abcdef123456') && !once.includes('sk-url-key-abcdef'));
  }
});

// ---------------------------------------------------------------------------
// 5. 聊天内容默认省略 / 显式 opt-in
// ---------------------------------------------------------------------------

test('聊天/课件原文默认不落盘；includeChatContent:true 时才写入（密钥仍脱敏）', (t) => {
  const tmp = makeTmp(t);
  const logger = new AppLogger({
    dir: path.join(tmp, 'logs'),
    now: makeClock(),
    appVersion: '0.7.0-chat',
  });

  const chatTexts = {
    message: '玩家私密聊天原文-123',
    reply: 'AI 的回复原文-456',
    history: '历史消息原文-789',
    lesson: '课件内容原文-abc',
    prompt: '提示词原文-def',
    msg: 'msg-原文-ghi',
    text: '正文原文-jkl',
  };
  const payload = {
    message: chatTexts.message,
    reply: chatTexts.reply,
    chatHistory: [{ role: 'user', text: chatTexts.history }],
    lesson: { text: chatTexts.lesson },
    prompt: chatTexts.prompt,
    msg: chatTexts.msg,
    content: chatTexts.text,
    // 这些是安全的元数据，不应被省略：
    messageLength: 12,
    replyLength: 8,
    messageId: 'm-1',
    replyCount: 2,
    chatHistoryCount: 3,
    lessonId: 'l-1',
    errorMessage: '诊断信息保留',
    detail: '细节保留',
    reason: '原因保留',
    note: '备注保留',
    source: 'fallback',
    emotion: 'happy',
  };
  logger.info('ai', 'chat.request', payload);

  const raw = fs.readFileSync(logger.filePath, 'utf8');
  for (const [name, text] of Object.entries(chatTexts)) {
    assert.ok(!raw.includes(text), '默认不应落盘聊天内容(' + name + ')');
  }
  const entry = readEntries(logger.filePath).find((e) => e.event === 'chat.request');
  assert.equal(entry.data.message, CHAT_OMITTED);
  assert.equal(entry.data.reply, CHAT_OMITTED);
  assert.equal(entry.data.chatHistory, CHAT_OMITTED);
  assert.equal(entry.data.lesson, CHAT_OMITTED);
  assert.equal(entry.data.prompt, CHAT_OMITTED);
  assert.equal(entry.data.msg, CHAT_OMITTED);
  assert.equal(entry.data.content, CHAT_OMITTED);
  assert.equal(entry.data.messageLength, 12);
  assert.equal(entry.data.replyLength, 8);
  assert.equal(entry.data.messageId, 'm-1');
  assert.equal(entry.data.replyCount, 2);
  assert.equal(entry.data.chatHistoryCount, 3);
  assert.equal(entry.data.lessonId, 'l-1');
  assert.equal(entry.data.errorMessage, '诊断信息保留');
  assert.equal(entry.data.detail, '细节保留');
  assert.equal(entry.data.reason, '原因保留');
  assert.equal(entry.data.note, '备注保留');
  assert.equal(entry.data.source, 'fallback');
  assert.equal(entry.data.emotion, 'happy');

  // tail / export 同样省略。
  assert.equal(logger.tail(5).find((e) => e.event === 'chat.request').data.message, CHAT_OMITTED);
  const ex = logger.exportText();
  for (const text of Object.values(chatTexts)) assert.ok(!ex.includes(text));
  assert.ok(ex.includes(CHAT_OMITTED));

  // 显式 opt-in：允许聊天原文，但密钥仍脱敏。
  const logger2 = new AppLogger({
    dir: path.join(tmp, 'chat-enabled'),
    includeChatContent: true,
    now: makeClock(),
    appVersion: '0.7.0-chat',
  });
  logger2.info('ai', 'chat.request', {
    message: chatTexts.message,
    reply: chatTexts.reply,
    chatHistory: [{ role: 'user', text: chatTexts.history }],
    lesson: { text: chatTexts.lesson },
    authorization: 'Bearer ' + 'secret-token-xyz',
    note: 'Authorization: Bearer ' + 'secret-token-xyz',
  });
  const raw2 = fs.readFileSync(logger2.filePath, 'utf8');
  assert.ok(raw2.includes(chatTexts.message));
  assert.ok(raw2.includes(chatTexts.reply));
  assert.ok(raw2.includes(chatTexts.history));
  assert.ok(raw2.includes(chatTexts.lesson));
  assert.ok(!raw2.includes('secret-token-xyz'), 'opt-in 也不允许密钥落盘');
  assert.ok(raw2.includes(REDACTED));
  const e2 = readEntries(logger2.filePath).find((e) => e.event === 'chat.request');
  assert.equal(e2.data.message, chatTexts.message);
  assert.equal(e2.data.reply, chatTexts.reply);
  assert.equal(e2.data.authorization, REDACTED);
  const ex2 = logger2.exportText();
  assert.ok(ex2.includes(chatTexts.message));
  assert.ok(!ex2.includes('secret-token-xyz'));

  // 非内容的聊天字段值（空串 / 数字 / 空数组）保留结构，不算泄露。
  logger.info('ai', 'chat.empty', { message: '', chatHistory: [], reply: 0, text: 123 });
  const empty = readEntries(logger.filePath).find((e) => e.event === 'chat.empty');
  assert.equal(empty.data.message, '');
  assert.deepEqual(empty.data.chatHistory, []);
  assert.equal(empty.data.reply, 0);
  assert.equal(empty.data.text, 123);
});

// ---------------------------------------------------------------------------
// 6. 限长：长字符串 / 深度 / 循环引用 / Error / 数组与键数 / 超大数据 / 单行上限
// ---------------------------------------------------------------------------

test('限长：超长字符串、深度、循环引用、Error、数组与键数、超大数据与单行上限', (t) => {
  const tmp = makeTmp(t);
  const logger = new AppLogger({
    dir: path.join(tmp, 'logs'),
    now: makeClock(),
    maxStringLength: 200,
    maxDepth: 4,
    maxArrayLength: 8,
    maxObjectKeys: 10,
    maxDataBytes: 4096,
    maxBytes: 32768,
    appVersion: '0.7.0-bounds',
  });

  const long = 'A'.repeat(50000) + 'TAIL_SHOULD_NOT_APPEAR';
  const circular = { name: 'loop', list: [] };
  circular.self = circular;
  circular.list.push(circular, { ok: true });
  let deep = { leaf: 'bottom' };
  for (let i = 0; i < 25; i++) deep = { next: deep };
  const error = Object.assign(new Error('outer failed sk-error-secret-123456'), {
    code: 'E_OUTER',
    cause: new Error('inner failed Bearer err-token-xyz'),
  });
  logger.warn('bounds', 'mixed', {
    long,
    circular,
    deep,
    error,
    bigArray: Array.from({ length: 100 }, (_, i) => i),
    manyKeys: Object.fromEntries(Array.from({ length: 100 }, (_, i) => ['k' + i, i])),
    // 共享引用（非循环）不应被误判为循环：
    sharedA: { v: 1 },
    sharedB: { v: 1 },
  });

  const raw = fs.readFileSync(logger.filePath, 'utf8');
  assert.ok(!raw.includes('TAIL_SHOULD_NOT_APPEAR'), '超长字符串尾部不应落盘');
  assert.ok(!raw.includes('sk-error-secret-123456'));
  assert.ok(!raw.includes('err-token-xyz'));

  const lines = readLines(logger.filePath);
  const mixedLine = lines.find((line) => line.includes('"event":"mixed"'));
  assert.ok(mixedLine, 'mixed 条目应落盘');
  assert.ok(byteLength(mixedLine) + 1 <= logger.maxEntryBytes, '单行不应超过 maxEntryBytes');
  const entry = JSON.parse(mixedLine);
  const d = entry.data;

  // 超长字符串
  assert.ok(Array.from(d.long).length <= 200 + '…[truncated]'.length);
  assert.ok(d.long.endsWith('…[truncated]'));

  // 循环引用 → [Circular]；非循环的普通对象正常保留。
  assert.equal(d.circular.self, '[Circular]');
  assert.equal(d.circular.name, 'loop');
  assert.equal(d.circular.list[0], '[Circular]');
  assert.deepEqual(d.circular.list[1], { ok: true });
  assert.deepEqual(d.sharedA, { v: 1 });
  assert.deepEqual(d.sharedB, { v: 1 });

  // 深度上限
  let cursor = d.deep;
  let levels = 0;
  while (cursor && typeof cursor === 'object' && cursor.next !== undefined && cursor.next !== '[MaxDepth]') {
    cursor = cursor.next;
    levels++;
    if (levels > 20) break;
  }
  assert.equal(cursor.next, '[MaxDepth]', '超过 maxDepth 的嵌套应标记为 [MaxDepth]');
  assert.ok(levels <= 4);

  // Error：保留诊断字段、栈被限长，密钥被脱敏；cause 递归处理。
  const err = d.error;
  assert.equal(err.name, 'Error');
  assert.equal(err.code, 'E_OUTER');
  assert.ok(err.message.includes('outer failed'));
  assert.ok(err.message.includes('sk-[REDACTED]'));
  assert.ok(err.stack.includes('outer failed'));
  assert.ok(!err.stack.includes('sk-error-secret-123456'));
  assert.ok(Array.from(err.stack).length <= 200 + '…[truncated]'.length);
  assert.ok(err.cause.message.includes('inner failed'));
  assert.ok(err.cause.message.includes('Bearer [REDACTED]'));
  assert.ok(!err.cause.message.includes('err-token-xyz'));

  // 数组长度 / 对象键数上限
  assert.equal(d.bigArray.length, 9);
  assert.equal(d.bigArray[8], '[+92 more items]');
  assert.deepEqual(d.bigArray.slice(0, 3), [0, 1, 2]);
  assert.equal(Object.keys(d.manyKeys).length, 11);
  assert.equal(d.manyKeys._truncated, '+90 keys');
  assert.equal(d.manyKeys.k0, 0);
  assert.equal(d.manyKeys.k9, 9);
  assert.equal(d.manyKeys.k10, undefined);

  // tail / export 同样安全且 Error.message 保留。
  const tailEntry = logger.tail(10).find((e) => e.event === 'mixed');
  assert.equal(tailEntry.data.error.message, err.message);
  assert.equal(tailEntry.data.circular.self, '[Circular]');
  const exported = logger.exportText();
  assert.ok(exported.includes('outer failed'));
  assert.ok(!exported.includes('sk-error-secret-123456'));
  assert.ok(!exported.includes('TAIL_SHOULD_NOT_APPEAR'));

  // data 总大小超 maxDataBytes → 压缩为 { _truncated, _originalBytes, preview }。
  const huge = new AppLogger({
    dir: path.join(tmp, 'huge'),
    autoSystemSummary: false,
    now: makeClock(),
    maxDataBytes: 600,
    maxBytes: 4096,
    maxStringLength: 100,
  });
  huge.info('bounds', 'huge.data', {
    rows: Array.from({ length: 80 }, (_, i) => ({ i, body: 'y'.repeat(100) })),
    keep: 'marker',
  });
  const hugeLine = readLines(huge.filePath)[0];
  assert.ok(byteLength(hugeLine) + 1 <= huge.maxEntryBytes);
  const hugeEntry = JSON.parse(hugeLine);
  assert.equal(hugeEntry.event, 'huge.data');
  assert.equal(hugeEntry.data._truncated, true);
  assert.ok(hugeEntry.data._originalBytes > 600);
  assert.equal(typeof hugeEntry.data.preview, 'string');
  assert.ok(hugeEntry.data.preview.length > 0);
  assert.ok(hugeEntry.data.preview.length < hugeEntry.data._originalBytes);
  assert.equal(hugeEntry.data.rows, undefined);
  assert.ok(byteLength(JSON.stringify(hugeEntry.data)) <= huge.maxDataBytes);

  // 单条非常大的 entry（data 本身未达 maxDataBytes，但整行超过较小的 maxBytes）也要压到 maxEntryBytes 内。
  const tiny = new AppLogger({
    dir: path.join(tmp, 'tiny'),
    autoSystemSummary: false,
    now: makeClock(),
    maxBytes: 1024,
  });
  // 注意：这里故意不用 `text` 之类会被默认省略的聊天键，确保触发的是纯体积限长。
  tiny.info('bounds', 'too.big.entry', { blob: 'z'.repeat(5000), note: 'keep' });
  const tinyLine = readLines(tiny.filePath)[0];
  assert.ok(byteLength(tinyLine) + 1 <= tiny.maxEntryBytes, '单行应压到 maxEntryBytes 内');
  assert.ok(fs.statSync(tiny.filePath).size <= 1024, '单文件不应超过 maxBytes');
  const tinyEntry = JSON.parse(tinyLine);
  assert.equal(tinyEntry.data._truncated, true);
  assert.ok(tinyEntry.data._originalBytes > 1024);
  assert.equal(typeof tinyEntry.data.preview, 'string');
  assert.equal(tinyEntry.event, 'too.big.entry');
});

// ---------------------------------------------------------------------------
// 7. tail(n)
// ---------------------------------------------------------------------------

test('tail(n) 跨旧档返回最近 n 条（旧→新）；n 非法/越界安全；结果可 JSON 往返', (t) => {
  const tmp = makeTmp(t);
  const logger = new AppLogger({
    dir: path.join(tmp, 'logs'),
    maxBytes: 1500,
    maxFiles: 2,
    now: makeClock(),
    appVersion: '0.7.0-tail',
  });
  for (let i = 0; i < 30; i++) logger.info('tail', 'tick', { seq: i, pad: 'p'.repeat(90) });

  const files = allLogFiles(logger.dir);
  assert.deepEqual(files, ['main.log', 'main.log.1', 'main.log.2'], '应已轮转出 2 个旧档');
  // allLogFiles 是 main → .1 → .2（新→旧），逐文件读取时要反过来才是旧→新。
  const retained = files
    .slice()
    .reverse()
    .flatMap((name) => readEntries(path.join(logger.dir, name)));
  const retainedTicks = retained.filter((e) => e.event === 'tick');

  const all = logger.tail(5000);
  assert.equal(all.length, retained.length, 'tail(大数) 应返回全部留存可解析条目');
  assert.deepEqual(all.map((e) => e.ts), retained.map((e) => e.ts), 'tail 应按旧→新排列');
  const seqs = all.filter((e) => e.event === 'tick').map((e) => e.data.seq);
  assert.deepEqual(seqs, retainedTicks.map((e) => e.data.seq));
  assert.equal(seqs.at(-1), 29);
  assert.ok(seqs[0] > 0, '很旧的条目应已被轮转淘汰');
  for (let i = 1; i < seqs.length; i++) assert.equal(seqs[i], seqs[i - 1] + 1);
  assert.ok(all.some((e) => e.scope === 'system' && e.event === 'system.summary') || all[0].event === 'tick');

  // 最近 n 条：最后三条即 seq 27,28,29（旧→新）。
  const three = logger.tail(3);
  assert.equal(three.length, 3);
  assert.deepEqual(three.map((e) => e.data.seq), [27, 28, 29]);
  assert.deepEqual(three, JSON.parse(JSON.stringify(three)), 'tail 返回纯 JSON 对象');
  assert.deepEqual(logger.tail(1).map((e) => e.data.seq), [29]);

  // 跨档：请求 main.log 的条数 + 1，应自动从 main.log.1 取更旧的一条。
  const mainCount = readEntries(logger.filePath).length;
  const crossing = logger.tail(mainCount + 1);
  assert.equal(crossing.length, mainCount + 1);
  assert.ok(crossing[0].ts <= crossing[1].ts);
  assert.equal(crossing.at(-1).data.seq, 29);

  // 边界 / 非法输入。
  assert.deepEqual(logger.tail(0), []);
  assert.deepEqual(logger.tail(-5), []);
  assert.ok(logger.tail('not-a-number').length > 0, '非法 n 回退默认 100');
  assert.ok(logger.tail(2.9).length === 2, '小数向下取整');
  assert.ok(logger.tail(999999).length <= 5000);
});

// ---------------------------------------------------------------------------
// 8. 导出：表头 + 系统信息 + 全部留存日志；上限与截断
// ---------------------------------------------------------------------------

test('exportLogs/exportText：表头 + 系统信息 + 全部留存日志（旧→新，含旧档）；超限有界并保留最新', (t) => {
  const tmp = makeTmp(t);
  const logger = new AppLogger({
    dir: path.join(tmp, 'logs'),
    maxBytes: 1400,
    maxFiles: 2,
    now: makeClock(),
    appVersion: '0.7.0-export',
    appName: 'DaFeiYuGO Export',
    isPackaged: false,
  });

  const TOTAL = 40;
  for (let i = 0; i < TOTAL; i++) {
    // 用普通/诊断字段名（detail），避免聊天内容省略影响导出体积断言。
    logger.info('export', 'line.' + i, { seq: i, detail: 'entry-' + i + '-' + 'e'.repeat(90) });
  }
  const files = allLogFiles(logger.dir);
  assert.deepEqual(files, ['main.log', 'main.log.1', 'main.log.2'], '应已发生轮转以便导出验证旧档');
  assert.ok(!fs.existsSync(path.join(logger.dir, 'main.log.3')));

  const res = logger.exportLogs();
  assert.equal(res.ok, true);
  assert.equal(res.truncated, false);
  assert.equal(res.maxBytes, logger.exportMaxBytes);
  assert.equal(res.bytes, byteLength(res.text));
  assert.ok(res.bytes <= logger.exportMaxBytes);
  assert.match(res.filename, /^DaFeiYuGO-logs-\d{8}-\d{6}\.txt$/);
  assert.equal(res.filename, 'DaFeiYuGO-logs-' + localStamp(new Date(res.generatedAt)) + '.txt');
  assert.equal(res.generatedAt, new Date(res.generatedAt).toISOString());

  // 表头 + 系统信息
  assert.ok(res.text.startsWith('============================================================\n DaFeiYuGO 运行日志导出\n'));
  assert.ok(res.text.includes('导出时间: ' + res.generatedAt));
  assert.ok(res.text.includes('应用: DaFeiYuGO Export 0.7.0-export'));
  assert.ok(res.text.includes('Node ' + process.version));
  assert.ok(res.text.includes('[系统信息]'));
  assert.ok(res.text.includes('appName: DaFeiYuGO Export'));
  assert.ok(res.text.includes('appVersion: 0.7.0-export'));
  assert.ok(res.text.includes('nodeVersion: ' + process.version));
  assert.ok(res.text.includes('platform: ' + process.platform));
  assert.ok(res.text.includes('arch: ' + process.arch));
  assert.ok(res.text.includes('isPackaged: false'));
  assert.ok(res.text.includes('logDir: ' + logger.dir));
  assert.ok(res.text.includes('logFile: ' + logger.filePath));
  assert.ok(res.text.includes('日志文件: '));
  assert.ok(res.text.includes('[日志内容 JSONL，旧 → 新]'));
  assert.ok(res.text.includes('留存日志: 3 个文件，共 ' + res.totalEntries + ' 条；本次导出 ' + res.includedEntries + ' 条'));

  // 全部留存日志（含旧档）都进来了，旧 → 新。
  const body = res.text.split('[日志内容 JSONL，旧 → 新]\n')[1].trim().split('\n');
  assert.equal(body.length, res.includedEntries);
  assert.equal(res.includedEntries, res.totalEntries);
  const bodyEntries = body.map((line) => JSON.parse(line));
  const tickSeqs = bodyEntries.filter((e) => e.event === 'tick' || e.event.startsWith('line.')).map((e) => e.data.seq);
  assert.equal(tickSeqs.at(-1), TOTAL - 1);
  assert.ok(tickSeqs[0] > 0, '最旧条目应已随轮转淘汰');
  assert.ok(res.text.includes('entry-' + (TOTAL - 1) + '-' + 'e'.repeat(90)), '导出应包含最新条目的完整数据');
  for (let i = 1; i < tickSeqs.length; i++) assert.equal(tickSeqs[i], tickSeqs[i - 1] + 1, '导出条目连续且旧→新');
  // 与 tail 读取结果一致（含 system.summary）。
  const tailAll = logger.tail(5000);
  assert.equal(tailAll.length, res.totalEntries);
  assert.deepEqual(bodyEntries, tailAll);
  assert.equal(res.fileCount, files.length);
  // res.files 按导出顺序（旧档 → 当前 main.log）列出；allLogFiles 是 main → 旧档。
  assert.deepEqual(res.files.map((f) => f.name), files.slice().reverse());
  for (const f of res.files) assert.equal(f.size, fs.statSync(path.join(logger.dir, f.name)).size);
  assert.equal(res.validEntries, res.totalEntries);
  assert.equal(res.unparsedLines, 0);
  // 每个旧档都有条目被导出（证明“所有留存日志”而非只有 main.log）。
  for (const name of ['main.log.1', 'main.log.2']) {
    const seqsInArchive = readEntries(path.join(logger.dir, name)).map((e) => e.data.seq);
    for (const seq of seqsInArchive) assert.ok(tickSeqs.includes(seq), name + ' 的条目应被导出: seq=' + seq);
  }

  // exportText() 是字符串版本，内容同样完整。
  const text = logger.exportText();
  assert.equal(typeof text, 'string');
  assert.ok(text.includes('[系统信息]'));
  assert.ok(text.includes('appVersion: 0.7.0-export'));
  assert.ok(text.includes('"seq":' + (TOTAL - 1)));

  // 有界导出：小预算时只保留最新若干条，表头/系统信息仍在，且标明省略。
  const BUDGET = 2800;
  const bounded = logger.exportLogs({ maxBytes: BUDGET });
  assert.equal(bounded.ok, true);
  assert.equal(bounded.truncated, true);
  assert.equal(bounded.maxBytes, BUDGET);
  assert.ok(bounded.bytes <= BUDGET, '导出字节数应 ≤ 预算，实际 ' + bounded.bytes);
  assert.equal(bounded.bytes, byteLength(bounded.text));
  assert.equal(bounded.totalEntries, res.totalEntries);
  assert.equal(bounded.includedEntries + bounded.omittedEntries, bounded.totalEntries);
  assert.ok(bounded.omittedEntries > 0, '应省略较早条目');
  assert.ok(bounded.includedEntries > 0, '应至少保留最新条目');
  assert.ok(bounded.includedEntries < bounded.totalEntries);
  assert.ok(bounded.text.includes('[系统信息]'), '截断导出仍保留系统信息表头');
  assert.ok(bounded.text.includes('appVersion: 0.7.0-export'));
  assert.ok(bounded.text.includes('已省略较早的 ' + bounded.omittedEntries + ' 条日志'));
  assert.ok(bounded.text.includes('本次导出 ' + bounded.includedEntries + ' 条'));

  const boundedBody = bounded.text.split('[日志内容 JSONL，旧 → 新]\n')[1].trim().split('\n');
  assert.equal(boundedBody.length, bounded.includedEntries);
  const boundedEntries = boundedBody.map((line) => JSON.parse(line));
  const boundedSeqs = boundedEntries.filter((e) => e.event.startsWith('line.')).map((e) => e.data.seq);
  assert.equal(boundedSeqs.at(-1), TOTAL - 1, '有界导出必须包含最新一条');
  for (let i = 1; i < boundedSeqs.length; i++) assert.equal(boundedSeqs[i], boundedSeqs[i - 1] + 1);
  assert.ok(!bounded.text.includes('"seq":' + tickSeqs[0] + ','), '最旧条目应被省略');
  // 被省略的旧条目不出现；保留的尾部条目与全量导出尾部一致。
  assert.deepEqual(boundedEntries, bodyEntries.slice(bodyEntries.length - bounded.includedEntries));

  // exportText({maxBytes}) 同样有界。
  const boundedText = logger.exportText({ maxBytes: BUDGET });
  assert.equal(typeof boundedText, 'string');
  assert.ok(byteLength(boundedText) <= BUDGET);
  assert.ok(boundedText.includes('[系统信息]'));
  assert.ok(boundedText.includes('已省略较早的'));

  // 极小的导出预算也不能超限或抛异常（表头会被截断）。
  const tiny = logger.exportLogs({ maxBytes: 600 });
  assert.equal(tiny.ok, true);
  assert.ok(tiny.bytes <= 600);
  assert.equal(tiny.bytes, byteLength(tiny.text));
});

// ---------------------------------------------------------------------------
// 9. 读取时再脱敏 / 坏行 / 陈旧旧档 / 重启追加
// ---------------------------------------------------------------------------

test('tail/export 对历史或被改写的日志再次脱敏和省略聊天；坏行、陈旧旧档与重启追加都安全', (t) => {
  const tmp = makeTmp(t);
  const logsDir = path.join(tmp, 'logs');
  fs.mkdirSync(logsDir, { recursive: true });

  // 模拟“旧版本/被改写”的日志：main.log 末尾没有换行；main.log.4 超出本轮 maxFiles=2。
  const oldLine = JSON.stringify({
    ts: '2026-12-18T09:00:00.000Z',
    level: 'info',
    scope: 'app',
    event: 'before.restart',
    data: { seq: 0 },
  });
  fs.writeFileSync(path.join(logsDir, 'main.log'), oldLine);
  fs.writeFileSync(path.join(logsDir, 'main.log.4'), oldLine + '\n');

  const logger = new AppLogger({
    dir: logsDir,
    maxFiles: 2,
    maxBytes: 16384,
    autoSystemSummary: false,
    now: makeClock(),
    appVersion: '0.7.0-resanitize',
  });
  assert.ok(!fs.existsSync(path.join(logsDir, 'main.log.4')), '超出 maxFiles 的陈旧旧档应在启动时清理');

  // 重启后追加：应沿用旧内容，且旧行（无换行结尾）与新行不粘连。
  logger.info('app', 'after.restart', { seq: 1 });
  assert.deepEqual(readEntries(logger.filePath).map((e) => e.event), ['before.restart', 'after.restart']);

  // 直接向磁盘追加一条“含明文密钥与聊天原文”的伪造日志（模拟历史版本/被改写）。
  const forged = {
    ts: '2026-12-18T10:00:00.000Z',
    level: 'info',
    scope: 'forged',
    event: 'leak.attempt',
    data: {
      apiKey: 'sk-forged-secret-123456',
      note: 'Bearer forged-bearer-xyz',
      message: '伪造的聊天原文',
      reply: '伪造回复原文',
      safe: 1,
    },
  };
  fs.appendFileSync(logger.filePath, JSON.stringify(forged) + '\n');

  // tail 读取时会重新脱敏、重新省略聊天内容。
  const tail = logger.tail(10);
  const forgedEntry = tail.find((e) => e.event === 'leak.attempt');
  assert.ok(forgedEntry, '伪造条目仍应可读取（结构合法）');
  assert.equal(forgedEntry.data.apiKey, REDACTED);
  assert.equal(forgedEntry.data.message, CHAT_OMITTED);
  assert.equal(forgedEntry.data.reply, CHAT_OMITTED);
  assert.equal(forgedEntry.data.safe, 1);
  const tailJson = JSON.stringify(tail);
  assert.ok(!tailJson.includes('sk-forged-secret-123456'));
  assert.ok(!tailJson.includes('forged-bearer-xyz'));
  assert.ok(!tailJson.includes('伪造的聊天原文'));
  assert.ok(!tailJson.includes('伪造回复原文'));

  // export 同样不泄露。
  const exported = logger.exportText();
  assert.ok(!exported.includes('sk-forged-secret-123456'));
  assert.ok(!exported.includes('forged-bearer-xyz'));
  assert.ok(!exported.includes('伪造的聊天原文'));
  assert.ok(!exported.includes('伪造回复原文'));
  assert.ok(exported.includes('[REDACTED]'));
  assert.ok(exported.includes(CHAT_OMITTED));
  assert.ok(exported.includes('leak.attempt'));

  // 损坏 / 半行不能拖垮 tail / export；坏行中的疑似聊天与密钥也会被抹掉。
  const broken = '{"ts":"broken", "message":"坏行聊天原文-xyz", "apiKey":"sk-broken-key-123456"\n';
  fs.appendFileSync(logger.filePath, broken);
  const tail2 = logger.tail(20);
  assert.ok(Array.isArray(tail2));
  assert.ok(!tail2.some((e) => e.event === 'leak.attempt' && e.data.apiKey !== REDACTED));
  const res = logger.exportLogs();
  assert.equal(res.ok, true);
  assert.ok(res.unparsedLines >= 1, '坏行应计入 unparsedLines');
  assert.ok(res.text.includes('[unparsed]'));
  assert.ok(!res.text.includes('坏行聊天原文-xyz'), '坏行中的聊天原文也应被省略');
  assert.ok(!res.text.includes('sk-broken-key-123456'), '坏行中的密钥也应被脱敏');
  assert.ok(res.validEntries >= 3);

  // 坏行之后仍能继续追加并读取新条目。
  logger.info('after', 'malformed.recovered', { ok: true });
  assert.ok(logger.tail(5).some((e) => e.event === 'malformed.recovered'));

  // 历史/被改写日志的 Error 形状 message 仍保留（不能被当作聊天原文省略）。
  const oldErrorLine = JSON.stringify({
    ts: '2026-12-18T10:01:00.000Z',
    level: 'error',
    scope: 'ai',
    event: 'old.error',
    data: {
      error: { name: 'Error', message: '老错误信息 sk-old-secret-123456', code: 'E_OLD', stack: 'Error: 老错误信息 sk-old-secret-123456\n    at old.js:1:1' },
    },
  });
  fs.appendFileSync(logger.filePath, oldErrorLine + '\n');
  const oldError = logger.tail(5).find((e) => e.event === 'old.error');
  assert.ok(oldError.data.error.message.includes('老错误信息'));
  assert.ok(oldError.data.error.message.includes('sk-[REDACTED]'));
  assert.ok(!oldError.data.error.message.includes('sk-old-secret-123456'));
  assert.ok(!logger.exportText().includes('sk-old-secret-123456'));

  // 所有留存文件始终是合法 JSONL（除了我们故意追加的坏行所在的 main.log）。
  for (const name of ['main.log.1', 'main.log.2']) {
    const p = path.join(logsDir, name);
    if (fs.existsSync(p)) assert.doesNotThrow(() => readEntries(p));
  }
});

// ---------------------------------------------------------------------------
// 10. 磁盘异常不抛异常 / clear / close
// ---------------------------------------------------------------------------

test('磁盘异常不抛异常；clear() 清空日志并重建系统摘要；非法参数抛 TypeError', (t) => {
  const tmp = makeTmp(t);

  // 用一个普通文件挡住日志目录的创建：所有 IO 都应安全降级。
  const blocker = path.join(tmp, 'not-a-dir');
  fs.writeFileSync(blocker, 'x');
  const broken = new AppLogger({ dir: path.join(blocker, 'logs'), now: makeClock() });
  assert.ok(broken.lastError, '构造/写入失败应记录 lastError');
  const ret = broken.info('app', 'should.fail', { ok: true });
  assert.equal(ret, null, '写盘失败时返回 null 而不是抛异常');
  assert.ok(broken.lastError);
  assert.deepEqual(broken.tail(10), []);
  const exportRes = broken.exportLogs();
  assert.equal(exportRes.ok, true, '导出在无日志时仍返回带表头的文本');
  assert.ok(exportRes.text.includes('[系统信息]'));
  assert.equal(exportRes.totalEntries, 0);
  assert.equal(exportRes.fileCount, 0);
  assert.ok(exportRes.bytes <= exportRes.maxBytes);
  assert.equal(typeof broken.exportText(), 'string');
  assert.doesNotThrow(() => broken.close());
  const brokenStatus = broken.getStatus();
  assert.equal(brokenStatus.files.length, 0);
  assert.equal(brokenStatus.exists, false);
  assert.ok(brokenStatus.lastError);

  // 参数校验：dir / userDataDir 类型错误 / options 非对象 → TypeError。
  assert.throws(() => new AppLogger({ dir: 123 }), TypeError);
  assert.throws(() => new AppLogger({ userDataDir: {} }), TypeError);
  assert.throws(() => new AppLogger(null), TypeError);
  assert.throws(() => new AppLogger(123), TypeError);
  // 也允许直接传日志目录字符串、logsDir / userData 别名。
  const stringArg = new AppLogger(path.join(tmp, 'string-arg'));
  assert.equal(stringArg.filePath, path.join(tmp, 'string-arg', 'main.log'));
  assert.ok(fs.existsSync(stringArg.filePath));
  const logsDirAlias = new AppLogger({ logsDir: path.join(tmp, 'logs-dir-alias'), autoSystemSummary: false });
  assert.equal(logsDirAlias.filePath, path.join(tmp, 'logs-dir-alias', 'main.log'));
  const userDataAlias = new AppLogger({ userData: path.join(tmp, 'userdata-alias'), autoSystemSummary: false });
  assert.equal(userDataAlias.filePath, path.join(tmp, 'userdata-alias', 'logs', 'main.log'));

  // clear()：删除 main.log + 所有旧档，并写入一条新的系统摘要。
  const logger = new AppLogger({
    dir: path.join(tmp, 'clearable'),
    maxBytes: 1200,
    maxFiles: 2,
    now: makeClock(),
    appVersion: '0.7.0-clear',
  });
  for (let i = 0; i < 20; i++) logger.info('clear', 'tick', { seq: i, pad: 'c'.repeat(100) });
  assert.ok(allLogFiles(logger.dir).length >= 2, '清空前应有轮转旧档');
  const cleared = logger.clear();
  assert.equal(cleared.ok, true);
  assert.ok(cleared.removed.includes('main.log'));
  assert.ok(cleared.removed.length >= 2);
  assert.deepEqual(cleared.errors, []);
  assert.deepEqual(allLogFiles(logger.dir), ['main.log'], 'clear 后只应剩新建的 main.log');
  const afterClear = readEntries(logger.filePath);
  assert.equal(afterClear.length, 1);
  assert.equal(afterClear[0].event, 'system.summary');
  assert.equal(afterClear[0].data.cleared, true);
  assert.equal(afterClear[0].data.appVersion, '0.7.0-clear');
  assert.equal(logger.getStatus().files.length, 1);
  assert.deepEqual(logger.tail(10).map((e) => e.event), ['system.summary']);
  // clear 后仍可正常继续记录。
  logger.info('clear', 'after.clear', { ok: true });
  assert.equal(readEntries(logger.filePath).length, 2);
});

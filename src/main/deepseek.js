'use strict';

/**
 * DeepSeek HTTP 客户端（OpenAI 兼容 /chat/completions）。
 * - 只使用 Node 内置能力（全局 fetch / AbortController），无第三方依赖。
 * - 错误信息永远不会包含 API Key。
 * - 可用 fetchImpl 注入假实现（测试用）。
 */

const DEFAULT_BASE_URL = 'https://api.deepseek.com';
// 2026-12 本机实测官方 /models 返回 deepseek-flash、deepseek-v4-pro；默认用前者。
const DEFAULT_MODEL = 'deepseek-flash';
const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_MODELS_TIMEOUT_MS = 15000;
const MAX_MODELS = 200;

function makeError(message, code, extra) {
  const err = new Error(message);
  if (code) err.code = code;
  if (extra && typeof extra === 'object') {
    for (const k of Object.keys(extra)) {
      if (extra[k] !== undefined) err[k] = extra[k];
    }
  }
  return err;
}

function isLoopbackHostname(hostname) {
  const h = String(hostname || '').toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
}

/**
 * 安全校验 API 地址：只允许 https；http 仅允许本机回环（本地代理）。
 * 非法地址返回 null（调用方回退默认地址）。
 */
function normalizeBaseUrl(value) {
  let base = typeof value === 'string' ? value.trim() : '';
  if (!base) base = DEFAULT_BASE_URL;
  let parsed;
  try {
    parsed = new URL(base);
  } catch {
    return null;
  }
  if (parsed.protocol === 'http:') {
    if (!isLoopbackHostname(parsed.hostname)) return null;
  } else if (parsed.protocol !== 'https:') {
    return null;
  }
  if (parsed.username || parsed.password) return null;
  parsed.hash = '';
  parsed.search = '';
  const normalized = parsed.toString().replace(/\/+$/, '');
  return normalized || null;
}

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** 在字符串中查找与 start 处括号匹配的结束位置（忽略字符串内的括号）。 */
function findMatchingBracket(text, start) {
  const open = text[start];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * 从模型输出中解析 JSON 对象：容忍 markdown 代码围栏、前后夹带说明文字。
 * 解析失败抛出 code='BAD_JSON' 的错误。
 */
function parseJsonContent(raw) {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw makeError('DeepSeek 返回了空内容', 'BAD_JSON');
  }
  let text = raw.replace(/^\uFEFF/, '').trim();
  // 去掉整个被代码围栏包住的常见情况
  const fence = /^```[a-zA-Z0-9_-]*\s*\n?([\s\S]*?)\n?```$/.exec(text);
  if (fence) text = fence[1].trim();

  const tryParse = (candidate) => {
    try {
      return { ok: true, value: JSON.parse(candidate) };
    } catch {
      return { ok: false };
    }
  };

  let parsed = tryParse(text);
  if (!parsed.ok) {
    // 只有一侧是围栏时，尝试逐个去掉 ``` 行
    const unfenced = text
      .split('\n')
      .filter((line) => !/^\s*```/.test(line))
      .join('\n')
      .trim();
    if (unfenced !== text) parsed = tryParse(unfenced);
  }
  if (!parsed.ok) {
    // 在文本里寻找第一个能成功解析的 JSON 对象/数组
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch !== '{' && ch !== '[') continue;
      const end = findMatchingBracket(text, i);
      if (end < 0) continue;
      const attempt = tryParse(text.slice(i, end + 1));
      if (attempt.ok) {
        parsed = attempt;
        break;
      }
    }
  }
  if (!parsed.ok) {
    const snippet = text.length > 120 ? text.slice(0, 120) + '…' : text;
    throw makeError('DeepSeek 输出的 JSON 无法解析：' + snippet, 'BAD_JSON');
  }
  const value = parsed.value;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw makeError('DeepSeek 返回的 JSON 不是对象', 'BAD_JSON');
  }
  return value;
}

class DeepSeekClient {
  /**
   * @param {object} options
   * @param {string} options.apiKey
   * @param {string} [options.baseUrl]
   * @param {string} [options.model]
   * @param {number} [options.timeoutMs]
   * @param {Function} [options.fetchImpl]
   */
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    this.apiKey = typeof opts.apiKey === 'string' ? opts.apiKey.trim() : '';
    this.baseUrl = normalizeBaseUrl(opts.baseUrl) || DEFAULT_BASE_URL;
    this.model = typeof opts.model === 'string' && opts.model.trim() ? opts.model.trim() : DEFAULT_MODEL;
    const timeout = Number(opts.timeoutMs);
    this.timeoutMs = Number.isFinite(timeout) && timeout > 0 ? Math.min(timeout, 120000) : DEFAULT_TIMEOUT_MS;
    const modelsTimeout = Number(opts.modelsTimeoutMs);
    this.modelsTimeoutMs =
      Number.isFinite(modelsTimeout) && modelsTimeout > 0
        ? Math.min(modelsTimeout, 120000)
        : DEFAULT_MODELS_TIMEOUT_MS;
    this.fetchImpl = typeof opts.fetchImpl === 'function' ? opts.fetchImpl : null;
  }

  /** 去掉任何可能混入错误信息的 key / Bearer 凭证。 */
  redact(text) {
    let s = String(text === undefined || text === null ? '' : text);
    if (this.apiKey) {
      s = s.split(this.apiKey).join('***');
      const encoded = encodeURIComponent(this.apiKey);
      if (encoded !== this.apiKey) s = s.split(encoded).join('***');
    }
    s = s.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer ***');
    s = s.replace(/sk-[A-Za-z0-9_-]{6,}/g, 'sk-***');
    return s;
  }

  endpoint() {
    if (/\/chat\/completions$/i.test(this.baseUrl)) return this.baseUrl;
    return this.baseUrl + '/chat/completions';
  }

  modelsEndpoint() {
    if (/\/models$/i.test(this.baseUrl)) return this.baseUrl;
    return this.baseUrl + '/models';
  }

  /**
   * 统一发送带超时的 HTTP 请求：网络错误/超时/HTTP 非 2xx 都抛出脱敏错误。
   * @returns {Promise<{response: Response, text: string}>}
   */
  async _request(url, init, timeoutMs) {
    const fetchImpl = this.fetchImpl || (typeof globalThis.fetch === 'function' ? globalThis.fetch : null);
    if (!fetchImpl) throw makeError('当前环境不支持 fetch', 'NO_FETCH');
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        controller.abort();
      } catch {
        /* 忽略 */
      }
    }, timeoutMs);
    if (timer && typeof timer.unref === 'function') timer.unref();

    let response;
    let text;
    try {
      try {
        response = await fetchImpl(url, { ...init, signal: controller.signal });
      } catch (err) {
        if (timedOut) {
          throw makeError(`DeepSeek 请求超时（${timeoutMs}ms）`, 'TIMEOUT');
        }
        const raw = err && err.message ? err.message : String(err);
        const cause = err && err.cause && (err.cause.code || err.cause.message);
        const detail = cause ? `${raw}（${cause}）` : raw;
        throw makeError('无法连接 DeepSeek：' + this.redact(detail), 'NETWORK');
      }
      try {
        text = await response.text();
      } catch (err) {
        if (timedOut) {
          throw makeError(`DeepSeek 请求超时（${timeoutMs}ms）`, 'TIMEOUT');
        }
        throw makeError('读取 DeepSeek 响应失败：' + this.redact(err && err.message ? err.message : err), 'NETWORK');
      }
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      let detail = '';
      try {
        const parsedErr = JSON.parse(text);
        if (parsedErr && parsedErr.error) {
          detail = typeof parsedErr.error === 'string' ? parsedErr.error : parsedErr.error.message || '';
        }
      } catch {
        detail = text;
      }
      detail = this.redact(String(detail || '').replace(/\s+/g, ' ').trim()).slice(0, 200);
      throw makeError(
        'DeepSeek 请求失败（HTTP ' + response.status + '）' + (detail ? '：' + detail : ''),
        'HTTP_ERROR',
        { status: response.status }
      );
    }
    return { response, text };
  }

  /**
   * 请求模型并返回解析后的 JSON 对象。
   * @param {object} params {system, user, maxTokens, temperature, jsonMode, messages}
   * @returns {Promise<object>}
   */
  async chatJSON(params = {}) {
    const opts = params && typeof params === 'object' ? params : {};
    if (!this.apiKey) {
      throw makeError('未配置 DeepSeek API Key', 'NO_API_KEY');
    }
    const fetchImpl = this.fetchImpl || (typeof globalThis.fetch === 'function' ? globalThis.fetch : null);
    if (!fetchImpl) throw makeError('当前环境不支持 fetch', 'NO_FETCH');

    const messages = [];
    if (typeof opts.system === 'string' && opts.system.trim()) {
      messages.push({ role: 'system', content: opts.system });
    }
    if (Array.isArray(opts.messages) && opts.messages.length) {
      for (const m of opts.messages) {
        if (m && typeof m === 'object' && typeof m.content === 'string') {
          messages.push({ role: m.role === 'assistant' ? 'assistant' : m.role === 'system' ? 'system' : 'user', content: m.content });
        }
      }
    } else if (opts.user !== undefined && opts.user !== null) {
      messages.push({ role: 'user', content: String(opts.user) });
    }
    if (!messages.length) throw makeError('缺少要发送给 DeepSeek 的消息', 'BAD_REQUEST');

    const body = {
      model: this.model,
      messages,
      stream: false,
      max_tokens: Math.floor(clampNumber(opts.maxTokens, 1, 4096, 300)),
      temperature: clampNumber(opts.temperature, 0, 2, 0.8)
    };
    if (opts.jsonMode !== false) {
      // DeepSeek JSON 模式要求提示词里出现 "json" 字样；没有时不要强行加 response_format，避免 HTTP 400。
      const mentionsJson = messages.some((m) => /json/i.test(m.content));
      if (mentionsJson) body.response_format = { type: 'json_object' };
    }

    const { text } = await this._request(
      this.endpoint(),
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: 'Bearer ' + this.apiKey
        },
        body: JSON.stringify(body)
      },
      this.timeoutMs
    );

    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      throw makeError('DeepSeek 返回了无法解析的响应', 'BAD_RESPONSE');
    }
    const choice = payload && Array.isArray(payload.choices) ? payload.choices[0] : null;
    const message = choice && choice.message ? choice.message : null;
    let content = message ? message.content : undefined;
    if (Array.isArray(content)) {
      content = content
        .map((part) => (part && typeof part === 'object' ? part.text || '' : String(part)))
        .join('');
    }
    if (typeof content !== 'string' || !content.trim()) {
      throw makeError('DeepSeek 返回了空内容', 'BAD_RESPONSE');
    }
    return parseJsonContent(content);
  }

  /**
   * 获取可用模型列表：GET `${baseUrl}/models`（Bearer），超时 15s，去重且最多 200 个。
   * @param {object} [params] 可传 {timeoutMs} 覆盖本次超时（测试用）
   * @returns {Promise<string[]>}
   */
  async listModels(params = {}) {
    if (!this.apiKey) {
      throw makeError('未配置 DeepSeek API Key', 'NO_API_KEY');
    }
    const opts = params && typeof params === 'object' ? params : {};
    let timeoutMs = Number(opts.timeoutMs);
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) timeoutMs = this.modelsTimeoutMs;
    timeoutMs = Math.min(timeoutMs, 120000);
    const { text } = await this._request(
      this.modelsEndpoint(),
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: 'Bearer ' + this.apiKey
        }
      },
      timeoutMs
    );
    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      throw makeError('DeepSeek 返回了无法解析的响应', 'BAD_RESPONSE');
    }
    const data = payload && typeof payload === 'object' ? payload.data : undefined;
    if (!Array.isArray(data)) {
      throw makeError('DeepSeek 返回的模型列表格式不正确（缺少 data）', 'BAD_RESPONSE');
    }
    const seen = new Set();
    const models = [];
    for (const item of data) {
      let id = '';
      if (typeof item === 'string') id = item;
      else if (item && typeof item === 'object' && typeof item.id === 'string') id = item.id;
      id = id.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      models.push(id);
      if (models.length >= MAX_MODELS) break;
    }
    if (!models.length) {
      throw makeError('DeepSeek 返回的模型列表为空', 'BAD_RESPONSE');
    }
    return models;
  }
}

DeepSeekClient.parseJsonContent = parseJsonContent;
DeepSeekClient.DEFAULT_BASE_URL = DEFAULT_BASE_URL;
DeepSeekClient.DEFAULT_MODEL = DEFAULT_MODEL;
DeepSeekClient.DEFAULT_TIMEOUT_MS = DEFAULT_TIMEOUT_MS;
DeepSeekClient.DEFAULT_MODELS_TIMEOUT_MS = DEFAULT_MODELS_TIMEOUT_MS;
DeepSeekClient.MAX_MODELS = MAX_MODELS;

module.exports = {
  DeepSeekClient,
  parseJsonContent,
  normalizeBaseUrl,
  DEFAULT_BASE_URL,
  DEFAULT_MODEL,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_MODELS_TIMEOUT_MS
};

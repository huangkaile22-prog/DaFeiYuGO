'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { DeepSeekClient, parseJsonContent, normalizeBaseUrl } = require('../../src/main/deepseek');

const TEST_KEY = 'sk-unit-test-secret-1234567890';

function startServer(handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, url: 'http://127.0.0.1:' + server.address().port });
    });
  });
}

async function stopServer(server) {
  if (!server) return;
  if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
  await new Promise((resolve) => server.close(() => resolve()));
}

function chatResponse(content) {
  return JSON.stringify({
    id: 'chatcmpl-test',
    object: 'chat.completion',
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }]
  });
}

async function waitFor(predicate, timeoutMs = 2000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timeout');
    await new Promise((r) => setTimeout(r, 10));
  }
}

test('DeepSeekClient: 成功请求，校验 URL / Bearer / body / messages，并返回解析后的对象', async () => {
  const captured = {};
  const { server, url } = await startServer((req, res) => {
    captured.method = req.method;
    captured.url = req.url;
    captured.headers = req.headers;
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      captured.body = JSON.parse(body);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(chatResponse(JSON.stringify({ emotion: 'happy', line: '你来了！' })));
    });
  });
  try {
    const client = new DeepSeekClient({
      apiKey: TEST_KEY,
      baseUrl: url,
      model: 'deepseek-chat',
      timeoutMs: 3000
    });
    const out = await client.chatJSON({
      system: '系统提示（请只输出 JSON）',
      user: '玩家说话',
      maxTokens: 123,
      temperature: 0.4
    });
    assert.deepEqual(out, { emotion: 'happy', line: '你来了！' });
    assert.equal(captured.method, 'POST');
    assert.equal(captured.url, '/chat/completions');
    assert.equal(captured.headers.authorization, 'Bearer ' + TEST_KEY);
    assert.match(captured.headers['content-type'], /application\/json/);
    assert.equal(captured.body.model, 'deepseek-chat');
    assert.equal(captured.body.stream, false);
    assert.equal(captured.body.max_tokens, 123);
    assert.equal(captured.body.temperature, 0.4);
    assert.deepEqual(captured.body.response_format, { type: 'json_object' });
    assert.deepEqual(captured.body.messages, [
      { role: 'system', content: '系统提示（请只输出 JSON）' },
      { role: 'user', content: '玩家说话' }
    ]);
    assert.ok(!JSON.stringify(captured.body).includes(TEST_KEY));

    // 客户端可复用：第二次请求也成功
    const out2 = await client.chatJSON({ system: 's2', user: 'u2' });
    assert.deepEqual(out2, { emotion: 'happy', line: '你来了！' });
  } finally {
    await stopServer(server);
  }
});

test('DeepSeekClient: baseUrl 末尾斜杠与 /v1 路径处理', async () => {
  const paths = [];
  const { server, url } = await startServer((req, res) => {
    paths.push(req.url);
    req.resume();
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(chatResponse('{"ok":true}'));
    });
  });
  try {
    const c1 = new DeepSeekClient({ apiKey: TEST_KEY, baseUrl: url + '/', timeoutMs: 2000 });
    assert.equal(c1.endpoint(), url + '/chat/completions');
    assert.deepEqual(await c1.chatJSON({ system: 's', user: 'u' }), { ok: true });
    const c2 = new DeepSeekClient({ apiKey: TEST_KEY, baseUrl: url + '/v1/', timeoutMs: 2000 });
    assert.equal(c2.endpoint(), url + '/v1/chat/completions');
    assert.deepEqual(await c2.chatJSON({ system: 's', user: 'u' }), { ok: true });
    assert.deepEqual(paths, ['/chat/completions', '/v1/chat/completions']);
    // 非法 baseUrl 回退默认值（不会把 key 发给奇怪协议）
    const c3 = new DeepSeekClient({ apiKey: TEST_KEY, baseUrl: 'ftp://evil.example' });
    assert.equal(c3.baseUrl, 'https://api.deepseek.com');
    const c4 = new DeepSeekClient({ apiKey: TEST_KEY, baseUrl: 'not a url' });
    assert.equal(c4.baseUrl, 'https://api.deepseek.com');
  } finally {
    await stopServer(server);
  }
});

test('DeepSeekClient: 提示词未出现 json 时不发送 response_format（DeepSeek JSON 模式要求）', async () => {
  const bodies = [];
  const fetchImpl = async (url, init) => {
    bodies.push(JSON.parse(init.body));
    return new Response(
      JSON.stringify({ choices: [{ message: { role: 'assistant', content: '{"ok":true}' } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };
  const client = new DeepSeekClient({ apiKey: TEST_KEY, fetchImpl, timeoutMs: 1000 });
  await client.chatJSON({ system: '系统提示', user: '玩家说话' });
  await client.chatJSON({ system: '请输出 JSON', user: '玩家说话' });
  await client.chatJSON({ system: '系统提示', user: '玩家说话', jsonMode: false });
  assert.equal(bodies[0].response_format, undefined);
  assert.deepEqual(bodies[1].response_format, { type: 'json_object' });
  assert.equal(bodies[2].response_format, undefined);
});

test('DeepSeekClient: 代码围栏 / 前后夹带文字的 JSON 输出解析', async () => {
  const contents = [
    '```json\n{"emotion":"smirk","line":"嘿嘿"}\n```',
    '好的，结果如下：{"emotion":"pout","line":"哼"}\n希望你喜欢',
    '{"emotion":"thinking","line":"让我想想 {不是括号}","wantsUndo":false}'
  ];
  let index = 0;
  const { server, url } = await startServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const content = contents[index++];
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(chatResponse(content));
    });
  });
  try {
    const client = new DeepSeekClient({ apiKey: TEST_KEY, baseUrl: url, timeoutMs: 2000 });
    assert.deepEqual(await client.chatJSON({ system: 's', user: 'u' }), { emotion: 'smirk', line: '嘿嘿' });
    assert.deepEqual(await client.chatJSON({ system: 's', user: 'u' }), { emotion: 'pout', line: '哼' });
    assert.deepEqual(await client.chatJSON({ system: 's', user: 'u' }), {
      emotion: 'thinking',
      line: '让我想想 {不是括号}',
      wantsUndo: false
    });
  } finally {
    await stopServer(server);
  }
});

test('DeepSeekClient: HTTP 错误信息带状态码且永不包含 API Key', async () => {
  const { server, url } = await startServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: {
            message: 'Authentication Fails, Your api key: ' + TEST_KEY + ' is invalid',
            type: 'authentication_error'
          }
        })
      );
    });
  });
  try {
    const client = new DeepSeekClient({ apiKey: TEST_KEY, baseUrl: url, timeoutMs: 2000 });
    await assert.rejects(
      () => client.chatJSON({ system: 's', user: 'u' }),
      (err) => {
        assert.equal(err.code, 'HTTP_ERROR');
        assert.equal(err.status, 401);
        assert.match(err.message, /HTTP 401/);
        assert.ok(!err.message.includes(TEST_KEY), '错误信息不能包含明文 key');
        assert.ok(!JSON.stringify(err).includes(TEST_KEY));
        assert.match(err.message, /\*\*\*/);
        return true;
      }
    );
  } finally {
    await stopServer(server);
  }
});

test('DeepSeekClient: 超时中止请求并返回 TIMEOUT 错误，不遗留定时器/连接', async () => {
  let requestArrived;
  const arrived = new Promise((resolve) => (requestArrived = resolve));
  const { server, url } = await startServer((req, res) => {
    req.resume();
    requestArrived();
    const timer = setTimeout(() => {
      if (!res.writableEnded) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(chatResponse('{"ok":true}'));
      }
    }, 800);
    if (typeof timer.unref === 'function') timer.unref();
    res.on('close', () => clearTimeout(timer));
  });
  try {
    const client = new DeepSeekClient({ apiKey: TEST_KEY, baseUrl: url, timeoutMs: 80 });
    const started = Date.now();
    await assert.rejects(
      () => client.chatJSON({ system: 's', user: 'u' }),
      (err) => {
        assert.equal(err.code, 'TIMEOUT');
        assert.match(err.message, /超时/);
        assert.ok(!err.message.includes(TEST_KEY));
        return true;
      }
    );
    const elapsed = Date.now() - started;
    assert.ok(elapsed < 700, `应快速超时，实际 ${elapsed}ms`);
    await arrived;
    // 超时后客户端还能继续正常请求（新请求，服务器延迟仍为 800ms 会再次超时，所以这里只验证 abort 已发生）
  } finally {
    await stopServer(server);
  }
});

test('DeepSeekClient: 网络错误（注入 fetchImpl 抛错）不泄露 key', async () => {
  let called = 0;
  const fetchImpl = async (url, init) => {
    called++;
    assert.equal(url, 'https://api.deepseek.com/chat/completions');
    assert.equal(init.headers.Authorization, 'Bearer ' + TEST_KEY);
    throw new Error('connect ECONNREFUSED while using ' + TEST_KEY);
  };
  const client = new DeepSeekClient({ apiKey: TEST_KEY, fetchImpl, timeoutMs: 1000 });
  await assert.rejects(
    () => client.chatJSON({ system: 's', user: 'u' }),
    (err) => {
      assert.equal(err.code, 'NETWORK');
      assert.match(err.message, /无法连接 DeepSeek/);
      assert.ok(!err.message.includes(TEST_KEY));
      assert.match(err.message, /ECONNREFUSED/);
      return true;
    }
  );
  assert.equal(called, 1);
});

test('DeepSeekClient: 响应结构/JSON 内容非法时抛 BAD_RESPONSE / BAD_JSON', async () => {
  const bodies = [
    { status: 200, text: 'not json' }, // 响应本身非 JSON
    { status: 200, text: JSON.stringify({ choices: [] }) }, // 没有 choices
    { status: 200, text: JSON.stringify({ choices: [{ message: { content: '' } }] }) }, // 空 content
    { status: 200, text: JSON.stringify({ choices: [{ message: { content: '完全不是 JSON' } }] }) }, // 内容非 JSON
    { status: 200, text: JSON.stringify({ choices: [{ message: { content: '[1,2,3]' } }] }) }, // JSON 但不是对象
    { status: 200, text: JSON.stringify({ choices: [{ message: { content: '"字符串"' } }] }) },
    { status: 200, text: JSON.stringify({ choices: [{ message: { content: '```json\n{bad}\n```' } }] }) }
  ];
  let index = 0;
  const { server, url } = await startServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const b = bodies[index++];
      res.writeHead(b.status, { 'Content-Type': 'application/json' });
      res.end(b.text);
    });
  });
  try {
    const client = new DeepSeekClient({ apiKey: TEST_KEY, baseUrl: url, timeoutMs: 2000 });
    const expectedCodes = ['BAD_RESPONSE', 'BAD_RESPONSE', 'BAD_RESPONSE', 'BAD_JSON', 'BAD_JSON', 'BAD_JSON', 'BAD_JSON'];
    for (const expected of expectedCodes) {
      await assert.rejects(
        () => client.chatJSON({ system: 's', user: 'u' }),
        (err) => {
          assert.equal(err.code, expected, `期望 ${expected}，实际 ${err.code}: ${err.message}`);
          assert.ok(!err.message.includes(TEST_KEY));
          return true;
        }
      );
    }
    assert.equal(index, bodies.length);
  } finally {
    await stopServer(server);
  }
});

test('DeepSeekClient: 未配置 key 时不发请求，直接抛 NO_API_KEY', async () => {
  let called = false;
  const client = new DeepSeekClient({
    apiKey: '',
    fetchImpl: async () => {
      called = true;
      throw new Error('should not be called');
    }
  });
  await assert.rejects(
    () => client.chatJSON({ system: 's', user: 'u' }),
    (err) => {
      assert.equal(err.code, 'NO_API_KEY');
      assert.match(err.message, /未配置 DeepSeek API Key/);
      return true;
    }
  );
  assert.equal(called, false);
  assert.equal(client.timeoutMs, DeepSeekClient.DEFAULT_TIMEOUT_MS);
  assert.ok(client.timeoutMs <= 20000);
  await assert.rejects(() => client.chatJSON({}), /未配置/);
});

test('parseJsonContent: 容错解析辅助函数', () => {
  assert.deepEqual(parseJsonContent(' {"a":1} '), { a: 1 });
  assert.deepEqual(parseJsonContent('```json\n{"a":{"b":[1,2]}}\n```'), { a: { b: [1, 2] } });
  assert.deepEqual(parseJsonContent('说明 {"a":"带 } 的字符串 \\" 引号"} 尾巴'), { a: '带 } 的字符串 " 引号' });
  assert.throws(() => parseJsonContent(''), /空内容/);
  assert.throws(() => parseJsonContent('nope'), /无法解析/);
  assert.throws(() => parseJsonContent('[1,2]'), /不是对象/);
  assert.throws(() => parseJsonContent('null'), /不是对象/);
});

// ===========================================================================
// v0.2：apiBase 安全校验与 listModels
// ===========================================================================

test('DeepSeekClient: apiBase 只允许 https；http 仅 localhost/127.0.0.1/::1', () => {
  assert.equal(normalizeBaseUrl('https://api.deepseek.com'), 'https://api.deepseek.com');
  assert.equal(normalizeBaseUrl('https://api.deepseek.com/v1/'), 'https://api.deepseek.com/v1');
  assert.equal(normalizeBaseUrl('http://localhost:8000/v1'), 'http://localhost:8000/v1');
  assert.equal(normalizeBaseUrl('http://127.0.0.1:11434/v1'), 'http://127.0.0.1:11434/v1');
  assert.equal(normalizeBaseUrl('http://[::1]:8080/v1'), 'http://[::1]:8080/v1');
  for (const bad of [
    'http://api.deepseek.com',
    'http://example.com/v1',
    'http://localhost.evil.com',
    'http://127.0.0.1.evil.com',
    'http://127.0.0.2:8080',
    'ftp://example.com',
    'javascript:alert(1)',
    'file:///C:/temp',
    'https://user:pass@example.com',
    'not a url'
  ]) {
    assert.equal(normalizeBaseUrl(bad), null, bad + ' 应被拒绝');
  }
  // 构造器：非法地址回退默认 https://api.deepseek.com，绝不把 key 发到不安全地址
  for (const bad of ['http://example.com/v1', 'ftp://evil.example', 'javascript:alert(1)', 'https://u:p@example.com']) {
    const c = new DeepSeekClient({ apiKey: TEST_KEY, baseUrl: bad });
    assert.equal(c.baseUrl, 'https://api.deepseek.com', bad);
    assert.equal(c.endpoint(), 'https://api.deepseek.com/chat/completions');
    assert.equal(c.modelsEndpoint(), 'https://api.deepseek.com/models');
  }
  const local = new DeepSeekClient({ apiKey: TEST_KEY, baseUrl: 'http://localhost:8000/v1/' });
  assert.equal(local.baseUrl, 'http://localhost:8000/v1');
  assert.equal(local.endpoint(), 'http://localhost:8000/v1/chat/completions');
  assert.equal(local.modelsEndpoint(), 'http://localhost:8000/v1/models');
  // 查询串/锚点被剥离
  const clean = new DeepSeekClient({ apiKey: TEST_KEY, baseUrl: 'https://example.com/v1/?x=1#h' });
  assert.equal(clean.baseUrl, 'https://example.com/v1');
});

test('DeepSeekClient.listModels: GET /models、Bearer、去重/去空/trim、/v1 路径', async () => {
  const captured = [];
  const requests = [];
  const { server, url } = await startServer((req, res) => {
    captured.push({ method: req.method, url: req.url, auth: req.headers.authorization });
    req.resume();
    req.on('end', () => {
      const record = requests.shift();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(record));
    });
  });
  try {
    requests.push({
      object: 'list',
      data: [
        { id: 'deepseek-chat', object: 'model' },
        { id: 'deepseek-reasoner' },
        { id: 'deepseek-chat' },
        { id: '' },
        { id: 123 },
        { id: '  deepseek-coder  ' },
        null,
        'deepseek-string'
      ]
    });
    requests.push({ object: 'list', data: [{ id: 'm-v1' }] });
    const client = new DeepSeekClient({ apiKey: TEST_KEY, baseUrl: url, timeoutMs: 2000 });
    const models = await client.listModels();
    assert.deepEqual(models, ['deepseek-chat', 'deepseek-reasoner', 'deepseek-coder', 'deepseek-string']);
    assert.equal(captured[0].method, 'GET');
    assert.equal(captured[0].url, '/models');
    assert.equal(captured[0].auth, 'Bearer ' + TEST_KEY);

    const clientV1 = new DeepSeekClient({ apiKey: TEST_KEY, baseUrl: url + '/v1/' });
    assert.deepEqual(await clientV1.listModels(), ['m-v1']);
    assert.equal(captured[1].url, '/v1/models');
    assert.equal(captured[1].method, 'GET');
  } finally {
    await stopServer(server);
  }
});

test('DeepSeekClient.listModels: 最多返回 200 个且去重', async () => {
  const data = [];
  for (let i = 0; i < 260; i++) data.push({ id: 'model-' + i });
  data.push({ id: 'model-0' });
  const { server, url } = await startServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ object: 'list', data }));
    });
  });
  try {
    const client = new DeepSeekClient({ apiKey: TEST_KEY, baseUrl: url, timeoutMs: 3000 });
    const models = await client.listModels();
    assert.equal(models.length, 200);
    assert.equal(new Set(models).size, 200);
    assert.equal(models[0], 'model-0');
    assert.equal(models[199], 'model-199');
  } finally {
    await stopServer(server);
  }
});

test('DeepSeekClient.listModels: 无 Key 不发请求；HTTP 错误/超时/坏响应都脱敏且不含 key', async () => {
  let fetchCalls = 0;
  const clientNoKey = new DeepSeekClient({
    apiKey: '',
    fetchImpl: async () => {
      fetchCalls++;
      throw new Error('should not be called');
    }
  });
  await assert.rejects(
    () => clientNoKey.listModels(),
    (err) => {
      assert.equal(err.code, 'NO_API_KEY');
      assert.match(err.message, /未配置 DeepSeek API Key/);
      return true;
    }
  );
  assert.equal(fetchCalls, 0);

  // HTTP 401 且服务端回显 key
  {
    const { server, url } = await startServer((req, res) => {
      req.resume();
      req.on('end', () => {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'bad key ' + TEST_KEY } }));
      });
    });
    try {
      const client = new DeepSeekClient({ apiKey: TEST_KEY, baseUrl: url });
      await assert.rejects(
        () => client.listModels(),
        (err) => {
          assert.equal(err.code, 'HTTP_ERROR');
          assert.equal(err.status, 401);
          assert.match(err.message, /HTTP 401/);
          assert.ok(!err.message.includes(TEST_KEY));
          assert.match(err.message, /\*\*\*/);
          return true;
        }
      );
    } finally {
      await stopServer(server);
    }
  }

  // 坏响应：非 JSON / 缺 data / data 非数组 / 空列表
  {
    const bodies = ['not json', JSON.stringify({ object: 'list' }), JSON.stringify({ data: 'x' }), JSON.stringify({ data: [] })];
    let i = 0;
    const { server, url } = await startServer((req, res) => {
      req.resume();
      req.on('end', () => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(bodies[i++]);
      });
    });
    try {
      const client = new DeepSeekClient({ apiKey: TEST_KEY, baseUrl: url });
      for (let k = 0; k < bodies.length; k++) {
        await assert.rejects(
          () => client.listModels(),
          (err) => {
            assert.equal(err.code, 'BAD_RESPONSE');
            assert.ok(err.message.length > 0 && !err.message.includes(TEST_KEY));
            return true;
          }
        );
      }
      assert.equal(i, bodies.length);
    } finally {
      await stopServer(server);
    }
  }

  // 超时：modelsTimeoutMs 默认 15s；此处注入短超时验证 TIMEOUT 不泄露 key
  {
    let arrived;
    const requestArrived = new Promise((resolve) => (arrived = resolve));
    const { server, url } = await startServer((req, res) => {
      req.resume();
      arrived();
      const timer = setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ data: [{ id: 'late' }] }));
        }
      }, 800);
      if (typeof timer.unref === 'function') timer.unref();
      res.on('close', () => clearTimeout(timer));
    });
    try {
      const client = new DeepSeekClient({ apiKey: TEST_KEY, baseUrl: url, modelsTimeoutMs: 70 });
      assert.equal(client.modelsTimeoutMs, 70);
      const started = Date.now();
      await assert.rejects(
        () => client.listModels(),
        (err) => {
          assert.equal(err.code, 'TIMEOUT');
          assert.match(err.message, /超时/);
          assert.ok(!err.message.includes(TEST_KEY));
          return true;
        }
      );
      assert.ok(Date.now() - started < 600);
      await requestArrived;
    } finally {
      await stopServer(server);
    }
    assert.equal(new DeepSeekClient({ apiKey: TEST_KEY }).modelsTimeoutMs, 15000);
    assert.equal(DeepSeekClient.DEFAULT_MODELS_TIMEOUT_MS, 15000);
    assert.equal(DeepSeekClient.MAX_MODELS, 200);
  }
});

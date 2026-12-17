'use strict';

/**
 * DeepSeek 本地 mock 联调（不访问真实 DeepSeek、不需要真实 Key）
 *
 * 运行：node test/deepseek-mock.js
 * 用本地 HTTP 服务模拟 /chat/completions，驱动真实 Store（临时目录 + 模拟 safeStorage）
 * → DialogueService → DeepSeekClient 全链路，覆盖：
 *   reaction（含 wantsUndo 约束、胜负一致性、代码围栏 JSON）、chat（hold/accept/decline 状态机、
 *   模型越权 decision 的状态机校正）、HTTP 500 / 坏 JSON / 坏情绪 / 超时类错误的本地回退、
 *   无 Key 时完全不走网络。
 */

const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

const { Store } = require('../src/main/storage');
const { DeepSeekClient } = require('../src/main/deepseek');
const { DialogueService, EMOTIONS, DECISIONS, GO_KNOWLEDGE } = require('../src/main/dialogue');

const MOCK_KEY = 'sk-mock-local-only-0123456789abcdef'; // 仅用于本地 mock，不是真实 Key

const stats = { requests: 0, reaction: 0, chat: 0, models: 0, httpErrors: 0, badJson: 0, reactionErrors: 0 };
const receivedPrompts = [];
const timings = {};

function now() {
  return process.hrtime.bigint();
}
function msSince(t) {
  return Math.round(Number(process.hrtime.bigint() - t) / 1e6);
}

function assertNoKey(value, label) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  assert.ok(!text.includes(MOCK_KEY), `${label || '结果'} 中不能出现明文 API Key`);
}

function makeFakeSafeStorage() {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (plain) => Buffer.from('ENC:' + Buffer.from(String(plain), 'utf8').toString('base64'), 'utf8'),
    decryptString: (buf) => {
      const text = Buffer.from(buf).toString('utf8');
      if (!text.startsWith('ENC:')) throw new Error('bad ciphertext');
      return Buffer.from(text.slice(4), 'base64').toString('utf8');
    }
  };
}

function sendJSON(res, content) {
  const payload = {
    id: 'mock-chatcmpl',
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: 'deepseek-chat',
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 100, completion_tokens: 30, total_tokens: 130 }
  };
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function sendError(res, status, message) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: { message, type: 'mock_error', code: status } }));
}

function extractEvent(user) {
  const m = /event=([a-z_]+)/.exec(user);
  return m ? m[1] : '';
}

function extractPlayerMessage(user) {
  const m = /【玩家说】“([^”]*)”/.exec(user);
  return m ? m[1] : '';
}

function handleReaction(res, system, user) {
  if (user.includes('__FAIL_HTTP__')) {
    stats.httpErrors++;
    stats.reactionErrors++;
    sendError(res, 500, 'mock upstream exploded');
    return;
  }
  if (user.includes('__BAD_JSON__')) {
    stats.badJson++;
    stats.reactionErrors++;
    sendJSON(res, '这不是 JSON：mock 坏格式');
    return;
  }
  if (user.includes('__FENCE__')) {
    sendJSON(res, '好的，结果如下：\n```json\n' + JSON.stringify({ emotion: 'happy', line: '包在围栏里也看得见。', wantsUndo: false }) + '\n```\n请查收');
    return;
  }
  stats.reaction++;
  const event = extractEvent(user);
  const allowUndo = /【是否允许大肥鱼请求悔棋】是/.test(user);
  let obj;
  switch (event) {
    case 'greeting':
      // 故意返回 wantsUndo=true，服务端必须按事件强制为 false
      if (/【开局方式】让子开局/.test(user)) {
        obj = { emotion: 'welcome', line: '我让你 3 子，黑子摆好，我执白先走！', wantsUndo: true };
      } else if (/【开局方式】猜先开局/.test(user)) {
        obj = { emotion: 'welcome', line: '猜先你猜错啦？黑子归我，我先下！', wantsUndo: true };
      } else if (/【开局方式】普通开局/.test(user)) {
        obj = { emotion: 'welcome', line: '你执黑先请，我等着看第一手。', wantsUndo: true };
      } else {
        obj = { emotion: 'welcome', line: '猜先！不许偷看我手里！', wantsUndo: true };
      }
      break;
    case 'player_good':
      obj = { emotion: 'surprised', line: '咦？这手我可没想到！', wantsUndo: false };
      break;
    case 'player_blunder':
      obj = { emotion: 'smirk', line: '嘿嘿，这步我可就笑纳了。', wantsUndo: false };
      break;
    case 'ai_good':
      obj = { emotion: 'happy', line: '这手我算过的！', wantsUndo: false };
      break;
    case 'ai_blunder':
      obj = allowUndo
        ? { emotion: 'coquettish', line: '能让我把这手收回来吗？', wantsUndo: true }
        : { emotion: 'surprised', line: '啊，是我算漏了。', wantsUndo: false };
      break;
    case 'player_pass':
      obj = { emotion: 'thinking', line: '这就停一手啦？', wantsUndo: false };
      break;
    case 'game_end':
      obj = /玩家获胜/.test(user)
        ? { emotion: 'pout', line: '这盘你赢了，下一盘我可不让了。', wantsUndo: false }
        : { emotion: 'happy', line: '这盘归我啦，下一盘再来。', wantsUndo: false };
      break;
    default:
      obj = { emotion: 'happy', line: '嗯，我在呢。', wantsUndo: false };
  }
  sendJSON(res, JSON.stringify(obj));
}

function handleChat(res, system, user) {
  const message = extractPlayerMessage(user);
  const pendingAi = /【当前挂起状态 pending】ai_request/.test(user);
  const pendingPlayer = /【当前挂起状态 pending】player_request/.test(user);
  stats.chat++;

  if (message.includes('请触发错误')) {
    stats.httpErrors++;
    sendError(res, 500, 'mock upstream exploded');
    return;
  }
  if (message.includes('请返回坏格式')) {
    stats.badJson++;
    sendJSON(res, '这不是 JSON：坏格式');
    return;
  }
  if (message.includes('返回坏情绪')) {
    sendJSON(res, JSON.stringify({ emotion: 'angry', reply: '哼，我才不生气。', decision: 'none' }));
    return;
  }
  if (message.includes('请包代码围栏')) {
    sendJSON(
      res,
      '```json\n' + JSON.stringify({ emotion: 'smirk', reply: '嘿嘿，包在围栏里也看得见。', decision: 'none' }) + '\n```'
    );
    return;
  }

  let obj;
  if (message === '你好呀大肥鱼') {
    obj = { emotion: 'welcome', reply: '你来啦，快坐下。今天想认真下，还是专门来逗我？', decision: 'none' };
  } else if (message.includes('救救我')) {
    obj = { emotion: 'coquettish', reply: '想悔棋？先夸我一句再说嘛。', decision: 'hold_player_request' };
  } else if (message.includes('最可爱了') && pendingPlayer) {
    obj = { emotion: 'happy', reply: '好吧好吧，就依你！下不为例哦。', decision: 'accept_player_undo' };
  } else if (message.includes('算了')) {
    obj = { emotion: 'pout', reply: '好，那就不悔了，继续下。', decision: 'decline_player_undo' };
  } else if (message.includes('不行，自己救')) {
    obj = { emotion: 'pout', reply: '哼，自己救就自己救！', decision: 'decline_ai_undo' };
  } else if (message.includes('好呀，重下吧')) {
    obj = { emotion: 'happy', reply: '好呀，那我重下，看准了再落子。', decision: 'accept_ai_undo' };
  } else if (message === '让我悔棋吧') {
    // 故意越权：即使 canPlayerUndo=false 也返回 accept_player_undo，服务端必须校正
    obj = { emotion: 'happy', reply: '好，悔吧。', decision: 'accept_player_undo' };
  } else {
    obj = { emotion: 'happy', reply: '嗯嗯，我在听。', decision: 'none' };
  }
  sendJSON(res, JSON.stringify(obj));
}

function createMockServer() {
  return http.createServer((req, res) => {
    stats.requests++;
    if (req.method === 'GET' && req.url === '/models') {
      if (req.headers.authorization !== 'Bearer ' + MOCK_KEY) {
        sendError(res, 401, 'mock: missing or wrong Authorization header');
        return;
      }
      stats.models++;
      req.resume();
      req.on('end', () => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            object: 'list',
            data: [
              { id: 'deepseek-chat', object: 'model' },
              { id: 'deepseek-reasoner', object: 'model' },
              { id: 'deepseek-chat', object: 'model' }
            ]
          })
        );
      });
      return;
    }
    if (req.method !== 'POST' || req.url !== '/chat/completions') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'not found' } }));
      return;
    }
    // 校验客户端确实带了 Bearer Key（mock 期望值），且不会把 key 暴露出去
    if (req.headers.authorization !== 'Bearer ' + MOCK_KEY) {
      sendError(res, 401, 'mock: missing or wrong Authorization header');
      return;
    }
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      let parsed;
      try {
        parsed = JSON.parse(body);
      } catch {
        sendError(res, 400, 'mock: invalid JSON request');
        return;
      }
      if (!parsed || parsed.model !== 'deepseek-chat' || !Array.isArray(parsed.messages)) {
        sendError(res, 400, 'mock: invalid chat completion request');
        return;
      }
      const system = parsed.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
      const user = parsed.messages.filter((m) => m.role === 'user').map((m) => m.content).join('\n');
      receivedPrompts.push({ system, user });
      try {
        if (/玩家正在棋局中和你说话/.test(system)) handleChat(res, system, user);
        else if (/做出一句反应台词/.test(system) && /wantsUndo/.test(system)) handleReaction(res, system, user);
        else sendError(res, 400, 'mock: unrecognized prompt type');
      } catch (err) {
        sendError(res, 500, 'mock handler error: ' + (err && err.message ? err.message : err));
      }
    });
  });
}

const REACTION_BASE = {
  form: 'q',
  difficulty: 'relaxed',
  boardSize: 9,
  moveNumber: 20,
  playerColor: 'B',
  aiColor: 'W',
  allowUndoRequest: false,
  undoRequestsLeft: 2,
  lastMoves: ['黑 D4', '白 F5'],
  recentLines: []
};

const CHAT_BASE = {
  form: 'q',
  difficulty: 'relaxed',
  boardSize: 9,
  playerColor: 'B',
  aiColor: 'W',
  moveNumber: 20,
  pending: null,
  canPlayerUndo: true,
  undoRequestsLeft: 2,
  lastMoves: ['黑 D4', '白 F5'],
  chatHistory: [],
  result: null
};

function checkReactionShape(res) {
  assert.equal(res.ok, true);
  assert.ok(EMOTIONS.includes(res.emotion), 'emotion 非法：' + res.emotion);
  assert.equal(typeof res.line, 'string');
  const len = Array.from(res.line).length;
  assert.ok(len >= 1 && len <= 60, 'line 长度应 1–60：' + len);
  assert.equal(typeof res.wantsUndo, 'boolean');
  assertNoKey(res, 'reaction 返回');
}

function checkChatShape(res) {
  assert.equal(res.ok, true);
  assert.ok(['deepseek', 'fallback'].includes(res.source), 'source 非法：' + res.source);
  assert.ok(EMOTIONS.includes(res.emotion), 'emotion 非法：' + res.emotion);
  assert.ok(DECISIONS.includes(res.decision), 'decision 非法：' + res.decision);
  assert.equal(typeof res.reply, 'string');
  const len = Array.from(res.reply).length;
  assert.ok(len >= 1 && len <= 120, 'reply 长度应 1–120：' + len);
  assertNoKey(res, 'chat 返回');
}

async function main() {
  const totalStart = now();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dafeiyu-deepseek-mock-'));
  const server = createMockServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const baseUrl = 'http://127.0.0.1:' + server.address().port;
  console.log('[deepseek-mock] mock server =', baseUrl);
  console.log('[deepseek-mock] data dir    =', tmpDir);

  try {
    // 1. 用真实 Store（临时目录 + 模拟 safeStorage）保存 key/apiBase，再装配 DialogueService
    const store = new Store({ dir: tmpDir, safeStorage: makeFakeSafeStorage() });
    const saved = store.saveSettings({ apiKey: MOCK_KEY, apiBase: baseUrl, deepseekModel: 'deepseek-chat' });
    assert.equal(saved.hasApiKey, true);
    assert.equal(saved.apiKeyBase, undefined);
    assert.equal(saved.apiKeyMasked, '••••cdef');
    assert.equal(saved.apiKeyEncrypted, true);
    assert.equal(saved.apiBase, baseUrl);
    assert.equal(store.getApiKey(), MOCK_KEY);
    assertNoKey(saved, 'saveSettings 返回');
    assertNoKey(store.getSettings(), 'getSettings 返回');
    const settingsFile = fs.readFileSync(path.join(tmpDir, 'settings.json'), 'utf8');
    const secretsFile = fs.readFileSync(path.join(tmpDir, 'secrets.json'), 'utf8');
    assert.ok(!settingsFile.includes(MOCK_KEY), 'settings.json 不得存明文 key');
    assert.ok(!secretsFile.includes(MOCK_KEY), 'secrets.json 应为加密内容');
    const dialogue = new DialogueService({ store });
    console.log('✔ Store + DialogueService 装配（key 加密保存、设置/返回值不含明文）');

    // 1b. v0.2 listModels：GET /models（Bearer），去重；无 Key 不发请求
    {
      const tm = now();
      const modelClient = new DeepSeekClient({ apiKey: MOCK_KEY, baseUrl });
      const models = await modelClient.listModels();
      assert.deepEqual(models, ['deepseek-chat', 'deepseek-reasoner']);
      assert.equal(stats.models, 1);
      const before = stats.requests;
      await assert.rejects(
        () => new DeepSeekClient({ apiKey: '', baseUrl }).listModels(),
        (err) => {
          assert.equal(err.code, 'NO_API_KEY');
          assert.match(err.message, /未配置 DeepSeek API Key/);
          return true;
        }
      );
      assert.equal(stats.requests, before, '无 Key 的 listModels 不应发请求');
      timings.listModelsMs = msSince(tm);
      console.log(`✔ listModels（${timings.listModelsMs} ms，${models.join('、')}）`);
    }

    // 2. reaction 全链路（真实 DeepSeekClient → 本地 mock HTTP）
    let t = now();
    let r = await dialogue.reaction({ ...REACTION_BASE, event: 'greeting' });
    checkReactionShape(r);
    assert.equal(r.source, 'deepseek');
    assert.equal(r.emotion, 'welcome');
    assert.equal(r.line, '猜先！不许偷看我手里！');
    assert.equal(r.wantsUndo, false, 'greeting 即使模型返回 wantsUndo=true 也必须为 false');
    assert.equal(r.error, undefined);
    timings.reactionGreetingMs = msSince(t);
    console.log(`✔ reaction greeting（${timings.reactionGreetingMs} ms，source=deepseek）`);

    t = now();
    r = await dialogue.reaction({
      ...REACTION_BASE,
      event: 'ai_blunder',
      quality: 'blunder',
      allowUndoRequest: true,
      undoRequestsLeft: 2
    });
    checkReactionShape(r);
    assert.equal(r.source, 'deepseek');
    assert.equal(r.emotion, 'coquettish');
    assert.equal(r.line, '能让我把这手收回来吗？');
    assert.equal(r.wantsUndo, true);
    timings.reactionAiBlunderMs = msSince(t);
    console.log(`✔ reaction ai_blunder（允许悔棋，wantsUndo=true，${timings.reactionAiBlunderMs} ms）`);

    r = await dialogue.reaction({
      ...REACTION_BASE,
      event: 'ai_blunder',
      quality: 'mistake',
      allowUndoRequest: false
    });
    checkReactionShape(r);
    assert.equal(r.source, 'deepseek');
    assert.equal(r.emotion, 'surprised');
    assert.equal(r.wantsUndo, false);

    r = await dialogue.reaction({ ...REACTION_BASE, event: 'player_blunder', form: 'mature', quality: 'blunder' });
    checkReactionShape(r);
    assert.equal(r.source, 'deepseek');
    assert.equal(r.emotion, 'smirk');
    assert.equal(r.line, '嘿嘿，这步我可就笑纳了。');
    assert.equal(r.wantsUndo, false);

    // 带 markdown 围栏 + 前后说明的模型输出也能解析
    r = await dialogue.reaction({ ...REACTION_BASE, event: 'ai_good', recentLines: ['__FENCE__'] });
    checkReactionShape(r);
    assert.equal(r.source, 'deepseek');
    assert.equal(r.line, '包在围栏里也看得见。');

    // game_end 胜负语义
    r = await dialogue.reaction({
      ...REACTION_BASE,
      event: 'game_end',
      result: { winner: 'player', margin: 2.5, reason: 'score' }
    });
    checkReactionShape(r);
    assert.equal(r.source, 'deepseek');
    assert.equal(r.emotion, 'pout');
    assert.match(r.line, /你赢/);
    assert.equal(r.wantsUndo, false);

    r = await dialogue.reaction({
      ...REACTION_BASE,
      event: 'game_end',
      result: { winner: 'ai', margin: 2.5, reason: 'score' }
    });
    checkReactionShape(r);
    assert.equal(r.source, 'deepseek');
    assert.equal(r.emotion, 'happy');
    assert.match(r.line, /我赢|归我/);

    // 2b. v0.2：完整棋盘/全部历史/提子/评估进入提示词；opening 开局信息进入 greeting 提示词
    {
      const tp = now();
      const boardRows = [
        'X........',
        '..O......',
        '...X.....',
        '....O....',
        '.....X...',
        '......O..',
        '.......X.',
        '.........',
        '........O'
      ];
      const moves = [];
      for (let n = 1; n <= 30; n++) {
        const entry = { n, color: n % 2 === 1 ? 'B' : 'W', move: ['D4', 'E5', 'C3', 'F6', 'G7'][n % 5], captures: [] };
        if (n === 5) {
          entry.color = 'W';
          entry.move = 'E5';
          entry.captures = ['D4', 'F6'];
        }
        if (n === 10) {
          entry.color = 'W';
          entry.move = 'pass';
        }
        if (n === 30) {
          entry.color = 'B';
          entry.move = 'H8';
          entry.captures = ['E5', 'F5'];
        }
        moves.push(entry);
      }
      const position = {
        rules: 'chinese',
        komi: 0.5,
        size: 9,
        boardRows,
        moves,
        captures: { black: 5, white: 3, player: 5, ai: 3 },
        lastMove: { color: 'B', move: 'H8', captures: ['E5', 'F5'], wasPass: false, byPlayer: true },
        lastCapture: { byColor: 'B', by: 'player', count: 2, stones: ['E5', 'F5'] },
        initialStones: [
          ['B', 'G7'],
          ['B', 'C3']
        ]
      };
      const pr = await dialogue.reaction({
        ...REACTION_BASE,
        event: 'player_good',
        quality: 'good',
        moveNumber: 30,
        boardSize: 9,
        playerColor: 'B',
        aiColor: 'W',
        position,
        evaluation: { blackWinrate: 0.62, blackLead: 3.5 }
      });
      checkReactionShape(pr);
      assert.equal(pr.source, 'deepseek');
      assert.equal(pr.emotion, 'surprised');
      const prompt = receivedPrompts[receivedPrompts.length - 1];
      assert.ok(prompt.system.includes(GO_KNOWLEDGE), 'reaction 提示词应包含 GO_KNOWLEDGE');
      assert.match(prompt.system, /玩家刚提掉大肥鱼/);
      assert.ok(prompt.user.includes('【完整棋盘】9 路'));
      assert.ok(prompt.user.includes('A B C D E F G H J'));
      assert.ok(prompt.user.includes('9  X . . . . . . . .'));
      assert.ok(prompt.user.includes('1  . . . . . . . . O'));
      for (let n = 1; n <= 30; n++) assert.ok(prompt.user.includes(`第${n}手`), `reaction 提示词缺少第 ${n} 手`);
      assert.ok(prompt.user.includes('第5手 白 E5（提掉 2 颗：D4、F6）'));
      assert.ok(prompt.user.includes('第10手 白 停一手'));
      assert.ok(prompt.user.includes('第30手 黑 H8（提掉 2 颗：E5、F5）'));
      assert.ok(prompt.user.includes('【累计提子】黑方 5 颗，白方 3 颗；玩家 5 颗，大肥鱼 3 颗'));
      assert.ok(prompt.user.includes('【最近提子】玩家刚提掉大肥鱼 2 颗子：E5、F5（提子方执黑）'));
      assert.ok(prompt.user.includes('【让子初始子】黑 G7、黑 C3（不计入手数）'));
      assert.ok(prompt.user.includes('黑棋胜率约 62%（白棋约 38%）'));
      assert.ok(prompt.user.includes('黑棋领先约 3.5 目'));

      const pc = await dialogue.chat({
        ...CHAT_BASE,
        message: '现在形势怎么样',
        moveNumber: 30,
        position,
        evaluation: { blackWinrate: 0.62, blackLead: -2.4 }
      });
      checkChatShape(pc);
      assert.equal(pc.source, 'deepseek');
      assert.equal(pc.decision, 'none');
      const chatPrompt = receivedPrompts[receivedPrompts.length - 1];
      assert.ok(chatPrompt.system.includes(GO_KNOWLEDGE), 'chat 提示词应包含 GO_KNOWLEDGE');
      assert.ok(chatPrompt.user.includes('【完整棋盘】9 路'));
      for (let n = 1; n <= 30; n++) assert.ok(chatPrompt.user.includes(`第${n}手`), `chat 提示词缺少第 ${n} 手`);
      assert.ok(chatPrompt.user.includes('【累计提子】黑方 5 颗，白方 3 颗；玩家 5 颗，大肥鱼 3 颗'));
      assert.ok(chatPrompt.user.includes('【最近提子】玩家刚提掉大肥鱼 2 颗子：E5、F5（提子方执黑）'));
      assert.ok(chatPrompt.user.includes('黑棋落后约 2.4 目（白棋领先）'));
      // v0.3：身份/悔棋方向写清；玩家最新一句优先；无旧场景词
      assert.ok(chatPrompt.system.includes('玩家是人类，大肥鱼是 AI 围棋娘'));
      assert.ok(chatPrompt.system.includes('pending="ai_request" 是“大肥鱼请求玩家允许大肥鱼悔棋”'));
      assert.ok(chatPrompt.system.includes('pending="player_request" 是“玩家请求大肥鱼允许玩家悔棋”'));
      assert.ok(chatPrompt.user.includes('【回应优先级】'));
      assert.ok(!/海边|海景|海湾/.test(chatPrompt.system + chatPrompt.user));

      // greeting：让子开局（大肥鱼让玩家 3 子）与猜先（玩家猜错）——提示词带开局方式，台词与场景匹配
      const gh = await dialogue.reaction({
        ...REACTION_BASE,
        event: 'greeting',
        opening: { mode: 'handicap', handicap: { giver: 'ai', receiver: 'player', count: 3 } },
        playerColor: 'B',
        aiColor: 'W'
      });
      checkReactionShape(gh);
      assert.equal(gh.source, 'deepseek');
      assert.equal(gh.line, '我让你 3 子，黑子摆好，我执白先走！');
      assert.equal(gh.wantsUndo, false, 'greeting 的 wantsUndo 必须为 false');
      const ghPrompt = receivedPrompts[receivedPrompts.length - 1];
      assert.ok(ghPrompt.user.includes('【开局方式】让子开局：大肥鱼让玩家 3 子'));
      assert.ok(ghPrompt.user.includes('受让方执黑先摆让子'));
      assert.ok(ghPrompt.user.includes('让子局白方先行、黑贴 0.5 目'));
      assert.ok(ghPrompt.user.includes('玩家执黑，大肥鱼执白'));
      assert.ok(ghPrompt.user.includes('本局先手：大肥鱼'));

      const gn = await dialogue.reaction({
        ...REACTION_BASE,
        event: 'greeting',
        opening: { mode: 'nigiri', guess: 'even', drawCount: 4, guessedCorrect: false },
        playerColor: 'W',
        aiColor: 'B'
      });
      checkReactionShape(gn);
      assert.equal(gn.source, 'deepseek');
      assert.equal(gn.line, '猜先你猜错啦？黑子归我，我先下！');
      const gnPrompt = receivedPrompts[receivedPrompts.length - 1];
      assert.ok(gnPrompt.user.includes('【开局方式】猜先开局'));
      assert.ok(gnPrompt.user.includes('玩家猜双'));
      assert.ok(gnPrompt.user.includes('大肥鱼抓了 4 颗子（双数）'));
      assert.ok(gnPrompt.user.includes('玩家猜错了'));
      assert.ok(gnPrompt.user.includes('本局先手：大肥鱼'));
      timings.v02PromptsMs = msSince(tp);
      console.log(`✔ v0.2 提示词（棋盘/30 手/提子/让子/评估/开局，${timings.v02PromptsMs} ms）`);
    }

    // 3. reaction 失败回退：HTTP 500 / 坏 JSON（仍保留本地台词与 error）
    t = now();
    r = await dialogue.reaction({ ...REACTION_BASE, event: 'player_good', recentLines: ['__FAIL_HTTP__'] });
    checkReactionShape(r);
    assert.equal(r.source, 'fallback');
    assert.match(r.error, /HTTP 500/);
    assert.ok(r.line.length > 0);
    timings.reactionHttpFallbackMs = msSince(t);
    console.log(`✔ reaction HTTP 500 回退（${timings.reactionHttpFallbackMs} ms，error=${r.error}）`);

    r = await dialogue.reaction({ ...REACTION_BASE, event: 'player_good', recentLines: ['__BAD_JSON__'] });
    checkReactionShape(r);
    assert.equal(r.source, 'fallback');
    assert.match(r.error, /JSON|解析/);
    assert.ok(r.line.length > 0);

    // 4. chat 全链路：普通聊天、hold → accept、取消、AI 请求 accept/decline
    t = now();
    let c = await dialogue.chat({ ...CHAT_BASE, message: '你好呀大肥鱼' });
    checkChatShape(c);
    assert.equal(c.source, 'deepseek');
    assert.equal(c.decision, 'none');
    assert.equal(c.emotion, 'welcome');
    assert.match(c.reply, /你来啦/);
    timings.chatGreetingMs = msSince(t);
    console.log(`✔ chat 普通聊天（${timings.chatGreetingMs} ms，source=deepseek）`);

    c = await dialogue.chat({ ...CHAT_BASE, message: '大肥鱼，救救我，我想把刚才那步拿回来', pending: null, canPlayerUndo: true });
    checkChatShape(c);
    assert.equal(c.source, 'deepseek');
    assert.equal(c.decision, 'hold_player_request');
    assert.match(c.reply, /先夸我/);

    const history = [
      { role: 'player', text: '大肥鱼，救救我，我想把刚才那步拿回来' },
      { role: 'ai', text: c.reply }
    ];
    c = await dialogue.chat({
      ...CHAT_BASE,
      message: '大肥鱼最可爱了，拜托嘛',
      pending: 'player_request',
      canPlayerUndo: true,
      chatHistory: history
    });
    checkChatShape(c);
    assert.equal(c.source, 'deepseek');
    assert.equal(c.decision, 'accept_player_undo');
    assert.equal(c.emotion, 'happy');
    assert.match(c.reply, /就依你/);

    c = await dialogue.chat({
      ...CHAT_BASE,
      message: '算了，不悔了',
      pending: 'player_request',
      canPlayerUndo: true,
      chatHistory: history
    });
    checkChatShape(c);
    assert.equal(c.source, 'deepseek');
    assert.equal(c.decision, 'decline_player_undo');
    assert.match(c.reply, /继续下/);

    c = await dialogue.chat({
      ...CHAT_BASE,
      message: '好呀，重下吧',
      pending: 'ai_request',
      canPlayerUndo: false,
      chatHistory: [{ role: 'ai', text: '刚才那手能重下吗？' }]
    });
    checkChatShape(c);
    assert.equal(c.source, 'deepseek');
    assert.equal(c.decision, 'accept_ai_undo');
    assert.match(c.reply, /重下/);

    c = await dialogue.chat({
      ...CHAT_BASE,
      message: '不行，自己救',
      pending: 'ai_request',
      canPlayerUndo: false,
      chatHistory: [{ role: 'ai', text: '刚才那手能重下吗？' }]
    });
    checkChatShape(c);
    assert.equal(c.source, 'deepseek');
    assert.equal(c.decision, 'decline_ai_undo');
    assert.equal(c.emotion, 'pout');

    // 5. 状态机校正：模型越权（canPlayerUndo=false 仍 accept）→ 改为 none + 本地解释
    t = now();
    c = await dialogue.chat({
      ...CHAT_BASE,
      message: '让我悔棋吧',
      pending: null,
      canPlayerUndo: false
    });
    checkChatShape(c);
    assert.equal(c.source, 'deepseek');
    assert.equal(c.decision, 'none', 'canPlayerUndo=false 时绝不能 accept_player_undo');
    assert.notEqual(c.reply, '好，悔吧。');
    assert.match(c.reply, /没得悔|悔不了|退不回去|没有可以撤回|结束/);
    assert.match(c.error, /状态机/);
    timings.chatCorrectionMs = msSince(t);
    console.log(`✔ chat 状态机校正（模型越权 accept → none，${timings.chatCorrectionMs} ms）`);

    // 6. 代码围栏 JSON 解析
    c = await dialogue.chat({ ...CHAT_BASE, message: '请包代码围栏' });
    checkChatShape(c);
    assert.equal(c.source, 'deepseek');
    assert.equal(c.reply, '嘿嘿，包在围栏里也看得见。');
    assert.equal(c.decision, 'none');

    // 7. 坏 JSON / 坏情绪 / HTTP 500 → 本地回退
    c = await dialogue.chat({ ...CHAT_BASE, message: '请返回坏格式' });
    checkChatShape(c);
    assert.equal(c.source, 'fallback');
    assert.match(c.error, /JSON|解析/);
    assert.equal(c.decision, 'none');
    assert.ok(c.reply.length > 0);

    c = await dialogue.chat({ ...CHAT_BASE, message: '返回坏情绪' });
    checkChatShape(c);
    assert.equal(c.source, 'fallback');
    assert.match(c.error, /不符合格式/);
    assert.ok(EMOTIONS.includes(c.emotion));

    t = now();
    c = await dialogue.chat({ ...CHAT_BASE, message: '请触发错误' });
    checkChatShape(c);
    assert.equal(c.source, 'fallback');
    assert.match(c.error, /HTTP 500/);
    assert.equal(c.decision, 'none');
    timings.chatHttpFallbackMs = msSince(t);
    console.log(`✔ chat HTTP 500 回退（${timings.chatHttpFallbackMs} ms，error=${c.error}）`);

    // 8. 无 Key：不发起任何 HTTP 请求，纯本地兜底（状态机仍可跑通）
    const beforeNoKey = stats.requests;
    const noKeyDir = path.join(tmpDir, 'nokey');
    const noKeyStore = new Store({ dir: noKeyDir, safeStorage: makeFakeSafeStorage() });
    // apiBase 指向 mock，但没有 key
    noKeyStore.saveSettings({ apiBase: baseUrl });
    const noKeyDialogue = new DialogueService({ store: noKeyStore });
    const nr = await noKeyDialogue.reaction({ ...REACTION_BASE, event: 'player_blunder', quality: 'blunder' });
    checkReactionShape(nr);
    assert.equal(nr.source, 'fallback');
    assert.match(nr.error, /未配置 DeepSeek API Key/);
    assert.equal(nr.emotion, 'smirk');
    const nc = await noKeyDialogue.chat({ ...CHAT_BASE, message: '好呀，重下吧', pending: 'ai_request' });
    checkChatShape(nc);
    assert.equal(nc.source, 'fallback');
    assert.equal(nc.decision, 'accept_ai_undo');
    assert.match(nc.error, /未配置 DeepSeek API Key/);
    const nc2 = await noKeyDialogue.chat({ ...CHAT_BASE, message: '大肥鱼，救救我，我想把刚才那步拿回来', pending: null, canPlayerUndo: true });
    checkChatShape(nc2);
    assert.equal(nc2.decision, 'hold_player_request');
    assert.equal(stats.requests, beforeNoKey, '无 Key 时不应向 HTTP 服务发请求');
    console.log('✔ 无 Key 本地兜底（不发起 HTTP 请求，协商状态机可用）');

    // 9. 汇总 & Key 安全
    assert.ok(stats.reaction >= 9, 'reaction 请求数不足：' + stats.reaction);
    assert.ok(stats.chat >= 10, 'chat 请求数不足：' + stats.chat);
    // requests = 正常 reaction + 全部 chat（含故意失败的 chat）+ 失败的 reaction + 围栏 reaction + listModels
    assert.equal(stats.requests, stats.reaction + stats.chat + stats.reactionErrors + 1 + stats.models);
    assertNoKey(JSON.stringify(stats), 'stats');

    timings.totalMs = msSince(totalStart);
    console.log('\n[deepseek-mock] PASS');
    console.log('[deepseek-mock] stats:', JSON.stringify(stats));
    console.log('[deepseek-mock] timings(ms):', JSON.stringify(timings));
  } finally {
    try {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    } catch {
      /* 忽略 */
    }
    await new Promise((resolve) => server.close(() => resolve()));
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* 忽略清理失败 */
    }
  }
}

main().catch((err) => {
  console.error('[deepseek-mock] FAIL:', err && err.stack ? err.stack : err);
  process.exitCode = 1;
});

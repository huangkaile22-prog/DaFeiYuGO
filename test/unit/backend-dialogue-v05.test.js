'use strict';

// v0.5：认输/数子申请与回应 4 个 reaction 事件（本地兜底、提示词、wantsUndo=false、措辞约束）。
const test = require('node:test');
const assert = require('node:assert/strict');
const { DialogueService, EMOTIONS } = require('../../src/main/dialogue.js');

const SECRET = 'sk-v05-dialogue-secret-888888';
const FORMS = ['q', 'mature'];
const DIFFS = ['relaxed', 'casual', 'friendly', 'serious', 'master'];
const EVENTS = ['ai_resign_request', 'ai_count_request', 'count_agree', 'count_refuse'];
const OLD_PLACE_RE = /海边|海景|海湾/;
const PRAISE_RE = /被夸|夸我|夸夸我|快夸我|先别夸|你夸/;
const SEMANTICS = {
  ai_resign_request: /认输|我输|算我输|认了/,
  ai_count_request: /数子|收官|结束/,
  count_agree: /数子|收官|同意|好|行|可以|听你的/,
  count_refuse: /继续|再下|再走|不同意|不能|太早|未明|还有|不急|等等|别急/
};

function makeStore(apiKey = '') {
  return {
    getApiKey() { return apiKey; },
    getSettings() {
      return {
        difficulty: 'relaxed', form: 'q', sound: true, boardSize: 9, playerColor: 'B',
        deepseekModel: 'deepseek-chat', apiBase: 'https://api.deepseek.com',
        hasApiKey: !!apiKey, apiKeyMasked: apiKey ? '••••' + apiKey.slice(-4) : ''
      };
    }
  };
}

function makeFallback() {
  return new DialogueService({
    store: makeStore(''),
    clientFactory: () => { throw new Error('无 Key 时不应创建客户端'); }
  });
}

function makeFake(handler) {
  const calls = { count: 0, last: null };
  const svc = new DialogueService({
    store: makeStore(SECRET),
    clientFactory: async () => ({
      chatJSON: async (params) => {
        calls.count++;
        calls.last = params;
        return handler(params);
      }
    })
  });
  return { svc, calls };
}

const BASE = {
  form: 'q', difficulty: 'relaxed', boardSize: 9, moveNumber: 20,
  playerColor: 'B', aiColor: 'W', allowUndoRequest: false, undoRequestsLeft: 2,
  lastMoves: ['黑 D4', '白 F5'], recentLines: []
};

test('v0.5：4 个新事件本地兜底合法、符合语义、Q/成熟×5 档难度各至少 3 条且不重复，wantsUndo 恒 false', async () => {
  const svc = makeFallback();
  for (const event of EVENTS) {
    for (const form of FORMS) {
      for (const difficulty of DIFFS) {
        const seen = new Set();
        for (let i = 0; i < 12; i++) {
          const res = await svc.reaction({
            ...BASE,
            event, form, difficulty,
            moveNumber: 10 + i,
            allowUndoRequest: true,
            undoRequestsLeft: 2,
            recentLines: []
          });
          assert.equal(res.ok, true);
          assert.equal(res.source, 'fallback');
          assert.ok(EMOTIONS.includes(res.emotion), `非法情绪：${res.emotion}`);
          assert.equal(typeof res.line, 'string');
          const len = Array.from(res.line).length;
          assert.ok(len >= 1 && len <= 60, `line 长度应 1–60：${len} ${res.line}`);
          assert.equal(res.wantsUndo, false, `${event} 的 wantsUndo 必须为 false：${res.line}`);
          assert.match(res.line, SEMANTICS[event], `${event} 语义不符：${res.line}`);
          assert.doesNotMatch(res.line, PRAISE_RE, `${event} 不应索要夸奖/觉得被夸：${res.line}`);
          assert.doesNotMatch(res.line, OLD_PLACE_RE, `${event} 不应出现旧场景词：${res.line}`);
          assert.doesNotMatch(res.line, /你(?:刚才|刚刚|之前)说/);
          assert.doesNotMatch(res.line, /你打算下(?:哪里|哪儿)/);
          seen.add(res.line);
        }
        assert.ok(
          seen.size >= 3,
          `${event}/${form}/${difficulty} 应至少有 3 条不同本地台词，实际 ${seen.size} 条`
        );
      }
    }
  }
});

test('v0.5：4 个新事件提示词含事件说明/禁悔棋/不索夸且无旧场景词；模型 wantsUndo=true 被强制为 false', async () => {
  for (const event of EVENTS) {
    for (const form of FORMS) {
      const { svc, calls } = makeFake(async () => ({
        emotion: 'thinking', line: '嗯，我听着呢。', wantsUndo: true
      }));
      const res = await svc.reaction({
        ...BASE,
        event, form,
        allowUndoRequest: true,
        undoRequestsLeft: 2,
        recentLines: ['我上次说过的话']
      });
      assert.equal(res.ok, true);
      assert.equal(res.source, 'deepseek');
      assert.equal(res.wantsUndo, false, `${event}/${form} 即使模型返回 true 也必须为 false`);
      assert.equal(res.line, '嗯，我听着呢。');
      const { system, user } = calls.last;
      assert.match(system, new RegExp('event=' + event));
      assert.match(system, /wantsUndo 必须为 false/);
      assert.match(system, /不要索要夸奖|不要每句都索要夸奖/);
      assert.match(user, /【本次事件】/);
      assert.match(user, /event=/);
      assert.match(user, /【是否允许大肥鱼请求悔棋】否（当前事件不可请求）/);
      assert.doesNotMatch(system, OLD_PLACE_RE);
      assert.doesNotMatch(user, OLD_PLACE_RE);
      // 提示词仍有全局事实边界与最近台词只作防重复说明
      assert.match(system, /不要凭空声称玩家夸过你/);
      assert.match(system, /recentLines.*只用来避免重复/s);
    }
  }

  // 用户提示词包含各事件的明确中文说明
  const labelCases = [
    ['ai_resign_request', '大肥鱼明显劣势，向玩家申请认输'],
    ['ai_count_request', '大肥鱼明显优势或局势已定，向玩家申请数子收官'],
    ['count_agree', '玩家申请数子，大肥鱼同意'],
    ['count_refuse', '玩家申请数子，大肥鱼认为形势未明，暂不同意并请继续下']
  ];
  for (const [event, label] of labelCases) {
    const { svc, calls } = makeFake(async () => ({
      emotion: 'thinking', line: '嗯，我知道了。', wantsUndo: false
    }));
    await svc.reaction({ ...BASE, event });
    assert.ok(calls.last.user.includes(label), `${event} 缺少事件说明：${label}`);
    assert.ok(calls.last.user.includes('event=' + event));
  }
});

test('v0.5：沿用不编造玩家夸奖/不索夸约束，新事件模型幻觉台词回退本地兜底', async () => {
  for (const badLine of ['这盘我赢定啦，快夸我！', '你刚才夸我下得好，我可记着呢。', '这手被你夸得我都不好意思了。']) {
    for (const event of EVENTS) {
      const { svc } = makeFake(async () => ({
        emotion: 'happy', line: badLine, wantsUndo: false
      }));
      const res = await svc.reaction({ ...BASE, event });
      assert.equal(res.source, 'fallback', `${event} 不应采用幻觉台词：${badLine}`);
      assert.match(res.error, /凭空|索要夸奖/);
      assert.doesNotMatch(res.line, PRAISE_RE);
      assert.doesNotMatch(res.line, OLD_PLACE_RE);
      assert.equal(res.wantsUndo, false);
    }
  }
});

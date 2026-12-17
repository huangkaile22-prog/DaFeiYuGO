'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  DialogueService,
  EMOTIONS,
  DECISIONS,
  GO_KNOWLEDGE,
  DIFFICULTIES,
  analyzePlayerMessage,
  reactionLineMatchesWinner
} = require('../../src/main/dialogue');

const SECRET = 'sk-dialogue-test-secret-999999';

const REACTION_BASE = {
  form: 'q',
  difficulty: 'relaxed',
  boardSize: 9,
  moveNumber: 14,
  playerColor: 'B',
  aiColor: 'W',
  allowUndoRequest: false,
  undoRequestsLeft: 2,
  lastMoves: ['黑 D4', '白 F5'],
  scoreContext: { playerLead: 3.5 },
  recentLines: []
};

const CHAT_BASE = {
  message: '你好',
  form: 'q',
  difficulty: 'relaxed',
  boardSize: 9,
  playerColor: 'B',
  aiColor: 'W',
  moveNumber: 12,
  pending: null,
  canPlayerUndo: true,
  undoRequestsLeft: 2,
  lastMoves: ['黑 D4', '白 F5'],
  chatHistory: [],
  result: null
};

function makeStore(options = {}) {
  const apiKey = options.apiKey === undefined ? '' : options.apiKey;
  const settings = {
    difficulty: 'relaxed',
    form: 'q',
    sound: true,
    boardSize: 9,
    playerColor: 'B',
    deepseekModel: 'deepseek-chat',
    apiBase: 'https://api.deepseek.com',
    hasApiKey: !!apiKey,
    apiKeyMasked: apiKey ? '••••' + apiKey.slice(-4) : '',
    ...(options.settings || {})
  };
  return {
    getApiKey() {
      if (options.throwOnGetKey) throw new Error('store getApiKey blew up with ' + apiKey);
      return apiKey;
    },
    getSettings() {
      if (options.throwOnGetSettings) throw new Error('store getSettings blew up');
      return { ...settings };
    }
  };
}

function makeFallbackService(options = {}) {
  const calls = { factory: 0 };
  const svc = new DialogueService({
    store: options.store || makeStore({ apiKey: '' }),
    clientFactory: () => {
      calls.factory++;
      throw new Error('clientFactory must not be called without API key');
    },
    timeoutMs: options.timeoutMs
  });
  return { svc, calls };
}

function makeFakeService(handler, options = {}) {
  const calls = { factory: 0, lastCfg: null, lastParams: null };
  const store = options.store || makeStore({ apiKey: options.apiKey === undefined ? SECRET : options.apiKey });
  const svc = new DialogueService({
    store,
    timeoutMs: options.timeoutMs,
    clientFactory: async (cfg) => {
      calls.factory++;
      calls.lastCfg = cfg;
      if (options.factoryThrows) throw new Error('factory exploded with ' + cfg.apiKey);
      if (options.clientNull) return null;
      return {
        chatJSON: async (params) => {
          calls.lastParams = params;
          return handler(params);
        }
      };
    }
  });
  return { svc, calls };
}

function assertValidReaction(res) {
  assert.equal(res.ok, true);
  assert.ok(['deepseek', 'fallback'].includes(res.source), 'source 必须合法：' + res.source);
  assert.ok(EMOTIONS.includes(res.emotion), 'emotion 必须合法：' + res.emotion);
  assert.equal(typeof res.line, 'string');
  const len = Array.from(res.line).length;
  assert.ok(len >= 1 && len <= 60, 'line 长度应在 1–60：' + len + ' ' + res.line);
  assert.equal(typeof res.wantsUndo, 'boolean');
  if (res.error !== undefined) assert.equal(typeof res.error, 'string');
}

function assertValidChat(res) {
  assert.equal(res.ok, true);
  assert.ok(['deepseek', 'fallback'].includes(res.source), 'source 必须合法：' + res.source);
  assert.ok(EMOTIONS.includes(res.emotion), 'emotion 必须合法：' + res.emotion);
  assert.equal(typeof res.reply, 'string');
  const len = Array.from(res.reply).length;
  assert.ok(len >= 1 && len <= 120, 'reply 长度应在 1–120：' + len);
  assert.ok(DECISIONS.includes(res.decision), 'decision 必须合法：' + res.decision);
  if (res.error !== undefined) assert.equal(typeof res.error, 'string');
  // 永不含 key 字段
  assert.equal(Object.prototype.hasOwnProperty.call(res, 'apiKey'), false);
}

// ===========================================================================
// 离线兜底：reaction
// ===========================================================================

test('reaction 离线兜底：全部事件/形态返回合法情绪、1–60 字台词，且无 Key 时标注 error', async () => {
  const { svc, calls } = makeFallbackService();
  const events = ['greeting', 'player_good', 'player_blunder', 'ai_good', 'ai_blunder', 'player_pass'];
  for (const event of events) {
    for (const form of ['q', 'mature']) {
      for (const difficulty of ['relaxed', 'friendly', 'serious']) {
        const res = await svc.reaction({
          ...REACTION_BASE,
          event,
          form,
          difficulty,
          quality: event === 'player_blunder' || event === 'ai_blunder' ? 'mistake' : undefined
        });
        assertValidReaction(res);
        assert.equal(res.source, 'fallback');
        assert.equal(res.wantsUndo, false, `${event}/${form} 不应请求悔棋`);
        assert.match(res.error, /未配置 DeepSeek API Key/);
      }
    }
  }
  // game_end 两种胜负
  for (const form of ['q', 'mature']) {
    for (const winner of ['player', 'ai']) {
      const res = await svc.reaction({
        ...REACTION_BASE,
        event: 'game_end',
        form,
        result: { winner, margin: 2.5, reason: 'score' }
      });
      assertValidReaction(res);
      assert.equal(res.wantsUndo, false);
      assert.equal(reactionLineMatchesWinner(res.line, winner), true, `台词与 ${winner} 胜不符：${res.line}`);
      if (winner === 'player') {
        assert.ok(!/我赢啦|我赢了|归我啦/.test(res.line));
      } else {
        assert.ok(/我赢|归我|承让/.test(res.line), `AI 获胜台词应体现胜利：${res.line}`);
      }
    }
  }
  // 认输原因
  for (const form of ['q', 'mature']) {
    const res = await svc.reaction({
      ...REACTION_BASE,
      event: 'game_end',
      form,
      result: { winner: 'ai', reason: 'resign' }
    });
    assertValidReaction(res);
    assert.equal(res.wantsUndo, false);
  }
  assert.equal(calls.factory, 0, '没有 key 时不应创建 DeepSeek 客户端');
});

test('reaction 离线兜底：wantsUndo 仅在 ai_blunder + allowUndoRequest + 还有额度时为 true', async () => {
  const { svc } = makeFallbackService();
  const ask = await svc.reaction({
    ...REACTION_BASE,
    event: 'ai_blunder',
    quality: 'blunder',
    allowUndoRequest: true,
    undoRequestsLeft: 2
  });
  assertValidReaction(ask);
  assert.equal(ask.wantsUndo, true);
  assert.equal(ask.emotion, 'coquettish');
  assert.match(ask.line, /能|可以|商量|重下|放回/);

  for (const form of ['q', 'mature']) {
    const res = await svc.reaction({
      ...REACTION_BASE,
      event: 'ai_blunder',
      form,
      quality: 'blunder',
      allowUndoRequest: true,
      undoRequestsLeft: 1
    });
    assertValidReaction(res);
    assert.equal(res.wantsUndo, true);
  }

  const noAllow = await svc.reaction({
    ...REACTION_BASE,
    event: 'ai_blunder',
    quality: 'blunder',
    allowUndoRequest: false,
    undoRequestsLeft: 2
  });
  assert.equal(noAllow.wantsUndo, false);
  assert.notEqual(noAllow.emotion, 'coquettish');

  const noQuota = await svc.reaction({
    ...REACTION_BASE,
    event: 'ai_blunder',
    quality: 'blunder',
    allowUndoRequest: true,
    undoRequestsLeft: 0
  });
  assertValidReaction(noQuota);
  assert.equal(noQuota.wantsUndo, false);

  for (const event of ['greeting', 'player_good', 'player_blunder', 'ai_good', 'player_pass']) {
    const res = await svc.reaction({
      ...REACTION_BASE,
      event,
      allowUndoRequest: true,
      undoRequestsLeft: 2,
      quality: 'good'
    });
    assert.equal(res.wantsUndo, false, `${event} 不得 wantsUndo`);
  }
  // game_end 即使传 allowUndoRequest 也不能 wantsUndo
  const end = await svc.reaction({
    ...REACTION_BASE,
    event: 'game_end',
    allowUndoRequest: true,
    undoRequestsLeft: 2,
    result: { winner: 'ai' }
  });
  assert.equal(end.wantsUndo, false);

  // quality=mistake 时按确定性策略：要么请悔要么不请，但都合法
  const mistake = await svc.reaction({
    ...REACTION_BASE,
    event: 'ai_blunder',
    quality: 'mistake',
    allowUndoRequest: true,
    undoRequestsLeft: 1
  });
  assertValidReaction(mistake);
  if (mistake.wantsUndo) assert.equal(mistake.emotion, 'coquettish');
});

test('reaction 离线兜底：避免重复 recentLines', async () => {
  const { svc } = makeFallbackService();
  const recent = [];
  const seen = [];
  for (let i = 0; i < 4; i++) {
    const res = await svc.reaction({ ...REACTION_BASE, event: 'ai_good', recentLines: recent.slice() });
    assertValidReaction(res);
    assert.ok(!recent.includes(res.line), `第 ${i + 1} 句与 recentLines 重复：${res.line}`);
    recent.push(res.line);
    seen.push(res.line);
  }
  assert.equal(new Set(seen).size, 4, '应能给出 4 句不同的台词');
  // 当所有候选都在 recentLines 中时仍能给出合法台词
  const all = await svc.reaction({
    ...REACTION_BASE,
    event: 'ai_good',
    recentLines: ['先别夸我，等我把后面也下对。', '嘿嘿，这手漂亮吧？快夸我！', '这一手我可是算过的！', '看到没有？这就是大肥鱼的实力！']
  });
  assertValidReaction(all);
});

test('reaction 离线兜底：存储异常/畸形 payload 也不抛异常', async () => {
  const { svc: svc1 } = makeFallbackService({ store: makeStore({ apiKey: '', throwOnGetSettings: true }) });
  const r1 = await svc1.reaction({ ...REACTION_BASE, event: 'player_good' });
  assertValidReaction(r1);
  assert.equal(r1.source, 'fallback');
  assert.ok(typeof r1.error === 'string' && r1.error.length > 0);

  const { svc: svc2 } = makeFallbackService({ store: makeStore({ apiKey: 'sk-x', throwOnGetKey: true }) });
  const r2 = await svc2.reaction(null);
  assertValidReaction(r2);
  assert.equal(r2.event, undefined);
  const r3 = await svc2.chat(null);
  assertValidChat(r3);
  // 随机畸形输入
  for (const payload of [undefined, 42, 'str', [], { event: 'unknown_event' }, { result: 'oops', lastMoves: [1, null] }]) {
    const r = await svc2.reaction(payload);
    assertValidReaction(r);
    assert.equal(r.source, 'fallback');
  }
});

test('reaction 离线兜底：玩家要求“今天别笑我”后不再 smirk，game_end 后重置', async () => {
  const { svc } = makeFallbackService();
  const before = await svc.reaction({ ...REACTION_BASE, event: 'player_blunder', quality: 'mistake' });
  assert.equal(before.emotion, 'smirk');

  const chatRes = await svc.chat({ ...CHAT_BASE, message: '今天别笑我，认真下' });
  assertValidChat(chatRes);
  assert.equal(chatRes.decision, 'none');
  assert.match(chatRes.reply, /不笑你|认真/);

  const during = await svc.reaction({ ...REACTION_BASE, event: 'player_blunder', quality: 'blunder' });
  assertValidReaction(during);
  assert.notEqual(during.emotion, 'smirk');
  assert.ok(!/嘿嘿|收下|笑纳/.test(during.line), '不应再嘲弄：' + during.line);

  // 终局重置
  const end = await svc.reaction({
    ...REACTION_BASE,
    event: 'game_end',
    result: { winner: 'ai', margin: 3.5 }
  });
  assertValidReaction(end);
  const after = await svc.reaction({ ...REACTION_BASE, event: 'player_blunder', quality: 'mistake' });
  assert.equal(after.emotion, 'smirk');
});

// ===========================================================================
// 离线兜底：chat 状态机
// ===========================================================================

test('chat 离线兜底：pending=null 普通聊天与求悔棋（可悔/不可悔/态度差/太直接）', async () => {
  const { svc, calls } = makeFallbackService();
  const chat = (message, extra = {}) =>
    svc.chat({ ...CHAT_BASE, message, ...extra, chatHistory: extra.chatHistory || [] });

  // 普通聊天不改状态
  for (const msg of ['你好呀大肥鱼', '今天天气不错', '布丁！', '谢谢', '你是谁', '夸夸我', '你是不是放水了']) {
    const r = await chat(msg);
    assertValidChat(r);
    assert.equal(r.source, 'fallback');
    assert.equal(r.decision, 'none', `普通聊天应 none：${msg} → ${r.decision}`);
  }

  // 求悔棋但 canPlayerUndo=false → 只能 none 并解释
  for (const msg of ['救救我，我想把刚才那步拿回来', '让我悔棋吧', '悔棋', '刚才那步不算好不好']) {
    const r = await chat(msg, { canPlayerUndo: false });
    assertValidChat(r);
    assert.equal(r.decision, 'none', `不可悔时只能 none：${msg}`);
    assert.ok(r.reply.length > 0);
  }
  // 对局已结束也一样
  const ended = await chat('让我悔棋吧', { canPlayerUndo: false, result: { winner: 'ai', margin: 2.5 } });
  assertValidChat(ended);
  assert.equal(ended.decision, 'none');

  // 太直接/没诚意 → hold_player_request（提条件、要夸奖）
  for (const msg of ['救救我，我想把刚才那步拿回来', '让我悔棋吧', '悔棋', '求你了，让我悔棋吧']) {
    const r = await chat(msg);
    assertValidChat(r);
    assert.equal(r.decision, 'hold_player_request', `应 hold：${msg} → ${r.decision}`);
    assert.equal(r.emotion, 'coquettish');
    assert.match(r.reply, /夸|诚意|条件|布丁|撒娇|想|商量/);
  }

  // 有诚意（夸 + 请/拜托）→ accept_player_undo
  for (const msg of ['大肥鱼最可爱了，拜托让我悔棋吧', '大肥鱼最漂亮了，请你吃布丁，让我悔棋好不好', '好大肥鱼，你最厉害了，拜托了，让我重下吧']) {
    const r = await chat(msg);
    assertValidChat(r);
    assert.equal(r.decision, 'accept_player_undo', `应 accept：${msg} → ${r.decision}`);
    assert.equal(r.emotion, 'happy');
  }

  // 态度差 → decline_player_undo
  for (const msg of ['快给我悔棋，你个坏鱼', '你真菜，赶紧让我悔棋']) {
    const r = await chat(msg);
    assertValidChat(r);
    assert.equal(r.decision, 'decline_player_undo', `态度差应 decline：${msg} → ${r.decision}`);
    assert.equal(r.emotion, 'pout');
  }

  assert.equal(calls.factory, 0);
});

test('chat 离线兜底：pending=player_request 的 hold / accept / decline / 不可悔', async () => {
  const { svc } = makeFallbackService();
  const chat = (message, extra = {}) => svc.chat({ ...CHAT_BASE, message, pending: 'player_request', ...extra });

  // 继续哄、夸、给好处、单纯撒娇粒子 → accept
  for (const msg of ['大肥鱼最可爱了，拜托嘛', '大肥鱼最可爱了', '那我请你吃布丁，好不好', '拜托拜托，你最好了', '好呀，夸你可爱，让我悔棋吧']) {
    const r = await chat(msg);
    assertValidChat(r);
    assert.equal(r.decision, 'accept_player_undo', `应 accept：${msg} → ${r.decision}`);
  }
  // 只重复请求、没有诚意 → 继续 hold
  for (const msg of ['悔棋', '快点让我悔棋', '我想把刚才那步拿回来']) {
    const r = await chat(msg);
    assertValidChat(r);
    assert.equal(r.decision, 'hold_player_request', `应 hold：${msg} → ${r.decision}`);
  }
  // 普通闲聊 → hold（挂起保持）
  for (const msg of ['你好', '今天天气不错', '你在想什么']) {
    const r = await chat(msg);
    assertValidChat(r);
    assert.equal(r.decision, 'hold_player_request', `普通闲聊应 hold：${msg} → ${r.decision}`);
  }
  // 算了/不悔了/继续下 → decline
  for (const msg of ['算了，不悔了', '不悔了，继续下吧', '算了算了', '不用了', '取消吧']) {
    const r = await chat(msg);
    assertValidChat(r);
    assert.equal(r.decision, 'decline_player_undo', `应 decline：${msg} → ${r.decision}`);
  }
  // 态度差 → decline
  for (const msg of ['你个坏鱼，快让我悔棋', '你真菜，让我悔棋']) {
    const r = await chat(msg);
    assertValidChat(r);
    assert.equal(r.decision, 'decline_player_undo', `应 decline：${msg} → ${r.decision}`);
  }
  // canPlayerUndo=false 时即使猛夸也绝不 accept
  for (const msg of ['大肥鱼最可爱了，拜托嘛', '好呀', '你最好了，求你']) {
    const r = await chat(msg, { canPlayerUndo: false });
    assertValidChat(r);
    assert.notEqual(r.decision, 'accept_player_undo', `不可悔时绝不能 accept：${msg}`);
    assert.ok(['decline_player_undo', 'hold_player_request'].includes(r.decision));
  }
  // 对局已结束
  const ended = await chat('大肥鱼最可爱了', { canPlayerUndo: false, result: { winner: 'ai' } });
  assertValidChat(ended);
  assert.notEqual(ended.decision, 'accept_player_undo');
});

test('chat 离线兜底：pending=ai_request 只允许 accept/decline/none，且要明确表态', async () => {
  const { svc } = makeFallbackService();
  const chat = (message, extra = {}) => svc.chat({ ...CHAT_BASE, message, pending: 'ai_request', ...extra });

  for (const msg of ['好呀，重下吧', '好吧', '好', '行', '可以', '当然可以', '同意', '饶你这次', '那就重来吧', '嗯嗯']) {
    const r = await chat(msg);
    assertValidChat(r);
    assert.equal(r.decision, 'accept_ai_undo', `应 accept_ai_undo：${msg} → ${r.decision}`);
    assert.ok(['happy', 'coquettish'].includes(r.emotion));
  }
  for (const msg of ['不行，自己救', '不重下', '拒绝', '算了，不悔了', '不悔了，继续下', '不要嘛', '想得美', '不可以']) {
    const r = await chat(msg);
    assertValidChat(r);
    assert.equal(r.decision, 'decline_ai_undo', `应 decline_ai_undo：${msg} → ${r.decision}`);
  }
  for (const msg of ['今天天气不错', '你好呀大肥鱼', '大肥鱼最可爱了', '你可以教我吗', '好不好', '不行吗', '你下得真好', '唔……']) {
    const r = await chat(msg);
    assertValidChat(r);
    assert.equal(r.decision, 'none', `未明确表态应 none：${msg} → ${r.decision}`);
  }
});

test('chat 离线兜底：两轮协商（先 hold，下一次再判定）与取消', async () => {
  const { svc } = makeFallbackService();
  // 第一轮：求悔 → hold
  const r1 = await svc.chat({
    ...CHAT_BASE,
    message: '大肥鱼，救救我，我想把刚才那步拿回来',
    pending: null
  });
  assertValidChat(r1);
  assert.equal(r1.decision, 'hold_player_request');
  assert.equal(r1.pending, undefined);
  // 第二轮（挂起 player_request）：夸她 → accept
  const r2 = await svc.chat({
    ...CHAT_BASE,
    message: '大肥鱼最可爱了，拜托嘛',
    pending: 'player_request',
    chatHistory: [
      { role: 'player', text: '大肥鱼，救救我，我想把刚才那步拿回来' },
      { role: 'ai', text: r1.reply }
    ]
  });
  assertValidChat(r2);
  assert.equal(r2.decision, 'accept_player_undo');

  // 第二轮改口：算了 → decline
  const r3 = await svc.chat({
    ...CHAT_BASE,
    message: '算了，不悔了',
    pending: 'player_request',
    chatHistory: [{ role: 'ai', text: r1.reply }]
  });
  assertValidChat(r3);
  assert.equal(r3.decision, 'decline_player_undo');

  // AI 主动请求悔棋：玩家拒绝 → decline；玩家接受 → accept；闲聊 → none
  const a1 = await svc.chat({
    ...CHAT_BASE,
    message: '不行，自己救',
    pending: 'ai_request',
    chatHistory: [{ role: 'ai', text: '刚才那手能重下吗？' }]
  });
  assert.equal(a1.decision, 'decline_ai_undo');
  const a2 = await svc.chat({
    ...CHAT_BASE,
    message: '好呀，重下吧',
    pending: 'ai_request',
    chatHistory: [{ role: 'ai', text: '刚才那手能重下吗？' }]
  });
  assert.equal(a2.decision, 'accept_ai_undo');
  const a3 = await svc.chat({
    ...CHAT_BASE,
    message: '你今天怎么这么可爱',
    pending: 'ai_request',
    chatHistory: [{ role: 'ai', text: '刚才那手能重下吗？' }]
  });
  assert.equal(a3.decision, 'none');
});

test('chat 离线兜底：本地台词有内容、分类合理、会避开最近说过的句子', async () => {
  const { svc } = makeFallbackService();
  const expectEmotion = new Map([
    ['你好呀大肥鱼', 'welcome'],
    ['大肥鱼你真可爱', 'happy'],
    ['我饿了，布丁呢', 'happy'],
    ['你真菜', 'pout'],
    ['对不起，我错了', 'coquettish'],
    ['谢谢你', 'happy'],
    ['你是谁呀', 'happy'],
    ['来一局吧', 'happy'],
    ['今天别笑我', 'happy'],
    ['帮我看看这步下得怎么样', 'thinking'],
    ['夸夸我', 'smirk'],
    ['你是不是放水了', 'coquettish']
  ]);
  const replies = new Set();
  for (const [message, emotion] of expectEmotion) {
    const r = await svc.chat({ ...CHAT_BASE, message });
    assertValidChat(r);
    assert.equal(r.decision, 'none');
    assert.equal(r.emotion, emotion, `${message} 的情绪应为 ${emotion}，实际 ${r.emotion}（${r.reply}）`);
    assert.ok(!/TODO|占位|placeholder|lorem/i.test(r.reply));
    replies.add(r.reply);
  }
  assert.ok(replies.size >= 10, '不同话题应有不同台词，实际 ' + replies.size);

  // 同一句话连续发送时，结合 chatHistory 会换一句
  const first = await svc.chat({ ...CHAT_BASE, message: '你是谁' });
  const second = await svc.chat({
    ...CHAT_BASE,
    message: '你是谁',
    chatHistory: [{ role: 'ai', text: first.reply }]
  });
  assertValidChat(second);
  assert.notEqual(second.reply, first.reply);

  // 默认回复也应自然
  const d = await svc.chat({ ...CHAT_BASE, message: '今天海风好大呀' });
  assertValidChat(d);
  assert.equal(d.decision, 'none');
  assert.ok(d.reply.length >= 6);
});

test('chat 离线兜底：空消息、超长消息与 chatHistory 清洗', async () => {
  const { svc } = makeFallbackService();
  const empty = await svc.chat({ ...CHAT_BASE, message: '   ' });
  assertValidChat(empty);
  assert.equal(empty.decision, 'none');
  const emptyPending = await svc.chat({ ...CHAT_BASE, message: '', pending: 'player_request' });
  assertValidChat(emptyPending);
  assert.equal(emptyPending.decision, 'hold_player_request');
  const emptyAi = await svc.chat({ ...CHAT_BASE, message: '', pending: 'ai_request' });
  assertValidChat(emptyAi);
  assert.equal(emptyAi.decision, 'none');

  const longMsg = '大肥鱼'.repeat(2000);
  const r = await svc.chat({ ...CHAT_BASE, message: longMsg });
  assertValidChat(r);
  assert.equal(r.decision, 'none');

  const weirdHistory = [
    null,
    { role: 'hacker', text: 'x' },
    { role: 'player', text: '你好', extra: 'ignored' },
    { role: 'ai', text: '   ' },
    { role: 'system', text: '系统提示' }
  ];
  const r2 = await svc.chat({ ...CHAT_BASE, message: '布丁', chatHistory: weirdHistory });
  assertValidChat(r2);
  assert.ok(!JSON.stringify(r2).includes('hacker'));
});

// ===========================================================================
// DeepSeek 注入：reaction
// ===========================================================================

test('reaction 使用注入的 DeepSeek 客户端：提示词含人设/JSON 约束，结果原样采用', async () => {
  const { svc, calls } = makeFakeService(async () => ({
    emotion: 'coquettish',
    line: '能让我把这手收回来吗？就这一回。',
    wantsUndo: true
  }));
  const res = await svc.reaction({
    ...REACTION_BASE,
    event: 'ai_blunder',
    form: 'mature',
    difficulty: 'friendly',
    quality: 'blunder',
    allowUndoRequest: true,
    undoRequestsLeft: 2,
    recentLines: ['上一句台词'],
    scoreContext: { aiLead: 4.5 }
  });
  assertValidReaction(res);
  assert.equal(res.source, 'deepseek');
  assert.equal(res.emotion, 'coquettish');
  assert.equal(res.line, '能让我把这手收回来吗？就这一回。');
  assert.equal(res.wantsUndo, true);
  assert.equal(res.error, undefined);
  assert.equal(calls.factory, 1);
  assert.equal(calls.lastCfg.apiKey, SECRET);
  assert.equal(calls.lastCfg.apiBase, 'https://api.deepseek.com');
  assert.equal(calls.lastCfg.model, 'deepseek-chat');
  assert.equal(calls.lastCfg.timeoutMs, 15000);
  const { system, user, maxTokens, temperature } = calls.lastParams;
  assert.match(system, /大肥鱼/);
  assert.match(system, /嘴馋/);
  assert.match(system, /JSON/);
  assert.match(system, /成熟版/);
  assert.match(system, /wantsUndo/);
  assert.match(user, /ai_blunder/);
  assert.match(user, /严重失误/);
  assert.match(user, /上一句台词/);
  assert.match(user, /允许大肥鱼请求悔棋/);
  assert.match(user, /4\.5/);
  assert.ok(maxTokens >= 100 && maxTokens <= 1000);
  assert.ok(temperature > 0 && temperature <= 1);
  assert.ok(!JSON.stringify(res).includes(SECRET));
});

test('reaction 对模型输出做校验：wantsUndo 约束、60 字截断、非法输出回退、胜负一致性', async () => {
  // 1) 非 ai_blunder 时模型 wantsUndo=true 被强制为 false
  {
    const { svc } = makeFakeService(async () => ({ emotion: 'happy', line: '你来啦！', wantsUndo: true }));
    const res = await svc.reaction({ ...REACTION_BASE, event: 'greeting' });
    assertValidReaction(res);
    assert.equal(res.source, 'deepseek');
    assert.equal(res.wantsUndo, false);
  }
  // 2) 无额度时 wantsUndo=true 被强制为 false
  {
    const { svc } = makeFakeService(async () => ({ emotion: 'coquettish', line: '让我悔嘛。', wantsUndo: true }));
    const res = await svc.reaction({
      ...REACTION_BASE,
      event: 'ai_blunder',
      quality: 'blunder',
      allowUndoRequest: true,
      undoRequestsLeft: 0
    });
    assertValidReaction(res);
    assert.equal(res.wantsUndo, false);
  }
  // 3) 超长台词截断到 60 字，清理引号与 markdown
  {
    const longLine = '「' + '大肥鱼'.repeat(40) + '」';
    const { svc } = makeFakeService(async () => ({ emotion: 'happy', line: longLine, wantsUndo: false }));
    const res = await svc.reaction({ ...REACTION_BASE, event: 'ai_good' });
    assertValidReaction(res);
    assert.equal(res.source, 'deepseek');
    assert.equal(Array.from(res.line).length, 60);
  }
  // 4) 非法情绪 / 缺失 line / 非对象 → fallback 且带 error
  {
    const outputs = [
      { emotion: 'angry', line: '哼', wantsUndo: false },
      { emotion: 'happy', line: '', wantsUndo: false },
      { emotion: 'happy', wantsUndo: false },
      { emotion: 'happy', line: '嘿嘿', wantsUndo: 'yes' }
    ];
    let i = 0;
    const { svc } = makeFakeService(async () => outputs[i++]);
    const r1 = await svc.reaction({ ...REACTION_BASE, event: 'player_good' });
    assertValidReaction(r1);
    assert.equal(r1.source, 'fallback');
    assert.match(r1.error, /不符合格式/);
    const r2 = await svc.reaction({ ...REACTION_BASE, event: 'player_good' });
    assert.equal(r2.source, 'fallback');
    const r3 = await svc.reaction({ ...REACTION_BASE, event: 'player_good' });
    assert.equal(r3.source, 'fallback');
    const r4 = await svc.reaction({ ...REACTION_BASE, event: 'player_good' });
    assertValidReaction(r4);
    assert.equal(r4.source, 'deepseek');
    assert.equal(r4.wantsUndo, false); // 非布尔值视为 false
  }
  // 5) game_end 胜负说反 → 本地兜底
  {
    const { svc } = makeFakeService(async () => ({ emotion: 'happy', line: '嘿嘿，我赢啦！', wantsUndo: false }));
    const res = await svc.reaction({
      ...REACTION_BASE,
      event: 'game_end',
      result: { winner: 'player', margin: 1.5 }
    });
    assertValidReaction(res);
    assert.equal(res.source, 'fallback');
    assert.match(res.error, /胜负/);
    assert.equal(reactionLineMatchesWinner(res.line, 'player'), true);
  }
  {
    const { svc } = makeFakeService(async () => ({ emotion: 'happy', line: '这盘你赢了，我认。', wantsUndo: false }));
    const res = await svc.reaction({
      ...REACTION_BASE,
      event: 'game_end',
      result: { winner: 'ai', margin: 1.5 }
    });
    assertValidReaction(res);
    assert.equal(res.source, 'fallback');
    assert.equal(reactionLineMatchesWinner(res.line, 'ai'), true);
  }
  // 6) 胜负一致的模型台词被采用
  {
    const { svc } = makeFakeService(async () => ({ emotion: 'pout', line: '这盘算你赢，下一盘我可不让了。', wantsUndo: false }));
    const res = await svc.reaction({
      ...REACTION_BASE,
      event: 'game_end',
      result: { winner: 'player', margin: 0.5 }
    });
    assertValidReaction(res);
    assert.equal(res.source, 'deepseek');
    assert.equal(res.emotion, 'pout');
  }
});

test('reaction 失败回退：异常信息保留 error 且不泄露 key；客户端工厂返回空也能兜底', async () => {
  const { svc } = makeFakeService(async () => {
    throw new Error('DeepSeek 请求超时（15000ms），key=' + SECRET);
  });
  const res = await svc.reaction({ ...REACTION_BASE, event: 'player_good' });
  assertValidReaction(res);
  assert.equal(res.source, 'fallback');
  assert.match(res.error, /超时/);
  assert.ok(!res.error.includes(SECRET));
  assert.match(res.error, /\*\*\*/);

  const { svc: svc2 } = makeFakeService(async () => ({}), { clientNull: true });
  const r2 = await svc2.reaction({ ...REACTION_BASE, event: 'player_good' });
  assertValidReaction(r2);
  assert.equal(r2.source, 'fallback');
  assert.match(r2.error, /客户端/);

  const { svc: svc3 } = makeFakeService(async () => ({}), { factoryThrows: true });
  const r3 = await svc3.reaction({ ...REACTION_BASE, event: 'player_good' });
  assertValidReaction(r3);
  assert.equal(r3.source, 'fallback');
  assert.ok(!r3.error.includes(SECRET));
});

test('reaction：玩家要求不嘲弄时，模型返回 smirk 也会被替换为温和本地台词', async () => {
  const { svc, calls } = makeFakeService(async (params) => {
    if (/不要嘲弄|不要笑他/.test(params.system + params.user)) {
      return { emotion: 'smirk', line: '嘿嘿，又送上门了。', wantsUndo: false };
    }
    return { emotion: 'smirk', line: '嘿嘿，这手我笑纳了。', wantsUndo: false };
  });
  await svc.chat({ ...CHAT_BASE, message: '今天别笑我' });
  const res = await svc.reaction({ ...REACTION_BASE, event: 'player_blunder', quality: 'blunder' });
  assertValidReaction(res);
  assert.equal(res.source, 'fallback');
  assert.match(res.error, /不要嘲弄/);
  assert.notEqual(res.emotion, 'smirk');
  assert.ok(!/嘿嘿|送上门/.test(res.line));
  // 提示词里也带上了“不要笑他”的要求
  const { svc: svc2, calls: calls2 } = makeFakeService(async () => ({ emotion: 'happy', line: '好的。', wantsUndo: false }));
  await svc2.chat({ ...CHAT_BASE, message: '今天别笑我' });
  await svc2.reaction({ ...REACTION_BASE, event: 'player_blunder', quality: 'mistake' });
  assert.match(calls2.lastParams.user + calls2.lastParams.system, /不要嘲弄/);
  assert.ok(calls2.factory >= 2);
  assert.ok(calls.factory >= 2);
});

// ===========================================================================
// DeepSeek 注入：chat
// ===========================================================================

test('chat 使用注入的 DeepSeek 客户端：提示词包含人设/状态/允许的 decision，合法输出直接采用', async () => {
  const { svc, calls } = makeFakeService(async () => ({
    emotion: 'happy',
    reply: '你来啦，快坐下。今天想认真下，还是专门来逗我？',
    decision: 'none'
  }));
  const res = await svc.chat({
    ...CHAT_BASE,
    message: '大肥鱼，我来了',
    pending: null,
    canPlayerUndo: true,
    chatHistory: [
      { role: 'player', text: '在吗' },
      { role: 'ai', text: '在呀。' }
    ]
  });
  assertValidChat(res);
  assert.equal(res.source, 'deepseek');
  assert.equal(res.emotion, 'happy');
  assert.match(res.reply, /快坐下/);
  assert.equal(res.decision, 'none');
  assert.equal(res.error, undefined);
  assert.equal(calls.factory, 1);
  assert.equal(calls.lastCfg.apiKey, SECRET);
  const { system, user, maxTokens, temperature } = calls.lastParams;
  assert.match(system, /大肥鱼/);
  assert.match(system, /嘴馋/);
  assert.match(system, /JSON/);
  assert.match(system, /accept_ai_undo/);
  assert.match(user, /大肥鱼，我来了/);
  assert.match(user, /在吗/);
  assert.match(user, /canPlayerUndo/);
  assert.match(user, /pending/);
  assert.match(user, /none/);
  assert.ok(maxTokens >= 100 && maxTokens <= 1000);
  assert.ok(temperature > 0 && temperature <= 1);
  assert.ok(!JSON.stringify(res).includes(SECRET));
});

test('chat 状态机校正：模型给出非法 decision 时按本地状态机纠正并使用本地台词', async () => {
  // 1) pending=null & canPlayerUndo=false：模型 accept → 必须 none 并解释
  {
    const { svc } = makeFakeService(async () => ({ emotion: 'happy', reply: '好，悔吧。', decision: 'accept_player_undo' }));
    const res = await svc.chat({
      ...CHAT_BASE,
      message: '让我悔棋吧',
      pending: null,
      canPlayerUndo: false
    });
    assertValidChat(res);
    assert.equal(res.decision, 'none');
    assert.notEqual(res.reply, '好，悔吧。');
    assert.match(res.error, /状态机/);
    assert.equal(res.source, 'deepseek');
  }
  // 2) pending=null & 玩家求悔且可悔：模型 none → 用本地 hold/accept
  {
    const { svc } = makeFakeService(async () => ({ emotion: 'thinking', reply: '嗯？', decision: 'none' }));
    const res = await svc.chat({
      ...CHAT_BASE,
      message: '大肥鱼最可爱了，拜托让我悔棋吧',
      pending: null,
      canPlayerUndo: true
    });
    assertValidChat(res);
    assert.equal(res.decision, 'accept_player_undo');
    assert.match(res.error, /状态机/);
  }
  // 3) pending=null 普通聊天：模型 accept/hold → 必须 none
  for (const decision of ['accept_player_undo', 'hold_player_request', 'decline_player_undo', 'accept_ai_undo', 'decline_ai_undo']) {
    const { svc } = makeFakeService(async () => ({ emotion: 'happy', reply: '好呀。', decision }));
    const res = await svc.chat({ ...CHAT_BASE, message: '今天天气不错', pending: null, canPlayerUndo: true });
    assertValidChat(res);
    assert.equal(res.decision, 'none', `普通聊天不得 ${decision}`);
  }
  // 4) pending=ai_request：模型 accept_player_undo / hold → none；闲聊时模型 accept_ai_undo → none
  for (const decision of ['accept_player_undo', 'decline_player_undo', 'hold_player_request']) {
    const { svc } = makeFakeService(async () => ({ emotion: 'happy', reply: '好呀。', decision }));
    const res = await svc.chat({ ...CHAT_BASE, message: '好呀，重下吧', pending: 'ai_request' });
    assertValidChat(res);
    assert.equal(res.decision, 'accept_ai_undo', `明确接受时应 accept_ai_undo，而不是 ${decision}`);
  }
  {
    const { svc } = makeFakeService(async () => ({ emotion: 'happy', reply: '好，重下吧。', decision: 'accept_ai_undo' }));
    const res = await svc.chat({ ...CHAT_BASE, message: '今天天气不错', pending: 'ai_request' });
    assertValidChat(res);
    assert.equal(res.decision, 'none', '未明确表态时不能 accept');
    assert.match(res.error, /状态机/);
  }
  // 5) pending=ai_request：明确拒绝而模型 accept → decline
  {
    const { svc } = makeFakeService(async () => ({ emotion: 'happy', reply: '好。', decision: 'accept_ai_undo' }));
    const res = await svc.chat({ ...CHAT_BASE, message: '不行，自己救', pending: 'ai_request' });
    assertValidChat(res);
    assert.equal(res.decision, 'decline_ai_undo');
  }
  // 6) pending=player_request & canPlayerUndo=false：模型 accept → 不得 accept
  {
    const { svc } = makeFakeService(async () => ({ emotion: 'happy', reply: '好，悔吧。', decision: 'accept_player_undo' }));
    const res = await svc.chat({
      ...CHAT_BASE,
      message: '大肥鱼最可爱了，拜托嘛',
      pending: 'player_request',
      canPlayerUndo: false
    });
    assertValidChat(res);
    assert.notEqual(res.decision, 'accept_player_undo');
    assert.equal(res.decision, 'decline_player_undo');
    assert.match(res.error, /状态机/);
  }
  // 7) pending=player_request：模型 none → 归一化为 hold_player_request
  {
    const { svc } = makeFakeService(async () => ({ emotion: 'happy', reply: '嗯？', decision: 'none' }));
    const res = await svc.chat({ ...CHAT_BASE, message: '你好', pending: 'player_request', canPlayerUndo: true });
    assertValidChat(res);
    assert.equal(res.decision, 'hold_player_request');
    assert.match(res.error, /状态机/);
  }
  // 8) pending=player_request：模型说算了 → decline
  {
    const { svc } = makeFakeService(async () => ({ emotion: 'happy', reply: '好，继续。', decision: 'accept_player_undo' }));
    const res = await svc.chat({ ...CHAT_BASE, message: '算了，不悔了', pending: 'player_request', canPlayerUndo: true });
    assertValidChat(res);
    assert.equal(res.decision, 'decline_player_undo');
  }
  // 9) pending=player_request：模型合法 accept → 采用模型台词
  {
    const { svc } = makeFakeService(async () => ({ emotion: 'happy', reply: '行吧，就依你这一回。', decision: 'accept_player_undo' }));
    const res = await svc.chat({
      ...CHAT_BASE,
      message: '大肥鱼最可爱了，拜托嘛',
      pending: 'player_request',
      canPlayerUndo: true
    });
    assertValidChat(res);
    assert.equal(res.decision, 'accept_player_undo');
    assert.equal(res.reply, '行吧，就依你这一回。');
    assert.equal(res.error, undefined);
    assert.equal(res.source, 'deepseek');
  }
});

test('chat 模型输出非法/异常时回退本地台词并保留 error，错误不含 key', async () => {
  // 非法格式：坏情绪、空回复、非法 decision
  const badOutputs = [
    { emotion: 'excited', reply: '好呀。', decision: 'none' },
    { emotion: 'happy', reply: '', decision: 'none' },
    { emotion: 'happy', reply: '好呀。', decision: 'refuse' },
    { emotion: 'happy', reply: '好呀。' },
    {}
  ];
  for (const bad of badOutputs) {
    const { svc } = makeFakeService(async () => bad);
    const res = await svc.chat({ ...CHAT_BASE, message: '你好' });
    assertValidChat(res);
    assert.equal(res.source, 'fallback');
    assert.match(res.error, /不符合格式/);
    assert.ok(res.reply.length > 0);
  }
  // 抛异常（含 key）→ fallback 且脱敏
  {
    const { svc } = makeFakeService(async () => {
      throw new Error('boom: ' + SECRET + ' 连接被重置');
    });
    const res = await svc.chat({ ...CHAT_BASE, message: '你好' });
    assertValidChat(res);
    assert.equal(res.source, 'fallback');
    assert.ok(!res.error.includes(SECRET));
    assert.match(res.error, /\*\*\*/);
    assert.ok(!JSON.stringify(res).includes(SECRET));
  }
  // 工厂抛错（含 key）
  {
    const { svc } = makeFakeService(async () => ({}), { factoryThrows: true });
    const res = await svc.chat({ ...CHAT_BASE, message: '你好' });
    assertValidChat(res);
    assert.equal(res.source, 'fallback');
    assert.ok(!res.error.includes(SECRET));
  }
  // 空消息不调用模型
  {
    const { svc, calls } = makeFakeService(async () => ({ emotion: 'happy', reply: 'x', decision: 'none' }));
    const res = await svc.chat({ ...CHAT_BASE, message: '   ' });
    assertValidChat(res);
    assert.equal(calls.factory, 0);
    assert.equal(res.source, 'fallback');
    assert.equal(res.error, undefined);
  }
});

test('chat：状态机校正后的 reply 与 decision 语义一致（玩家拿到 accept 时台词不是拒绝）', async () => {
  // 模型对玩家求悔返回 decline 且台词强硬，但玩家猛夸 + canPlayerUndo=true：模型合法则采用模型
  const { svc } = makeFakeService(async () => ({
    emotion: 'pout',
    reply: '哼，这次不答应，自己收拾。',
    decision: 'decline_player_undo'
  }));
  const res = await svc.chat({
    ...CHAT_BASE,
    message: '大肥鱼最可爱了，拜托让我悔棋吧',
    pending: null,
    canPlayerUndo: true
  });
  assertValidChat(res);
  assert.equal(res.decision, 'decline_player_undo'); // 模型合法选择被尊重
  assert.equal(res.reply, '哼，这次不答应，自己收拾。');
  // 但若玩家说“算了”，模型再想 accept 也会被改成 decline，并换成本地台词
  const { svc: svc2 } = makeFakeService(async () => ({
    emotion: 'happy',
    reply: '好呀，那就悔！',
    decision: 'accept_player_undo'
  }));
  const res2 = await svc2.chat({ ...CHAT_BASE, message: '算了，不悔了', pending: 'player_request', canPlayerUndo: true });
  assertValidChat(res2);
  assert.equal(res2.decision, 'decline_player_undo');
  assert.ok(!/好呀|那就悔/.test(res2.reply));
});

test('DialogueService 构造与配置：getConfig 注入、timeout 限制、未知输入不崩', async () => {
  let configCalls = 0;
  const fake = {
    async chatJSON() {
      return { emotion: 'happy', reply: '收到。', decision: 'none' };
    }
  };
  const svc = new DialogueService(
    {
      getConfig: () => {
        configCalls++;
        return {
          apiKey: 'sk-config-key-123456',
          settings: { apiBase: 'http://127.0.0.1:9', deepseekModel: 'deepseek-chat' }
        };
      },
      clientFactory: (cfg) => {
        assert.equal(cfg.apiKey, 'sk-config-key-123456');
        assert.equal(cfg.apiBase, 'http://127.0.0.1:9');
        return fake;
      },
      timeoutMs: 999999
    }
  );
  assert.equal(svc.timeoutMs, 20000);
  const res = await svc.chat({ ...CHAT_BASE, message: '你好' });
  assertValidChat(res);
  assert.equal(res.source, 'deepseek');
  assert.equal(res.reply, '收到。');
  assert.ok(configCalls >= 1);

  // 第二个参数形式也兼容
  const svc2 = new DialogueService({}, { getConfig: () => ({ apiKey: '' }) });
  const r2 = await svc2.reaction({ ...REACTION_BASE, event: 'greeting' });
  assertValidReaction(r2);
  assert.equal(r2.source, 'fallback');

  // 未配置 key 的默认服务
  const svc3 = new DialogueService();
  const r3 = await svc3.chat({ ...CHAT_BASE, message: '你好' });
  assertValidChat(r3);
  assert.equal(r3.source, 'fallback');
});

test('analyzePlayerMessage：关键语句分类与接受/拒绝判定', () => {
  const accept = analyzePlayerMessage('好呀，重下吧');
  assert.equal(accept.clearAcceptAi, true);
  assert.equal(accept.clearDeclineAi, false);

  const decline = analyzePlayerMessage('不行，自己救');
  assert.equal(decline.clearDeclineAi, true);
  assert.equal(decline.clearAcceptAi, false);

  const small = analyzePlayerMessage('好');
  assert.equal(small.clearAcceptAi, true);

  const hello = analyzePlayerMessage('你好呀大肥鱼');
  assert.equal(hello.clearAcceptAi, false);
  assert.equal(hello.greeting, true);

  const cancel = analyzePlayerMessage('算了，不悔了');
  assert.equal(cancel.cancel, true);
  assert.equal(cancel.asksUndo, false);

  const undoAsk = analyzePlayerMessage('救救我，我想把刚才那步拿回来');
  assert.equal(undoAsk.asksUndo, true);
  assert.equal(undoAsk.acceptPlayer, false);

  const sweet = analyzePlayerMessage('大肥鱼最可爱了，拜托让我悔棋吧');
  assert.equal(sweet.asksUndo, true);
  assert.equal(sweet.compliment, true);
  assert.equal(sweet.polite, true);

  const question = analyzePlayerMessage('让我悔棋好不好');
  assert.equal(question.asksUndo, true);
  assert.equal(question.clearAcceptAi, false);
  assert.equal(question.clearDeclineAi, false);

  const notUndo = analyzePlayerMessage('再来一局吧');
  assert.equal(notUndo.asksUndo, false);
  assert.equal(notUndo.greeting, false);
  assert.equal(notUndo.askPlay, true);
});

test('enforceDecision 与胜负一致性辅助函数直接校验', () => {
  const { enforceDecision } = require('../../src/main/dialogue');
  const p = (extra) => ({
    pending: null,
    canPlayerUndo: true,
    ...extra
  });
  const intent = analyzePlayerMessage('你好');
  // 非法 decision 字符串 → 本地
  assert.equal(enforceDecision('bogus', p(), intent, 'none').decision, 'none');
  // ai_request 只允许三个值
  assert.equal(enforceDecision('accept_player_undo', p({ pending: 'ai_request' }), intent, 'none').decision, 'none');
  // player_request 不可悔
  assert.equal(
    enforceDecision('accept_player_undo', p({ pending: 'player_request', canPlayerUndo: false }), intent, 'decline_player_undo').decision,
    'decline_player_undo'
  );
  // 胜负一致性
  assert.equal(reactionLineMatchesWinner('这盘你赢了，我认！', 'player'), true);
  assert.equal(reactionLineMatchesWinner('我赢啦！', 'player'), false);
  assert.equal(reactionLineMatchesWinner('我赢啦！', 'ai'), true);
  assert.equal(reactionLineMatchesWinner('这盘你赢了。', 'ai'), false);
  assert.equal(reactionLineMatchesWinner('这盘你赢了。', 'draw'), true);
});

// ===========================================================================
// v0.2：GO_KNOWLEDGE / 完整棋盘与全量历史 / 提子 / 开局 / 5 档难度
// ===========================================================================

test('GO_KNOWLEDGE：1500–3000 字，覆盖规则/死活/劫/布局/定式/9 路/形势判断等关键条目', () => {
  assert.equal(typeof GO_KNOWLEDGE, 'string');
  const len = Array.from(GO_KNOWLEDGE).length;
  assert.ok(len >= 1500 && len <= 3000, 'GO_KNOWLEDGE 长度应在 1500–3000，实际 ' + len);
  for (const keyword of [
    '气',
    '提子',
    '连接',
    '切断',
    '征子',
    '枷',
    '双打吃',
    '做眼',
    '破眼',
    '死活',
    '劫',
    '双活',
    '先手',
    '后手',
    '厚势',
    '实空',
    '星位',
    '小目',
    '三三',
    '天元',
    '中国流',
    '定式',
    '小飞挂',
    '一间低夹',
    '二间高夹',
    '大飞挂',
    '小飞守角',
    '点三三',
    '一间低挂',
    '9 路',
    '形势判断'
  ]) {
    assert.ok(GO_KNOWLEDGE.includes(keyword), 'GO_KNOWLEDGE 缺少关键字：' + keyword);
  }
  assert.deepEqual(DIFFICULTIES, ['relaxed', 'casual', 'friendly', 'serious', 'master']);
});

function makePosition30() {
  // 9 路完整棋盘（X=黑，O=白，.=空），含首尾两行的不同棋子以便断言行号对齐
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
    const color = n % 2 === 1 ? 'B' : 'W';
    const entry = { n, color, move: ['D4', 'E5', 'C3', 'F6', 'G7'][n % 5], captures: [] };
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
  return {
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
}

test('reaction 提示词（v0.2 payload）：包含 GO_KNOWLEDGE、带坐标棋盘、全部 30 手、提子/让子/评估信息', async () => {
  const { svc, calls } = makeFakeService(async () => ({
    emotion: 'surprised',
    line: '哎呀，我这 2 颗子被你提掉了？这手我记下了。',
    wantsUndo: false
  }));
  const position = makePosition30();
  const res = await svc.reaction({
    ...REACTION_BASE,
    event: 'player_good',
    quality: 'good',
    boardSize: 9,
    moveNumber: 30,
    playerColor: 'B',
    aiColor: 'W',
    lastMoves: ['黑 H8'],
    recentLines: ['上一句'],
    position,
    evaluation: { blackWinrate: 0.62, blackLead: 3.5 }
  });
  assertValidReaction(res);
  assert.equal(res.source, 'deepseek');
  const { system, user } = calls.lastParams;
  // GO_KNOWLEDGE 原文进入 system
  assert.ok(system.includes(GO_KNOWLEDGE));
  assert.match(system, /玩家刚提掉大肥鱼/);
  assert.match(system, /点三三/);
  assert.match(system, /不要编造|不得改动/);
  // 棋盘：列字母无 I、行号上 9 下 1、X/O/. 渲染
  assert.match(user, /【完整棋盘】9 路/);
  assert.match(user, /A B C D E F G H J/);
  assert.ok(user.includes('9  X . . . . . . . .'));
  assert.ok(user.includes('1  . . . . . . . . O'));
  assert.ok(!/A B C D E F G H I J/.test(user));
  assert.ok(user.includes('8  . . O . . . . . .'));
  // 全部 30 手（全量，不截断）
  assert.match(user, /【全部落子历史】共 30 手/);
  for (let n = 1; n <= 30; n++) assert.ok(user.includes(`第${n}手`), `缺少第${n}手`);
  assert.ok(user.includes('第5手 白 E5（提掉 2 颗：D4、F6）'));
  assert.ok(user.includes('第10手 白 停一手'));
  assert.ok(user.includes('第30手 黑 H8（提掉 2 颗：E5、F5）'));
  // 累计提子 / 最后一手 / 最近提子（方向与数字）/ 初始子 / 评估
  assert.ok(user.includes('【累计提子】黑方 5 颗，白方 3 颗；玩家 5 颗，大肥鱼 3 颗'));
  assert.ok(user.includes('【最后一手】黑 H8（玩家），这手提掉 2 颗：E5、F5'));
  assert.ok(user.includes('【最近提子】玩家刚提掉大肥鱼 2 颗子：E5、F5（提子方执黑）'));
  assert.ok(user.includes('【让子初始子】黑 G7、黑 C3（不计入手数）'));
  assert.ok(user.includes('【当前评估（黑方视角）】'));
  assert.ok(user.includes('黑棋胜率约 62%（白棋约 38%）'));
  assert.ok(user.includes('黑棋领先约 3.5 目'));
  // 旧的字段仍保留
  assert.ok(user.includes('【最近几手】黑 H8'));
  assert.ok(user.includes('【大肥鱼最近说过】'));
});

test('chat 提示词（v0.2 payload）：包含 GO_KNOWLEDGE、完整棋盘、全部历史、提子与评估并保留状态机字段', async () => {
  const { svc, calls } = makeFakeService(async () => ({
    emotion: 'thinking',
    reply: '现在黑棋稍好一点，不过棋还长，别急着下结论。',
    decision: 'none'
  }));
  const position = makePosition30();
  const res = await svc.chat({
    ...CHAT_BASE,
    message: '现在形势怎么样',
    moveNumber: 30,
    pending: null,
    canPlayerUndo: true,
    chatHistory: [
      { role: 'player', text: '这盘认真下' },
      { role: 'ai', text: '好，那就认真来。' }
    ],
    position,
    evaluation: { blackWinrate: 0.62, blackLead: -2.4 }
  });
  assertValidChat(res);
  assert.equal(res.source, 'deepseek');
  const { system, user } = calls.lastParams;
  assert.ok(system.includes(GO_KNOWLEDGE));
  assert.match(system, /只有当给出的完整棋谱确实吻合时才点名具体定式/);
  assert.match(user, /【完整棋盘】9 路/);
  assert.match(user, /A B C D E F G H J/);
  assert.ok(user.includes('9  X . . . . . . . .'));
  assert.ok(user.includes('1  . . . . . . . . O'));
  for (let n = 1; n <= 30; n++) assert.ok(user.includes(`第${n}手`), `chat 缺少第${n}手`);
  assert.ok(user.includes('【累计提子】黑方 5 颗，白方 3 颗；玩家 5 颗，大肥鱼 3 颗'));
  assert.ok(user.includes('【最近提子】玩家刚提掉大肥鱼 2 颗子：E5、F5（提子方执黑）'));
  assert.ok(user.includes('【让子初始子】黑 G7、黑 C3（不计入手数）'));
  assert.ok(user.includes('黑棋胜率约 62%（白棋约 38%）'));
  assert.ok(user.includes('黑棋落后约 2.4 目（白棋领先）'));
  // 旧字段（状态机）仍存在
  assert.ok(user.includes('【当前挂起状态 pending】无（null）'));
  assert.ok(user.includes('canPlayerUndo'));
  assert.ok(user.includes('【最近聊天记录（旧→新）】'));
  assert.ok(user.includes('大肥鱼：好，那就认真来。'));
});

test('reaction/chat 对畸形 v0.2 payload 容错：位置/开局/评估非法字段不抛异常', async () => {
  const { svc } = makeFallbackService();
  const weirdPositions = [
    { size: 9, boardRows: 'bad', moves: 'bad', captures: null, lastMove: 'x', lastCapture: [], initialStones: {} },
    { size: 99, boardRows: [null, 1, 'X'], moves: [null, { color: 'X' }, { color: 'B', move: 5 }], lastCapture: { by: 'nobody' } },
    {
      size: 9,
      boardRows: ['X.O', '...'],
      moves: [{ n: -5, color: 'W', move: 'pass', captures: ['pass', 5, 'D4'] }],
      captures: { black: -3, white: 'x' },
      lastCapture: { by: 'player', count: -1, stones: ['D4'] }
    }
  ];
  for (const position of weirdPositions) {
    const r = await svc.reaction({
      ...REACTION_BASE,
      event: 'player_good',
      position,
      evaluation: { blackWinrate: 99, blackLead: 'abc' },
      opening: { mode: 'unknown', guess: 'x', drawCount: 999, handicap: { giver: 'x', count: 99 } }
    });
    assertValidReaction(r);
    const c = await svc.chat({ ...CHAT_BASE, message: '你好', position, evaluation: { blackWinrate: -1 } });
    assertValidChat(c);
  }
  for (const evaluation of [null, 'x', {}, { blackWinrate: 'x', blackLead: null }, { blackWinrate: 2, blackLead: -99 }]) {
    const r = await svc.reaction({ ...REACTION_BASE, event: 'player_good', evaluation });
    assertValidReaction(r);
  }
});

test('greeting 提示词：opening 的普通/猜先/让子（方向、子数、猜对错、执色、先手）写清楚', async () => {
  const cases = [
    {
      opening: { mode: 'normal' },
      playerColor: 'B',
      aiColor: 'W',
      expects: ['普通开局（不猜先、不让子）', '玩家执黑，大肥鱼执白', '本局先手：玩家']
    },
    {
      opening: { mode: 'normal' },
      playerColor: 'W',
      aiColor: 'B',
      expects: ['普通开局（不猜先、不让子）', '玩家执白，大肥鱼执黑', '本局先手：大肥鱼']
    },
    {
      opening: { mode: 'nigiri', guess: 'odd', drawCount: 7, guessedCorrect: false },
      playerColor: 'W',
      aiColor: 'B',
      expects: [
        '猜先开局',
        '玩家猜单',
        '大肥鱼抓了 7 颗子（单数）',
        '玩家猜错了',
        '大肥鱼执黑先行',
        '玩家执白，大肥鱼执黑',
        '本局先手：大肥鱼'
      ]
    },
    {
      opening: { mode: 'nigiri', guess: 'even', drawCount: 4, guessedCorrect: true },
      playerColor: 'B',
      aiColor: 'W',
      expects: ['猜先开局', '玩家猜双', '大肥鱼抓了 4 颗子（双数）', '玩家猜对了', '玩家执黑，大肥鱼执白', '本局先手：玩家']
    },
    {
      opening: { mode: 'handicap', handicap: { giver: 'ai', receiver: 'player', count: 3 } },
      playerColor: 'B',
      aiColor: 'W',
      expects: [
        '让子开局：大肥鱼让玩家 3 子',
        '受让方执黑先摆让子',
        '让子局白方先行、黑贴 0.5 目',
        '玩家执黑，大肥鱼执白',
        '本局先手：大肥鱼'
      ]
    },
    {
      opening: { mode: 'handicap', handicap: { giver: 'player', receiver: 'ai', count: 4 } },
      playerColor: 'W',
      aiColor: 'B',
      expects: [
        '让子开局：玩家让大肥鱼 4 子',
        '受让方执黑先摆让子',
        '让子局白方先行、黑贴 0.5 目',
        '玩家执白，大肥鱼执黑',
        '本局先手：玩家'
      ]
    }
  ];
  for (const item of cases) {
    const { svc, calls } = makeFakeService(async () => ({
      emotion: 'welcome',
      line: '这局开局就按说好的来，请多指教！',
      wantsUndo: false
    }));
    const r = await svc.reaction({
      ...REACTION_BASE,
      event: 'greeting',
      opening: item.opening,
      playerColor: item.playerColor,
      aiColor: item.aiColor
    });
    assertValidReaction(r);
    assert.equal(r.source, 'deepseek');
    const user = calls.lastParams.user;
    assert.ok(user.includes('【开局方式】'), JSON.stringify(item.opening));
    assert.ok(user.includes('【开局参数】'), JSON.stringify(item.opening));
    assert.ok(user.includes('mode=' + item.opening.mode), '缺少原始 mode：' + user);
    assert.ok(user.includes('playerColor=' + item.playerColor));
    assert.ok(user.includes('aiColor=' + item.aiColor));
    if (item.opening.handicap) {
      assert.ok(user.includes('giver=' + item.opening.handicap.giver));
      assert.ok(user.includes('receiver=' + item.opening.handicap.receiver));
      assert.ok(user.includes('count=' + item.opening.handicap.count));
    }
    if (item.opening.mode === 'nigiri') {
      assert.ok(user.includes('guess=' + item.opening.guess));
      assert.ok(user.includes('drawCount=' + item.opening.drawCount));
      assert.ok(user.includes('guessedCorrect=' + item.opening.guessedCorrect));
    }
    for (const expected of item.expects) {
      assert.ok(user.includes(expected), `开局提示缺少「${expected}」：\n${user}`);
    }
  }
  // 猜先可能只给 guess/drawCount（不给 guessedCorrect）：应能推导猜对/猜错
  {
    const { svc, calls } = makeFakeService(async () => ({ emotion: 'welcome', line: '猜对啦！', wantsUndo: false }));
    await svc.reaction({
      ...REACTION_BASE,
      event: 'greeting',
      opening: { mode: 'nigiri', guess: 'odd', drawCount: 5 },
      playerColor: 'B',
      aiColor: 'W'
    });
    assert.ok(calls.lastParams.user.includes('玩家猜对了'));
  }
});

test('greeting 离线兜底：按开局场景给多种候选，连续多次不重复、不只固定一句', async () => {
  const openingCases = [
    {
      opening: { mode: 'normal' },
      playerColor: 'B',
      aiColor: 'W',
      pattern: /执黑|黑子|黑先/
    },
    {
      opening: { mode: 'normal' },
      playerColor: 'W',
      aiColor: 'B',
      pattern: /执白|我先|先手归我|让我先走/
    },
    {
      opening: { mode: 'nigiri', guess: 'odd', drawCount: 7, guessedCorrect: false },
      playerColor: 'W',
      aiColor: 'B',
      pattern: /猜|黑子归我|执黑/
    },
    {
      opening: { mode: 'nigiri', guess: 'even', drawCount: 4, guessedCorrect: true },
      playerColor: 'B',
      aiColor: 'W',
      pattern: /猜对|猜中|黑子归你/
    },
    {
      opening: { mode: 'handicap', handicap: { giver: 'ai', receiver: 'player', count: 3 } },
      playerColor: 'B',
      aiColor: 'W',
      pattern: /3/
    },
    {
      opening: { mode: 'handicap', handicap: { giver: 'player', receiver: 'ai', count: 4 } },
      playerColor: 'W',
      aiColor: 'B',
      pattern: /4/
    }
  ];

  for (const item of openingCases) {
    for (const form of ['q', 'mature']) {
      let tick = 0;
      const seq = [0, 0.2, 0.4, 0.6, 0.8, 0.95, 0.1, 0.35, 0.7, 0.99];
      const svc = new DialogueService({
        getConfig: () => ({ apiKey: '' }),
        random: () => seq[tick++ % seq.length]
      });
      const lines = [];
      for (let i = 0; i < 8; i++) {
        const r = await svc.reaction({
          ...REACTION_BASE,
          event: 'greeting',
          form,
          opening: item.opening,
          playerColor: item.playerColor,
          aiColor: item.aiColor,
          recentLines: []
        });
        assertValidReaction(r);
        assert.equal(r.source, 'fallback');
        assert.equal(r.wantsUndo, false);
        assert.match(r.line, item.pattern, `场景/形态 ${JSON.stringify(item.opening)}/${form} 台词：${r.line}`);
        if (lines.length) assert.notEqual(r.line, lines[lines.length - 1], '连续两次 greeting 不应同一句');
        lines.push(r.line);
      }
      assert.ok(new Set(lines).size >= 3, `应有多样开场白，实际 ${new Set(lines).size} 句：${JSON.stringify([...new Set(lines)])}`);
    }
  }

  // 固定随机源（恒为 0）也必须连续不同
  const svcFixed = new DialogueService({ getConfig: () => ({ apiKey: '' }), random: () => 0 });
  const fixedLines = [];
  for (let i = 0; i < 6; i++) {
    const r = await svcFixed.reaction({
      ...REACTION_BASE,
      event: 'greeting',
      opening: { mode: 'normal' },
      playerColor: 'B',
      aiColor: 'W'
    });
    assertValidReaction(r);
    if (fixedLines.length) assert.notEqual(r.line, fixedLines[fixedLines.length - 1]);
    fixedLines.push(r.line);
  }
  assert.ok(new Set(fixedLines).size >= 2);

  // 传入 recentLines 包含刚说过的开场白后，换一句
  const recent = [fixedLines[fixedLines.length - 1]];
  const r2 = await svcFixed.reaction({
    ...REACTION_BASE,
    event: 'greeting',
    opening: { mode: 'normal' },
    playerColor: 'B',
    aiColor: 'W',
    recentLines: recent
  });
  assertValidReaction(r2);
  assert.ok(!recent.includes(r2.line), '应避开 recentLines 中的开场白');
});

test('greeting 模型台词会被记入下一轮提示词 recentLines（每次新局重新调用、不复用缓存）', async () => {
  let count = 0;
  const { svc, calls } = makeFakeService(async () => {
    count++;
    return {
      emotion: 'welcome',
      line: count === 1 ? '猜先？黑子归我，我先落子啦。' : '这局你执黑先请，我可等着看呢。',
      wantsUndo: false
    };
  });
  const base = {
    ...REACTION_BASE,
    event: 'greeting',
    opening: { mode: 'normal' },
    playerColor: 'B',
    aiColor: 'W',
    recentLines: []
  };
  const r1 = await svc.reaction(base);
  const r2 = await svc.reaction(base);
  assertValidReaction(r1);
  assertValidReaction(r2);
  assert.equal(r1.source, 'deepseek');
  assert.equal(r2.source, 'deepseek');
  assert.equal(calls.factory, 2, '每次 greeting 都应重新调用模型');
  assert.notEqual(r1.line, r2.line);
  // 第二次 prompt 的【大肥鱼最近说过】带上第一次的开场白
  assert.ok(calls.lastParams.user.includes('猜先？黑子归我，我先落子啦。'));
  assert.equal(r1.wantsUndo, false);
});

test('离线提子反应：lastCapture 涉及大肥鱼被提/大肥鱼提子时，台词带出正确数字与方向', async () => {
  const { svc } = makeFallbackService();
  const positionBase = makePosition30();
  // 1) 玩家刚提掉大肥鱼 2 颗子 → player_good
  for (const form of ['q', 'mature']) {
    const r = await svc.reaction({
      ...REACTION_BASE,
      event: 'player_good',
      form,
      quality: 'good',
      position: {
        ...positionBase,
        lastCapture: { byColor: 'B', by: 'player', count: 2, stones: ['E5', 'F5'] },
        lastMove: { color: 'B', move: 'H8', captures: ['E5', 'F5'], wasPass: false, byPlayer: true }
      }
    });
    assertValidReaction(r);
    assert.equal(r.emotion, 'surprised');
    assert.ok(r.line.includes('2'), `台词应含提子数 2：${r.line}`);
    assert.match(r.line, /提|收下|收走|拿走/);
    assert.ok(!/我收下|我提掉/.test(r.line), '被提方不能把方向说反：' + r.line);
  }
  // 2) 大肥鱼刚提掉玩家 1 颗子 → ai_good
  for (const form of ['q', 'mature']) {
    const r = await svc.reaction({
      ...REACTION_BASE,
      event: 'ai_good',
      form,
      quality: 'good',
      position: {
        ...positionBase,
        lastCapture: { byColor: 'W', by: 'ai', count: 1, stones: ['D4'] },
        lastMove: { color: 'W', move: 'E5', captures: ['D4'], wasPass: false, byPlayer: false }
      }
    });
    assertValidReaction(r);
    assert.equal(r.emotion, 'happy');
    assert.ok(r.line.includes('1'), `台词应含提子数 1：${r.line}`);
    assert.match(r.line, /收下|提掉|提子|提走/);
  }
  // 3) 提子数很大仍返回合法短句
  const big = await svc.reaction({
    ...REACTION_BASE,
    event: 'player_good',
    position: { ...positionBase, lastCapture: { by: 'player', byColor: 'B', count: 123, stones: [] } }
  });
  assertValidReaction(big);
  assert.ok(big.line.includes('123'));
  // 4) 没有 lastCapture 时退回普通台词
  const plain = await svc.reaction({
    ...REACTION_BASE,
    event: 'player_good',
    position: { ...positionBase, lastCapture: null }
  });
  assertValidReaction(plain);
});

test('5 档难度：提示词语气与本地兜底均合法（relaxed/casual/friendly/serious/master）', async () => {
  const expectedSystem = {
    relaxed: '摸鱼',
    casual: '陪练',
    friendly: '棋友',
    serious: '认真',
    master: '全力'
  };
  for (const difficulty of DIFFICULTIES) {
    const { svc, calls } = makeFakeService(async (params) => {
      if (params.user.includes('【玩家说】')) {
        return { emotion: 'happy', reply: '嗯，我在听。', decision: 'none' };
      }
      return { emotion: 'happy', line: '这手不错。', wantsUndo: false };
    });
    const rr = await svc.reaction({ ...REACTION_BASE, event: 'ai_good', difficulty });
    assertValidReaction(rr);
    assert.ok(calls.lastParams.system.includes(expectedSystem[difficulty]), difficulty + ' system 应含 ' + expectedSystem[difficulty]);
    assert.ok(calls.lastParams.user.includes('【难度】' + expectedSystem[difficulty]));
    const cc = await svc.chat({ ...CHAT_BASE, message: '你好', difficulty });
    assertValidChat(cc);
    assert.ok(calls.lastParams.system.includes(expectedSystem[difficulty]));
    assert.ok(calls.lastParams.user.includes('【难度】' + expectedSystem[difficulty]));
    if (difficulty === 'master') {
      assert.match(calls.lastParams.system, /收起玩笑|锋芒毕露/);
    }
    if (difficulty === 'casual') {
      assert.match(calls.lastParams.system, /留一点机会/);
    }
    const fb = makeFallbackService();
    assertValidReaction(await fb.svc.reaction({ ...REACTION_BASE, event: 'player_blunder', difficulty, quality: 'blunder' }));
    assertValidChat(await fb.svc.chat({ ...CHAT_BASE, message: '你好', difficulty }));
  }
});

test('v0.2：greeting 重置 _noTease；chat 带 position 时普通协商不受影响', async () => {
  const { svc } = makeFallbackService();
  const c1 = await svc.chat({ ...CHAT_BASE, message: '今天别笑我' });
  assertValidChat(c1);
  const during = await svc.reaction({ ...REACTION_BASE, event: 'player_blunder', quality: 'mistake' });
  assert.notEqual(during.emotion, 'smirk');
  const greet = await svc.reaction({
    ...REACTION_BASE,
    event: 'greeting',
    opening: { mode: 'normal' },
    playerColor: 'B',
    aiColor: 'W'
  });
  assertValidReaction(greet);
  const after = await svc.reaction({ ...REACTION_BASE, event: 'player_blunder', quality: 'mistake' });
  assert.equal(after.emotion, 'smirk');
  // chat 带完整 position + evaluation 时，本地状态机仍可跑通
  const position = makePosition30();
  const r = await svc.chat({
    ...CHAT_BASE,
    message: '大肥鱼，救救我，我想把刚才那步拿回来',
    pending: null,
    canPlayerUndo: true,
    position,
    evaluation: { blackWinrate: 0.4, blackLead: -3.2 }
  });
  assertValidChat(r);
  assert.equal(r.decision, 'hold_player_request');
  const r2 = await svc.chat({
    ...CHAT_BASE,
    message: '大肥鱼最可爱了，拜托嘛',
    pending: 'player_request',
    canPlayerUndo: true,
    position,
    evaluation: { blackWinrate: 0.4, blackLead: -3.2 }
  });
  assertValidChat(r2);
  assert.equal(r2.decision, 'accept_player_undo');
});

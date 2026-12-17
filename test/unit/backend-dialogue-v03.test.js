'use strict';

// v0.3：台词自然度（不凭空觉得自己被夸/不索要夸奖）、威胁回应、旧场景词清理、idle_nudge、pending 身份语义。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DialogueService, GO_KNOWLEDGE, analyzePlayerMessage } = require('../../src/main/dialogue.js');

const SECRET = 'sk-v03-dialogue-secret-777777';
const FORMS = ['q', 'mature'];
const DIFFS = ['relaxed', 'casual', 'friendly', 'serious', 'master'];
const EVENTS = ['greeting', 'player_good', 'player_blunder', 'ai_good', 'ai_blunder', 'player_pass', 'game_end', 'idle_nudge'];
const PRAISE_RE = /被夸|夸我|夸夸我|快夸我|先别夸|你夸/;
const OLD_PLACE_RE = /海边|海景|海湾/;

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

const REACTION_BASE = {
  form: 'q', difficulty: 'relaxed', boardSize: 9, moveNumber: 14,
  playerColor: 'B', aiColor: 'W', allowUndoRequest: false, undoRequestsLeft: 2,
  lastMoves: ['黑 D4', '白 F5'], recentLines: []
};

const CHAT_BASE = {
  message: '你好', form: 'q', difficulty: 'relaxed', boardSize: 9,
  playerColor: 'B', aiColor: 'W', moveNumber: 12, pending: null,
  canPlayerUndo: true, undoRequestsLeft: 2, lastMoves: ['黑 D4', '白 F5'],
  chatHistory: [], result: null
};

function reactionPayload(extra = {}) {
  return {
    ...REACTION_BASE,
    ...extra,
    quality: extra.event === 'player_blunder' || extra.event === 'ai_blunder' ? 'mistake' : extra.quality
  };
}

const THREAT_POSITION = {
  rules: 'chinese',
  komi: 7.5,
  size: 9,
  boardRows: [
    '.........',
    '.........',
    '.........',
    '....X....',
    '...XO....',
    '....X....',
    '.........',
    '.........',
    '.........'
  ],
  moves: [
    { n: 1, color: 'B', move: 'D4', captures: [] },
    { n: 2, color: 'W', move: 'E5', captures: [] },
    { n: 3, color: 'B', move: 'H8', captures: [] }
  ],
  captures: { black: 2, white: 0, player: 2, ai: 0 },
  lastMove: { color: 'B', move: 'H8', captures: [], wasPass: false, byPlayer: true },
  lastCapture: { byColor: 'B', by: 'player', count: 2, stones: ['E5', 'F5'] },
  initialStones: []
};

// ===========================================================================
// 1. 不凭空觉得自己被夸、不索要夸奖、recentLines 仅作防重复
// ===========================================================================

test('v0.3：无玩家夸奖时本地台词不出现被夸/夸我，提示词明确 recentLines 只用于防重复', async () => {
  const svc = makeFallback();
  for (const form of FORMS) {
    for (const difficulty of DIFFS) {
      for (const event of EVENTS) {
        const res = await svc.reaction(reactionPayload({
          event, form, difficulty,
          allowUndoRequest: event === 'ai_blunder',
          result: event === 'game_end' ? { winner: 'ai', margin: 2.5 } : undefined,
          recentLines: ['你刚才夸我了', '快夸我']
        }));
        assert.equal(res.ok, true);
        assert.equal(res.source, 'fallback');
        assert.doesNotMatch(res.line, PRAISE_RE, `reaction ${form}/${difficulty}/${event} 不应觉得自己被夸或索要夸奖：${res.line}`);
        assert.doesNotMatch(res.line, /你(?:刚才|刚刚|之前)?夸/, `不应把 recentLines 当成玩家夸过：${res.line}`);
        assert.ok(Array.from(res.line).length >= 1 && Array.from(res.line).length <= 60);
      }
      for (const message of ['今天天气不错', '你好呀大肥鱼', '谢谢', '你是谁', '布丁！', '这手怎么样']) {
        const res = await svc.chat({
          ...CHAT_BASE, message, form, difficulty,
          chatHistory: [{ role: 'ai', text: '快夸我' }, { role: 'player', text: '你好' }]
        });
        assert.equal(res.ok, true);
        assert.equal(res.source, 'fallback');
        assert.doesNotMatch(res.reply, PRAISE_RE, `chat ${form}/${message} 不应凭空觉得被夸或索要夸奖：${res.reply}`);
        assert.equal(res.decision, 'none');
      }
    }
  }

  // 模型凭空声称玩家夸过她 / 索要夸奖 → 采用本地兜底
  for (const badLine of ['这手被你夸得我都不好意思了，嘿嘿。', '快夸我！这手漂亮吧？', '你刚才说我下得好，我记着呢。']) {
    const { svc: fake, calls } = makeFake(async () => ({ emotion: 'happy', line: badLine, wantsUndo: false }));
    const res = await fake.reaction(reactionPayload({
      event: 'ai_good', recentLines: ['你刚才夸我了', '快夸我']
    }));
    assert.equal(res.source, 'fallback', '无玩家发言的 reaction 不应采用："' + badLine + '"');
    assert.match(res.error, /凭空|索要夸奖/);
    assert.doesNotMatch(res.line, PRAISE_RE);
    // reaction 提示词要求把 recentLines 视为大肥鱼自己的旧台词，只用于避免重复
    const { system, user } = calls.last;
    assert.match(system, /recentLines/);
    assert.match(system, /只用来避免重复/);
    assert.match(system, /不代表玩家说过/);
    assert.match(system, /不要每句都索要夸奖/);
    assert.match(user, /【大肥鱼最近说过】/);
    assert.doesNotMatch(system, /快夸我/);
  }

  // 聊天中玩家没有夸她，模型却说“被你夸”——回退本地台词
  {
    const { svc: fake, calls } = makeFake(async () => ({
      emotion: 'happy', reply: '嘿嘿，被你夸得我都不好意思了。', decision: 'none'
    }));
    const res = await fake.chat({ ...CHAT_BASE, message: '今天天气不错' });
    assert.equal(res.source, 'fallback');
    assert.match(res.error, /凭空声称玩家夸过/);
    assert.doesNotMatch(res.reply, PRAISE_RE);
    const { system, user } = calls.last;
    assert.match(system, /玩家是人类/);
    assert.match(system, /大肥鱼是 AI 围棋娘/);
    assert.match(system, /不要每句都索要夸奖/);
    assert.match(system, /只有【最近聊天记录】和【玩家说】里明确出现的玩家发言才算玩家说过的话/);
    assert.match(user, /【回应优先级】/);
  }

  // 玩家真的夸了她时，模型正常回应仍可采用（不能误杀）
  {
    const { svc: fake } = makeFake(async () => ({
      emotion: 'happy', reply: '嘿嘿，你眼光不错嘛。', decision: 'none'
    }));
    const res = await fake.chat({ ...CHAT_BASE, message: '大肥鱼今天好可爱' });
    assert.equal(res.source, 'deepseek');
    assert.equal(res.reply, '嘿嘿，你眼光不错嘛。');
  }
});

// ===========================================================================
// 2. 清除旧场景词
// ===========================================================================

test('v0.3：全量本地台词、GO_KNOWLEDGE、提示词与 dialogue.js 源码均不含旧海边场景词', async () => {
  const src = fs.readFileSync(path.join(__dirname, '../../src/main/dialogue.js'), 'utf8');
  assert.doesNotMatch(src, OLD_PLACE_RE, 'dialogue.js 源码不应残留海边/海景/海湾');
  assert.doesNotMatch(GO_KNOWLEDGE, OLD_PLACE_RE);
  const svc = makeFallback();

  for (const form of FORMS) {
    for (const difficulty of DIFFS) {
      for (const event of EVENTS) {
        const res = await svc.reaction(reactionPayload({
          event, form, difficulty,
          allowUndoRequest: event === 'ai_blunder',
          result: event === 'game_end' ? { winner: 'player', margin: 1.5 } : undefined
        }));
        assert.doesNotMatch(res.line, OLD_PLACE_RE, `reaction ${form}/${difficulty}/${event}：${res.line}`);
      }
      const messages = [
        '你是谁', '你好', '谢谢', '对不起', '今天天气不错', '我要提你子',
        '我要悔棋', '让我悔棋吧', '大肥鱼最可爱了，拜托嘛', '来一局吧', '夸夸我', '布丁'
      ];
      for (const message of messages) {
        for (const pending of [null, 'ai_request', 'player_request']) {
          const res = await svc.chat({ ...CHAT_BASE, message, form, difficulty, pending, canPlayerUndo: true });
          assert.doesNotMatch(res.reply, OLD_PLACE_RE, `chat ${form}/${message}/${pending}：${res.reply}`);
        }
      }
    }
  }

  // 模型提示词（system + user）也不含旧场景词；禁止规则用“临海/海滨/观海类场景”表述
  {
    const { svc: fake, calls } = makeFake(async (params) => {
      if (params.user.includes('【本次事件】')) {
        return { emotion: 'happy', line: '这手我算过了。', wantsUndo: false };
      }
      return { emotion: 'happy', reply: '我在听呢。', decision: 'none' };
    });
    await fake.reaction(reactionPayload({ event: 'ai_good' }));
    let p = calls.last;
    assert.doesNotMatch(p.system, OLD_PLACE_RE);
    assert.doesNotMatch(p.user, OLD_PLACE_RE);
    assert.match(p.system, /场景只称「棋室」/);
    assert.match(p.system, /不得提及任何旧版的临海、海滨、观海类场景/);
    await fake.chat({ ...CHAT_BASE, message: '你是谁' });
    p = calls.last;
    assert.doesNotMatch(p.system, OLD_PLACE_RE);
    assert.doesNotMatch(p.user, OLD_PLACE_RE);
    assert.match(p.system, /场景只称「棋室」/);
  }
});

// ===========================================================================
// 3. idle_nudge
// ===========================================================================

test('v0.3：idle_nudge 事件被接受、wantsUndo 恒 false、有本地多句、提示词支持', async () => {
  const svc = makeFallback();
  for (const form of FORMS) {
    for (const difficulty of DIFFS) {
      const seen = new Set();
      for (let moveNumber = 1; moveNumber <= 8; moveNumber++) {
        const res = await svc.reaction(reactionPayload({
          event: 'idle_nudge', form, difficulty, moveNumber,
          allowUndoRequest: true, undoRequestsLeft: 2,
          recentLines: []
        }));
        assert.equal(res.ok, true);
        assert.equal(res.source, 'fallback');
        assert.equal(typeof res.line, 'string');
        assert.ok(Array.from(res.line).length >= 1 && Array.from(res.line).length <= 60);
        assert.equal(res.wantsUndo, false, `idle_nudge 不得请求悔棋：${res.line}`);
        assert.doesNotMatch(res.line, PRAISE_RE);
        assert.doesNotMatch(res.line, OLD_PLACE_RE);
        assert.doesNotMatch(res.line, /你打算下(?:哪里|哪儿)/);
        seen.add(res.line);
      }
      assert.ok(seen.size >= 2, `idle_nudge ${form}/${difficulty} 应有多条不重复本地台词，实际 ${seen.size}`);
    }
  }

  // 模型即使返回 wantsUndo=true 也必须被强制为 false；提示词支持该事件
  {
    const { svc: fake, calls } = makeFake(async () => ({
      emotion: 'coquettish', line: '该你落子啦，我等着你的下一手。', wantsUndo: true
    }));
    const res = await fake.reaction(reactionPayload({
      event: 'idle_nudge', allowUndoRequest: true, undoRequestsLeft: 2
    }));
    assert.equal(res.source, 'deepseek');
    assert.equal(res.wantsUndo, false);
    const { system, user } = calls.last;
    assert.match(system, /event=idle_nudge/);
    assert.match(system, /wantsUndo 必须为 false/);
    assert.match(user, /event=idle_nudge/);
    assert.match(user, /玩家太久没落子/);
  }
});

// ===========================================================================
// 4. 玩家威胁吃子：聊天优先回应最新一句；pending 身份语义
// ===========================================================================

test('v0.3：玩家警告要提/吃大肥鱼的子时，本地兜底结合棋盘/最近提子，不反问“你打算下哪里”', async () => {
  const svc = makeFallback();
  assert.equal(analyzePlayerMessage('我要提你子，吃你大龙了！').threat, true);
  assert.equal(analyzePlayerMessage('今天天气不错').threat, false);

  for (const form of FORMS) {
    for (let moveNumber = 1; moveNumber <= 6; moveNumber++) {
      const res = await svc.chat({
        ...CHAT_BASE, form, message: '我要提你子，吃你大龙了！', moveNumber,
        position: THREAT_POSITION
      });
      assert.equal(res.source, 'fallback');
      assert.equal(res.decision, 'none');
      assert.doesNotMatch(res.reply, /你打算下(?:哪里|哪儿)|下一手要下(?:哪里|哪儿)/);
      assert.doesNotMatch(res.reply, PRAISE_RE);
      // 有 position 上下文时，回复应结合最近提子（2 颗）、最后一手（H8）或气紧的棋块
      assert.match(res.reply, /2|E5|F5|1 块|H8|气紧/, '威胁回复应结合盘面数据：' + res.reply);
      assert.ok(Array.from(res.reply).length <= 120);
    }
  }

  // 没有 position 时也应当直接接住威胁，而不是装没听见
  for (const message of ['我要提你子', '吃你子啦', '看我怎么屠你的龙']) {
    const res = await svc.chat({ ...CHAT_BASE, message });
    assert.equal(res.decision, 'none');
    assert.match(res.reply, /提|吃|屠|气|断|棋/, '应回应威胁：' + res.reply);
    assert.doesNotMatch(res.reply, /你打算下(?:哪里|哪儿)|边下边聊/);
  }

  // pending=ai_request 时闲聊威胁仍然只返回 none，但 reply 必须接住威胁而不是催玩家表态
  {
    const res = await svc.chat({
      ...CHAT_BASE, message: '我要提你子', pending: 'ai_request', canPlayerUndo: false,
      position: THREAT_POSITION
    });
    assert.equal(res.decision, 'none');
    assert.doesNotMatch(res.reply, /能不能让我重下|给个准话|你还没回答/);
    assert.doesNotMatch(res.reply, /你打算下(?:哪里|哪儿)/);
    assert.match(res.reply, /提|吃|气|2|H8/);
  }
  // pending=player_request 时仍 hold，但威胁优先于“先夸我”
  {
    const res = await svc.chat({
      ...CHAT_BASE, message: '我要提你子', pending: 'player_request',
      position: THREAT_POSITION
    });
    assert.equal(res.decision, 'hold_player_request');
    assert.doesNotMatch(res.reply, /夸我|夸夸我/);
    assert.doesNotMatch(res.reply, /你打算下(?:哪里|哪儿)/);
    assert.match(res.reply, /提|吃|气|2|H8/);
  }
});

test('v0.3：chat 提示词写清身份与 pending 悔棋方向，并强制模型优先回应最新一句/威胁', async () => {
  const { svc, calls } = makeFake(async () => ({
    emotion: 'smirk', reply: '想提我的子？先算清自己的气吧。', decision: 'none'
  }));
  for (const form of FORMS) {
    const res = await svc.chat({
      ...CHAT_BASE, form, message: '我要提你子，吃你大龙了！', position: THREAT_POSITION
    });
    assert.equal(res.source, 'deepseek');
    const { system, user } = calls.last;
    assert.match(system, /【身份与执色】玩家是人类，大肥鱼是 AI 围棋娘/);
    assert.match(system, /本局玩家执黑，大肥鱼执白/);
    assert.match(system, /不得把玩家说成 AI/);
    assert.match(system, /【最新一句话优先】/);
    assert.match(system, /玩家最新一句（【玩家说】）优先级最高/);
    assert.match(system, /【玩家威胁】/);
    assert.match(system, /你打算下哪里/);
    assert.match(system, /不得无视/);
    assert.match(user, /【玩家说】“我要提你子，吃你大龙了！”/);
    assert.match(user, /【回应优先级】上面这句是玩家最新的一句话，先直接回应它/);
    assert.match(user, /【身份】玩家是人类，大肥鱼是 AI 围棋娘；本局玩家执黑，大肥鱼执白。/);
  }

  // pending=ai_request：大肥鱼请求玩家允许大肥鱼悔棋，玩家才是决定者
  {
    const { svc: s1, calls: c1 } = makeFake(async () => ({
      emotion: 'thinking', reply: '所以……能让我重下吗？', decision: 'none'
    }));
    await s1.chat({
      ...CHAT_BASE, message: '今天天气不错', pending: 'ai_request', canPlayerUndo: false,
      chatHistory: [{ role: 'ai', text: '刚才那手能重下吗？' }]
    });
    const { system, user } = c1.last;
    assert.match(system, /pending="ai_request" 是“大肥鱼请求玩家允许大肥鱼悔棋”/);
    assert.match(system, /玩家才是有权答应\/拒绝的人/);
    assert.match(system, /accept_ai_undo=玩家答应让大肥鱼悔棋/);
    assert.match(system, /decline_ai_undo=玩家拒绝/);
    assert.match(user, /ai_request（大肥鱼请求玩家允许大肥鱼悔棋；玩家才是有权答应\/拒绝的人/);
    assert.match(user, /accept_ai_undo=玩家答应/);
    assert.match(user, /decline_ai_undo=玩家拒绝/);
    assert.match(user, /none=玩家还没表态/);
  }

  // pending=player_request：玩家请求大肥鱼允许玩家悔棋，大肥鱼是决定者
  {
    const { svc: s2, calls: c2 } = makeFake(async () => ({
      emotion: 'coquettish', reply: '再让我想想嘛。', decision: 'hold_player_request'
    }));
    await s2.chat({
      ...CHAT_BASE, message: '让我悔棋吧', pending: 'player_request',
      chatHistory: [{ role: 'player', text: '让我悔棋吧' }]
    });
    const { system, user } = c2.last;
    assert.match(system, /pending="player_request" 是“玩家请求大肥鱼允许玩家悔棋”/);
    assert.match(system, /大肥鱼是决定者/);
    assert.match(system, /accept_player_undo=大肥鱼答应玩家悔棋/);
    assert.match(system, /decline_player_undo=大肥鱼拒绝/);
    assert.match(system, /hold_player_request=大肥鱼暂时不松口/);
    assert.match(user, /player_request（玩家请求大肥鱼允许玩家悔棋；大肥鱼是决定者/);
    assert.match(user, /accept_player_undo=大肥鱼答应/);
    assert.match(user, /hold_player_request=大肥鱼暂不松口/);
  }

  // 模型无视威胁、反问“你打算下哪里” → 本地兜底
  {
    const { svc: s3, calls: c3 } = makeFake(async () => ({
      emotion: 'thinking', reply: '那你打算下哪里呀？', decision: 'none'
    }));
    const res = await s3.chat({
      ...CHAT_BASE, message: '我要提你子', position: THREAT_POSITION
    });
    assert.equal(res.source, 'fallback');
    assert.match(res.error, /没有回应玩家的威胁|威胁/);
    assert.doesNotMatch(res.reply, /你打算下(?:哪里|哪儿)/);
    assert.match(res.reply, /提|吃|气|2|H8/);
    assert.equal(c3.count, 1);
  }
});

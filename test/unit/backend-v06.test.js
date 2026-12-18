'use strict';

// v0.6：打吃信息（只剩一口气的棋块）、教学模式固定话术与提示词、昵称设置/棋谱字段、SGF PB/PW、教学课程数据。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Lessons = require('../../src/main/lessons.js');
const { GoGame } = require('../../src/main/go-engine.js');
const { Store } = require('../../src/main/storage.js');
const { parseSgf, toSgf } = require('../../src/main/sgf.js');
const { DialogueService, analyzePlayerMessage } = require('../../src/main/dialogue.js');

const SECRET = 'sk-v06-dialogue-secret-888888';
const FORMS = ['q', 'mature'];
const FOOD_WORDS = /请客|布丁|奶茶|零食|吃饭|夜宵|宵夜|走不动路|吃货|请我吃|吃一顿/;

function makeStore(apiKey = '') {
  return {
    getApiKey() { return apiKey; },
    getSettings() {
      return {
        difficulty: 'relaxed', form: 'q', sound: true, boardSize: 9, playerColor: 'B', aiColor: 'W',
        deepseekModel: 'deepseek-flash', apiBase: 'https://api.deepseek.com',
        hasApiKey: !!apiKey, apiKeyMasked: apiKey ? '••••' + apiKey.slice(-4) : ''
      };
    }
  };
}
function makeFallback() {
  return new DialogueService({ store: makeStore(''), clientFactory: () => { throw new Error('无 Key 时不应创建客户端'); } });
}
function makeFake(handler) {
  const calls = { count: 0, last: null };
  const svc = new DialogueService({
    store: makeStore(SECRET),
    clientFactory: async () => ({
      chatJSON: async (params) => { calls.count++; calls.last = params; return handler(params); }
    })
  });
  return { svc, calls };
}

const CHAT_BASE = {
  message: '你好', form: 'q', difficulty: 'relaxed', boardSize: 9,
  playerColor: 'B', aiColor: 'W', moveNumber: 12, pending: null,
  canPlayerUndo: true, undoRequestsLeft: 2, lastMoves: ['黑 D4', '白 F5'],
  chatHistory: [], result: null
};

// 白方（大肥鱼）中间一块 E6 只有一口气 E7；棋形合法。
const AI_ATARI_ROWS = [
  '.........',
  '.........',
  '.........',
  '...XOX...',
  '....X....',
  '.........',
  '.........',
  '.........',
  '.........'
];
const AI_ATARI_POSITION = {
  rules: 'chinese', komi: 7.5, size: 9,
  playerColor: 'B', aiColor: 'W',
  boardRows: AI_ATARI_ROWS,
  moves: [], captures: { black: 0, white: 2, player: 2, ai: 0 },
  lastMove: null, lastCapture: null, initialStones: []
};

// ---------------------------------------------------------------------------
// 1. 教学脚本与固定话术
// ---------------------------------------------------------------------------
test('lessons：15 节课覆盖课程大纲 21 个知识点，步骤/动作/测验字段完整', () => {
  const list = Lessons.listCourses();
  assert.equal(list.length, 15);
  assert.deepEqual(list.map((c) => c.id), [
    'board-basics', 'liberties', 'capture', 'forbidden', 'atari', 'ko', 'eyes-life', 'counting',
    'opening', 'corner-defense', 'approach', 'extension', 'star-joseki', 'komoku', 'joseki-principles'
  ]);
  assert.equal(list[0].title, '棋盘·坐标·星位');
  const allText = [];
  for (const meta of list) {
    const course = Lessons.getCourse(meta.id);
    assert.ok(Array.isArray(course.steps) && course.steps.length >= 4, meta.id + ' 至少有 4 步');
    assert.equal(course.steps[course.steps.length - 1].id, 'summary');
    assert.equal(course.steps[course.steps.length - 1].action, null, meta.id + ' 最后一步应是小结');
    const ids = new Set();
    for (const step of course.steps) {
      assert.ok(!ids.has(step.id), meta.id + ' 步骤 id 不应重复: ' + step.id);
      ids.add(step.id);
      assert.ok(Array.isArray(step.teach) && step.teach.length > 0, step.id + ' 应有固定讲解');
      assert.ok(typeof step.explain === 'string' && step.explain.length > 0, step.id + ' 应有固定解释');
      assert.ok(typeof step.tutorFallback === 'string' && step.tutorFallback.length > 0, step.id + ' 应有固定提示');
      allText.push(step.title, step.teach.join(''), step.explain, step.tutorFallback);
      const action = step.action;
      if (!action) { assert.equal(step.id, 'summary'); continue; }
      assert.ok(['identify', 'play', 'quiz'].includes(action.type), meta.id + '/' + step.id + ' 动作类型合法');
      if (action.type === 'quiz') {
        assert.ok(typeof action.question === 'string' && action.question.length > 0);
        assert.ok(Array.isArray(action.options) && action.options.length >= 2);
        assert.equal(action.options.filter((o) => o.correct).length, 1, step.id + ' 仅一个正确选项');
        action.options.forEach((o) => assert.ok(typeof o.text === 'string' && o.text.length > 0));
        allText.push(action.question, ...action.options.map((o) => o.text));
      } else {
        assert.ok(Array.isArray(action.targets) && action.targets.length > 0, step.id + ' 应有 targets');
        const size = step.boardSize || 9;
        for (const t of action.targets) {
          assert.ok(Array.isArray(t) && t.length === 2 && t[0] >= 0 && t[1] >= 0 && t[0] < size && t[1] < size, step.id + ' 坐标在棋盘内');
        }
        if (action.type === 'play') {
          const targets = action.targets;
          assert.ok(targets.length > 0);
          for (const [x, y] of targets) {
            assert.ok(!(step.setup || []).some((s) => s.x === x && s.y === y), step.id + ' 落子目标不能已有棋子');
          }
        }
      }
    }
  }
  const corpus = allText.join('\n');
  for (const phrase of ['交叉点', '星位', '天元', '气', '斜线', '提子', '禁着点', '打吃', '逃跑', '打劫', '劫材', '真眼', '假眼', '活棋', '死棋', '双活', '贴目', '占角', '守角', '挂角', '拆二', '根据地', '点三三', '小目', '无忧角', '定式']) {
    assert.ok(corpus.includes(phrase), '15 节课应覆盖知识点：' + phrase);
  }
  // 关键动作数据
  const lib = Lessons.getCourse('liberties');
  assert.deepEqual(lib.steps[0].autoMoves, [{ color: 'W', x: 4, y: 4 }]);
  assert.equal(lib.steps[0].action.type, 'identify');
  assert.equal(lib.steps[0].action.targets.length, 4);
  const atari = Lessons.getCourse('atari');
  assert.equal(atari.steps.find((s) => s.id === 'escape').action.expectLibertiesAt.length, 1);
  assert.equal(atari.steps.find((s) => s.id === 'escape').action.minLiberties, 2);
  assert.deepEqual(atari.steps.find((s) => s.id === 'make-atari').action.expectAtariAt, [[4, 4]]);
  const cap = Lessons.getCourse('capture');
  assert.deepEqual(cap.steps.find((s) => s.id === 'capture-one').action.expectCaptureAt, [[4, 4]]);
  assert.deepEqual(cap.steps.find((s) => s.id === 'capture-two').action.expectCaptureAt, [[4, 4], [4, 5]]);
  assert.equal(Lessons.getCourse('ko').steps[0].action.type, 'quiz');
  const ext = Lessons.getCourse('extension');
  assert.deepEqual(ext.steps.find((s) => s.id === 'extension-two-play').action.targets, [[5, 3]]);
  assert.equal(ext.steps.find((s) => s.id === 'extension-two-play').boardSize, 13);
  const sjj = Lessons.getCourse('star-joseki');
  assert.deepEqual(sjj.steps.find((s) => s.id === 'point-three-three-play').action.targets, [[2, 2]]);
  // 上下文可序列化，夹取范围并只暴露必要数据
  const ctx = Lessons.getLessonContext('liberties', 99, 'done');
  assert.equal(ctx.mode, true);
  assert.equal(ctx.courseId, 'liberties');
  assert.equal(ctx.stepCount, lib.steps.length);
  assert.equal(ctx.stepIndex, lib.steps.length - 1);
  assert.equal(ctx.stepTitle, '本课小结');
  assert.equal(ctx.phase, 'done');
  assert.equal(Lessons.getLessonContext('missing-course', 0, 'x').courseId, 'board-basics');
});

test('lessons：localTutorReply 只用固定话术，覆盖各课概念且不接饭桌话题', () => {
  const find = (courseId, stepId) => Lessons.getCourse(courseId).steps.findIndex((s) => s.id === stepId);
  const cases = [
    ['为什么这是气？', 'liberties', 'liberties-find', 'await', /气|空点/],
    ['再讲一遍', 'atari', 'escape', 'await', /逃跑|打吃|长出去|气/],
    ['吃子是什么意思', 'capture', 'capture-one', 'await', /吃子|提子|最后一口气|没气/],
    ['禁入点是什么', 'forbidden', 'forbidden-find', 'await', /禁着点|禁入点|没气/],
    ['围地盘呢', 'counting', 'territory-find', 'await', /地盘|围住|空点/],
    ['点哪里呀', 'liberties', 'liberties-find', 'await', /白子|空点|气/],
    ['打劫为什么不能马上提回？', 'ko', 'ko-rule', 'await', /打劫|提劫|回|劫材/],
    ['真眼和假眼怎么分？', 'eyes-life', 'true-eye-find', 'await', /真眼|假眼|眼角/],
    ['贴目是什么？', 'counting', 'counting-komi', 'await', /贴目|白棋|黑棋/],
    ['为什么选这个？', 'joseki-principles', 'joseki-def', 'await', /定式|应对/],
    ['谢谢', 'liberties', 'liberties-find', 'done', /继续|懂了|嗯/],
    ['今天晚饭吃什么', 'liberties', 'liberties-find', 'await', /先|眼前|课|练习|点/],
  ];
  for (const [message, courseId, stepId, phase, re] of cases) {
    const stepIndex = find(courseId, stepId);
    assert.ok(stepIndex >= 0);
    const res = Lessons.localTutorReply({ message, courseId, stepIndex, phase });
    assert.equal(typeof res.reply, 'string');
    assert.ok(res.reply.length > 0);
    assert.match(res.reply, re, message + ' → ' + res.reply);
    assert.doesNotMatch(res.reply, FOOD_WORDS, message + ' 不应提吃饭：' + res.reply);
    assert.ok(['welcome', 'happy', 'smirk', 'coquettish', 'thinking', 'surprised', 'pout', 'holding'].includes(res.emotion));
  }
  // quiz 步骤的提示语与解释
  const qIdx = find('ko', 'ko-rule');
  assert.match(Lessons.localTutorReply({ message: '答案是什么', courseId: 'ko', stepIndex: qIdx, phase: 'await' }).reply, /打劫|提劫|回|劫材|先/);
  assert.match(Lessons.localTutorReply({ message: '为什么？', courseId: 'opening', stepIndex: find('opening', 'opening-order'), phase: 'await' }).reply, /布局|占角|拆边/);
  // 不存在的课程/脏输入不抛异常
  assert.ok(Lessons.localTutorReply(null).reply.length > 0);
  assert.ok(Lessons.localTutorReply({ message: '？', courseId: 'nope', stepIndex: -4 }).reply.length > 0);
});


// ---------------------------------------------------------------------------
// 2. 打吃信息：\"你要被吃子了哦\" 不等于吃饭
// ---------------------------------------------------------------------------
test('lessons：全部 15 课的自动落子与 play 动作都合法，满足提子/气数/打吃校验', () => {
  const libsOf = (g, x, y) => {
    if (!g.board[y] || g.board[y][x] === 0) return -1;
    const val = g.board[y][x];
    const seen = new Set([y * g.size + x]);
    const stack = [[x, y]];
    const libs = new Set();
    const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    while (stack.length) {
      const cur = stack.pop();
      for (const d of dirs) {
        const nx = cur[0] + d[0], ny = cur[1] + d[1];
        if (nx < 0 || ny < 0 || nx >= g.size || ny >= g.size) continue;
        const v = g.board[ny][nx];
        if (v === 0) libs.add(ny * g.size + nx);
        else if (v === val) {
          const key = ny * g.size + nx;
          if (!seen.has(key)) { seen.add(key); stack.push([nx, ny]); }
        }
      }
    }
    return libs.size;
  };
  let checked = 0;
  for (const meta of Lessons.listCourses()) {
    const course = Lessons.getCourse(meta.id);
    for (const step of course.steps) {
      if (!step.action || step.action.type !== 'play') continue;
      for (const [x, y] of step.action.targets) {
        const size = step.boardSize || 9;
        const g = new GoGame({ size, komi: 7.5, rules: 'chinese', initialStones: (step.setup || []).slice() });
        for (const mv of (step.autoMoves || [])) {
          g.turn = mv.color === 'W' ? 'W' : 'B';
          const ar = g.play(mv.x, mv.y);
          assert.ok(ar && ar.ok, meta.id + '/' + step.id + ' 自动落子应合法');
        }
        g.turn = step.userColor === 'W' ? 'W' : 'B';
        const res = g.play(x, y);
        assert.ok(res && res.ok, meta.id + '/' + step.id + ' 目标落子应合法: ' + x + ',' + y);
        checked++;
        if (Array.isArray(step.action.expectCaptureAt)) {
          assert.ok(step.action.expectCaptureAt.every((cp) => (res.captured || []).some((c) => c[0] === cp[0] && c[1] === cp[1])), meta.id + '/' + step.id + ' 应提掉指定棋子');
        }
        if (Array.isArray(step.action.expectLibertiesAt)) {
          for (const cp of step.action.expectLibertiesAt) {
            assert.ok(libsOf(g, cp[0], cp[1]) >= (step.action.minLiberties || 2), meta.id + '/' + step.id + ' 气数应达标');
          }
        }
        if (Array.isArray(step.action.expectAtariAt)) {
          for (const cp of step.action.expectAtariAt) {
            assert.equal(libsOf(g, cp[0], cp[1]), 1, meta.id + '/' + step.id + ' 应形成打吃');
          }
        }
      }
    }
  }
  assert.ok(checked >= 10, '至少覆盖 10 个棋盘落子动作，实际 ' + checked);
  // 一些小结：连接两子共享气、提子、逃跑、禁入点判定的关键断言
  const capTwo = Lessons.getCourse('capture').steps.find((s) => s.id === 'capture-two');
  const gc = new GoGame({ size: 9, komi: 7.5, rules: 'chinese', initialStones: capTwo.setup.slice() });
  gc.turn = 'B';
  const capRes = gc.play(4, 6);
  assert.equal(capRes.ok, true);
  assert.equal(gc.board[4][4], 0);
  assert.equal(gc.board[5][4], 0);
  assert.equal(capRes.captured.length, 2);
  const forb = Lessons.getCourse('forbidden');
  const gf = new GoGame({ size: 9, komi: 7.5, rules: 'chinese', initialStones: forb.steps[0].setup.slice() });
  gf.turn = 'B';
  assert.equal(gf.play(4, 4).ok, false, '四周围白且不能提子应为禁着点');
});

// ---------------------------------------------------------------------------
// 2. 打吃信息：\"你要被吃子了哦\" 不等于吃饭
// ---------------------------------------------------------------------------
test('对话：只差一口气的威胁语义识别为围棋打吃而不是吃饭', () => {
  for (const msg of ['你要被吃子了哦', '你要被提子了', '你只剩一口气了', '你被叫吃了', '你的大龙要被屠了']) {
    const intent = analyzePlayerMessage(msg);
    assert.equal(intent.threat, true, msg + ' 应识别为 threat');
    assert.equal(intent.food, false, msg + ' 不应识别为 food');
    assert.equal(intent.atariWarning, true, msg + ' 应识别为 atariWarning');
  }
  assert.equal(analyzePlayerMessage('我想吃布丁').food, true);
  assert.equal(analyzePlayerMessage('我想吃布丁').threat, false);
});

test('对话：本地兜底列出大肥鱼只剩一口气的棋块，并拒绝饭桌联想', async () => {
  const svc = makeFallback();
  // 有气紧棋块：白 E6 只剩 E7 一口气
  for (const form of FORMS) {
    const res = await svc.chat({ ...CHAT_BASE, form, message: '你要被吃子了哦', position: AI_ATARI_POSITION });
    assert.equal(res.source, 'fallback');
    assert.equal(res.decision, 'none');
    assert.match(res.reply, /只剩一口气|一口气|气紧/, '应接住打吃：' + res.reply);
    assert.match(res.reply, /E6|E7|第1块|1 块/, '应结合棋块信息：' + res.reply);
    assert.doesNotMatch(res.reply, FOOD_WORDS, '不应联想吃饭：' + res.reply);
    assert.doesNotMatch(res.reply, /你打算下(?:哪里|哪儿)|下一手要下/);
  }
  // 没有气紧棋块：不能承认不存在的危险，也不能说吃饭
  for (const form of FORMS) {
    const emptyPos = { ...AI_ATARI_POSITION, boardRows: Array.from({ length: 9 }, () => '.........') };
    const res = await svc.chat({ ...CHAT_BASE, form, message: '你要被吃子了哦', position: emptyPos });
    assert.equal(res.decision, 'none');
    assert.match(res.reply, /没有.*(?:棋子|棋块|只剩一口气)|棋.*稳|提|吃|气/);
    assert.doesNotMatch(res.reply, FOOD_WORDS, '无气紧时也不能说吃饭：' + res.reply);
  }
});

test('对话：提示词把完整棋块/唯一气喂给模型；模型把吃子当吃饭时回退本地', async () => {
  const { svc, calls } = makeFake(async () => ({
    emotion: 'coquettish',
    reply: '你是说我这块白棋只剩一口气？E6 那块我看见了，E7 可不能让你占。',
    decision: 'none'
  }));
  const res = await svc.chat({ ...CHAT_BASE, message: '你要被吃子了哦', position: AI_ATARI_POSITION });
  assert.equal(res.source, 'deepseek');
  assert.doesNotMatch(res.reply, FOOD_WORDS);
  const { system, user } = calls.last;
  assert.match(system, /【大肥鱼只剩一口气的棋块/);
  assert.match(system, /按围棋提子来理解/);
  assert.match(system, /绝不能理解成吃饭/);
  assert.match(user, /【大肥鱼只剩一口气的棋块（白）】共 1 块/);
  assert.match(user, /第1块（白）：E6，唯一的气是 E7/);
  assert.match(user, /【玩家只剩一口气的棋块（黑）】共 0 块/);

  // 模型返回“你一说吃的，我就走不动路了……” → 守卫回退本地，不能把打吃当吃饭
  const fake = makeFake(async () => ({
    emotion: 'happy',
    reply: '你一说吃的，我就走不动路了。下完这盘你请客！',
    decision: 'none'
  }));
  for (const form of FORMS) {
    const r = await fake.svc.chat({ ...CHAT_BASE, form, message: '你要被吃子了哦', position: AI_ATARI_POSITION });
    assert.equal(r.source, 'fallback', '饭桌回复必须被拦截');
    assert.doesNotMatch(r.reply, FOOD_WORDS);
    assert.match(r.reply, /一口气|气紧|E6|E7/);
  }
});

// ---------------------------------------------------------------------------
// 3. 教学模式：DeepSeek 提示词 + 无 Key 固定话术
// ---------------------------------------------------------------------------
test('对话：教学模式无 Key 只回固定话术；模型提示词含课程/步骤/学生提问并强制 decision=none', async () => {
  const lessonBase = {
    ...CHAT_BASE,
    message: '为什么这个点是气？',
    lesson: { mode: true, courseId: 'liberties', stepIndex: 0, phase: 'await' }
  };
  const fallback = makeFallback();
  const local = await fallback.chat(lessonBase);
  assert.equal(local.source, 'fallback');
  assert.equal(local.decision, 'none');
  assert.equal(local.reply, Lessons.localTutorReply({ message: '为什么这个点是气？', courseId: 'liberties', stepIndex: 0, phase: 'await' }).reply);
  assert.match(local.reply, /气|空点/);
  assert.doesNotMatch(local.reply, FOOD_WORDS);

  const { svc, calls } = makeFake(async () => ({
    emotion: 'thinking',
    reply: '你看白子的上下左右都是空点，那些就是它的气。',
    decision: 'accept_ai_undo'
  }));
  const res = await svc.chat(lessonBase);
  assert.equal(res.source, 'deepseek');
  assert.equal(res.decision, 'none', '教学回复不得触发悔棋等对局决定');
  assert.match(res.reply, /白子|气/);
  const { system, user } = calls.last;
  assert.match(system, /【教学模式】/);
  assert.match(system, /「气与数气」/);
  assert.match(system, /第 1 \/ 5 步「气在哪里」/);
  assert.match(system, /decision 必须为 "none"/);
  assert.match(system, /不能理解成吃东西/);
  assert.match(user, /【学生提问】“为什么这个点是气？”/);
  assert.match(user, /【课程】气与数气 · 第 1\/5 步「气在哪里」/);
  assert.match(user, /学生\/人类/);

  // 教学模型回复跑题到饭桌 → 回退本地固定话术
  const fake = makeFake(async () => ({
    emotion: 'happy', reply: '学完这课你请我吃布丁吧。', decision: 'none'
  }));
  const bad = await fake.svc.chat(lessonBase);
  assert.equal(bad.source, 'fallback');
  assert.equal(bad.decision, 'none');
  assert.doesNotMatch(bad.reply, FOOD_WORDS);
  assert.match(bad.reply, /气|空点/);

  // 非法/缺失 lesson 上下文按普通聊天处理，不崩
  const normal = await fallback.chat({ ...CHAT_BASE, message: '你好', lesson: { mode: true, courseId: 'nope', stepIndex: 0 } });
  assert.equal(normal.decision, 'none');
  assert.ok(normal.reply.length > 0);
});

// ---------------------------------------------------------------------------
// 4. 昵称设置、棋谱字段与 SGF PB/PW
// ---------------------------------------------------------------------------
function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('storage：昵称设置清洗/截断/默认值，并随 getSettings 返回', () => {
  const dir = tempDir('dafeiyu-v06-nick-');
  try {
    const store = new Store({ dir, safeStorage: makeStore('').safeStorage });
    assert.equal(store.getSettings().playerNickname, '你');
    assert.equal(store.getSettings().aiNickname, '大肥鱼');
    store.saveSettings({ playerNickname: '  阿飞  ', aiNickname: '鱼鱼' });
    assert.equal(store.getSettings().playerNickname, '阿飞');
    assert.equal(store.getSettings().aiNickname, '鱼鱼');
    // 超长昵称截断到 12 字（按字符而非字节）
    store.saveSettings({ playerNickname: '一二三四五六七八九十十一十二十三', aiNickname: '🐟'.repeat(20) });
    assert.equal(Array.from(store.getSettings().playerNickname).length, 12);
    assert.equal(Array.from(store.getSettings().aiNickname).length, 12);
    // 空串/控制字符不允许清空已有昵称
    const before = store.getSettings();
    store.saveSettings({ playerNickname: '   ', aiNickname: '\u0000\u0007' });
    assert.equal(store.getSettings().playerNickname, before.playerNickname);
    assert.equal(store.getSettings().aiNickname, before.aiNickname);
    // 重新打开仍持久化
    const again = new Store({ dir });
    assert.equal(again.getSettings().playerNickname, before.playerNickname);
    assert.equal(again.getSettings().aiNickname, before.aiNickname);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('storage/sgf：棋谱可选保存 blackName/whiteName，SGF 读写 PB/PW', () => {
  const dir = tempDir('dafeiyu-v06-rec-');
  try {
    const store = new Store({ dir });
    const saved = store.saveRecord({
      name: '测试', boardSize: 9, moves: [],
      blackName: '  执剑人kl  ', whiteName: '涯ya'
    });
    assert.equal(saved.ok, true);
    assert.equal(saved.record.blackName, '执剑人kl');
    assert.equal(saved.record.whiteName, '涯ya');
    // 无昵称时保持旧形状
    const plain = store.saveRecord({ name: '无昵称', boardSize: 9, moves: [] });
    assert.equal(plain.ok, true);
    assert.equal('blackName' in plain.record, false);
    assert.equal('whiteName' in plain.record, false);
    const long = store.saveRecord({ name: '长名', boardSize: 9, moves: [], blackName: '甲'.repeat(40), whiteName: '  ' });
    assert.equal(long.ok, true);
    assert.equal(Array.from(long.record.blackName).length, 24);
    assert.equal('whiteName' in long.record, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  const parsed = parseSgf('(;GM[1]FF[4]SZ[9]KM[6.5]GN[旧谱]PB[执剑人kl]PW[涯ya];B[aa])');
  assert.equal(parsed.blackName, '执剑人kl');
  assert.equal(parsed.whiteName, '涯ya');
  assert.equal(parseSgf('(;GM[1]SZ[9];B[aa])').blackName, '');
  assert.equal(parseSgf('(;GM[1]SZ[9];B[aa])').whiteName, '');
  const text = toSgf({
    name: '带昵称', boardSize: 9, komi: 7.5,
    blackName: '执剑人kl', whiteName: '涯ya',
    initialStones: [], moves: [{ color: 'B', move: 'A9' }]
  });
  assert.match(text, /PB\[执剑人kl\]/);
  assert.match(text, /PW\[涯ya\]/);
  const round = parseSgf(text);
  assert.equal(round.blackName, '执剑人kl');
  assert.equal(round.whiteName, '涯ya');
  assert.equal(round.boardSize, 9);
  // 未提供昵称时不应输出空 PB/PW
  const plainSgf = toSgf({ name: '无', boardSize: 9, moves: [] });
  assert.doesNotMatch(plainSgf, /PB\[|PW\[/);
});

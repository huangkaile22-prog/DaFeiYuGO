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
test('lessons：课程结构、7 步顺序与动作字段可供扩展', () => {
  const list = Lessons.listCourses();
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'go-basics');
  assert.equal(list[0].title, '围棋规则');
  assert.equal(list[0].stepCount, 7);
  const course = Lessons.getCourse('go-basics');
  assert.deepEqual(course.steps.map((s) => s.id), ['liberties', 'count-liberties', 'escape', 'capture', 'forbidden', 'territory', 'summary']);
  assert.deepEqual(course.steps.map((s) => s.title), ['气', '数气', '被包围时逃跑', '吃子', '禁入点', '围地盘', '本课小结']);
  const step1 = course.steps[0];
  assert.deepEqual(step1.autoMoves, [{ color: 'W', x: 4, y: 4 }]);
  assert.equal(step1.action.type, 'identify');
  assert.equal(step1.action.targets.length, 4);
  assert.equal(course.steps[2].action.type, 'play');
  assert.deepEqual(course.steps[2].action.expectLibertiesAt, [[4, 4]]);
  assert.equal(course.steps[2].action.minLiberties, 2);
  assert.equal(course.steps[3].action.type, 'play');
  assert.deepEqual(course.steps[3].action.expectCaptureAt, [[4, 4]]);
  assert.equal(course.steps[5].action.type, 'identify');
  assert.deepEqual(course.steps[5].action.targets, [[4, 4]]);
  assert.equal(course.steps[6].action, null);
  for (const step of course.steps) {
    assert.ok(Array.isArray(step.teach) && step.teach.length > 0, step.id + ' 应有固定讲解');
    assert.ok(typeof step.explain === 'string' && step.explain.length > 0, step.id + ' 应有固定解释');
  }
  // 上下文可序列化，夹取范围并只暴露必要数据
  const ctx = Lessons.getLessonContext('go-basics', 99, 'done');
  assert.equal(ctx.mode, true);
  assert.equal(ctx.stepIndex, 6);
  assert.equal(ctx.stepTitle, '本课小结');
  assert.equal(ctx.stepCount, 7);
  assert.equal(ctx.phase, 'done');
  assert.equal(Lessons.getLessonContext('missing-course', 0, 'x').courseId, 'go-basics');
});

test('lessons：localTutorReply 只用固定话术，不接饭桌话题', () => {
  const cases = [
    ['为什么这是气？', 'liberties', 'await', /气|空点/],
    ['再讲一遍', 'escape', 'await', /逃跑|打吃|长出去|气/],
    ['吃子是什么意思', 'capture', 'await', /吃子|提子|最后一口气|没气/],
    ['禁入点是什么', 'forbidden', 'await', /禁入点|没气/],
    ['围地盘呢', 'territory', 'await', /地盘|围住|空点/],
    ['点哪里呀', 'count-liberties', 'await', /白子|空点|气/],
    ['谢谢', 'liberties', 'done', /继续|懂了/],
    ['今天晚饭吃什么', 'liberties', 'await', /先|眼前|课|练习|点/],
  ];
  for (const [message, stepId, phase, re] of cases) {
    const stepIndex = Lessons.getCourse('go-basics').steps.findIndex((s) => s.id === stepId);
    const res = Lessons.localTutorReply({ message, courseId: 'go-basics', stepIndex, phase });
    assert.equal(typeof res.reply, 'string');
    assert.ok(res.reply.length > 0);
    assert.match(res.reply, re, message + ' → ' + res.reply);
    assert.doesNotMatch(res.reply, FOOD_WORDS, message + ' 不应提吃饭：' + res.reply);
    assert.ok(['welcome', 'happy', 'smirk', 'coquettish', 'thinking', 'surprised', 'pout', 'holding'].includes(res.emotion));
  }
  // 不存在的课程/脏输入不抛异常
  assert.ok(Lessons.localTutorReply(null).reply.length > 0);
  assert.ok(Lessons.localTutorReply({ message: '？', courseId: 'nope', stepIndex: -4 }).reply.length > 0);
});

test('lessons：GoGame 摆子与互动动作合法（气、逃跑、提子、禁入点/围地盘）', () => {
  const course = Lessons.getCourse('go-basics');
  // 第 1 步：白子自动落在中间，四个点都是气（空点且相邻）
  {
    const step = course.steps[0];
    const g = new GoGame({ size: 9, komi: 7.5, rules: 'chinese', initialStones: step.setup });
    g.turn = 'W';
    const res = g.play(4, 4);
    assert.equal(res.ok, true);
    for (const [x, y] of step.action.targets) {
      assert.equal(g.board[y][x], 0, '气应是空点');
      g.turn = 'B';
      const probe = new GoGame({ size: 9, komi: 7.5, rules: 'chinese', initialStones: step.setup.concat([{ color: 'W', x: 4, y: 4 }]) });
      probe.turn = 'B';
      // 给白子加一个黑子不会取消气；这里只验证目标点在盘内并相邻
      assert.ok(Math.abs(x - 4) + Math.abs(y - 4) === 1);
    }
  }
  // 第 3 步：逃跑后在 (4,4) 的黑子至少有两口气
  {
    const step = course.steps[2];
    const g = new GoGame({ size: 9, komi: 7.5, rules: 'chinese', initialStones: step.setup });
    g.turn = step.userColor;
    const res = g.play(4, 5);
    assert.equal(res.ok, true);
    assert.equal(res.captured.length, 0);
    // 黑棋组 (4,4),(4,5)：气为 (3,5),(5,5),(4,6)，共 3 口
    const libs = new Set();
    for (const [sx, sy] of [[4, 4], [4, 5]]) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = sx + dx, ny = sy + dy;
        if (nx >= 0 && ny >= 0 && nx < 9 && ny < 9 && g.board[ny][nx] === 0) libs.add(nx + ',' + ny);
      }
    }
    assert.ok(libs.size >= step.action.minLiberties);
    assert.equal(g.board[4][4], 1);
    assert.equal(g.board[5][4], 1);
  }
  // 第 4 步：下在 (4,5) 提掉白子 (4,4)
  {
    const step = course.steps[3];
    const g = new GoGame({ size: 9, komi: 7.5, rules: 'chinese', initialStones: step.setup });
    g.turn = step.userColor;
    const res = g.play(4, 5);
    assert.equal(res.ok, true);
    assert.equal(g.board[4][4], 0, '白子应被提掉');
    assert.ok(res.captured.some((c) => c[0] === 4 && c[1] === 4));
  }
  // 第 5 步：中间 (4,4) 确实是黑方禁入点
  {
    const step = course.steps[4];
    const g = new GoGame({ size: 9, komi: 7.5, rules: 'chinese', initialStones: step.setup });
    g.turn = 'B';
    const res = g.play(4, 4);
    assert.equal(res.ok, false, '四周被白子占据且不能提子的点应禁入');
  }
  // 第 6 步：黑棋围住的空点 (4,4) 对白方是禁入点/黑方地盘
  {
    const step = course.steps[5];
    const g = new GoGame({ size: 9, komi: 7.5, rules: 'chinese', initialStones: step.setup });
    g.turn = 'W';
    assert.equal(g.play(4, 4).ok, false);
    const ls = g.localScore();
    assert.ok(ls.blackScore > ls.whiteScore, '黑棋围住的空点应计入黑方');
  }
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
    lesson: { mode: true, courseId: 'go-basics', stepIndex: 0, phase: 'await' }
  };
  const fallback = makeFallback();
  const local = await fallback.chat(lessonBase);
  assert.equal(local.source, 'fallback');
  assert.equal(local.decision, 'none');
  assert.equal(local.reply, Lessons.localTutorReply({ message: '为什么这个点是气？', courseId: 'go-basics', stepIndex: 0, phase: 'await' }).reply);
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
  assert.match(system, /「围棋规则」/);
  assert.match(system, /第 1 \/ 7 步「气」/);
  assert.match(system, /decision 必须为 "none"/);
  assert.match(system, /不能理解成吃东西/);
  assert.match(user, /【学生提问】“为什么这个点是气？”/);
  assert.match(user, /【课程】围棋规则 · 第 1\/7 步「气」/);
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

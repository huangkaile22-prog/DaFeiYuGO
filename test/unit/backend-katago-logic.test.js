'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { KataGoEngine, DIFFICULTY_VISITS, DIFFICULTY_TOP_N } = require('../../src/main/katago');

function makeMessage(root, moveInfos, extra = {}) {
  const rootInfo = {
    winrate: root.winrate === undefined ? 0.6 : root.winrate,
    scoreLead: root.scoreLead === undefined ? 2 : root.scoreLead,
    visits: root.visits === undefined ? 60 : root.visits
  };
  if (root.currentPlayer !== null) rootInfo.currentPlayer = root.currentPlayer === undefined ? 'B' : root.currentPlayer;
  return {
    id: 'fake',
    isDuringSearch: false,
    rootInfo,
    moveInfos: moveInfos.map((m, index) => ({
      move: m.move,
      winrate: m.winrate === undefined ? 0.55 : m.winrate,
      scoreLead: m.scoreLead === undefined ? 1 : m.scoreLead,
      visits: m.visits === undefined ? 10 : m.visits,
      prior: m.prior === undefined ? 0.1 : m.prior,
      order: m.order === undefined ? index : m.order,
      pv: m.pv === undefined ? [m.move, 'D4'] : m.pv
    })),
    ...extra
  };
}

/** 创建一个不启动子进程的引擎：mock _ensureReady / _sendQuery。 */
function makeFakeEngine(responseOrFactory, options = {}) {
  const queries = [];
  const engine = new KataGoEngine({
    runtimeDir: 'Z:\\definitely-not-a-real-katago-runtime',
    random: options.random,
    workDir: 'Z:\\definitely-not-a-real-workdir'
  });
  engine._ensureReady = async () => {};
  engine._sendQuery = async (query) => {
    queries.push(query);
    return typeof responseOrFactory === 'function' ? responseOrFactory(query) : responseOrFactory;
  };
  return { engine, queries };
}

const DEFAULT_MOVES = [
  { move: 'D4', visits: 50, scoreLead: 2.0, winrate: 0.6, order: 0, prior: 0.4, pv: ['D4', 'E5'] },
  { move: 'E5', visits: 20, scoreLead: 1.0, winrate: 0.55, order: 1, prior: 0.3, pv: ['E5'] },
  { move: 'C3', visits: 5, scoreLead: -1.0, winrate: 0.45, order: 2, prior: 0.2, pv: ['C3'] },
  { move: 'F6', visits: 2, scoreLead: -2.0, winrate: 0.4, order: 3, prior: 0.05, pv: ['F6'] },
  { move: 'pass', visits: 8, scoreLead: 0, winrate: 0.5, order: 4, prior: 0.01, pv: ['pass'] }
];

// 6 个非 pass 候选，用于验证 5 档难度候选手数递进（权重分别为 60,30,15,8,4,2）
const STRAT_MOVES = [
  { move: 'D4', visits: 60, scoreLead: 2, winrate: 0.6, order: 0 },
  { move: 'E5', visits: 30, scoreLead: 1.5, winrate: 0.58, order: 1 },
  { move: 'C3', visits: 15, scoreLead: 1, winrate: 0.56, order: 2 },
  { move: 'F6', visits: 8, scoreLead: 0.5, winrate: 0.54, order: 3 },
  { move: 'G7', visits: 4, scoreLead: 0, winrate: 0.52, order: 4 },
  { move: 'H8', visits: 2, scoreLead: -0.5, winrate: 0.5, order: 5 }
];

test('KataGoEngine：5 档难度 → maxVisits 与候选手数映射', () => {
  // v0.7：整体强度向下平移一档；新摸鱼 12/8，新全力仅到旧认真 100/2。
  assert.deepEqual(DIFFICULTY_VISITS, { relaxed: 12, casual: 24, friendly: 38, serious: 60, master: 100 });
  assert.deepEqual(DIFFICULTY_TOP_N, { relaxed: 8, casual: 6, friendly: 5, serious: 3, master: 2 });
  assert.equal(KataGoEngine.RELAXED_TOP_N, 8);
  assert.equal(KataGoEngine.CASUAL_TOP_N, 6);
  assert.equal(KataGoEngine.FRIENDLY_TOP_N, 5);
  assert.equal(KataGoEngine.SERIOUS_TOP_N, 3);
  assert.equal(KataGoEngine.MASTER_TOP_N, 2);
});

test('KataGoEngine：getMove 请求字段（5 档 visits、initialStones、pass 保留、坐标规范化）', async () => {
  for (const [difficulty, visits] of Object.entries(DIFFICULTY_VISITS)) {
    const { engine, queries } = makeFakeEngine(makeMessage({}, DEFAULT_MOVES), { random: () => 0 });
    const res = await engine.getMove({
      boardSize: 13,
      moves: [
        ['B', 'D4'],
        ['W', 'pass'],
        ['B', 'k10']
      ],
      initialStones: [
        ['b', 'g7'],
        ['B', 'c3']
      ],
      komi: 0.5,
      difficulty,
      avoidMoves: [],
      allowPass: false
    });
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.equal(queries.length, 1);
    const q = queries[0];
    assert.equal(q.maxVisits, visits, difficulty);
    assert.equal(q.rules, 'chinese');
    assert.equal(q.boardXSize, 13);
    assert.equal(q.boardYSize, 13);
    assert.equal(q.komi, 0.5);
    assert.deepEqual(q.moves, [
      ['B', 'D4'],
      ['W', 'pass'],
      ['B', 'K10']
    ]);
    assert.deepEqual(q.initialStones, [
      ['B', 'G7'],
      ['B', 'C3']
    ]);
    assert.equal(q.includeOwnership, undefined);
    assert.equal(res.move, 'D4');
    assert.equal(res.moveLoss, 0);
    assert.equal(res.winrateLoss, 0);
  }

  // 缺省参数：boardSize 9、komi 7.5、difficulty relaxed、allowPass 默认 true、无 initialStones 字段
  const { engine, queries } = makeFakeEngine(makeMessage({}, DEFAULT_MOVES));
  const res = await engine.getMove({});
  assert.equal(res.ok, true);
  assert.equal(queries[0].maxVisits, 12);
  assert.equal(queries[0].boardXSize, 9);
  assert.equal(queries[0].boardYSize, 9);
  assert.equal(queries[0].komi, 7.5);
  assert.deepEqual(queries[0].moves, []);
  assert.equal(Object.prototype.hasOwnProperty.call(queries[0], 'initialStones'), false);
  // 空 initialStones 不写入请求
  await engine.getMove({ initialStones: [] });
  assert.equal(Object.prototype.hasOwnProperty.call(queries[1], 'initialStones'), false);
  // 未知难度回退 relaxed
  const unknown = await engine.getMove({ difficulty: 'impossible' });
  assert.equal(unknown.ok, true);
  assert.equal(queries[2].maxVisits, 12);
});

test('KataGoEngine.analyze：默认值、maxVisits 夹取、字段映射、ownership/initialStones 透传', async () => {
  const fakeMsg = makeMessage(
    { winrate: 0.71, scoreLead: 3.25, visits: 20, currentPlayer: 'W' },
    DEFAULT_MOVES,
    { ownership: [0.1, 0.2, 0.3], ownershipStdev: [0.01, 0.02, 0.03] }
  );
  const { engine, queries } = makeFakeEngine(fakeMsg);
  const res = await engine.analyze({
    boardSize: 9,
    moves: [
      ['B', 'd4'],
      ['W', 'PASS']
    ],
    komi: 7.5,
    maxVisits: 20,
    includeOwnership: true
  });
  assert.equal(res.ok, true);
  assert.deepEqual(res.root, { winrate: 0.71, scoreLead: 3.25, visits: 20, currentPlayer: 'W' });
  assert.equal(res.moves.length, 5);
  assert.deepEqual(res.moves[0], {
    move: 'D4',
    winrate: 0.6,
    scoreLead: 2.0,
    visits: 50,
    prior: 0.4,
    order: 0,
    pv: ['D4', 'E5']
  });
  assert.deepEqual(res.moves[4], {
    move: 'pass',
    winrate: 0.5,
    scoreLead: 0,
    visits: 8,
    prior: 0.01,
    order: 4,
    pv: ['pass']
  });
  assert.deepEqual(res.ownership, [0.1, 0.2, 0.3]);
  assert.deepEqual(res.ownershipStdev, [0.01, 0.02, 0.03]);
  assert.equal(queries[0].maxVisits, 20);
  assert.equal(queries[0].includeOwnership, true);
  assert.equal(queries[0].includeOwnershipStdev, true, 'v0.7.2 起形势判断同时请求 ownershipStdev 用于置信度过滤');
  assert.deepEqual(queries[0].moves, [
    ['B', 'D4'],
    ['W', 'pass']
  ]);
  assert.equal(Object.prototype.hasOwnProperty.call(queries[0], 'initialStones'), false);

  // initialStones 透传到 query；maxVisits 缺省 60，过小/过大夹取；无 ownership 时不附加字段
  const { engine: e2, queries: q2 } = makeFakeEngine(fakeMsg);
  await e2.analyze({ boardSize: 9, moves: [] });
  await e2.analyze({ boardSize: 9, moves: [], maxVisits: 0, initialStones: [['B', 'G7'], ['B', 'C3']] });
  await e2.analyze({ boardSize: 9, moves: [], maxVisits: 999999 });
  assert.deepEqual(
    q2.map((q) => q.maxVisits),
    [60, 1, 500]
  );
  assert.equal(q2[0].includeOwnership, undefined);
  assert.equal(q2[0].includeOwnershipStdev, undefined, '不请求形势判断时不附加 stdev 字段');
  assert.equal(Object.prototype.hasOwnProperty.call(q2[0], 'initialStones'), false);
  assert.deepEqual(q2[1].initialStones, [
    ['B', 'G7'],
    ['B', 'C3']
  ]);
  assert.equal(Object.prototype.hasOwnProperty.call(await e2.analyze({ boardSize: 9, moves: [] }), 'ownership'), false);

  // 引擎未返回 currentPlayer 时：普通局按手数奇偶；有让子初始子时白先
  const noPlayerMsg = { rootInfo: { winrate: 0.5, scoreLead: 0, visits: 20 }, moveInfos: [] };
  {
    const { engine: e3 } = makeFakeEngine(noPlayerMsg);
    const r = await e3.analyze({ boardSize: 9, moves: [] });
    assert.equal(r.root.currentPlayer, 'B');
    const r2 = await e3.analyze({ boardSize: 9, moves: [], initialStones: [['B', 'G7'], ['B', 'C3']] });
    assert.equal(r2.root.currentPlayer, 'W');
    const r3 = await e3.analyze({ boardSize: 9, moves: [['W', 'E5']], initialStones: [['B', 'G7'], ['B', 'C3']] });
    assert.equal(r3.root.currentPlayer, 'B');
  }

  // 非法输入不抛异常，返回 {ok:false,error}
  const badInputs = [
    { boardSize: 1, moves: [] },
    { boardSize: 20, moves: [] },
    { boardSize: 'nine', moves: [] },
    { boardSize: 9, moves: 'D4' },
    { boardSize: 9, moves: [['B']] },
    { boardSize: 9, moves: [['X', 'D4']] },
    { boardSize: 9, moves: [['B', 'I5']] },
    { boardSize: 9, moves: [['B', 'J10']] },
    { boardSize: 9, moves: [['B', 'D4x']] },
    { boardSize: 9, initialStones: 'G7' },
    { boardSize: 9, initialStones: [['B']] },
    { boardSize: 9, initialStones: [['X', 'G7']] },
    { boardSize: 9, initialStones: [['B', 'I5']] },
    { boardSize: 9, initialStones: [['B', 'pass']] },
    { boardSize: 9, initialStones: [['B', 'G7'], ['B', 'G7']] }
  ];
  for (const input of badInputs) {
    const r = await engine.analyze(input);
    assert.equal(r.ok, false, JSON.stringify(input));
    assert.equal(typeof r.error, 'string');
    assert.ok(r.error.length > 0);
    const r2 = await engine.getMove(input);
    assert.equal(r2.ok, false, JSON.stringify(input));
  }
  // 引擎请求抛错 → {ok:false,error}
  const { engine: e4 } = makeFakeEngine(() => {
    throw new Error('KataGo 分析失败：bad moves');
  });
  const r4 = await e4.analyze({ boardSize: 9, moves: [] });
  assert.equal(r4.ok, false);
  assert.match(r4.error, /bad moves/);
  const r5 = await e4.getMove({ boardSize: 9, moves: [] });
  assert.equal(r5.ok, false);
  assert.match(r5.error, /bad moves/);
});

test('KataGoEngine.getMove：5 档难度候选手数递进（v0.7 relaxed8→casual6→friendly5→serious3→master2）', async () => {
  const random = () => 0.999;
  const expectations = [
    ['relaxed', 'H8'], // top8（现有 6 个都入池），总权重 119 → 第 6 个
    ['casual', 'H8'], // top6，总权重 119 → 第 6 个
    ['friendly', 'G7'], // top5，总权重 117 → 第 5 个
    ['serious', 'C3'], // top3，总权重 105 → 第 3 个
    ['master', 'E5'] // top2，总权重 90 → 第 2 个（不再保证最优）
  ];
  for (const [difficulty, expected] of expectations) {
    const { engine } = makeFakeEngine(makeMessage({ winrate: 0.6, scoreLead: 2, visits: 160 }, STRAT_MOVES), { random });
    const res = await engine.getMove({ difficulty });
    assert.equal(res.ok, true);
    assert.equal(res.move, expected, difficulty);
    assert.equal(res.selected.move, expected);
  }
  // 随机源为 0 时 5 档都取访问数最高的 D4
  for (const difficulty of Object.keys(DIFFICULTY_VISITS)) {
    const { engine } = makeFakeEngine(makeMessage({ winrate: 0.6, scoreLead: 2, visits: 160 }, STRAT_MOVES), { random: () => 0 });
    const res = await engine.getMove({ difficulty });
    assert.equal(res.move, 'D4', difficulty);
    assert.equal(res.moveLoss, 0);
    assert.equal(res.winrateLoss, 0);
  }
  // 权重随访问数：friendly（top5，总权重 117）random=0.5 → target=58.5 → D4（累计 60）
  {
    const { engine } = makeFakeEngine(makeMessage({ winrate: 0.6, scoreLead: 2, visits: 160 }, STRAT_MOVES), { random: () => 0.5 });
    assert.equal((await engine.getMove({ difficulty: 'friendly' })).move, 'D4');
  }
  {
    // friendly random=0.6 → 63 > 60 → E5
    const { engine } = makeFakeEngine(makeMessage({ winrate: 0.6, scoreLead: 2, visits: 160 }, STRAT_MOVES), { random: () => 0.6 });
    assert.equal((await engine.getMove({ difficulty: 'friendly' })).move, 'E5');
  }
  {
    // friendly random=0.9 → target=105.3 → F6（累计 113；C3 累计只到 105）
    const { engine } = makeFakeEngine(makeMessage({ winrate: 0.6, scoreLead: 2, visits: 160 }, STRAT_MOVES), { random: () => 0.9 });
    assert.equal((await engine.getMove({ difficulty: 'friendly' })).move, 'F6');
  }
});

test('KataGoEngine.getMove：避免选出过于离谱的着法（与 root 差距过大的候选被过滤）', async () => {
  const moves = [
    { move: 'D4', visits: 60, scoreLead: 2, winrate: 0.6, order: 0 },
    { move: 'E5', visits: 30, scoreLead: -10, winrate: 0.2, order: 1 }, // 胜率差 0.4 / 目数差 12 → 离谱
    { move: 'F6', visits: 10, scoreLead: 1.5, winrate: 0.58, order: 2 }
  ];
  for (const difficulty of ['relaxed', 'casual', 'friendly', 'serious', 'master']) {
    const { engine } = makeFakeEngine(makeMessage({ winrate: 0.6, scoreLead: 2, visits: 120 }, moves), {
      random: () => 0.999
    });
    const res = await engine.getMove({ difficulty });
    assert.equal(res.ok, true);
    assert.notEqual(res.move, 'E5', `${difficulty} 不应选出离谱的 E5`);
    const pool = ['D4', 'F6'];
    assert.ok(pool.includes(res.move), `${difficulty} → ${res.move}`);
  }
  // 若全部候选都超限，则退回原始候选，仍返回一手棋而不是报错
  const allBad = [
    { move: 'D4', visits: 60, scoreLead: -20, winrate: 0.1, order: 0 },
    { move: 'E5', visits: 30, scoreLead: -25, winrate: 0.05, order: 1 }
  ];
  {
    const { engine } = makeFakeEngine(makeMessage({ winrate: 0.6, scoreLead: 2, visits: 120 }, allBad), { random: () => 0 });
    const res = await engine.getMove({ difficulty: 'master' });
    assert.equal(res.ok, true);
    assert.equal(res.move, 'D4');
  }
});

test('KataGoEngine.getMove：moveLoss / winrateLoss 计算公式（root 视角）', async () => {
  const { engine } = makeFakeEngine(
    makeMessage(
      { winrate: 0.7, scoreLead: 5, visits: 60 },
      [
        { move: 'D4', visits: 40, scoreLead: 5.5, winrate: 0.72, order: 0 },
        { move: 'E5', visits: 15, scoreLead: 2.0, winrate: 0.6, order: 1 },
        { move: 'C3', visits: 5, scoreLead: 7.0, winrate: 0.75, order: 2 }
      ]
    ),
    { random: () => 0.99 }
  );
  // friendly（top3）random 0.99 → C3（权重 40,15,5，total 60，target 59.4 命中 C3）
  const res = await engine.getMove({ difficulty: 'friendly' });
  assert.equal(res.move, 'C3');
  // 优于 root 的候选：loss 必须被 max(0, ...) 截为 0
  assert.equal(res.moveLoss, 0);
  assert.equal(res.winrateLoss, 0);

  // 选到 E5 时：scoreLead 5-2=3；winrate 0.7-0.6≈0.1
  const { engine: e2 } = makeFakeEngine(
    makeMessage(
      { winrate: 0.7, scoreLead: 5, visits: 60 },
      [
        { move: 'D4', visits: 40, scoreLead: 5.5, winrate: 0.72, order: 0 },
        { move: 'E5', visits: 15, scoreLead: 2.0, winrate: 0.6, order: 1 }
      ]
    ),
    { random: () => 0.99 }
  );
  const r2 = await e2.getMove({ difficulty: 'friendly' });
  assert.equal(r2.move, 'E5');
  assert.ok(Math.abs(r2.moveLoss - 3) < 1e-9);
  assert.ok(Math.abs(r2.winrateLoss - 0.1) < 1e-9);
});

test('KataGoEngine.getMove：avoidMoves（大小写不敏感）、pass 只在别无选择时选、allowPass=false 排除 pass', async () => {
  {
    const { engine } = makeFakeEngine(makeMessage({}, DEFAULT_MOVES), { random: () => 0 });
    const res = await engine.getMove({ difficulty: 'serious', avoidMoves: ['d4'], allowPass: false });
    assert.equal(res.ok, true);
    assert.equal(res.move, 'E5');
    assert.ok(res.moveLoss > 0);
  }
  // 即使 pass 访问数最高也不会主动选 pass
  {
    const moves = [
      { move: 'pass', visits: 100, scoreLead: 5, winrate: 0.8, order: 0 },
      { move: 'D4', visits: 5, scoreLead: 4, winrate: 0.7, order: 1 }
    ];
    const { engine } = makeFakeEngine(makeMessage({ winrate: 0.8, scoreLead: 5 }, moves));
    const res = await engine.getMove({ difficulty: 'master', allowPass: true });
    assert.equal(res.move, 'D4');
    assert.equal(res.selected.move, 'D4');
  }
  // 只有 pass 可选（allowPass 默认 true）→ 返回 pass，selected=null，loss 用 pass 信息计算
  {
    const moves = [{ move: 'pass', visits: 30, scoreLead: 1, winrate: 0.5, order: 0 }];
    const { engine } = makeFakeEngine(makeMessage({ winrate: 0.7, scoreLead: 4 }, moves));
    const res = await engine.getMove({ difficulty: 'relaxed' });
    assert.equal(res.ok, true);
    assert.equal(res.move, 'pass');
    assert.equal(res.selected, null);
    assert.ok(Math.abs(res.moveLoss - 3) < 1e-9);
    assert.ok(Math.abs(res.winrateLoss - 0.2) < 1e-9);
    assert.equal(res.analysis.moves.length, 1);
  }
  // 只有 pass 可选但 allowPass=false → 报错
  {
    const moves = [{ move: 'pass', visits: 30, scoreLead: 1, winrate: 0.5, order: 0 }];
    const { engine } = makeFakeEngine(makeMessage({}, moves));
    const res = await engine.getMove({ difficulty: 'friendly', allowPass: false });
    assert.equal(res.ok, false);
    assert.match(res.error, /没有可选/);
  }
  // 非 pass 被 avoidMoves 全部排除、剩下 pass 且 allowPass=true → 选 pass
  {
    const moves = [
      { move: 'D4', visits: 50, order: 0 },
      { move: 'pass', visits: 5, order: 1 }
    ];
    const { engine } = makeFakeEngine(makeMessage({}, moves));
    const res = await engine.getMove({ difficulty: 'serious', avoidMoves: ['D4', 'e5'], allowPass: true });
    assert.equal(res.ok, true);
    assert.equal(res.move, 'pass');
    assert.equal(res.selected, null);
  }
  // pass 也被 avoidMoves 排除 → 没有候选
  {
    const moves = [
      { move: 'D4', visits: 50, order: 0 },
      { move: 'pass', visits: 5, order: 1 }
    ];
    const { engine } = makeFakeEngine(makeMessage({}, moves));
    const res = await engine.getMove({ difficulty: 'serious', avoidMoves: ['D4', 'PASS'], allowPass: true });
    assert.equal(res.ok, false);
  }
  // 全部候选 visits=0 时回退，不崩
  {
    const moves = [
      { move: 'D4', visits: 0, order: 0 },
      { move: 'E5', visits: 0, order: 1 }
    ];
    const { engine } = makeFakeEngine(makeMessage({}, moves));
    const res = await engine.getMove({ difficulty: 'master' });
    assert.equal(res.ok, true);
    assert.ok(['D4', 'E5'].includes(res.move));
  }
});

test('KataGoEngine：getStatus 初始状态、文件缺失时 start 失败且可再次尝试', async () => {
  const engine = new KataGoEngine({
    runtimeDir: 'Z:\\definitely-not-a-real-katago-runtime',
    workDir: 'Z:\\definitely-not-a-real-workdir'
  });
  const status = engine.getStatus();
  assert.deepEqual(status, {
    ready: false,
    status: 'idle',
    message: '引擎尚未启动',
    backend: 'Eigen (CPU)',
    model: 'b10c128'
  });
  const events = [];
  engine.on('status', (s) => events.push(s.status));
  let errorCount = 0;
  engine.on('error', () => errorCount++);
  await assert.rejects(() => engine.start(), /找不到|KataGo/);
  assert.equal(engine.ready, false);
  assert.equal(engine.status, 'error');
  assert.ok(events.includes('starting'));
  assert.equal(events[events.length - 1], 'error');
  assert.equal(errorCount, 1);
  await assert.rejects(() => engine.start(), /找不到|KataGo/);
  assert.equal(events.includes('restarting'), true);
  assert.equal(engine.status, 'error');
  const res = await engine.analyze({ boardSize: 9, moves: [] });
  assert.equal(res.ok, false);
  assert.equal(typeof res.error, 'string');
  await engine.stop();
  assert.equal(engine.status, 'idle');
  assert.equal(engine.ready, false);
});

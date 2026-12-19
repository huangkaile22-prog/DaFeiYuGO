'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { GoGame } = require('../../src/main/go-engine');
const { KataGoEngine } = require('../../src/main/katago');
const { snapshot, present } = require('../../src/renderer/kata-position');

function fixture() {
  const game = new GoGame({ size: 9, komi: 7.5 });
  game.play(2, 2);
  const reply = { turnNumber: 1, rootInfo: { currentPlayer: 'W', scoreLead: 3.25, visits: 162 },
    ownership: Array(81).fill(0) };
  let query;
  const engine = new KataGoEngine({ runtimeDir: __dirname });
  engine._ensureReady = async () => {};
  engine._sendQuery = async req => { query = req; return reply; };
  const judge = () => engine.judgePosition(snapshot(game));
  return { game, judge, reply, query: () => query };
}

test('白行棋时仍使用黑方视角，分差直接取 scoreLead，不叠加贴目或提子', async () => {
  const f = fixture();
  f.game.captures.B = 12;
  const result = await f.judge();
  assert.equal(result.blackLead, 3.25);
  assert.equal(f.query().overrideSettings.reportAnalysisWinratesAs, 'BLACK');
  assert.equal(f.query().komi, 7.5);
  assert.equal(f.query().includeOwnership, true);
  assert.deepEqual(f.query().moves, [['B', 'C7']]);
  const view = present(result, f.game);
  assert.equal(view.body, '黑棋预计领先 3.3 目');
  assert.equal(view.detail, '未贴目盘面 黑 +10.8 目 · 已计贴目 7.5 目 · 轮到白棋');
});

test('归属按点呈现，邻点和方块数量不改变预测目差', async () => {
  const f = fixture();
  f.reply.rootInfo.scoreLead = -2.51;
  f.reply.ownership[0] = 0.3;
  f.reply.ownership[20] = 0.95;
  f.reply.ownership[80] = -0.8;
  const view = present(await f.judge(), f.game);
  assert.equal(view.body, '白棋预计领先 2.5 目');
  assert.deepEqual(view.marks[0], { side: 'b', opacity: 0.09 });
  assert.equal(view.marks[20], null);
  assert.deepEqual(view.marks[80], { side: 'w', opacity: 0.64 });
});

test('空盘仍请求引擎，隐藏空盘标记，四舍五入为零时不指定领先方', async () => {
  const f = fixture();
  f.game.undo(1);
  f.reply.turnNumber = 0;
  Object.assign(f.reply.rootInfo, { scoreLead: -0.01, currentPlayer: 'B' });
  f.reply.ownership.fill(0.6);
  const view = present(await f.judge(), f.game);
  assert.equal(view.visits, 162);
  assert.equal(view.body, '预计双方持平');
  assert.deepEqual(view.marks, []);
});

test('让子局初始行棋方与实际贴目传入引擎', async () => {
  const f = fixture();
  f.game.undo(1);
  f.game.initialStones = [{ color: 'B', x: 2, y: 2 }, { color: 'B', x: 6, y: 6 }];
  f.game.turn = 'W';
  f.game.komi = 0.5;
  f.reply.turnNumber = 0;
  assert.ok((await f.judge()).ok);
  assert.equal(f.query().initialPlayer, 'W');
  assert.deepEqual(f.query().initialStones, [['B', 'C7'], ['B', 'G3']]);
  assert.equal(f.query().komi, 0.5);
});

test('拒绝手数、行棋方不一致的分析', async () => {
  const f = fixture();
  f.reply.turnNumber = 0;
  assert.equal((await f.judge()).ok, false);
  f.reply.turnNumber = 1;
  f.reply.rootInfo.currentPlayer = 'B';
  assert.equal((await f.judge()).ok, false);
});

test('缺失分差、异常数值及残缺归属图均报错，避免伪造零目', async () => {
  const f = fixture();
  delete f.reply.rootInfo.scoreLead;
  assert.equal((await f.judge()).ok, false);
  f.reply.rootInfo.scoreLead = 0;
  f.reply.ownership[40] = NaN;
  assert.equal((await f.judge()).ok, false);
  f.reply.ownership = [0];
  assert.equal((await f.judge()).ok, false);
});

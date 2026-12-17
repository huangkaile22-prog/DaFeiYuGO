'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { GoGame } = require('../../src/main/go-engine');

function emptyBoard(size) {
  return Array.from({ length: size }, () => new Array(size).fill(0));
}

test('GoGame: 初始状态与默认参数', () => {
  const g = new GoGame();
  assert.equal(g.size, 9);
  assert.equal(g.komi, 7.5);
  assert.equal(g.rules, 'chinese');
  assert.deepEqual(g.board, emptyBoard(9));
  assert.equal(g.turn, 'B');
  assert.deepEqual(g.captures, { B: 0, W: 0 });
  assert.equal(g.passes, 0);
  assert.equal(g.moveNumber, 0);
  assert.deepEqual(g.history, []);
  assert.equal(g.result, null);
  assert.equal(new GoGame({ size: 13, komi: 0.5, rules: 'chinese' }).size, 13);
  assert.equal(new GoGame({ size: 19 }).board.length, 19);
  assert.equal(new GoGame({ size: 1 }).size, 9); // 非法大小回退默认
  assert.equal(new GoGame({ size: 25 }).size, 9);
});

test('GTP 坐标：列跳过 I，行自下而上，边界与非法输入', () => {
  assert.equal(GoGame.colsFor(9), 'ABCDEFGHJ');
  assert.equal(GoGame.colsFor(19), 'ABCDEFGHJKLMNOPQRST');
  assert.equal(GoGame.colsFor(13), 'ABCDEFGHJKLMN');
  assert.equal(GoGame.coordsToGtp(3, 5, 9), 'D4');
  assert.equal(GoGame.coordsToGtp(0, 0, 9), 'A9');
  assert.equal(GoGame.coordsToGtp(8, 8, 9), 'J1');
  assert.equal(GoGame.coordsToGtp(7, 0, 9), 'H9');
  assert.equal(GoGame.coordsToGtp(8, 0, 19), 'J19');
  assert.equal(GoGame.coordsToGtp(18, 18, 19), 'T1');
  assert.equal(GoGame.coordsToGtp(9, 0, 9), null);
  assert.equal(GoGame.coordsToGtp(-1, 0, 9), null);
  assert.equal(GoGame.coordsToGtp(0, 9, 9), null);
  assert.equal(GoGame.coordsToGtp(0, 0, 20), null);

  assert.deepEqual(GoGame.gtpToCoords('D4', 9), { x: 3, y: 5 });
  assert.deepEqual(GoGame.gtpToCoords('J9', 9), { x: 8, y: 0 });
  assert.deepEqual(GoGame.gtpToCoords('A1', 9), { x: 0, y: 8 });
  assert.deepEqual(GoGame.gtpToCoords('T1', 19), { x: 18, y: 18 });
  assert.deepEqual(GoGame.gtpToCoords('d4', 9), { x: 3, y: 5 });
  assert.equal(GoGame.gtpToCoords('pass', 9), null);
  assert.equal(GoGame.gtpToCoords('PASS', 9), null);
  assert.equal(GoGame.gtpToCoords('I5', 9), null); // I 列不存在
  assert.equal(GoGame.gtpToCoords('D10', 9), null);
  assert.equal(GoGame.gtpToCoords('D0', 9), null);
  assert.equal(GoGame.gtpToCoords('K5', 9), null);
  assert.equal(GoGame.gtpToCoords('', 9), null);
  assert.equal(GoGame.gtpToCoords('D4x', 9), null);
  assert.equal(GoGame.gtpToCoords(null, 9), null);

  // 9 路全部坐标往返一致
  for (let y = 0; y < 9; y++) {
    for (let x = 0; x < 9; x++) {
      const gtp = GoGame.coordsToGtp(x, y, 9);
      assert.deepEqual(GoGame.gtpToCoords(gtp, 9), { x, y });
    }
  }
});

test('落子：成功结果、轮次、历史、非法落子不改变状态', () => {
  const g = new GoGame();
  assert.equal(g.legal(2, 2), true);
  assert.equal(g.whyIllegal(2, 2), null);
  const res = g.play(2, 2);
  assert.deepEqual(res, { ok: true, color: 'B', move: 'C7', captured: [] });
  assert.equal(g.board[2][2], 1);
  assert.equal(g.turn, 'W');
  assert.equal(g.moveNumber, 1);
  assert.equal(g.history.length, 1);
  assert.deepEqual(g.history[0], { color: 'B', move: 'C7', x: 2, y: 2, captured: [] });

  const occupied = g.play(2, 2);
  assert.equal(occupied.ok, false);
  assert.equal(occupied.error, 'occupied');
  assert.equal(occupied.message, '这里已经有棋子');
  assert.equal(g.whyIllegal(2, 2), '这里已经有棋子');
  assert.equal(g.legal(2, 2), false);
  assert.equal(g.turn, 'W');
  assert.equal(g.moveNumber, 1);

  for (const [x, y] of [[-1, 0], [9, 0], [0, 9], [1.5, 2], [NaN, 0]]) {
    const r = g.play(x, y);
    assert.equal(r.ok, false);
    assert.equal(r.error, 'out_of_range');
    assert.equal(g.whyIllegal(x, y), '超出棋盘范围');
    assert.equal(g.turn, 'W');
    assert.equal(g.moveNumber, 1);
  }

  const w = g.play(3, 3);
  assert.equal(w.ok, true);
  assert.equal(w.color, 'W');
  assert.equal(w.move, 'D6');
  assert.equal(g.board[3][3], 2);
  assert.equal(g.turn, 'B');
  assert.equal(g.moveNumber, 2);
});

test('提子：单子与多子，captures 统计与 captured 坐标', () => {
  const g = new GoGame();
  assert.equal(g.play(0, 0).ok, true); // B A9
  assert.equal(g.play(0, 1).ok, true); // W A8
  assert.equal(g.play(5, 5).ok, true); // B F4
  const cap = g.play(1, 0); // W B9 提掉 B A9
  assert.equal(cap.ok, true);
  assert.equal(cap.color, 'W');
  assert.equal(cap.move, 'B9');
  assert.deepEqual(cap.captured, [[0, 0]]);
  assert.equal(g.board[0][0], 0);
  assert.equal(g.board[1][0], 2);
  assert.deepEqual(g.captures, { B: 0, W: 1 });
  assert.deepEqual(g.history[3].captured, [[0, 0]]);
  assert.equal(g.turn, 'B');

  const g2 = new GoGame();
  // B: (0,1) (1,1) (2,0) 围住 W: (0,0) (1,0)
  assert.equal(g2.play(0, 1).ok, true);
  assert.equal(g2.play(0, 0).ok, true);
  assert.equal(g2.play(1, 1).ok, true);
  assert.equal(g2.play(1, 0).ok, true);
  const r = g2.play(2, 0);
  assert.equal(r.ok, true);
  assert.deepEqual(r.captured, [[0, 0], [1, 0]]);
  assert.equal(g2.board[0][0], 0);
  assert.equal(g2.board[0][1], 0);
  assert.equal(g2.captures.B, 2);
  assert.equal(g2.captures.W, 0);
  assert.deepEqual(g2.history[g2.history.length - 1].captured, [[0, 0], [1, 0]]);
});

test('禁自杀：单子自杀、多子自杀均非法；先提对方再检查己方气（不是自杀）', () => {
  const g = new GoGame();
  assert.equal(g.play(0, 1).ok, true); // B A8
  assert.equal(g.play(5, 5).ok, true); // W F4
  assert.equal(g.play(1, 0).ok, true); // B B9
  const before = g.board.map((r) => r.slice());
  const suicide = g.play(0, 0); // W A9：被 B 围住，提不到子
  assert.equal(suicide.ok, false);
  assert.equal(suicide.error, 'suicide');
  assert.equal(suicide.message, '不能自杀');
  assert.equal(g.whyIllegal(0, 0), '不能自杀');
  assert.deepEqual(g.board, before);
  assert.equal(g.turn, 'W');
  assert.equal(g.moveNumber, 3);

  // 多子自杀：W(0,0) 只有 (1,0) 一气，W 填 (1,0) 后整块无气
  const g2 = new GoGame();
  assert.equal(g2.play(0, 1).ok, true); // B A8
  assert.equal(g2.play(0, 0).ok, true); // W A9
  assert.equal(g2.play(2, 0).ok, true); // B C9
  assert.equal(g2.play(5, 5).ok, true); // W F4
  assert.equal(g2.play(1, 1).ok, true); // B B8
  assert.equal(g2.turn, 'W');
  const before2 = g2.board.map((r) => r.slice());
  const s2 = g2.play(1, 0); // W B9 连接 W A9，全块无气
  assert.equal(s2.ok, false);
  assert.equal(s2.error, 'suicide');
  assert.deepEqual(g2.board, before2);
  assert.equal(g2.turn, 'W');
  assert.equal(g2.moveNumber, 5);

  // 先提对方：黑 A9 只剩 (1,0) 一气，白下 (1,0) 提掉黑 A9 后获得气，合法
  const g3 = new GoGame();
  assert.equal(g3.play(0, 0).ok, true); // B A9
  assert.equal(g3.play(5, 5).ok, true); // W F4
  assert.equal(g3.play(1, 1).ok, true); // B B8
  assert.equal(g3.play(5, 6).ok, true); // W F3
  assert.equal(g3.play(2, 0).ok, true); // B C9
  assert.equal(g3.play(5, 7).ok, true); // W F2
  assert.equal(g3.play(4, 4).ok, true); // B E5
  assert.equal(g3.play(0, 1).ok, true); // W A8
  assert.equal(g3.turn, 'B');
  assert.equal(g3.play(3, 3).ok, true); // B D6，轮到白
  const cap = g3.play(1, 0); // W B9：提 B A9
  assert.equal(cap.ok, true);
  assert.deepEqual(cap.captured, [[0, 0]]);
  assert.equal(g3.board[0][0], 0);
  assert.equal(g3.board[0][1], 2);
  assert.equal(g3.board[0][2], 1);
  assert.equal(g3.captures.W, 1);
});

test('位置超级劫：打劫后立即回提非法；停一手/找劫材后可回提', () => {
  const g = new GoGame({ size: 5 });
  // 构造劫形：中心白子 B4 (1,1) 只有 B3 (1,2) 一气
  const setup = [
    [1, 0], // B B5
    [1, 1], // W B4
    [0, 1], // B A4
    [0, 2], // W A3
    [2, 1], // B C4
    [2, 2], // W C3
    [4, 4], // B E1
    [1, 3] // W B2
  ];
  for (const [x, y] of setup) {
    const r = g.play(x, y);
    assert.equal(r.ok, true, `setup 落子 (${x},${y}) 失败：${r.message}`);
  }
  assert.equal(g.turn, 'B');
  assert.equal(g.whyIllegal(1, 1), '这里已经有棋子');

  // 黑提劫：B3 (1,2) 提掉白 B4
  const take = g.play(1, 2);
  assert.equal(take.ok, true);
  assert.deepEqual(take.captured, [[1, 1]]);
  assert.equal(g.board[1][1], 0);
  assert.equal(g.board[2][1], 1);
  assert.equal(g.captures.B, 1);
  assert.equal(g.turn, 'W');

  // 白立即回提 (1,1)：全局同形再现 → 非法
  const snapshot = g.board.map((r) => r.slice());
  const retake = g.play(1, 1);
  assert.equal(retake.ok, false);
  assert.equal(retake.error, 'superko');
  assert.equal(retake.message, '不能全局同形再现');
  assert.equal(g.whyIllegal(1, 1), '不能全局同形再现');
  assert.equal(g.legal(1, 1), false);
  assert.deepEqual(g.board, snapshot);
  assert.equal(g.turn, 'W');
  assert.equal(g.moveNumber, 9);
  assert.deepEqual(g.captures, { B: 1, W: 0 });

  // 白找劫材 (3,3)，黑应一手 (4,0)，白再回提合法（局面已不同）
  assert.equal(g.play(3, 3).ok, true);
  assert.equal(g.play(4, 0).ok, true);
  assert.equal(g.turn, 'W');
  const retake2 = g.play(1, 1);
  assert.equal(retake2.ok, true);
  assert.deepEqual(retake2.captured, [[1, 2]]);
  assert.equal(g.board[1][1], 2);
  assert.equal(g.board[2][1], 0);
  assert.equal(g.captures.W, 1);
  assert.equal(g.turn, 'B');
});

test('pass：连续两次停一手终局（本地计分），落子清空 passes，终局后禁止操作', () => {
  const g = new GoGame();
  const p1 = g.pass();
  assert.deepEqual(p1, { ok: true, move: 'pass' });
  assert.equal(g.turn, 'W');
  assert.equal(g.passes, 1);
  assert.equal(g.moveNumber, 1);
  assert.deepEqual(g.history[0], { color: 'B', move: 'pass', x: null, y: null, captured: [] });
  assert.equal(g.result, null);
  assert.deepEqual(g.gtpMoves(), [['B', 'pass']]);

  // 停一手后落子会清空连续停手计数
  const g2 = new GoGame();
  g2.pass();
  g2.play(4, 4);
  assert.equal(g2.passes, 0);
  assert.equal(g2.moveNumber, 2);
  assert.equal(g2.history[1].move, 'E5');

  const p2 = g.pass();
  assert.equal(p2.ok, true);
  assert.equal(g.passes, 2);
  assert.equal(g.turn, 'B'); // 又轮到黑
  assert.ok(g.result);
  assert.equal(g.result.reason, 'two_pass');
  assert.equal(g.result.winner, 'W');
  assert.equal(g.result.blackScore, 0);
  assert.equal(g.result.whiteScore, 7.5);
  assert.equal(g.result.margin, 7.5);
  assert.deepEqual(g.gtpMoves(), [['B', 'pass'], ['W', 'pass']]);

  const afterPlay = g.play(4, 4);
  assert.equal(afterPlay.ok, false);
  assert.equal(afterPlay.error, 'game_over');
  assert.equal(afterPlay.message, '对局已经结束');
  const afterPass = g.pass();
  assert.equal(afterPass.ok, false);
  assert.equal(afterPass.error, 'game_over');
  assert.equal(g.legal(4, 4), false);
  assert.equal(g.whyIllegal(4, 4), '对局已经结束');
  assert.equal(g.moveNumber, 2);
});

test('localScore：面积计分（仅邻一方为空地，双方都邻为中立，白方加贴目）', () => {
  const g = new GoGame({ size: 9 });
  g.play(0, 0); // 黑 A9，其余全空：所有空点都只邻黑 → 黑地 80
  const s = g.localScore();
  assert.equal(s.blackStones, 1);
  assert.equal(s.whiteStones, 0);
  assert.equal(s.blackTerritory, 80);
  assert.equal(s.whiteTerritory, 0);
  assert.equal(s.komi, 7.5);
  assert.equal(s.blackScore, 81);
  assert.equal(s.whiteScore, 7.5);
  assert.equal(s.winner, 'B');
  assert.equal(s.margin, 73.5);

  const g2 = new GoGame({ size: 5 });
  g2.play(0, 0); // B
  g2.play(4, 4); // W：其余空区同时接触黑白 → 中立
  const s2 = g2.localScore();
  assert.equal(s2.blackStones, 1);
  assert.equal(s2.whiteStones, 1);
  assert.equal(s2.blackTerritory, 0);
  assert.equal(s2.whiteTerritory, 0);
  assert.equal(s2.blackScore, 1);
  assert.equal(s2.whiteScore, 8.5);
  assert.equal(s2.winner, 'W');
  assert.equal(s2.margin, 7.5);

  // 空盘：白胜 7.5
  const s3 = new GoGame({ size: 9 }).localScore();
  assert.equal(s3.blackScore, 0);
  assert.equal(s3.whiteScore, 7.5);
  assert.equal(s3.winner, 'W');
  assert.equal(s3.margin, 7.5);

  // 黑占整列 x=2（C 列），白占整列 x=0（A 列）：x=1 两侧都邻 → 中立；x=3,4 只邻黑 → 黑地 10
  const moves = [
    ['B', 'C5'],
    ['W', 'A5'],
    ['B', 'C4'],
    ['W', 'A4'],
    ['B', 'C3'],
    ['W', 'A3'],
    ['B', 'C2'],
    ['W', 'A2'],
    ['B', 'C1'],
    ['W', 'A1']
  ];
  const g5 = GoGame.fromJSON({ size: 5, komi: 0.5, rules: 'chinese', history: moves, result: null });
  const s5 = g5.localScore();
  assert.equal(s5.blackStones, 5);
  assert.equal(s5.whiteStones, 5);
  assert.equal(s5.blackTerritory, 10);
  assert.equal(s5.whiteTerritory, 0);
  assert.equal(s5.blackScore, 15);
  assert.equal(s5.whiteScore, 5.5);
  assert.equal(s5.winner, 'B');
  assert.equal(s5.margin, 9.5);
});

test('undo：重放历史，恢复提子/轮次/气，清除 result 与 passes', () => {
  const g = new GoGame();
  const moves = [
    [0, 0], // B A9
    [0, 1], // W A8
    [5, 5], // B F4
    [1, 0] // W B9 提 B A9
  ];
  for (const [x, y] of moves) assert.equal(g.play(x, y).ok, true);
  assert.deepEqual(g.captures, { B: 0, W: 1 });
  assert.equal(g.turn, 'B');

  const u = g.undo(1);
  assert.equal(u.ok, true);
  assert.equal(u.undone, 1);
  assert.equal(g.history.length, 3);
  assert.equal(g.moveNumber, 3);
  assert.equal(g.board[0][0], 1); // 黑 A9 恢复
  assert.equal(g.board[0][1], 0); // 白 B9 移除
  assert.equal(g.board[1][0], 2); // 白 A8 仍在
  assert.deepEqual(g.captures, { B: 0, W: 0 });
  assert.equal(g.turn, 'W');
  assert.equal(g.passes, 0);
  assert.equal(g.result, null);
  // 撤销后该点又可落子（超级劫记录随重放重建）
  assert.equal(g.play(1, 0).ok, true);
  assert.deepEqual(g.captures, { B: 0, W: 1 });

  // 连续撤销到空盘
  const u2 = g.undo(10);
  assert.equal(u2.ok, true);
  assert.equal(u2.undone, 4);
  assert.equal(g.history.length, 0);
  assert.equal(g.moveNumber, 0);
  assert.deepEqual(g.board, emptyBoard(9));
  assert.equal(g.turn, 'B');
  assert.deepEqual(g.captures, { B: 0, W: 0 });

  assert.equal(g.undo(1).ok, false);
  assert.equal(g.undo(1).error, 'nothing_to_undo');
  assert.equal(g.play(4, 4).ok, true);
  assert.equal(g.undo(0).error, 'invalid_count');
  assert.equal(g.undo('abc').error, 'invalid_count');
  assert.equal(g.history.length, 1);

  // 终局后撤销：清除 result 与 passes
  const g2 = new GoGame();
  g2.play(4, 4);
  g2.pass();
  g2.pass();
  assert.ok(g2.result);
  const u3 = g2.undo(1);
  assert.equal(u3.ok, true);
  assert.equal(g2.result, null);
  assert.equal(g2.passes, 0);
  assert.equal(g2.turn, 'B'); // 撤掉最后一手黑 pass 后，剩黑落子、白 pass → 轮黑
  assert.equal(g2.moveNumber, 2);
  assert.equal(g2.legal(3, 3), true);
  assert.equal(g2.undoTwoForPlayer().ok, true);
  assert.equal(g2.moveNumber, 0);
  assert.equal(g2.undoOneForAI().ok, false);
});

test('undo 后超级劫判定随重放正确重建', () => {
  const g = GoGame.fromJSON({
    size: 5,
    komi: 7.5,
    rules: 'chinese',
    history: [
      ['B', 'B5'],
      ['W', 'B4'],
      ['B', 'A4'],
      ['W', 'A3'],
      ['B', 'C4'],
      ['W', 'C3'],
      ['B', 'E1'],
      ['W', 'B2']
    ],
    result: null
  });
  assert.equal(g.play(1, 2).ok, true); // 黑提劫
  assert.equal(g.play(1, 1).error, 'superko');
  const u = g.undo(1); // 撤销提劫
  assert.equal(u.ok, true);
  assert.equal(g.board[1][1], 2); // 白 B4 恢复
  assert.equal(g.board[2][1], 0); // 黑 B3 移除
  assert.deepEqual(g.captures, { B: 0, W: 0 });
  assert.equal(g.turn, 'B');
  // 重下提劫可行，且立即回提依旧被禁止
  const again = g.play(1, 2);
  assert.equal(again.ok, true);
  assert.deepEqual(again.captured, [[1, 1]]);
  assert.equal(g.play(1, 1).error, 'superko');
});

test('resign / setFinalResult：终局状态与非法值', () => {
  const g = new GoGame();
  assert.equal(g.resign('X').ok, false);
  assert.equal(g.resign('B').ok, true);
  assert.deepEqual(g.result, { winner: 'W', reason: 'resign' });
  assert.equal(g.play(4, 4).ok, false);
  assert.equal(g.play(4, 4).error, 'game_over');
  assert.equal(g.pass().error, 'game_over');
  assert.equal(g.resign('W').ok, false);
  assert.equal(g.resign('W').error, 'game_over');

  const g2 = new GoGame();
  g2.play(4, 4);
  g2.setFinalResult({ winner: 'B', reason: 'score', margin: 2.5, blackScore: 42.5, whiteScore: 40 });
  assert.deepEqual(g2.result, { winner: 'B', reason: 'score', margin: 2.5, blackScore: 42.5, whiteScore: 40 });
  assert.equal(g2.play(3, 3).ok, false);
  // 传入的对象被复制，不被外部修改影响
  g2.setFinalResult({ winner: 'W', margin: 1 });
  assert.equal(g2.result.reason, 'score');
  assert.throws(() => g2.setFinalResult({ winner: 'player' }), TypeError);
  g2.setFinalResult(null);
  assert.equal(g2.result, null);
  assert.equal(g2.play(3, 3).ok, true);
});

test('toJSON / fromJSON 往返：提子、pass、轮次、result 全部还原', () => {
  const g = new GoGame({ size: 9, komi: 7.5, rules: 'chinese' });
  g.play(0, 0);
  g.play(0, 1);
  g.play(5, 5);
  g.play(1, 0); // 提黑 A9
  g.pass();
  g.play(4, 4);
  g.pass();
  g.setFinalResult({ winner: 'B', reason: 'score', margin: 3.5, blackScore: 50.5, whiteScore: 47 });
  const json = g.toJSON();
  assert.deepEqual(Object.keys(json).sort(), ['history', 'initialStones', 'komi', 'result', 'rules', 'size'].sort());
  assert.equal(json.size, 9);
  assert.equal(json.komi, 7.5);
  assert.equal(json.rules, 'chinese');
  assert.deepEqual(json.initialStones, []);
  assert.deepEqual(json.history, g.gtpMoves());
  assert.ok(json.history.some((m) => m[1] === 'pass'));
  assert.deepEqual(json.result, g.result);

  // 模拟存档：JSON 序列化再反序列化
  const saved = JSON.parse(JSON.stringify(json));
  const g2 = GoGame.fromJSON(saved);
  assert.equal(g2.size, 9);
  assert.equal(g2.komi, 7.5);
  assert.equal(g2.turn, g.turn);
  assert.equal(g2.moveNumber, g.moveNumber);
  assert.equal(g2.passes, g.passes);
  assert.deepEqual(g2.board, g.board);
  assert.deepEqual(g2.captures, g.captures);
  assert.deepEqual(g2.result, g.result);
  assert.deepEqual(g2.history, g.history);
  assert.deepEqual(g2.gtpMoves(), g.gtpMoves());
  for (let y = 0; y < 9; y++) {
    for (let x = 0; x < 9; x++) {
      assert.equal(g2.legal(x, y), g2.result ? false : g.legal(x, y));
      assert.equal(g2.whyIllegal(x, y), g2.result ? '对局已经结束' : g.whyIllegal(x, y));
    }
  }
  // 撤销在还原后的棋局上同样工作
  const u = g2.undo(2);
  assert.equal(u.ok, true);
  assert.equal(g2.result, null);
  // 撤掉最后两手（W E5、B pass）后，白 B9 提掉黑 A9 的那手仍在历史里
  assert.equal(g2.board[0][0], 0);
  assert.equal(g2.board[0][1], 2);
  assert.equal(g2.captures.W, 1);
  assert.equal(g2.turn, 'W');
  assert.equal(g2.history.length, 5);
  assert.equal(g2.history[4].move, 'pass');

  // 连续两 pass 终局的存档
  const g3 = new GoGame({ size: 5 });
  g3.play(0, 0);
  g3.pass();
  g3.pass();
  const g4 = GoGame.fromJSON(JSON.parse(JSON.stringify(g3.toJSON())));
  assert.deepEqual(g4.result, g3.result);
  assert.equal(g4.result.reason, 'two_pass');
  assert.equal(g4.passes, 2);
  assert.equal(g4.turn, 'W'); // 黑落子 → 白 pass → 黑 pass，第二手 pass 由黑走出，之后轮白
  assert.equal(g4.moveNumber, 3);

  // 存档缺少 result 字段时：结尾为双 pass 自动补两停终局
  const legacy = { size: 5, komi: 7.5, rules: 'chinese', history: [['B', 'pass'], ['W', 'pass']] };
  const g5 = GoGame.fromJSON(legacy);
  assert.equal(g5.result.reason, 'two_pass');
  assert.equal(g5.passes, 2);

  // result: null 的存档保持无结果
  const g6 = GoGame.fromJSON({ size: 5, komi: 7.5, rules: 'chinese', history: [['B', 'A1']], result: null });
  assert.equal(g6.result, null);
  assert.equal(g6.board[4][0], 1);
});

test('fromJSON：非法输入与非法历史抛出清晰错误', () => {
  assert.throws(() => GoGame.fromJSON(null), /无效的棋局存档/);
  assert.throws(() => GoGame.fromJSON([]), /无效的棋局存档/);
  assert.throws(() => GoGame.fromJSON({ size: 9, history: [['X', 'D4']] }), /颜色无效/);
  assert.throws(() => GoGame.fromJSON({ size: 9, history: [['B', 'I5']] }), /非法坐标/);
  assert.throws(() => GoGame.fromJSON({ size: 9, history: [['B', 'D4'], ['B', 'E5']] }), /颜色顺序不连续/);
  assert.throws(() => GoGame.fromJSON({ size: 9, history: [['B', 'D4'], ['W', 'D4']] }), /已有棋子/);
  assert.throws(() => GoGame.fromJSON({ size: 9, history: 'oops' }), /格式错误/);
  assert.throws(() => GoGame.fromJSON({ size: 9, history: [['B', 'D4'], ['W', 'A1']], result: { winner: 'X' } }), /winner/);
  assert.throws(() => GoGame.fromJSON({ size: 9, history: [['B']] }), /格式错误/);
});

test('UMD：浏览器全局 window.DafeiyuGoRules.GoGame 可用（无 module 环境）', () => {
  const file = path.join(__dirname, '..', '..', 'src', 'main', 'go-engine.js');
  const code = fs.readFileSync(file, 'utf8');
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'go-engine.js' });
  assert.equal(typeof sandbox.DafeiyuGoRules, 'object');
  assert.equal(typeof sandbox.DafeiyuGoRules.GoGame, 'function');
  const g = new sandbox.DafeiyuGoRules.GoGame({ size: 5 });
  const r = g.play(2, 2);
  assert.equal(r.ok, true);
  assert.equal(r.move, 'C3');
  assert.equal(g.board[2][2], 1);
  assert.equal(g.turn, 'W');
  assert.equal(GoGame.coordsToGtp(2, 2, 5), 'C3');
  // 浏览器版本与 Node 版本行为一致
  const g2 = new GoGame({ size: 5 });
  g2.play(2, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(g.toJSON())), g2.toJSON());
});

// ===========================================================================
// v0.2：让子初始子 initialStones
// ===========================================================================

test('initialStones：构造让子 2 子，白方先行，不计入 history/moveNumber/captures', () => {
  const g = new GoGame({
    size: 9,
    komi: 0.5,
    initialStones: [
      { color: 'B', x: 6, y: 2 },
      { color: 'B', x: 2, y: 6 }
    ]
  });
  assert.equal(g.komi, 0.5);
  assert.equal(g.turn, 'W');
  assert.equal(g.moveNumber, 0);
  assert.equal(g.history.length, 0);
  assert.deepEqual(g.gtpMoves(), []);
  assert.equal(g.passes, 0);
  assert.equal(g.result, null);
  assert.deepEqual(g.captures, { B: 0, W: 0 });
  assert.equal(g.board[2][6], 1);
  assert.equal(g.board[6][2], 1);
  assert.deepEqual(g.initialStones, [
    { color: 'B', x: 6, y: 2 },
    { color: 'B', x: 2, y: 6 }
  ]);
  assert.deepEqual(g.initialStonesGtp(), [
    ['B', 'G7'],
    ['B', 'C3']
  ]);

  // 初始子占点不可落子，白方可下空点
  const occupied = g.play(6, 2);
  assert.equal(occupied.ok, false);
  assert.equal(occupied.error, 'occupied');
  assert.equal(g.whyIllegal(2, 6), '这里已经有棋子');
  assert.equal(g.turn, 'W');
  assert.equal(g.legal(4, 4), true);
  const w = g.play(4, 4);
  assert.equal(w.ok, true);
  assert.equal(w.color, 'W');
  assert.equal(w.move, 'E5');
  assert.equal(g.turn, 'B');
  assert.equal(g.moveNumber, 1);
  assert.equal(g.history.length, 1);
  assert.deepEqual(g.gtpMoves(), [['W', 'E5']]);
  assert.deepEqual(g.initialStonesGtp(), [
    ['B', 'G7'],
    ['B', 'C3']
  ]);
  // 初始子仍在，不计入提子
  assert.equal(g.board[2][6], 1);
  assert.equal(g.board[6][2], 1);
  assert.deepEqual(g.captures, { B: 0, W: 0 });
});

test('initialStones：兼容 GTP 数组输入，非法/越界/重复项被忽略', () => {
  const g = new GoGame({
    size: 9,
    initialStones: [
      ['B', 'G7'],
      { color: 'B', x: 2, y: 6 },
      ['B', 'G7'], // 重复
      { color: 'X', x: 0, y: 0 }, // 颜色非法
      { color: 'B', x: 9, y: 0 }, // 越界
      { color: 'B', x: -1, y: 0 },
      ['B', 'I5'], // I 列不存在
      ['B', 'pass'],
      null,
      'junk'
    ]
  });
  assert.equal(g.initialStones.length, 2);
  assert.deepEqual(g.initialStonesGtp(), [
    ['B', 'G7'],
    ['B', 'C3']
  ]);
  assert.equal(g.turn, 'W');
  assert.equal(g.board[0][0], 0);
  // 空数组/未传：保持黑先
  assert.equal(new GoGame({ size: 9, initialStones: [] }).turn, 'B');
  assert.equal(new GoGame({ size: 9, initialStones: null }).turn, 'B');
  // 仅白初始子时不改成白先（无初始黑子）
  const gw = new GoGame({ size: 9, initialStones: [{ color: 'W', x: 4, y: 4 }] });
  assert.equal(gw.turn, 'B');
  assert.equal(gw.board[4][4], 2);
});

test('initialStones：localScore 与双 pass 终局计入初始黑子与贴目', () => {
  const g = new GoGame({
    size: 9,
    komi: 0.5,
    initialStones: [
      { color: 'B', x: 6, y: 2 },
      { color: 'B', x: 2, y: 6 }
    ]
  });
  const s = g.localScore();
  assert.equal(s.blackStones, 2);
  assert.equal(s.whiteStones, 0);
  assert.equal(s.blackTerritory, 79);
  assert.equal(s.whiteTerritory, 0);
  assert.equal(s.blackScore, 81);
  assert.equal(s.whiteScore, 0.5);
  assert.equal(s.winner, 'B');
  assert.equal(s.margin, 80.5);

  // 白先：白 pass、黑 pass → 双 pass 终局，结果按本地计分
  assert.equal(g.pass().ok, true);
  assert.equal(g.turn, 'B');
  assert.equal(g.passes, 1);
  assert.equal(g.result, null);
  assert.equal(g.pass().ok, true);
  assert.equal(g.passes, 2);
  assert.equal(g.turn, 'W');
  assert.deepEqual(g.result, {
    winner: 'B',
    reason: 'two_pass',
    margin: 80.5,
    blackScore: 81,
    whiteScore: 0.5
  });
  assert.equal(g.play(4, 4).error, 'game_over');
});

test('initialStones：提子（含提掉初始子）、undo 保留初始子', () => {
  const g = new GoGame({
    size: 5,
    komi: 0.5,
    initialStones: [{ color: 'B', x: 0, y: 0 }]
  });
  assert.equal(g.turn, 'W');
  // W A5? (0,1)=A4 紧气；B (4,4)=E1；W (1,0)=B5 提掉初始黑 A5
  assert.equal(g.play(0, 1).ok, true);
  assert.equal(g.turn, 'B');
  assert.equal(g.play(4, 4).ok, true);
  assert.equal(g.turn, 'W');
  const cap = g.play(1, 0);
  assert.equal(cap.ok, true);
  assert.deepEqual(cap.captured, [[0, 0]]);
  assert.equal(g.board[0][0], 0);
  assert.equal(g.board[1][0], 2);
  assert.deepEqual(g.captures, { B: 0, W: 1 });
  assert.equal(g.moveNumber, 3);
  assert.equal(g.history[2].captured.length, 1);

  // undo 1：恢复初始黑 A5，去掉提子那手
  const u1 = g.undo(1);
  assert.equal(u1.ok, true);
  assert.equal(g.board[0][0], 1);
  assert.equal(g.board[0][1], 0); // 白 B5（x=1,y=0）移除
  assert.equal(g.board[1][0], 2); // 白 A4（x=0,y=1）仍在
  assert.deepEqual(g.captures, { B: 0, W: 0 });
  assert.equal(g.turn, 'W');
  assert.equal(g.moveNumber, 2);
  assert.deepEqual(g.initialStonesGtp(), [['B', 'A5']]);
  // 重新提子仍可
  assert.deepEqual(g.play(1, 0).captured, [[0, 0]]);

  // undo 全部：历史清空，但初始子仍在盘上，轮白
  const uAll = g.undo(99);
  assert.equal(uAll.ok, true);
  assert.equal(uAll.undone, 3);
  assert.equal(g.history.length, 0);
  assert.equal(g.moveNumber, 0);
  assert.deepEqual(g.gtpMoves(), []);
  assert.equal(g.board[0][0], 1);
  assert.equal(g.board[4][4], 0);
  assert.equal(g.board[0][1], 0);
  assert.equal(g.board[1][0], 0);
  assert.equal(g.turn, 'W');
  assert.deepEqual(g.captures, { B: 0, W: 0 });
  assert.deepEqual(g.initialStonesGtp(), [['B', 'A5']]);
  assert.equal(g.legal(0, 0), false);
  assert.equal(g.whyIllegal(0, 0), '这里已经有棋子');
});

test('initialStones：toJSON/fromJSON 往返，含初始子、提子历史、双 pass 结果', () => {
  const g = new GoGame({
    size: 9,
    komi: 0.5,
    initialStones: [
      { color: 'B', x: 6, y: 2 },
      { color: 'B', x: 2, y: 6 }
    ]
  });
  assert.equal(g.play(4, 4).ok, true); // W E5
  assert.equal(g.play(0, 0).ok, true); // B A9
  const json = g.toJSON();
  assert.deepEqual(json.initialStones, [
    { color: 'B', x: 6, y: 2 },
    { color: 'B', x: 2, y: 6 }
  ]);
  assert.deepEqual(json.history, [
    ['W', 'E5'],
    ['B', 'A9']
  ]);
  const saved = JSON.parse(JSON.stringify(json));
  const g2 = GoGame.fromJSON(saved);
  assert.equal(g2.komi, 0.5);
  assert.equal(g2.turn, 'W');
  assert.equal(g2.moveNumber, 2);
  assert.deepEqual(g2.initialStones, g.initialStones);
  assert.deepEqual(g2.initialStonesGtp(), g.initialStonesGtp());
  assert.deepEqual(g2.board, g.board);
  assert.deepEqual(g2.gtpMoves(), g.gtpMoves());
  assert.equal(g2.legal(6, 2), false);
  assert.equal(g2.legal(3, 3), true);
  // 从恢复的棋局继续下并结束
  assert.equal(g2.pass().ok, true);
  assert.equal(g2.pass().ok, true);
  assert.ok(g2.result);
  assert.equal(g2.result.reason, 'two_pass');
  assert.equal(g2.result.winner, g2.localScore().winner);

  // 终局存档往返
  const g3 = GoGame.fromJSON(JSON.parse(JSON.stringify(g2.toJSON())));
  assert.deepEqual(g3.result, g2.result);
  assert.deepEqual(g3.initialStonesGtp(), g2.initialStonesGtp());
  assert.equal(g3.passes, 2);
  assert.equal(g3.turn, 'W'); // 白先 pass、黑再 pass，第二手 pass 是黑下的
  // undo 终局后的两手 pass：恢复初始子与历史
  const u = g3.undo(2);
  assert.equal(u.ok, true);
  assert.equal(g3.result, null);
  assert.equal(g3.passes, 0);
  assert.equal(g3.moveNumber, 2);
  assert.equal(g3.turn, 'W');
  assert.deepEqual(g3.initialStonesGtp(), g2.initialStonesGtp());

  // 兼容 GTP 数组形式的初始子；旧存档无 initialStones 字段时为空
  const g4 = GoGame.fromJSON({
    size: 9,
    komi: 0.5,
    rules: 'chinese',
    initialStones: [
      ['B', 'G7'],
      ['B', 'C3']
    ],
    history: [['W', 'E5']],
    result: null
  });
  assert.deepEqual(g4.initialStonesGtp(), [
    ['B', 'G7'],
    ['B', 'C3']
  ]);
  assert.equal(g4.turn, 'B');
  const g5 = GoGame.fromJSON({ size: 9, komi: 7.5, rules: 'chinese', history: [], result: null });
  assert.deepEqual(g5.initialStones, []);
  assert.deepEqual(g5.toJSON().initialStones, []);
  assert.equal(g5.turn, 'B');
  assert.throws(() => GoGame.fromJSON({ size: 9, initialStones: 'oops', history: [] }), /格式错误/);
});

test('initialStones：让子后超级劫位置包含初始子，undo 重建正确', () => {
  const g = new GoGame({
    size: 5,
    komi: 0.5,
    initialStones: [
      { color: 'B', x: 1, y: 0 },
      { color: 'B', x: 0, y: 1 }
    ]
  });
  // 初始局面（含两枚黑初始子、轮白）已记录
  assert.equal(g.turn, 'W');
  assert.equal(g.legal(0, 0), false);
  // 白 A5：周围两枚初始黑子都在，白 (0,0) 有气吗？(0,0)邻(1,0)B、(0,1)B → 无气且提不掉 → 自杀
  assert.equal(g.play(0, 0).error, 'suicide');
  // 换一处正常落子，undo 后初始子仍在
  assert.equal(g.play(4, 4).ok, true);
  assert.equal(g.undo(1).ok, true);
  assert.equal(g.turn, 'W');
  assert.deepEqual(g.board[0][0], 0);
  assert.deepEqual(g.initialStonesGtp(), [
    ['B', 'B5'],
    ['B', 'A4']
  ]);
  assert.equal(g.board[0][1], 1);
  assert.equal(g.board[1][0], 1);
});

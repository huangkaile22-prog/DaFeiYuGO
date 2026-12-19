'use strict';

// v0.7.2 审核修订 5：LizzieYzy Next 经典「形势判断」规则（go-estimate.js）。
// 参考 next-2026-06-13.3 的 KataEstimate / EstimateResults：阈值0.4、四邻过滤、死子、数目/数子两模式。
const test = require('node:test');
const assert = require('node:assert/strict');
const Est = require('../../src/renderer/go-estimate.js');

function emptyBoard(size) { return Array.from({ length: size }, () => new Array(size).fill(0)); }

test('LizzieYzy 形势判断：阈值 0.4 + 四邻过滤（全盘正→25点；中心未定则中心与四邻都不算）', () => {
  const size = 5; const board = emptyBoard(size);
  let raw = new Array(25).fill(0.8);
  let r = Est.evaluate({ board, size, ownership: raw, currentPlayer: 'B' });
  assert.equal(r.threshold, 0.4);
  assert.equal(r.blackPoints, 25);
  assert.equal(r.whitePoints, 0);
  assert.equal(r.leadSide, 'B');
  assert.equal(r.leadValue, 25);
  assert.equal(Est.leadText(r), '黑 盘面领先:25目');
  assert.equal(r.render.filter((v) => v > 0).length, 25);
  assert.equal(r.squares, 25);

  raw = raw.map((v, i) => (i === 12 ? 0.2 : v)); // 中心 0.2 < 0.4 → 未定
  r = Est.evaluate({ board, size, ownership: raw, currentPlayer: 'B' });
  assert.equal(r.blackPoints, 20, '中心未定 → 中心与上下左右四个邻点都不算');
  assert.equal(r.render[12], 0);
  [7, 11, 13, 17].forEach((i) => assert.equal(r.render[i], 0));
  assert.equal(r.squares, 20);
  const below = Est.evaluate({ board, size, ownership: new Array(25).fill(0.39), currentPlayer: 'B' });
  assert.equal(below.blackPoints, 0, '|归属|<0.4 全部未定');
  assert.equal(below.squares, 0);
  assert.equal(Est.leadText(below), '黑 盘面领先:0目');
});

test('LizzieYzy 形势判断：ownership 行棋方视角 → 黑正白负（白方行棋整体取反）', () => {
  const size = 5; const board = emptyBoard(size);
  // 白方行棋，raw 正=白；raw 全 +0.8 → 全白地
  const white = Est.evaluate({ board, size, ownership: new Array(25).fill(0.8), currentPlayer: 'W' });
  assert.equal(white.blackPoints, 0);
  assert.equal(white.whitePoints, 25);
  assert.equal(white.leadSide, 'W');
  assert.equal(Est.leadText(white), '白 盘面领先:25目');
  assert.ok(white.render.every((v) => v < 0));
  // 白方行棋，raw 全 -0.8 → 全黑地（行棋方视角取反后为正）
  const black = Est.evaluate({ board, size, ownership: new Array(25).fill(-0.8), currentPlayer: 'W' });
  assert.equal(black.blackPoints, 25);
  assert.equal(black.leadSide, 'B');
  assert.ok(black.render.every((v) => v > 0));
});

test('LizzieYzy 形势判断：死子盖对方方块、活子不盖；数目模式 领地/死子/差值 与盘面领先', () => {
  const size = 5; const board = emptyBoard(size);
  board[2][2] = 1; // 黑子被全盘白归属覆盖 → 黑死子
  board[4][4] = 2; // 白子全盘白归属 → 白活子，不盖方块
  const raw = new Array(25).fill(-0.8); // 白方归属（黑正白负后为 -0.8）
  const r = Est.evaluate({ board, size, ownership: raw, currentPlayer: 'B', captures: { B: 2, W: 1 }, area: false });
  assert.equal(r.blackPrisoner, 1, '黑死子 1');
  assert.equal(r.whitePrisoner, 0, '无白死子');
  assert.equal(r.blackAlive, 0);
  assert.equal(r.whiteAlive, 1);
  assert.equal(r.whitePoints, 24, '23 空点 + 1 黑死子');
  assert.equal(r.blackPoints, 0);
  assert.equal(r.render[12] < 0, true, '黑死子位置盖白方块');
  assert.equal(r.render[24], 0, '白活子不盖方块');
  assert.equal(r.squares, 24);
  // 数目模式（默认）：captures.B=黑提白子（白方损失）, captures.W=白提黑子（黑方损失）
  assert.equal(r.blackEat, 2);
  assert.equal(r.whiteEat, 1);
  assert.equal(r.blackCaptured, 2, '死黑 1 + 被白提 1');
  assert.equal(r.whiteCaptured, 2, '死白 0 + 被黑提 2');
  assert.equal(r.allBlackCounts, 2, '黑领地0 + 黑提白2 + 白死0');
  assert.equal(r.allWhiteCounts, 26, '白领地24 + 白提黑1 + 黑死1');
  assert.equal(r.leadSide, 'W');
  assert.equal(r.leadValue, 24);
  assert.equal(Est.leadText(r), '白 盘面领先:24目');
  const rows = Object.fromEntries(r.rows.map((x) => [x.label, x]));
  assert.deepEqual(rows['领地'], { key: 'territory', label: '领地', black: 0, white: 24 });
  assert.deepEqual(rows['死子'], { key: 'captured', label: '死子', black: 2, white: 2 });
  assert.deepEqual(rows['差值'], { key: 'difference', label: '差值', black: -2, white: 22 });

  // 数子模式：领地/活子/合计；黑方行棋 extra=0 → 白 12.5子(25目)
  const a = Est.evaluate({ board, size, ownership: raw, currentPlayer: 'B', captures: { B: 2, W: 1 }, area: true });
  assert.equal(a.allBlackAreas, 0, '黑活0+黑地0');
  assert.equal(a.allWhiteAreas, 25, '白活1+白地24');
  assert.equal(a.leadSide, 'W');
  assert.equal(a.leadSub, 12.5);
  assert.equal(a.leadPts, 25);
  assert.equal(Est.leadText(a), '白 盘面领先:12.5子(25目)');
  const arows = Object.fromEntries(a.rows.map((x) => [x.label, x]));
  assert.equal(arows['活子'].black, 0); assert.equal(arows['活子'].white, 1);
  assert.equal(arows['合计'].black, 0); assert.equal(arows['合计'].white, 25);
});

test('LizzieYzy 形势判断：数子模式白方行棋时按原公式 +1（子/目换算），空盘全 0', () => {
  const size = 5; const board = emptyBoard(size);
  // 白方行棋且全盘白归属；白方空盘/无子 → whitePoints=25
  const r = Est.evaluate({ board, size, ownership: new Array(25).fill(0.8), currentPlayer: 'W', area: true });
  assert.equal(r.whitePoints, 25);
  assert.equal(r.allWhiteAreas, 25);
  assert.equal(r.leadSide, 'W');
  assert.equal(r.leadSub, 12.5);
  assert.equal(r.leadPts, 26, 'white to play：extra=1，括号目数 = 25+1');
  assert.equal(Est.leadText(r), '白 盘面领先:12.5子(26目)');

  // 空盘/无 ownership：全 0，黑 盘面领先:0目，不画任何方块
  const e = Est.evaluate({ board, size, ownership: [], currentPlayer: 'B' });
  assert.equal(e.blackPoints, 0); assert.equal(e.whitePoints, 0);
  assert.equal(e.squares, 0); assert.equal(e.render.every((v) => v === 0), true);
  assert.equal(Est.leadText(e), '黑 盘面领先:0目');
  const erows = Object.fromEntries(e.rows.map((x) => [x.label, x]));
  assert.equal(erows['领地'].black, 0); assert.equal(erows['死子'].black, 0); assert.equal(erows['差值'].white, 0);
});

test('审核修订6：只改形势判断效果、恢复旧界面——旧小窗两行正文的数值文本（盘面领先 + 领地/死子/差值）', () => {
  const r = Est.evaluate({ board: emptyBoard(5), size: 5, ownership: new Array(25).fill(0.8), currentPlayer: 'B' });
  assert.equal(Est.leadText(r), '黑 盘面领先:25目');
  assert.equal(Est.rowsText(r), '领地：黑 25 / 白 0 · 死子：黑 0 / 白 0 · 差值：黑 25 / 白 0');
  assert.equal(Est.rowsHtml(r), '<span class="estimate-detail-part">领地：黑 25 / 白 0</span> · <span class="estimate-detail-part">死子：黑 0 / 白 0</span> · <span class="estimate-detail-part">差值：黑 25 / 白 0</span>');
  const areaResult = Est.evaluate({ board: emptyBoard(5), size: 5, ownership: new Array(25).fill(0.8), currentPlayer: 'B', area: true });
  assert.equal(Est.leadText(areaResult), '黑 盘面领先:12.5子(25目)');
  assert.equal(Est.rowsText(areaResult), '领地：黑 25 / 白 0 · 活子：黑 0 / 白 0 · 合计：黑 25 / 白 0');
  // 旧界面不生成表格/按钮/橄榄绿窗内容；panelHtml 已随 rev6 移除。
  assert.equal(typeof Est.panelHtml, 'undefined');
});

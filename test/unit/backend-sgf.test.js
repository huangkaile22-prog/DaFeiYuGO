'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseSgf, toSgf } = require('../../src/main/sgf');

test('SGF parseSgf：9/13/19 路、跳过 I 的 GTP 坐标、pass、KM、GN', () => {
  const r9 = parseSgf('(;GM[1]FF[4]CA[UTF-8]SZ[9]KM[6.5]GN[测试棋谱];B[aa];W[ih];B[];W[ch])');
  assert.equal(r9.boardSize, 9);
  assert.equal(r9.komi, 6.5);
  assert.equal(r9.name, '测试棋谱');
  assert.deepEqual(r9.initialStones, []);
  assert.equal(r9.moves.length, 4);
  // SGF aa = 左上；x/y 为 0 起始 SGF 坐标；move 为 GTP（列跳过 I，行自下而上）
  assert.deepEqual(r9.moves[0], { color: 'B', move: 'A9', x: 0, y: 0 });
  // x=8 在 GTP 中是 J 列（不是 I），y=7 → 行 2
  assert.deepEqual(r9.moves[1], { color: 'W', move: 'J2', x: 8, y: 7 });
  assert.deepEqual(r9.moves[2], { color: 'B', move: 'pass', x: null, y: null });
  assert.deepEqual(r9.moves[3], { color: 'W', move: 'C2', x: 2, y: 7 });
  assert.ok(!r9.moves.some((m) => m.move.startsWith('I')));

  const r13 = parseSgf('(;GM[1]SZ[13]KM[0]GN[十三];B[ma];W[];B[aa])');
  assert.equal(r13.boardSize, 13);
  assert.equal(r13.komi, 0);
  assert.equal(r13.name, '十三');
  assert.deepEqual(r13.moves.map((m) => m.move), ['N13', 'pass', 'A13']);
  assert.deepEqual(r13.moves[0], { color: 'B', move: 'N13', x: 12, y: 0 });

  const r19 = parseSgf('(;GM[1]FF[4]SZ[19]KM[7.5]GN[十九路];B[ss];W[aa];B[])');
  assert.equal(r19.boardSize, 19);
  assert.deepEqual(r19.moves[0], { color: 'B', move: 'T1', x: 18, y: 18 });
  assert.deepEqual(r19.moves[1], { color: 'W', move: 'A19', x: 0, y: 0 });
  assert.deepEqual(r19.moves[2], { color: 'B', move: 'pass', x: null, y: null });
});

test('SGF parseSgf：SZ[n:n] 容忍、缺省 KM=7.5、缺省 SZ=19、GN 缺省空串', () => {
  assert.equal(parseSgf('(;GM[1]SZ[19:19];B[aa])').boardSize, 19);
  assert.equal(parseSgf('(;GM[1]SZ[9:9])').boardSize, 9);
  const missing = parseSgf('(;GM[1];B[aa])');
  assert.equal(missing.boardSize, 19);
  assert.equal(missing.komi, 7.5);
  assert.equal(missing.name, '');
  const noKomi = parseSgf('(;GM[1]SZ[13]GN[];W[])');
  assert.equal(noKomi.komi, 7.5);
  assert.equal(noKomi.name, '');
});

test('SGF parseSgf：根节点与任意节点的 AB/AW 摆子，不计入 moves', () => {
  const r = parseSgf('(;GM[1]SZ[9]KM[5.5]AB[aa][bb]AW[cc];B[dd];AB[ee];W[ff])');
  assert.deepEqual(r.initialStones, [
    { color: 'B', x: 0, y: 0 },
    { color: 'B', x: 1, y: 1 },
    { color: 'W', x: 2, y: 2 },
    { color: 'B', x: 4, y: 4 }
  ]);
  assert.deepEqual(r.moves, [
    { color: 'B', move: 'D6', x: 3, y: 3 },
    { color: 'W', move: 'F4', x: 5, y: 5 }
  ]);
  assert.equal(r.komi, 5.5);
});

test('SGF parseSgf：只取主线第一个变化分支，忽略其它分支；注释中的括号/转义不影响解析', () => {
  const text =
    '(;GM[1]FF[4]SZ[9]KM[7.5]' +
    'C[注释里有 (括号) 与转义 \\] 和 \\\\ 反斜杠，还有(未闭合的括号];' +
    'B[aa](;W[bb];B[cc](;W[dd])(;W[ee]))(;W[ff];B[gg]))';
  const r = parseSgf(text);
  assert.deepEqual(r.moves.map((m) => m.color + ':' + m.move), ['B:A9', 'W:B8', 'B:C7', 'W:D6']);
  // 分支里的 ff/ee/gg 不应进入主线
  assert.ok(!r.moves.some((m) => ['F4', 'E5', 'G3'].includes(m.move)));
});

test('SGF parseSgf：多棵游戏树取第一棵；大小写坐标与换行转义容错', () => {
  const r = parseSgf('(;SZ[9];B[AA])\n(;SZ[13];B[bb])');
  assert.equal(r.boardSize, 9);
  assert.deepEqual(r.moves[0], { color: 'B', move: 'A9', x: 0, y: 0 });
  const folded = parseSgf('(;SZ[9]GN[行一\\\n行二];B[a\\\na])');
  assert.equal(folded.name, '行一行二');
  assert.deepEqual(folded.moves[0], { color: 'B', move: 'A9', x: 0, y: 0 });
});

test('SGF parseSgf：非法输入/非法尺寸/越界/畸形坐标均抛中文错误', () => {
  const bads = [
    ['', /SGF|字符串/],
    [null, /字符串/],
    ['not sgf', /SGF/],
    ['(;GM[1]SZ[10])', /尺寸/],
    ['(;GM[1]SZ[19:13])', /尺寸/],
    ['(;GM[1]SZ[0])', /尺寸/],
    ['(;GM[1]SZ[9];B[zz])', /越界/],
    ['(;GM[1]SZ[9];B[jj])', /越界/],
    ['(;GM[1]SZ[9];B[a])', /坐标非法/],
    ['(;GM[1]SZ[9];B[aaa])', /坐标非法/],
    ['(;GM[1]SZ[9];B[1a])', /坐标非法/],
    ['(;GM[1]SZ[9];AB[])', /坐标/],
    ['(;GM[1]SZ[9]KM[abc])', /KM/],
    ['(;GM[1]SZ[9]', /括号|SGF/],
    ['(;GM[1]SZ[9];B[aa]', /括号|SGF/],
    ['(;GM[1]SZ[9];B[aa]', /括号|SGF/]
  ];
  for (const [text, pattern] of bads) {
    assert.throws(
      () => parseSgf(text),
      (err) => {
        assert.ok(err instanceof Error);
        assert.match(err.message, /[\u4e00-\u9fff]/, '错误信息应为中文：' + err.message);
        assert.match(err.message, pattern);
        return true;
      },
      '应拒绝：' + String(text)
    );
  }
});

test('SGF toSgf：标准头部、AB/AW、pass、转义与往返一致', () => {
  const record = {
    name: '测试]棋谱\\v1 (9路)',
    boardSize: 9,
    komi: 6.5,
    initialStones: [
      { color: 'B', x: 0, y: 0 },
      { color: 'W', x: 0, y: 3 }
    ],
    moves: [
      { color: 'B', move: 'D4' },
      { color: 'W', move: 'pass' },
      { color: 'B', move: 'J9' }
    ]
  };
  const sgf = toSgf(record);
  assert.ok(sgf.startsWith('(;GM[1]FF[4]CA[UTF-8]AP[大肥鱼GO:0.8.0]SZ[9]KM[6.5]'));
  assert.ok(sgf.includes('GN[测试\\]棋谱\\\\v1 (9路)]'));
  assert.ok(sgf.includes('AB[aa]'));
  assert.ok(sgf.includes('AW[ad]'));
  assert.ok(sgf.includes(';B[df];W[];B[ia])'));

  const parsed = parseSgf(sgf);
  assert.equal(parsed.boardSize, 9);
  assert.equal(parsed.komi, 6.5);
  assert.equal(parsed.name, record.name);
  assert.deepEqual(parsed.initialStones, record.initialStones);
  assert.deepEqual(parsed.moves.map((m) => ({ color: m.color, move: m.move })), record.moves);
  assert.deepEqual(parsed.moves[0], { color: 'B', move: 'D4', x: 3, y: 5 });
  assert.deepEqual(parsed.moves[1], { color: 'W', move: 'pass', x: null, y: null });
  assert.deepEqual(parsed.moves[2], { color: 'B', move: 'J9', x: 8, y: 0 });

  // toSgf → parseSgf → toSgf → parseSgf 核心字段保持一致
  const again = parseSgf(toSgf(parsed));
  assert.deepEqual(
    { size: again.boardSize, komi: again.komi, name: again.name, stones: again.initialStones, moves: again.moves },
    { size: parsed.boardSize, komi: parsed.komi, name: parsed.name, stones: parsed.initialStones, moves: parsed.moves }
  );
});

test('SGF toSgf：13/19 路、缺省 name/komi、无摆子时不输出 AB/AW', () => {
  for (const size of [13, 19]) {
    const sgf = toSgf({ boardSize: size, moves: [{ color: 'B', move: 'pass' }, { color: 'W', move: 'D4' }] });
    assert.ok(sgf.includes('SZ[' + size + ']KM[7.5]GN[]'));
    assert.ok(!sgf.includes('AB['));
    assert.ok(!sgf.includes('AW['));
    const parsed = parseSgf(sgf);
    assert.equal(parsed.boardSize, size);
    assert.equal(parsed.komi, 7.5);
    assert.equal(parsed.name, '');
    assert.deepEqual(parsed.moves.map((m) => m.color + ':' + m.move), ['B:pass', 'W:D4']);
  }
});

test('SGF toSgf：非法记录/棋盘/摆子/着法抛中文错误', () => {
  const bads = [
    [null, /无效|对象/],
    [{ boardSize: 10, moves: [] }, /棋盘|尺寸/],
    [{ moves: [] }, /棋盘|尺寸/],
    [{ boardSize: 9, initialStones: [{ color: 'X', x: 0, y: 0 }], moves: [] }, /颜色/],
    [{ boardSize: 9, initialStones: [{ color: 'B', x: 9, y: 0 }], moves: [] }, /越界|坐标/],
    [{ boardSize: 9, initialStones: 'bad', moves: [] }, /数组/],
    [{ boardSize: 9, moves: [{ color: 'B', move: 'I5' }] }, /着法/],
    [{ boardSize: 9, moves: [{ color: 'B', move: 'K10' }] }, /越界|着法/],
    [{ boardSize: 9, moves: [{ color: 'B', move: 'bad' }] }, /着法/],
    [{ boardSize: 9, moves: [{ color: 'X', move: 'D4' }] }, /颜色/],
    [{ boardSize: 9, moves: 'bad' }, /数组/]
  ];
  for (const [record, pattern] of bads) {
    assert.throws(
      () => toSgf(record),
      (err) => {
        assert.ok(err instanceof Error);
        assert.match(err.message, /[\u4e00-\u9fff]/);
        assert.match(err.message, pattern);
        return true;
      }
    );
  }
});

test('SGF UMD：浏览器全局 window.DafeiyuSgf 可用，与 Node 行为一致', () => {
  const file = path.join(__dirname, '..', '..', 'src', 'main', 'sgf.js');
  const code = fs.readFileSync(file, 'utf8');
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'sgf.js' });
  assert.equal(typeof sandbox.DafeiyuSgf, 'object');
  assert.equal(typeof sandbox.DafeiyuSgf.parseSgf, 'function');
  assert.equal(typeof sandbox.DafeiyuSgf.toSgf, 'function');
  const browserParsed = sandbox.DafeiyuSgf.parseSgf('(;SZ[9]KM[6.5];B[aa])');
  const nodeParsed = parseSgf('(;SZ[9]KM[6.5];B[aa])');
  assert.deepEqual(JSON.parse(JSON.stringify(browserParsed)), nodeParsed);
  assert.equal(sandbox.DafeiyuSgf.toSgf(nodeParsed), toSgf(nodeParsed));
});

test('Fox 中国规则 KM[375] 为 7.5 目，标准贴目及其它来源原样保留', () => {
  for (const [props, expected] of [['AP[GNU Go:3.8]AP[foxwq]RU[Chinese]KM[375]',7.5],
    ['AP[foxwq]RU[Chinese]KM[0]',0],['AP[foxwq]RU[Chinese]KM[6.5]',6.5],['KM[375]',375]]) {
    const rec = parseSgf('(;SZ[19]' + props + ';B[pd];W[dp])');
    assert.equal(rec.komi, expected);
    assert.equal(parseSgf(toSgf(rec)).komi, expected);
  }
});

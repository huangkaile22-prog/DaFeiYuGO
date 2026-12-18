'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../../src/main/storage');

function tempDir(prefix = 'dafeiyu-records-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function removeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* 忽略清理失败 */
  }
}

function noTempFiles(dir) {
  return fs.readdirSync(dir).filter((name) => name.endsWith('.tmp'));
}

test('records：缺失文件为空数组，保存返回完整 schema，落盘 records.json 且无 .tmp 残留', () => {
  const dir = tempDir();
  try {
    const store = new Store({ dir });
    assert.deepEqual(store.listRecords(), []);
    assert.equal(store.getRecord('none'), null);
    const notFound = store.deleteRecord('none');
    assert.equal(notFound.ok, false);
    assert.match(notFound.error, /不存在/);

    const res = store.saveRecord({
      name: '  我的第一盘  ',
      source: 'game',
      boardSize: 9,
      komi: 6.5,
      initialStones: [{ color: 'B', x: 6, y: 2 }, { color: 'B', x: 2, y: 6 }],
      moves: [
        { color: 'W', move: 'E5' },
        { color: 'B', move: 'D4' },
        { color: 'W', move: 'PASS' }
      ],
      result: { winner: 'B', margin: 2.5, reason: 'score' }
    });
    assert.equal(res.ok, true);
    const rec = res.record;
    assert.match(rec.id, /^rec-\d+-[a-z0-9]+$/);
    assert.equal(rec.name, '我的第一盘');
    assert.equal(rec.source, 'game');
    assert.equal(rec.boardSize, 9);
    assert.equal(rec.komi, 6.5);
    assert.ok(Number.isFinite(rec.createdAt) && rec.createdAt > 0);
    assert.deepEqual(rec.initialStones, [{ color: 'B', x: 6, y: 2 }, { color: 'B', x: 2, y: 6 }]);
    assert.deepEqual(rec.moves, [
      { color: 'W', move: 'E5' },
      { color: 'B', move: 'D4' },
      { color: 'W', move: 'pass' }
    ]);
    assert.deepEqual(rec.result, { winner: 'B', margin: 2.5, reason: 'score' });
    assert.deepEqual(Object.keys(rec).sort(), [
      'boardSize', 'createdAt', 'id', 'initialStones', 'komi', 'moves', 'name', 'result', 'source'
    ]);

    assert.deepEqual(store.listRecords(), [rec]);
    assert.deepEqual(store.getRecord(rec.id), rec);
    const file = path.join(dir, 'records.json');
    assert.equal(fs.existsSync(file), true);
    const onDisk = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.ok(Array.isArray(onDisk));
    assert.deepEqual(onDisk, [rec]);
    assert.deepEqual(noTempFiles(dir), []);

    // 新实例读取同一文件
    const store2 = new Store({ dir });
    assert.deepEqual(store2.listRecords(), [rec]);
  } finally {
    removeDir(dir);
  }
});

test('records：默认值/清洗（name、source、komi 夹取、空 result、默认 id/createdAt）', () => {
  const dir = tempDir();
  try {
    const store = new Store({ dir });
    const r1 = store.saveRecord({ boardSize: 13, moves: [] });
    assert.equal(r1.ok, true);
    assert.equal(r1.record.name, '未命名棋谱');
    assert.equal(r1.record.source, 'review');
    assert.equal(r1.record.komi, 7.5);
    assert.equal(r1.record.result, null);
    assert.deepEqual(r1.record.initialStones, []);
    assert.match(r1.record.id, /^rec-\d+-[a-z0-9]+$/);
    assert.ok(r1.record.createdAt > 0);

    const longName = '谱'.repeat(75);
    const r2 = store.saveRecord({
      name: '  ' + longName + '  ',
      source: 'weird-source',
      boardSize: 19,
      komi: 'abc',
      initialStones: 'bad',
      moves: []
    });
    assert.equal(r2.ok, true);
    assert.equal(r2.record.name, '谱'.repeat(60));
    assert.equal(Array.from(r2.record.name).length, 60);
    assert.equal(r2.record.source, 'review');
    assert.equal(r2.record.komi, 7.5);
    assert.deepEqual(r2.record.initialStones, []);

    const r3 = store.saveRecord({ boardSize: 9, komi: -5, source: 'import', moves: [] });
    assert.equal(r3.record.komi, 0);
    assert.equal(r3.record.source, 'import');
    const r4 = store.saveRecord({ boardSize: 9, komi: 100, moves: [] });
    assert.equal(r4.record.komi, 50);
    const r5 = store.saveRecord({ boardSize: 9, komi: null, moves: [] });
    assert.equal(r5.record.komi, 7.5);
    const r6 = store.saveRecord({ boardSize: 9, komi: '', moves: [] });
    assert.equal(r6.record.komi, 7.5);
    const r7 = store.saveRecord({ boardSize: 9, komi: '12.5', moves: [] });
    assert.equal(r7.record.komi, 12.5);

    // 重名允许，id 各不相同
    const sameNameA = store.saveRecord({ name: '同名棋谱', boardSize: 9, moves: [] });
    const sameNameB = store.saveRecord({ name: '同名棋谱', boardSize: 9, moves: [] });
    assert.equal(sameNameA.ok, true);
    assert.equal(sameNameB.ok, true);
    assert.notEqual(sameNameA.record.id, sameNameB.record.id);
    assert.equal(store.listRecords().filter((r) => r.name === '同名棋谱').length, 2);

    const badId = store.saveRecord({ id: 'bad\u0000id', boardSize: 9, moves: [] });
    assert.equal(badId.ok, true);
    assert.match(badId.record.id, /^rec-\d+-[a-z0-9]+$/);
  } finally {
    removeDir(dir);
  }
});

test('records：initialStones 过滤非法项并最多 25 个；moves 最多 1000 手且保留合法 x/y', () => {
  const dir = tempDir();
  try {
    const store = new Store({ dir });
    const stones = [];
    for (let i = 0; i < 35; i++) stones.push({ color: i % 2 === 0 ? 'B' : 'W', x: i % 9, y: Math.floor(i / 9) });
    stones.push(
      { color: 'X', x: 0, y: 0 },
      { color: 'B', x: -1, y: 0 },
      { color: 'B', x: 9, y: 0 },
      { color: 'B', x: '1', y: 2 },
      null
    );
    const r = store.saveRecord({ boardSize: 9, initialStones: stones, moves: [] });
    assert.equal(r.ok, true);
    assert.equal(r.record.initialStones.length, 25);
    for (const s of r.record.initialStones) {
      assert.ok(s.color === 'B' || s.color === 'W');
      assert.ok(Number.isInteger(s.x) && s.x >= 0 && s.x < 9);
      assert.ok(Number.isInteger(s.y) && s.y >= 0 && s.y < 9);
    }

    const many = [];
    for (let i = 0; i < 1005; i++) many.push({ color: i % 2 === 0 ? 'B' : 'W', move: 'D4' });
    const r2 = store.saveRecord({ boardSize: 9, moves: many });
    assert.equal(r2.ok, true);
    assert.equal(r2.record.moves.length, 1000);

    const r3 = store.saveRecord({
      boardSize: 9,
      moves: [
        { color: 'B', move: 'd4', x: 3, y: 2 },
        { color: 'W', move: 'pass', x: 1, y: 1 }
      ]
    });
    assert.equal(r3.ok, true);
    assert.deepEqual(r3.record.moves, [
      { color: 'B', move: 'D4', x: 3, y: 2 },
      { color: 'W', move: 'pass' }
    ]);
  } finally {
    removeDir(dir);
  }
});

test('records：非法 record/棋盘/moves 返回 {ok:false,error}（中文）且不写坏已有记录', () => {
  const dir = tempDir();
  try {
    const store = new Store({ dir });
    const good = store.saveRecord({ name: '保留', boardSize: 9, moves: [] });
    assert.equal(good.ok, true);
    const bads = [
      [null, /无效|对象/],
      [[], /无效|对象/],
      ['bad', /无效|对象/],
      [{ boardSize: 10, moves: [] }, /棋盘/],
      [{ boardSize: '9', moves: [] }, /棋盘/],
      [{ boardSize: 9.5, moves: [] }, /棋盘/],
      [{ boardSize: 9, moves: 'bad' }, /moves/],
      [{ boardSize: 9, moves: [null] }, /第 1 手/],
      [{ boardSize: 9, moves: [{ color: 'X', move: 'D4' }] }, /第 1 手颜色/],
      [{ boardSize: 9, moves: [{ color: 'B', move: 'I5' }] }, /第 1 手着法/],
      [{ boardSize: 9, moves: [{ color: 'B', move: 'D0' }] }, /第 1 手着法/],
      [{ boardSize: 9, moves: [{ color: 'B', move: 'D10' }] }, /第 1 手着法/],
      [{ boardSize: 9, moves: [{ color: 'B', move: 'bad' }] }, /第 1 手着法/],
      [{ boardSize: 9, moves: [{ color: 'B', move: 12 }] }, /第 1 手着法/],
      [{ boardSize: 9, moves: [{ color: 'B', move: 'D4' }, { color: 'W', move: 'K10' }] }, /第 2 手着法/]
    ];
    for (const [record, pattern] of bads) {
      const res = store.saveRecord(record);
      assert.equal(res.ok, false, '应拒绝：' + JSON.stringify(record));
      assert.equal(typeof res.error, 'string');
      assert.match(res.error, /[\u4e00-\u9fff]/);
      assert.match(res.error, pattern);
    }
    assert.deepEqual(store.listRecords(), [good.record]);
    assert.deepEqual(noTempFiles(dir), []);
  } finally {
    removeDir(dir);
  }
});

test('records：新到旧排序、同时间倒序保新、同 id 更新、深拷贝隔离', () => {
  const dir = tempDir();
  try {
    const store = new Store({ dir });
    const mk = (id, createdAt, name, extra = {}) =>
      store.saveRecord({ id, createdAt, name, boardSize: 9, moves: [], ...extra });
    assert.equal(mk('rec-a', 100, 'A').ok, true);
    assert.equal(mk('rec-b', 300, 'B').ok, true);
    assert.equal(mk('rec-c', 200, 'C').ok, true);
    assert.equal(mk('rec-d', 300, 'D').ok, true);
    assert.deepEqual(store.listRecords().map((r) => r.id), ['rec-d', 'rec-b', 'rec-c', 'rec-a']);

    // 同 id 更新：不新增记录；未提供 createdAt 时保留原 createdAt
    const updated = store.saveRecord({ id: 'rec-b', name: 'B 改名', boardSize: 13, moves: [{ color: 'B', move: 'D4' }] });
    assert.equal(updated.ok, true);
    assert.equal(updated.record.id, 'rec-b');
    assert.equal(updated.record.createdAt, 300);
    assert.equal(updated.record.name, 'B 改名');
    assert.equal(updated.record.boardSize, 13);
    const all = store.listRecords();
    assert.equal(all.length, 4);
    assert.equal(all.filter((r) => r.id === 'rec-b').length, 1);
    assert.equal(all.find((r) => r.id === 'rec-b').name, 'B 改名');

    // 深拷贝：修改返回值不影响存储
    updated.record.name = '被改坏';
    updated.record.moves[0].move = 'A1';
    assert.equal(store.getRecord('rec-b').name, 'B 改名');
    assert.equal(store.getRecord('rec-b').moves[0].move, 'D4');
    const listed = store.listRecords();
    listed[0].name = '列表被改坏';
    assert.notEqual(store.listRecords()[0].name, '列表被改坏');
    const got = store.getRecord('rec-a');
    got.name = '单条被改坏';
    assert.equal(store.getRecord('rec-a').name, 'A');

    // 显式新 id（未存在）直接采用；显式 createdAt 生效
    const explicit = store.saveRecord({ id: 'rec-custom', createdAt: 50, boardSize: 9, moves: [] });
    assert.equal(explicit.ok, true);
    assert.equal(explicit.record.id, 'rec-custom');
    assert.deepEqual(store.listRecords().map((r) => r.id).slice(-1), ['rec-custom']);
  } finally {
    removeDir(dir);
  }
});

test('records：删除成功/不存在、result 深拷贝、持久化与损坏 JSON 容错', () => {
  const dir = tempDir();
  try {
    const store = new Store({ dir });
    const r = store.saveRecord({
      boardSize: 9,
      name: '待删',
      moves: [],
      result: { winner: 'W', nested: { a: 1 }, offset: -2.5 }
    });
    assert.equal(r.ok, true);
    const result = r.record.result;
    result.nested.a = 999;
    assert.equal(store.getRecord(r.record.id).result.nested.a, 1);

    const del = store.deleteRecord(r.record.id);
    assert.deepEqual(del, { ok: true });
    assert.equal(store.getRecord(r.record.id), null);
    assert.deepEqual(store.listRecords(), []);
    const again = store.deleteRecord(r.record.id);
    assert.equal(again.ok, false);
    assert.match(again.error, /不存在/);
    assert.equal(store.deleteRecord(null).ok, false);
    assert.equal(store.deleteRecord('').ok, false);

    // 损坏 JSON → 空数组；随后可正常保存覆盖
    fs.writeFileSync(path.join(dir, 'records.json'), '{bad json', 'utf8');
    assert.deepEqual(store.listRecords(), []);
    assert.equal(store.getRecord('x'), null);
    assert.equal(store.deleteRecord('x').ok, false);
    const saved = store.saveRecord({ name: '损坏后保存', boardSize: 9, moves: [] });
    assert.equal(saved.ok, true);
    assert.equal(store.listRecords().length, 1);
    assert.doesNotThrow(() => JSON.parse(fs.readFileSync(path.join(dir, 'records.json'), 'utf8')));

    // 文件不是数组/含坏项时容错，合法项仍可读
    fs.writeFileSync(path.join(dir, 'records.json'), JSON.stringify({ x: 1 }), 'utf8');
    assert.deepEqual(store.listRecords(), []);
    fs.writeFileSync(
      path.join(dir, 'records.json'),
      JSON.stringify([
        { bad: true },
        { id: 'rec-ok', boardSize: 9, komi: 7.5, name: '合法', moves: [], source: 'review', createdAt: 123 },
        { id: 'rec-bad-size', boardSize: 10, moves: [] }
      ]),
      'utf8'
    );
    const list = store.listRecords();
    assert.equal(list.length, 1);
    assert.equal(list[0].id, 'rec-ok');
    assert.equal(list[0].name, '合法');
    assert.equal(list[0].createdAt, 123);
  } finally {
    removeDir(dir);
  }
});

test('records：最多保留 300 条，新存先删最旧（新记录即使 createdAt 较旧也保留）', () => {
  const dir = tempDir();
  try {
    const seeded = [];
    for (let i = 0; i < 300; i++) {
      seeded.push({
        id: 'rec-' + String(i).padStart(3, '0'),
        name: '旧棋谱' + i,
        createdAt: 1000 + i,
        source: 'review',
        boardSize: 9,
        komi: 7.5,
        initialStones: [],
        moves: [],
        result: null
      });
    }
    fs.writeFileSync(path.join(dir, 'records.json'), JSON.stringify(seeded), 'utf8');
    const store = new Store({ dir });
    assert.equal(store.listRecords().length, 300);

    const first = store.saveRecord({ name: '新棋谱甲', boardSize: 9, moves: [], createdAt: 99999 });
    assert.equal(first.ok, true);
    let list = store.listRecords();
    assert.equal(list.length, 300);
    assert.equal(list.some((r) => r.id === 'rec-000'), false, '最旧记录应被删除');
    assert.equal(list[0].id, first.record.id);
    assert.equal(list.some((r) => r.id === 'rec-001'), true);

    const second = store.saveRecord({ name: '新棋谱乙', boardSize: 9, moves: [], createdAt: 1 });
    assert.equal(second.ok, true);
    list = store.listRecords();
    assert.equal(list.length, 300);
    assert.equal(list.some((r) => r.id === 'rec-001'), false, '再次新存应继续删除当前最旧的现有记录');
    assert.equal(list.some((r) => r.id === second.record.id), true, '本次新存记录必须保留');
    assert.equal(list.some((r) => r.id === 'rec-002'), true);
    assert.deepEqual(noTempFiles(dir), []);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'records.json'), 'utf8')).length, 300);
  } finally {
    removeDir(dir);
  }
});

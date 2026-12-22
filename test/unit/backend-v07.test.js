'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { GoGame } = require('../../src/main/go-engine');
const Lessons = require('../../src/main/lessons');
const { Store, DEFAULT_SETTINGS } = require('../../src/main/storage');
const { toSgf, parseSgf } = require('../../src/main/sgf');
const pkg = require('../../package.json');

function tempDir(prefix = 'dafeiyu-v07-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}
function removeDir(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
}

test('v0.7 GoGame：9 路吃子模式达到目标即胜，记录/撤销/非 9 路边界正确', () => {
  const setup = [
    { color: 'B', x: 4, y: 4 }, { color: 'W', x: 3, y: 4 }, { color: 'W', x: 5, y: 4 }, { color: 'W', x: 4, y: 3 }
  ];
  const g = new GoGame({ size: 9, initialStones: setup, captureGoal: 3 });
  assert.equal(g.captureGoal, 3);
  assert.equal(g.turn, 'W');
  g.captures.W = 2; // 模拟已提过 2 子，这一手提 1 子正好达到 3 子目标
  const res = g.play(4, 5);
  assert.equal(res.ok, true);
  assert.equal(res.captured.length, 1);
  assert.equal(g.captures.W, 3);
  assert.deepEqual(g.result, { winner: 'W', reason: 'capture', captured: 3, target: 3 });
  const json = g.toJSON();
  assert.equal(json.captureGoal, 3);
  const restored = GoGame.fromJSON(json);
  assert.equal(restored.captureGoal, 3);
  assert.equal(restored.result.reason, 'capture');
  assert.deepEqual(restored.result, g.result);
  const undone = restored.undo(1);
  assert.equal(undone.ok, true);
  assert.equal(restored.result, null);
  assert.equal(restored.captures.W, 0, '撤销后按真实历史重放提子数，并清除吃子胜利结果');
  // 13 路不启用吃子目标；未达到目标也不结束
  assert.equal(new GoGame({ size: 13, initialStones: setup, captureGoal: 3 }).captureGoal, 0);
  const g5 = new GoGame({ size: 9, initialStones: setup, captureGoal: 5 });
  g5.captures.W = 2;
  assert.equal(g5.play(4, 5).ok, true);
  assert.equal(g5.result, null);
  assert.deepEqual(g5.captures, { B: 0, W: 3 });
});

test('v0.7 lessons：空一路正确称为拆一，并纠正拆二课程固定话术', () => {
  Lessons.setCoordinateStyle('native');
  try {
    const course = Lessons.getCourse('extension');
    assert.equal(course.title, '拆边与拆一');
    assert.equal(course.steps[1].title, '摆出拆一');
    assert.match(course.steps[1].teach.join(' '), /空一个交叉点/);
    assert.match(course.steps[1].correct.join(' '), /这就是拆一/);
    assert.match(course.steps[1].explain, /拆二要在中间空两路/);
    assert.equal(course.steps.at(-1).teach.join(' ').includes('本课摆的是拆一'), true);
    assert.ok(course.steps.slice(0, 3).every((s) => !JSON.stringify(s).includes('拆二') || /拆二要比|拆二要在|空两路才叫拆二/.test(JSON.stringify(s))));
    const reply = Lessons.localTutorReply({ message: '为什么是拆一？', courseId: 'extension', stepIndex: 1, phase: 'await' });
    assert.match(reply.reply, /空一个交叉点/);
    assert.match(reply.reply, /空两个交叉点/);
    assert.match(Lessons.conceptLines.extension, /空一个交叉点叫「拆一」/);
  } finally {
    Lessons.setCoordinateStyle('native');
  }
});

test('v0.7 lessons：坐标类型 numeric / letter / hanzi 统一转换所有教程与固定话术', () => {
  try {
    assert.equal(Lessons.formatCoordinateText('(5,3)', 'letter'), 'F4');
    assert.equal(Lessons.formatCoordinateText('(5,3)', 'numeric'), '6-4');
    assert.equal(Lessons.formatCoordinateText('(5,3)', 'hanzi'), '六-四');
    assert.equal(Lessons.formatCoordinateText('C3', 'numeric'), '3-3');
    assert.equal(Lessons.formatCoordinateText('C3', 'hanzi'), '三-三');
    assert.equal(Lessons.formatCoordinateText('4-4', 'letter'), 'D4');
    assert.equal(Lessons.formatCoordinateText('4-4', 'hanzi'), '四-四');
    assert.equal(Lessons.formatCoordinateText('3-4 的小目', 'letter'), 'C4/D3 的小目');
    assert.equal(Lessons.formatCoordinateText('C3', 'letter'), 'C3');
  } finally {
    Lessons.setCoordinateStyle('native');
  }
  try {
    Lessons.setCoordinateStyle('letter');
    let c = Lessons.getCourse('extension');
    assert.match(c.steps[1].teach.join(' '), /F4/);
    assert.match(c.steps[1].explain, /从 D4 的黑子/);
    let b = Lessons.getCourse('board-basics');
    assert.match(b.steps[2].teach[1], /坐标 C3/);
    assert.match(b.steps[2].explain, /C3、G3、C7、G7/);
    Lessons.setCoordinateStyle('numeric');
    c = Lessons.getCourse('extension');
    assert.match(c.steps[1].teach.join(' '), /6-4/);
    b = Lessons.getCourse('board-basics');
    assert.match(b.steps[2].teach[1], /坐标 3-3/);
    assert.equal(/[A-HJ-T]\d/.test(JSON.stringify(b)), false, 'numeric 模式讲义不应残留字母坐标');
    const ctx = Lessons.getLessonContext('board-basics', 2, 'await');
    assert.match(ctx.question + ctx.explain, /3-3/);
    const reply = Lessons.localTutorReply({ message: '提示', courseId: 'board-basics', stepIndex: 2, phase: 'await' });
    assert.match(reply.reply, /3-3/);
    Lessons.setCoordinateStyle('hanzi');
    c = Lessons.getCourse('extension');
    assert.match(c.steps[1].teach.join(' '), /六-四/);
    b = Lessons.getCourse('board-basics');
    assert.match(b.steps[2].explain, /三-三、七-三、三-七、七-七/);
    assert.equal(JSON.stringify(Lessons.listCourses()).includes('v0.7'), false);
  } finally {
    Lessons.setCoordinateStyle('native');
  }
});

test('v0.7 storage：收藏星标持久化、更新不丢收藏、可取消收藏', () => {
  const dir = tempDir();
  try {
    const store = new Store({ dir });
    const base = { name: '测试棋谱', source: 'game', boardSize: 9, komi: 7.5, moves: [{ color: 'B', move: 'E5', x: 4, y: 4 }] };
    const saved = store.saveRecord(base);
    assert.equal(saved.ok, true);
    assert.equal(Object.prototype.hasOwnProperty.call(saved.record, 'favorite'), false);
    const starred = store.saveRecord(Object.assign({}, saved.record, { favorite: true }));
    assert.equal(starred.record.favorite, true);
    assert.equal(store.getRecord(saved.record.id).favorite, true);
    // 复盘里保存旧记录时不带 favorite：应保留收藏
    const resumed = store.saveRecord({ name: '改名后的棋谱', source: 'review', boardSize: 9, komi: 7.5, moves: [], id: saved.record.id });
    assert.equal(resumed.record.favorite, true);
    assert.equal(resumed.record.name, '改名后的棋谱');
    const unstarred = store.saveRecord(Object.assign({}, resumed.record, { favorite: false }));
    assert.equal(unstarred.record.favorite, undefined);
    assert.equal(store.getRecord(saved.record.id).favorite, undefined);
    assert.equal(store.listRecords().length, 1);
  } finally {
    removeDir(dir);
  }
});

test('v0.7.2 storage：默认全屏、无边框迁移窗口、坐标固定字母数字、吃子模式校验', () => {
  assert.equal(pkg.version, '0.8.2');
  assert.equal(DEFAULT_SETTINGS.windowMode, 'fullscreen');
  assert.equal(DEFAULT_SETTINGS.coordinateStyle, 'letter');
  assert.equal(DEFAULT_SETTINGS.captureMode, 'normal');
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ version: 1, windowMode: 'window', coordinateStyle: 'numeric' }), 'utf8');
    const old = new Store({ dir }).getSettings();
    assert.equal(old.windowMode, 'fullscreen', '旧默认 window 只迁移一次到 fullscreen');
    assert.equal(old.coordinateStyle, 'letter', 'v0.7.2 起旧 numeric 坐标设置统一归一为 letter');
    const saved = new Store({ dir });
    const setWindow = saved.saveSettings({ windowMode: 'window', coordinateStyle: 'hanzi', captureMode: 'capture5' });
    assert.equal(setWindow.windowMode, 'window');
    assert.equal(setWindow.coordinateStyle, 'letter', '坐标类型不再可切换，一律 letter');
    assert.equal(setWindow.captureMode, 'capture5');
    assert.equal(new Store({ dir }).getSettings().windowMode, 'window', '新 schema 下用户主动选择窗口应保留');
    const s = saved.saveSettings({ coordinateStyle: 'bad', captureMode: 'capture9' });
    assert.equal(s.coordinateStyle, 'letter');
    assert.equal(s.captureMode, 'capture5');
    assert.equal(saved.saveSettings({ coordinateStyle: 'numeric', captureMode: 'normal' }).captureMode, 'normal');
    assert.equal(saved.saveSettings({ windowMode: 'frameless' }).windowMode, 'window', 'frameless 旧值/非法新选择迁移为 window');
    assert.equal(saved.saveSettings({ windowMode: 'fullscreen' }).windowMode, 'fullscreen');
  } finally {
    removeDir(dir);
  }
});

test('v0.7 SGF：导出保留认输/吃子赛/数子结果，RE 不破坏旧导出前缀', () => {
  const base = { boardSize: 9, komi: 7.5, moves: [{ color: 'B', move: 'E5' }], name: '结果测试' };
  const capture = toSgf(Object.assign({}, base, { result: { winner: 'B', reason: 'capture', captured: 3, target: 3 } }));
  assert.match(capture, /^\(;GM\[1\]FF\[4\]CA\[UTF-8\]AP\[大肥鱼GO:0\.8\.2\]SZ\[9\]KM\[7\.5\]GN\[结果测试\]/);
  assert.match(capture, /RE\[B\+Capture\]/);
  assert.match(capture, /;B\[ee\]\)$/);
  assert.match(toSgf(Object.assign({}, base, { result: { winner: 'W', reason: 'resign' } })), /RE\[W\+R\]/);
  assert.match(toSgf(Object.assign({}, base, { result: { winner: 'W', reason: 'two_pass', margin: 3.5 } })), /RE\[W\+3\.5\]/);
  assert.match(toSgf(Object.assign({}, base, { result: { winner: 'draw', reason: 'two_pass', margin: 0 } })), /RE\[0\]/);
  assert.equal(/RE\[/.test(toSgf(base)), false);
  const parsed = parseSgf(capture);
  assert.equal(parsed.boardSize, 9);
  assert.equal(parsed.moves.length, 1);
  assert.equal(parsed.moves[0].move, 'E5');
});

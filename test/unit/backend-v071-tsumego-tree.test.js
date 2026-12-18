'use strict';

// v0.7.1 完整变化树 / 多手判题的数据契约测试。
// 这里只读 catalog 与渲染源码，不启动 Electron；交互流程由 test/electron-smoke.js 覆盖。

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'tsumego', 'catalog.json'), 'utf8'));
const puzzles = catalog.puzzles;
const byId = (id) => puzzles.find((p) => p.id === id);

function nodeHasCorrect(node) {
  return !!node.correct || (node.children || []).some(nodeHasCorrect);
}
function flatten(tree) {
  const out = [];
  (function walk(list, depth, expected) {
    for (const n of list) {
      out.push({ node: n, depth, expected });
      walk(n.children || [], depth + 1, expected === 'B' ? 'W' : 'B');
    }
  })(tree, 0, null);
  return out;
}
function countNodes(tree) {
  let n = 0;
  (function walk(list) { for (const x of list) { n++; walk(x.children || []); } })(tree);
  return n;
}
function shortestAcceptedPath(p) {
  // 搜索一条按前端规则可解的最短路径（做题方 accep/对手仍成立/Correct 节点或叶节点即结束）。
  function playerOk(n) {
    if (n.c !== p.turn) return false;
    if (p.answerType === 'explicit-correct') return nodeHasCorrect(n);
    if (p.answerType === 'reference-unmarked') return !n.tr;
    return p.answerType === 'reference-variations' || p.answerType === 'reference-mainline';
  }
  function oppOk(node) {
    const kids = (node && node.children) || [];
    if (!kids.length) return [];
    if (p.answerType === 'explicit-correct') return kids.filter(nodeHasCorrect).length ? kids.filter(nodeHasCorrect) : kids;
    if (p.answerType === 'reference-unmarked') return kids.filter((n) => !n.tr).length ? kids.filter((n) => !n.tr) : kids;
    return kids;
  }
  function solved(node) {
    if (p.answerType === 'explicit-correct') return !!node.correct;
    return !(node.children && node.children.length);
  }
  let best = null;
  function dfs(children, path, playerTurn) {
    for (const n of children) {
      if (playerTurn ? !playerOk(n) : !oppOk({ children }).includes(n)) continue;
      const np = path.concat([n]);
      if (solved(n)) { if (!best || np.length < best.length) best = np; continue; }
      if (n.children && n.children.length) dfs(n.children, np, !playerTurn);
    }
  }
  dfs(p.tree, [], true);
  return best;
}

test('schema v2 / 全量树统计与 v0.7.0 答案题数保持一致', () => {
  assert.equal(catalog.schemaVersion, 2);
  assert.equal(catalog.total, 7258);
  let nonEmpty = 0, nodes = 0, passes = 0, correct = 0, tr = 0, almost = 0;
  for (const p of puzzles) {
    assert.ok(Array.isArray(p.tree), `${p.id}: tree 应为数组`);
    if (p.tree.length) nonEmpty++;
    for (const x of flatten(p.tree)) {
      nodes++;
      if (x.node.pass) passes++;
      if (x.node.correct) correct++;
      if (x.node.tr) tr++;
      if (x.node.almost) almost++;
    }
  }
  assert.equal(nonEmpty, 2477, '2,476 道有答案题 + heart-go 原始树');
  assert.equal(nodes, 59593);
  assert.equal(passes, 3, '完整树保留 3 个 pass');
  assert.equal(correct, 1916);
  assert.equal(tr, 160);
  assert.equal(almost, 4);
  assert.equal(puzzles.filter((p) => p.answers.length > 0).length, 2476);
  assert.equal(puzzles.filter((p) => p.answers.length > 1).length, 54);
  assert.equal(puzzles.filter((p) => p.answerType === 'none').length, 4782);
});

test('所有树路径颜色交替、同级着法唯一、坐标合法、pass 无坐标', () => {
  for (const p of puzzles) {
    const seen = new Set();
    (function walk(list, expected, where) {
      const siblings = new Set();
      for (const n of list) {
        assert.ok(n.c === 'B' || n.c === 'W', `${p.id} ${where}: 颜色非法`);
        assert.equal(n.c, expected, `${p.id} ${where}: 颜色未交替`);
        const key = `${n.c}|${n.pass ? 'pass' : `${n.x},${n.y}`}`;
        assert.ok(!siblings.has(key), `${p.id} ${where}: 同级重复着法 ${key}`);
        siblings.add(key);
        if (n.pass) {
          assert.ok(n.x === undefined && n.y === undefined, `${p.id}: pass 不应带坐标`);
        } else {
          assert.ok(Number.isInteger(n.x) && Number.isInteger(n.y) && n.x >= 0 && n.y >= 0 && n.x < p.boardSize && n.y < p.boardSize, `${p.id}: 坐标越界`);
        }
        const id = `${where}/${key}`;
        assert.ok(!seen.has(id), `${p.id}: 路径环/重复 ${id}`);
        seen.add(id);
        walk(n.children || [], expected === 'B' ? 'W' : 'B', id);
      }
    })(p.tree, p.turn, '');
  }
});

test('answers 与完整树根节点的可接受首手逐题一致', () => {
  for (const p of puzzles) {
    let expected;
    if (p.answerType === 'none') expected = [];
    else if (p.answerType === 'explicit-correct') expected = p.tree.filter((n) => !n.pass && nodeHasCorrect(n)).map((n) => [n.x, n.y]);
    else if (p.answerType === 'reference-unmarked') expected = p.tree.filter((n) => !n.tr && !n.pass).map((n) => [n.x, n.y]);
    else expected = p.tree.filter((n) => !n.pass).map((n) => [n.x, n.y]);
    assert.deepEqual(
      [...p.answers].map((a) => a.join(',')).sort(),
      [...new Set(expected.map((a) => a.join(',')))].sort(),
      `${p.id}: answers 与 tree 根候选不一致`
    );
  }
});

test('ggg-easy-01：显式正解树保留多手分支与 Also correct；首手只有 Brs 可走', () => {
  const p = byId('ggg-easy-01');
  assert.equal(p.answerType, 'explicit-correct');
  assert.deepEqual(p.answers, [[17, 18]]);
  assert.equal(p.tree.filter(nodeHasCorrect).length, 1, '只有 Brs 分支能到达 Correct');
  const first = p.tree.find(nodeHasCorrect);
  assert.equal(first.c, 'B');
  assert.equal(first.correct, undefined, '首手不是终点，Correct 在后续节点');
  const auto = first.children.find(nodeHasCorrect);
  assert.equal(auto.c, 'W');
  assert.equal(auto.correct, undefined);
  const next = auto.children.filter(nodeHasCorrect);
  assert.equal(next.length, 2, 'Wrr 后 Bns 与 Bps 都被标注为正解');
  assert.ok(next.every((n) => n.correct === true), '两个后续节点都带 Correct/Also correct 注释');
  assert.ok(p.tree.some((n) => !nodeHasCorrect(n)), '错误分支仍保留在完整树中');
});

test('ggg-easy-30：两个 Correct 首手、对手两个仍可胜应手，均保留在树中', () => {
  const p = byId('ggg-easy-30');
  const goodFirst = p.tree.filter(nodeHasCorrect);
  assert.equal(goodFirst.length, 2);
  assert.deepEqual(goodFirst.map((n) => [n.x, n.y]), p.answers);
  const first = goodFirst[0];
  const opp = first.children.filter(nodeHasCorrect);
  assert.equal(opp.length, 2, '对手两种应手都仍通向 Correct，可切换');
  assert.ok(opp.every((n) => n.children.some((c) => c.correct)));
});

test('qjzm-a-02：TR 错解保留且仅未标 TR 的首手/后续可接受', () => {
  const p = byId('qjzm-a-02');
  assert.equal(p.answerType, 'reference-unmarked');
  const wrong = p.tree.find((n) => n.tr);
  assert.ok(wrong && !p.answers.some((a) => a[0] === wrong.x && a[1] === wrong.y), 'TR 首手不计入 answers');
  const good = p.tree.find((n) => !n.tr);
  assert.deepEqual(p.answers, [[good.x, good.y]]);
  assert.ok(good.children[0] && good.children[0].children[0], '正确分支从首手延伸至对手应手与后续手');
  // 更深层的 TR 保留在完整树：qjzm-1-17 的 Wob[TR] 是第 3 手。
  const deep = byId('qjzm-1-17');
  const deepTr = flatten(deep.tree).find((x) => x.node.tr);
  assert.ok(deepTr && deepTr.depth >= 2, '第 2 层以后的 TR 节点也保留在完整树中');
  assert.ok(!deep.answers.some((a) => a[0] === deepTr.node.x && a[1] === deepTr.node.y), '深层 TR 不会进入可接受首手');
});

test('qjzm-1-3：两处未标 TR 首手都接受，且多手路径长度不同', () => {
  const p = byId('qjzm-1-3');
  assert.equal(p.answerType, 'reference-unmarked');
  assert.equal(p.tree.length, 2);
  const branchDepth = (n) => 1 + (n.children && n.children.length ? branchDepth(n.children[0]) : 0);
  assert.equal(branchDepth(p.tree[0]), 3, '第一分支 3 手结束');
  assert.equal(branchDepth(p.tree[1]), 5, '第二分支 5 手结束');
  assert.equal(flatten(p.tree)[0].node.c, 'B');
});

test('reference-mainline/reference-variations：线性或分支树完整保留，非唯一标注', () => {
  const gzp = byId('gzp1-0001');
  assert.equal(gzp.answerType, 'reference-mainline');
  assert.equal(gzp.tree.length, 1);
  assert.ok(countNodes(gzp.tree) > 10);
  assert.equal(flatten(gzp.tree).filter((x) => (x.node.children || []).length > 1).length, 0, 'gzp 是单线树');
  const xl = byId('xuanlan-xl01');
  assert.equal(xl.answerType, 'reference-variations');
  assert.ok(flatten(xl.tree).some((x) => (x.node.children || []).length > 1), 'xuanlan 保留多分支');
  const passNode = flatten(xl.tree).map((x) => x.node).find((n) => n.pass);
  assert.ok(passNode && passNode.c === 'B', 'xl01 的 B[] pass 保留在树中');
});

test('none：无答案题保留原树也绝不进入判题；heart-go 不计 answers/正确节点', () => {
  const heart = byId('ggg-other-heart-go-problem');
  assert.equal(heart.answerType, 'none');
  assert.equal(heart.answers.length, 0);
  assert.equal(heart.solution.length, 0);
  assert.ok(countNodes(heart.tree) > 100, '原始 2 条心形参考变化仍保留在 tree');
  assert.equal(flatten(heart.tree).filter((x) => x.node.correct || x.node.tr).length, 0);
  const pure = byId('col-cho1-001');
  assert.equal(pure.answerType, 'none');
  assert.equal(pure.tree.length, 0);
});

test('完整树足以支持多手解题：2,399 题最短路径需要做题方至少走 2 手', () => {
  let need1 = 0, need2 = 0, need3 = 0, solvedChecked = 0;
  const types = new Set(['explicit-correct', 'reference-unmarked', 'reference-variations', 'reference-mainline']);
  for (const p of puzzles) {
    if (!types.has(p.answerType)) continue;
    const path = shortestAcceptedPath(p);
    assert.ok(path && path.length >= 1, `${p.id}: 应找到可解路径`);
    assert.equal(path[0].c, p.turn, `${p.id}: 首手应是做题方`);
    // 终点必须是合法停止点。
    if (p.answerType === 'explicit-correct') assert.ok(path[path.length - 1].correct, `${p.id}: 显式题应终止于 Correct 节点`);
    else assert.equal((path[path.length - 1].children || []).length, 0, `${p.id}: 参考题应终止于叶节点`);
    const userMoves = path.filter((n) => n.c === p.turn).length;
    if (userMoves === 1) need1++;
    if (userMoves >= 2) need2++;
    if (userMoves >= 3) need3++;
    solvedChecked++;
  }
  assert.equal(solvedChecked, 2476);
  assert.equal(need1, 77);
  assert.equal(need2, 2399);
  assert.equal(need3, 2009);
});

test('前端判题不使用 KataGo / api.analyze；无答案题只作预览', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'puzzles.js'), 'utf8');
  assert.ok(!/\.analyze\s*\(/.test(src), 'puzzles.js 不应调用 dafeiyu.analyze');
  assert.ok(!/ensureEngineAnswer|engineAnswers|engine\.request|engine\.answer/.test(src), '旧 KataGo 判题代码应已移除');
  assert.ok(src.includes('无答案 · 仅题面预览'));
  assert.ok(src.includes('getRevealPoints(p)') && src.includes('finishAutoState(p'));
  assert.ok(src.includes('isSolvedNode(p, node)') && src.includes('state.autoPick'));
});

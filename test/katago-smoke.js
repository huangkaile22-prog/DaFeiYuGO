'use strict';

/**
 * KataGo 真实引擎冒烟测试（不依赖外网 / DeepSeek Key）
 *
 * 运行：node test/katago-smoke.js
 * 可通过环境变量覆盖：
 *   DAFEIYU_KATAGO_DIR       KataGo runtime 目录（默认 vendor/katago/runtime）
 *   DAFEIYU_KATAGO_WORK_DIR  可写工作目录（默认 os.tmpdir()/dafeiyu-katago-smoke-*）
 *
 * 验证：启动常驻分析进程 → 空 9 路 20 visits 分析 → getMove 返回棋 → 走几手后再分析/给棋
 *       → avoidMoves 生效 → 难度访问数 → stop 结束进程（无残留）→ 可重启。
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { KataGoEngine } = require('../src/main/katago');
const { GoGame } = require('../src/main/go-engine');

const runtimeDir = process.env.DAFEIYU_KATAGO_DIR || path.resolve(__dirname, '..', 'vendor', 'katago', 'runtime');
const useTempWorkDir = !process.env.DAFEIYU_KATAGO_WORK_DIR;
const workDir =
  process.env.DAFEIYU_KATAGO_WORK_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'dafeiyu-katago-smoke-'));
fs.mkdirSync(workDir, { recursive: true });

const timings = {};

function msSince(start) {
  return Math.round(Number(process.hrtime.bigint() - start) / 1e6);
}

function isProcessAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function assertValidGtpMove(move, size, allowPass = false) {
  assert.equal(typeof move, 'string');
  if (move === 'pass') {
    assert.equal(allowPass, true, '不允许 pass 时出现了 pass');
    return;
  }
  const coords = GoGame.gtpToCoords(move, size);
  assert.ok(coords, `不是合法 GTP 坐标：${move}`);
}

function assertRoot(root, allowedPlayers) {
  assert.equal(typeof root, 'object');
  assert.ok(Number.isFinite(root.winrate) && root.winrate >= 0 && root.winrate <= 1, 'root.winrate 应在 0..1');
  assert.ok(Number.isFinite(root.scoreLead), 'root.scoreLead 应为数字');
  assert.ok(Number.isInteger(root.visits) && root.visits > 0, 'root.visits 应为正整数');
  assert.ok(allowedPlayers.includes(root.currentPlayer), 'root.currentPlayer 应为 ' + allowedPlayers.join('/'));
}

function assertAnalysisMoves(moves, size) {
  assert.ok(Array.isArray(moves) && moves.length >= 1, 'moves 应至少有一个候选');
  assert.ok(moves.length <= 100, 'moves 数量异常：' + moves.length);
  moves.forEach((m, i) => {
    assert.equal(typeof m.move, 'string');
    assertValidGtpMove(m.move, size, true);
    assert.ok(Number.isFinite(m.winrate), `moves[${i}].winrate 应为数字`);
    assert.ok(Number.isFinite(m.scoreLead), `moves[${i}].scoreLead 应为数字`);
    assert.ok(Number.isInteger(m.visits) && m.visits >= 0, `moves[${i}].visits 应为整数`);
    assert.ok(Number.isFinite(m.prior), `moves[${i}].prior 应为数字`);
    assert.ok(Number.isInteger(m.order), `moves[${i}].order 应为整数`);
    assert.ok(Array.isArray(m.pv) && m.pv.length >= 1, `moves[${i}].pv 应为数组`);
  });
}

async function main() {
  const totalStart = process.hrtime.bigint();
  console.log('[katago-smoke] runtimeDir =', runtimeDir);
  console.log('[katago-smoke] workDir    =', workDir);

  const engine = new KataGoEngine({
    runtimeDir,
    workDir,
    startTimeoutMs: 45000,
    requestTimeoutMs: 60000,
    random: () => 0 // 冒烟测试用确定性随机源，便于断言 serious/master 取访问数最高者
  });
  const statuses = [];
  engine.on('status', (s) => {
    statuses.push(s.status);
    console.log(`[status] ${s.status} ready=${s.ready} ${s.message || ''}`);
  });
  engine.on('error', (err) => {
    console.error('[engine error]', err && err.message ? err.message : err);
  });

  try {
    // 1. 启动
    let t = process.hrtime.bigint();
    await engine.start();
    timings.startMs = msSince(t);
    assert.equal(engine.ready, true);
    assert.equal(engine.status, 'ready');
    const st = engine.getStatus();
    assert.equal(st.ready, true);
    assert.equal(st.status, 'ready');
    assert.equal(typeof st.message, 'string');
    assert.equal(typeof st.backend, 'string');
    assert.equal(typeof st.model, 'string');
    assert.ok(st.backend.length > 0 && st.model.length > 0);
    assert.ok(statuses.includes('starting') && statuses.includes('ready'));
    assert.equal(fs.existsSync(path.join(workDir, 'logs')), true, '应有可写 workDir/logs 目录');
    console.log(`✔ start 就绪（${timings.startMs} ms，backend=${st.backend}，model=${st.model}）`);

    // 2. 空 9 路 20 visits 分析
    t = process.hrtime.bigint();
    const empty = await engine.analyze({ boardSize: 9, moves: [], komi: 7.5, maxVisits: 20 });
    timings.emptyAnalyzeMs = msSince(t);
    assert.equal(empty.ok, true, '空盘分析失败：' + (empty.ok ? '' : empty.error));
    assertRoot(empty.root, ['B']);
    assertAnalysisMoves(empty.moves, 9);
    assert.ok(empty.moves[0].visits > 0);
    assert.equal(empty.ownership, undefined);
    console.log(
      `✔ 空 9 路 20 visits 分析（${timings.emptyAnalyzeMs} ms，root.visits=${empty.root.visits}，候选 ${empty.moves.length} 个，首选 ${empty.moves[0].move}）`
    );

    // 固定黑方视角只影响形势判断，不影响下一次常规分析。
    for (const size of [9, 13, 19]) {
      const game = new GoGame({ size, komi: 7.5 });
      assert.ok(game.play(2, 2).ok);
      const snapshot = () => require('../src/renderer/kata-position').snapshot(game);
      const one = await engine.judgePosition(snapshot());
      assert.ok(one.ok, one.error);
      assert.equal(one.currentPlayer, 'W');
      assert.equal(one.ownership.length, size * size);
      assert.ok(one.ownership[2 * size + 2] > 0, '白行棋时黑子仍为黑正');
      assert.ok(game.pass().ok);
      const passed = await engine.judgePosition(snapshot());
      assert.ok(passed.ok, passed.error);
      assert.equal(passed.currentPlayer, 'B');
      assert.ok(passed.blackLead > 0 && passed.ownership[2 * size + 2] > 0);
      assert.equal(passed.moveNumber, 2);
      assert.ok(game.undo(1).ok);
      const undo = await engine.judgePosition(snapshot());
      assert.ok(undo.ok, undo.error);
      assert.equal(undo.moveNumber, 1);
      assert.equal(undo.currentPlayer, 'W');
      const standard = await engine.analyze({ ...snapshot(), includeOwnership: true, maxVisits: 24 });
      assert.ok(standard.ownership[2 * size + 2] < 0, '普通分析仍按行棋方返回');
      console.log('✔ ' + size + ' 路真实形势判断、停一手、悔棋与常规分析视角隔离');
    }
    const handicap = await engine.judgePosition({
      boardSize: 19, komi: 0.5, turn: 'W', initialStones: [['B', 'D4'], ['B', 'Q16']], moves: []
    });
    assert.ok(handicap.ok && handicap.blackLead > 0 && handicap.currentPlayer === 'W', handicap.error);
    console.log('✔ 让两子形势判断保留 0.5 贴目及白先');

    // 3. 空盘 getMove：relaxed 返回非 pass 合法棋
    t = process.hrtime.bigint();
    const move1 = await engine.getMove({
      boardSize: 9,
      moves: [],
      komi: 7.5,
      difficulty: 'relaxed',
      avoidMoves: [],
      allowPass: false
    });
    timings.emptyGetMoveMs = msSince(t);
    assert.equal(move1.ok, true, '空盘 getMove 失败：' + (move1.ok ? '' : move1.error));
    assertValidGtpMove(move1.move, 9, false);
    assert.notEqual(move1.move, 'pass');
    assert.ok(move1.selected && move1.selected.move === move1.move);
    assertAnalysisMoves(move1.analysis.moves, 9);
    assertRoot(move1.analysis.root, ['B']);
    assert.ok(move1.selected.visits > 0);
    assert.ok(move1.moveLoss >= 0 && Number.isFinite(move1.moveLoss));
    assert.ok(move1.winrateLoss >= 0 && Number.isFinite(move1.winrateLoss));
    assert.ok(Math.abs(move1.moveLoss - Math.max(0, move1.analysis.root.scoreLead - move1.selected.scoreLead)) < 1e-9);
    assert.ok(Math.abs(move1.winrateLoss - Math.max(0, move1.analysis.root.winrate - move1.selected.winrate)) < 1e-9);
    console.log(
      `✔ 空盘 getMove（relaxed，${timings.emptyGetMoveMs} ms）→ ${move1.move}（visits=${move1.selected.visits}，moveLoss=${move1.moveLoss.toFixed(3)}，winrateLoss=${move1.winrateLoss.toFixed(4)}）`
    );

    // 3b. v0.2：让子初始子（9 路 2 子：右上 G7、左下 C3）分析 + getMove，currentPlayer 应为 W
    const handicapStones = [
      ['B', 'G7'],
      ['B', 'C3']
    ];
    t = process.hrtime.bigint();
    const handicapAnalysis = await engine.analyze({
      boardSize: 9,
      moves: [],
      komi: 0.5,
      maxVisits: 20,
      initialStones: handicapStones
    });
    timings.initialStonesAnalyzeMs = msSince(t);
    assert.equal(handicapAnalysis.ok, true, 'initialStones 分析失败：' + (handicapAnalysis.ok ? '' : handicapAnalysis.error));
    assertRoot(handicapAnalysis.root, ['W']);
    assert.equal(handicapAnalysis.root.currentPlayer, 'W', '让子局初始（无落子）应轮到白方 W');
    assertAnalysisMoves(handicapAnalysis.moves, 9);
    t = process.hrtime.bigint();
    const handicapMove = await engine.getMove({
      boardSize: 9,
      moves: [],
      komi: 0.5,
      initialStones: handicapStones,
      difficulty: 'casual',
      avoidMoves: [],
      allowPass: false
    });
    timings.initialStonesGetMoveMs = msSince(t);
    assert.equal(handicapMove.ok, true, 'initialStones getMove 失败：' + (handicapMove.ok ? '' : handicapMove.error));
    assertValidGtpMove(handicapMove.move, 9, false);
    assert.ok(handicapMove.selected && handicapMove.selected.move === handicapMove.move);
    assertRoot(handicapMove.analysis.root, ['W']);
    assert.equal(handicapMove.analysis.root.currentPlayer, 'W');
    assert.ok(handicapMove.selected.visits > 0);
    assert.ok(handicapMove.moveLoss >= 0 && handicapMove.winrateLoss >= 0);
    console.log(
      `✔ 让子 2 子 initialStones 分析/给棋（${timings.initialStonesAnalyzeMs}+${timings.initialStonesGetMoveMs} ms，currentPlayer=${handicapAnalysis.root.currentPlayer}，白方应手 ${handicapMove.move}）`
    );

    // 4. 走几手后分析（B E5, W D4, B F3）
    const moves = [
      ['B', 'E5'],
      ['W', 'D4'],
      ['B', 'F3']
    ];
    const replay = new GoGame({ size: 9, komi: 7.5 });
    for (const [color, mv] of moves) {
      assert.equal(replay.turn, color);
      const c = GoGame.gtpToCoords(mv, 9);
      assert.ok(c);
      assert.equal(replay.play(c.x, c.y).ok, true);
    }
    assert.equal(replay.turn, 'W');

    t = process.hrtime.bigint();
    const mid = await engine.analyze({ boardSize: 9, moves, komi: 7.5, maxVisits: 30 });
    timings.midAnalyzeMs = msSince(t);
    assert.equal(mid.ok, true, '走几手后分析失败：' + (mid.ok ? '' : mid.error));
    assertRoot(mid.root, ['W']);
    assert.equal(mid.root.currentPlayer, 'W');
    assertAnalysisMoves(mid.moves, 9);
    console.log(
      `✔ 走 3 手后分析（${timings.midAnalyzeMs} ms，root.currentPlayer=${mid.root.currentPlayer}，winrate=${mid.root.winrate.toFixed(3)}，scoreLead=${mid.root.scoreLead.toFixed(2)}）`
    );

    // 5. 走几手后 getMove：serious（v0.7：60 visits，从前 3 候选中按权重选择），候选多个
    t = process.hrtime.bigint();
    const move2 = await engine.getMove({
      boardSize: 9,
      moves,
      komi: 7.5,
      difficulty: 'serious',
      avoidMoves: [],
      allowPass: false
    });
    timings.midGetMoveMs = msSince(t);
    assert.equal(move2.ok, true, '走几手后 getMove 失败：' + (move2.ok ? '' : move2.error));
    assertValidGtpMove(move2.move, 9, false);
    assert.ok(move2.selected && move2.selected.move === move2.move);
    assertRoot(move2.analysis.root, ['W']);
    assertAnalysisMoves(move2.analysis.moves, 9);
    const seriousList = move2.analysis.moves.filter((m) => m.move !== 'pass' && m.visits > 0);
    assert.ok(seriousList.length >= 2, 'serious 分析应产生多个候选，实际 ' + seriousList.length);
    const best = seriousList.slice().sort((a, b) => b.visits - a.visits || a.order - b.order)[0];
    assert.ok(seriousList.slice(0, 3).some((m) => m.move === move2.move), 'v0.7 serious 应在访问数前 3 的候选中（整体降低一档）');
    assert.ok(move2.moveLoss >= 0 && move2.winrateLoss >= 0);
    console.log(
      `✔ 走 3 手后 getMove（serious，${timings.midGetMoveMs} ms）→ ${move2.move}（visits=${move2.selected.visits}，候选 ${seriousList.length} 个，moveLoss=${move2.moveLoss.toFixed(3)}）`
    );

    // 5b. 五档难度都能给出合法着法；v0.7 master 仅在前 2 候选中加权（不再保证最优）
    t = process.hrtime.bigint();
    const tiers = ['relaxed', 'casual', 'friendly', 'serious', 'master'];
    const tierMoves = {};
    for (const difficulty of tiers) {
      const r = await engine.getMove({
        boardSize: 9,
        moves,
        komi: 7.5,
        difficulty,
        avoidMoves: [],
        allowPass: false
      });
      assert.equal(r.ok, true, `difficulty=${difficulty} getMove 失败：` + (r.ok ? '' : r.error));
      assertValidGtpMove(r.move, 9, false);
      assert.ok(r.selected && r.selected.move === r.move && r.selected.visits > 0);
      assert.ok(r.moveLoss >= 0 && Number.isFinite(r.moveLoss));
      assert.ok(r.winrateLoss >= 0 && Number.isFinite(r.winrateLoss));
      tierMoves[difficulty] = r;
    }
    const masterList = tierMoves.master.analysis.moves
      .filter((m) => m.move !== 'pass' && m.visits > 0)
      .sort((a, b) => b.visits - a.visits || a.order - b.order);
    assert.ok(masterList.slice(0, 2).some((m) => m.move === tierMoves.master.move), 'v0.7 master 应在访问数前 2 的候选中（整体降低一档）');
    timings.fiveTiersMs = msSince(t);
    console.log(
      `✔ 五档难度 getMove（${timings.fiveTiersMs} ms）：` + tiers.map((d) => `${d}=${tierMoves[d].move}`).join('，')
    );

    // 6. avoidMoves 生效：排除刚选的着法后应换一手
    t = process.hrtime.bigint();
    const move3 = await engine.getMove({
      boardSize: 9,
      moves,
      komi: 7.5,
      difficulty: 'serious',
      avoidMoves: [move2.move],
      allowPass: false
    });
    timings.avoidGetMoveMs = msSince(t);
    assert.equal(move3.ok, true, 'avoidMoves getMove 失败：' + (move3.ok ? '' : move3.error));
    assertValidGtpMove(move3.move, 9, false);
    assert.notEqual(move3.move, move2.move, 'avoidMoves 中的着法不应被选出');
    assert.ok(move3.selected && move3.selected.move === move3.move);
    console.log(`✔ avoidMoves 生效（${timings.avoidGetMoveMs} ms）：排除 ${move2.move} 后选 ${move3.move}`);

    // 7. 13 路也能分析（模型按 19 路初始化，允许更小棋盘）
    t = process.hrtime.bigint();
    const board13 = await engine.analyze({ boardSize: 13, moves: [], komi: 7.5, maxVisits: 12 });
    timings.board13AnalyzeMs = msSince(t);
    assert.equal(board13.ok, true, '13 路分析失败：' + (board13.ok ? '' : board13.error));
    assertRoot(board13.root, ['B']);
    assertAnalysisMoves(board13.moves, 13);
    console.log(`✔ 13 路分析（${timings.board13AnalyzeMs} ms，首选 ${board13.moves[0].move}）`);

    // 8. stop 结束进程，确认无残留
    const pid = engine._child && engine._child.pid;
    assert.ok(Number.isInteger(pid) && pid > 0, '应能获取 KataGo 子进程 pid');
    t = process.hrtime.bigint();
    await engine.stop();
    timings.stopMs = msSince(t);
    assert.equal(engine.ready, false);
    assert.equal(engine.status, 'idle');
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(isProcessAlive(pid), false, `KataGo 进程 ${pid} 仍在运行`);
    console.log(`✔ stop（${timings.stopMs} ms）：pid=${pid} 已退出，status=${engine.status}`);

    // 9. 停止后可重新启动并再次分析
    t = process.hrtime.bigint();
    await engine.start();
    timings.restartMs = msSince(t);
    assert.equal(engine.ready, true);
    const again = await engine.analyze({ boardSize: 9, moves: [], komi: 7.5, maxVisits: 6 });
    assert.equal(again.ok, true, '重启后分析失败：' + (again.ok ? '' : again.error));
    assertRoot(again.root, ['B']);
    t = process.hrtime.bigint();
    await engine.stop();
    timings.secondStopMs = msSince(t);
    assert.equal(engine.status, 'idle');
    console.log(`✔ 重启并再次分析成功（start ${timings.restartMs} ms），随后再次 stop（${timings.secondStopMs} ms）`);

    timings.totalMs = msSince(totalStart);
    console.log('\n[katago-smoke] PASS');
    console.log('[katago-smoke] timings(ms):', JSON.stringify(timings));
  } finally {
    // 无论成功失败都确保进程停止
    try {
      if (engine.ready || engine.status === 'starting' || engine.status === 'restarting' || engine._child) {
        await engine.stop();
      }
    } catch {
      /* 忽略清理错误 */
    }
    if (useTempWorkDir) {
      try {
        fs.rmSync(workDir, { recursive: true, force: true });
      } catch {
        /* 忽略清理错误 */
      }
    }
  }
}

main().catch((err) => {
  console.error('[katago-smoke] FAIL:', err && err.stack ? err.stack : err);
  process.exitCode = 1;
});

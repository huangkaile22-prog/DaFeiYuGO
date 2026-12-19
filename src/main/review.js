'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { KataGoEngine } = require('./katago');
const { GoGame } = require('./go-engine');
const { DeepSeekClient } = require('./deepseek');
const budgets = { quick: 24, standard: 96, deep: 320 };
const hash = data => crypto.createHash('sha256').update(data).digest('hex');

function grade(before, after, [color, move], n) {
  const sign = color === 'B' ? 1 : -1;
  const win = Math.max(0, sign * (before.w - after.w) * 100);
  const loss = Math.max(0, sign * (before.d - after.d));
  const [best, second] = before.moves;
  const hit = best?.move === move;
  const gap = second ? Math.max(0, best.scoreLead - second.scoreLead) : 0;
  const close = before.moves.filter(m => best.scoreLead - m.scoreLead <= 1.5).length;
  const complexity = Math.min(1, close / 6 + 2 * before.w * (1 - before.w));
  const cost = (loss + win / 6 + (hit ? 0 : Math.min(gap, loss) * .35)) / (1 + complexity * .25);
  const flip = sign * (before.w - .5) >= 0 && sign * (after.w - .5) < 0;
  const label = flip && win >= 22 && loss >= 3 ? '败着' :
    cost >= 10 ? '恶手' : cost >= 5 ? '失误' : cost >= 2 ? '疑问手' :
    hit && gap >= 2 && complexity >= .4 && cost < .8 && move !== 'pass' ? '妙手' :
    hit && cost < 1 ? '好手' : '正常';
  return { n, color, move, win, loss, gap, complexity, cost, flip, label, hit,
    best: best?.move, w: after.w, d: after.d };
}

function play(game, move) {
  if (move === 'pass') return game.pass().ok;
  const c = GoGame.gtpToCoords(move, game.size);
  return !!c && game.play(c.x, c.y).ok;
}
function checked(game, candidates) {
  const out = [];
  for (const m of candidates.slice(0, 8)) {
    const copy = GoGame.fromJSON(game.toJSON());
    const pv = [];
    for (const token of [m.move, ...(m.pv || []).slice(1, 24)]) {
      if (!play(copy, token)) break;
      pv.push(token);
    }
    if (pv.length) out.push({ ...m, pv });
  }
  return out;
}
class Review {
  constructor(runtimeDir, dir, store) {
    this.dir = dir;
    this.store = store;
    fs.mkdirSync(dir, {recursive:true});
    const configPath = path.join(dir, 'analysis.cfg');
    const cfg = fs.readFileSync(path.join(runtimeDir,'analysis.cfg'),'utf8')
      .replace(/(numSearchThreadsPerAnalysisThread|numEigenThreadsPerModel) = \d+/g, '$1 = 1');
    fs.writeFileSync(configPath,cfg);
    this.engine = new KataGoEngine({runtimeDir, workDir:dir, configPath, requestTimeoutMs:60000});
    this.model = hash(fs.readFileSync(this.engine.modelPath)) + hash(cfg);
  }
  async stop() {
    this.job = null;
    await this.engine.stop();
  }
  async open({record, precision, id}) {
    const {boardSize, komi, initialStones = [], moves} = record;
    if (![9,13,19].includes(boardSize) || !Number.isFinite(komi) || !Array.isArray(moves) ||
        moves.length > 2000 || !Object.hasOwn(budgets,precision)) throw Error('棋谱或精度无效');
    const game = new GoGame({size:boardSize, komi, initialStones});
    const key = hash(JSON.stringify([2,this.model,precision,budgets[precision],boardSize,'chinese',komi,game.initialStonesGtp(),moves]));
    const file = path.join(this.dir,key+'.json');
    const job = this.job = {id, file, moves, game, precision, points:[], rows:[]};
    try {
      const data = JSON.parse(await fs.promises.readFile(file,'utf8'));
      if (data.key === key && data.points.length === moves.length+1 && data.rows.length === moves.length) {
        return { ...data, cached:true };
      }
    } catch {}
    return {cached:false};
  }
  async step({id}) {
    const job = this.job;
    if (!job || job.id !== id || job.busy) throw Error('任务已切换');
    job.busy = true;
    try {
      const {game, points, moves, rows, precision, file} = job;
      const n = points.length;
      if (n > moves.length) throw Error('已完成');
      const req = { boardSize:game.size, komi:game.komi, moves:game.gtpMoves(), initialStones:game.initialStonesGtp(),
        initialPlayer:moves[0]?.[0] || game.turn, maxVisits:budgets[precision] };
      let res = await this.engine.analyze(req);
      if (!res.ok && this.job === job) {
        await this.engine.restart();
        if (this.job === job) res = await this.engine.analyze(req);
      }
      if (this.job !== job) throw Error('任务已取消');
      if (!res.ok || !res.root.visits || res.root.currentPlayer !== game.turn) throw Error(res.error || '引擎结果与棋盘不符');
      const {root} = res;
      const black = game.turn === 'B';
      const point = { root, moves:checked(game,res.moves), w:black ? root.winrate : 1-root.winrate, d:black ? root.scoreLead : -root.scoreLead };
      const row = n ? grade(points[n-1],point,moves[n-1],n) : null;
      if (n < moves.length && (moves[n][0] !== game.turn || !play(game,moves[n][1]))) throw Error('第 '+(n+1)+' 手不合法');
      points.push(point);
      if (row) rows.push(row);
      let warning;
      if (n === moves.length) {
        try {
          const temp = file + '.' + crypto.randomUUID();
          await fs.promises.writeFile(temp,JSON.stringify({key:path.basename(file,'.json'),points,rows}));
          await fs.promises.rename(temp,file);
        } catch { warning = '缓存写入失败'; }
        if (this.job === job) await this.engine.stop();
      }
      return {point,row,warning};
    } finally { job.busy = false; }
  }
  async explain(context) {
    const key = this.store.getApiKey();
    if (!key) return {};
    const settings = this.store.getSettings();
    const client = new DeepSeekClient({apiKey:key,baseUrl:settings.apiBase,model:settings.deepseekModel});
    const answer = await client.chatJSON({
      system:'你是围棋教师大肥鱼。根据问题、棋盘与引擎数据选取最适合的讲解角度，严禁猜测。仅输出 JSON {"focus":"loss|line|life|turn|worst","tip":"compare|read|steady"}，line 为推荐变化，turn 为转折，worst 为最大失误，life 为死活。compare 对比候选，read 计算后续，steady 稳健行棋。不要输出自由文本。',
      user:JSON.stringify(context)
    });
    return {focus:answer.focus,tip:answer.tip};
  }
}
module.exports = {Review,grade,checked,play};

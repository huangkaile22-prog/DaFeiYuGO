'use strict';

// 对局与复盘共用同一份请求和展示逻辑。目差只取 KataGo 的 scoreLead。
(function (root) {
  function snapshot(game) {
    return {
      boardSize: game.size, komi: game.komi, turn: game.turn,
      initialStones: game.initialStonesGtp(), moves: game.gtpMoves(),
    };
  }

  function present(result, game) {
    const { blackLead, currentPlayer, boardSize, komi, visits, ownership, moveNumber } = result;
    const margin = Math.abs(blackLead).toFixed(1);
    const body = margin === '0.0' ? '预计双方持平' :
      (blackLead > 0 ? '黑棋' : '白棋') + '预计领先 ' + margin + ' 目';
    const raw = blackLead + komi;
    const boardLead = Math.abs(raw) < .05 ? '持平' : (raw > 0 ? '黑 +' : '白 +') + Math.abs(raw).toFixed(1) + ' 目';
    const detail = '未贴目盘面 ' + boardLead + ' · 已计贴目 ' + komi + ' 目 · 轮到' + (currentPlayer === 'B' ? '黑棋' : '白棋');
    const empty = !game.board.some(row => row.some(Boolean));
    const note = 'KataGo · ' + visits + ' 次搜索 · ' +
      (empty ? '空盘仅显示预测目差' : '黑白方块越清晰，归属倾向越强');
    // 标记只表达引擎的连续归属值，不把方块数量或已提子数加到目差中。
    const marks = empty ? [] : ownership.map((value, index) => {
      const stone = game.board[Math.floor(index / boardSize)][index % boardSize];
      if (stone === (value > 0 ? 1 : 2)) return null;
      const opacity = Math.round(value * value * 100) / 100;
      return opacity ? { side: value > 0 ? 'b' : 'w', opacity } : null;
    });
    return { type: 'position', blackLead, boardSize, currentPlayer, komi, visits, moveNumber,
      body, detail, note, marks };
  }

  function show(position, prefix) {
    const get = name => document.getElementById(prefix + 'analysis-' + name);
    get('body').textContent = position.body;
    get('territory').textContent = position.detail;
    get('territory').hidden = false;
    get('note').textContent = position.note;
  }

  const api = { snapshot, present, show };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KataPosition = api;
})(globalThis);

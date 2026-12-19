'use strict';
window.GameEvaluation = (() => {
  const {GoGame}=window.DafeiyuGoRules;
  function perspective(root, expectedSide) {
    const cp = root && root.currentPlayer ? root.currentPlayer : expectedSide;
    const wr = Number(root && root.winrate), sl = Number(root && root.scoreLead);
    if (cp === expectedSide) return { winrate: wr, lead: sl };
    return { winrate: 1 - wr, lead: -sl };
  }
  function collectAtariGroupsForColor(g, color) {
    const out = [];
    if (!g || !Array.isArray(g.board)) return out;
    const size = g.size;
    const val = color === 'B' ? 1 : 2;
    const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const seen = new Set();
    for (let sy = 0; sy < size; sy++) {
      for (let sx = 0; sx < size; sx++) {
        if (g.board[sy][sx] !== val) continue;
        const startKey = sy * size + sx;
        if (seen.has(startKey)) continue;
        const stack = [[sx, sy]];
        const stones = [];
        const liberties = new Map();
        seen.add(startKey);
        while (stack.length) {
          const cur = stack.pop();
          stones.push(cur);
          for (const d of dirs) {
            const nx = cur[0] + d[0];
            const ny = cur[1] + d[1];
            if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
            const v = g.board[ny][nx];
            if (v === 0) liberties.set(ny * size + nx, [nx, ny]);
            else if (v === val) {
              const key = ny * size + nx;
              if (!seen.has(key)) { seen.add(key); stack.push([nx, ny]); }
            }
          }
        }
        if (liberties.size === 1) {
          const libs = Array.from(liberties.values()).map((c) => GoGame.coordsToGtp(c[0], c[1], size));
          out.push({
            color: color,
            stones: stones.map((c) => GoGame.coordsToGtp(c[0], c[1], size)),
            liberties: libs,
            liberty: libs[0] || '',
            count: stones.length,
          });
        }
      }
    }
    return out;
  }
  function classifyPlayerDelta(dLead, dWr) {
    if (dLead <= -5 || dWr <= -0.12) return 'blunder';
    if (dLead <= -2 || dWr <= -0.05) return 'mistake';
    if (dLead >= 2.5 || dWr >= 0.06) return 'good';
    return 'normal';
  }
  function classifyAI(moveLoss, winrateLoss, selected) {
    const ml = Number(moveLoss) || 0, mw = Number(winrateLoss) || 0;
    if (ml >= 5 || mw >= 0.12) return 'blunder';
    if (ml >= 2 || mw >= 0.05) return 'mistake';
    if (selected && ml <= 0.8 && mw <= 0.03) return 'good';
    return 'normal';
  }
  return { perspective, collectAtariGroupsForColor, classifyPlayerDelta, classifyAI };
})();

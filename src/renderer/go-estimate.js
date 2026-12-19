/* global module */
/*
 * 大肥鱼GO v0.7.2 审核修订 5：LizzieYzy Next 风格「形势判断」的纯计算部分。
 *
 * 按 LizzieYzy Next（next-2026-06-13.3，featurecat.lizzie.analysis.KataEstimate /
 * EstimateResults）的判定规则重写，算法参考其开源代码，未复制任何代码或素材：
 *   1. KataGo ownership 以「当前行棋方」视角给出（正=行棋方）；先转成黑正白负；
 *   2. 阈值 0.4：|归属| < 0.4 的点视为未定（0），不画不计；
 *   3. 空点：上下左右四个邻点（盘内）全部同向为正/负，才算该方领地；
 *      边界点只检查盘内存在的邻点（角 2 个、边 3 个）；
 *   4. 死子：落在对方归属里的棋子算死子，盖对方颜色方块，并计入对方「领地」；
 *      己方活子不盖方块；
 *   5. 数目模式（默认）：领地=空点领地+对方死子；死子=己方死子+己方被提子；
 *      差值=领地−死子；盘面领先=|(黑领地+黑提子+白死子)−(白领地+白提子+黑死子)|；
 *      不含贴目（与 LizzieYzy Next 的「盘面领先」一致）；
 *   6. 数子模式：领地同上；活子；合计=活子+领地；
 *      领先=(|双方合计差|/2)子 + 让先/贴目修正的括号目数，完全照 LizzieYzy Next 的公式。
 *   7. 不引用贴目/scoreLead、不引用胜率；这是独立于「局势判断」的形势判断。
 */
(function (root) {
  'use strict';
  var THRESHOLD = 0.4;

  function norm(raw, currentPlayer, threshold) {
    var n = raw.length;
    var out = new Array(n);
    var sign = currentPlayer === 'W' ? -1 : 1;
    for (var i = 0; i < n; i++) {
      var v = Number(raw[i]);
      if (!Number.isFinite(v)) v = 0;
      v *= sign; // KataGo ownership 是行棋方视角 → 黑正白负
      out[i] = (v >= threshold || v <= -threshold) ? v : 0;
    }
    return out;
  }

  function inBounds(x, y, size) { return x >= 0 && y >= 0 && x < size && y < size; }

  // 空点的四邻过滤：四邻（盘内存在的）必须全部严格同向（>0 或 <0）。
  function fourNeighbourSupport(count, size, x, y, sign) {
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (var d = 0; d < 4; d++) {
      var nx = x + dirs[d][0], ny = y + dirs[d][1];
      if (!inBounds(nx, ny, size)) continue; // 边界只检查存在的邻点（与 LizzieYzy Next 相同）
      var nv = count[ny * size + nx];
      if (sign > 0 ? !(nv > 0) : !(nv < 0)) return false;
    }
    return true;
  }

  /**
   * @param {object} opts
   * @param {Array<Array<number>>} opts.board 0空 1黑 2白
   * @param {number} opts.size
   * @param {Array<number>} opts.ownership KataGo 原始 ownership（行棋方视角）
   * @param {string} opts.currentPlayer 'B'|'W'
   * @param {{B?:number,W?:number}} [opts.captures] B=黑提白子数, W=白提黑子数
   * @param {boolean} [opts.area] true=数子模式；默认 false=数目模式
   * @param {number} [opts.threshold] 默认 0.4
   */
  function evaluate(opts) {
    opts = opts || {};
    var size = Number(opts.size);
    var board = opts.board || [];
    var raw = Array.isArray(opts.ownership) ? opts.ownership : [];
    var currentPlayer = opts.currentPlayer === 'W' ? 'W' : 'B';
    var threshold = Number.isFinite(Number(opts.threshold)) ? Number(opts.threshold) : THRESHOLD;
    var area = !!opts.area;
    var captures = opts.captures || {};
    var blackEat = Math.max(0, Math.round(Number(captures.B) || 0)); // 黑提白子（白方损失）
    var whiteEat = Math.max(0, Math.round(Number(captures.W) || 0)); // 白提黑子（黑方损失）
    var n = size * size;
    var count = raw.length === n ? norm(raw, currentPlayer, threshold) : new Array(n).fill(0);

    var blackPoints = 0, whitePoints = 0, blackAlive = 0, whiteAlive = 0;
    var blackPrisoner = 0, whitePrisoner = 0; // 死黑子 / 死白子
    var render = count.slice(); // 正=黑方块（黑地/白死子），负=白方块（白地/黑死子），0=不画

    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var i = y * size + x;
        var c = count[i];
        var stone = (board[y] && board[y][x]) || 0;
        if (stone === 1) { // 黑子
          if (c < 0) { // 被白归属覆盖 → 黑死子，归白
            blackPrisoner++;
            whitePoints++;
            // render[i] 保持负值 → 盖白色方块
          }
          if (c >= 0) {
            blackAlive++;
            if (c > 0) render[i] = 0; // 活黑子不盖方块
          }
        } else if (stone === 2) { // 白子
          if (c > 0) { // 被黑归属覆盖 → 白死子，归黑
            whitePrisoner++;
            blackPoints++;
            // render[i] 保持正值 → 盖黑色方块
          }
          if (c <= 0) {
            whiteAlive++;
            if (c < 0) render[i] = 0; // 活白子不盖方块
          }
        } else { // 空点
          if (c > 0) {
            var tb = fourNeighbourSupport(count, size, x, y, 1) ? c : 0;
            render[i] = tb;
            if (tb > 0) blackPoints++;
          } else if (c < 0) {
            var tw = fourNeighbourSupport(count, size, x, y, -1) ? c : 0;
            render[i] = tw;
            if (tw < 0) whitePoints++;
          } else {
            render[i] = 0;
          }
        }
      }
    }

    var blackTerritory = blackPoints; // 与 LizzieYzy Next 相同：含对方死子
    var whiteTerritory = whitePoints;
    var blackCaptured = blackPrisoner + whiteEat; // 死黑子 + 被白提的黑子
    var whiteCaptured = whitePrisoner + blackEat; // 死白子 + 被黑提的白子
    var allBlackCounts = blackPoints + blackEat + whitePrisoner;
    var allWhiteCounts = whitePoints + whiteEat + blackPrisoner;
    var allBlackAreas = blackAlive + blackPoints;
    var allWhiteAreas = whiteAlive + whitePoints;
    var blackToPlay = currentPlayer === 'B';

    var rows, leadSide, leadValue, leadSub, leadPts;
    if (area) {
      var leadAreas = Math.abs(allBlackAreas - allWhiteAreas);
      var extra = blackToPlay ? 0 : 1; // 数子模式：白方行棋时给白 +1（LizzieYzy Next 的原公式）
      var blackLeads = allBlackAreas >= allWhiteAreas
        && (allBlackAreas - (allWhiteAreas + extra)) >= 0;
      leadSide = blackLeads ? 'B' : 'W';
      leadValue = leadAreas; // |合计差|
      leadSub = leadAreas / 2; // 子
      leadPts = blackLeads
        ? allBlackAreas - (allWhiteAreas + extra)
        : (allWhiteAreas + extra) - allBlackAreas;
      rows = [
        { key: 'territory', label: '领地', black: blackPoints, white: whitePoints },
        { key: 'alive', label: '活子', black: blackAlive, white: whiteAlive },
        { key: 'sum', label: '合计', black: allBlackAreas, white: allWhiteAreas }
      ];
    } else {
      var leadCounts = Math.abs(allBlackCounts - allWhiteCounts);
      leadSide = allBlackCounts >= allWhiteCounts ? 'B' : 'W';
      leadValue = leadCounts;
      leadSub = leadCounts;
      leadPts = leadCounts;
      rows = [
        { key: 'territory', label: '领地', black: blackPoints, white: whitePoints },
        { key: 'captured', label: '死子', black: blackCaptured, white: whiteCaptured },
        { key: 'difference', label: '差值', black: blackTerritory - blackCaptured, white: whiteTerritory - whiteCaptured }
      ];
    }

    return {
      size: size, area: area, threshold: threshold, currentPlayer: currentPlayer,
      blackToPlay: blackToPlay,
      render: render,
      blackPoints: blackPoints, whitePoints: whitePoints,
      blackAlive: blackAlive, whiteAlive: whiteAlive,
      blackPrisoner: blackPrisoner, whitePrisoner: whitePrisoner,
      blackEat: blackEat, whiteEat: whiteEat,
      blackCaptured: blackCaptured, whiteCaptured: whiteCaptured,
      blackTerritory: blackTerritory, whiteTerritory: whiteTerritory,
      allBlackCounts: allBlackCounts, allWhiteCounts: allWhiteCounts,
      allBlackAreas: allBlackAreas, allWhiteAreas: allWhiteAreas,
      leadSide: leadSide, leadValue: leadValue, leadSub: leadSub, leadPts: leadPts,
      rows: rows,
      squares: render.reduce(function (a, v) { return a + (v !== 0 ? 1 : 0); }, 0)
    };
  }

  // 面板文字：与 LizzieYzy Next 的 EstimateResults 排版一致。
  // 数目模式： 「黑 盘面领先:9目」
  // 数子模式： 「黑 盘面领先:4.5子(9目)」
  function leadText(r) {
    if (!r) return '';
    var side = r.leadSide === 'B' ? '黑' : '白';
    if (r.area) return side + ' 盘面领先:' + r.leadSub + '子(' + r.leadPts + '目)';
    return side + ' 盘面领先:' + r.leadValue + '目';
  }

  // 审核修订 6：按用户要求恢复之前的界面——不再生成橄榄绿大窗/表格/按钮；
  // 形势判断的“效果”仍旧是 LizzieYzy Next 的规则与实心方块，数值用下面这行旧样式文本展示。
  // 例：『领地：黑 6 / 白 5 · 死子：黑 0 / 白 0 · 差值：黑 6 / 白 5』
  function rowsText(r) {
    if (!r) return '';
    var parts = [];
    for (var i = 0; i < r.rows.length; i++) {
      var row = r.rows[i];
      parts.push(row.label + '：黑 ' + row.black + ' / 白 ' + row.white);
    }
    return parts.join(' · ');
  }

  // 旧小窗第二行用：给每一段套 nowrap，长文本只在“ · ”处换行，不再把“差值”拆成两行。
  // textContent 仍与 rowsText() 完全一致，e2e 的数字断言不受影响。
  function rowsHtml(r) {
    if (!r) return '';
    var parts = [];
    for (var i = 0; i < r.rows.length; i++) {
      var row = r.rows[i];
      parts.push('<span class="estimate-detail-part">' + row.label + '：黑 ' + row.black + ' / 白 ' + row.white + '</span>');
    }
    return parts.join(' · ');
  }

  var api = { THRESHOLD: THRESHOLD, evaluate: evaluate, leadText: leadText, rowsText: rowsText, rowsHtml: rowsHtml, fourNeighbourSupport: fourNeighbourSupport };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.DafeiyuEstimate = api;
})(typeof window !== 'undefined' ? window : null);

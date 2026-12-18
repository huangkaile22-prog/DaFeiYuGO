/*!
 * 大肥鱼围棋 — 共享规则引擎（UMD）
 * 纯 JS、无依赖：主进程 require('./go-engine') 得到 { GoGame }；
 * 浏览器 <script> 加载后得到 window.DafeiyuGoRules.GoGame。
 *
 * 规则：中国规则面积计分，黑贴 komi（默认 7.5）；禁自杀；禁全局同形再现
 * （位置超级劫：棋盘 + 下一手方 相同即视为同形）；允许停一手；连续两次停一手终局。
 * 坐标：x 向右、y 向下，左上角 (0,0)；GTP 列 ABCDEFGHJKLMNOPQRST（无 I），行自下而上 1..size。
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module && module.exports) {
    module.exports = factory();
  } else {
    root.DafeiyuGoRules = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var GTP_COLUMNS = 'ABCDEFGHJKLMNOPQRST';
  var ERROR_MESSAGES = {
    game_over: '对局已经结束',
    out_of_range: '超出棋盘范围',
    occupied: '这里已经有棋子',
    suicide: '不能自杀',
    superko: '不能全局同形再现',
    nothing_to_undo: '没有可以撤销的棋步',
    invalid_count: '撤销步数无效',
    invalid_color: '颜色必须是 B 或 W'
  };

  // 四邻：上、右、下、左
  var DIRECTIONS = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0]
  ];

  function otherColor(color) {
    return color === 'B' ? 'W' : 'B';
  }

  function isColor(color) {
    return color === 'B' || color === 'W';
  }

  function fail(code, message) {
    return { ok: false, error: code, message: message || ERROR_MESSAGES[code] || '非法操作' };
  }

  /**
   * 规范化让子初始子：接受 [{color,x,y}] 或 [['B','G3'], ...]；非法/越界/重复项忽略。
   */
  function normalizeInitialStones(raw, size) {
    if (!Array.isArray(raw)) return [];
    var out = [];
    var used = Object.create(null);
    for (var i = 0; i < raw.length; i++) {
      var item = raw[i];
      var color = 'B';
      var x;
      var y;
      if (Array.isArray(item)) {
        color = String(item[0] === undefined ? 'B' : item[0]).trim().toUpperCase();
        var coords = GoGame.gtpToCoords(item[1], size);
        if (!coords) continue;
        x = coords.x;
        y = coords.y;
      } else if (item && typeof item === 'object') {
        color = String(item.color === undefined ? 'B' : item.color).trim().toUpperCase();
        if (Number.isInteger(item.x) && Number.isInteger(item.y)) {
          x = item.x;
          y = item.y;
        } else if (typeof item.move === 'string') {
          var c = GoGame.gtpToCoords(item.move, size);
          if (!c) continue;
          x = c.x;
          y = c.y;
        } else {
          continue;
        }
      } else {
        continue;
      }
      if (color !== 'B' && color !== 'W') continue;
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= size || y >= size) continue;
      var key = y * size + x;
      if (used[key]) continue;
      used[key] = true;
      out.push({ color: color, x: x, y: y });
    }
    return out;
  }

  /**
   * 从棋盘复制一份并落子（不修改 this），返回 { suicide, captured, board, key }。
   * 提子顺序先删对方无气子，再检查己方气（禁自杀）。
   */
  class GoGame {
    constructor(options) {
      var opts = options && typeof options === 'object' ? options : {};
      var size = Number(opts.size);
      if (!Number.isInteger(size) || size < 2 || size > 19) size = 9;
      var komi = opts.komi === undefined || opts.komi === null ? 7.5 : Number(opts.komi);
      if (!Number.isFinite(komi)) komi = 7.5;
      this.size = size;
      this.komi = komi;
      this.rules = typeof opts.rules === 'string' && opts.rules ? opts.rules : 'chinese';
      // v0.7 吃子模式：仅 9 路启用；先累计提掉对方 captureGoal 子的一方立即获胜。
      var captureGoal = Number(opts.captureGoal);
      this.captureGoal = size === 9 && Number.isInteger(captureGoal) && captureGoal >= 1 && captureGoal <= 30 ? captureGoal : 0;
      // 让子初始子：已在盘上、不计入 history / moveNumber；一般全为黑，受让方执黑、白先行。
      this.initialStones = normalizeInitialStones(opts.initialStones, size);

      this.board = [];
      for (var y = 0; y < size; y++) {
        var row = [];
        for (var x = 0; x < size; x++) row.push(0);
        this.board.push(row);
      }

      // captures.B = 黑方提掉的对方（白）子数；captures.W = 白方提掉的对方（黑）子数
      this.captures = { B: 0, W: 0 };
      this.passes = 0;
      // {color, move, x, y, captured:[[x,y],...]}；pass 记为 {color, move:'pass', x:null, y:null, captured:[]}
      this.history = [];
      this.moveNumber = 0;
      this.result = null;

      // 对局中出现过的所有“棋盘 + 下一手方”位置（用于位置超级劫）
      this._positions = new Set();
      this._reset();
    }

    // ------------------------------------------------------------------ 内部工具

    _inBounds(x, y) {
      return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < this.size && y < this.size;
    }

    _positionKey(board, turn) {
      var b = board || this.board;
      var t = turn || this.turn;
      var key = t;
      for (var y = 0; y < this.size; y++) key += '|' + b[y].join('');
      return key;
    }

    _groupInfo(board, x, y) {
      var size = this.size;
      var color = board[y][x];
      var stack = [[x, y]];
      var seen = new Set([y * size + x]);
      var stones = [];
      var liberties = new Set();
      while (stack.length) {
        var cur = stack.pop();
        var cx = cur[0];
        var cy = cur[1];
        stones.push([cx, cy]);
        for (var d = 0; d < DIRECTIONS.length; d++) {
          var nx = cx + DIRECTIONS[d][0];
          var ny = cy + DIRECTIONS[d][1];
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          var v = board[ny][nx];
          if (v === 0) {
            liberties.add(ny * size + nx);
          } else if (v === color) {
            var id = ny * size + nx;
            if (!seen.has(id)) {
              seen.add(id);
              stack.push([nx, ny]);
            }
          }
        }
      }
      return { stones: stones, liberties: liberties.size };
    }

    _sortCoords(list) {
      return list.sort(function (a, b) {
        return a[1] - b[1] || a[0] - b[0];
      });
    }

    /**
     * 在 board 上落子并完成提子；若己方无气返回 { suicide: true }（board 已变，调用方应丢弃）。
     */
    _placeOnBoard(board, color, x, y) {
      var size = this.size;
      board[y][x] = color === 'B' ? 1 : 2;
      var oppVal = color === 'B' ? 2 : 1;
      var captured = [];
      for (var d = 0; d < DIRECTIONS.length; d++) {
        var nx = x + DIRECTIONS[d][0];
        var ny = y + DIRECTIONS[d][1];
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        if (board[ny][nx] !== oppVal) continue;
        var g = this._groupInfo(board, nx, ny);
        if (g.liberties === 0) {
          for (var i = 0; i < g.stones.length; i++) {
            var sx = g.stones[i][0];
            var sy = g.stones[i][1];
            board[sy][sx] = 0;
            captured.push([sx, sy]);
          }
        }
      }
      this._sortCoords(captured);
      var own = this._groupInfo(board, x, y);
      if (own.liberties === 0) return { suicide: true, captured: captured };
      return { suicide: false, captured: captured };
    }

    _simulate(color, x, y) {
      var copy = [];
      for (var y0 = 0; y0 < this.size; y0++) copy.push(this.board[y0].slice());
      var res = this._placeOnBoard(copy, color, x, y);
      if (res.suicide) return { suicide: true };
      return {
        suicide: false,
        captured: res.captured,
        board: copy,
        key: this._positionKey(copy, otherColor(color))
      };
    }

    /** 返回 null（合法）或错误码。 */
    _analyzeMove(x, y) {
      if (this.result) return 'game_over';
      if (!this._inBounds(x, y)) return 'out_of_range';
      if (this.board[y][x] !== 0) return 'occupied';
      var sim = this._simulate(this.turn, x, y);
      if (sim.suicide) return 'suicide';
      if (this._positions.has(sim.key)) return 'superko';
      return null;
    }

    _initialTurn() {
      for (var i = 0; i < this.initialStones.length; i++) {
        if (this.initialStones[i].color === 'B') return 'W';
      }
      return 'B';
    }

    _reset() {
      for (var y = 0; y < this.size; y++) {
        for (var x = 0; x < this.size; x++) this.board[y][x] = 0;
      }
      for (var i = 0; i < this.initialStones.length; i++) {
        var s = this.initialStones[i];
        this.board[s.y][s.x] = s.color === 'B' ? 1 : 2;
      }
      this.turn = this._initialTurn();
      this.captures = { B: 0, W: 0 };
      this.passes = 0;
      this.history = [];
      this.moveNumber = 0;
      this.result = null;
      this._positions = new Set();
      this._positions.add(this._positionKey());
    }

    /**
     * 重放一步（供 undo / fromJSON 内部使用）。不修改 result；不检查超级劫。
     * step 可为 {color, move, x?, y?} 或历史条目。
     */
    _replayStep(step) {
      var color = step.color;
      if (!isColor(color)) throw new Error('棋局记录中的颜色无效');
      if (color !== this.turn) throw new Error('棋局记录中的着法颜色顺序不连续');
      var move = step.move;
      var moveStr = typeof move === 'string' ? move.trim() : '';
      if (moveStr.toLowerCase() === 'pass') {
        this.history.push({ color: color, move: 'pass', x: null, y: null, captured: [] });
        this.passes += 1;
        this.moveNumber = this.history.length;
        this.turn = otherColor(color);
        this._positions.add(this._positionKey());
        return;
      }
      var x;
      var y;
      if (Number.isInteger(step.x) && Number.isInteger(step.y) && this._inBounds(step.x, step.y)) {
        x = step.x;
        y = step.y;
      } else {
        var coords = GoGame.gtpToCoords(moveStr, this.size);
        if (!coords) throw new Error('棋局记录中有无法识别的着法：' + String(move));
        x = coords.x;
        y = coords.y;
      }
      if (this.board[y][x] !== 0) throw new Error('棋局记录中的着法落在已有棋子上');
      var res = this._placeOnBoard(this.board, color, x, y);
      if (res.suicide) throw new Error('棋局记录中的着法为自杀');
      this.history.push({
        color: color,
        move: GoGame.coordsToGtp(x, y, this.size),
        x: x,
        y: y,
        captured: res.captured
      });
      if (res.captured.length) this.captures[color] += res.captured.length;
      this.passes = 0;
      this.moveNumber = this.history.length;
      this.turn = otherColor(color);
      this._positions.add(this._positionKey());
    }

    _twoPassResult() {
      var score = this.localScore();
      return {
        winner: score.winner,
        reason: 'two_pass',
        margin: score.margin,
        blackScore: score.blackScore,
        whiteScore: score.whiteScore
      };
    }

    // ------------------------------------------------------------------ 公开 API

    /** 是否合法：不改变状态。 */
    legal(x, y) {
      return this._analyzeMove(x, y) === null;
    }

    /** 合法返回 null，否则返回中文简短原因。 */
    whyIllegal(x, y) {
      var code = this._analyzeMove(x, y);
      return code ? ERROR_MESSAGES[code] : null;
    }

    /**
     * 落子。成功返回 {ok:true, color, move, captured}；失败不改任何状态。
     */
    play(x, y) {
      var code = this._analyzeMove(x, y);
      if (code) return fail(code);
      var color = this.turn;
      var res = this._placeOnBoard(this.board, color, x, y);
      if (res.suicide) return fail('suicide'); // 理论上不会走到
      var captured = res.captured;
      var move = GoGame.coordsToGtp(x, y, this.size);
      this.history.push({ color: color, move: move, x: x, y: y, captured: captured });
      this.moveNumber = this.history.length;
      if (captured.length) this.captures[color] += captured.length;
      this.passes = 0;
      this.turn = otherColor(color);
      this._positions.add(this._positionKey());
      if (this.captureGoal && this.captures[color] >= this.captureGoal) {
        this.result = {
          winner: color,
          reason: 'capture',
          captured: this.captures[color],
          target: this.captureGoal
        };
      }
      return { ok: true, color: color, move: move, captured: captured.slice() };
    }

    /**
     * 停一手。连续两次 pass 终局（result.reason = 'two_pass'，用本地面积计分）。
     */
    pass() {
      if (this.result) return fail('game_over');
      var color = this.turn;
      this.history.push({ color: color, move: 'pass', x: null, y: null, captured: [] });
      this.moveNumber = this.history.length;
      this.passes += 1;
      this.turn = otherColor(color);
      this._positions.add(this._positionKey());
      if (this.passes >= 2) this.result = this._twoPassResult();
      return { ok: true, move: 'pass' };
    }

    /** 认输：color 为认输方，胜者为对方。 */
    resign(color) {
      if (!isColor(color)) return fail('invalid_color');
      if (this.result) return fail('game_over');
      this.result = { winner: otherColor(color), reason: 'resign' };
      return { ok: true };
    }

    /** 应用 KataGo 判分结果（{winner:'B'|'W'|'draw', reason?, margin?, blackScore?, whiteScore?}）；传 null 清除。 */
    setFinalResult(result) {
      if (result === null || result === undefined) {
        this.result = null;
        return;
      }
      if (typeof result !== 'object' || Array.isArray(result)) {
        throw new TypeError('setFinalResult 需要一个结果对象');
      }
      if (result.winner !== 'B' && result.winner !== 'W' && result.winner !== 'draw') {
        throw new TypeError('result.winner 必须是 B、W 或 draw');
      }
      var copy = {};
      for (var k in result) {
        if (Object.prototype.hasOwnProperty.call(result, k)) copy[k] = result[k];
      }
      if (copy.reason === undefined || copy.reason === null) copy.reason = 'score';
      this.result = copy;
    }

    /**
     * 撤销最近 count 手（含 pass）。重放剩余历史，清除 result 与 passes。
     * 返回 {ok:true, undone, remaining}；没有历史时 {ok:false, error}。
     */
    undo(count) {
      var total = this.history.length;
      if (total === 0) return fail('nothing_to_undo');
      var n = count === undefined ? 1 : Number(count);
      if (!Number.isFinite(n)) return fail('invalid_count');
      n = Math.floor(n);
      if (n < 1) return fail('invalid_count');
      var removed = Math.min(n, total);
      var keep = this.history.slice(0, total - removed);
      this._reset();
      for (var i = 0; i < keep.length; i++) this._replayStep(keep[i]);
      // 契约：undo 后清空 result 与 passes（重放可能重新累计 passes）
      this.passes = 0;
      this.result = null;
      return { ok: true, undone: removed, remaining: this.history.length };
    }

    /** 便捷封装：撤回两手（玩家悔棋且 AI 已应手时）。 */
    undoTwoForPlayer() {
      return this.undo(2);
    }

    /** 便捷封装：撤回一手（AI 尚未应手 / AI 悔自己刚下的一手）。 */
    undoOneForAI() {
      return this.undo(1);
    }

    /** 走棋历史 → [['B','D4'], ...]，pass 为 ['W','pass']。 */
    gtpMoves() {
      return this.history.map(function (h) {
        return [h.color, h.move];
      });
    }

    /** 让子初始子 → [['B','G3'], ...]（不计入 gtpMoves / history）。 */
    initialStonesGtp() {
      return this.initialStones.map(function (s) {
        return [s.color, GoGame.coordsToGtp(s.x, s.y, this.size)];
      }, this);
    }

    /**
     * 本地面积计分兜底（不提死子）：
     * 空区仅与黑相邻算黑地、仅与白相邻算白地，双方都邻或都不邻为中立。
     * 黑分 = 黑子 + 黑地；白分 = 白子 + 白地 + komi。
     */
    localScore() {
      var size = this.size;
      var board = this.board;
      var blackStones = 0;
      var whiteStones = 0;
      var visited = [];
      for (var y = 0; y < size; y++) {
        visited.push([]);
        for (var x = 0; x < size; x++) {
          visited[y].push(false);
          if (board[y][x] === 1) blackStones++;
          else if (board[y][x] === 2) whiteStones++;
        }
      }
      var blackTerritory = 0;
      var whiteTerritory = 0;
      for (var yy = 0; yy < size; yy++) {
        for (var xx = 0; xx < size; xx++) {
          if (board[yy][xx] !== 0 || visited[yy][xx]) continue;
          var stack = [[xx, yy]];
          visited[yy][xx] = true;
          var regionSize = 0;
          var touchBlack = false;
          var touchWhite = false;
          while (stack.length) {
            var cur = stack.pop();
            var cx = cur[0];
            var cy = cur[1];
            regionSize++;
            for (var d = 0; d < DIRECTIONS.length; d++) {
              var nx = cx + DIRECTIONS[d][0];
              var ny = cy + DIRECTIONS[d][1];
              if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
              var v = board[ny][nx];
              if (v === 1) touchBlack = true;
              else if (v === 2) touchWhite = true;
              else if (!visited[ny][nx]) {
                visited[ny][nx] = true;
                stack.push([nx, ny]);
              }
            }
          }
          if (touchBlack && !touchWhite) blackTerritory += regionSize;
          else if (touchWhite && !touchBlack) whiteTerritory += regionSize;
        }
      }
      var blackScore = blackStones + blackTerritory;
      var whiteScore = whiteStones + whiteTerritory + this.komi;
      var winner;
      if (blackScore > whiteScore) winner = 'B';
      else if (whiteScore > blackScore) winner = 'W';
      else winner = 'draw';
      var margin = Math.abs(blackScore - whiteScore);
      return {
        blackStones: blackStones,
        whiteStones: whiteStones,
        blackTerritory: blackTerritory,
        whiteTerritory: whiteTerritory,
        komi: this.komi,
        blackScore: blackScore,
        whiteScore: whiteScore,
        winner: winner,
        margin: margin
      };
    }

    /** 序列化为可 JSON 存储的对象（pass 也保存在 history 中）。 */
    toJSON() {
      var result = null;
      if (this.result) {
        result = {};
        for (var k in this.result) {
          if (Object.prototype.hasOwnProperty.call(this.result, k)) result[k] = this.result[k];
        }
      }
      var json = {
        size: this.size,
        komi: this.komi,
        rules: this.rules,
        initialStones: this.initialStones.map(function (s) {
          return { color: s.color, x: s.x, y: s.y };
        }),
        history: this.gtpMoves(),
        result: result
      };
      if (this.captureGoal) json.captureGoal = this.captureGoal;
      return json;
    }

    // ------------------------------------------------------------------ 静态辅助

    static colsFor(size) {
      var n = Number(size);
      if (!Number.isInteger(n) || n < 1) n = 9;
      if (n > GTP_COLUMNS.length) n = GTP_COLUMNS.length;
      return GTP_COLUMNS.slice(0, n);
    }

    /** (x,y) → 'D4'；越界返回 null。 */
    static coordsToGtp(x, y, size) {
      var n = Number(size);
      if (!Number.isInteger(n) || n < 1 || n > GTP_COLUMNS.length) return null;
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= n || y >= n) return null;
      return GTP_COLUMNS[x] + String(n - y);
    }

    /** 'D4' → {x,y}；pass / 非法 / 越界（含 I 列、行号越界）返回 null。 */
    static gtpToCoords(move, size) {
      var n = Number(size);
      if (!Number.isInteger(n) || n < 1 || n > GTP_COLUMNS.length) return null;
      if (typeof move !== 'string') return null;
      var s = move.trim();
      if (!s || s.toLowerCase() === 'pass') return null;
      var m = /^([A-Za-z])([0-9]{1,2})$/.exec(s);
      if (!m) return null;
      var col = m[1].toUpperCase();
      var x = GTP_COLUMNS.slice(0, n).indexOf(col);
      if (x < 0) return null;
      var row = parseInt(m[2], 10);
      if (!Number.isFinite(row) || row < 1 || row > n) return null;
      return { x: x, y: n - row };
    }

    /** 由 toJSON() 的结果重建棋局（重放历史，恢复提子、轮次、pass 与 result）。 */
    static fromJSON(saved) {
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
        throw new Error('无效的棋局存档');
      }
      if (
        saved.initialStones !== undefined &&
        saved.initialStones !== null &&
        !Array.isArray(saved.initialStones)
      ) {
        throw new Error('棋局存档格式错误');
      }
      var game = new GoGame({
        size: saved.size,
        komi: saved.komi,
        rules: saved.rules,
        captureGoal: saved.captureGoal,
        initialStones: Array.isArray(saved.initialStones) ? saved.initialStones : []
      });
      if (saved.history !== undefined && saved.history !== null && !Array.isArray(saved.history)) {
        throw new Error('棋局存档格式错误');
      }
      var hist = Array.isArray(saved.history) ? saved.history : [];
      for (var i = 0; i < hist.length; i++) {
        var item = hist[i];
        if (!Array.isArray(item) || item.length < 2) throw new Error('棋局存档中的着法格式错误');
        var color = String(item[0]).trim().toUpperCase();
        var moveStr = String(item[1]).trim();
        if (!isColor(color)) throw new Error('棋局存档中的颜色无效');
        if (moveStr.toLowerCase() === 'pass') {
          game._replayStep({ color: color, move: 'pass' });
        } else {
          var coords = GoGame.gtpToCoords(moveStr, game.size);
          if (!coords) throw new Error('棋局存档中有非法坐标：' + moveStr);
          game._replayStep({
            color: color,
            move: GoGame.coordsToGtp(coords.x, coords.y, game.size),
            x: coords.x,
            y: coords.y
          });
        }
      }
      if (Object.prototype.hasOwnProperty.call(saved, 'result') && saved.result !== undefined) {
        if (saved.result === null) {
          game.result = null;
        } else {
          game.setFinalResult(saved.result);
        }
      } else if (game.passes >= 2) {
        game.result = game._twoPassResult();
      }
      return game;
    }
  }

  return { GoGame: GoGame };
});

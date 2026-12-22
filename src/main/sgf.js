/*!
 * 大肥鱼GO — SGF 解析/导出（UMD，无外部依赖）
 * Node: const { parseSgf, toSgf } = require('./sgf')
 * 浏览器: <script src="../main/sgf.js"></script> → window.DafeiyuSgf
 *
 * 只解析 SGF 主线（第一个变化分支），忽略其它分支；支持根节点/任意节点 AB/AW 摆子、
 * SZ[9|13|19]（含 SZ[n:n] 正方形写法）、KM、GN、B/W 落子与 B[]/W[] 停一手。
 * 坐标：SGF 为 0 起始、左上角原点；对外返回的 x/y 同样是 SGF 坐标；
 *       move 使用 GTP 坐标（列跳过 I，行号自下而上 1..size）。
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module && module.exports) {
    module.exports = factory();
  } else {
    root.DafeiyuSgf = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var GTP_COLUMNS = 'ABCDEFGHJKLMNOPQRST';
  var ALLOWED_SIZES = { 9: true, 13: true, 19: true };

  function fail(message) {
    throw new Error(message);
  }

  function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function sgfLetter(index) {
    return String.fromCharCode(97 + index);
  }

  function parseSizeValue(value) {
    var s = String(value === undefined || value === null ? '' : value).trim();
    var m = /^(\d+)(?::(\d+))?$/.exec(s);
    if (!m) fail('SGF 棋盘尺寸非法：' + s);
    var a = parseInt(m[1], 10);
    var b = m[2] === undefined ? a : parseInt(m[2], 10);
    if (a !== b || !ALLOWED_SIZES[a]) {
      fail('不支持的棋盘尺寸：' + s + '（仅支持 9、13、19 路正方形棋盘）');
    }
    return a;
  }

  function parseSgfCoord(value, boardSize, context) {
    var raw = value === undefined || value === null ? '' : String(value);
    var s = raw.trim();
    if (s.length !== 2) fail(context + '坐标非法：' + (s || '（空）'));
    var x = s.charCodeAt(0);
    var y = s.charCodeAt(1);
    if (x >= 65 && x <= 90) x += 32;
    if (y >= 65 && y <= 90) y += 32;
    if (x < 97 || x > 122 || y < 97 || y > 122) fail(context + '坐标非法：' + s);
    x -= 97;
    y -= 97;
    if (x < 0 || y < 0 || x >= boardSize || y >= boardSize) {
      fail(context + '坐标越界：' + s + '（棋盘 ' + boardSize + ' 路）');
    }
    return { x: x, y: y };
  }

  function sgfToGtp(x, y, boardSize) {
    return GTP_COLUMNS.charAt(x) + String(boardSize - y);
  }

  function gtpToSgf(move, boardSize) {
    var token = String(move === undefined || move === null ? '' : move).trim().toUpperCase();
    var m = /^([A-Z])(\d{1,2})$/.exec(token);
    if (!m) fail('GTP 着法非法：' + (token || '（空）'));
    var x = GTP_COLUMNS.indexOf(m[1]);
    var row = parseInt(m[2], 10);
    if (x < 0 || x >= boardSize || row < 1 || row > boardSize) {
      fail('GTP 着法越界：' + token + '（棋盘 ' + boardSize + ' 路）');
    }
    return sgfLetter(x) + sgfLetter(boardSize - row);
  }

  function escapeSgfValue(raw) {
    return String(raw === undefined || raw === null ? '' : raw)
      .replace(/\\/g, '\\\\')
      .replace(/\]/g, '\\]');
  }

  // -------------------------------------------------------------------------
  // 解析器：只保留游戏树结构的主线（每个分歧取第一个子树）
  // -------------------------------------------------------------------------

  function parseSgf(text) {
    if (typeof text !== 'string') fail('SGF 内容必须是字符串');
    var source = text.replace(/^\uFEFF/, '');
    var len = source.length;
    var pos = 0;

    function skipWs() {
      while (pos < len) {
        var c = source.charAt(pos);
        if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '\f' || c === '\v') pos++;
        else break;
      }
    }

    function parseValue() {
      // 调用时 source[pos] === '['
      pos++;
      var out = '';
      while (pos < len) {
        var ch = source.charAt(pos++);
        if (ch === '\\') {
          if (pos >= len) fail('不是有效的 SGF：属性值转义不完整');
          var next = source.charAt(pos++);
          if (next === '\r') {
            if (source.charAt(pos) === '\n') pos++;
            continue; // 反斜杠 + 换行 = 软换行，丢弃
          }
          if (next === '\n') continue;
          out += next; // 含 \] 和 \\，以及其它被转义字符
        } else if (ch === ']') {
          return out;
        } else {
          out += ch;
        }
      }
      fail('不是有效的 SGF：属性值缺少右方括号');
      return '';
    }

    function parseNode() {
      var props = {};
      while (true) {
        skipWs();
        if (pos >= len) break;
        var ch = source.charAt(pos);
        if (ch === ';' || ch === '(' || ch === ')') break;
        if (!/[A-Za-z]/.test(ch)) fail('不是有效的 SGF：节点中出现无法识别的字符“' + ch + '”');
        var start = pos;
        while (pos < len && /[A-Za-z]/.test(source.charAt(pos))) pos++;
        var name = source.slice(start, pos).toUpperCase();
        skipWs();
        if (source.charAt(pos) !== '[') fail('不是有效的 SGF：属性 ' + name + ' 缺少值');
        var values = [];
        while (true) {
          values.push(parseValue());
          skipWs();
          if (source.charAt(pos) === '[') continue;
          break;
        }
        if (!Object.prototype.hasOwnProperty.call(props, name)) props[name] = [];
        props[name] = props[name].concat(values);
      }
      return props;
    }

    function parseTree() {
      // 调用时 source[pos] === '('
      pos++;
      var nodes = [];
      var children = [];
      while (true) {
        skipWs();
        if (pos >= len) fail('不是有效的 SGF：游戏树括号未闭合');
        var ch = source.charAt(pos);
        if (ch === ';') {
          pos++;
          nodes.push(parseNode());
        } else if (ch === '(') {
          children.push(parseTree());
        } else if (ch === ')') {
          pos++;
          break;
        } else {
          fail('不是有效的 SGF：无法识别的字符“' + ch + '”');
        }
      }
      return { nodes: nodes, children: children };
    }

    skipWs();
    if (pos >= len || source.charAt(pos) !== '(') fail('不是有效的 SGF：缺少游戏树起始括号');
    var trees = [];
    while (pos < len) {
      skipWs();
      if (pos >= len) break;
      if (source.charAt(pos) !== '(') fail('不是有效的 SGF：游戏树外存在多余内容');
      trees.push(parseTree());
    }
    if (!trees.length) fail('不是有效的 SGF：没有游戏树');

    var mainNodes = [];
    var tree = trees[0];
    while (tree) {
      for (var ni = 0; ni < tree.nodes.length; ni++) mainNodes.push(tree.nodes[ni]);
      tree = tree.children && tree.children.length ? tree.children[0] : null;
    }

    // 先确定尺寸/贴目/名称，再按最终尺寸校验摆子与落子坐标
    var boardSize = 19;
    var komi = 7.5;
    var name = '';
    var blackName = '';
    var whiteName = '';
    var sizeSeen = false;
    var komiSeen = false;
    var nameSeen = false;
    var blackNameSeen = false;
    var whiteNameSeen = false;
    for (var i = 0; i < mainNodes.length; i++) {
      var node = mainNodes[i];
      if (!sizeSeen && Object.prototype.hasOwnProperty.call(node, 'SZ')) {
        if (!node.SZ.length) fail('不是有效的 SGF：SZ 缺少值');
        boardSize = parseSizeValue(node.SZ[0]);
        sizeSeen = true;
      }
      if (!komiSeen && Object.prototype.hasOwnProperty.call(node, 'KM')) {
        var kmRaw = node.KM.length ? String(node.KM[0]).trim() : '';
        var km = Number(kmRaw);
        if (!kmRaw || !Number.isFinite(km)) fail('SGF 的 KM 贴目非法：' + kmRaw);
        // Fox exports Chinese komi in hundredths of a stone (375 = 3.75 stones).
        var foxChinese = (node.AP || []).some(function (app) { return /^foxwq(?:$|:)/i.test(app); }) &&
          /^chinese$/i.test((node.RU || [])[0]);
        komi = foxChinese && km === 375 ? 7.5 : km;
        komiSeen = true;
      }
      if (!nameSeen && Object.prototype.hasOwnProperty.call(node, 'GN')) {
        name = node.GN.length ? String(node.GN[0]) : '';
        nameSeen = true;
      }
      if (!blackNameSeen && Object.prototype.hasOwnProperty.call(node, 'PB')) {
        blackName = node.PB.length ? String(node.PB[0]).replace(/\s+/g, ' ').trim() : '';
        blackNameSeen = true;
      }
      if (!whiteNameSeen && Object.prototype.hasOwnProperty.call(node, 'PW')) {
        whiteName = node.PW.length ? String(node.PW[0]).replace(/\s+/g, ' ').trim() : '';
        whiteNameSeen = true;
      }
    }

    var stonesByCoord = {};
    var stoneOrder = [];
    var moves = [];
    for (var j = 0; j < mainNodes.length; j++) {
      var n = mainNodes[j];
      var setupProps = [['AB', 'B'], ['AW', 'W']];
      for (var sp = 0; sp < setupProps.length; sp++) {
        var propName = setupProps[sp][0];
        var color = setupProps[sp][1];
        if (!Object.prototype.hasOwnProperty.call(n, propName)) continue;
        var vals = n[propName];
        for (var vi = 0; vi < vals.length; vi++) {
          if (!String(vals[vi]).trim()) fail('SGF 的 ' + propName + ' 摆子坐标为空');
          var sc = parseSgfCoord(vals[vi], boardSize, 'SGF 摆子 ' + propName + ' ');
          var key = sc.x + ',' + sc.y;
          if (Object.prototype.hasOwnProperty.call(stonesByCoord, key)) {
            stonesByCoord[key].color = color;
          } else {
            stonesByCoord[key] = { color: color, x: sc.x, y: sc.y };
            stoneOrder.push(key);
          }
        }
      }
      var moveColors = [['B', 'B'], ['W', 'W']];
      for (var mc = 0; mc < moveColors.length; mc++) {
        var mp = moveColors[mc][0];
        if (!Object.prototype.hasOwnProperty.call(n, mp)) continue;
        var mvals = n[mp];
        for (var mi = 0; mi < mvals.length; mi++) {
          var raw = String(mvals[mi] === undefined || mvals[mi] === null ? '' : mvals[mi]).trim();
          if (!raw) {
            moves.push({ color: moveColors[mc][1], move: 'pass', x: null, y: null });
          } else {
            var c = parseSgfCoord(raw, boardSize, 'SGF 落子 ' + mp + ' ');
            moves.push({
              color: moveColors[mc][1],
              move: sgfToGtp(c.x, c.y, boardSize),
              x: c.x,
              y: c.y
            });
          }
        }
      }
    }

    var initialStones = [];
    for (var si = 0; si < stoneOrder.length; si++) initialStones.push(stonesByCoord[stoneOrder[si]]);

    return {
      boardSize: boardSize,
      komi: komi,
      initialStones: initialStones,
      moves: moves,
      name: name,
      blackName: blackName,
      whiteName: whiteName,
      ...(mainNodes[0]?.RE?.[0] ? {result:{sgf:mainNodes[0].RE[0].slice(0,40)}} : {})
    };
  }

  // -------------------------------------------------------------------------
  // 导出
  // -------------------------------------------------------------------------

  function toSgf(record) {
    if (!isPlainObject(record)) fail('棋谱记录无效：必须是对象');
    var size = parseSizeValue(record.boardSize);
    var komiNum = Number(record.komi);
    if (record.komi === undefined || record.komi === null || record.komi === '' || !Number.isFinite(komiNum)) {
      komiNum = 7.5;
    }
    if (Object.is && Object.is(komiNum, -0)) komiNum = 0;
    var name = record.name === undefined || record.name === null ? '' : String(record.name);
    var blackName = typeof record.blackName === 'string' ? record.blackName.replace(/\s+/g, ' ').trim() : '';
    var whiteName = typeof record.whiteName === 'string' ? record.whiteName.replace(/\s+/g, ' ').trim() : '';
    // v0.7：对局结果（胜负/吃子赛/认输/数子）写入标准 RE 属性，复盘和棋谱导出后仍可追溯。
    var resultTag = '';
    if (isPlainObject(record.result)) {
      if (record.result.sgf) resultTag = 'RE[' + escapeSgfValue(record.result.sgf) + ']';
      var rw = record.result.winner;
      if (rw === 'B' || rw === 'W') {
        var rs = '';
        if (record.result.reason === 'resign') rs = 'R';
        else if (record.result.reason === 'capture') rs = 'Capture';
        else if (record.result.reason === 'two_pass' || record.result.reason === 'count') {
          var rm = Number(record.result.margin);
          if (Number.isFinite(rm)) rs = String(Math.abs(rm));
        }
        resultTag = 'RE[' + rw + '+' + rs + ']';
      } else if (rw === 'draw') {
        resultTag = 'RE[0]';
      }
    }

    var initial = record.initialStones;
    if (initial === undefined || initial === null) initial = [];
    if (!Array.isArray(initial)) fail('initialStones 必须是数组');
    var ab = [];
    var aw = [];
    for (var i = 0; i < initial.length; i++) {
      var s = initial[i];
      if (!isPlainObject(s)) fail('initialStones 第 ' + (i + 1) + ' 项无效');
      if (s.color !== 'B' && s.color !== 'W') fail('initialStones 第 ' + (i + 1) + ' 项颜色必须是 B 或 W');
      if (!Number.isInteger(s.x) || !Number.isInteger(s.y) || s.x < 0 || s.y < 0 || s.x >= size || s.y >= size) {
        fail('initialStones 第 ' + (i + 1) + ' 项坐标越界：' + s.x + ',' + s.y);
      }
      var coord = sgfLetter(s.x) + sgfLetter(s.y);
      if (s.color === 'B') ab.push('[' + coord + ']');
      else aw.push('[' + coord + ']');
    }

    var moves = record.moves;
    if (moves === undefined || moves === null) moves = [];
    if (!Array.isArray(moves)) fail('moves 必须是数组');
    var moveText = '';
    for (var mi = 0; mi < moves.length; mi++) {
      var mv = moves[mi];
      if (!isPlainObject(mv)) fail('moves 第 ' + (mi + 1) + ' 手无效');
      if (mv.color !== 'B' && mv.color !== 'W') fail('moves 第 ' + (mi + 1) + ' 手颜色必须是 B 或 W');
      var token = mv.move;
      if (typeof token !== 'string' || !token.trim()) fail('moves 第 ' + (mi + 1) + ' 手着法非法');
      var trimmed = token.trim();
      if (trimmed.toLowerCase() === 'pass') {
        moveText += ';' + mv.color + '[]';
      } else {
        moveText += ';' + mv.color + '[' + gtpToSgf(trimmed, size) + ']';
      }
    }

    var rootProps =
      'GM[1]FF[4]CA[UTF-8]AP[大肥鱼GO:0.8.2]' +
      'SZ[' + size + ']KM[' + String(komiNum) + ']GN[' + escapeSgfValue(name) + ']' +
      (blackName ? 'PB[' + escapeSgfValue(blackName) + ']' : '') +
      (whiteName ? 'PW[' + escapeSgfValue(whiteName) + ']' : '') +
      resultTag +
      (ab.length ? 'AB' + ab.join('') : '') +
      (aw.length ? 'AW' + aw.join('') : '');
    return '(;' + rootProps + moveText + ')';
  }

  return {
    parseSgf: parseSgf,
    toSgf: toSgf
  };
});

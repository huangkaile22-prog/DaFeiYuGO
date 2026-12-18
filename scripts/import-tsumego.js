#!/usr/bin/env node
'use strict';

/**
 * 围棋死活题离线目录导入器
 *
 * 只读取本地“围棋死活题题库”目录（不修改源文件、不联网、不依赖第三方包），
 * 生成：
 *   assets/tsumego/catalog.json
 *   assets/tsumego/README.md
 *
 * 用法：
 *   node scripts/import-tsumego.js [题库目录]
 * 题库目录也可通过环境变量 TSUMEGO_SOURCE_DIR 指定；缺省为仓库外的
 * Desktop/围棋死活题题库（相对本脚本 ../../../围棋死活题题库）。
 */

const fs = require('node:fs');
const path = require('node:path');

const SCHEMA_VERSION = 2;
// 固定生成时间，保证重复运行得到逐字节相同的 catalog.json。
const GENERATED_AT = '2026-12-18T00:00:00.000Z';
const LETTERS = 'abcdefghijklmnopqrs';
const MAX_SOLUTION_MOVES = 40;
const EXPECTED_SGF_COUNT = 1016;
const EXPECTED_TOTAL = 7258;

const DEFAULT_SOURCE_DIR = path.resolve(__dirname, '..', '..', '..', '围棋死活题题库');
const OUTPUT_DIR = path.resolve(__dirname, '..', 'assets', 'tsumego');
const CATALOG_PATH = path.join(OUTPUT_DIR, 'catalog.json');
const README_PATH = path.join(OUTPUT_DIR, 'README.md');

const ANSWER_TYPES = new Set([
  'explicit-correct',
  'reference-unmarked',
  'reference-variations',
  'reference-mainline',
  'none',
]);

const EXPECTED_CATEGORY_COUNTS = {
  qjzm: 520,
  'qjzm-a': 85,
  gzp1: 539,
  gzp2: 557,
  gzp3: 381,
  xuanlan: 61,
  xxqj: 347,
  'ggg-easy': 140,
  'ggg-intermediate': 140,
  'ggg-hard': 140,
  'ggg-other': 2,
  'col-cho1': 900,
  'col-cho2': 861,
  'col-cho3': 792,
  'col-gokyo': 520,
  'col-igo': 183,
  'col-lee': 738,
  'col-xuanxuan': 347,
  sdk: 5,
};

// 分组与分类的唯一数据源（顺序即前端展示顺序）。
const GROUP_DEFS = [
  {
    id: 'classical',
    title: '古典题库',
    categories: [
      {
        id: 'qjzm',
        title: '棋经众妙·题面',
        titlePrefix: '棋经众妙·题面',
        description: 'u-go 古典题库：棋经众妙原始题面，按 7 组编号。520 题中 434 题仅题面，86 题带变化树。',
        source: '古典题库_u-go/qjzm/qjzm{N}-{M}.sgf（每题一文件，共 520 文件；另有 qjzm.zip 同内容备份）',
        answerInfo: '434 题纯题面；86 题带着法/变化。86 题共 160 个首手候选，95 个未标 TR、65 个标 TR；未标 TR 的 95 个候选按参考首手收录。qjzm5-33 无 qjzm-a 对照；qjzm1-12 的原 PL[W] 与首手 B[ar] 冲突。',
      },
      {
        id: 'qjzm-a',
        title: '棋经众妙·答案与错解',
        titlePrefix: '棋经众妙·答案与错解',
        description: 'u-go 古典题库：棋经众妙 85 题答案与错解变化汇编；TR 用于标记错误变化。',
        source: '古典题库_u-go/qjzm-a/qjzm-a.sgf（单文件 85 棵顶层树；另有 qjzm-a.zip 同内容备份）',
        answerInfo: '85/85 题带变化；160 个首手候选，94 个未标 TR、66 个标 TR；76 题单候选、9 题双候选。未标 TR 的 94 个候选按参考首手收录（非显式 Correct 标注）。',
      },
      {
        id: 'gzp1',
        title: '官子谱·卷一',
        titlePrefix: '官子谱·卷一',
        description: 'u-go 古典题库：官子谱卷一，每题仅一条线性参考主线，无注释/变化。',
        source: '古典题库_u-go/gzp1/gzp1.sgf（单文件 539 棵顶层树；另有 gzp1.zip 同内容备份）',
        answerInfo: '539 题中 538 题有且仅有一条线性参考主线（首手均为 W）；第424题（索引 423）仅摆子、无着法/PL，answerType=none，turn 按约定暂记 B。',
      },
      {
        id: 'gzp2',
        title: '官子谱·卷二',
        titlePrefix: '官子谱·卷二',
        description: 'u-go 古典题库：官子谱卷二，每题仅一条线性参考主线，无注释/变化。',
        source: '古典题库_u-go/gzp2/gzp2.sgf（单文件 557 棵顶层树；另有 gzp2.zip 同内容备份）',
        answerInfo: '557/557 题有且仅有一条线性参考主线（首手均为 W）；无答案正误标注，仅供主线参考。',
      },
      {
        id: 'gzp3',
        title: '官子谱·卷三',
        titlePrefix: '官子谱·卷三',
        description: 'u-go 古典题库：官子谱卷三，每题仅一条线性参考主线，无注释/变化。',
        source: '古典题库_u-go/gzp3/gzp3.sgf（单文件 381 棵顶层树；另有 gzp3.zip 同内容备份）',
        answerInfo: '381/381 题有且仅有一条线性参考主线（首手均为 W）；无答案正误标注，仅供主线参考。',
      },
      {
        id: 'xuanlan',
        title: '玄览',
        titlePrefix: '玄览',
        description: 'u-go 古典题库：玄览 61 题，每题一文件并含变化图（xl01..xl62，缺 xl06）；无文字正误标注。',
        source: '古典题库_u-go/xuanlan/xl01..xl62.sgf（61 文件；另有 xuanlan.zip 同内容备份）',
        answerInfo: '61/61 题含变化图；按顶层首手分支共 75 个参考首手（48 题单候选、12 题双候选、1 题三候选）；首手颜色 W 27/B 34。无显式正误/答案标注，属参考变化。',
      },
      {
        id: 'xxqj',
        title: '玄玄棋经（u-go）',
        titlePrefix: '玄玄棋经（u-go）',
        description: 'u-go 古典题库：玄玄棋经 347 题，带参考解法主线/变化；部分旧式 SGF 省略默认属性。',
        source: '古典题库_u-go/xxqj/xxqj.sgf（单文件 347 棵顶层树；另有 xxqj.zip 同内容备份）',
        answerInfo: '347/347 题含参考解法线；按顶层变化首手共 354 个参考首手（341 题唯一，6 题 2–3 个）。无显式 Correct/Wrong 注释；N[Ko]/N[Bad] 仅标注子变化，不用于过滤；TR 仅 2 处标初始棋子。',
      },
    ],
  },
  {
    id: 'graded',
    title: '分级题库',
    categories: [
      {
        id: 'ggg-easy',
        title: 'GoGameGuru 分级·简单',
        titlePrefix: 'GoGameGuru 分级·简单',
        description: 'GoGameGuru Weekly 分级死活题·简单；每题一个 SGF，含候选首手变化树和英文正解/错解注释。',
        source: '开源题库_分级死活题/graded/gogameguru-weekly/easy/ggg-easy-01..140.sgf（140 文件；上游 gogameguru.com）',
        answerInfo: '140/140 题有显式 Correct/Also correct 正向标注；2 题存在两个可接受首手（累计 142 个正向标注首手候选）。无 Almost correct 标注。',
      },
      {
        id: 'ggg-intermediate',
        title: 'GoGameGuru 分级·中级',
        titlePrefix: 'GoGameGuru 分级·中级',
        description: 'GoGameGuru Weekly 分级死活题·中级；每题一个 SGF，含候选首手变化树和英文正解/错解注释。',
        source: '开源题库_分级死活题/graded/gogameguru-weekly/intermediate/ggg-intermediate-01..140.sgf（140 文件；上游 gogameguru.com）',
        answerInfo: '140/140 题有显式 Correct/Also correct 正向标注；10 题存在多个可接受首手（累计 152 个正向标注首手候选）。ggg-intermediate-67 有 2 处 Almost correct 标注，未计为完全正确。',
      },
      {
        id: 'ggg-hard',
        title: 'GoGameGuru 分级·困难',
        titlePrefix: 'GoGameGuru 分级·困难',
        description: 'GoGameGuru Weekly 分级死活题·困难；每题一个 SGF，含较深变化树和英文正解/错解注释。',
        source: '开源题库_分级死活题/graded/gogameguru-weekly/hard/ggg-hard-01..140.sgf（140 文件；上游 gogameguru.com）',
        answerInfo: '140/140 题有显式 Correct/Also correct 正向标注；5 题存在多个可接受首手（累计 149 个正向标注首手候选）。ggg-hard-48、ggg-hard-64 各有 1 处 Almost correct，未计为完全正确（hard-64 的 B[kp] 分支仅有 Almost correct）。',
      },
      {
        id: 'ggg-other',
        title: 'GoGameGuru 分级·其他专题',
        titlePrefix: 'GoGameGuru 专题',
        description: 'GoGameGuru 分级之外的 2 个专题 SGF：长生（19 路）与心形题（13 路）。',
        source: '开源题库_分级死活题/graded/gogameguru-weekly/other/ggg-eternal-life.sgf、heart-go-problem.sgf（2 文件；上游 gogameguru.com）',
  answerInfo: '1/2 题有显式 Correct：ggg-eternal-life 有 1 个正向首手 B[er]。heart-go-problem 的 2 条长变化均无 Correct/Also correct 标注，仅以 “Happy Valentine\'s Day!” 结束，answerType=none，仅题面预览，不作对错判断。',
      },
    ],
  },
  {
    id: 'collections',
    title: '经典合集',
    categories: [
      {
        id: 'col-cho1',
        title: '赵治勋死活百科全书·初级篇',
        titlePrefix: '赵治勋死活百科全书·初级篇',
        description: "baduk-study-material 合集：Cho Chikun's Encyclopedia of Life & Death, Part 1 — Elementary；纯题面，每子题一个直属树。",
        source: '开源题库_分级死活题/collections/importable-sgf/cho-chikun-encyclopedia-1-elementary.sgf（单 wrapper + 900 个直属子题）',
  answerInfo: '900/900 纯题面（仅 C/PL/AB/AW，0 着法、0 分支），全部黑先；无答案，仅题面预览。',
      },
      {
        id: 'col-cho2',
        title: '赵治勋死活百科全书·中级篇',
        titlePrefix: '赵治勋死活百科全书·中级篇',
        description: "baduk-study-material 合集：Cho Chikun's Encyclopedia of Life & Death, Part 2 — Intermediate；纯题面。",
        source: '开源题库_分级死活题/collections/importable-sgf/cho-chikun-encyclopedia-2-intermediate.sgf（单 wrapper + 861 个直属子题）',
  answerInfo: '861/861 纯题面（0 着法），全部黑先；无答案，仅题面预览。',
      },
      {
        id: 'col-cho3',
        title: '赵治勋死活百科全书·高级篇',
        titlePrefix: '赵治勋死活百科全书·高级篇',
        description: "baduk-study-material 合集：Cho Chikun's Encyclopedia of Life & Death, Part 3 — Advanced；纯题面。",
        source: '开源题库_分级死活题/collections/importable-sgf/cho-chikun-encyclopedia-3-advanced.sgf（单 wrapper + 792 个直属子题）',
  answerInfo: '792/792 纯题面（0 着法），全部黑先；无答案，仅题面预览。',
      },
      {
        id: 'col-gokyo',
        title: '棋经众妙（经典合集）',
        titlePrefix: '棋经众妙（经典合集）',
        description: 'baduk-study-material 合集：Gokyo Shumyo（棋经众妙），520 题、7 节，纯题面。',
        source: '开源题库_分级死活题/collections/importable-sgf/gokyo-shumyo.sgf（单 wrapper + 520 个直属子题）',
        answerInfo: '520/520 纯题面（0 着法）；PL 显式（W 264、B 256）；8 处 LB 为图形字母标记，非答案；无答案。',
      },
      {
        id: 'col-igo',
        title: '发阳论',
        titlePrefix: '发阳论',
        description: 'baduk-study-material 合集：Igo Hatsuyoron（发阳论），183 题，纯题面。',
        source: '开源题库_分级死活题/collections/importable-sgf/igo-hatsuyoron.sgf（单 wrapper + 183 个直属子题）',
        answerInfo: '183/183 纯题面（0 着法）；PL 显式（B 95、W 88）；无答案。',
      },
      {
        id: 'col-lee',
        title: '李昌镐死活精选',
        titlePrefix: '李昌镐死活精选',
        description: "baduk-study-material 合集：Lee Chang-ho's Selected Life and Death Go Problems，6 卷，纯题面。",
        source: '开源题库_分级死活题/collections/importable-sgf/lee-chang-ho-life-and-death.sgf（单 wrapper + 738 个直属子题）',
        answerInfo: '738/738 纯题面（0 着法），全部黑先；无答案。注意：文件头说明写 “727 problems”，实际有 738 个子题（6 卷），按实际导入。',
      },
      {
        id: 'col-xuanxuan',
        title: '玄玄棋经（经典合集）',
        titlePrefix: '玄玄棋经（经典合集）',
        description: 'baduk-study-material 合集：Xuanxuan Qijing（玄玄棋经），347 题，纯题面。',
        source: '开源题库_分级死活题/collections/importable-sgf/xuanxuan-qijing.sgf（单 wrapper + 347 个直属子题）',
        answerInfo: '347/347 纯题面（0 着法）；PL 显式（W 206、B 141）；无答案。',
      },
    ],
  },
  {
    id: 'special',
    title: '专项训练',
    categories: [
      {
        id: 'sdk',
        title: 'SDK 基础死活',
        titlePrefix: 'SDK 基础死活',
        description: '开源题库根目录的 SDK 基础死活单文件：1 个线性 SGF 含 5 个连续局面节点，用 AE+AB/AW 逐节点变盘；无着法/答案。',
        source: '开源题库_分级死活题/sdk-essential-life-and-death.sgf（单树 5 个连续节点；源自 baduk-study-material）',
        answerInfo: '按 5 个连续局面拆分为 5 题；全部无着法、无 PL、无 answers；根注释称 “Everything in this file is black to play.”，turn 取 B。节点4为四角合盘（注释 “5 BONUS PROBLEMS! (one on the next set)”），按 1 个局面导入，未再拆分。',
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// 小型 SGF 解析器（只读；支持 SGF collection、嵌套变化、前导说明、空节点）
// ---------------------------------------------------------------------------

function parseSgfText(text, context) {
  const startMatch = /\(\s*;/.exec(text);
  if (!startMatch) throw new Error(`${context}: 找不到 SGF 根节点`);
  const preamble = text.slice(0, startMatch.index);
  const n = text.length;
  let pos = startMatch.index;

  function skipWs(p) {
    while (p < n && (text[p] === ' ' || text[p] === '\t' || text[p] === '\r' || text[p] === '\n')) p += 1;
    return p;
  }

  function parseNode(p) {
    // p 指向 ';'
    p += 1;
    const props = {};
    for (;;) {
      p = skipWs(p);
      if (p >= n || !(text[p] >= 'A' && text[p] <= 'Z')) break;
      const idStart = p;
      while (p < n && /[A-Za-z]/.test(text[p])) p += 1;
      const ident = text.slice(idStart, p);
      const values = [];
      for (;;) {
        p = skipWs(p);
        if (p >= n || text[p] !== '[') break;
        p += 1;
        let buf = '';
        let closed = false;
        while (p < n) {
          const ch = text[p++];
          if (ch === '\\') {
            if (p >= n) throw new Error(`${context}: 属性值以反斜杠结尾`);
            const esc = text[p++];
            if (esc === '\r') {
              if (text[p] === '\n') p += 1;
              continue;
            }
            if (esc === '\n') continue;
            buf += esc;
          } else if (ch === ']') {
            closed = true;
            break;
          } else {
            buf += ch;
          }
        }
        if (!closed) throw new Error(`${context}: 属性 ${ident} 的 [...] 未闭合（位置 ${p}）`);
        values.push(buf);
      }
      if (!values.length) throw new Error(`${context}: 属性 ${ident} 没有 [...] 值（位置 ${p}）`);
      if (!props[ident]) props[ident] = [];
      props[ident].push(...values);
    }
    return { node: { props, children: [] }, pos: p };
  }

  function parseTree(p) {
    if (text[p] !== '(') throw new Error(`${context}: 期待 '('，位置 ${p}`);
    p += 1;
    p = skipWs(p);
    const nodes = [];
    while (p < n && text[p] === ';') {
      const parsed = parseNode(p);
      nodes.push(parsed.node);
      p = skipWs(parsed.pos);
    }
    if (!nodes.length) throw new Error(`${context}: 空变化树（位置 ${p}）`);
    for (let i = 0; i < nodes.length - 1; i += 1) {
      nodes[i].children = [nodes[i + 1]];
    }
    const last = nodes[nodes.length - 1];
    while (p < n && text[p] === '(') {
      const child = parseTree(p);
      last.children.push(child.root);
      p = skipWs(child.pos);
    }
    if (p >= n || text[p] !== ')') {
      throw new Error(`${context}: 缺少 ')'（位置 ${p}，附近 ${JSON.stringify(text.slice(p, p + 24))}）`);
    }
    return { root: nodes[0], pos: p + 1 };
  }

  const trees = [];
  const extraClosers = [];
  pos = skipWs(pos);
  while (pos < n) {
    if (text[pos] === '(') {
      const parsed = parseTree(pos);
      trees.push(parsed.root);
      pos = skipWs(parsed.pos);
    } else if (text[pos] === ')') {
      // 仅用于容忍 ggg-intermediate-50.sgf 末尾多出的一个 ')'。
      extraClosers.push(pos);
      pos = skipWs(pos + 1);
    } else {
      throw new Error(`${context}: SGF 尾部存在无法解析的内容（位置 ${pos}）：${JSON.stringify(text.slice(pos, pos + 40))}`);
    }
  }
  if (!trees.length) throw new Error(`${context}: 没有解析出任何棋树`);
  return { trees, preamble, extraClosers };
}

// ---------------------------------------------------------------------------
// 通用工具
// ---------------------------------------------------------------------------

function* walkNodes(root) {
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    yield node;
    for (let i = node.children.length - 1; i >= 0; i -= 1) stack.push(node.children[i]);
  }
}

function hasRawMove(node) {
  const hasB = Object.prototype.hasOwnProperty.call(node.props, 'B');
  const hasW = Object.prototype.hasOwnProperty.call(node.props, 'W');
  if (hasB && hasW) throw new Error('同一节点同时含 B 与 W 着法');
  return hasB || hasW;
}

function rawMoveColor(node) {
  if (Object.prototype.hasOwnProperty.call(node.props, 'B')) return 'B';
  if (Object.prototype.hasOwnProperty.call(node.props, 'W')) return 'W';
  return null;
}

function normalizePl(raw) {
  if (raw === undefined || raw === null) return null;
  const value = String(raw).trim();
  if (value === '1' || value === 'B' || value === 'b') return 'B';
  if (value === '2' || value === 'W' || value === 'w') return 'W';
  if (!value) return null;
  throw new Error(`无法识别 PL[${raw}]`);
}

function parseSize(raw, fallback) {
  const m = /^(\d+)(?::(\d+))?$/.exec(String(raw).trim());
  if (!m) throw new Error(`无法识别 SZ[${raw}]`);
  const a = Number(m[1]);
  const b = m[2] === undefined ? a : Number(m[2]);
  if (a !== b || ![9, 13, 19].includes(a)) throw new Error(`不支持的棋盘尺寸 SZ[${raw}]`);
  return a;
}

function parsePoint(value, size, context, what) {
  let s = String(value);
  if (!/^[a-zA-Z]{2}$/.test(s)) throw new Error(`${context}: ${what} 坐标非法 ${JSON.stringify(value)}`);
  s = s.toLowerCase();
  const x = s.charCodeAt(0) - 97;
  const y = s.charCodeAt(1) - 97;
  if (x < 0 || x >= size || y < 0 || y >= size) {
    throw new Error(`${context}: ${what} 坐标越界 ${JSON.stringify(value)}（${size} 路）`);
  }
  return { x, y, point: LETTERS[x] + LETTERS[y] };
}

function parseMove(node, size, context) {
  const color = rawMoveColor(node);
  if (!color) return null;
  const values = node.props[color];
  if (!Array.isArray(values) || values.length !== 1) {
    throw new Error(`${context}: ${color} 节点应恰有一个值`);
  }
  const raw = values[0];
  if (raw === '') return { c: color, pass: true, x: null, y: null, raw };
  const pt = parsePoint(raw, size, context, `${color} 着法`);
  return { c: color, pass: false, x: pt.x, y: pt.y, raw, point: pt.point };
}

function applySetup(node, board, size, context, options = {}) {
  const allowRecolor = options.allowRecolor === true;
  const ae = node.props.AE || [];
  const aw = node.props.AW || [];
  const ab = node.props.AB || [];
  const points = { AE: [], AW: [], AB: [] };
  for (const key of ['AE', 'AW', 'AB']) {
    const arr = node.props[key] || [];
    for (const raw of arr) {
      if (String(raw).includes(':')) {
        throw new Error(`${context}: ${key} 压缩摆子 ${JSON.stringify(raw)} 不在本数据集支持范围`);
      }
      points[key].push(parsePoint(raw, size, context, `${key} 摆子`).point);
    }
  }
  const awSet = new Set(points.AW);
  for (const p of points.AB) {
    if (awSet.has(p)) throw new Error(`${context}: 同一节点 AB/AW 同时指定 ${p}`);
  }
  for (const p of points.AE) delete board[p];
  for (const p of points.AW) {
    // 普通题面初始摆子不允许黑白重叠；SDK 的连续局面允许用 AW/AB 直接改色/重摆
    // （其每个节点内 AB 与 AW 互不相交，且可先有 AE 清子）。
    if (!allowRecolor && board[p] === 'B') throw new Error(`${context}: AW[${p}] 与已有黑子重叠`);
    board[p] = 'W';
  }
  for (const p of points.AB) {
    if (!allowRecolor && board[p] === 'W') throw new Error(`${context}: AB[${p}] 与已有白子重叠`);
    board[p] = 'B';
  }
}

function firstMoveAlong(node, size, context) {
  const lead = [];
  let cur = node;
  while (cur) {
    lead.push(cur);
    const color = rawMoveColor(cur);
    if (color) {
      return { node: cur, move: parseMove(cur, size, context), lead };
    }
    cur = cur.children[0] || null;
  }
  return null;
}

/**
 * 把一棵“题目树”拆成：初始盘面、首手、以及首手处的候选分支。
 * 兼容：
 *  - setup 在根节点（多数题库）
 *  - setup 在根后第二个/多个节点（qjzm-a）
 *  - 根节点直接含首手与变化
 */
function analyzeTree(root, inheritedSize, context) {
  const pre = [];
  let cur = root;
  let parent = null;
  while (cur && !rawMoveColor(cur)) {
    pre.push(cur);
    parent = cur;
    cur = cur.children[0] || null;
  }
  const firstMoveNode = cur;
  const lead = pre.concat(firstMoveNode ? [firstMoveNode] : []);

  let size = inheritedSize;
  let km = null;
  let plRaw = null;
  for (const node of lead) {
    if (node.props.SZ && node.props.SZ.length) {
      size = parseSize(node.props.SZ[node.props.SZ.length - 1], size);
    }
    if (km === null && node.props.KM && node.props.KM.length) {
      const parsedKomi = Number(node.props.KM[0]);
      if (!Number.isFinite(parsedKomi)) throw new Error(`${context}: KM 非数值 ${JSON.stringify(node.props.KM[0])}`);
      km = parsedKomi;
    }
    if (node.props.PL && node.props.PL.length) plRaw = node.props.PL[node.props.PL.length - 1];
  }
  if (!Number.isInteger(size) || ![9, 13, 19].includes(size)) {
    throw new Error(`${context}: 棋盘尺寸未解析出来（children=${root.children.length}）`);
  }

  const board = {};
  for (const node of lead) applySetup(node, board, size, `${context}（初始摆子）`);

  let firstMove = null;
  if (firstMoveNode) firstMove = parseMove(firstMoveNode, size, `${context}（首手）`);

  let candidates = [];
  if (parent) {
    for (const child of parent.children) {
      const found = firstMoveAlong(child, size, `${context}（分支首手）`);
      if (!found) continue;
      const markedWrong = found.lead.some((node) => Array.isArray(node.props.TR) && node.props.TR.length > 0);
      candidates.push({ ...found, markedWrong });
    }
  } else if (firstMoveNode) {
    const markedWrong = Array.isArray(firstMoveNode.props.TR) && firstMoveNode.props.TR.length > 0;
    candidates.push({ node: firstMoveNode, move: firstMove, lead: [firstMoveNode], markedWrong });
  }

  return { size, km, plRaw, board, pre, parent, firstMoveNode, firstMove, candidates };
}

function stonesFromBoard(board) {
  return Object.keys(board)
    .map((p) => ({ c: board[p], x: p.charCodeAt(0) - 97, y: p.charCodeAt(1) - 97 }))
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((s) => ({ c: s.c, x: s.x, y: s.y }));
}

function uniqueAnswerPoints(candidates) {
  const seen = new Set();
  const result = [];
  for (const c of candidates) {
    if (!c.move || c.move.pass) continue;
    const key = `${c.move.x},${c.move.y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push([c.move.x, c.move.y]);
  }
  return result;
}

function mainlineMoves(startNode, size, context, limit = MAX_SOLUTION_MOVES) {
  const out = [];
  let cur = startNode;
  while (cur && out.length < limit) {
    if (rawMoveColor(cur)) {
      const mv = parseMove(cur, size, context);
      if (mv.pass) break; // schema 的 {c,x,y} 无法表示 pass；参考主线在过手前截断
      out.push({ c: mv.c, x: mv.x, y: mv.y });
    }
    cur = cur.children[0] || null;
  }
  return out;
}

function isPositiveCorrectComment(text) {
  const s = String(text).replace(/\s+/g, ' ').trim();
  if (!s) return false;
  if (/^almost\s+correct\b/i.test(s)) return false;
  if (/\b(?:incorrect|not\s+correct|isn['’]t\s+correct)\b/i.test(s)) return false;
  return /\b(?:also\s+)?correct\b/i.test(s);
}

/**
 * GGG：候选分支内按 SGF 顺序寻找第一条带正向 Correct 标注的路线。
 * 返回从候选分支起点到标注节点的内部走子数组（pass 也保留，输出 solution 时截断）；找不到返回 null。
 */
function findPositiveSolution(startNode, size, context) {
  let found = null;
  function visit(node, path) {
    if (found) return;
    let nextPath = path;
    if (rawMoveColor(node)) {
      nextPath = path.concat([parseMove(node, size, context)]);
    }
    const comments = node.props.C || [];
    if (comments.some((text) => isPositiveCorrectComment(text))) {
      found = nextPath;
      return;
    }
    for (const child of node.children) {
      visit(child, nextPath);
      if (found) return;
    }
  }
  visit(startNode, []);
  return found;
}

function solutionFromInternalPath(path, limit = MAX_SOLUTION_MOVES) {
  const out = [];
  for (const mv of path) {
    if (mv.pass) break;
    out.push({ c: mv.c, x: mv.x, y: mv.y });
    if (out.length >= limit) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// 完整变化树（schema v2）
//
// 旧的 answers/solution 只保留“首手 + 一条主线”。v0.7.1 起，每题额外输出
// tree：保留 SGF 的完整分支（包括错误变化/对方其他应手/过手），供前端逐步
// 解题；answers/solution 继续保留，兼容 v0.7.0 的测试与导入约定。
//
// 节点字段（紧凑）：
//   c         'B' | 'W'
//   x, y      0 起始坐标；pass 节点没有 x/y，改为 pass:true
//   children  []（叶子省略）
//   tr        源 SGF 在该着法节点标了 TR（qjzm/qjzm-a 的错解/失败线）
//   correct   源 SGF 注释含正向 Correct / Also correct（GGG）
//   almost    源 SGF 注释为 Almost correct（接近但不算正解）
//
// 同一父节点下相同着法的重复分支合并（仅 qjzm-a 1 处、GGG 4 处），保留
// 所有后续分支；不改变棋局路径集合。
// ---------------------------------------------------------------------------

function isAlmostCorrectComment(text) {
  return /^almost\s+correct\b/i.test(String(text).trim());
}

function mergeMoveSiblings(list) {
  const out = [];
  const byMove = new Map();
  for (const node of list) {
    if (node.children) node.children = mergeMoveSiblings(node.children);
    const key = `${node.c}|${node.pass ? 'pass' : `${node.x},${node.y}`}`;
    const prev = byMove.get(key);
    if (!prev) {
      byMove.set(key, node);
      out.push(node);
      continue;
    }
    prev.tr = !!prev.tr || !!node.tr;
    prev.correct = !!prev.correct || !!node.correct;
    prev.almost = !!prev.almost || !!node.almost;
    if (node.children) {
      if (!prev.children || !prev.children.length) prev.children = node.children;
      else prev.children = mergeMoveSiblings(prev.children.concat(node.children));
    }
  }
  return out;
}

function moveTreeNodeFromAst(ast, size, context) {
  const color = rawMoveColor(ast);
  if (!color) return null;
  const mv = parseMove(ast, size, context);
  const node = { c: mv.c };
  if (mv.pass) node.pass = true;
  else { node.x = mv.x; node.y = mv.y; }
  const props = ast.props || {};
  if (Array.isArray(props.TR) && props.TR.length) node.tr = true;
  if (Array.isArray(props.C) && props.C.length) {
    if (props.C.some(isPositiveCorrectComment)) node.correct = true;
    if (props.C.some(isAlmostCorrectComment)) node.almost = true;
  }
  const children = liftMoveChildren(ast, size, context);
  if (children.length) node.children = children;
  return node;
}

function liftMoveChildren(ast, size, context) {
  const out = [];
  for (const child of ast.children || []) {
    const color = rawMoveColor(child);
    if (color) {
      out.push(moveTreeNodeFromAst(child, size, context));
    } else {
      // 跳过题头/空节点/摆子包装节点，把其中的着法分支提升到当前父节点下。
      out.push(...liftMoveChildren(child, size, context));
    }
  }
  return mergeMoveSiblings(out);
}

/**
 * 从一棵 SGF 题目树提取完整变化树。返回的是根节点下的首手候选数组；
 * 若 AST 根节点本身就是着法，则返回 [该着法节点]。不含题头摆子/注释节点。
 */
function buildVariationTree(astRoot, size, context) {
  if (!astRoot) return [];
  if (rawMoveColor(astRoot)) return [moveTreeNodeFromAst(astRoot, size, context)];
  return liftMoveChildren(astRoot, size, context);
}

function hasAlmostCorrectComment(root) {
  for (const node of walkNodes(root)) {
    for (const text of node.props.C || []) {
      if (/^almost\s+correct\b/i.test(String(text).trim())) return true;
    }
  }
  return false;
}

function computeTurn(analysis, options = {}) {
  const declared = normalizePl(analysis.plRaw);
  const { firstMove } = analysis;
  let turn;
  let note = '';
  if (firstMove) {
    if (declared && declared !== firstMove.c) {
      turn = firstMove.c;
      note = `轮次修正：原 PL[${analysis.plRaw}] 与首手颜色 ${firstMove.c} 冲突，按首手颜色取 ${turn}。`;
    } else {
      turn = firstMove.c;
      if (!declared && options.inferNote) note = '无 PL，轮次按首手颜色推断。';
    }
  } else if (declared) {
    turn = declared;
  } else if (options.fallbackTurn) {
    turn = options.fallbackTurn;
    if (options.fallbackNote) note = options.fallbackNote;
  } else {
    throw new Error('无法确定轮次');
  }
  return { turn, declared, note };
}

function joinNotes(...parts) {
  return parts.filter((s) => s && String(s).trim()).join(' ');
}

function makePuzzle(fields) {
  return {
    id: fields.id,
    categoryId: fields.categoryId,
    title: fields.title,
    sourceFile: fields.sourceFile,
    sourceIndex: fields.sourceIndex,
    boardSize: fields.boardSize,
    turn: fields.turn,
    komi: fields.komi === undefined ? null : fields.komi,
    stones: fields.stones,
    answers: fields.answers,
    answerType: fields.answerType,
    answerNote: fields.answerNote,
    solution: fields.solution,
    tree: fields.tree || [],
  };
}

function pad(num, width) {
  return String(num).padStart(width, '0');
}

// ---------------------------------------------------------------------------
// 读取源文件
// ---------------------------------------------------------------------------

function walkFileSystem(dir) {
  const out = [];
  function visit(absDir) {
    const entries = fs.readdirSync(absDir, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const abs = path.join(absDir, entry.name);
      if (entry.isDirectory()) visit(abs);
      else if (entry.isFile()) out.push(abs);
    }
  }
  visit(dir);
  return out;
}

function loadSgfFiles(sourceDir) {
  if (!fs.existsSync(sourceDir) || !fs.statSync(sourceDir).isDirectory()) {
    throw new Error(`题库目录不存在或不是目录：${sourceDir}\n用法：node scripts/import-tsumego.js [题库目录]`);
  }
  const rels = walkFileSystem(sourceDir)
    .map((abs) => ({
      abs,
      rel: path.relative(sourceDir, abs).split(path.sep).join('/'),
      base: path.basename(abs),
    }))
    .filter((f) => f.rel.toLowerCase().endsWith('.sgf'))
    .sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));

  if (rels.length !== EXPECTED_SGF_COUNT) {
    throw new Error(`SGF 文件数量异常：期望 ${EXPECTED_SGF_COUNT}，实际 ${rels.length}（是否指向了错误的题库目录？）`);
  }

  const parsed = new Map();
  const meta = { preambleFiles: [], extraClosers: [], warnings: [] };
  for (const file of rels) {
    const raw = fs.readFileSync(file.abs, 'utf8');
    if (raw.charCodeAt(0) === 0xfeff) throw new Error(`${file.rel}: 不应有 UTF-8 BOM`);
    const result = parseSgfText(raw, file.rel);
    if (result.preamble.trim()) meta.preambleFiles.push(file.rel);
    if (result.extraClosers.length) meta.extraClosers.push({ file: file.rel, count: result.extraClosers.length });
    parsed.set(file.rel, { file, ...result });
  }
  return { files: rels, parsed, meta };
}

// ---------------------------------------------------------------------------
// 按分类构建题目
// ---------------------------------------------------------------------------

function buildQjzm(catDef, state) {
  const files = state.files
    .filter((f) => f.rel.startsWith('古典题库_u-go/qjzm/'))
    .sort((a, b) => {
      const ma = /^qjzm(\d+)-(\d+)\.sgf$/.exec(a.base);
      const mb = /^qjzm(\d+)-(\d+)\.sgf$/.exec(b.base);
      if (!ma || !mb) throw new Error(`qjzm 文件名不符合 qjzmN-M.sgf：${a.base} / ${b.base}`);
      return Number(ma[1]) - Number(mb[1]) || Number(ma[2]) - Number(mb[2]);
    });
  const result = [];
  for (const file of files) {
    const parsed = state.parsed.get(file.rel);
    if (parsed.trees.length !== 1) throw new Error(`${file.rel}: qjzm 应为每题一树，实际 ${parsed.trees.length}`);
    const m = /^qjzm(\d+)-(\d+)\.sgf$/.exec(file.base);
    const group = Number(m[1]);
    const num = Number(m[2]);
    const ctx = `${file.rel}#0`;
    const a = analyzeTree(parsed.trees[0], 19, ctx);
    const ti = computeTurn(a, { inferNote: true });
    const fullTree = buildVariationTree(parsed.trees[0], a.size, ctx);
    const common = {
      id: `qjzm-${group}-${num}`,
      categoryId: catDef.id,
      title: `${catDef.titlePrefix}·第${group}-${num}题`,
      sourceFile: file.rel,
      sourceIndex: 0,
      boardSize: a.size,
      turn: ti.turn,
      komi: a.km,
      stones: stonesFromBoard(a.board),
    };
    if (!a.firstMove) {
      result.push(makePuzzle({
        ...common,
        answers: [],
        answerType: 'none',
        answerNote: joinNotes(ti.note, '仅题面：无着法/变化，无答案。'),
        solution: [],
        tree: fullTree,
      }));
      continue;
    }
    const unmarked = a.candidates.filter((c) => !c.markedWrong);
    const answers = uniqueAnswerPoints(unmarked);
    if (!unmarked.length || !answers.length) {
      result.push(makePuzzle({
        ...common,
        answers: [],
        answerType: 'none',
        answerNote: joinNotes(ti.note, '带变化但首手分支均标 TR，无未标 TR 的参考首手。'),
        solution: [],
        tree: fullTree,
      }));
      continue;
    }
    let note = `非显式标注：TR 标记错误变化，取未标 TR 的首手分支作为参考可接受点；共 ${unmarked.length} 个候选首手${unmarked.length > 1 ? '（多解或需棋力确认）' : ''}。`;
    if (file.base === 'qjzm5-33.sgf') note += ' 本题无 qjzm-a 对照题。';
    if (file.base === 'qjzm1-12.sgf') {
      note += ' 对应 qjzm-a 题亦标黑先（PL[1]）；原注释 “White to play” 与答案树不一致，疑为源数据错误。';
    }
    result.push(makePuzzle({
      ...common,
      answers,
      answerType: 'reference-unmarked',
      answerNote: joinNotes(ti.note, note),
      solution: mainlineMoves(unmarked[0].node, a.size, `${ctx}（参考主线）`),
      tree: fullTree,
    }));
  }
  return result;
}

function buildQjzmA(catDef, state) {
  const rel = '古典题库_u-go/qjzm-a/qjzm-a.sgf';
  const parsed = state.parsed.get(rel);
  if (!parsed) throw new Error(`缺少文件：${rel}`);
  return parsed.trees.map((tree, idx) => {
    const ctx = `${rel}#${idx}`;
    const a = analyzeTree(tree, 19, ctx);
    if (!a.firstMove) throw new Error(`${ctx}: qjzm-a 每题应至少有首手`);
    const ti = computeTurn(a, { inferNote: true });
    const fullTree = buildVariationTree(tree, a.size, ctx);
    const unmarked = a.candidates.filter((c) => !c.markedWrong);
    const answers = uniqueAnswerPoints(unmarked);
    if (!answers.length) throw new Error(`${ctx}: 所有首手候选均标 TR，无法提取参考首手`);
    const note = `非显式标注：TR 标记错误变化，取未标 TR 的首手分支作为参考可接受点；共 ${unmarked.length} 个候选首手${unmarked.length > 1 ? '（多解或需棋力确认）' : ''}。`;
    return makePuzzle({
      id: `qjzm-a-${pad(idx + 1, 2)}`,
      categoryId: catDef.id,
      title: `${catDef.titlePrefix}·第${idx + 1}题`,
      sourceFile: rel,
      sourceIndex: idx,
      boardSize: a.size,
      turn: ti.turn,
      komi: a.km,
      stones: stonesFromBoard(a.board),
      answers,
      answerType: 'reference-unmarked',
      answerNote: joinNotes(ti.note, note),
      solution: mainlineMoves(unmarked[0].node, a.size, `${ctx}（参考主线）`),
      tree: fullTree,
    });
  });
}

function buildGzp(catDef, state) {
  const rel = `古典题库_u-go/${catDef.id}/${catDef.id}.sgf`;
  const parsed = state.parsed.get(rel);
  if (!parsed) throw new Error(`缺少文件：${rel}`);
  return parsed.trees.map((tree, idx) => {
    const ctx = `${rel}#${idx}`;
    const a = analyzeTree(tree, 19, ctx);
    const fullTree = buildVariationTree(tree, a.size, ctx);
    const common = {
      id: `${catDef.id}-${pad(idx + 1, 4)}`,
      categoryId: catDef.id,
      title: `${catDef.titlePrefix}·第${idx + 1}题`,
      sourceFile: rel,
      sourceIndex: idx,
      boardSize: a.size,
      komi: a.km,
      stones: stonesFromBoard(a.board),
    };
    if (a.firstMove && !a.firstMove.pass) {
      const ti = computeTurn(a, { inferNote: true });
      const note = '参考主线：无显式正误标注，取唯一直线主线首手；仅供提示参考，不等同判题答案。';
      return makePuzzle({
        ...common,
        turn: ti.turn,
        answers: [[a.firstMove.x, a.firstMove.y]],
        answerType: 'reference-mainline',
        answerNote: joinNotes(ti.note, note),
        solution: mainlineMoves(a.firstMoveNode, a.size, `${ctx}（参考主线）`),
        tree: fullTree,
      });
    }
    // 数据里只有 gzp1 第424题（索引 423）进入这里。
    const declared = normalizePl(a.plRaw);
    if (declared) throw new Error(`${ctx}: 无着法但存在 PL，未预期`);
    return makePuzzle({
      ...common,
      turn: 'B',
      answers: [],
      answerType: 'none',
      answerNote: '仅摆子：原 SGF 无着法、无 PL、无答案；轮次无法由数据判定，按约定暂记 turn=B（黑先）占位，非原数据标注。',
      solution: [],
      tree: fullTree,
    });
  });
}

function buildXuanlan(catDef, state) {
  const files = state.files
    .filter((f) => f.rel.startsWith('古典题库_u-go/xuanlan/'))
    .sort((a, b) => {
      const ma = /^xl(\d+)\.sgf$/.exec(a.base);
      const mb = /^xl(\d+)\.sgf$/.exec(b.base);
      if (!ma || !mb) throw new Error(`xuanlan 文件名不符合 xlNN.sgf：${a.base} / ${b.base}`);
      return Number(ma[1]) - Number(mb[1]);
    });
  return files.map((file) => {
    const parsed = state.parsed.get(file.rel);
    if (parsed.trees.length !== 1) throw new Error(`${file.rel}: xuanlan 应为每题一树，实际 ${parsed.trees.length}`);
    const ctx = `${file.rel}#0`;
    const a = analyzeTree(parsed.trees[0], 19, ctx);
    if (!a.firstMove) throw new Error(`${ctx}: xuanlan 应有首手`);
    const ti = computeTurn(a, { inferNote: true });
    const fullTree = buildVariationTree(parsed.trees[0], a.size, ctx);
    const answers = uniqueAnswerPoints(a.candidates);
    if (!answers.length) throw new Error(`${ctx}: 未提取到顶层首手候选`);
    const note = `参考变化：无显式正误/答案标注，取顶层变化首手作为参考可接受点；共 ${answers.length} 个候选首手。`;
    const stem = path.basename(file.base, '.sgf');
    return makePuzzle({
      id: `xuanlan-${stem}`,
      categoryId: catDef.id,
      title: `${catDef.titlePrefix}·${stem}`,
      sourceFile: file.rel,
      sourceIndex: 0,
      boardSize: a.size,
      turn: ti.turn,
      komi: a.km,
      stones: stonesFromBoard(a.board),
      answers,
      answerType: 'reference-variations',
      answerNote: joinNotes(ti.note, note),
      solution: mainlineMoves(a.candidates[0].node, a.size, `${ctx}（参考主线）`),
      tree: fullTree,
    });
  });
}

function buildXxqj(catDef, state) {
  const rel = '古典题库_u-go/xxqj/xxqj.sgf';
  const parsed = state.parsed.get(rel);
  if (!parsed) throw new Error(`缺少文件：${rel}`);
  return parsed.trees.map((tree, idx) => {
    const ctx = `${rel}#${idx}`;
    const a = analyzeTree(tree, 19, ctx);
    if (!a.firstMove) throw new Error(`${ctx}: xxqj 应有首手`);
    const ti = computeTurn(a, { inferNote: true });
    const fullTree = buildVariationTree(tree, a.size, ctx);
    const answers = uniqueAnswerPoints(a.candidates);
    if (!answers.length) throw new Error(`${ctx}: 未提取到顶层首手候选`);
    const note = `参考变化：无显式 Correct/Wrong 注释，取顶层变化首手作为参考可接受点；共 ${answers.length} 个候选首手。`;
    return makePuzzle({
      id: `xxqj-${pad(idx + 1, 3)}`,
      categoryId: catDef.id,
      title: `${catDef.titlePrefix}·第${idx + 1}题`,
      sourceFile: rel,
      sourceIndex: idx,
      boardSize: a.size,
      turn: ti.turn,
      komi: a.km,
      stones: stonesFromBoard(a.board),
      answers,
      answerType: 'reference-variations',
      answerNote: joinNotes(ti.note, note),
      solution: mainlineMoves(a.candidates[0].node, a.size, `${ctx}（参考主线）`),
      tree: fullTree,
    });
  });
}

function gggTitle(catDef, file, idx) {
  if (catDef.id === 'ggg-other') {
    if (file.base === 'ggg-eternal-life.sgf') return 'GoGameGuru 专题·长生（ggg-eternal-life）';
    if (file.base === 'heart-go-problem.sgf') return 'GoGameGuru 专题·心形题（heart-go-problem）';
    return `${catDef.titlePrefix}·${path.basename(file.base, '.sgf')}`;
  }
  const m = /^ggg-(easy|intermediate|hard)-(\d+)\.sgf$/.exec(file.base);
  return `${catDef.titlePrefix}·第${m ? m[2] : pad(idx + 1, 2)}题`;
}

function buildGgg(catDef, state) {
  const sub = {
    'ggg-easy': 'easy',
    'ggg-intermediate': 'intermediate',
    'ggg-hard': 'hard',
    'ggg-other': 'other',
  }[catDef.id];
  const dir = `开源题库_分级死活题/graded/gogameguru-weekly/${sub}/`;
  const files = state.files
    .filter((f) => f.rel.startsWith(dir))
    .sort((a, b) => {
      // ggg-*-01..140 必须按数字序，而非字典序（否则 100 会排在 11 前面）。
      const ma = /-(\d+)\.sgf$/.exec(a.base);
      const mb = /-(\d+)\.sgf$/.exec(b.base);
      if (ma && mb) return Number(ma[1]) - Number(mb[1]);
      return a.base < b.base ? -1 : a.base > b.base ? 1 : 0;
    });
  return files.map((file, fileIdx) => {
    const parsed = state.parsed.get(file.rel);
    if (parsed.trees.length !== 1) throw new Error(`${file.rel}: GGG 应为每题一树，实际 ${parsed.trees.length}`);
    const ctx = `${file.rel}#0`;
    const a = analyzeTree(parsed.trees[0], 19, ctx);
    const ti = computeTurn(a, { inferNote: false });
    const fullTree = buildVariationTree(parsed.trees[0], a.size, ctx);
    const accepted = [];
    for (const cand of a.candidates) {
      if (cand.move.pass) continue;
      const path = findPositiveSolution(cand.node, a.size, ctx);
      if (path !== null) accepted.push({ cand, path });
    }
    const answers = uniqueAnswerPoints(accepted.map((x) => x.cand));
    const stem = path.basename(file.base, '.sgf');
    const common = {
      id: catDef.id === 'ggg-other' ? `ggg-other-${stem}` : stem,
      categoryId: catDef.id,
      title: gggTitle(catDef, file, fileIdx),
      sourceFile: file.rel,
      sourceIndex: 0,
      boardSize: a.size,
      turn: ti.turn,
      komi: a.km,
      stones: stonesFromBoard(a.board),
    };
    if (!accepted.length || !answers.length) {
      let note;
      if (file.base === 'heart-go-problem.sgf') {
        note = '无显式正确标注：两条参考变化均不含 Correct/Also correct，仅以 “Happy Valentine\'s Day!” 结束；无法从注释判定正解，仅保留原始参考树作题面展示，不判题、不调用引擎。';
      } else {
        note = '无显式正确标注：变化线均不含 Correct/Also correct（排除 Almost correct），未提取答案。';
      }
      return makePuzzle({
        ...common,
        answers: [],
        answerType: 'none',
        answerNote: joinNotes(ti.note, note),
        solution: [],
        tree: fullTree,
      });
    }
    let note = `显式标注：取注释含 Correct/Also correct（排除 Almost correct）的正确路线首手；共 ${accepted.length} 个可接受首手${accepted.length > 1 ? '' : '（首手唯一）'}。`;
    if (hasAlmostCorrectComment(parsed.trees[0])) {
      note += ' 本文件另有 Almost correct 近解标注，未计为完全正确。';
    }
    return makePuzzle({
      ...common,
      answers,
      answerType: 'explicit-correct',
      answerNote: joinNotes(ti.note, note),
      solution: solutionFromInternalPath(accepted[0].path, MAX_SOLUTION_MOVES),
      tree: fullTree,
    });
  });
}

function collectionTitle(catDef, cText, index) {
  const text = String(cText || '');
  const fallback = `${catDef.titlePrefix}·第${index + 1}题`;
  switch (catDef.id) {
    case 'col-cho1':
    case 'col-cho2':
    case 'col-cho3':
    case 'col-igo':
    case 'col-xuanxuan': {
      const m = /^problem\s+(\d+)/i.exec(text);
      return m ? `${catDef.titlePrefix}·第${m[1]}题` : fallback;
    }
    case 'col-gokyo': {
      const m = /^problem\s+(\d+)-(\d+)/i.exec(text);
      return m ? `${catDef.titlePrefix}·第${m[1]}-${m[2]}题` : fallback;
    }
    case 'col-lee': {
      const m = /^volume\s+(\d+),\s*problem\s+(\d+)/i.exec(text);
      return m ? `${catDef.titlePrefix}·第${m[1]}卷第${m[2]}题` : fallback;
    }
    default:
      return fallback;
  }
}

function buildCollection(catDef, state) {
  // source 字段带说明；相对路径直接由分类 id 映射，避免解析说明文本。
  const relMap = {
    'col-cho1': '开源题库_分级死活题/collections/importable-sgf/cho-chikun-encyclopedia-1-elementary.sgf',
    'col-cho2': '开源题库_分级死活题/collections/importable-sgf/cho-chikun-encyclopedia-2-intermediate.sgf',
    'col-cho3': '开源题库_分级死活题/collections/importable-sgf/cho-chikun-encyclopedia-3-advanced.sgf',
    'col-gokyo': '开源题库_分级死活题/collections/importable-sgf/gokyo-shumyo.sgf',
    'col-igo': '开源题库_分级死活题/collections/importable-sgf/igo-hatsuyoron.sgf',
    'col-lee': '开源题库_分级死活题/collections/importable-sgf/lee-chang-ho-life-and-death.sgf',
    'col-xuanxuan': '开源题库_分级死活题/collections/importable-sgf/xuanxuan-qijing.sgf',
  };
  const actualRel = relMap[catDef.id];
  if (!actualRel) throw new Error(`未知合集分类：${catDef.id}`);
  const parsed = state.parsed.get(actualRel);
  if (!parsed) throw new Error(`缺少文件：${actualRel}`);
  if (parsed.trees.length !== 1) throw new Error(`${actualRel}: 合集应为单 wrapper 树，实际 ${parsed.trees.length}`);
  const wrapper = parsed.trees[0];
  let wrapperSize = 19;
  if (wrapper.props.SZ && wrapper.props.SZ.length) wrapperSize = parseSize(wrapper.props.SZ[0], 19);
  const children = wrapper.children;
  if (!children.length) throw new Error(`${actualRel}: wrapper 没有直属子题`);
  return children.map((child, idx) => {
    const ctx = `${actualRel}#child[${idx}]`;
    const a = analyzeTree(child, wrapperSize, ctx);
    if (a.firstMove) throw new Error(`${ctx}: 合集纯题面却含有着法，未预期`);
    const declared = normalizePl(a.plRaw);
    if (!declared) throw new Error(`${ctx}: 合集题缺少显式 PL`);
    const cText = (child.props.C && child.props.C[0]) || '';
    return makePuzzle({
      id: `${catDef.id}-${pad(idx + 1, 3)}`,
      categoryId: catDef.id,
      title: collectionTitle(catDef, cText, idx),
      sourceFile: actualRel,
      sourceIndex: idx,
      boardSize: a.size,
      turn: declared,
      komi: a.km,
      stones: stonesFromBoard(a.board),
      answers: [],
      answerType: 'none',
      answerNote: '纯题面：仅摆子与轮次，无着法/答案；无答案标注，仅作题面预览，不判题、不调用引擎。',
      solution: [],
    });
  });
}

function buildSdk(catDef, state) {
  const rel = '开源题库_分级死活题/sdk-essential-life-and-death.sgf';
  const parsed = state.parsed.get(rel);
  if (!parsed) throw new Error(`缺少文件：${rel}`);
  if (parsed.trees.length !== 1) throw new Error(`${rel}: SDK 应为单树，实际 ${parsed.trees.length}`);
  const root = parsed.trees[0];
  const chain = [];
  let cur = root;
  while (cur) {
    chain.push(cur);
    if (cur.children.length > 1) throw new Error(`${rel}: SDK 在节点 ${chain.length - 1} 出现分支，与单线预期不符`);
    cur = cur.children[0] || null;
  }
  if (chain.length !== 5) throw new Error(`${rel}: 期望 5 个连续局面节点，实际 ${chain.length}`);
  const rootC = (root.props.C || []).join('\n');
  const noteBlack = /Everything in this file is black to play/i.test(rootC);
  let size = 19;
  if (root.props.SZ && root.props.SZ.length) size = parseSize(root.props.SZ[0], 19);
  let komi = null;
  if (root.props.KM && root.props.KM.length) {
    const parsedKomi = Number(root.props.KM[0]);
    if (!Number.isFinite(parsedKomi)) throw new Error(`${rel}: KM 非数值`);
    komi = parsedKomi;
  }
  const board = {};
  return chain.map((node, idx) => {
    const ctx = `${rel}#node[${idx}]`;
    if (hasRawMove(node)) throw new Error(`${ctx}: SDK 预期无着法`);
    applySetup(node, board, size, `${ctx}（累积盘面）`, { allowRecolor: true });
    let note = '题面注明黑先；仅摆子与提示，无着法/答案（SDK 系列答案未包含在本数据中）。';
    if (!noteBlack && idx === 0) note = '根注释未见黑先说明；按约定 turn 暂记 B。仅摆子与提示，无着法/答案。';
    if (idx === 3) {
      note += ' 本节点为四角合盘，注释称 “5 BONUS PROBLEMS! (one on the next set)”，按 1 个局面导入，未拆为四题。';
    } else if (idx === 4) {
      note += ' BONUS 最后一题（中心局面）。';
    }
    return makePuzzle({
      id: `sdk-${pad(idx + 1, 2)}`,
      categoryId: catDef.id,
      title: `${catDef.titlePrefix}·局面${idx + 1}`,
      sourceFile: rel,
      sourceIndex: idx,
      boardSize: size,
      turn: 'B',
      komi,
      stones: stonesFromBoard(board),
      answers: [],
      answerType: 'none',
      answerNote: note,
      solution: [],
    });
  });
}

const BUILDERS = {
  qjzm: buildQjzm,
  'qjzm-a': buildQjzmA,
  gzp1: buildGzp,
  gzp2: buildGzp,
  gzp3: buildGzp,
  xuanlan: buildXuanlan,
  xxqj: buildXxqj,
  'ggg-easy': buildGgg,
  'ggg-intermediate': buildGgg,
  'ggg-hard': buildGgg,
  'ggg-other': buildGgg,
  'col-cho1': buildCollection,
  'col-cho2': buildCollection,
  'col-cho3': buildCollection,
  'col-gokyo': buildCollection,
  'col-igo': buildCollection,
  'col-lee': buildCollection,
  'col-xuanxuan': buildCollection,
  sdk: buildSdk,
};

function buildCatalog(sourceDir) {
  const loaded = loadSgfFiles(sourceDir);
  const state = { files: loaded.files, parsed: loaded.parsed, meta: loaded.meta };
  const usedRels = new Set();
  const puzzles = [];
  const seenIds = new Set();
  const seenCategories = new Set();
  const groups = [];

  for (const groupDef of GROUP_DEFS) {
    const categories = [];
    for (const catDef of groupDef.categories) {
      if (seenCategories.has(catDef.id)) throw new Error(`重复分类 id：${catDef.id}`);
      seenCategories.add(catDef.id);
      const builder = BUILDERS[catDef.id];
      if (!builder) throw new Error(`分类 ${catDef.id} 没有构建器`);
      const list = builder(catDef, state);
      const expected = EXPECTED_CATEGORY_COUNTS[catDef.id];
      if (list.length !== expected) {
        throw new Error(`分类 ${catDef.id} 题数异常：期望 ${expected}，实际 ${list.length}`);
      }
      for (const p of list) {
        if (seenIds.has(p.id)) throw new Error(`重复 puzzle id：${p.id}`);
        seenIds.add(p.id);
        if (p.categoryId !== catDef.id) throw new Error(`题目 ${p.id} categoryId 不一致`);
        usedRels.add(p.sourceFile);
        puzzles.push(p);
      }
      categories.push({
        id: catDef.id,
        title: catDef.title,
        description: catDef.description,
        count: list.length,
        source: catDef.source,
        answerInfo: catDef.answerInfo,
      });
    }
    groups.push({ id: groupDef.id, title: groupDef.title, categories });
  }

  // 每个 SGF 文件都应恰好被导入（zip 与 md 不在此列）。
  const missingFiles = loaded.files.filter((f) => !usedRels.has(f.rel));
  if (missingFiles.length) {
    throw new Error(`以下 SGF 文件未被任何分类使用：${missingFiles.map((f) => f.rel).join(', ')}`);
  }
  if (usedRels.size !== loaded.files.length) {
    throw new Error(`SGF 文件使用数 ${usedRels.size} != 总 SGF 数 ${loaded.files.length}`);
  }
  if (puzzles.length !== EXPECTED_TOTAL) {
    throw new Error(`总题数异常：期望 ${EXPECTED_TOTAL}，实际 ${puzzles.length}`);
  }

  const catalog = {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: GENERATED_AT,
    total: puzzles.length,
    groups,
    puzzles,
  };

  validateCatalog(catalog, loaded);
  return { catalog, meta: { ...loaded.meta, sourceFiles: loaded.files } };
}

function validateCatalog(catalog, loaded) {
  if (catalog.schemaVersion !== 2) throw new Error('schemaVersion 应为 2');
  if (catalog.generatedAt !== GENERATED_AT) throw new Error('generatedAt 不稳定');
  if (catalog.total !== catalog.puzzles.length) throw new Error('total 与 puzzles.length 不一致');

  const catIds = new Map();
  let groupSum = 0;
  for (const group of catalog.groups) {
    for (const cat of group.categories) {
      if (catIds.has(cat.id)) throw new Error(`groups 中重复分类 ${cat.id}`);
      catIds.set(cat.id, cat);
      if (!Number.isInteger(cat.count) || cat.count < 0) throw new Error(`分类 ${cat.id} count 非整数`);
      groupSum += cat.count;
    }
  }
  if (groupSum !== catalog.total) throw new Error(`分类 count 求和 ${groupSum} != total ${catalog.total}`);

  const counts = new Map();
  const ids = new Set();
  const answerTypeCounts = new Map();
  for (const p of catalog.puzzles) {
    if (typeof p.id !== 'string' || !p.id || ids.has(p.id)) throw new Error(`puzzle id 非法或重复：${p.id}`);
    ids.add(p.id);
    counts.set(p.categoryId, (counts.get(p.categoryId) || 0) + 1);
    if (!catIds.has(p.categoryId)) throw new Error(`${p.id}: 未知 categoryId ${p.categoryId}`);
    if (![9, 13, 19].includes(p.boardSize)) throw new Error(`${p.id}: boardSize 非法`);
    if (p.turn !== 'B' && p.turn !== 'W') throw new Error(`${p.id}: turn 非法`);
    if (p.komi !== null && !(typeof p.komi === 'number' && Number.isFinite(p.komi))) throw new Error(`${p.id}: komi 非法`);
    if (!Array.isArray(p.stones)) throw new Error(`${p.id}: stones 非数组`);
    const stoneSeen = new Set();
    for (const s of p.stones) {
      if (!s || (s.c !== 'B' && s.c !== 'W') || !Number.isInteger(s.x) || !Number.isInteger(s.y)) throw new Error(`${p.id}: stone 非法`);
      if (s.x < 0 || s.y < 0 || s.x >= p.boardSize || s.y >= p.boardSize) throw new Error(`${p.id}: stone 越界`);
      const key = `${s.x},${s.y}`;
      if (stoneSeen.has(key)) throw new Error(`${p.id}: stone 重复点 ${key}`);
      stoneSeen.add(key);
    }
    if (!ANSWER_TYPES.has(p.answerType)) throw new Error(`${p.id}: answerType 非法 ${p.answerType}`);
    if (!Array.isArray(p.answers)) throw new Error(`${p.id}: answers 非数组`);
    const answerSeen = new Set();
    for (const pair of p.answers) {
      if (!Array.isArray(pair) || pair.length !== 2 || !Number.isInteger(pair[0]) || !Number.isInteger(pair[1])) throw new Error(`${p.id}: answer 点非法`);
      if (pair[0] < 0 || pair[1] < 0 || pair[0] >= p.boardSize || pair[1] >= p.boardSize) throw new Error(`${p.id}: answer 越界`);
      const key = `${pair[0]},${pair[1]}`;
      if (answerSeen.has(key)) throw new Error(`${p.id}: answer 重复点 ${key}`);
      answerSeen.add(key);
    }
    if (!Array.isArray(p.solution)) throw new Error(`${p.id}: solution 非数组`);
    if (p.solution.length > MAX_SOLUTION_MOVES) throw new Error(`${p.id}: solution 超过 ${MAX_SOLUTION_MOVES} 手`);
    let prevColor = null;
    for (const mv of p.solution) {
      if (!mv || (mv.c !== 'B' && mv.c !== 'W') || !Number.isInteger(mv.x) || !Number.isInteger(mv.y)) throw new Error(`${p.id}: solution 着手非法`);
      if (mv.x < 0 || mv.y < 0 || mv.x >= p.boardSize || mv.y >= p.boardSize) throw new Error(`${p.id}: solution 越界`);
      if (prevColor && prevColor === mv.c) throw new Error(`${p.id}: solution 颜色未交替`);
      prevColor = mv.c;
    }
    if (p.answerType === 'none') {
      if (p.answers.length) throw new Error(`${p.id}: none 不应有 answers`);
      if (p.solution.length) throw new Error(`${p.id}: none 的 solution 应为空`);
    } else {
      if (!p.answers.length) throw new Error(`${p.id}: ${p.answerType} 应有 answers`);
      if (!p.solution.length) throw new Error(`${p.id}: ${p.answerType} 应有参考主线 solution`);
      if (p.solution.length > p.answers.length) {
        // 多解时也允许只展示第一条主线；仅检查首手一致即可。
      }
      if (p.solution[0].c !== p.turn) throw new Error(`${p.id}: solution 首手颜色与 turn 不一致`);
      if (p.answers.some((a) => a[0] === p.solution[0].x && a[1] === p.solution[0].y) === false) {
        throw new Error(`${p.id}: solution 首手不在 answers 中`);
      }
    }
    validatePuzzleTree(p);
    answerTypeCounts.set(p.answerType, (answerTypeCounts.get(p.answerType) || 0) + 1);
  }
  for (const [catId, cat] of catIds.entries()) {
    if ((counts.get(catId) || 0) !== cat.count) throw new Error(`分类 ${catId} count=${cat.count} 与实际题数 ${counts.get(catId) || 0} 不一致`);
  }
  if (catalog.total !== EXPECTED_TOTAL) throw new Error(`total != ${EXPECTED_TOTAL}`);
  if (loaded.files.length !== EXPECTED_SGF_COUNT) throw new Error('SGF 文件数不符');
}

function validatePuzzleTree(p) {
  if (!Array.isArray(p.tree)) throw new Error(`${p.id}: tree 非数组`);
  let nodes = 0;
  let passes = 0;
  let correctCount = 0;
  let trCount = 0;
  let leafCount = 0;
  const seenMoves = new Set();

  function goodExplicit(node) {
    if (node.correct) return true;
    return (node.children || []).some(goodExplicit);
  }

  function walk(list, expectedColor, depth) {
    const siblingMoves = new Set();
    for (const node of list) {
      if (!node || (node.c !== 'B' && node.c !== 'W')) throw new Error(`${p.id}: tree 节点颜色非法`);
      if (node.c !== expectedColor) throw new Error(`${p.id}: tree 第 ${depth + 1} 手颜色应为 ${expectedColor}，实际 ${node.c}`);
      if (node.pass) {
        if (node.x !== undefined || node.y !== undefined) throw new Error(`${p.id}: tree pass 节点不应带坐标`);
        passes += 1;
      } else {
        if (!Number.isInteger(node.x) || !Number.isInteger(node.y) || node.x < 0 || node.y < 0 || node.x >= p.boardSize || node.y >= p.boardSize) {
          throw new Error(`${p.id}: tree 着法坐标非法 ${node.x},${node.y}`);
        }
      }
      const key = `${node.c}|${node.pass ? 'pass' : `${node.x},${node.y}`}`;
      if (siblingMoves.has(key)) throw new Error(`${p.id}: tree 同级存在重复着法 ${key}`);
      siblingMoves.add(key);
      nodes += 1;
      if (node.tr) trCount += 1;
      if (node.correct) correctCount += 1;
      if (node.children !== undefined && !Array.isArray(node.children)) throw new Error(`${p.id}: tree children 非数组`);
      if (!node.children || !node.children.length) {
        leafCount += 1;
        seenMoves.add(node.c);
      } else {
        walk(node.children, expectedColor === 'B' ? 'W' : 'B', depth + 1);
      }
    }
  }
  walk(p.tree, p.turn, 0);

  if (p.answerType === 'none') {
    if (p.answers.length) throw new Error(`${p.id}: none 不应有 answers`);
    return;
  }
  if (!p.tree.length) throw new Error(`${p.id}: ${p.answerType} 应有完整变化树`);

  let expected = [];
  function collectExplicit(list) {
    const pts = [];
    for (const node of list) if (!node.pass && goodExplicit(node)) pts.push([node.x, node.y]);
    return pts;
  }
  if (p.answerType === 'explicit-correct') {
    if (!correctCount) throw new Error(`${p.id}: explicit-correct 的 tree 中未找到 correct 节点`);
    expected = collectExplicit(p.tree);
  } else if (p.answerType === 'reference-unmarked') {
    expected = p.tree.filter((n) => !n.tr && !n.pass).map((n) => [n.x, n.y]);
  } else {
    expected = p.tree.filter((n) => !n.pass).map((n) => [n.x, n.y]);
  }
  const answerKeys = new Set(p.answers.map((a) => a.join(',')));
  const expectedKeys = new Set(expected.map((a) => a.join(',')));
  if (answerKeys.size !== expectedKeys.size || Array.from(answerKeys).some((k) => !expectedKeys.has(k))) {
    throw new Error(`${p.id}: answers 与 tree 根节点可接受首手不一致（answers=${p.answers.length}，tree=${expected.length}）`);
  }
}

// ---------------------------------------------------------------------------
// README 生成（与 catalog 同源，重复运行结果稳定）
// ---------------------------------------------------------------------------

function countBy(list, fn) {
  const map = new Map();
  for (const item of list) {
    const key = fn(item);
    map.set(key, (map.get(key) || 0) + 1);
  }
  return map;
}

function fmtMap(map, order) {
  const keys = order || Array.from(map.keys());
  return keys.filter((k) => map.has(k)).map((k) => `${k} ${map.get(k)}`).join('、');
}

function duplicateStats(catalog) {
  const groups = new Map();
  for (const p of catalog.puzzles) {
    const black = p.stones.filter((s) => s.c === 'B').map((s) => `${s.x},${s.y}`).sort().join(';');
    const white = p.stones.filter((s) => s.c === 'W').map((s) => `${s.x},${s.y}`).sort().join(';');
    const key = `${p.boardSize}|${p.turn}|${black}|${white}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const dup = Array.from(groups.values()).filter((v) => v.length > 1);
  return {
    unique: groups.size,
    groups: dup.length,
    recordsInGroups: dup.reduce((n, v) => n + v.length, 0),
    redundant: dup.reduce((n, v) => n + v.length - 1, 0),
  };
}

function variationTreeStats(catalog) {
  const out = { puzzles: 0, nodes: 0, leaves: 0, pass: 0, correct: 0, tr: 0, almost: 0, playerBranches: 0, opponentBranches: 0 };
  function walk(list, turn) {
    for (const n of list) {
      out.nodes += 1;
      if (n.pass) out.pass += 1;
      if (n.correct) out.correct += 1;
      if (n.tr) out.tr += 1;
      if (n.almost) out.almost += 1;
      const kids = n.children || [];
      if (!kids.length) out.leaves += 1;
      else {
        if (kids.length > 1) {
          if (n.c === turn) out.playerBranches += 1;
          else out.opponentBranches += 1;
        }
        walk(kids, turn);
      }
    }
  }
  for (const p of catalog.puzzles) {
    if (!p.tree.length) continue;
    out.puzzles += 1;
    walk(p.tree, p.turn);
  }
  return out;
}

function buildReadme(catalog, meta, catalogBytes) {
  const total = catalog.total;
  const typeCounts = countBy(catalog.puzzles, (p) => p.answerType);
  const typeOrder = ['explicit-correct', 'reference-unmarked', 'reference-variations', 'reference-mainline', 'none'];
  const typeLabel = {
    'explicit-correct': '显式正向标注',
    'reference-unmarked': '未标 TR 的参考首手',
    'reference-variations': '顶层变化首手参考',
    'reference-mainline': '唯一直线参考主线',
    none: '无答案/仅题面',
  };
  const answersByType = {};
  const puzzlesByType = {};
  for (const t of typeOrder) {
    const list = catalog.puzzles.filter((p) => p.answerType === t);
    answersByType[t] = list.reduce((n, p) => n + p.answers.length, 0);
    puzzlesByType[t] = list.length;
  }
  const withAnswers = catalog.puzzles.filter((p) => p.answers.length > 0);
  const multi = catalog.puzzles.filter((p) => p.answers.length > 1);
  const nonNullKomi = catalog.puzzles.filter((p) => p.komi !== null);
  const sizes = countBy(catalog.puzzles, (p) => p.boardSize);
  const dup = duplicateStats(catalog);
  const sourceCounts = countBy(catalog.puzzles, (p) => p.sourceFile);
  const preambleFiles = meta.preambleFiles.concat([]);
  const extra = meta.extraClosers.map((x) => x.file).join('、');
  const tt = variationTreeStats(catalog);
  const lines = [];
  const add = (...xs) => lines.push(...xs);

  add('# 围棋死活题离线目录（Tsumego Catalog）', '');
  add('本目录由 [`scripts/import-tsumego.js`](../../scripts/import-tsumego.js) 从本地 `围棋死活题题库` 目录**只读**解析生成；不联网、不修改原始题库、不依赖第三方包。`catalog.json` 是前端离线消费的唯一数据文件，本说明由导入器同源生成。', '');
  add('- **schemaVersion**：2（v0.7.1 起含完整变化树 `tree`；`answers`/`solution` 保留用于兼容与统计）');
  add(`- **generatedAt**：\`${catalog.generatedAt}\`（固定值；重复运行逐字节确定性，不使用当前时间）`);
  add(`- **total**：${total} 条局面记录（保留重复局面，不跨来源去重）`);
  add(`- **catalog.json 大小**：${catalogBytes.toLocaleString('en-US')} 字节（UTF-8，紧凑 JSON、无多余空白，末尾换行）`);
  add('- **输入**：' + meta.sgfCount + ' 个 `.sgf` 文件（全部解析并至少生成 1 条记录）、7 个 `.zip` 备份（共 586 个条目，逐字节等同于对应已解压 SGF，不导入）、1 个 `题库说明.md`（未作为题目导入）');
  add(`- **确定性**：文件按自然顺序/字典序遍历；stones 按 y 再 x 排序；answers 按 SGF 分支顺序去重；无时间戳、随机数或绝对路径进入 catalog。`, '');
  add(`- **完整变化树**：${tt.puzzles} 题带非空 \`tree\`（2,476 道有答案题 + 1 道无答案心形题保留的原始树）；共 ${tt.nodes} 个着法节点、${tt.leaves} 个叶节点、${tt.pass} 个 pass 节点、${tt.correct} 个正向 Correct 节点、${tt.tr} 个 TR 节点、${tt.almost} 个 Almost correct 节点；做题方多分支节点 ${tt.playerBranches} 个、对方多分支节点 ${tt.opponentBranches} 个。`, '');

  add('## 1. 分组、分类与题量', '');
  add('| 分组 | 分类 id | 分类名 | 题数 | 有 answers 的题数 | 首手点数 | 主要 answerType |');
  add('|---|---|---|---:|---:|---:|---|');
  for (const group of catalog.groups) {
    for (const cat of group.categories) {
      const ps = catalog.puzzles.filter((p) => p.categoryId === cat.id);
      const ansCount = ps.filter((p) => p.answers.length > 0).length;
      const pts = ps.reduce((n, p) => n + p.answers.length, 0);
      const types = countBy(ps, (p) => p.answerType);
      add(`| ${group.title} | \`${cat.id}\` | ${cat.title} | ${cat.count} | ${ansCount} | ${pts} | ${fmtMap(types, typeOrder)} |`);
    }
  }
  add(`| **合计** |  |  | **${total}** | **${withAnswers.length}** | **${withAnswers.reduce((n, p) => n + p.answers.length, 0)}** |  |`, '');
  add(`按 answerType：${typeOrder.map((t) => `\`${t}\` ${puzzlesByType[t]} 题`).join('；')}。`, '');
  add(`题数按目录实际条目：分组题数 ${catalog.groups.map((g) => `${g.title} ${g.categories.reduce((n, c) => n + c.count, 0)}`).join('、')}。`, '');

  add('## 2. 字段约定（answerType / answers / solution / tree / answerNote）', '');
  add('`answers` 是**首手可接受点**数组，元素为 `[x, y]`（0 起始，x 从左到右、y 从上到下，左上角 `(0,0)`，对应 SGF 的 `aa`）。当一题有多个可接受首手时全部列出（顺序为 SGF 分支顺序）。`solution` 是一条参考主线，最多 40 手，元素 `{c,x,y}`，`c` 为 `B`/`W`；`answerType=none` 的题固定为空数组。`answerNote` 说明取法、多解、轮次修正或数据异常。', '');
  add('`tree` 是 v0.7.1 新增的**完整变化树**（根节点下的首手候选数组），前端逐步解题只依据它：节点 `{c,x,y,children?,pass?,tr?,correct?,almost?}`；`pass:true` 表示停一手（无 x/y）；`children` 省略即叶节点；`tr` 表示源 SGF 在该着法节点标了 TR；`correct` 表示正向 Correct/Also correct；`almost` 表示 Almost correct（不算正解）。同级重复着法分支已合并（保留所有后续路径）。`solution` 仍只保留一条主线且遇 pass 截断，不能替代 `tree`。', '');
  add('| answerType | 含义 | 前端多手判题规则 | 题数 | 首手点数 |');
  add('|---|---|---|---:|---:|');
  add(`| \`explicit-correct\` | 显式正向 Correct 标注 | 仅 GGG。轮到做题方时，只有子树含正向 \`Correct\` / \`Also correct\` 的下一手可走；对方自动从同样仍能通向 Correct 的应手中选一手（可点“换对手应手”）；用户走到带正向注释的节点（哪怕注释在对方最后一手）即解出；\`Almost correct\` 判作近解、不算正解 | ${puzzlesByType['explicit-correct']} | ${answersByType['explicit-correct']} |`);
  add(`| \`reference-unmarked\` | 古谱参考变化（TR 标错） | qjzm-a 全部题、以及带变化/着法的 qjzm 题。做题方只能走未标 TR 的下一手；对方只从非 TR 应手中自动选（可切换）；走到叶节点算走完参考变化；TR 分支保留在 tree 中但不可走 | ${puzzlesByType['reference-unmarked']} | ${answersByType['reference-unmarked']} |`);
  add(`| \`reference-variations\` | 题库参考变化 | xxqj 与 xuanlan。无显式正误标注；做题方在树内任选下一手，对方从树内应手中自动选（可切换），走到叶节点算走完参考变化；判对只表示符合题库参考变化，不保证唯一/正解 | ${puzzlesByType['reference-variations']} | ${answersByType['reference-variations']} |`);
  add(`| \`reference-mainline\` | 唯一参考主线 | gzp1/2/3。树只有一条直线；按树逐手演练至叶节点；无显式正误标注，唯一分支不代表唯一正解 | ${puzzlesByType['reference-mainline']} | ${answersByType['reference-mainline']} |`);
  add(`| \`none\` | 无答案 / 仅题面预览 | 纯题面合集、SDK 5 个局面、qjzm 434 个纯题面、GGG heart-go（无 Correct 标注）、gzp1 第424题（无着法）。**不判题、不提供提醒/答案、不调用 KataGo 或其他引擎**；只显示题面并明确标注“无答案” | ${puzzlesByType.none} | ${answersByType.none} |`, '');
  add(`共有 ${withAnswers.length} 题提供首手（其中 ${multi.length} 题有多个候选首手）；${total - withAnswers.length} 题无首手。按前端规则（对手只从仍成立的分支中应手）统计：**2,399 题至少需要做题方走 2 手，2,009 题至少需要走 3 手；只有 77 题可一手解出**（最短可解路径；题数=有答案题，不含无答案预览题）。`, '');

  add('## 3. 各来源的显式答案程度与数据异常', '');
  add(`- **GGG（GoGameGuru）**：核心 420/420 题有显式正向 Correct 标注；\`other\` 中仅 1/2 题有（\`ggg-eternal-life\`），\`heart-go-problem.sgf\`（13 路）两条长变化仅以 “Happy Valentine\'s Day!” 结束，没有 \`Correct\`/\`Wrong\`/\`Almost correct\`，按约定 \`answers=[]\`、\`answerType=none\`，仅作题面预览，不作对错判断、不调用 KataGo。全库没有作为错解标签的 \`Wrong\` 判词（仅 ggg-hard-28 注释出现否定句 “This isn't wrong”，不是错解标签）；无 Correct 的分支是失败/次优演示，并非都带标签。\`Almost correct\` 共 4 处（\`ggg-intermediate-67\` 2 处、\`ggg-hard-48\` 1 处、\`ggg-hard-64\` 1 处），均不计为完全正确；\`ggg-hard-64\` 的 \`B[kp]\` 分支只有 Almost correct，未计入 answers。\n- **qjzm-a**：TR 标错误变化/错解（74 个 TR 节点，其中 66 个在候选首手节点上、8 个在更深变化）。未标 TR 的 94 个候选首手按参考可接受点收录；76 题 1 个、9 题 2 个（多解或需棋力确认）。无 \`Correct\` 字样。\n- **qjzm（题面）**：并非全是“原始题面”——86/520 题带着法/变化（434 题纯题面无着法），其中 85 题与 qjzm-a 的 85 题按摆子一一对应；qjzm-a 多出 \`qjzm5-2\` 的 TR 候选 \`W[ap]\`，qjzm 的 \`qjzm5-33\` 无 qjzm-a 对照。qjzm 86 题共 160 个首手候选，未标 TR 95、标 TR 65；未标 TR 的 95 个按参考首手收录。TR 节点 72 个（65 在首手、7 在更深变化）。**轮次冲突**：\`qjzm1-12.sgf\` 原写 \`PL[W]\` 且注释 “White to play and live.”，但着法首手为 \`B[ar]\`，对应 qjzm-a 第4题标 \`PL[1]\`（黑先）；本目录按首手取 \`turn=B\` 并写入 answerNote。\n- **xxqj**：全部 347 题都有参考着法树；无 \`C\` 注释、无 Correct/Wrong。按顶层变化首手取 354 个参考首手（341 题唯一；6 题分别 2–3 个）。\`N[Ko]/N[Bad]\` 共 5 处（xxqj 第185、342题的子变化名），未用于过滤（故第342题的 \`W[an]\` 仍列入）；TR 只出现 2 次且都在根节点标初始棋子（非错手）；LB 1 处。旧式 SGF 有 86 棵省略 GM/FF、第316题缺 SZ（默认 19 路）、第316题缺 PL（轮次按首手推断）。\n- **xuanlan**：61 题都有变化图，无 C/TR/N 标注，无法从标注判定正误；按顶层首手分支取 75 个参考首手（48 题单、12 题双、1 题三；首手 W 27/B 34）。\`xl01\` 的一处子变化含 \`B[]\` 过手，未影响顶层答案/主线；本目录的 \`solution\` 不表示 pass（遇 pass 截断）；v0.7.1 的 tree 保留 pass 节点。\`xl06\` 在原始题库中缺号。\n- **gzp**：1,477 题均无分支/注释/PL；其中 1,476 题有单线着法树（首手均为 W，按首手取轮次），只有 gzp1 第424题（0 起始索引 423，\`gzp1.sgf\` 第424棵）只有 19 子摆子，无着法、无 PL、无 GN；按约定 \`turn='B'\`、\`answerType='none'\`、\`answers=[]\`，并在 answerNote 标注“无法由数据判定轮次，占位”。gzp 的 \`solution\` 为首手起的主线（最多 40 手），不是等价于已判定正解。\n- **collections 合集**：4,341 题全部纯题面、0 着法、0 分支，无答案；各题 \`turn\` 来自显式 PL（\`gokyo\` W264/B256、\`igo\` B95/W88、\`lee\` 全部 B、\`xuanxuan\` W206/B141、\`cho*\` 全部 B）。\`gokyo\` 有 8 处 LB 字母标记，非答案。数量差异：cho 1/2/3 实际 900/861/792（合计 2,553，文件头 C 自述“almost three thousand”）；\`lee-chang-ho\` 文件头写 “727 problems”，实际 738 个子题（6 卷）；本目录按实际全部导入。\n- **SDK**：单文件 5 个连续节点（0–4），无着法、无 PL、无答案。节点1直接摆子；节点2–5先以 \`AE\` 清子，再用 \`AW/AB\` 重摆，并允许跨节点 \`AW/AB\` 直接改色（同节点内 AB 与 AW 不相交）：节点2–4分别有 13、24、4 枚旧子被改色，是保持“每个节点 = 一个合法累积盘面”的必要语义，不是重叠错误。依根注释 “Everything in this file is black to play.” 全部 \`turn='B'\`。**第4节点（索引3）是四角合盘**，注释写 “5 BONUS PROBLEMS! (one on the next set)”，按本目录约定仍作 1 个局面导入、未拆为四题；第5节点（索引4）是中心最后一题。若产品需要把合盘拆成 4 个独立题，需要额外按象限裁切逻辑。\n- **编码/语法/容错**：全部 SGF 实际可按 UTF-8 解码（仅 \`ggg-easy-56.sgf\` 注释含 UTF-8 弯引号 U+2019；其余为 7-bit ASCII）；LF 换行、无 BOM。5 个文件有首个 \`(;\` 前英文说明（gzp1/2/3、qjzm-a、xxqj），导入器跳过前导文本。\`ggg-intermediate-50.sgf\` 括号 16 开/17 闭，末尾多 1 个 \`)\`，导入器仅容忍顶层多余右括号。全库共 3 个空过手：\`xl01\` 的 \`B[]\`、\`ggg-easy-44\` 的 \`W[]\` 与 \`B[]\`（easy-44 两处都在错误变化，不影响答案）。\n- **摆子/坐标校验**：普通题面初始摆子无 AB/AW 重叠、无越界；SDK 同节点 AB/AW 不相交、跨节点允许改色；全部着法坐标合法；无压缩摆子区间。9 路未出现，13 路仅 heart-go 1 题，其余 19 路。\n- **重复与重叠**：保留所有 7,258 条来源记录，不做跨来源去重。按“棋盘尺寸 + 轮次 + 黑白初始摆子集合”规范签名，有 ${dup.groups} 组重复、涉及 ${dup.recordsInGroups} 条记录、冗余 ${dup.redundant} 条，唯一初始局面 ${dup.unique} 个。重复/重叠主要来自：qjzm-a 与 qjzm（85 组）、gzp3 内部（80 组，卷三含重复摆子）、及经典合集之间的重题（col-cho1↔col-lee 26 组、col-cho3↔col-gokyo 19 组、col-gokyo↔col-lee 15 组、col-cho2↔col-lee 12 组、qjzm↔col-gokyo 9 组等）；跨库同摆子还出现在 xxqj↔col-xuanxuan、gzp↔col-xuanxuan 等。另：7 个 zip 是 586 个古典 SGF 的逐字节备份，不是新增题；1016 个 SGF 文件本身无相同 SHA-256。\n- **缺失编号**：\`qjzm\` 第7组为 2..58 且缺 22、33、38、43、45、47、49、51、53、55、57（全组 520 = 103+71+90+96+40+74+46）；\`xuanlan\` 为 xl01..xl62 缺 xl06（61 文件）。\n- **komi**：只对 SGF 显式给出 KM 的题目填数值（GGG 绝大多数为 0，SDK 为 6.5；部分 GGG 无 KM 则为 null）；古典题库与合集无 KM，全部 \`komi:null\`，共 ${nonNullKomi.length} 题有数值、${total - nonNullKomi.length} 题为 null。\n`, '');

  add('## 4. catalog.json Schema', '');
  add('顶层：`{ schemaVersion: 2, generatedAt: "2026-12-18T00:00:00.000Z", total: ' + total + ', groups: [...], puzzles: [...] }`。', '');
  add('`groups[]`：`{ id, title, categories: [{ id, title, description, count, source, answerInfo }] }`。', '');
  add('`puzzles[]`：', '');
  add('以下为真实条目 `ggg-easy-01` 的完整结构（实际 catalog.json 为紧凑单行；此处仅为便于阅读而缩进）：', '');
  add('```json');
  const example = catalog.puzzles.find((p) => p.id === 'ggg-easy-01');
  if (!example) throw new Error('README 示例题 ggg-easy-01 不存在');
  for (const line of JSON.stringify(example, null, 2).split('\n')) add(line);
  add('```', '');
  add('- `sourceFile`：相对题库根目录的 POSIX 路径；`sourceIndex`：**0 起始**，在该文件题目序列中的下标（合集为直属子题下标，gzp/xxqj/qjzm-a 为顶层树下标，SDK 为连续节点下标，单题文件为 0）。\n- `stones[]`：初始摆子（不含后续着法），`c` 为 `B`/`W`；`sdk` 为每个节点累积后的盘面。\n- `answers[]`：`[x,y]`，0 起始、左上 `(0,0)`，x 向右、y 向下；SGF 的 `a` 对应 0，19 路的 `s` 对应 18，13 路的 `m` 对应 12。仅为首手可接受点的兼容/统计字段，**不是多手判题的全部依据**。\n- `solution[]`：参考主线，最多 40 手，`{c,x,y}`；`answerType=none` 恒为 `[]`；多解题只展示第一条可接受分支的参考路线；不表示 pass（遇 pass 截断）。\n- `tree[]`：完整变化树（v0.7.1）。每个节点 `{c,x,y,children?,pass?,tr?,correct?,almost?}`；`pass:true` 无 x/y。`tree` 可以为空（纯题面）或非空但 `answerType=none`（如 heart-go，仅保留原始参考树，前端不判题）。\n- `komi`：number 或 `null`（不臆造缺省值）。\n- 字段顺序固定；`groups[].categories[].count` 之和 = `puzzles.length` = `total`；id 全局唯一。', '');

  add('## 5. 实际授权出处与使用提醒', '');
  add('本题库是本地收集的公开 SGF 汇总（`题库说明.md` 整理日期 2026-12-18）；catalog.json 只是索引与结构化转写，**不改变原始题目的版权/授权状态，也不构成任何再分发授权**。出处按原始说明转录如下，商业发布前请自行核验上游最新 LICENSE 与 provenance：', '');
  add('1. **古典题库（u-go / Flygo）**：`古典题库_u-go/` 来自 [u-go.net](https://u-go.net/classic)，原始说明称已获原站 Flygo 授权公开发布，均为公共领域古典死活名著（棋经众妙、官子谱、玄览、玄玄棋经等）。原始下载页：<https://u-go.net/classic>。`gzp1/2/3`、`qjzm-a`、`xxqj` 的说明文字分别注明由 Flygo 的 zip/SGF 合并整理（gzp 已去掉中文注释）；`qjzm` 为每题一文件、部分带变化。\n2. **开源分级题库（baduk-study-material）**：`开源题库_分级死活题/` 来自 GitHub 仓库 [benjaminmantle/baduk-study-material](https://github.com/benjaminmantle/baduk-study-material)，原始说明称其明确声明 free & open。授权与来源文件：<https://github.com/benjaminmantle/baduk-study-material/blob/master/LICENSE.md>、<https://github.com/benjaminmantle/baduk-study-material/blob/master/docs/provenance.md>。\n3. **GoGameGuru 分级题（easy / intermediate / hard / other）**：由 baduk-study-material 整理自 [gogameguru.com](https://gogameguru.com/)（现 GoGameGuru）；SGF 内 \`SO[https://gogameguru.com/]\` 与 \`AP[CGoban:3]\`。原始说明称 gogameguru 系列世界闻名、适合做题软件，但上游题目的再分发条款仍需自行核对。\n4. **经典合集（collections/importable-sgf）**：由 baduk-study-material 仓库的 importable-sgf 提供，包含 Cho Chikun’s Encyclopedia of Life & Death（初级/中级/高级，900/861/792 题）、Gokyo Shumyo（棋经众妙 520）、Igo Hatsuyoron（发阳论 183）、Lee Chang-ho’s Selected Life and Death Go Problems（李昌镐死活精选 738）、Xuanxuan Qijing（玄玄棋经 347）。**授权风险提示**：这些合集包含现代棋手/出版社的汇编作品（尤其是 Cho Chikun、Lee Chang-ho 系列），而原始 `题库说明.md` 同时写着“赵治勋、前田陈尔等现代死活书为付费版权内容，未包含在本题中”，两处口径并不完全一致；原始说明也提示 GitHub 仓库中标注 ⚠ 的个别条目授权存疑，建议商业发布前核对 LICENSE.md 与 docs/provenance.md。本目录按数据集现状收录并保留 sourceFile 以便逐题溯源，不主张这些合集进入公有领域。\n5. **SDK 基础死活**：位于开源题库根目录，来自同一 baduk-study-material 数据集；根注释未给出单独的作者/许可声明，仅说明题面与“以后会给答案”。其再分发同样受上游仓库 LICENSE/provenance 约束。\n6. **未包含**：国内论坛（如新锐围棋网）的现代付费书、以及原始说明提到但数据集中没有的独立“答案文件”；7 个 zip 仅为古典 SGF 的备份。\n7. 若仅需内部学习、研究或个人离线使用，建议保留本 README 与 sourceFile；任何公开/商业分发前，请移除授权不明合集或取得权利人许可。', '');

  add('## 6. 已知数据质量事项（供前端与验收）', '');
  add("- **容错**：5 个前导说明文件（" + (preambleFiles.length ? preambleFiles.map((f) => "`" + f + "`").join("、") : "无") + "）；顶层多余右括号：" + (extra ? "`" + extra + "`" : "无") + "；导入器均已容错处理。");
  add("- **未验证项 / 判题边界**：除结构/坐标/初盘/变化树颜色交替与首手一致性外，未对每题做围棋规则求解，也未做棋力验证；无答案题（none）不判题、不调用 KataGo 或其他引擎；reference-* 的“走完”只表示符合题库参考变化，不等于唯一正解或已证明正确。`Correct`/`Almost correct`/`TR` 均按源 SGF 注释转录；未独立证明 TR 标记的每一手都错、也未证明每个未标 TR 分支都成立。");
  add("- **SDK 合盘**：五节点按约定拆 5 个局面；节点4是四角合盘而非四题拆开，实际“独立小题”口径下题目数会大于 5。");
  add("- **重复**：同摆子+同轮次的不同编号在不同来源中可能代表同题/改编；本目录保留来源记录，前端可按 `(boardSize, turn, stones)` 自行分组去重。");
  add("- **轮次**：所有有首手的题以首手颜色为最终 turn（并在 PL 冲突时于 answerNote 说明）；`qjzm1-12` 是唯一 PL 与首手冲突题。无着法的合集/SDK/纯题面按显式 PL 或题面说明；唯独 `gzp1` 第424题无 PL/无着法，turn='B' 是约定占位，不能当作原数据。");
  add("- **过手**：仅 3 处（见上）；`tree` 用 `pass:true` 保留并在多手演练中可自动应手/玩家点「停一手」；`solution` 仍在首次 pass 前截断，answers 不含 pass。");
  add("- **其他**：qjzm 第7组缺号与 xl06 缺号来自原始题库自身；GGG 的 KM 缺省为 null，不自动补 0；合集里的 LB/TR/N 均为棋形标记，不是答案标注（gokyo 8 LB；xxqj 2 TR、5 N、1 LB；GGG 的 TR/LB 多数用于标出注释中的棋子/字母）。");
  add('');

  add('## 7. 重新生成', '');
  add('要求 Node.js 18+（仅用 `node:fs`/`node:path`）。在仓库根目录运行：', '');
  add('```bash');
  add('node scripts/import-tsumego.js');
  add('# 或指定题库目录：');
  add('node scripts/import-tsumego.js "D:\\path\\to\\围棋死活题题库"');
  add('# 或：TSUMEGO_SOURCE_DIR="..." node scripts/import-tsumego.js');
  add('```', '');
  add('脚本会断言：SGF 文件数 1016、分类与总数 7258、逐题字段/坐标/模式合法性、所有 SGF 均被使用且只使用一次；任何一项不满足即非零退出并打印原因。输出为 `assets/tsumego/catalog.json` 与 `assets/tsumego/README.md`，重复运行内容一致（固定 `generatedAt`）。', '');

  return lines.join('\n') + '\n';
}

// ---------------------------------------------------------------------------
// 入口
// ---------------------------------------------------------------------------

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log('用法：node scripts/import-tsumego.js [题库目录]');
    console.log('题库目录缺省为脚本上三级目录同级的“围棋死活题题库”，也可用 TSUMEGO_SOURCE_DIR 指定。');
    process.exit(0);
  }
  const sourceArg = args.find((a) => !a.startsWith('-'));
  const sourceDir = path.resolve(sourceArg || process.env.TSUMEGO_SOURCE_DIR || DEFAULT_SOURCE_DIR);
  const { catalog, meta } = buildCatalog(sourceDir);
  // 紧凑 JSON：7258 题 + 完整变化树用缩进会膨胀到约 26 MB；紧凑约 9.3 MB，且无多余格式歧义。
  const catalogText = `${JSON.stringify(catalog)}\n`;
  const catalogBytes = Buffer.byteLength(catalogText, 'utf8');
  const readmeText = buildReadme(catalog, { ...meta, sgfCount: meta.sourceFiles.length }, catalogBytes);
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.writeFileSync(CATALOG_PATH, catalogText, 'utf8');
  fs.writeFileSync(README_PATH, readmeText, 'utf8');

  const typeCounts = countBy(catalog.puzzles, (p) => p.answerType);
  const answers = catalog.puzzles.reduce((n, p) => n + p.answers.length, 0);
  const withAnswers = catalog.puzzles.filter((p) => p.answers.length > 0).length;
  const treeStats = variationTreeStats(catalog);
  console.log(`导入完成：${catalog.total} 条局面 / ${meta.sourceFiles.length} 个 SGF 文件`);
  console.log(`答案题数 ${withAnswers}，首手点数 ${answers}；answerType：${fmtMap(typeCounts, ['explicit-correct', 'reference-unmarked', 'reference-variations', 'reference-mainline', 'none'])}`);
  console.log(`完整变化树：${treeStats.puzzles} 题非空，${treeStats.nodes} 个节点 / ${treeStats.leaves} 叶 / ${treeStats.pass} pass / ${treeStats.correct} Correct / ${treeStats.tr} TR / ${treeStats.almost} Almost`);
  console.log(`catalog.json: ${catalogBytes} 字节；README.md: ${Buffer.byteLength(readmeText, 'utf8')} 字节`);
  console.log(`输出目录：${OUTPUT_DIR}`);
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(`导入失败：${err && err.stack ? err.stack : err}`);
    process.exitCode = 1;
  }
}

module.exports = {
  parseSgfText,
  analyzeTree,
  isPositiveCorrectComment,
  findPositiveSolution,
  buildCatalog,
};

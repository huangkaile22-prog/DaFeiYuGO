/*!
 * 大肥鱼GO v0.7 · 死活题（本地题库）
 * 数据：assets/tsumego/catalog.json（由 scripts/import-tsumego.js 生成，主进程通过 IPC 读取）
 * 对外：window.DafeiyuPuzzles.open({ onExit }) / close()
 */
(function () {
  'use strict';

  var LETTERS = 'ABCDEFGHJKLMNOPQRST';
  var HANZI = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九'];
  var ART = '../../assets/art/';
  var FORM_DIR = { q: '02_Q版', mature: '03_成熟版' };
  var EMOTION_FILES = {
    welcome: '01_迎接.png', happy: '02_高兴.png', smirk: '03_偷笑.png', coquettish: '04_撒娇.png',
    thinking: '05_思考.png', surprised: '06_惊讶.png', pout: '07_鼓脸.png', holding: '08_执子.png'
  };
  var SOLVED_KEY = 'dafeiyu.tsumego.solved.v1';
  var PAGE_SIZE = 36;
  var BACK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H6M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ANSWER_TYPE_LABELS = {
    'explicit-correct': '公开题库标注正解',
    'reference-unmarked': '古谱参考变化',
    'reference-variations': '题库参考变化',
    'reference-mainline': '题库参考主线',
    'none': '题面无公开答案 · 本地 KataGo 计算'
  };

  var root = null;
  var boardEl = null;
  var state = {
    active: false, session: 0, onExit: null,
    catalog: null, loading: true, error: '',
    groups: [], categoriesById: {}, puzzlesByCategory: {}, categoryId: '', currentId: '',
    query: '', page: 0,
    current: null,
    themes: [], manifestBackgrounds: [], themeId: 'classic', backgroundId: 'golden-bay', form: 'q', coordinateStyle: 'letter',
    solved: new Set(), roundSolved: false, reveal: false, hintStage: 0, wrong: null,
    engineAnswers: {}, thinking: false, thinkingId: '', answerSeq: 0,
    speech: '这题交给我吧。我先在旁边看着，你慢慢想。', emotion: 'welcome', message: '', messageTone: '',
    game: null, toastTimer: null
  };

  function byId(id) { return root ? root.querySelector('#' + id) : null; }
  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function hanzi(n) { return HANZI[n] || String(n); }
  function pointLabel(x, y, size) {
    if (state.coordinateStyle === 'numeric') return (x + 1) + '-' + (y + 1);
    if (state.coordinateStyle === 'hanzi') return hanzi(x + 1) + '-' + hanzi(y + 1);
    return LETTERS.charAt(x) + String(y + 1);
  }
  function coordToGtp(x, y, size) { return LETTERS.charAt(x) + String(size - y); }
  function gtpToCoord(move, size) {
    var m = /^([A-Za-z])(\d{1,2})$/.exec(String(move || '').trim());
    if (!m) return null;
    var x = LETTERS.indexOf(m[1].toUpperCase());
    var row = Number(m[2]);
    if (x < 0 || x >= size || row < 1 || row > size) return null;
    return { x: x, y: size - row };
  }
  function boardLabelStyle() { return state.coordinateStyle || 'letter'; }

  function notify(text) {
    var el = byId('puzzle-toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('is-visible');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      state.toastTimer = null;
      var again = byId('puzzle-toast');
      if (again) again.classList.remove('is-visible');
    }, 2800);
  }
  function logEvent(event, data) {
    try { if (window.dafeiyu && window.dafeiyu.logEvent) window.dafeiyu.logEvent({ level: 'info', scope: 'tsumego', event: event, data: data || {} }); } catch (e) { /* ignore */ }
  }

  // ------------------------------------------------------------------ 数据与偏好
  function loadSolved() {
    state.solved = new Set();
    try {
      var arr = JSON.parse(localStorage.getItem(SOLVED_KEY) || '[]');
      if (Array.isArray(arr)) arr.forEach(function (id) { if (typeof id === 'string' && id) state.solved.add(id); });
    } catch (e) { state.solved = new Set(); }
  }
  function saveSolved() {
    try { localStorage.setItem(SOLVED_KEY, JSON.stringify(Array.from(state.solved))); } catch (e) { /* ignore */ }
  }

  function prepareCatalog(cat) {
    state.groups = Array.isArray(cat.groups) ? cat.groups : [];
    state.categoriesById = {};
    state.puzzlesByCategory = {};
    state.groups.forEach(function (group) {
      (group.categories || []).forEach(function (c) {
        state.categoriesById[c.id] = c;
        state.puzzlesByCategory[c.id] = [];
      });
    });
    (cat.puzzles || []).forEach(function (p) {
      if (!p || !p.id) return;
      if (!state.puzzlesByCategory[p.categoryId]) state.puzzlesByCategory[p.categoryId] = [];
      state.puzzlesByCategory[p.categoryId].push(p);
    });
  }

  async function loadPreference() {
    try {
      var api = window.dafeiyu;
      if (!api) return;
      var results = await Promise.all([
        api.getSettings ? api.getSettings().catch(function () { return null; }) : Promise.resolve(null),
        api.getManifests ? api.getManifests().catch(function () { return null; }) : Promise.resolve(null)
      ]);
      var settings = results[0] || {};
      var manifests = results[1] || {};
      if (!state.active) return;
      state.themeId = typeof settings.theme === 'string' && settings.theme ? settings.theme : 'classic';
      state.backgroundId = typeof settings.background === 'string' && settings.background ? settings.background : 'golden-bay';
      state.form = settings.form === 'mature' ? 'mature' : 'q';
      state.coordinateStyle = ['numeric', 'letter', 'hanzi'].indexOf(settings.coordinateStyle) >= 0 ? settings.coordinateStyle : 'letter';
      state.themes = manifests.themes && Array.isArray(manifests.themes.themes) ? manifests.themes.themes : [];
      state.manifestBackgrounds = manifests.backgrounds && Array.isArray(manifests.backgrounds.backgrounds) ? manifests.backgrounds.backgrounds : [];
      applyBackground();
      renderStage();
      logEvent('open', { theme: state.themeId, coordinateStyle: state.coordinateStyle });
    } catch (e) { /* 使用默认外观 */ }
  }

  function themeById(id) {
    for (var i = 0; i < state.themes.length; i++) if (state.themes[i].id === id) return state.themes[i];
    return state.themes[0] || {
      id: 'classic', kind: 'svg',
      boards: { 9: '../../assets/art/08_棋具/05_9路棋盘.svg', 13: '../../assets/art/08_棋具/06_13路棋盘.svg', 19: '../../assets/art/08_棋具/07_19路棋盘.svg' },
      blackStone: '../../assets/art/08_棋具/01_黑子.png', whiteStone: '../../assets/art/08_棋具/02_白子.png',
      lineColor: '#3a2a1a', backgroundColor: '#e6b877'
    };
  }
  function applyBackground() {
    var img = byId('puzzle-bg');
    if (!img) return;
    var found = null;
    for (var i = 0; i < state.manifestBackgrounds.length; i++) if (state.manifestBackgrounds[i].id === state.backgroundId) found = state.manifestBackgrounds[i];
    img.src = found && found.file ? found.file : '../../assets/backgrounds/golden-bay.png';
  }
  function characterSrc(emotion) {
    return ART + FORM_DIR[state.form] + '/' + (EMOTION_FILES[emotion] || EMOTION_FILES.welcome);
  }

  // ------------------------------------------------------------------ 页面骨架
  function shellHtml() {
    return (
      '<div class="puzzle-view" data-view="puzzles">' +
      '<img id="puzzle-bg" class="puzzle-bg" alt="" aria-hidden="true">' +
      '<div class="puzzle-veil" aria-hidden="true"></div>' +
      '<header class="puzzle-topbar">' +
      '<button id="btn-puzzles-back" class="study-back-btn" type="button" title="返回与大肥鱼学棋">' + BACK_ICON + '<span>返回</span></button>' +
      '<h1 class="puzzle-hero">死活题</h1>' +
      '<div class="puzzle-top-stats"><span>已解</span><strong id="puzzle-solved-total">0</strong><span>/</span><span id="puzzle-total-total">—</span></div>' +
      '</header>' +
      '<main class="puzzle-main">' +
      '<aside class="puzzle-cats" aria-label="题库分类">' +
      '<div class="puzzle-cats-head">题库分类</div>' +
      '<div id="puzzle-category-list" class="puzzle-category-list"></div>' +
      '</aside>' +
      '<section class="puzzle-browser" aria-label="题目列表">' +
      '<div class="puzzle-browser-head"><h2 id="puzzle-category-title">题目</h2><p id="puzzle-category-desc"></p></div>' +
      '<label class="puzzle-search" for="puzzle-search"><span aria-hidden="true">⌕</span><input id="puzzle-search" type="search" maxlength="50" autocomplete="off" spellcheck="false" placeholder="在当前分类搜索编号 / 标题"></label>' +
      '<div id="puzzle-list" class="puzzle-list"></div>' +
      '<div class="puzzle-pager"><button id="btn-puzzle-page-prev" type="button">‹ 上一页</button><span id="puzzle-page-info">1 / 1</span><button id="btn-puzzle-page-next" type="button">下一页 ›</button></div>' +
      '</section>' +
      '<section class="puzzle-stage" aria-label="答题区">' +
      '<div class="puzzle-stage-head"><div><p id="puzzle-cat-path" class="puzzle-cat-path"></p><h2 id="puzzle-title">选择一道题开始</h2></div><span id="puzzle-answer-badge" class="puzzle-answer-badge"></span></div>' +
      '<div class="puzzle-board-row">' +
      '<div class="puzzle-board-area"><div class="review-board-frame puzzle-board-frame"><div id="puzzle-board" class="review-board puzzle-board" data-size="19" role="grid" aria-label="死活题棋盘"></div></div></div>' +
      '<aside class="puzzle-companion" aria-label="大肥鱼">' +
      '<div class="puzzle-char-stage"><img id="puzzle-character-img" class="puzzle-character-img" alt="大肥鱼" draggable="false"><span class="puzzle-char-name">大肥鱼</span></div>' +
      '<div id="puzzle-speech" class="puzzle-speech" role="status" aria-live="polite"><p id="puzzle-speech-text"></p></div>' +
      '<div class="puzzle-turn-card"><small>本轮</small><strong id="puzzle-turn-label">—</strong><span id="puzzle-progress-badge"></span></div>' +
      '</aside>' +
      '</div>' +
      '<div id="puzzle-feedback" class="puzzle-feedback" role="status" aria-live="polite"></div>' +
      '<div class="puzzle-actions">' +
      '<button id="btn-puzzle-hint" class="puzzle-btn puzzle-btn--hint" type="button">大肥鱼提醒</button>' +
      '<button id="btn-puzzle-reveal" class="puzzle-btn puzzle-btn--reveal" type="button">看答案</button>' +
      '<button id="btn-puzzle-retry" class="puzzle-btn puzzle-btn--ghost" type="button">重做</button>' +
      '<span class="puzzle-actions-spacer"></span>' +
      '<button id="btn-puzzle-prev" class="puzzle-btn puzzle-btn--ghost" type="button">‹ 上一题</button>' +
      '<button id="btn-puzzle-next" class="puzzle-btn puzzle-btn--ghost" type="button">下一题 ›</button>' +
      '</div>' +
      '<p id="puzzle-source" class="puzzle-source"></p>' +
      '</section>' +
      '</main>' +
      '<div id="puzzle-toast" class="study-toast" role="status" aria-live="polite"></div>' +
      '</div>'
    );
  }

  function renderSidebar() {
    var host = byId('puzzle-category-list');
    if (!host) return;
    var solvedTotal = 0;
    var html = '';
    state.groups.forEach(function (group) {
      html += '<div class="puzzle-group"><div class="puzzle-group-title">' + esc(group.title || group.id) + '</div>';
      (group.categories || []).forEach(function (c) {
        var arr = state.puzzlesByCategory[c.id] || [];
        var solved = 0;
        for (var i = 0; i < arr.length; i++) if (state.solved.has(arr[i].id)) solved++;
        solvedTotal += solved;
        html += '<button type="button" class="puzzle-cat-btn' + (c.id === state.categoryId ? ' is-active' : '') + '" data-category-id="' + esc(c.id) + '" title="' + esc(c.description || c.title) + '">' +
          '<span class="puzzle-cat-name">' + esc(c.title || c.id) + '</span>' +
          '<small><span>' + arr.length + ' 题</span>' + (solved ? '<em>✓ ' + solved + '</em>' : '') + '</small></button>';
      });
      html += '</div>';
    });
    host.innerHTML = html;
    var solvedEl = byId('puzzle-solved-total');
    var totalEl = byId('puzzle-total-total');
    if (solvedEl) solvedEl.textContent = String(solvedTotal);
    if (totalEl && state.catalog) totalEl.textContent = String(state.catalog.total || (state.catalog.puzzles || []).length);
  }

  function categoryPuzzles(categoryId) {
    return (state.puzzlesByCategory[categoryId] || []).filter(function (p) {
      var q = String(state.query || '').trim().toLowerCase();
      if (!q) return true;
      return (String(p.title || '') + ' ' + String(p.id || '') + ' ' + String(p.answerType || '')).toLowerCase().indexOf(q) >= 0;
    });
  }

  function renderList() {
    var list = byId('puzzle-list');
    if (!list) return;
    var cat = state.categoriesById[state.categoryId];
    if (!cat) { list.innerHTML = '<div class="puzzle-empty">请选择一个分类。</div>'; return; }
    var arr = categoryPuzzles(state.categoryId);
    var pages = Math.max(1, Math.ceil(arr.length / PAGE_SIZE));
    if (state.page >= pages) state.page = pages - 1;
    if (state.page < 0) state.page = 0;
    var start = state.page * PAGE_SIZE;
    var slice = arr.slice(start, start + PAGE_SIZE);
    var title = byId('puzzle-category-title');
    var desc = byId('puzzle-category-desc');
    if (title) title.textContent = cat.title || '题目';
    if (desc) desc.textContent = (cat.description || '') + (arr.length ? ' · ' + arr.length + ' 题' : '');
    if (!slice.length) {
      list.innerHTML = '<div class="puzzle-empty">没有匹配的题目。<span>换个搜索词，或在左侧换一个分类。</span></div>';
    } else {
      list.innerHTML = slice.map(function (p, index) {
        var done = state.solved.has(p.id);
        return '<button type="button" class="puzzle-item' + (p.id === state.currentId ? ' is-active' : '') + (done ? ' is-solved' : '') + '" data-puzzle-id="' + esc(p.id) + '">' +
          '<span class="puzzle-item-no">' + String(start + index + 1).padStart(3, '0') + '</span>' +
          '<span class="puzzle-item-name">' + esc(p.title || '未命名死活题') + '</span>' +
          '<span class="puzzle-item-state" aria-label="' + (done ? '已解' : '未解') + '">' + (done ? '✓' : '·') + '</span></button>';
      }).join('');
    }
    var info = byId('puzzle-page-info');
    if (info) info.textContent = (state.page + 1) + ' / ' + pages;
    var prev = byId('btn-puzzle-page-prev'); if (prev) prev.disabled = state.page <= 0;
    var next = byId('btn-puzzle-page-next'); if (next) next.disabled = state.page >= pages - 1;
    var search = byId('puzzle-search');
    if (search && search.value !== state.query) search.value = state.query;
  }

  function getAnswers(p) {
    if (!p) return [];
    if (Array.isArray(p.answers) && p.answers.length) return p.answers;
    var dyn = state.engineAnswers[p.id];
    return dyn && Array.isArray(dyn.answers) ? dyn.answers : [];
  }
  function isSolvedRound() { return !!state.roundSolved; }
  function setSpeech(text, emotion) {
    if (typeof text === 'string') state.speech = text;
    if (emotion && EMOTION_FILES[emotion]) state.emotion = emotion;
  }
  function answerTypeLabel(p) {
    if (p.answerType === 'none' && getAnswers(p).length) return '本地 KataGo 计算答案';
    return ANSWER_TYPE_LABELS[p.answerType] || '参考题面';
  }

  function renderStage() {
    var p = state.current;
    var board = byId('puzzle-board');
    var title = byId('puzzle-title');
    var catPath = byId('puzzle-cat-path');
    var badge = byId('puzzle-answer-badge');
    var turnEl = byId('puzzle-turn-label');
    var feedback = byId('puzzle-feedback');
    var source = byId('puzzle-source');
    var speech = byId('puzzle-speech-text');
    var charImg = byId('puzzle-character-img');
    var hintBtn = byId('btn-puzzle-hint');
    var revealBtn = byId('btn-puzzle-reveal');
    var retryBtn = byId('btn-puzzle-retry');
    var prevBtn = byId('btn-puzzle-prev');
    var nextBtn = byId('btn-puzzle-next');
    if (!p) {
      if (title) title.textContent = state.loading ? '正在打开题库…' : (state.error ? '题库读取失败' : '选择一道题开始');
      if (catPath) catPath.textContent = '';
      if (badge) badge.textContent = '';
      if (board) board.innerHTML = '';
      if (feedback) feedback.textContent = state.error || '';
      if (hintBtn) hintBtn.disabled = true;
      if (revealBtn) revealBtn.disabled = true;
      if (retryBtn) retryBtn.disabled = true;
      if (prevBtn) prevBtn.disabled = true;
      if (nextBtn) nextBtn.disabled = true;
      if (charImg) charImg.src = characterSrc(state.emotion);
      if (speech) speech.textContent = state.error ? '题库没读出来……请检查安装文件是否完整。' : state.speech;
      if (source) source.textContent = '';
      return;
    }
    var cat = state.categoriesById[p.categoryId];
    if (title) title.textContent = p.title || '未命名死活题';
    if (catPath) catPath.textContent = cat ? (cat.title + (p.sourceIndex !== undefined ? ' · 第 ' + (p.sourceIndex + 1) + ' 题' : '')) : '';
    if (badge) { badge.textContent = answerTypeLabel(p); badge.dataset.type = getAnswers(p).length ? (p.answerType === 'none' ? 'engine' : p.answerType) : 'none'; }
    if (turnEl) turnEl.textContent = (p.turn === 'W' ? '白先' : '黑先') + ' · ' + p.boardSize + ' 路';
    if (feedback) {
      feedback.textContent = state.message || (state.roundSolved ? '这题你之前已经解过，点「重做」可以再练一次。' : '看看棋盘，找出最关键的第一手。点击空点作答。');
      feedback.className = 'puzzle-feedback' + (state.messageTone ? ' is-' + state.messageTone : '');
    }
    if (speech) speech.textContent = state.speech;
    if (charImg) charImg.src = characterSrc(state.emotion);
    if (hintBtn) { hintBtn.disabled = state.thinking || state.roundSolved; hintBtn.textContent = state.thinking ? '大肥鱼正在思考…' : (state.hintStage >= 1 ? '再提醒一点' : '大肥鱼提醒'); }
    if (revealBtn) revealBtn.disabled = state.thinking; revealBtn.textContent = state.reveal ? '答案已显示' : '看答案';
    if (retryBtn) retryBtn.disabled = state.thinking || (!state.reveal && !state.wrong && !state.roundSolved && state.hintStage === 0);
    var arr = state.puzzlesByCategory[state.categoryId] || [];
    var idx = -1;
    for (var i = 0; i < arr.length; i++) if (arr[i].id === p.id) { idx = i; break; }
    if (prevBtn) prevBtn.disabled = state.thinking || idx <= 0;
    if (nextBtn) nextBtn.disabled = state.thinking || idx < 0 || idx >= arr.length - 1;
    if (source) {
      source.textContent = '来源：' + (p.sourceFile || '本地题库') + ' · ' + (p.note || p.answerNote || '') +
        (getAnswers(p).length ? '' : ' · 首次提醒或作答时由本地 KataGo 现算参考首手，离线可用。');
    }
    renderBoard();
  }

  function buildGridSvg(theme, size) {
    var unit = 1000 / (size + 1);
    var start = unit, end = 1000 - unit;
    var color = theme.lineColor || '#3a2a1a';
    var width = size >= 19 ? 1.7 : size >= 13 ? 2 : 2.4;
    var out = '';
    for (var i = 0; i < size; i++) {
      var p = unit * (i + 1);
      out += '<line x1="' + start + '" y1="' + p + '" x2="' + end + '" y2="' + p + '"/>';
      out += '<line x1="' + p + '" y1="' + start + '" x2="' + p + '" y2="' + end + '"/>';
    }
    var low = size === 9 ? 2 : 3, high = size - 1 - low, mid = Math.floor(size / 2);
    var stars = [[low, low], [high, low], [low, high], [high, high]];
    if (size === 9) stars.push([mid, mid]);
    else stars.push([mid, low], [mid, high], [low, mid], [high, mid], [mid, mid]);
    for (var s = 0; s < stars.length; s++) {
      if (stars[s][0] >= 0 && stars[s][0] < size && stars[s][1] >= 0 && stars[s][1] < size) {
        out += '<circle cx="' + (unit * (stars[s][0] + 1)) + '" cy="' + (unit * (stars[s][1] + 1)) + '" r="' + (size >= 19 ? 6.5 : 7.5) + '"/>';
      }
    }
    return '<svg class="study-brd-grid" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true" style="color:' + esc(color) + ';--grid-w:' + width + '">' + out + '</svg>';
  }

  function inAnswers(x, y, answers) {
    for (var i = 0; i < answers.length; i++) {
      var a = answers[i];
      if (Array.isArray(a) && a[0] === x && a[1] === y) return true;
    }
    return false;
  }

  function renderBoard() {
    boardEl = byId('puzzle-board');
    var p = state.current;
    if (!boardEl) return;
    if (!p) { boardEl.innerHTML = ''; return; }
    var size = p.boardSize === 9 || p.boardSize === 13 ? p.boardSize : 19;
    var m = 1 / (size + 1);
    var theme = themeById(state.themeId);
    boardEl.dataset.size = String(size);
    boardEl.dataset.theme = theme.id || 'classic';
    boardEl.setAttribute('aria-label', size + ' 路死活题棋盘');
    boardEl.style.setProperty('--review-cell', (m * 100) + '%');
    boardEl.style.setProperty('--review-stone-b', 'url("' + (theme.blackStone || '../../assets/art/08_棋具/01_黑子.png') + '")');
    boardEl.style.setProperty('--review-stone-w', 'url("' + (theme.whiteStone || '../../assets/art/08_棋具/02_白子.png') + '")');
    boardEl.style.setProperty('--puzzle-line-color', theme.lineColor || '#3a2a1a');
    boardEl.style.backgroundColor = theme.backgroundColor || '#e6b877';
    var gridSvg = '';
    if (theme.kind === 'svg') {
      var svg = (theme.boards && (theme.boards[String(size)] || theme.boards[size])) || '../../assets/art/08_棋具/07_19路棋盘.svg';
      boardEl.style.backgroundImage = 'url("' + svg + '"), linear-gradient(135deg, #d9a45f 0%, #f3cc86 48%, #dba660 100%)';
    } else {
      boardEl.style.backgroundImage = 'url("' + (theme.board || '') + '"), linear-gradient(135deg, #d9a45f 0%, #f3cc86 48%, #dba660 100%)';
      gridSvg = buildGridSvg(theme, size);
    }
    var labels = '';
    for (var i = 0; i < size; i++) {
      var pos = ((i + 1) * m * 100).toFixed(4);
      var mid = (m * 50).toFixed(4);
      var colLabel = boardLabelStyle() === 'numeric' ? String(i + 1) : boardLabelStyle() === 'hanzi' ? hanzi(i + 1) : LETTERS.charAt(i);
      var rowLabel = boardLabelStyle() === 'hanzi' ? hanzi(i + 1) : String(i + 1);
      labels += '<span class="study-coord" style="left:' + pos + '%;top:' + mid + '%">' + esc(colLabel) + '</span>';
      labels += '<span class="study-coord" style="left:' + mid + '%;top:' + pos + '%">' + esc(rowLabel) + '</span>';
    }
    var stoneMap = {};
    (p.stones || []).forEach(function (s) {
      if (s && (s.c === 'B' || s.c === 'W') && Number.isInteger(s.x) && Number.isInteger(s.y)) stoneMap[s.x + ',' + s.y] = s.c;
    });
    var answers = getAnswers(p);
    var showAnswers = !!state.reveal || state.roundSolved;
    var html = gridSvg + '<div class="study-brd-labels" aria-hidden="true">' + labels + '</div><div class="study-brd-points">';
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var key = x + ',' + y;
        var color = stoneMap[key] || '';
        var isAns = inAnswers(x, y, answers);
        var isWrong = !!state.wrong && state.wrong.x === x && state.wrong.y === y;
        var left = ((x + 1) * m * 100).toFixed(4);
        var top = ((y + 1) * m * 100).toFixed(4);
        var classes = 'review-point' + (color ? ' has-stone' : '') + (showAnswers && isAns ? ' puzzle-answer-point' : '') + (isWrong ? ' puzzle-wrong-point' : '') + (state.roundSolved && isAns ? ' puzzle-correct-point' : '');
        var aria = pointLabel(x, y, size) + '，' + (color === 'B' ? '黑子' : color === 'W' ? '白子' : '空位') + (state.reveal && isAns ? '，大肥鱼提示的答案' : '');
        html += '<button type="button" class="' + classes + '" data-x="' + x + '" data-y="' + y + '" role="gridcell" style="left:' + left + '%;top:' + top + '%" aria-label="' + esc(aria) + '">';
        if (color) html += '<span class="review-stone review-stone--' + (color === 'B' ? 'b' : 'w') + '" aria-hidden="true"></span>';
        if (isWrong) html += '<span class="puzzle-mark puzzle-mark--wrong" aria-hidden="true">×</span>';
        if (showAnswers && isAns) html += '<span class="puzzle-mark puzzle-mark--answer" aria-hidden="true">' + (state.roundSolved ? '✓' : '答') + '</span>';
        html += '</button>';
      }
    }
    html += '</div>';
    boardEl.innerHTML = html;
  }

  function renderAll() {
    renderSidebar();
    renderList();
    renderStage();
  }

  // ------------------------------------------------------------------ 选题目 / 判题
  function categoryPuzzleIndex(p) {
    var arr = state.puzzlesByCategory[state.categoryId] || [];
    for (var i = 0; i < arr.length; i++) if (arr[i].id === p.id) return i;
    return -1;
  }

  function selectPuzzle(id, keepPage) {
    var arr = state.puzzlesByCategory[state.categoryId] || [];
    var p = null;
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) { p = arr[i]; break; }
    if (!p) return;
    state.answerSeq++;
    state.currentId = id;
    state.current = p;
    state.thinking = false;
    state.thinkingId = '';
    state.hintStage = 0;
    state.wrong = null;
    state.roundSolved = state.solved.has(p.id);
    state.reveal = state.roundSolved;
    state.message = '';
    state.messageTone = '';
    state.game = null;
    try {
      var Go = window.DafeiyuGoRules && window.DafeiyuGoRules.GoGame;
      if (Go) {
        var g = new Go({ size: p.boardSize, komi: p.komi == null ? 7.5 : p.komi, rules: 'chinese', initialStones: (p.stones || []).map(function (s) { return { color: s.c, x: s.x, y: s.y }; }) });
        g.turn = p.turn === 'W' ? 'W' : 'B';
        g.passes = 0;
        g.result = null;
        g._positions.add(g._positionKey());
        state.game = g;
      }
    } catch (e) { state.game = null; }
    if (state.roundSolved) {
      setSpeech('这题我们之前已经解过啦。想再练一次就点「重做」。', 'happy');
      state.message = '已解过 · 可点「重做」再练一次。';
      state.messageTone = 'ok';
    } else {
      setSpeech('轮到' + (p.turn === 'W' ? '白棋' : '黑棋') + '先走。仔细看棋形，想好再点棋盘。', 'welcome');
    }
    if (!keepPage && !state.thinking) {
      var idx = categoryPuzzleIndex(p);
      if (idx >= 0) state.page = Math.floor(idx / PAGE_SIZE);
    }
    logEvent('select', { id: p.id, categoryId: p.categoryId, boardSize: p.boardSize, answerType: p.answerType });
    renderAll();
  }

  function selectCategory(id) {
    if (!state.categoriesById[id]) return;
    state.categoryId = id;
    state.query = '';
    state.page = 0;
    var arr = categoryPuzzles(id);
    if (arr.length) selectPuzzle(arr[0].id);
    else { state.currentId = ''; state.current = null; renderAll(); }
  }

  function setThinking(on, message) {
    state.thinking = !!on;
    if (message) state.message = message;
    renderStage();
  }

  function engineErrorText(err) {
    var raw = String((err && err.message) || err || '未知错误');
    if (err && err.ok === false && err.error) raw = String(err.error);
    return raw.length > 120 ? raw.slice(0, 120) + '…' : raw;
  }

  function ensureEngineAnswer(p, sessionAtStart) {
    var answers = getAnswers(p);
    if (answers.length) return Promise.resolve(answers);
    if (state.thinking && state.thinkingId === p.id) return state.pendingEnginePromise || Promise.resolve(null);
    var api = window.dafeiyu;
    if (!api || typeof api.analyze !== 'function') {
      state.message = '本地引擎接口还没有准备好。'; state.messageTone = 'error';
      setSpeech('我现在还没连上引擎，稍后再问我吧。', 'thinking');
      renderStage();
      return Promise.resolve(null);
    }
    var seq = ++state.answerSeq;
    state.thinking = true;
    state.thinkingId = p.id;
    state.message = '题面没有公开答案，大肥鱼正在用本地 KataGo 计算参考首手……';
    state.messageTone = '';
    setSpeech('让我仔细看看这盘棋……等我一小会儿。', 'thinking');
    renderStage();
    var init = (p.stones || []).map(function (s) { return [s.c, coordToGtp(s.x, s.y, p.boardSize)]; });
    var req = { boardSize: p.boardSize, moves: [], initialStones: init, komi: p.komi == null ? 7.5 : p.komi, maxVisits: 180, initialPlayer: p.turn === 'W' ? 'W' : 'B' };
    logEvent('engine.request', { id: p.id, boardSize: p.boardSize, stones: init.length, initialPlayer: req.initialPlayer });
    state.pendingEnginePromise = Promise.resolve().then(function () { return api.analyze(req); }).then(function (res) {
      if (!state.active || state.session !== sessionAtStart) return null;
      if (!res || res.ok !== true || !res.root) throw new Error((res && res.error) || '引擎没有返回分析结果');
      var list = (Array.isArray(res.moves) ? res.moves : []).filter(function (m) {
        return m && m.move && String(m.move).toLowerCase() !== 'pass' && (Number(m.visits) > 0 || Number(m.winrate) > 0);
      });
      list.sort(function (a, b) {
        return (Number(b.visits) || 0) - (Number(a.visits) || 0) || (Number(b.winrate) || 0) - (Number(a.winrate) || 0) || (Number(b.scoreLead) || 0) - (Number(a.scoreLead) || 0);
      });
      if (!list.length) throw new Error('KataGo 没有给出可用着法');
      var xy = gtpToCoord(list[0].move, p.boardSize);
      if (!xy) throw new Error('KataGo 返回了无法识别的着法');
      var pv = Array.isArray(list[0].pv) ? list[0].pv.slice(0, 12) : [];
      state.engineAnswers[p.id] = { answers: [[xy.x, xy.y]], visits: Number(list[0].visits) || 0, winrate: Number(list[0].winrate) || 0, pv: pv, note: 'KataGo 本地分析（' + (Number(list[0].visits) || 0) + ' visits）' };
      logEvent('engine.answer', { id: p.id, visits: Number(list[0].visits) || 0, move: list[0].move });
      if (state.thinkingId === p.id) state.thinking = false;
      return state.engineAnswers[p.id].answers;
    }).catch(function (err) {
      if (state.session !== sessionAtStart || !state.active) return null;
      if (state.thinkingId === p.id) {
        state.thinking = false;
        state.message = '大肥鱼暂时没算出来：' + engineErrorText(err) + '。请确认引擎已就绪后再点提醒。';
        state.messageTone = 'error';
        setSpeech('唔……我这会儿没算清楚。等一下再问我好吗？', 'pout');
        logEvent('engine.error', { id: p.id, detail: engineErrorText(err) });
        renderStage();
      }
      return null;
    });
    return state.pendingEnginePromise;
  }

  function markWrong(x, y, p) {
    state.wrong = { x: x, y: y };
    state.message = '不是这里。再想想气、断点和眼位，或者让大肥鱼提醒你。';
    state.messageTone = 'error';
    setSpeech('哎呀，这手不对哦。再仔细看看，我还在旁边陪着你。', 'pout');
    renderStage();
  }
  function markSolved(p) {
    state.roundSolved = true;
    state.wrong = null;
    state.reveal = true;
    state.hintStage = 2;
    state.solved.add(p.id);
    saveSolved();
    state.message = '答对啦！' + (p.answerNote ? ' ' + p.answerNote : '');
    state.messageTone = 'ok';
    setSpeech('答对啦！这就是关键的第一手。下一题也交给你啦。', 'happy');
    logEvent('solved', { id: p.id, answerType: p.answerType });
    renderAll();
  }
  function judgeAnswer(x, y, p) {
    var answers = getAnswers(p);
    if (!answers.length) return;
    if (inAnswers(x, y, answers)) markSolved(p);
    else markWrong(x, y, p);
  }

  function onBoardClick(x, y) {
    var p = state.current;
    if (!state.active || !p || state.thinking || state.roundSolved) return;
    var size = p.boardSize;
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= size || y >= size) return;
    if (state.game) {
      var occupied = state.game.board && state.game.board[y] && state.game.board[y][x] !== 0;
      if (occupied) {
        state.message = '这里已经有棋子啦，换一个空点。'; state.messageTone = '';
        setSpeech('这里已经有棋子了哦，换个地方看看。', 'thinking'); renderStage(); return;
      }
      var why = state.game.whyIllegal ? state.game.whyIllegal(x, y) : null;
      if (why) {
        state.message = '这里不能落子：' + why; state.messageTone = 'error';
        setSpeech('这里下不进去呀，规则不允许。换一手吧。', 'thinking'); renderStage(); return;
      }
    }
    var answers = getAnswers(p);
    if (answers.length) { judgeAnswer(x, y, p); return; }
    var sessionAtStart = state.session;
    ensureEngineAnswer(p, sessionAtStart).then(function (got) {
      if (!state.active || state.session !== sessionAtStart || state.current !== p || !got || !got.length) return;
      state.thinking = false;
      judgeAnswer(x, y, p);
    });
  }

  function onHint() {
    var p = state.current;
    if (!state.active || !p || state.thinking || state.roundSolved) return;
    var answers = getAnswers(p);
    if (!answers.length) {
      var sessionAtStart = state.session;
      ensureEngineAnswer(p, sessionAtStart).then(function (got) {
        if (!state.active || state.session !== sessionAtStart || state.current !== p || !got || !got.length) return;
        state.thinking = false;
        state.hintStage = 1;
        applyHint();
      });
      return;
    }
    state.hintStage = Math.min(2, state.hintStage + 1);
    applyHint();
  }

  function zoneText(x, y, size) {
    var col = x < Math.floor(size / 3) ? '左' : x >= Math.ceil(size * 2 / 3) ? '右' : '中';
    var row = y < Math.floor(size / 3) ? '上' : y >= Math.ceil(size * 2 / 3) ? '下' : '中';
    if (col === '中' && row === '中') return '中腹一带';
    if (col === '中') return '中间偏' + row + '的一带';
    if (row === '中') return '中间偏' + col + '的一带';
    return col + row + '一带';
  }
  function applyHint() {
    var p = state.current;
    var answers = getAnswers(p);
    if (!p || !answers.length) return;
    if (state.hintStage <= 1) {
      var a = answers[0];
      state.message = '大肥鱼提醒：先留意棋盘' + zoneText(a[0], a[1], p.boardSize) + '，想想那边最急的一手。再点一次我会说得更明白。';
      state.messageTone = '';
      setSpeech('别急着下手，先看看' + zoneText(a[0], a[1], p.boardSize) + '……有没有觉得哪里很紧要？', 'thinking');
      renderStage();
      return;
    }
    revealAnswer('悄悄告诉你，我觉得第一手下在');
  }
  function revealAnswer(prefix) {
    var p = state.current;
    var answers = getAnswers(p);
    if (!p || !answers.length) return;
    state.reveal = true;
    state.hintStage = 2;
    var labels = answers.map(function (a) { return pointLabel(a[0], a[1], p.boardSize); });
    state.message = prefix + ' ' + labels.join(' 或 ') + '。知道答案后，还是自己点一下才算解出哦。';
    state.messageTone = '';
    setSpeech('答案是 ' + labels.join(' 或 ') + '。看懂了吗？自己点一下试试吧。', 'smirk');
    renderStage();
  }
  function onReveal() {
    var p = state.current;
    if (!state.active || !p || state.thinking) return;
    var answers = getAnswers(p);
    if (answers.length) { revealAnswer('大肥鱼告诉你，答案是'); return; }
    var sessionAtStart = state.session;
    ensureEngineAnswer(p, sessionAtStart).then(function (got) {
      if (!state.active || state.session !== sessionAtStart || state.current !== p || !got || !got.length) return;
      state.thinking = false;
      revealAnswer('大肥鱼算了算，参考首手是');
    });
  }
  function onRetry() {
    var p = state.current;
    if (!p || state.thinking) return;
    state.roundSolved = false;
    state.reveal = false;
    state.hintStage = 0;
    state.wrong = null;
    state.message = '';
    state.messageTone = '';
    setSpeech('好，我们重新看这题。轮到' + (p.turn === 'W' ? '白棋' : '黑棋') + '先走，慢慢来。', 'welcome');
    renderStage();
  }
  function goAdjacent(delta) {
    var p = state.current;
    if (!p || state.thinking) return;
    var arr = state.puzzlesByCategory[state.categoryId] || [];
    var idx = categoryPuzzleIndex(p);
    var next = idx + delta;
    if (next < 0 || next >= arr.length) return;
    selectPuzzle(arr[next].id, true);
    state.page = Math.floor(next / PAGE_SIZE);
    renderList();
  }

  // ------------------------------------------------------------------ 事件
  function onDocKeydown(ev) {
    if (!state.active) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      handleExit();
    }
  }
  function bindEvents() {
    var back = byId('btn-puzzles-back'); if (back) back.addEventListener('click', handleExit);
    var cats = byId('puzzle-category-list');
    if (cats) cats.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-category-id]') : null;
      if (btn) selectCategory(btn.getAttribute('data-category-id'));
    });
    var list = byId('puzzle-list');
    if (list) list.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-puzzle-id]') : null;
      if (btn) selectPuzzle(btn.getAttribute('data-puzzle-id'));
    });
    var search = byId('puzzle-search');
    if (search) search.addEventListener('input', function () { state.query = search.value || ''; state.page = 0; renderList(); });
    var prevPage = byId('btn-puzzle-page-prev'); if (prevPage) prevPage.addEventListener('click', function () { if (state.page > 0) { state.page--; renderList(); } });
    var nextPage = byId('btn-puzzle-page-next'); if (nextPage) nextPage.addEventListener('click', function () { state.page++; renderList(); });
    boardEl = byId('puzzle-board');
    if (boardEl) boardEl.addEventListener('click', function (ev) {
      var pt = ev.target && ev.target.closest ? ev.target.closest('.review-point') : null;
      if (pt) onBoardClick(Number(pt.getAttribute('data-x')), Number(pt.getAttribute('data-y')));
    });
    var hint = byId('btn-puzzle-hint'); if (hint) hint.addEventListener('click', onHint);
    var reveal = byId('btn-puzzle-reveal'); if (reveal) reveal.addEventListener('click', onReveal);
    var retry = byId('btn-puzzle-retry'); if (retry) retry.addEventListener('click', onRetry);
    var prevBtn = byId('btn-puzzle-prev'); if (prevBtn) prevBtn.addEventListener('click', function () { goAdjacent(-1); });
    var nextBtn = byId('btn-puzzle-next'); if (nextBtn) nextBtn.addEventListener('click', function () { goAdjacent(1); });
  }

  // ------------------------------------------------------------------ 生命周期
  async function loadCatalog(sessionAtStart) {
    try {
      var api = window.dafeiyu;
      if (!api || typeof api.getTsumegoCatalog !== 'function') throw new Error('题库接口不可用');
      var res = await api.getTsumegoCatalog();
      if (!state.active || state.session !== sessionAtStart) return;
      if (!res || !Array.isArray(res.puzzles) || !res.puzzles.length) throw new Error((res && res.error) || '题库为空或数据损坏');
      state.catalog = res;
      state.loading = false;
      state.error = '';
      prepareCatalog(res);
      var firstId = state.categoryId && state.categoriesById[state.categoryId] ? state.categoryId : '';
      if (!firstId && state.groups.length && state.groups[0].categories && state.groups[0].categories.length) firstId = state.groups[0].categories[0].id;
      if (firstId) {
        state.categoryId = firstId;
        var arr = categoryPuzzles(firstId);
        if (arr.length) state.current = arr[0], state.currentId = arr[0].id;
      }
      if (!state.current && res.puzzles.length) { state.currentId = res.puzzles[0].id; state.categoryId = res.puzzles[0].categoryId; }
      renderAll();
      if (state.current) selectPuzzle(state.current.id);
      logEvent('catalog.loaded', { total: res.total || res.puzzles.length, categories: Object.keys(state.categoriesById).length });
    } catch (err) {
      if (!state.active || state.session !== sessionAtStart) return;
      state.loading = false;
      state.error = '读取题库失败：' + String((err && err.message) || err);
      state.current = null;
      renderAll();
    }
  }

  async function open(opts) {
    opts = opts || {};
    close();
    root = document.getElementById('puzzle-root');
    if (!root) return;
    state.active = true;
    state.session++;
    state.onExit = typeof opts.onExit === 'function' ? opts.onExit : null;
    state.categoryId = '';
    state.currentId = '';
    state.current = null;
    state.query = '';
    state.page = 0;
    state.hintStage = 0;
    state.reveal = false;
    state.wrong = null;
    state.roundSolved = false;
    state.thinking = false;
    state.thinkingId = '';
    state.message = '';
    state.messageTone = '';
    state.engineAnswers = {};
    state.speech = '这题交给我吧。我先在旁边看着，你慢慢想。';
    state.emotion = 'welcome';
    root.hidden = false;
    root.removeAttribute('hidden');
    root.innerHTML = shellHtml();
    boardEl = byId('puzzle-board');
    bindEvents();
    try { document.addEventListener('keydown', onDocKeydown); } catch (e) { /* ignore */ }
    loadSolved();
    var sessionAtStart = state.session;
    loadPreference();
    if (state.catalog) {
      state.loading = false;
      prepareCatalog(state.catalog);
      var first = state.groups.length && state.groups[0].categories && state.groups[0].categories.length ? state.groups[0].categories[0].id : '';
      if (first) state.categoryId = first;
      renderAll();
      var arr = categoryPuzzles(state.categoryId);
      if (arr.length) selectPuzzle(arr[0].id);
    } else {
      state.loading = true;
      state.error = '';
      renderAll();
      loadCatalog(sessionAtStart);
    }
  }

  function close() {
    state.active = false;
    state.session++;
    state.answerSeq++;
    state.onExit = null;
    state.thinking = false;
    state.pendingEnginePromise = null;
    if (state.toastTimer) { clearTimeout(state.toastTimer); state.toastTimer = null; }
    try { document.removeEventListener('keydown', onDocKeydown); } catch (e) { /* ignore */ }
    if (root) { root.hidden = true; root.innerHTML = ''; }
    boardEl = null;
    root = null;
  }
  function handleExit() {
    if (!state.active) return;
    var cb = state.onExit;
    close();
    if (typeof cb === 'function') { try { cb(); } catch (e) { /* ignore */ } }
  }

  window.DafeiyuPuzzles = { open: open, close: close };
})();

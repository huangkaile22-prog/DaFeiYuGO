/*!
 * 大肥鱼GO v0.7.2 · 死活题（本地题库，完整变化树 / 多手解题）
 * 数据：assets/tsumego/catalog.json（schema v2；由 scripts/import-tsumego.js 生成，主进程通过 IPC 读取）
 * 判题：只依据 SGF 变化树与标注（Correct / TR），不对无答案题调用 KataGo。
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
    'explicit-correct': '公开题库标注正解 · 多手变化',
    'reference-unmarked': '古谱参考变化 · TR 标错',
    'reference-variations': '题库参考变化 · 多手分支',
    'reference-mainline': '参考主线 · 唯一一条非正解',
    'none': '无答案 · 仅题面预览'
  };
  // 书架：每本书对应题库里的一个分类（书封上的题本名）。
  var BOOK_META = {
    'qjzm': { cover: '棋经众妙', sub: '题面' },
    'qjzm-a': { cover: '棋经众妙', sub: '答案与错解' },
    'gzp1': { cover: '官子谱', sub: '卷一' },
    'gzp2': { cover: '官子谱', sub: '卷二' },
    'gzp3': { cover: '官子谱', sub: '卷三' },
    'xuanlan': { cover: '玄览', sub: '古谱参考' },
    'xxqj': { cover: '玄玄棋经', sub: 'u-go' },
    'ggg-easy': { cover: 'GoGameGuru', sub: '分级·简单', latin: true },
    'ggg-intermediate': { cover: 'GoGameGuru', sub: '分级·中级', latin: true },
    'ggg-hard': { cover: 'GoGameGuru', sub: '分级·困难', latin: true },
    'ggg-other': { cover: 'GoGameGuru', sub: '其他专题', latin: true },
    'col-cho1': { cover: '赵治勋死活百科', sub: '初级篇' },
    'col-cho2': { cover: '赵治勋死活百科', sub: '中级篇' },
    'col-cho3': { cover: '赵治勋死活百科', sub: '高级篇' },
    'col-gokyo': { cover: '棋经众妙', sub: '经典合集' },
    'col-igo': { cover: '发阳论', sub: '经典合集' },
    'col-lee': { cover: '李昌镐死活精选', sub: '六卷' },
    'col-xuanxuan': { cover: '玄玄棋经', sub: '经典合集' },
    'sdk': { cover: 'SDK 基础死活', sub: '题面' }
  };

  var root = null;
  var boardEl = null;
  var state = {
    active: false, session: 0, onExit: null,
    catalog: null, loading: true, error: '',
    view: 'books',
    groups: [], categoriesById: {}, puzzlesByCategory: {}, categoryId: '', currentId: '',
    query: '', page: 0,
    current: null,
    themes: [], manifestBackgrounds: [], themeId: 'classic', backgroundId: 'golden-bay', form: 'q', coordinateStyle: 'letter',
    sound: true, voice: true, sounds: null,
    solved: new Set(), roundSolved: false, reveal: false, hintStage: 0, wrong: null,
    path: [], autoPick: null, busy: false, autoTimer: null, roundToken: 0,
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
      state.sound = settings.sound !== false;
      state.voice = settings.voice !== false;
      state.coordinateStyle = ['numeric', 'letter', 'hanzi'].indexOf(settings.coordinateStyle) >= 0 ? settings.coordinateStyle : 'letter';
      state.themes = manifests.themes && Array.isArray(manifests.themes.themes) ? manifests.themes.themes : [];
      state.manifestBackgrounds = manifests.backgrounds && Array.isArray(manifests.backgrounds.backgrounds) ? manifests.backgrounds.backgrounds : [];
      state.sounds = manifests.sounds || state.sounds || null;
      if (state.sounds && window.DafeiyuAudio && typeof window.DafeiyuAudio.preloadManifest === 'function') {
        try { window.DafeiyuAudio.preloadManifest(state.sounds); } catch (e) { /* ignore */ }
      }
      applyBackground();
      renderStage();
      logEvent('open', { theme: state.themeId, coordinateStyle: state.coordinateStyle });
    } catch (e) { /* 使用默认外观 */ }
  }

  // v0.7.2 修订：死活题也接入统一音频引擎——落子声、对手应手声，以及错着/禁着提示音。
  function playPuzzleEffect(key, isVoice) {
    if (!state.sound || (isVoice && !state.voice)) return;
    var file = state.sounds && state.sounds.effects && state.sounds.effects[key];
    if (!file) return;
    if (window.DafeiyuAudio && typeof window.DafeiyuAudio.play === 'function') {
      try { window.DafeiyuAudio.play(file, { voice: !!isVoice, volume: isVoice ? 0.55 : 0.5 }); } catch (e) { /* ignore */ }
    }
  }
  function playPuzzleStone(color) {
    playPuzzleEffect(color === 'B' ? 'stoneBlack' : 'stoneWhite');
  }
  function playPuzzleWrong() {
    playPuzzleEffect(state.form === 'mature' ? 'wrongMature' : 'wrong');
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
      '<div class="puzzle-topbar-title"><h1 class="puzzle-hero">死活题</h1><span id="puzzle-topbar-sub" class="puzzle-topbar-sub">题本书架</span></div>' +
      '<div class="puzzle-top-stats"><span>已解</span><strong id="puzzle-solved-total">0</strong><span>/</span><span id="puzzle-total-total">—</span></div>' +
      '</header>' +
      '<section id="puzzle-bookshelf" class="puzzle-bookshelf" aria-label="死活题书架">' +
      '<div class="puzzle-bookshelf-head">' +
      '<div><p class="puzzle-bookshelf-kicker">死活题书架</p><h2 class="puzzle-bookshelf-title">今天翻哪一本？</h2><p class="puzzle-bookshelf-desc">点一本书进入题集，再选题目开始。没有答案标注的题本会明确标出，只作题面预览。</p></div>' +
      '<button id="btn-puzzle-random" class="puzzle-random-btn" type="button" title="从有答案 / 参考变化的题本中随机抽一题"><span class="puzzle-random-star" aria-hidden="true">✦</span><span>随机一题</span><small>从可判题的题本中抽</small></button>' +
      '</div>' +
      '<div id="puzzle-bookshelf-groups" class="puzzle-bookshelf-groups"></div>' +
      '<p class="puzzle-bookshelf-foot">书封上的题名就是题本名 · 点开一整本，只看这一册的题目 · 「仅题面」合集没有答案标注，不会调用引擎判题。</p>' +
      '</section>' +
      '<main class="puzzle-main">' +
      '<aside class="puzzle-book-rail" aria-label="本册目录">' +
      '<div class="puzzle-book-summary">' +
      '<div class="puzzle-book-mini-cover" aria-hidden="true"><span class="puzzle-book-mini-seal">死活</span><span class="puzzle-book-mini-title" id="puzzle-book-mini-title"></span></div>' +
      '<div class="puzzle-book-summary-text">' +
      '<p class="puzzle-book-eyebrow">正在练习 · <span id="puzzle-book-kind-label">可判题</span></p>' +
      '<h2 id="puzzle-category-title">题目</h2>' +
      '<p id="puzzle-category-desc"></p>' +
      '<div class="puzzle-book-progress"><div class="puzzle-book-progress-track"><span id="puzzle-book-progress-fill"></span></div><span id="puzzle-book-progress-text">已解 0 / 0</span></div>' +
      '</div>' +
      '</div>' +
      '<div class="puzzle-rail-tools">' +
      '<label class="puzzle-search" for="puzzle-search"><span aria-hidden="true">⌕</span><input id="puzzle-search" type="search" maxlength="50" autocomplete="off" spellcheck="false" placeholder="在本册搜索题号 / 标题"></label>' +
      '<div class="puzzle-list-head"><span>本册题目</span><span id="puzzle-list-count"></span></div>' +
      '</div>' +
      '<div id="puzzle-list" class="puzzle-list"></div>' +
      '<div class="puzzle-pager"><button id="btn-puzzle-page-prev" type="button">‹ 上一页</button><span id="puzzle-page-info">1 / 1</span><button id="btn-puzzle-page-next" type="button">下一页 ›</button></div>' +
      '<p class="puzzle-rail-hint">这里只列出当前这一册的题目。想换书，点左上角「书架」。</p>' +
      '</aside>' +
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
      '<button id="btn-puzzle-cycle" class="puzzle-btn puzzle-btn--ghost" type="button" hidden>换对手应手</button>' +
      '<button id="btn-puzzle-pass" class="puzzle-btn puzzle-btn--ghost" type="button" hidden>停一手</button>' +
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

  // ------------------------------------------------------------------ 书架（v0.7.2）
  function updateTopStats() {
    var solvedEl = byId('puzzle-solved-total');
    var totalEl = byId('puzzle-total-total');
    if (solvedEl) {
      var solved = 0;
      if (state.catalog && Array.isArray(state.catalog.puzzles)) {
        for (var i = 0; i < state.catalog.puzzles.length; i++) if (state.solved.has(state.catalog.puzzles[i].id)) solved++;
      }
      solvedEl.textContent = String(solved);
    }
    if (totalEl && state.catalog) totalEl.textContent = String(state.catalog.total || (state.catalog.puzzles || []).length);
  }

  function renderBookshelf() {
    var host = byId('puzzle-bookshelf-groups');
    var shelf = byId('puzzle-bookshelf');
    if (shelf) shelf.hidden = false;
    if (!host) return;
    if (state.loading) {
      host.innerHTML = '<div class="puzzle-empty">正在翻开书架，把题本摆好…</div>';
      updateTopStats();
      return;
    }
    if (state.error) {
      host.innerHTML = '<div class="puzzle-empty">' + esc(state.error) + '<span>点左上角返回学棋，再重新进入试试。</span></div>';
      updateTopStats();
      return;
    }
    var html = '';
    state.groups.forEach(function (group) {
      var groupSolved = 0, groupTotal = 0, groupAnswerable = 0, cards = '';
      (group.categories || []).forEach(function (c) {
        var arr = state.puzzlesByCategory[c.id] || [];
        var solved = 0, answerable = 0;
        for (var i = 0; i < arr.length; i++) {
          if (state.solved.has(arr[i].id)) solved++;
          if (isSolvable(arr[i])) answerable++;
        }
        groupSolved += solved; groupTotal += arr.length; groupAnswerable += answerable;
        var meta = BOOK_META[c.id] || { cover: c.title || c.id, sub: '' };
        var mark = answerable === 0 ? '仅题面' : (answerable < arr.length ? '含题面' : '可判题');
        var kindCls = answerable === 0 ? 'is-preview' : (answerable < arr.length ? 'is-mixed' : 'is-solvable');
        cards +=
          '<button type="button" class="puzzle-book-card' + (meta.latin ? ' is-latin' : '') + '" data-book-id="' + esc(c.id) + '" title="打开《' + esc(c.title || c.id) + '》" aria-label="打开题本：' + esc(c.title || c.id) + '，' + arr.length + ' 题">' +
          '<span class="puzzle-book-cover">' +
          '<span class="puzzle-book-frame" aria-hidden="true"></span>' +
          '<span class="puzzle-book-label"><strong>' + esc(meta.cover) + '</strong>' + (meta.sub ? '<em>' + esc(meta.sub) + '</em>' : '') + '</span>' +
          '<span class="puzzle-book-seal" aria-hidden="true">死活</span>' +
          '<span class="puzzle-book-count">' + arr.length + ' 题</span>' +
          '<span class="puzzle-book-kind ' + kindCls + '">' + mark + '</span>' +
          (solved ? '<span class="puzzle-book-solved">✓ 已解 ' + solved + '</span>' : '') +
          '</span>' +
          '</button>';
      });
      html +=
        '<section class="puzzle-book-group" aria-label="' + esc(group.title || group.id) + '">' +
        '<div class="puzzle-book-group-head"><h3>' + esc(group.title || group.id) + '</h3><span>' + groupTotal + ' 题' + (groupSolved ? ' · 已解 ' + groupSolved : '') + '</span>' +
        (groupAnswerable === 0 ? '<em>仅题面</em>' : '') + '</div>' +
        '<div class="puzzle-book-grid">' + cards + '</div>' +
        '</section>';
    });
    host.innerHTML = html || '<div class="puzzle-empty">书架暂时是空的。</div>';
    updateTopStats();
  }

  function categoryPuzzles(categoryId) {
    return (state.puzzlesByCategory[categoryId] || []).filter(function (p) {
      var q = String(state.query || '').trim().toLowerCase();
      if (!q) return true;
      return (String(p.title || '') + ' ' + String(p.id || '') + ' ' + String(p.answerType || '')).toLowerCase().indexOf(q) >= 0;
    });
  }

  // 题目完整标题里已经带书名；书内列表/标题只显示去掉书名后的短题名，避免满屏重复书名。
  function puzzleShortLabel(p, cat) {
    var full = String((p && p.title) || '').trim();
    var prefix = cat && cat.title ? String(cat.title).trim() : '';
    var s = full;
    if (prefix && s.indexOf(prefix) === 0) s = s.slice(prefix.length);
    s = s.replace(/^[\s·・\-—:：]+/, '').trim();
    if (!s) {
      var parts = full.split(/[·・]/);
      s = parts.length > 1 ? parts[parts.length - 1].trim() : full;
    }
    if (!s) s = p && p.id ? String(p.id) : '未命名';
    return s;
  }

  function renderList() {
    var list = byId('puzzle-list');
    if (!list) return;
    var cat = state.categoriesById[state.categoryId];
    if (!cat) { list.innerHTML = '<div class="puzzle-empty">请选择一个分类。</div>'; return; }
    var allArr = state.puzzlesByCategory[state.categoryId] || [];
    var arr = categoryPuzzles(state.categoryId);
    var solvedCount = 0;
    for (var si = 0; si < allArr.length; si++) if (state.solved.has(allArr[si].id)) solvedCount++;
    var answerable = 0;
    for (var ai = 0; ai < allArr.length; ai++) if (isSolvable(allArr[ai])) answerable++;
    var mark = answerable === 0 ? '仅题面' : (answerable < allArr.length ? '含题面' : '可判题');
    var pages = Math.max(1, Math.ceil(arr.length / PAGE_SIZE));
    if (state.page >= pages) state.page = pages - 1;
    if (state.page < 0) state.page = 0;
    var start = state.page * PAGE_SIZE;
    var slice = arr.slice(start, start + PAGE_SIZE);
    var title = byId('puzzle-category-title');
    var desc = byId('puzzle-category-desc');
    if (title) title.textContent = cat.title || '题目';
    if (desc) desc.textContent = cat.description || '';
    var kindEl = byId('puzzle-book-kind-label'); if (kindEl) kindEl.textContent = mark;
    var listCount = byId('puzzle-list-count');
    if (listCount) listCount.textContent = state.query ? ('筛出 ' + arr.length + ' 题') : ('共 ' + allArr.length + ' 题 · 已解 ' + solvedCount);
    var progressFill = byId('puzzle-book-progress-fill');
    if (progressFill) progressFill.style.width = (allArr.length ? Math.round(solvedCount / allArr.length * 100) : 0) + '%';
    var progressText = byId('puzzle-book-progress-text');
    if (progressText) progressText.textContent = '已解 ' + solvedCount + ' / ' + allArr.length;
    var miniCover = root ? root.querySelector('.puzzle-book-mini-cover') : null;
    var miniTitle = byId('puzzle-book-mini-title');
    var meta = BOOK_META[cat.id] || { cover: cat.title || cat.id, sub: '' };
    if (miniCover) miniCover.classList.toggle('is-latin', !!meta.latin);
    if (miniTitle) miniTitle.textContent = (meta.cover || '') + (meta.sub ? ' · ' + meta.sub : '');
    if (!slice.length) {
      list.innerHTML = '<div class="puzzle-empty">本册里没有匹配的题目。<span>换个搜索词，或回书架换一本。</span></div>';
    } else {
      list.innerHTML = slice.map(function (p, index) {
        var done = state.solved.has(p.id);
        return '<button type="button" class="puzzle-item' + (p.id === state.currentId ? ' is-active' : '') + (done ? ' is-solved' : '') + '" data-puzzle-id="' + esc(p.id) + '" title="' + esc(p.title || '') + '">' +
          '<span class="puzzle-item-no">' + String(start + index + 1).padStart(2, '0') + '</span>' +
          '<span class="puzzle-item-name">' + esc(puzzleShortLabel(p, cat)) + '</span>' +
          '<span class="puzzle-item-state" aria-label="' + (done ? '已解' : '未解') + '">' + (done ? '✓' : '') + '</span></button>';
      }).join('');
    }
    var info = byId('puzzle-page-info');
    if (info) info.textContent = (state.page + 1) + ' / ' + pages;
    var prev = byId('btn-puzzle-page-prev'); if (prev) prev.disabled = state.page <= 0;
    var next = byId('btn-puzzle-page-next'); if (next) next.disabled = state.page >= pages - 1;
    var search = byId('puzzle-search');
    if (search && search.value !== state.query) search.value = state.query;
  }

  function getAnswers(p) { return p && Array.isArray(p.answers) ? p.answers : []; }
  function setSpeech(text, emotion) {
    if (typeof text === 'string') state.speech = text;
    if (emotion && EMOTION_FILES[emotion]) state.emotion = emotion;
  }
  function answerTypeLabel(p) {
    return ANSWER_TYPE_LABELS[p.answerType] || '参考题面';
  }

  function isSolvable(p) { return !!p && p.answerType !== 'none' && Array.isArray(p.tree) && p.tree.length > 0; }
  function nodeHasCorrect(node) {
    if (!node) return false;
    if (node.correct) return true;
    var kids = node.children || [];
    for (var i = 0; i < kids.length; i++) if (nodeHasCorrect(kids[i])) return true;
    return false;
  }
  function currentNode() { return state.path.length ? state.path[state.path.length - 1] : null; }
  function currentChildren() {
    var n = currentNode();
    if (n) return n.children || [];
    return state.current ? (state.current.tree || []) : [];
  }
  // 当前轮到“做题方”时，变化树里哪些下一手是可接受的。
  function isPlayerMoveAllowed(p, node) {
    if (!node || node.c !== p.turn) return false;
    if (p.answerType === 'explicit-correct') return nodeHasCorrect(node);
    if (p.answerType === 'reference-unmarked') return !node.tr;
    if (p.answerType === 'reference-variations' || p.answerType === 'reference-mainline') return true;
    return false;
  }
  function playerOptions(p) {
    if (!isSolvable(p)) return [];
    return currentChildren().filter(function (n) { return isPlayerMoveAllowed(p, n); });
  }
  // 对手应手只走仍然成立的分支；没有可接受分支时才退回全部分支。
  function opponentOptions(p, node) {
    var kids = (node && node.children) || [];
    if (!kids.length) return [];
    if (p.answerType === 'explicit-correct') {
      var good = kids.filter(nodeHasCorrect);
      if (good.length) return good;
    } else if (p.answerType === 'reference-unmarked') {
      var ok = kids.filter(function (n) { return !n.tr; });
      if (ok.length) return ok;
    }
    return kids.slice();
  }
  function getRevealPoints(p) {
    return playerOptions(p).filter(function (n) { return !n.pass; }).map(function (n) { return [n.x, n.y]; });
  }
  function moveText(p, node) {
    return node.pass ? '停一手' : pointLabel(node.x, node.y, p.boardSize);
  }
  function isSolvedNode(p, node) {
    if (!node) return false;
    if (p.answerType === 'explicit-correct') return !!node.correct;
    return !(node.children && node.children.length);
  }
  function clearAutoTimer() {
    if (state.autoTimer) { clearTimeout(state.autoTimer); state.autoTimer = null; }
  }
  function resetRoundRuntime() {
    clearAutoTimer();
    state.busy = false;
    state.autoPick = null;
    state.path = [];
    state.wrong = null;
    state.reveal = false;
    state.hintStage = 0;
    state.roundSolved = false;
  }
  // 重放整条已走路径，得到含提子/落子/停一手的真实盘面。
  function buildGamePath(p, path) {
    try {
      var Go = window.DafeiyuGoRules && window.DafeiyuGoRules.GoGame;
      if (!Go) return null;
      var g = new Go({
        size: p.boardSize,
        komi: p.komi == null ? 7.5 : p.komi,
        rules: 'chinese',
        initialStones: (p.stones || []).map(function (s) { return { color: s.c, x: s.x, y: s.y }; })
      });
      g.turn = p.turn === 'W' ? 'W' : 'B';
      g.passes = 0;
      g.result = null;
      if (g._positions && typeof g._positionKey === 'function') g._positions.add(g._positionKey());
      for (var i = 0; i < path.length; i++) {
        var n = path[i];
        if (n.c !== g.turn) return null;
        var r = n.pass ? g.pass() : g.play(n.x, n.y);
        if (!r || r.ok === false) return null;
        g.result = null; // 死活题练习不触发“两停终局/计分”
      }
      return g;
    } catch (e) { return null; }
  }
  function rebuildGame(p) {
    state.game = buildGamePath(p, state.path);
    return state.game;
  }
  function policySuffix(p) {
    if (p.answerType === 'none') return ' · 本题无答案标注，仅作题面预览，不作对错判断；不使用 KataGo 或任何引擎。';
    if (p.answerType === 'explicit-correct') return ' · 按完整变化树多手作答：你落子后大肥鱼自动应手；多个 Correct/Also correct 分支均可走，Almost correct 不算正解。';
    if (p.answerType === 'reference-unmarked') return ' · 按完整变化树多手演练：TR 标出的变化不可走，其余分支为题库参考变化（非官方正解判定）。';
    if (p.answerType === 'reference-variations') return ' · 按完整变化树多手演练：无显式正误标注，所有树内分支均作为参考变化收录，不保证唯一或正解。';
    return ' · 按唯一参考主线多手演练：无显式正误标注，没有其他分支并不代表这是唯一正解。';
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
    var passBtn = byId('btn-puzzle-pass');
    var cycleBtn = byId('btn-puzzle-cycle');
    var prevBtn = byId('btn-puzzle-prev');
    var nextBtn = byId('btn-puzzle-next');
    var progressEl = byId('puzzle-progress-badge');
    if (!p) {
      if (title) title.textContent = state.loading ? '正在打开题库…' : (state.error ? '题库读取失败' : '选择一道题开始');
      if (catPath) catPath.textContent = '';
      if (badge) badge.textContent = '';
      if (board) board.innerHTML = '';
      if (feedback) feedback.textContent = state.error || '';
      if (hintBtn) hintBtn.disabled = true;
      if (revealBtn) revealBtn.disabled = true;
      if (retryBtn) retryBtn.disabled = true;
      if (passBtn) passBtn.hidden = true;
      if (cycleBtn) cycleBtn.hidden = true;
      if (prevBtn) prevBtn.disabled = true;
      if (nextBtn) nextBtn.disabled = true;
      if (progressEl) progressEl.textContent = '';
      if (charImg) charImg.src = characterSrc(state.emotion);
      if (speech) speech.textContent = state.error ? '题库没读出来……请检查安装文件是否完整。' : state.speech;
      if (source) source.textContent = '';
      return;
    }
    var cat = state.categoriesById[p.categoryId];
    var solvable = isSolvable(p);
    var stageIdx = categoryPuzzleIndex(p);
    if (title) { title.textContent = puzzleShortLabel(p, cat) || '未命名死活题'; title.title = p.title || ''; }
    if (catPath) catPath.textContent = cat ? ('本册第 ' + (stageIdx >= 0 ? (stageIdx + 1) : '—') + ' 题 · ' + cat.title) : '';
    if (badge) { badge.textContent = answerTypeLabel(p); badge.dataset.type = p.answerType || 'none'; }
    if (turnEl) turnEl.textContent = (p.turn === 'W' ? '白先' : '黑先') + ' · ' + p.boardSize + ' 路';
    if (progressEl) {
      progressEl.textContent = !solvable ? '无答案 · 仅预览' : state.roundSolved ? '已解出 · 共 ' + state.path.length + ' 手' : state.busy ? '大肥鱼应手中…' : '轮到你 · 已走 ' + state.path.length + ' 手';
    }
    if (feedback) {
      feedback.textContent = state.message || (!solvable
        ? '本题题库没有附带答案，仅作题面预览，不判题；可以查看题面或切换到有答案的题。'
        : state.roundSolved
          ? '这题已经解出。点「重做」可以再练一次，或点「下一题」。'
          : state.reveal ? '大肥鱼把可走的下一手标在棋盘上了。' : '轮到你落子。点击空点作答，大肥鱼会按变化树自动应手。');
      feedback.className = 'puzzle-feedback' + (state.messageTone ? ' is-' + state.messageTone : '');
    }
    if (speech) speech.textContent = state.speech;
    if (charImg) charImg.src = characterSrc(state.emotion);
    if (hintBtn) { hintBtn.disabled = state.busy || state.roundSolved || !solvable; hintBtn.textContent = state.hintStage >= 1 ? '再提醒一点' : '大肥鱼提醒'; }
    if (revealBtn) { revealBtn.disabled = state.busy || state.roundSolved || !solvable; revealBtn.textContent = state.roundSolved ? '已解出' : (state.reveal ? '答案已显示' : '看答案'); }
    if (passBtn) {
      var passOpts = solvable && !state.busy && !state.roundSolved ? playerOptions(p).filter(function (n) { return n.pass; }) : [];
      passBtn.hidden = !passOpts.length;
      passBtn.disabled = state.busy || state.roundSolved;
    }
    if (cycleBtn) {
      var canCycle = !!(state.autoPick && state.autoPick.siblings && state.autoPick.siblings.length > 1 && !state.roundSolved && !state.busy);
      cycleBtn.hidden = !canCycle;
      cycleBtn.disabled = state.busy || state.roundSolved;
      cycleBtn.textContent = canCycle ? '换对手应手（' + (state.autoPick.index + 1) + '/' + state.autoPick.siblings.length + '）' : '换对手应手';
    }
    if (retryBtn) retryBtn.disabled = state.busy || (!solvable && !state.path.length) || (!state.reveal && !state.wrong && !state.roundSolved && state.hintStage === 0 && !state.path.length);
    var arr = state.puzzlesByCategory[state.categoryId] || [];
    var idx = -1;
    for (var i = 0; i < arr.length; i++) if (arr[i].id === p.id) { idx = i; break; }
    if (prevBtn) prevBtn.disabled = idx <= 0;
    if (nextBtn) nextBtn.disabled = idx < 0 || idx >= arr.length - 1;
    if (source) {
      source.textContent = '来源：' + (p.sourceFile || '本地题库') + ' · ' + (p.note || p.answerNote || '') + policySuffix(p);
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
    boardEl.dataset.mode = isSolvable(p) ? 'solve' : 'preview';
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
    if (state.game && Array.isArray(state.game.board)) {
      for (var gy = 0; gy < size; gy++) {
        for (var gx = 0; gx < size; gx++) {
          var v = state.game.board[gy] && state.game.board[gy][gx];
          if (v === 1) stoneMap[gx + ',' + gy] = 'B';
          else if (v === 2) stoneMap[gx + ',' + gy] = 'W';
        }
      }
    } else {
      (p.stones || []).forEach(function (s) {
        if (s && (s.c === 'B' || s.c === 'W') && Number.isInteger(s.x) && Number.isInteger(s.y)) stoneMap[s.x + ',' + s.y] = s.c;
      });
    }
    var answers = (!state.roundSolved && state.reveal) ? getRevealPoints(p) : [];
    var showAnswers = answers.length > 0;
    var lastNode = state.path.length ? state.path[state.path.length - 1] : null;
    var lastX = lastNode && !lastNode.pass ? lastNode.x : -1;
    var lastY = lastNode && !lastNode.pass ? lastNode.y : -1;
    var html = gridSvg + '<div class="study-brd-labels" aria-hidden="true">' + labels + '</div><div class="study-brd-points">';
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var key = x + ',' + y;
        var color = stoneMap[key] || '';
        var isAns = inAnswers(x, y, answers);
        var isWrong = !!state.wrong && state.wrong.x === x && state.wrong.y === y;
        var isLast = lastX === x && lastY === y;
        var left = ((x + 1) * m * 100).toFixed(4);
        var top = ((y + 1) * m * 100).toFixed(4);
        var classes = 'review-point' + (color ? ' has-stone' : '') +
          (isLast && !state.roundSolved ? ' puzzle-last-point' : '') +
          (showAnswers && isAns ? ' puzzle-answer-point' : '') +
          (isWrong ? ' puzzle-wrong-point' : '') +
          (state.roundSolved && isLast ? ' puzzle-correct-point' : '');
        var aria = pointLabel(x, y, size) + '，' + (color === 'B' ? '黑子' : color === 'W' ? '白子' : '空位') +
          (isLast ? '，最新一手' : '') +
          (showAnswers && isAns ? '，大肥鱼提示的可走点' : '') +
          (isWrong ? '，上一手不对' : '');
        html += '<button type="button" class="' + classes + '" data-x="' + x + '" data-y="' + y + '" role="gridcell" style="left:' + left + '%;top:' + top + '%" aria-label="' + esc(aria) + '">';
        if (color) html += '<span class="review-stone review-stone--' + (color === 'B' ? 'b' : 'w') + '" aria-hidden="true"></span>';
        if (isWrong) html += '<span class="puzzle-mark puzzle-mark--wrong" aria-hidden="true">×</span>';
        if (showAnswers && isAns) html += '<span class="puzzle-mark puzzle-mark--answer" aria-hidden="true">答</span>';
        if (state.roundSolved && isLast) html += '<span class="puzzle-mark puzzle-mark--answer" aria-hidden="true">✓</span>';
        html += '</button>';
      }
    }
    html += '</div>';
    boardEl.innerHTML = html;
  }

  function renderAll() {
    var books = state.view === 'books';
    var shelf = byId('puzzle-bookshelf');
    var main = root ? root.querySelector('.puzzle-main') : null;
    updateTopStats();
    if (shelf) shelf.hidden = !books;
    if (main) main.hidden = books;
    var back = byId('btn-puzzles-back');
    if (back) {
      back.title = books ? '返回与大肥鱼学棋' : '返回书架';
      var backLabel = back.querySelector('span');
      if (backLabel) backLabel.textContent = books ? '返回' : '书架';
    }
    var sub = byId('puzzle-topbar-sub');
    if (books) {
      if (sub) sub.textContent = '题本书架';
      renderBookshelf(); return;
    }
    var currentCat = state.categoriesById[state.categoryId];
    if (sub) sub.textContent = currentCat ? ('当前题本 · ' + (currentCat.title || '')) : '当前题本';
    renderList();
    renderStage();
  }

  function showBookshelf() {
    state.view = 'books';
    state.query = '';
    state.roundToken++;
    resetRoundRuntime();
    state.currentId = '';
    state.current = null;
    state.game = null;
    state.message = '';
    state.messageTone = '';
    state.speech = '从书架上挑一本喜欢的死活题集吧。';
    state.emotion = 'welcome';
    renderAll();
  }

  function openBook(id) {
    if (!state.categoriesById[id]) return;
    state.view = 'book';
    state.categoryId = id;
    state.query = '';
    state.page = 0;
    var arr = categoryPuzzles(id);
    if (arr.length) selectPuzzle(arr[0].id);
    else { state.currentId = ''; state.current = null; renderAll(); }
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
    state.roundToken++;
    resetRoundRuntime();
    state.currentId = id;
    state.current = p;
    state.message = '';
    state.messageTone = '';
    state.game = null;
    rebuildGame(p);
    if (!isSolvable(p)) {
      setSpeech('这道题题库没有附答案，我们就看看题面吧。我不会用引擎乱猜，也不判对错。', 'thinking');
      state.message = '无答案 · 仅题面预览：题库没有为本题提供答案/变化标注，不作对错判断，也不调用 KataGo。';
      state.messageTone = '';
    } else if (state.solved.has(p.id)) {
      setSpeech('这题我们之前已经解过啦。想再练一次就直接落子，或点「重做」重新开始。', 'happy');
      state.message = '已解过 · 可直接再走一遍，或点下一题。';
      state.messageTone = 'ok';
    } else {
      setSpeech('轮到' + (p.turn === 'W' ? '白棋' : '黑棋') + '先走。这是多手题：你落子后我会自动应手，走到关键处才算解出。', 'welcome');
    }
    if (!keepPage) {
      var idx = categoryPuzzleIndex(p);
      if (idx >= 0) state.page = Math.floor(idx / PAGE_SIZE);
    }
    logEvent('select', { id: p.id, categoryId: p.categoryId, boardSize: p.boardSize, answerType: p.answerType, treeNodes: treeNodeCount(p) });
    renderAll();
  }

  function treeNodeCount(p) {
    if (!p || !Array.isArray(p.tree)) return 0;
    var count = 0;
    var stack = p.tree.slice();
    while (stack.length) {
      var n = stack.pop();
      count++;
      if (n.children && n.children.length) for (var i = 0; i < n.children.length; i++) stack.push(n.children[i]);
    }
    return count;
  }

  function randomPuzzle() {
    if (!state.catalog || !Array.isArray(state.catalog.puzzles)) return;
    var pool = state.catalog.puzzles.filter(function (p) { return isSolvable(p); });
    if (!pool.length) { notify('暂时没有带答案或参考变化的题目。'); return; }
    var p = pool[Math.floor(Math.random() * pool.length)];
    state.view = 'book';
    state.categoryId = p.categoryId;
    state.query = '';
    state.page = 0;
    logEvent('random', { id: p.id, categoryId: p.categoryId });
    selectPuzzle(p.id);
    notify('随机抽到：' + (p.title || p.id));
  }

  function markWrong(x, y, p, node) {
    playPuzzleWrong();
    var message = '不是这里。再想想气、断点和眼位，或者让大肥鱼提醒你。';
    var speech = '哎呀，这手不对哦。再仔细看看，我还在旁边陪着你。';
    var emotion = 'pout';
    if (node && node.almost) {
      message = '差一点！这手是题库标注的 Almost correct（近解），还不是完全正解。再看看其他分支。';
      speech = '差一点哦！这手已经很接近了，但题库只把它算作“近解”，不是正解。';
    } else if (p.answerType === 'explicit-correct') {
      message = '不是正解变化里的下一手。再想想气、断点、眼位和对方最强的抵抗，或者让大肥鱼提醒你。';
    } else if (p.answerType === 'reference-unmarked') {
      if (node && node.tr) {
        message = '这一步被题库标为 TR（错误/失败变化），换一条尚未标 TR 的参考分支试试。';
        speech = '这一步在题库里标了 TR，是错误变化哦。换一条路看看。';
      } else {
        message = '这一手不在本题尚未标 TR 的参考变化中。可以换一个分支，或让大肥鱼提醒你。';
      }
    } else if (p.answerType === 'reference-variations') {
      message = '这一手不在本题的参考变化树里。这里没有显式正误标注，只能沿着题库给出的参考分支演练。';
      speech = '这一手没有出现在题库的参考变化图里。我只有这些参考变化，没有引擎判定哦。';
    } else if (p.answerType === 'reference-mainline') {
      message = '题库只给了这一条参考主线，没有收录其他分支。可以点「看答案」看下一手，或换一题。';
      speech = '这题题库只给了一条参考主线，没有别的分支可走哦。看看提醒吧。';
      emotion = 'thinking';
    }
    state.wrong = { x: x, y: y };
    state.message = message;
    state.messageTone = 'error';
    setSpeech(speech, emotion);
    renderStage();
  }

  function markSolved(p) {
    clearAutoTimer();
    state.busy = false;
    state.autoPick = null;
    state.roundSolved = true;
    state.wrong = null;
    state.reveal = false;
    state.hintStage = 2;
    state.solved.add(p.id);
    saveSolved();
    var total = state.path.length;
    var userMoves = 0;
    for (var i = 0; i < state.path.length; i++) if (state.path[i].c === p.turn) userMoves++;
    var isExplicit = p.answerType === 'explicit-correct';
    if (isExplicit) {
      state.message = '答对啦！你一共走了 ' + userMoves + ' 手，完整走完一条公开题库标注的正解变化（全程 ' + total + ' 手）。';
      setSpeech('答对啦！这条正解变化一共 ' + total + ' 手，关键处都走对了。下一题也交给你啦。', 'happy');
    } else {
      state.message = '练完啦！你一共走了 ' + userMoves + ' 手，走完这条' +
        (p.answerType === 'reference-unmarked' ? '古谱参考变化' : p.answerType === 'reference-mainline' ? '唯一参考主线' : '题库参考变化') +
        '（全程 ' + total + ' 手）。本题无显式正误标注，判对仅表示你走完了题库收录的参考变化。';
      setSpeech('这条参考变化走完啦，一共 ' + total + ' 手。它没有显式正误标注，我就只按参考树陪你练到这里啦。', 'happy');
    }
    state.messageTone = 'ok';
    logEvent('solved', { id: p.id, answerType: p.answerType, totalMoves: total, userMoves: userMoves, treeNodes: treeNodeCount(p) });
    renderAll();
  }

  function commitPlayerNode(p, node) {
    var nextPath = state.path.concat([node]);
    var g = buildGamePath(p, nextPath);
    if (!g) {
      state.message = '这一手在变化树里存在，但在当前盘面上无法落子（可能是题库变化图与规则/摆子不一致）。请换一题或告诉开发者。';
      state.messageTone = 'error';
      setSpeech('咦，这个变化在当前盘面下不上去……可能题库变化图和盘面不一致。', 'pout');
      renderStage();
      return false;
    }
    state.path = nextPath;
    state.game = g;
    if (!node.pass) playPuzzleStone(node.c);
    state.wrong = null;
    state.reveal = false;
    state.hintStage = 0;
    state.autoPick = null;
    logEvent('move.answer', { id: p.id, step: state.path.length, move: node.pass ? 'pass' : [node.x, node.y], answerType: p.answerType });
    if (isSolvedNode(p, node)) { markSolved(p); return true; }
    var kids = node.children || [];
    if (!kids.length) { markSolved(p); return true; }
    if (kids[0].c === p.turn) {
      state.message = '这一手成立，继续。';
      state.messageTone = '';
      renderStage();
      return true;
    }
    scheduleAutoReply(p);
    return true;
  }

  function autoPlayOpponent(p) {
    var parent = currentNode();
    var opts = opponentOptions(p, parent);
    if (!opts.length) { markSolved(p); return; }
    var chosen = -1;
    var chosenGame = null;
    for (var i = 0; i < opts.length; i++) {
      var g = buildGamePath(p, state.path.concat([opts[i]]));
      if (g) { chosen = i; chosenGame = g; break; }
    }
    if (chosen < 0) {
      state.message = '题库的对手应手在当前盘面上都不合法，无法继续。请换一题或反馈这个问题。';
      state.messageTone = 'error';
      setSpeech('唔，变化树里的应手在盘面上都下不进去……这题的数据可能有点问题。', 'pout');
      logEvent('tree.error', { id: p.id, event: 'opponent_no_legal', step: state.path.length });
      renderStage();
      return;
    }
    state.game = chosenGame;
    state.path.push(opts[chosen]);
    if (!opts[chosen].pass) playPuzzleStone(opts[chosen].c);
    state.wrong = null;
    state.reveal = false;
    state.hintStage = 0;
    logEvent('move.auto', { id: p.id, step: state.path.length, move: opts[chosen].pass ? 'pass' : [opts[chosen].x, opts[chosen].y], alternatives: opts.length });
    finishAutoState(p, opts, chosen);
  }

  function finishAutoState(p, opts, index) {
    var node = opts[index];
    if (isSolvedNode(p, node) || !(node.children && node.children.length)) {
      state.autoPick = null;
      markSolved(p);
      return;
    }
    state.autoPick = { node: node, siblings: opts, index: index };
    var label = moveText(p, node);
    state.message = '大肥鱼应手：' + label + '。' +
      (opts.length > 1 ? '这一手有 ' + opts.length + ' 种应手，可点「换对手应手」切换。' : '') +
      '轮到你继续找下一手。';
    state.messageTone = '';
    setSpeech('我下在 ' + label + '。' + (opts.length > 1 ? '我还有别的应法，你也可以点「换对手应手」看看。' : '') + '继续吧。', 'holding');
    renderStage();
  }

  function scheduleAutoReply(p) {
    clearAutoTimer();
    state.busy = true;
    state.message = '大肥鱼正在从变化树里选应手……';
    state.messageTone = '';
    setSpeech('让我应一手……', 'thinking');
    renderStage();
    var session = state.session;
    var token = state.roundToken;
    state.autoTimer = setTimeout(function () {
      state.autoTimer = null;
      if (!state.active || state.session !== session || state.current !== p || state.roundToken !== token || !state.busy) return;
      state.busy = false;
      autoPlayOpponent(p);
    }, 420);
  }

  function onBoardClick(x, y) {
    var p = state.current;
    if (!state.active || !p || state.busy || state.roundSolved) return;
    var size = p.boardSize;
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= size || y >= size) return;
    if (!isSolvable(p)) {
      state.message = '本题无答案标注，仅作题面预览，不作对错判断；请切换到有答案的题。';
      state.messageTone = '';
      setSpeech('这题题库没有附答案，我们就只看题面，不下结论哦。', 'thinking');
      renderStage();
      return;
    }
    if (state.game) {
      var occupied = state.game.board && state.game.board[y] && state.game.board[y][x] !== 0;
      if (occupied) {
        playPuzzleWrong();
        state.message = '这里已经有棋子啦，换一个空点。'; state.messageTone = '';
        setSpeech('这里已经有棋子了哦，换个地方看看。', 'thinking'); renderStage(); return;
      }
      var why = state.game.whyIllegal ? state.game.whyIllegal(x, y) : null;
      if (why) {
        playPuzzleWrong();
        state.message = '这里不能落子：' + why; state.messageTone = 'error';
        setSpeech('这里下不进去呀，规则不允许。换一手吧。', 'thinking'); renderStage(); return;
      }
    }
    var opts = playerOptions(p);
    var chosen = null;
    for (var i = 0; i < opts.length; i++) {
      if (!opts[i].pass && opts[i].x === x && opts[i].y === y) { chosen = opts[i]; break; }
    }
    if (chosen) { commitPlayerNode(p, chosen); return; }
    var kids = currentChildren();
    var wrongNode = null;
    for (var j = 0; j < kids.length; j++) {
      if (kids[j].c === p.turn && !kids[j].pass && kids[j].x === x && kids[j].y === y) { wrongNode = kids[j]; break; }
    }
    markWrong(x, y, p, wrongNode);
  }

  function onPass() {
    var p = state.current;
    if (!state.active || !p || state.busy || state.roundSolved || !isSolvable(p)) return;
    var opts = playerOptions(p);
    for (var i = 0; i < opts.length; i++) if (opts[i].pass) { commitPlayerNode(p, opts[i]); return; }
  }

  function onCycleOpponent() {
    var p = state.current;
    var ap = state.autoPick;
    if (!state.active || !p || state.busy || state.roundSolved || !ap || !ap.siblings || ap.siblings.length < 2) return;
    if (state.path[state.path.length - 1] !== ap.node) return;
    var parentPath = state.path.slice(0, -1);
    var chosen = -1;
    var chosenGame = null;
    for (var k = 1; k < ap.siblings.length; k++) {
      var idx = (ap.index + k) % ap.siblings.length;
      var g = buildGamePath(p, parentPath.concat([ap.siblings[idx]]));
      if (g) { chosen = idx; chosenGame = g; break; }
    }
    if (chosen < 0) return;
    state.path = parentPath.concat([ap.siblings[chosen]]);
    state.game = chosenGame;
    if (!ap.siblings[chosen].pass) playPuzzleStone(ap.siblings[chosen].c);
    state.wrong = null;
    state.reveal = false;
    state.hintStage = 0;
    logEvent('move.opponent_alt', { id: p.id, step: state.path.length, move: ap.siblings[chosen].pass ? 'pass' : [ap.siblings[chosen].x, ap.siblings[chosen].y], index: chosen, alternatives: ap.siblings.length });
    finishAutoState(p, ap.siblings, chosen);
  }

  function onHint() {
    var p = state.current;
    if (!state.active || !p || state.busy || state.roundSolved) return;
    if (!isSolvable(p)) {
      state.message = '本题无答案标注，仅作题面预览，不提供提醒或答案。';
      state.messageTone = '';
      setSpeech('这题没有附答案，我就不乱提醒啦。', 'thinking');
      renderStage();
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
    var opts = playerOptions(p);
    if (!p || !opts.length) {
      state.message = '当前变化没有可继续的参考着法了。可以重新开始，或换一题。';
      state.messageTone = '';
      renderStage();
      return;
    }
    if (state.hintStage <= 1) {
      var first = opts[0];
      if (first.pass) {
        state.message = '大肥鱼提醒：下一手在变化树里是「停一手」，看看棋盘上是否已经没有别的争点。再点一次我会说明。';
        state.messageTone = '';
        setSpeech('这里好像该停一手哦，再想想。', 'thinking');
      } else {
        state.message = '大肥鱼提醒：先留意棋盘' + zoneText(first.x, first.y, p.boardSize) + '，想想那边最急的一手。' +
          (opts.length > 1 ? '本题这一步有 ' + opts.length + ' 个可走分支。' : '') + '再点一次我会说得更明白。';
        state.messageTone = '';
        setSpeech('别急着下手，先看看' + zoneText(first.x, first.y, p.boardSize) + '……有没有觉得哪里很紧要？', 'thinking');
      }
      renderStage();
      return;
    }
    revealAnswer('悄悄告诉你，这一手我看在');
  }
  function revealAnswer(prefix) {
    var p = state.current;
    var opts = playerOptions(p);
    if (!p || !opts.length) return;
    state.reveal = true;
    state.hintStage = 2;
    state.wrong = null;
    var labels = [];
    var hasPass = false;
    for (var i = 0; i < opts.length; i++) {
      if (opts[i].pass) hasPass = true;
      else labels.push(pointLabel(opts[i].x, opts[i].y, p.boardSize));
    }
    var phrase = labels.join(' 或 ');
    if (hasPass) phrase += (phrase ? ' 或 ' : '') + '停一手';
    var extra;
    if (p.answerType === 'explicit-correct') extra = opts.length > 1 ? '。这些都是 Correct / Also correct 分支，可以任选一手；点对后我会继续应手。' : '。点对后我会继续应手，直到这题的正解变化走完。';
    else if (p.answerType === 'reference-unmarked') extra = opts.length > 1 ? '。这些是题库尚未标 TR 的参考分支，可以任选一手；点对后我会继续应手。' : '。这是题库未标 TR 的参考分支，点对后我会继续应手。';
    else if (p.answerType === 'reference-mainline') extra = '。本题只附这一条参考主线，没有其他分支；它没有显式正误标注。';
    else extra = opts.length > 1 ? '。这些都在题库参考变化树里，可以任选一手；点对后我会继续应手。' : '。这是题库参考变化的一支，点对后我会继续应手。';
    state.message = prefix + ' ' + phrase + extra;
    state.messageTone = '';
    setSpeech('我觉得可以下在 ' + phrase + '。看懂了吗？自己点一下才算解出哦。', 'smirk');
    renderStage();
  }
  function onReveal() {
    var p = state.current;
    if (!state.active || !p || state.busy || state.roundSolved) return;
    if (!isSolvable(p)) {
      state.message = '本题无答案标注，仅作题面预览，不提供答案。';
      state.messageTone = '';
      setSpeech('这题没有附答案，我也没有引擎判断，就陪你看看题面吧。', 'thinking');
      renderStage();
      return;
    }
    revealAnswer(p.answerType === 'explicit-correct' ? '大肥鱼告诉你，正解下一手在' : '大肥鱼告诉你，参考变化的下一手在');
  }
  function onRetry() {
    var p = state.current;
    if (!p || state.busy) return;
    state.roundToken++;
    resetRoundRuntime();
    rebuildGame(p);
    state.message = '';
    state.messageTone = '';
    if (!isSolvable(p)) {
      state.message = '无答案 · 仅题面预览：不作对错判断，也不调用 KataGo。';
      setSpeech('这题没有附答案，我们就再看一遍题面吧。', 'thinking');
    } else {
      setSpeech('好，我们重新看这题。轮到' + (p.turn === 'W' ? '白棋' : '黑棋') + '先走，慢慢来。', 'welcome');
    }
    renderStage();
  }
  function goAdjacent(delta) {
    var p = state.current;
    if (!p) return;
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
      handleBack();
    }
  }
  function handleBack() {
    if (!state.active) return;
    if (state.view === 'book') { showBookshelf(); return; }
    handleExit();
  }
  function bindEvents() {
    var back = byId('btn-puzzles-back'); if (back) back.addEventListener('click', handleBack);
    var shelf = byId('puzzle-bookshelf');
    if (shelf) shelf.addEventListener('click', function (ev) {
      var book = ev.target && ev.target.closest ? ev.target.closest('[data-book-id]') : null;
      if (book) { openBook(book.getAttribute('data-book-id')); return; }
      var rnd = ev.target && ev.target.closest ? ev.target.closest('#btn-puzzle-random') : null;
      if (rnd) randomPuzzle();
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
    var cycle = byId('btn-puzzle-cycle'); if (cycle) cycle.addEventListener('click', onCycleOpponent);
    var pass = byId('btn-puzzle-pass'); if (pass) pass.addEventListener('click', onPass);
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
      if (state.view === 'books') {
        renderAll();
        logEvent('catalog.loaded', { total: res.total || res.puzzles.length, categories: Object.keys(state.categoriesById).length });
        return;
      }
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
    state.view = 'books';
    state.categoryId = '';
    state.currentId = '';
    state.current = null;
    state.query = '';
    state.page = 0;
    state.roundToken++;
    resetRoundRuntime();
    state.message = '';
    state.messageTone = '';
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
      renderAll();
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
    state.roundToken++;
    state.onExit = null;
    clearAutoTimer();
    state.busy = false;
    state.autoPick = null;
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

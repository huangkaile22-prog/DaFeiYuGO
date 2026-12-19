/*!
 * 大肥鱼GO · 与大肥鱼学棋 / 棋谱复盘 / 我的棋谱（v0.5）
 * 纯原生经典脚本，无外网依赖；全部 UI 渲染在 #study-root 内。
 *
 * 对外接口：
 *   window.DafeiyuStudy.open({ view: 'menu' | 'records', onExit: function () {} })
 *   window.DafeiyuStudy.close()
 *
 * 依赖（均为可选、缺失时给出中文提示而不抛错）：
 *   window.DafeiyuGoRules.GoGame、window.DafeiyuSgf.parseSgf、
 *   window.dafeiyu.analyze / listRecords / saveRecord / deleteRecord / getSettings
 */
(function () {
  'use strict';

  var LETTERS = 'ABCDEFGHJKLMNOPQRST';
  var BACKGROUND_FILES = {
    'golden-bay': 'golden-bay.png',
    'morning-sails': 'morning-sails.png',
    'rainy-bay': 'rainy-bay.png',
    'moon-lighthouse': 'moon-lighthouse.png',
    'quiet-dojo': 'quiet-dojo.png',
    'lotus-garden': 'lotus-garden.png',
    'snow-fireplace': 'snow-fireplace.png',
    'cloud-cafe': 'cloud-cafe.png'
  };
  var BOARD_ART = {
    9: '../../assets/art/08_棋具/05_9路棋盘.svg',
    13: '../../assets/art/08_棋具/06_13路棋盘.svg',
    19: '../../assets/art/08_棋具/07_19路棋盘.svg'
  };
  var DEFAULT_THEME = {
    id: 'classic',
    name: '经典木纹',
    kind: 'svg',
    boards: {
      9: '../../assets/art/08_棋具/05_9路棋盘.svg',
      13: '../../assets/art/08_棋具/06_13路棋盘.svg',
      19: '../../assets/art/08_棋具/07_19路棋盘.svg'
    },
    blackStone: '../../assets/art/08_棋具/01_黑子.png',
    whiteStone: '../../assets/art/08_棋具/02_白子.png',
    lineColor: '#3a2a1a',
    backgroundColor: '#e6b877'
  };
  var SOURCE_LABELS = { game: '对局', review: '复盘', import: '导入' };
  var ANALYZE_DEBOUNCE_MS = 260;
  var ANALYZE_TIMEOUT_MS = 35000; // 主进程引擎单次请求超时为 30 秒，这里略长作为兜底，避免误报「引擎未响应」
  var MAX_CANDIDATES = 5;
  var CANDIDATE_RGB = '26, 102, 138';
  var BACK_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H6M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ARROW_ICON =
    '<svg class="study-menu-entry-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var FORM_DIR = { q: '02_Q版', mature: '03_成熟版' };
  var EMOTIONS = {
    welcome: { label: '迎接', file: '01_迎接.png' },
    happy: { label: '高兴', file: '02_高兴.png' },
    smirk: { label: '偷笑', file: '03_偷笑.png' },
    coquettish: { label: '撒娇', file: '04_撒娇.png' },
    thinking: { label: '思考', file: '05_思考.png' },
    surprised: { label: '惊讶', file: '06_惊讶.png' },
    pout: { label: '鼓脸', file: '07_鼓脸.png' },
    holding: { label: '执子', file: '08_执子.png' },
  };
  var TITLE_LINES = [
    '嗯？戳我做什么……想下棋就直说嘛。',
    '别光戳我呀，棋盘可不会自己摆好。',
    '鱼尾可不是随便碰的——要负责的哦。',
    '今天想认真一点，还是陪我摸鱼？',
    '我刚刚只是在想……你会先下哪里。',
    '棋盘都摆好了，就等你来落第一子。',
    '唔……再戳，我可要假装生气了。',
    '棋子凉凉的，茶还热着，慢慢来。',
    '你一来，这间棋室就热闹了。',
    '先说好，输的人可别找借口不喝茶。',
    '大肥鱼今天心情不错——看你表现了。',
    '点我一下就够了，别把我当鼓敲呀。',
  ];
  var TITLE_EMOTIONS = ['happy', 'smirk', 'surprised', 'coquettish', 'pout', 'thinking', 'holding'];

  var root = null;
  var GoGameCtor = null;

  var state = {
    active: false,
    session: 0,
    view: 'menu',
    onExit: null,
    backgroundId: 'golden-bay',
    form: 'q',
    sound: true,
    voice: true,
    sounds: null,
    themeId: 'classic',
    themes: [],
    playerColorSetting: 'B',
    playerNickname: '你',
    aiNickname: '大肥鱼',
    blackName: '',
    whiteName: '',
    reviewNamesLocked: false,

    // 我的棋谱
    records: [],
    recordsLoading: false,
    recordsError: '',
    recordsSeq: 0,
    deleteConfirmId: null,
    deleteConfirmBtn: null,
    deleteTimer: null,
    deletingId: null,
    importingRecords: false,
    recordsFilter: 'all',
    recordsQuery: '',
    renamingId: null,
    renamingBusy: false,
    favoriteBusyId: null,
    exportingId: null,

    // 复盘
    reviewOrigin: 'menu',
    boardSize: 19,
    komi: 7.5,
    initialStones: [],
    moves: [],
    viewIndex: 0,
    game: null,
    replayFailedAt: -1,
    name: '',
    originSource: 'review',
    recordId: null,
    dirty: false,
    savedStamp: false,
    analysis: { status: 'idle', candidates: [], blackWinrate: null, blackLead: null, currentPlayer: null, error: '', visits: 0 },
    analysisSeq: 0,
    analysisTimer: null,
    saving: false,
    importingReview: false,
    exportingReview: false,
    saveModalOpen: false,
    openingStudy: false,

    // 学棋复盘：大肥鱼互动 + 形势/局势判断窗
    charEmotion: 'welcome',
    charLastLine: '',
    charBubbleTimer: null,
    charBubbleHideTimer: null,
    charBounceTimer: null,
    manualSeq: 0,
    manualBusy: false,
    manualType: null,
    manualPos: null,
    ownership: null,
    ownershipStdev: null,
    estimateResult: null,

    toastTimer: null
  };

  // ------------------------------------------------------------------ 基础工具
  function byId(id) {
    return root ? root.querySelector('#' + id) : null;
  }
  function qs(sel) {
    return root ? root.querySelector(sel) : null;
  }
  function qsa(sel) {
    return root ? Array.prototype.slice.call(root.querySelectorAll(sel)) : [];
  }
  function clamp(n, lo, hi) {
    return Math.max(lo, Math.min(hi, n));
  }
  function esc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }
  function formatDateTime(value) {
    var d = value instanceof Date ? value : new Date(value);
    if (!d || isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function formatCount(n) {
    var v = Math.max(0, Math.round(Number(n) || 0));
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function safeErr(err) {
    var s = err && err.message ? String(err.message) : String(err || '未知错误');
    s = s.replace(/\s+/g, ' ').trim();
    if (!s) s = '请稍后再试';
    return s.length > 120 ? s.slice(0, 120) + '…' : s;
  }
  function bridgeFn(name) {
    var api = window.dafeiyu;
    if (!api || typeof api[name] !== 'function') return null;
    try {
      return api[name].bind(api);
    } catch (e) {
      return null;
    }
  }
  function refreshGoGameCtor() {
    if (window.DafeiyuGoRules && typeof window.DafeiyuGoRules.GoGame === 'function') {
      GoGameCtor = window.DafeiyuGoRules.GoGame;
    }
    return GoGameCtor;
  }
  function normalizeBoardSize(v) {
    var n = Number(v);
    return n === 9 || n === 13 || n === 19 ? n : 19;
  }
  function normalizeKomi(v) {
    if (v === null || v === undefined || v === '') return 7.5;
    var n = Number(v);
    return Number.isFinite(n) ? clamp(n, 0, 50) : 7.5;
  }
  function normalizeWinrate(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(v);
    if (!Number.isFinite(n)) return null;
    if (n > 1.5) n = n / 100;
    return clamp(n, 0, 1);
  }

  function coordsToGtp(x, y, size) {
    if (GoGameCtor && typeof GoGameCtor.coordsToGtp === 'function') {
      try {
        var g = GoGameCtor.coordsToGtp(x, y, size);
        if (g) return String(g).toUpperCase();
      } catch (e) { /* 继续用本地换算 */ }
    }
    if (x < 0 || y < 0 || x >= size || y >= size) return '';
    return LETTERS.charAt(x) + String(size - y);
  }
  function gtpToXY(move, size) {
    if (move === null || move === undefined) return null;
    var s = String(move).trim().toUpperCase();
    if (!s || s === 'PASS') return null;
    if (GoGameCtor && typeof GoGameCtor.gtpToCoords === 'function') {
      try {
        var c = GoGameCtor.gtpToCoords(s, size);
        if (c && Number.isFinite(c.x) && Number.isFinite(c.y)) return { x: c.x, y: c.y };
      } catch (e) { /* 继续用本地换算 */ }
    }
    var m = /^([A-HJ-T])(\d{1,2})$/.exec(s);
    if (!m) return null;
    var x = LETTERS.indexOf(m[1]);
    var y = size - parseInt(m[2], 10);
    if (x < 0 || x >= size || y < 0 || y >= size) return null;
    return { x: x, y: y };
  }

  function normalizeInitialStones(raw, size) {
    var out = [];
    var seen = {};
    if (!Array.isArray(raw)) return out;
    for (var i = 0; i < raw.length; i++) {
      var s = raw[i];
      if (!s || typeof s !== 'object') continue;
      var color = String(s.color || '').toUpperCase();
      if (color !== 'B' && color !== 'W') continue;
      var x = Number(s.x);
      var y = Number(s.y);
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= size || y >= size) continue;
      var key = x + ',' + y;
      if (seen[key]) continue;
      seen[key] = true;
      out.push({ color: color, x: x, y: y });
    }
    return out;
  }

  function normalizeMoveEntry(m, size) {
    if (!m || typeof m !== 'object') return null;
    var color = String(m.color || '').toUpperCase();
    if (color !== 'B' && color !== 'W') return null;
    var raw = m.move === null || m.move === undefined ? '' : String(m.move).trim();
    if (raw && raw.toLowerCase() === 'pass') return { color: color, move: 'pass' };
    if (raw) {
      var c = gtpToXY(raw, size);
      if (c) return { color: color, move: coordsToGtp(c.x, c.y, size), x: c.x, y: c.y };
    }
    var x = Number(m.x);
    var y = Number(m.y);
    if (Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < size && y < size) {
      return { color: color, move: coordsToGtp(x, y, size), x: x, y: y };
    }
    return null;
  }

  function normalizeMoves(raw, size) {
    var out = [];
    if (!Array.isArray(raw)) return out;
    for (var i = 0; i < raw.length; i++) {
      var n = normalizeMoveEntry(raw[i], size);
      if (n) out.push(n);
    }
    return out;
  }

  // ------------------------------------------------------------------ 背景
  function bgSrc() {
    var file = BACKGROUND_FILES[state.backgroundId] || BACKGROUND_FILES['golden-bay'];
    return '../../assets/backgrounds/' + file;
  }
  function bindBgImages() {
    qsa('.study-bg').forEach(function (img) {
      if (img.dataset.bgBound === '1') return;
      img.dataset.bgBound = '1';
      var fallback = '../../assets/backgrounds/golden-bay.png';
      img.addEventListener('error', function () {
        if (img.dataset.bgFb !== '1') {
          img.dataset.bgFb = '1';
          if (img.getAttribute('src') !== fallback) img.src = fallback;
          else img.style.display = 'none';
        } else {
          img.style.display = 'none';
        }
      });
      img.src = img.dataset.bgSrc || bgSrc();
    });
  }
  function applyBackgroundToDom() {
    qsa('.study-bg').forEach(function (img) {
      img.style.display = '';
      img.dataset.bgFb = '';
      img.dataset.bgSrc = bgSrc();
      img.src = bgSrc();
    });
    applyReviewBackground();
  }
  function applyReviewBackground() {
    var img = byId('review-bg');
    if (!img) return;
    var fallback = '../../assets/backgrounds/golden-bay.png';
    img.style.display = '';
    img.dataset.bgFb = '';
    img.onerror = function () {
      if (img.dataset.bgFb !== '1' && img.getAttribute('src') !== fallback) {
        img.dataset.bgFb = '1';
        img.src = fallback;
      } else {
        img.style.display = 'none';
      }
    };
    img.src = bgSrc();
  }
  function applyReviewCharacterImage() {
    var img = byId('review-character-img');
    if (!img) return;
    var stage = byId('review-character-stage');
    var emotion = EMOTIONS[state.charEmotion] ? state.charEmotion : 'welcome';
    if (stage) stage.setAttribute('data-emotion', emotion);
    var dir = FORM_DIR[state.form] || FORM_DIR.q;
    var src = '../../assets/art/' + dir + '/' + EMOTIONS[emotion].file;
    if (img.dataset.currentSrc === src) return;
    img.dataset.currentSrc = src;
    img.classList.remove('art-loaded', 'art-missing');
    img.onload = function () {
      img.classList.add('art-loaded');
      img.classList.remove('art-missing');
      if (stage) stage.classList.remove('img-failed');
    };
    img.onerror = function () {
      img.classList.add('art-missing');
      if (stage) stage.classList.add('img-failed');
    };
    img.src = src;
    if (img.complete && img.naturalWidth > 0) {
      img.classList.add('art-loaded');
      img.classList.remove('art-missing');
    }
  }
  function cleanNickname(value, fallback) {
    var s = String(value === null || value === undefined ? '' : value)
      .replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
    return Array.from(s).slice(0, 12).join('') || fallback;
  }
  function reviewTheme() {
    if (state.themes && state.themes.length) {
      for (var i = 0; i < state.themes.length; i++) if (state.themes[i] && state.themes[i].id === state.themeId) return state.themes[i];
      return state.themes[0];
    }
    return DEFAULT_THEME;
  }
  function defaultReviewNames() {
    var player = state.playerNickname || '你';
    var ai = state.aiNickname || '大肥鱼';
    return state.playerColorSetting === 'W' ? { black: ai, white: player } : { black: player, white: ai };
  }
  function parseNamesFromRecordName(name) {
    var text = String(name || '');
    var m = /\[\s*([^\[\]]{1,24}?)\s*\]\s*(?:vs|VS|Vs|对|対)\s*\[\s*([^\[\]]{1,24}?)\s*\]/.exec(text);
    if (m) return { black: m[1].trim(), white: m[2].trim() };
    m = /^\s*([^\s\[\]]{1,24})\s*(?:vs|VS|Vs|对|対)\s*([^\s\[\]]{1,24})/.exec(text);
    if (m) return { black: m[1].trim(), white: m[2].trim() };
    return null;
  }
  function resolveReviewNames(record) {
    var black = record && typeof record.blackName === 'string' ? record.blackName.trim().slice(0, 24) : '';
    var white = record && typeof record.whiteName === 'string' ? record.whiteName.trim().slice(0, 24) : '';
    var locked = !!(black || white);
    if (!black || !white) {
      var parsed = record ? parseNamesFromRecordName(record.name) : null;
      if (parsed) {
        if (!black) black = parsed.black;
        if (!white) white = parsed.white;
        locked = true;
      }
    }
    var fallback = defaultReviewNames();
    if (!black) black = fallback.black;
    if (!white) white = fallback.white;
    state.blackName = black;
    state.whiteName = white;
    state.reviewNamesLocked = locked;
  }
  function applyReviewFallbackNames() {
    if (state.reviewNamesLocked) return;
    var names = defaultReviewNames();
    state.blackName = names.black;
    state.whiteName = names.white;
  }
  function buildReviewGridSvg(theme, size) {
    var unit = 1000 / (size + 1);
    var start = unit;
    var end = 1000 - unit;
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
      out += '<circle cx="' + (unit * (stars[s][0] + 1)) + '" cy="' + (unit * (stars[s][1] + 1)) + '" r="' + (size >= 19 ? 6.5 : 7.5) + '"/>';
    }
    return '<svg class="study-brd-grid" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true" style="color:' + esc(color) + ';--grid-w:' + width + '">' + out + '</svg>';
  }
  function loadBackgroundPreference() {
    var getSettings = bridgeFn('getSettings');
    if (!getSettings) return;
    try {
      Promise.resolve(getSettings()).then(function (settings) {
        if (!state.active) return;
        var changed = false;
        var themeChanged = false;
        var namesChanged = false;
        var rawId = settings && typeof settings.background === 'string' ? settings.background : '';
        var id = BACKGROUND_FILES[rawId] ? rawId : 'golden-bay';
        if (id !== state.backgroundId) {
          state.backgroundId = id;
          changed = true;
        }
        var form = settings && settings.form === 'mature' ? 'mature' : 'q';
        if (form !== state.form) {
          state.form = form;
          changed = true;
        }
        var themeId = settings && typeof settings.theme === 'string' && settings.theme ? settings.theme : 'classic';
        if (themeId !== state.themeId) {
          state.themeId = themeId;
          changed = true;
          themeChanged = true;
        }
        var playerColorSetting = settings && settings.playerColor === 'W' ? 'W' : 'B';
        if (playerColorSetting !== state.playerColorSetting) {
          state.playerColorSetting = playerColorSetting;
          namesChanged = true;
        }
        var playerNickname = cleanNickname(settings && settings.playerNickname, '你');
        var aiNickname = cleanNickname(settings && settings.aiNickname, '大肥鱼');
        if (playerNickname !== state.playerNickname || aiNickname !== state.aiNickname) {
          state.playerNickname = playerNickname;
          state.aiNickname = aiNickname;
          namesChanged = true;
        }
        if (namesChanged) applyReviewFallbackNames();
        if (changed || namesChanged) {
          applyBackgroundToDom();
          applyReviewCharacterImage();
          if (state.view === 'review') {
            if (themeChanged) {
              try { renderReviewBoard(); } catch (e) { /* ignore */ }
            }
            updateEvalUI();
          }
        }
      }).catch(function () { /* 背景读取失败继续用默认金色海湾 */ });
    } catch (e) { /* ignore */ }
  }
  function loadSoundPreference() {
    var getSettings = bridgeFn('getSettings');
    if (getSettings) {
      try {
        Promise.resolve(getSettings()).then(function (settings) {
          if (!state.active || !settings) return;
          state.sound = settings.sound !== false;
          state.voice = settings.voice !== false;
        }).catch(function () { /* ignore */ });
      } catch (e) { /* ignore */ }
    }
    var getManifests = bridgeFn('getManifests');
    if (getManifests) {
      try {
        Promise.resolve(getManifests()).then(function (bundle) {
          if (!state.active || !bundle) return;
          if (bundle.sounds) {
            state.sounds = bundle.sounds;
            if (window.DafeiyuAudio && typeof window.DafeiyuAudio.preloadManifest === 'function') {
              try { window.DafeiyuAudio.preloadManifest(bundle.sounds); } catch (e) { /* ignore */ }
            }
          }
          if (bundle.themes && Array.isArray(bundle.themes.themes) && bundle.themes.themes.length) {
            state.themes = bundle.themes.themes;
            if (!state.themes.some(function (t) { return t && t.id === state.themeId; })) {
              state.themeId = state.themes[0].id;
            }
            if (state.view === 'review') {
              try { renderReviewBoard(); } catch (e) { /* ignore */ }
            }
          }
        }).catch(function () { /* ignore */ });
      } catch (e) { /* ignore */ }
    }
  }
  function playStudyAudio(file, isVoice) {
    if (!file || !state.sound || (isVoice && !state.voice)) return;
    if (window.DafeiyuAudio && typeof window.DafeiyuAudio.play === 'function') {
      window.DafeiyuAudio.play(file, { voice: !!isVoice, volume: isVoice ? 0.55 : 0.5 });
      return;
    }
    try {
      var audio = new Audio('../../assets/sounds/' + file);
      audio.volume = isVoice ? 0.55 : 0.5;
      var p = audio.play();
      if (p && p.catch) p.catch(function () { /* ignore */ });
    } catch (e) { /* ignore */ }
  }
  function bgHtml(mode) {
    var cls = 'study-bg';
    if (mode === 'records') cls += ' study-bg--dim';
    else if (mode === 'review') cls += ' study-bg--dim study-bg--review';
    return (
      '<div class="study-bg-wrap" aria-hidden="true">' +
      '<img class="' + cls + '" alt="" data-bg-src="' + esc(bgSrc()) + '">' +
      '<div class="study-veil study-veil--' + mode + '"></div>' +
      '</div>'
    );
  }

  // ------------------------------------------------------------------ Toast
  function showToast(text, tone) {
    var el = byId('study-toast');
    if (!el) return;
    el.textContent = String(text === null || text === undefined ? '' : text).slice(0, 180);
    el.dataset.tone = tone || 'info';
    el.classList.add('is-visible');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      state.toastTimer = null;
      var again = byId('study-toast');
      if (again) again.classList.remove('is-visible');
    }, 2400);
  }

  // ------------------------------------------------------------------ 生命周期
  function cleanupPending() {
    cancelAnalysis();
    clearReviewCharTimers();
    closeReviewAnalysis(false);
    clearDeleteConfirmState();
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    state.saveModalOpen = false;
    state.saving = false;
    state.importingReview = false;
    state.importingRecords = false;
    state.renamingId = null;
    state.renamingBusy = false;
    state.favoriteBusyId = null;
    state.exportingId = null;
    state.exportingReview = false;
    state.openingStudy = false;
    state.deletingId = null;
  }

  function deactivate() {
    state.active = false;
    state.session++;
    state.onExit = null;
    state.saveModalOpen = false;
    cleanupPending();
    try {
      document.removeEventListener('keydown', onDocKeydown);
    } catch (e) { /* ignore */ }
  }

  function open(opts) {
    opts = opts || {};
    refreshGoGameCtor();
    deactivate();
    root = document.getElementById('study-root');
    if (!root) return;
    state.active = true;
    state.session++;
    state.onExit = typeof opts.onExit === 'function' ? opts.onExit : null;
    root.hidden = false;
    root.removeAttribute('hidden');
    try {
      document.addEventListener('keydown', onDocKeydown);
    } catch (e) { /* ignore */ }
    loadBackgroundPreference();
    loadSoundPreference();
    var view = opts.reviewRecord && typeof opts.reviewRecord === 'object' ? 'review' : (opts.view === 'records' ? 'records' : opts.view === 'review' ? 'review' : 'menu');
    if (view === 'records') showRecords();
    else if (view === 'review') enterReview(opts.reviewRecord && typeof opts.reviewRecord === 'object' ? opts.reviewRecord : null, 'menu');
    else showMenu();
  }

  function close() {
    deactivate();
  }

  function handleExit() {
    if (!state.active) return;
    var cb = state.onExit;
    var sessionRoot = root;
    deactivate();
    if (typeof cb === 'function') {
      try {
        cb();
      } catch (e) {
        if (sessionRoot) sessionRoot.hidden = true;
      }
    } else if (sessionRoot) {
      sessionRoot.hidden = true;
    }
  }

  function onDocKeydown(ev) {
    if (!state.active) return;
    var target = ev.target;
    var typing = !!(target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable));
    if (state.view === 'review' && (ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && String(ev.key || '').toLowerCase() === 'z') {
      if (typing || state.saveModalOpen) return;
      ev.preventDefault();
      undoReviewMove();
      return;
    }
    if (ev.key === 'Escape') {
      if (state.saveModalOpen) {
        ev.preventDefault();
        closeSaveModal();
        return;
      }
      if (state.view === 'records' && state.renamingId) {
        ev.preventDefault();
        cancelRenameRecord();
        return;
      }
      if (state.view === 'review') {
        var ap = byId('review-analysis-panel');
        if (ap && !ap.hidden) {
          ev.preventDefault();
          closeReviewAnalysis();
          return;
        }
      }
      if (state.view === 'records' && state.deleteConfirmId) {
        ev.preventDefault();
        clearDeleteConfirmState();
        return;
      }
      ev.preventDefault();
      if (state.view === 'review') onReviewBack();
      else handleExit();
    }
  }

  // ------------------------------------------------------------------ 学棋菜单
  function showMenu() {
    cleanupPending();
    state.view = 'menu';
    root.innerHTML =
      '<div class="study-view study-menu" data-view="menu">' +
      bgHtml('menu') +
      '<header class="study-topbar">' +
      '<button id="btn-study-back" class="study-back-btn" type="button" title="返回首页">' + BACK_ICON + '<span>返回</span></button>' +
      '</header>' +
      '<main id="study-menu-view" class="study-menu-main">' +
      '<h1 class="study-hero-title">与大肥鱼复盘</h1>' +
      '<div class="study-menu-rule" aria-hidden="true"></div>' +
      '<button id="btn-study-open" class="study-menu-entry" type="button"><span>打开棋谱</span>' + ARROW_ICON + '</button>' +
      '<button id="btn-study-new" class="study-menu-entry" type="button"><span>新建棋谱</span>' + ARROW_ICON + '</button>' +
      '<input id="study-open-input" type="file" accept=".sgf,.SGF,text/plain" hidden>' +
      '</main>' +
      '<div id="study-toast" class="study-toast" role="status" aria-live="polite"></div>' +
      '</div>';
    bindBgImages();
    var back = byId('btn-study-back');
    if (back) back.addEventListener('click', handleExit);
    var openBtn = byId('btn-study-open');
    var input = byId('study-open-input');
    if (openBtn && input) {
      openBtn.addEventListener('click', function () {
        if (state.openingStudy) return;
        input.click();
      });
      input.addEventListener('change', function () {
        var file = input.files && input.files[0];
        try { input.value = ''; } catch (e) { /* ignore */ }
        if (file) handleStudyOpenFile(file);
      });
    }
    var newBtn = byId('btn-study-new');
    if (newBtn) newBtn.addEventListener('click', function () { enterReview(null, 'menu'); });
  }
  function handleStudyOpenFile(file) {
    if (state.openingStudy) return;
    state.openingStudy = true;
    readFileText(file).then(function (text) {
      var parsed = parseSgfText(text);
      var name = nameFromSgf(parsed, text, file && file.name);
      if (!state.active) return;
      state.openingStudy = false;
      enterReview({
        boardSize: parsed.boardSize, komi: parsed.komi,
        initialStones: parsed.initialStones, moves: parsed.moves,
        name: name, source: 'import',
        blackName: parsed.blackName || '', whiteName: parsed.whiteName || ''
      }, 'menu');
      setReviewStatus('已载入棋谱「' + name + '」：' + parsed.boardSize + ' 路，共 ' + parsed.moves.length + ' 手。', 'ok');
      showToast('已载入棋谱。', 'ok');
    }).catch(function (e) {
      state.openingStudy = false;
      if (!state.active) return;
      showToast('无法载入这份 SGF：' + safeErr(e), 'error');
    });
  }

  // ------------------------------------------------------------------ 我的棋谱
  function recordsHtml() {
    return (
      '<div class="study-view study-records" data-view="records">' +
      bgHtml('records') +
      '<header class="study-topbar study-topbar--records">' +
      '<button id="btn-records-back" class="study-back-btn" type="button" title="返回首页">' + BACK_ICON + '<span>返回</span></button>' +
      '<h1 class="study-topbar-title">我的棋谱</h1>' +
      '<div class="study-topbar-actions">' +
      '<button id="btn-records-import" class="st-btn st-btn--cinnabar" type="button">导入外部棋谱</button>' +
      '<input id="records-sgf-input" type="file" accept=".sgf,.SGF,text/plain" hidden>' +
      '</div>' +
      '</header>' +
      '<main id="study-records-view" class="study-records-main">' +
      '<div class="study-records-layout">' +
      '<aside class="records-sidebar" aria-label="棋谱分类与搜索">' +
      '<div class="records-side-label">棋谱分类</div>' +
      '<nav class="records-filters" role="tablist" aria-label="棋谱分类">' +
      '<button type="button" class="records-filter is-active" data-records-filter="all" role="tab" aria-selected="true"><span class="records-filter-star" aria-hidden="true">册</span><span>全部棋谱</span><small id="records-count-all">0</small></button>' +
      '<button type="button" class="records-filter" data-records-filter="favorites" role="tab" aria-selected="false"><span class="records-filter-star" aria-hidden="true">★</span><span>收藏棋谱</span><small id="records-count-favorites">0</small></button>' +
      '</nav>' +
      '<label class="records-search-box" for="records-search"><span>搜索棋谱</span><input id="records-search" type="search" maxlength="60" autocomplete="off" spellcheck="false" placeholder="名称 / 黑方 / 白方 / 来源"></label>' +
      '<p class="records-side-hint">点棋谱左侧的星标可以收藏；「重命名」可给旧棋谱改名。和「大肥鱼」下完保存的棋谱会自动用「[你]vs[大肥鱼]」格式命名。</p>' +
      '</aside>' +
      '<section class="records-content" aria-label="棋谱列表">' +
      '<div class="records-content-head"><h2 id="records-heading">全部棋谱</h2><p id="records-summary" class="records-summary" role="status" aria-live="polite"></p></div>' +
      '<div id="records-status" class="records-status" role="status" aria-live="polite"></div>' +
      '<div id="records-list" class="records-list"></div>' +
      '</section>' +
      '</div>' +
      '</main>' +
      '<div id="study-toast" class="study-toast" role="status" aria-live="polite"></div>' +
      '</div>'
    );
  }

  function showRecords() {
    cleanupPending();
    state.view = 'records';
    root.innerHTML = recordsHtml();
    bindBgImages();
    var back = byId('btn-records-back');
    if (back) back.addEventListener('click', handleExit);
    var importBtn = byId('btn-records-import');
    var input = byId('records-sgf-input');
    if (importBtn && input) {
      importBtn.addEventListener('click', function () {
        if (state.importingRecords) return;
        input.click();
      });
      input.addEventListener('change', function () {
        var file = input.files && input.files[0];
        try { input.value = ''; } catch (e) { /* ignore */ }
        if (file) handleRecordsImport(file);
      });
    }
    var list = byId('records-list');
    if (list) {
      list.addEventListener('click', onRecordsListClick);
      list.addEventListener('keydown', onRecordsListKeydown);
    }
    var search = byId('records-search');
    if (search) search.addEventListener('input', function () {
      state.recordsQuery = String(search.value || '');
      renderRecordsList();
    });
    qsa('.records-filter').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.recordsFilter = btn.getAttribute('data-records-filter') === 'favorites' ? 'favorites' : 'all';
        state.renamingId = null;
        renderRecordsList();
      });
    });
    loadRecords();
  }

  function setImportButtonsBusy(busy) {
    if (state.view === 'records') {
      var btn = byId('btn-records-import');
      if (btn) {
        btn.disabled = !!busy;
        btn.textContent = busy ? '导入中…' : '导入外部棋谱';
      }
    } else if (state.view === 'review') {
      var rbtn = byId('btn-review-import');
      if (rbtn) {
        rbtn.disabled = !!busy;
        rbtn.textContent = busy ? '导入中…' : '导入 SGF 棋谱';
      }
    }
  }

  function setRecordsStatus(text, cls) {
    var el = byId('records-status');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'records-status' + (cls ? ' is-' + cls : '');
  }

  function loadRecords() {
    if (state.view !== 'records' || !state.active) return;
    var seq = ++state.recordsSeq;
    state.recordsLoading = true;
    state.recordsError = '';
    renderRecordsList();
    var listFn = bridgeFn('listRecords');
    if (!listFn) {
      state.recordsLoading = false;
      state.recordsError = '棋谱服务尚未就绪，请稍后再试。';
      renderRecordsList();
      return;
    }
    Promise.resolve().then(function () { return listFn(); }).then(function (res) {
      if (seq !== state.recordsSeq || state.view !== 'records' || !state.active) return;
      if (res && res.ok === false) throw new Error(res.error ? String(res.error) : '读取棋谱失败');
      var arr = [];
      if (Array.isArray(res)) arr = res;
      else if (res && Array.isArray(res.records)) arr = res.records;
      state.records = arr.filter(function (r) { return r && typeof r === 'object'; });
      state.recordsLoading = false;
      renderRecordsList();
    }).catch(function () {
      if (seq !== state.recordsSeq || state.view !== 'records' || !state.active) return;
      state.recordsLoading = false;
      state.records = [];
      state.recordsError = '读取棋谱失败，请稍后重试。';
      renderRecordsList();
    });
  }

  function recordItemHtml(rec) {
    var id = rec.id === null || rec.id === undefined ? '' : String(rec.id);
    var name = rec.name ? String(rec.name) : '未命名棋谱';
    var size = normalizeBoardSize(rec.boardSize);
    var count = Array.isArray(rec.moves) ? rec.moves.length : 0;
    var source = SOURCE_LABELS[rec.source] ? rec.source : 'review';
    var time = formatDateTime(rec.createdAt) || '—';
    var favorite = rec.favorite === true;
    var renaming = state.renamingId === id && id !== '';
    var nameBlock = renaming
      ? '<div class="record-rename-row"><input class="st-input record-rename-input" type="text" maxlength="60" autocomplete="off" spellcheck="false" value="' + esc(name) + '" aria-label="新棋谱名称"><button type="button" class="record-action record-rename-save" data-record-action="rename-save" data-record-id="' + esc(id) + '">保存</button><button type="button" class="record-action record-rename-cancel" data-record-action="rename-cancel" data-record-id="' + esc(id) + '">取消</button></div>'
      : '<span class="record-name">' + esc(name) + '</span>';
    return (
      '<div class="record-item' + (favorite ? ' is-favorite' : '') + (renaming ? ' is-renaming' : '') + '" data-record-id="' + esc(id) + '" tabindex="' + (renaming ? '-1' : '0') + '" role="button" aria-label="打开棋谱：' + esc(name) + '">' +
      '<button type="button" class="record-star' + (favorite ? ' is-favorite' : '') + '" data-record-action="favorite" data-record-id="' + esc(id) + '" aria-pressed="' + (favorite ? 'true' : 'false') + '" aria-label="' + (favorite ? '取消收藏：' : '收藏棋谱：') + esc(name) + '" title="' + (favorite ? '取消收藏' : '收藏棋谱') + '">' + (favorite ? '★' : '☆') + '</button>' +
      '<div class="record-main">' +
      nameBlock +
      '<span class="record-meta">' +
      '<span class="record-tag record-tag--' + source + '">' + SOURCE_LABELS[source] + '</span>' +
      '<span>' + size + ' 路</span>' +
      '<span class="record-dot" aria-hidden="true">·</span>' +
      '<span>' + count + ' 手</span>' +
      '<span class="record-dot" aria-hidden="true">·</span>' +
      '<span>' + esc(time) + '</span>' +
      '</span>' +
      '</div>' +
      '<div class="record-actions">' +
      (renaming ? '' : '<button type="button" class="record-action record-rename" data-record-action="rename" data-record-id="' + esc(id) + '" aria-label="重命名棋谱：' + esc(name) + '">重命名</button>') +
      '<button type="button" class="record-action record-export" data-record-action="export" data-record-id="' + esc(id) + '" aria-label="导出为 SGF：' + esc(name) + '">导出 SGF</button>' +
      '<button type="button" class="record-delete" data-record-id="' + esc(id) + '" aria-label="删除棋谱：' + esc(name) + '">删除</button>' +
      '</div>' +
      '</div>'
    );
  }

  function recordMatchesQuery(rec, query) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return true;
    var hay = [
      rec.name, rec.blackName, rec.whiteName,
      SOURCE_LABELS[rec.source] || '',
      String(rec.boardSize || '') + '路'
    ].join(' ').toLowerCase();
    return q.split(/\s+/).every(function (part) { return hay.indexOf(part) !== -1; });
  }

  function filteredRecords() {
    return state.records.filter(function (rec) {
      if (state.recordsFilter === 'favorites' && rec.favorite !== true) return false;
      return recordMatchesQuery(rec, state.recordsQuery);
    });
  }

  function updateRecordsSidebar() {
    var all = state.records || [];
    var favCount = all.filter(function (rec) { return rec.favorite === true; }).length;
    var allCount = byId('records-count-all');
    var favCountEl = byId('records-count-favorites');
    if (allCount) allCount.textContent = String(all.length);
    if (favCountEl) favCountEl.textContent = String(favCount);
    qsa('.records-filter').forEach(function (btn) {
      var on = btn.getAttribute('data-records-filter') === (state.recordsFilter === 'favorites' ? 'favorites' : 'all');
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var heading = byId('records-heading');
    if (heading) heading.textContent = state.recordsFilter === 'favorites' ? '收藏棋谱' : '全部棋谱';
    var search = byId('records-search');
    if (search && search.value !== state.recordsQuery) search.value = state.recordsQuery;
  }

  function renderRecordsList() {
    if (state.deleteTimer) {
      clearTimeout(state.deleteTimer);
      state.deleteTimer = null;
    }
    state.deleteConfirmId = null;
    state.deleteConfirmBtn = null;
    var listEl = byId('records-list');
    if (!listEl) return;
    updateRecordsSidebar();
    var summaryEl = byId('records-summary');
    var all = state.records || [];
    var shown = filteredRecords();
    var hasQuery = !!String(state.recordsQuery || '').trim();
    if (summaryEl) {
      if (state.recordsLoading) summaryEl.textContent = '正在读取棋谱…';
      else if (state.recordsError) summaryEl.textContent = '';
      else summaryEl.textContent = (hasQuery ? '找到 ' + shown.length + ' 条 · ' : '') + '共 ' + all.length + ' 条，其中收藏 ' + all.filter(function (rec) { return rec.favorite === true; }).length + ' 条';
    }
    if (state.recordsLoading) {
      listEl.innerHTML = '<div class="records-loading">正在读取棋谱…</div>';
      return;
    }
    if (state.recordsError) {
      listEl.innerHTML =
        '<div class="records-error">' + esc(state.recordsError) +
        ' <button id="btn-records-retry" class="st-btn st-btn--cinnabar st-btn--small" type="button">重新读取</button></div>';
      return;
    }
    if (!all.length) {
      listEl.innerHTML =
        '<div class="records-empty">还没有保存的棋谱。<span class="records-empty-hint">复盘一局，或导入一份 SGF 棋谱。</span></div>';
      return;
    }
    if (!shown.length) {
      listEl.innerHTML = state.recordsFilter === 'favorites' && !hasQuery
        ? '<div class="records-empty">还没有收藏棋谱。<span class="records-empty-hint">点棋谱左侧的 ☆，收藏后就会出现在这里。</span></div>'
        : '<div class="records-empty">没有找到匹配的棋谱。<span class="records-empty-hint">换个关键词试试；搜索会匹配名称、黑方、白方、来源和棋盘路数。</span></div>';
      return;
    }
    listEl.innerHTML = shown.map(recordItemHtml).join('');
    if (state.renamingId) {
      var renameInput = qs('.record-rename-input', listEl);
      if (renameInput) {
        try { renameInput.focus(); renameInput.select(); } catch (e) { /* ignore */ }
      }
    }
  }

  function resetDeleteConfirmButton() {
    var btn = state.deleteConfirmBtn;
    if (btn && btn.isConnected) {
      btn.disabled = false;
      btn.classList.remove('is-confirming');
      btn.textContent = '删除';
      btn.setAttribute('aria-label', '删除');
    }
    state.deleteConfirmId = null;
    state.deleteConfirmBtn = null;
  }

  function clearDeleteConfirmState() {
    if (state.deleteTimer) {
      clearTimeout(state.deleteTimer);
      state.deleteTimer = null;
    }
    if (state.deleteConfirmBtn && state.deleteConfirmId) resetDeleteConfirmButton();
    state.deleteConfirmId = null;
    state.deleteConfirmBtn = null;
  }

  function onRecordsListClick(ev) {
    var target = ev.target;
    if (!target || !target.closest) return;
    var retry = target.closest('#btn-records-retry');
    if (retry) {
      loadRecords();
      return;
    }
    var actionEl = target.closest('[data-record-action]');
    if (actionEl) {
      ev.stopPropagation();
      var action = actionEl.getAttribute('data-record-action');
      var actionId = actionEl.getAttribute('data-record-id') || '';
      if (action === 'favorite') toggleRecordFavorite(actionId);
      else if (action === 'rename') beginRenameRecord(actionId);
      else if (action === 'rename-save') commitRenameRecord(actionId);
      else if (action === 'rename-cancel') cancelRenameRecord();
      else if (action === 'export') exportRecordSgf(actionId);
      return;
    }
    var del = target.closest('.record-delete');
    if (del) {
      ev.stopPropagation();
      handleRecordDeleteClick(del);
      return;
    }
    var item = target.closest('.record-item');
    if (item) openRecordById(item.getAttribute('data-record-id'));
  }

  function onRecordsListKeydown(ev) {
    var target = ev.target;
    if (target && target.classList && target.classList.contains('record-rename-input')) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        commitRenameRecord(target.closest('.record-item') ? target.closest('.record-item').getAttribute('data-record-id') : '');
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        cancelRenameRecord();
      }
      return;
    }
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    if (!target || !target.classList || !target.classList.contains('record-item')) return;
    ev.preventDefault();
    openRecordById(target.getAttribute('data-record-id'));
  }

  function findRecordIndex(id) {
    for (var i = 0; i < state.records.length; i++) {
      if (String(state.records[i].id) === String(id)) return i;
    }
    return -1;
  }

  function replaceRecordInState(saved) {
    if (!saved || saved.id === undefined || saved.id === null) return false;
    var idx = findRecordIndex(saved.id);
    if (idx < 0) return false;
    state.records[idx] = saved;
    return true;
  }

  function beginRenameRecord(id) {
    if (!id || findRecordIndex(id) < 0) {
      setRecordsStatus('这份棋谱缺少编号，无法重命名。', 'error');
      return;
    }
    clearDeleteConfirmState();
    state.renamingId = String(id);
    renderRecordsList();
  }

  function cancelRenameRecord() {
    state.renamingId = null;
    renderRecordsList();
  }

  async function commitRenameRecord(id) {
    if (state.renamingBusy) return;
    var idx = findRecordIndex(id);
    var input = qs('#records-list .record-rename-input');
    if (idx < 0 || !input) return;
    var name = String(input.value || '').replace(/\s+/g, ' ').trim();
    name = Array.from(name).slice(0, 60).join('');
    if (!name) {
      setRecordsStatus('棋谱名称不能为空。', 'error');
      try { input.focus(); } catch (e) { /* ignore */ }
      return;
    }
    var save = bridgeFn('saveRecord');
    if (!save) {
      setRecordsStatus('棋谱服务尚未就绪，请稍后再试。', 'error');
      return;
    }
    state.renamingBusy = true;
    try {
      var res = await save(Object.assign({}, state.records[idx], { name: name }));
      if (state.view !== 'records' || !state.active) return;
      if (!res || res.ok !== true || !res.record) throw new Error((res && res.error) || '重命名失败，请稍后再试。');
      replaceRecordInState(res.record);
      state.renamingId = null;
      state.renamingBusy = false;
      renderRecordsList();
      setRecordsStatus('棋谱已重命名为「' + res.record.name + '」。', 'ok');
      showToast('已重命名棋谱。', 'ok');
    } catch (e) {
      if (state.view !== 'records' || !state.active) return;
      state.renamingBusy = false;
      setRecordsStatus('重命名失败：' + safeErr(e), 'error');
    }
  }

  async function toggleRecordFavorite(id) {
    if (state.favoriteBusyId) return;
    var idx = findRecordIndex(id);
    if (idx < 0) return;
    var rec = state.records[idx];
    var next = !(rec.favorite === true);
    var save = bridgeFn('saveRecord');
    if (!save) {
      setRecordsStatus('棋谱服务尚未就绪，请稍后再试。', 'error');
      return;
    }
    state.favoriteBusyId = String(id);
    try {
      var res = await save(Object.assign({}, rec, { favorite: next }));
      if (state.view !== 'records' || !state.active) return;
      if (!res || res.ok !== true || !res.record) throw new Error((res && res.error) || '收藏失败，请稍后再试。');
      replaceRecordInState(res.record);
      state.favoriteBusyId = null;
      renderRecordsList();
      setRecordsStatus(next ? '已加入收藏。' : '已取消收藏。', 'ok');
    } catch (e) {
      if (state.view !== 'records' || !state.active) return;
      state.favoriteBusyId = null;
      setRecordsStatus('收藏失败：' + safeErr(e), 'error');
      showToast('收藏失败：' + safeErr(e), 'error');
    }
  }

  async function exportRecordSgf(id) {
    if (state.exportingId) return;
    var idx = findRecordIndex(id);
    var exporter = bridgeFn('exportSgf');
    if (idx < 0) return;
    if (!exporter || !window.DafeiyuSgf || typeof window.DafeiyuSgf.toSgf !== 'function') {
      setRecordsStatus('当前环境暂不支持导出 SGF。', 'error');
      return;
    }
    var rec = state.records[idx];
    state.exportingId = String(id);
    try {
      var text = window.DafeiyuSgf.toSgf(rec);
      var res = await exporter({ suggestedName: rec.name || '棋谱', text: text });
      if (state.view !== 'records' || !state.active) return;
      if (!res || res.ok !== true) throw new Error((res && res.error) || '导出失败，请稍后再试。');
      state.exportingId = null;
      if (res.canceled) { setRecordsStatus('已取消导出。', 'ok'); return; }
      setRecordsStatus('已导出 SGF：' + (res.fileName || (rec.name + '.sgf')), 'ok');
      showToast('SGF 已导出。', 'ok');
    } catch (e) {
      if (state.view !== 'records' || !state.active) return;
      state.exportingId = null;
      setRecordsStatus('导出失败：' + safeErr(e), 'error');
      showToast('导出失败：' + safeErr(e), 'error');
    }
  }

  function openRecordById(id) {
    if (id === null || id === undefined || id === '') {
      showToast('这份棋谱缺少编号，无法打开。', 'error');
      return;
    }
    var found = null;
    for (var i = 0; i < state.records.length; i++) {
      if (String(state.records[i].id) === String(id)) {
        found = state.records[i];
        break;
      }
    }
    if (!found) {
      showToast('没有找到这份棋谱，请重新读取列表。', 'error');
      return;
    }
    clearDeleteConfirmState();
    enterReview(found, 'records');
  }

  function handleRecordDeleteClick(btn) {
    var item = btn.closest ? btn.closest('.record-item') : null;
    var id = btn.getAttribute('data-record-id') || (item ? item.getAttribute('data-record-id') : '');
    if (!id) {
      setRecordsStatus('这条棋谱缺少编号，无法删除。', 'error');
      return;
    }
    if (state.deleteConfirmId !== id) {
      if (state.deleteConfirmBtn && state.deleteConfirmBtn !== btn) resetDeleteConfirmButton();
      if (state.deleteTimer) clearTimeout(state.deleteTimer);
      state.deleteConfirmId = id;
      state.deleteConfirmBtn = btn;
      btn.disabled = false;
      btn.textContent = '确认删除';
      btn.classList.add('is-confirming');
      btn.setAttribute('aria-label', '再次点击确认删除');
      state.deleteTimer = setTimeout(function () {
        state.deleteTimer = null;
        if (state.deleteConfirmId === id) resetDeleteConfirmButton();
      }, 3200);
      return;
    }
    // 第二次点击：确认删除
    if (state.deleteTimer) {
      clearTimeout(state.deleteTimer);
      state.deleteTimer = null;
    }
    state.deleteConfirmId = null;
    state.deleteConfirmBtn = null;
    if (state.deletingId) return;
    state.deletingId = id;
    btn.disabled = true;
    btn.classList.remove('is-confirming');
    btn.textContent = '删除中…';
    var del = bridgeFn('deleteRecord');
    (async function () {
      try {
        if (!del) throw new Error('棋谱服务尚未就绪，请稍后再试。');
        var res = await del(id);
        if (state.view !== 'records' || !state.active) return;
        if (!res || res.ok !== true) throw new Error(res && res.error ? String(res.error) : '删除失败，请稍后再试。');
        state.deletingId = null;
        setRecordsStatus('已删除棋谱。', 'ok');
        showToast('已删除棋谱。', 'ok');
        await loadRecords();
      } catch (e) {
        if (state.view !== 'records' || !state.active) return;
        state.deletingId = null;
        if (btn.isConnected) {
          btn.disabled = false;
          btn.textContent = '删除';
          btn.classList.remove('is-confirming');
        }
        setRecordsStatus('删除失败：' + safeErr(e), 'error');
        showToast('删除失败：' + safeErr(e), 'error');
      }
    })();
  }

  async function handleRecordsImport(file) {
    if (state.importingRecords) return;
    state.importingRecords = true;
    setImportButtonsBusy(true);
    setRecordsStatus('正在导入棋谱…');
    try {
      var text = await readFileText(file);
      var parsed = parseSgfText(text);
      var name = nameFromSgf(parsed, text, file && file.name);
      var save = bridgeFn('saveRecord');
      if (!save) throw new Error('棋谱服务尚未就绪，请稍后再试。');
      var record = {
        name: name,
        source: 'import',
        boardSize: parsed.boardSize,
        komi: parsed.komi,
        initialStones: parsed.initialStones,
        moves: parsed.moves,
        blackName: parsed.blackName || '',
        whiteName: parsed.whiteName || ''
      };
      var res = await save(record);
      if (state.view !== 'records' || !state.active) return;
      if (!res || res.ok !== true) throw new Error(res && res.error ? String(res.error) : '保存失败，请稍后再试。');
      state.importingRecords = false;
      setImportButtonsBusy(false);
      setRecordsStatus('已导入棋谱「' + name + '」。', 'ok');
      showToast('已导入到我的棋谱。', 'ok');
      await loadRecords();
    } catch (e) {
      if (state.view !== 'records' || !state.active) return;
      var msg = '导入失败：' + safeErr(e);
      setRecordsStatus(msg, 'error');
      showToast(msg, 'error');
    } finally {
      state.importingRecords = false;
      if (state.view === 'records') setImportButtonsBusy(false);
    }
  }

  // ------------------------------------------------------------------ SGF 与文件
  function readFileText(file) {
    return new Promise(function (resolve, reject) {
      try {
        if (typeof FileReader !== 'undefined') {
          var reader = new FileReader();
          reader.onload = function () { resolve(String(reader.result === null || reader.result === undefined ? '' : reader.result)); };
          reader.onerror = function () { reject(new Error('读取文件失败，请重试。')); };
          reader.readAsText(file, 'UTF-8');
        } else if (file && typeof file.text === 'function') {
          file.text().then(function (t) { resolve(String(t)); }, function () { reject(new Error('读取文件失败，请重试。')); });
        } else {
          reject(new Error('当前环境无法读取文件。'));
        }
      } catch (e) {
        reject(new Error('读取文件失败，请重试。'));
      }
    });
  }

  function extractSgfGn(text) {
    var m = /GN\s*\[((?:\\.|[^\\\]])*)\]/i.exec(String(text || ''));
    if (!m) return '';
    return m[1].replace(/\\(.)/g, '$1').replace(/\s+/g, ' ').trim();
  }

  function fileBaseName(name) {
    var s = String(name || '').split(/[\\/]/).pop();
    s = s.replace(/\.[^.]+$/, '');
    return s.replace(/\s+/g, ' ').trim();
  }

  function parseSgfText(text) {
    var Sgf = window.DafeiyuSgf;
    if (!Sgf || typeof Sgf.parseSgf !== 'function') throw new Error('SGF 解析组件尚未就绪，请稍后再试。');
    var raw;
    try {
      raw = Sgf.parseSgf(String(text === null || text === undefined ? '' : text));
    } catch (e) {
      throw new Error(e && e.message ? String(e.message) : '不是有效的 SGF 棋谱。');
    }
    if (!raw || typeof raw !== 'object') throw new Error('不是有效的 SGF 棋谱。');
    var size = normalizeBoardSize(raw.boardSize);
    return {
      boardSize: size,
      komi: normalizeKomi(raw.komi),
      initialStones: normalizeInitialStones(raw.initialStones, size),
      moves: normalizeMoves(raw.moves, size),
      name: typeof raw.name === 'string' ? raw.name.replace(/\s+/g, ' ').trim() : '',
      blackName: typeof raw.blackName === 'string' ? raw.blackName.replace(/\s+/g, ' ').trim().slice(0, 24) : '',
      whiteName: typeof raw.whiteName === 'string' ? raw.whiteName.replace(/\s+/g, ' ').trim().slice(0, 24) : ''
    };
  }

  function nameFromSgf(parsed, text, fileName) {
    var raw = (parsed && parsed.name) || extractSgfGn(text) || fileBaseName(fileName);
    raw = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!raw) raw = '导入棋谱 ' + formatDateTime(new Date());
    return Array.from(raw).slice(0, 60).join('');
  }

  // ------------------------------------------------------------------ 棋谱复盘：状态与回放
  function reviewHtml() {
    return (
      '<div class="study-view study-review study-game" data-view="review">' +
      '<div class="game-backdrop study-game-backdrop" aria-hidden="true">' +
      '<img id="review-bg" class="game-bg" alt="">' +
      '<div class="game-veil"></div><div class="game-grain"></div>' +
      '</div>' +
      '<main id="study-review-view" class="game-main study-game-main">' +
      '<section class="board-column" aria-label="棋盘与看谱操作">' +
      '<div class="board-head study-review-head">' +
      '<div class="board-head-left">' +
      '<button id="btn-review-back" class="study-game-back" type="button" aria-label="返回上一页" title="返回上一页">' + BACK_ICON + '</button>' +
      '<div class="turn-wrap"><span id="review-move-info" class="turn-status">第 0 / 0 手</span><span id="review-move-detail" class="meta-text">空棋盘</span></div>' +
      '</div>' +
      '<div class="board-tools">' +
      '<button id="btn-review-position" class="btn-tool" type="button" title="形势判断：看当前盘面谁领先多少目"><span id="btn-review-position-text">形势判断</span></button>' +
      '<button id="btn-review-situation" class="btn-tool" type="button" title="局势判断：看双方胜率"><span id="btn-review-situation-text">局势判断</span></button>' +
      '<span class="tool-rule" aria-hidden="true"></span>' +
      '<span id="review-meta-size" class="meta-text">19 路</span><span class="meta-dot" aria-hidden="true">·</span><span id="review-meta-komi" class="meta-text">黑贴 7.5 目</span>' +
      '</div>' +
      '</div>' +
      '<div id="review-analysis-panel" class="analysis-panel study-analysis-panel" role="region" aria-live="polite" hidden>' +
      '<div class="analysis-head"><h3 id="review-analysis-title">形势判断</h3><button id="review-analysis-close" type="button" aria-label="关闭判断结果" title="关闭">×</button></div>' +
      '<p id="review-analysis-body" class="analysis-body"></p>' +
      '<p id="review-analysis-territory" class="analysis-territory" hidden></p>' +
      '<p id="review-analysis-note" class="analysis-note"></p>' +
      '</div>' +
      '<div class="board-shell">' +
      '<div class="board-frame study-board-frame">' +
      '<span class="frame-inlay frame-inlay--tl" aria-hidden="true"></span><span class="frame-inlay frame-inlay--br" aria-hidden="true"></span>' +
      '<div id="review-board" class="review-board" data-size="19" role="grid" aria-label="19 路棋盘"></div>' +
      '</div>' +
      '</div>' +
      '<div class="board-foot study-review-foot">' +
      '<section class="review-eval study-review-eval" aria-label="胜率">' +
      '<div class="review-eval-row">' +
      '<span id="review-winrate-black" class="review-wr review-wr--black">黑 --%</span>' +
      '<span id="review-eval-status" class="review-eval-status" role="status" aria-live="polite">等待分析</span>' +
      '<span id="review-winrate-white" class="review-wr review-wr--white">白 --%</span>' +
      '</div>' +
      '<div class="review-winrate-bar" role="img" aria-label="正在等待分析">' +
      '<div id="review-winrate-fill-black" class="review-winrate-fill-black"></div>' +
      '</div>' +
      '<div class="review-eval-foot">' +
      '<span id="review-eval-lead" class="review-eval-lead"></span>' +
      '<span id="review-eval-meta" class="review-eval-meta"></span>' +
      '</div>' +
      '</section>' +
      '</div>' +
      '</section>' +
      '<aside class="side-column study-side-column" aria-label="大肥鱼与看谱操作">' +
      '<section class="character-stage study-character-stage" id="review-character-stage" data-emotion="welcome" role="button" tabindex="0" aria-label="大肥鱼">' +
      '<div class="stage-top"><div class="stage-name"><span class="stage-seal" aria-hidden="true">鱼</span><strong>大肥鱼</strong></div></div>' +
      '<div class="character-wrap"><div class="character-fallback" aria-hidden="true"><span>鱼</span><small>大肥鱼</small></div><img id="review-character-img" class="character-img" alt="大肥鱼" draggable="false"></div>' +
      '<div id="review-speech-bubble" class="speech-bubble paper-slip study-speech-bubble" aria-live="polite" hidden><span class="speech-quote" aria-hidden="true">“</span><p id="review-speech-text">……</p></div>' +
      '</section>' +
      '<section class="review-side study-review-scroll" aria-label="看谱操作与候选点">' +
      '<section class="review-panel study-review-filebar">' +
      '<div class="study-review-title-row"><span id="review-record-name" class="review-record-name"></span><span id="review-save-state" class="review-save-state" role="status" aria-live="polite"></span></div>' +
      '<div class="review-file-actions">' +
      '<button id="btn-review-save" class="st-btn st-btn--cinnabar study-review-save-btn" type="button">保存到我的棋谱</button>' +
      '<button id="btn-review-export-sgf" class="st-btn st-btn--paper" type="button">导出为 SGF</button>' +
      '</div>' +
      '</section>' +
      '<section class="review-panel">' +
      '<div class="review-nav-row">' +
      '<button id="btn-review-first" class="st-btn st-btn--paper st-btn--small" type="button">首手</button>' +
      '<button id="btn-review-prev" class="st-btn st-btn--paper st-btn--small" type="button">上一手</button>' +
      '<button id="btn-review-next" class="st-btn st-btn--paper st-btn--small" type="button">下一手</button>' +
      '<button id="btn-review-last" class="st-btn st-btn--paper st-btn--small" type="button">末手</button>' +
      '</div>' +
      '<div class="review-edit-row">' +
      '<button id="btn-review-undo" class="st-btn st-btn--paper st-btn--small" type="button">撤销一手</button>' +
      '<button id="btn-review-clear" class="st-btn st-btn--paper st-btn--small" type="button">清空棋盘</button>' +
      '</div>' +
      '<p id="review-status" class="review-status" role="status" aria-live="polite"></p>' +
      '</section>' +
      '<section class="review-panel">' +
      '<div class="review-cand-head"><h2 class="review-panel-title">候选点</h2><span id="review-cand-total" class="review-cand-persp">行棋方胜率</span></div>' +
      '<div class="review-cand-columns" aria-hidden="true"><span></span><span>落点</span><span>胜率</span><span>计算次数</span></div>' +
      '<ol id="review-candidates" class="review-candidates"><li class="review-cand-empty">等待分析。</li></ol>' +
      '</section>' +
      '</section>' +
      '</aside>' +
      '</main>' +
      '<div id="review-save-modal" class="st-modal" role="dialog" aria-modal="true" aria-labelledby="review-save-title" hidden>' +
      '<div class="st-modal-card" role="document">' +
      '<div class="st-modal-head"><h2 id="review-save-title" class="st-modal-title">保存到我的棋谱</h2>' +
      '<button id="btn-review-save-close" class="st-modal-close" type="button" aria-label="关闭" title="关闭">×</button></div>' +
      '<label class="st-field-label" for="review-save-name">棋谱名称</label>' +
      '<input id="review-save-name" class="st-input" type="text" maxlength="60" autocomplete="off" spellcheck="false" placeholder="给这盘棋起个名字">' +
      '<p id="review-save-error" class="st-form-error" role="alert"></p>' +
      '<div class="st-modal-actions">' +
      '<button id="btn-review-save-cancel" class="st-btn st-btn--paper" type="button">取消</button>' +
      '<button id="btn-review-save-confirm" class="st-btn st-btn--cinnabar" type="button">保存</button>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div id="study-toast" class="study-toast" role="status" aria-live="polite"></div>' +
      '</div>'
    );
  }

  function enterReview(record, origin) {
    cleanupPending();
    state.view = 'review';
    state.reviewOrigin = origin === 'records' ? 'records' : 'menu';
    state.saveModalOpen = false;
    state.saving = false;
    state.importingReview = false;

    if (record && typeof record === 'object') {
      var size = normalizeBoardSize(record.boardSize);
      state.boardSize = size;
      state.komi = normalizeKomi(record.komi);
      state.initialStones = normalizeInitialStones(record.initialStones, size);
      state.moves = normalizeMoves(record.moves, size);
      state.viewIndex = state.moves.length;
      state.name = typeof record.name === 'string' && record.name.trim() ? record.name.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
      state.originSource = SOURCE_LABELS[record.source] ? record.source : 'review';
      state.recordId = record.id === null || record.id === undefined ? null : record.id;
    } else {
      state.boardSize = 19;
      state.komi = 7.5;
      state.initialStones = [];
      state.moves = [];
      state.viewIndex = 0;
      state.name = '';
      state.originSource = 'review';
      state.recordId = null;
    }
    resolveReviewNames(record && typeof record === 'object' ? record : null);
    state.dirty = false;
    state.savedStamp = false;
    state.game = null;
    state.replayFailedAt = -1;
    state.manualSeq++;
    state.manualBusy = false;
    state.manualType = null;
    state.ownership = null;
    state.ownershipStdev = null;
    state.charEmotion = 'welcome';
    state.charLastLine = '';
    state.analysis = { status: 'idle', candidates: [], blackWinrate: null, blackLead: null, currentPlayer: null, error: '', visits: 0 };

    root.innerHTML = reviewHtml();
    bindBgImages();
    applyReviewBackground();
    applyReviewCharacterImage();
    bindReviewEvents();
    rebuildGame();
    updateReviewHeader();
    updateMoveInfo();
    updateNavButtons();
    renderReviewBoard();
    updateEvalUI();
    updateCandidatesUI();
    updateReviewAnalysisButtons();
    scheduleAnalyze();
    if (!GoGameCtor) {
      setReviewStatus('规则引擎尚未就绪，暂时无法落子复盘。', 'error');
    } else if (state.replayFailedAt >= 0) {
      setReviewStatus('棋谱回放在第 ' + (state.replayFailedAt + 1) + ' 手中断，后面的手数暂时无法显示。', 'error');
    }
  }

  // ------------------------------------------------------------------ 学棋：大肥鱼互动（同首页）
  function clearReviewCharTimers() {
    if (state.charBubbleTimer) { clearTimeout(state.charBubbleTimer); state.charBubbleTimer = null; }
    if (state.charBubbleHideTimer) { clearTimeout(state.charBubbleHideTimer); state.charBubbleHideTimer = null; }
    if (state.charBounceTimer) { clearTimeout(state.charBounceTimer); state.charBounceTimer = null; }
  }
  function hideReviewSpeech() {
    clearReviewCharTimers();
    var b = byId('review-speech-bubble');
    if (b) { b.classList.remove('is-visible'); b.hidden = true; }
    var img = byId('review-character-img');
    if (img) img.classList.remove('is-pressed', 'is-bouncing');
  }
  function showReviewSpeech(line) {
    var b = byId('review-speech-bubble');
    if (!b) return;
    if (state.charBubbleTimer) { clearTimeout(state.charBubbleTimer); state.charBubbleTimer = null; }
    if (state.charBubbleHideTimer) { clearTimeout(state.charBubbleHideTimer); state.charBubbleHideTimer = null; }
    var txt = byId('review-speech-text');
    if (txt) txt.textContent = line;
    b.hidden = false;
    b.classList.remove('is-visible');
    requestAnimationFrame(function () { if (b && !b.hidden) b.classList.add('is-visible'); });
    state.charBubbleTimer = setTimeout(function () {
      state.charBubbleTimer = null;
      b.classList.remove('is-visible');
      state.charBubbleHideTimer = setTimeout(function () {
        state.charBubbleHideTimer = null;
        b.hidden = true;
      }, 260);
    }, 3600);
  }
  function onReviewCharacterClick() {
    if (!state.active || state.view !== 'review') return;
    var img = byId('review-character-img');
    var idx = Math.floor(Math.random() * TITLE_EMOTIONS.length);
    var emotion = TITLE_EMOTIONS[idx] || 'happy';
    if (emotion === state.charEmotion) emotion = TITLE_EMOTIONS[(idx + 1) % TITLE_EMOTIONS.length];
    state.charEmotion = emotion;
    applyReviewCharacterImage();
    if (img) {
      img.classList.remove('is-bouncing');
      void img.offsetWidth;
      img.classList.add('is-bouncing');
      if (state.charBounceTimer) clearTimeout(state.charBounceTimer);
      state.charBounceTimer = setTimeout(function () {
        state.charBounceTimer = null;
        img.classList.remove('is-bouncing');
      }, 560);
    }
    var lineIdx = Math.floor(Math.random() * TITLE_LINES.length);
    var line = TITLE_LINES[lineIdx] || TITLE_LINES[0];
    if (line === state.charLastLine) line = TITLE_LINES[(lineIdx + 1) % TITLE_LINES.length];
    state.charLastLine = line;
    showReviewSpeech(line);
    var effects = state.sounds && state.sounds.effects;
    if (effects && effects.uiOption) playStudyAudio(effects.uiOption, false);
    var voiceSet = state.sounds && (state.form === 'mature' ? (state.sounds.voicesMature || state.sounds.voices) : (state.sounds.voices || state.sounds.voicesMature));
    var voices = voiceSet;
    var vkey = emotion === 'welcome' ? 'greeting' : emotion;
    var vlist = voices && voices[vkey];
    if (Array.isArray(vlist) && vlist.length) playStudyAudio(vlist[Math.floor(Math.random() * vlist.length)], true);
  }
  function bindReviewCharacter() {
    var stage = byId('review-character-stage');
    var img = byId('review-character-img');
    if (!stage) return;
    stage.addEventListener('pointerdown', function (ev) {
      if (ev.type === 'pointerdown' && ev.button !== 0) return;
      if (img) img.classList.add('is-pressed');
      try { if (stage.setPointerCapture && ev.pointerId !== undefined) stage.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    });
    var release = function () { if (img) img.classList.remove('is-pressed'); };
    stage.addEventListener('pointerup', release);
    stage.addEventListener('pointercancel', release);
    stage.addEventListener('pointerleave', release);
    stage.addEventListener('click', function () { onReviewCharacterClick(); });
    stage.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onReviewCharacterClick(); }
    });
  }

  // ------------------------------------------------------------------ 学棋：形势/局势判断小窗
  function updateReviewAnalysisButtons() {
    var pos = byId('btn-review-position');
    var sit = byId('btn-review-situation');
    var hasGame = !!state.game;
    var posActive = state.manualType === 'position';
    var sitActive = state.manualType === 'situation';
    // 判断中也可以再次点击同一按钮关闭，或点击另一按钮切换。
    if (pos) { pos.disabled = !hasGame; pos.classList.toggle('is-active', posActive); pos.setAttribute('aria-pressed', posActive ? 'true' : 'false'); }
    if (sit) { sit.disabled = !hasGame; sit.classList.toggle('is-active', sitActive); sit.setAttribute('aria-pressed', sitActive ? 'true' : 'false'); }
    var posText = byId('btn-review-position-text');
    if (posText) posText.textContent = state.manualBusy && posActive ? '判断中…' : '形势判断';
    var sitText = byId('btn-review-situation-text');
    if (sitText) sitText.textContent = state.manualBusy && sitActive ? '判断中…' : '局势判断';
  }
  function closeReviewAnalysis(renderBoard) {
    state.manualSeq++;
    state.manualBusy = false;
    state.manualType = null;
    state.ownership = null;
    state.ownershipStdev = null;
    state.estimateResult = null;
    var panel = byId('review-analysis-panel');
    if (panel) panel.hidden = true;
    var terr = byId('review-analysis-territory');
    if (terr) { terr.hidden = true; terr.textContent = ''; }
    var body = byId('review-analysis-body'); if (body) body.innerHTML = '';
    var note = byId('review-analysis-note'); if (note) note.innerHTML = '';
    updateReviewAnalysisButtons();
    if (renderBoard !== false && state.active && state.view === 'review') {
      try { renderReviewBoard(); } catch (e) { /* ignore */ }
    }
  }
  function ensureReviewAnalysisPlacement(force) {
    var panel = byId('review-analysis-panel');
    if (!panel) return;
    if (!state.manualPos || force) {
      var w = Math.min(306, window.innerWidth - 24);
      state.manualPos = { left: Math.max(12, window.innerWidth - w - 20), top: 92 };
    }
    var pw = panel.offsetWidth || 306;
    var ph = panel.offsetHeight || 150;
    var pad = 8;
    var topPad = 46;
    var left = Math.max(pad, Math.min(Math.max(pad, window.innerWidth - pw - pad), state.manualPos.left));
    var top = Math.max(topPad, Math.min(Math.max(topPad, window.innerHeight - ph - pad), state.manualPos.top));
    state.manualPos = { left: Math.round(left), top: Math.round(top) };
    panel.style.left = state.manualPos.left + 'px';
    panel.style.top = state.manualPos.top + 'px';
    panel.style.right = 'auto';
  }
  function bindReviewAnalysisDrag() {
    var head = qs('#review-analysis-panel .analysis-head');
    var panel = byId('review-analysis-panel');
    if (!head || !panel) return;
    var drag = null;
    head.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0) return;
      if (ev.target && ev.target.closest && ev.target.closest('#review-analysis-close')) return;
      var r = panel.getBoundingClientRect();
      drag = { px: ev.clientX, py: ev.clientY, left: r.left, top: r.top };
      try { head.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      ev.preventDefault();
    });
    head.addEventListener('pointermove', function (ev) {
      if (!drag) return;
      var pw = panel.offsetWidth || 306;
      var ph = panel.offsetHeight || 150;
      var pad = 8;
      var left = Math.max(pad, Math.min(Math.max(pad, window.innerWidth - pw - pad), drag.left + (ev.clientX - drag.px)));
      var top = Math.max(46, Math.min(Math.max(46, window.innerHeight - ph - pad), drag.top + (ev.clientY - drag.py)));
      state.manualPos = { left: Math.round(left), top: Math.round(top) };
      panel.style.left = state.manualPos.left + 'px';
      panel.style.top = state.manualPos.top + 'px';
      panel.style.right = 'auto';
    });
    var end = function () { drag = null; };
    head.addEventListener('pointerup', end);
    head.addEventListener('pointercancel', end);
  }
  function reviewBoardHasStones(g) {
    if (!g || !Array.isArray(g.board)) return false;
    for (var y = 0; y < g.size; y++) for (var x = 0; x < g.size; x++) if (g.board[y][x] !== 0) return true;
    return false;
  }
  // v0.7.2 审核修订 6：按用户要求恢复之前的小窗界面（宣纸色/标题栏/×/两行正文/小字说明），
  // 仅保留 LizzieYzy Next 形势判断的“效果”（规则、数值、实心方块）；不再有橄榄绿大窗/表格/额外按钮。
  function reviewSetEstimateLoading() {
    var title = byId('review-analysis-title'); if (title) title.textContent = '形势判断';
    var body = byId('review-analysis-body'); if (body) body.textContent = '正在判断…';
    var terr = byId('review-analysis-territory'); if (terr) { terr.hidden = true; terr.textContent = ''; }
    var note = byId('review-analysis-note'); if (note) note.textContent = 'KataGo 正在看这盘棋……';
  }
  function reviewSetEstimateError(message) {
    var body = byId('review-analysis-body'); if (body) body.textContent = '暂时判断不了：' + (message || '引擎没有回应');
    var terr = byId('review-analysis-territory'); if (terr) { terr.hidden = true; terr.textContent = ''; }
    var note = byId('review-analysis-note'); if (note) note.textContent = '可以稍后再试一次。';
  }
  function reviewApplyEstimatePanel(result, g, cp) {
    var title = byId('review-analysis-title'); if (title) title.textContent = '形势判断';
    var body = byId('review-analysis-body'); if (body) body.textContent = window.DafeiyuEstimate.leadText(result);
    var terr = byId('review-analysis-territory'); if (terr) { terr.hidden = false; terr.innerHTML = window.DafeiyuEstimate.rowsHtml(result); }
    var note = byId('review-analysis-note');
    var turnName = cp === 'W' ? '白棋' : '黑棋';
    if (note) note.textContent = 'LizzieYzy Next 同款形势判断（阈值 0.4 · 四邻过滤 · 死子归对方）· ' + g.size + ' 路 · 当前轮到' + turnName + ' · 盘面领先不含贴目；实心方块=归属地/对方死子（实时估算，仅供参考）';
    state.estimateResult = result;
    ensureReviewAnalysisPlacement(false);
  }
  function reviewRunEstimate(g, rawOwnership, cp) {
    var E = window.DafeiyuEstimate;
    if (!E) return null;
    var result = E.evaluate({
      board: g.board, size: g.size, ownership: rawOwnership || [],
      currentPlayer: cp || g.turn, captures: g.captures || {}, area: false
    });
    state.ownership = rawOwnership || null;
    reviewApplyEstimatePanel(result, g, cp || g.turn);
    try { renderReviewBoard(); } catch (e) { /* ignore */ }
    return result;
  }
  function requestReviewAnalysis(type) {
    if (!state.active || state.view !== 'review' || !state.game) return;
    var panel = byId('review-analysis-panel');
    var isOpen = !!(panel && !panel.hidden);
    // 再次点击已打开的同类型按钮 = 关闭；判断中也可关闭（取消本次结果）。
    if (isOpen && state.manualType === type) { closeReviewAnalysis(); return; }
    var g = state.game;
    var seq = ++state.manualSeq;
    var viewIndex = state.viewIndex;
    state.manualBusy = true;
    state.manualType = type;
    state.ownership = null;
    state.ownershipStdev = null;
    state.estimateResult = null;
    if (panel) { panel.hidden = false; ensureReviewAnalysisPlacement(false); }
    var title = byId('review-analysis-title');
    var body = byId('review-analysis-body');
    var terr = byId('review-analysis-territory');
    var note = byId('review-analysis-note');
    if (title) title.textContent = type === 'position' ? '形势判断' : '局势判断';
    if (body) body.textContent = '正在判断…';
    if (terr) { terr.hidden = true; terr.textContent = ''; }
    if (note) note.textContent = 'KataGo 正在看这盘棋……';
    updateReviewAnalysisButtons();
    try { renderReviewBoard(); } catch (e) { /* ignore */ }
    if (type === 'position' && !reviewBoardHasStones(g)) {
      // LizzieYzy Next 的空盘形势判断：无归属点 → 全 0，不画方块。
      state.manualBusy = false;
      reviewRunEstimate(g, [], g.turn);
      ensureReviewAnalysisPlacement(false);
      updateReviewAnalysisButtons();
      return;
    }
    var analyze = bridgeFn('analyze');
    if (!analyze) {
      state.manualBusy = false;
      if (type === 'position') reviewSetEstimateError('引擎没有回应');
      else {
        if (body) body.textContent = '暂时判断不了：引擎没有回应';
        if (note) note.textContent = '可以稍后再试一次。';
      }
      updateReviewAnalysisButtons();
      return;
    }
    var req = {
      boardSize: state.boardSize, moves: currentMovesForAnalyze(), komi: state.komi,
      maxVisits: type === 'position' ? 260 : 120, includeOwnership: type === 'position'
    };
    var initGtp = currentInitialStonesGtp();
    if (Array.isArray(initGtp) && initGtp.length) req.initialStones = initGtp;
    Promise.resolve().then(function () { return analyze(req); }).then(function (res) {
      if (!state.active || state.view !== 'review' || state.manualSeq !== seq || state.viewIndex !== viewIndex || state.game !== g || state.manualType !== type || state.manualBusy !== true) return;
      state.manualBusy = false;
      if (!res || res.ok !== true || !res.root) {
        if (type === 'position') reviewSetEstimateError((res && res.error) || '引擎没有回应');
        else {
          if (body) body.textContent = '暂时判断不了：' + ((res && res.error) || '引擎没有回应');
          if (note) note.textContent = '可以稍后再试一次。';
        }
        updateReviewAnalysisButtons();
        return;
      }
      var rootInfo = res.root;
      var cp = rootInfo.currentPlayer === 'B' || rootInfo.currentPlayer === 'W' ? rootInfo.currentPlayer : ((g.turn === 'B' || g.turn === 'W') ? g.turn : 'B');
      var wrRaw = normalizeWinrate(rootInfo.winrate);
      if (wrRaw === null) wrRaw = 0.5;
      var blackWinrate = cp === 'B' ? wrRaw : 1 - wrRaw;
      if (type === 'position') {
        var ownRaw = Array.isArray(res.ownership) && res.ownership.length === state.boardSize * state.boardSize ? res.ownership : null;
        if (!ownRaw) {
          reviewSetEstimateError('引擎没有返回归属图');
          updateReviewAnalysisButtons();
          return;
        }
        reviewRunEstimate(g, ownRaw, cp);
      } else {
        var bp = Math.max(0, Math.min(100, Math.round(blackWinrate * 100)));
        var wp = 100 - bp;
        if (body) body.textContent = '黑棋胜率 ' + bp + '% · 白棋胜率 ' + wp + '%';
        if (terr) { terr.hidden = true; terr.textContent = ''; }
        state.ownership = null;
        state.ownershipStdev = null;
        state.estimateResult = null;
        if (note) note.textContent = 'KataGo 胜率判断 · ' + state.boardSize + ' 路（估算，仅供参考）';
        try { renderReviewBoard(); } catch (e2) { /* ignore */ }
      }
      ensureReviewAnalysisPlacement(false);
      updateReviewAnalysisButtons();
    }).catch(function (err) {
      if (!state.active || state.view !== 'review' || state.manualSeq !== seq || state.manualType !== type) return;
      state.manualBusy = false;
      if (type === 'position') reviewSetEstimateError(safeErr(err));
      else {
        if (body) body.textContent = '暂时判断不了：' + safeErr(err);
        if (note) note.textContent = '可以稍后再试一次。';
      }
      updateReviewAnalysisButtons();
    });
  }

  function bindReviewEvents() {
    var back = byId('btn-review-back');
    if (back) back.addEventListener('click', onReviewBack);
    var saveBtn = byId('btn-review-save');
    if (saveBtn) saveBtn.addEventListener('click', openSaveModal);
    bindClick('btn-review-export-sgf', exportReviewSgf);
    bindClick('btn-review-position', function () { requestReviewAnalysis('position'); });
    bindClick('btn-review-situation', function () { requestReviewAnalysis('situation'); });
    bindClick('review-analysis-close', function () { closeReviewAnalysis(); });
    bindReviewAnalysisDrag();
    bindReviewCharacter();
    bindClick('btn-review-first', function () { navigateReview('first'); });
    bindClick('btn-review-prev', function () { navigateReview('prev'); });
    bindClick('btn-review-next', function () { navigateReview('next'); });
    bindClick('btn-review-last', function () { navigateReview('last'); });
    bindClick('btn-review-undo', undoReviewMove);
    bindClick('btn-review-clear', clearReviewBoard);
    var board = byId('review-board');
    if (board) {
      board.addEventListener('click', function (ev) {
        var target = ev.target;
        var point = target && target.closest ? target.closest('.review-point') : null;
        if (!point) return;
        playReviewAt(Number(point.getAttribute('data-x')), Number(point.getAttribute('data-y')));
      });
      // v0.7.2：复盘棋盘支持鼠标滚轮切手——向上滚上一手，向下滚下一手。
      board.addEventListener('wheel', function (ev) {
        if (state.view !== 'review' || state.saveModalOpen) return;
        var dy = Number(ev.deltaY) || 0;
        var dx = Number(ev.deltaX) || 0;
        if (!dy || Math.abs(dx) > Math.abs(dy)) return;
        ev.preventDefault();
        var now = Date.now();
        if (now - (state.reviewWheelAt || 0) < 140) return;
        state.reviewWheelAt = now;
        navigateReview(dy > 0 ? 'next' : 'prev');
      }, { passive: false });
    }
    bindClick('btn-review-save-cancel', closeSaveModal);
    bindClick('btn-review-save-close', closeSaveModal);
    bindClick('btn-review-save-confirm', confirmSaveReview);
    var nameInput = byId('review-save-name');
    if (nameInput) {
      nameInput.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          confirmSaveReview();
        }
      });
    }
    var modal = byId('review-save-modal');
    if (modal) {
      modal.addEventListener('mousedown', function (ev) {
        if (ev.target === modal) closeSaveModal();
      });
    }
  }

  function bindClick(id, fn) {
    var el = byId(id);
    if (el) el.addEventListener('click', fn);
  }

  function onReviewBack() {
    if (state.view !== 'review') return;
    cancelAnalysis();
    clearDeleteConfirmState();
    state.saveModalOpen = false;
    if (state.reviewOrigin === 'records') showRecords();
    else showMenu();
  }

  function rebuildGame() {
    if (!GoGameCtor) {
      state.game = null;
      state.replayFailedAt = -1;
      return;
    }
    var game;
    try {
      game = new GoGameCtor({ size: state.boardSize, komi: state.komi, rules: 'chinese', initialStones: state.initialStones });
    } catch (e) {
      state.game = null;
      state.replayFailedAt = 0;
      return;
    }
    var failedAt = -1;
    var total = Math.min(state.viewIndex, state.moves.length);
    for (var i = 0; i < total; i++) {
      var m = state.moves[i];
      var res;
      if (m.color !== game.turn) {
        failedAt = i;
        break;
      }
      if (m.move === 'pass') res = game.pass();
      else {
        var c = gtpToXY(m.move, state.boardSize);
        res = c ? game.play(c.x, c.y) : { ok: false };
      }
      if (!res || res.ok !== true) {
        failedAt = i;
        break;
      }
    }
    state.game = game;
    state.replayFailedAt = failedAt;
  }

  function currentMovesForAnalyze() {
    var g = state.game;
    if (!g) return [];
    var arr;
    try {
      if (typeof g.gtpMoves === 'function') arr = g.gtpMoves();
      else if (Array.isArray(g.history)) arr = g.history.map(function (h) { return [h.color, h.move]; });
      else arr = state.moves.slice(0, state.viewIndex).map(function (m) { return [m.color, m.move]; });
    } catch (e) {
      arr = state.moves.slice(0, state.viewIndex).map(function (m) { return [m.color, m.move]; });
    }
    if (!Array.isArray(arr)) return [];
    return arr.map(function (p) {
      var color = String(p && p[0] ? p[0] : '').toUpperCase();
      var mv = p && p[1] !== null && p[1] !== undefined ? String(p[1]).trim() : '';
      return [color === 'W' ? 'W' : 'B', mv.toLowerCase() === 'pass' ? 'pass' : mv.toUpperCase()];
    });
  }

  function currentInitialStonesGtp() {
    var g = state.game;
    if (g && typeof g.initialStonesGtp === 'function') {
      try {
        var arr = g.initialStonesGtp();
        if (Array.isArray(arr)) return arr;
      } catch (e) { /* fallthrough */ }
    }
    return state.initialStones.map(function (s) { return [s.color, coordsToGtp(s.x, s.y, state.boardSize)]; });
  }

  function setReviewStatus(text, cls) {
    var el = byId('review-status');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'review-status' + (cls ? ' is-' + cls : '');
  }

  function updateReviewHeader() {
    var nameEl = byId('review-record-name');
    if (nameEl) {
      nameEl.textContent = state.name ? state.name : '未命名棋谱';
      nameEl.title = state.name ? state.name : '尚未保存的棋谱';
    }
    var savedEl = byId('review-save-state');
    if (savedEl) savedEl.textContent = state.savedStamp && !state.dirty ? '已保存' : '';
    var sizeEl = byId('review-meta-size');
    if (sizeEl) sizeEl.textContent = state.boardSize + ' 路';
    var komiEl = byId('review-meta-komi');
    if (komiEl) komiEl.textContent = '黑贴 ' + state.komi + ' 目';
  }

  function updateMoveInfo() {
    var info = byId('review-move-info');
    var detail = byId('review-move-detail');
    var total = state.moves.length;
    var idx = state.viewIndex;
    if (info) info.textContent = '第 ' + idx + ' / ' + total + ' 手';
    if (detail) {
      var text;
      if (state.replayFailedAt >= 0) text = '回放中断';
      else if (idx <= 0) text = state.initialStones.length ? '初始摆子 · ' + state.initialStones.length + ' 子' : '空棋盘';
      else {
        var last = state.moves[idx - 1];
        text = last ? (last.color === 'B' ? '黑' : '白') + ' ' + (last.move === 'pass' ? '停一手' : last.move) : '';
      }
      detail.textContent = text;
    }
  }

  function updateNavButtons() {
    var total = state.moves.length;
    var idx = state.viewIndex;
    setDisabled('btn-review-first', idx <= 0);
    setDisabled('btn-review-prev', idx <= 0);
    setDisabled('btn-review-next', idx >= total);
    setDisabled('btn-review-last', idx >= total);
    setDisabled('btn-review-undo', idx <= 0);
    setDisabled('btn-review-clear', !(state.moves.length > 0 || state.initialStones.length > 0));
  }

  function setDisabled(id, disabled) {
    var el = byId(id);
    if (el) el.disabled = !!disabled;
  }

  function afterReviewBoardChange() {
    state.dirty = true;
    state.savedStamp = false;
    closeReviewAnalysis(false);
    rebuildGame();
    updateReviewHeader();
    updateMoveInfo();
    updateNavButtons();
    scheduleAnalyze();
    updateReviewAnalysisButtons();
    if (state.replayFailedAt >= 0) {
      setReviewStatus('棋谱回放在第 ' + (state.replayFailedAt + 1) + ' 手中断，后面的手数暂时无法显示。', 'error');
    }
  }

  function playReviewStoneSound(color, capturedCount) {
    var effects = state.sounds && state.sounds.effects;
    var stoneFile = color === 'W'
      ? ((effects && effects.stoneWhite) || 'stone-white.wav')
      : ((effects && effects.stoneBlack) || 'stone-black.wav');
    playStudyAudio(stoneFile, false);
    var boardEl = byId('review-board');
    if (boardEl) boardEl.dataset.lastSound = stoneFile;
    if (capturedCount > 0) {
      var capFile = (effects && effects.capture) || 'capture.wav';
      setTimeout(function () { playStudyAudio(capFile, false); }, 70);
    }
  }
  function playReviewAt(x, y) {
    if (state.view !== 'review' || !state.game) {
      setReviewStatus('棋盘尚未就绪，请稍后再试。', 'error');
      return;
    }
    if (!Number.isInteger(x) || !Number.isInteger(y)) return;
    var size = state.boardSize;
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    var g = state.game;
    if (g.board && g.board[y] && g.board[y][x] !== 0) {
      setReviewStatus('这里已经有棋子。', 'error');
      return;
    }
    var res = null;
    try {
      res = g.play(x, y);
    } catch (e) {
      res = null;
    }
    if (!res || res.ok !== true) {
      var why = res && res.message ? String(res.message) : '';
      if (!why && typeof g.whyIllegal === 'function') {
        try { why = g.whyIllegal(x, y) || ''; } catch (e2) { why = ''; }
      }
      setReviewStatus('这里不能落子' + (why ? '：' + why : '。'), 'error');
      return;
    }
    var entry = { color: res.color === 'W' ? 'W' : 'B', move: coordsToGtp(x, y, size), x: x, y: y };
    playReviewStoneSound(entry.color, Array.isArray(res.captured) ? res.captured.length : 0);
    state.moves = state.moves.slice(0, state.viewIndex).concat([entry]);
    state.viewIndex = state.moves.length;
    setReviewStatus('');
    afterReviewBoardChange();
  }

  function navigateReview(kind) {
    var total = state.moves.length;
    var next = state.viewIndex;
    if (kind === 'prev') next = Math.max(0, state.viewIndex - 1);
    else if (kind === 'next') next = Math.min(total, state.viewIndex + 1);
    else if (kind === 'first') next = 0;
    else if (kind === 'last') next = total;
    if (next === state.viewIndex) return;
    state.viewIndex = next;
    var navMove = next > 0 ? state.moves[next - 1] : null;
    state.savedStamp = false;
    closeReviewAnalysis(false);
    setReviewStatus('');
    rebuildGame();
    updateReviewHeader();
    updateMoveInfo();
    updateNavButtons();
    scheduleAnalyze();
    updateReviewAnalysisButtons();
    if (state.replayFailedAt >= 0) setReviewStatus('棋谱回放在第 ' + (state.replayFailedAt + 1) + ' 手中断，后面的手数暂时无法显示。', 'error');
    if (navMove && navMove.move !== 'pass' && (navMove.color === 'B' || navMove.color === 'W')) {
      playReviewStoneSound(navMove.color, 0);
    }
  }

  function undoReviewMove() {
    if (state.viewIndex <= 0) return;
    state.moves = state.moves.slice(0, state.viewIndex - 1);
    state.viewIndex = state.moves.length;
    setReviewStatus('');
    afterReviewBoardChange();
  }

  function clearReviewBoard() {
    if (!(state.moves.length > 0 || state.initialStones.length > 0)) return;
    state.moves = [];
    state.initialStones = [];
    state.komi = 7.5;
    state.viewIndex = 0;
    state.name = '';
    state.originSource = 'review';
    state.recordId = null;
    setReviewStatus('');
    afterReviewBoardChange();
    if (state.replayFailedAt < 0) setReviewStatus('已清空棋盘。', 'ok');
  }

  function newReviewBoard(size) {
    size = normalizeBoardSize(size);
    state.boardSize = size;
    state.komi = 7.5;
    state.initialStones = [];
    state.moves = [];
    state.viewIndex = 0;
    state.name = '';
    state.originSource = 'review';
    state.recordId = null;
    setReviewStatus('');
    afterReviewBoardChange();
    if (state.replayFailedAt < 0) setReviewStatus('已新建 ' + size + ' 路棋盘。', 'ok');
  }

  async function handleReviewImport(file) {
    if (state.importingReview) return;
    state.importingReview = true;
    setImportButtonsBusy(true);
    try {
      var text = await readFileText(file);
      var parsed = parseSgfText(text);
      var name = nameFromSgf(parsed, text, file && file.name);
      if (state.view !== 'review' || !state.active) return;
      state.boardSize = parsed.boardSize;
      state.komi = parsed.komi;
      state.initialStones = parsed.initialStones;
      state.moves = parsed.moves;
      state.viewIndex = state.moves.length;
      state.name = name;
      state.originSource = 'import';
      state.recordId = null;
      state.dirty = false;
      state.savedStamp = false;
      setReviewStatus('');
      afterReviewBoardChange();
      if (state.replayFailedAt < 0) {
        setReviewStatus('已载入棋谱「' + name + '」：' + state.boardSize + ' 路，共 ' + state.moves.length + ' 手。', 'ok');
      }
      showToast('已载入棋谱。', 'ok');
    } catch (e) {
      if (state.view !== 'review' || !state.active) return;
      var msg = '无法载入这份 SGF：' + safeErr(e);
      setReviewStatus(msg, 'error');
      showToast('导入失败：' + safeErr(e), 'error');
    } finally {
      state.importingReview = false;
      if (state.view === 'review') setImportButtonsBusy(false);
    }
  }

  // ------------------------------------------------------------------ 复盘：渲染
  // 候选深浅：在本次候选内按胜率由低到高映射为 0.36 → 0.92 的透明度，
  // 胜率越高颜色越深；胜率接近时也能一眼看出深浅差别。
  function candidateAlphaFor(wr, minWr, maxWr) {
    var lo = Number(minWr);
    var hi = Number(maxWr);
    var v = clamp(Number(wr) || 0, 0, 1);
    var frac = hi > lo ? clamp((v - lo) / (hi - lo), 0, 1) : 0.5;
    return 0.36 + 0.56 * frac;
  }
  function candidateColor(alpha) {
    return 'rgba(' + CANDIDATE_RGB + ', ' + clamp(Number(alpha) || 0.6, 0.18, 0.94).toFixed(3) + ')';
  }
  function leadText(lead) {
    var v = Number(lead);
    if (!Number.isFinite(v)) return '';
    if (Math.abs(v) < 0.05) return '双方持平';
    return (v > 0 ? '黑' : '白') + '领先 ' + Math.abs(v).toFixed(1) + ' 目';
  }

  function renderReviewBoard() {
    var boardEl = byId('review-board');
    if (!boardEl) return;
    var size = state.boardSize;
    var g = state.game;
    var m = 1 / (size + 1);
    var cellPct = m * 100;
    boardEl.dataset.size = String(size);
    boardEl.setAttribute('aria-label', size + ' 路棋盘');
    boardEl.style.setProperty('--review-cell', cellPct + '%');
    var theme = reviewTheme();
    boardEl.dataset.theme = theme.id || 'classic';
    boardEl.dataset.themeKind = theme.kind || 'svg';
    boardEl.style.setProperty('--review-stone-b', 'url("' + (theme.blackStone || DEFAULT_THEME.blackStone) + '")');
    boardEl.style.setProperty('--review-stone-w', 'url("' + (theme.whiteStone || DEFAULT_THEME.whiteStone) + '")');
    boardEl.style.setProperty('--review-line-color', theme.lineColor || '#3a2a1a');
    boardEl.style.backgroundColor = theme.backgroundColor || '#e6b877';
    var gridSvg = '';
    if (theme.kind === 'svg') {
      var svg = (theme.boards && (theme.boards[String(size)] || theme.boards[size])) || BOARD_ART[size] || BOARD_ART[19];
      boardEl.style.backgroundImage = 'url("' + svg + '"), linear-gradient(135deg, #d9a45f 0%, #f3cc86 48%, #dba660 100%)';
    } else {
      var boardSrc = theme.board || '';
      boardEl.style.backgroundImage = 'url("' + boardSrc + '"), linear-gradient(135deg, #d9a45f 0%, #f3cc86 48%, #dba660 100%)';
      gridSvg = buildReviewGridSvg(theme, size);
    }

    var cols = LETTERS.slice(0, size);
    var labels = '';
    for (var i = 0; i < size; i++) {
      var pos = ((i + 1) * m * 100).toFixed(4);
      var mid = (m * 50).toFixed(4);
      labels += '<span class="study-coord" style="left:' + pos + '%;top:' + mid + '%">' + cols.charAt(i) + '</span>';
      labels += '<span class="study-coord" style="left:' + mid + '%;top:' + pos + '%">' + String(size - i) + '</span>';
    }

    var lastKey = null;
    if (g && Array.isArray(g.history) && g.history.length) {
      var lh = g.history[g.history.length - 1];
      if (lh && lh.move !== 'pass') {
        if (Number.isFinite(lh.x) && Number.isFinite(lh.y)) lastKey = lh.x + ',' + lh.y;
        else {
          var lc = gtpToXY(lh.move, size);
          if (lc) lastKey = lc.x + ',' + lc.y;
        }
      }
    }

    var candMap = {};
    if (state.analysis && state.analysis.status === 'ok' && Array.isArray(state.analysis.candidates)) {
      for (var c = 0; c < state.analysis.candidates.length; c++) {
        var cand = state.analysis.candidates[c];
        candMap[cand.x + ',' + cand.y] = cand;
      }
    }

    var html = gridSvg + '<div class="study-brd-labels" aria-hidden="true">' + labels + '</div><div class="study-brd-points">';
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var v = g && g.board && g.board[y] ? g.board[y][x] : 0;
        var color = v === 1 ? 'B' : v === 2 ? 'W' : '';
        var gtp = coordsToGtp(x, y, size);
        var key = x + ',' + y;
        var mark = candMap[key];
        // LizzieYzy Next 风格的形势判断：在「归属地/对方死子」点画实心方块（盖在棋子上层）。
        // 不透明、无阈值外的自有小点；结果来自 go-estimate.js（与对局页同一套规则）。
        var estVal = 0;
        if (state.estimateResult && Array.isArray(state.estimateResult.render) && state.estimateResult.render.length === size * size) {
          estVal = Number(state.estimateResult.render[y * size + x]) || 0;
        }
        var left = ((x + 1) * m * 100).toFixed(4);
        var top = ((y + 1) * m * 100).toFixed(4);
        var cls = 'review-point' + (color ? ' has-stone' : '') + (lastKey === key ? ' last-move' : '');
        var aria = gtp + '，' + (color === 'B' ? '黑子' : color === 'W' ? '白子' : '空位')
          + (mark ? '，候选落点 ' + esc(mark.move) + '，胜率 ' + (mark.winrate * 100).toFixed(1) + '%，计算 ' + mark.visits + ' 次' : '');
        html += '<button type="button" class="' + cls + '" data-x="' + x + '" data-y="' + y + '" role="gridcell" style="left:' + left + '%;top:' + top + '%" aria-label="' + aria + '">';
        if (color) html += '<span class="review-stone review-stone--' + (color === 'B' ? 'b' : 'w') + '" aria-hidden="true"></span>';
        if (estVal) html += '<span class="review-estimate-square review-estimate-square--' + (estVal > 0 ? 'b' : 'w') + '" aria-hidden="true" data-x="' + x + '" data-y="' + y + '" data-side="' + (estVal > 0 ? 'b' : 'w') + '"></span>';
        if (mark) {
          var markAlpha = mark.alpha === null || mark.alpha === undefined ? candidateAlphaFor(mark.winrate, 0, 1) : mark.alpha;
          html += '<span class="review-candidate" aria-hidden="true" data-rank="' + mark.rank + '" data-move="' + esc(mark.move) + '" data-x="' + x + '" data-y="' + y + '" data-winrate="' + mark.winrate.toFixed(4) + '" data-visits="' + mark.visits + '" style="background-color:' + candidateColor(markAlpha) + '" title="候选 ' + esc(mark.move) + ' · 胜率 ' + (mark.winrate * 100).toFixed(1) + '% · 计算 ' + mark.visits + ' 次">' + Math.round(mark.winrate * 100) + '%</span>';
        }
        html += '</button>';
      }
    }
    html += '</div>';
    boardEl.innerHTML = html;
  }

  function reviewWinrateLabel(side, value, name) {
    return side + ' ' + value + (name ? '（' + name + '）' : '');
  }
  function updateEvalUI() {
    var evalEl = qs('.review-eval');
    var blackEl = byId('review-winrate-black');
    var whiteEl = byId('review-winrate-white');
    var statusEl = byId('review-eval-status');
    var leadEl = byId('review-eval-lead');
    var metaEl = byId('review-eval-meta');
    var barEl = qs('.review-winrate-bar');
    var fillEl = byId('review-winrate-fill-black');
    if (!blackEl || !whiteEl || !fillEl) return;
    var a = state.analysis || { status: 'idle' };
    if (evalEl) evalEl.classList.remove('is-loading', 'is-ok', 'is-error');

    if (a.status === 'ok' && a.blackWinrate !== null && a.blackWinrate !== undefined) {
      var bp = clamp(Math.round(a.blackWinrate * 100), 0, 100);
      var wp = 100 - bp;
      blackEl.textContent = reviewWinrateLabel('黑', bp + '%', state.blackName);
      whiteEl.textContent = reviewWinrateLabel('白', wp + '%', state.whiteName);
      fillEl.style.width = bp + '%';
      if (statusEl) statusEl.textContent = '分析完成';
      if (leadEl) leadEl.textContent = leadText(a.blackLead);
      var who = a.currentPlayer === 'B' ? '黑方' : a.currentPlayer === 'W' ? '白方' : '';
      if (metaEl) metaEl.textContent = (who ? who + '行棋 · ' : '') + '第 ' + state.viewIndex + ' 手 · 总计算 ' + formatCount(a.visits || 0) + ' 次';
      if (barEl) barEl.setAttribute('aria-label', '黑棋胜率 ' + bp + '%，白棋胜率 ' + wp + '%');
      if (evalEl) evalEl.classList.add('is-ok');
    } else if (a.status === 'error') {
      blackEl.textContent = reviewWinrateLabel('黑', '--%', state.blackName);
      whiteEl.textContent = reviewWinrateLabel('白', '--%', state.whiteName);
      fillEl.style.width = '50%';
      if (statusEl) statusEl.textContent = '分析不可用';
      if (leadEl) leadEl.textContent = a.error || '引擎未响应';
      if (metaEl) metaEl.textContent = '可以继续摆子，稍后再看';
      if (barEl) barEl.setAttribute('aria-label', '胜率暂不可用');
      if (evalEl) evalEl.classList.add('is-error');
    } else if (a.status === 'loading') {
      blackEl.textContent = reviewWinrateLabel('黑', '--%', state.blackName);
      whiteEl.textContent = reviewWinrateLabel('白', '--%', state.whiteName);
      fillEl.style.width = '50%';
      if (statusEl) statusEl.textContent = '分析中…';
      if (leadEl) leadEl.textContent = '';
      if (metaEl) metaEl.textContent = '第 ' + state.viewIndex + ' 手 · 等待引擎';
      if (barEl) barEl.setAttribute('aria-label', '正在分析胜率');
      if (evalEl) evalEl.classList.add('is-loading');
    } else {
      blackEl.textContent = reviewWinrateLabel('黑', '--%', state.blackName);
      whiteEl.textContent = reviewWinrateLabel('白', '--%', state.whiteName);
      fillEl.style.width = '50%';
      if (statusEl) statusEl.textContent = '等待分析';
      if (leadEl) leadEl.textContent = '';
      if (metaEl) metaEl.textContent = '';
      if (barEl) barEl.setAttribute('aria-label', '正在等待分析');
      if (evalEl) evalEl.classList.add('is-loading');
    }
  }

  function updateCandidatesUI() {
    var listEl = byId('review-candidates');
    if (!listEl) return;
    var a = state.analysis || { status: 'idle' };
    if (a.status === 'loading') {
      listEl.innerHTML = '<li class="review-cand-empty">分析中…</li>';
      var loadingTotal = byId('review-cand-total'); if (loadingTotal) loadingTotal.textContent = '行棋方胜率';
      return;
    }
    if (a.status === 'error') {
      listEl.innerHTML = '<li class="review-cand-empty">分析不可用</li>';
      var errTotal = byId('review-cand-total'); if (errTotal) errTotal.textContent = '行棋方胜率';
      return;
    }
    if (a.status !== 'ok') {
      listEl.innerHTML = '<li class="review-cand-empty">等待分析。</li>';
      var idleTotal = byId('review-cand-total'); if (idleTotal) idleTotal.textContent = '行棋方胜率';
      return;
    }
    if (!Array.isArray(a.candidates) || !a.candidates.length) {
      listEl.innerHTML = '<li class="review-cand-empty">当前没有可用的候选点。</li>';
      return;
    }
    var html = '';
    var totalEl = byId('review-cand-total');
    if (totalEl) totalEl.textContent = '行棋方胜率 · 本轮总计算 ' + formatCount(a.visits || 0) + ' 次';
    for (var i = 0; i < a.candidates.length; i++) {
      var c = a.candidates[i];
      var pct = (clamp(c.winrate, 0, 1) * 100).toFixed(1);
      html +=
        '<li class="review-candidate-row" data-rank="' + c.rank + '" data-move="' + esc(c.move) + '" data-winrate="' + c.winrate.toFixed(4) + '" data-visits="' + c.visits + '">' +
        '<span class="review-cand-dot" style="background-color:' + candidateColor(c.alpha) + '" aria-hidden="true"></span>' +
        '<span class="review-cand-move">' + esc(c.move) + '</span>' +
        '<span class="review-cand-wr">' + pct + '%</span>' +
        '<span class="review-cand-visits">' + formatCount(c.visits) + ' 次</span>' +
        '</li>';
    }
    listEl.innerHTML = html;
  }

  // ------------------------------------------------------------------ 复盘：KataGo 分析
  function cancelAnalysis() {
    state.analysisSeq++;
    if (state.analysisTimer) {
      clearTimeout(state.analysisTimer);
      state.analysisTimer = null;
    }
  }

  function friendlyAnalyzeError(message) {
    var m = String(message === null || message === undefined ? '' : message).replace(/\s+/g, ' ').trim();
    if (/未连接|not\s*connected|unavailable|no\s+analyze/i.test(m)) return '引擎未连接';
    return '引擎未响应';
  }

  function finishAnalyzeError(seq, message) {
    if (!state.active || state.view !== 'review' || seq !== state.analysisSeq) return;
    state.analysis = {
      status: 'error',
      seq: seq,
      candidates: [],
      blackWinrate: null,
      blackLead: null,
      currentPlayer: null,
      visits: 0,
      error: friendlyAnalyzeError(message)
    };
    renderReviewBoard();
    updateEvalUI();
    updateCandidatesUI();
  }

  function scheduleAnalyze() {
    if (!state.active || state.view !== 'review') return;
    var seq = ++state.analysisSeq;
    if (state.analysisTimer) {
      clearTimeout(state.analysisTimer);
      state.analysisTimer = null;
    }
    state.analysis = { status: 'loading', seq: seq, candidates: [], blackWinrate: null, blackLead: null, currentPlayer: null, visits: 0, error: '' };
    renderReviewBoard();
    updateEvalUI();
    updateCandidatesUI();
    state.analysisTimer = setTimeout(function () {
      state.analysisTimer = null;
      runAnalyzeRequest(seq);
    }, ANALYZE_DEBOUNCE_MS);
  }

  function runAnalyzeRequest(seq) {
    if (!state.active || state.view !== 'review' || seq !== state.analysisSeq) return;
    var analyze = bridgeFn('analyze');
    if (!analyze) {
      finishAnalyzeError(seq, '引擎未连接');
      return;
    }
    if (!state.game) {
      finishAnalyzeError(seq, '棋盘尚未就绪');
      return;
    }
    var req = {
      boardSize: state.boardSize,
      moves: currentMovesForAnalyze(),
      komi: state.komi,
      maxVisits: 80
    };
    var initGtp = currentInitialStonesGtp();
    if (Array.isArray(initGtp) && initGtp.length) req.initialStones = initGtp;

    var settled = false;
    var timedOut = false;
    var timer = setTimeout(function () {
      if (settled) return;
      timedOut = true;
      finishAnalyzeError(seq, '引擎未响应');
    }, ANALYZE_TIMEOUT_MS);

    function settle(fn) {
      if (timedOut) return;
      settled = true;
      clearTimeout(timer);
      fn();
    }

    var promise;
    try {
      promise = analyze(req);
    } catch (e) {
      clearTimeout(timer);
      if (!timedOut) finishAnalyzeError(seq, safeErr(e));
      return;
    }
    Promise.resolve(promise).then(function (res) {
      if (timedOut) return;
      settle(function () {
        if (!state.active || state.view !== 'review' || seq !== state.analysisSeq) return;
        if (!res || res.ok !== true) {
          finishAnalyzeError(seq, res && res.error ? String(res.error) : '引擎未响应');
          return;
        }
        applyAnalyzeResult(seq, res);
      });
    }, function (err) {
      if (timedOut) return;
      settle(function () {
        if (!state.active || state.view !== 'review' || seq !== state.analysisSeq) return;
        finishAnalyzeError(seq, safeErr(err));
      });
    });
  }

  function applyAnalyzeResult(seq, res) {
    var g = state.game;
    var rootInfo = res && res.root && typeof res.root === 'object' ? res.root : null;
    if (!rootInfo) {
      finishAnalyzeError(seq, '引擎未响应');
      return;
    }
    var cp = rootInfo.currentPlayer === 'B' || rootInfo.currentPlayer === 'W' ? rootInfo.currentPlayer : (g && (g.turn === 'B' || g.turn === 'W') ? g.turn : 'B');
    var wrRaw = normalizeWinrate(rootInfo.winrate);
    if (wrRaw === null) wrRaw = 0.5;
    var blackWinrate = clamp(cp === 'B' ? wrRaw : 1 - wrRaw, 0, 1);
    var leadRaw = rootInfo.scoreLead === null || rootInfo.scoreLead === undefined || rootInfo.scoreLead === '' ? NaN : Number(rootInfo.scoreLead);
    var lead = Number.isFinite(leadRaw) ? leadRaw : null;
    var blackLead = lead === null ? null : (cp === 'B' ? lead : -lead);
    var visitsRaw = Number(rootInfo.visits);
    var visits = Number.isFinite(visitsRaw) ? Math.max(0, Math.round(visitsRaw)) : 0;
    var candidates = buildCandidates(res.moves, g, cp, wrRaw);
    state.analysis = {
      status: 'ok',
      seq: seq,
      candidates: candidates,
      blackWinrate: blackWinrate,
      blackLead: blackLead,
      currentPlayer: cp,
      visits: visits,
      error: ''
    };
    renderReviewBoard();
    updateEvalUI();
    updateCandidatesUI();
  }

  function buildCandidates(rawMoves, game, currentPlayer, rootWr) {
    var size = state.boardSize;
    var list = [];
    if (!Array.isArray(rawMoves)) return list;
    var seen = {};
    for (var i = 0; i < rawMoves.length; i++) {
      var m = rawMoves[i];
      if (!m || typeof m !== 'object') continue;
      var token = typeof m.move === 'string' ? m.move.trim() : '';
      if (!token || token.toLowerCase() === 'pass') continue;
      var c = gtpToXY(token, size);
      if (!c) continue;
      if (game && game.board && game.board[c.y] && game.board[c.y][c.x] !== 0) continue;
      var key = c.x + ',' + c.y;
      if (seen[key]) continue;
      if (game && currentPlayer === game.turn && typeof game.legal === 'function') {
        var legal = false;
        try { legal = game.legal(c.x, c.y); } catch (e) { legal = false; }
        if (!legal) continue;
      }
      seen[key] = true;
      var wr = normalizeWinrate(m.winrate);
      if (wr === null) wr = rootWr;
      var visitsNum = Number(m.visits);
      var orderNum = Number(m.order);
      list.push({
        move: coordsToGtp(c.x, c.y, size),
        x: c.x,
        y: c.y,
        winrate: clamp(wr === null ? 0.5 : wr, 0, 1),
        visits: Number.isFinite(visitsNum) ? Math.max(0, Math.round(visitsNum)) : 0,
        order: Number.isFinite(orderNum) ? orderNum : i
      });
    }
    list.sort(function (a, b) {
      // v0.7.2 修订：按胜率从高到低列出每个候选点；计算次数（visits）单列展示，不再把“优先级/序号”当主信息。
      return (b.winrate - a.winrate) || (b.visits - a.visits) || (a.order - b.order);
    });
    list = list.slice(0, MAX_CANDIDATES);
    var minWr = 1;
    var maxWr = 0;
    for (var j = 0; j < list.length; j++) {
      if (list[j].winrate < minWr) minWr = list[j].winrate;
      if (list[j].winrate > maxWr) maxWr = list[j].winrate;
    }
    for (var k = 0; k < list.length; k++) {
      list[k].rank = k + 1;
      list[k].alpha = candidateAlphaFor(list[k].winrate, minWr, maxWr);
    }
    return list;
  }

  // ------------------------------------------------------------------ 保存到我的棋谱
  function defaultReviewName() {
    var base = state.name && state.name.trim() ? state.name.trim() : '复盘 ' + formatDateTime(new Date());
    return Array.from(base.replace(/\s+/g, ' ')).slice(0, 60).join('');
  }

  function buildReviewRecord(name) {
    var moves = state.moves.map(function (m) {
      var o = { color: m.color === 'W' ? 'W' : 'B', move: m.move === 'pass' ? 'pass' : String(m.move).toUpperCase() };
      if (o.move !== 'pass' && Number.isInteger(m.x) && Number.isInteger(m.y)) {
        o.x = m.x;
        o.y = m.y;
      }
      return o;
    });
    var initials = state.initialStones.map(function (s) { return { color: s.color, x: s.x, y: s.y }; });
    var record = {
      name: name,
      source: SOURCE_LABELS[state.originSource] ? state.originSource : 'review',
      boardSize: state.boardSize,
      komi: state.komi,
      initialStones: initials,
      moves: moves,
      blackName: state.blackName || '',
      whiteName: state.whiteName || ''
    };
    // 从「我的棋谱」打开或刚保存过的复盘继续修改后再次保存，更新原记录而不是新建重复条目；
    // 清空/新建/导入会清掉 recordId，因此那些情况仍会新建记录。
    if (typeof state.recordId === 'string' && state.recordId) record.id = state.recordId;
    return record;
  }

  function openSaveModal() {
    if (state.view !== 'review') return;
    var modal = byId('review-save-modal');
    if (!modal) return;
    var input = byId('review-save-name');
    var err = byId('review-save-error');
    if (err) err.textContent = '';
    if (input) input.value = defaultReviewName();
    state.saveModalOpen = true;
    modal.hidden = false;
    try {
      if (input) {
        input.focus();
        input.select();
      }
    } catch (e) { /* ignore */ }
  }

  function closeSaveModal() {
    var modal = byId('review-save-modal');
    if (modal) modal.hidden = true;
    state.saveModalOpen = false;
    var btn = byId('btn-review-save');
    if (btn && state.view === 'review') {
      try { btn.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }

  async function confirmSaveReview() {
    if (state.view !== 'review' || state.saving) return;
    var input = byId('review-save-name');
    var errEl = byId('review-save-error');
    var btn = byId('btn-review-save-confirm');
    if (!input) return;
    var name = String(input.value || '').replace(/\s+/g, ' ').trim();
    if (!name) {
      if (errEl) errEl.textContent = '请填写棋谱名称。';
      try { input.focus(); } catch (e) { /* ignore */ }
      return;
    }
    name = Array.from(name).slice(0, 60).join('');
    var save = bridgeFn('saveRecord');
    if (!save) {
      if (errEl) errEl.textContent = '棋谱服务尚未就绪，请稍后再试。';
      return;
    }
    var record = buildReviewRecord(name);
    state.saving = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = '保存中…';
    }
    if (errEl) errEl.textContent = '';
    try {
      var res = await save(record);
      if (state.view !== 'review' || !state.active) return;
      if (!res || res.ok !== true) throw new Error(res && res.error ? String(res.error) : '保存失败，请稍后再试。');
      state.name = name;
      state.dirty = false;
      state.savedStamp = true;
      if (res.record && res.record.id !== null && res.record.id !== undefined) state.recordId = res.record.id;
      updateReviewHeader();
      closeSaveModal();
      setReviewStatus('已保存棋谱「' + name + '」。', 'ok');
      showToast('已保存到我的棋谱。', 'ok');
    } catch (e) {
      if (state.view === 'review' && errEl) errEl.textContent = '保存失败：' + safeErr(e);
    } finally {
      state.saving = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = '保存';
      }
    }
  }

  // ------------------------------------------------------------------ 导出当前复盘为 SGF
  async function exportReviewSgf() {
    if (state.view !== 'review' || !state.active || state.exportingReview) return;
    var exporter = bridgeFn('exportSgf');
    var btn = byId('btn-review-export-sgf');
    if (!exporter || !window.DafeiyuSgf || typeof window.DafeiyuSgf.toSgf !== 'function') {
      setReviewStatus('当前环境暂不支持导出 SGF。', 'error');
      return;
    }
    state.exportingReview = true;
    if (btn) { btn.disabled = true; btn.textContent = '导出中…'; }
    try {
      var name = defaultReviewName();
      var record = buildReviewRecord(name);
      var text = window.DafeiyuSgf.toSgf(record);
      var res = await exporter({ suggestedName: name, text: text });
      if (state.view !== 'review' || !state.active) return;
      if (!res || res.ok !== true) throw new Error((res && res.error) || '导出失败，请稍后再试。');
      if (res.canceled) { setReviewStatus('已取消导出。', 'ok'); return; }
      setReviewStatus('已导出 SGF：' + (res.fileName || (name + '.sgf')), 'ok');
      showToast('SGF 已导出。', 'ok');
    } catch (e) {
      if (state.view !== 'review' || !state.active) return;
      setReviewStatus('导出失败：' + safeErr(e), 'error');
      showToast('导出失败：' + safeErr(e), 'error');
    } finally {
      state.exportingReview = false;
      if (btn && state.view === 'review' && btn.isConnected) { btn.disabled = false; btn.textContent = '导出为 SGF'; }
    }
  }

  // ------------------------------------------------------------------ 导出
  window.DafeiyuStudy = {
    open: open,
    close: close
  };
})();

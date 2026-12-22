/*! 大肥鱼GO v0.5 渲染进程（经典脚本，无外网依赖） */
(function () {
  'use strict';

  const GoGame = window.DafeiyuGoRules && window.DafeiyuGoRules.GoGame;
  const ART_BASE = '../../assets/art/';
  const SOUND_BASE = '../../assets/sounds/';
  const BG_BASE = '../../assets/backgrounds/';
  const LOGO_SRC = '../../assets/icons/logo-face.png';
  const KEY_PAGE = 'https://platform.deepseek.com/api_keys';
  const GITHUB_REPO_URL = 'https://github.com/huangkaile22-prog/DaFeiYuGO';
  const FORM_DIR = { q: '02_Q版', mature: '03_成熟版' };
  const AI_DELAY = {
    instant: { label: '即时', minMs: 0, maxMs: 0 },
    human: { label: '人类', minMs: 1000, maxMs: 5000 },
    long: { label: '长考', minMs: 3000, maxMs: 10000 },
  };
  const EMOTIONS = {
    welcome: { label: '迎接', file: '01_迎接.png' },
    happy: { label: '高兴', file: '02_高兴.png' },
    smirk: { label: '偷笑', file: '03_偷笑.png' },
    coquettish: { label: '撒娇', file: '04_撒娇.png' },
    thinking: { label: '思考', file: '05_思考.png' },
    surprised: { label: '惊讶', file: '06_惊讶.png' },
    pout: { label: '鼓脸', file: '07_鼓脸.png' },
    holding: { label: '执子', file: '08_执子.png' },
  };
  const EMOTION_FALLBACK = { player_good: 'surprised', player_blunder: 'smirk', ai_good: 'happy', ai_blunder: 'coquettish', player_pass: 'thinking', greeting: 'welcome', game_end: 'happy' };
  const DIFFICULTY = {
    relaxed: { label: '摸鱼', hint: '摸鱼：爱吃子、容易漏看后续，口气松散，适合边聊边下。' },
    casual: { label: '陪练', hint: '陪练：会留一点机会，偶有随手，气氛轻松。' },
    friendly: { label: '棋友', hint: '棋友：肯联络也敢战斗，有来有回。' },
    serious: { label: '认真', hint: '认真：收起玩笑，计算更稳。' },
    master: { label: '全力', hint: '全力：锋芒毕露，不留情面。' },
  };
  const HANDICAP_POINTS = {
    9: [[6, 2], [2, 6], [6, 6], [2, 2], [4, 4]],
    13: [[9, 3], [3, 9], [9, 9], [3, 3], [6, 6]],
    19: [[15, 3], [3, 15], [15, 15], [3, 3], [9, 9]],
  };
  const DEFAULT_THEME = {
    id: 'classic', name: '经典木纹', author: '大肥鱼GO', kind: 'svg',
    boards: { 9: '../../assets/art/08_棋具/05_9路棋盘.svg', 13: '../../assets/art/08_棋具/06_13路棋盘.svg', 19: '../../assets/art/08_棋具/07_19路棋盘.svg' },
    blackStone: '../../assets/art/08_棋具/01_黑子.png', whiteStone: '../../assets/art/08_棋具/02_白子.png',
    lineColor: '#3a2a1a', backgroundColor: '#e6b877',
  };
  const DEFAULT_BACKGROUNDS = [{ id: 'golden-bay', name: '金色海湾', file: BG_BASE + 'golden-bay.png' }];
  const LOCAL_GREETING = {
    normal: ['来啦？棋盘刚摆好，坐吧。', '今天想怎么下？我可是等了你好一会儿。', '棋子都听话，就看你敢不敢先落子了。'],
    nigiri: ['猜先猜先！我抓了一把白子——可不许偷看。', '先说好，猜错了可不许耍赖哦。', '手伸出来，猜猜我掌心里是单还是双？'],
    handicap: ['好吧，这几颗子先摆上。可别以为我会因此手下留情。', '让子归让子，棋盘上我可不认输。', '摆好了。白先——该不会还要我让你先喝口茶吧？'],
    mature: ['坐吧，今天想认真下一盘，还是专门来逗我的？', '棋子已经摆好了，慢慢来。', '茶还热着。猜先、让子，还是直接开始？'],
  };
  // 首页点击大肥鱼时随机弹出一句（不自动出现，几秒后消失）。
  const TITLE_LINES = [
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
  const TITLE_EMOTIONS = ['happy', 'smirk', 'surprised', 'coquettish', 'pout', 'thinking', 'holding'];
  const IDLE_NUDGE_MS = 45000;

  const state = {
    api: null,
    info: { version: '0.8.2' },
    manifests: { themes: null, backgrounds: null, sounds: null },
    themes: [], backgrounds: [], sounds: null,
    screen: 'splash', booted: false, bootStartedAt: 0, splashLeaving: false,
    appReady: false, titleView: 'landing', titleEmotion: 'welcome', titleLastLine: '',
    form: 'q', aiDelay: 'human', difficulty: 'relaxed', boardSize: 9, colorMode: 'B',
    handicapGiver: 'ai', handicapCount: 2, theme: 'classic', background: 'golden-bay',
    windowMode: 'fullscreen', resolution: '1360x860', sound: true, voice: true,
    playerNickname: '你', aiNickname: '大肥鱼', coordinateStyle: 'letter', captureMode: 'normal',
    provider: 'deepseek', apiBase: 'https://api.deepseek.com', deepseekModel: 'deepseek-flash',
    hasApiKey: false, apiKeyMasked: '', apiKeyEncrypted: false,
    engine: { ready: false, status: 'idle', message: '正在准备棋盘…', backend: '', model: '' },
    game: null, gameId: 0, gameConfig: null, playerColor: 'B', aiColor: 'W', opening: null, handicap: null,
    pending: null, undoRequestsLeft: 2, aiUndoAskedMoves: [], aiUndoAvoidMoves: [],
    proposal: null, proposalBusy: false, aiProposalAsked: { resign: false, count: false },
    countRequestBusy: false, recordSaved: false, savedRecordId: null, recordSaving: false,
    chatLog: [], recentLines: [], speech: '……', emotion: 'welcome', lastGreeting: '',
    chatBusy: false, aiThinking: false, reactionInFlight: 0, counting: false,
    result: null, resultLine: '', resultEngine: false,
    analysis: null, analysisBusy: false, analysisType: null, analysisSeq: 0, analysisStale: false, analysisPos: null, lastEval: null, preEval: null, moveEvalBefore: null,
    gameMenuOpen: false,
    savedGame: null, apiSource: 'fallback',
    settingsOpen: false, settingsTab: 'provider', draft: null, fetchedModels: [],
    exportingLogs: false,
    update: { status: 'idle', currentVersion: '', info: null, progress: null, downloaded: null, error: null },
    updatePopupInfo: null, updatePopupShownVersion: '', updatePopupClosedVersion: '', updateOneClick: false,
    aiMoveSeq: 0, chatSeq: 0, reactionSeq: 0, aiDelayPlannedMs: 0,
    lesson: null, lessonTimer: null, lessonToken: 0, lessonLastCourse: '', lessonQuizPos: null,
  };
  const el = {};
  let saveTimer = null;
  let toastTimer = null;
  let clickBusy = false;
  let audioLast = {};
  let lastResultReactionSeq = 0;
  let idleTimer = null;
  let titleBubbleTimer = null;
  let titleBubbleHideTimer = null;
  let titleBounceTimer = null;
  let titleBubbleMs = 3600;
  let aiDelayTimer = null;
  let aiDelayResolve = null;
  let lastLaughAt = 0;
  let saveRecordSeq = 0;
  let analyzeDelayForTestMs = 0;
  let diagSeq = 0;
  let diagLagTimer = null;
  let diagHeartbeatTimer = null;
  let diagMaxLag = 0;
  let lastUiAction = { action: '', at: 0 };
  const voiceStats = { laughPlayed: 0, otherPlayed: 0, routineLaughSkipped: 0 };

  const $ = (id) => document.getElementById(id);
  const qs = (sel, root) => (root || document).querySelector(sel);
  const qsa = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // 聊天记录在 state 与 DOM 中使用同一上限；v0.8.1 修复旧版只裁剪 state、
  // 不裁剪 DOM 导致收官时长对局累积 100+ 气泡节点的问题。
  const CHAT_LOG_MAX = 60;
  function rendererLog(level, event, data) {
    try {
      const api = state.api || window.dafeiyu;
      if (!api || typeof api.logEvent !== 'function') return;
      if (event === 'ui.action' && data && data.action) {
        lastUiAction = { action: String(data.action).slice(0, 80), at: Date.now() };
      }
      api.logEvent({ level: level, scope: 'renderer', event: event, data: Object.assign({ seq: ++diagSeq, tsMs: Date.now() }, data || {}) });
    } catch (e) { /* 日志发送失败不能影响游戏 */ }
  }
  function rendererMemory() {
    try {
      const m = window.performance && performance.memory;
      if (!m) return null;
      return { usedHeapMB: Math.round((Number(m.usedJSHeapSize) || 0) / 1048576 * 10) / 10, totalHeapMB: Math.round((Number(m.totalJSHeapSize) || 0) / 1048576 * 10) / 10 };
    } catch (e) { return null; }
  }
  function startRendererDiagnostics() {
    if (diagHeartbeatTimer) return;
    let expected = performance.now() + 1000;
    let lastPingAt = 0;
    diagLagTimer = setInterval(() => {
      const now = performance.now();
      const lag = Math.max(0, now - expected - 1000);
      expected = now + 1000;
      if (lag > diagMaxLag) diagMaxLag = lag;
      // v0.8.1：每 5 秒向主进程发一次轻量存活信号；渲染层若卡死，主进程可在 30 秒后自动恢复。
      const wallNow = Date.now();
      if (wallNow - lastPingAt >= 5000) {
        lastPingAt = wallNow;
        try {
          if (state.api && typeof state.api.rendererPing === 'function') state.api.rendererPing();
        } catch (e) { /* 忽略存活信号失败 */ }
      }
      if (lag >= 250) {
        rendererLog('warn', 'eventloop.lag', Object.assign({
          lagMs: Math.round(lag), screen: state.screen, gameId: state.gameId,
          historyLength: state.game ? state.game.history.length : 0, aiThinking: !!state.aiThinking,
        }, rendererMemory() || {}));
      }
    }, 1000);
    diagHeartbeatTimer = setInterval(() => {
      if (!state.appReady) return;
      const g = state.game;
      const mem = rendererMemory() || {};
      const actionAge = lastUiAction.at ? Math.max(0, Date.now() - lastUiAction.at) : null;
      rendererLog('info', 'heartbeat', Object.assign({
        screen: state.screen, gameId: state.gameId, historyLength: g ? g.history.length : 0,
        moveNumber: g ? g.moveNumber : 0, aiThinking: !!state.aiThinking, chatBusy: !!state.chatBusy,
        counting: !!state.counting, pending: state.pending || null, eventLoopMaxLagMs: Math.round(diagMaxLag),
        domNodes: document.getElementsByTagName('*').length, viewport: [window.innerWidth, window.innerHeight],
        saveTimerPending: !!saveTimer, model: state.deepseekModel || '', difficulty: state.difficulty,
        rendererUptimeSec: Math.round(performance.now() / 1000),
        proposalBusy: !!state.proposalBusy, reactionInFlight: state.reactionInFlight || 0,
        analysisBusy: !!state.analysisBusy, analysisType: state.analysisType || null,
        preEvalKey: state.preEval ? state.preEval.key : null,
        lastUiAction: lastUiAction.action || null, lastUiActionAgeMs: actionAge,
        hidden: !!document.hidden, visibilityState: document.visibilityState || '',
        hasFocus: typeof document.hasFocus === 'function' ? document.hasFocus() : null,
        windowMode: state.windowMode || '', engineReady: !!(state.engine && state.engine.ready),
        idleArmed: !!idleTimer, aiDelayPending: !!aiDelayTimer,
        gameMenuOpen: !!state.gameMenuOpen, settingsOpen: !!state.settingsOpen,
        chatLogLen: state.chatLog.length,
      }, mem));
      diagMaxLag = 0;
    }, 5000);
    // v0.8.1：记录前后台切换（锁屏/最小化/切走再回来），回到前台时让棋盘重新落一遍帧。
    try {
      document.addEventListener('visibilitychange', () => {
        rendererLog('info', 'visibility.change', {
          hidden: !!document.hidden, screen: state.screen,
          historyLength: state.game ? state.game.history.length : 0,
        });
        if (!document.hidden && state.appReady && state.game && state.screen === 'game') {
          renderAllGame();
          rendererLog('info', 'visibility.repaint', { historyLength: state.game.history.length });
        }
      });
      window.addEventListener('focus', () => {
        rendererLog('info', 'window.focus', { screen: state.screen, historyLength: state.game ? state.game.history.length : 0 });
      });
      window.addEventListener('blur', () => {
        rendererLog('info', 'window.blur', { screen: state.screen, historyLength: state.game ? state.game.history.length : 0 });
      });
      window.addEventListener('pagehide', () => rendererLog('warn', 'page.hide', { screen: state.screen }));
      window.addEventListener('beforeunload', () => rendererLog('warn', 'page.beforeunload', { screen: state.screen }));
      document.addEventListener('freeze', () => rendererLog('info', 'page.freeze', { screen: state.screen }));
      document.addEventListener('resume', () => rendererLog('info', 'page.resume', { screen: state.screen }));
    } catch (e) { /* 诊断失败不影响游戏 */ }
  }
  async function apiAnalyze(req) {
    const delay = analyzeDelayForTestMs;
    if (delay > 0) {
      analyzeDelayForTestMs = 0;
      await sleep(delay);
    }
    return state.api.analyze(req);
  }
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d) => { const x = Number(n); return Number.isFinite(x) ? x.toFixed(d == null ? 1 : d) : '—'; };
  const pct = (n) => Math.max(0, Math.min(100, Math.round(Number(n) * 100)));
  const colorName = (c) => (c === 'B' ? '黑' : '白');
  const other = (c) => (c === 'B' ? 'W' : 'B');
  const randInt = (n) => { try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; } catch { return Math.floor(Math.random() * n); } };
  const setText = (node, text) => { if (node && node.textContent !== String(text)) node.textContent = String(text); };
  const setHidden = (node, hidden) => { if (node) { node.hidden = !!hidden; if (node.classList && node.getAttribute('aria-hidden') !== null) node.setAttribute('aria-hidden', hidden ? 'true' : 'false'); } };

  function hexToRgba(hex, a) {
    const h = String(hex || '#3a2a1a').replace('#', '');
    const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h.padEnd(6, '0').slice(0, 6);
    const n = parseInt(full, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  // ------------------------------------------------------------------ 素材图片
  function setArtImage(img, src) {
    if (!img) return;
    img.classList.remove('art-loaded', 'art-missing');
    img.onload = function () { img.classList.add('art-loaded'); img.classList.remove('art-missing'); const st = img.closest('.character-stage'); if (st) st.classList.remove('img-failed'); };
    img.onerror = function () {
      img.classList.add('art-missing');
      const stage = img.closest('.character-stage'); if (stage) stage.classList.add('img-failed');
      const tstage = img.closest('.title-stage'); if (tstage) tstage.classList.add('img-failed');
    };
    img.src = src;
    if (img.complete && img.naturalWidth > 0) img.classList.add('art-loaded');
  }
  function setPlainImage(img, src) { if (img) img.src = src; }
  function themeById(id) { return state.themes.find((t) => t.id === id) || state.themes[0] || DEFAULT_THEME; }
  function backgroundById(id) { return state.backgrounds.find((b) => b.id === id) || state.backgrounds[0] || DEFAULT_BACKGROUNDS[0]; }
  function applyBackground() {
    const bg = backgroundById(state.background);
    setPlainImage($('title-bg'), bg.file);
    setPlainImage($('game-bg'), bg.file);
    setPlainImage($('stage-bg'), bg.file);
  }
  function initStaticImages() {
    qsa('img[data-logo]').forEach((img) => { img.src = LOGO_SRC; });
    applyBackground();
    renderTitleCharacter();
  }
  function renderTitleCharacter() {
    const img = $('title-character-img'); if (!img) return;
    const emotion = EMOTIONS[state.titleEmotion] ? state.titleEmotion : 'welcome';
    const src = ART_BASE + FORM_DIR[state.form] + '/' + EMOTIONS[emotion].file;
    if (img.dataset.currentSrc !== src) { img.dataset.currentSrc = src; setArtImage(img, src); }
  }

  // ------------------------------------------------------------------ 声音
  function playAudio(file, isVoice) {
    if (!state.sound) return;
    if (isVoice && !state.voice) return;
    // v0.8.0 修订：统一走预加载/池化音频引擎，避免连续落子时每次 new Audio 的读盘延迟与丢声。
    if (window.DafeiyuAudio && typeof window.DafeiyuAudio.play === 'function') {
      window.DafeiyuAudio.play(file, { voice: !!isVoice, volume: isVoice ? 0.55 : 0.5 });
      return;
    }
    try {
      const a = new Audio(file);
      a.volume = isVoice ? 0.55 : 0.5;
      const p = a.play(); if (p && p.catch) p.catch(() => {});
    } catch (e) { /* 忽略音频错误 */ }
  }
  function playEffect(key) {
    const f = state.sounds && state.sounds.effects && state.sounds.effects[key];
    if (f) playAudio(SOUND_BASE + f, false);
  }
  function playVoice(emotion, opts) {
    if (!state.sound || !state.voice) return;
    const key = emotion === 'welcome' ? 'greeting' : emotion;
    // v0.8.0：Q 版与成熟版各自一套 CC0 语音（manifest.voices / manifest.voicesMature）。
    const sets = state.sounds || {};
    const set = state.form === 'mature' ? (sets.voicesMature || sets.voices) : (sets.voices || sets.voicesMature);
    const list = set && set[key];
    if (!list || !list.length) return;
    const isLaugh = ['happy', 'smirk', 'greeting', 'holding'].includes(key);
    if (isLaugh) {
      if (opts && opts.routine) { voiceStats.routineLaughSkipped++; return; }
      const now = Date.now();
      if (now - lastLaughAt < 15000) return; // 笑的语音全局降频，避免每手都笑
      lastLaughAt = now;
      voiceStats.laughPlayed++;
    } else {
      voiceStats.otherPlayed++;
    }
    let pick = list[randInt(list.length)];
    if (list.length > 1 && pick === audioLast[key]) pick = list[(list.indexOf(pick) + 1) % list.length];
    audioLast[key] = pick;
    playAudio(SOUND_BASE + pick, true);
  }
  function playStoneSound(color, captures) {
    playEffect(color === 'B' ? 'stoneBlack' : 'stoneWhite');
    if (captures > 0) setTimeout(() => playEffect('capture'), 80);
  }

  function showToast(msg, tone) {
    const t = $('toast'); if (!t) return;
    t.textContent = String(msg == null ? '' : msg);
    t.dataset.tone = tone || '';
    t.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('is-visible'), 2800);
  }
  function hideToast() {
    clearTimeout(toastTimer); toastTimer = null;
    const t = $('toast'); if (t) t.classList.remove('is-visible');
  }

  // ------------------------------------------------------------------ 状态/设置
  function applySettingsToState(s) {
    if (!s || typeof s !== 'object') return;
    state.settings = s;
    state.form = s.form === 'mature' ? 'mature' : 'q';
    state.aiDelay = AI_DELAY[s.aiDelay] ? s.aiDelay : 'human';
    state.difficulty = DIFFICULTY[s.difficulty] ? s.difficulty : 'relaxed';
    state.boardSize = [9, 13, 19].includes(Number(s.boardSize)) ? Number(s.boardSize) : 9;
    state.colorMode = ['B', 'W', 'nigiri', 'handicap'].includes(s.colorMode) ? s.colorMode : 'B';
    state.handicapGiver = s.handicapGiver === 'player' ? 'player' : 'ai';
    state.handicapCount = [2, 3, 4, 5].includes(Number(s.handicapCount)) ? Number(s.handicapCount) : 2;
    state.theme = typeof s.theme === 'string' ? s.theme : 'classic';
    state.background = typeof s.background === 'string' ? s.background : 'golden-bay';
    state.windowMode = (s.windowMode === 'window' || s.windowMode === 'frameless') ? 'window' : 'fullscreen';
    state.resolution = ['1360x860', '1280x720', '1600x900', '1920x1080'].includes(s.resolution) ? s.resolution : '1360x860';
    state.sound = s.sound !== false;
    state.voice = s.voice !== false;
    state.playerNickname = typeof s.playerNickname === 'string' && s.playerNickname.trim() ? s.playerNickname.trim().slice(0, 12) : '你';
    state.aiNickname = typeof s.aiNickname === 'string' && s.aiNickname.trim() ? s.aiNickname.trim().slice(0, 12) : '大肥鱼';
    // v0.8.0：坐标一律「字母 + 数字」，不再提供坐标类型设置；旧的 numeric/hanzi 设置直接归一到 letter。
    state.coordinateStyle = 'letter';
    state.captureMode = ['normal', 'capture3', 'capture5'].includes(s.captureMode) ? s.captureMode : 'normal';
    state.provider = s.provider === 'custom' ? 'custom' : 'deepseek';
    state.apiBase = typeof s.apiBase === 'string' && s.apiBase ? s.apiBase : 'https://api.deepseek.com';
    state.deepseekModel = typeof s.deepseekModel === 'string' && s.deepseekModel ? s.deepseekModel : 'deepseek-flash';
    state.hasApiKey = !!s.hasApiKey;
    state.apiKeyMasked = typeof s.apiKeyMasked === 'string' ? s.apiKeyMasked : '';
    state.apiKeyEncrypted = !!s.apiKeyEncrypted;
  }

  function renderHud() {
    const ready = !!(state.engine && state.engine.ready);
    const engText = ready ? '引擎已就绪' : (state.engine && state.engine.status === 'error' ? '引擎不可用' : '引擎准备中');
    setText($('engine-pill-text'), engText);
    const pill = $('engine-pill'); if (pill) { pill.dataset.state = ready ? 'ready' : (state.engine && state.engine.status === 'error' ? 'error' : 'starting'); pill.classList.toggle('is-on', ready); pill.classList.toggle('is-off', !ready); pill.classList.remove('is-error'); }
    const apiPill = $('api-pill'); if (apiPill) apiPill.classList.toggle('is-on', state.hasApiKey); if (apiPill) apiPill.classList.toggle('is-off', !state.hasApiKey);
    setText($('api-pill-text'), state.hasApiKey ? (state.apiSource === 'deepseek' ? 'DeepSeek 已连接' : 'DeepSeek 已配置') : '本地台词');
    const chatSource = $('chat-source'); if (chatSource) { chatSource.textContent = state.hasApiKey ? (state.apiSource === 'deepseek' ? 'DeepSeek 台词' : 'DeepSeek 已配置 · 本地兜底') : '本地台词模式'; }
    const apiStatus = $('api-status');
    if (apiStatus) {
      apiStatus.textContent = state.hasApiKey ? ('已配置 · ' + (state.apiKeyMasked || '••••')) : '未配置 · 使用本地台词';
      apiStatus.classList.toggle('is-on', state.hasApiKey); apiStatus.classList.toggle('is-off', !state.hasApiKey);
    }
    renderEngineInfo();
  }
  function renderEngineInfo() {
    const title = $('engine-info-title'); const msg = $('engine-info-msg'); const box = $('engine-info');
    if (!title) return;
    const ready = !!(state.engine && state.engine.ready);
    title.textContent = ready ? 'KataGo 已就绪' : (state.engine && state.engine.status === 'error' ? 'KataGo 不可用' : '引擎准备中');
    msg.textContent = state.engine && state.engine.message ? state.engine.message : (ready ? '本地引擎运行中' : '正在唤醒 KataGo…');
    if (box) { box.classList.toggle('is-ready', ready); box.classList.toggle('is-error', !!(state.engine && state.engine.status === 'error')); }
  }
  function applyWindowChrome() {
    const fullscreen = state.windowMode === 'fullscreen';
    document.body.classList.toggle('is-fullscreen', fullscreen);
    document.body.classList.remove('frameless');
    const minimal = state.screen === 'title' || state.screen === 'study' || state.screen === 'learn' || state.screen === 'puzzles';
    document.body.classList.toggle('is-chrome-minimal', minimal);
    const bar = $('app-titlebar'); if (bar) bar.hidden = !state.appReady || fullscreen;
    const wc = $('window-controls'); if (wc) wc.hidden = fullscreen;
  }

  // ------------------------------------------------------------------ 屏幕切换
  function switchScreen(name) {
    const previousScreen = state.screen;
    hideToast();
    clearIdleReminder();
    state.screen = name;
    if (name === 'title') { state.titleView = 'landing'; hideTitleBubble(); }
    if (name !== 'game' && state.gameMenuOpen) closeGameMenu(false);
    const title = $('screen-title'); const game = $('screen-game'); const study = $('study-root'); const learn = $('learn-root'); const puzzles = $('puzzle-root');
    if (title) title.hidden = name !== 'title';
    if (game) game.hidden = name !== 'game';
    if (study && name !== 'study') {
      study.hidden = true;
      if (window.DafeiyuStudy && typeof window.DafeiyuStudy.close === 'function') {
        try { window.DafeiyuStudy.close(); } catch (e) { /* 忽略模块清理异常 */ }
      }
    }
    if (learn && name !== 'learn') {
      learn.hidden = true;
      if (window.DafeiyuLearn && typeof window.DafeiyuLearn.close === 'function') {
        try { window.DafeiyuLearn.close(); } catch (e) { /* 忽略模块清理异常 */ }
      }
    }
    if (puzzles && name !== 'puzzles') {
      puzzles.hidden = true;
      if (window.DafeiyuPuzzles && typeof window.DafeiyuPuzzles.close === 'function') {
        try { window.DafeiyuPuzzles.close(); } catch (e) { /* 忽略模块清理异常 */ }
      }
    }
    applyWindowChrome();
    if (name === 'title') { renderTitle(); }
    renderHud();
    rendererLog('info', 'screen.change', { from: previousScreen, to: name, boardSize: state.boardSize, gameId: state.gameId });
  }
  function openStudyRoot(view, options) {
    playEffect('uiOpen');
    switchScreen('study');
    const root = $('study-root'); if (root) root.hidden = false;
    const mod = window.DafeiyuStudy;
    if (!mod || typeof mod.open !== 'function') {
      showToast('复盘模块还没有准备好', 'warn');
      switchScreen('title'); renderTitle();
      return;
    }
    try { mod.open({ view: view === 'records' ? 'records' : view === 'review' ? 'review' : 'menu', onExit: exitStudyRoot, reviewRecord: options && options.reviewRecord ? options.reviewRecord : null }); }
    catch (e) { showToast('打开复盘页面时出了点问题', 'error'); switchScreen('title'); renderTitle(); }
  }
  function exitStudyRoot() {
    playEffect('uiClick');
    switchScreen('title');
    renderTitle();
  }
  function openLearnRoot(view, notice) {
    playEffect('uiOpen');
    const mod = window.DafeiyuLearn;
    if (!mod || typeof mod.open !== 'function') { showToast('学棋页面还没有准备好', 'warn'); return; }
    switchScreen('learn');
    const root = $('learn-root'); if (root) root.hidden = false;
    try {
      mod.open({
        view: view === 'lessons' ? 'lessons' : 'hub',
        notice: notice || '',
        onExit: exitLearnRoot,
        onStartLesson: function (courseId) { startLesson(courseId); },
        onOpenPuzzles: openPuzzleRoot,
      });
    } catch (e) {
      showToast('打开学棋页面时出了点问题', 'error');
      switchScreen('title'); renderTitle();
    }
  }
  function exitLearnRoot() {
    playEffect('uiClick');
    switchScreen('title');
    renderTitle();
  }
  function openPuzzleRoot() {
    playEffect('uiOpen');
    const mod = window.DafeiyuPuzzles;
    if (!mod || typeof mod.open !== 'function') { showToast('死活题题库还没有准备好', 'warn'); return; }
    switchScreen('puzzles');
    const root = $('puzzle-root'); if (root) root.hidden = false;
    try {
      mod.open({
        onExit: function () {
          playEffect('uiClick');
          openLearnRoot('hub');
        },
      });
    } catch (e) {
      showToast('打开死活题时出了点问题', 'error');
      openLearnRoot('hub');
    }
  }

  // ------------------------------------------------------------------ 教学模式：围棋规则（课程数据在 src/main/lessons.js）
  let lessonQuizDragCleanup = null;
  function lessonModule() { return window.DafeiyuLessons || null; }
  function syncLessonCoordinateStyle() {
    const mod = lessonModule();
    if (mod && typeof mod.setCoordinateStyle === 'function') {
      try { mod.setCoordinateStyle(state.coordinateStyle || 'letter'); } catch (e) { /* 忽略教程坐标同步失败 */ }
    }
  }
  function lessonCourse() {
    const mod = lessonModule(); const L = state.lesson;
    if (!mod || !L) return null;
    return mod.getCourse(L.courseId) || null;
  }
  function lessonStep() {
    const mod = lessonModule(); const course = lessonCourse(); const L = state.lesson;
    if (!mod || !course || !L) return null;
    return mod.getStep(course, L.stepIndex) || null;
  }
  function clearLessonTimer() {
    if (state.lessonTimer) { clearTimeout(state.lessonTimer); state.lessonTimer = null; }
  }
  function lessonLocalReply(text) {
    const mod = lessonModule(); const L = state.lesson;
    if (mod && typeof mod.localTutorReply === 'function' && L) {
      const fixed = mod.localTutorReply({ message: text, courseId: L.courseId, stepIndex: L.stepIndex, phase: L.phase });
      if (fixed) return fixed;
    }
    return { emotion: 'thinking', reply: '我们先看棋盘上的提示，一步一步来。' };
  }
  function buildLessonChatContext() {
    const mod = lessonModule(); const L = state.lesson;
    if (!mod || !L || typeof mod.getLessonContext !== 'function') return undefined;
    return mod.getLessonContext(L.courseId, L.stepIndex, L.phase === 'done' || L.phase === 'await' ? L.phase : 'intro');
  }
  function startLesson(courseId) {
    syncLessonCoordinateStyle();
    const mod = lessonModule(); const course = mod && mod.getCourse(courseId);
    if (!course) { showToast('这门课程还没有准备好。', 'warn'); return; }
    if (!GoGame) { showToast('规则引擎尚未就绪，暂时无法进入教学。', 'warn'); return; }
    clearIdleReminder(); clearLessonTimer(); invalidateAsync();
    hideResultOverlay(); closeGameMenu(false); hideAnalysis();
    state.analysis = null; state.analysisBusy = false; state.analysisPos = null;
    state.settingsOpen = false; state.draft = null;
    state.lessonLastCourse = course.id;
    state.lessonQuizPos = null;
    removeLessonQuiz();
    state.lesson = { courseId: course.id, stepIndex: 0, phase: 'intro', busy: true, marks: [], autoQueue: [], autoIndex: 0, attempt: 0 };
    state.lessonToken++;
    state.chatLog = []; state.recentLines = []; state.lastGreeting = '';
    state.speech = '……'; state.emotion = 'welcome';
    state.pending = null; state.proposal = null; state.proposalBusy = false;
    state.aiProposalAsked = { resign: false, count: false };
    state.countRequestBusy = false; state.counting = false; state.result = null;
    state.recordSaved = false; state.savedRecordId = null; state.aiThinking = false;
    state.chatBusy = false; state.reactionInFlight = 0; state.chatSeq++;
    state.lastEval = null; state.gameConfig = null;
    document.body.classList.add('is-lesson');
    switchScreen('game');
    loadLessonStep(0);
  }
  function exitLesson(completed, courseTitle) {
    const prevL = state.lesson;
    clearLessonTimer(); removeLessonQuiz(); state.lessonToken++; state.lesson = null; state.lessonQuizPos = null;
    document.body.classList.remove('is-lesson');
    const bar = $('lesson-bar'); if (bar) bar.hidden = true;
    invalidateAsync(); hideAnalysis(); hideResultOverlay(); closeGameMenu(false);
    state.analysis = null; state.analysisBusy = false; state.analysisPos = null;
    state.game = null; state.result = null; state.pending = null; state.aiThinking = false;
    state.chatBusy = false; state.reactionInFlight = 0; state.counting = false;
    state.proposal = null; state.proposalBusy = false; state.countRequestBusy = false;
    state.lastEval = null; state.emotion = 'welcome'; state.speech = '……';
    setHidden($('resign-modal'), true); setHidden($('settings-modal'), true); state.settingsOpen = false;
    const title = courseTitle || (prevL && lessonModule() && lessonModule().getCourse(prevL.courseId) ? lessonModule().getCourse(prevL.courseId).title : '围棋规则');
    openLearnRoot('lessons', completed ? '「' + title + '」这一课完成啦，想再练随时进来。' : '');
  }
  function updateLessonUI() {
    const bar = $('lesson-bar');
    const L = state.lesson;
    if (!bar) return;
    if (!L) { bar.hidden = true; return; }
    bar.hidden = false;
    const course = lessonCourse(); const step = lessonStep();
    const total = course && Array.isArray(course.steps) ? course.steps.length : 0;
    const action = step && step.action ? step.action : null;
    const isQuiz = !!(action && action.type === 'quiz');
    const isSummary = !action;
    setText($('lesson-progress'), '第 ' + (L.stepIndex + 1) + ' / ' + total + ' 步');
    setText($('lesson-step-title'), step ? step.title : '');
    let instruction = '';
    let status = '';
    if (L.phase === 'wrong') {
      instruction = isQuiz ? '选项不对，看看提示，再选一次。' : '退回刚才的位置，再听一遍提示。';
      status = '再试一次';
    } else if (L.phase === 'done') {
      if (isSummary) {
        instruction = '这一课学完啦。看完小结就点「完成课程」回到教程。';
        status = '完成';
      } else {
        instruction = '答对啦！马上自动进入下一步……';
        status = '答对啦';
      }
    } else if (L.phase === 'intro' || L.busy) {
      instruction = '看大肥鱼落子，先听她讲……';
      status = '讲解中';
    } else if (L.phase === 'await') {
      instruction = isQuiz
        ? ((action.question || step.question) ? (action.question || step.question) : '在弹窗里选择答案。')
        : (step && step.question ? step.question : '看棋盘上的提示，点棋盘作答。');
      status = isQuiz ? '请选择答案' : '轮到你了';
    }
    setText($('lesson-instruction'), instruction);
    setText($('lesson-status'), status);
    const next = $('btn-lesson-next');
    if (next) {
      const showNext = !!(L.phase === 'done' && !L.busy && isSummary);
      next.hidden = !showNext;
      next.disabled = !showNext;
      next.textContent = '完成课程';
    }
  }
  function groupLibertiesAt(g, sx, sy) {
    if (!g || !g.board || g.board[sy] === undefined || g.board[sy][sx] === 0) return 0;
    const val = g.board[sy][sx];
    const seen = new Set([sy * g.size + sx]);
    const stack = [[sx, sy]];
    const libs = new Set();
    const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    while (stack.length) {
      const cur = stack.pop();
      for (const d of dirs) {
        const nx = cur[0] + d[0]; const ny = cur[1] + d[1];
        if (nx < 0 || ny < 0 || nx >= g.size || ny >= g.size) continue;
        const v = g.board[ny][nx];
        if (v === 0) libs.add(ny * g.size + nx);
        else if (v === val) {
          const key = ny * g.size + nx;
          if (!seen.has(key)) { seen.add(key); stack.push([nx, ny]); }
        }
      }
    }
    return libs.size;
  }
  function renderLessonHighlights() {
    const L = state.lesson;
    const pts = qsa('#board .point');
    pts.forEach((b) => b.classList.remove('is-lesson-good', 'is-lesson-bad'));
    if (!L || !Array.isArray(L.marks)) return;
    L.marks.forEach((m) => {
      const b = qs('#board .point[data-x="' + m.x + '"][data-y="' + m.y + '"]');
      if (b) b.classList.add(m.cls || 'is-lesson-good');
    });
  }
  function removeLessonQuiz() {
    if (lessonQuizDragCleanup) { try { lessonQuizDragCleanup(); } catch (e) { /* ignore */ } lessonQuizDragCleanup = null; }
    const el = $('lesson-quiz'); if (el) el.remove();
  }
  function bindLessonQuizDrag(box, head) {
    let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
    const onMove = (ev) => {
      if (!dragging) return;
      const w = box.offsetWidth, h = box.offsetHeight;
      const left = Math.max(10, Math.min(ox + ev.clientX - sx, window.innerWidth - w - 10));
      const top = Math.max(46, Math.min(oy + ev.clientY - sy, window.innerHeight - h - 10));
      box.style.left = left + 'px'; box.style.top = top + 'px';
      state.lessonQuizPos = { left: left, top: top };
    };
    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      box.classList.remove('is-dragging');
    };
    const onDown = (ev) => {
      if (ev.button !== undefined && ev.button !== 0) return;
      dragging = true; sx = ev.clientX; sy = ev.clientY; ox = box.offsetLeft; oy = box.offsetTop;
      box.classList.add('is-dragging');
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      ev.preventDefault();
    };
    head.addEventListener('pointerdown', onDown);
    lessonQuizDragCleanup = () => {
      onUp();
      try { head.removeEventListener('pointerdown', onDown); } catch (e) { /* ignore */ }
    };
  }
  function showLessonQuiz(step, token) {
    removeLessonQuiz();
    const action = step && step.action;
    if (!action || action.type !== 'quiz' || !Array.isArray(action.options) || !action.options.length) return;
    const box = document.createElement('div');
    box.id = 'lesson-quiz';
    box.className = 'lesson-quiz';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', '随堂提问');
    const head = document.createElement('div');
    head.className = 'lesson-quiz-head';
    const kicker = document.createElement('span'); kicker.className = 'lesson-quiz-kicker'; kicker.textContent = '随堂提问';
    const hint = document.createElement('span'); hint.className = 'lesson-quiz-drag-hint'; hint.textContent = '按住这里可以拖动';
    head.appendChild(kicker); head.appendChild(hint);
    const question = document.createElement('p');
    question.className = 'lesson-quiz-question';
    question.textContent = action.question || step.question || '请选择答案';
    box.appendChild(head); box.appendChild(question);
    const opts = document.createElement('div'); opts.className = 'lesson-quiz-options';
    action.options.forEach((option, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lesson-quiz-option';
      btn.dataset.index = String(index);
      btn.textContent = option && option.text ? option.text : '';
      btn.addEventListener('click', () => answerLessonQuiz(index));
      opts.appendChild(btn);
    });
    box.appendChild(opts);
    document.body.appendChild(box);
    const boardEl = $('board');
    const br = boardEl ? boardEl.getBoundingClientRect() : null;
    const w = box.offsetWidth || 340, h = box.offsetHeight || 220;
    let left, top;
    if (state.lessonQuizPos) {
      left = state.lessonQuizPos.left; top = state.lessonQuizPos.top;
    } else if (br && br.width > 0) {
      left = Math.round(br.right + 18);
      top = Math.round(Math.min(br.top + 24, window.innerHeight - h - 16));
    } else {
      left = window.innerWidth - w - 22; top = 92;
    }
    left = Math.max(10, Math.min(left, window.innerWidth - w - 10));
    top = Math.max(46, Math.min(top, window.innerHeight - h - 10));
    box.style.left = left + 'px'; box.style.top = top + 'px';
    state.lessonQuizPos = { left: left, top: top };
    bindLessonQuizDrag(box, head);
  }
  function answerLessonQuiz(index) {
    const L = state.lesson;
    if (!L || L.phase !== 'await' || L.busy) return;
    const step = lessonStep();
    if (!step || !step.action || step.action.type !== 'quiz') return;
    const option = step.action.options && step.action.options[index];
    if (!option) return;
    const token = state.lessonToken;
    const buttons = qsa('#lesson-quiz .lesson-quiz-option');
    buttons.forEach((b) => { b.disabled = true; });
    if (buttons[index]) buttons[index].classList.add(option.correct ? 'is-correct' : 'is-wrong');
    if (option.correct) lessonSuccess(step, token, null, null);
    else lessonFail(step, token, null, null);
  }
  function lessonTeachStep(token) {
    if (!state.lesson || token !== state.lessonToken) return;
    const L = state.lesson; const step = lessonStep();
    if (!step) return;
    L.phase = step.action ? 'await' : 'done';
    L.busy = false;
    L.marks = [];
    const lines = Array.isArray(step.teach) ? step.teach : [];
    for (const line of lines) pushChatEntry('ai', line);
    if (lines.length) {
      state.speech = lines[lines.length - 1];
      state.emotion = step.action ? 'thinking' : 'happy';
    }
    updateLessonUI();
    renderAllGame();
    renderLessonHighlights();
    if (step.action && step.action.type === 'quiz') showLessonQuiz(step, token);
  }
  function lessonAutoNext(token) {
    if (!state.lesson || token !== state.lessonToken) return;
    const L = state.lesson; const g = state.game;
    if (!g) return;
    const move = L.autoQueue[L.autoIndex];
    if (!move) { lessonTeachStep(token); return; }
    g.turn = move.color === 'W' ? 'W' : 'B';
    let res = null;
    try { res = g.play(move.x, move.y); } catch (e) { res = null; }
    if (res && res.ok) {
      playStoneSound(res.color, Array.isArray(res.captured) ? res.captured.length : 0);
      state.emotion = 'holding';
    }
    L.autoIndex++;
    renderAllGame();
    if (L.autoIndex < L.autoQueue.length) {
      state.lessonTimer = setTimeout(() => { state.lessonTimer = null; lessonAutoNext(token); }, 700);
    } else {
      state.lessonTimer = setTimeout(() => { state.lessonTimer = null; lessonTeachStep(token); }, 320);
    }
  }
  function loadLessonStep(index) {
    const mod = lessonModule(); const L = state.lesson;
    if (!mod || !L || !GoGame) return;
    const course = mod.getCourse(L.courseId);
    const step = mod.getStep(course, index);
    if (!step) return;
    clearLessonTimer();
    removeLessonQuiz();
    state.lessonToken++;
    const token = state.lessonToken;
    L.stepIndex = index; L.phase = 'intro'; L.busy = true; L.marks = []; L.attempt = 0;
    L.autoQueue = Array.isArray(step.autoMoves) ? step.autoMoves.slice() : [];
    L.autoIndex = 0;
    invalidateAsync(); hideAnalysis();
    state.analysis = null; state.analysisBusy = false; state.analysisPos = null;
    state.pending = null; state.proposal = null; state.proposalBusy = false;
    state.countRequestBusy = false; state.counting = false; state.result = null;
    state.aiThinking = false; state.chatBusy = false; state.reactionInFlight = 0;
    const userColor = step.userColor === 'W' ? 'W' : 'B';
    state.playerColor = userColor; state.aiColor = other(userColor);
    const size = step.boardSize === 13 || step.boardSize === 19 ? step.boardSize : 9;
    state.boardSize = size;
    let g = null;
    try { g = new GoGame({ size: size, komi: 7.5, rules: 'chinese', initialStones: Array.isArray(step.setup) ? step.setup : [] }); } catch (e) { g = null; }
    if (!g) { showToast('教学棋盘没能摆好，请稍后再试。', 'error'); exitLesson(false); return; }
    state.gameId++;
    state.game = g; state.gameConfig = null; state.handicap = null; state.opening = null;
    buildBoard();
    renderChatLog();
    updateLessonUI();
    renderAllGame();
    renderLessonHighlights();
    if (L.autoQueue.length) {
      L.busy = true;
      updateLessonUI();
      state.lessonTimer = setTimeout(() => { state.lessonTimer = null; lessonAutoNext(token); }, 650);
    } else {
      lessonTeachStep(token);
    }
  }
  function lessonSuccess(step, token, x, y) {
    if (!state.lesson || token !== state.lessonToken) return;
    const L = state.lesson;
    L.phase = 'done'; L.busy = true;
    L.marks = (Number.isInteger(x) && Number.isInteger(y)) ? [{ x: x, y: y, cls: 'is-lesson-good' }] : [];
    const lines = Array.isArray(step.correct) ? step.correct : [];
    for (const line of lines) pushChatEntry('ai', line);
    if (lines.length) state.speech = lines[lines.length - 1];
    state.emotion = 'happy';
    playEffect('notify');
    updateLessonUI();
    renderAllGame();
    renderLessonHighlights();
    clearLessonTimer();
    const nextIndex = L.stepIndex + 1;
    state.lessonTimer = setTimeout(() => {
      state.lessonTimer = null;
      if (!state.lesson || token !== state.lessonToken) return;
      const course = lessonCourse();
      if (!course) return;
      if (nextIndex >= course.steps.length) { exitLesson(true, course.title); return; }
      loadLessonStep(nextIndex);
    }, 1400);
  }
  function lessonFail(step, token, x, y) {
    if (!state.lesson || token !== state.lessonToken) return;
    const L = state.lesson;
    L.phase = 'wrong'; L.busy = true;
    L.marks = (Number.isInteger(x) && Number.isInteger(y)) ? [{ x: x, y: y, cls: 'is-lesson-bad' }] : [];
    const lines = Array.isArray(step.wrong) && step.wrong.length ? step.wrong : ['不对哦。我们退回刚才的位置，再看一遍。'];
    const line = lines[Math.min(L.attempt || 0, lines.length - 1)];
    L.attempt = (L.attempt || 0) + 1;
    pushChatEntry('ai', line);
    state.speech = line; state.emotion = 'pout';
    playEffect('undo');
    updateLessonUI();
    renderAllGame();
    renderLessonHighlights();
    clearLessonTimer();
    const stepIndex = L.stepIndex;
    state.lessonTimer = setTimeout(() => {
      state.lessonTimer = null;
      if (!state.lesson || token !== state.lessonToken) return;
      loadLessonStep(stepIndex);
    }, 1500);
  }
  function handleLessonPointClick(x, y) {
    const L = state.lesson;
    if (!L || L.phase !== 'await' || L.busy) return;
    const step = lessonStep(); const g = state.game;
    if (!step || !g) return;
    const action = step.action;
    if (!action) return;
    if (action.type === 'quiz') return;
    const token = state.lessonToken;
    const targets = Array.isArray(action.targets) ? action.targets : [];
    const isTarget = targets.some((t) => t && t[0] === x && t[1] === y);
    if (action.type === 'identify') {
      if (isTarget) lessonSuccess(step, token, x, y); else lessonFail(step, token, x, y);
      return;
    }
    if (action.type === 'play') {
      if (!isTarget) { lessonFail(step, token, x, y); return; }
      g.turn = step.userColor === 'W' ? 'W' : 'B';
      let res = null;
      try { res = g.play(x, y); } catch (e) { res = null; }
      let ok = !!(res && res.ok);
      if (ok && Array.isArray(action.expectCaptureAt)) {
        ok = action.expectCaptureAt.every((cp) => (res.captured || []).some((c) => c[0] === cp[0] && c[1] === cp[1]));
      }
      if (ok && Array.isArray(action.expectLibertiesAt)) {
        const minLibs = Number(action.minLiberties) || 2;
        for (const cp of action.expectLibertiesAt) {
          if (groupLibertiesAt(g, cp[0], cp[1]) < minLibs) { ok = false; break; }
        }
      }
      if (ok && Array.isArray(action.expectAtariAt)) {
        for (const cp of action.expectAtariAt) {
          if (groupLibertiesAt(g, cp[0], cp[1]) !== 1) { ok = false; break; }
        }
      }
      if (ok) {
        playStoneSound(res.color, Array.isArray(res.captured) ? res.captured.length : 0);
        lessonSuccess(step, token, x, y);
      } else {
        lessonFail(step, token, x, y);
      }
      return;
    }
    lessonFail(step, token, x, y);
  }
  function advanceLesson() {
    const L = state.lesson;
    if (!L || L.busy || L.phase !== 'done') return;
    const mod = lessonModule(); const course = lessonCourse();
    if (!mod || !course) return;
    if (L.stepIndex >= course.steps.length - 1) { exitLesson(true, course.title); return; }
    playEffect('uiClick');
    loadLessonStep(L.stepIndex + 1);
  }

  // ------------------------------------------------------------------ 标题页
  function renderTitle() {
    qsa('#opt-size [data-size]').forEach((b) => { const on = Number(b.dataset.size) === state.boardSize; b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.classList.toggle('is-active', on); });
    const captureApplicable = state.boardSize === 9;
    setHidden($('opt-capture-row'), !captureApplicable);
    const effectiveCapture = captureApplicable && ['capture3', 'capture5'].includes(state.captureMode) ? state.captureMode : 'normal';
    qsa('#opt-capture-mode [data-capture-mode]').forEach((b) => { const on = b.dataset.captureMode === effectiveCapture; b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.classList.toggle('is-active', on); });
    qsa('#opt-difficulty [data-difficulty]').forEach((b) => { const on = b.dataset.difficulty === state.difficulty; b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.classList.toggle('is-active', on); });
    qsa('#opt-color [data-color]').forEach((b) => { const on = b.dataset.color === state.colorMode; b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.classList.toggle('is-active', on); });
    qsa('#opt-handicap [data-giver]').forEach((b) => { const on = b.dataset.giver === state.handicapGiver; b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.classList.toggle('is-active', on); });
    qsa('#opt-handicap [data-handicap-count]').forEach((b) => { const on = Number(b.dataset.handicapCount) === state.handicapCount; b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.classList.toggle('is-active', on); });
    setHidden($('opt-handicap'), state.colorMode !== 'handicap');
    const hint = DIFFICULTY[state.difficulty] || DIFFICULTY.relaxed;
    let hintText = hint.hint;
    if (captureApplicable && effectiveCapture !== 'normal') hintText = '吃子模式（9 路）：先提掉对方 ' + (effectiveCapture === 'capture3' ? 3 : 5) + ' 颗棋子的一方立即获胜。停一手、认输等操作仍然可用。';
    else if (state.colorMode === 'handicap') hintText = (state.handicapGiver === 'player' ? '你让大肥鱼 ' : '大肥鱼让你 ') + state.handicapCount + ' 子：受让方执黑先摆子，白方先行，贴 0.5 目。';
    else if (state.colorMode === 'nigiri') hintText = '猜先：大肥鱼抓一把白子，你猜单双；猜对者执黑先行。';
    setText($('option-hint'), hintText);
    const cont = $('btn-continue'); if (cont) { const has = !!state.savedGame; cont.disabled = !has; setText($('continue-meta'), has ? ('上次 · ' + ((state.savedGame.game && state.savedGame.game.size) || 9) + ' 路 · ' + (((state.savedGame.game && state.savedGame.game.history) || []).length) + ' 手') : '暂无存档'); }
    const tv = $('title-version'); if (tv) tv.textContent = 'v' + state.info.version + ' · 测试版本';
    const av = $('about-version'); if (av) av.textContent = 'v' + state.info.version + ' · 测试版本';
    const sv = $('splash-version'); if (sv) sv.textContent = 'v' + state.info.version + ' · 测试版本 · 作者QQ：2985039856';
    setText($('btn-start-text'), state.colorMode === 'nigiri' ? '猜先开局' : state.colorMode === 'handicap' ? '让子开局' : '开始对局');
    applyBackground();
    renderTitleCharacter();
    renderTitleView();
    renderHud();
  }

  function renderTitleView() {
    const landing = $('title-landing'); const setup = $('title-setup');
    if (landing) landing.hidden = state.titleView !== 'landing';
    if (setup) setup.hidden = state.titleView !== 'setup';
    document.body.dataset.titleView = state.titleView || 'landing';
  }

  function hideTitleBubble() {
    clearTimeout(titleBubbleTimer); clearTimeout(titleBubbleHideTimer); clearTimeout(titleBounceTimer);
    const b = $('title-bubble'); if (b) { b.classList.remove('is-visible'); b.hidden = true; }
    const img = $('title-character-img'); if (img) img.classList.remove('is-pressed', 'is-bouncing');
  }
  function showTitleBubble(line) {
    const b = $('title-bubble'); if (!b) return;
    setText($('title-speech'), line);
    clearTimeout(titleBubbleTimer); clearTimeout(titleBubbleHideTimer);
    b.hidden = false;
    requestAnimationFrame(() => { if (b && !b.hidden) b.classList.add('is-visible'); });
    titleBubbleTimer = setTimeout(() => {
      b.classList.remove('is-visible');
      titleBubbleHideTimer = setTimeout(() => { b.hidden = true; }, 280);
    }, titleBubbleMs);
  }
  function onTitleCharacterClick() {
    if (state.screen !== 'title') return;
    const img = $('title-character-img');
    let emotion = TITLE_EMOTIONS[randInt(TITLE_EMOTIONS.length)];
    if (emotion === state.titleEmotion) emotion = TITLE_EMOTIONS[(TITLE_EMOTIONS.indexOf(emotion) + 1) % TITLE_EMOTIONS.length];
    state.titleEmotion = emotion;
    renderTitleCharacter();
    if (img) { img.classList.remove('is-bouncing'); void img.offsetWidth; img.classList.add('is-bouncing'); clearTimeout(titleBounceTimer); titleBounceTimer = setTimeout(() => img.classList.remove('is-bouncing'), 560); }
    let line = TITLE_LINES[randInt(TITLE_LINES.length)];
    if (line === state.titleLastLine) line = TITLE_LINES[(TITLE_LINES.indexOf(line) + 1) % TITLE_LINES.length];
    state.titleLastLine = line;
    showTitleBubble(line);
    playEffect('uiOption');
    playVoice(emotion);
  }

  function persistTitlePrefs() {
    if (!state.api) return;
    const patch = { boardSize: state.boardSize, difficulty: state.difficulty, colorMode: state.colorMode, handicapGiver: state.handicapGiver, handicapCount: state.handicapCount, captureMode: state.boardSize === 9 ? state.captureMode : 'normal' };
    state.api.saveSettings(patch).then((s) => { if (s) state.settings = s; }).catch(() => {});
  }
  function bindTitleOptions() {
    qsa('#opt-size [data-size]').forEach((b) => b.addEventListener('click', () => { state.boardSize = Number(b.dataset.size); if (state.boardSize !== 9) state.captureMode = 'normal'; playEffect('uiOption'); renderTitle(); persistTitlePrefs(); }));
    qsa('#opt-capture-mode [data-capture-mode]').forEach((b) => b.addEventListener('click', () => { if (!['normal', 'capture3', 'capture5'].includes(b.dataset.captureMode)) return; if (state.boardSize !== 9) return; state.captureMode = b.dataset.captureMode; playEffect('uiOption'); renderTitle(); persistTitlePrefs(); }));
    qsa('#opt-difficulty [data-difficulty]').forEach((b) => b.addEventListener('click', () => { if (!DIFFICULTY[b.dataset.difficulty]) return; state.difficulty = b.dataset.difficulty; playEffect('uiOption'); renderTitle(); persistTitlePrefs(); }));
    qsa('#opt-color [data-color]').forEach((b) => b.addEventListener('click', () => { state.colorMode = b.dataset.color; playEffect('uiOption'); renderTitle(); persistTitlePrefs(); }));
    qsa('#opt-handicap [data-giver]').forEach((b) => b.addEventListener('click', () => { state.handicapGiver = b.dataset.giver === 'player' ? 'player' : 'ai'; playEffect('uiOption'); renderTitle(); persistTitlePrefs(); }));
    qsa('#opt-handicap [data-handicap-count]').forEach((b) => b.addEventListener('click', () => { const n = Number(b.dataset.handicapCount); if ([2, 3, 4, 5].includes(n)) state.handicapCount = n; playEffect('uiOption'); renderTitle(); persistTitlePrefs(); }));
  }

  // ------------------------------------------------------------------ 猜先弹窗
  let nigiriState = null;
  function openNigiriModal() {
    nigiriState = { guess: null, count: null, correct: null, done: false };
    const modal = $('nigiri-modal'); if (!modal) return;
    modal.hidden = false; modal.setAttribute('aria-hidden', 'false');
    setHidden($('nigiri-guess-actions'), false); setHidden($('nigiri-confirm-actions'), true);
    const bowl = $('nigiri-bowl'); if (bowl) bowl.classList.remove('is-open');
    setText($('nigiri-count'), '白子还未揭晓'); setText($('nigiri-result'), '');
    const stones = $('nigiri-stones'); if (stones) stones.innerHTML = '';
    playEffect('uiOpen');
  }
  function closeNigiriModal() { const m = $('nigiri-modal'); if (m) { m.hidden = true; m.setAttribute('aria-hidden', 'true'); } nigiriState = null; }
  function onGuess(guess) {
    if (!nigiriState || nigiriState.done) return;
    const count = 1 + randInt(9);
    const isOdd = count % 2 === 1;
    const correct = (guess === 'odd' && isOdd) || (guess === 'even' && !isOdd);
    nigiriState = { guess: guess, count: count, correct: correct, done: true };
    const bowl = $('nigiri-bowl'); if (bowl) bowl.classList.add('is-open');
    const stones = $('nigiri-stones'); if (stones) { stones.innerHTML = ''; for (let i = 0; i < count; i++) { const s = document.createElement('span'); s.className = 'nigiri-stone'; stones.appendChild(s); } }
    setText($('nigiri-count'), '揭开一看：' + count + ' 颗白子——' + (isOdd ? '单数' : '双数') + '。');
    const text = (correct ? '你猜对了！' : '你猜错了，大肥鱼猜对了。') + (correct ? '你执黑先行。' : '大肥鱼执黑先行，你执白后手。');
    setText($('nigiri-result'), text);
    setHidden($('nigiri-guess-actions'), true); setHidden($('nigiri-confirm-actions'), false);
    playEffect(correct ? 'notify' : 'uiClick');
  }
  function startFromNigiri() {
    if (!nigiriState || !nigiriState.done) return;
    const st = nigiriState; closeNigiriModal();
    const playerColor = st.correct ? 'B' : 'W';
    beginGame(makeConfig({ colorMode: 'nigiri', playerColor: playerColor, opening: { mode: 'nigiri', guess: st.guess, drawCount: st.count, guessedCorrect: st.correct } }));
  }

  // ------------------------------------------------------------------ 对局初始化
  function invalidateAsync() {
    cancelAiDelay();
    state.aiMoveSeq++; state.chatSeq++; state.reactionSeq++;
    state.aiThinking = false; state.chatBusy = false; state.reactionInFlight = 0; state.counting = false;
    state.proposal = null; state.proposalBusy = false; state.countRequestBusy = false;
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    clearIdleReminder();
  }
  function makeConfig(overrides) {
    const o = overrides || {};
    const requestedCapture = o.captureMode || state.captureMode || 'normal';
    const effectiveCapture = state.boardSize === 9 && ['capture3', 'capture5'].includes(requestedCapture) ? requestedCapture : 'normal';
    const opt = {
      size: state.boardSize, difficulty: state.difficulty,
      colorMode: o.colorMode || state.colorMode,
      playerColor: o.playerColor || (state.colorMode === 'W' ? 'W' : 'B'),
      opening: o.opening || { mode: 'normal' },
      handicap: null, initialStones: [], komi: 7.5,
      captureMode: effectiveCapture,
      captureGoal: effectiveCapture === 'capture3' ? 3 : effectiveCapture === 'capture5' ? 5 : 0,
    };
    if (opt.colorMode === 'handicap') {
      const giver = state.handicapGiver; const receiver = giver === 'player' ? 'ai' : 'player';
      const count = state.handicapCount;
      opt.playerColor = receiver === 'player' ? 'B' : 'W';
      opt.aiColor = other(opt.playerColor);
      opt.komi = 0.5;
      opt.initialStones = HANDICAP_POINTS[opt.size].slice(0, count).map(([x, y]) => ({ color: 'B', x: x, y: y }));
      opt.handicap = { giver: giver, receiver: receiver, count: count };
      opt.opening = o.opening || { mode: 'handicap', handicap: { giver: giver, receiver: receiver, count: count } };
    } else {
      opt.aiColor = other(opt.playerColor);
    }
    return opt;
  }
  function newGameFromCurrentSettings() {
    if (state.colorMode === 'nigiri' && (!state.game || state.result)) { openNigiriModal(); return; }
    if (state.colorMode === 'nigiri') { openNigiriModal(); return; }
    const cfg = makeConfig({});
    beginGame(cfg);
  }
  function beginGame(cfg) {
    if (!GoGame) { showToast('规则引擎未加载', 'error'); return; }
    invalidateAsync();
    state.gameId++;
    const g = new GoGame({ size: cfg.size, komi: cfg.komi, rules: 'chinese', initialStones: cfg.initialStones || [], captureGoal: cfg.captureGoal || 0 });
    state.game = g; state.playerColor = cfg.playerColor; state.aiColor = cfg.aiColor;
    state.boardSize = cfg.size; state.difficulty = cfg.difficulty;
    state.captureMode = ['capture3', 'capture5'].includes(cfg.captureMode) && cfg.size === 9 ? cfg.captureMode : 'normal';
    state.colorMode = cfg.colorMode; state.opening = cfg.opening; state.handicap = cfg.handicap;
    state.gameConfig = {
      size: cfg.size, komi: cfg.komi, difficulty: cfg.difficulty, colorMode: cfg.colorMode,
      handicapGiver: cfg.handicap ? cfg.handicap.giver : (state.handicapGiver === 'player' ? 'player' : 'ai'),
      handicapCount: cfg.handicap ? cfg.handicap.count : (Number(state.handicapCount) || 2),
      captureMode: state.captureMode, captureGoal: cfg.captureGoal || 0,
    };
    state.pending = null; state.undoRequestsLeft = 2; state.aiUndoAskedMoves = []; state.aiUndoAvoidMoves = [];
    state.proposal = null; state.proposalBusy = false; state.countRequestBusy = false;
    state.aiProposalAsked = { resign: false, count: false }; state.recordSaved = false; state.savedRecordId = null;
    state.recordSaving = false; saveRecordSeq++;
    state.chatLog = []; state.recentLines = []; state.speech = '……'; state.emotion = 'welcome';
    state.lastGreeting = ''; state.result = null; state.resultLine = ''; state.resultEngine = false;
    state.analysis = null; state.analysisBusy = false; state.lastEval = null; state.preEval = null; state.moveEvalBefore = null;
    state.gameMenuOpen = false; state.titleEmotion = 'welcome';
    state.aiThinking = false; state.chatBusy = false; state.reactionInFlight = 0; state.counting = false;
    state.savedGame = null; state.apiSource = state.hasApiKey ? state.apiSource : 'fallback';
    closeOverlays(); hideResultOverlay(); hideAnalysis();
    rendererLog('info', 'game.started', { gameId: state.gameId, boardSize: g.size, difficulty: state.difficulty, captureGoal: g.captureGoal || 0, colorMode: state.colorMode });
    switchScreen('game');
    buildBoard(); renderChatLog(); renderQuickReplies(); renderComposer(); renderTyping(); renderAllGame();
    requestGreeting();
    scheduleSave();
    if (g.turn === state.aiColor) setTimeout(() => { if (state.game === g) scheduleAIMove(); }, 260);
    else schedulePreEval();
  }
  function closeOverlays() {
    closeNigiriModal();
    setHidden($('resign-modal'), true);
    setHidden($('settings-modal'), true);
    setHidden($('game-menu'), true);
    state.gameMenuOpen = false;
    state.settingsOpen = false;
  }
  function continueGame() {
    const saved = state.savedGame;
    if (!saved || !saved.game || !GoGame) { showToast('没有可以继续的存档', 'warn'); return; }
    let g;
    try { g = GoGame.fromJSON(saved.game); } catch (e) { showToast('存档读取失败', 'error'); return; }
    invalidateAsync();
    state.gameId++;
    state.game = g; state.boardSize = g.size;
    state.playerColor = saved.playerColor === 'W' ? 'W' : 'B';
    state.aiColor = saved.aiColor === 'B' || saved.aiColor === 'W' ? saved.aiColor : other(state.playerColor);
    state.difficulty = DIFFICULTY[saved.difficulty] ? saved.difficulty : state.difficulty;
    state.captureMode = g.size === 9 && g.captureGoal ? (g.captureGoal >= 5 ? 'capture5' : 'capture3') : 'normal';
    state.colorMode = ['B', 'W', 'nigiri', 'handicap'].includes(saved.colorMode) ? saved.colorMode : (saved.game.initialStones && saved.game.initialStones.length ? 'handicap' : 'B');
    state.opening = saved.opening || (state.colorMode === 'handicap' ? { mode: 'handicap', handicap: null } : { mode: 'normal' });
    state.handicap = saved.handicap || null;
    state.gameConfig = {
      size: g.size, komi: g.komi, difficulty: state.difficulty, colorMode: state.colorMode,
      handicapGiver: state.handicap && state.handicap.giver ? state.handicap.giver : state.handicapGiver,
      handicapCount: state.handicap && state.handicap.count ? state.handicap.count : state.handicapCount,
      captureMode: state.captureMode, captureGoal: g.captureGoal || 0,
    };
    state.chatLog = Array.isArray(saved.chatLog) ? saved.chatLog.filter((m) => m && typeof m.text === 'string').map((m) => ({ role: ['player', 'ai', 'system'].includes(m.role) ? m.role : 'ai', text: m.text })) : [];
    state.pending = ['ai_request', 'player_request'].includes(saved.pending) ? saved.pending : null;
    state.proposal = null; state.proposalBusy = false; state.countRequestBusy = false;
    state.aiProposalAsked = { resign: false, count: false }; state.recordSaved = false; state.savedRecordId = null;
    state.recordSaving = false; saveRecordSeq++;
    state.undoRequestsLeft = Number.isInteger(saved.undoRequestsLeft) ? saved.undoRequestsLeft : 2;
    state.aiUndoAskedMoves = Array.isArray(saved.aiUndoAskedMoves) ? saved.aiUndoAskedMoves : [];
    state.aiUndoAvoidMoves = [];
    state.emotion = EMOTIONS[saved.emotion] ? saved.emotion : 'holding';
    state.speech = typeof saved.speech === 'string' && saved.speech ? saved.speech : '……';
    state.recentLines = Array.isArray(saved.recentLines) ? saved.recentLines.slice(-5) : [];
    state.lastGreeting = typeof saved.lastGreeting === 'string' ? saved.lastGreeting : '';
    state.result = null; state.resultLine = ''; state.analysis = null; state.lastEval = null; state.preEval = null; state.moveEvalBefore = null;
    state.gameMenuOpen = false;
    state.aiThinking = false; state.chatBusy = false; state.reactionInFlight = 0; state.analysisBusy = false;
    state.apiSource = state.hasApiKey ? 'deepseek' : 'fallback';
    switchScreen('game');
    rendererLog('info', 'game.resumed', { gameId: state.gameId, boardSize: g.size, historyLength: g.history.length, difficulty: state.difficulty, captureGoal: g.captureGoal || 0 });
    buildBoard(); renderChatLog(); renderQuickReplies(); renderComposer(); renderTyping(); renderAllGame();
    if (g.turn === state.aiColor && !g.result) setTimeout(() => { if (state.game === g) scheduleAIMove(); }, 200);
    else schedulePreEval();
    showToast('已继续上次的棋局', 'ok');
  }

  // ------------------------------------------------------------------ 棋盘渲染
  function hoshiPoints(size) {
    const pts = [];
    const low = size === 9 ? 2 : 3, high = size - 1 - low, mid = Math.floor(size / 2);
    const corners = [[low, low], [high, low], [low, high], [high, high]];
    corners.forEach((p) => pts.push(p));
    if (size === 9) { pts.push([mid, mid]); }
    else { pts.push([mid, low], [mid, high], [low, mid], [high, mid], [mid, mid]); }
    return pts;
  }
  function buildGrid(theme, size) {
    const svg = $('board-grid'); if (!svg) return;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const NS = 'http://www.w3.org/2000/svg';
    const unit = 1000 / (size + 1);
    const start = unit, end = 1000 - unit;
    const color = theme.lineColor || '#3a2a1a';
    for (let i = 0; i < size; i++) {
      const p = unit * (i + 1);
      const h = document.createElementNS(NS, 'line'); h.setAttribute('x1', start); h.setAttribute('x2', end); h.setAttribute('y1', p); h.setAttribute('y2', p);
      h.setAttribute('stroke', color); h.setAttribute('stroke-width', size >= 19 ? 1.7 : size >= 13 ? 2 : 2.4); h.setAttribute('stroke-opacity', '0.9');
      svg.appendChild(h);
      const v = document.createElementNS(NS, 'line'); v.setAttribute('y1', start); v.setAttribute('y2', end); v.setAttribute('x1', p); v.setAttribute('x2', p);
      v.setAttribute('stroke', color); v.setAttribute('stroke-width', size >= 19 ? 1.7 : size >= 13 ? 2 : 2.4); v.setAttribute('stroke-opacity', '0.9');
      svg.appendChild(v);
    }
    hoshiPoints(size).forEach(([hx, hy]) => {
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', unit * (hx + 1)); c.setAttribute('cy', unit * (hy + 1)); c.setAttribute('r', size >= 19 ? 6.5 : 7.5); c.setAttribute('fill', color);
      svg.appendChild(c);
    });
  }
  function buildBoard() {
    const g = state.game; if (!g) return;
    const size = g.size; const theme = themeById(state.theme);
    const board = $('board'); if (!board) return;
    board.dataset.size = String(size);
    board.style.setProperty('--coord-start', (100 / (size + 1)) + '%');
    board.style.setProperty('--cell', (100 / (size + 1)) + '%');
    board.style.setProperty('--coord-color', hexToRgba(theme.lineColor || '#3a2a1a', 0.78));
    board.style.setProperty('--board-bg', theme.backgroundColor || '#d9a45f');
    board.style.setProperty('--stone-b-url', 'url("' + theme.blackStone + '")');
    board.style.setProperty('--stone-w-url', 'url("' + theme.whiteStone + '")');
    const wood = $('board-wood'); const grid = $('board-grid');
    if (theme.kind === 'svg') {
      const src = (theme.boards && (theme.boards[String(size)] || theme.boards[size])) || DEFAULT_THEME.boards[String(size)];
      setPlainImage(wood, src); if (grid) grid.setAttribute('hidden', '');
    } else {
      setPlainImage(wood, theme.board); if (grid) grid.removeAttribute('hidden'); buildGrid(theme, size);
    }
    // labels
    const labels = $('board-labels'); labels.innerHTML = '';
    const cols = 'ABCDEFGHJKLMNOPQRST'.slice(0, size);
    for (let i = 0; i < size; i++) {
      const c = document.createElement('span'); c.className = 'coord coord--col'; c.textContent = cols[i];
      c.style.left = ((i + 1) / (size + 1) * 100) + '%'; labels.appendChild(c);
    }
    for (let y = 0; y < size; y++) {
      const r = document.createElement('span'); r.className = 'coord coord--row'; r.textContent = String(size - y);
      r.style.top = ((y + 1) / (size + 1) * 100) + '%'; labels.appendChild(r);
    }
    // points
    const pts = $('board-points'); pts.innerHTML = '';
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'point'; b.dataset.x = String(x); b.dataset.y = String(y);
        b.setAttribute('aria-label', cols[x] + (size - y));
        b.style.left = ((x + 1) / (size + 1) * 100) + '%';
        b.style.top = ((y + 1) / (size + 1) * 100) + '%';
        const ghost = document.createElement('span'); ghost.className = 'ghost'; b.appendChild(ghost);
        const mark = document.createElement('span'); mark.className = 'last-marker'; b.appendChild(mark);
        b.addEventListener('click', () => handlePointClick(x, y));
        b.addEventListener('mouseenter', () => onPointHover(x, y, b, true));
        b.addEventListener('mouseleave', () => onPointHover(x, y, b, false));
        b.addEventListener('focus', () => onPointHover(x, y, b, true));
        b.addEventListener('blur', () => onPointHover(x, y, b, false));
        pts.appendChild(b);
      }
    }
    updateBoard();
  }
  function canPlayerAct() {
    const g = state.game;
    return !!(g && state.screen === 'game' && !g.result && !state.aiThinking && !state.result && g.turn === state.playerColor &&
      !state.counting && !state.proposal && !state.proposalBusy && !state.countRequestBusy);
  }
  function onPointHover(x, y, b, enter) {
    const g = state.game; if (!g) return;
    b.classList.remove('is-hover-legal', 'is-hover-illegal');
    if (!enter) return;
    if (state.lesson) {
      if (!state.lesson || state.lesson.phase !== 'await' || state.lesson.busy) return;
      if (g.board[y][x] !== 0) return;
      b.classList.add('is-hover-legal');
      return;
    }
    if (!canPlayerAct()) return;
    if (g.board[y][x] !== 0) return;
    if (g.whyIllegal(x, y) == null) b.classList.add('is-hover-legal'); else b.classList.add('is-hover-illegal');
  }
  function updateBoard() {
    const g = state.game; const board = $('board'); const pts = $('board-points');
    if (!g || !board || !pts) return;
    const theme = themeById(state.theme);
    const lessonAwait = !!(state.lesson && state.lesson.phase === 'await' && !state.lesson.busy);
    const locked = state.lesson ? !lessonAwait : !canPlayerAct();
    board.classList.toggle('locked', locked);
    board.dataset.hover = locked ? '' : (state.lesson ? (state.lesson.userColor || state.playerColor) : state.playerColor);
    const last = g.history.length ? g.history[g.history.length - 1] : null;
    const lastX = last && last.move !== 'pass' ? last.x : null, lastY = last && last.move !== 'pass' ? last.y : null;
    qsa('.point', pts).forEach((b) => {
      const x = Number(b.dataset.x), y = Number(b.dataset.y);
      const v = g.board[y][x];
      b.classList.remove('is-hover-legal', 'is-hover-illegal');
      b.classList.toggle('last-move', lastX === x && lastY === y);
      b.classList.toggle('has-stone', v !== 0);
      if (v) b.dataset.stone = v === 1 ? 'B' : 'W'; else b.removeAttribute('data-stone');
      let img = qs('img.stone', b);
      if (v) {
        const src = v === 1 ? theme.blackStone : theme.whiteStone;
        if (!img) { img = document.createElement('img'); img.className = 'stone'; img.alt = ''; img.draggable = false; b.appendChild(img); }
        if (img.getAttribute('src') !== src) img.setAttribute('src', src);
      } else if (img) img.remove();
    });
  }

  // ------------------------------------------------------------------ 对局界面
  function renderTurnStatus() {
    const g = state.game; if (!g) return;
    const dot = $('turn-dot'); const st = $('turn-status');
    let text; let cls = 'turn-dot';
    if (state.lesson) {
      const L = state.lesson; const step = lessonStep(); const course = lessonCourse();
      const total = course && Array.isArray(course.steps) ? course.steps.length : 0;
      setText(st, '教学 · ' + (step ? step.title : '') + ' · 第 ' + (L.stepIndex + 1) + ' / ' + total + ' 步');
      if (dot) dot.className = 'turn-dot is-you';
      return;
    }
    if (g.result || state.result) { text = '本局终了'; }
    else if (state.counting) { text = '正在数子……'; cls += ' is-thinking'; }
    else if (state.aiThinking) { text = '大肥鱼正在想……'; cls += ' is-thinking'; }
    else if (g.turn === state.playerColor) { text = '轮到你落子 · 执' + colorName(state.playerColor); cls += ' is-you'; }
    else { text = '轮到大肥鱼落子'; cls += ' is-ai'; }
    if (st) st.textContent = text; if (dot) dot.className = cls;
  }
  function renderGameChrome() {
    const g = state.game; if (!g) return;
    updateBoard(); renderTurnStatus();
    const theme = themeById(state.theme);
    setText($('meta-size'), g.size + ' 路');
    if (g.captureGoal && !state.lesson) setText($('meta-komi'), '吃子模式 · 先提 ' + g.captureGoal + ' 子胜');
    else if (state.handicap && state.colorMode === 'handicap') setText($('meta-komi'), '让 ' + state.handicap.count + ' 子 · 贴 0.5 目');
    else setText($('meta-komi'), '黑贴 ' + (Number.isInteger(g.komi) ? g.komi : 7.5) + ' 目');
    setText($('me-color-label'), '执' + colorName(state.playerColor) + ' · ' + (state.playerColor === 'B' ? '先行' : '后手'));
    setText($('ai-color-label'), '执' + colorName(state.aiColor) + ' · ' + (state.aiColor === 'B' ? '先行' : '后手'));
    if (state.lesson) {
      setText($('me-color-label'), '你的练习');
      setText($('ai-color-label'), '大肥鱼教学');
      setText($('meta-komi'), '教学');
    }
    setText($('captures-me'), String((g.captures && g.captures[state.playerColor]) || 0));
    setText($('captures-ai'), String((g.captures && g.captures[state.aiColor]) || 0));
    const me = $('me-stone-img'); if (me) me.src = state.playerColor === 'B' ? '../../assets/art/08_棋具/01_黑子.png' : '../../assets/art/08_棋具/02_白子.png';
    const ai = $('ai-avatar-img'); if (ai) ai.src = ART_BASE + FORM_DIR[state.form] + '/' + EMOTIONS[state.emotion].file;
    const pcMe = $('player-card-me'); if (pcMe) pcMe.classList.toggle('is-turn', !g.result && !state.aiThinking && g.turn === state.playerColor);
    const pcAi = $('player-card-ai'); if (pcAi) pcAi.classList.toggle('is-turn', !g.result && g.turn === state.aiColor);
    const passBtn = $('btn-pass'); const resignBtn = $('btn-resign');
    if (passBtn) passBtn.disabled = !canPlayerAct();
    const countBtn = $('btn-count');
    if (countBtn) {
      countBtn.disabled = !!g.captureGoal || !canPlayerAct() || state.proposalBusy || state.countRequestBusy;
      setText(countBtn, g.captureGoal ? '吃子模式' : (state.countRequestBusy ? '申请中…' : '申请数子'));
    }
    if (resignBtn) resignBtn.disabled = !g || !!g.result || state.aiThinking || state.counting;
    const pos = $('btn-position'); const sit = $('btn-situation');
    // v0.8.0：大肥鱼思考时也允许打开/关闭/切换判断；判断中再次点击同一按钮可以关闭（不必等结果）。
    const aDisabled = !g || !!g.result || state.counting || !!state.proposal || state.proposalBusy || state.countRequestBusy;
    if (pos) pos.disabled = aDisabled; if (sit) sit.disabled = aDisabled;
    const analysisOpen = !!($('analysis-panel') && !$('analysis-panel').hidden);
    if (pos) { pos.classList.toggle('is-active', analysisOpen && state.analysisType === 'position'); pos.setAttribute('aria-pressed', analysisOpen && state.analysisType === 'position' ? 'true' : 'false'); }
    if (sit) { sit.classList.toggle('is-active', analysisOpen && state.analysisType === 'situation'); sit.setAttribute('aria-pressed', analysisOpen && state.analysisType === 'situation' ? 'true' : 'false'); }
    setText($('btn-position-text'), state.analysisBusy && state.analysisType === 'position' ? '判断中…' : '形势判断');
    setText($('btn-situation-text'), state.analysisBusy && state.analysisType === 'situation' ? '判断中…' : '局势判断');
    renderProposalBar();
    // character + speech
    renderCharacter(); renderSpeech(); renderTyping(); renderComposer(); renderQuickReplies(); renderHud();
  }
  function renderCharacter() {
    const g = state.game; if (!g) return;
    const img = $('character-img'); if (img) { const src = ART_BASE + FORM_DIR[state.form] + '/' + EMOTIONS[state.emotion].file; if (img.dataset.currentSrc !== src) { img.dataset.currentSrc = src; setArtImage(img, src); } }
    setText($('emotion-label'), EMOTIONS[state.emotion] ? EMOTIONS[state.emotion].label : '迎接');
    const stage = $('character-stage'); if (stage) stage.dataset.emotion = state.emotion;
    const ai = $('ai-avatar-img'); if (ai) ai.src = ART_BASE + FORM_DIR[state.form] + '/' + EMOTIONS[state.emotion].file;
  }
  function typingVisible() { return !!(state.game && !state.result && (state.aiThinking || state.chatBusy || state.reactionInFlight > 0 || state.counting || state.proposalBusy || state.countRequestBusy)); }
  function renderSpeech() { setText($('speech-text'), state.speech || '……'); }
  function renderTyping() {
    const box = $('typing'); if (!box) return;
    const show = typingVisible(); box.hidden = !show;
    if (show) setText($('typing-text'), state.counting ? '大肥鱼正在数子……' : (state.aiThinking || state.proposalBusy || state.countRequestBusy) ? '大肥鱼正在想……' : '大肥鱼正在琢磨……');
  }
  function renderComposer() {
    const input = $('chat-input'); const btn = $('btn-send'); if (!input || !btn) return;
    const g = state.game;
    const locked = !g || state.screen !== 'game' || !!state.result || state.aiThinking || state.chatBusy || state.counting || !!state.proposal || state.proposalBusy || state.countRequestBusy;
    input.disabled = locked; btn.disabled = locked;
    if (state.lesson) {
      const lessonPh = state.chatBusy ? '大肥鱼正在想怎么讲……' : '问大肥鱼关于这一课的问题…';
      if (input.placeholder !== lessonPh) input.placeholder = lessonPh;
      return;
    }
    let ph = '和大肥鱼说点什么…';
    if (g && g.result || state.result) ph = '本局已经结束啦';
    else if (state.aiThinking) ph = '大肥鱼正在想这手棋……';
    else if (state.chatBusy) ph = '大肥鱼正在琢磨你的话……';
    else if (state.proposal) ph = (state.proposal.type === 'resign' ? '大肥鱼想认输——请在上方选择同意或继续下' : '大肥鱼想数子——请在上方选择同意或继续下');
    else if (state.proposalBusy || state.countRequestBusy) ph = '大肥鱼正在想……';
    else if (state.pending === 'ai_request') ph = '答复她：好呀 / 不行…';
    else if (state.pending === 'player_request') ph = '再哄哄她，或者说“算了”…';
    if (input.placeholder !== ph) input.placeholder = ph;
  }
  function renderQuickReplies() {
    const box = $('quick-replies'); if (!box) return;
    box.innerHTML = '';
    if (state.lesson) {
      if (state.screen !== 'game' || state.chatBusy || state.lesson.busy) return;
      const lessonItems = state.lesson.phase === 'done' ? ['再讲一遍'] : ['再讲一遍', '为什么？'];
      lessonItems.forEach((t) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = t;
        b.addEventListener('click', () => { playEffect('uiClick'); sendChatText(t, true); });
        box.appendChild(b);
      });
      return;
    }
    if (!state.game || state.result || state.aiThinking || state.chatBusy || state.screen !== 'game' || state.proposal || state.proposalBusy || state.countRequestBusy) return;
    let items = [];
    if (state.pending === 'ai_request') items = ['好呀，重下吧', '不行，自己救'];
    else if (state.pending === 'player_request') items = ['大肥鱼最可爱了，拜托嘛～', '算了，不悔了'];
    items.forEach((t) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = t;
      b.addEventListener('click', () => { playEffect('uiClick'); sendChatText(t, true); });
      box.appendChild(b);
    });
  }
  function pushChatEntry(role, text) {
    const t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!t) return;
    const msg = { role: ['player', 'ai', 'system'].includes(role) ? role : 'ai', text: t.slice(0, 400) };
    state.chatLog.push(msg);
    if (state.chatLog.length > CHAT_LOG_MAX) state.chatLog = state.chatLog.slice(-CHAT_LOG_MAX);
    appendChatNode(msg);
    if (msg.role === 'ai') addRecent(t);
  }
  function appendChatNode(msg) {
    const log = $('chat-log'); if (!log) return;
    const empty = qs('.chat-empty', log); if (empty) empty.remove();
    const node = document.createElement('div'); node.className = 'chat-msg chat-msg--' + msg.role;
    if (msg.role !== 'system') {
      const name = document.createElement('span'); name.className = 'chat-name'; name.textContent = msg.role === 'ai' ? '大肥鱼' : '你'; node.appendChild(name);
    }
    const bubble = document.createElement('div'); bubble.className = 'bubble'; bubble.textContent = msg.text; node.appendChild(bubble);
    log.appendChild(node);
    while (log.children.length > CHAT_LOG_MAX) log.removeChild(log.firstElementChild);
    log.scrollTop = log.scrollHeight;
  }
  function renderChatLog() {
    const log = $('chat-log'); if (!log) return;
    log.innerHTML = '';
    if (!state.chatLog.length) {
      const p = document.createElement('p'); p.className = 'chat-empty'; p.textContent = '还没开口呢……和她说点什么吧。'; log.appendChild(p); return;
    }
    state.chatLog.forEach((m) => appendChatNode(m));
    log.scrollTop = log.scrollHeight;
  }
  function addRecent(line) {
    const t = String(line || '').replace(/\s+/g, ' ').trim().slice(0, 120); if (!t) return;
    if (state.recentLines[state.recentLines.length - 1] !== t) state.recentLines.push(t);
    if (state.recentLines.length > 5) state.recentLines = state.recentLines.slice(-5);
  }

  // ------------------------------------------------------------------ 棋谱/评估辅助
  const { perspective, collectAtariGroupsForColor, classifyPlayerDelta, classifyAI } = window.GameEvaluation;
  function posKey(g) { return state.gameId + ':' + g.history.length + ':' + (g.turn || ''); }
  function readableMoves(limit) {
    const g = state.game; if (!g) return [];
    return g.history.slice(-(limit || 6)).map((h) => (h.color === 'B' ? '黑' : '白') + ' ' + (h.move === 'pass' ? '停一手' : h.move));
  }
  function buildPosition() {
    const g = state.game; if (!g) return null;
    const size = g.size;
    const boardRows = g.board.map((row) => row.map((v) => (v === 1 ? 'X' : v === 2 ? 'O' : '.')).join(''));
    const moves = g.history.map((h, i) => ({ n: i + 1, color: h.color, move: h.move, captures: (h.captured || []).map(([cx, cy]) => GoGame.coordsToGtp(cx, cy, size)) }));
    const lastH = g.history[g.history.length - 1];
    let lastCapture = null;
    if (lastH && lastH.captured && lastH.captured.length) {
      lastCapture = { byColor: lastH.color, by: lastH.color === state.playerColor ? 'player' : 'ai', count: lastH.captured.length, stones: lastH.captured.map(([cx, cy]) => GoGame.coordsToGtp(cx, cy, size)) };
    }
    return {
      rules: 'chinese', komi: g.komi, size, boardRows, moves,
      captures: { black: g.captures.B || 0, white: g.captures.W || 0, player: g.captures[state.playerColor] || 0, ai: g.captures[state.aiColor] || 0 },
      lastMove: lastH ? { color: lastH.color, move: lastH.move, captures: lastCapture ? lastCapture.stones : [], wasPass: lastH.move === 'pass', byPlayer: lastH.color === state.playerColor } : null,
      lastCapture,
      initialStones: g.initialStonesGtp ? g.initialStonesGtp() : [],
      aiAtariGroups: collectAtariGroupsForColor(g, state.aiColor),
      playerAtariGroups: collectAtariGroupsForColor(g, state.playerColor),
    };
  }
  function evalPayload() {
    if (!state.lastEval) return undefined;
    const out = {};
    if (Number.isFinite(state.lastEval.blackWinrate)) out.blackWinrate = Math.round(state.lastEval.blackWinrate * 1000) / 1000;
    if (Number.isFinite(state.lastEval.blackLead)) out.blackLead = Math.round(state.lastEval.blackLead * 10) / 10;
    return Object.keys(out).length ? out : undefined;
  }
  function updateLastEvalFromRoot(root, expectedSide) {
    if (!root) return;
    const cp = root.currentPlayer || expectedSide;
    const bw = cp === 'B' ? Number(root.winrate) : 1 - Number(root.winrate);
    const bl = cp === 'B' ? Number(root.scoreLead) : -Number(root.scoreLead);
    if (Number.isFinite(bw) && Number.isFinite(bl)) state.lastEval = { blackWinrate: bw, blackLead: bl };
  }
  function playAudioForEmotion(emotion) { playVoice(emotion); }

  async function requestPreEval() {
    const g = state.game; if (!g || g.result || !state.api) return;
    const gid = state.gameId; const key = posKey(g); const movesLen = g.history.length;
    rendererLog('info', 'engine.request', { purpose: 'preEval', maxVisits: 40, gameId: gid, historyLength: movesLen });
    try {
      const res = await apiAnalyze({ boardSize: g.size, moves: g.gtpMoves(), initialStones: g.initialStonesGtp(), komi: g.komi, maxVisits: 40 });
      if (!res || !res.ok || state.game !== g || state.gameId !== gid || g.history.length !== movesLen || g.result) return;
      const pp = perspective(res.root, state.playerColor);
      state.preEval = { key: key, winrate: pp.winrate, lead: pp.lead };
      updateLastEvalFromRoot(res.root, state.playerColor);
      const bw = state.playerColor === 'B' ? pp.winrate : 1 - pp.winrate;
      const bl = state.playerColor === 'B' ? pp.lead : -pp.lead;
      maybeAiProposal(g, gid, 1 - pp.winrate, -pp.lead, bw, bl);
    } catch (e) {
      rendererLog('warn', 'engine.request.failed', { purpose: 'preEval', message: String((e && e.message) || e).slice(0, 200) });
    }
  }
  function schedulePreEval() { requestPreEval(); }
  async function ensurePlayerPreEval(g, gid) {
    const key = posKey(g);
    if (state.preEval && state.preEval.key === key) return state.preEval;
    rendererLog('info', 'engine.request', { purpose: 'preEvalForClick', maxVisits: 40, gameId: gid, historyLength: g.history.length });
    try {
      const res = await apiAnalyze({ boardSize: g.size, moves: g.gtpMoves(), initialStones: g.initialStonesGtp(), komi: g.komi, maxVisits: 40 });
      if (!res || !res.ok || state.game !== g || state.gameId !== gid || g.result) return null;
      const pp = perspective(res.root, state.playerColor);
      const pe = { key: key, winrate: pp.winrate, lead: pp.lead };
      state.preEval = pe; return pe;
    } catch (e) {
      rendererLog('warn', 'engine.request.failed', { purpose: 'preEvalForClick', message: String((e && e.message) || e).slice(0, 200) });
      return null;
    }
  }

  // ------------------------------------------------------------------ 玩家落子 / AI 走棋
  async function handlePointClick(x, y) {
    const g = state.game;
    if (!g) return;
    if (state.lesson) { handleLessonPointClick(x, y); return; }
    if (!canPlayerAct()) { if (state.chatBusy) return; if (state.aiThinking) return; return; }
    if (clickBusy) return;
    const why = g.whyIllegal(x, y);
    if (why) { showToast(why, 'warn'); return; }
    rendererLog('info', 'ui.action', { action: 'board.click', x: x, y: y, gameId: state.gameId, historyLength: g.history.length });
    const moveStartedAt = performance.now();
    clickBusy = true;
    const gid = state.gameId; const before = await ensurePlayerPreEval(g, gid);
    clickBusy = false;
    if (state.game !== g || state.gameId !== gid || g.turn !== state.playerColor || !canPlayerAct()) { updateBoard(); return; }
    const res = g.play(x, y);
    if (!res.ok) { showToast(res.message || '这里不能落子', 'warn'); updateBoard(); return; }
    state.pending = null; invalidateGameAnalysisForMove();
    state.moveEvalBefore = before ? { winrate: before.winrate, lead: before.lead } : null; state.preEval = null;
    playStoneSound(res.color, res.captured.length);
    pushChatSystemIfPendingIgnored(false);
    rendererLog('info', 'move.applied', { actor: 'player', gameId: gid, historyLength: g.history.length, color: res.color, captured: res.captured.length, captureGoal: g.captureGoal || 0, elapsedMs: Math.round(performance.now() - moveStartedAt), gameOver: !!g.result });
    renderAllGame(); scheduleSave();
    if (g.result) { await finishGame(); return; }
    refreshOpenAnalysis();
    await scheduleAIMove();
  }
  function pushChatSystemIfPendingIgnored() { /* 悔棋请求被直接落子忽略，不额外刷屏 */ }

  // 引擎失败兜底：随机选一个合法的非自杀落点，避免对局卡在 AI 回合。
  function fallbackAIMove(g) {
    const choices = [];
    for (let y = 0; y < g.size; y++) for (let x = 0; x < g.size; x++) {
      if (g.board[y][x] === 0 && g.legal(x, y)) choices.push([x, y]);
    }
    if (!choices.length) return { move: 'pass', x: null, y: null };
    const [x, y] = choices[randInt(choices.length)];
    return { move: GoGame.coordsToGtp(x, y, g.size), x: x, y: y };
  }

  function cancelAiDelay() {
    if (aiDelayTimer) { clearTimeout(aiDelayTimer); aiDelayTimer = null; }
    const resolve = aiDelayResolve; aiDelayResolve = null;
    if (resolve) resolve(false);
  }
  function waitAiDelay(ms) {
    return new Promise((resolve) => {
      if (!(ms > 0)) { resolve(true); return; }
      aiDelayResolve = resolve;
      aiDelayTimer = setTimeout(() => { aiDelayTimer = null; aiDelayResolve = null; resolve(true); }, ms);
    });
  }
  function pickAiDelayMs() {
    const cfg = AI_DELAY[state.aiDelay] || AI_DELAY.human;
    if (!cfg.maxMs) return 0;
    return cfg.minMs + randInt(cfg.maxMs - cfg.minMs + 1);
  }
  async function scheduleAIMove() {
    const g = state.game;
    if (!g || g.result || g.turn !== state.aiColor || !state.api) return;
    const gid = state.gameId; const seq = ++state.aiMoveSeq;
    const historyLen = g.history.length;
    const avoid = state.aiUndoAvoidMoves.slice(); state.aiUndoAvoidMoves = [];
    const lastH = g.history[g.history.length - 1];
    const allowPass = !!(lastH && lastH.color === state.playerColor && lastH.move === 'pass');
    const before = state.moveEvalBefore; state.moveEvalBefore = null;
    const delayMs = pickAiDelayMs();
    const aiStartedAt = performance.now();
    state.aiDelayPlannedMs = delayMs;
    // v0.8.0：大肥鱼开始思考时保留已打开的判断小窗；落子后再自动重算。
    state.aiThinking = true; state.pending = null;
    renderAllGame();
    if (delayMs > 0) {
      const waited = await waitAiDelay(delayMs);
      if (!waited || state.game !== g || state.gameId !== gid || seq !== state.aiMoveSeq || g.result || !state.aiThinking) return;
      if (g.turn !== state.aiColor) return;
    }
    let res = null;
    const aiRequestStarted = performance.now();
    rendererLog('info', 'engine.request', { purpose: 'aiMove', difficulty: state.difficulty, delayMs: delayMs, gameId: gid, historyLength: historyLen });
    try {
      res = await state.api.getMove({ boardSize: g.size, moves: g.gtpMoves(), initialStones: g.initialStonesGtp(), komi: g.komi, difficulty: state.difficulty, avoidMoves: avoid, allowPass: allowPass });
    } catch (e) {
      rendererLog('warn', 'engine.request.failed', { purpose: 'aiMove', message: String((e && e.message) || e).slice(0, 200) });
      res = null;
    }
    if (state.game !== g || state.gameId !== gid || seq !== state.aiMoveSeq || g.result) return;
    state.aiThinking = false;
    if (!res || !res.ok) {
      // 引擎失败不再让对局卡死：随手下一手合法棋（或停一手），继续对局。
      const fb = fallbackAIMove(g);
      showToast('引擎暂时没有回应，大肥鱼先随手应了一手。', 'warn');
      res = { ok: true, move: fb.move, selected: null, analysis: null, moveLoss: 0, winrateLoss: 0, fallback: true };
    }
    const aiRoot = res.analysis && res.analysis.root ? res.analysis.root : null;
    let playerQuality = 'normal';
    if (before && aiRoot) {
      const aiPersp = perspective(aiRoot, state.aiColor);
      const playerAfter = { winrate: 1 - aiPersp.winrate, lead: -aiPersp.lead };
      playerQuality = classifyPlayerDelta(playerAfter.lead - before.lead, playerAfter.winrate - before.winrate);
    }
    let aiQuality = classifyAI(res.moveLoss, res.winrateLoss, res.selected);
    if (res.move === 'pass') aiQuality = classifyAI(res.moveLoss, res.winrateLoss, null);
    if (aiRoot) {
      updateLastEvalFromRoot(aiRoot, state.aiColor);
      const b = perspective(aiRoot, 'B'); state.lastEval = { blackWinrate: b.winrate, blackLead: b.lead };
    }
    let applied;
    if (res.move === 'pass') applied = g.pass();
    else { const xy = GoGame.gtpToCoords(res.move, g.size); applied = xy ? g.play(xy.x, xy.y) : { ok: false, message: '引擎返回了无法识别的着法' }; }
    if (!applied.ok) {
      // 引擎返回非法着法时同样兜底，保证轮到玩家时能继续。
      const fb = fallbackAIMove(g);
      applied = fb.move === 'pass' ? g.pass() : g.play(fb.x, fb.y);
      if (applied.ok) { aiQuality = 'normal'; playerQuality = 'normal'; showToast('引擎返回的着法无法落盘，已由大肥鱼随手补了一手。', 'warn'); }
      if (!applied.ok) { renderAllGame(); showToast('这一手没能落盘，请点左上菜单里的「重新对局」重开。', 'error'); scheduleSave(); return; }
    }
    state.pending = null; invalidateGameAnalysisForMove();
    playStoneSound(state.aiColor, applied.captured ? applied.captured.length : 0);
    const afterLen = g.history.length;
    rendererLog('info', 'move.applied', { actor: 'ai', gameId: gid, historyLength: afterLen, color: state.aiColor, captured: applied.captured ? applied.captured.length : 0, captureGoal: g.captureGoal || 0, apiElapsedMs: Math.round(performance.now() - aiRequestStarted), totalMs: Math.round(performance.now() - aiStartedAt), gameOver: !!g.result });
    renderAllGame(); scheduleSave();
    if (g.result) { await finishGame(); return; }
    refreshOpenAnalysis();
    schedulePreEval();
    if (aiQuality === 'blunder' || aiQuality === 'mistake' || aiQuality === 'good') {
      const lastAI = g.history[g.history.length - 1]; const undoKey = afterLen + ':' + (lastAI ? lastAI.move : 'pass');
      const allowUndo = (aiQuality === 'blunder' || aiQuality === 'mistake') && state.undoRequestsLeft > 0 && !state.aiUndoAskedMoves.includes(undoKey);
      fireReaction({ event: aiQuality === 'good' ? 'ai_good' : 'ai_blunder', quality: aiQuality, allowUndoRequest: allowUndo, undoKey: undoKey }, { historyLen: afterLen });
    } else if (playerQuality !== 'normal') {
      fireReaction({ event: playerQuality === 'good' ? 'player_good' : 'player_blunder', quality: playerQuality, allowUndoRequest: false }, { historyLen: afterLen });
    }
  }

  function localReactionFallback(event) {
    const pool = event === 'player_blunder' ? ['嘿嘿……这手我可就不客气地收下啦。', '这一步是不是走神啦？我可看见咯。']
      : event === 'player_good' ? ['咦？这一手有点东西，再让我看一眼。', '好手！我刚刚还真没料到。']
      : event === 'ai_blunder' ? ['哎呀，这手走急了……', '等等，刚才那颗子能不能当没看见呀？']
      : event === 'ai_good' ? ['这手我可是认真想过的。', '嘿嘿，这手还算有点把握。']
      : event === 'ai_resign_request' ? ['这盘我差得太远了……要不我认输吧？', '看这棋也没什么机会了，我认输，行不行？', '唔……我算来算去都差好多。要不这局算你赢？']
      : event === 'ai_count_request' ? ['这盘差得有点多了，数子结束吧？', '差不多收完官子了，大肥鱼想数子啦。', '形势已经清楚啦，我们数子吧？']
      : event === 'count_agree' ? ['行，数子吧。', '那就数子结束，我看看差多少。', '好，数目吧。']
      : event === 'count_refuse' ? ['现在数目还早呢，再下几手看看？', '棋盘上还有很多地方没定，先别急嘛。', '形势还没定呢，再下一会儿吧。']
      : event === 'idle_nudge' ? ['……你这手棋想得也太久了吧？茶都要凉了。', '喂，还在看棋盘吗？再不落子我可要当你认输咯。', '想这么久，是不是偷偷在算什么大手段？落子给我看看呀。']
      : ['……嗯，我听着呢。'];
    const line = pool[randInt(pool.length)];
    const emo = EMOTION_FALLBACK[event] || (event === 'ai_resign_request' ? 'pout' : event === 'ai_count_request' ? 'happy' : event === 'count_agree' ? 'happy' : event === 'count_refuse' ? 'pout' : 'thinking');
    return { emotion: emo, line: line };
  }
  async function requestGreeting() {
    const g = state.game; if (!g || !state.api || typeof state.api.reaction !== 'function') return;
    const seq = ++state.reactionSeq; const gid = state.gameId;
    const payload = buildReactionPayload({ event: 'greeting', allowUndoRequest: false });
    clearIdleReminder(); state.reactionInFlight++; renderTyping();
    rendererLog('info', 'ai.reaction.start', { event: 'greeting', historyLength: g.history.length });
    let res = null;
    try { res = await state.api.reaction(payload); } catch (e) { res = null; }
    state.reactionInFlight = Math.max(0, state.reactionInFlight - 1);
    if (state.game !== g || state.gameId !== gid || state.screen !== 'game' || seq !== state.reactionSeq) { renderTyping(); return; }
    let line = res && typeof res.line === 'string' ? res.line.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
    let emo = res && EMOTIONS[res.emotion] ? res.emotion : 'welcome';
    let source = res && res.source === 'deepseek' ? 'deepseek' : 'fallback';
    if (!line) {
      const mode = state.opening && state.opening.mode || 'normal';
      const pool = state.form === 'mature' ? LOCAL_GREETING.mature : (LOCAL_GREETING[mode] || LOCAL_GREETING.normal);
      line = pool[randInt(pool.length)]; emo = mode === 'handicap' || mode === 'nigiri' ? 'holding' : 'welcome';
    }
    state.lastGreeting = line; state.apiSource = source;
    pushChatEntry('ai', line); state.speech = line; state.emotion = emo;
    playVoice(emo); renderAllGame(); scheduleSave();
  }
  function buildReactionPayload(choice) {
    const g = state.game;
    const payload = {
      event: choice.event, form: state.form, difficulty: state.difficulty,
      boardSize: g ? g.size : state.boardSize, moveNumber: g ? g.moveNumber : 0,
      playerColor: state.playerColor, aiColor: state.aiColor,
      allowUndoRequest: choice.event === 'ai_blunder' ? !!choice.allowUndoRequest : false,
      undoRequestsLeft: state.undoRequestsLeft,
      lastMoves: readableMoves(6), recentLines: state.recentLines.slice(-5),
    };
    if (choice.quality) payload.quality = choice.quality;
    if (g) payload.position = buildPosition();
    const ev = evalPayload(); if (ev) payload.evaluation = ev;
    if (choice.event === 'greeting') payload.opening = state.opening || { mode: 'normal' };
    return payload;
  }
  async function fireReaction(choice, ctx) {
    const g = state.game; if (!g || !state.api || typeof state.api.reaction !== 'function') {
      const fb = localReactionFallback(choice.event);
      pushChatEntry('ai', fb.line); state.speech = fb.line; state.emotion = fb.emotion; renderAllGame(); return;
    }
    const seq = ++state.reactionSeq; const gid = state.gameId;
    const payload = buildReactionPayload(choice);
    clearIdleReminder(); state.reactionInFlight++; renderTyping();
    rendererLog('info', 'ai.reaction.start', { event: choice.event, historyLength: g.history.length, pending: state.pending || null });
    let res = null;
    try { res = await state.api.reaction(payload); } catch (e) { res = null; }
    state.reactionInFlight = Math.max(0, state.reactionInFlight - 1);
    if (state.game !== g || state.gameId !== gid || state.screen !== 'game') { renderTyping(); return; }
    if (seq !== state.reactionSeq) { renderTyping(); return; }
    let line = res && typeof res.line === 'string' ? res.line.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
    let emo = res && EMOTIONS[res.emotion] ? res.emotion : (EMOTION_FALLBACK[choice.event] || 'thinking');
    let source = res && res.source === 'deepseek' ? 'deepseek' : 'fallback';
    if (!line) { const fb = localReactionFallback(choice.event); line = fb.line; emo = fb.emotion; }
    state.apiSource = source;
    pushChatEntry('ai', line); state.speech = line; state.emotion = emo;
    // 对局中的常规反应不再每手都放笑声；idle_nudge 的思考提示已在 scheduleIdleReminder 里播放，不再叠加人声。
    if (choice.event !== 'idle_nudge') playVoice(emo, { routine: true });
    if (choice.event === 'ai_blunder' && res && res.wantsUndo === true && payload.allowUndoRequest === true) {
      const historyLen = ctx && typeof ctx.historyLen === 'number' ? ctx.historyLen : g.history.length;
      const unchanged = state.game === g && state.gameId === gid && g.history.length === historyLen && !state.aiThinking && !g.result && !state.result && state.pending === null && g.turn === state.playerColor;
      if (unchanged) {
        state.pending = 'ai_request'; state.undoRequestsLeft = Math.max(0, state.undoRequestsLeft - 1);
        if (choice.undoKey && !state.aiUndoAskedMoves.includes(choice.undoKey)) state.aiUndoAskedMoves.push(choice.undoKey);
        showToast('大肥鱼想悔棋——在下方回复她吧。', 'info'); playEffect('notify'); scheduleSave();
      }
    }
    renderAllGame();
  }

  // ------------------------------------------------------------------ 申请数子 / 大肥鱼的认输·数子提议 / 保存棋谱
  function renderProposalBar() {
    const bar = $('proposal-bar'); if (!bar) return;
    const p = state.proposal;
    const show = !!(p && state.screen === 'game' && state.game && !state.result && !state.gameMenuOpen && !state.settingsOpen);
    bar.hidden = !show;
    if (!show) return;
    setText($('proposal-message'), p.line || '');
    const accept = $('btn-proposal-accept'); const decline = $('btn-proposal-decline');
    if (accept) setText(accept, p.type === 'resign' ? '同意认输' : '同意数子');
    if (decline) setText(decline, p.type === 'resign' ? '再下下' : '继续下');
  }
  function countLeadThreshold(size) { return size >= 19 ? 10 : size >= 13 ? 7 : 4.5; }
  function countDecision(aiWinrate, aiLead, size) {
    const wr = Number(aiWinrate); const lead = Number(aiLead);
    const byWinrate = Number.isFinite(wr) && (wr >= 0.88 || wr <= 0.12);
    const byLead = Number.isFinite(lead) && Math.abs(lead) >= countLeadThreshold(size);
    return !!(byWinrate || byLead);
  }
  async function finishByCountingWithStats(g, blackWinrate, blackLead, reason) {
    if (!g || g.result || state.game !== g) return;
    const wr = Number(blackWinrate); const lead = Number(blackLead);
    if (!Number.isFinite(lead)) { showToast('形势数据还没准备好，请稍后再试。', 'warn'); renderAllGame(); return; }
    state.pending = null; state.proposal = null; state.proposalBusy = false; state.countRequestBusy = false;
    const ls = g.localScore(); const baseDiff = ls.blackScore - ls.whiteScore; const delta = lead - baseDiff;
    const blackScore = Math.round((ls.blackScore + delta / 2) * 10) / 10;
    const whiteScore = Math.round((ls.whiteScore - delta / 2) * 10) / 10;
    const winner = lead > 0 ? 'B' : lead < 0 ? 'W' : 'draw';
    g.setFinalResult({ winner: winner, reason: reason || 'count', margin: Math.round(Math.abs(lead) * 10) / 10, blackScore: blackScore, whiteScore: whiteScore, engine: true });
    state.result = g.result; state.resultEngine = true;
    if (Number.isFinite(wr)) state.lastEval = { blackWinrate: wr, blackLead: lead };
    await finishGame();
  }
  async function fetchProposalLine(event, g) {
    const payload = buildReactionPayload({ event: event, allowUndoRequest: false });
    rendererLog('info', 'ai.reaction.start', { event: event, purpose: 'proposal', historyLength: g.history.length });
    let res = null;
    try { if (state.api && typeof state.api.reaction === 'function') res = await state.api.reaction(payload); } catch (e) { res = null; }
    let line = res && typeof res.line === 'string' ? res.line.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
    let emo = res && EMOTIONS[res.emotion] ? res.emotion : null;
    if (!line) { const fb = localReactionFallback(event); line = fb.line; emo = emo || fb.emotion; }
    return { line: line, emotion: emo || 'thinking', source: res && res.source === 'deepseek' ? 'deepseek' : 'fallback' };
  }
  function presentProposal(type, line, emo, stats) {
    state.proposal = {
      type: type, line: line,
      blackWinrate: stats && Number.isFinite(Number(stats.blackWinrate)) ? Number(stats.blackWinrate) : null,
      blackLead: stats && Number.isFinite(Number(stats.blackLead)) ? Number(stats.blackLead) : null,
    };
    state.proposalBusy = false;
    pushChatEntry('ai', line); state.speech = line; state.emotion = emo || 'thinking';
    playVoice(state.emotion, { routine: true });
    renderAllGame();
  }
  function maybeAiProposal(g, gid, aiWinrate, aiLead, blackWinrate, blackLead) {
    if (!g || g.result || state.game !== g || state.gameId !== gid || state.screen !== 'game') return;
    if (g.captureGoal) return;
    if (state.result || state.aiThinking || state.chatBusy || state.reactionInFlight > 0 || state.proposal || state.proposalBusy ||
      state.pending || state.countRequestBusy || state.counting || state.gameMenuOpen || state.settingsOpen) return;
    if (g.turn !== state.playerColor) return;
    const minMoves = g.size >= 19 ? 16 : g.size >= 13 ? 10 : 7;
    if (g.moveNumber < minMoves) return;
    const wr = Number(aiWinrate); if (!Number.isFinite(wr)) return;
    let type = null;
    if (wr <= 0.08 && !state.aiProposalAsked.resign) type = 'resign';
    else if (wr >= 0.90 && !state.aiProposalAsked.count) type = 'count';
    if (!type) return;
    if (randInt(100) >= 35) return; // 胜负明显时也只是“可能”提出，不每局都催
    state.aiProposalAsked[type] = true;
    state.proposalBusy = true;
    const len = g.history.length;
    renderAllGame();
    (async () => {
      const said = await fetchProposalLine(type === 'resign' ? 'ai_resign_request' : 'ai_count_request', g);
      if (state.game !== g || state.gameId !== gid || state.result || g.result || state.aiThinking || g.history.length !== len ||
        state.proposal || state.pending || state.gameMenuOpen || state.settingsOpen) {
        if (state.game === g && state.gameId === gid) { state.proposalBusy = false; renderAllGame(); }
        return;
      }
      presentProposal(type, said.line, said.emotion, { blackWinrate: blackWinrate, blackLead: blackLead });
      scheduleSave();
    })();
  }
  async function acceptProposal() {
    const p = state.proposal; const g = state.game;
    if (!p || !g || g.result || state.result) return;
    rendererLog('info', 'ui.action', { action: 'proposal.accept', type: p.type, historyLength: g.history.length });
    playEffect('uiClick');
    const type = p.type;
    state.proposal = null;
    if (type === 'resign') {
      pushChatEntry('system', '你同意了大肥鱼认输。');
      g.resign(state.aiColor);
      await finishGame();
      return;
    }
    if (!Number.isFinite(p.blackLead)) { showToast('形势数据还没准备好，请稍后再试。', 'warn'); renderAllGame(); return; }
    pushChatEntry('system', '双方同意数子。');
    await finishByCountingWithStats(g, p.blackWinrate, p.blackLead, 'count');
  }
  function declineProposal() {
    const p = state.proposal; if (!p || !state.game) return;
    rendererLog('info', 'ui.action', { action: 'proposal.decline', type: p.type, historyLength: state.game.history.length });
    playEffect('uiClick');
    state.proposal = null;
    pushChatEntry('system', p.type === 'resign' ? '你让大肥鱼继续下。' : '你选择继续下。');
    renderAllGame(); scheduleSave();
  }
  async function requestCount() {
    const g = state.game;
    if (!g || g.result || state.result || state.screen !== 'game') return;
    if (g.captureGoal) { showToast('吃子模式先提满 ' + g.captureGoal + ' 子的一方直接获胜，不需要申请数子。', 'info'); return; }
    if (!state.api || typeof state.api.analyze !== 'function') { showToast('引擎暂时不可用，没法判断形势。', 'warn'); return; }
    if (state.aiThinking || state.counting || state.chatBusy || state.proposal || state.proposalBusy || state.countRequestBusy) return;
    if (g.turn !== state.playerColor) { showToast('轮到你落子时才能申请数子。', 'info'); return; }
    rendererLog('info', 'ui.action', { action: 'count.request', gameId: state.gameId, historyLength: g.history.length });
    const gid = state.gameId; const len = g.history.length;
    state.countRequestBusy = true; renderAllGame();
    let res = null;
    rendererLog('info', 'engine.request', { purpose: 'count', maxVisits: 80, gameId: gid, historyLength: len });
    try { res = await apiAnalyze({ boardSize: g.size, moves: g.gtpMoves(), initialStones: g.initialStonesGtp(), komi: g.komi, maxVisits: 80 }); } catch (e) {
      rendererLog('warn', 'engine.request.failed', { purpose: 'count', message: String((e && e.message) || e).slice(0, 200) });
      res = null;
    }
    if (state.game !== g || state.gameId !== gid || g.history.length !== len || g.result || state.result || state.gameMenuOpen || state.settingsOpen) {
      if (state.game === g && state.gameId === gid) { state.countRequestBusy = false; renderAllGame(); }
      return;
    }
    if (!res || !res.ok || !res.root) {
      state.countRequestBusy = false; renderAllGame();
      showToast('现在没法判断形势，等大肥鱼算清楚再说。', 'warn');
      return;
    }
    const cp = res.root.currentPlayer || g.turn;
    const blackWinrate = cp === 'B' ? Number(res.root.winrate) : 1 - Number(res.root.winrate);
    const blackLead = cp === 'B' ? Number(res.root.scoreLead) : -Number(res.root.scoreLead);
    const aiWinrate = state.aiColor === 'B' ? blackWinrate : 1 - blackWinrate;
    const aiLead = state.aiColor === 'B' ? blackLead : -blackLead;
    const agree = countDecision(aiWinrate, aiLead, g.size);
    const said = await fetchProposalLine(agree ? 'count_agree' : 'count_refuse', g);
    if (state.game !== g || state.gameId !== gid || g.history.length !== len || g.result || state.result || state.aiThinking || state.gameMenuOpen || state.settingsOpen) {
      if (state.game === g && state.gameId === gid) { state.countRequestBusy = false; renderAllGame(); }
      return;
    }
    state.countRequestBusy = false;
    pushChatEntry('ai', said.line); state.speech = said.line; state.emotion = said.emotion; state.apiSource = said.source;
    playVoice(said.emotion, { routine: true });
    if (agree) {
      pushChatEntry('system', '大肥鱼同意数子。');
      await finishByCountingWithStats(g, blackWinrate, blackLead, 'count');
      return;
    }
    renderAllGame(); scheduleSave();
  }
  function buildGameRecordObject(g) {
    const d = new Date(); const pad = (n) => String(n).padStart(2, '0');
    const playerLabel = String(state.playerNickname || '你').trim() || '你';
    const aiLabel = String(state.aiNickname || '大肥鱼').trim() || '大肥鱼';
    const record = {
      name: '[' + playerLabel + ']vs[' + aiLabel + '] · ' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()),
      source: 'game', boardSize: g.size, komi: g.komi,
      initialStones: (g.initialStones || []).map((s) => ({ color: s.color, x: s.x, y: s.y })),
      moves: g.history.map((h) => ({ color: h.color, move: h.move })),
      result: state.result || g.result || null,
      blackName: state.playerColor === 'B' ? (state.playerNickname || '你') : (state.aiNickname || '大肥鱼'),
      whiteName: state.playerColor === 'B' ? (state.aiNickname || '大肥鱼') : (state.playerNickname || '你'),
    };
    if (state.savedRecordId) record.id = state.savedRecordId;
    return record;
  }
  function reviewCurrentGame(smart) {
    const g = state.game;
    if (!g || !state.api) return;
    try {
      const record = buildGameRecordObject(g); record.smart = !!smart;
      rendererLog('info', 'review.from-result', { historyLength: g.history.length, boardSize: g.size, reason: state.result ? state.result.reason : '' });
      invalidateAsync();
      hideResultOverlay();
      closeSettings();
      openStudyRoot('review', { reviewRecord: record });
    } catch (e) {
      showToast('打开复盘时出了点问题。', 'error');
    }
  }
  async function persistGameRecord(g) {
    if (!g || !state.api || typeof state.api.saveRecord !== 'function') return null;
    try {
      const r = await state.api.saveRecord(buildGameRecordObject(g));
      if (!r || !r.ok) return null;
      if (r.record && r.record.id) state.savedRecordId = r.record.id;
      return r.record || r;
    } catch (e) { return null; }
  }
  async function saveCurrentGameRecord() {
    const g = state.game; if (!g || !state.result || state.recordSaved || state.recordSaving) return;
    if (!state.api || typeof state.api.saveRecord !== 'function') { showToast('棋谱保存功能还没有准备好。', 'warn'); return; }
    rendererLog('info', 'ui.action', { action: 'record.save', gameId: state.gameId, historyLength: g.history.length });
    const seq = ++saveRecordSeq;
    const btn = $('btn-save-record');
    state.recordSaving = true;
    if (btn) { btn.disabled = true; btn.textContent = '保存中…'; }
    let saved = null;
    try {
      saved = await persistGameRecord(g);
    } finally {
      if (seq === saveRecordSeq) state.recordSaving = false;
    }
    if (seq !== saveRecordSeq || state.game !== g || !state.result) return;
    if (!saved) {
      if (btn) { btn.disabled = false; btn.textContent = '保存棋谱'; }
      showToast('保存棋谱失败，请稍后再试。', 'error');
      return;
    }
    state.recordSaved = true;
    if (btn) { btn.disabled = true; btn.textContent = '已保存到我的棋谱'; }
    showToast('这局棋谱已保存到「我的棋谱」', 'ok'); playEffect('notify');
  }

  // ------------------------------------------------------------------ 停一手 / 认输 / 终局
  async function handlePass() {
    const g = state.game; if (!canPlayerAct()) return;
    const gid = state.gameId;
    g.pass(); state.pending = null; invalidateGameAnalysisForMove(); state.preEval = null;
    rendererLog('info', 'move.pass', { actor: 'player', gameId: gid, historyLength: g.history.length, gameOver: !!g.result });
    renderAllGame(); scheduleSave();
    fireReaction({ event: 'player_pass', allowUndoRequest: false }, { historyLen: g.history.length });
    if (g.result) { await finishGame(); return; }
    refreshOpenAnalysis();
    if (g.turn === state.aiColor) await scheduleAIMove();
    else schedulePreEval();
  }
  async function finishGame() {
    const g = state.game; if (!g || !g.result) return;
    const gid = state.gameId;
    invalidateAsync(); state.aiThinking = false; state.chatBusy = false; state.pending = null; state.analysis = null; state.analysisBusy = false; hideAnalysis();
    state.result = g.result;
    rendererLog('info', 'game.finish.begin', { gameId: gid, historyLength: g.history.length, reason: g.result.reason, winner: g.result.winner, capturesB: g.captures ? g.captures.B : 0, capturesW: g.captures ? g.captures.W : 0, memory: rendererMemory() });
    let usedEngine = false;
    if (g.result.reason === 'two_pass' && state.api && !g.result.engine) {
      try {
        state.counting = true; renderTurnStatus(); renderTyping();
        const res = await apiAnalyze({ boardSize: g.size, moves: g.gtpMoves(), initialStones: g.initialStonesGtp(), komi: g.komi, maxVisits: 80 });
        // 终局数子等待引擎期间，玩家可能已从菜单重新开局或退出；过期回调不得继续结算、清档或弹结果层。
        if (state.game !== g || state.gameId !== gid || state.screen !== 'game') return;
        if (res && res.ok && res.root) {
          const cp = res.root.currentPlayer || g.turn;
          const blackLead = cp === 'B' ? Number(res.root.scoreLead) : -Number(res.root.scoreLead);
          const blackWinrate = cp === 'B' ? Number(res.root.winrate) : 1 - Number(res.root.winrate);
          if (Number.isFinite(blackLead)) {
            const ls = g.localScore(); const baseDiff = ls.blackScore - ls.whiteScore; const delta = blackLead - baseDiff;
            const blackScore = Math.round((ls.blackScore + delta / 2) * 10) / 10;
            const whiteScore = Math.round((ls.whiteScore - delta / 2) * 10) / 10;
            const winner = blackLead > 0 ? 'B' : blackLead < 0 ? 'W' : 'draw';
            g.setFinalResult({ winner: winner, reason: 'two_pass', margin: Math.round(Math.abs(blackLead) * 10) / 10, blackScore: blackScore, whiteScore: whiteScore, engine: true });
            state.result = g.result; usedEngine = true; state.resultEngine = true;
            if (Number.isFinite(blackWinrate)) state.lastEval = { blackWinrate: blackWinrate, blackLead: blackLead };
          }
        }
      } catch (e) { /* 回退本地计分 */ }
      if (state.game !== g || state.gameId !== gid || state.screen !== 'game') return;
      state.counting = false;
    }
    usedEngine = !!(g.result && g.result.engine);
    state.resultEngine = usedEngine;
    state.savedGame = null;
    try { if (state.api) await state.api.clearGame(); } catch (e) {}
    if (state.game !== g || state.gameId !== gid || state.screen !== 'game' || !state.result) return;
    rendererLog('info', 'game.finished', { gameId: gid, historyLength: g.history.length, reason: state.result.reason, winner: state.result.winner, resultEngine: !!state.resultEngine, memory: rendererMemory() });
    showResultOverlay();
    renderAllGame();
    playEffect(state.result.winner === state.playerColor ? 'win' : 'lose');
    fireEndReaction();
  }
  async function fireEndReaction() {
    const g = state.game; if (!g) return;
    const seq = ++lastResultReactionSeq;
    const winner = state.result.winner;
    const outcome = winner === 'draw' ? 'draw' : (winner === state.playerColor ? 'player' : 'ai');
    const payload = {
      event: 'game_end', form: state.form, difficulty: state.difficulty, boardSize: g.size, moveNumber: g.moveNumber,
      playerColor: state.playerColor, aiColor: state.aiColor, allowUndoRequest: false, undoRequestsLeft: state.undoRequestsLeft,
      lastMoves: readableMoves(6), recentLines: state.recentLines.slice(-5), position: buildPosition(),
      evaluation: evalPayload(), result: { winner: outcome, margin: state.result.margin, reason: state.result.reason },
    };
    const typing = $('result-typing'); if (typing) typing.hidden = false;
    let res = null;
    try { res = state.api && typeof state.api.reaction === 'function' ? await state.api.reaction(payload) : null; } catch (e) { res = null; }
    if (state.game !== g || seq !== lastResultReactionSeq) return;
    if (typing) typing.hidden = true;
    let line = res && typeof res.line === 'string' && res.line.trim() ? res.line.trim().slice(0, 120) : '';
    let emo = res && EMOTIONS[res.emotion] ? res.emotion : (outcome === 'player' ? 'pout' : 'happy');
    if (!line) line = outcome === 'player' ? '这局是你赢啦。下一盘我可要认真了。' : outcome === 'draw' ? '平分秋色？再来一盘分个高下。' : '承让啦，这盘我记下了。';
    state.resultLine = line; state.apiSource = res && res.source === 'deepseek' ? 'deepseek' : 'fallback';
    setText($('result-line-text'), line);
    if (state.result.winner === state.playerColor) state.emotion = emo; else state.emotion = emo;
    state.speech = line; playVoice(emo);
  }

  function showResultOverlay() {
    const r = state.result; const overlay = $('result-overlay'); if (!r || !overlay) return;
    const g = state.game;
    const winner = r.winner; const isDraw = winner === 'draw'; const playerWin = winner === state.playerColor;
    const card = qs('.result-card', overlay);
    if (card) { card.classList.toggle('is-win', playerWin); card.classList.toggle('is-lose', !playerWin && !isDraw); }
    const isCapture = r.reason === 'capture';
    setText($('result-title'), isDraw ? '和棋' : (colorName(winner) + '胜' + (isCapture ? ' · 吃子胜' : (r.margin != null ? ' ' + fmt(r.margin) + ' 目' : ''))));
    setText($('result-eyebrow'), isDraw ? '这局下成了平手' : (playerWin ? '这一局，你赢了' : '这一局，大肥鱼赢了'));
    let sub = '';
    if (r.reason === 'resign') sub = (winner === state.playerColor ? '大肥鱼认输了' : '你认输了');
    else if (isCapture) sub = '吃子模式：' + colorName(winner) + '方先提满 ' + (r.target || g.captureGoal) + ' 子，立即获胜';
    else if (r.reason === 'count') sub = '双方同意数子，终局结算';
    else sub = '双方连续停一手，终局数子';
    setText($('result-sub'), sub);
    if (isCapture) {
      setText($('result-black'), '提子 ' + ((g.captures && g.captures.B) || 0) + ' 子');
      setText($('result-white'), '提子 ' + ((g.captures && g.captures.W) || 0) + ' 子');
      setText($('result-note'), '9 路吃子模式 · 目标 ' + (r.target || g.captureGoal) + ' 子 · 先达到者胜');
    } else {
      let blackScore = r.blackScore, whiteScore = r.whiteScore;
      if (blackScore == null || whiteScore == null) { const ls = g.localScore(); blackScore = ls.blackScore; whiteScore = ls.whiteScore; }
      setText($('result-black'), '约 ' + fmt(blackScore) + ' 目');
      setText($('result-white'), '约 ' + fmt(whiteScore) + ' 目');
      setText($('result-note'), '含贴目 ' + g.komi + ' 目 · ' + (state.resultEngine ? '引擎判断' : '本地估算'));
    }
    setText($('result-line-text'), '……');
    saveRecordSeq++; state.recordSaving = false; state.recordSaved = false;
    const saveBtn = $('btn-save-record');
    if (saveBtn) { saveBtn.hidden = !(state.api && typeof state.api.saveRecord === 'function'); saveBtn.disabled = false; saveBtn.textContent = '保存棋谱'; }
    const reviewGameBtn = $('btn-review-game');
    if (reviewGameBtn) reviewGameBtn.disabled = false;
    const typing = $('result-typing'); if (typing) typing.hidden = false;
    overlay.hidden = false;
  }
  function hideResultOverlay() { const o = $('result-overlay'); if (o) o.hidden = true; }

  function handleResign() {
    const g = state.game; if (!g || g.result || state.result) return;
    rendererLog('info', 'ui.action', { action: 'resign.open', historyLength: g.history.length });
    setHidden($('resign-modal'), false);
  }
  async function confirmResign() {
    const g = state.game; if (!g || g.result) return;
    rendererLog('info', 'ui.action', { action: 'resign.confirm', historyLength: g.history.length });
    setHidden($('resign-modal'), true);
    g.resign(state.playerColor);
    await finishGame();
  }

  // ------------------------------------------------------------------ 对局菜单（左上三横线）
  function renderGameMenu() {
    const g = state.game; if (!g) return;
    setText($('game-menu-meta'), g.size + ' 路 · 第 ' + g.moveNumber + ' 手 · 当前难度：' + ((DIFFICULTY[state.difficulty] || DIFFICULTY.relaxed).label));
    qsa('#menu-difficulty [data-menu-difficulty]').forEach((b) => {
      const on = b.dataset.menuDifficulty === state.difficulty;
      b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function openGameMenu() {
    if (state.screen !== 'game' || !state.game) return;
    rendererLog('info', 'ui.action', { action: 'menu.open', historyLength: state.game.history.length });
    clearIdleReminder();
    state.gameMenuOpen = true;
    renderGameMenu();
    const m = $('game-menu');
    if (m) { m.hidden = false; m.setAttribute('aria-hidden', 'false'); }
    const btn = $('btn-menu'); if (btn) btn.setAttribute('aria-expanded', 'true');
    playEffect('uiOpen');
  }
  function closeGameMenu(resumeIdle = true) {
    state.gameMenuOpen = false;
    const m = $('game-menu');
    if (m) { m.hidden = true; m.setAttribute('aria-hidden', 'true'); }
    const btn = $('btn-menu'); if (btn) btn.setAttribute('aria-expanded', 'false');
    if (resumeIdle && state.screen === 'game' && idleAllowed()) scheduleIdleReminder();
  }
  function changeGameDifficulty(key) {
    if (!DIFFICULTY[key] || state.difficulty === key) return;
    state.difficulty = key;
    if (state.settings) state.settings.difficulty = key;
    playEffect('uiOption');
    renderGameMenu();
    setText($('option-hint'), DIFFICULTY[key].hint);
    if (state.api) state.api.saveSettings({ difficulty: key }).then((s) => { if (s) state.settings = s; }).catch(() => {});
    scheduleSave();
    showToast('难度已改为「' + DIFFICULTY[key].label + '」，从下一手起生效。', 'ok');
  }
  async function exitGameFromMenu(save) {
    const g = state.game; if (!g) return;
    rendererLog('info', 'ui.action', { action: save ? 'menu.saveExit' : 'menu.discardExit', gameId: state.gameId, historyLength: g.history.length });
    playEffect('uiOption');
    closeGameMenu(false);
    invalidateAsync();
    clearIdleReminder();
    hideAnalysis(); state.analysis = null; state.analysisBusy = false;
    let recordSaved = false;
    if (save) {
      if (g.history.length > 0 || state.result || g.result) recordSaved = !!(await persistGameRecord(g));
      await flushSave();
    }
    else {
      state.savedGame = null;
      try { if (state.api) await state.api.clearGame(); } catch (e) { /* 忽略清档失败 */ }
    }
    const savedOk = save && !!state.savedGame;
    hideResultOverlay();
    setHidden($('resign-modal'), true); setHidden($('settings-modal'), true); state.settingsOpen = false;
    state.result = null; state.pending = null; state.game = null;
    switchScreen('title');
    renderTitle();
    const savedMsg = save ? (savedOk ? (recordSaved ? '已保存并退出对局，棋谱已存入「我的棋谱」' : '已保存并退出对局') : '已退出对局（保存失败）') : '已退出，本局未保存';
    showToast(savedMsg, savedOk || !save ? (save ? 'ok' : 'warn') : 'warn');
  }
  function restartGameFromMenu() {
    const g = state.game; if (!g) return;
    rendererLog('info', 'ui.action', { action: 'menu.restart', historyLength: g.history.length });
    const cfg = state.gameConfig || { size: state.boardSize, colorMode: state.colorMode, handicapGiver: state.handicapGiver, handicapCount: state.handicapCount };
    const keep = {
      size: cfg.size, difficulty: state.difficulty, colorMode: cfg.colorMode,
      handicapGiver: cfg.handicapGiver === 'player' ? 'player' : 'ai',
      handicapCount: [2, 3, 4, 5].includes(Number(cfg.handicapCount)) ? Number(cfg.handicapCount) : 2,
    };
    playEffect('uiOption');
    closeGameMenu(false);
    invalidateAsync(); hideAnalysis(); state.analysis = null; state.analysisBusy = false;
    hideResultOverlay(); setHidden($('resign-modal'), true); setHidden($('settings-modal'), true); state.settingsOpen = false;
    state.savedGame = null; state.result = null;
    if (cfg.colorMode === 'nigiri') {
      state.game = null;
      state.boardSize = keep.size; state.difficulty = keep.difficulty; state.colorMode = 'nigiri';
      state.handicapGiver = keep.handicapGiver; state.handicapCount = keep.handicapCount;
      try { if (state.api) state.api.clearGame().catch(() => {}); } catch (e) { /* 忽略清档失败 */ }
      switchScreen('title');
      renderTitle();
      state.titleView = 'setup';
      renderTitleView();
      openNigiriModal();
      showToast('按原设置重新猜先', 'info');
      return;
    }
    state.boardSize = keep.size; state.difficulty = keep.difficulty; state.colorMode = keep.colorMode;
    state.handicapGiver = keep.handicapGiver; state.handicapCount = keep.handicapCount;
    beginGame(makeConfig({}));
    showToast('已按原设置重新开局', 'ok');
  }
  function renderAllGame() {
    if (!state.game) return;
    renderGameChrome();
    renderProposalBar();
    renderCharacter(); renderSpeech(); renderTyping(); renderComposer(); renderQuickReplies(); renderHud();
    if (idleAllowed()) scheduleIdleReminder();
    else if (!idleAllowed()) clearIdleReminder();
  }

  // ------------------------------------------------------------------ 太久没落子时的提醒
  function idleAllowed() {
    const g = state.game;
    return !!(g && state.screen === 'game' && !g.result && !state.result && g.turn === state.playerColor &&
      !state.lesson &&
      !state.aiThinking && !state.chatBusy && !state.counting && state.reactionInFlight === 0 &&
      !state.gameMenuOpen && !state.settingsOpen && !state.analysisBusy &&
      !state.proposal && !state.proposalBusy && !state.countRequestBusy);
  }
  function clearIdleReminder() {
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
  }
  function scheduleIdleReminder() {
    clearIdleReminder();
    if (!idleAllowed()) return;
    const g = state.game; const gid = state.gameId; const len = g.history.length;
    idleTimer = setTimeout(() => {
      idleTimer = null;
      if (!idleAllowed() || state.game !== g || state.gameId !== gid || g.history.length !== len) return;
      // v0.8.0 修订：思考提醒不再用深按提示音 / Hmm 人声，改为轻柔的玻璃悬停提示。
      playEffect('thinkingCue');
      fireReaction({ event: 'idle_nudge', allowUndoRequest: false }, { historyLen: len });
    }, IDLE_NUDGE_MS);
  }

  // ------------------------------------------------------------------ 形势/局势判断
  function clearOwnership() {
    $('board-ownership').replaceChildren();
  }

  function showPosition(position) {
    window.KataPosition.show(position, '');
    const layer = document.createDocumentFragment();
    const size = position.boardSize;
    position.marks.forEach((mark, i) => {
      if (!mark) return;
      const el = document.createElement('span');
      el.className = 'ownership-square ownership-square--' + mark.side;
      const x = i % size, y = Math.floor(i / size);
      el.style.left = (x + 1) * 100 / (size + 1) + '%';
      el.style.top = (y + 1) * 100 / (size + 1) + '%';
      el.style.opacity = mark.opacity;
      el.dataset.x = x;
      el.dataset.y = y;
      el.dataset.side = mark.side;
      layer.appendChild(el);
    });
    $('board-ownership').replaceChildren(layer);
  }

  function hideAnalysis() {
    state.analysisSeq = (state.analysisSeq || 0) + 1;
    state.analysisBusy = false;
    state.analysisType = null;
    state.analysisStale = false;
    const p = $('analysis-panel'); if (p) p.hidden = true;
    const t = $('analysis-territory'); if (t) { t.hidden = true; t.textContent = ''; }
    const b = $('analysis-body'); if (b) b.innerHTML = '';
    const n = $('analysis-note'); if (n) n.innerHTML = '';
    clearOwnership();
  }
  function clearAnalysisPanel() { hideAnalysis(); state.analysis = null; renderGameChrome(); }
  function clampAnalysisPos(left, top) {
    const p = $('analysis-panel'); if (!p) return { left: left, top: top };
    const w = p.offsetWidth || 306; const h = p.offsetHeight || 150;
    const pad = 8; const topPad = state.windowMode === 'fullscreen' ? 8 : 46;
    return {
      left: Math.round(Math.max(pad, Math.min(Math.max(pad, window.innerWidth - w - pad), left))),
      top: Math.round(Math.max(topPad, Math.min(Math.max(topPad, window.innerHeight - h - pad), top))),
    };
  }
  function ensureAnalysisPlacement(force) {
    const p = $('analysis-panel'); if (!p) return;
    if (!state.analysisPos || force) {
      const w = Math.min(306, window.innerWidth - 24);
      state.analysisPos = { left: Math.max(12, window.innerWidth - w - 20), top: state.windowMode === 'fullscreen' ? 16 : 92 };
    }
    const pos = clampAnalysisPos(state.analysisPos.left, state.analysisPos.top);
    state.analysisPos = pos;
    p.style.left = pos.left + 'px'; p.style.top = pos.top + 'px'; p.style.right = 'auto';
  }
  function bindAnalysisDrag() {
    const head = qs('.analysis-head'); const panel = $('analysis-panel'); if (!head || !panel) return;
    let drag = null;
    head.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (e.target && typeof e.target.closest === 'function' && e.target.closest('#btn-analysis-close')) return;
      const r = panel.getBoundingClientRect();
      drag = { px: e.clientX, py: e.clientY, left: r.left, top: r.top };
      try { head.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
      e.preventDefault();
    });
    head.addEventListener('pointermove', (e) => {
      if (!drag) return;
      state.analysisPos = clampAnalysisPos(drag.left + (e.clientX - drag.px), drag.top + (e.clientY - drag.py));
      panel.style.left = state.analysisPos.left + 'px'; panel.style.top = state.analysisPos.top + 'px'; panel.style.right = 'auto';
    });
    const end = () => { drag = null; };
    head.addEventListener('pointerup', end); head.addEventListener('pointercancel', end);
    window.addEventListener('resize', () => {
      if (state.analysisPos && $('analysis-panel') && !$('analysis-panel').hidden) ensureAnalysisPlacement(false);
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.screen === 'game' && (state.analysis || state.analysisType) && !state.gameMenuOpen && !state.settingsOpen) { hideAnalysis(); state.analysis = null; renderGameChrome(); }
    });
  }
  // 盘面变化后让旧结果失效，但保留小窗与当前判断类型；随后由 refreshOpenAnalysis 自动刷新。
  function invalidateGameAnalysisForMove() {
    const panel = $('analysis-panel');
    if (!panel || panel.hidden || !state.analysisType) return;
    state.analysisSeq = (state.analysisSeq || 0) + 1;
    state.analysisBusy = false;
    state.analysisStale = true;
    state.analysis = null;
    clearOwnership();
    // 恢复之前的界面/行为：小窗开着时落子就自动重算（不新增“停止/自动判断”按钮）。
    setText($('analysis-body'), '盘面已变化，正在重新判断…');
    setText($('analysis-note'), '落子后会自动刷新；也可以再点上方按钮关闭或切换。');
    const terr = $('analysis-territory'); if (terr) { terr.hidden = true; terr.textContent = ''; }
    renderGameChrome();
  }
  function refreshOpenAnalysis() {
    const panel = $('analysis-panel');
    if (panel && !panel.hidden && state.analysisType && state.game && !state.game.result) requestAnalysis(state.analysisType, { auto: true });
  }
  // 形势/局势判断：
  // - 再次点击已打开的同类型按钮 = 关闭；点另一类型 = 切换；
  // - 大肥鱼思考期间也可用；每次落子后若小窗开着会自动重算。
  async function requestAnalysis(type, opts) {
    const auto = !!(opts && opts.auto);
    const g = state.game;
    if (!g || g.result || state.counting || !!state.proposal || state.proposalBusy || state.countRequestBusy || !state.api) return;
    const panel = $('analysis-panel');
    const isOpen = !!(panel && !panel.hidden);
    if (!auto && isOpen && state.analysisType === type) {
      hideAnalysis(); state.analysis = null; renderGameChrome();
      return;
    }
    const gid = state.gameId;
    const seq = (state.analysisSeq || 0) + 1;
    rendererLog('info', 'ui.action', { action: 'analysis.request', type: type, auto: auto, gameId: gid, historyLength: g.history.length });
    rendererLog('info', 'engine.request', { purpose: type, auto: auto, maxVisits: type === 'position' ? 160 : 120, gameId: gid, historyLength: g.history.length });
    state.analysisSeq = seq;
    state.analysisBusy = true; state.analysisType = type; state.analysisStale = false; state.analysis = null;
    clearOwnership();
    if (panel) { panel.hidden = false; ensureAnalysisPlacement(); }
    const terr = $('analysis-territory');
    setText($('analysis-title'), type === 'position' ? '形势判断' : '局势判断');
    setText($('analysis-body'), '正在判断…'); setText($('analysis-note'), 'KataGo 正在看这盘棋……');
    if (terr) { terr.hidden = true; terr.textContent = ''; }
    renderGameChrome();
    let res;
    try {
      const req = window.KataPosition.snapshot(g);
      res = type === 'position'
        ? await state.api.judgePosition(req)
        : await apiAnalyze({ ...req, maxVisits: 120 });
    } catch (e) {
      rendererLog('warn', 'engine.request.failed', { purpose: type, auto: auto, message: String((e && e.message) || e).slice(0, 200) });
      res = { ok: false, error: '无法连接 KataGo' };
    }
    if (state.game !== g || state.gameId !== gid || state.analysisSeq !== seq ||
        state.analysisType !== type || g.result || state.screen !== 'game') return;
    state.analysisBusy = false;
    if (!res || !res.ok) {
      const error = (res && res.error) || '引擎没有回应';
      setText($('analysis-body'), '暂时判断不了：' + error);
      setText($('analysis-note'), '请检查 KataGo 状态后重试。');
      state.analysis = { type, error };
    } else if (type === 'position') {
      state.analysis = window.KataPosition.present(res, g);
      showPosition(state.analysis);
    } else {
      const cp = res.root.currentPlayer || g.turn;
      const blackWinrate = cp === 'B' ? Number(res.root.winrate) : 1 - Number(res.root.winrate);
      const blackLead = cp === 'B' ? Number(res.root.scoreLead) : -Number(res.root.scoreLead);
      state.lastEval = { blackWinrate, blackLead };
      const b = pct(blackWinrate); const w = 100 - b; const aiW = state.aiColor === 'B' ? b : w;
      setText($('analysis-title'), '局势判断');
      setText($('analysis-body'), '黑棋胜率 ' + b + '% · 白棋胜率 ' + w + '%（大肥鱼 ' + aiW + '%）');
      setText($('analysis-note'), 'KataGo 胜率判断 · ' + g.size + ' 路（估算，仅供参考）');
      const terr2 = $('analysis-territory'); if (terr2) { terr2.hidden = true; terr2.textContent = ''; }
      state.analysis = { type: 'situation', blackWinrate: Math.round(blackWinrate * 1000) / 1000, currentPlayer: cp };
    }
    ensureAnalysisPlacement(false);
    if (!auto) playEffect('uiClick');
    renderGameChrome();
  }

  // ------------------------------------------------------------------ 聊天与悔棋
  function canPlayerUndo() {
    const g = state.game;
    if (!g || g.result || state.result || state.aiThinking) return false;
    if (g.turn !== state.playerColor) return false;
    return g.history.some((h) => h.color === state.playerColor);
  }
  function localChatFallback(text, ctx) {
    const msg = String(text || ''); const accept = /(好呀|好的|好吧|行|可以|答应|同意|准了|重下|悔吧|没问题|依你)/.test(msg);
    const refuse = /(不行|不要|不好|拒绝|不答应|不悔|自己救|不干|没门|不许)/.test(msg);
    const praise = /(可爱|最好了|漂亮|厉害|拜托|求你|求求|夸夸|喜欢|爱你|嘛)/.test(msg);
    const cancel = /(算了|不悔了|继续下|继续|没事)/.test(msg);
    const R = (emotion, reply, decision) => ({ ok: true, source: 'fallback', emotion: emotion, reply: reply, decision: decision });
    if (ctx.pending === 'ai_request') {
      if (accept && !refuse) return R('happy', '说好了可不许反悔——那我重新下一手咯！', 'accept_ai_undo');
      if (refuse) return R('pout', '哼，那我自己救！你看着吧。', 'decline_ai_undo');
      return R('thinking', '所以……刚才那手，能不能让我重下呀？', 'none');
    }
    if (ctx.pending === 'player_request') {
      if (cancel) return R('pout', '好嘛，不悔就不悔，我们继续下。', 'decline_player_undo');
      if ((accept || praise) && ctx.canUndo) return R('happy', '这还差不多……好啦，棋盘退回去，我们重新来。', 'accept_player_undo');
      return R('coquettish', '想悔棋呀？先说说你准备怎么补偿我——光说好听的还不够哦。', 'hold_player_request');
    }
    if (/(悔棋|悔一步|重下|拿回|悔一?手|退回)/.test(msg)) {
      if (!ctx.canUndo) return R('thinking', '现在可悔不了哦，得等你下过一手、而且轮到你的时候才行。', 'none');
      return R('coquettish', '想悔棋呀？先说说你准备怎么补偿我——光说好听的还不够哦。', 'hold_player_request');
    }
    if (/(吃|提|断|围|征|杀|紧气|收气)/.test(msg) && /(你|你的|大肥鱼|子|棋|龙)/.test(msg)) {
      const lines = [
        '想提我的子？哼，先看看你自己的气够不够长——我可盯着呢。',
        '想吃我？没门，这几颗子我还要留着过年呢。',
        '哎呀，被你发现了……别急，我这就带着它们跑路。',
        '威胁我？我偏要在这里多撑一口气给你看。',
      ];
      return R(randInt(2) ? 'pout' : 'surprised', lines[randInt(lines.length)], 'none');
    }
    if (praise) return R('happy', '嘿嘿，谢谢你——不过我可不会因为一句好话就让棋哦。', 'none');
    if (cancel) return R('thinking', '嗯嗯，那就继续下吧，我等着你的下一手。', 'none');
    return R('happy', '我在听呢。棋盘上可别走神，我可不会手下留情哦。', 'none');
  }
  function legalDecisionForContext(decision, pending, canUndo) {
    if (pending === 'ai_request') return ['accept_ai_undo', 'decline_ai_undo', 'none'].includes(decision) ? decision : 'none';
    if (pending === 'player_request') {
      if (decision === 'accept_player_undo' && !canUndo) return 'decline_player_undo';
      return ['accept_player_undo', 'decline_player_undo', 'hold_player_request'].includes(decision) ? decision : 'hold_player_request';
    }
    if (decision === 'accept_player_undo' && !canUndo) return 'none';
    return ['none', 'accept_player_undo', 'decline_player_undo', 'hold_player_request'].includes(decision) ? decision : 'none';
  }
  function undoAiAndReplay(lastMove) {
    const g = state.game; if (!g) return;
    const r = g.undo(1);
    if (!r.ok) { state.pending = null; renderAllGame(); return; }
    state.pending = null; state.preEval = null; state.moveEvalBefore = null; invalidateGameAnalysisForMove();
    state.aiUndoAvoidMoves = lastMove && lastMove !== 'pass' ? [lastMove] : [];
    pushChatEntry('system', '棋盘退回一手，大肥鱼重新想想。');
    playEffect('undo'); renderAllGame(); scheduleSave(); refreshOpenAnalysis();
    if (g.turn === state.aiColor) setTimeout(() => { if (state.game === g) scheduleAIMove(); }, 300);
    else schedulePreEval();
  }
  function applyPlayerUndo() {
    const g = state.game; if (!g || !g.history.length) { state.pending = null; renderAllGame(); return; }
    const last = g.history[g.history.length - 1];
    let count = 1;
    if (last.color === state.aiColor && g.history.length >= 2) count = 2;
    const r = g.undo(count);
    if (!r.ok) { state.pending = null; renderAllGame(); return; }
    state.pending = null; state.preEval = null; state.moveEvalBefore = null; invalidateGameAnalysisForMove(); state.result = null; state.resultEngine = false;
    pushChatEntry('system', count === 2 ? '棋盘退了两手，轮到你重新落子。' : '棋盘退回一手，轮到你重新落子。');
    playEffect('undo'); renderAllGame(); scheduleSave(); refreshOpenAnalysis();
    if (g.turn === state.playerColor) schedulePreEval();
  }
  async function sendChatText(text, fromChip) {
    const msg = String(text == null ? '' : text).trim().slice(0, 400);
    const g = state.game; if (!msg || !g || state.screen !== 'game' || state.result || state.chatBusy || state.aiThinking) return;
    rendererLog('info', 'ui.action', { action: 'chat.send', gameId: state.gameId, historyLength: g.history.length, messageLength: msg.length });
    const lessonMode = !!state.lesson;
    const canUndo = lessonMode ? false : canPlayerUndo();
    const historySnapshot = g.history.length; const turnSnapshot = g.turn; const gid = state.gameId;
    const chatHistory = state.chatLog.slice(-20).map((m) => ({ role: m.role === 'player' || m.role === 'ai' ? m.role : 'system', text: m.text }));
    const pending = lessonMode ? null : state.pending;
    const payload = {
      message: msg, form: state.form, difficulty: state.difficulty, boardSize: g.size,
      playerColor: state.playerColor, aiColor: state.aiColor, moveNumber: g.moveNumber,
      pending: pending, canPlayerUndo: canUndo, undoRequestsLeft: state.undoRequestsLeft,
      lastMoves: readableMoves(6), chatHistory: chatHistory, position: buildPosition(),
      evaluation: evalPayload() || undefined, result: null,
      opening: pending === null && !g.history.length ? state.opening : undefined,
      lesson: lessonMode ? buildLessonChatContext() : undefined,
    };
    const seq = ++state.chatSeq;
    state.chatBusy = true;
    pushChatEntry('player', msg);
    renderAllGame();
    let res = null;
    rendererLog('info', 'ai.chat.start', { gameId: gid, historyLength: historySnapshot, messageLength: msg.length });
    try { res = await state.api.chat(payload); } catch (e) {
      rendererLog('warn', 'ai.chat.failed', { gameId: gid, message: String((e && e.message) || e).slice(0, 200) });
      res = null;
    }
    if (seq !== state.chatSeq || state.game !== g || state.gameId !== gid) return;
    state.chatBusy = false;
    let reply = '', emotion = 'happy', decision = 'none', source = 'fallback';
    if (res && typeof res === 'object') {
      if (res.emotion && EMOTIONS[res.emotion]) emotion = res.emotion;
      if (typeof res.reply === 'string' && res.reply.trim()) reply = res.reply.replace(/\s+/g, ' ').trim().slice(0, 220);
      if (typeof res.decision === 'string') decision = res.decision;
      source = res.source === 'deepseek' ? 'deepseek' : 'fallback';
    } else {
      const fb = localChatFallback(msg, { pending: pending, canUndo: canUndo }); reply = fb.reply; emotion = fb.emotion; decision = fb.decision;
    }
    if (!reply) {
      if (lessonMode) {
        const lf = lessonLocalReply(msg);
        reply = lf.reply;
        if (!res) { emotion = EMOTIONS[lf.emotion] ? lf.emotion : 'thinking'; decision = 'none'; }
      } else {
        const fb = localChatFallback(msg, { pending: pending, canUndo: canUndo });
        reply = fb.reply;
        if (!res) { emotion = fb.emotion; decision = fb.decision; }
      }
    }
    if (lessonMode) {
      if (!reply) { const lf = lessonLocalReply(msg); reply = lf.reply; if (!res) emotion = lf.emotion || 'thinking'; }
      state.apiSource = source;
      pushChatEntry('ai', reply);
      state.speech = reply; state.emotion = EMOTIONS[emotion] ? emotion : 'thinking'; state.pending = null;
      playVoice(state.emotion);
      renderAllGame();
      return;
    }
    const validDecision = legalDecisionForContext(decision, pending, canUndo);
    state.apiSource = source;
    pushChatEntry('ai', reply);
    state.speech = reply; state.emotion = emotion;
    playVoice(emotion);
    const unchanged = g.history.length === historySnapshot && g.turn === turnSnapshot && state.gameId === gid;
    // 只有棋盘与悔棋请求都仍停在发消息时的状态，才允许这次回复改动 pending；
    // 否则清空/恢复旧 pending 会复活已经作废的悔棋请求，或覆盖刚产生的 AI 请求。
    if (unchanged && state.pending === pending) {
      if (validDecision === 'accept_ai_undo' && pending === 'ai_request') {
        const last = g.history[g.history.length - 1];
        undoAiAndReplay(last ? last.move : null);
      } else if (validDecision === 'decline_ai_undo') {
        state.pending = null;
      } else if (validDecision === 'accept_player_undo') {
        applyPlayerUndo();
      } else if (validDecision === 'decline_player_undo') {
        state.pending = null;
      } else if (validDecision === 'hold_player_request') {
        state.pending = 'player_request';
      }
    }
    renderAllGame(); scheduleSave();
  }
  function bindChat() {
    const form = $('composer');
    if (form) form.addEventListener('submit', (e) => { e.preventDefault(); const input = $('chat-input'); const text = input ? input.value : ''; if (input) input.value = ''; sendChatText(text, false); });
    qsa('#quick-replies .chip').forEach(() => {});
  }

  // ------------------------------------------------------------------ 存档
  function hasProgress() {
    const g = state.game; if (!g) return false;
    return g.history.length > 0 || state.chatLog.some((m) => m.role === 'ai' || m.role === 'player');
  }
  function buildSnapshot() {
    const g = state.game; if (!g || g.result) return null;
    return {
      version: 2, game: g.toJSON(), form: state.form, difficulty: state.difficulty, boardSize: g.size,
      captureMode: state.captureMode, captureGoal: g.captureGoal || 0,
      colorMode: state.colorMode, playerColor: state.playerColor, aiColor: state.aiColor,
      opening: state.opening, handicap: state.handicap,
      chatLog: state.chatLog.slice(-40).map((m) => ({ role: m.role, text: m.text })),
      pending: state.pending, undoRequestsLeft: state.undoRequestsLeft,
      aiUndoAskedMoves: state.aiUndoAskedMoves.slice(), aiUndoAvoidMoves: [],
      emotion: state.emotion, speech: state.speech, recentLines: state.recentLines.slice(-5),
      lastGreeting: state.lastGreeting, savedAt: Date.now(),
    };
  }
  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { saveTimer = null; flushSave(); }, 260);
  }
  async function flushSave() {
    if (!state.api) return;
    const snap = buildSnapshot();
    if (!snap) return;
    try { const r = await state.api.saveGame(snap); if (r && r.ok !== false) state.savedGame = snap; } catch (e) { /* 忽略存档失败提示 */ }
  }

  // ------------------------------------------------------------------ 设置弹窗
  function initialDraft() {
    return {
      theme: state.theme, background: state.background, windowMode: state.windowMode,
      resolution: state.resolution, form: state.form === 'mature' ? 'mature' : 'q',
      aiDelay: AI_DELAY[state.aiDelay] ? state.aiDelay : 'human',
      playerNickname: state.playerNickname, aiNickname: state.aiNickname,
      coordinateStyle: state.coordinateStyle,
    };
  }
  function populateSettingsModal() {
    const d = state.draft || (state.draft = initialDraft());
    const feedback = $('settings-feedback');
    if (feedback) { feedback.textContent = ''; feedback.classList.remove('is-ok', 'is-error'); }
    const provider = $('select-provider'); if (provider) provider.value = state.provider;
    const base = $('input-api-base'); if (base) base.value = state.apiBase;
    const model = $('input-model'); if (model) model.value = state.deepseekModel;
    const key = $('input-api-key'); if (key) { key.value = ''; key.type = 'password'; key.placeholder = state.hasApiKey ? ('已保存 ' + (state.apiKeyMasked || '••••') + '（留空不修改）') : 'sk-…（留空表示不修改）'; }
    const toggle = $('btn-toggle-key'); if (toggle) { toggle.textContent = '显示'; toggle.setAttribute('aria-pressed', 'false'); }
    const hint = $('provider-hint'); if (hint) hint.textContent = state.provider === 'custom' ? '自定义 OpenAI 兼容接口：填写完整 API 地址（通常以 /v1 结尾）和模型 id；仅支持 https，本机代理可用 localhost。' : '使用 DeepSeek 官方接口：地址默认 https://api.deepseek.com，模型默认 deepseek-flash；可点「获取模型列表」自动填入当前可用模型。';
    const modelsStatus = $('models-status'); if (modelsStatus) modelsStatus.textContent = '';
    const list = $('models-list'); if (list) list.innerHTML = '';
    renderFetchedModels();
    const sound = $('chk-sound'); if (sound) sound.checked = !!state.sound;
    const voice = $('chk-voice'); if (voice) voice.checked = !!state.voice;
    const pn = $('input-player-nickname'); if (pn) pn.value = d.playerNickname || state.playerNickname || '你';
    const an = $('input-ai-nickname'); if (an) an.value = d.aiNickname || state.aiNickname || '大肥鱼';
    const engTitle = $('engine-info-title'); const engMsg = $('engine-info-msg');
    if (engTitle) engTitle.textContent = state.engine && state.engine.ready ? 'KataGo 已就绪' : (state.engine && state.engine.status === 'error' ? 'KataGo 不可用' : '引擎准备中');
    if (engMsg) engMsg.textContent = (state.engine && state.engine.message) || '正在唤醒 KataGo…';
    const av = $('about-version'); if (av) av.textContent = 'v' + state.info.version + ' · 测试版本';
    renderUpdateUI();
    switchSettingsTab(state.settingsTab || 'provider');
    syncDraftControls();
    renderApiStatus(); renderHud();
  }
  function switchSettingsTab(tab) {
    state.settingsTab = tab;
    qsa('[data-settings-tab]').forEach((b) => { const on = b.dataset.settingsTab === tab; b.classList.toggle('is-active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    qsa('[data-settings-panel]').forEach((p) => { p.hidden = p.dataset.settingsPanel !== tab; });
  }
  function renderApiStatus() { renderHud(); }
  function openSettings(tab) {
    state.draft = initialDraft();
    state.settingsTab = tab || 'provider';
    state.settingsOpen = true;
    renderThemeOptions(); renderBackgroundOptions(); populateSettingsModal();
    const modal = $('settings-modal'); if (modal) { modal.hidden = false; modal.setAttribute('aria-hidden', 'false'); }
    playEffect('uiOpen');
  }
  function closeSettings() {
    const modal = $('settings-modal'); if (modal) { modal.hidden = true; modal.setAttribute('aria-hidden', 'true'); }
    state.settingsOpen = false; state.draft = null;
    if (state.screen === 'game' && state.game && !state.result) renderAllGame();
  }
  function renderThemeOptions() {
    const box = $('theme-options'); if (!box) return;
    const selected = state.draft ? state.draft.theme : state.theme;
    box.innerHTML = '';
    state.themes.forEach((t) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'theme-card'; b.dataset.theme = t.id; b.setAttribute('aria-pressed', t.id === selected ? 'true' : 'false');
      const boardSrc = t.kind === 'svg' ? ((t.boards && (t.boards['9'] || t.boards[9])) || DEFAULT_THEME.boards['9']) : t.board;
      b.innerHTML = '<span class="theme-thumb"><img class="theme-thumb-board" src="' + esc(boardSrc) + '" alt=""><img class="theme-thumb-stone theme-thumb-stone--b" src="' + esc(t.blackStone) + '" alt=""><img class="theme-thumb-stone theme-thumb-stone--w" src="' + esc(t.whiteStone) + '" alt=""></span>' +
        '<span class="theme-meta"><strong>' + esc(t.name || t.id) + '</strong><small>' + esc(t.author || '') + '</small></span>';
      b.addEventListener('click', () => { if (state.draft) state.draft.theme = t.id; renderThemeOptions(); playEffect('uiClick'); });
      box.appendChild(b);
    });
  }
  function renderBackgroundOptions() {
    const box = $('background-options'); if (!box) return;
    const selected = state.draft ? state.draft.background : state.background;
    box.innerHTML = '';
    state.backgrounds.forEach((bg) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'bg-card'; b.dataset.background = bg.id; b.setAttribute('aria-pressed', bg.id === selected ? 'true' : 'false');
      b.innerHTML = '<span class="bg-thumb"><img src="' + esc(bg.file) + '" alt=""></span><span class="bg-name">' + esc(bg.name || bg.id) + '</span>';
      b.addEventListener('click', () => { if (state.draft) state.draft.background = bg.id; renderBackgroundOptions(); playEffect('uiClick'); });
      box.appendChild(b);
    });
  }
  function renderFetchedModels() {
    const list = $('models-list'); const dl = $('model-datalist'); if (!list || !dl) return;
    list.innerHTML = ''; dl.innerHTML = '';
    state.fetchedModels.forEach((id) => {
      const o = document.createElement('option'); o.value = id; dl.appendChild(o);
      const b = document.createElement('button'); b.type = 'button'; b.className = 'model-option'; b.dataset.model = id; b.textContent = id;
      const input = $('input-model'); if (input && input.value === id) b.classList.add('is-active');
      b.addEventListener('click', () => { const inp = $('input-model'); if (inp) inp.value = id; qsa('.model-option', list).forEach((x) => x.classList.toggle('is-active', x === b)); });
      list.appendChild(b);
    });
  }
  function isAllowedBase(url) {
    try { const u = new URL(url); if (u.protocol === 'https:') return true; if (u.protocol === 'http:') return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(u.hostname); return false; } catch (e) { return false; }
  }
  async function fetchModelsFromModal() {
    const btn = $('btn-fetch-models'); const text = $('btn-fetch-models-text'); const status = $('models-status');
    if (btn && btn.disabled) return;
    const baseInput = $('input-api-base'); const keyInput = $('input-api-key');
    const apiBase = baseInput && baseInput.value.trim() ? baseInput.value.trim() : state.apiBase;
    const typedKey = keyInput && keyInput.value.trim() ? keyInput.value.trim() : '';
    if (!isAllowedBase(apiBase)) { if (status) status.textContent = 'API 地址无效：仅支持 https，或本机 http://localhost / 127.0.0.1。'; return; }
    if (btn) btn.disabled = true; if (text) text.textContent = '正在获取…'; if (status) status.textContent = '正在请求模型列表…';
    try {
      const res = await state.api.listModels({ apiBase: apiBase, apiKey: typedKey || undefined });
      if (!res || !res.ok) { if (status) status.textContent = (res && res.error) || '获取模型列表失败'; return; }
      state.fetchedModels = Array.isArray(res.models) ? res.models : [];
      renderFetchedModels();
      if (status) status.textContent = state.fetchedModels.length ? ('获取到 ' + state.fetchedModels.length + ' 个模型，点一下即可填入') : '模型列表为空';
    } catch (e) { if (status) status.textContent = '获取模型列表失败：' + (e && e.message || '未知错误'); }
    finally { if (btn) btn.disabled = false; if (text) text.textContent = '获取模型列表'; }
  }
  async function saveSettingsFromModal() {
    if (!state.api) return;
    const provider = ($('select-provider') || {}).value || 'deepseek';
    const baseInput = $('input-api-base'); const base = baseInput ? baseInput.value.trim() : '';
    const modelInput = $('input-model'); const model = modelInput ? modelInput.value.trim() : '';
    const keyInput = $('input-api-key'); const keyVal = keyInput ? keyInput.value.trim() : '';
    const fb = $('settings-feedback');
    const setFb = (msg, ok) => { if (fb) { fb.textContent = msg; fb.classList.toggle('is-ok', !!ok); fb.classList.toggle('is-error', !ok); } };
    if (!base) { setFb('请填写 API 地址。', false); return; }
    if (!isAllowedBase(base)) { setFb('API 地址仅支持 https；本机代理可用 http://localhost 或 http://127.0.0.1。', false); return; }
    if (!model) { setFb('请填写模型名称（例如 deepseek-flash）。', false); return; }
    const d = state.draft || initialDraft();
    const sound = $('chk-sound') ? $('chk-sound').checked : state.sound;
    const voice = $('chk-voice') ? $('chk-voice').checked : state.voice;
    const cleanNick = (value, fallback) => {
      const text = String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
      return Array.from(text).slice(0, 12).join('') || fallback;
    };
    const playerNickname = cleanNick(($('input-player-nickname') || {}).value, '你');
    const aiNickname = cleanNick(($('input-ai-nickname') || {}).value, '大肥鱼');
    const resInput = $('select-resolution'); const resolution = d.resolution || (resInput ? resInput.value : state.resolution);
    const oldWindowMode = state.windowMode, oldResolution = state.resolution;
    const patch = {
      provider: provider, apiBase: base, deepseekModel: model, theme: d.theme || state.theme, background: d.background || state.background,
      windowMode: d.windowMode || state.windowMode, resolution: resolution, sound: sound, voice: voice,
      form: d.form || state.form, aiDelay: d.aiDelay || state.aiDelay,
      playerNickname: playerNickname, aiNickname: aiNickname,
      coordinateStyle: 'letter',
    };
    if (keyVal) patch.apiKey = keyVal;
    const btn = $('btn-save-settings'); if (btn) btn.disabled = true;
    try {
      const updated = await state.api.saveSettings(patch);
      if (!updated) { setFb('保存失败，请稍后再试。', false); return; }
      const prevGame = state.game; const prevResult = state.result;
      const gameKeep = prevGame ? { boardSize: state.boardSize, difficulty: state.difficulty, colorMode: state.colorMode, handicapGiver: state.handicapGiver, handicapCount: state.handicapCount } : null;
      applySettingsToState(updated);
      syncLessonCoordinateStyle();
      if (gameKeep) Object.assign(state, gameKeep);
      state.apiSource = state.hasApiKey ? state.apiSource : 'fallback';
      if (state.game) { renderBoardWithTheme(); } else { applyBackground(); renderTitleCharacter(); renderTitle(); }
      applyBackground(); applyWindowChrome(); renderHud();
      const windowChanged = updated.windowMode !== oldWindowMode || updated.resolution !== oldResolution;
      setFb('设置已保存。', true); showToast('设置已保存', 'ok');
      if (keyInput) keyInput.value = '';
      if (state.game && !state.result) await flushSave();
      if (windowChanged) {
        try { const r = await state.api.applyWindowSettings(); if (r && r.recreated) return; } catch (e) {}
      }
      closeSettings();
      if (updated.hasApiKey && !updated.apiKeyEncrypted) showToast('系统加密不可用，密钥仅本次运行有效', 'warn');
    } catch (e) { setFb('保存失败：' + (e && e.message || '未知错误'), false); }
    finally { if (btn) btn.disabled = false; }
  }
  function renderBoardWithTheme() {
    if (state.game) { buildBoard(); renderGameChrome(); }
  }
  async function clearKeyFromModal() {
    if (!state.api) return;
    try {
      const updated = await state.api.saveSettings({ clearApiKey: true });
      if (updated) { applySettingsToState(updated); state.apiSource = 'fallback'; }
      const keyInput = $('input-api-key'); if (keyInput) { keyInput.value = ''; keyInput.type = 'password'; keyInput.placeholder = 'sk-…（留空表示不修改）'; }
      const fb = $('settings-feedback'); if (fb) { fb.textContent = '已清除保存的 API Key。'; fb.classList.add('is-ok'); fb.classList.remove('is-error'); }
      const stateEl = $('api-status'); if (stateEl) { stateEl.textContent = '未配置 · 使用本地台词'; stateEl.classList.remove('is-on'); stateEl.classList.add('is-off'); }
      renderHud(); showToast('已清除 API Key', 'ok');
    } catch (e) { const fb = $('settings-feedback'); if (fb) { fb.textContent = '清除失败。'; fb.classList.add('is-error'); } }
  }
  async function exportDiagnosticsLogs() {
    if (state.exportingLogs || !state.api || typeof state.api.exportLogs !== 'function') return;
    const btn = $('btn-export-logs'); const status = $('logs-export-status');
    state.exportingLogs = true;
    if (btn) { btn.disabled = true; btn.textContent = '正在打包日志…'; }
    if (status) { status.textContent = ''; status.className = 'diagnostics-status'; }
    try {
      const res = await state.api.exportLogs();
      if (res && res.ok && res.canceled) {
        if (status) { status.textContent = '已取消导出。'; status.className = 'diagnostics-status'; }
        return;
      }
      if (!res || !res.ok) throw new Error((res && res.error) || '导出日志失败');
      if (status) { status.textContent = '已导出：' + (res.fileName || '日志文件') + '。把它发给开发者即可。'; status.className = 'diagnostics-status is-ok'; }
      showToast('诊断日志已导出。', 'ok');
      rendererLog('info', 'logs.exported', { bytes: res.bytes || 0, truncated: !!res.truncated, fileName: res.fileName || '' });
    } catch (e) {
      if (status) { status.textContent = '导出失败：' + String((e && e.message) || e).slice(0, 120); status.className = 'diagnostics-status is-error'; }
      showToast('导出日志失败。', 'error');
    } finally {
      state.exportingLogs = false;
      if (btn) { btn.disabled = false; btn.textContent = '导出日志'; }
    }
  }
  function formatBytesShort(n) {
    const v = Number(n) || 0;
    if (v >= 1048576) return (v / 1048576).toFixed(1) + ' MB';
    if (v >= 1024) return Math.round(v / 1024) + ' KB';
    return v + ' B';
  }
  function renderUpdateUI() {
    const u = state.update || {};
    const info = u.info || null;
    const status = u.status || 'idle';
    const cur = state.info.version || u.currentVersion || '0.8.2';
    const statusEl = $('update-status'); const notesEl = $('update-notes');
    const checkBtn = $('btn-check-update'); const dlBtn = $('btn-download-update'); const installBtn = $('btn-install-update');
    const verLabel = $('update-version-label'); if (verLabel) verLabel.textContent = 'v' + cur;
    let text = '点击「检查更新」查看是否有新版本。'; let cls = '';
    if (status === 'checking') text = '正在连接 GitHub 检查最新正式版…';
    else if (status === 'available' && info && info.available) text = '发现新版本 v' + info.latestVersion + '（当前 v' + cur + '）';
    else if (status === 'downloading') {
      const p = u.progress || { percent: 0, loaded: 0, total: info && info.asset ? info.asset.size : 0 };
      if (p.phase === 'verify') text = '下载完成，正在校验更新包 SHA-256…';
      else text = '正在下载更新：' + Math.max(0, Math.min(100, Number(p.percent) || 0)) + '%（' + formatBytesShort(p.loaded) + ' / ' + formatBytesShort(p.total) + '）';
    } else if (status === 'downloaded' && u.downloaded) {
      text = '更新 v' + u.downloaded.version + ' 已下载并通过 SHA-256 校验，可以安装。';
      cls = ' is-ok';
    } else if (status === 'installing') text = '安装程序已启动，正在退出应用。安装完成后请重新打开大肥鱼GO。';
    else if (status === 'up-to-date') { text = '当前已是最新正式版 v' + cur + '。'; cls = ' is-ok'; }
    else if (status === 'ignored') text = info && info.reason === 'prerelease' ? 'GitHub 上最新发布的是预发布版本，当前只自动接收正式版。' : 'GitHub 上的发布暂未正式开放，当前版本可继续使用。';
    else if (status === 'error' && u.error) { text = u.error; cls = ' is-error'; }
    if (statusEl) { statusEl.textContent = text; statusEl.className = 'update-status' + cls; }
    const notes = info && info.available && typeof info.notes === 'string' ? info.notes.trim() : '';
    if (notesEl) { notesEl.hidden = !notes; notesEl.textContent = notes; }
    const busy = status === 'checking' || status === 'downloading' || status === 'installing';
    if (checkBtn) {
      checkBtn.hidden = status === 'downloading' || status === 'downloaded' || status === 'installing';
      checkBtn.disabled = busy;
      checkBtn.textContent = status === 'checking' ? '正在检查…' : (info && info.available ? '重新检查' : '检查更新');
    }
    if (dlBtn) {
      dlBtn.hidden = !(info && info.available) || ['checking', 'downloading', 'downloaded', 'installing', 'up-to-date', 'ignored'].includes(status);
      dlBtn.disabled = busy;
      dlBtn.textContent = status === 'error' ? '重新下载' : '下载更新';
    }
    if (installBtn) { installBtn.hidden = status !== 'downloaded'; installBtn.disabled = busy; installBtn.textContent = '退出并安装'; }
  }
  function applyUpdaterState(u) {
    if (!u || typeof u !== 'object') return;
    state.update = {
      status: u.status || 'idle', currentVersion: u.currentVersion || state.info.version,
      info: u.info || null, progress: u.progress || null, downloaded: u.downloaded || null, error: u.error || null,
    };
    if (u.info && u.info.available) state.updatePopupInfo = u.info;
    if (['available', 'up-to-date', 'checking', 'idle', 'ignored'].includes(state.update.status)) state.updateOneClick = false;
    renderUpdateUI();
    syncUpdatePopup();
  }
  // v0.8.0：启动自动检查新版本 + 右下角提醒。
  // - 关闭只隐藏本次会话，下次启动自动检查仍会提醒；
  // - 「不再显示」把当前版本记到 localStorage，只跳过该版本，以后出现更新版本仍会提醒；
  // - 「一键更新」下载→校验→下载完成后自动退出并安装。
  const UPDATE_IGNORE_KEY = 'dafeiyu.update.ignoredVersion';
  function getIgnoredUpdateVersion() {
    try { return localStorage.getItem(UPDATE_IGNORE_KEY) || ''; } catch (e) { return ''; }
  }
  function setIgnoredUpdateVersion(ver) {
    try { localStorage.setItem(UPDATE_IGNORE_KEY, String(ver || '')); } catch (e) { /* ignore */ }
  }
  function updatePopupVersion() {
    const u = state.update || {};
    const info = (u.info && u.info.available && u.info.latestVersion) ? u.info : (state.updatePopupInfo && state.updatePopupInfo.available ? state.updatePopupInfo : null);
    return info ? String(info.latestVersion || '') : '';
  }
  function renderUpdatePopup(info, u) {
    const status = u.status || 'available';
    const ver = String(info.latestVersion || '');
    setText($('update-popup-version'), 'v' + ver);
    setText($('update-popup-notes'), String(info.notes || '').trim() || '本次更新带来新的修复与改进，建议更新。');
    const act = $('btn-update-popup-action'); const ignore = $('btn-update-popup-ignore'); const close = $('btn-update-popup-close');
    const prog = $('update-popup-progress'); const fill = $('update-popup-progress-fill'); const ptxt = $('update-popup-progress-text');
    const err = $('update-popup-error'); const hint = $('update-popup-hint');
    const p = u.progress || null;
    let pct = p ? Math.max(0, Math.min(100, Number(p.percent) || 0)) : 0;
    let downloading = status === 'downloading';
    let installing = status === 'installing' || (status === 'downloaded' && !!state.updateOneClick);
    if (prog) prog.hidden = !(downloading || installing || status === 'downloaded');
    if (fill) fill.style.width = (downloading ? pct : 100) + '%';
    if (ptxt) ptxt.textContent = downloading ? (p && p.phase === 'verify' ? '校验中' : pct + '%') : (installing || status === 'downloaded' ? '已就绪' : '');
    if (err) { err.hidden = !(status === 'error' && u.error); err.textContent = status === 'error' ? String(u.error || '更新失败，请稍后重试。') : ''; }
    const available = status === 'available';
    if (ignore) ignore.hidden = !available;
    if (close) close.hidden = !(available || status === 'error');
    if (act) {
      act.hidden = false;
      if (available) { act.disabled = false; act.textContent = '一键更新'; }
      else if (downloading) { act.disabled = true; act.textContent = '正在下载更新… ' + pct + '%'; }
      else if (status === 'downloaded' && !state.updateOneClick) { act.disabled = false; act.textContent = '退出并安装'; }
      else if (status === 'downloaded' || installing) { act.disabled = true; act.textContent = '正在准备安装…'; }
      else if (status === 'error') { act.disabled = false; act.textContent = '重试更新'; }
      else { act.hidden = true; }
    }
    if (hint) hint.textContent = available
      ? '关闭后下次启动还会提醒；「不再显示」只跳过当前版本。'
      : (status === 'error' ? '也可以稍后从 GitHub Release 手动下载安装包，原有存档和设置会保留。' : '下载并校验完成后会自动退出并安装；原存档、棋谱和设置会保留。');
  }
  function syncUpdatePopup() {
    const popup = $('update-popup'); if (!popup) return;
    const u = state.update || {};
    const status = u.status || 'idle';
    const info = (u.info && u.info.available && u.info.latestVersion) ? u.info : (state.updatePopupInfo && state.updatePopupInfo.available ? state.updatePopupInfo : null);
    const ver = info ? String(info.latestVersion || '') : '';
    let show = false;
    if (ver) {
      if (status === 'available') show = ver !== getIgnoredUpdateVersion() && state.updatePopupClosedVersion !== ver;
      else if (status === 'downloading' || status === 'downloaded' || status === 'installing') show = state.updateOneClick || state.updatePopupShownVersion === ver || (ver !== getIgnoredUpdateVersion() && state.updatePopupClosedVersion !== ver);
      else if (status === 'error') show = (state.updateOneClick || state.updatePopupShownVersion === ver) && ver !== getIgnoredUpdateVersion();
    }
    if (!show) { popup.hidden = true; return; }
    state.updatePopupShownVersion = ver;
    popup.hidden = false;
    renderUpdatePopup(info, u);
  }
  async function checkUpdatesFromSettings() {
    if (!state.api || typeof state.api.checkForUpdates !== 'function') return;
    if (['checking', 'downloading', 'installing'].includes(state.update.status)) return;
    playEffect('uiClick');
    state.update = Object.assign({}, state.update, { status: 'checking', error: null });
    renderUpdateUI();
    try {
      const res = await state.api.checkForUpdates();
      applyUpdaterState(res);
      if (res && res.ok && res.info && res.info.available) showToast('发现新版本 v' + res.info.latestVersion, 'ok');
      else if (res && res.ok && res.status === 'up-to-date') showToast('已经是最新版本', 'ok');
      else if (res && !res.ok) showToast(res.error || '检查更新失败', 'warn');
    } catch (e) {
      state.update = Object.assign({}, state.update, { status: 'error', error: '检查更新失败：' + String((e && e.message) || e) });
      renderUpdateUI();
    }
  }
  async function downloadUpdateFromSettings() {
    if (!state.api || typeof state.api.downloadUpdate !== 'function') return;
    if (!state.update.info || !state.update.info.available || ['checking', 'downloading', 'installing'].includes(state.update.status)) return;
    playEffect('uiClick');
    state.update = Object.assign({}, state.update, { status: 'downloading', error: null, progress: { phase: 'download', loaded: 0, total: state.update.info.asset ? state.update.info.asset.size : 0, percent: 0 } });
    renderUpdateUI();
    try {
      const res = await state.api.downloadUpdate();
      applyUpdaterState(res);
      if (res && res.ok) showToast('更新包下载并校验完成', 'ok');
      else if (res && !res.ok) showToast(res.error || '下载更新失败', 'warn');
    } catch (e) {
      state.update = Object.assign({}, state.update, { status: 'error', error: '下载更新失败：' + String((e && e.message) || e) });
      renderUpdateUI();
    }
  }
  async function installUpdateFromSettings() {
    if (!state.api || typeof state.api.installUpdate !== 'function') return;
    if (state.update.status !== 'downloaded') return;
    playEffect('uiOption');
    if (state.game && !state.result) await flushSave();
    const res = await state.api.installUpdate();
    if (res && typeof res === 'object') applyUpdaterState(res);
    if (res && !res.ok) showToast(res.error || '启动安装程序失败', 'error');
  }
  async function oneClickUpdate() {
    if (!state.api) return;
    if (state.update.status === 'downloaded') { await installUpdateFromSettings(); return; }
    if (['checking', 'downloading', 'installing'].includes(state.update.status)) return;
    const info = (state.update.info && state.update.info.available) ? state.update.info : state.updatePopupInfo;
    if (!info || !info.available || typeof state.api.downloadUpdate !== 'function') return;
    state.updatePopupInfo = info;
    state.updateOneClick = true;
    playEffect('uiOption');
    state.update = Object.assign({}, state.update, {
      info: info, status: 'downloading', error: null,
      progress: { phase: 'download', loaded: 0, total: info.asset ? info.asset.size : 0, percent: 0 }
    });
    renderUpdateUI(); syncUpdatePopup();
    try {
      const res = await state.api.downloadUpdate();
      applyUpdaterState(res);
      if (!res || !res.ok || state.update.status !== 'downloaded') {
        if (state.update.status !== 'error') {
          state.update = Object.assign({}, state.update, { status: 'error', error: (res && res.error) || '下载更新失败，请稍后再试。' });
          renderUpdateUI();
        }
        state.updateOneClick = false;
        if (!state.update.info || !state.update.info.available) state.update.info = info;
        syncUpdatePopup();
        showToast(state.update.error || '下载更新失败', 'warn');
        return;
      }
      if (!state.update.info || !state.update.info.available) state.update.info = info;
      state.updateOneClick = true;
      renderUpdateUI(); syncUpdatePopup();
      await installUpdateFromSettings();
    } catch (e) {
      state.update = Object.assign({}, state.update, { status: 'error', error: '下载更新失败：' + String((e && e.message) || e) });
      state.updateOneClick = false;
      if (!state.update.info || !state.update.info.available) state.update.info = info;
      renderUpdateUI(); syncUpdatePopup();
      showToast(state.update.error, 'warn');
    }
  }
  function ignoreUpdatePopup() {
    const ver = updatePopupVersion();
    if (ver) setIgnoredUpdateVersion(ver);
    state.updatePopupClosedVersion = '';
    state.updatePopupShownVersion = '';
    state.updateOneClick = false;
    const popup = $('update-popup'); if (popup) popup.hidden = true;
    playEffect('uiClick');
  }
  function closeUpdatePopup() {
    const ver = updatePopupVersion();
    if (ver) state.updatePopupClosedVersion = ver;
    state.updatePopupShownVersion = '';
    const popup = $('update-popup'); if (popup) popup.hidden = true;
    playEffect('uiClick');
  }
  function bindSettingsEvents() {
    qsa('[data-settings-tab]').forEach((b) => b.addEventListener('click', () => { switchSettingsTab(b.dataset.settingsTab); playEffect('uiClick'); }));
    const toggleKey = $('btn-toggle-key'); if (toggleKey) toggleKey.addEventListener('click', () => { const inp = $('input-api-key'); if (!inp) return; const show = inp.type === 'password'; inp.type = show ? 'text' : 'password'; toggleKey.textContent = show ? '隐藏' : '显示'; toggleKey.setAttribute('aria-pressed', show ? 'true' : 'false'); });
    const fetchBtn = $('btn-fetch-models'); if (fetchBtn) fetchBtn.addEventListener('click', fetchModelsFromModal);
    const saveBtn = $('btn-save-settings'); if (saveBtn) saveBtn.addEventListener('click', saveSettingsFromModal);
    const clearBtn = $('btn-clear-key'); if (clearBtn) clearBtn.addEventListener('click', clearKeyFromModal);
    const closeBtn = $('btn-close-settings'); if (closeBtn) closeBtn.addEventListener('click', () => { closeSettings(); playEffect('uiClick'); });
    const providerSel = $('select-provider'); if (providerSel) providerSel.addEventListener('change', () => { const hint = $('provider-hint'); if (hint) hint.textContent = providerSel.value === 'custom' ? '自定义 OpenAI 兼容接口：填写完整 API 地址（通常以 /v1 结尾）和模型 id；仅支持 https，本机代理可用 localhost。' : '使用 DeepSeek 官方接口：地址默认 https://api.deepseek.com，模型默认 deepseek-flash；可点「获取模型列表」自动填入当前可用模型。'; });
    qsa('#opt-window-mode [data-mode]').forEach((b) => b.addEventListener('click', () => { if (!state.draft) state.draft = initialDraft(); state.draft.windowMode = b.dataset.mode; qsa('#opt-window-mode [data-mode]').forEach((x) => { const on = x === b; x.setAttribute('aria-pressed', on ? 'true' : 'false'); x.classList.toggle('is-active', on); }); playEffect('uiClick'); }));
    qsa('#opt-ai-delay [data-ai-delay]').forEach((b) => b.addEventListener('click', () => { if (!state.draft) state.draft = initialDraft(); if (!AI_DELAY[b.dataset.aiDelay]) return; state.draft.aiDelay = b.dataset.aiDelay; syncDraftControls(); playEffect('uiOption'); }));
    qsa('#opt-form-settings [data-settings-form]').forEach((b) => b.addEventListener('click', () => { if (!state.draft) state.draft = initialDraft(); state.draft.form = b.dataset.settingsForm === 'mature' ? 'mature' : 'q'; syncDraftControls(); playEffect('uiOption'); }));
    const resSel = $('select-resolution'); if (resSel) resSel.addEventListener('change', () => { if (!state.draft) state.draft = initialDraft(); state.draft.resolution = resSel.value; });
    const getKey = $('btn-get-key'); if (getKey) getKey.addEventListener('click', () => state.api.openExternal(KEY_PAGE).then((r) => { if (!r || !r.ok) showToast((r && r.error) || '无法打开浏览器', 'warn'); }).catch(() => {}));
    const getKey2 = $('btn-get-key-about'); if (getKey2) getKey2.addEventListener('click', () => state.api.openExternal(KEY_PAGE).catch(() => {}));
    const exportLogsBtn = $('btn-export-logs'); if (exportLogsBtn) exportLogsBtn.addEventListener('click', () => { playEffect('uiClick'); exportDiagnosticsLogs(); });
    const checkUpdateBtn = $('btn-check-update'); if (checkUpdateBtn) checkUpdateBtn.addEventListener('click', checkUpdatesFromSettings);
    const downloadUpdateBtn = $('btn-download-update'); if (downloadUpdateBtn) downloadUpdateBtn.addEventListener('click', downloadUpdateFromSettings);
    const installUpdateBtn = $('btn-install-update'); if (installUpdateBtn) installUpdateBtn.addEventListener('click', installUpdateFromSettings);
    const modal = $('settings-modal'); if (modal) modal.addEventListener('click', (e) => { if (e.target === modal) closeSettings(); });
  }
  function syncDraftControls() {
    const d = state.draft || initialDraft();
    qsa('#opt-window-mode [data-mode]').forEach((b) => { const on = b.dataset.mode === d.windowMode; b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.classList.toggle('is-active', on); });
    qsa('#opt-ai-delay [data-ai-delay]').forEach((b) => { const on = b.dataset.aiDelay === (d.aiDelay || 'human'); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.classList.toggle('is-active', on); });
    qsa('#opt-form-settings [data-settings-form]').forEach((b) => { const on = b.dataset.settingsForm === (d.form || 'q'); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.classList.toggle('is-active', on); });
    const res = $('select-resolution'); if (res) res.value = d.resolution;
  }

  // ------------------------------------------------------------------ 全局事件 / 启动
  function bindGlobalEvents() {
    const popupAction = $('btn-update-popup-action'); if (popupAction) popupAction.addEventListener('click', () => { oneClickUpdate(); });
    const popupIgnore = $('btn-update-popup-ignore'); if (popupIgnore) popupIgnore.addEventListener('click', ignoreUpdatePopup);
    const popupClose = $('btn-update-popup-close'); if (popupClose) popupClose.addEventListener('click', closeUpdatePopup);
    const start = $('btn-start'); if (start) start.addEventListener('click', () => { playEffect('uiOption'); if (state.colorMode === 'nigiri') openNigiriModal(); else beginGame(makeConfig({})); });
    const cont = $('btn-continue'); if (cont) cont.addEventListener('click', () => { playEffect('uiClick'); continueGame(); });
    const landingPlay = $('btn-landing-play'); if (landingPlay) landingPlay.addEventListener('click', () => { playEffect('uiOption'); state.titleView = 'setup'; renderTitleView(); playEffect('uiOpen'); });
    const landingSettings = $('btn-landing-settings'); if (landingSettings) landingSettings.addEventListener('click', () => { playEffect('uiOption'); openSettings('provider'); });
    const landingExit = $('btn-landing-exit'); if (landingExit) landingExit.addEventListener('click', () => { playEffect('uiOption'); if (state.api) state.api.closeWindow(); });
    const landingReview = $('btn-landing-review'); if (landingReview) landingReview.addEventListener('click', () => { playEffect('uiOption'); openStudyRoot('menu'); });
    const landingLearn = $('btn-landing-learn'); if (landingLearn) landingLearn.addEventListener('click', () => { playEffect('uiOption'); openLearnRoot('hub'); });
    const landingRecords = $('btn-landing-records'); if (landingRecords) landingRecords.addEventListener('click', () => { playEffect('uiOption'); openStudyRoot('records'); });
    const landingGithub = $('btn-landing-github'); if (landingGithub) landingGithub.addEventListener('click', () => { playEffect('uiClick'); if (state.api && typeof state.api.openExternal === 'function') state.api.openExternal(GITHUB_REPO_URL).then((r) => { if (!r || !r.ok) showToast((r && r.error) || '无法打开 GitHub 仓库', 'warn'); }).catch(() => showToast('无法打开 GitHub 仓库', 'warn')); });
    const lessonNext = $('btn-lesson-next'); if (lessonNext) lessonNext.addEventListener('click', () => { advanceLesson(); });
    const lessonExit = $('btn-lesson-exit'); if (lessonExit) lessonExit.addEventListener('click', () => { playEffect('uiClick'); exitLesson(false); });
    const setupBack = $('btn-setup-back'); if (setupBack) setupBack.addEventListener('click', () => { playEffect('uiClick'); state.titleView = 'landing'; renderTitleView(); });
    const titleChar = $('title-character-img');
    if (titleChar) {
      titleChar.addEventListener('pointerdown', (e) => { if (state.screen !== 'title') return; titleChar.classList.add('is-pressed'); if (e.pointerId !== undefined) { try { titleChar.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ } } });
      const release = () => titleChar.classList.remove('is-pressed');
      titleChar.addEventListener('pointerup', release); titleChar.addEventListener('pointercancel', release); titleChar.addEventListener('pointerleave', release);
      titleChar.addEventListener('click', onTitleCharacterClick);
      titleChar.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTitleCharacterClick(); } });
    }
    const setBtn = $('btn-settings'); if (setBtn) setBtn.addEventListener('click', () => openSettings('provider'));
    bindTitleOptions();
    bindSettingsEvents();
    bindChat();
    const guessOdd = $('btn-guess-odd'); if (guessOdd) guessOdd.addEventListener('click', () => onGuess('odd'));
    const guessEven = $('btn-guess-even'); if (guessEven) guessEven.addEventListener('click', () => onGuess('even'));
    const nStart = $('btn-nigiri-start'); if (nStart) nStart.addEventListener('click', startFromNigiri);
    const nCancel = $('btn-nigiri-cancel'); if (nCancel) nCancel.addEventListener('click', closeNigiriModal);
    const nClose = $('btn-nigiri-close'); if (nClose) nClose.addEventListener('click', closeNigiriModal);
    const back = $('btn-back'); if (back) back.addEventListener('click', async () => { playEffect('uiClick'); await flushSave(); hideResultOverlay(); switchScreen('title'); });
    const newGame = $('btn-newgame'); if (newGame) newGame.addEventListener('click', () => { playEffect('uiClick'); newGameFromCurrentSettings(); });
    const passBtn = $('btn-pass'); if (passBtn) passBtn.addEventListener('click', () => { playEffect('uiClick'); handlePass(); });
    const countBtn = $('btn-count'); if (countBtn) countBtn.addEventListener('click', () => { playEffect('uiClick'); requestCount(); });
    const acceptProposalBtn = $('btn-proposal-accept'); if (acceptProposalBtn) acceptProposalBtn.addEventListener('click', acceptProposal);
    const declineProposalBtn = $('btn-proposal-decline'); if (declineProposalBtn) declineProposalBtn.addEventListener('click', declineProposal);
    const resignBtn = $('btn-resign'); if (resignBtn) resignBtn.addEventListener('click', handleResign);
    const menuBtn = $('btn-menu'); if (menuBtn) menuBtn.addEventListener('click', openGameMenu);
    const menuClose = $('menu-close'); if (menuClose) menuClose.addEventListener('click', () => { playEffect('uiClick'); closeGameMenu(); });
    const menuSettings = $('menu-settings'); if (menuSettings) menuSettings.addEventListener('click', () => { playEffect('uiOption'); closeGameMenu(false); openSettings('match'); });
    const menuRestart = $('menu-restart'); if (menuRestart) menuRestart.addEventListener('click', restartGameFromMenu);
    const menuResign = $('menu-resign'); if (menuResign) menuResign.addEventListener('click', () => { playEffect('uiOption'); closeGameMenu(false); handleResign(); });
    const menuSaveExit = $('menu-save-exit'); if (menuSaveExit) menuSaveExit.addEventListener('click', () => { exitGameFromMenu(true); });
    const menuDiscardExit = $('menu-discard-exit'); if (menuDiscardExit) menuDiscardExit.addEventListener('click', () => { exitGameFromMenu(false); });
    qsa('#menu-difficulty [data-menu-difficulty]').forEach((b) => b.addEventListener('click', () => changeGameDifficulty(b.dataset.menuDifficulty)));
    const cancelResign = $('btn-cancel-resign'); if (cancelResign) cancelResign.addEventListener('click', () => setHidden($('resign-modal'), true));
    const confirmResignBtn = $('btn-confirm-resign'); if (confirmResignBtn) confirmResignBtn.addEventListener('click', () => { confirmResign(); });
    const posBtn = $('btn-position'); if (posBtn) posBtn.addEventListener('click', () => { playEffect('uiClick'); requestAnalysis('position'); });
    const sitBtn = $('btn-situation'); if (sitBtn) sitBtn.addEventListener('click', () => { playEffect('uiClick'); requestAnalysis('situation'); });
    const closeAnalysis = $('btn-analysis-close'); if (closeAnalysis) closeAnalysis.addEventListener('click', () => { hideAnalysis(); state.analysis = null; renderGameChrome(); });
    bindAnalysisDrag();
    const again = $('btn-again'); if (again) again.addEventListener('click', () => { playEffect('uiClick'); hideResultOverlay(); state.game = null; state.result = null; state.savedGame = null; switchScreen('title'); newGameFromCurrentSettings(); });
    const saveRecordBtn = $('btn-save-record'); if (saveRecordBtn) saveRecordBtn.addEventListener('click', () => { saveCurrentGameRecord(); });
    $('btn-smart-game').addEventListener('click', () => reviewCurrentGame(true));
    const reviewGameBtn = $('btn-review-game'); if (reviewGameBtn) reviewGameBtn.addEventListener('click', () => { playEffect('uiClick'); reviewCurrentGame(); });
    const home = $('btn-result-home'); if (home) home.addEventListener('click', () => { playEffect('uiClick'); hideResultOverlay(); state.game = null; state.result = null; state.savedGame = null; switchScreen('title'); renderTitle(); });
    const minBtn = $('win-min'); if (minBtn) minBtn.addEventListener('click', () => state.api && state.api.minimizeWindow());
    const maxBtn = $('win-max'); if (maxBtn) maxBtn.addEventListener('click', () => state.api && state.api.toggleMaximizeWindow());
    const closeWin = $('win-close'); if (closeWin) closeWin.addEventListener('click', () => state.api && state.api.closeWindow());
    const splash = $('screen-splash'); if (splash) splash.addEventListener('click', () => { if (state.booted) finishSplashNow(); });
    const retry = $('btn-splash-retry'); if (retry) retry.addEventListener('click', (e) => { e.stopPropagation(); startBoot(); });
    const chatInput = $('chat-input'); if (chatInput) chatInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const text = chatInput.value; chatInput.value = ''; sendChatText(text, false); } });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (state.settingsOpen) { e.preventDefault(); closeSettings(); }
      else if ($('nigiri-modal') && !$('nigiri-modal').hidden) closeNigiriModal();
      else if ($('resign-modal') && !$('resign-modal').hidden) setHidden($('resign-modal'), true);
      else if (state.gameMenuOpen) closeGameMenu();
      else if (state.lesson) { e.preventDefault(); exitLesson(false); }
      else if (state.screen === 'title' && state.titleView === 'setup') { e.preventDefault(); state.titleView = 'landing'; renderTitleView(); }
      else if (state.screen === 'game' && state.game) {
        const resultOverlay = $('result-overlay');
        if (resultOverlay && !resultOverlay.hidden) {
          e.preventDefault();
          hideResultOverlay(); state.game = null; state.result = null; state.savedGame = null;
          switchScreen('title'); renderTitle();
          return;
        }
        const ap = $('analysis-panel');
        if (ap && !ap.hidden) { e.preventDefault(); hideAnalysis(); state.analysis = null; renderGameChrome(); return; }
        if (!state.aiThinking && !state.counting) { e.preventDefault(); openGameMenu(); }
      }
    });
  }

  let bootPromise = null;
  function showSplashError(msg) {
    const err = $('splash-error'); const retry = $('btn-splash-retry'); const status = $('splash-status');
    if (status) status.textContent = '';
    if (err) { err.hidden = false; err.textContent = msg; }
    if (retry) retry.hidden = false;
  }
  function finishSplashNow() {
    if (state.splashLeaving) return;
    state.splashLeaving = true;
    const s = $('screen-splash'); if (s) s.classList.add('is-leaving');
    setTimeout(() => { if (s) s.hidden = true; afterSplash(); }, 440);
  }
  function afterSplash() {
    state.appReady = true;
    startRendererDiagnostics();
    rendererLog('info', 'boot.ready', { version: state.info.version, windowMode: state.windowMode, boardSize: state.boardSize, difficulty: state.difficulty, captureMode: state.captureMode, themes: state.themes.length, memory: rendererMemory() });
    applyWindowChrome();
    const resume = new URLSearchParams(location.search).get('resume') === '1';
    if (resume && state.savedGame) { continueGame(); if (state.screen !== 'game') { switchScreen('title'); renderTitle(); } }
    else { switchScreen('title'); renderTitle(); }
  }
  async function startBoot() {
    if (bootPromise) return bootPromise;
    const api = window.dafeiyu; state.api = api;
    const err = $('splash-error'); const retry = $('btn-splash-retry'); const status = $('splash-status');
    if (err) err.hidden = true; if (retry) retry.hidden = true;
    if (status) status.textContent = '正在摆好棋盘与棋子…';
    if (!api) { showSplashError('无法连接本地服务（window.dafeiyu 不可用）。'); return; }
    state.bootStartedAt = Date.now();
    bootPromise = (async () => {
      try {
        const [info, settings, saved, manifests] = await Promise.all([
          api.getInfo().catch(() => null),
          api.getSettings().catch(() => null),
          api.loadGame().catch(() => null),
          api.getManifests ? api.getManifests().catch(() => null) : Promise.resolve(null),
        ]);
      if (info) { state.info = { version: info.version || '0.8.2' }; if (info.engine) state.engine = Object.assign(state.engine, info.engine); }
        if (settings) applySettingsToState(settings); else applySettingsToState({});
        syncLessonCoordinateStyle();
        state.savedGame = saved || null;
        if (manifests) {
          state.manifests = manifests;
          state.themes = manifests.themes && Array.isArray(manifests.themes.themes) && manifests.themes.themes.length ? manifests.themes.themes : [DEFAULT_THEME];
          state.backgrounds = manifests.backgrounds && Array.isArray(manifests.backgrounds.backgrounds) && manifests.backgrounds.backgrounds.length ? manifests.backgrounds.backgrounds : DEFAULT_BACKGROUNDS;
          state.sounds = manifests.sounds || null;
          if (state.sounds && window.DafeiyuAudio && typeof window.DafeiyuAudio.preloadManifest === 'function') {
            try { window.DafeiyuAudio.preloadManifest(state.sounds); } catch (e) { /* 预加载失败不影响游戏 */ }
          }
        } else { state.themes = [DEFAULT_THEME]; state.backgrounds = DEFAULT_BACKGROUNDS; state.sounds = null; }
        if (!state.themes.some((t) => t.id === state.theme)) state.theme = state.themes[0].id;
        if (!state.backgrounds.some((b) => b.id === state.background)) state.background = state.backgrounds[0].id;
        applyWindowChrome(); initStaticImages(); applyBackground(); renderTitleCharacter(); renderTitle(); renderHud();
        if (api.onEngineStatus) api.onEngineStatus((s) => { if (s && typeof s === 'object') { state.engine = Object.assign(state.engine, s); renderHud(); } });
        if (api.onUpdaterState) api.onUpdaterState((u) => applyUpdaterState(u));
        if (api.updaterState) api.updaterState().then((u) => { if (u && u.status && u.status !== 'idle') applyUpdaterState(u); }).catch(() => {});
        state.booted = true;
        if (status) status.textContent = '';
        const remain = Math.max(0, 1900 - (Date.now() - state.bootStartedAt));
        if (remain > 0) await sleep(remain);
        finishSplashNow();
      } catch (e) {
        showSplashError('启动时出了点问题：' + (e && e.message || e));
        bootPromise = null;
      }
    })();
    return bootPromise;
  }

  function exposeDebugApi() {
    window.__dafeiyu = {
      getState: function () {
        const g = state.game;
        return {
          screen: state.screen, gameId: state.gameId, form: state.form, difficulty: state.difficulty, boardSize: state.boardSize,
          colorMode: state.colorMode, theme: state.theme, background: state.background, windowMode: state.windowMode,
          coordinateStyle: state.coordinateStyle, captureMode: state.captureMode,
          pending: state.pending, turn: g ? g.turn : null, moveNumber: g ? g.moveNumber : 0,
          historyLength: g ? g.history.length : 0, aiThinking: state.aiThinking, chatBusy: state.chatBusy,
          reactionInFlight: state.reactionInFlight,
          chatLog: state.chatLog.map((m) => ({ role: m.role, text: m.text })), result: state.result || null,
          analysis: state.analysis || null, analysisType: state.analysisType || null, analysisBusy: !!state.analysisBusy, lastGreeting: state.lastGreeting || '', hasApiKey: state.hasApiKey,
          apiSource: state.apiSource, engineReady: !!(state.engine && state.engine.ready), playerColor: state.playerColor,
          aiColor: state.aiColor, titleView: state.titleView, titleEmotion: state.titleEmotion,
          aiDelay: state.aiDelay, aiDelayPlannedMs: state.aiDelayPlannedMs, aiDelayPending: !!aiDelayTimer,
          voiceStats: Object.assign({}, voiceStats), gameConfig: state.gameConfig ? Object.assign({}, state.gameConfig) : null,
          titleBubbleVisible: !!($('title-bubble') && !$('title-bubble').hidden && $('title-bubble').classList.contains('is-visible')),
        gameMenuOpen: state.gameMenuOpen, idleArmed: !!idleTimer,
        estimateSquares: $('board-ownership') ? qsa('.ownership-square', $('board-ownership')).length : 0,
          appTitlebarVisible: !!($('app-titlebar') && !$('app-titlebar').hidden),
          titlebarCustom: state.appReady && !!($('app-titlebar') && !$('app-titlebar').hidden),
          settingsOpen: !!state.settingsOpen, settingsTab: state.settingsTab || '',
          proposal: state.proposal ? { type: state.proposal.type, line: state.proposal.line, blackLead: state.proposal.blackLead, blackWinrate: state.proposal.blackWinrate } : null,
          proposalBusy: !!state.proposalBusy, countRequestBusy: !!state.countRequestBusy,
          aiProposalAsked: Object.assign({}, state.aiProposalAsked), recordSaved: !!state.recordSaved,
          playerNickname: state.playerNickname, aiNickname: state.aiNickname,
          lesson: state.lesson ? (() => {
            const step = lessonStep(); const course = lessonCourse();
            return {
              courseId: state.lesson.courseId,
              courseTitle: course ? course.title : '',
              stepIndex: state.lesson.stepIndex,
              stepTitle: step ? step.title : '',
              stepId: step ? step.id : '',
              stepCount: course && Array.isArray(course.steps) ? course.steps.length : 0,
              phase: state.lesson.phase,
              busy: !!state.lesson.busy
            };
          })() : null,
          analysisPos: state.analysisPos ? { left: state.analysisPos.left, top: state.analysisPos.top } : null,
          updatePopup: {
            visible: !!($('update-popup') && !$('update-popup').hidden),
            version: updatePopupVersion(),
            status: state.update ? state.update.status : 'idle',
            ignoredVersion: getIgnoredUpdateVersion(),
            closedVersion: state.updatePopupClosedVersion || '',
            oneClick: !!state.updateOneClick,
          },
        };
      },
      getGameSnapshot: function () { return state.game ? state.game.toJSON() : null; },
      setTitleBubbleMs: function (ms) { titleBubbleMs = Math.max(100, Math.min(10000, Number(ms) || 3600)); },
      isRoutineLaughSkipped: function () {
        const before = voiceStats.routineLaughSkipped;
        playVoice('happy', { routine: true });
        return voiceStats.routineLaughSkipped > before;
      },
      triggerIdleNudge: function () {
        if (!idleAllowed()) return false;
        clearIdleReminder();
        fireReaction({ event: 'idle_nudge', allowUndoRequest: false }, { historyLen: state.game.history.length });
        return true;
      },
      countDecisionForTest: function (aiWinrate, aiLead, size) { return countDecision(aiWinrate, aiLead, size || state.boardSize || 9); },
      // 仅供 e2e 构造并发时序：模拟 AI 悔棋请求在聊天回复前后到达。
      setPendingForTest: function (pending) {
        if (pending !== null && pending !== 'ai_request' && pending !== 'player_request') return false;
        if (!state.game || state.result || state.game.result) return false;
        state.pending = pending;
        renderAllGame();
        return true;
      },
      // 仅供 e2e 稳定复现“终局数子等待引擎时玩家已退出/重开”的竞态。
      delayNextAnalyzeForTest: function (ms) {
        analyzeDelayForTestMs = Math.max(0, Math.min(10000, Number(ms) || 0));
        return analyzeDelayForTestMs;
      },
      debugStartTwoPassCountForTest: function () {
        const g = state.game; if (!g || g.result || state.result) return false;
        const ls = g.localScore();
        g.setFinalResult({ winner: ls.winner, reason: 'two_pass', margin: ls.margin, blackScore: ls.blackScore, whiteScore: ls.whiteScore });
        finishGame();
        return true;
      },
      debugForceProposal: function (type, blackWinrate, blackLead) {
        const g = state.game; if (!g || g.result || state.result) return false;
        const t = type === 'resign' ? 'resign' : 'count';
        const fb = localReactionFallback(t === 'resign' ? 'ai_resign_request' : 'ai_count_request');
        const ev = state.lastEval || { blackWinrate: 0.5, blackLead: 0 };
        const wr = Number.isFinite(Number(blackWinrate)) ? Number(blackWinrate) : (Number.isFinite(Number(ev.blackWinrate)) ? Number(ev.blackWinrate) : 0.5);
        const ld = Number.isFinite(Number(blackLead)) ? Number(blackLead) : (Number.isFinite(Number(ev.blackLead)) ? Number(ev.blackLead) : 0);
        presentProposal(t, fb.line, fb.emotion, { blackWinrate: wr, blackLead: ld });
        return true;
      },
      // 仅供 e2e：引擎内“提满 N 子立即获胜”的判定由单测覆盖，这里驱动结算/存档/复盘入口。
      debugForceCaptureWinForTest: async function () {
        const g = state.game; if (!g || !g.captureGoal || state.result || state.screen !== 'game') return false;
        const goal = g.captureGoal;
        g.captures[state.playerColor] = Math.max(g.captures[state.playerColor] || 0, goal);
        g.result = { winner: state.playerColor, reason: 'capture', captured: goal, target: goal };
        await finishGame();
        return true;
      },
      // 仅供 e2e：在不访问真实 GitHub 的前提下验证更新面板各状态。
      debugSetUpdaterStateForTest: function (view) {
        applyUpdaterState(view);
        return state.update;
      },
      debugSetApiForTest: function (overrides) {
        state.api = Object.assign({}, state.api, overrides || {});
        return true;
      },
      debugResetApiForTest: function () {
        state.api = window.dafeiyu;
        return true;
      },
      debugClearIgnoredUpdateForTest: function () {
        try { localStorage.removeItem(UPDATE_IGNORE_KEY); } catch (e) { /* ignore */ }
        state.updatePopupClosedVersion = '';
        state.updatePopupShownVersion = '';
        state.updatePopupInfo = null;
        state.updateOneClick = false;
        state.update = { status: 'idle', currentVersion: state.info.version, info: null, progress: null, downloaded: null, error: null };
        const p = $('update-popup'); if (p) p.hidden = true;
        renderUpdateUI();
        return true;
      },
    };
  }

  function init() {
    window.addEventListener('error', (e) => rendererLog('error', 'window.error', { detail: String((e && e.message) || 'error').slice(0, 500), source: e && e.filename ? String(e.filename).split('/').pop() : '', line: (e && e.lineno) || 0 }));
    window.addEventListener('unhandledrejection', (e) => rendererLog('error', 'unhandledrejection', { detail: String((e && e.reason && (e.reason.message || e.reason)) || 'rejection').slice(0, 500) }));
    exposeDebugApi();
    bindGlobalEvents();
    startBoot();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

/*!
 * 大肥鱼GO · 与大肥鱼学棋入口（教程 / 死活题 / 教程列表）
 * window.DafeiyuLearn.open({ view:'hub'|'lessons', onExit, onStartLesson, notice })
 */
(function () {
  'use strict';

  var root = null;
  var state = {
    active: false,
    view: 'hub',
    onExit: null,
    onStartLesson: null,
    onOpenPuzzles: null,
    backgroundId: 'golden-bay',
    session: 0,
    toastTimer: null,
  };
  var BACKGROUND_FILES = {
    'golden-bay': 'golden-bay.png',
    'morning-sails': 'morning-sails.png',
    'rainy-bay': 'rainy-bay.png',
    'moon-lighthouse': 'moon-lighthouse.png',
    'quiet-dojo': 'quiet-dojo.png',
    'lotus-garden': 'lotus-garden.png',
    'snow-fireplace': 'snow-fireplace.png',
    'cloud-cafe': 'cloud-cafe.png',
  };
  var BACK_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H6M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ARROW_ICON =
    '<svg class="study-menu-entry-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function byId(id) {
    return root ? root.querySelector('#' + id) : null;
  }
  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function bgSrc() {
    return '../../assets/backgrounds/' + (BACKGROUND_FILES[state.backgroundId] || 'golden-bay.png');
  }
  function bgHtml() {
    return (
      '<div class="study-bg-wrap" aria-hidden="true">' +
      '<img class="study-bg study-bg--dim learn-bg" alt="">' +
      '<div class="study-veil study-veil--menu"></div>' +
      '</div>'
    );
  }
  function applyBackgroundToDom() {
    if (!root) return;
    var imgs = root.querySelectorAll('.learn-bg');
    for (var i = 0; i < imgs.length; i++) {
      imgs[i].dataset.bgFb = '';
      imgs[i].src = bgSrc();
    }
  }
  function loadBackgroundPreference() {
    try {
      if (!window.dafeiyu || typeof window.dafeiyu.getSettings !== 'function') return;
      Promise.resolve(window.dafeiyu.getSettings()).then(function (settings) {
        if (!state.active || !settings) return;
        var id = typeof settings.background === 'string' && BACKGROUND_FILES[settings.background] ? settings.background : 'golden-bay';
        if (id === state.backgroundId) return;
        state.backgroundId = id;
        applyBackgroundToDom();
      }).catch(function () {});
    } catch (e) { /* ignore */ }
  }
  function bindBgImages() {
    if (!root) return;
    var imgs = root.querySelectorAll('.learn-bg');
    for (var i = 0; i < imgs.length; i++) {
      imgs[i].addEventListener('error', function () {
        var img = this;
        if (img.dataset.bgFb !== '1') {
          img.dataset.bgFb = '1';
          img.src = '../../assets/backgrounds/golden-bay.png';
        } else {
          img.style.display = 'none';
        }
      });
      imgs[i].dataset.bgFb = '';
      imgs[i].src = bgSrc();
    }
  }

  function notify(text) {
    var el = byId('learn-toast');
    if (!el) return;
    var msg = String(text === null || text === undefined ? '' : text).replace(/\s+/g, ' ').trim().slice(0, 160);
    if (!msg) return;
    el.textContent = msg;
    el.classList.add('is-visible');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      state.toastTimer = null;
      var again = byId('learn-toast');
      if (again) again.classList.remove('is-visible');
    }, 3000);
  }

  function hubHtml() {
    return (
      '<div class="study-view learn-view" data-view="hub">' +
      bgHtml() +
      '<header class="study-topbar">' +
      '<button id="btn-learn-back" class="study-back-btn" type="button" title="返回首页">' + BACK_ICON + '<span>返回</span></button>' +
      '</header>' +
      '<main id="learn-hub-view" class="study-menu-main learn-menu-main">' +
      '<h1 class="study-hero-title">与大肥鱼学棋</h1>' +
      '<div class="study-menu-rule" aria-hidden="true"></div>' +
      '<button id="btn-learn-courses" class="study-menu-entry learn-menu-entry" type="button"><span>教程</span>' + ARROW_ICON + '</button>' +
      '<button id="btn-learn-puzzles" class="study-menu-entry learn-menu-entry" type="button"><span>死活题</span><small class="learn-entry-tag">本地题库 · 分类练习</small></button>' +
      '</main>' +
      '<div id="learn-toast" class="study-toast" role="status" aria-live="polite"></div>' +
      '</div>'
    );
  }

  function lessonsHtml() {
    var lessons = window.DafeiyuLessons;
    var courses = lessons && typeof lessons.listCourses === 'function' ? lessons.listCourses() : [];
    var items = '';
    for (var i = 0; i < courses.length; i++) {
      var c = courses[i];
      items +=
        '<button type="button" class="study-menu-entry learn-course-item" data-course-id="' + esc(c.id) + '" role="listitem">' +
        '<span class="learn-course-name">' + esc(c.title) + '</span>' +
        '<small class="learn-course-meta">' + esc(c.summary || '') + '</small>' +
        ARROW_ICON +
        '</button>';
    }
    if (!items) items = '<p class="learn-list-empty">暂时没有可学习的课程。</p>';
    return (
      '<div class="study-view learn-view" data-view="lessons">' +
      bgHtml() +
      '<header class="study-topbar">' +
      '<button id="btn-lessons-back" class="study-back-btn" type="button" title="返回学棋入口">' + BACK_ICON + '<span>返回</span></button>' +
      '<h1 class="study-topbar-title">教程</h1>' +
      '</header>' +
      '<main id="learn-lessons-view" class="learn-list-main">' +
      '<div class="learn-list-head"><h2>选一课开始</h2><p>大肥鱼会在棋盘上一步一步教你，有不懂的可以直接问她。</p></div>' +
      '<div id="learn-course-list" class="learn-course-list" role="list" aria-label="教程列表">' + items + '</div>' +
      '</main>' +
      '<div id="learn-toast" class="study-toast" role="status" aria-live="polite"></div>' +
      '</div>'
    );
  }

  function bindCommon() {
    bindBgImages();
  }
  function show(view, notice) {
    if (!root) return;
    state.view = view === 'lessons' ? 'lessons' : 'hub';
    root.innerHTML = state.view === 'lessons' ? lessonsHtml() : hubHtml();
    bindCommon();
    if (state.view === 'hub') {
      var back = byId('btn-learn-back');
      if (back) back.addEventListener('click', handleExit);
      var courses = byId('btn-learn-courses');
      if (courses) courses.addEventListener('click', function () { show('lessons'); });
      var puzzles = byId('btn-learn-puzzles');
      if (puzzles) puzzles.addEventListener('click', function () { if (typeof state.onOpenPuzzles === 'function') state.onOpenPuzzles(); });
    } else {
      var lback = byId('btn-lessons-back');
      if (lback) lback.addEventListener('click', function () { show('hub'); });
      var list = byId('learn-course-list');
      if (list) {
        list.addEventListener('click', function (ev) {
          var btn = ev.target && ev.target.closest ? ev.target.closest('.learn-course-item') : null;
          if (!btn) return;
          var id = btn.getAttribute('data-course-id');
          if (!id || typeof state.onStartLesson !== 'function') return;
          state.onStartLesson(id);
        });
      }
    }
    if (notice) notify(notice);
  }

  function handleExit() {
    if (!state.active) return;
    var cb = state.onExit;
    var sessionRoot = root;
    close();
    if (typeof cb === 'function') {
      try { cb(); } catch (e) { if (sessionRoot) sessionRoot.hidden = true; }
    } else if (sessionRoot) {
      sessionRoot.hidden = true;
    }
  }

  // v0.7.2：ESC 返回。捕获阶段处理「与大肥鱼学棋」自己的界面：
  // 教程列表 → 返回学棋首页；学棋首页 → 返回标题页。教程对局开始后 learn-root 会隐藏，
  // 此时不拦截 ESC，仍由对局界面处理（返回教程列表）。
  function onDocKeydown(ev) {
    if (!state.active || !root || root.hidden || ev.key !== 'Escape') return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    if (state.view === 'lessons') show('hub');
    else handleExit();
  }

  function open(opts) {
    opts = opts || {};
    close();
    root = document.getElementById('learn-root');
    if (!root) return;
    state.active = true;
    state.session++;
    state.onExit = typeof opts.onExit === 'function' ? opts.onExit : null;
    state.onStartLesson = typeof opts.onStartLesson === 'function' ? opts.onStartLesson : null;
    state.onOpenPuzzles = typeof opts.onOpenPuzzles === 'function' ? opts.onOpenPuzzles : null;
    try { document.addEventListener('keydown', onDocKeydown, true); } catch (e) { /* ignore */ }
    if (!root.hidden) root.hidden = false;
    root.hidden = false;
    root.removeAttribute('hidden');
    loadBackgroundPreference();
    show(opts.view === 'lessons' ? 'lessons' : 'hub', opts.notice);
  }

  function close() {
    state.active = false;
    state.session++;
    try { document.removeEventListener('keydown', onDocKeydown, true); } catch (e) { /* ignore */ }
    if (state.toastTimer) { clearTimeout(state.toastTimer); state.toastTimer = null; }
    state.onExit = null;
    state.onStartLesson = null;
    state.onOpenPuzzles = null;
    if (root) {
      root.hidden = true;
      root.innerHTML = '';
    }
  }

  window.DafeiyuLearn = {
    open: open,
    close: close,
    notify: notify,
  };
})();

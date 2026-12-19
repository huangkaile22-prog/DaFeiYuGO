/* 大肥鱼GO · 统一音频引擎（v0.7.2 修订）
 *
 * 旧实现对每一次音效都 new Audio(file)，每次都要重新读盘/解码，落子密集时
 * 会出现延迟甚至这一手的声音还没启动就被下一手覆盖/丢失；复盘、死活题也
 * 各自维护播放逻辑，死活题完全没有落子音。
 *
 * 这里改成：按文件名维护预加载的 Audio 元素池。
 * - 启动/载入清单时就把音效和语音预加载到内存；
 * - 每次播放优先取空闲的元素，currentTime 归零立即 play()；
 * - 同一音效可以重叠（连续落子不会互相打断），池耗尽时轮转复用最早的一个，
 *   不会静默吞掉播放请求；
 * - 对局、复盘、死活题共用同一套引擎与同一份缓存。
 *
 * 对外接口：window.DafeiyuAudio
 *   play(file, { voice?:boolean, pool?:number })
 *   preload(file, opts)
 *   preloadManifest(soundsManifest)
 *   getDebugState() / getHistory() / clearHistory()   // e2e 与诊断用
 */
(function (root) {
  'use strict';

  var BASE = '../../assets/sounds/';
  var DEFAULT_POOL = 4;
  var STONE_POOL = 6;

  // 首次进入页面前就先把对局中最高频的几个音效加载好；清单到达后再补全。
  var IMMEDIATE_PRELOAD = [
    ['stone-black.wav', STONE_POOL], ['stone-white.wav', STONE_POOL], ['capture.wav', STONE_POOL],
    ['win.wav', 3], ['lose.wav', 3],
    ['button-ui-click.mp3', 4], ['button-crisp-tap.mp3', 4], ['button-toggle-on.mp3', 3],
    ['button-toggle-off.mp3', 4], ['button-deep-press.mp3', 4],
    ['cue-thinking-soft.mp3', 2]
  ];

  var pools = Object.create(null);
  var history = [];
  var MAX_HISTORY = 240;

  function baseName(file) {
    return String(file == null ? '' : file).replace(/^.*[\\/]/, '').trim();
  }

  function poolSizeFor(name, asked) {
    if (Number.isFinite(asked) && asked > 0) return Math.min(12, Math.max(1, Math.floor(asked)));
    if (/^stone-/.test(name) || name === 'capture.wav' || /^wrong/.test(name)) return STONE_POOL;
    return DEFAULT_POOL;
  }

  function makeElement(name) {
    var a;
    try { a = new Audio(BASE + name); } catch (e) { return null; }
    a.preload = 'auto';
    a.volume = 0.5;
    a.__dyBusy = false;
    a.__dyStartedAt = 0;
    try { a.load(); } catch (e) { /* ignore */ }
    a.addEventListener('ended', function () { a.__dyBusy = false; });
    a.addEventListener('error', function () { a.__dyBusy = false; });
    return a;
  }

  function ensurePool(name, asked) {
    var size = poolSizeFor(name, asked);
    var pool = pools[name];
    if (!pool) {
      pool = pools[name] = { name: name, items: [], cursor: 0, plays: 0, misses: 0 };
    }
    while (pool.items.length < size) {
      var el = makeElement(name);
      if (!el) break;
      pool.items.push(el);
    }
    return pool;
  }

  function preload(file, opts) {
    var name = baseName(file);
    if (!name) return false;
    ensurePool(name, opts && opts.pool);
    return true;
  }

  var VOICE_POOL = 2;
  function preloadManifest(manifest) {
    if (!manifest || typeof manifest !== 'object') return;
    var effects = manifest.effects || {};
    Object.keys(effects).forEach(function (key) {
      var name = baseName(effects[key]);
      if (!name) return;
      preload(name, { pool: /^stone|^wrong/.test(key) ? STONE_POOL : (key === 'capture' || key === 'win' || key === 'lose' ? 3 : 4) });
    });
    ['voices', 'voicesMature'].forEach(function (setKey) {
      var set = manifest[setKey] || {};
      Object.keys(set).forEach(function (emotion) {
        var list = Array.isArray(set[emotion]) ? set[emotion] : [];
        list.forEach(function (file) { preload(file, { pool: VOICE_POOL }); });
      });
    });
  }

  function pickElement(pool) {
    var items = pool.items;
    if (!items.length) return null;
    // 1) 空闲且已经加载好的优先（低延迟）。
    for (var i = 0; i < items.length; i++) {
      var idx = (pool.cursor + i) % items.length;
      var a = items[idx];
      if (!a.__dyBusy && (a.paused || a.ended)) {
        pool.cursor = (idx + 1) % items.length;
        return a;
      }
    }
    // 2) 没有完全空闲的：仍优先挑已经加载好的元素，轮转复用最早的那个。
    for (var j = 0; j < items.length; j++) {
      var k = (pool.cursor + j) % items.length;
      if (items[k].readyState >= 2) {
        pool.cursor = (k + 1) % items.length;
        return items[k];
      }
    }
    var fallback = items[pool.cursor % items.length];
    pool.cursor = (pool.cursor + 1) % items.length;
    return fallback;
  }

  function play(file, opts) {
    var name = baseName(file);
    if (!name) return false;
    opts = opts || {};
    var isVoice = !!opts.voice;
    var volume = Number.isFinite(opts.volume) ? Math.max(0, Math.min(1, opts.volume)) : (isVoice ? 0.55 : 0.5);
    var pool = ensurePool(name, opts.pool);
    var a = pickElement(pool);
    if (!a) return false;
    pool.plays++;
    try {
      if (a.readyState >= 1) { try { a.currentTime = 0; } catch (e) { /* ignore */ } }
      a.volume = volume;
      a.__dyBusy = true;
      a.__dyStartedAt = Date.now();
      var p = a.play();
      if (p && typeof p.catch === 'function') {
        p.catch(function () { a.__dyBusy = false; });
      }
      // 兜底：某些环境 ended 事件不触发，2.2 秒后释放占用标记，避免池被卡死。
      setTimeout(function () { if (a.__dyBusy && Date.now() - a.__dyStartedAt > 2000) a.__dyBusy = false; }, 2400);
    } catch (e) {
      a.__dyBusy = false;
      return false;
    }
    history.push({ file: name, voice: isVoice, at: Date.now() });
    if (history.length > MAX_HISTORY) history.splice(0, history.length - MAX_HISTORY);
    return true;
  }

  function getDebugState() {
    var files = {};
    Object.keys(pools).forEach(function (name) {
      var pool = pools[name];
      var ready = 0, busy = 0;
      for (var i = 0; i < pool.items.length; i++) {
        if (pool.items[i].readyState >= 2) ready++;
        if (pool.items[i].__dyBusy) busy++;
      }
      files[name] = { pool: pool.items.length, ready: ready, busy: busy, plays: pool.plays, history: history.filter(function (h) { return h.file === name; }).length };
    });
    return { fileCount: Object.keys(files).length, files: files, historyCount: history.length };
  }

  function getHistory() { return history.slice(); }
  function clearHistory() { history.length = 0; }

  // 脚本加载即预热最高频音效（不需要等设置/清单读取完成）。
  IMMEDIATE_PRELOAD.forEach(function (entry) { preload(entry[0], { pool: entry[1] }); });

  root.DafeiyuAudio = {
    BASE: BASE,
    play: play,
    preload: preload,
    preloadManifest: preloadManifest,
    getDebugState: getDebugState,
    getHistory: getHistory,
    clearHistory: clearHistory
  };
})(typeof window !== 'undefined' ? window : globalThis);

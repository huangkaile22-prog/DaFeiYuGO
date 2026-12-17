'use strict';

// v0.2 真实 Electron 窗口端到端冒烟（npm run test:e2e）。
// 不访问真实 DeepSeek：全部走本地兜底台词与本地悔棋判定；KataGo 使用真实引擎。

module.exports = async ({ app, win, run, wait, screenshot }) => {
  const log = (...args) => console.log('[SMOKE]', ...args);
  const passed = [];
  const assert = (cond, label, extra) => {
    if (!cond) throw new Error(`ASSERT FAILED: ${label}${extra !== undefined ? ' :: ' + JSON.stringify(extra) : ''}`);
    passed.push(label);
    log('PASS', label);
  };
  const waitFor = async (expr, timeout = 15000, label = expr) => {
    const end = Date.now() + timeout;
    let lastErr = null;
    while (Date.now() < end) {
      try {
        const v = await run(expr);
        if (v) return v;
      } catch (err) {
        lastErr = err;
      }
      await wait(150);
    }
    throw new Error(`TIMEOUT waiting for: ${label}${lastErr ? ' (' + lastErr.message + ')' : ''}`);
  };
  const jsString = (value) => JSON.stringify(value);
  const click = (selector) =>
    run(`(() => { const el = document.querySelector(${jsString(selector)}); if (!el) throw new Error('missing ${selector.replace(/'/g, "\\'")}'); el.click(); return true; })()`);
  const visible = (selector) =>
    `(() => { const el = document.querySelector(${jsString(selector)}); if (!el) return false; const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length > 0 && !el.hidden; })()`;
  const stateExpr = 'window.__dafeiyu && window.__dafeiyu.getState ? window.__dafeiyu.getState() : null';
  const getState = async () => run(stateExpr);
  const getSettings = async () => run('window.dafeiyu.getSettings()');
  const sendChat = async (text) => {
    await run(`(() => {
      const input = document.querySelector('#chat-input');
      if (!input) throw new Error('missing #chat-input');
      input.value = ${jsString(text)};
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const btn = document.querySelector('#btn-send');
      if (!btn) throw new Error('missing #btn-send');
      btn.click();
      return true;
    })()`);
  };
  const chatCount = async () => {
    const s = await getState();
    return s && Array.isArray(s.chatLog) ? s.chatLog.length : 0;
  };
  const waitChatReply = async (minCount, timeout = 25000, label = 'AI chat reply') => {
    await waitFor(
      `(() => { const s = ${stateExpr}; return s && Array.isArray(s.chatLog) && s.chatLog.length >= ${minCount} && s.chatBusy !== true; })()`,
      timeout,
      label
    );
  };
  const waitSplashDone = async () => {
    await waitFor(
      "(() => { const s = document.querySelector('#screen-splash'); if (!s) return true; const cs = getComputedStyle(s); return s.hidden || cs.display === 'none' || parseFloat(cs.opacity) < 0.02 || s.getClientRects().length === 0; })()",
      15000,
      'splash dismissed'
    );
  };
  const waitTitleReady = async () => {
    await waitSplashDone();
    await waitFor(visible('#screen-title'), 15000, 'title screen visible');
  };

  const consoleErrors = [];
  win.webContents.on('console-message', (...args) => {
    const first = args[1];
    if (first && typeof first === 'object') {
      if (first.level === 'error') consoleErrors.push(first.message || JSON.stringify(first));
      return;
    }
    const level = args[1];
    const message = args[2];
    if (level >= 3) consoleErrors.push(String(message));
  });

  log('userData:', app.getPath('userData'));

  // 1. 预加载与开屏
  await waitFor("!!window.dafeiyu && document.readyState === 'complete'", 20000, 'preload bridge & document ready');
  const splashInfo = await run(`(() => {
    const s = document.querySelector('#screen-splash');
    if (!s) return null;
    const cs = getComputedStyle(s);
    return { visible: !s.hidden && cs.display !== 'none' && parseFloat(cs.opacity) > 0.05 && s.getClientRects().length > 0,
      text: (s.innerText || '').trim(), logo: !!document.querySelector('#splash-logo'), version: (document.querySelector('#splash-version')?.textContent || '').trim() };
  })()`);
  log('splash:', JSON.stringify(splashInfo));
  assert(!!splashInfo && splashInfo.visible, 'splash screen shows at startup');
  assert(/大肥鱼GO/.test(splashInfo.text), 'splash shows 大肥鱼GO');
  assert(splashInfo.logo, 'splash has small logo');
  assert(/v?0\.2/.test(splashInfo.version) && /测试版本/.test(splashInfo.version) && /2985039856/.test(splashInfo.version), 'splash shows v0.2 测试版本 and author QQ');
  await screenshot('splash');

  await waitTitleReady();
  assert(true, 'splash dismissed and title screen visible');

  // 2. 标题页信息
  const titleInfo = await run(`(() => {
    const t = (document.querySelector('#screen-title')?.innerText || '').trim();
    const img = document.querySelector('#title-character-img');
    const r = img ? img.getBoundingClientRect() : null;
    const cs = img ? getComputedStyle(img) : null;
    return {
      text: t,
      start: !!document.querySelector('#btn-start'),
      settings: !!document.querySelector('#btn-settings'),
      difficultyBtns: [...document.querySelectorAll('#opt-difficulty [data-difficulty]')].map(e => e.dataset.difficulty),
      colorBtns: [...document.querySelectorAll('#opt-color [data-color]')].map(e => e.dataset.color),
      formVisible: !!document.querySelector('#btn-form-toggle') && document.querySelector('#btn-form-toggle').getClientRects().length > 0,
      char: img ? { complete: img.complete, nw: img.naturalWidth, opacity: cs.opacity, h: Math.round(r.height) } : null,
      engine: (document.querySelector('#engine-pill')?.textContent || '').trim(),
      version: (document.querySelector('#title-version')?.textContent || '').trim(),
      seaWords: /海边/.test(t)
    };
  })()`);
  log('title info:', JSON.stringify({ difficultyBtns: titleInfo.difficultyBtns, colorBtns: titleInfo.colorBtns, char: titleInfo.char, engine: titleInfo.engine, version: titleInfo.version }));
  assert(/大肥鱼GO/.test(titleInfo.text), 'title shows 大肥鱼GO');
  assert(!titleInfo.seaWords, 'no 海边 wording on title');
  assert(titleInfo.start && titleInfo.settings, 'title buttons present');
  assert(JSON.stringify(titleInfo.difficultyBtns) === JSON.stringify(['relaxed', 'casual', 'friendly', 'serious', 'master']), 'five difficulty levels present', titleInfo.difficultyBtns);
  assert(['B', 'W', 'nigiri', 'handicap'].every((c) => titleInfo.colorBtns.includes(c)), 'color options include B/W/nigiri/handicap');
  assert(titleInfo.formVisible, 'form toggle visible on title');
  assert(/0\.2/.test(titleInfo.version), 'title shows version 0.2');
  assert(titleInfo.char && titleInfo.char.nw > 0 && parseFloat(titleInfo.char.opacity) > 0.3 && titleInfo.char.h > 100, 'title character visible');
  await waitFor(
    "(() => { const s = window.dafeiyu.engineStatus(); return true; })()",
    1000,
    'engine status callable'
  );
  await waitFor(
    `(() => { const s = ${stateExpr}; return (s && s.engineReady === true) || /就绪|可用|ready/i.test(document.querySelector('#engine-pill')?.textContent || ''); })()`,
    45000,
    'KataGo engine ready'
  );

  // 标题页切换形态（仅标题页允许）
  const form0 = (await getState()).form;
  await click('#btn-form-toggle');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.form !== ${jsString(form0)}; })()`, 3000, 'form toggled on title');
  const form1 = (await getState()).form;
  await click('#btn-form-toggle');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.form === ${jsString(form0)}; })()`, 3000, 'form toggled back');
  log('form toggled:', form0, '->', form1, '->', form0);

  // 3. 设置弹窗（供应商/图像/声音/关于）
  await click('#btn-settings');
  await waitFor(visible('#settings-modal'), 5000, 'settings modal visible');
  const providerForm = await run(`(() => ({
    provider: !!document.querySelector('#select-provider'),
    key: !!document.querySelector('#input-api-key'),
    base: !!document.querySelector('#input-api-base'),
    model: !!document.querySelector('#input-model'),
    fetch: !!document.querySelector('#btn-fetch-models'),
    save: !!document.querySelector('#btn-save-settings'),
    clear: !!document.querySelector('#btn-clear-key'),
    close: !!document.querySelector('#btn-close-settings'),
    tabs: [...document.querySelectorAll('[data-settings-tab]')].map(e => e.dataset.settingsTab)
  }))()`);
  log('settings fields:', JSON.stringify(providerForm));
  assert(providerForm.provider && providerForm.key && providerForm.base && providerForm.model && providerForm.fetch, 'provider settings fields present');
  assert(providerForm.tabs.includes('provider') && providerForm.tabs.includes('image') && providerForm.tabs.includes('sound'), 'settings tabs present');
  await screenshot('settings-provider');

  // 获取模型列表：无 Key 时应有中文错误提示（不访问外网）
  const beforeModels = await run("(document.querySelector('#models-status')?.textContent || '').trim()");
  await click('#btn-fetch-models');
  await waitFor(
    `(() => { const t = (document.querySelector('#models-status')?.textContent || '').trim(); return t.length > 0 && t !== ${jsString(beforeModels)} && !/获取中|正在获取|loading/i.test(t); })()`,
    12000,
    'models fetch status after clicking without key'
  );
  const modelsStatus = await run("(document.querySelector('#models-status')?.textContent || '').trim()");
  log('models status:', modelsStatus);
  assert(modelsStatus.length > 0, 'model list button shows a status message');

  // 图像分区：主题至少 6 个（classic + 5 Sabaki），窗口模式/分辨率控件齐全
  await click('[data-settings-tab="image"]');
  await waitFor(visible('#theme-options'), 4000, 'theme options visible');
  const imageInfo = await run(`(() => ({
    themes: [...document.querySelectorAll('#theme-options [data-theme]')].map(e => e.dataset.theme),
    backgrounds: [...document.querySelectorAll('#background-options [data-background]')].map(e => e.dataset.background),
    modes: [...document.querySelectorAll('#opt-window-mode [data-mode]')].map(e => e.dataset.mode),
    resolutions: [...document.querySelectorAll('#select-resolution option')].map(e => e.value),
    firstThumbH: Math.round((document.querySelector('#theme-options .theme-thumb')?.getBoundingClientRect().height) || 0),
    text: (document.querySelector('#settings-modal')?.innerText || '')
  }))()`);
  log('image settings:', JSON.stringify({ themes: imageInfo.themes, backgrounds: imageInfo.backgrounds, modes: imageInfo.modes, resolutions: imageInfo.resolutions, firstThumbH: imageInfo.firstThumbH }));
  assert(imageInfo.themes.length >= 6, 'at least 6 themes available (classic + 5 Sabaki)', imageInfo.themes);
  ['classic', 'woodstone', 'cartoon', 'subdued', 'baduktv', 'happy-stones'].forEach((id) => assert(imageInfo.themes.includes(id), 'theme included: ' + id));
  assert(imageInfo.firstThumbH >= 40, 'theme cards show board thumbnails', imageInfo.firstThumbH);
  assert(imageInfo.backgrounds.length === 8, '8 backgrounds available', imageInfo.backgrounds);
  ['golden-bay', 'morning-sails', 'rainy-bay', 'moon-lighthouse', 'quiet-dojo', 'lotus-garden', 'snow-fireplace', 'cloud-cafe'].forEach((id) => assert(imageInfo.backgrounds.includes(id), 'background included: ' + id));
  assert(['window', 'fullscreen', 'frameless'].every((m) => imageInfo.modes.includes(m)), 'window modes window/fullscreen/frameless available');
  ['1360x860', '1280x720', '1600x900', '1920x1080'].forEach((r) => assert(imageInfo.resolutions.includes(r), 'resolution available: ' + r));
  assert(!/海边/.test(imageInfo.text), 'no 海边 wording in settings');

  // 选择主题 woodstone（或任意非原主题）并保存
  const pickedTheme = await run(`(() => {
    const els = [...document.querySelectorAll('#theme-options [data-theme]')];
    const pick = els.find(e => e.dataset.theme === 'woodstone') || els.find(e => e.dataset.theme === 'cartoon');
    if (!pick) return null;
    pick.click();
    return pick.dataset.theme;
  })()`);
  assert(!!pickedTheme, 'a Sabaki theme can be selected');
  const pickedBackground = await run(`(() => {
    const els = [...document.querySelectorAll('#background-options [data-background]')];
    const pick = els.find(e => e.dataset.background === 'rainy-bay') || els.find(e => e.dataset.background === 'morning-sails');
    if (!pick) return null;
    pick.click();
    return pick.dataset.background;
  })()`);
  assert(!!pickedBackground, 'a background can be selected');
  await screenshot('settings-image');
  await run("document.querySelector('#btn-save-settings').click()");
  await wait(700);
  const settingsAfterSave = await getSettings();
  log('saved theme:', pickedTheme, '=>', settingsAfterSave.theme);
  assert(settingsAfterSave.theme === pickedTheme, 'theme setting persisted');
  assert(settingsAfterSave.background === pickedBackground, 'background setting persisted');
  if (await run(visible('#settings-modal'))) {
    await click('#btn-close-settings').catch(() => {});
  }
  await wait(300);

  // 4. 开始 9 路执黑摸鱼对局
  await run(`(() => {
    const pick = (sel) => { const el = document.querySelector(sel); if (el) el.click(); };
    pick('#opt-size [data-size="9"]');
    pick('#opt-difficulty [data-difficulty="relaxed"]');
    pick('#opt-color [data-color="B"]');
    pick('#opt-form [data-form="q"]');
    return true;
  })()`);
  await click('#btn-start');
  await waitFor(visible('#screen-game'), 10000, 'game screen visible');
  await waitFor(
    `(() => { const s = ${stateExpr}; return s && s.turn === 'B' && !s.aiThinking && !s.result && s.moveNumber === 0 && s.pending == null; })()`,
    45000,
    'new game ready for black'
  );
  const gameStartInfo = await run(`(() => ({
    formToggleVisible: (() => { const el = document.querySelector('#btn-form-toggle'); if (!el) return false; const cs = getComputedStyle(el); return el.getClientRects().length > 0 && cs.display !== 'none' && !el.hidden; })(),
    gameText: (document.querySelector('#screen-game')?.innerText || ''),
    state: ${stateExpr}
  }))()`);
  assert(!gameStartInfo.formToggleVisible, 'form toggle hidden during game');
  assert(!/海边/.test(gameStartInfo.gameText), 'no 海边 wording in game screen');
  assert(gameStartInfo.state.moveNumber === 0, 'game starts at move 0');
  assert(gameStartInfo.state.theme === pickedTheme, 'selected theme active in game state');
  assert(gameStartInfo.state.background === pickedBackground, 'selected background active in game state');
  const gridInfo = await run(`(() => { const g = document.querySelector('#board-grid'); if (!g) return null; const cs = getComputedStyle(g); return { hidden: g.hasAttribute('hidden'), display: cs.display, lines: g.childElementCount }; })()`);
  log('texture board grid:', JSON.stringify(gridInfo));
  assert(!!gridInfo && !gridInfo.hidden && gridInfo.display !== 'none' && gridInfo.lines >= 10, 'texture theme draws grid lines on the board', gridInfo);
  await waitFor(
    "(() => { const img = document.querySelector('#character-img'); const stage = document.querySelector('#character-stage'); if (!img) return false; const cs = getComputedStyle(img); const r = img.getBoundingClientRect(); return img.complete && img.naturalWidth > 0 && parseFloat(cs.opacity) > 0.5 && r.height > 80; })()",
    8000,
    'in-game character visible'
  );
  assert(true, 'in-game character art visible');

  // 5. 玩家落子，AI 应手
  await run(`(() => { const p = document.querySelector('.point[data-x="4"][data-y="4"]'); if (!p) throw new Error('missing board point'); p.click(); return true; })()`);
  await waitFor(
    `(() => { const s = ${stateExpr}; return s && s.moveNumber >= 2 && !s.aiThinking && s.turn === 'B' && !s.result; })()`,
    35000,
    'AI reply after player move'
  );
  const afterMove = await getState();
  log('after first move:', JSON.stringify({ moveNumber: afterMove.moveNumber, turn: afterMove.turn }));
  assert(afterMove.moveNumber >= 2, 'two plies recorded (player + AI)');
  const snap1 = await run('window.__dafeiyu.getGameSnapshot()');
  assert(snap1.history.length === afterMove.moveNumber, 'rules engine history matches UI state');
  await wait(400);
  await screenshot('game-mid');
  const broken1 = await run("[...document.querySelectorAll('img')].filter(i => i.getClientRects().length && i.complete && i.naturalWidth === 0).map(i => i.getAttribute('src'))");
  assert(broken1.length === 0, 'no broken visible images in game screen', broken1);

  // 6. 形势判断 / 局势判断
  await click('#btn-situation');
  await waitFor(`(() => { const p = document.querySelector('#analysis-panel'); return p && !p.hidden && p.getClientRects().length > 0 && /%|胜率/.test(p.innerText || '') && !/判断中|正在判断/.test(p.innerText || ''); })()`, 25000, 'situation analysis shown');
  const situationText = await run("(document.querySelector('#analysis-panel')?.innerText || '').trim()");
  log('situation:', situationText.replace(/\\s+/g, ' ').slice(0, 120));
  assert(/%/.test(situationText), 'situation panel shows win rate percentage');
  const analysis1 = (await getState()).analysis;
  assert(analysis1 && analysis1.type === 'situation' && typeof analysis1.blackWinrate === 'number', 'state exposes situation analysis');
  await screenshot('analysis-situation');
  await run("(() => { const b = document.querySelector('#btn-analysis-close'); if (b) b.click(); return true; })()");
  await click('#btn-position');
  await waitFor(`(() => { const p = document.querySelector('#analysis-panel'); return p && !p.hidden && p.getClientRects().length > 0 && /目/.test(p.innerText || '') && !/判断中|正在判断/.test(p.innerText || ''); })()`, 25000, 'position analysis shown');
  const positionText = await run("(document.querySelector('#analysis-panel')?.innerText || '').trim()");
  log('position:', positionText.replace(/\\s+/g, ' ').slice(0, 120));
  assert(/目/.test(positionText), 'position panel shows score lead in points');
  const analysis2 = (await getState()).analysis;
  assert(analysis2 && analysis2.type === 'position' && typeof analysis2.blackLead === 'number', 'state exposes position analysis');
  await screenshot('analysis-position');
  await run("(() => { const b = document.querySelector('#btn-analysis-close'); if (b) b.click(); return true; })()");
  await wait(200);
  const afterAnalysis = await getState();
  assert(afterAnalysis.moveNumber === afterMove.moveNumber, 'analysis does not change game state');

  // 7. 普通聊天（离线兜底）
  const beforeChat = await chatCount();
  await sendChat('大肥鱼今天好可爱');
  await waitChatReply(beforeChat + 2, 25000, 'ordinary chat reply');
  const chatState = await getState();
  assert(chatState.chatLog.some((m) => m.role === 'player' && /好可爱/.test(m.text || '')), 'player chat message is logged');
  assert(chatState.chatLog.some((m) => m.role === 'ai' && (m.text || '').length > 0), 'AI chat reply exists');

  // 8. 文字求悔棋：可能直接答应，或先挂起，再哄一次
  const moveBeforeUndo = (await getState()).moveNumber;
  const beforeUndoChat = await chatCount();
  await sendChat('大肥鱼，求求你了，让我悔棋好不好嘛～');
  await waitChatReply(beforeUndoChat + 2, 25000, 'player undo request reply');
  let undoState = await getState();
  log('after undo request:', JSON.stringify({ pending: undoState.pending, moveNumber: undoState.moveNumber }));
  if (undoState.pending === 'player_request') {
    const beforeNag = await chatCount();
    await sendChat('大肥鱼最可爱了，拜托拜托～');
    await waitChatReply(beforeNag + 2, 25000, 'persuasion reply');
    undoState = await getState();
  }
  const undoEnd = Date.now() + 15000;
  while (Date.now() < undoEnd) {
    undoState = await getState();
    if (undoState.pending == null && moveBeforeUndo - undoState.moveNumber >= 2) break;
    await wait(200);
  }
  log('undo result:', JSON.stringify({ pending: undoState.pending, moveNumber: undoState.moveNumber, before: moveBeforeUndo }));
  assert(undoState.pending == null, 'no pending undo left after negotiation');
  assert(moveBeforeUndo - undoState.moveNumber >= 2, 'player undo removed the last two plies');
  assert(undoState.turn === 'B' && undoState.aiThinking === false, 'after undo it is player turn again');
  await screenshot('chat-undo');

  // 9. 存档与继续上局：刷新后恢复
  await wait(1000);
  const savedState = await getState();
  win.webContents.reload();
  await wait(800);
  await waitFor("!!window.dafeiyu && document.readyState === 'complete'", 20000, 'bridge after reload');
  await waitTitleReady();
  await waitFor(`(() => { const b = document.querySelector('#btn-continue'); return b && !b.disabled && b.getClientRects().length > 0; })()`, 12000, 'continue button enabled');
  await click('#btn-continue');
  await waitFor(visible('#screen-game'), 10000, 'game screen after continue');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.moveNumber === ${savedState.moveNumber} && !s.aiThinking; })()`, 20000, 'restored move number');
  const restored = await getState();
  assert(restored.moveNumber === savedState.moveNumber, 'save/continue restores move count');
  assert(restored.chatLog && restored.chatLog.length >= 2, 'save/continue restores chat log');
  await screenshot('continued-game');

  // 10. 形态锁定：对局中切换入口不可见
  assert(!(await run(visible('#btn-form-toggle'))), 'form cannot be changed during game');

  // 11. 返回标题，测试让子开局（大肥鱼让玩家 2 子）
  await click('#btn-back');
  await waitFor(visible('#screen-title'), 10000, 'back to title');
  await run(`(() => {
    const pick = (sel) => { const el = document.querySelector(sel); if (el) el.click(); else throw new Error('missing ' + sel); };
    pick('#opt-size [data-size="9"]');
    pick('#opt-difficulty [data-difficulty="relaxed"]');
    pick('#opt-color [data-color="handicap"]');
    return true;
  })()`);
  await waitFor(visible('#opt-handicap'), 3000, 'handicap options visible');
  await run(`(() => {
    const pick = (sel) => { const el = document.querySelector(sel); if (el) el.click(); else throw new Error('missing ' + sel); };
    pick('#opt-handicap [data-giver="ai"]');
    pick('#opt-handicap [data-handicap-count="2"]');
    return true;
  })()`);
  await click('#btn-start');
  await waitFor(visible('#screen-game'), 10000, 'handicap game screen visible');
  await waitFor(
    `(() => { const s = ${stateExpr}; if (!s || !s.aiThinking && s.moveNumber === 0 && s.turn === 'B') return false; return true; })()`,
    5000,
    'handicap game initialized'
  ).catch(() => {});
  const handiSnap = await run('window.__dafeiyu.getGameSnapshot()');
  log('handicap snapshot:', JSON.stringify({ komi: handiSnap.komi, initialStones: handiSnap.initialStones, historyLen: (handiSnap.history || []).length }));
  assert(Number(handiSnap.komi) === 0.5, 'handicap komi is 0.5');
  assert(Array.isArray(handiSnap.initialStones) && handiSnap.initialStones.length === 2, 'handicap places 2 initial black stones');
  const handiColor = await run("(() => { const s = window.__dafeiyu.getState(); return { turn: s.turn, aiThinking: s.aiThinking, moveNumber: s.moveNumber, colorMode: s.colorMode }; })()");
  log('handicap state:', JSON.stringify(handiColor));
  assert(handiColor.colorMode === 'handicap', 'state colorMode is handicap');
  await waitFor(`(() => { const s = ${stateExpr}; return s && !s.aiThinking && s.moveNumber >= 1 && s.turn === 'B'; })()`, 35000, 'AI (white) makes first handicap move');
  const handiMeta = await run("(document.querySelector('#screen-game')?.innerText || '')");
  assert(/让\s*2\s*子|让子/.test(handiMeta) && /0\.5/.test(handiMeta), 'handicap meta shows 让 2 子 / 0.5 目');
  await screenshot('handicap-game');

  // 12. 返回标题，测试猜先流程
  await click('#btn-back');
  await waitFor(visible('#screen-title'), 10000, 'back to title before nigiri');
  await run(`(() => {
    const pick = (sel) => { const el = document.querySelector(sel); if (el) el.click(); else throw new Error('missing ' + sel); };
    pick('#opt-color [data-color="nigiri"]');
    return true;
  })()`);
  await click('#btn-start');
  await waitFor(visible('#nigiri-modal'), 5000, 'nigiri modal visible');
  await click('#btn-guess-odd');
  await waitFor(`(() => { const el = document.querySelector('#nigiri-result'); return el && (el.textContent || '').trim().length > 0; })()`, 5000, 'nigiri result shown');
  const nigiriResult = await run("(document.querySelector('#nigiri-result')?.textContent || '').trim()");
  log('nigiri result:', nigiriResult);
  assert(nigiriResult.length > 0, 'nigiri modal reveals result');
  await click('#btn-nigiri-start');
  await waitFor(visible('#screen-game'), 10000, 'nigiri game screen visible');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.colorMode === 'nigiri' && !!s.gameId; })()`, 10000, 'nigiri game started');
  const nigiriState = await getState();
  assert(nigiriState.colorMode === 'nigiri', 'nigiri game colorMode set');
  await screenshot('nigiri-game');

  // 13. 结束：返回标题并检查无 console error
  await click('#btn-back');
  await waitFor(visible('#screen-title'), 10000, 'title at end');
  await screenshot('title-end');

  if (consoleErrors.length) log('console errors captured:', JSON.stringify(consoleErrors.slice(0, 10)));
  assert(consoleErrors.length === 0, 'no renderer console errors');
  log(`ALL ${passed.length} CHECKS PASSED`);
  return { passed };
};

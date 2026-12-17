'use strict';

// 大肥鱼GO v0.3 真实 Electron 窗口端到端冒烟（npm run test:e2e）。
// 不访问真实 DeepSeek：台词走主进程本地兜底，KataGo 使用真实引擎；使用临时 userData。

module.exports = async ({ app, win, run, wait, screenshot }) => {
  const log = (...args) => console.log('[SMOKE]', ...args);
  const passed = [];
  const assert = (cond, label, extra) => {
    if (!cond) throw new Error(`ASSERT FAILED: ${label}${extra !== undefined ? ' :: ' + JSON.stringify(extra) : ''}`);
    passed.push(label);
    log('PASS', label);
  };
  const jsString = (v) => JSON.stringify(v);
  const waitFor = async (expr, timeout = 15000, label = expr) => {
    const end = Date.now() + timeout;
    let lastErr = null;
    while (Date.now() < end) {
      try { const v = await run(expr); if (v) return v; } catch (err) { lastErr = err; }
      await wait(120);
    }
    throw new Error(`TIMEOUT waiting for: ${label}${lastErr ? ' (' + lastErr.message + ')' : ''}`);
  };
  const click = (selector) => run(`(() => { const el = document.querySelector(${jsString(selector)}); if (!el) throw new Error('missing ${selector.replace(/'/g, "\\'")}'); el.click(); return true; })()`);
  const visible = (selector) =>
    `(() => { const el = document.querySelector(${jsString(selector)}); if (!el) return false; const cs = getComputedStyle(el); return !el.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length > 0; })()`;
  const stateExpr = 'window.__dafeiyu && window.__dafeiyu.getState ? window.__dafeiyu.getState() : null';
  const getState = () => run(stateExpr);
  const getSettings = () => run('window.dafeiyu.getSettings()');
  const waitSplashDone = () => waitFor(
    "(() => { const s = document.querySelector('#screen-splash'); if (!s) return true; const cs = getComputedStyle(s); return s.hidden || cs.display === 'none' || parseFloat(cs.opacity) < 0.02 || s.getClientRects().length === 0; })()",
    15000, 'splash dismissed'
  );
  const waitTitleReady = async () => { await waitSplashDone(); await waitFor(visible('#screen-title'), 15000, 'title screen visible'); };
  const sendChat = async (text) => {
    await run(`(() => { const input = document.querySelector('#chat-input'); if (!input) throw new Error('missing #chat-input'); input.value = ${jsString(text)}; input.dispatchEvent(new Event('input', { bubbles: true })); const btn = document.querySelector('#btn-send'); if (!btn) throw new Error('missing #btn-send'); btn.click(); return true; })()`);
  };
  const waitChatCount = (minCount, timeout = 25000, label = 'chat reply') => waitFor(
    `(() => { const s = ${stateExpr}; return s && Array.isArray(s.chatLog) && s.chatLog.length >= ${minCount} && s.chatBusy !== true; })()`,
    timeout, label
  );

  const consoleErrors = [];
  win.webContents.on('console-message', (...args) => {
    const first = args[1];
    if (first && typeof first === 'object') { if (first.level === 'error') consoleErrors.push(first.message || JSON.stringify(first)); return; }
    const level = args[1]; const message = args[2];
    if (level >= 3) consoleErrors.push(String(message));
  });

  log('userData:', app.getPath('userData'));

  // 1. 开屏
  await waitFor("!!window.dafeiyu && document.readyState === 'complete'", 20000, 'preload bridge & document ready');
  const splashInfo = await run(`(() => {
    const s = document.querySelector('#screen-splash'); if (!s) return null;
    const cs = getComputedStyle(s);
    return { visible: !s.hidden && cs.display !== 'none' && parseFloat(cs.opacity) > 0.05 && s.getClientRects().length > 0,
      text: (s.innerText || '').trim(), logo: !!document.querySelector('#splash-logo'), version: (document.querySelector('#splash-version')?.textContent || '').trim() };
  })()`);
  log('splash:', JSON.stringify(splashInfo));
  assert(!!splashInfo && splashInfo.visible, 'splash screen shows at startup');
  assert(/大肥鱼GO/.test(splashInfo.text), 'splash shows 大肥鱼GO');
  assert(splashInfo.logo, 'splash has small logo');
  assert(/v?0\.3/.test(splashInfo.version) && /测试版本/.test(splashInfo.version) && /2985039856/.test(splashInfo.version), 'splash shows v0.3 测试版本 and author QQ');
  await screenshot('splash');

  await waitTitleReady();
  assert(true, 'splash dismissed and title screen visible');

  // 2. 起始页：自绘标题栏、文字按钮菜单、页脚、不可选中
  const landing = await run(`(() => {
    const q = (s) => document.querySelector(s);
    const vis = (s) => { const el = q(s); if (!el) return false; const cs = getComputedStyle(el); return !el.hidden && cs.display !== 'none' && el.getClientRects().length > 0; };
    const img = q('#title-character-img');
    const r = img ? img.getBoundingClientRect() : null;
    const buttons = [...document.querySelectorAll('#title-landing .landing-btn')].map(b => (b.textContent || '').trim());
    const foot = (q('.title-footer-v03')?.innerText || '').trim();
    const nameCs = q('.title-name') ? getComputedStyle(q('.title-name')) : null;
    const titlebar = q('#app-titlebar');
    const tbCs = titlebar ? getComputedStyle(titlebar) : null;
    return {
      appTitlebar: !!titlebar && !titlebar.hidden && tbCs.display !== 'none' && titlebar.getClientRects().length > 0,
      tbHeight: titlebar ? Math.round(titlebar.getBoundingClientRect().height) : 0,
      tbLogo: !!q('#app-titlebar .app-titlebar-logo'),
      windowControls: [...document.querySelectorAll('#window-controls button')].map(b => b.id),
      landingVisible: vis('#title-landing'),
      setupHidden: q('#title-setup') ? q('#title-setup').hidden : true,
      buttons, foot,
      oldTopbar: !!q('.title-topbar') || !!q('.game-topbar'),
      oldHud: !!q('#engine-pill') || !!q('#api-pill') || !!q('#btn-form-toggle') || !!q('#btn-settings'),
      bubbleVisible: !!q('#title-bubble') && !q('#title-bubble').hidden,
      char: img ? { complete: img.complete, nw: img.naturalWidth, h: r.height, opacity: getComputedStyle(img).opacity } : null,
      userSelect: nameCs ? nameCs.userSelect || nameCs.webkitUserSelect : '',
      btnUserSelect: getComputedStyle(q('#btn-landing-play')).userSelect || getComputedStyle(q('#btn-landing-play')).webkitUserSelect,
      text: (q('#screen-title')?.innerText || ''),
      state: ${stateExpr}
    };
  })()`);
  log('landing:', JSON.stringify({ buttons: landing.buttons, tbHeight: landing.tbHeight, char: landing.char, foot: landing.foot }));
  assert(landing.appTitlebar && landing.tbHeight === 38 && landing.tbLogo, 'custom title bar visible at top');
  assert(['win-min', 'win-max', 'win-close'].every((id) => landing.windowControls.includes(id)), 'custom title bar carries min/max/close controls');
  assert(landing.landingVisible && landing.setupHidden, 'landing page shown first, setup page hidden');
  assert(landing.buttons.length === 3 && landing.buttons[0] === '与大肥鱼对局' && landing.buttons[1] === '设置' && landing.buttons[2] === '退出', 'landing shows text menu 与大肥鱼对局 / 设置 / 退出', landing.buttons);
  assert(landing.foot.includes('v0.3.0') && landing.foot.includes('测试版本') && landing.foot.includes('2985039856') && landing.foot.includes('中国规则') && landing.foot.includes('禁自杀') && landing.foot.includes('禁全局同形再现') && landing.foot.includes('允许停一手'), 'footer shows version/author/rules at bottom');
  assert(!landing.oldTopbar && !landing.oldHud, 'old title/game top bars and top-right settings are removed');
  assert(!landing.bubbleVisible, 'title speech bubble hidden by default');
  assert(landing.char && landing.char.complete && landing.char.nw > 0 && landing.char.h >= 150 && parseFloat(landing.char.opacity) > 0.9, 'title character art visible and large');
  assert(landing.userSelect === 'none' && landing.btnUserSelect === 'none', 'homepage text cannot be selected');
  assert(!/海边/.test(landing.text), 'no 海边 wording on title');
  assert(landing.state && landing.state.screen === 'title' && landing.state.titleView === 'landing', 'state shows landing view');
  await screenshot('title-landing');

  // 3. 点击大肥鱼：按下缩小、松开反弹、表情变化、气泡出现并自动消失
  await run('window.__dafeiyu.setTitleBubbleMs(200)');
  const clickInfo = await run(`(() => {
    const img = document.querySelector('#title-character-img');
    const before = ${stateExpr};
    img.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }));
    const pressed = img.classList.contains('is-pressed');
    img.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
    const released = !img.classList.contains('is-pressed');
    img.click();
    const after = ${stateExpr};
    return { pressed, released, bouncing: img.classList.contains('is-bouncing'), beforeEmotion: before.titleEmotion, afterEmotion: after.titleEmotion,
      src: img.getAttribute('src'), bubbleSoon: !!document.querySelector('#title-bubble') && !document.querySelector('#title-bubble').hidden };
  })()`);
  log('title char click:', JSON.stringify(clickInfo));
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.titleBubbleVisible && !!document.querySelector('#title-bubble').innerText.trim(); })()`, 4000, 'title bubble visible after click');
  const bubbleText = await run("(document.querySelector('#title-speech')?.textContent || '').trim()");
  assert(clickInfo.pressed && clickInfo.released, 'pressing title character shrinks then releases');
  assert(clickInfo.bouncing, 'title character bounces on click');
  assert(clickInfo.afterEmotion !== clickInfo.beforeEmotion, 'title character expression changes on click', clickInfo);
  assert(bubbleText.length >= 4 && !/海边/.test(bubbleText), 'clicking title character shows a random bubble line');
  await screenshot('title-bubble');
  await waitFor(`(() => { const s = ${stateExpr}; return s && !s.titleBubbleVisible && document.querySelector('#title-bubble').hidden; })()`, 5000, 'title bubble auto hides');
  assert(true, 'title bubble disappears automatically after a few seconds');
  await run('window.__dafeiyu.setTitleBubbleMs(3600)');

  // 4. 起始页设置按钮
  await click('#btn-landing-settings');
  await waitFor(visible('#settings-modal'), 5000, 'settings modal from landing');
  assert(true, 'landing 设置 opens settings modal');
  await click('#btn-close-settings');
  await waitFor(`!(${visible('#settings-modal')})`, 4000, 'settings modal closed');
  assert(true, 'settings modal closes back to landing');

  // 5. 进入对局设置子页并返回
  await click('#btn-landing-play');
  await waitFor(visible('#title-setup'), 4000, 'setup view visible');
  const setupInfo = await run(`(() => ({
    back: !!document.querySelector('#btn-setup-back'),
    landingHidden: !!document.querySelector('#title-landing')?.hidden,
    start: !!document.querySelector('#btn-start'), options: document.querySelectorAll('#title-setup .seg-btn').length,
    state: ${stateExpr}
  }))()`);
  assert(setupInfo.back && setupInfo.landingHidden && setupInfo.start && setupInfo.options >= 10, '与大肥鱼对局 opens setup subpage with back button');
  await screenshot('title-setup');
  await click('#btn-setup-back');
  await waitFor(visible('#title-landing'), 3000, 'back to landing');
  assert((await run("document.querySelector('#title-setup')?.hidden")) === true, 'setup back button returns to landing');
  await click('#btn-landing-play');
  await waitFor(visible('#title-setup'), 4000, 'setup visible again');
  await run(`(() => {
    const pick = (sel) => { const el = document.querySelector(sel); if (!el) throw new Error('missing ' + sel); el.click(); };
    pick('#opt-size [data-size="9"]'); pick('#opt-difficulty [data-difficulty="relaxed"]'); pick('#opt-color [data-color="B"]'); pick('#opt-form [data-form="q"]');
    return true;
  })()`);
  await click('#btn-start');
  await waitFor(visible('#screen-game'), 10000, 'game screen visible');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.turn === 'B' && !s.aiThinking && !s.result && s.moveNumber === 0 && s.reactionInFlight === 0 && s.idleArmed === true; })()`, 45000, 'new game ready for black');
  await wait(500);

  // 6. 对局界面：主题背景全屏、融入式角色、左上三横线、无旧顶栏/表情文字/认输按钮
  const gameInfo = await run(`(() => {
    const q = (s) => document.querySelector(s);
    const cs = (s) => { const el = q(s); return el ? getComputedStyle(el) : null; };
    const rect = (s) => { const el = q(s); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
    const screen = q('#screen-game').getBoundingClientRect();
    const bg = q('#game-bg'); const bgR = bg ? bg.getBoundingClientRect() : null;
    const char = q('#character-img'); const charR = char ? char.getBoundingClientRect() : null;
    const stageCs = cs('#character-stage'); const bubbleCs = cs('.speech-bubble');
    return {
      appTitlebar: !!q('#app-titlebar') && !q('#app-titlebar').hidden,
      gameMenuBtn: !!q('#btn-menu') && q('#btn-menu').getClientRects().length > 0,
      menuBars: q('#btn-menu') ? q('#btn-menu').querySelectorAll('span').length : 0,
      oldTopbar: !!q('.game-topbar'), oldNewgame: !!q('#btn-newgame'), oldPills: !!q('#engine-pill') || !!q('#api-pill'),
      oldSettingsBtn: !!q('#btn-settings'), oldResignBtn: !!q('#btn-resign'), emotionLabel: !!q('#emotion-label'),
      gameMenuHidden: q('#game-menu') ? q('#game-menu').hidden : false,
      bg: bg ? { objectFit: cs('#game-bg').objectFit, opacity: cs('#game-bg').opacity, filter: cs('#game-bg').filter, w: Math.round(bgR.width), h: Math.round(bgR.height), screenW: Math.round(screen.width), screenH: Math.round(screen.height) } : null,
      stage: stageCs ? { border: stageCs.borderTopWidth, background: stageCs.backgroundColor, radius: stageCs.borderRadius, shadow: stageCs.boxShadow, overflow: stageCs.overflow, rect: rect('#character-stage') } : null,
      char: char ? { complete: char.complete, nw: char.naturalWidth, opacity: cs('#character-img').opacity, rect: rect('#character-img') } : null,
      bubble: bubbleCs ? { radius: bubbleCs.borderTopLeftRadius, border: bubbleCs.borderTopWidth } : null,
      text: (q('#screen-game')?.innerText || ''),
      state: ${stateExpr}
    };
  })()`);
  log('game ui:', JSON.stringify({ bg: gameInfo.bg, stage: gameInfo.stage && { border: gameInfo.stage.border, radius: gameInfo.stage.radius, background: gameInfo.stage.background, overflow: gameInfo.stage.overflow }, char: gameInfo.char && { h: gameInfo.char.rect.h, opacity: gameInfo.char.opacity } }));
  assert(gameInfo.appTitlebar, 'custom title bar remains during game');
  assert(gameInfo.gameMenuBtn && gameInfo.menuBars === 3, 'left three-line menu button present in game');
  assert(!gameInfo.oldTopbar && !gameInfo.oldNewgame && !gameInfo.oldPills && !gameInfo.oldSettingsBtn && !gameInfo.oldResignBtn && !gameInfo.emotionLabel, 'old in-game top bar, emotion label and board resign button removed');
  assert(gameInfo.gameMenuHidden, 'game menu starts hidden');
  assert(gameInfo.bg && gameInfo.bg.objectFit === 'cover' && parseFloat(gameInfo.bg.opacity) >= 0.95 && !/blur\(/.test(gameInfo.bg.filter) && gameInfo.bg.w >= gameInfo.bg.screenW - 2 && gameInfo.bg.h >= gameInfo.bg.screenH - 2, 'room background fills whole game page without blur', gameInfo.bg);
  assert(gameInfo.stage && gameInfo.stage.border === '0px' && gameInfo.stage.radius === '0px' && gameInfo.stage.background === 'rgba(0, 0, 0, 0)' && gameInfo.stage.shadow === 'none', 'character stage has no frame/background/shadow', gameInfo.stage);
  assert(gameInfo.char && gameInfo.char.complete && gameInfo.char.nw > 0 && parseFloat(gameInfo.char.opacity) > 0.5 && gameInfo.char.rect.h >= 280, 'in-game character is large and loaded', gameInfo.char);
  assert(gameInfo.bubble && parseFloat(gameInfo.bubble.radius) >= 8, 'speech bubble restyled as a rounded bubble');
  assert(!/海边/.test(gameInfo.text), 'no 海边 wording on game page');
  assert(gameInfo.state.idleArmed === true && gameInfo.state.gameMenuOpen === false, 'idle reminder armed on player turn');
  await screenshot('game-start');

  // 7. 落子与 AI 应手
  await run(`(() => { const p = document.querySelector('.point[data-x="4"][data-y="4"]'); if (!p) throw new Error('missing board point'); p.click(); return true; })()`);
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.moveNumber >= 2 && !s.aiThinking && s.turn === 'B' && !s.result && s.reactionInFlight === 0; })()`, 40000, 'AI reply after player move');
  const afterMove = await getState();
  const snap1 = await run('window.__dafeiyu.getGameSnapshot()');
  assert(afterMove.moveNumber >= 2 && snap1.history.length === afterMove.moveNumber, 'two plies recorded (player + AI)');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.idleArmed === true; })()`, 5000, 'idle armed after AI reply');
  await screenshot('game-mid');

  // 8. 形势判断：显示归属小点；关闭后清除；局势判断只看胜率
  await click('#btn-position');
  await waitFor(`(() => { const s = ${stateExpr}; const p = document.querySelector('#analysis-panel'); return s && s.analysis && s.analysis.type === 'position' && s.ownership && s.ownershipDots > 0 && p && !p.hidden; })()`, 20000, 'position analysis with ownership dots');
  const posInfo = await run(`(() => ({ title: document.querySelector('#analysis-title')?.textContent || '', body: document.querySelector('#analysis-body')?.textContent || '', note: document.querySelector('#analysis-note')?.textContent || '', dots: document.querySelectorAll('#board-ownership .ownership-dot').length, blackDots: document.querySelectorAll('#board-ownership .ownership-dot--b').length, whiteDots: document.querySelectorAll('#board-ownership .ownership-dot--w').length, state: ${stateExpr} }))()`);
  log('position:', JSON.stringify({ title: posInfo.title, body: posInfo.body, note: posInfo.note, dots: posInfo.dots, blackDots: posInfo.blackDots, whiteDots: posInfo.whiteDots }));
  assert(posInfo.title === '形势判断' && /领先约/.test(posInfo.body) && /目/.test(posInfo.body), 'position analysis shows score lead');
  assert(posInfo.dots > 0 && posInfo.blackDots + posInfo.whiteDots === posInfo.dots && /归属/.test(posInfo.note), 'position analysis overlays black/white ownership dots');
  assert(Array.isArray(posInfo.state.ownership) && posInfo.state.ownership.length === 81 && posInfo.state.ownershipDots === posInfo.dots, 'ownership data and dots exposed in state');
  await screenshot('analysis-position');
  await click('#btn-analysis-close');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.ownershipDots === 0 && document.querySelector('#analysis-panel').hidden; })()`, 4000, 'ownership overlay cleared on close');
  assert(true, 'closing analysis clears ownership dots');
  await click('#btn-situation');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.analysis && s.analysis.type === 'situation' && !s.ownershipDots && document.querySelector('#analysis-panel') && !document.querySelector('#analysis-panel').hidden; })()`, 20000, 'situation analysis');
  const sitBody = await run("(document.querySelector('#analysis-body')?.textContent || '')");
  assert(/胜率/.test(sitBody) && /%/.test(sitBody), 'situation analysis shows win rate percentages');
  await click('#btn-analysis-close');

  // 9. 聊天：不索要夸奖/不编造被夸；威胁吃子有回应；不出现“海边”
  let count = (await getState()).chatLog.length;
  await sendChat('你是谁');
  await waitChatCount(count + 2, 20000, 'chat reply 1');
  await wait(250);
  const chat1 = await getState();
  const aiBefore = chat1.chatLog.filter((m) => m.role === 'ai').map((m) => m.text).join('\n');
  assert(aiBefore.length > 0 && !/海边/.test(aiBefore), 'chat replies do not mention 海边');
  assert(!/被你夸|快夸我|夸夸我|再夸我/.test(chat1.chatLog.filter((m) => m.role === 'ai').slice(-1)[0].text), 'chat reply does not fish for praise');
  count = chat1.chatLog.length;
  await sendChat('我要提你的子了，怕不怕');
  await waitChatCount(count + 2, 20000, 'chat reply 2');
  await wait(250);
  const chat2 = await getState();
  const threatReply = chat2.chatLog.filter((m) => m.role === 'ai').slice(-1)[0].text;
  log('threat reply:', threatReply);
  assert(!/你打算下哪里|打算下哪/.test(threatReply), 'capture warning gets a reply instead of asking where to move');
  assert(/提|吃|气|跑|盯|怕|哼|没门|撑|救|子/.test(threatReply), 'capture warning reply mentions the threat');
  assert(!/海边/.test(threatReply), 'capture warning reply has no 海边 wording');
  await screenshot('chat');

  // 10. 太久没落子提醒：UI 触发入口走同一反应链路，返回后重新计时
  count = (await getState()).chatLog.length;
  const nudged = await run('window.__dafeiyu.triggerIdleNudge()');
  assert(nudged === true, 'idle nudge can fire on player turn');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.chatLog.length > ${count} && s.reactionInFlight === 0 && s.idleArmed === true; })()`, 15000, 'idle nudge reply and rearm');
  const afterNudge = await getState();
  const nudgeLine = afterNudge.chatLog.filter((m) => m.role === 'ai').slice(-1)[0].text;
  log('idle nudge:', nudgeLine);
  assert(nudgeLine.length > 0 && !/海边/.test(nudgeLine) && !/被你夸|快夸我|夸夸我|再夸我/.test(nudgeLine), 'idle nudge gives a natural reminder/joke without praise-baiting');
  assert(afterNudge.idleArmed === true, 'idle timer re-armed after nudge');

  // 11. 三横线对局菜单：设置/认输/修改难度/保存退出/不保存退出
  await click('#btn-menu');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.gameMenuOpen === true && (${visible('#game-menu')}); })()`, 4000, 'game menu open');
  const menuInfo = await run(`(() => ({
    buttons: [...document.querySelectorAll('#game-menu .menu-btn')].map(b => (b.textContent || '').trim()),
    diffs: [...document.querySelectorAll('#menu-difficulty [data-menu-difficulty]')].map(b => b.dataset.menuDifficulty),
    active: [...document.querySelectorAll('#menu-difficulty .is-active')].map(b => b.dataset.menuDifficulty),
    settingsVisible: !!document.querySelector('#menu-settings'), meta: (document.querySelector('#game-menu-meta')?.textContent || '').trim()
  }))()`);
  log('menu:', JSON.stringify(menuInfo));
  assert(menuInfo.buttons.includes('设置') && menuInfo.buttons.includes('认输') && menuInfo.buttons.includes('不保存退出') && menuInfo.buttons.includes('保存退出') && menuInfo.buttons.includes('继续对局'), 'game menu has 设置/认输/不保存退出/保存退出/继续对局', menuInfo.buttons);
  assert(menuInfo.diffs.length === 5 && menuInfo.diffs.every((k) => ['relaxed', 'casual', 'friendly', 'serious', 'master'].includes(k)) && menuInfo.active.length === 1 && menuInfo.active[0] === 'relaxed', 'game menu offers 5 difficulty levels with current active');
  assert(/9 路/.test(menuInfo.meta) && /摸鱼/.test(menuInfo.meta), 'game menu meta shows board and difficulty');
  await screenshot('game-menu');
  await click('#menu-difficulty [data-menu-difficulty="friendly"]');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.difficulty === 'friendly'; })()`, 3000, 'difficulty changed in game');
  await waitFor("(async () => { const st = await window.dafeiyu.getSettings(); return st && st.difficulty === 'friendly'; })()", 5000, 'difficulty persisted');
  const diffActive = await run("document.querySelector('#menu-difficulty .is-active')?.dataset.menuDifficulty || ''");
  assert(diffActive === 'friendly', 'difficulty can be changed mid-game and persists');
  await screenshot('game-menu-difficulty');
  await click('#menu-close');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.gameMenuOpen === false && document.querySelector('#game-menu').hidden; })()`, 3000, 'game menu closes');
  assert(true, '继续对局 closes game menu');

  await click('#btn-menu');
  await waitFor(visible('#game-menu'), 3000, 'game menu reopen');
  await click('#menu-resign');
  await waitFor(visible('#resign-modal'), 3000, 'resign confirm visible from menu');
  const resignInfo = await run(`(() => ({ menuHidden: document.querySelector('#game-menu').hidden, title: document.querySelector('#resign-title')?.textContent || '' }))()`);
  assert(resignInfo.menuHidden && /认输/.test(resignInfo.title), '认输 moved into game menu with confirm dialog');
  await click('#btn-cancel-resign');
  await waitFor(`!(${visible('#resign-modal')})`, 3000, 'resign cancelled');

  // 12. 保存退出 / 继续上局
  const savedMoveNumber = (await getState()).moveNumber;
  await click('#btn-menu');
  await waitFor(visible('#game-menu'), 3000, 'game menu open for save exit');
  await click('#menu-save-exit');
  await waitFor(visible('#screen-title'), 5000, 'save exit returns to title');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'title' && s.titleView === 'landing'; })()`, 3000, 'title landing after save exit');
  const savedAfterExit = await run('window.dafeiyu.loadGame()');
  log('saved after exit:', JSON.stringify({ history: savedAfterExit && savedAfterExit.game && savedAfterExit.game.history.length, difficulty: savedAfterExit && savedAfterExit.difficulty }));
  assert(savedAfterExit && savedAfterExit.game && savedAfterExit.game.history.length === savedMoveNumber && savedAfterExit.difficulty === 'friendly', '保存退出 saves game and difficulty');
  await click('#btn-landing-play');
  await waitFor(visible('#title-setup'), 3000, 'setup view for continue');
  const continueEnabled = await run("(() => { const b = document.querySelector('#btn-continue'); return !!b && !b.disabled; })()");
  assert(continueEnabled, '继续上局 enabled after save exit');
  await click('#btn-continue');
  await waitFor(visible('#screen-game'), 5000, 'continued game visible');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'game' && s.moveNumber === ${savedMoveNumber} && s.difficulty === 'friendly' && !s.aiThinking && s.reactionInFlight === 0 && s.idleArmed === true; })()`, 20000, 'continued game ready');
  assert(true, '保存退出 / 继续上局 restores game and difficulty');
  await screenshot('continued');

  // 13. 不保存退出
  await click('#btn-menu');
  await waitFor(visible('#game-menu'), 3000, 'game menu open for discard');
  await click('#menu-discard-exit');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'title' && s.titleView === 'landing'; })()`, 5000, 'discard exit returns to landing');
  await waitFor("(() => window.dafeiyu.loadGame().then(g => g === null))()", 5000, 'save cleared after discard exit');
  await click('#btn-landing-play');
  await waitFor(visible('#title-setup'), 3000, 'setup view after discard');
  const continueDisabled = await run("(() => { const b = document.querySelector('#btn-continue'); return !!b && b.disabled; })()");
  assert(continueDisabled, '不保存退出 clears save so continue is disabled');
  await screenshot('title-end');

  // 14. 音频清单（用户新语音/清脆选项音）
  const manifests = await run('window.dafeiyu.getManifests()');
  const sounds = manifests && manifests.sounds;
  assert(sounds && sounds.effects && sounds.effects.uiOption === 'ui-option.wav', 'sound manifest includes crisp uiOption effect');
  assert(sounds && sounds.voices && Array.isArray(sounds.voices.greeting) && sounds.voices.greeting.length > 0 && sounds.voices.greeting.every((f) => !/^voice-greeting-/.test(f)), 'character voices use the new provided recordings instead of old synthetic greeting files');
  const audioCheck = await run(`(() => ({ src: document.querySelector('#chat-source')?.textContent || '', voices: Object.keys(${JSON.stringify(sounds.voices)}), effects: Object.keys(${JSON.stringify(sounds.effects)}) }))()`);
  assert(audioCheck.voices.length === 8 && audioCheck.effects.length === 10, 'audio manifest has 8 voice groups and 10 effects', audioCheck);

  assert(consoleErrors.length === 0, 'no renderer console errors', consoleErrors.slice(0, 5));
  log(`ALL ${passed.length} CHECKS PASSED`);
  log('OK');
};

'use strict';

// 大肥鱼GO v0.4 真实 Electron 窗口端到端冒烟（npm run test:e2e）。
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
  assert(/v?0\.4/.test(splashInfo.version) && /测试版本/.test(splashInfo.version) && /2985039856/.test(splashInfo.version), 'splash shows v0.4 测试版本 and author QQ');
  await screenshot('splash');

  await waitTitleReady();
  assert(true, 'splash dismissed and title screen visible');
  await run('document.fonts.ready.then(() => true)');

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
    const titleRect = q('#screen-title') ? q('#screen-title').getBoundingClientRect() : null;
    const titleNameCs = q('.title-name') ? getComputedStyle(q('.title-name')) : null;
    const bodyCs = getComputedStyle(document.body);
    return {
      appTitlebar: !!titlebar && !titlebar.hidden && tbCs.display !== 'none' && titlebar.getClientRects().length > 0,
      tbHeight: titlebar ? Math.round(titlebar.getBoundingClientRect().height) : 0,
      tbLogo: !!q('#app-titlebar .app-titlebar-logo'),
      tbBg: tbCs ? tbCs.backgroundColor : '', tbBgImage: tbCs ? tbCs.backgroundImage : '',
      tbBorderBottom: tbCs ? tbCs.borderBottomWidth : '', tbShadow: tbCs ? tbCs.boxShadow : '',
      screenTop: titleRect ? Math.round(titleRect.top) : null,
      fonts: { title: titleNameCs ? titleNameCs.fontFamily : '', body: bodyCs.fontFamily,
        loadedSmiley: document.fonts.check('24px "Smiley Sans"'), loadedNoto: document.fonts.check('16px "Noto Sans SC"') },
      windowControls: [...document.querySelectorAll('#window-controls button')].map(b => b.id),
      landingVisible: vis('#title-landing'),
      setupHidden: q('#title-setup') ? q('#title-setup').hidden : true,
      buttons, foot,
      oldTopbar: !!q('.title-topbar') || !!q('.game-topbar'),
      oldHud: !!q('#engine-pill') || !!q('#api-pill') || !!q('#btn-form-toggle') || !!q('#btn-settings'),
      oldDecor: { eyebrow: !!q('.title-eyebrow'), sub: !!q('.title-sub'), brush: !!q('.title-brush'),
        tabsFoot: !!q('.tabs-foot'), hint: !!q('.app-titlebar-hint') },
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
  assert(landing.tbBg === 'rgba(0, 0, 0, 0)' && landing.tbBgImage === 'none' && landing.tbBorderBottom === '0px' && landing.tbShadow === 'none' && landing.screenTop === 0, 'top bar is transparent and blends into the page background', { bg: landing.tbBg, img: landing.tbBgImage, border: landing.tbBorderBottom, shadow: landing.tbShadow, screenTop: landing.screenTop });
  assert(/Smiley Sans/.test(landing.fonts.title) && /Noto Sans SC/.test(landing.fonts.body) && landing.fonts.loadedSmiley && landing.fonts.loadedNoto, 'new local fonts (Smiley Sans + Noto Sans SC) loaded', landing.fonts);
  assert(!landing.oldDecor.eyebrow && !landing.oldDecor.sub && !landing.oldDecor.brush && !landing.oldDecor.tabsFoot && !landing.oldDecor.hint, 'decorative taglines and brush watermark removed');
  assert(['win-min', 'win-max', 'win-close'].every((id) => landing.windowControls.includes(id)), 'custom title bar carries min/max/close controls');
  assert(landing.landingVisible && landing.setupHidden, 'landing page shown first, setup page hidden');
  assert(landing.buttons.length === 3 && landing.buttons[0] === '与大肥鱼对局' && landing.buttons[1] === '设置' && landing.buttons[2] === '退出', 'landing shows text menu 与大肥鱼对局 / 设置 / 退出', landing.buttons);
  assert(landing.foot.includes('v0.4.0') && landing.foot.includes('测试版本') && landing.foot.includes('2985039856') && landing.foot.includes('中国规则') && landing.foot.includes('禁自杀') && landing.foot.includes('禁全局同形再现') && landing.foot.includes('允许停一手'), 'footer shows version/author/rules at bottom');
  assert(!landing.oldTopbar && !landing.oldHud, 'old title/game top bars and top-right settings are removed');
  assert(!landing.bubbleVisible, 'title speech bubble hidden by default');
  assert(landing.char && landing.char.complete && landing.char.nw > 0 && landing.char.h >= 150 && parseFloat(landing.char.opacity) > 0.9, 'title character art visible and large');
  assert(landing.userSelect === 'none' && landing.btnUserSelect === 'none', 'homepage text cannot be selected');
  assert(!/海边/.test(landing.text), 'no 海边 wording on title');
  assert(landing.state && landing.state.screen === 'title' && landing.state.titleView === 'landing', 'state shows landing view');
  assert(!/手谈|闲话|摆开一局棋|先歇一口气/.test(landing.text), 'landing has no useless AI-style taglines');
  assert(landing.state.aiDelay === 'human', 'default AI move speed is human');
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

  // 4. 起始页设置：对局页（落子速度 + 形态）
  await click('#btn-landing-settings');
  await waitFor(visible('#settings-modal'), 5000, 'settings modal from landing');
  assert(true, 'landing 设置 opens settings modal');
  await click('[data-settings-tab="match"]');
  await waitFor(visible('#settings-panel-match'), 3000, 'match settings panel');
  const matchSettings = await run(`(() => {
    const q = (s) => document.querySelector(s);
    const delayBtns = [...document.querySelectorAll('#opt-ai-delay [data-ai-delay]')].map((b) => ({ key: b.dataset.aiDelay, text: b.innerText.replace(/\\s+/g, ' ').trim(), pressed: b.getAttribute('aria-pressed') }));
    const formBtns = [...document.querySelectorAll('#opt-form-settings [data-settings-form]')].map((b) => ({ key: b.dataset.settingsForm, text: b.innerText.replace(/\\s+/g, ' ').trim(), pressed: b.getAttribute('aria-pressed') }));
    return { delayBtns, formBtns, tabs: [...document.querySelectorAll('[data-settings-tab]')].map((b) => b.dataset.settingsTab), state: ${stateExpr} };
  })()`);
  log('match settings:', JSON.stringify(matchSettings));
  assert(matchSettings.tabs.join(',') === 'provider,match,image,sound,about', 'settings has a dedicated 对局 tab', matchSettings.tabs);
  assert(matchSettings.delayBtns.length === 3 && matchSettings.delayBtns.map((x) => x.key).join(',') === 'instant,human,long' && matchSettings.delayBtns[0].text.includes('即时') && matchSettings.delayBtns[1].text.includes('人类') && matchSettings.delayBtns[1].text.includes('3–10') && matchSettings.delayBtns[2].text.includes('长考') && matchSettings.delayBtns[2].text.includes('5–20') && matchSettings.delayBtns[1].pressed === 'true', 'AI speed setting offers 即时 / 人类(3–10秒) / 长考(5–20秒), default 人类', matchSettings.delayBtns);
  assert(matchSettings.formBtns.length === 2 && matchSettings.formBtns[0].text.includes('Q 版') && matchSettings.formBtns[1].text.includes('成熟版') && matchSettings.formBtns[0].pressed === 'true', 'form (Q版/成熟版) is selectable in settings');
  await click('#opt-form-settings [data-settings-form="mature"]');
  const draftCheck = await run(`(() => ({ maturePressed: document.querySelector('[data-settings-form="mature"]').getAttribute('aria-pressed'), stateForm: (${stateExpr}).form }))()`);
  assert(draftCheck.maturePressed === 'true' && draftCheck.stateForm === 'q', 'form change is staged in settings until save');
  await screenshot('settings-match');
  await click('#btn-save-settings');
  await waitFor(`!(${visible('#settings-modal')})`, 6000, 'settings modal closed after save');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.form === 'mature' && s.aiDelay === 'human'; })()`, 5000, 'form applied from settings');
  await waitFor("(async () => { const st = await window.dafeiyu.getSettings(); return st && st.form === 'mature' && st.aiDelay === 'human'; })()", 5000, 'form persisted from settings');
  const afterFormSave = await run("({ src: document.querySelector('#title-character-img')?.getAttribute('src') || '', text: document.querySelector('#screen-title')?.innerText || '' })");
  assert(/03_成熟版/.test(afterFormSave.src) && !/Q 版|成熟版|形态/.test(afterFormSave.text), 'saved form applies to character and is not displayed elsewhere on title');
  assert(true, 'settings modal closes back to landing');

  // 5. 对局设置子页（不再有形态选项）→ 开局
  await click('#btn-landing-play');
  await waitFor(visible('#title-setup'), 4000, 'setup view visible');
  const setupInfo = await run(`(() => ({
    back: !!document.querySelector('#btn-setup-back'),
    landingHidden: !!document.querySelector('#title-landing')?.hidden,
    start: !!document.querySelector('#btn-start'), options: document.querySelectorAll('#title-setup .seg-btn').length,
    formOpt: !!document.querySelector('#title-setup #opt-form'), formBtns: document.querySelectorAll('#title-setup [data-form]').length,
    setupText: document.querySelector('#title-setup')?.innerText || '',
    state: ${stateExpr}
  }))()`);
  assert(setupInfo.back && setupInfo.landingHidden && setupInfo.start && setupInfo.options === 18, '与大肥鱼对局 opens setup subpage with back button', setupInfo.options);
  assert(!setupInfo.formOpt && setupInfo.formBtns === 0 && !/Q 版|成熟版|形态/.test(setupInfo.setupText), 'Q版/成熟版 is no longer shown in the start setup page');
  await screenshot('title-setup');
  await click('#btn-setup-back');
  await waitFor(visible('#title-landing'), 3000, 'back to landing');
  assert((await run("document.querySelector('#title-setup')?.hidden")) === true, 'setup back button returns to landing');
  await click('#btn-landing-play');
  await waitFor(visible('#title-setup'), 4000, 'setup visible again');
  await run(`(() => {
    const pick = (sel) => { const el = document.querySelector(sel); if (!el) throw new Error('missing ' + sel); el.click(); };
    pick('#opt-size [data-size="9"]'); pick('#opt-difficulty [data-difficulty="relaxed"]'); pick('#opt-color [data-color="B"]');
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
    const tbCs = cs('#app-titlebar');
    const bodyFont = getComputedStyle(document.body).fontFamily;
    return {
      appTitlebar: !!q('#app-titlebar') && !q('#app-titlebar').hidden,
      tbBg: tbCs ? tbCs.backgroundColor : '', screenTop: Math.round(screen.top), bodyFont,
      gameMenuBtn: !!q('#btn-menu') && q('#btn-menu').getClientRects().length > 0,
      menuBars: q('#btn-menu') ? q('#btn-menu').querySelectorAll('span').length : 0,
      oldTopbar: !!q('.game-topbar'), oldNewgame: !!q('#btn-newgame'), oldPills: !!q('#engine-pill') || !!q('#api-pill'),
      oldSettingsBtn: !!q('#btn-settings'), oldResignBtn: !!q('#btn-resign'), emotionLabel: !!q('#emotion-label'),
      gameMenuHidden: q('#game-menu') ? q('#game-menu').hidden : false,
      bg: bg ? { objectFit: cs('#game-bg').objectFit, opacity: cs('#game-bg').opacity, filter: cs('#game-bg').filter, top: Math.round(bgR.top), w: Math.round(bgR.width), h: Math.round(bgR.height), screenW: Math.round(screen.width), screenH: Math.round(screen.height) } : null,
      stage: stageCs ? { border: stageCs.borderTopWidth, background: stageCs.backgroundColor, radius: stageCs.borderRadius, shadow: stageCs.boxShadow, overflow: stageCs.overflow, rect: rect('#character-stage') } : null,
      char: char ? { complete: char.complete, nw: char.naturalWidth, opacity: cs('#character-img').opacity, src: char.getAttribute('src') || '', rect: rect('#character-img') } : null,
      bubble: bubbleCs ? { radius: bubbleCs.borderTopLeftRadius, border: bubbleCs.borderTopWidth } : null,
      text: (q('#screen-game')?.innerText || ''),
      menuText: (q('#game-menu')?.innerText || ''),
      state: ${stateExpr}
    };
  })()`);
  log('game ui:', JSON.stringify({ bg: gameInfo.bg, stage: gameInfo.stage && { border: gameInfo.stage.border, radius: gameInfo.stage.radius, background: gameInfo.stage.background, overflow: gameInfo.stage.overflow }, char: gameInfo.char && { h: gameInfo.char.rect.h, opacity: gameInfo.char.opacity } }));
  assert(gameInfo.appTitlebar && gameInfo.tbBg === 'rgba(0, 0, 0, 0)' && gameInfo.screenTop === 0 && /Noto Sans SC/.test(gameInfo.bodyFont), 'custom title bar remains transparent over the game background');
  assert(gameInfo.gameMenuBtn && gameInfo.menuBars === 3, 'left three-line menu button present in game');
  assert(!gameInfo.oldTopbar && !gameInfo.oldNewgame && !gameInfo.oldPills && !gameInfo.oldSettingsBtn && !gameInfo.oldResignBtn && !gameInfo.emotionLabel, 'old in-game top bar, emotion label and board resign button removed');
  assert(gameInfo.gameMenuHidden, 'game menu starts hidden');
  assert(gameInfo.bg && gameInfo.bg.objectFit === 'cover' && parseFloat(gameInfo.bg.opacity) >= 0.95 && !/blur\(/.test(gameInfo.bg.filter) && gameInfo.bg.top === 0 && gameInfo.bg.w >= gameInfo.bg.screenW - 2 && gameInfo.bg.h >= gameInfo.bg.screenH - 2, 'room background fills whole game page including under the top bar', gameInfo.bg);
  assert(gameInfo.stage && gameInfo.stage.border === '0px' && gameInfo.stage.radius === '0px' && gameInfo.stage.background === 'rgba(0, 0, 0, 0)' && gameInfo.stage.shadow === 'none', 'character stage has no frame/background/shadow', gameInfo.stage);
  assert(gameInfo.char && gameInfo.char.complete && gameInfo.char.nw > 0 && parseFloat(gameInfo.char.opacity) > 0.5 && gameInfo.char.rect.h >= 280, 'in-game character is large and loaded', gameInfo.char);
  assert(gameInfo.bubble && parseFloat(gameInfo.bubble.radius) >= 8, 'speech bubble restyled as a rounded bubble');
  assert(!/海边/.test(gameInfo.text), 'no 海边 wording on game page');
  assert(/03_成熟版/.test(gameInfo.char.src) && !/Q 版|成熟版|形态|手谈|闲话|先歇/.test(gameInfo.text + gameInfo.menuText), 'mature form applied in game and no form or decorative labels are shown outside settings');
  assert(gameInfo.state.idleArmed === true && gameInfo.state.gameMenuOpen === false, 'idle reminder armed on player turn');
  assert(gameInfo.state.aiDelay === 'human', 'game uses default human AI speed');
  await screenshot('game-start');

  // 7. 落子与 AI 应手（默认人类节奏 3–10 秒；对局中常规反应不再每手笑）
  const routineSkipped = await run('window.__dafeiyu.isRoutineLaughSkipped()');
  assert(routineSkipped === true, 'routine in-game reactions skip laugh voices');
  await run(`(() => { const p = document.querySelector('.point[data-x="4"][data-y="4"]'); if (!p) throw new Error('missing board point'); p.click(); return true; })()`);
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.aiThinking === true && s.aiDelayPending === true && s.aiDelayPlannedMs >= 3000 && s.aiDelayPlannedMs <= 10000 && s.moveNumber === 1; })()`, 5000, 'human AI delay scheduled');
  const delayInfo = await getState();
  log('ai delay:', JSON.stringify({ plannedMs: delayInfo.aiDelayPlannedMs, pending: delayInfo.aiDelayPending, aiThinking: delayInfo.aiThinking }));
  assert(delayInfo.aiDelayPlannedMs >= 3000 && delayInfo.aiDelayPlannedMs <= 10000 && delayInfo.aiDelayPending === true, 'human AI speed waits 3–10 seconds before moving');
  await wait(1300);
  const stillWaiting = await getState();
  assert(stillWaiting.moveNumber === 1 && stillWaiting.aiThinking === true && stillWaiting.turn === 'W', 'AI does not move instantly under default human speed');
  await screenshot('ai-thinking');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.moveNumber >= 2 && !s.aiThinking && s.turn === 'B' && !s.result && s.reactionInFlight === 0; })()`, 15000, 'AI reply after human-like delay');
  const afterMove = await getState();
  const snap1 = await run('window.__dafeiyu.getGameSnapshot()');
  assert(afterMove.moveNumber >= 2 && snap1.history.length === afterMove.moveNumber, 'two plies recorded (player + AI)');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.idleArmed === true; })()`, 5000, 'idle armed after AI reply');
  const afterMove2 = await getState();
  assert(afterMove2.voiceStats && afterMove2.voiceStats.routineLaughSkipped >= 1 && afterMove2.voiceStats.laughPlayed <= 2, 'after-move laugh voice is skipped/throttled', afterMove2.voiceStats);
  await screenshot('game-mid');

  // 8. 形势判断：显示归属小点；关闭后清除；局势判断只看胜率
  await click('#btn-position');
  await waitFor(`(() => { const s = ${stateExpr}; const p = document.querySelector('#analysis-panel'); return s && s.analysis && s.analysis.type === 'position' && s.ownership && s.ownershipDots > 0 && p && !p.hidden; })()`, 20000, 'position analysis with ownership dots');
  const posInfo = await run(`(() => {
    const panel = document.querySelector('#analysis-panel'); const board = document.querySelector('#board');
    const pr = panel.getBoundingClientRect(); const br = board.getBoundingClientRect();
    const overlap = !(pr.right <= br.left || pr.left >= br.right || pr.bottom <= br.top || pr.top >= br.bottom);
    return { title: document.querySelector('#analysis-title')?.textContent || '', body: document.querySelector('#analysis-body')?.textContent || '', note: document.querySelector('#analysis-note')?.textContent || '', dots: document.querySelectorAll('#board-ownership .ownership-dot').length, blackDots: document.querySelectorAll('#board-ownership .ownership-dot--b').length, whiteDots: document.querySelectorAll('#board-ownership .ownership-dot--w').length, overlap, panelBottom: Math.round(pr.bottom), boardTop: Math.round(br.top), panelParent: panel.parentElement?.className || '', state: ${stateExpr} };
  })()`);
  log('position:', JSON.stringify({ title: posInfo.title, body: posInfo.body, note: posInfo.note, dots: posInfo.dots, blackDots: posInfo.blackDots, whiteDots: posInfo.whiteDots }));
  assert(posInfo.title === '形势判断' && /领先约/.test(posInfo.body) && /目/.test(posInfo.body), 'position analysis shows score lead');
  assert(posInfo.dots > 0 && posInfo.blackDots + posInfo.whiteDots === posInfo.dots && /归属/.test(posInfo.note), 'position analysis overlays black/white ownership dots');
  assert(Array.isArray(posInfo.state.ownership) && posInfo.state.ownership.length === 81 && posInfo.state.ownershipDots === posInfo.dots, 'ownership data and dots exposed in state');
  assert(posInfo.overlap === false && posInfo.panelBottom <= posInfo.boardTop + 1 && /board-column/.test(posInfo.panelParent), 'analysis panel sits above the board and never covers it', { overlap: posInfo.overlap, panelBottom: posInfo.panelBottom, boardTop: posInfo.boardTop, parent: posInfo.panelParent });
  await screenshot('analysis-position');
  await click('#btn-analysis-close');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.ownershipDots === 0 && document.querySelector('#analysis-panel').hidden; })()`, 4000, 'ownership overlay cleared on close');
  assert(true, 'closing analysis clears ownership dots');
  await click('#btn-situation');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.analysis && s.analysis.type === 'situation' && !s.ownershipDots && document.querySelector('#analysis-panel') && !document.querySelector('#analysis-panel').hidden; })()`, 20000, 'situation analysis');
  const sitBody = await run("(document.querySelector('#analysis-body')?.textContent || '')");
  assert(/胜率/.test(sitBody) && /%/.test(sitBody), 'situation analysis shows win rate percentages');
  const sitOverlap = await run("(() => { const p = document.querySelector('#analysis-panel').getBoundingClientRect(); const b = document.querySelector('#board').getBoundingClientRect(); return !(p.right <= b.left || p.left >= b.right || p.bottom <= b.top || p.top >= b.bottom); })()");
  assert(sitOverlap === false, 'situation analysis panel also does not cover the board');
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
    settingsVisible: !!document.querySelector('#menu-settings'), meta: (document.querySelector('#game-menu-meta')?.textContent || '').trim(),
    heading: (document.querySelector('#game-menu-title')?.textContent || '').trim(),
    kicker: !!document.querySelector('.game-menu-kicker'), text: (document.querySelector('#game-menu')?.innerText || '')
  }))()`);
  log('menu:', JSON.stringify(menuInfo));
  assert(menuInfo.buttons.includes('设置') && menuInfo.buttons.includes('重新对局') && menuInfo.buttons.includes('认输') && menuInfo.buttons.includes('不保存退出') && menuInfo.buttons.includes('保存退出') && menuInfo.buttons.includes('继续对局'), 'game menu has 设置/重新对局/认输/不保存退出/保存退出/继续对局', menuInfo.buttons);
  assert(menuInfo.heading === '对局暂停' && !menuInfo.kicker && !/手谈|闲话|先歇一口气|摆开/.test(menuInfo.text), 'game menu uses plain heading without decorative taglines');
  assert(menuInfo.diffs.length === 5 && menuInfo.diffs.every((k) => ['relaxed', 'casual', 'friendly', 'serious', 'master'].includes(k)) && menuInfo.active.length === 1 && menuInfo.active[0] === 'relaxed', 'game menu offers 5 difficulty levels with current active');
  assert(/9 路/.test(menuInfo.meta) && /摸鱼/.test(menuInfo.meta), 'game menu meta shows board and difficulty');
  await screenshot('game-menu');
  await click('#menu-settings');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.settingsOpen === true && (${visible('#settings-modal')}); })()`, 4000, 'settings opens from game menu');
  const gameSettingsTab = await run("({ activeTab: document.querySelector('.tab-btn.is-active')?.dataset.settingsTab || '', matchVisible: !document.querySelector('#settings-panel-match')?.hidden })");
  assert(gameSettingsTab.activeTab === 'match' && gameSettingsTab.matchVisible === true, 'settings opened from a game shows the 对局 tab');
  await click('#btn-close-settings');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.settingsOpen === false && (${visible('#screen-game')}); })()`, 4000, 'settings closes back to game');
  assert(true, 'settings modal closes back to the game');
  await click('#btn-menu');
  await waitFor(visible('#game-menu'), 3000, 'game menu reopened for difficulty');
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
  const continuedState = await getState();
  assert(continuedState.form === 'mature' && continuedState.aiDelay === 'human', 'continued game keeps the mature form and human AI speed from settings');
  await screenshot('continued');

  // 13. 重新对局：按原设置直接重开
  const beforeRestart = await getState();
  await click('#btn-menu');
  await waitFor(visible('#game-menu'), 3000, 'game menu open for restart');
  await click('#menu-restart');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'game' && s.gameId > ${beforeRestart.gameId} && s.moveNumber === 0 && s.historyLength === 0 && s.turn === s.playerColor && !s.aiThinking && s.reactionInFlight === 0 && s.idleArmed === true; })()`, 20000, 'restarted game ready');
  const restarted = await getState();
  log('restarted:', JSON.stringify({ gameId: restarted.gameId, boardSize: restarted.boardSize, colorMode: restarted.colorMode, difficulty: restarted.difficulty, form: restarted.form, aiDelay: restarted.aiDelay, chat: restarted.chatLog.length }));
  assert(restarted.boardSize === 9 && restarted.colorMode === 'B' && restarted.difficulty === 'friendly' && restarted.form === 'mature' && restarted.aiDelay === 'human', '重新对局 restarts with original board/color settings and current difficulty', { board: restarted.boardSize, color: restarted.colorMode, diff: restarted.difficulty, form: restarted.form, ai: restarted.aiDelay });
  const restartedSnap = await run('window.__dafeiyu.getGameSnapshot()');
  assert(restartedSnap && restartedSnap.history.length === 0 && restarted.chatLog.length >= 1 && restarted.gameId > beforeRestart.gameId, '重新对局 resets board/history and greets in a fresh game');
  await screenshot('restarted');

  // 14. 不保存退出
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

  // 15. 猜先开局 → 重新对局重新猜先
  await click('#opt-color [data-color="nigiri"]');
  await click('#btn-start');
  await waitFor(visible('#nigiri-modal'), 4000, 'nigiri modal from setup');
  await click('#btn-guess-odd');
  await waitFor(visible('#btn-nigiri-start'), 3000, 'nigiri confirm visible');
  const beforeNigiri1 = (await getState()).gameId;
  await click('#btn-nigiri-start');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'game' && s.gameId > ${beforeNigiri1} && s.colorMode === 'nigiri' && s.moveNumber === 0; })()`, 12000, 'first nigiri game started');
  await click('#btn-menu');
  await waitFor(visible('#game-menu'), 3000, 'game menu open in nigiri game');
  await click('#menu-restart');
  await waitFor(`(() => { const s = ${stateExpr}; const n = document.querySelector('#nigiri-modal'); const t = document.querySelector('#title-setup'); return s && s.screen === 'title' && s.titleView === 'setup' && s.colorMode === 'nigiri' && n && !n.hidden && t && !t.hidden; })()`, 5000, 'nigiri restart returns to setup with new guess');
  await waitFor("(() => window.dafeiyu.loadGame().then(g => g === null))()", 5000, 'old save cleared on nigiri restart');
  const nigiriRestartText = await run("(document.querySelector('#title-setup')?.innerText || '')");
  assert(!/Q 版|成熟版|形态/.test(nigiriRestartText), 'nigiri restart setup page still hides the form option');
  await screenshot('nigiri-restart');
  await click('#btn-guess-even');
  await waitFor(visible('#btn-nigiri-start'), 3000, 'nigiri confirm visible after restart');
  const beforeNigiri2 = (await getState()).gameId;
  await click('#btn-nigiri-start');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'game' && s.gameId > ${beforeNigiri2} && s.colorMode === 'nigiri' && s.difficulty === 'friendly' && s.form === 'mature'; })()`, 12000, 'new nigiri game started');
  assert(true, '重新对局 re-runs color guessing (猜先) with original settings');

  // 16. 音频清单（用户新语音/清脆选项音）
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

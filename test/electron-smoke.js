'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { GoGame } = require('../src/main/go-engine');
const tsumegoCatalog = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'tsumego', 'catalog.json'), 'utf8'));

// 大肥鱼GO v0.7.2 真实 Electron 窗口端到端冒烟（npm run test:e2e）。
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
  const stateExpr = '((window.__dafeiyu && window.__dafeiyu.getState) ? window.__dafeiyu.getState() : null)';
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
  const importSgf = async (inputSelector, fileName, text) => {
    return run(`(() => {
      const input = document.querySelector(${jsString(inputSelector)}); if (!input) throw new Error('missing ${inputSelector}');
      const dt = new DataTransfer();
      dt.items.add(new File([${jsString(text)}], ${jsString(fileName)}, { type: 'text/plain' }));
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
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
assert(/v0\.8\.2/.test(splashInfo.version) && /测试版本/.test(splashInfo.version) && /2985039856/.test(splashInfo.version), 'splash shows v0.8.2 测试版本 and author QQ');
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
    const rows = [...document.querySelectorAll('#title-landing .landing-row')].map((row) => ({
      text: (row.innerText || '').trim(),
      buttons: [...row.querySelectorAll('.landing-btn')].map((b) => {
        const cs = getComputedStyle(b);
        return { text: (b.textContent || '').trim(), id: b.id, font: cs.fontFamily, fontSize: cs.fontSize, top: b.getBoundingClientRect().top, bottom: b.getBoundingClientRect().bottom };
      })
    }));
    const foot = (q('.title-footer-v03')?.innerText || '').trim();
    const nameCs = q('.title-name') ? getComputedStyle(q('.title-name')) : null;
    const titlebar = q('#app-titlebar');
    const tbCs = titlebar ? getComputedStyle(titlebar) : null;
    const brandEl = q('#app-titlebar .app-titlebar-brand');
    const brandHidden = brandEl ? getComputedStyle(brandEl).display === 'none' : true;
    const titleRect = q('#screen-title') ? q('#screen-title').getBoundingClientRect() : null;
    const titleNameCs = q('.title-name') ? getComputedStyle(q('.title-name')) : null;
    const bodyCs = getComputedStyle(document.body);
    return {
      appTitlebar: !!titlebar && !titlebar.hidden && tbCs.display !== 'none' && titlebar.getClientRects().length > 0,
      tbHeight: titlebar ? Math.round(titlebar.getBoundingClientRect().height) : 0,
      tbLogo: !!q('#app-titlebar .app-titlebar-logo'), brandHidden,
      tbBg: tbCs ? tbCs.backgroundColor : '', tbBgImage: tbCs ? tbCs.backgroundImage : '',
      tbBorderBottom: tbCs ? tbCs.borderBottomWidth : '', tbShadow: tbCs ? tbCs.boxShadow : '',
      screenTop: titleRect ? Math.round(titleRect.top) : null,
      fonts: { title: titleNameCs ? titleNameCs.fontFamily : '', body: bodyCs.fontFamily,
        loadedOldDisplay: document.fonts.check('24px "Ma Shan Zheng"'), loadedOldBody: document.fonts.check('16px "LXGW WenKai"') },
      windowControls: [...document.querySelectorAll('#window-controls button')].map(b => b.id),
      landingVisible: vis('#title-landing'),
      setupHidden: q('#title-setup') ? q('#title-setup').hidden : true,
      buttons, rows, foot,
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
  assert(landing.state && landing.state.windowMode === 'fullscreen' && win.isFullScreen() === true && !landing.appTitlebar && landing.tbHeight === 0 && landing.tbLogo && landing.brandHidden, 'v0.7 defaults to real fullscreen; custom title bar is hidden and background reaches the top');
  assert(landing.tbBg === 'rgba(0, 0, 0, 0)' && landing.tbBgImage === 'none' && landing.tbBorderBottom === '0px' && landing.tbShadow === 'none' && landing.screenTop === 0, 'fullscreen page starts at y=0 and hidden title bar has no visible chrome', { bg: landing.tbBg, img: landing.tbBgImage, border: landing.tbBorderBottom, shadow: landing.tbShadow, screenTop: landing.screenTop });
  assert(/Ma Shan Zheng/.test(landing.fonts.title) && /LXGW WenKai/.test(landing.fonts.body) && landing.fonts.loadedOldDisplay && landing.fonts.loadedOldBody, 'fonts restored to v0.3 (LXGW WenKai + Ma Shan Zheng)', landing.fonts);
  assert(!landing.oldDecor.eyebrow && !landing.oldDecor.sub && !landing.oldDecor.brush && !landing.oldDecor.tabsFoot && !landing.oldDecor.hint, 'decorative taglines and brush watermark removed');
  assert(['win-min', 'win-max', 'win-close'].every((id) => landing.windowControls.includes(id)), 'custom title bar keeps min/max/close controls for windowed mode');
  assert(landing.landingVisible && landing.setupHidden, 'landing page shown first, setup page hidden');
  assert(landing.buttons.length === 6 && landing.buttons[0] === '与大肥鱼对局' && landing.buttons[1] === '与大肥鱼复盘' && landing.buttons[2] === '与大肥鱼学棋' && landing.buttons[3] === '我的棋谱' && landing.buttons[4] === '设置' && landing.buttons[5] === '退出', 'landing button order is 对局/复盘/学棋/我的棋谱/设置/退出', landing.buttons);
  assert(landing.rows.length === 6 && landing.rows.every(r => r.buttons.length === 1) && landing.rows[0].buttons[0].text === '与大肥鱼对局' && landing.rows[1].buttons[0].text === '与大肥鱼复盘' && landing.rows[2].buttons[0].text === '与大肥鱼学棋' && landing.rows[3].buttons[0].text === '我的棋谱' && landing.rows[4].buttons[0].text === '设置' && landing.rows[5].buttons[0].text === '退出', 'landing is laid out as six rows: 对局 / 复盘 / 学棋 / 我的棋谱 / 设置 / 退出', landing.rows.map(r => r.text));
  const rowButtons = landing.rows.slice(1).map(r => r.buttons[0]);
  assert(rowButtons.every(b => b.font === rowButtons[0].font && b.fontSize === rowButtons[0].fontSize) && rowButtons[1].top > rowButtons[0].top && rowButtons[2].top > rowButtons[1].top && rowButtons[3].top > rowButtons[2].top && rowButtons[4].top > rowButtons[3].top, '复盘/学棋/我的棋谱/设置/退出 use the same font and sit in order with 设置 and 退出 below 我的棋谱', rowButtons);
assert(landing.foot.includes('v0.8.2') && landing.foot.includes('测试版本') && landing.foot.includes('2985039856') && !/中国规则|禁自杀|禁全局同形再现|允许停一手/.test(landing.foot), 'footer shows only version/author, without rule wording', landing.foot);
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
  assert(matchSettings.delayBtns.length === 3 && matchSettings.delayBtns.map((x) => x.key).join(',') === 'instant,human,long' && matchSettings.delayBtns[0].text.includes('即时') && matchSettings.delayBtns[1].text.includes('人类') && matchSettings.delayBtns[1].text.includes('1–5') && matchSettings.delayBtns[2].text.includes('长考') && matchSettings.delayBtns[2].text.includes('3–10') && matchSettings.delayBtns[1].pressed === 'true', 'AI speed setting offers 即时 / 人类(1–5秒) / 长考(3–10秒), default 人类', matchSettings.delayBtns);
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
    captureBtns: [...document.querySelectorAll('#opt-capture-mode [data-capture-mode]')].map((b) => b.dataset.captureMode),
    captureRowVisible: !document.querySelector('#opt-capture-row')?.hidden,
    capturePressed: document.querySelector('#opt-capture-mode [aria-pressed="true"]')?.dataset.captureMode || '',
    formOpt: !!document.querySelector('#title-setup #opt-form'), formBtns: document.querySelectorAll('#title-setup [data-form]').length,
    setupText: document.querySelector('#title-setup')?.innerText || '',
    state: ${stateExpr}
  }))()`);
  assert(setupInfo.back && setupInfo.landingHidden && setupInfo.start && setupInfo.options === 21, '与大肥鱼对局 opens setup subpage with back button and 9x9 capture options', setupInfo.options);
  assert(setupInfo.captureRowVisible && setupInfo.captureBtns.join(',') === 'normal,capture3,capture5' && setupInfo.capturePressed === 'normal', '9x9 setup offers normal / capture3 / capture5 with normal selected by default', setupInfo);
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
  assert(!gameInfo.appTitlebar && gameInfo.state && gameInfo.state.windowMode === 'fullscreen' && gameInfo.screenTop === 0 && /LXGW WenKai/.test(gameInfo.bodyFont), 'fullscreen game hides the title bar and fills the window');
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

  // 7. 落子与 AI 应手（默认人类节奏 1–5 秒；对局中常规反应不再每手笑）
  const routineSkipped = await run('window.__dafeiyu.isRoutineLaughSkipped()');
  assert(routineSkipped === true, 'routine in-game reactions skip laugh voices');
  await run(`(() => { const p = document.querySelector('.point[data-x="4"][data-y="4"]'); if (!p) throw new Error('missing board point'); p.click(); return true; })()`);
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.aiThinking === true && s.aiDelayPending === true && s.aiDelayPlannedMs >= 1000 && s.aiDelayPlannedMs <= 5000 && s.moveNumber === 1; })()`, 5000, 'human AI delay scheduled');
  const delayInfo = await getState();
  log('ai delay:', JSON.stringify({ plannedMs: delayInfo.aiDelayPlannedMs, pending: delayInfo.aiDelayPending, aiThinking: delayInfo.aiThinking }));
  assert(delayInfo.aiDelayPlannedMs >= 1000 && delayInfo.aiDelayPlannedMs <= 5000 && delayInfo.aiDelayPending === true, 'human AI speed waits 1–5 seconds before moving');
  await wait(600);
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

  // 形势判断展示引擎的贴目后分差与连续归属图，局势判断仍显示胜率。
  const boardBefore = await run("(() => { const r = document.querySelector('#board').getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; })()");
  await click('#btn-position');
  await waitFor(`(() => { const s = ${stateExpr}; const p = document.querySelector('#analysis-panel'); return s && s.analysis && s.analysis.type === 'position' && s.analysis.visits > 0 && p && !p.hidden && /预计/.test(document.querySelector('#analysis-body')?.textContent || ''); })()`, 20000, 'KataGo position estimate opens in the previous paper window');
  const posInfo = await run(`(() => {
    const panel = document.querySelector('#analysis-panel'); const board = document.querySelector('#board'); const terr = document.querySelector('#analysis-territory');
    const pr = panel.getBoundingClientRect(); const br = board.getBoundingClientRect(); const pcs = getComputedStyle(panel); const hcs = getComputedStyle(document.querySelector('.analysis-head'));
    const overlap = !(pr.right <= br.left || pr.left >= br.right || pr.bottom <= br.top || pr.top >= br.bottom);
    const sqs = [...document.querySelectorAll('#board-ownership .ownership-square')];
    const first = sqs[0]; const fcs = first ? getComputedStyle(first) : null; const fr = first ? first.getBoundingClientRect() : null;
    return { title: document.querySelector('#analysis-title')?.textContent || '', body: (document.querySelector('#analysis-body')?.textContent || '').trim(), territory: (terr?.textContent || '').trim(), note: (document.querySelector('#analysis-note')?.textContent || '').trim(), territoryHidden: terr ? terr.hidden : true,
      panelClass: panel.className, panelBg: pcs.backgroundImage, panelWidth: Math.round(pr.width), panelBorderLeft: pcs.borderLeftColor, panelRadius: pcs.borderRadius,
      headerBg: hcs.backgroundImage, headCursor: hcs.cursor, closeVisible: (() => { const c = document.querySelector('#btn-analysis-close'); return !!c && c.getClientRects().length > 0; })(),
      extraButtons: [...panel.querySelectorAll('button')].filter((b) => b.id !== 'btn-analysis-close').length, tables: panel.querySelectorAll('table').length, estimateMode: !!panel.querySelector('.estimate-mode'), estimateLeadEl: !!document.querySelector('#estimate-lead'),
      squares: sqs.length, blackSquares: document.querySelectorAll('#board-ownership .ownership-square--b').length, whiteSquares: document.querySelectorAll('#board-ownership .ownership-square--w').length,
      squareStyle: first ? { w: Math.round(fr.width), h: Math.round(fr.height), radius: fcs.borderRadius, opacity: fcs.opacity, bg: fcs.backgroundColor } : null,
      overlap, panelPos: pcs.position, board: { x: Math.round(br.x), y: Math.round(br.y), w: Math.round(br.width), h: Math.round(br.height) }, panelRect: { left: Math.round(pr.left), top: Math.round(pr.top), w: Math.round(pr.width), h: Math.round(pr.height) }, state: ${stateExpr} };
  })()`);
  log('position:', JSON.stringify({ title: posInfo.title, body: posInfo.body, territory: posInfo.territory, note: posInfo.note, panelClass: posInfo.panelClass, extraButtons: posInfo.extraButtons, tables: posInfo.tables, squares: posInfo.squares, panelWidth: posInfo.panelWidth }));
  const em = posInfo.state.analysis;
  const margin = Math.abs(em.blackLead).toFixed(1);
  const expected = margin === '0.0' ? '预计双方持平' : (em.blackLead > 0 ? '黑棋' : '白棋') + '预计领先 ' + margin + ' 目';
  assert(posInfo.title === '形势判断' && posInfo.body === expected, 'score and leading colour match the engine', posInfo.body);
  assert(!posInfo.territoryHidden && posInfo.territory.includes('已计贴目 ' + em.komi + ' 目'), 'position panel identifies komi', posInfo.territory);
  assert(em.visits > 0 && em.currentPlayer === posInfo.state.turn && em.moveNumber === posInfo.state.moveNumber, 'KataGo analyzed the displayed turn');
  assert(posInfo.note.includes('KataGo · ' + em.visits + ' 次搜索'), 'actual search count shown', posInfo.note);
  assert(em.marks.length === em.boardSize ** 2 && em.marks.some(Boolean), 'nonempty game has an ownership map');
  // 界面恢复：旧宣纸色小窗/旧标题栏/只剩 ×，无 olive 主题、无表格、无额外按钮
  assert(posInfo.panelClass === 'analysis-panel' && posInfo.state.estimateAuto === undefined && posInfo.state.estimateArea === undefined && posInfo.extraButtons === 0 && posInfo.tables === 0 && posInfo.estimateMode === false && posInfo.estimateLeadEl === false, 'rev6: 界面恢复为之前的宣纸小窗（无 estimate-mode/表格/自动判断/数子模式/设置按钮/estimate-lead）', { cls: posInfo.panelClass, extraButtons: posInfo.extraButtons, tables: posInfo.tables });
  assert(posInfo.closeVisible && posInfo.panelWidth >= 290 && /radial-gradient/.test(posInfo.panelBg) && !/126, 129, 107/.test(posInfo.panelBg) && !/126, 129, 107/.test(posInfo.headerBg), 'rev6: 旧版面板配色/宽度/× 关闭按钮已恢复（非橄榄绿）', { width: posInfo.panelWidth, bg: posInfo.panelBg, headerBg: posInfo.headerBg });
  assert(posInfo.squares === em.marks.filter(Boolean).length && posInfo.blackSquares + posInfo.whiteSquares === posInfo.squares, 'ownership markers match the current position');
  assert(posInfo.squareStyle.w > 0 && Number(posInfo.squareStyle.opacity) === em.marks.find(Boolean).opacity, 'first marker reflects KataGo ownership strength');
  assert(posInfo.panelPos === 'fixed' && posInfo.headCursor === 'grab', 'rev6: 小窗仍固定在视口、可由标题栏拖动', { position: posInfo.panelPos, cursor: posInfo.headCursor });
  assert(posInfo.board.x === boardBefore.x && posInfo.board.y === boardBefore.y && posInfo.board.w === boardBefore.w && posInfo.board.h === boardBefore.h, 'rev6: 打开形势判断不挤压/移动棋盘', { before: boardBefore, after: posInfo.board });

  // 旧界面没有数子模式/自动判断/设置按钮；原来“落子后自动刷新”的行为保持不变（下一节验证）。
  for (const absent of ['#estimate-btn-area', '#estimate-btn-auto', '#estimate-btn-close', '#estimate-settings-btn', '#estimate-settings-note', '#review-estimate-btn-area']) {
    assert(await run(`!document.querySelector(${jsString(absent)})`), 'rev6: 新增的 rev5 按钮已移除：' + absent);
  }

  const dragInfo = await run(`(() => {
    const s0 = window.__dafeiyu.getState(); const panel = document.querySelector('#analysis-panel'); const head = document.querySelector('.analysis-head');
    const r = head.getBoundingClientRect(); const x = r.left + 40; const y = r.top + 12;
    const ev = (t, cx, cy) => new PointerEvent(t, { bubbles: true, cancelable: true, clientX: cx, clientY: cy, pointerId: 7, button: 0, buttons: t === 'pointerup' ? 0 : 1 });
    head.dispatchEvent(ev('pointerdown', x, y)); head.dispatchEvent(ev('pointermove', x - 70, y + 36)); head.dispatchEvent(ev('pointerup', x - 70, y + 36));
    const s1 = window.__dafeiyu.getState(); const pr = panel.getBoundingClientRect();
    return { before: s0.analysisPos, after: s1.analysisPos, panel: { left: Math.round(pr.left), top: Math.round(pr.top) }, vw: innerWidth, vh: innerHeight };
  })()`);
  log('analysis drag:', JSON.stringify(dragInfo));
  assert(dragInfo.before && dragInfo.after && dragInfo.after.left !== dragInfo.before.left && dragInfo.after.top !== dragInfo.before.top, 'rev6: 旧小窗可由标题栏拖动（恢复原界面行为）', dragInfo);
  assert(dragInfo.panel.left >= 0 && dragInfo.panel.top >= 0 && dragInfo.panel.left < dragInfo.vw && dragInfo.panel.top < dragInfo.vh, 'rev6: 拖动后的判断窗仍在窗口内');
  await screenshot('analysis-position');
  await click('#btn-analysis-close');
  await waitFor(`(() => { const s = ${stateExpr}; const p = document.querySelector('#analysis-panel'); const t = document.querySelector('#analysis-territory'); return s && s.estimateSquares === 0 && (!p || p.hidden) && (!t || t.hidden) && !s.analysis; })()`, 4000, 'estimate overlay/panel cleared on close');
  assert(true, 'rev6: 旧 × 关闭后清除实心方块并隐藏小窗');
  const dragPos = dragInfo.after;
  await click('#btn-situation');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.analysis && s.analysis.type === 'situation' && !s.estimateSquares && document.querySelector('#analysis-panel') && !document.querySelector('#analysis-panel').hidden; })()`, 20000, 'situation analysis');
  const sitInfo = await run(`(() => {
    const p = document.querySelector('#analysis-panel'); const b = document.querySelector('#board'); const pr = p.getBoundingClientRect(); const br = b.getBoundingClientRect();
    const terr = document.querySelector('#analysis-territory'); const cs = getComputedStyle(p);
    return { title: document.querySelector('#analysis-title')?.textContent || '', body: document.querySelector('#analysis-body')?.textContent || '', territoryHidden: terr ? terr.hidden : true, position: cs.position, panelClass: p.className, squares: document.querySelectorAll('#board-ownership .ownership-square').length, extraButtons: [...p.querySelectorAll('button')].filter((b) => b.id !== 'btn-analysis-close').length,
      board: { x: Math.round(br.x), y: Math.round(br.y), w: Math.round(br.width), h: Math.round(br.height) }, panel: { left: Math.round(pr.left), top: Math.round(pr.top) }, state: ${stateExpr} };
  })()`);
  log('situation:', JSON.stringify({ title: sitInfo.title, body: sitInfo.body, position: sitInfo.position, panel: sitInfo.panel }));
  assert(sitInfo.title === '局势判断' && /胜率/.test(sitInfo.body) && /%/.test(sitInfo.body), 'situation analysis shows win rate percentages');
  assert(sitInfo.territoryHidden === true && sitInfo.squares === 0 && sitInfo.panelClass === 'analysis-panel' && sitInfo.extraButtons === 0, 'rev6: 局势判断仍为旧小窗，隐藏形势判断第二行/方块，无新增按钮');
  assert(sitInfo.position === 'fixed' && sitInfo.state.analysisPos && sitInfo.state.analysisPos.left === dragPos.left && sitInfo.state.analysisPos.top === dragPos.top, 'both analysis modes share one draggable window at the same position', { now: sitInfo.state.analysisPos, dragPos, panel: sitInfo.panel });
  assert(sitInfo.board.x === boardBefore.x && sitInfo.board.y === boardBefore.y && sitInfo.board.w === boardBefore.w && sitInfo.board.h === boardBefore.h, 'situation analysis does not squeeze or move the board', { before: boardBefore, after: sitInfo.board });
  await screenshot('analysis-situation');
  // v0.7.2：已打开的局势判断再点一次同一个按钮即关闭。
  await click('#btn-situation');
  await waitFor(`(() => { const s = ${stateExpr}; const p = document.querySelector('#analysis-panel'); return s && p && p.hidden && s.analysisType === null && s.estimateSquares === 0; })()`, 4000, 'v0.7.2 clicking active 局势判断 button again closes the panel');
  const sitToggledClosed = await run("({ hidden: document.querySelector('#analysis-panel')?.hidden, pressedSit: document.querySelector('#btn-situation')?.getAttribute('aria-pressed') || '', pressedPos: document.querySelector('#btn-position')?.getAttribute('aria-pressed') || '', status: window.__dafeiyu.getState().update?.status || '' })");
  assert(sitToggledClosed.hidden === true && sitToggledClosed.pressedSit === 'false' && sitToggledClosed.pressedPos === 'false', 'v0.7.2 clicking an already-open 局势判断 button closes it and clears active styling', sitToggledClosed);

  // v0.7.2：大肥鱼思考期间判断窗仍可用；AI 落子后已打开的小窗自动重新判断（保留旧版自动刷新，无开关按钮）。
  const snapForThink = await run('window.__dafeiyu.getGameSnapshot()');
  const thinkGame = GoGame.fromJSON(snapForThink);
  let thinkMove = null;
  for (const [tx, ty] of [[2, 2], [6, 6], [2, 6], [6, 2], [0, 0], [8, 8], [0, 8], [8, 0], [4, 2], [2, 4], [6, 4], [4, 6]]) {
    if (!thinkGame.whyIllegal(tx, ty)) { thinkMove = [tx, ty]; break; }
  }
  assert(thinkMove, 'found a legal point for AI-thinking analysis test');
  const preThink = await getState();
  await run(`(() => { const p = document.querySelector('.point[data-x="${thinkMove[0]}"][data-y="${thinkMove[1]}"]'); if (!p) throw new Error('missing think-test point'); p.click(); return true; })()`);
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.aiThinking === true && s.moveNumber === ${preThink.moveNumber + 1} && s.turn !== s.playerColor; })()`, 4000, 'v0.7.2 AI thinking began after player move');
  await click('#btn-position');
  await waitFor(`(() => { const s = ${stateExpr}; const p = document.querySelector('#analysis-panel'); return s && p && !p.hidden && s.analysisType === 'position' && (document.querySelector('#analysis-title')?.textContent || '') === '形势判断'; })()`, 2500, 'v0.7.2 形势判断 opens while AI is thinking');
  const thinkOpen = await run(`({ aiThinking: ${stateExpr}.aiThinking, panelHidden: document.querySelector('#analysis-panel')?.hidden, btnDisabled: document.querySelector('#btn-position')?.disabled, squares: ${stateExpr}.estimateSquares, turn: ${stateExpr}.turn, playerColor: ${stateExpr}.playerColor })`);
  assert(thinkOpen.panelHidden === false && thinkOpen.btnDisabled === false && thinkOpen.aiThinking === true && thinkOpen.turn !== thinkOpen.playerColor, 'v0.7.2 during AI thinking 形势判断 opens and the button stays enabled', thinkOpen);
  await waitFor(`(() => { const s = ${stateExpr}; const p = document.querySelector('#analysis-panel'); return s && s.aiThinking === false && s.moveNumber >= ${preThink.moveNumber + 2} && p && !p.hidden && s.analysisType === 'position' && s.analysis && s.analysis.type === 'position' && s.analysis.visits > 0 && s.analysisBusy === false && /预计/.test(document.querySelector('#analysis-body')?.textContent || ''); })()`, 25000, 'v0.7.2 open estimate auto-refreshes after AI reply');
  await wait(300);
  const afterAutoRefresh = await run(`({ analysis: ${stateExpr}.analysis, estimateSquares: document.querySelectorAll('#board-ownership .ownership-square').length, panelHidden: document.querySelector('#analysis-panel')?.hidden, moveNumber: ${stateExpr}.moveNumber, aiThinking: ${stateExpr}.aiThinking, turn: ${stateExpr}.turn, playerColor: ${stateExpr}.playerColor, btnPositionActive: document.querySelector('#btn-position')?.getAttribute('aria-pressed') || '', body: (document.querySelector('#analysis-body')?.textContent || '').trim(), territory: (document.querySelector('#analysis-territory')?.textContent || '').trim() })`);
  const refreshed = afterAutoRefresh.analysis;
  assert(refreshed.moveNumber === afterAutoRefresh.moveNumber && refreshed.currentPlayer === afterAutoRefresh.turn &&
    afterAutoRefresh.turn === afterAutoRefresh.playerColor && afterAutoRefresh.btnPositionActive === 'true' &&
    refreshed.body === afterAutoRefresh.body && refreshed.marks.filter(Boolean).length === afterAutoRefresh.estimateSquares,
    'AI reply automatically replaces the last position judgment', afterAutoRefresh);
  await screenshot('analysis-ai-thinking-auto-refresh');
  await click('#btn-position');
  await waitFor(`(() => { const s = ${stateExpr}; const p = document.querySelector('#analysis-panel'); return s && p && p.hidden && s.analysisType === null && s.estimateSquares === 0; })()`, 4000, 'v0.7.2 closing estimate after auto-refresh');
  assert(true, 'v0.7.2 clicking the active 形势判断 button again closes the auto-refreshed estimate');

  // 引擎错误须显式可见，面板关闭后收到的回包不得重新绘制。
  await run("window.__dafeiyu.debugSetApiForTest({judgePosition: async () => ({ok:false,error:'模拟引擎中断'})})");
  await click('#btn-position');
  await waitFor("document.querySelector('#analysis-body').textContent.includes('模拟引擎中断')", 3000, 'engine error visible');
  assert((await getState()).estimateSquares === 0, 'no false score or stale marks on engine error');
  await click('#btn-position');
  await run("window.__dafeiyu.debugSetApiForTest({judgePosition: () => new Promise(done => {window.finishLatePosition = done})})");
  await click('#btn-position');
  await click('#btn-position');
  await run("window.finishLatePosition({ok:false,error:'延迟回包'}); delete window.finishLatePosition; window.__dafeiyu.debugResetApiForTest()");
  await wait(100);
  const late = await getState();
  assert(!late.analysis && !late.analysisBusy && !late.estimateSquares && !late.analysisType, 'late reply ignored after closing');
  await click('#btn-position');
  await waitFor("document.querySelector('#analysis-body').textContent.includes('预计')", 18000, 'real engine available after failure');
  assert((await getState()).analysis.visits > 0, 'position judgment recovered after retry');
  await click('#btn-position');

  // 9. 聊天：不索要夸奖/不编造被夸；威胁吃子有回应；不出现“海边”
  let count = (await getState()).chatLog.length;
  await sendChat('你是谁');
  await waitChatCount(count + 2, 20000, 'chat reply 1');
  await wait(250);
  const chat1 = await getState();
  const aiBefore = chat1.chatLog.filter((m) => m.role === 'ai').map((m) => m.text).join('\n');
  assert(aiBefore.length > 0 && !/海边/.test(aiBefore), 'chat replies do not mention 海边');
  assert(!/被你夸|快夸我|夸夸我|再夸我/.test(chat1.chatLog.filter((m) => m.role === 'ai').slice(-1)[0].text), 'chat reply does not fish for praise');
  const dialogLook = await run(`(() => {
    const p = document.querySelector('#screen-game .dialogue-panel'); const c = document.querySelector('#screen-game .composer'); const i = document.querySelector('#chat-input');
    const b = document.querySelector('#chat-log .chat-msg--ai .bubble'); const s = document.querySelector('#chat-log .chat-msg--player .bubble');
    if (!p || !c || !i || !b) return null;
    const pc = getComputedStyle(p); const cc = getComputedStyle(c); const bc = getComputedStyle(b); const sc = s ? getComputedStyle(s) : null;
    return { panelBg: pc.backgroundColor, panelBgImage: pc.backgroundImage, panelBorder: pc.borderTopWidth, panelShadow: pc.boxShadow, panelBackdrop: pc.backdropFilter || pc.webkitBackdropFilter || '',
      composerBg: cc.backgroundColor, composerRadius: cc.borderRadius, composerDisplay: cc.display, inputVisible: i.getClientRects().length > 0 && cc.display !== 'none', inputValuePlaceholder: i.placeholder,
      bubbleBg: bc.backgroundColor, bubbleBgImage: bc.backgroundImage, bubbleRadius: bc.borderRadius, playerBgImage: sc ? sc.backgroundImage : '', chatCount: document.querySelectorAll('#chat-log .chat-msg').length };
  })()`);
  assert(dialogLook && dialogLook.panelBg === 'rgba(0, 0, 0, 0)' && dialogLook.panelBgImage === 'none' && dialogLook.panelBorder === '0px' && dialogLook.panelShadow === 'none' && dialogLook.panelBackdrop === 'none' && dialogLook.chatCount >= 2, 'v0.7.2 review revision: dialogue panel background/border/shadow removed so chat bubbles float directly on the themed background', dialogLook);
  assert(/gradient/.test(dialogLook.bubbleBgImage) && /gradient/.test(dialogLook.playerBgImage) && dialogLook.composerBg !== 'rgba(0, 0, 0, 0)' && parseFloat(dialogLook.composerRadius) >= 100 && dialogLook.inputVisible && /大肥鱼/.test(dialogLook.inputValuePlaceholder), 'chat bubbles keep their own bubble styling while the composer/input field stays', dialogLook);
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

  // 10b. 申请数子：判定函数；早盘真实申请被拒；大肥鱼申请认输/数子条与拒绝
  const decisions = await run(`({
    bigLead: window.__dafeiyu.countDecisionForTest(0.95, 3, 9),
    bigLeadWhite: window.__dafeiyu.countDecisionForTest(0.05, -3, 9),
    leadOnly: window.__dafeiyu.countDecisionForTest(0.55, 5, 9),
    unclear: window.__dafeiyu.countDecisionForTest(0.55, 2, 9),
    unclearLosing: window.__dafeiyu.countDecisionForTest(0.2, -3, 9),
    unclear13: window.__dafeiyu.countDecisionForTest(0.55, 6, 13),
    clear13: window.__dafeiyu.countDecisionForTest(0.55, 7, 13)
  })`);
  log('count decisions:', JSON.stringify(decisions));
  assert(decisions.bigLead && decisions.bigLeadWhite && decisions.leadOnly && decisions.clear13, 'count request is accepted when the game is clearly decided or AI has a big lead');
  assert(!decisions.unclear && !decisions.unclearLosing && !decisions.unclear13, 'count request is refused while the position is still unclear');

  const countReqChat = (await getState()).chatLog.length;
  await click('#btn-count');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.chatLog.length > ${countReqChat} && s.countRequestBusy === false && s.result === null && s.proposal === null && s.turn === s.playerColor && s.aiThinking === false; })()`, 30000, 'real early count request answered');
  const afterCountReq = await getState();
  const countRefuseLine = afterCountReq.chatLog.filter((m) => m.role === 'ai').slice(-1)[0].text;
  log('count refusal:', countRefuseLine);
  assert(afterCountReq.result === null && afterCountReq.proposal === null && afterCountReq.gameId > 0, 'AI refuses an early count request and the game continues');
  assert(/数子|收官|再下|还早|继续|没定|再等|等等|未明|变数|再走|不想/.test(countRefuseLine) && countRefuseLine.length > 0, 'AI replies to the refused count request in words', countRefuseLine);
  await screenshot('count-refused');

  // 大肥鱼申请认输：提示条 + 拒绝；按钮状态；聊天日志
  const forcedResign = await run("window.__dafeiyu.debugForceProposal('resign')");
  assert(forcedResign === true, 'debug hook can present an AI resign proposal');
  await waitFor(`(() => { const s = ${stateExpr}; const b = document.querySelector('#proposal-bar'); return s && s.proposal && s.proposal.type === 'resign' && b && !b.hidden && (${visible('#proposal-bar')}); })()`, 3000, 'AI resign proposal bar shown');
  const resignBar = await run("({ msg: document.querySelector('#proposal-message')?.textContent || '', accept: document.querySelector('#btn-proposal-accept')?.textContent || '', decline: document.querySelector('#btn-proposal-decline')?.textContent || '', countDisabled: document.querySelector('#btn-count')?.disabled, passDisabled: document.querySelector('#btn-pass')?.disabled })");
  assert(resignBar.msg.length > 0 && resignBar.accept === '同意认输' && resignBar.decline === '再下下', 'AI resign request shows a spoken line with accept/decline buttons', resignBar);
  assert(resignBar.countDisabled === true && resignBar.passDisabled === true, 'board actions are locked while an AI proposal waits for the player');
  const resignDeclineChat = (await getState()).chatLog.length;
  await click('#btn-proposal-decline');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.proposal === null && s.result === null && document.querySelector('#proposal-bar').hidden && s.chatLog.length > ${resignDeclineChat}; })()`, 3000, 'AI resign proposal declined');
  const afterResignDecline = await getState();
  assert(afterResignDecline.result === null && /继续下/.test(afterResignDecline.chatLog.slice(-1)[0].text), 'declining AI resign keeps the game going');

  // 大肥鱼申请数子：提示条 + 拒绝
  const forcedCount = await run("window.__dafeiyu.debugForceProposal('count', 0.62, 6.5)");
  assert(forcedCount === true, 'debug hook can present an AI count proposal');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.proposal && s.proposal.type === 'count' && s.proposal.blackLead === 6.5; })()`, 3000, 'AI count proposal bar shown');
  const countBar = await run("({ msg: document.querySelector('#proposal-message')?.textContent || '', accept: document.querySelector('#btn-proposal-accept')?.textContent || '', decline: document.querySelector('#btn-proposal-decline')?.textContent || '' })");
  assert(countBar.msg.length > 0 && countBar.accept === '同意数子' && countBar.decline === '继续下', 'AI count request uses count wording', countBar);
  await screenshot('count-proposal');
  await click('#btn-proposal-decline');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.proposal === null && s.result === null && document.querySelector('#proposal-bar').hidden; })()`, 3000, 'AI count proposal declined');
  assert((await getState()).result === null, 'declining AI count keeps the game going');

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
  const recsAfterSaveExit = await run("window.dafeiyu.listRecords()");
  assert(Array.isArray(recsAfterSaveExit) && recsAfterSaveExit.length === 1 && recsAfterSaveExit[0].source === 'game' && recsAfterSaveExit[0].boardSize === 9 && Array.isArray(recsAfterSaveExit[0].moves) && recsAfterSaveExit[0].moves.length === savedMoveNumber && recsAfterSaveExit[0].result === null, '保存退出 also saves the current game into 我的棋谱', { count: recsAfterSaveExit && recsAfterSaveExit.length, first: recsAfterSaveExit && recsAfterSaveExit[0] && { name: recsAfterSaveExit[0].name, source: recsAfterSaveExit[0].source, moves: recsAfterSaveExit[0].moves && recsAfterSaveExit[0].moves.length } });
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

  // 15b. 大肥鱼申请数子 → 同意 → 结果层 → 保存棋谱 → 我的棋谱记录
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'game' && s.turn === s.playerColor && !s.aiThinking; })()`, 15000, 'count proposal game ready');
  const forcedCountAccept = await run("window.__dafeiyu.debugForceProposal('count', 0.62, 6.5)");
  assert(forcedCountAccept === true, 'fresh game can present an AI count proposal for the accept path');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.proposal && s.proposal.type === 'count'; })()`, 3000, 'AI count proposal ready to accept');
  await click('#btn-proposal-accept');
  await waitFor(`(() => { const s = ${stateExpr}; const o = document.querySelector('#result-overlay'); return s && s.result && s.result.reason === 'count' && o && !o.hidden && (${visible('#result-overlay')}); })()`, 12000, 'accepting AI count ends game with result overlay');
  const countResult = await run(`({ title: document.querySelector('#result-title')?.textContent || '', sub: document.querySelector('#result-sub')?.textContent || '', black: document.querySelector('#result-black')?.textContent || '', white: document.querySelector('#result-white')?.textContent || '', note: document.querySelector('#result-note')?.textContent || '', saveText: document.querySelector('#btn-save-record')?.textContent || '', saveHidden: !!(document.querySelector('#btn-save-record') && document.querySelector('#btn-save-record').hidden), state: ${stateExpr} })`);
  log('count result:', JSON.stringify({ title: countResult.title, sub: countResult.sub, black: countResult.black, white: countResult.white }));
  assert(/黑胜\s*6\.5\s*目/.test(countResult.title) && /双方同意数子/.test(countResult.sub), 'accepted count proposal produces a count-based result', countResult);
  assert(/约\s*6\.5\s*目|\d/.test(countResult.black) && /约\s*\d/.test(countResult.white) && /引擎判断/.test(countResult.note), 'result overlay shows both sides scores and engine note');
  assert(countResult.state.result && countResult.state.result.reason === 'count' && !countResult.saveHidden && countResult.saveText === '保存棋谱', 'result overlay offers 保存棋谱');
  // 同一任务里连点两次：保存请求还没返回时第二次点击不得再写入一条重复棋谱。
  await run("(() => { const b = document.querySelector('#btn-save-record'); if (!b) throw new Error('missing #btn-save-record'); b.click(); b.click(); return true; })()");
  await waitFor(`(() => { const s = ${stateExpr}; const b = document.querySelector('#btn-save-record'); return s && s.recordSaved === true && b && b.disabled && /已保存/.test(b.textContent || ''); })()`, 5000, 'saved game record');
  const recordsAfterGame = await run("window.dafeiyu.listRecords()");
  assert(Array.isArray(recordsAfterGame) && recordsAfterGame.length === 2 && recordsAfterGame[0].source === 'game' && recordsAfterGame[0].boardSize === 9 && Array.isArray(recordsAfterGame[0].moves) && recordsAfterGame[0].result && recordsAfterGame[0].result.reason === 'count', 'saved game record is listed in 我的棋谱 data with source=game and result', { count: recordsAfterGame && recordsAfterGame.length, first: recordsAfterGame && recordsAfterGame[0] && { name: recordsAfterGame[0].name, source: recordsAfterGame[0].source, reason: recordsAfterGame[0].result && recordsAfterGame[0].result.reason } });
  await screenshot('result-count-saved');

  // 15c. 再来一盘（猜先）→ 三横线菜单→认输→点击“确认认输”真的生效 → 保存棋谱 → 回首页
  await click('#btn-again');
  await waitFor(visible('#nigiri-modal'), 4000, '再来一盘 in nigiri opens guess modal');
  await click('#btn-guess-odd');
  await waitFor(visible('#btn-nigiri-start'), 3000, 'nigiri confirm visible for confirm-resign game');
  const beforeResignGame = (await getState()).gameId;
  await click('#btn-nigiri-start');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'game' && s.gameId > ${beforeResignGame} && s.turn === s.playerColor && !s.aiThinking; })()`, 15000, 'confirm-resign game started');
  await click('#btn-menu');
  await waitFor(visible('#game-menu'), 3000, 'game menu open for confirm resign');
  await click('#menu-resign');
  await waitFor(visible('#resign-modal'), 3000, 'resign confirm dialog open');
  await click('#btn-confirm-resign');
  await waitFor(`(() => { const s = ${stateExpr}; const o = document.querySelector('#result-overlay'); return s && s.result && s.result.reason === 'resign' && o && !o.hidden && (${visible('#result-overlay')}); })()`, 12000, 'clicking 确认认输 actually ends the game');
  const resignResult = await run(`({ title: document.querySelector('#result-title')?.textContent || '', sub: document.querySelector('#result-sub')?.textContent || '', modalHidden: document.querySelector('#resign-modal').hidden, state: ${stateExpr} })`);
  log('confirm resign result:', JSON.stringify({ title: resignResult.title, sub: resignResult.sub }));
  assert(resignResult.modalHidden === true && /认输/.test(resignResult.sub) && /胜/.test(resignResult.title), 'confirm resign button ends the game and shows the result overlay', resignResult);
  await click('#btn-save-record');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.recordSaved === true; })()`, 5000, 'saved resign record');
  const recordsAfterResign = await run("window.dafeiyu.listRecords()");
  assert(Array.isArray(recordsAfterResign) && recordsAfterResign.length === 3 && recordsAfterResign[0].source === 'game' && recordsAfterResign[0].result && recordsAfterResign[0].result.reason === 'resign', 'saved resign game record is added to 我的棋谱 data', { count: recordsAfterResign && recordsAfterResign.length });
  await screenshot('result-resign-saved');
  await click('#btn-result-home');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'title' && s.titleView === 'landing' && (${visible('#screen-title')}) && (${visible('#title-landing')}); })()`, 5000, 'result home returns to landing');
  assert(true, 'result overlay 回到棋室 returns to landing');

  // 16. 与大肥鱼复盘：先设置主题与昵称（验证复盘同步主题/音效/胜率条/昵称），入口直接给出 打开棋谱/新建棋谱
  await click('#btn-landing-settings');
  await waitFor(visible('#settings-modal'), 5000, 'settings modal reopens for v0.6 review sync');
  await click('[data-settings-tab="image"]');
  await waitFor(visible('#settings-panel-image'), 3000, 'image settings panel for theme');
  await waitFor(`(() => !!document.querySelector('.theme-card[data-theme="woodstone"]') && (${visible('.theme-card[data-theme="woodstone"]')}))()`, 5000, 'woodstone theme card visible');
  await click('.theme-card[data-theme="woodstone"]');
  await click('[data-settings-tab="match"]');
  await waitFor(visible('#settings-panel-match'), 3000, 'match settings panel for nicknames');
  await run(`(() => {
    const p = document.querySelector('#input-player-nickname'); const a = document.querySelector('#input-ai-nickname');
    if (!p || !a) throw new Error('missing nickname inputs');
    p.value = '阿飞'; a.value = '鱼鱼';
    p.dispatchEvent(new Event('input', { bubbles: true })); a.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await click('#btn-save-settings');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.theme === 'woodstone' && s.playerNickname === '阿飞' && s.aiNickname === '鱼鱼' && !(${visible('#settings-modal')}); })()`, 6000, 'woodstone theme and nicknames applied');
  await waitFor("(async () => { const st = await window.dafeiyu.getSettings(); return st && st.theme === 'woodstone' && st.playerNickname === '阿飞' && st.aiNickname === '鱼鱼'; })()", 5000, 'theme and nicknames persisted');
  await click('#btn-landing-review');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'study' && (${visible('#study-root')}) && (${visible('#study-menu-view')}); })()`, 5000, 'study menu opens from landing');
  const studyMenu = await run(`(() => ({
    title: (document.querySelector('.study-hero-title')?.textContent || '').trim(),
    entries: [...document.querySelectorAll('#study-menu-view .study-menu-entry')].map(el => (el.textContent || '').trim()),
    backVisible: !!document.querySelector('#btn-study-back') && document.querySelector('#btn-study-back').getClientRects().length > 0,
    backTop: Math.round(document.querySelector('#btn-study-back')?.getBoundingClientRect().top || 0),
    backHit: (() => { const el = document.querySelector('#btn-study-back'); if (!el) return false; const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!(hit && hit.closest('#btn-study-back')); })(),
    brandHidden: getComputedStyle(document.querySelector('#app-titlebar .app-titlebar-brand')).display === 'none',
    text: (document.querySelector('#study-root')?.innerText || '')
  }))()`);
  log('review menu:', JSON.stringify({ title: studyMenu.title, entries: studyMenu.entries, brandHidden: studyMenu.brandHidden }));
  assert(studyMenu.title === '与大肥鱼复盘' && studyMenu.entries.length === 2 && studyMenu.entries[0] === '打开棋谱' && studyMenu.entries[1] === '新建棋谱', '复盘 entry is titled 与大肥鱼复盘 and offers 打开棋谱/新建棋谱 directly', studyMenu.entries);
  assert(studyMenu.backVisible && studyMenu.brandHidden, '复盘 page has a back button and the top bar brand is hidden on home/study screens');
  assert(studyMenu.backTop >= 6 && studyMenu.backHit, '复盘返回键在顶部可被鼠标命中，不与拖动区冲突', { top: studyMenu.backTop, hit: studyMenu.backHit });
  await screenshot('review-menu');

  await importSgf('#study-open-input', '打开棋谱测试.sgf', '(;GM[1]FF[4]SZ[9]GN[打开棋谱测试]KM[7.5]PB[执剑人kl]PW[涯ya];B[ee];W[fd])');
  await waitFor(`(() => { const b = document.querySelector('#review-board'); const bl = document.querySelector('#review-winrate-black')?.textContent || ''; const wh = document.querySelector('#review-winrate-white')?.textContent || ''; return (${visible('#study-review-view')}) && b && b.dataset.size === '9' && b.dataset.theme === 'woodstone' && document.querySelectorAll('#review-board .review-point').length === 81 && (document.querySelector('#review-move-info')?.textContent || '') === '第 2 / 2 手' && (document.querySelector('#review-record-name')?.textContent || '').includes('打开棋谱测试') && bl.includes('（执剑人kl）') && wh.includes('（涯ya）'); })()`, 12000, '打开棋谱 loads SGF into themed review with nicknames');
  const openedDirect = await run("({ name: document.querySelector('#review-record-name')?.textContent || '', move: document.querySelector('#review-move-info')?.textContent || '', size: document.querySelector('#review-board')?.dataset.size || '', menuVisible: !!document.querySelector('#study-menu-view') && document.querySelector('#study-menu-view').getClientRects().length > 0 })");
  assert(openedDirect.size === '9' && openedDirect.move === '第 2 / 2 手' && openedDirect.name.includes('打开棋谱测试') && !openedDirect.menuVisible, '打开棋谱 directly enters review without an extra submenu', openedDirect);
  const openedTheme = await run(`(() => {
    const b = document.querySelector('#review-board'); const cs = getComputedStyle(b);
    const sb = document.querySelector('#review-board .review-stone--b'); const sw = document.querySelector('#review-board .review-stone--w');
    const evalEl = document.querySelector('.study-review .review-eval'); const foot = document.querySelector('.study-review .board-foot');
    return {
      theme: b?.dataset.theme || '', kind: b?.dataset.themeKind || '',
      bg: cs.backgroundImage, lines: document.querySelectorAll('#review-board .study-brd-grid line').length,
      stoneB: sb ? getComputedStyle(sb).backgroundImage : '', stoneW: sw ? getComputedStyle(sw).backgroundImage : '',
      black: document.querySelector('#review-winrate-black')?.textContent || '', white: document.querySelector('#review-winrate-white')?.textContent || '',
      boardW: b ? b.getBoundingClientRect().width : 0, evalW: evalEl ? evalEl.getBoundingClientRect().width : 0,
      footAlign: foot ? getComputedStyle(foot).justifyContent : '',
      evalCentered: !!(b && evalEl) && Math.abs((evalEl.getBoundingClientRect().left + evalEl.getBoundingClientRect().right) / 2 - (b.getBoundingClientRect().left + b.getBoundingClientRect().right) / 2) < 4,
      topbar: !!document.querySelector('#study-root .study-topbar--review') || !!document.querySelector('#study-root .review-layout'),
      oldControls: !!document.querySelector('#btn-review-new-9, #btn-review-new-13, #btn-review-new-19, #btn-review-import, #review-sgf-input')
    };
  })()`);
  log('opened themed review:', JSON.stringify({ theme: openedTheme.theme, kind: openedTheme.kind, black: openedTheme.black, white: openedTheme.white, boardW: openedTheme.boardW, evalW: openedTheme.evalW }));
  assert(openedTheme.theme === 'woodstone' && openedTheme.kind === 'texture' && openedTheme.bg.includes('themes/woodstone/board.png'), 'review board syncs the selected woodstone theme', openedTheme);
  assert(openedTheme.stoneB.includes('themes/woodstone/black.png') && openedTheme.stoneW.includes('themes/woodstone/white.png'), 'review stones use the selected theme stones', { b: openedTheme.stoneB, w: openedTheme.stoneW });
  assert(openedTheme.lines >= 18, 'texture-theme review board draws its own grid lines', openedTheme.lines);
  assert(openedTheme.black.includes('（执剑人kl）') && openedTheme.white.includes('（涯ya）'), 'review winrate bar shows SGF PB/PW nicknames in brackets', { black: openedTheme.black, white: openedTheme.white });
  assert(openedTheme.evalW < openedTheme.boardW * 0.85 && openedTheme.evalW > 120 && openedTheme.evalCentered && openedTheme.footAlign === 'center', 'review winrate bar is shorter than the board and centered at the bottom', { boardW: openedTheme.boardW, evalW: openedTheme.evalW, centered: openedTheme.evalCentered, footAlign: openedTheme.footAlign });
  assert(!openedTheme.oldControls, 'review no longer renders 新棋盘与导入 controls');
  await screenshot('review-themed-open');
  // 上一手/下一手切换也播放对应落子声
  await click('#btn-review-prev');
  await waitFor(`(() => document.querySelector('#review-move-info')?.textContent === '第 1 / 2 手' && document.querySelector('#review-board')?.dataset.lastSound === 'stone-black.wav')()`, 6000, 'review prev move plays black stone sound');
  await click('#btn-review-next');
  await waitFor(`(() => document.querySelector('#review-move-info')?.textContent === '第 2 / 2 手' && document.querySelector('#review-board')?.dataset.lastSound === 'stone-white.wav')()`, 6000, 'review next move plays white stone sound');
  const navSoundInfo = await run("({ move: document.querySelector('#review-move-info')?.textContent || '', sound: document.querySelector('#review-board')?.dataset.lastSound || '', stones: document.querySelectorAll('#review-board .review-point.has-stone').length })");
  assert(navSoundInfo.move === '第 2 / 2 手' && navSoundInfo.sound === 'stone-white.wav' && navSoundInfo.stones === 2, 'review 上一手/下一手 navigation plays stone sounds and keeps position', navSoundInfo);
  // 自下子：复盘落子同步主题落子音效
  await run(`(() => { const p = document.querySelector('#review-board .review-point[data-x="4"][data-y="6"]'); if (!p) throw new Error('missing review point'); p.click(); return true; })()`);
  await waitFor(`(() => document.querySelector('#review-move-info')?.textContent === '第 3 / 3 手' && document.querySelectorAll('#review-board .review-point.has-stone').length === 3 && document.querySelector('#review-board')?.dataset.lastSound === 'stone-black.wav')()`, 6000, 'review self-play move plays stone sound and adds a stone');
  const reviewSound = await run("({ lastSound: document.querySelector('#review-board')?.dataset.lastSound || '', stones: document.querySelectorAll('#review-board .review-point.has-stone').length })");
  assert(/^stone-(black|white)\.wav$/.test(reviewSound.lastSound), 'review stones use the stone sound effect', reviewSound);
  await click('#btn-review-undo');
  await waitFor(`(() => document.querySelector('#review-move-info')?.textContent === '第 2 / 2 手' && document.querySelectorAll('#review-board .review-point.has-stone').length === 2)()`, 5000, 'review undo returns to imported moves');
  await screenshot('study-open-direct');
  const reviewBackHit = await run("(() => { const el = document.querySelector('#btn-review-back'); if (!el) return { top: 0, hit: false }; const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { top: Math.round(r.top), hit: !!(hit && hit.closest('#btn-review-back')) }; })()");
  assert(reviewBackHit.top >= 6 && reviewBackHit.hit, '复盘内返回键不被顶部拖动区挡住，可正常命中点击', reviewBackHit);
  await click('#btn-review-back');
  await waitFor(visible('#study-menu-view'), 5000, 'study menu returns after opened SGF');
  await click('#btn-study-new');
  await waitFor(`(() => { const b = document.querySelector('#review-board'); const st = document.querySelector('#review-eval-status'); const wr = document.querySelector('#review-winrate-black'); return (${visible('#study-review-view')}) && b && b.dataset.size === '19' && document.querySelectorAll('#review-board .review-point').length === 361 && st && st.textContent === '分析完成' && wr && /%/.test(wr.textContent) && !/--/.test(wr.textContent) && document.querySelectorAll('#review-board .review-candidate').length >= 2; })()`, 45000, '19x19 review board ready with real analysis');
  const newReviewInfo = await run("({ black: document.querySelector('#review-winrate-black')?.textContent || '', white: document.querySelector('#review-winrate-white')?.textContent || '', theme: document.querySelector('#review-board')?.dataset.theme || '', grid: document.querySelectorAll('#review-board .study-brd-grid line').length })");
  assert(newReviewInfo.theme === 'woodstone' && newReviewInfo.grid >= 38 && /（阿飞）|（鱼鱼）/.test(newReviewInfo.black) && /（阿飞）|（鱼鱼）/.test(newReviewInfo.white), 'new review inherits theme and brackets nickname settings', newReviewInfo);

  // 16a. 学棋复盘沿用对局同款界面：背景 / 大肥鱼 / 无对话 / 形势判断与局势判断
  const studyUi = await run(`(() => {
    const q = (s) => document.querySelector(s);
    const rect = (s) => { const el = q(s); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
    const bg = q('.study-review .game-backdrop .game-bg');
    const bgCs = bg ? getComputedStyle(bg) : null;
    const ch = q('#review-character-img');
    const stage = q('#review-character-stage');
    const r = q('#review-board');
    const stageR = stage ? stage.getBoundingClientRect() : null;
    const ev = q('.study-review .review-eval');
    return {
      backdrop: !!bg && bg.complete && bg.naturalWidth > 0 && bg.getClientRects().length > 0,
      bgCover: !!bgCs && bgCs.objectFit === 'cover' && Math.round(bg.getBoundingClientRect().width) >= innerWidth - 1 && Math.round(bg.getBoundingClientRect().height) >= innerHeight - 1,
      bgSrc: bg ? bg.getAttribute('src') : '',
      char: ch ? { complete: ch.complete, nw: ch.naturalWidth, h: Math.round(ch.getBoundingClientRect().height), src: ch.getAttribute('src'), opacity: getComputedStyle(ch).opacity } : null,
      stage: stage ? { visible: stage.getClientRects().length > 0, pe: getComputedStyle(stage).pointerEvents, h: Math.round(stageR.height), tab: stage.getAttribute('tabindex') } : null,
      chat: !!q('#study-root #chat-input') || !!q('#study-root .dialogue-panel') || !!q('#study-root #composer') || !!q('#study-root .chat-log'),
      analysisHidden: !!q('#review-analysis-panel') && q('#review-analysis-panel').hidden,
      posBtn: (q('#btn-review-position')?.textContent || '').trim(),
      sitBtn: (q('#btn-review-situation')?.textContent || '').trim(),
      posVisible: (() => { const b = q('#btn-review-position'); return !!b && b.getClientRects().length > 0; })(),
      sitVisible: (() => { const b = q('#btn-review-situation'); return !!b && b.getClientRects().length > 0; })(),
      board: rect('#review-board'), boardFrame: rect('.study-board-frame'), side: rect('.study-side-column'), reviewSide: rect('.study-review-scroll'),
      metaSize: q('#review-meta-size')?.textContent || '',
      oldTopbar: !!q('#study-root .study-topbar--review') || !!q('#study-root .review-layout'),
      bubbleHidden: q('#review-speech-bubble')?.hidden === true,
      evalBelowBoard: !!ev && !!r && ev.getBoundingClientRect().top >= r.getBoundingClientRect().bottom - 1,
      sideScroll: q('.study-review-scroll') ? { sh: q('.study-review-scroll').scrollHeight, ch: q('.study-review-scroll').clientHeight, overflowY: getComputedStyle(q('.study-review-scroll')).overflowY } : null
    };
  })()`);
  log('study ui:', JSON.stringify({ backdrop: studyUi.backdrop, bgCover: studyUi.bgCover, char: studyUi.char, board: studyUi.board, side: studyUi.side, oldTopbar: studyUi.oldTopbar }));
  assert(studyUi.backdrop && studyUi.bgCover && /(golden-bay|morning-sails|rainy-bay|moon-lighthouse|quiet-dojo|lotus-garden|snow-fireplace|cloud-cafe)\.png/.test(studyUi.bgSrc), 'study review reuses the full-screen game background', { backdrop: studyUi.backdrop, bgCover: studyUi.bgCover, src: studyUi.bgSrc });
  assert(studyUi.char && studyUi.char.complete && studyUi.char.nw > 0 && studyUi.char.h >= 150 && parseFloat(studyUi.char.opacity) > 0.9 && /(02_Q版|03_成熟版)/.test(studyUi.char.src) && studyUi.stage && studyUi.stage.visible && studyUi.stage.pe !== 'none', 'study review shows the large 大肥鱼 character beside the board and she is clickable', studyUi.char);
  assert(!studyUi.chat, 'study review has no chat input, dialogue panel or composer (cannot chat with 大肥鱼 there)');
  assert(studyUi.posVisible && studyUi.sitVisible && studyUi.posBtn.includes('形势判断') && studyUi.sitBtn.includes('局势判断') && studyUi.analysisHidden && studyUi.metaSize.includes('19'), 'study review keeps 形势判断/局势判断 buttons, 19路 meta and hidden analysis window', { pos: studyUi.posBtn, sit: studyUi.sitBtn, meta: studyUi.metaSize });
  assert(!studyUi.oldTopbar && studyUi.board && studyUi.board.w > 400 && Math.abs(studyUi.board.w - studyUi.board.h) <= 2 && studyUi.side && studyUi.side.h > 400, 'study review uses the game board-column + side-column layout without the old study topbar', { oldTopbar: studyUi.oldTopbar, board: studyUi.board, side: studyUi.side });
  assert(studyUi.bubbleHidden && studyUi.evalBelowBoard && studyUi.reviewSide && /auto|scroll/.test(studyUi.sideScroll?.overflowY || ''), 'study big-fish bubble starts hidden, winrate stays below the board and side controls scroll', { bubbleHidden: studyUi.bubbleHidden, evalBelowBoard: studyUi.evalBelowBoard, sideScroll: studyUi.sideScroll });
  await screenshot('review-game-ui');

  // 16b. 学棋里的大肥鱼：点击缩小/松开回弹、换表情、随机台词、几秒后自动消失（与首页一致，不可对话）
  const charBefore = await run("document.querySelector('#review-character-img')?.getAttribute('src') || ''");
  await run(`(() => {
    const st = document.querySelector('#review-character-stage'); const img = document.querySelector('#review-character-img'); if (!st || !img) throw new Error('missing character'); const r = st.getBoundingClientRect();
    const opts = (x, y) => ({ bubbles: true, clientX: x, clientY: y, button: 0, pointerId: 11, pointerType: 'mouse' });
    st.dispatchEvent(new PointerEvent('pointerdown', opts(r.left + r.width / 2, r.top + r.height / 2)));
    return img.className;
  })()`);
  await wait(140);
  assert(await run("document.querySelector('#review-character-img')?.classList.contains('is-pressed') === true"), 'holding 大肥鱼 in study shrinks her like on the home page');
  await run(`(() => {
    const st = document.querySelector('#review-character-stage'); const r = st.getBoundingClientRect();
    const opts = (x, y) => ({ bubbles: true, clientX: x, clientY: y, button: 0, pointerId: 11, pointerType: 'mouse' });
    st.dispatchEvent(new PointerEvent('pointerup', opts(r.left + r.width / 2, r.top + r.height / 2)));
    st.click();
    return true;
  })()`);
  await waitFor(`(() => { const img = document.querySelector('#review-character-img'); const b = document.querySelector('#review-speech-bubble'); const t = document.querySelector('#review-speech-text'); return img && b && t && !b.hidden && b.classList.contains('is-visible') && (t.textContent || '').trim().length > 3 && img.getAttribute('src') !== ${jsString(charBefore)}; })()`, 3000, 'study 大肥鱼 reacts like home');
  const charReact = await run("({ src: document.querySelector('#review-character-img')?.getAttribute('src') || '', cls: document.querySelector('#review-character-img')?.className || '', bubbleHidden: document.querySelector('#review-speech-bubble')?.hidden, bubbleCls: document.querySelector('#review-speech-bubble')?.className || '', text: (document.querySelector('#review-speech-text')?.textContent || '').trim() })");
  assert(charReact.src !== charBefore && charReact.bubbleHidden === false && /is-visible/.test(charReact.bubbleCls) && charReact.text.length > 3, 'clicking 大肥鱼 in study changes expression and shows a random line like home', charReact);
  await screenshot('review-character');
  await waitFor("(() => { const b = document.querySelector('#review-speech-bubble'); return !!b && b.hidden === true && !b.classList.contains('is-visible'); })()", 6000, 'study speech bubble auto-hides');
  assert(true, 'study character speech bubble disappears by itself after a few seconds');

  // 16c. 形势判断 / 局势判断：空棋盘不画幽灵归属；可再次点击关闭；可拖动小窗；不挤压棋盘
  // 先确保棋盘为空：若 UI 测试期间有人手误点进了一手（上一轮曾出现 Q10），清空后重新做空盘形势判断。
  const preClearStones = await run("document.querySelectorAll('#review-board .review-point.has-stone').length");
  if (preClearStones > 0) {
    await click('#btn-review-clear');
    await waitFor("document.querySelectorAll('#review-board .review-point.has-stone').length === 0 && (document.querySelector('#review-move-info')?.textContent || '').includes('第 0 / 0 手')", 6000, 'clear stray review stones before empty-board estimate test');
    await waitFor(`(() => { const st = document.querySelector('#review-eval-status'); const wr = document.querySelector('#review-winrate-black'); return st && st.textContent === '分析完成' && wr && /%/.test(wr.textContent) && !/--/.test(wr.textContent) && document.querySelectorAll('#review-board .review-candidate').length >= 2; })()`, 30000, 'empty review re-analyzed after clearing stray stones');
    log('cleared stray review stones before empty estimate:', preClearStones);
  }
  const boardBeforeAnalysis = await run("(() => { const r = document.querySelector('#review-board').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })()");
  await click('#btn-review-position');
  await waitFor(`(() => { const p = document.querySelector('#review-analysis-panel'); const b = document.querySelector('#review-analysis-body'); return !!p && !p.hidden && !!b && /预计/.test(b.textContent); })()`, 30000, 'KataGo finishes review position judgment');
  await wait(200);
  const studyPosInfo = await run(`(() => {
    const p = document.querySelector('#review-analysis-panel'); const t = document.querySelector('#review-analysis-territory'); const b = document.querySelector('#review-board');
    const r = b.getBoundingClientRect(); const cs = p ? getComputedStyle(p) : null; const hcs = p ? getComputedStyle(p.querySelector('.analysis-head')) : null;
    const btn = document.querySelector('#btn-review-position');
    return { title: (document.querySelector('#review-analysis-title')?.textContent || '').trim(), body: (document.querySelector('#review-analysis-body')?.textContent || '').trim(), territory: (t?.textContent || '').trim(), note: (document.querySelector('#review-analysis-note')?.textContent || '').trim(), squares: document.querySelectorAll('#review-board .review-estimate-square').length, territoryHidden: t ? t.hidden : null, board: { w: Math.round(r.width), h: Math.round(r.height) }, panelHidden: p ? p.hidden : null, panelClass: p ? p.className : '', panelPosition: cs ? cs.position : '', panelBg: cs ? cs.backgroundImage : '', headerBg: hcs ? hcs.backgroundImage : '', extraButtons: p ? [...p.querySelectorAll('button')].filter((x) => x.id !== 'review-analysis-close').length : -1, tables: p ? p.querySelectorAll('table').length : -1, estimateMode: p ? p.classList.contains('estimate-mode') : null, closeVisible: (() => { const c = document.querySelector('#review-analysis-close'); return !!c && c.getClientRects().length > 0; })(), pressed: btn?.getAttribute('aria-pressed') || '' };
  })()`);
  log('study empty estimate:', JSON.stringify({ title: studyPosInfo.title, body: studyPosInfo.body, territory: studyPosInfo.territory, squares: studyPosInfo.squares, panelClass: studyPosInfo.panelClass, extraButtons: studyPosInfo.extraButtons }));
  assert(studyPosInfo.title === '形势判断' && /预计/.test(studyPosInfo.body) && !studyPosInfo.panelHidden && !studyPosInfo.territoryHidden, 'empty position gets a real prediction', studyPosInfo);
  assert(studyPosInfo.territory.includes('轮到黑棋') && studyPosInfo.squares === 0 && studyPosInfo.pressed === 'true', 'empty position suppresses spurious marks', studyPosInfo);
  assert(/KataGo · [1-9][0-9]* 次搜索/.test(studyPosInfo.note), 'empty position shows actual visits', studyPosInfo.note);
  assert(studyPosInfo.panelClass === 'analysis-panel study-analysis-panel' && studyPosInfo.extraButtons === 0 && studyPosInfo.tables === 0 && studyPosInfo.estimateMode === false && studyPosInfo.closeVisible, 'rev6: 旧版复盘形势判断小窗已恢复（仅 ×；无 olive 主题/表格/自动判断/数子模式/设置按钮）', { cls: studyPosInfo.panelClass, extraButtons: studyPosInfo.extraButtons, tables: studyPosInfo.tables });
  assert(/radial-gradient/.test(studyPosInfo.panelBg) && !/126, 129, 107/.test(studyPosInfo.panelBg) && !/126, 129, 107/.test(studyPosInfo.headerBg), 'rev6: 旧版宣纸配色/标题栏恢复（非橄榄绿）', { bg: studyPosInfo.panelBg, head: studyPosInfo.headerBg });
  assert(studyPosInfo.panelPosition === 'fixed' && studyPosInfo.board.w === boardBeforeAnalysis.w && studyPosInfo.board.h === boardBeforeAnalysis.h && Math.abs(studyPosInfo.board.w - studyPosInfo.board.h) <= 2, 'rev6: 旧版悬浮小窗不挤压棋盘', { position: studyPosInfo.panelPosition, before: boardBeforeAnalysis, after: studyPosInfo.board });
  await screenshot('review-position-empty');
  // v0.7.2：再次点击同一个按钮即关闭（无需找 × 或 ESC）。
  await click('#btn-review-position');
  await waitFor("(() => { const p = document.querySelector('#review-analysis-panel'); const t = document.querySelector('#review-analysis-territory'); return !!p && p.hidden && !!t && t.hidden && document.querySelectorAll('#review-board .review-estimate-square').length === 0; })()", 4000, 'study position toggle closes window');
  const posToggledClosed = await run("({ hidden: document.querySelector('#review-analysis-panel')?.hidden, squares: document.querySelectorAll('#review-board .review-estimate-square').length, pressed: document.querySelector('#btn-review-position')?.getAttribute('aria-pressed') || '' })");
  assert(posToggledClosed.hidden === true && posToggledClosed.squares === 0 && posToggledClosed.pressed === 'false', 'v0.7.2 clicking the active 形势判断 button again closes the window and clears estimate squares', posToggledClosed);
  await click('#btn-review-position');
  await waitFor("document.querySelector('#review-analysis-territory').textContent.includes('已计贴目')", 20000, 'study position reopens after toggle close');
  const studyDragInfo = await run(`(() => {
    const panel = document.querySelector('#review-analysis-panel'); const head = panel.querySelector('.analysis-head');
    const before = panel.getBoundingClientRect(); const r = head.getBoundingClientRect();
    const opts = (x, y) => ({ bubbles: true, clientX: x, clientY: y, button: 0, pointerId: 12, pointerType: 'mouse' });
    head.dispatchEvent(new PointerEvent('pointerdown', opts(r.left + 20, r.top + 10)));
    head.dispatchEvent(new PointerEvent('pointermove', opts(r.left + 40, r.top + 60)));
    head.dispatchEvent(new PointerEvent('pointerup', opts(r.left + 40, r.top + 60)));
    const after = panel.getBoundingClientRect();
    return { dx: Math.round(after.left - before.left), dy: Math.round(after.top - before.top) };
  })()`);
  assert(studyDragInfo.dx !== 0 || studyDragInfo.dy !== 0, 'rev6: 旧小窗可由标题栏拖动（恢复原界面行为）', studyDragInfo);
  await screenshot('review-position');
  await click('#review-analysis-close');
  await waitFor("(() => { const p = document.querySelector('#review-analysis-panel'); const t = document.querySelector('#review-analysis-territory'); return !!p && p.hidden && !!t && t.hidden && document.querySelectorAll('#review-board .review-estimate-square').length === 0; })()", 4000, 'study analysis window closes');
  const posClosed = await run("({ hidden: document.querySelector('#review-analysis-panel')?.hidden, squares: document.querySelectorAll('#review-board .review-estimate-square').length, territoryHidden: document.querySelector('#review-analysis-territory')?.hidden })");
  assert(posClosed.hidden === true && posClosed.squares === 0 && posClosed.territoryHidden === true, 'rev6: 旧 × 关闭后隐藏小窗并清除实心方块', posClosed);
  await click('#btn-review-situation');
  await waitFor(`(() => { const p = document.querySelector('#review-analysis-panel'); const b = document.querySelector('#review-analysis-body'); const t = document.querySelector('#review-analysis-territory'); return !!p && !p.hidden && !!b && /黑棋胜率\\s*\\d+%/.test(b.textContent || '') && /白棋胜率\\s*\\d+%/.test(b.textContent || '') && !/正在判断/.test(b.textContent || '') && !!t && t.hidden; })()`, 45000, 'study situation analysis completes');
  const studySitInfo = await run("({ body: (document.querySelector('#review-analysis-body')?.textContent || '').trim(), territoryHidden: document.querySelector('#review-analysis-territory')?.hidden, squares: document.querySelectorAll('#review-board .review-estimate-square').length, panelHidden: document.querySelector('#review-analysis-panel')?.hidden, title: (document.querySelector('#review-analysis-title')?.textContent || '').trim(), panelClass: document.querySelector('#review-analysis-panel')?.className || '', extraButtons: [...document.querySelectorAll('#review-analysis-panel button')].filter((b) => b.id !== 'review-analysis-close').length })");
  assert(studySitInfo.panelHidden === false && /黑棋胜率\s*\d+%/.test(studySitInfo.body) && /白棋胜率\s*\d+%/.test(studySitInfo.body) && studySitInfo.territoryHidden === true && studySitInfo.squares === 0 && studySitInfo.panelClass === 'analysis-panel study-analysis-panel' && studySitInfo.extraButtons === 0 && studySitInfo.title === '局势判断', 'rev6: 局势判断仍为旧小窗，只显示双方胜率，无形势判断表格/方块/新增按钮', studySitInfo);
  await screenshot('review-situation');
  await run("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true");
  await waitFor("document.querySelector('#review-analysis-panel').hidden === true", 3000, 'Escape closes study analysis');
  assert(true, 'Escape closes the study analysis window');

  const review0 = await run(`(() => {
    const markers = [...document.querySelectorAll('#review-board .review-candidate')].map(el => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return { rank: el.dataset.rank, move: el.dataset.move, winrate: el.dataset.winrate, visits: el.dataset.visits, text: (el.textContent || '').trim(), bg: cs.backgroundColor, borderRadius: cs.borderRadius, w: Math.round(r.width), h: Math.round(r.height), x: el.dataset.x, y: el.dataset.y }; });
    const rows = [...document.querySelectorAll('#review-candidates .review-candidate-row')].map(el => ({ rank: el.dataset.rank, move: el.dataset.move, winrate: Number(el.dataset.winrate), visits: Number(el.dataset.visits), text: (el.innerText || '').replace(/\\s+/g, ' ').trim(), dotBg: getComputedStyle(el.querySelector('.review-cand-dot')).backgroundColor }));
    const columns = [...document.querySelectorAll('#review-candidates')].length ? [...document.querySelectorAll('.review-cand-columns span')].map(el => (el.textContent || '').trim()).filter(Boolean) : [];
    return { markers, rows, columns, candTotal: document.querySelector('#review-cand-total')?.textContent || '', black: document.querySelector('#review-winrate-black')?.textContent || '', white: document.querySelector('#review-winrate-white')?.textContent || '', status: document.querySelector('#review-eval-status')?.textContent || '', lead: document.querySelector('#review-eval-lead')?.textContent || '', meta: document.querySelector('#review-eval-meta')?.textContent || '', moveInfo: document.querySelector('#review-move-info')?.textContent || '', points: document.querySelectorAll('#review-board .review-point').length, boardSize: document.querySelector('#review-board')?.dataset.size || '', bgBar: document.querySelector('#review-winrate-fill-black')?.style.width || '' };
  })()`);
  log('review empty 19:', JSON.stringify({ black: review0.black, white: review0.white, markers: review0.markers.map(m => ({ rank: m.rank, move: m.move, bg: m.bg })), rows: review0.rows.length }));
  const bp0 = Number((review0.black.match(/(\d+)%/) || [])[1]); const wp0 = Number((review0.white.match(/(\d+)%/) || [])[1]);
  assert(review0.boardSize === '19' && review0.points === 361 && review0.markers.length >= 2 && review0.markers.length <= 5 && review0.rows.length === review0.markers.length, '19路 review board shows 1..5 KataGo candidate moves', { markers: review0.markers.length, rows: review0.rows.length });
  assert(review0.markers.every((m) => /^rgba\(26, 102, 138,/.test(m.bg)), 'candidate markers use the candidate colour scale on the board', review0.markers.map(m => m.bg));
  assert(review0.markers.every((m) => Number.isFinite(Number(m.winrate)) && Number(m.winrate) > 0 && Number(m.winrate) < 1) && review0.rows.every((r) => /%/.test(r.text) && /次/.test(r.text) && r.move && r.visits > 0), 'candidate list shows coordinates, winrate and calculation count', review0.rows);
  assert(review0.columns.join('|') === '落点|胜率|计算次数' && !/序号|优先级/.test(review0.columns.join('|')), 'candidate table replaces priority/rank column with winrate and calculation count', review0.columns);
  assert(review0.markers.every((m) => /^\d+%$/.test(m.text) && Number(m.visits) > 0), 'board candidate markers show each point winrate percentage (not priority rank)', review0.markers.map(m => ({ move: m.move, text: m.text, visits: m.visits })));
  assert(review0.markers.every((m) => m.borderRadius === '50%' && Math.abs(m.w - m.h) <= 1 && m.w >= 26), 'v0.7.2 review revision 2: review candidate markers stay circular (not pill-shaped) while showing winrate', review0.markers.map(m => ({ move: m.move, radius: m.borderRadius, w: m.w, h: m.h })));
  const rowWrs = review0.rows.map((r) => r.winrate);
  assert(rowWrs.every((v, i) => i === 0 || rowWrs[i - 1] >= v), 'candidate rows are sorted by winrate, not priority', rowWrs);
  const totalCand = Number((review0.candTotal.match(/总计算\s*(\d+)/) || [])[1]);
  const totalMeta = Number((review0.meta.match(/总计算\s*(\d+)/) || [])[1]);
  assert(totalCand > 0 && totalCand === totalMeta && review0.rows.every((r) => r.visits > 0 && r.visits <= totalCand), 'review shows total calculation count next to candidates and in the eval meta', { total: review0.candTotal, meta: review0.meta, visits: review0.rows.map((r) => r.visits) });
  assert(Number.isFinite(bp0) && Number.isFinite(wp0) && bp0 + wp0 === 100 && review0.black.includes('黑') && review0.white.includes('白') && /%/.test(review0.status) === false && review0.status === '分析完成', 'review shows live black/white winrate percentages adding up to 100%', { black: review0.black, white: review0.white, status: review0.status });
  assert(/第 0 \/ 0 手/.test(review0.moveInfo) && review0.lead.length > 0 && /行棋/.test(review0.meta) && /计算/.test(review0.meta), 'review header shows move index, lead, side to move and calculation count');
  await screenshot('review-empty-19');

  const reviewPoint = (x, y) => run(`(() => { const p = document.querySelector('#review-board .review-point[data-x="${x}"][data-y="${y}"]'); if (!p) throw new Error('missing review point'); p.click(); return true; })()`);
  const reviewReady = (moveText) => waitFor(`(() => { const b = document.querySelector('#review-board'); const st = document.querySelector('#review-eval-status'); const wr = document.querySelector('#review-winrate-black'); return b && (document.querySelector('#review-move-info')?.textContent || '') === ${jsString(moveText)} && st && st.textContent === '分析完成' && wr && /%/.test(wr.textContent) && !/--/.test(wr.textContent) && document.querySelectorAll('#review-board .review-candidate').length >= 2; })()`, 30000, 'review analyzed at ' + moveText);
  await reviewPoint(3, 3);
  await reviewReady('第 1 / 1 手');
  const rev1 = await run("({ black: document.querySelector('#review-winrate-black')?.textContent || '', markers: document.querySelectorAll('#review-board .review-candidate').length, rows: document.querySelectorAll('#review-candidates .review-candidate-row').length, stones: document.querySelectorAll('#review-board .review-point.has-stone').length, bstones: document.querySelectorAll('#review-board .review-stone--b').length, wstones: document.querySelectorAll('#review-board .review-stone--w').length })");
  assert(rev1.stones === 1 && rev1.bstones === 1 && rev1.wstones === 0 && rev1.markers >= 2 && rev1.rows === rev1.markers && /%/.test(rev1.black), 'self-play move is placed on review board and candidates/winrate refresh', rev1);
  // 单黑子轮白，检查真实归属倾向和贴目说明。
  await click('#btn-review-position');
  await waitFor(`(() => { const p = document.querySelector('#review-analysis-panel'); const b = document.querySelector('#review-analysis-body'); return !!p && !p.hidden && !!b && !/正在判断/.test(b.textContent || '') && /预计/.test(b.textContent); })()`, 30000, 'KataGo finishes review position judgment');
  await wait(250);
  const oneStoneOwn = await run(`(() => {
    const squares = [...document.querySelectorAll('#review-board .review-estimate-square')].map((el) => {
      const pt = el.closest('.review-point'); const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      return { cls: el.className, x: Number(pt?.dataset.x), y: Number(pt?.dataset.y), side: /--b/.test(el.className) ? 'b' : 'w', w: Math.round(r.width), h: Math.round(r.height), radius: cs.borderRadius, opacity: cs.opacity, bg: cs.backgroundColor };
    });
    const p = document.querySelector('#review-analysis-panel');
    return { squares, stoneCount: document.querySelectorAll('#review-board .review-point.has-stone').length, body: (document.querySelector('#review-analysis-body')?.textContent || '').trim(), territory: (document.querySelector('#review-analysis-territory')?.textContent || '').trim(), note: (document.querySelector('#review-analysis-note')?.textContent || '').trim(), panelClass: p?.className || '', extraButtons: p ? [...p.querySelectorAll('button')].filter((b) => b.id !== 'review-analysis-close').length : -1, tables: p ? p.querySelectorAll('table').length : -1, territoryHidden: document.querySelector('#review-analysis-territory')?.hidden === true, closeVisible: (() => { const c = document.querySelector('#review-analysis-close'); return !!c && c.getClientRects().length > 0; })() };
  })()`);
  log('study one-stone estimate:', JSON.stringify({ body: oneStoneOwn.body, territory: oneStoneOwn.territory, squares: oneStoneOwn.squares.length, panelClass: oneStoneOwn.panelClass, extraButtons: oneStoneOwn.extraButtons }));
  assert(oneStoneOwn.stoneCount === 1 && /预计/.test(oneStoneOwn.body) && oneStoneOwn.squares.length > 0, 'one stone gets a prediction and ownership', oneStoneOwn.body);
  assert(oneStoneOwn.territory.includes('轮到白棋') && !oneStoneOwn.territoryHidden, 'review tracks White to play', oneStoneOwn.territory);
  assert(oneStoneOwn.panelClass === 'analysis-panel study-analysis-panel' && oneStoneOwn.extraButtons === 0 && oneStoneOwn.tables === 0 && oneStoneOwn.closeVisible, 'rev6 one-stone: 旧版复盘小窗（仅 ×，无新按钮/表格）', { cls: oneStoneOwn.panelClass, buttons: oneStoneOwn.extraButtons });
  assert(/KataGo · [1-9][0-9]* 次搜索/.test(oneStoneOwn.note), 'one-stone result comes from KataGo', oneStoneOwn.note);
  assert(oneStoneOwn.territory.includes('已计贴目 7.5 目'), 'review score includes actual komi');
  await screenshot('review-position-ownership');
  await reviewPoint(15, 15);
  await waitFor("document.querySelector('#review-analysis-territory').textContent.includes('轮到黑棋')", 18000, 'review position updates after white move');
  assert(await run("!document.querySelector('#review-analysis-panel').hidden"), 'review auto-refresh keeps panel open');
  await click('#btn-review-position');
  await waitFor("document.querySelector('#review-analysis-panel').hidden === true", 4000, 'study one-stone position toggle closes');
  assert(true, 'v0.7.2 clicking active 形势判断 button again closes the estimate window on a non-empty board');
  await reviewReady('第 2 / 2 手');
  const rev2 = await run("({ stones: document.querySelectorAll('#review-board .review-point.has-stone').length, b: document.querySelectorAll('#review-board .review-stone--b').length, w: document.querySelectorAll('#review-board .review-stone--w').length, bg: [...document.querySelectorAll('#review-board .review-candidate')].map(e => getComputedStyle(e).backgroundColor) })");
  assert(rev2.stones === 2 && rev2.b === 1 && rev2.w === 1, 'second self-play move alternates colour', rev2);
  // v0.7.2：复盘棋盘滚轮切手——向上滚=上一手，向下滚=下一手。
  await run(`(() => { const b = document.querySelector('#review-board'); const r = b.getBoundingClientRect(); b.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, deltaX: 0, bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); return true; })()`);
  await waitFor("document.querySelector('#review-move-info')?.textContent === '第 1 / 2 手' && document.querySelectorAll('#review-board .review-point.has-stone').length === 1", 3000, 'v0.7.2 mouse wheel up in review goes to previous move');
  await wait(220);
  await run(`(() => { const b = document.querySelector('#review-board'); const r = b.getBoundingClientRect(); b.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, deltaX: 0, bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); return true; })()`);
  await waitFor("document.querySelector('#review-move-info')?.textContent === '第 2 / 2 手' && document.querySelectorAll('#review-board .review-point.has-stone').length === 2", 3000, 'v0.7.2 mouse wheel down in review goes to next move');
  assert(true, 'v0.7.2 mouse wheel over the review board switches previous/next move');
  await click('#btn-review-undo');
  await reviewReady('第 1 / 1 手');
  assert((await run("document.querySelectorAll('#review-board .review-point.has-stone').length")) === 1, '撤销一手 removes the last self-play move');
  await click('#btn-review-prev');
  await reviewReady('第 0 / 1 手');
  assert((await run("document.querySelectorAll('#review-board .review-point.has-stone').length")) === 0, '上一手 navigates back to the empty position');
  await click('#btn-review-next');
  await reviewReady('第 1 / 1 手');
  assert((await run("document.querySelectorAll('#review-board .review-point.has-stone').length")) === 1, '下一手 returns to the first move');
  await screenshot('review-selfplay');

  // 保存当前 19 路复盘（1 手自下子）到我的棋谱，验证主题、昵称同步写入
  await click('#btn-review-save');
  await waitFor(visible('#review-save-modal'), 3000, 'review save modal visible');
  await run("(() => { const el = document.querySelector('#review-save-name'); if (!el) throw new Error('missing review-save-name'); el.value = '复盘测试棋谱'; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
  await click('#btn-review-save-confirm');
  await waitFor(`(() => { const m = document.querySelector('#review-save-modal'); const st = document.querySelector('#review-save-state'); return m && m.hidden && st && (st.textContent || '').includes('已保存'); })()`, 5000, 'review record saved');
  let recs = await run("window.dafeiyu.listRecords()");
  assert(Array.isArray(recs) && recs.length === 4 && recs[0].name === '复盘测试棋谱' && recs[0].source === 'review' && recs[0].boardSize === 19 && Array.isArray(recs[0].initialStones) && recs[0].initialStones.length === 0 && Array.isArray(recs[0].moves) && recs[0].moves.length === 1 && recs[0].blackName === '阿飞' && recs[0].whiteName === '鱼鱼', '复盘 saved record stores name, source, size, moves and nicknames', { count: recs && recs.length, first: recs && recs[0] && { name: recs[0].name, source: recs[0].source, size: recs[0].boardSize, moves: recs[0].moves && recs[0].moves.length, blackName: recs[0].blackName, whiteName: recs[0].whiteName } });
  await screenshot('review-saved');
  await click('#btn-review-back');
  await waitFor(visible('#study-menu-view'), 3000, 'review back returns to study menu');
  await click('#btn-study-back');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'title' && s.titleView === 'landing' && (${visible('#screen-title')}) && (${visible('#title-landing')}) && document.querySelector('#study-root').hidden; })()`, 5000, 'study back returns to landing');
  assert(true, '复盘 back → menu → home works');

  // 17. 我的棋谱：列表、点开进复盘、导入外部 SGF、删除
  await click('#btn-landing-records');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'study' && (${visible('#study-records-view')}) && document.querySelectorAll('#records-list .record-item').length >= 3; })()`, 7000, 'records view opens with saved games and review records');
  const recordsView = await run(`(() => ({
    title: (document.querySelector('.study-topbar-title')?.textContent || '').trim(),
    items: [...document.querySelectorAll('#records-list .record-item')].map(el => ({ id: el.dataset.recordId, name: (el.querySelector('.record-name')?.textContent || '').trim(), tag: (el.querySelector('.record-tag')?.textContent || '').trim(), meta: (el.querySelector('.record-meta')?.innerText || '').replace(/\\s+/g, ' ').trim() })),
    back: !!document.querySelector('#btn-records-back') && document.querySelector('#btn-records-back').getClientRects().length > 0,
    importVisible: (${visible('#btn-records-import')})
  }))()`);
  log('records view:', JSON.stringify({ title: recordsView.title, items: recordsView.items.map(i => ({ name: i.name, tag: i.tag })) }));
  assert(recordsView.title === '我的棋谱' && recordsView.back && recordsView.importVisible, '我的棋谱 page shows title, back and 导入外部棋谱');
  assert(recordsView.items.length === 4 && recordsView.items[0].name === '复盘测试棋谱' && recordsView.items[0].tag === '复盘' && recordsView.items.some(i => i.tag === '对局'), '我的棋谱 lists game records and saved review records with source tags', recordsView.items);
  await screenshot('records-list');

  await click('#records-list .record-item');
  await waitFor(`(() => { const b = document.querySelector('#review-board'); return (${visible('#study-review-view')}) && (document.querySelector('#review-record-name')?.textContent || '').includes('复盘测试棋谱') && b && b.dataset.size === '19' && b.dataset.theme === 'woodstone' && document.querySelectorAll('#review-board .review-point').length === 361 && document.querySelectorAll('#review-board .study-brd-grid line').length >= 38 && (document.querySelector('#review-move-info')?.textContent || '') === '第 1 / 1 手' && (document.querySelector('#review-eval-status')?.textContent || '') === '分析完成' && document.querySelectorAll('#review-board .review-point.has-stone').length === 1; })()`, 35000, 'clicking a record opens it in themed review');
  assert(true, 'clicking a saved record opens the review page with its moves');
  await screenshot('review-from-records');

  // 从「我的棋谱」打开旧记录 → 再摆一手 → 再次保存：应更新原记录而非新增重复条目。
  const beforeResave = await run("window.dafeiyu.listRecords()");
  const resaveTarget = beforeResave.find((r) => r.name === '复盘测试棋谱');
  await reviewPoint(15, 15);
  await waitFor(`(() => (document.querySelector('#review-move-info')?.textContent || '') === '第 2 / 2 手' && document.querySelectorAll('#review-board .review-point.has-stone').length === 2)()`, 5000, 'opened record accepts an additional review move');
  await click('#btn-review-save');
  await waitFor(visible('#review-save-modal'), 3000, 'resave modal opens for edited saved record');
  const resavePrefill = await run("document.querySelector('#review-save-name')?.value || ''");
  await click('#btn-review-save-confirm');
  await waitFor(`(() => { const m = document.querySelector('#review-save-modal'); const st = document.querySelector('#review-save-state'); return m && m.hidden && st && (st.textContent || '').includes('已保存'); })()`, 5000, 'edited record saved');
  const afterResave = await run("window.dafeiyu.listRecords()");
  const resavedRecord = afterResave.find((r) => r.id === resaveTarget.id);
  assert(
    resavePrefill === '复盘测试棋谱' &&
      Array.isArray(afterResave) && afterResave.length === beforeResave.length &&
      new Set(afterResave.map((r) => r.id)).size === afterResave.length &&
      !!resavedRecord && resavedRecord.moves.length === 2 &&
      resavedRecord.source === 'review' && resavedRecord.blackName === '阿飞' && resavedRecord.whiteName === '鱼鱼',
    're-saving an edited record from 我的棋谱 updates the same entry instead of creating a duplicate',
    { before: beforeResave.length, after: afterResave.map((r) => ({ id: r.id, name: r.name, moves: (r.moves || []).length })), prefill: resavePrefill }
  );

  await click('#btn-review-back');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'study' && (${visible('#study-records-view')}) && document.querySelectorAll('#records-list .record-item').length === 4; })()`, 5000, 'review back from records returns to records list');
  assert(true, 'review opened from 我的棋谱 returns to the list');

  const sgfExternal = '(;GM[1]FF[4]CA[UTF-8]SZ[9]KM[7.5]GN[外部导入测试];B[ee];W[cc];B[gg])';
  await importSgf('#records-sgf-input', 'external-test.sgf', sgfExternal);
  await waitFor(`(() => { const st = document.querySelector('#records-status'); return document.querySelectorAll('#records-list .record-item').length === 5 && st && (st.textContent || '').includes('已导入'); })()`, 7000, 'external SGF imported from records page');
  recs = await run("window.dafeiyu.listRecords()");
  assert(recs.length === 5 && recs[0].name.includes('外部导入测试') && recs[0].source === 'import' && recs[0].boardSize === 9 && recs[0].moves.length === 3, 'records page import stores the external SGF into 我的棋谱', { count: recs.length, first: recs[0] && { name: recs[0].name, size: recs[0].boardSize } });
  const firstRecordAfterImport = await run("({ name: (document.querySelector('#records-list .record-item .record-name')?.textContent || '').trim(), tag: (document.querySelector('#records-list .record-item .record-tag')?.textContent || '').trim() })");
  assert(firstRecordAfterImport.name.includes('外部导入测试') && firstRecordAfterImport.tag === '导入', 'newly imported record appears at the top of the list', firstRecordAfterImport);
  await click('#records-list .record-item .record-delete');
  await waitFor("(() => (document.querySelector('#records-list .record-item .record-delete')?.textContent || '') === '确认删除')()", 3000, 'record delete asks for a second click');
  await click('#records-list .record-item .record-delete');
  await waitFor(`(() => { const items = document.querySelectorAll('#records-list .record-item').length; const st = document.querySelector('#records-status'); return items === 4 && st && /已删除/.test(st.textContent || ''); })()`, 7000, 'record deleted after confirmation');
  recs = await run("window.dafeiyu.listRecords()");
  assert(recs.length === 4 && !recs.some(r => String(r.name).includes('外部导入测试')), 'deleting a record removes it from 我的棋谱');

  // 验证 9 路黑白两侧归属、颜色方向和标记层级。
  let settledMoves = '';
  for (let x = 0; x < 9; x++) settledMoves += ';B[' + String.fromCharCode(97 + x) + 'a];W[' + String.fromCharCode(97 + x) + 'i]';
  for (let x = 0; x < 9; x++) settledMoves += ';B[' + String.fromCharCode(97 + x) + 'b];W[' + String.fromCharCode(97 + x) + 'h]';
  const settledSgf = '(;GM[1]FF[4]CA[UTF-8]SZ[9]KM[7.5]GN[满盘形势判断测试]' + settledMoves + ')';
  await importSgf('#records-sgf-input', 'settled-estimate.sgf', settledSgf);
  await waitFor(`(() => { const st = document.querySelector('#records-status'); return document.querySelectorAll('#records-list .record-item').length === 5 && st && (st.textContent || '').includes('已导入'); })()`, 7000, 'settled 9x9 fixture imported');
  await click('#records-list .record-item');
  await waitFor(`(() => { const b = document.querySelector('#review-board'); return (${visible('#study-review-view')}) && b && b.dataset.size === '9' && document.querySelectorAll('#review-board .review-point.has-stone').length === 36 && document.querySelectorAll('#review-board .review-point').length === 81; })()`, 35000, 'settled 9x9 fixture opens in review');
  await click('#btn-review-position');
  await waitFor(`(() => { const p = document.querySelector('#review-analysis-panel'); const b = document.querySelector('#review-analysis-body'); return !!p && !p.hidden && !!b && /预计/.test(b.textContent); })()`, 30000, 'KataGo finishes review position judgment');
  await wait(300);
  const settledInfo = await run(`(() => {
    const sqs = [...document.querySelectorAll('#review-board .review-estimate-square')];
    const s0 = sqs[0]; const cs0 = s0 ? getComputedStyle(s0) : null; const r0 = s0 ? s0.getBoundingClientRect() : null;
    const cand = document.querySelector('#review-board .review-candidate'); const ccs = cand ? getComputedStyle(cand) : null;
    const p = document.querySelector('#review-analysis-panel');
    return { lead: (document.querySelector('#review-analysis-body')?.textContent || '').trim(), territory: (document.querySelector('#review-analysis-territory')?.textContent || '').trim(), squares: sqs.length, blackSquares: sqs.filter((e) => /--b/.test(e.className)).length, whiteSquares: sqs.filter((e) => /--w/.test(e.className)).length, panelClass: p?.className || '', extraButtons: p ? [...p.querySelectorAll('button')].filter((b) => b.id !== 'review-analysis-close').length : -1, tables: p ? p.querySelectorAll('table').length : -1,
      sample: s0 ? { w: Math.round(r0.width), h: Math.round(r0.height), radius: cs0.borderRadius, opacity: cs0.opacity, bg: cs0.backgroundColor, z: cs0.zIndex } : null,
      stoneZ: getComputedStyle(document.querySelector('#review-board .review-stone')).zIndex, candidateZ: ccs ? ccs.zIndex : null, layout: sqs.map((e) => { const pt = e.closest('.review-point'); return { x: Number(pt?.dataset.x), y: Number(pt?.dataset.y), stone: !!pt?.querySelector('.review-stone'), side: /--b/.test(e.className) ? 'b' : 'w' }; }) };
  })()`);
  log('settled 9x9 estimate:', JSON.stringify({ lead: settledInfo.lead, territory: settledInfo.territory, squares: settledInfo.squares, blackSquares: settledInfo.blackSquares, whiteSquares: settledInfo.whiteSquares, panelClass: settledInfo.panelClass, extraButtons: settledInfo.extraButtons, sample: settledInfo.sample, z: { stone: settledInfo.stoneZ, square: settledInfo.sample?.z, candidate: settledInfo.candidateZ } }));
  assert(/预计/.test(settledInfo.lead) && settledInfo.territory.includes('已计贴目 7.5 目') &&
    settledInfo.panelClass === 'analysis-panel study-analysis-panel' && !settledInfo.extraButtons && !settledInfo.tables,
    'settled board shows engine score in the paper window', settledInfo);
  assert(settledInfo.blackSquares > 0 && settledInfo.whiteSquares > 0 && Number(settledInfo.sample.opacity) > 0 &&
    settledInfo.layout.some(p => p.side === 'b' && p.y === 2) && settledInfo.layout.some(p => p.side === 'w' && p.y === 6),
    'black ownership at the top, white ownership at the bottom', settledInfo.layout);
  assert(Number(settledInfo.sample.z) > Number(settledInfo.stoneZ) && (settledInfo.candidateZ === null || Number(settledInfo.candidateZ) > Number(settledInfo.sample.z)), 'solid squares draw above stones and below the round candidate markers (z-index)', { stone: settledInfo.stoneZ, square: settledInfo.sample.z, candidate: settledInfo.candidateZ });
  assert(settledInfo.layout.every((p) => p.x >= 0 && p.x < 9 && p.y >= 0 && p.y < 9 && (p.side === 'b' || p.side === 'w')), 'every solid square sits on a valid 9x9 board point');
  await screenshot('review-position-territory-squares');
  await click('#btn-review-position');
  await waitFor("document.querySelector('#review-analysis-panel').hidden === true && document.querySelectorAll('#review-board .review-estimate-square').length === 0", 4000, 'settled estimate closes and clears squares');
  await click('#global');
  await waitFor("!document.querySelector('#pause').hidden",5000,'analysis starts');
  await click('#pause');
  assert(await run("document.querySelector('#pause').textContent==='继续'"),'pause background review');
  await click('#cancel');
  assert(await run("document.querySelector('#work').hidden"),'cancel pending review');
  await click('#global');
  await waitFor("!document.querySelector('#pause').hidden",5000,'restart');
  await click('#pause'); await click('#pause');
  await waitFor("!document.querySelector('#report').hidden",60000,'36 moves processed');
  assert(await run("document.querySelectorAll('#moves-list button').length===36"),'all moves graded');
  await click('#axis');
  await run("document.querySelector('#trend').dispatchEvent(new MouseEvent('click',{clientX:document.querySelector('#trend').getBoundingClientRect().left+document.querySelector('#trend').clientWidth/2}))");
  await waitFor("document.querySelector('#review-move-info').textContent.includes('18 / 36')",3000,'curve jump');
  await screenshot('smart-chart');
  await click('#report');
  assert(await run("document.querySelector('#fish-report').open && document.querySelector('#details').textContent.includes('均损')"),'report generated');
  await screenshot('smart-report');
  await click('#report-close');
  await click('#compare');
  assert(await run("document.querySelectorAll('#branches option').length===2 && !!document.querySelector('.pv-num')"),'AI / real branches numbered');
  assert(await run("document.querySelectorAll('.pv-num').length===1"),'recommendation starts at same position as actual move');
  await screenshot('smart-pv');
  await click('#rewind');await click('#pv-pass');
  await click('#leave');
  assert(await run("!document.querySelector('.pv-num') && document.querySelectorAll('.review-stone').length===18"),'trial restores actual game');
  await click('#coach');
  await waitFor("document.querySelector('#quote').textContent.includes('黑胜率')",5000,'local coach');
  await screenshot('smart-coach');
  await click('#quiet');
  await click('#global');
  await waitFor("document.querySelector('#progress').textContent.includes('已读缓存')",6000,'cached analysis');
  assert(await run("document.querySelectorAll('#moves-list button').length===36"),'cache complete');
  await click('#btn-review-back');
  await waitFor(`(() => { const items = document.querySelectorAll('#records-list .record-item').length; return (${visible('#study-records-view')}) && items === 5; })()`, 5000, 'back to records list from settled review');
  await click('#records-list .record-item .record-delete');
  await waitFor("(() => (document.querySelector('#records-list .record-item .record-delete')?.textContent || '') === '确认删除')()", 3000, 'settled fixture delete asks confirmation');
  await click('#records-list .record-item .record-delete');
  await waitFor(`(() => { const items = document.querySelectorAll('#records-list .record-item').length; const st = document.querySelector('#records-status'); return items === 4 && st && /已删除/.test(st.textContent || ''); })()`, 7000, 'settled fixture removed');
  recs = await run("window.dafeiyu.listRecords()");
  assert(recs.length === 4 && !recs.some(r => String(r.name).includes('满盘形势判断测试')), 'settled estimate fixture cleaned up from 我的棋谱');
  await click('#btn-records-back');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'title' && s.titleView === 'landing' && (${visible('#title-landing')}) && document.querySelector('#study-root').hidden; })()`, 5000, 'records back returns to landing');
  assert(true, '我的棋谱 back returns home');

  // 18. 首页「与大肥鱼学棋」：15 节课可滚动列表；弱化退出/放大引导、答对自动下一步、可拖动随堂弹窗、无 Key 固定话术
  await click('#btn-landing-learn');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'learn' && (${visible('#learn-root')}) && (${visible('#learn-hub-view')}); })()`, 5000, 'learn hub opens from landing');
  const learnHub = await run(`(() => {
    const root = document.querySelector('#learn-root'); const courses = document.querySelector('#btn-learn-courses'); const puzzles = document.querySelector('#btn-learn-puzzles');
    const ccs = courses ? getComputedStyle(courses) : null; const pcs = puzzles ? getComputedStyle(puzzles) : null;
    const back = document.querySelector('#btn-learn-back');
    const backRect = back ? back.getBoundingClientRect() : null;
    const backHit = back && backRect ? document.elementFromPoint(backRect.left + backRect.width / 2, backRect.top + backRect.height / 2) : null;
    return {
      title: (root?.querySelector('.study-hero-title')?.textContent || '').trim(),
      courseText: (courses?.textContent || '').replace(/\\s+/g, ' ').trim(), puzzleText: (puzzles?.textContent || '').replace(/\\s+/g, ' ').trim(),
      courseColor: ccs ? ccs.color : '', puzzleColor: pcs ? pcs.color : '', puzzleCursor: pcs ? pcs.cursor : '',
      puzzlesDisabled: !!puzzles && puzzles.disabled === true, puzzlesAria: puzzles?.getAttribute('aria-disabled') || '',
      back: !!back && back.getClientRects().length > 0, backTop: backRect ? Math.round(backRect.top) : 0,
      backHittable: !!(backHit && backHit.closest('#btn-learn-back')),
      brandHidden: getComputedStyle(document.querySelector('#app-titlebar .app-titlebar-brand')).display === 'none',
      entries: [...root.querySelectorAll('#learn-hub-view .study-menu-entry')].map(el => (el.textContent || '').replace(/\\s+/g, ' ').trim())
    };
  })()`);
  log('learn hub:', JSON.stringify(learnHub));
  assert(learnHub.title === '与大肥鱼学棋' && learnHub.entries.length === 2 && learnHub.entries[0] === '教程' && /死活题/.test(learnHub.entries[1]) && /教程/.test(learnHub.courseText), 'learn hub shows 教程 and 死活题 as two text entries', learnHub.entries);
  assert(!learnHub.puzzlesDisabled && learnHub.puzzlesAria !== 'true' && learnHub.puzzleCursor === 'pointer' && /本地题库/.test(learnHub.puzzleText), 'v0.7 死活题 is enabled with its local question-bank label', learnHub);
  assert(learnHub.back && learnHub.backTop >= 6 && learnHub.backHittable && learnHub.brandHidden, 'learn hub back button is near the top, hittable and the brand is hidden', { top: learnHub.backTop, hit: learnHub.backHittable });
  await screenshot('learn-hub');

  // 18a. v0.7.2 死活题：完整变化树 / 多手解题 / 多分支 / TR 错解 / 无答案题不调用 KataGo
  const puzzleById = (id) => tsumegoCatalog.puzzles.find((p) => p.id === id);
  const easy1 = puzzleById('ggg-easy-01');
  const easyMulti = puzzleById('ggg-easy-30');
  const qjzmTR = puzzleById('qjzm-a-02');
  const qjzmMulti = puzzleById('qjzm-1-3');
  const heartPuzzle = puzzleById('ggg-other-heart-go-problem');
  const firstQjzm = tsumegoCatalog.puzzles.find((p) => p.categoryId === 'qjzm');
  const hasCorrect = (n) => !!n.correct || (n.children || []).some(hasCorrect);
  const pointLabelOf = (pt) => 'ABCDEFGHJKLMNOPQRST'[pt[0]] + String(pt[1] + 1);
  const pointSel = (n) => `#puzzle-board .review-point[data-x="${n.x}"][data-y="${n.y}"]`;
  const lastPointExpr = "(() => { const el = document.querySelector('#puzzle-board .puzzle-last-point'); return el ? [Number(el.dataset.x), Number(el.dataset.y)] : null; })()";
  const answerPointsExpr = "[...document.querySelectorAll('#puzzle-board .puzzle-answer-point')].map(el => [Number(el.dataset.x), Number(el.dataset.y)])";
  const samePointSet = (a, b) => a.length === b.length && a.every((p) => b.some((q) => q[0] === p[0] && q[1] === p[1]));
  const simulateStones = (p, nodes) => {
    const g = new GoGame({ size: p.boardSize, komi: p.komi == null ? 7.5 : p.komi, rules: 'chinese', initialStones: p.stones.map((s) => ({ color: s.c, x: s.x, y: s.y })) });
    g.turn = p.turn;
    for (const n of nodes) {
      const r = n.pass ? g.pass() : g.play(n.x, n.y);
      if (!r || r.ok === false) throw new Error('simulateStones illegal at ' + JSON.stringify(n));
    }
    return g.board.reduce((sum, row) => sum + row.filter((v) => v !== 0).length, 0);
  };
  const boardStoneCount = () => run("document.querySelectorAll('#puzzle-board .review-point.has-stone').length");
  const puzzleBookTitles = { 'ggg-easy': 'GoGameGuru 分级·简单', 'qjzm': '棋经众妙·题面', 'qjzm-a': '棋经众妙·答案与错解', 'ggg-other': 'GoGameGuru 分级·其他专题' };
  // v0.7.2 审核修订：书内不再有全部分类侧栏；换书必须回书架再点另一册。每次进入书内都断言「只显示当前这一册」。
  const openPuzzleBook = async (bookId) => {
    if (await run("!!document.querySelector('.puzzle-main') && !document.querySelector('.puzzle-main').hidden")) {
      await click('#btn-puzzles-back');
      await waitFor(`(${visible('#puzzle-bookshelf')}) && document.querySelector('.puzzle-main')?.hidden === true`, 5000, 'back to bookshelf before opening another book');
    }
    await click(`#puzzle-bookshelf [data-book-id="${bookId}"]`);
    await waitFor(`(${visible('.puzzle-main')}) && document.querySelector('#puzzle-category-title')?.textContent === ${jsString(puzzleBookTitles[bookId] || '')} && document.querySelector('#puzzle-list .puzzle-item.is-active')`, 10000, 'book opens: ' + bookId);
    const isolated = await run("({ cats: !!document.querySelector('#puzzle-category-list'), cardsInBook: [...document.querySelectorAll('.puzzle-book-card')].filter(c => c.getClientRects().length > 0).length, shelfVisible: !!document.querySelector('#puzzle-bookshelf') && !document.querySelector('#puzzle-bookshelf').hidden, searchPlaceholder: document.querySelector('#puzzle-search')?.getAttribute('placeholder') || '', listCount: document.querySelectorAll('#puzzle-list [data-puzzle-id]').length })");
    assert(isolated.cats === false && isolated.cardsInBook === 0 && isolated.shelfVisible === false && /本册/.test(isolated.searchPlaceholder) && isolated.listCount >= 1, 'book view shows only the chosen book: no all-books sidebar/visible cards, list is current-book entries', { bookId, ...isolated });
    return true;
  };
  const searchAndSelectPuzzle = async (categoryId, id, answerType) => {
    await openPuzzleBook(categoryId);
    await waitFor(`document.querySelector('#puzzle-list .puzzle-item.is-active')?.getAttribute('data-puzzle-id') === ${jsString(id)}`, 6000, 'category ' + categoryId + ' active puzzle ' + id);
    const already = await run(`document.querySelector('#puzzle-list .puzzle-item.is-active')?.getAttribute('data-puzzle-id') === ${jsString(id)}`);
    if (!already) {
      await run(`(() => { const el = document.querySelector('#puzzle-search'); el.value = ${jsString(id)}; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
      await waitFor(`document.querySelectorAll('#puzzle-list [data-puzzle-id]').length === 1 && document.querySelector('#puzzle-list [data-puzzle-id="${id}"]')`, 4000, 'search filters to ' + id);
      await click(`#puzzle-list [data-puzzle-id="${id}"]`);
    }
    await waitFor(`document.querySelector('#puzzle-list .puzzle-item.is-active')?.getAttribute('data-puzzle-id') === ${jsString(id)} && document.querySelector('#puzzle-answer-badge')?.dataset.type === ${jsString(answerType)} && document.querySelector('#puzzle-progress-badge')?.textContent.includes('轮到你')`, 6000, 'puzzle ready ' + id);
  };

  const e1First = easy1.tree.find(hasCorrect);
  const e1Auto = e1First.children.find(hasCorrect);
  const e1Next = e1Auto.children.filter(hasCorrect);
  const emFirst = easyMulti.tree.filter(hasCorrect);
  const emOpp = emFirst[0].children.filter(hasCorrect);
  const trWrong = qjzmTR.tree.find((n) => n.tr);
  const trGood = qjzmTR.tree.find((n) => !n.tr);
  const trAuto = trGood.children[0];
  const trNext = trAuto.children[0];
  const refBranch = qjzmMulti.tree[1];
  const refPath = [refBranch, refBranch.children[0], refBranch.children[0].children[0], refBranch.children[0].children[0].children[0], refBranch.children[0].children[0].children[0].children[0]];
  assert(e1First && e1Auto && e1Next.length === 2 && easy1.answers.length === 1, 'fixture ggg-easy-01: one accepted first move, auto reply and two correct next moves');
  assert(emFirst.length === 2 && emOpp.length === 2, 'fixture ggg-easy-30: two correct first moves and two still-winning opponent replies');
  assert(qjzmTR.answers.length === 1 && trWrong && trGood && trNext.tr === undefined, 'fixture qjzm-a-02: TR wrong first move + unmarked multi-step reference path');
  assert(qjzmMulti.answers.length === 2 && refPath.length === 5 && refPath.every((n) => !n.tr), 'fixture qjzm-1-3: two accepted first moves and a 5-ply reference path');
  assert(heartPuzzle.answers.length === 0 && heartPuzzle.answerType === 'none', 'fixture heart-go: no answer, must stay preview-only');

  const previewGame = new GoGame({ size: easy1.boardSize, komi: easy1.komi == null ? 7.5 : easy1.komi, rules: 'chinese', initialStones: easy1.stones.map((s) => ({ color: s.c, x: s.x, y: s.y })) });
  previewGame.turn = easy1.turn;
  let wrongPoint = null;
  for (let y = 0; y < easy1.boardSize && !wrongPoint; y++) for (let x = 0; x < easy1.boardSize; x++) {
    if (previewGame.board[y][x] !== 0) continue;
    if (e1First.x === x && e1First.y === y) continue;
    if (!previewGame.whyIllegal(x, y)) { wrongPoint = [x, y]; break; }
  }
  assert(wrongPoint && wrongPoint[0] >= 0, 'fixture ggg-easy-01: a legal wrong point exists');

  await click('#btn-learn-puzzles');
  // v0.7.2：进入死活题先是书本封面书架，不再直接显示全部题目。
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'puzzles' && (${visible('#puzzle-root')}) && (${visible('#puzzle-bookshelf')}) && document.querySelectorAll('#puzzle-bookshelf .puzzle-book-card').length === 19 && document.querySelectorAll('#puzzle-bookshelf .puzzle-book-group').length === 4 && document.querySelector('#puzzle-total-total')?.textContent === '7258' && (${visible('#btn-puzzle-random')}); })()`, 30000, 'puzzle bookshelf loads: 19 book covers in 4 groups, 7258 questions total');
  await waitFor("document.querySelector('#puzzle-character-img')?.naturalWidth > 0", 15000, 'puzzle character data loads while bookshelf is visible');
  const shelfInfo = await run(`(() => {
    const cards = [...document.querySelectorAll('#puzzle-bookshelf .puzzle-book-card')];
    const firstCover = cards[0]?.querySelector('.puzzle-book-cover');
    return {
      books: cards.length, groups: document.querySelectorAll('#puzzle-bookshelf .puzzle-book-group').length,
      covers: cards.map(c => (c.querySelector('.puzzle-book-label')?.textContent || '').replace(/\\s+/g, ' ').trim()).filter(Boolean),
      coverBg: firstCover ? getComputedStyle(firstCover).backgroundImage : '',
      randomText: (document.querySelector('#btn-puzzle-random')?.textContent || '').replace(/\\s+/g, ' ').trim(),
      shelfVisible: (${visible('#puzzle-bookshelf')}), mainHidden: !!document.querySelector('.puzzle-main')?.hidden,
      listVisible: (${visible('#puzzle-list')}), boardVisible: (${visible('#puzzle-board')}),
      captions: document.querySelectorAll('.puzzle-book-caption').length,
      overlayInfo: cards.every(c => !!c.querySelector('.puzzle-book-count') && !!c.querySelector('.puzzle-book-kind')) && cards.every(c => !c.querySelector('.puzzle-book-caption')),
      total: document.querySelector('#puzzle-total-total')?.textContent || '',
    };
  })()`);
  assert(shelfInfo.books === 19 && shelfInfo.groups === 4 && shelfInfo.covers.length === 19 && shelfInfo.coverBg.includes('book-cover.png'), 'v0.7.2 bookshelf shows 19 book covers with titles from book-cover.png in 4 groups', { books: shelfInfo.books, groups: shelfInfo.groups, covers: shelfInfo.covers.slice(0, 5) });
  assert(shelfInfo.captions === 0 && shelfInfo.overlayInfo, 'v0.7.2 review revision: no duplicate title/caption line under book covers; question count/kind/solved are cover badges');
  assert(['棋经众妙', '官子谱', 'GoGameGuru', '赵治勋死活百科', 'SDK 基础死活'].every((t) => shelfInfo.covers.some((c) => c.includes(t))), 'book covers carry the corresponding tsumego-book titles', shelfInfo.covers);
  assert(/随机一题/.test(shelfInfo.randomText) && shelfInfo.shelfVisible && shelfInfo.mainHidden && !shelfInfo.listVisible && !shelfInfo.boardVisible && shelfInfo.total === '7258', 'v0.7.2 tsumego entry shows only the bookshelf + random button, not the all-question list', shelfInfo);
  await screenshot('puzzles-bookshelf');

  // 随机一题：进入一本有答案/参考变化的书并打开一道可判题；返回键先回书架。
  await click('#btn-puzzle-random');
  await waitFor(`(() => { const s = ${stateExpr}; const m = document.querySelector('.puzzle-main'); return s && s.screen === 'puzzles' && (${visible('.puzzle-main')}) && m && !m.hidden && document.querySelector('#puzzle-bookshelf')?.hidden && (document.querySelector('#puzzle-title')?.textContent || '').trim().length > 0 && document.querySelector('#puzzle-answer-badge')?.dataset.type && document.querySelector('#puzzle-answer-badge')?.dataset.type !== 'none' && document.querySelector('#puzzle-list .puzzle-item.is-active'); })()`, 10000, '随机一题 opens an answerable book puzzle');
  const randomInfo = await run(`({ title: document.querySelector('#puzzle-title')?.textContent || '', category: document.querySelector('#puzzle-category-title')?.textContent || '', badge: document.querySelector('#puzzle-answer-badge')?.dataset.type || '', badgeText: document.querySelector('#puzzle-answer-badge')?.textContent || '', points: document.querySelectorAll('#puzzle-board .review-point').length, active: document.querySelector('#puzzle-list .puzzle-item.is-active')?.getAttribute('data-puzzle-id') || '', backLabel: (document.querySelector('#btn-puzzles-back span')?.textContent || '').trim(), shelfHidden: !!document.querySelector('#puzzle-bookshelf')?.hidden, startTitle: /选择一道题开始/.test(document.querySelector('#puzzle-title')?.textContent || '') })`);
  assert(randomInfo.badge !== 'none' && randomInfo.badge && randomInfo.active && !randomInfo.startTitle && randomInfo.points >= 81 && randomInfo.shelfHidden && randomInfo.backLabel === '书架', 'v0.7.2 随机一题 picks a solvable/reference question and enters its book (not preview-only, not placeholder)', randomInfo);
  await screenshot('puzzles-random');
  await click('#btn-puzzles-back');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'puzzles' && (${visible('#puzzle-bookshelf')}) && document.querySelector('.puzzle-main')?.hidden && (document.querySelector('#btn-puzzles-back span')?.textContent || '').trim() === '返回'; })()`, 5000, 'book back button returns to bookshelf');
  assert(true, 'v0.7.2 from a book, the top-left back button returns to the bookshelf (not out to learn hub)');

  // 点开书：棋经众妙 → 书内第一题；随后沿用原来的 19 路/主题/角色检查。
  await openPuzzleBook('qjzm');
  await waitFor(`(() => document.querySelector('#puzzle-category-title')?.textContent === '棋经众妙·题面' && (document.querySelector('#puzzle-title')?.textContent || '').includes(${jsString(firstQjzm.title.split('·').slice(-1)[0])}) && document.querySelectorAll('#puzzle-board .review-point').length === 361 && document.querySelector('#puzzle-board')?.dataset.theme === 'woodstone' && document.querySelector('#puzzle-character-img')?.naturalWidth > 0)()`, 15000, 'clicking the 棋经众妙 book opens its questions and first puzzle');
  const puzzleInitial = await run(`(() => ({ title: document.querySelector('#puzzle-title')?.textContent || '', points: document.querySelectorAll('#puzzle-board .review-point').length, stones: document.querySelectorAll('#puzzle-board .review-point.has-stone').length, theme: document.querySelector('#puzzle-board')?.dataset.theme || '', grid: document.querySelectorAll('#puzzle-board .study-brd-grid line').length, charLoaded: document.querySelector('#puzzle-character-img')?.naturalWidth > 0, charVisible: document.querySelector('#puzzle-character-img')?.getClientRects().length > 0, speech: document.querySelector('#puzzle-speech-text')?.textContent || '', progress: document.querySelector('#puzzle-progress-badge')?.textContent || '', bg: document.querySelector('#puzzle-bg')?.getAttribute('src') || '', rail: (${visible('.puzzle-book-rail')}), railCols: getComputedStyle(document.querySelector('.puzzle-main')).gridTemplateColumns.split(' ').filter(Boolean).length, miniCover: !!document.querySelector('.puzzle-book-mini-cover') && (getComputedStyle(document.querySelector('.puzzle-book-mini-cover')).backgroundImage || '').includes('book-cover.png'), miniTitle: document.querySelector('#puzzle-book-mini-title')?.textContent || '', bookKind: document.querySelector('#puzzle-book-kind-label')?.textContent || '', progressText: document.querySelector('#puzzle-book-progress-text')?.textContent || '', listHead: document.querySelector('#puzzle-list-count')?.textContent || '', railHint: document.querySelector('.puzzle-rail-hint')?.textContent || '', description: document.querySelector('#puzzle-category-desc')?.textContent || '', searchPlaceholder: document.querySelector('#puzzle-search')?.getAttribute('placeholder') || '', listFirst: document.querySelector('#puzzle-list .puzzle-item-name')?.textContent || '', oldSidebar: !!document.querySelector('#puzzle-category-list, .puzzle-cats, .puzzle-browser') }))()`);
  assert(puzzleInitial.title.includes(firstQjzm.title.split('·').slice(-1)[0]) && puzzleInitial.points === 361 && puzzleInitial.stones === firstQjzm.stones.length && puzzleInitial.theme === 'woodstone' && puzzleInitial.grid >= 38, 'puzzle preview uses the same theme board, setup stones, and catalog first question', puzzleInitial);
  assert(puzzleInitial.charLoaded && puzzleInitial.charVisible && /轮到/.test(puzzleInitial.speech) && /轮到你 · 已走 0 手/.test(puzzleInitial.progress) && /backgrounds\//.test(puzzleInitial.bg), 'first multi-step puzzle opens with turn/progress instruction and 大肥鱼 beside the board', puzzleInitial);
  assert(puzzleInitial.rail && puzzleInitial.railCols === 2 && puzzleInitial.miniCover && puzzleInitial.miniTitle.includes('棋经众妙') && puzzleInitial.bookKind === '含题面' && /已解 0 \/ 520/.test(puzzleInitial.progressText) && /共 520 题/.test(puzzleInitial.listHead) && /只列出当前这一册/.test(puzzleInitial.railHint) && puzzleInitial.description.length > 10 && /本册/.test(puzzleInitial.searchPlaceholder) && /第1-1题/.test(puzzleInitial.listFirst) && puzzleInitial.oldSidebar === false, 'v0.7.2 review revision: book view is a redesigned two-column desk for this book only (cover summary, progress, short list names, no category sidebar)', puzzleInitial);
  await screenshot('puzzles-preview');

  await openPuzzleBook('ggg-easy');
  await waitFor(`(() => document.querySelector('#puzzle-category-title')?.textContent === 'GoGameGuru 分级·简单' && (document.querySelector('#puzzle-title')?.textContent || '').includes('第01题') && document.querySelectorAll('#puzzle-board .review-point.has-stone').length === ${easy1.stones.length} && document.querySelector('#puzzle-answer-badge')?.dataset.type === 'explicit-correct')()`, 8000, 'easy category opens explicit-answer tree');
  const puzzlePreview = await run(`(() => ({ badge: document.querySelector('#puzzle-answer-badge')?.textContent || '', stones: document.querySelectorAll('#puzzle-board .review-point.has-stone').length, theme: document.querySelector('#puzzle-board')?.dataset.theme || '', turn: document.querySelector('#puzzle-turn-label')?.textContent || '', source: document.querySelector('#puzzle-source')?.textContent || '', charSrc: document.querySelector('#puzzle-character-img')?.getAttribute('src') || '' }))()`);
  assert(puzzlePreview.stones === easy1.stones.length && puzzlePreview.badge.includes('公开题库标注正解') && /19 路/.test(puzzlePreview.turn) && puzzlePreview.source.includes('ggg-easy-01') && puzzlePreview.source.includes('完整变化树') && /02_Q版|03_成熟版/.test(puzzlePreview.charSrc), 'explicit puzzle shows full-tree policy, answer source, 19x19 turn and themed character', puzzlePreview);
  await click('#btn-puzzle-hint');
  const hint1 = await run("({ feedback: document.querySelector('#puzzle-feedback')?.textContent || '', speech: document.querySelector('#puzzle-speech-text')?.textContent || '', answerMarks: document.querySelectorAll('#puzzle-board .puzzle-answer-point').length, wrong: document.querySelectorAll('#puzzle-board .puzzle-wrong-point').length })");
  assert(hint1.feedback.includes('大肥鱼提醒') && /一带/.test(hint1.feedback) && hint1.answerMarks === 0 && hint1.wrong === 0 && /一带/.test(hint1.speech), 'first hint gives a region clue without revealing the next move', hint1);
  await click('#btn-puzzle-hint');
  await waitFor("document.querySelectorAll('#puzzle-board .puzzle-answer-point').length === 1", 3000, 'second hint highlights the correct next move');
  const answerLabel = pointLabelOf([e1First.x, e1First.y]);
  const hint2 = await run("({ feedback: document.querySelector('#puzzle-feedback')?.textContent || '', speech: document.querySelector('#puzzle-speech-text')?.textContent || '', markers: document.querySelectorAll('#puzzle-board .puzzle-answer-point').length })");
  assert(hint2.feedback.includes(answerLabel) && hint2.speech.includes(answerLabel) && hint2.markers === 1 && hint2.feedback.includes('正解变化'), 'second hint reveals the exact next coordinate and marks it on the board', { hint2, answerLabel });
  await run("window.DafeiyuAudio.clearHistory(); true");
  await click(`#puzzle-board .review-point[data-x="${wrongPoint[0]}"][data-y="${wrongPoint[1]}"]`);
  await waitFor("document.querySelectorAll('#puzzle-board .puzzle-wrong-point').length === 1 && /不是正解变化里的下一手/.test(document.querySelector('#puzzle-feedback')?.textContent || '')", 3000, 'wrong puzzle move is marked and explained');
  const puzzleWrong = await run("({ wrong: document.querySelectorAll('#puzzle-board .puzzle-wrong-point').length, feedback: document.querySelector('#puzzle-feedback')?.textContent || '', solved: document.querySelectorAll('#puzzle-board .puzzle-correct-point').length, stones: document.querySelectorAll('#puzzle-board .review-point.has-stone').length })");
  assert(puzzleWrong.wrong === 1 && puzzleWrong.solved === 0 && puzzleWrong.stones === easy1.stones.length && /再想想/.test(puzzleWrong.feedback), 'wrong attempt stays unsolved without placing a stone and asks the player to think again', puzzleWrong);
  const wrongSoundHistory = await run("window.DafeiyuAudio.getHistory()");
  assert(wrongSoundHistory.length === 1 && /^voice-[qm]-sigh\.mp3$/.test(wrongSoundHistory[0].file) && !/^stone-/.test(wrongSoundHistory[0].file), 'v0.7.2 review revision: a wrong tsumego move plays the wrong-answer sigh cue and no stone sound', wrongSoundHistory);

  // 第一手正确 → 不会直接判解出；大肥鱼沿树自动应手，进入下一道做题手。
  await run("window.DafeiyuAudio.clearHistory(); true");
  await click(`#puzzle-board .review-point[data-x="${e1First.x}"][data-y="${e1First.y}"]`);
  await waitFor(`(() => { const pb = document.querySelector('#puzzle-progress-badge')?.textContent || ''; const fb = document.querySelector('#puzzle-feedback')?.textContent || ''; const last = ${lastPointExpr}; return /轮到你 · 已走 2 手/.test(pb) && /大肥鱼应手/.test(fb) && last && last[0] === ${e1Auto.x} && last[1] === ${e1Auto.y}; })()`, 6000, 'first accepted move is followed automatically by 大肥鱼 reply and round continues');
  const afterFirst = await run(`({ feedback: document.querySelector('#puzzle-feedback')?.textContent || '', progress: document.querySelector('#puzzle-progress-badge')?.textContent || '', last: ${lastPointExpr}, stones: document.querySelectorAll('#puzzle-board .review-point.has-stone').length, answerMarks: document.querySelectorAll('#puzzle-board .puzzle-answer-point').length, wrong: document.querySelectorAll('#puzzle-board .puzzle-wrong-point').length, cycleHidden: document.querySelector('#btn-puzzle-cycle')?.hidden, correctMarks: document.querySelectorAll('#puzzle-board .puzzle-correct-point').length })`);
  assert(afterFirst.last[0] === e1Auto.x && afterFirst.last[1] === e1Auto.y && afterFirst.stones === simulateStones(easy1, [e1First, e1Auto]) && afterFirst.answerMarks === 0 && afterFirst.wrong === 0 && afterFirst.correctMarks === 0 && afterFirst.cycleHidden === true, 'auto reply is visible as a real stone, and the first correct move alone does not solve the tsumego', afterFirst);
  assert(afterFirst.feedback.includes(pointLabelOf([e1Auto.x, e1Auto.y])) && afterFirst.progress.includes('已走 2 手'), 'auto-reply coordinate and move count are shown in feedback', afterFirst);
  const puzzleStoneHistory = await run("window.DafeiyuAudio.getHistory()");
  const stoneSoundFiles = puzzleStoneHistory.filter((h) => /^stone-(black|white)\.wav$/.test(h.file)).map((h) => h.file);
  assert(stoneSoundFiles.length >= 2 && stoneSoundFiles.includes('stone-black.wav') && stoneSoundFiles.includes('stone-white.wav'), 'v0.7.2 review revision: tsumego plays stone sounds for both the player move and 大肥鱼 auto reply', puzzleStoneHistory.map((h) => h.file));

  await click('#btn-puzzle-reveal');
  await waitFor(`(() => document.querySelectorAll('#puzzle-board .puzzle-answer-point').length === ${e1Next.length} && document.querySelector('#puzzle-feedback')?.textContent.includes('Correct / Also correct'))()`, 4000, 'after auto reply, reveal marks both Correct/Also correct next moves');
  const multiStepPoints = await run(answerPointsExpr);
  const e1NextPoints = e1Next.map((n) => [n.x, n.y]);
  const multiReveal = await run("({ feedback: document.querySelector('#puzzle-feedback')?.textContent || '', speech: document.querySelector('#puzzle-speech-text')?.textContent || '' })");
  assert(samePointSet(multiStepPoints, e1NextPoints) && multiReveal.feedback.includes(pointLabelOf(e1NextPoints[0])) && multiReveal.feedback.includes(pointLabelOf(e1NextPoints[1])) && /或/.test(multiReveal.feedback), 'multi-step reveal shows every accepted next move with coordinates and “或”', { multiStepPoints, e1NextPoints, multiReveal });
  assert(/都可以|可以任选/.test(multiReveal.feedback) && /Also correct/.test(multiReveal.feedback) && /继续应手/.test(multiReveal.feedback), 'reveal explains that both branches are valid and more moves still follow', multiReveal);
  await click(`#puzzle-board .review-point[data-x="${e1Next[0].x}"][data-y="${e1Next[0].y}"]`);
  await waitFor(`(() => { const fb = document.querySelector('#puzzle-feedback')?.textContent || ''; return /答对啦/.test(fb) && /已解出 · 共 3 手/.test(document.querySelector('#puzzle-progress-badge')?.textContent || '') && document.querySelector('#puzzle-solved-total')?.textContent === '1'; })()`, 5000, 'finishing the full 3-ply variation marks the multiple correct moves solved');
  const puzzleSolved = await run("({ feedback: document.querySelector('#puzzle-feedback')?.textContent || '', speech: document.querySelector('#puzzle-speech-text')?.textContent || '', stored: JSON.parse(localStorage.getItem('dafeiyu.tsumego.solved.v1') || '[]'), solvedTotal: document.querySelector('#puzzle-solved-total')?.textContent || '', stones: document.querySelectorAll('#puzzle-board .review-point.has-stone').length, correctMarks: document.querySelectorAll('#puzzle-board .puzzle-correct-point').length, answerMarks: document.querySelectorAll('#puzzle-board .puzzle-answer-point').length })");
  const e1SolvedStones = simulateStones(easy1, [e1First, e1Auto, e1Next[0]]);
  assert(puzzleSolved.stored.includes('ggg-easy-01') && /答对啦/.test(puzzleSolved.feedback) && /正解变化/.test(puzzleSolved.feedback) && /下一题/.test(puzzleSolved.speech) && puzzleSolved.solvedTotal === '1' && puzzleSolved.correctMarks === 1 && puzzleSolved.answerMarks === 0 && puzzleSolved.stones === e1SolvedStones, 'solved state is persisted, shows full variation stones, one green tick and next-question prompt', { ...puzzleSolved, e1SolvedStones });
  await screenshot('puzzles-multi-solved');
  await click('#btn-puzzle-retry');
  await waitFor(`(() => /轮到你落子/.test(document.querySelector('#puzzle-feedback')?.textContent || '') && /轮到你 · 已走 0 手/.test(document.querySelector('#puzzle-progress-badge')?.textContent || '') && document.querySelectorAll('#puzzle-board .puzzle-answer-point').length === 0 && document.querySelectorAll('#puzzle-board .puzzle-correct-point').length === 0 && document.querySelectorAll('#puzzle-board .puzzle-wrong-point').length === 0 && document.querySelectorAll('#puzzle-board .review-point.has-stone').length === ${easy1.stones.length} && document.querySelector('#puzzle-solved-total')?.textContent === '1')()`, 3000, 'retry clears the whole path and marks while keeping solved history');
  await click('#btn-puzzle-next');
  await waitFor("(document.querySelector('#puzzle-title')?.textContent || '').includes('第02题') && document.querySelectorAll('#puzzle-board .puzzle-answer-point').length === 0 && document.querySelectorAll('#puzzle-board .has-stone').length > 0 && document.querySelector('#puzzle-progress-badge')?.textContent.includes('轮到你 · 已走 0 手')", 5000, 'next puzzle resets board, reveal and wrong markers');

  // 显式多解 + 对手多应手切换：ggg-easy-30。
  await openPuzzleBook('ggg-easy');
  await run(`(() => { const el = document.querySelector('#puzzle-search'); el.value = 'ggg-easy-30'; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await waitFor("document.querySelectorAll('#puzzle-list [data-puzzle-id]').length === 1 && document.querySelector('#puzzle-list [data-puzzle-id=\"ggg-easy-30\"]')", 4000, 'search finds ggg-easy-30');
  await click('#puzzle-list [data-puzzle-id="ggg-easy-30"]');
  await waitFor("document.querySelector('#puzzle-answer-badge')?.dataset.type === 'explicit-correct' && document.querySelector('#puzzle-progress-badge')?.textContent.includes('轮到你 · 已走 0 手') && document.querySelectorAll('#puzzle-board .review-point').length === 361", 5000, 'multi-answer ggg-easy-30 selected');
  await click('#btn-puzzle-reveal');
  await waitFor(`document.querySelectorAll('#puzzle-board .puzzle-answer-point').length === ${easyMulti.answers.length} && document.querySelector('#puzzle-feedback')?.textContent.includes('或')`, 4000, 'multi-solution puzzle highlights every accepted first move');
  const multiFirstPoints = await run(answerPointsExpr);
  assert(samePointSet(multiFirstPoints, easyMulti.answers.map((a) => [a[0], a[1]])) && /Correct \/ Also correct/.test(await run("document.querySelector('#puzzle-feedback')?.textContent || ''")), 'all imported accepted first moves are shown for a multi-answer puzzle', { multiFirstPoints, expected: easyMulti.answers });
  await click(`#puzzle-board .review-point[data-x="${emFirst[0].x}"][data-y="${emFirst[0].y}"]`);
  await waitFor(`(() => { const pb = document.querySelector('#puzzle-progress-badge')?.textContent || ''; const last = ${lastPointExpr}; const cb = document.querySelector('#btn-puzzle-cycle'); return /轮到你 · 已走 2 手/.test(pb) && last && last[0] === ${emOpp[0].x} && last[1] === ${emOpp[0].y} && cb && !cb.hidden && /换对手应手（1\\/2）/.test(cb.textContent || ''); })()`, 6000, 'first accepted multi-answer move leads to the first of two winning opponent replies and exposes switch control');
  const altBefore = await run("({ feedback: document.querySelector('#puzzle-feedback')?.textContent || '', cycleText: document.querySelector('#btn-puzzle-cycle')?.textContent || '', last: " + lastPointExpr + " })");
  assert(/大肥鱼应手/.test(altBefore.feedback) && /2 种应手/.test(altBefore.feedback) && /换对手应手/.test(altBefore.cycleText), 'opponent-auto branch explains that two replies exist and can be switched', altBefore);
  await click('#btn-puzzle-cycle');
  await waitFor(`(() => { const pb = document.querySelector('#puzzle-progress-badge')?.textContent || ''; const last = ${lastPointExpr}; const cb = document.querySelector('#btn-puzzle-cycle'); const fb = document.querySelector('#puzzle-feedback')?.textContent || ''; return /轮到你 · 已走 2 手/.test(pb) && last && last[0] === ${emOpp[1].x} && last[1] === ${emOpp[1].y} && cb && /换对手应手（2\\/2）/.test(cb.textContent || '') && /大肥鱼应手/.test(fb); })()`, 4000, '换对手应手 switches to the second still-winning reply without changing the user move count');
  const altAfter = await run(`({ feedback: document.querySelector('#puzzle-feedback')?.textContent || '', last: ${lastPointExpr}, stones: document.querySelectorAll('#puzzle-board .review-point.has-stone').length })`);
  const emAltNext = emOpp[1].children.filter(hasCorrect)[0];
  assert(altAfter.last[0] === emOpp[1].x && altAfter.last[1] === emOpp[1].y && altAfter.stones === simulateStones(easyMulti, [emFirst[0], emOpp[1]]) && altAfter.feedback.includes(pointLabelOf([emOpp[1].x, emOpp[1].y])), 'alternate opponent reply is replayed onto the board and announced', altAfter);
  await screenshot('puzzles-opponent-alt');
  await click('#btn-puzzle-reveal');
  await waitFor(`(() => document.querySelectorAll('#puzzle-board .puzzle-answer-point').length === 1 && document.querySelector('#puzzle-board .puzzle-answer-point')?.dataset.x === '${emAltNext.x}' && document.querySelector('#puzzle-board .puzzle-answer-point')?.dataset.y === '${emAltNext.y}')()`, 3000, 'after switching opponent reply, the correct next move is recomputed for the new position');
  await click(`#puzzle-board .review-point[data-x="${emAltNext.x}"][data-y="${emAltNext.y}"]`);
  await waitFor(`(() => /答对啦/.test(document.querySelector('#puzzle-feedback')?.textContent || '') && /已解出 · 共 3 手/.test(document.querySelector('#puzzle-progress-badge')?.textContent || '') && document.querySelector('#puzzle-solved-total')?.textContent === '2' && document.querySelectorAll('#puzzle-board .review-point.has-stone').length === ${simulateStones(easyMulti, [emFirst[0], emOpp[1], emAltNext])})()`, 5000, 'both winning opponent replies can be followed to a full Correct solution');
  await screenshot('puzzles-multi-branch-solved');

  // reference-unmarked：两处首手均可走；qjzm-1-3 第二分支 5 手、3 次做题方落子。
  await openPuzzleBook('qjzm');
  await waitFor("document.querySelector('#puzzle-category-title')?.textContent === '棋经众妙·题面'", 6000, 'qjzm category opens');
  await run(`(() => { const el = document.querySelector('#puzzle-search'); el.value = 'qjzm-1-3'; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await waitFor("document.querySelector('#puzzle-list [data-puzzle-id=\"qjzm-1-3\"]') && document.querySelectorAll('#puzzle-list [data-puzzle-id]').length >= 1", 4000, 'search finds qjzm-1-3');
  await click('#puzzle-list [data-puzzle-id="qjzm-1-3"]');
  await waitFor("document.querySelector('#puzzle-answer-badge')?.dataset.type === 'reference-unmarked' && document.querySelector('#puzzle-progress-badge')?.textContent.includes('轮到你 · 已走 0 手') && document.querySelectorAll('#puzzle-board .review-point').length === 361", 5000, 'qjzm-1-3 reference-unmarked multi-branch puzzle selected');
  await click('#btn-puzzle-reveal');
  await waitFor(`document.querySelectorAll('#puzzle-board .puzzle-answer-point').length === ${qjzmMulti.answers.length}`, 3000, 'reference puzzle reveal marks both accepted first moves');
  const refFirstPoints = await run(answerPointsExpr);
  assert(samePointSet(refFirstPoints, qjzmMulti.answers.map((a) => [a[0], a[1]])) && /古谱参考变化/.test(await run("document.querySelector('#puzzle-answer-badge')?.textContent || ''")), 'two accepted first moves are highlighted and labelled as ancient reference variations (not official Correct)', { refFirstPoints, answers: qjzmMulti.answers });
  await click(pointSel(refBranch));
  await waitFor(`(() => { const pb = document.querySelector('#puzzle-progress-badge')?.textContent || ''; const last = ${lastPointExpr}; return /轮到你 · 已走 2 手/.test(pb) && last && last[0] === ${refPath[1].x} && last[1] === ${refPath[1].y} && /大肥鱼应手/.test(document.querySelector('#puzzle-feedback')?.textContent || ''); })()`, 5000, 'reference branch 2 starts with user move, auto reply, and continues');
  await click('#btn-puzzle-reveal');
  await waitFor(`(() => document.querySelectorAll('#puzzle-board .puzzle-answer-point').length === 1 && document.querySelector('#puzzle-board .puzzle-answer-point')?.dataset.x === '${refPath[2].x}' && document.querySelector('#puzzle-board .puzzle-answer-point')?.dataset.y === '${refPath[2].y}')()`, 3000, 'reference branch 2 third ply revealed');
  await click(pointSel(refPath[2]));
  await waitFor(`(() => { const pb = document.querySelector('#puzzle-progress-badge')?.textContent || ''; const last = ${lastPointExpr}; return /轮到你 · 已走 4 手/.test(pb) && last && last[0] === ${refPath[3].x} && last[1] === ${refPath[3].y}; })()`, 5000, 'reference branch 2 auto reply is fourth ply');
  await click('#btn-puzzle-reveal');
  await waitFor(`(() => document.querySelectorAll('#puzzle-board .puzzle-answer-point').length === 1 && document.querySelector('#puzzle-board .puzzle-answer-point')?.dataset.x === '${refPath[4].x}' && document.querySelector('#puzzle-board .puzzle-answer-point')?.dataset.y === '${refPath[4].y}')()`, 3000, 'reference branch 2 fifth ply revealed');
  await click(pointSel(refPath[4]));
  await waitFor(`(() => { const fb = document.querySelector('#puzzle-feedback')?.textContent || ''; return /练完啦/.test(fb) && /已解出 · 共 5 手/.test(document.querySelector('#puzzle-progress-badge')?.textContent || '') && /参考变化/.test(fb) && /无显式正误标注/.test(fb) && document.querySelector('#puzzle-solved-total')?.textContent === '3' && document.querySelectorAll('#puzzle-board .review-point.has-stone').length === ${simulateStones(qjzmMulti, refPath)}; })()`, 5000, 'full 5-ply, 3-user-move reference variation is solved and explicitly labelled not official');
  const refSolved = await run("({ feedback: document.querySelector('#puzzle-feedback')?.textContent || '', speech: document.querySelector('#puzzle-speech-text')?.textContent || '', stored: JSON.parse(localStorage.getItem('dafeiyu.tsumego.solved.v1') || '[]') })");
  assert(refSolved.stored.includes('qjzm-1-3') && /无显式正误标注/.test(refSolved.feedback) && /参考变化/.test(refSolved.speech), 'reference-unmarked solved state is persisted with explicit reference-only wording', refSolved);
  await screenshot('puzzles-reference-multi');

  // TR 标出的错解：qjzm-a-02 先点 TR 首手被拒，再沿未标 TR 的 3 手分支解出。
  await openPuzzleBook('qjzm-a');
  await waitFor("document.querySelector('#puzzle-category-title')?.textContent === '棋经众妙·答案与错解'", 6000, 'qjzm-a category opens');
  await click('#puzzle-list [data-puzzle-id="qjzm-a-02"]');
  await waitFor("document.querySelector('#puzzle-answer-badge')?.dataset.type === 'reference-unmarked' && document.querySelector('#puzzle-progress-badge')?.textContent.includes('轮到你 · 已走 0 手')", 5000, 'qjzm-a-02 TR puzzle selected');
  await click(pointSel(trWrong));
  await waitFor("document.querySelectorAll('#puzzle-board .puzzle-wrong-point').length === 1 && /TR/.test(document.querySelector('#puzzle-feedback')?.textContent || '')", 3000, 'TR-marked first move is rejected with a specific TR explanation');
  const trRejected = await run("({ feedback: document.querySelector('#puzzle-feedback')?.textContent || '', wrong: document.querySelectorAll('#puzzle-board .puzzle-wrong-point').length, stones: document.querySelectorAll('#puzzle-board .review-point.has-stone').length, progress: document.querySelector('#puzzle-progress-badge')?.textContent || '' })");
  assert(trRejected.wrong === 1 && trRejected.stones === qjzmTR.stones.length && trRejected.progress.includes('已走 0 手') && /错误/.test(trRejected.feedback) && /尚未标 TR/.test(trRejected.feedback), 'TR wrong branch stays unplayed and the player is guided to unmarked branches', trRejected);
  await click(pointSel(trGood));
  await waitFor(`(() => { const pb = document.querySelector('#puzzle-progress-badge')?.textContent || ''; const last = ${lastPointExpr}; return /轮到你 · 已走 2 手/.test(pb) && last && last[0] === ${trAuto.x} && last[1] === ${trAuto.y}; })()`, 5000, 'unmarked TR reference branch advances to its opponent reply');
  await click('#btn-puzzle-reveal');
  await waitFor(`(() => document.querySelectorAll('#puzzle-board .puzzle-answer-point').length === 1 && document.querySelector('#puzzle-board .puzzle-answer-point')?.dataset.x === '${trNext.x}' && document.querySelector('#puzzle-board .puzzle-answer-point')?.dataset.y === '${trNext.y}')()`, 3000, 'TR reference branch third ply is the only accepted next move');
  await click(pointSel(trNext));
  await waitFor(`(() => { const fb = document.querySelector('#puzzle-feedback')?.textContent || ''; return /练完啦/.test(fb) && /已解出 · 共 3 手/.test(document.querySelector('#puzzle-progress-badge')?.textContent || '') && document.querySelector('#puzzle-solved-total')?.textContent === '4'; })()`, 5000, 'unmarked multi-step TR branch reaches solved state');
  const trSolved = await run("({ feedback: document.querySelector('#puzzle-feedback')?.textContent || '', badge: document.querySelector('#puzzle-answer-badge')?.textContent || '' })");
  assert(/古谱参考变化/.test(trSolved.badge) && /无显式正误标注/.test(trSolved.feedback) && /参考变化/.test(trSolved.feedback), 'TR-tracked puzzle remains labelled as ancient reference variation, not official Correct', trSolved);

  // 无答案题：只标注、预览，不判题、不调用 KataGo；即使它带有原始变化树。
  const heartLogPath = path.join(app.getPath('userData'), 'logs', 'main.log');
  await openPuzzleBook('ggg-other');
  await waitFor("document.querySelector('#puzzle-category-title')?.textContent === 'GoGameGuru 分级·其他专题'", 6000, 'ggg-other category opens');
  await click('#puzzle-list [data-puzzle-id="ggg-other-heart-go-problem"]');
  await waitFor("(document.querySelector('#puzzle-title')?.textContent || '').includes('心形题') && document.querySelector('#puzzle-answer-badge')?.dataset.type === 'none' && document.querySelectorAll('#puzzle-board .review-point').length === 169", 5000, 'no-answer 13x13 heart puzzle opens as preview only');
  const noneState = await run("({ badge: document.querySelector('#puzzle-answer-badge')?.textContent || '', progress: document.querySelector('#puzzle-progress-badge')?.textContent || '', feedback: document.querySelector('#puzzle-feedback')?.textContent || '', source: document.querySelector('#puzzle-source')?.textContent || '', hintDisabled: !!document.querySelector('#btn-puzzle-hint')?.disabled, revealDisabled: !!document.querySelector('#btn-puzzle-reveal')?.disabled, passHidden: document.querySelector('#btn-puzzle-pass')?.hidden, retryDisabled: !!document.querySelector('#btn-puzzle-retry')?.disabled, stones: document.querySelectorAll('#puzzle-board .review-point.has-stone').length, mode: document.querySelector('#puzzle-board')?.dataset.mode || '' })");
  assert(noneState.badge.includes('无答案') && /无答案 · 仅预览/.test(noneState.progress) && /无答案/.test(noneState.feedback) && !/KataGo 计算|本地 KataGo 计算/.test(noneState.badge) && /不使用 KataGo/.test(noneState.feedback + noneState.source) && noneState.mode === 'preview', 'no-answer puzzle is explicitly marked preview-only and explains no KataGo judging', noneState);
  assert(noneState.hintDisabled === true && noneState.revealDisabled === true && noneState.passHidden === true && noneState.retryDisabled === true && noneState.stones === heartPuzzle.stones.length, 'no-answer puzzle disables hint/reveal/pass/retry; board stays on setup stones', noneState);
  await click('#btn-puzzle-hint');
  await click('#btn-puzzle-reveal');
  let noneEmptyPoint = null;
  for (let y = 0; y < 13 && !noneEmptyPoint; y++) for (let x = 0; x < 13; x++) {
    if (!heartPuzzle.stones.some((s) => s.x === x && s.y === y)) { noneEmptyPoint = [x, y]; break; }
  }
  await click(`#puzzle-board .review-point[data-x="${noneEmptyPoint[0]}"][data-y="${noneEmptyPoint[1]}"]`);
  await waitFor("document.querySelectorAll('#puzzle-board .puzzle-answer-point').length === 0 && document.querySelectorAll('#puzzle-board .puzzle-wrong-point').length === 0 && /无答案标注/.test(document.querySelector('#puzzle-feedback')?.textContent || '')", 3000, 'clicking a no-answer puzzle only shows the preview notice; no answer/judging path starts');
  await wait(350);
  const noneAfter = await run("({ feedback: document.querySelector('#puzzle-feedback')?.textContent || '', stones: document.querySelectorAll('#puzzle-board .review-point.has-stone').length, answerMarks: document.querySelectorAll('#puzzle-board .puzzle-answer-point').length, wrong: document.querySelectorAll('#puzzle-board .puzzle-wrong-point').length, correct: document.querySelectorAll('#puzzle-board .puzzle-correct-point').length, progress: document.querySelector('#puzzle-progress-badge')?.textContent || '' })");
  assert(noneAfter.stones === heartPuzzle.stones.length && noneAfter.answerMarks === 0 && noneAfter.wrong === 0 && noneAfter.correct === 0 && noneAfter.progress.includes('无答案 · 仅预览') && /无答案标注/.test(noneAfter.feedback), 'no-answer board ignores moves entirely — no stones, marks, hints or conclusions', noneAfter);
  const heartLogs = fs.readFileSync(heartLogPath, 'utf8').split(/\r?\n/).filter(Boolean).map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean).filter((e) => e.scope === 'tsumego' && e.data && e.data.id === heartPuzzle.id);
  assert(heartLogs.some((e) => e.event === 'select') && heartLogs.every((e) => !/^engine\./.test(e.event) && !/^move\./.test(e.event)), 'no-answer puzzle emits zero engine/move log events (no KataGo judgment)', heartLogs.map((e) => e.event));
  await screenshot('puzzles-none-preview');

  await run("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'puzzles' && (${visible('#puzzle-bookshelf')}) && document.querySelector('#puzzle-root').hidden === false; })()`, 5000, 'v0.7.2 ESC in a book returns to bookshelf first');
  assert(true, 'v0.7.2 ESC from inside a tsumego book returns to the bookshelf');
  await run("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'learn' && (${visible('#learn-hub-view')}) && document.querySelector('#puzzle-root').hidden; })()`, 5000, 'ESC on bookshelf returns to learn hub');
  await click('#btn-learn-courses');
  await waitFor(`(() => (${visible('#learn-lessons-view')}) && document.querySelectorAll('#learn-course-list .learn-course-item').length === 15)()`, 5000, 'lesson list opens with 15 courses');
  const lessonList = await run(`(() => {
    const list = document.querySelector('#learn-course-list'); const cs = list ? getComputedStyle(list) : null;
    const items = [...document.querySelectorAll('#learn-course-list .learn-course-item')];
    const before = list ? list.scrollTop : 0;
    if (list) list.scrollTop = 99999;
    const after = list ? list.scrollTop : 0;
    if (list) list.scrollTop = 0;
    return {
      overflowY: cs ? cs.overflowY : '', count: items.length, scrollable: after > before + 20, scrollHeight: list?.scrollHeight || 0, clientHeight: list?.clientHeight || 0,
      ids: items.map(el => el.dataset.courseId), titles: items.map(el => (el.querySelector('.learn-course-name')?.textContent || '').trim()),
      cls: items[0]?.className || '', back: !!document.querySelector('#btn-lessons-back')
    };
  })()`);
  log('lesson list:', JSON.stringify({ count: lessonList.count, titles: lessonList.titles, scrollable: lessonList.scrollable, overflowY: lessonList.overflowY }));
  assert(lessonList.overflowY === 'auto' && lessonList.count === 15 && lessonList.scrollable && /study-menu-entry/.test(lessonList.cls), '教程 is a scrollable text-button list of 15 lessons', { count: lessonList.count, scrollable: lessonList.scrollable });
  assert(lessonList.ids[0] === 'board-basics' && lessonList.titles[0] === '棋盘·坐标·星位' && lessonList.ids.includes('ko') && lessonList.ids.includes('joseki-principles') && lessonList.titles.some(t => t.includes('点三三')) && lessonList.titles.some(t => t.includes('小目')) && lessonList.back, 'course list contains all 15 lessons from the outline', lessonList.titles);
  await screenshot('learn-lessons');

  await click('#learn-course-list .learn-course-item[data-course-id="liberties"]');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'game' && s.lesson && s.lesson.courseId === 'liberties' && s.lesson.stepIndex === 0 && s.lesson.phase === 'await' && s.lesson.busy === false && document.body.classList.contains('is-lesson') && !!document.querySelector('#lesson-bar') && !document.querySelector('#lesson-bar').hidden && (${visible('#screen-game')}) && document.querySelector('#board .point[data-x="4"][data-y="4"]')?.dataset.stone === 'W'; })()`, 9000, 'lesson starts with white teaching stone');
  const lessonStart = await run(`(() => {
    const q = (s) => document.querySelector(s);
    const bar = q('#lesson-bar'); const exitBtn = q('#btn-lesson-exit'); const inst = q('#lesson-instruction'); const stepTitle = q('#lesson-step-title');
    const bubble = q('#chat-log .chat-msg--ai .bubble');
    const barRect = bar ? bar.getBoundingClientRect() : null; const exitRect = exitBtn ? exitBtn.getBoundingClientRect() : null;
    const exitHit = exitBtn && exitRect ? document.elementFromPoint(exitRect.left + exitRect.width / 2, exitRect.top + exitRect.height / 2) : null;
    const next = q('#btn-lesson-next');
    const chip = [...document.querySelectorAll('#quick-replies .chip')].map(x => (x.textContent || '').trim());
    return {
      progress: (q('#lesson-progress')?.textContent || '').trim(), title: (q('#lesson-step-title')?.textContent || '').trim(),
      status: (q('#lesson-status')?.textContent || '').trim(), instruction: (inst?.textContent || '').trim(),
      instructionSize: inst ? parseFloat(getComputedStyle(inst).fontSize) : 0, titleSize: stepTitle ? parseFloat(getComputedStyle(stepTitle).fontSize) : 0,
      bubbleSize: bubble ? parseFloat(getComputedStyle(bubble).fontSize) : 0,
      exit: exitBtn ? { text: (exitBtn.textContent || '').trim(), bg: getComputedStyle(exitBtn).backgroundColor, border: getComputedStyle(exitBtn).borderTopWidth, fontSize: parseFloat(getComputedStyle(exitBtn).fontSize), left: Math.round(exitRect.left), top: Math.round(exitRect.top), barLeft: Math.round(barRect.left), barTop: Math.round(barRect.top), hit: !!(exitHit && exitHit.closest('#btn-lesson-exit')) } : null,
      turn: (q('#turn-status')?.textContent || '').trim(), menuHidden: getComputedStyle(q('#btn-menu')).display === 'none',
      toolsHidden: [...document.querySelectorAll('.board-tools')].every(el => getComputedStyle(el).display === 'none'),
      actionsHidden: [...document.querySelectorAll('.board-actions')].every(el => getComputedStyle(el).display === 'none'),
      stones: [...document.querySelectorAll('#board .point.has-stone')].map(p => p.dataset.x + ',' + p.dataset.y + ':' + p.dataset.stone),
      placeholder: q('#chat-input')?.placeholder || '', inputDisabled: !!q('#chat-input')?.disabled,
      chips: chip, chatCount: document.querySelectorAll('#chat-log .chat-msg--ai').length,
      chatText: (q('#chat-log')?.innerText || '').slice(0, 400), boardSize: q('#board')?.dataset.size || '',
      nextVisible: !!(next && !next.hidden && getComputedStyle(next).display !== 'none' && next.getClientRects().length > 0)
    };
  })()`);
  log('lesson start:', JSON.stringify({ progress: lessonStart.progress, title: lessonStart.title, instructionSize: lessonStart.instructionSize, bubbleSize: lessonStart.bubbleSize, exit: lessonStart.exit, stones: lessonStart.stones }));
  assert(lessonStart.progress === '第 1 / 5 步' && lessonStart.title === '气在哪里' && lessonStart.status === '轮到你了' && /教学 · 气在哪里 · 第 1 \/ 5 步/.test(lessonStart.turn) && lessonStart.boardSize === '9', 'lesson bar and turn status show course liberties step 1 on a 9x9 board', lessonStart);
  assert(lessonStart.instructionSize >= 16 && lessonStart.titleSize >= 23 && lessonStart.bubbleSize >= 15, 'teaching instruction and 大肥鱼 lines are enlarged for readability', { instruction: lessonStart.instructionSize, title: lessonStart.titleSize, bubble: lessonStart.bubbleSize });
  assert(lessonStart.exit && lessonStart.exit.text === '退出' && lessonStart.exit.bg === 'rgba(0, 0, 0, 0)' && lessonStart.exit.border === '0px' && lessonStart.exit.fontSize <= 12.5 && lessonStart.exit.left <= lessonStart.exit.barLeft + 14 && lessonStart.exit.top <= lessonStart.exit.barTop + 20 && lessonStart.exit.hit, '退出教学 is a small unobtrusive button at the top-left of the teaching bar', lessonStart.exit);
  assert(lessonStart.menuHidden && lessonStart.toolsHidden && lessonStart.actionsHidden && lessonStart.stones.length === 1 && lessonStart.stones[0] === '4,4:W', 'lesson uses the normal game board with menu/board tools hidden and white stone placed at center', lessonStart);
  assert(/问大肥鱼/.test(lessonStart.placeholder) && !lessonStart.inputDisabled && lessonStart.chips.includes('再讲一遍') && lessonStart.chips.includes('为什么？') && lessonStart.chatCount >= 2 && /气/.test(lessonStart.chatText), 'lesson invites questions with quick replies and teaching lines', lessonStart);
  assert(!lessonStart.nextVisible, 'action steps do not show a manual 下一步 button', lessonStart);
  await screenshot('lesson-step1');

  const clickBoard = (x, y) => run(`(() => { const p = document.querySelector('#board .point[data-x="${x}"][data-y="${y}"]'); if (!p) throw new Error('missing board point ${x},${y}'); p.click(); return true; })()`);
  const waitLessonQuest = (idx, title, timeout = 9000) => waitFor(`(() => { const s = ${stateExpr}; if (!s || !s.lesson) return false; return s.lesson.stepIndex === ${idx} && s.lesson.phase === 'await' && s.lesson.busy === false && (document.querySelector('#lesson-step-title')?.textContent || '').trim() === ${jsString(title)}; })()`, timeout, 'lesson step ' + idx + ' ' + title);

  // 第 1 步：答对「气在哪里」→ 不点下一步，自动进入第 2 步
  await clickBoard(4, 3);
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.lesson && s.lesson.stepIndex === 0 && s.lesson.phase === 'done' && s.lesson.busy === true; })()`, 3000, 'correct liberty point enters auto-advance state');
  const afterCorrect = await run("(() => { const n = document.querySelector('#btn-lesson-next'); return { good: document.querySelectorAll('#board .point.is-lesson-good').length, nextHidden: !n || n.hidden, status: (document.querySelector('#lesson-status')?.textContent || '').trim(), chat: document.querySelector('#chat-log')?.innerText || '' }; })()");
  assert(afterCorrect.good === 1 && afterCorrect.nextHidden && afterCorrect.status === '答对啦' && /对/.test(afterCorrect.chat), 'correct answer marks the point, shows feedback and advances automatically without a next click', afterCorrect);
  await waitLessonQuest(1, '斜线不算气', 7000);
  const step2Info = await run("({ title: document.querySelector('#lesson-step-title')?.textContent || '', nextVisible: (() => { const n = document.querySelector('#btn-lesson-next'); return !!(n && !n.hidden && getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0); })(), stones: [...document.querySelectorAll('#board .point.has-stone')].map(p => p.dataset.x + ',' + p.dataset.y + ':' + p.dataset.stone) })");
  assert(step2Info.title === '斜线不算气' && !step2Info.nextVisible && step2Info.stones.length === 1 && step2Info.stones[0] === '4,4:W', 'after following the guidance the lesson advances itself to step 2 with the puzzle position ready', step2Info);
  await screenshot('lesson-auto-step2');

  // 第 2 步：点斜对角（不是气）→ 自动进入第 3 步（随堂弹窗选择题）
  await clickBoard(3, 3);
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.lesson && s.lesson.stepIndex === 2 && s.lesson.phase === 'await' && s.lesson.busy === false && !!document.querySelector('#lesson-quiz'); })()`, 7000, 'auto-advance opens quiz popup');
  const quizInfo = await run(`(() => {
    const q = document.querySelector('#lesson-quiz'); const b = document.querySelector('#board').getBoundingClientRect(); const qr = q ? q.getBoundingClientRect() : null; const head = q?.querySelector('.lesson-quiz-head');
    const next = document.querySelector('#btn-lesson-next');
    return {
      question: (q?.querySelector('.lesson-quiz-question')?.textContent || '').trim(), options: [...(q?.querySelectorAll('.lesson-quiz-option') || [])].map(x => (x.textContent || '').trim()),
      pos: q ? getComputedStyle(q).position : '', boardRight: Math.round(b.right), boardTop: Math.round(b.top), quizLeft: qr ? Math.round(qr.left) : 0, quizRight: qr ? Math.round(qr.right) : 0, quizTop: qr ? Math.round(qr.top) : 0,
      viewportW: innerWidth, viewportH: innerHeight, cursor: head ? getComputedStyle(head).cursor : '',
      dragHint: (q?.querySelector('.lesson-quiz-drag-hint')?.textContent || '').trim(), status: (document.querySelector('#lesson-status')?.textContent || '').trim(),
      nextVisible: !!(next && !next.hidden && getComputedStyle(next).display !== 'none' && next.getClientRects().length > 0)
    };
  })()`);
  log('quiz popup:', JSON.stringify(quizInfo));
  assert(quizInfo.question.includes('几口气') && quizInfo.options.length === 4 && quizInfo.options[2] === '6 口气' && quizInfo.status === '请选择答案' && !quizInfo.nextVisible, 'quiz popup shows the question and four choices without a manual next button', quizInfo);
  assert(quizInfo.pos === 'fixed' && quizInfo.quizLeft >= quizInfo.boardRight - 1 && quizInfo.quizRight <= quizInfo.viewportW - 4 && quizInfo.cursor === 'grab' && /拖动/.test(quizInfo.dragHint), 'quiz popup starts beside the board without covering it and its header is draggable', quizInfo);

  // 拖动弹窗：向右下拖动后仍在视口内且不遮挡棋盘
  const quizDrag = await run(`(() => {
    const q = document.querySelector('#lesson-quiz'); const h = q.querySelector('.lesson-quiz-head'); const before = q.getBoundingClientRect(); const r = h.getBoundingClientRect();
    const opts = (x, y) => ({ bubbles: true, clientX: x, clientY: y, button: 0, pointerId: 21, pointerType: 'mouse' });
    h.dispatchEvent(new PointerEvent('pointerdown', opts(r.left + 30, r.top + 12)));
    window.dispatchEvent(new PointerEvent('pointermove', opts(r.left + 40, r.top + 12 + 46)));
    window.dispatchEvent(new PointerEvent('pointerup', opts(r.left + 40, r.top + 12 + 46)));
    const after = q.getBoundingClientRect();
    return { dx: Math.round(after.left - before.left), dy: Math.round(after.top - before.top), right: Math.round(after.right), bottom: Math.round(after.bottom), left: Math.round(after.left), viewportW: innerWidth, viewportH: innerHeight, boardRight: Math.round(document.querySelector('#board').getBoundingClientRect().right) };
  })()`);
  assert(Math.abs(quizDrag.dx - 10) <= 2 && Math.abs(quizDrag.dy - 46) <= 2 && quizDrag.right <= quizDrag.viewportW - 4 && quizDrag.bottom <= quizDrag.viewportH - 4 && quizDrag.left >= quizDrag.boardRight - 1, 'quiz popup can be dragged within the window and stays clear of the board', quizDrag);
  await screenshot('lesson-quiz');

  // 答错：批评、标记错误选项、禁用选项、1.5 秒后重出本题
  await click('#lesson-quiz .lesson-quiz-option[data-index="0"]');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.lesson && s.lesson.stepIndex === 2 && s.lesson.phase === 'wrong'; })()`, 3000, 'quiz wrong answer enters retry');
  const quizWrong = await run("({ wrong: document.querySelectorAll('#lesson-quiz .lesson-quiz-option.is-wrong').length, disabled: [...document.querySelectorAll('#lesson-quiz .lesson-quiz-option')].every(b => b.disabled), status: (document.querySelector('#lesson-status')?.textContent || '').trim(), chat: document.querySelector('#chat-log')?.innerText || '' })");
  assert(quizWrong.wrong === 1 && quizWrong.disabled && quizWrong.status === '再试一次' && /不对/.test(quizWrong.chat), 'wrong quiz choice criticises the player, marks the wrong option and blocks further clicks', quizWrong);
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.lesson && s.lesson.stepIndex === 2 && s.lesson.phase === 'await' && s.lesson.busy === false && document.querySelectorAll('#lesson-quiz .lesson-quiz-option').length === 4 && [...document.querySelectorAll('#lesson-quiz .lesson-quiz-option')].every(b => !b.disabled); })()`, 7000, 'quiz rewinds and retries the same question');
  const retriedQuiz = await run("({ wrong: document.querySelectorAll('#lesson-quiz .lesson-quiz-option.is-wrong').length, question: (document.querySelector('.lesson-quiz-question')?.textContent || '').trim(), left: Math.round(document.querySelector('#lesson-quiz').getBoundingClientRect().left) })");
  assert(retriedQuiz.wrong === 0 && retriedQuiz.question.includes('几口气') && Math.abs(retriedQuiz.left - quizDrag.left) <= 2, 'retried quiz restores a clean popup at the dragged position', retriedQuiz);

  // 答对：显示正确反馈并自动进入第 4 步（落子堵气）
  await click('#lesson-quiz .lesson-quiz-option[data-index="2"]');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.lesson && s.lesson.stepIndex === 2 && s.lesson.phase === 'done' && s.lesson.busy === true; })()`, 3000, 'correct quiz choice enters auto-advance');
  const quizCorrect = await run("({ correct: document.querySelectorAll('#lesson-quiz .lesson-quiz-option.is-correct').length, disabled: [...document.querySelectorAll('#lesson-quiz .lesson-quiz-option')].every(b => b.disabled), status: (document.querySelector('#lesson-status')?.textContent || '').trim() })");
  assert(quizCorrect.correct === 1 && quizCorrect.disabled && quizCorrect.status === '答对啦', 'correct quiz choice is marked correct and auto-advances', quizCorrect);
  await waitLessonQuest(3, '堵住一口气', 7000);
  assert(await run("!document.querySelector('#lesson-quiz')"), 'quiz popup closes when the lesson advances to the board step');
  const playStepInfo = await run("({ stones: [...document.querySelectorAll('#board .point.has-stone')].map(p => p.dataset.x + ',' + p.dataset.y + ':' + p.dataset.stone), nextVisible: (() => { const n = document.querySelector('#btn-lesson-next'); return !!(n && !n.hidden && getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0); })() })");
  assert(playStepInfo.stones.length === 1 && playStepInfo.stones[0] === '4,4:W' && !playStepInfo.nextVisible, 'step 4 堵住一口气 shows the board puzzle with no manual next button', playStepInfo);

  // 第 4 步：落子堵气 → 自动进入第 5 步小结；小结可提问并手动完成课程
  await clickBoard(4, 3);
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.lesson && s.lesson.stepIndex === 4 && s.lesson.phase === 'done' && s.lesson.busy === false && (document.querySelector('#lesson-step-title')?.textContent || '').trim() === '本课小结'; })()`, 8000, 'play step auto-advances to summary');
  const summaryInfo = await run("({ nextLabel: (document.querySelector('#btn-lesson-next')?.textContent || '').trim(), nextVisible: !!(document.querySelector('#btn-lesson-next') && !document.querySelector('#btn-lesson-next').hidden && document.querySelector('#btn-lesson-next').getClientRects().length > 0), quizGone: !document.querySelector('#lesson-quiz'), stones: document.querySelectorAll('#board .point.has-stone').length })");
  assert(summaryInfo.nextLabel === '完成课程' && summaryInfo.nextVisible && summaryInfo.quizGone, 'summary step shows only the final 完成课程 button (no per-step next clicks)', summaryInfo);
  await screenshot('lesson-summary');

  // 小结页提问：无 DeepSeek 时只走本地固定话术
  const lessonChatCount = (await getState()).chatLog.length;
  await sendChat('为什么？');
  await waitChatCount(lessonChatCount + 2, 10000, 'lesson local tutor reply');
  const lessonChatState = await getState();
  const lessonLastAi = lessonChatState.chatLog.filter(m => m.role === 'ai').slice(-1)[0]?.text || '';
  assert(lessonChatState.lesson && lessonChatState.lesson.stepIndex === 4 && lessonLastAi.length > 4 && /本课学了|气|斜线|整块|堵|数气/.test(lessonLastAi) && !/请客|布丁|奶茶|吃饭|走不动路/.test(lessonLastAi), 'asking in the lesson without DeepSeek returns a fixed local tutor line', lessonLastAi);

  await click('#btn-lesson-next');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'learn' && s.lesson === null && !document.body.classList.contains('is-lesson') && (${visible('#learn-root')}) && (${visible('#learn-lessons-view')}) && (document.querySelector('#learn-toast')?.textContent || '').includes('气与数气'); })()`, 5000, 'lesson completion returns to tutorial list');
  const lessonComplete = await run("({ toast: (document.querySelector('#learn-toast')?.textContent || '').trim(), back: !!document.querySelector('#btn-lessons-back'), isLesson: document.body.classList.contains('is-lesson'), barHidden: !document.querySelector('#lesson-bar') || getComputedStyle(document.querySelector('#lesson-bar')).display === 'none' || document.querySelector('#lesson-bar').hidden })");
  assert(lessonComplete.back && !lessonComplete.isLesson && lessonComplete.barHidden && lessonComplete.toast.includes('气与数气'), 'completing the course closes the lesson and returns to the tutorial list with a notice', lessonComplete);
  await screenshot('lesson-complete');
  // v0.7.2：与大肥鱼学棋界面 ESC 返回——教程列表 → 学棋首页 → 标题页。
  await run("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true");
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'learn' && s.lesson === null && (${visible('#learn-hub-view')}); })()`, 3000, 'v0.7.2 ESC returns from tutorial list to learn hub');
  assert(true, 'v0.7.2 ESC from the tutorial list returns to the learn hub');
  await run("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true");
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'title' && s.titleView === 'landing' && (${visible('#title-landing')}) && document.querySelector('#learn-root').hidden; })()`, 5000, 'learn back returns to landing');
  assert(true, 'v0.7.2 ESC on the learn hub returns to the title screen; 学棋 hub → 教程 → 完成 → ESC 返回 works');

  // 16d. 并发时序回归：聊天请求在途时，悔棋请求不能被旧回复清掉；落子/停一手后，旧回复也不能复活旧悔棋请求。
  await click('#btn-landing-play');
  await waitFor(visible('#title-setup'), 3000, 'setup opens for pending-race game');
  await click('#opt-size [data-size="9"]');
  await click('#opt-color [data-color="B"]');
  await click('#btn-start');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'game' && s.turn === s.playerColor && s.colorMode === 'B' && s.moveNumber === 0 && s.historyLength === 0 && !s.aiThinking && s.reactionInFlight === 0 && Array.isArray(s.chatLog) && s.chatLog.length >= 1; })()`, 12000, 'fresh normal game ready for pending-race checks');

  // 16d-1：聊天回复较慢时，AI 悔棋请求先到达；旧回复返回时不得把刚建立的 ai_request 覆盖成旧 pending（null）。
  const raceStart = await run(`(() => {
    const input = document.querySelector('#chat-input'); const send = document.querySelector('#btn-send');
    if (!input || !send) throw new Error('missing chat composer');
    const before = (window.__dafeiyu.getState().chatLog || []).length;
    input.value = '你好'; input.dispatchEvent(new Event('input', { bubbles: true }));
    send.click();
    const injected = window.__dafeiyu.setPendingForTest('ai_request');
    return { before, injected, pendingNow: window.__dafeiyu.getState().pending };
  })()`);
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.chatBusy === false && s.chatLog.length >= ${raceStart.before + 2} && s.pending === 'ai_request'; })()`, 10000, 'stale chat reply leaves concurrently created AI undo request intact');
  const pendingRace1 = await run("(() => { const chips = [...document.querySelectorAll('#quick-replies .chip')].map(b => (b.textContent || '').trim()); return { state: window.__dafeiyu.getState(), chips }; })()");
  assert(
    raceStart.injected && raceStart.pendingNow === 'ai_request' &&
      pendingRace1.state.pending === 'ai_request' && pendingRace1.state.chatBusy === false &&
      pendingRace1.chips.includes('好呀，重下吧') && pendingRace1.chips.includes('不行，自己救'),
    'a chat reply arriving after an AI undo request does not clear that new request',
    { start: raceStart, pending: pendingRace1.state.pending, chips: pendingRace1.chips }
  );

  // 16d-2：带着旧 pending='ai_request' 发聊天后立刻停一手（落子即继续本局）；回复到达后不得复活已作废的 ai_request。
  const race2Start = await run(`(() => {
    const input = document.querySelector('#chat-input'); const send = document.querySelector('#btn-send'); const pass = document.querySelector('#btn-pass');
    if (!input || !send || !pass) throw new Error('missing race controls');
    const before = (window.__dafeiyu.getState().chatLog || []).length;
    input.value = '我先看看棋盘'; input.dispatchEvent(new Event('input', { bubbles: true }));
    send.click();
    const pendingAfterSend = window.__dafeiyu.getState().pending;
    const passDisabledBefore = pass.disabled;
    pass.click();
    return { before, pendingAfterSend, pendingAfterPass: window.__dafeiyu.getState().pending, passDisabledBefore };
  })()`);
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.chatBusy === false && s.chatLog.length >= ${race2Start.before + 2}; })()`, 10000, 'chat reply returns after board changed');
  const pendingRace2 = await getState();
  assert(
    !race2Start.passDisabledBefore && race2Start.pendingAfterSend === 'ai_request' && race2Start.pendingAfterPass === null &&
      pendingRace2.pending === null && (pendingRace2.historyLength >= 1 || pendingRace2.result),
    'a stale chat reply does not revive an obsolete undo request after the player passes',
    { start: race2Start, after: { pending: pendingRace2.pending, historyLength: pendingRace2.historyLength, turn: pendingRace2.turn, result: pendingRace2.result && pendingRace2.result.reason } }
  );

  // 收尾：等待大肥鱼应手（或终局结果层出现），不保存退出，回到首页，避免影响后续音频检查。
  await waitFor(`(() => { const s = ${stateExpr}; const o = document.querySelector('#result-overlay'); return s && s.screen === 'game' && ((s.result && o && !o.hidden) || (!s.aiThinking && !s.result && s.turn === s.playerColor)); })()`, 25000, 'AI replies or game ends after pass');
  await run("(() => { const s = window.__dafeiyu.getState(); const o = document.querySelector('#result-overlay'); if (s.result && o && !o.hidden) { document.querySelector('#btn-result-home')?.click(); } else { document.querySelector('#btn-menu')?.click(); document.querySelector('#menu-discard-exit')?.click(); } return true; })()");
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'title' && s.titleView === 'landing' && (${visible('#title-landing')}) && document.querySelector('#game-menu').hidden; })()`, 8000, 'pending-race game cleaned up to landing');
  assert(true, 'pending-race regression game cleans up without saving a throwaway record');

  // 16e. 终局竞态：两次停一手进入数子结算等待引擎时，玩家立即弃局并开新局；旧结算回调不得清掉新局自动存档、弹结果层或抛错。
  const beforeFinishRace = await getState();
  await click('#btn-landing-play');
  await waitFor(visible('#title-setup'), 3000, 'setup opens for finish-race game A');
  await click('#btn-start');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'game' && s.gameId > ${beforeFinishRace.gameId} && s.turn === s.playerColor && s.moveNumber === 0 && !s.aiThinking && s.reactionInFlight === 0 && s.chatLog.length >= 1; })()`, 12000, 'game A ready for finish-race');
  await wait(700); // 让开局预评估先完成，确保下面的延时只落到终局数子请求上
  const gameA = await getState();
  const finishRaceStart = await run("(() => { const d = window.__dafeiyu.delayNextAnalyzeForTest(700); const started = window.__dafeiyu.debugStartTwoPassCountForTest(); const s = window.__dafeiyu.getState(); return { d, started, countingResult: s.result && s.result.reason }; })()");
  await click('#btn-menu');
  await waitFor(visible('#game-menu'), 3000, 'menu opens while final counting waits for engine');
  await click('#menu-discard-exit');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'title' && s.titleView === 'landing' && (${visible('#title-landing')}) && document.querySelector('#game-menu').hidden; })()`, 5000, 'game A discarded while its final-count callback is still pending');
  await click('#btn-landing-play');
  await waitFor(visible('#title-setup'), 3000, 'setup opens for finish-race game B');
  await click('#btn-start');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'game' && s.gameId > ${gameA.gameId} && s.turn === s.playerColor && s.moveNumber === 0 && !s.aiThinking && s.reactionInFlight === 0 && s.chatLog.length >= 1; })()`, 12000, 'game B starts while game A final-count callback is still pending');
  const gameB = await getState();
  await wait(1300);
  const finishRace = await run("(async () => { const s = window.__dafeiyu.getState(); const o = document.querySelector('#result-overlay'); const snap = await window.dafeiyu.loadGame(); return { screen: s.screen, gameId: s.gameId, result: s.result, overlayHidden: !!o && o.hidden, savedVersion: snap && snap.version, savedHistory: snap && snap.game && Array.isArray(snap.game.history) ? snap.game.history.length : -1 }; })()");
  assert(
    finishRaceStart.d === 700 && finishRaceStart.started && finishRaceStart.countingResult === 'two_pass' &&
      finishRace.screen === 'game' && finishRace.gameId === gameB.gameId && !finishRace.result && finishRace.overlayHidden &&
      finishRace.savedVersion === 2 && finishRace.savedHistory === 0,
    'a stale final-count callback from game A leaves game B active and its autosave intact',
    { race: finishRaceStart, after: finishRace, gameB: gameB.gameId }
  );
  await click('#btn-menu');
  await waitFor(visible('#game-menu'), 3000, 'menu opens after finish-race game B');
  await click('#menu-discard-exit');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'title' && s.titleView === 'landing' && (${visible('#title-landing')}) && document.querySelector('#game-menu').hidden; })()`, 5000, 'finish-race game B discarded back to landing');

  // 17. v0.7 验收：首页 GitHub、应用内更新面板、日志导出、坐标类型、棋谱收藏/搜索/重命名/导出、吃子赛与结算直达复盘、Ctrl+Z/ESC
  // 17a. 首页 GitHub 仓库 / Star 按钮
  const ghInfo = await run(`(() => { const b = document.querySelector('#btn-landing-github'); if (!b) return null; const r = b.getBoundingClientRect(); return { visible: b.getClientRects().length > 0, text: (b.innerText || '').replace(/\\s+/g, ' ').trim(), title: b.getAttribute('title') || '', top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height) }; })()`);
  assert(ghInfo && ghInfo.visible && ghInfo.w > 200 && ghInfo.h >= 26 && /GitHub/.test(ghInfo.text) && /Star/.test(ghInfo.text) && /github/i.test(ghInfo.title), 'home page shows a visible GitHub Star button below the menu', ghInfo);
  const electronShell = require('electron').shell;
  const originalOpenExternal = electronShell.openExternal;
  let openedExternalUrl = '';
  electronShell.openExternal = async (url) => { openedExternalUrl = String(url); return ''; };
  try {
    await click('#btn-landing-github');
    await wait(350);
  } finally {
    electronShell.openExternal = originalOpenExternal;
  }
  assert(openedExternalUrl === 'https://github.com/huangkaile22-prog/DaFeiYuGO', 'GitHub Star button opens the project repository externally', openedExternalUrl);

  // 17b. 设置·关于：应用内检查/下载/安装更新面板与诊断日志导出
  await click('#btn-landing-settings');
  await waitFor(visible('#settings-modal'), 3000, 'settings opens for v0.7 about checks');
  await click('[data-settings-tab="about"]');
  await waitFor(visible('#settings-panel-about'), 3000, 'about panel opens');
  const aboutUi = await run(`(() => ({
    version: document.querySelector('#about-version')?.textContent || '',
    updateVersion: document.querySelector('#update-version-label')?.textContent || '',
    updateStatus: document.querySelector('#update-status')?.textContent || '',
    diagnostics: !!document.querySelector('#settings-panel-about .diagnostics-panel'),
    logsBtn: document.querySelector('#btn-export-logs')?.getClientRects().length > 0,
    checkBtn: document.querySelector('#btn-check-update')?.getClientRects().length > 0,
    checkText: document.querySelector('#btn-check-update')?.textContent || '',
    downloadHidden: document.querySelector('#btn-download-update')?.hidden,
    installHidden: document.querySelector('#btn-install-update')?.hidden,
    updateNote: document.querySelector('#update-panel')?.innerText || ''
  }))()`);
  assert(aboutUi.version.includes('v0.8.2') && aboutUi.updateVersion === 'v0.8.2' && /GitHub Releases/.test(aboutUi.updateNote) && /SHA-256/.test(aboutUi.updateNote), 'about panel shows v0.8.2 and explains GitHub update flow', aboutUi);
  assert(aboutUi.diagnostics && aboutUi.logsBtn && aboutUi.checkBtn && aboutUi.checkText.includes('检查更新') && aboutUi.downloadHidden === true && aboutUi.installHidden === true && /点击「检查更新」/.test(aboutUi.updateStatus), 'about panel offers diagnostic log export and a resting update check button', aboutUi);
  const updateInfoBase = { available: true, latestVersion: '0.7.2', reason: null, notes: 'v0.7.2 修复说明\n保留全部存档', release: { tag: 'v0.7.2', name: 'v0.7.2', url: 'https://github.com/huangkaile22-prog/DafeiYuGO/releases/tag/v0.7.2', publishedAt: null }, asset: { name: 'DaFeiYuGO-0.7.2-setup.exe', size: 183000000, sha256: 'a'.repeat(64) } };
  await run("window.__dafeiyu.debugClearIgnoredUpdateForTest(); true");
  await run(`window.__dafeiyu.debugSetUpdaterStateForTest(${jsString({ status: 'available', currentVersion: '0.7.2', info: updateInfoBase, progress: null, downloaded: null, error: null })})`);
  await wait(80);
  const updateAvail = await run("({ status: document.querySelector('#update-status')?.textContent || '', notes: document.querySelector('#update-notes')?.textContent || '', notesHidden: document.querySelector('#update-notes')?.hidden, checkHidden: document.querySelector('#btn-check-update')?.hidden, downloadHidden: document.querySelector('#btn-download-update')?.hidden, downloadText: document.querySelector('#btn-download-update')?.textContent || '', installHidden: document.querySelector('#btn-install-update')?.hidden, dlDisabled: document.querySelector('#btn-download-update')?.disabled })");
  assert(/发现新版本 v0\.7\.2/.test(updateAvail.status) && !updateAvail.notesHidden && updateAvail.notes.includes('修复说明') && updateAvail.checkHidden === false && updateAvail.downloadHidden === false && updateAvail.downloadText === '下载更新' && updateAvail.installHidden === true && updateAvail.dlDisabled === false, 'update-available state shows version/notes and a download button only', updateAvail);
  // v0.7.2 启动自动检查的右下角提醒：位置、文案、一键更新/不再显示/关闭。
  const popupAvail = await run(`(() => {
    const p = document.querySelector('#update-popup'); if (!p) return null; const r = p.getBoundingClientRect(); const cs = getComputedStyle(p);
    const vis = (sel) => { const el = document.querySelector(sel); if (!el) return false; const s = getComputedStyle(el); return !el.hidden && s.display !== 'none' && el.getClientRects().length > 0; };
    return { visible: vis('#update-popup'), position: cs.position, eyebrow: (document.querySelector('#update-popup .update-popup-eyebrow')?.textContent || '').trim(), title: document.querySelector('#update-popup-title')?.textContent || '', version: document.querySelector('#update-popup-version')?.textContent || '', notes: document.querySelector('#update-popup-notes')?.textContent || '', action: document.querySelector('#btn-update-popup-action')?.textContent || '', actionDisabled: document.querySelector('#btn-update-popup-action')?.disabled, ignoreVisible: vis('#btn-update-popup-ignore'), closeVisible: vis('#btn-update-popup-close'), progressVisible: vis('#update-popup-progress'), bottom: Math.round(r.bottom), right: Math.round(r.right), vw: innerWidth, vh: innerHeight, state: ${stateExpr}.updatePopup };
  })()`);
  assert(popupAvail && popupAvail.visible && popupAvail.position === 'fixed' && popupAvail.version === 'v0.7.2' && /发现新版本/.test(popupAvail.eyebrow) && popupAvail.title.includes('大肥鱼GO') && popupAvail.notes.includes('修复说明') && popupAvail.action === '一键更新' && popupAvail.actionDisabled === false && popupAvail.ignoreVisible && popupAvail.closeVisible && !popupAvail.progressVisible, 'v0.7.2 update-available shows a bottom-right popup with version, notes, 一键更新/不再显示/close', popupAvail);
  assert(popupAvail.bottom >= popupAvail.vh - 80 && popupAvail.right >= popupAvail.vw - 80, 'update popup is docked at the bottom-right corner of the window', { bottom: popupAvail.bottom, right: popupAvail.right, vw: popupAvail.vw, vh: popupAvail.vh });
  await screenshot('update-popup');

  // 关闭：只隐藏本次会话，状态仍为 available；模拟下次启动后再次出现。
  await click('#btn-update-popup-close');
  await waitFor("document.querySelector('#update-popup').hidden === true", 2500, 'update popup closes');
  const popupClosed = await run(`({ hidden: document.querySelector('#update-popup')?.hidden, state: ${stateExpr}.updatePopup, status: document.querySelector('#update-status')?.textContent || '' })`);
  assert(popupClosed.hidden === true && popupClosed.state.closedVersion === '0.7.2' && popupClosed.state.visible === false && /发现新版本 v0\.7\.2/.test(popupClosed.status), 'closing the update popup only hides it for this session without changing the available update', popupClosed);
  await run("window.__dafeiyu.debugClearIgnoredUpdateForTest(); window.__dafeiyu.debugSetUpdaterStateForTest(" + jsString({ status: 'available', currentVersion: '0.7.2', info: updateInfoBase, progress: null, downloaded: null, error: null }) + "); true");
  await waitFor("document.querySelector('#update-popup') && !document.querySelector('#update-popup').hidden && document.querySelector('#update-popup-version')?.textContent === 'v0.7.2'", 2500, 'update popup shows again on next startup');
  const popupAgain = await run(`({ hidden: document.querySelector('#update-popup')?.hidden, state: ${stateExpr}.updatePopup })`);
  assert(popupAgain.hidden === false && popupAgain.state.closedVersion === '' && popupAgain.state.visible === true, 'v0.7.2 a closed popup appears again on the next launch / auto-check', popupAgain);

  // 不再显示：只跳过当前版本；同版本再检查仍隐藏，更新版本会重新提醒。
  await click('#btn-update-popup-ignore');
  await waitFor("document.querySelector('#update-popup').hidden === true", 2500, 'update popup ignore hides it');
  const ignoredInfo = await run(`({ hidden: document.querySelector('#update-popup')?.hidden, stored: localStorage.getItem('dafeiyu.update.ignoredVersion') || '', state: ${stateExpr}.updatePopup })`);
  assert(ignoredInfo.hidden === true && ignoredInfo.stored === '0.7.2' && ignoredInfo.state.ignoredVersion === '0.7.2', 'v0.7.2 不再显示 persists the ignored version and hides the popup', ignoredInfo);
  await run(`window.__dafeiyu.debugSetUpdaterStateForTest(${jsString({ status: 'available', currentVersion: '0.7.2', info: updateInfoBase, progress: null, downloaded: null, error: null })})`);
  await wait(140);
  assert((await run("document.querySelector('#update-popup').hidden")) === true, 'v0.7.2 an ignored version does not pop up again on the same version');
  const newerInfo = Object.assign({}, updateInfoBase, { latestVersion: '0.7.3', notes: 'v0.7.3 新版本说明\n修复更多问题', release: { tag: 'v0.7.3', name: 'v0.7.3', url: 'https://github.com/huangkaile22-prog/DaFeiYuGO/releases/tag/v0.7.3', publishedAt: null }, asset: { name: 'DaFeiYuGO-0.7.3-setup.exe', size: 185000000, sha256: 'b'.repeat(64) } });
  await run(`window.__dafeiyu.debugSetUpdaterStateForTest(${jsString({ status: 'available', currentVersion: '0.7.2', info: newerInfo, progress: null, downloaded: null, error: null })})`);
  await waitFor("document.querySelector('#update-popup') && !document.querySelector('#update-popup').hidden && document.querySelector('#update-popup-version')?.textContent === 'v0.7.3'", 2500, 'newer version shows popup even if previous version ignored');
  assert(true, 'v0.7.2 ignoring one version still allows a newer version to pop up');

  // 一键更新：点击后下载 → 校验完成 → 自动退出并安装（用测试桩验证真实按钮驱动，不下载网络文件）。
  await run(`(() => {
    window.__updateCalls = { download: 0, install: 0 };
    const fakeInfo = ${jsString(newerInfo)};
    window.__dafeiyu.debugSetApiForTest({
      downloadUpdate: async function () {
        window.__updateCalls.download++;
        await new Promise(function (r) { setTimeout(r, 650); });
        return { ok: true, status: 'downloaded', currentVersion: '0.7.2', info: fakeInfo, progress: { phase: 'done', loaded: 185000000, total: 185000000, percent: 100, reused: false }, downloaded: { version: '0.7.3', fileName: 'DaFeiYuGO-0.7.3-setup.exe', size: 185000000, sha256: 'b'.repeat(64), reused: false }, error: null };
      },
      installUpdate: async function () {
        window.__updateCalls.install++;
        return { ok: true, status: 'installing', currentVersion: '0.7.2', info: fakeInfo, progress: { phase: 'done', loaded: 185000000, total: 185000000, percent: 100 }, downloaded: { version: '0.7.3', fileName: 'DaFeiYuGO-0.7.3-setup.exe', size: 185000000, sha256: 'b'.repeat(64) }, error: null };
      }
    });
    return true;
  })()`);
  await click('#btn-update-popup-action');
  await waitFor("window.__updateCalls && window.__updateCalls.download === 1 && document.querySelector('#btn-update-popup-action')?.disabled === true && /正在下载更新/.test(document.querySelector('#btn-update-popup-action')?.textContent || '') && document.querySelector('#update-popup-progress')?.hidden === false", 1800, 'one-click update starts downloading with progress');
  const oneClickDownloading = await run(`({ action: document.querySelector('#btn-update-popup-action')?.textContent || '', disabled: document.querySelector('#btn-update-popup-action')?.disabled, progressHidden: document.querySelector('#update-popup-progress')?.hidden, ignoreHidden: document.querySelector('#btn-update-popup-ignore')?.hidden, closeHidden: document.querySelector('#btn-update-popup-close')?.hidden, calls: window.__updateCalls })`);
  assert(oneClickDownloading.calls.download === 1 && oneClickDownloading.calls.install === 0 && oneClickDownloading.disabled === true && /正在下载更新/.test(oneClickDownloading.action) && oneClickDownloading.progressHidden === false && oneClickDownloading.ignoreHidden === true && oneClickDownloading.closeHidden === true, 'v0.7.2 一键更新 shows download progress and a locked popup while downloading', oneClickDownloading);
  await waitFor(`(() => { const s = ${stateExpr}; return window.__updateCalls && window.__updateCalls.install === 1 && s && s.updatePopup.status === 'installing'; })()`, 8000, 'one-click update automatically starts installer after verified download');
  const oneClickInstalling = await run(`({ calls: window.__updateCalls, state: ${stateExpr}.updatePopup, action: document.querySelector('#btn-update-popup-action')?.textContent || '', disabled: document.querySelector('#btn-update-popup-action')?.disabled, hidden: document.querySelector('#update-popup')?.hidden, progress: document.querySelector('#update-popup-progress-text')?.textContent || '' })`);
  assert(oneClickInstalling.calls.download === 1 && oneClickInstalling.calls.install === 1 && oneClickInstalling.state.visible === true && oneClickInstalling.state.oneClick === true && oneClickInstalling.hidden === false && oneClickInstalling.disabled === true && /正在准备安装/.test(oneClickInstalling.action) && oneClickInstalling.progress === '已就绪', 'v0.7.2 一键更新 automatically invokes install after download/verify and keeps the popup showing install progress', oneClickInstalling);
  await run("window.__dafeiyu.debugResetApiForTest(); window.__dafeiyu.debugClearIgnoredUpdateForTest(); true");
  await wait(100);
  assert((await run("document.querySelector('#update-popup').hidden")) === true, 'v0.7.2 update popup is hidden after debug reset');
  // 继续原有设置·关于面板 states（重新注入 0.7.2，并关闭弹窗避免遮挡设置按钮）。
  await run(`window.__dafeiyu.debugSetUpdaterStateForTest(${jsString({ status: 'available', currentVersion: '0.7.2', info: updateInfoBase, progress: null, downloaded: null, error: null })})`);
  await waitFor("document.querySelector('#update-popup') && !document.querySelector('#update-popup').hidden", 2000, 'update popup reappears for setting panel tests');
  await click('#btn-update-popup-close');
  await waitFor("document.querySelector('#update-popup').hidden === true", 2000, 'update popup hidden for settings state checks');
  await run(`window.__dafeiyu.debugSetUpdaterStateForTest(${jsString({ status: 'downloading', currentVersion: '0.7.2', info: updateInfoBase, progress: { phase: 'download', loaded: 91500000, total: 183000000, percent: 50, reused: false }, downloaded: null, error: null })})`);
  await wait(80);
  const updateProgress = await run("({ status: document.querySelector('#update-status')?.textContent || '', checkHidden: document.querySelector('#btn-check-update')?.hidden, downloadHidden: document.querySelector('#btn-download-update')?.hidden, installHidden: document.querySelector('#btn-install-update')?.hidden })");
  assert(/正在下载更新：50%/.test(updateProgress.status) && /87\.3 MB \/ 174\.5 MB/.test(updateProgress.status) && updateProgress.checkHidden && updateProgress.downloadHidden && updateProgress.installHidden, 'download progress shows percent and transferred/total bytes', updateProgress);
  await run(`window.__dafeiyu.debugSetUpdaterStateForTest(${jsString({ status: 'downloaded', currentVersion: '0.7.2', info: updateInfoBase, progress: { phase: 'done', loaded: 183000000, total: 183000000, percent: 100, reused: false }, downloaded: { version: '0.7.2', fileName: 'DaFeiYuGO-0.7.2-setup.exe', size: 183000000, sha256: 'a'.repeat(64), reused: false }, error: null })})`);
  await wait(80);
  const updateReady = await run("({ status: document.querySelector('#update-status')?.textContent || '', cls: document.querySelector('#update-status')?.className || '', checkHidden: document.querySelector('#btn-check-update')?.hidden, installHidden: document.querySelector('#btn-install-update')?.hidden, installText: document.querySelector('#btn-install-update')?.textContent || '', downloadHidden: document.querySelector('#btn-download-update')?.hidden })");
  assert(/已下载并通过 SHA-256 校验/.test(updateReady.status) && /is-ok/.test(updateReady.cls) && updateReady.checkHidden && updateReady.downloadHidden && updateReady.installHidden === false && updateReady.installText === '退出并安装', 'downloaded state offers verified 退出并安装 action', updateReady);
  await run(`window.__dafeiyu.debugSetUpdaterStateForTest(${jsString({ status: 'error', currentVersion: '0.7.2', info: null, progress: null, downloaded: null, error: '检查更新失败：模拟网络错误' })})`);
  await wait(80);
  const updateError = await run("({ status: document.querySelector('#update-status')?.textContent || '', cls: document.querySelector('#update-status')?.className || '', checkHidden: document.querySelector('#btn-check-update')?.hidden, downloadHidden: document.querySelector('#btn-download-update')?.hidden, installHidden: document.querySelector('#btn-install-update')?.hidden })");
  assert(updateError.status === '检查更新失败：模拟网络错误' && /is-error/.test(updateError.cls) && !updateError.checkHidden && updateError.downloadHidden && updateError.installHidden, 'update error is shown clearly and only retry is offered', updateError);
  await run("window.__dafeiyu.debugSetUpdaterStateForTest({ status: 'idle', currentVersion: '0.7.2', info: null, progress: null, downloaded: null, error: null }); true");
  const logExportDir = process.env.DAFEIYU_TEST_LOGS_DIR;
  const logsBefore = fs.existsSync(logExportDir) ? fs.readdirSync(logExportDir).filter((f) => f.endsWith('.txt')) : [];
  await click('#btn-export-logs');
  await waitFor("(() => { const el = document.querySelector('#logs-export-status'); return !!el && /已导出：/.test(el.textContent || '') && /is-ok/.test(el.className) && document.querySelector('#btn-export-logs')?.disabled === false; })()", 15000, 'diagnostic log bundle exported from settings');
  const logsAfter = fs.readdirSync(logExportDir).filter((f) => f.endsWith('.txt'));
  const newLogFiles = logsAfter.filter((f) => !logsBefore.includes(f));
  let logBundleText = '';
  if (newLogFiles.length) logBundleText = fs.readFileSync(path.join(logExportDir, newLogFiles[0]), 'utf8');
  assert(newLogFiles.length === 1 && logBundleText.includes('[系统信息]') && logBundleText.includes('services.ready') && logBundleText.includes('renderer/heartbeat') === false && logBundleText.includes('"scope":"renderer"') && /"event":"heartbeat"/.test(logBundleText), 'exported log bundle contains system info, main events and renderer heartbeat diagnostics', { files: newLogFiles, bytes: logBundleText.length });
  assert(logBundleText.includes('独立看门狗日志') && logBundleText.includes('watchdog.started') && logBundleText.includes('"scope":"records"') && logBundleText.includes('"event":"save.begin"') && logBundleText.includes('"scope":"system"') && /"event":"gpu"/.test(logBundleText), 'exported log bundle includes v0.8.2 watchdog logs, records save diagnostics and GPU info', { hasWatchdog: logBundleText.includes('独立看门狗日志'), hasRecordsBegin: logBundleText.includes('"event":"save.begin"'), bytes: logBundleText.length });
  await screenshot('settings-about-v07');

  // 17c. v0.7.2 设置精简：去掉坐标类型选项（一律字母+数字）、去掉无边框窗口选项（仅窗口/全屏）。
  await click('[data-settings-tab="match"]');
  await waitFor(visible('#settings-panel-match'), 3000, 'match settings opens for v0.7.2 settings cleanup');
  const cleanupMatch = await run(`(() => ({
    hasCoordinateControl: !!document.querySelector('#opt-coordinate-style') || !!document.querySelector('[data-coordinate-style]'),
    labelText: (document.querySelector('#settings-panel-match')?.innerText || ''),
    state: ${stateExpr}.coordinateStyle,
    help: window.DafeiyuLessons.getCourse('extension').steps[1].teach.join(' '),
    explain: window.DafeiyuLessons.getCourse('extension').steps[1].explain,
  }))()`);
  assert(cleanupMatch.hasCoordinateControl === false && !/坐标类型/.test(cleanupMatch.labelText) && cleanupMatch.state === 'letter' && cleanupMatch.help.includes('F4') && cleanupMatch.explain.includes('D4'), 'v0.7.2 coordinate-type option is removed; lessons always use letter+number coordinates', cleanupMatch);
  await click('#btn-save-settings');
  await waitFor(`!(${visible('#settings-modal')})`, 6000, 'settings closes after saving with fixed letter coordinates');
  await waitFor("window.__dafeiyu.getState().coordinateStyle === 'letter'", 5000, 'letter coordinates remain fixed after saving settings');
  const letterCourse = await run("(() => { const c = window.DafeiyuLessons.getCourse('extension'); return { title: c.title, teach: c.steps[1].teach.join(' '), correct: c.steps[1].correct.join(' '), explain: c.steps[1].explain }; })()");
  assert(letterCourse.title === '拆边与拆一' && letterCourse.teach.includes('F4') && letterCourse.explain.includes('D4') && letterCourse.correct.includes('空一个交叉点'), 'v0.7.2 saving settings keeps fixed wording in letter+number coordinates', letterCourse);

  await click('#btn-landing-settings');
  await waitFor(visible('#settings-modal'), 3000, 'settings reopens for window-mode inspection');
  await click('[data-settings-tab="image"]');
  await waitFor(visible('#settings-panel-image'), 3000, 'image/window settings panel visible');
  const windowModeUi = await run(`(() => {
    const modes = [...document.querySelectorAll('#opt-window-mode [data-mode]')].map((b) => ({ mode: b.dataset.mode, text: (b.innerText || '').replace(/\\s+/g, ' ').trim(), pressed: b.getAttribute('aria-pressed') }));
    return { modes, hasFrameless: !!document.querySelector('#opt-window-mode [data-mode="frameless"]'), label: (document.querySelector('#settings-panel-image')?.innerText || ''), stateMode: ${stateExpr}.windowMode };
  })()`);
  assert(windowModeUi.modes.length === 2 && windowModeUi.modes.map((m) => m.mode).join(',') === 'window,fullscreen' && windowModeUi.hasFrameless === false && !/无边框/.test(windowModeUi.label), 'v0.7.2 borderless window option is removed; only 窗口 and 全屏 remain', windowModeUi);
  await click('#opt-window-mode [data-mode="window"]');
  const windowStaged = await run("({ pressed: [...document.querySelectorAll('#opt-window-mode [data-mode]')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.mode).join(','), stateMode: window.__dafeiyu.getState().windowMode })");
  assert(windowStaged.pressed === 'window' && windowStaged.stateMode === 'fullscreen', 'v0.7.2 window mode selection is staged in the dialog without immediately changing the live window', windowStaged);
  await run("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true");
  await waitFor(`!(${visible('#settings-modal')}) && window.__dafeiyu.getState().settingsOpen === false`, 3000, 'ESC closes settings back to the current screen');
  assert(true, 'v0.7.2 ESC closes an open settings dialog; window/fullscreen choice remains available');

  // 17d. 我的棋谱：左侧全部/收藏、搜索、星标收藏、重命名、导出 SGF
  await click('#btn-landing-records');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'study' && (${visible('#study-records-view')}) && document.querySelectorAll('#records-list .record-item').length >= 3; })()`, 7000, 'records view opens for v0.7 list tools');
  const recBase = await run(`(() => ({ items: [...document.querySelectorAll('#records-list .record-item')].map((el) => ({ id: el.dataset.recordId || '', name: (el.querySelector('.record-name')?.textContent || '').trim(), star: el.querySelector('.record-star')?.getAttribute('aria-pressed') || '' })), countAll: document.querySelector('#records-count-all')?.textContent || '', countFav: document.querySelector('#records-count-favorites')?.textContent || '', heading: document.querySelector('#records-heading')?.textContent || '', summary: document.querySelector('#records-summary')?.textContent || '', filters: [...document.querySelectorAll('.records-filter')].map((b) => b.dataset.recordsFilter), search: !!document.querySelector('#records-search'), exportButtons: document.querySelectorAll('#records-list .record-export').length }))()`);
  assert(recBase.filters.join(',') === 'all,favorites' && recBase.heading === '全部棋谱' && recBase.search && recBase.countAll === String(recBase.items.length) && recBase.countFav === '0' && recBase.exportButtons === recBase.items.length && /共 \d+ 条，其中收藏 0 条/.test(recBase.summary), 'records page has all/favorites tabs, live counts, search and per-row export buttons', recBase);
  const targetRec = recBase.items[0];
  const recActionReal = (id, action) => run(`(() => { const item = [...document.querySelectorAll('#records-list .record-item')].find((el) => el.dataset.recordId === ${jsString(id)}); if (!item) throw new Error('record not found: ' + ${jsString(id)}); const btn = item.querySelector('[data-record-action="' + ${jsString(action)} + '"]'); if (!btn) throw new Error('record action missing: ' + ${jsString(action)}); btn.click(); return true; })()`);
  const recSnapshot = () => run(`(() => { const item = [...document.querySelectorAll('#records-list .record-item')].find((el) => el.dataset.recordId === ${jsString(targetRec.id)}); return { exists: !!item, name: item ? (item.querySelector('.record-name')?.textContent || '').trim() : '', star: item ? (item.querySelector('.record-star')?.getAttribute('aria-pressed') || '') : '', countAll: document.querySelector('#records-count-all')?.textContent || '', countFav: document.querySelector('#records-count-favorites')?.textContent || '', heading: document.querySelector('#records-heading')?.textContent || '', count: document.querySelectorAll('#records-list .record-item').length, summary: document.querySelector('#records-summary')?.textContent || '', status: document.querySelector('#records-status')?.textContent || '', listText: document.querySelector('#records-list')?.textContent || '' }; })()`);
  await recActionReal(targetRec.id, 'favorite');
  await waitFor(`(() => { const item = [...document.querySelectorAll('#records-list .record-item')].find(el => el.dataset.recordId === ${jsString(targetRec.id)}); return item && item.classList.contains('is-favorite') && item.querySelector('.record-star')?.getAttribute('aria-pressed') === 'true' && document.querySelector('#records-count-favorites')?.textContent === '1'; })()`, 5000, 'star marks favorite and updates counters');
  const starredSaved = await run(`window.dafeiyu.getRecord(${jsString(targetRec.id)})`);
  assert(starredSaved && starredSaved.favorite === true, 'favorite star is persisted in the record store', { id: targetRec.id, favorite: starredSaved && starredSaved.favorite });
  await click('.records-filter[data-records-filter="favorites"]');
  await waitFor(`document.querySelectorAll('#records-list .record-item').length === 1 && document.querySelector('#records-heading')?.textContent === '收藏棋谱' && document.querySelector('.records-filter[data-records-filter="favorites"]')?.getAttribute('aria-selected') === 'true'`, 4000, 'favorites tab shows only starred records');
  await run("(() => { const el = document.querySelector('#records-search'); el.value = 'zzzz-no-such-record-v07'; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
  await waitFor("document.querySelectorAll('#records-list .record-item').length === 0 && (document.querySelector('#records-list')?.textContent || '').includes('没有找到匹配的棋谱') && (document.querySelector('#records-summary')?.textContent || '').includes('找到 0 条')", 4000, 'search within favorites shows a clear empty-result message and zero count');
  await run("(() => { const el = document.querySelector('#records-search'); el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
  await click('.records-filter[data-records-filter="all"]');
  await waitFor(`document.querySelectorAll('#records-list .record-item').length === ${recBase.items.length} && document.querySelector('#records-heading')?.textContent === '全部棋谱'`, 4000, 'all tab restores the full list');
  await recActionReal(targetRec.id, 'rename');
  await waitFor("(() => { const i = document.querySelector('#records-list .record-rename-input'); return !!i && document.activeElement === i; })()", 3000, 'rename opens an inline focused input');
  await run("(() => { const el = document.querySelector('#records-list .record-rename-input'); el.value = '七路验收复盘'; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
  await recActionReal(targetRec.id, 'rename-save');
  await waitFor(`(() => { const item = [...document.querySelectorAll('#records-list .record-item')].find(el => el.dataset.recordId === ${jsString(targetRec.id)}); return item && (item.querySelector('.record-name')?.textContent || '') === '七路验收复盘' && /已重命名/.test(document.querySelector('#records-status')?.textContent || '') && !document.querySelector('#records-list .record-rename-input'); })()`, 5000, 'rename saves inline and updates the list');
  const renamedSaved = await run(`window.dafeiyu.getRecord(${jsString(targetRec.id)})`);
  assert(renamedSaved && renamedSaved.name === '七路验收复盘' && renamedSaved.favorite === true, 'renaming preserves favorite flag and persists to disk', { name: renamedSaved && renamedSaved.name, favorite: renamedSaved && renamedSaved.favorite });
  await run("(() => { const el = document.querySelector('#records-search'); el.value = '七路验收复盘'; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
  await waitFor(`document.querySelectorAll('#records-list .record-item').length === 1 && (document.querySelector('#records-list .record-name')?.textContent || '') === '七路验收复盘' && (document.querySelector('#records-summary')?.textContent || '').includes('找到 1 条')`, 4000, 'search matches the renamed record and reports the result count');
  await run("(() => { const el = document.querySelector('#records-search'); el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
  await waitFor(`document.querySelectorAll('#records-list .record-item').length === ${recBase.items.length}`, 4000, 'clearing record search restores the list');
  const exportDir = process.env.DAFEIYU_TEST_EXPORT_DIR;
  fs.mkdirSync(exportDir, { recursive: true });
  const sgfBefore = fs.readdirSync(exportDir).filter((f) => f.endsWith('.sgf'));
  await recActionReal(targetRec.id, 'export');
  await waitFor("(() => { const st = document.querySelector('#records-status')?.textContent || ''; return /已导出 SGF：/.test(st) && /七路验收复盘/.test(st); })()", 10000, 'record row exports SGF through the main-process save bridge');
  const sgfAfterRecord = fs.readdirSync(exportDir).filter((f) => f.endsWith('.sgf'));
  const newRecordSgfs = sgfAfterRecord.filter((f) => !sgfBefore.includes(f));
  const recordSgfText = newRecordSgfs.length ? fs.readFileSync(path.join(exportDir, newRecordSgfs[0]), 'utf8') : '';
  assert(newRecordSgfs.length === 1 && /^\(;GM\[1\]/.test(recordSgfText) && /SZ\[(9|13|19)\]/.test(recordSgfText) && /PB\[/.test(recordSgfText) && /PW\[/.test(recordSgfText), 'exported SGF file exists, is valid SGF text and includes player names', { files: newRecordSgfs, head: recordSgfText.slice(0, 120) });
  await click('.records-filter[data-records-filter="favorites"]');
  await waitFor("document.querySelectorAll('#records-list .record-item').length === 1", 4000, 'favorite filter still contains the renamed, exported record');
  await run("document.querySelector('#records-list .record-item .record-star').click(); true");
  await waitFor("document.querySelectorAll('#records-list .record-item').length === 0 && (document.querySelector('#records-list')?.textContent || '').includes('还没有收藏棋谱') && document.querySelector('#records-count-favorites')?.textContent === '0'", 5000, 'unstarring inside favorites removes the row and restores favorites empty state');
  await click('.records-filter[data-records-filter="all"]');
  await waitFor(`document.querySelectorAll('#records-list .record-item').length === ${recBase.items.length}`, 4000, 'unstarred record remains in all records');
  await screenshot('records-v07-tools');
  await click('#btn-records-back');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'title' && s.titleView === 'landing' && (${visible('#title-landing')}) && document.querySelector('#study-root').hidden; })()`, 5000, 'records back returns to landing after v0.7 tools');

  // 17e. 9 路吃子赛（3 子）→ ESC 菜单 → 结算 → 「让大肥鱼复盘这局」→ 复盘 Ctrl+Z / 导出 SGF / ESC 返回
  const nickForGame = await getSettings();
  await click('#btn-landing-play');
  await waitFor(visible('#title-setup'), 4000, 'setup opens for capture3 game');
  await run(`(() => { const pick = (s) => { const el = document.querySelector(s); if (!el) throw new Error('missing ' + s); el.click(); }; pick('#opt-size [data-size="9"]'); pick('#opt-difficulty [data-difficulty="relaxed"]'); pick('#opt-color [data-color="B"]'); pick('#opt-capture-mode [data-capture-mode="capture3"]'); return true; })()`);
  await wait(100);
  const captureSetup = await run("({ pressed: document.querySelector('#opt-capture-mode [aria-pressed=\"true\"]')?.dataset.captureMode || '', hint: document.querySelector('#option-hint')?.textContent || '', rowVisible: !document.querySelector('#opt-capture-row')?.hidden })");
  assert(captureSetup.pressed === 'capture3' && captureSetup.rowVisible && /先提掉对方 3 颗/.test(captureSetup.hint), 'setup lets 9x9 capture3 be selected and explains the win condition', captureSetup);
  await click('#btn-start');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'game' && s.boardSize === 9 && s.gameConfig && s.gameConfig.captureMode === 'capture3' && s.gameConfig.captureGoal === 3 && s.turn === s.playerColor && !s.aiThinking && s.historyLength === 0 && s.reactionInFlight === 0; })()`, 12000, 'capture3 game starts with target 3');
  const captureHud = await run("({ meta: document.querySelector('#meta-komi')?.textContent || '', countText: document.querySelector('#btn-count')?.textContent || '', countDisabled: document.querySelector('#btn-count')?.disabled, passDisabled: document.querySelector('#btn-pass')?.disabled, resultHidden: document.querySelector('#result-overlay')?.hidden })");
  assert(/吃子模式 · 先提 3 子胜/.test(captureHud.meta) && captureHud.countText === '吃子模式' && captureHud.countDisabled === true && captureHud.passDisabled === false && captureHud.resultHidden === true, 'capture3 HUD replaces scoring request with the capture target', captureHud);
  await run("(() => { const p = document.querySelector('.point[data-x=\"4\"][data-y=\"4\"]'); if (!p) throw new Error('missing capture board point'); p.click(); return true; })()");
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.moveNumber >= 2 && s.historyLength >= 2 && !s.aiThinking && s.turn === s.playerColor && s.reactionInFlight === 0; })()`, 30000, 'capture3 game accepts player and AI moves');
  await run("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true");
  await waitFor(`(() => { const s = ${stateExpr}; const m = document.querySelector('#game-menu'); return s && s.gameMenuOpen === true && m && !m.hidden && (${visible('#game-menu')}); })()`, 3000, 'ESC opens the in-game menu during capture3');
  await run("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true");
  await waitFor(`(() => { const s = ${stateExpr}; const m = document.querySelector('#game-menu'); return s && s.gameMenuOpen === false && m && m.hidden; })()`, 3000, 'ESC again closes the in-game menu');
  assert(true, 'ESC opens and closes the game menu');
  await screenshot('capture3-game');
  await run("window.__dafeiyu.debugForceCaptureWinForTest()");
  await waitFor(`(() => { const s = ${stateExpr}; const o = document.querySelector('#result-overlay'); return s && s.result && s.result.reason === 'capture' && s.result.target === 3 && s.result.captured === 3 && o && !o.hidden; })()`, 8000, 'capture3 result overlay appears at the target');
  const captureResult = await run("({ title: document.querySelector('#result-title')?.textContent || '', sub: document.querySelector('#result-sub')?.textContent || '', note: document.querySelector('#result-note')?.textContent || '', black: document.querySelector('#result-black')?.textContent || '', white: document.querySelector('#result-white')?.textContent || '', reviewText: document.querySelector('#btn-review-game')?.textContent || '', reviewVisible: document.querySelector('#btn-review-game')?.getClientRects().length > 0, reviewDisabled: document.querySelector('#btn-review-game')?.disabled, countHidden: !document.querySelector('#btn-save-record')?.hidden })");
  assert(/黑胜 · 吃子胜/.test(captureResult.title) && /先提满 3 子，立即获胜/.test(captureResult.sub) && /目标 3 子/.test(captureResult.note) && captureResult.black === '提子 3 子' && captureResult.reviewVisible && !captureResult.reviewDisabled && captureResult.reviewText === '让大肥鱼复盘这局', 'capture3 settlement shows capture-specific title, counts and the direct review button', captureResult);
  assert(await run("document.querySelector('#btn-smart-game').getClientRects().length===1"),'settlement smart entry visible');
  await screenshot('capture3-result');
  await click('#btn-review-game');
  await waitFor(`(() => { const s=${stateExpr}; return s && s.screen === 'study' && (${visible('#study-review-view')}) && (document.querySelector('#review-record-name')?.textContent || '').includes('vs') && document.querySelector('#review-move-info')?.textContent === '第 2 / 2 手' && document.querySelector('#btn-review-export-sgf')?.getClientRects().length > 0; })()`, 8000, '结算页 button enters review directly with game record');
  const directReview = await run("({ name: document.querySelector('#review-record-name')?.textContent || '', move: document.querySelector('#review-move-info')?.textContent || '', stones: document.querySelectorAll('#review-board .review-point.has-stone').length, exportText: document.querySelector('#btn-review-export-sgf')?.textContent || '', saveText: document.querySelector('#btn-review-save')?.textContent || '' })");
  const expectedPrefix = '[' + (nickForGame.playerNickname || '你') + ']vs[' + (nickForGame.aiNickname || '大肥鱼') + ']';
  assert(directReview.name.startsWith(expectedPrefix) && directReview.move === '第 2 / 2 手' && directReview.stones === 2 && directReview.exportText === '导出为 SGF' && directReview.saveText.includes('保存'), 'direct review uses [player]vs[AI] name, the played moves and exposes SGF export/save', directReview);
  await screenshot('review-from-result');
  await run("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })); true");
  await waitFor("document.querySelector('#review-move-info')?.textContent === '第 1 / 1 手' && document.querySelectorAll('#review-board .review-point.has-stone').length === 1", 5000, 'Ctrl+Z in review removes exactly the last move');
  assert(true, 'Ctrl+Z undoes one move in the review page');
  const reviewBeforeExport = fs.readdirSync(exportDir).filter((f) => f.endsWith('.sgf'));
  await click('#btn-review-export-sgf');
  await waitFor("(() => { const st = document.querySelector('#review-status')?.textContent || ''; return /已导出 SGF：/.test(st) && document.querySelector('#btn-review-export-sgf')?.disabled === false; })()", 10000, 'review page exports SGF');
  const reviewAfterExport = fs.readdirSync(exportDir).filter((f) => f.endsWith('.sgf'));
  const newReviewSgfs = reviewAfterExport.filter((f) => !reviewBeforeExport.includes(f));
  const reviewSgfText = newReviewSgfs.length ? fs.readFileSync(path.join(exportDir, newReviewSgfs[0]), 'utf8') : '';
  assert(newReviewSgfs.length === 1 && /^\(;GM\[1\]/.test(reviewSgfText) && /SZ\[9\]/.test(reviewSgfText) && /;B\[/.test(reviewSgfText) && /PB\[/.test(reviewSgfText) && /PW\[/.test(reviewSgfText), 'review SGF export writes a 9x9 game with its moves and player names', { files: newReviewSgfs, head: reviewSgfText.slice(0, 140) });
  await screenshot('review-exported');
  await run("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true");
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'study' && !(${visible('#study-review-view')}) && (${visible('#study-menu-view')}); })()`, 5000, 'ESC in review returns to the review menu');
  assert(true, 'ESC returns from review to its menu');
  await click('#btn-study-back');
  await waitFor(`(() => { const s = ${stateExpr}; return s && s.screen === 'title' && s.titleView === 'landing' && (${visible('#title-landing')}) && document.querySelector('#study-root').hidden; })()`, 5000, 'study back returns to landing after v0.7 review checks');

  // 可选本地实战谱只供隔离测试读取，不打入发行包。
  if(process.env.DAFEIYU_REAL_SGF){
    const raw=fs.readFileSync(process.env.DAFEIYU_REAL_SGF,'utf8');
    const rec=require('../src/main/sgf').parseSgf(raw);
    rec.smart=true;
    const openReal=()=>run('window.DafeiyuStudy.open({reviewRecord:'+JSON.stringify(rec)+'});true');
    await openReal();
    await waitFor("document.querySelector('#bar')?.value>1",20000,'real review starts');
    await click('#btn-review-back');
    await openReal();
    await waitFor("document.querySelector('#progress')?.textContent.includes('完成')",110000,'full real review');
    assert(await run("document.querySelectorAll('#moves-list button').length")==rec.moves.length,'all real moves graded after exit/re-entry');
    await run("document.querySelectorAll('#moves-list button')[40].click();for(let i=0;i<10;i++)document.querySelector('#btn-review-prev').click();true");
    assert(await run("document.querySelector('#review-move-info').textContent.includes('第 31 /')"),'rapid navigation ends on move 31');
    await screenshot('smart-real-19');
    await click('#report');
    await screenshot('smart-real-report');
    await run("document.querySelector('#details [data-jump]').click();true");
    assert(await run("!document.querySelector('#fish-report').open"),'report jump returns to board');
    await run("document.querySelector('#filter').value='正常';document.querySelector('#filter').dispatchEvent(new Event('change'));true");
    assert(await run("[...document.querySelectorAll('#moves-list button')].every(b=>b.textContent.includes('正常'))"),'grade filter');
    await click('#fold');await click('#fold');
    await click('#btn-review-first');
    await waitFor("!!document.querySelector('.review-candidate')",5000,'cached candidates');
    await click('.review-candidate');
    assert(await run("!!document.querySelector('.pv-num')"),'candidate click starts verified variation');
    await click('#run-pv');await wait(1250);
    if(await run("document.querySelector('#run-pv').textContent==='暂停'"))await click('#run-pv');
    await click('#leave');
    await click('#coach');
    await run("document.querySelector('#ask').value='我从哪一步开始输的？';document.querySelector('#ask').form.requestSubmit();true");
    await waitFor("document.querySelector('#quote').textContent.includes('建议看') || document.querySelector('#quote').textContent.includes('转折标准')",5000,'free question');
    await screenshot('smart-real-coach');
    await click('#quiet');
    await click('#btn-review-back');
    await openReal();
    await waitFor("document.querySelector('#progress')?.textContent.includes('已读缓存')",10000,'real cache reopened');
    win.setFullScreen(false); await wait(500);
    win.setContentSize(1280,720);await wait(500);
    await screenshot('smart-720');
    const fits=await run("(()=>{const r=document.querySelector('#review-board').getBoundingClientRect(),t=document.querySelector('#smart').getBoundingClientRect();return r.right<=t.left && r.top>=0 && r.bottom<=innerHeight && t.right<=innerWidth})()");
    assert(fits,'1280x720 board and side controls do not overlap');
    await click('#btn-review-back');
    await run("window.DafeiyuStudy.close();document.querySelector('#study-root').hidden=true;true");
  }

  // 16. v0.7.2 音频清单：新 CC0 语音（Q版/成熟版双套）+ 新按键音；旧女性语音/旧按键 WAV 已移除；落子声保留。
  const manifests = await run('window.dafeiyu.getManifests()');
  const sounds = manifests && manifests.sounds;
  assert(sounds && sounds.effects && sounds.effects.uiOption === 'button-crisp-tap.mp3' && sounds.effects.uiClick === 'button-ui-click.mp3' && sounds.effects.uiOpen === 'button-toggle-on.mp3' && sounds.effects.undo === 'button-toggle-off.mp3' && sounds.effects.notify === 'button-deep-press.mp3', 'v0.7.2 sound manifest swaps generated button/flow effects for new CC0 button sounds', sounds && sounds.effects);
  assert(sounds && sounds.effects && sounds.effects.stoneBlack === 'stone-black.wav' && sounds.effects.stoneWhite === 'stone-white.wav' && sounds.effects.capture === 'capture.wav' && sounds.effects.win === 'win.wav' && sounds.effects.lose === 'lose.wav', 'v0.7.2 keeps existing stone placement sounds and remaining flow sounds untouched', sounds && sounds.effects);
  assert(sounds.effects.thinkingCue === 'cue-thinking-soft.mp3' && sounds.effects.wrong === 'voice-q-sigh.mp3' && sounds.effects.wrongMature === 'voice-m-sigh.mp3', 'v0.7.2 review revision adds soft thinking cue and tsumego wrong-answer cues', sounds.effects);
  const qVoiceFiles = Object.values(sounds.voices || {}).flat();
  const mVoiceFiles = Object.values(sounds.voicesMature || {}).flat();
  assert(JSON.stringify(sounds.voices.thinking) === JSON.stringify(['cue-thinking-soft.mp3']) && JSON.stringify(sounds.voicesMature.thinking) === JSON.stringify(['cue-thinking-soft.mp3']), 'thinking voice replaced by soft glass cue in both forms', { q: sounds.voices.thinking, mature: sounds.voicesMature.thinking });
  assert(Object.keys(sounds.voices || {}).length === 8 && Object.keys(sounds.voicesMature || {}).length === 8 && qVoiceFiles.length >= 8 && mVoiceFiles.length >= 8, 'v0.7.2 audio manifest has separate 8-key Q-version and mature-version voice sets', { q: qVoiceFiles.length, mature: mVoiceFiles.length });
  assert(qVoiceFiles.concat(mVoiceFiles).every((f) => f === 'cue-thinking-soft.mp3' || /^voice-[qm]-.+\.mp3$/.test(f)) && !qVoiceFiles.concat(mVoiceFiles).some((f) => /voice-(happy|surprised|sad|fear|greeting)-/.test(f)), 'v0.7.2 character voices use only the new CC0 recordings + soft thinking cue; old female reaction WAVs are gone from the manifest', qVoiceFiles.concat(mVoiceFiles));
  const audioCheck = await run(`(() => ({ src: document.querySelector('#chat-source')?.textContent || '', voices: Object.keys(${JSON.stringify(sounds.voices)}), voicesMature: Object.keys(${JSON.stringify(sounds.voicesMature)}), effects: Object.keys(${JSON.stringify(sounds.effects)}), form: ${stateExpr}.form }))()`);
  assert(audioCheck.voices.length === 8 && audioCheck.voicesMature.length === 8 && audioCheck.effects.length === 13, 'audio manifest has 8 Q + 8 mature voice groups and 13 effects', audioCheck);
  assert(audioCheck.form === 'mature' || audioCheck.form === 'q', 'renderer exposes the active character form used to select the matching voice set', audioCheck.form);
  const audioEngine = await run('window.DafeiyuAudio ? window.DafeiyuAudio.getDebugState() : null');
  assert(audioEngine && audioEngine.files['stone-black.wav'] && audioEngine.files['stone-black.wav'].pool >= 6 && audioEngine.files['stone-white.wav'].pool >= 6 && audioEngine.files['cue-thinking-soft.mp3'], 'preloaded pooled audio engine has >=6 stone voices per colour and a thinking cue', audioEngine && { files: Object.keys(audioEngine.files).length, stoneBlack: audioEngine.files['stone-black.wav'], stoneWhite: audioEngine.files['stone-white.wav'] });

  assert(consoleErrors.length === 0, 'no renderer console errors', consoleErrors.slice(0, 5));
  log(`ALL ${passed.length} CHECKS PASSED`);
  log('OK');
};

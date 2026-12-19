'use strict';

// v0.7.2 契约与静态回归：更新提醒、CC0 音频替换、书架、滚轮/ESC、设置项移除、形势判断修复。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../../src/main/storage');
const pkg = require('../../package.json');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
function tempDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'dafeiyu-v072-test-')); }
function removeDir(dir) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ } }

test('v0.7.2 版本：package、静态页面与运行时备用版本同步', () => {
  assert.equal(pkg.version, '0.7.2');
  assert.equal(pkg.name, 'dafeiyu-go');
  const html = read('src/renderer/index.html');
  assert.equal((html.match(/v0\.7\.2/g) || []).length >= 4, true, 'index.html 应含 4 处以上 v0.7.2');
  assert.equal(/v0\.7\.1 · 测试版本|v0\.7\.1<\/span>|update-version-label">v0\.7\.1/.test(html), false, '页面不再残留旧版本号');
  assert.match(read('src/renderer/app.js'), /info:\s*\{\s*version:\s*'0\.7\.2'\s*\}/);
  assert.equal(read('src/renderer/puzzles.js').includes('大肥鱼GO v0.7.2'), true);
});

test('v0.7.2 settings：无边框→窗口迁移，坐标固定 letter，也保留全屏/窗口选择', () => {
  const dir = tempDir();
  try {
    const store = new Store({ dir });
    assert.equal(store.getSettings().windowMode, 'fullscreen');
    assert.equal(store.getSettings().coordinateStyle, 'letter');
    assert.equal(store.saveSettings({ windowMode: 'frameless' }).windowMode, 'window');
    assert.equal(store.saveSettings({ coordinateStyle: 'numeric' }).coordinateStyle, 'letter');
    assert.equal(store.saveSettings({ coordinateStyle: 'hanzi' }).coordinateStyle, 'letter');
    assert.equal(store.saveSettings({ coordinateStyle: 'bad' }).coordinateStyle, 'letter');
    assert.equal(store.saveSettings({ windowMode: 'window' }).windowMode, 'window');
    assert.equal(store.saveSettings({ windowMode: 'fullscreen' }).windowMode, 'fullscreen');
    // 模拟旧版 settings.json：numeric + frameless 都应在读取时归一
    const dir2 = tempDir();
    try {
      fs.writeFileSync(path.join(dir2, 'settings.json'), JSON.stringify({ version: 2, windowMode: 'frameless', coordinateStyle: 'hanzi' }), 'utf8');
      const s = new Store({ dir: dir2 }).getSettings();
      assert.equal(s.windowMode, 'window');
      assert.equal(s.coordinateStyle, 'letter');
    } finally { removeDir(dir2); }
  } finally { removeDir(dir); }
});

test('v0.7.2 声音：Q 版/成熟版双套新 CC0 语音，旧女性语音与旧按键 WAV 已移除，落子声保留', () => {
  const dir = path.join(ROOT, 'assets', 'sounds');
  const man = JSON.parse(read('assets/sounds/manifest.json'));
  const keys = ['greeting', 'happy', 'smirk', 'coquettish', 'surprised', 'pout', 'thinking', 'holding'];
  assert.equal(man.version, '0.7.2');
  assert.deepEqual(Object.keys(man.voices).sort(), keys.slice().sort());
  assert.deepEqual(Object.keys(man.voicesMature).sort(), keys.slice().sort());
  assert.equal(man.effects.stoneBlack, 'stone-black.wav');
  assert.equal(man.effects.stoneWhite, 'stone-white.wav');
  assert.equal(man.effects.uiClick, 'button-ui-click.mp3');
  assert.equal(man.effects.uiOption, 'button-crisp-tap.mp3');
  assert.equal(man.effects.uiOpen, 'button-toggle-on.mp3');
  assert.equal(man.effects.undo, 'button-toggle-off.mp3');
  assert.equal(man.effects.notify, 'button-deep-press.mp3');
  assert.equal(man.effects.thinkingCue, 'cue-thinking-soft.mp3');
  assert.equal(man.effects.wrong, 'voice-q-sigh.mp3');
  assert.equal(man.effects.wrongMature, 'voice-m-sigh.mp3');
  assert.deepEqual(man.voices.thinking, ['cue-thinking-soft.mp3']);
  assert.deepEqual(man.voicesMature.thinking, ['cue-thinking-soft.mp3']);
  for (const key of keys) {
    for (const set of [man.voices, man.voicesMature]) {
      assert.ok(Array.isArray(set[key]) && set[key].length >= 1 && set[key].length <= 3);
      for (const file of set[key]) {
        assert.ok(file === 'cue-thinking-soft.mp3' ? key === 'thinking' : /^voice-[qm]-.+\.mp3$/.test(file), '意外的语音文件 ' + file);
        assert.ok(fs.existsSync(path.join(dir, file)), '缺少 ' + file);
      }
    }
  }
  for (const file of Object.values(man.effects)) assert.ok(fs.existsSync(path.join(dir, file)), '缺少 ' + file);
  assert.equal(fs.existsSync(path.join(dir, 'stone-black.wav')), true);
  assert.equal(fs.existsSync(path.join(dir, 'stone-white.wav')), true);
  const leftovers = fs.readdirSync(dir).filter((n) => /^voice-.*\.wav$/.test(n));
  assert.deepEqual(leftovers, [], '旧女性语音必须已移除');
  for (const old of ['ui-click.wav', 'ui-option.wav', 'ui-open.wav', 'undo.wav', 'notify.wav']) {
    assert.equal(fs.existsSync(path.join(dir, old)), false, '旧合成按键音应已移除: ' + old);
  }
  assert.equal(fs.existsSync(path.join(dir, 'voice-m-hmm.mp3')), false, '未再引用的成熟版 Hmm 已移除');
  assert.match(read('src/renderer/app.js'), /state\.form === 'mature' \? \(sets\.voicesMature \|\| sets\.voices\)/);
});

test('v0.7.2 UI：更新弹窗、书架、移除坐标与无边框选项的 DOM 契约', () => {
  const html = read('src/renderer/index.html');
  for (const id of ['update-popup', 'btn-update-popup-action', 'btn-update-popup-ignore', 'btn-update-popup-close', 'update-popup-progress', 'update-popup-error']) {
    assert.ok(html.includes('id="' + id + '"'), '缺少 #' + id);
  }
  assert.match(html, />一键更新</);
  assert.match(html, />不再显示</);
  assert.equal(html.includes('opt-coordinate-style'), false, '坐标类型选项应从设置移除');
  assert.equal(html.includes('data-coordinate-style'), false);
  assert.equal(html.includes('data-mode="frameless"'), false, '无边框窗口选项应移除');
  assert.equal(html.includes('无边框'), false, '界面文案不应再提无边框模式');
  assert.equal(/坐标类型/.test(html), false, '设置里不再出现坐标类型');
  assert.match(html, /id="opt-window-mode"[^>]*class="seg seg--two"/);
  assert.equal(read('src/main/storage.js').includes("'frameless'"), true, '旧值 frameless 仍应被识别并迁移');
});

test('v0.7.2 行为契约：启动更新弹窗、判断窗切换、滚轮、学棋 ESC、书架随机一题', () => {
  const app = read('src/renderer/app.js');
  const study = read('src/renderer/study.js');
  const learn = read('src/renderer/learn.js');
  const puzzles = read('src/renderer/puzzles.js');
  // 1. 更新提醒
  for (const s of ['syncUpdatePopup', 'oneClickUpdate', 'ignoreUpdatePopup', 'closeUpdatePopup', 'UPDATE_IGNORE_KEY', 'updatePopupClosedVersion']) {
    assert.ok(app.includes(s), 'app.js 缺少 ' + s);
  }
  assert.match(read('src/main/main.js'), /checkForUpdates\(true\)/, '启动应自动检查更新');
  assert.equal(/setTimeout\([^)]*4000\)/.test(read('src/main/main.js')), false, '旧 4 秒延迟不应保留');
  // 2. 判断窗：可再次点击关闭、AI 思考期间可用、落子自动刷新
  assert.ok(app.includes('invalidateGameAnalysisForMove') && app.includes('refreshOpenAnalysis'));
  assert.equal(/state\.analysis = null; hideAnalysis\(\);\s*\n\s*renderAllGame\(\);/.test(app), false, 'AI 思考开始不应清掉小窗');
  assert.match(app, /const aDisabled = !g \|\| !!g\.result \|\| state\.counting/);
  assert.ok(!/const aDisabled = [^\n]*state\.aiThinking/.test(app), '按钮禁用条件不应包含 aiThinking');
  assert.ok(study.includes('reviewRunEstimate') && study.includes('reviewApplyEstimatePanel'));
  assert.ok(app.includes('runEstimate') && app.includes('renderEstimateOverlay') && app.includes('applyEstimatePanel'));
  assert.ok(read('src/renderer/go-estimate.js').includes('var THRESHOLD = 0.4;'));
  assert.equal(fs.existsSync(path.join(ROOT, 'src/renderer/go-territory.js')), false, '不再使用被替换的旧归属模块');
  assert.ok(read('src/main/katago.js').includes('includeOwnershipStdev = true'), '主进程 query 应请求 ownershipStdev');
  // 3. 复盘滚轮 / 学棋 ESC
  assert.ok(study.includes("board.addEventListener('wheel'") && study.includes("navigateReview(dy > 0 ? 'next' : 'prev')"));
  assert.ok(learn.includes('onDocKeydown') && learn.includes('addEventListener(\'keydown\', onDocKeydown, true)'));
  // 4. 书架与随机一题
  for (const s of ['BOOK_META', 'renderBookshelf', 'showBookshelf', 'openBook', 'randomPuzzle', 'btn-puzzle-random', 'data-book-id']) {
    assert.ok(puzzles.includes(s), 'puzzles.js 缺少 ' + s);
  }
  assert.match(puzzles, /var pool = state\.catalog\.puzzles\.filter\(function \(p\) \{ return isSolvable\(p\); \}\)/, '随机一题应只抽可判/参考题');
  assert.ok(fs.existsSync(path.join(ROOT, 'assets/tsumego/book-cover.png')));
  // 5. v0.7.2 审核修订：仅当前书内容、书内 UI 重做、去重复书名、复盘候选胜率/计算次数、气泡浮背景、音频可靠性、死活题音效
  assert.equal(puzzles.includes('puzzle-cats'), false, '书内不应再保留全部分类侧栏');
  assert.equal(puzzles.includes('puzzle-book-caption'), false, '书封下不应再重复一行书名');
  assert.ok(puzzles.includes('puzzle-book-rail') && puzzles.includes('puzzle-book-summary') && puzzles.includes('puzzle-book-mini-cover'), '书内双栏书桌 UI 应存在');
  assert.ok(puzzles.includes('playPuzzleStone') && puzzles.includes('playPuzzleWrong'), '死活题应有落子声/错着提示音');
  assert.ok(puzzles.includes("state.form === 'mature' ? 'wrongMature' : 'wrong'"));
  assert.ok(read('src/renderer/audio.js').includes('preloadManifest') && read('src/renderer/audio.js').includes('ensurePool') && read('src/renderer/audio.js').includes('IMMEDIATE_PRELOAD'));
  assert.ok(app.includes('DafeiyuAudio.play') && study.includes('DafeiyuAudio.play'));
  assert.ok(app.includes("playEffect('thinkingCue')") && !/playEffect\('notify'\);\s*\n\s*fireReaction\(\{ event: 'idle_nudge'/.test(app), '思考提醒应改用 thinkingCue');
  assert.ok(read('src/renderer/index.html').includes('src="audio.js"') && !read('src/renderer/index.html').includes('src="go-territory.js"'));
  const css = read('src/renderer/styles.css');
  assert.ok(/\.dialogue-panel\s*\{[^}]*background:\s*transparent/s.test(css), '对话框面板背景应去掉');
  assert.ok(css.includes('.ownership-square--b') && css.includes('.ownership-square--w') && !css.includes('.ownership-tile'), '形势判断改为 LizzieYzy Next 风格实心方块');
  assert.ok(study.includes('review-estimate-square') && !study.includes('review-own-dot'));
  assert.ok(app.includes('window.DafeiyuEstimate') && study.includes('window.DafeiyuEstimate') && app.includes('E.evaluate({') && study.includes('E.evaluate({'), '形势判断按 go-estimate.js 的 LizzieYzy Next 规则计算');
  assert.ok(read('src/renderer/go-estimate.js').includes('fourNeighbourSupport') && read('src/renderer/go-estimate.js').includes('leadText') && read('src/renderer/go-estimate.js').includes('rowsText') && read('src/renderer/go-estimate.js').includes('rowsHtml'), '阈值0.4/四邻过滤/盘面领先+旧面板两行文本');
  assert.ok(!app.includes('territoryStats') && !study.includes('territoryStats') && !app.includes('evaluateOwnershipTerritory'), '不再用废案自算点数/归属地作为形势判断');
  assert.ok(app.includes('window.DafeiyuEstimate.leadText') && app.includes('rowsHtml') && study.includes('window.DafeiyuEstimate.leadText') && study.includes('rowsHtml'), '只把 LizzieYzy 效果数值放进旧小窗两行正文');
  assert.ok(!app.includes('estimate-mode') && !app.includes('estimate-btn') && !app.includes('estimateAuto') && !study.includes('estimate-mode') && !study.includes('estimate-btn') && !study.includes('estimateAuto'), '恢复之前界面：不再有橄榄绿窗/表格/自动判断/数子模式/设置按钮');
  assert.ok(!css.includes('.analysis-panel.estimate-mode') && !css.includes('.estimate-table') && !css.includes('.estimate-btn') && !css.includes('.estimate-lead-text'), '橄榄绿大窗/表格/按钮样式已移除，旧宣纸小窗样式保留');
  assert.ok(app.includes('invalidateGameAnalysisForMove') && app.includes('盘面已变化，正在重新判断…') && app.includes('refreshOpenAnalysis') && !app.includes('estimateAuto'), '恢复旧版落子后自动刷新判断（无额外按钮）');
  assert.ok(!app.includes('盘面分差（未计贴目）') && !app.includes('scoreLead（含贴目') && !study.includes('盘面分差（未计贴目）'), '形势判断不再用贴目/scoreLead 口径（改回 LizzieYzy Next 的盘面领先）');
  assert.ok(!app.includes('黑方约 ') && !study.includes('黑方约 ') && !app.includes('白方约 ') && !study.includes('白方约 '), '不恢复旧版自算黑方/白方约目数');
  const studyCss = read('src/renderer/study.css');
  assert.ok(/\.review-candidate \{[\s\S]*?border-radius: 50%;[\s\S]*?\}/.test(studyCss) && /\.review-candidate \{[\s\S]*?aspect-ratio: 1 \/ 1;[\s\S]*?\}/.test(studyCss), '复盘候选点必须保持圆形');
  assert.ok(study.includes('review-cand-total') && study.includes('计算次数') && study.includes("' 次'"));
  assert.ok(!study.includes('>序号</span>'), '候选点列表不应再用序号/优先级列');
  assert.ok(study.includes("Math.round(mark.winrate * 100) + '%</span>'"), '棋盘候选标记应显示胜率');
  assert.ok(study.includes('(b.winrate - a.winrate)'), '候选点应按胜率排序列出');
});

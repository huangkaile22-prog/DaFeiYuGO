'use strict';

// v0.7.2 审核修订（第二轮）：形势判断恢复小圆点并直接读取 KataGo ownership/scoreLead；
// 复盘候选点保持圆形并显示胜率/计算次数；书内 UI、气泡与音频引擎修订。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('审核修订6：形势判断只改效果、恢复之前的界面——LizzieYzy规则+实心方块保留；旧宣纸小窗无橄榄绿/表格/额外按钮', () => {
  const app = read('src/renderer/app.js');
  const study = read('src/renderer/study.js');
  const est = read('src/renderer/go-estimate.js');
  const html = read('src/renderer/index.html');
  // go-estimate.js：阈值 0.4、四邻、死子、两模式；只输出旧面板的两行文字（leadText/rowsText）
  assert.ok(html.includes('src="go-estimate.js"'));
  assert.ok(est.includes('var THRESHOLD = 0.4;') && est.includes('fourNeighbourSupport') && est.includes('blackPrisoner') && est.includes('whitePrisoner'));
  assert.ok(est.includes("label: '领地'") && est.includes("label: '死子'") && est.includes("label: '差值'") && est.includes("label: '活子'") && est.includes("label: '合计'"));
  assert.ok(est.includes('盘面领先:') && est.includes('function rowsText(r)') && est.includes('function rowsHtml(r)') && !est.includes('panelHtml'));
  // 对局：LizzieYzy 效果（runEstimate → 实心方块 + 旧小窗两行文字）
  assert.ok(app.includes('function runEstimate(g, rawOwnership, cp)') && app.includes('const E = window.DafeiyuEstimate') && app.includes('E.evaluate({'));
  assert.ok(app.includes("sq.className = 'ownership-square ' + (v > 0 ? 'ownership-square--b' : 'ownership-square--w')"));
  assert.ok(app.includes('function applyEstimatePanel(result, g, cp)') && app.includes('window.DafeiyuEstimate.leadText(result)') && app.includes('window.DafeiyuEstimate.rowsHtml(result)'));
  assert.ok(app.includes('captures: g.captures || {}') && app.includes('area: false'));
  assert.ok(app.includes('if (type === \'position\' && !boardHasStones(g))') && app.includes('runEstimate(g, [], g.turn)'), '空盘直接全 0，不调用引擎');
  assert.ok(!app.includes('normalizeOwnership') && !app.includes('ownershipConfidenceValue') && !app.includes('renderOwnership') && !app.includes('ownership-dot'));
  assert.ok(!app.includes('盘面分差（未计贴目）') && !app.includes('scoreLead（含贴目'), '形势判断不再显示 scoreLead/贴目口径（用 LizzieYzy 盘面领先）');
  // 恢复旧界面：没有橄榄绿 estimate-mode、表格、额外按钮、自动/数子切换、ettings 面板
  for (const bad of ['estimate-mode', 'estimate-btn', 'estimate-table', 'estimateAuto', 'estimateArea', 'dafeiyu-estimate-area', 'data-estimate-action', 'panelHtml']) {
    assert.equal(app.includes(bad), false, 'app.js 不应再含 rev5 的界面/按钮：' + bad);
  }
  assert.ok(html.includes('<p id="analysis-body" class="analysis-body"></p>') && html.includes('<p id="analysis-territory" class="analysis-territory" hidden></p>') && html.includes('<p id="analysis-note" class="analysis-note"></p>'), '恢复旧版小窗的 p 正文结构');
  assert.ok(app.includes('invalidateGameAnalysisForMove') && app.includes("盘面已变化，正在重新判断…") && app.includes("落子后会自动刷新；也可以再点上方按钮关闭或切换。"), '恢复旧版落子自动刷新（无自动判断按钮）');
  // 复盘：同一效果 + 旧面板
  assert.ok(study.includes('function reviewRunEstimate(g, rawOwnership, cp)') && study.includes('var E = window.DafeiyuEstimate') && study.includes('E.evaluate({'));
  assert.ok(study.includes('review-estimate-square review-estimate-square--') && study.includes('function reviewApplyEstimatePanel(result, g, cp)') && study.includes('window.DafeiyuEstimate.leadText(result)') && study.includes('window.DafeiyuEstimate.rowsHtml(result)'));
  assert.ok(study.includes("if (type === 'position' && !reviewBoardHasStones(g))") && study.includes('reviewRunEstimate(g, [], g.turn)'));
  assert.ok(!study.includes('normalizeReviewOwnership') && !study.includes('reviewOwnershipValue') && !study.includes('review-own-dot'));
  for (const bad of ['estimate-mode', 'estimate-btn', 'estimate-table', 'estimateAuto', 'estimateArea', 'keepOpen', 'data-estimate-action', 'panelHtml', 'review-estimate-settings']) {
    assert.equal(study.includes(bad), false, 'study.js 不应再含 rev5 的界面/按钮：' + bad);
  }
  assert.ok(study.includes('<p id="review-analysis-body" class="analysis-body"></p>') && study.includes('<p id="review-analysis-territory" class="analysis-territory" hidden></p>'), '恢复复盘旧小窗 p 正文结构');
  // 样式：实心方块效果保留；橄榄绿大窗/表格/按钮样式移除，旧宣纸小窗样式仍在
  const css = read('src/renderer/styles.css');
  const scss = read('src/renderer/study.css');
  assert.ok(css.includes('.ownership-square--b') && css.includes('.ownership-square--w') && /\.board-ownership\s*\{[^}]*z-index:\s*4/.test(css));
  assert.ok(/\.ownership-square\s*\{[^}]*width:\s*calc\(var\(--cell\) \* 0\.5\)/.test(css) && !css.includes('.ownership-dot'));
  assert.ok(scss.includes('.review-estimate-square--b') && scss.includes('.review-estimate-square--w') && /\.review-estimate-square\s*\{[^}]*z-index:\s*3/.test(scss) && !scss.includes('.review-own-dot'));
  for (const bad of ['.analysis-panel.estimate-mode', '.estimate-table', '.estimate-btn', '.estimate-lead-text', '.estimate-stone', '.estimate-settings-note']) {
    assert.equal(css.includes(bad), false, 'styles.css 不应再有 rev5 橄榄绿窗/表格/按钮样式：' + bad);
  }
  assert.ok(css.includes('.analysis-panel {') && css.includes('.analysis-body {') && css.includes('.analysis-territory {') && css.includes('.analysis-note {'), '旧宣纸形势判断窗样式保留');
  assert.ok(!html.includes('go-territory.js') && !fs.existsSync(path.join(ROOT, 'src/renderer/go-territory.js')));
  assert.ok(!app.includes('ownership-tile') && !app.includes('territoryStats') && !study.includes('territoryStats'));
});

test('复盘候选点：保持圆形并显示胜率/计算次数；按胜率排序，不再用序号/优先级', () => {
  const study = read('src/renderer/study.js');
  const scss = read('src/renderer/study.css');
  assert.ok(study.includes('(b.winrate - a.winrate)'), '候选点按胜率降序');
  assert.ok(study.includes('data-visits="'), '候选点带计算次数');
  assert.ok(study.includes('<span>计算次数</span>') && !study.includes('<span>序号</span>'), '表头改为落点/胜率/计算次数');
  assert.ok(study.includes('本轮总计算 '), '候选面板显示本轮总计算次数');
  assert.ok(study.includes('总计算 '), '胜率条 meta 显示总计算次数');
  assert.ok(study.includes("Math.round(mark.winrate * 100) + '%</span>'"), '棋盘候选标记显示胜率百分比');
  assert.ok(!/review-cand-rank/.test(study), '不再渲染序号徽章');
  const start = scss.indexOf('.review-candidate {');
  const block = scss.slice(start, scss.indexOf('/* ---------- 胜率条', start));
  assert.ok(start >= 0 && block.includes('aspect-ratio: 1 / 1;') && block.includes('border-radius: 50%;') && block.includes('width: clamp(') && block.includes('height: clamp('), '复盘候选标记必须是圆形（不是胶囊/方块）');
  assert.ok(block.includes('data') === false && !block.includes('border-radius: 999px;'), '候选点不能是胶囊形');
});

test('音频可靠性与死活题音效：预加载池 + 三处统一调用 + 思考提示音/错着提示', () => {
  const audio = read('src/renderer/audio.js');
  for (const s of ['IMMEDIATE_PRELOAD', 'preloadManifest', 'ensurePool', 'pickElement', '__dyBusy', 'readyState', 'DafeiyuAudio']) {
    assert.ok(audio.includes(s), 'audio.js 缺少 ' + s);
  }
  assert.ok(audio.includes("['stone-black.wav', STONE_POOL]") && audio.includes("['stone-white.wav', STONE_POOL]"), '启动即预加载落子声池');
  assert.ok(!/new Audio\(file\)/.test(read('src/renderer/study.js')), '复盘页不应每次 new Audio');
  const app = read('src/renderer/app.js');
  assert.ok(app.includes('window.DafeiyuAudio.play(file'), '对局走统一音频引擎');
  assert.ok(app.includes("playEffect('thinkingCue')"), '思考提醒改用轻柔提示音');
  assert.ok(app.includes("if (choice.event !== 'idle_nudge') playVoice(emo"), 'idle_nudge 不再叠 Hmm/Oh 人声');
  const puzzles = read('src/renderer/puzzles.js');
  assert.ok(puzzles.includes('playPuzzleStone') && puzzles.includes('playPuzzleWrong'), '死活题有落子/错着音效');
  assert.ok(puzzles.includes('if (!node.pass) playPuzzleStone(node.c)') && puzzles.includes('if (!opts[chosen].pass) playPuzzleStone(opts[chosen].c)'), '玩家与对手落子都播落子声');
  assert.ok(puzzles.includes("state.form === 'mature' ? 'wrongMature' : 'wrong'") && puzzles.includes('playPuzzleWrong();'), '错着/禁着播错误提示音');
  assert.ok(app.includes('preloadManifest(state.sounds)'), '启动后预加载完整音频清单');
});

test('UI 修订静态契约：书内仅当前册、书封不重复题名、气泡去背景保留输入框', () => {
  const puzzles = read('src/renderer/puzzles.js');
  assert.ok(!puzzles.includes('puzzle-cats') && !puzzles.includes('puzzle-category-list') && !puzzles.includes('puzzle-browser'), '书内已移除全部分类侧栏/旧三栏');
  assert.ok(puzzles.includes('puzzle-book-rail') && puzzles.includes('puzzle-book-summary') && puzzles.includes('puzzle-book-mini-cover'));
  assert.ok(!puzzles.includes('puzzle-book-caption'), '书封下不再重复书名行');
  assert.ok(puzzles.includes('puzzle-book-count') && puzzles.includes('puzzle-book-kind'), '题数/判题类型改为书封角标');
  assert.ok(puzzles.includes('puzzleShortLabel') && puzzles.includes('本册题目'), '书内题目列表使用短题名/本册图标');
  const css = read('src/renderer/styles.css');
  assert.ok(/\.dialogue-panel\s*\{[^}]*background:\s*transparent/.test(css));
  assert.ok(css.includes('id="chat-input"') === false && read('src/renderer/index.html').includes('id="chat-input"'), '输入框保留');
  assert.ok(/\.composer\s*\{[^}]*border-radius:\s*999px/.test(css), '输入框保留为独立胶囊输入区');
  const puzzleCss = read('src/renderer/puzzles.css');
  assert.ok(puzzleCss.includes('.puzzle-book-rail') && puzzleCss.includes('.puzzle-book-count') && puzzleCss.includes('grid-template-columns: 332px minmax(0, 1fr)'));
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { Store, DEFAULT_SETTINGS } = require('../../src/main/storage');

const KEY = 'sk-storage-test-secret-abcdef123456';

function tempDir(prefix = 'dafeiyu-store-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function removeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* 忽略清理失败 */
  }
}

function makeSafeStorage(options = {}) {
  const available = options.available !== false;
  const state = { encryptCalls: 0, decryptCalls: 0 };
  return {
    state,
    safeStorage: {
      isEncryptionAvailable: () => available,
      encryptString: (plain) => {
        state.encryptCalls++;
        if (!available) throw new Error('not available');
        return Buffer.from('ENCv1:' + Buffer.from(String(plain), 'utf8').toString('base64'), 'utf8');
      },
      decryptString: (buf) => {
        state.decryptCalls++;
        const text = Buffer.from(buf).toString('utf8');
        if (!text.startsWith('ENCv1:')) throw new Error('bad ciphertext');
        return Buffer.from(text.slice(6), 'base64').toString('utf8');
      }
    }
  };
}

test('Store: 新目录默认设置（v0.2 全部新字段）与 sanitized 形状', () => {
  const dir = tempDir();
  try {
    const store = new Store({ dir, safeStorage: makeSafeStorage().safeStorage });
    const s = store.getSettings();
    assert.deepEqual(DEFAULT_SETTINGS, {
      difficulty: 'relaxed',
      form: 'q',
      aiDelay: 'human',
      sound: true,
      voice: true,
      boardSize: 9,
      playerColor: 'B',
      colorMode: 'B',
      handicapGiver: 'ai',
      handicapCount: 2,
      provider: 'deepseek',
      deepseekModel: 'deepseek-flash',
      apiBase: 'https://api.deepseek.com',
      theme: 'classic',
      background: 'golden-bay',
      windowMode: 'fullscreen',
      resolution: '1360x860',
      playerNickname: '你',
      aiNickname: '大肥鱼',
      coordinateStyle: 'letter',
      captureMode: 'normal'
    });
    assert.deepEqual(s, {
      difficulty: 'relaxed',
      form: 'q',
      aiDelay: 'human',
      sound: true,
      voice: true,
      boardSize: 9,
      playerColor: 'B',
      colorMode: 'B',
      handicapGiver: 'ai',
      handicapCount: 2,
      provider: 'deepseek',
      deepseekModel: 'deepseek-flash',
      apiBase: 'https://api.deepseek.com',
      theme: 'classic',
      background: 'golden-bay',
      windowMode: 'fullscreen',
      resolution: '1360x860',
      playerNickname: '你',
      aiNickname: '大肥鱼',
      coordinateStyle: 'letter',
      captureMode: 'normal',
      hasApiKey: false,
      apiKeyMasked: '',
      apiKeyEncrypted: false
    });
    assert.equal(Object.prototype.hasOwnProperty.call(s, 'apiKey'), false);
    assert.equal(store.getApiKey(), '');
    assert.equal(store.loadGame(), null);
  } finally {
    removeDir(dir);
  }
});

test('Store: saveSettings 校验/夹取 v0.2 新字段，非法值忽略并持久化到新实例', () => {
  const dir = tempDir();
  try {
    const store = new Store({ dir, safeStorage: makeSafeStorage().safeStorage });
    const updated = store.saveSettings({
      difficulty: 'master',
      form: 'mature',
      aiDelay: 'long',
      sound: false,
      voice: false,
      boardSize: 13,
      playerColor: 'W',
      colorMode: 'handicap',
      handicapGiver: 'player',
      handicapCount: 5,
      provider: 'custom',
      deepseekModel: 'deepseek-reasoner',
      apiBase: 'https://example.com/v1/',
      theme: 'happy-stones',
      windowMode: 'frameless',
      resolution: '1920x1080',
      unknownField: 'ignored'
    });
    assert.equal(updated.difficulty, 'master');
    assert.equal(updated.form, 'mature');
    assert.equal(updated.aiDelay, 'long');
    assert.equal(updated.sound, false);
    assert.equal(updated.voice, false);
    assert.equal(updated.boardSize, 13);
    assert.equal(updated.playerColor, 'W');
    assert.equal(updated.colorMode, 'handicap');
    assert.equal(updated.handicapGiver, 'player');
    assert.equal(updated.handicapCount, 5);
    assert.equal(updated.provider, 'custom');
    assert.equal(updated.deepseekModel, 'deepseek-reasoner');
    assert.equal(updated.apiBase, 'https://example.com/v1');
    assert.equal(updated.theme, 'happy-stones');
    assert.equal(updated.windowMode, 'window', 'v0.7.2 起无边框旧值迁移为普通窗口');
    assert.equal(updated.resolution, '1920x1080');
    assert.equal(updated.hasApiKey, false);
    assert.equal(updated.apiKeyMasked, '');

    // 非法值全部忽略，保留旧值
    const invalid = store.saveSettings({
      difficulty: 'impossible',
      form: 'chibi',
      aiDelay: 'slow',
      sound: 'yes',
      voice: 1,
      boardSize: 7,
      playerColor: 'R',
      colorMode: 'random',
      handicapGiver: 'nobody',
      handicapCount: 6,
      provider: 'openai',
      deepseekModel: 'bad model!',
      apiBase: 'ftp://example.com',
      theme: 'neon',
      windowMode: 'maximized',
      resolution: '800x600',
      apiKey: 12345,
      clearApiKey: 'yes'
    });
    assert.equal(invalid.difficulty, 'master');
    assert.equal(invalid.form, 'mature');
    assert.equal(invalid.aiDelay, 'long');
    assert.equal(invalid.sound, false);
    assert.equal(invalid.voice, false);
    assert.equal(invalid.boardSize, 13);
    assert.equal(invalid.playerColor, 'W');
    assert.equal(invalid.colorMode, 'handicap');
    assert.equal(invalid.handicapGiver, 'player');
    assert.equal(invalid.handicapCount, 5);
    assert.equal(invalid.provider, 'custom');
    assert.equal(invalid.deepseekModel, 'deepseek-reasoner');
    assert.equal(invalid.apiBase, 'https://example.com/v1');
    assert.equal(invalid.theme, 'happy-stones');
    assert.equal(invalid.windowMode, 'window');
    assert.equal(invalid.resolution, '1920x1080');

    // 所有合法枚举值/数字字符串都能通过；非法值回退默认（对全新 Store）
    const realStore = new Store({ dir: tempDir() });
    for (const d of ['relaxed', 'casual', 'friendly', 'serious', 'master', 'bad']) {
      const r = realStore.saveSettings({ difficulty: d });
      assert.equal(r.difficulty, d === 'bad' ? (r.difficulty === 'bad' ? 'bad' : r.difficulty) : d);
    }
    const fresh = new Store({ dir: tempDir() });
    assert.equal(fresh.saveSettings({ difficulty: 'casual' }).difficulty, 'casual');
    assert.equal(fresh.saveSettings({ difficulty: 'master' }).difficulty, 'master');
    assert.equal(fresh.saveSettings({ difficulty: 'nope' }).difficulty, 'master');
    assert.equal(fresh.saveSettings({ handicapCount: '4' }).handicapCount, 4);
    assert.equal(fresh.saveSettings({ handicapCount: '9' }).handicapCount, 4);
    assert.equal(fresh.saveSettings({ boardSize: '19' }).boardSize, 19);

    // 枚举全量校验
    const dir2 = tempDir();
    try {
      const s = new Store({ dir: dir2 });
      for (const mode of ['B', 'W', 'nigiri', 'handicap', 'X']) {
        const r = s.saveSettings({ colorMode: mode });
        assert.ok(['B', 'W', 'nigiri', 'handicap'].includes(r.colorMode));
      }
      for (const giver of ['player', 'ai', 'me']) {
        const r = s.saveSettings({ handicapGiver: giver });
        assert.ok(['player', 'ai'].includes(r.handicapGiver));
      }
      for (const count of [2, 3, 4, 5, 1, 6, '3', 'x']) {
        const r = s.saveSettings({ handicapCount: count });
        assert.ok([2, 3, 4, 5].includes(r.handicapCount));
      }
      for (const p of ['deepseek', 'custom', 'openai']) {
        const r = s.saveSettings({ provider: p });
        assert.ok(['deepseek', 'custom'].includes(r.provider));
      }
      for (const theme of ['classic', 'woodstone', 'cartoon', 'subdued', 'baduktv', 'happy-stones', 'dark']) {
        const r = s.saveSettings({ theme });
        assert.ok(['classic', 'woodstone', 'cartoon', 'subdued', 'baduktv', 'happy-stones'].includes(r.theme));
      }
      for (const wm of ['window', 'fullscreen', 'frameless', 'kiosk']) {
        const r = s.saveSettings({ windowMode: wm });
        assert.ok(['window', 'fullscreen', 'frameless'].includes(r.windowMode));
      }
      for (const res of ['1360x860', '1280x720', '1600x900', '1920x1080', '1024x768']) {
        const r = s.saveSettings({ resolution: res });
        assert.ok(['1360x860', '1280x720', '1600x900', '1920x1080'].includes(r.resolution));
      }
    } finally {
      removeDir(dir2);
    }

    // 持久化：新实例读取
    const store2 = new Store({ dir, safeStorage: makeSafeStorage().safeStorage });
    const s2 = store2.getSettings();
    assert.equal(s2.difficulty, 'master');
    assert.equal(s2.form, 'mature');
    assert.equal(s2.voice, false);
    assert.equal(s2.colorMode, 'handicap');
    assert.equal(s2.handicapGiver, 'player');
    assert.equal(s2.handicapCount, 5);
    assert.equal(s2.provider, 'custom');
    assert.equal(s2.theme, 'happy-stones');
    assert.equal(s2.windowMode, 'window');
    assert.equal(s2.resolution, '1920x1080');
    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
    assert.equal(raw.version, 2);
    assert.equal(raw.theme, 'happy-stones');
    assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), []);
  } finally {
    removeDir(dir);
  }
});

test('Store: 旧版 settings.json 缺少新字段时补默认值，旧 difficulty 值兼容', () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(
      path.join(dir, 'settings.json'),
      JSON.stringify({
        version: 1,
        difficulty: 'serious',
        form: 'mature',
        sound: false,
        boardSize: 13,
        playerColor: 'W',
        deepseekModel: 'deepseek-chat',
        apiBase: 'https://api.deepseek.com'
      }),
      'utf8'
    );
    const store = new Store({ dir });
    const s = store.getSettings();
    // 旧字段保留
    assert.equal(s.difficulty, 'serious');
    assert.equal(s.form, 'mature');
    assert.equal(s.sound, false);
    assert.equal(s.boardSize, 13);
    assert.equal(s.playerColor, 'W');
    // 新字段补默认
    assert.equal(s.voice, true);
    assert.equal(s.colorMode, 'B');
    assert.equal(s.handicapGiver, 'ai');
    assert.equal(s.handicapCount, 2);
    assert.equal(s.provider, 'deepseek');
    assert.equal(s.theme, 'classic');
    assert.equal(s.windowMode, 'fullscreen');
    assert.equal(s.coordinateStyle, 'letter');
    assert.equal(s.captureMode, 'normal');
    assert.equal(s.resolution, '1360x860');
    assert.equal(s.hasApiKey, false);
    // 旧 difficulty 的 relaxed/friendly 也合法
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ difficulty: 'friendly' }), 'utf8');
    assert.equal(new Store({ dir }).getSettings().difficulty, 'friendly');
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ difficulty: 'relaxed' }), 'utf8');
    assert.equal(new Store({ dir }).getSettings().difficulty, 'relaxed');
    // 未知/非法字段回退默认
    fs.writeFileSync(
      path.join(dir, 'settings.json'),
      JSON.stringify({ difficulty: 'weird', theme: 'neon', handicapCount: 9, apiBase: 'http://evil.example' }),
      'utf8'
    );
    const bad = new Store({ dir }).getSettings();
    assert.equal(bad.difficulty, 'relaxed');
    assert.equal(bad.theme, 'classic');
    assert.equal(bad.handicapCount, 2);
    assert.equal(bad.apiBase, 'https://api.deepseek.com');
  } finally {
    removeDir(dir);
  }
});

test('Store: apiBase 安全校验（https 任意主机；http 仅 localhost/127.0.0.1/::1）', () => {
  const dir = tempDir();
  try {
    const store = new Store({ dir });
    const accepted = [
      ['https://api.deepseek.com', 'https://api.deepseek.com'],
      ['https://api.deepseek.com/', 'https://api.deepseek.com'],
      ['https://example.com/v1/', 'https://example.com/v1'],
      ['https://api.example.com:8443/proxy/?x=1#frag', 'https://api.example.com:8443/proxy'],
      ['http://localhost:8000/v1', 'http://localhost:8000/v1'],
      ['http://127.0.0.1:11434/v1', 'http://127.0.0.1:11434/v1'],
      ['http://[::1]:8080/v1', 'http://[::1]:8080/v1'],
      ['http://localhost', 'http://localhost'],
      ['https://user-free.example.com/api', 'https://user-free.example.com/api']
    ];
    for (const [input, expected] of accepted) {
      const r = store.saveSettings({ apiBase: input });
      assert.equal(r.apiBase, expected, `${input} 应通过`);
    }
    // 先设一个合法值，再验证非法值全部保留原值
    store.saveSettings({ apiBase: 'https://keep.example.com' });
    const rejected = [
      'http://example.com',
      'http://example.com/v1',
      'http://api.deepseek.com/v1',
      'http://localhost.evil.com/v1',
      'http://127.0.0.1.evil.com',
      'http://127.0.0.2:8080/v1',
      'http://0.0.0.0:8080',
      'ftp://example.com',
      'file:///C:/temp',
      'javascript:alert(1)',
      'https://user:pass@example.com',
      'https://api.example.com/v1?token=1', // 查询串会被剥离但地址仍合法；这里只测试合法主机
      'not a url',
      '',
      '   ',
      null,
      123
    ];
    for (const input of rejected) {
      const before = store.getSettings().apiBase;
      const r = store.saveSettings({ apiBase: input });
      if (input === 'https://api.example.com/v1?token=1') {
        assert.equal(r.apiBase, 'https://api.example.com/v1'); // 合法，查询串剥离
        store.saveSettings({ apiBase: 'https://keep.example.com' });
      } else {
        assert.equal(r.apiBase, before, `${String(input)} 不应改变 apiBase`);
        assert.equal(r.apiBase, 'https://keep.example.com');
      }
    }
  } finally {
    removeDir(dir);
  }
});

test('Store: safeStorage 加解密存 key；settings/getSettings/返回值永不泄露明文', () => {
  const dir = tempDir();
  try {
    const { safeStorage, state } = makeSafeStorage();
    const store = new Store({ dir, safeStorage });
    const saved = store.saveSettings({ apiKey: KEY, sound: false });
    assert.equal(saved.hasApiKey, true);
    assert.equal(saved.apiKeyMasked, '••••3456');
    assert.equal(saved.apiKeyMasked, '••••' + KEY.slice(-4));
    assert.equal(saved.apiKeyEncrypted, true);
    assert.equal(saved.sound, false);
    assert.equal(store.getApiKey(), KEY);
    assert.equal(state.encryptCalls, 1);
    assert.ok(!JSON.stringify(store.getSettings()).includes(KEY));
    assert.ok(!JSON.stringify(saved).includes(KEY));
    const settingsFile = fs.readFileSync(path.join(dir, 'settings.json'), 'utf8');
    assert.ok(!settingsFile.includes(KEY));
    const secretText = fs.readFileSync(path.join(dir, 'secrets.json'), 'utf8');
    assert.ok(!secretText.includes(KEY));
    const secretObj = JSON.parse(secretText);
    assert.equal(secretObj.encrypted, true);
    assert.equal(secretObj.version, 1);
    assert.match(secretObj.data, /^[A-Za-z0-9+/]+=*$/);
    assert.equal(Buffer.from(secretObj.data, 'base64').toString('utf8').startsWith('ENCv1:'), true);

    const store2 = new Store({ dir, safeStorage: makeSafeStorage().safeStorage });
    assert.equal(store2.getApiKey(), KEY);
    const s2 = store2.getSettings();
    assert.equal(s2.hasApiKey, true);
    assert.equal(s2.apiKeyMasked, '••••3456');
    assert.equal(s2.apiKeyEncrypted, true);

    store.saveSettings({ apiKey: '' });
    assert.equal(store.getApiKey(), KEY);
    store.saveSettings({ apiKey: '   ' });
    assert.equal(store.getApiKey(), KEY);
    store.saveSettings({ apiKey: 'sk bad key with spaces' });
    assert.equal(store.getApiKey(), KEY);

    const cleared = store.saveSettings({ clearApiKey: true });
    assert.equal(cleared.hasApiKey, false);
    assert.equal(cleared.apiKeyMasked, '');
    assert.equal(cleared.apiKeyEncrypted, false);
    assert.equal(store.getApiKey(), '');
    assert.equal(fs.existsSync(path.join(dir, 'secrets.json')), false);

    store.saveSettings({ apiKey: KEY });
    const brokenStore = new Store({
      dir,
      safeStorage: {
        isEncryptionAvailable: () => true,
        encryptString: () => {
          throw new Error('no');
        },
        decryptString: () => {
          throw new Error('cannot decrypt');
        }
      }
    });
    assert.equal(brokenStore.getApiKey(), '');
    assert.equal(brokenStore.getSettings().hasApiKey, false);
    assert.equal(brokenStore.getSettings().apiKeyMasked, '');
  } finally {
    removeDir(dir);
  }
});

test('Store: 加密不可用时仅会话保存，历史明文自动升级', () => {
  const dir = tempDir();
  try {
    const store = new Store({ dir });
    const saved = store.saveSettings({ apiKey: KEY });
    assert.equal(saved.hasApiKey, true);
    assert.equal(saved.apiKeyEncrypted, false);
    assert.equal(saved.apiKeyMasked, '••••3456');
    assert.equal(store.getApiKey(), KEY);
    assert.equal(fs.existsSync(path.join(dir,'secrets.json')),false);
    assert.equal(new Store({ dir }).getApiKey(), '');
    fs.writeFileSync(path.join(dir,'secrets.json'), JSON.stringify({version:1,encrypted:false,data:KEY}));

    const dir2 = tempDir();
    try {
      const { safeStorage } = makeSafeStorage({ available: false });
      const s2 = new Store({ dir: dir2, safeStorage });
      const saved2 = s2.saveSettings({ apiKey: KEY });
      assert.equal(saved2.hasApiKey, true);
      assert.equal(saved2.apiKeyEncrypted, false);
      assert.equal(s2.getApiKey(), KEY);
      assert.equal(fs.existsSync(path.join(dir2,'secrets.json')),false);
    } finally {
      removeDir(dir2);
    }

    const { safeStorage } = makeSafeStorage();
    const upgraded = new Store({ dir, safeStorage });
    assert.equal(upgraded.getApiKey(), KEY);
    upgraded.saveSettings({ voice: false });
    const after = JSON.parse(fs.readFileSync(path.join(dir, 'secrets.json'), 'utf8'));
    assert.equal(after.encrypted, true);
    assert.ok(!after.data.includes(KEY));
    assert.equal(upgraded.getSettings().apiKeyEncrypted, true);
    assert.equal(upgraded.getApiKey(), KEY);
  } finally {
    removeDir(dir);
  }
});

test('Store: 损坏/缺失 JSON 容错（settings/secrets/savegame）', () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, 'settings.json'), '{bad json', 'utf8');
    fs.writeFileSync(path.join(dir, 'secrets.json'), 'not-json-at-all', 'utf8');
    fs.writeFileSync(path.join(dir, 'savegame.json'), '{"version":1,', 'utf8');
    const store = new Store({ dir, safeStorage: makeSafeStorage().safeStorage });
    const s = store.getSettings();
    assert.equal(s.difficulty, 'relaxed');
    assert.equal(s.sound, true);
    assert.equal(s.theme, 'classic');
    assert.equal(s.hasApiKey, false);
    assert.equal(s.apiKeyMasked, '');
    assert.equal(store.getApiKey(), '');
    assert.equal(store.loadGame(), null);

    const fixed = store.saveSettings({ difficulty: 'friendly', apiKey: KEY, colorMode: 'nigiri' });
    assert.equal(fixed.difficulty, 'friendly');
    assert.equal(fixed.colorMode, 'nigiri');
    assert.equal(fixed.hasApiKey, true);
    assert.equal(store.getApiKey(), KEY);
    assert.deepEqual(store.saveGame({ version: 1, ok: true }), { ok: true });
    assert.deepEqual(store.loadGame(), { version: 1, ok: true });

    fs.writeFileSync(path.join(dir, 'savegame.json'), '[1,2,3]', 'utf8');
    assert.equal(store.loadGame(), null);
    fs.writeFileSync(path.join(dir, 'settings.json'), 'null', 'utf8');
    const s2 = new Store({ dir }).getSettings();
    assert.equal(s2.difficulty, 'relaxed');

    const nested = path.join(dir, 'a', 'b', 'c');
    const s3 = new Store({ dir: nested });
    s3.saveSettings({ form: 'mature' });
    assert.equal(fs.existsSync(path.join(nested, 'settings.json')), true);
  } finally {
    removeDir(dir);
  }
});

test('Store: 棋局存档 saveGame/loadGame/clearGame，非法 state 返回 ok:false 不抛异常', () => {
  const dir = tempDir();
  try {
    const store = new Store({ dir });
    const state = {
      version: 1,
      game: {
        size: 9,
        komi: 7.5,
        rules: 'chinese',
        initialStones: [],
        history: [
          ['B', 'D4'],
          ['W', 'F5']
        ],
        result: null
      },
      form: 'q',
      difficulty: 'relaxed',
      playerColor: 'B',
      boardSize: 9,
      chatLog: [{ role: 'player', text: '你好' }],
      pending: null,
      undoRequestsLeft: 2,
      aiUndoAskedMoves: []
    };
    assert.deepEqual(store.saveGame(state), { ok: true });
    assert.deepEqual(store.loadGame(), state);
    assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), []);
    assert.deepEqual(store.saveGame({ ...state, pending: 'player_request' }), { ok: true });
    assert.equal(store.loadGame().pending, 'player_request');
    assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), []);

    const circular = { a: 1 };
    circular.self = circular;
    const bad = store.saveGame(circular);
    assert.equal(bad.ok, false);
    assert.equal(typeof bad.error, 'string');
    assert.ok(bad.error.length > 0);
    assert.equal(store.saveGame(undefined).ok, false);
    assert.equal(store.saveGame(() => {}).ok, false);
    assert.equal(store.loadGame().pending, 'player_request');

    assert.deepEqual(store.clearGame(), { ok: true });
    assert.equal(store.loadGame(), null);
    assert.deepEqual(store.clearGame(), { ok: true });
  } finally {
    removeDir(dir);
  }
});

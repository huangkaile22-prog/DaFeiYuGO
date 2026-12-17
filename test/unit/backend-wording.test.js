'use strict';

// 玩家可见台词 / 模型提示词中不允许再出现 v0.1 的“海边”场景旧称。
const test = require('node:test');
const assert = require('node:assert/strict');
const { DialogueService, GO_KNOWLEDGE } = require('../../src/main/dialogue.js');

function makeStore() {
  return {
    getSettings() {
      return {
        difficulty: 'relaxed', form: 'mature', sound: true, boardSize: 9,
        playerColor: 'B', aiColor: 'W', deepseekModel: 'deepseek-flash',
        apiBase: 'https://api.deepseek.com', hasApiKey: false, apiKeyMasked: '',
      };
    },
    getApiKey() { return ''; },
  };
}

test('v0.2 玩家可见文案与提示词知识块不含“海边”旧称', async () => {
  const svc = new DialogueService({ store: makeStore() });
  const chat = await svc.chat({
    message: '你是谁', form: 'mature', difficulty: 'relaxed', boardSize: 9, moveNumber: 0,
    playerColor: 'B', aiColor: 'W', pending: null, canPlayerUndo: false, undoRequestsLeft: 2,
    lastMoves: [], chatHistory: [],
  });
  assert.equal(chat.source, 'fallback');
  assert.doesNotMatch(chat.reply, /海边/);
  const greet = await svc.reaction({
    event: 'greeting', form: 'mature', difficulty: 'relaxed', boardSize: 9, moveNumber: 0,
    playerColor: 'B', aiColor: 'W', allowUndoRequest: false, undoRequestsLeft: 2,
    opening: { mode: 'normal' },
  });
  assert.doesNotMatch(greet.line, /海边/);
  assert.doesNotMatch(GO_KNOWLEDGE, /海边/);
});

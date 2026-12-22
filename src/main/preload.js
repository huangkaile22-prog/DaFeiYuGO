'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// 渲染进程只能通过这里暴露的窄接口访问主进程。
// 注意：任何情况下都不提供读取 API Key 明文的方法。
contextBridge.exposeInMainWorld('dafeiyu', {
  getInfo: () => ipcRenderer.invoke('app:info'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  getManifests: () => ipcRenderer.invoke('assets:manifests'),
  getTsumegoCatalog: () => ipcRenderer.invoke('tsumego:catalog'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  loadGame: () => ipcRenderer.invoke('game:load'),
  saveGame: (state) => ipcRenderer.invoke('game:save', state),
  clearGame: () => ipcRenderer.invoke('game:clear'),
  listRecords: () => ipcRenderer.invoke('records:list'),
  saveRecord: (record) => ipcRenderer.invoke('records:save', record),
  getRecord: (id) => ipcRenderer.invoke('records:get', id),
  deleteRecord: (id) => ipcRenderer.invoke('records:delete', id),
  exportSgf: (payload) => ipcRenderer.invoke('export:sgf', payload),
  exportLogs: () => ipcRenderer.invoke('logs:export'),
  logsStatus: () => ipcRenderer.invoke('logs:status'),
  logEvent: (payload) => {
    try { ipcRenderer.send('logs:renderer', payload); } catch { /* 忽略日志发送失败 */ }
  },
  // v0.8.1：轻量存活信号，供主进程发现渲染层静默卡死并自动恢复（不携带业务数据）。
  rendererPing: (seq) => {
    try { ipcRenderer.send('renderer:ping', seq); } catch { /* 忽略心跳发送失败 */ }
  },
  updaterState: () => ipcRenderer.invoke('updater:state'),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  downloadUpdate: () => ipcRenderer.invoke('updater:download'),
  installUpdate: () => ipcRenderer.invoke('updater:install'),
  onUpdaterState: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, state) => {
      try { callback(state); } catch { /* 忽略回调错误 */ }
    };
    ipcRenderer.on('updater:state-changed', listener);
    return () => ipcRenderer.removeListener('updater:state-changed', listener);
  },
  engineStatus: () => ipcRenderer.invoke('engine:status'),
  analyze: (req) => ipcRenderer.invoke('engine:analyze', req),
  review: (action, payload) => ipcRenderer.invoke('review:task', action, payload),
  judgePosition: (req) => ipcRenderer.invoke('engine:position', req),
  getMove: (req) => ipcRenderer.invoke('engine:move', req),
  reaction: (payload) => ipcRenderer.invoke('ai:reaction', payload),
  chat: (payload) => ipcRenderer.invoke('ai:chat', payload),
  listModels: (payload) => ipcRenderer.invoke('ai:listModels', payload),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),
  applyWindowSettings: () => ipcRenderer.invoke('window:apply'),
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('window:toggle-maximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  onEngineStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, state) => {
      try { callback(state); } catch { /* 忽略回调错误 */ }
    };
    ipcRenderer.on('engine:status-changed', listener);
    return () => ipcRenderer.removeListener('engine:status-changed', listener);
  },
});

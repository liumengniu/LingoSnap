const { contextBridge, ipcRenderer } = require('electron');
const { IPC } = require('../shared/ipc');

/**
 * 预加载脚本：仅向渲染进程暴露最小可信 API。
 * 渲染进程无法直接访问 Node API（contextIsolation + sandbox + 无 nodeIntegration）。
 */
function subscribe(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const listener = (_e, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api = {
  // —— 翻译 ——
  translate: (payload) => ipcRenderer.invoke(IPC.translateStart, payload),
  cancelTranslate: (id) => ipcRenderer.invoke(IPC.translateCancel, id),
  onChunk: (cb) => subscribe(IPC.translateChunk, cb),
  onDone: (cb) => subscribe(IPC.translateDone, cb),
  onError: (cb) => subscribe(IPC.translateError, cb),

  // —— 设置 ——
  getSettings: () => ipcRenderer.invoke(IPC.settingsGet),
  setSettings: (patch) => ipcRenderer.invoke(IPC.settingsSet, patch),
  onSettingsChanged: (cb) => subscribe(IPC.settingsChanged, cb),

  // —— 历史 ——
  listHistory: () => ipcRenderer.invoke(IPC.historyList),
  clearHistory: () => ipcRenderer.invoke(IPC.historyClear),
  removeHistory: (id) => ipcRenderer.invoke(IPC.historyRemove, id),

  // —— 杂项 ——
  copyText: (text) => ipcRenderer.invoke(IPC.clipboardWrite, text),
  testProvider: () => ipcRenderer.invoke(IPC.providerTest),
  pickText: () => ipcRenderer.invoke(IPC.pickText),
  hidePopup: () => ipcRenderer.invoke(IPC.popupHide),
  openSettings: () => ipcRenderer.invoke(IPC.settingsOpen),
  getAppInfo: () => ipcRenderer.invoke(IPC.appInfo),
  reportHeight: (height) => ipcRenderer.invoke(IPC.popupResize, height),

  // —— 译卡内容推送 ——
  onPopupContent: (cb) => subscribe(IPC.popupContent, cb),

  // —— 本地模型 ——
  listModels: () => ipcRenderer.invoke(IPC.modelList),
  getModelCatalog: () => ipcRenderer.invoke(IPC.modelCatalog),
  downloadModel: (id) => ipcRenderer.invoke(IPC.modelDownload, id),
  cancelModelDownload: (id) => ipcRenderer.invoke(IPC.modelDownloadCancel, id),
  onDownloadProgress: (cb) => subscribe(IPC.modelDownloadProgress, cb),
  loadModel: (path) => ipcRenderer.invoke(IPC.modelLoad, path),
  openModelFolder: () => ipcRenderer.invoke(IPC.modelOpenFolder),
  pickModelFile: () => ipcRenderer.invoke(IPC.modelPickFile),
  getEngineStatus: () => ipcRenderer.invoke(IPC.engineStatus),
};

contextBridge.exposeInMainWorld('lingo', api);

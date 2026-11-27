const { ipcMain, clipboard, app } = require('electron');
const { IPC } = require('../shared/ipc');
const { settingsStore } = require('./settings-store');
const { history } = require('./history');
const { translate, testProvider, TranslateError } = require('./translator');
const { popupManager } = require('./popup-manager');
const { readSelectedText } = require('./picker');
const { openSettingsWindow } = require('./tray');

/**
 * 主动取词并显示译卡。
 * clipboard.readText() 在 Electron 45+ 是异步的，此处需要 await。
 */
async function pickAndShow() {
  const text = await readSelectedText();
  popupManager.show(text);
}

function registerIpcHandlers(deps = {}) {
  ipcMain.handle(IPC.translateStart, async (_e, payload = {}) => {
    const text = String(payload.text || '').trim();
    if (!text) throw new Error('没有可翻译的内容');

    const id = `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const controller = new AbortController();
    popupManager.setJob(id, controller);

    const started = Date.now();
    const win = popupManager.window;
    const settings = settingsStore.get();
    const targetLang = payload.targetLang || settings.targetLang;
    const sourceLang = payload.sourceLang || settings.sourceLang;

    translate(text, {
      sourceLang,
      targetLang,
      signal: controller.signal,
      onChunk: (delta) => {
        win?.webContents.send(IPC.translateChunk, { id, delta });
      },
    })
      .then((full) => {
        win?.webContents.send(IPC.translateDone, {
          id,
          text: full,
          elapsedMs: Date.now() - started,
        });
        history.add({ source: text, target: full, sourceLang, targetLang });
      })
      .catch((err) => {
        if (controller.signal.aborted) {
          win?.webContents.send(IPC.translateError, { id, message: '翻译已取消' });
          return;
        }
        const message = err instanceof TranslateError ? err.message : String(err?.message ?? err);
        const hint = err instanceof TranslateError ? err.hint : undefined;
        win?.webContents.send(IPC.translateError, { id, message, hint });
      });

    return { id };
  });

  ipcMain.handle(IPC.translateCancel, (_e, id) => popupManager.cancelJob(id));
  ipcMain.handle(IPC.settingsGet, () => settingsStore.get());

  ipcMain.handle(IPC.settingsSet, (_e, patch) => {
    const next = settingsStore.set(patch || {});
    popupManager.applyFloatOnTop();
    deps.onSettingsChanged?.(next);
    return next;
  });

  ipcMain.handle(IPC.historyList, () => history.list());
  ipcMain.handle(IPC.historyClear, () => {
    history.clear();
    return true;
  });
  ipcMain.handle(IPC.historyRemove, (_e, id) => {
    history.remove(id);
    return true;
  });

  ipcMain.handle(IPC.clipboardWrite, async (_e, text) => {
    await clipboard.writeText(String(text ?? ''));
    return true;
  });

  ipcMain.handle(IPC.providerTest, () => testProvider());

  ipcMain.handle(IPC.pickText, () => {
    pickAndShow();
    return true;
  });

  ipcMain.handle(IPC.popupHide, () => {
    popupManager.hide();
    return true;
  });

  ipcMain.handle(IPC.settingsOpen, () => {
    openSettingsWindow();
    return true;
  });

  ipcMain.handle(IPC.appInfo, () => ({
    version: app.getVersion(),
    platform: process.platform,
    electron: process.versions.electron,
  }));
}

module.exports = { registerIpcHandlers, pickAndShow };

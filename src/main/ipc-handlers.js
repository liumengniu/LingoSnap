const { ipcMain, clipboard, app, dialog, shell } = require('electron');
const { IPC } = require('../shared/ipc');
const { settingsStore } = require('./settings-store');
const { history } = require('./history');
const { translate, testProvider, TranslateError } = require('./translator');
const { popupManager } = require('./popup-manager');
const { readSelectedText } = require('./picker');
const { openSettingsWindow, getSettingsWindow } = require('./tray');
const { localEngine } = require('./local-engine');
const modelManager = require('./model-manager');
const { downloadModel, cancelDownload, MODEL_CATALOG } = require('./model-downloader');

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

  // 渲染进程上报译卡实际高度 → 主进程调整窗口尺寸（保证关闭按钮可见）
  ipcMain.handle(IPC.popupResize, (_e, height) => {
    popupManager.resizeToContent(Number(height) || 0);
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
    modelsDir: modelManager.bundledModelsDir(),
    userModelsDir: modelManager.userModelsDir(),
  }));

  // —— 本地模型管理 ——

  ipcMain.handle(IPC.modelList, () =>
    modelManager.listModels().map((m) => ({
      name: m.name,
      path: m.path,
      size: m.size,
      sizeText: modelManager.formatBytes(m.size),
      source: m.source,
    }))
  );

  ipcMain.handle(IPC.modelCatalog, () =>
    MODEL_CATALOG.map((m) => ({
      id: m.id,
      name: m.name,
      file: m.file,
      size: m.size,
      sizeText: modelManager.formatBytes(m.size),
      description: m.description,
    }))
  );

  ipcMain.handle(IPC.modelDownload, async (_e, id) => {
    const win = getSettingsWindow();
    try {
      const result = await downloadModel(id, (progress) => {
        win?.webContents.send(IPC.modelDownloadProgress, { id, ...progress });
      });
      // 下载完成后自动选用该模型
      const next = settingsStore.set({ modelPath: result.path });
      deps.onSettingsChanged?.(next);
      return { ok: true, ...result };
    } catch (err) {
      return { ok: false, error: String(err?.message ?? err) };
    }
  });

  ipcMain.handle(IPC.modelDownloadCancel, (_e, id) => cancelDownload(id));

  ipcMain.handle(IPC.modelLoad, async (_e, modelPath) => {
    const target = modelPath || settingsStore.get().modelPath;
    try {
      const res = await localEngine.load(target);
      const next = settingsStore.set({ modelPath: res.path });
      deps.onSettingsChanged?.(next);
      return { ok: true, ...res };
    } catch (err) {
      return { ok: false, error: String(err?.message ?? err) };
    }
  });

  ipcMain.handle(IPC.modelOpenFolder, () => {
    const dir = modelManager.ensureUserModelsDir();
    shell.openPath(dir);
    return { ok: true, dir };
  });

  ipcMain.handle(IPC.modelPickFile, async () => {
    const win = getSettingsWindow();
    const res = await dialog.showOpenDialog(win, {
      title: '选择 GGUF 模型文件',
      defaultPath: modelManager.userModelsDir(),
      filters: [{ name: 'GGUF 模型', extensions: ['gguf'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
    const filePath = res.filePaths[0];
    const next = settingsStore.set({ modelPath: filePath });
    deps.onSettingsChanged?.(next);
    return { ok: true, path: filePath, name: filePath.split(/[\\/]/).pop() };
  });

  ipcMain.handle(IPC.engineStatus, () => ({
    ...localEngine.status,
    modelPath: localEngine.modelPath,
  }));
}

module.exports = { registerIpcHandlers, pickAndShow };

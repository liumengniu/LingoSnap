const { app, Menu, nativeTheme } = require('electron');
const { settingsStore } = require('./settings-store');
const { registerIpcHandlers, pickAndShow } = require('./ipc-handlers');
const { registerHotkey, unregisterHotkey } = require('./shortcuts');
const { createTray, openSettingsWindow } = require('./tray');
const { localEngine } = require('./local-engine');
const modelManager = require('./model-manager');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

app.on('second-instance', () => openSettingsWindow());

let trayRef = null;

function setupTray() {
  trayRef = createTray({
    onPick: () => pickAndShow(),
    onSettings: () => openSettingsWindow(),
    onQuit: () => {
      app.isQuitting = true;
      app.quit();
    },
  });
}

function onSettingsChanged(next) {
  const res = registerHotkey(pickAndShow);
  if (!res.ok) {
    console.warn('[shortcut]', res.message);
  } else if (res.fallback) {
    console.warn('[shortcut]', res.message);
  }
  nativeTheme.themeSource = next.theme === 'system' ? 'system' : next.theme;
  trayRef?.refresh();
}

/**
 * 启动时预加载模型。
 * 首次加载 1.8B 模型约需数秒，提前加载可让首次划词体验更顺滑。
 */
async function preloadModel() {
  const settings = settingsStore.get();

  // 未指定模型 → 自动选用内置模型
  let modelPath = settings.modelPath;
  if (!modelPath) {
    const models = modelManager.listModels();
    if (!models.length) return;
    modelPath = models[0].path;
    settingsStore.set({ modelPath });
  }

  try {
    console.log('[model] 正在加载:', modelPath);
    await localEngine.load(modelPath);
    console.log('[model] 加载完成');
  } catch (err) {
    console.warn('[model] 预加载失败:', err?.message ?? err);
  }
}

app.whenReady().then(() => {
  const theme = settingsStore.get().theme;
  nativeTheme.themeSource = theme === 'system' ? 'system' : theme;

  try {
    app.setLoginItemSettings({
      openAtLogin: settingsStore.get().launchAtLogin,
      openAsHidden: true,
    });
  } catch {
    /* 某些平台不支持，忽略 */
  }

  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        {
          label: app.name,
          submenu: [
            { role: 'about' },
            { type: 'separator' },
            { label: '设置…', accelerator: 'Command+,', click: () => openSettingsWindow() },
            { type: 'separator' },
            { role: 'hide' },
            { role: 'hideOthers' },
            { type: 'separator' },
            { role: 'quit' },
          ],
        },
        { role: 'editMenu' },
        { role: 'windowMenu' },
      ])
    );
  } else {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        {
          label: '文件',
          submenu: [
            { label: '设置…', accelerator: 'Ctrl+,', click: () => openSettingsWindow() },
            { type: 'separator' },
            { role: 'quit', label: '退出' },
          ],
        },
      ])
    );
  }

  registerIpcHandlers({ onSettingsChanged });
  setupTray();

  const res = registerHotkey(pickAndShow);
  if (!res.ok) {
    console.warn('[shortcut]', res.message);
  } else {
    console.log('[shortcut] 已注册:', res.accelerator);
    if (res.fallback) console.warn('[shortcut]', res.message);
  }

  // 没有可用模型 → 打开设置页引导下载
  if (!modelManager.listModels().length) {
    setTimeout(() => openSettingsWindow(), 600);
  } else {
    // 后台预加载模型，不阻塞界面
    preloadModel();
  }
});

app.on('window-all-closed', (e) => {
  e?.preventDefault?.();
});

app.on('before-quit', () => {
  app.isQuitting = true;
  unregisterHotkey();
});

app.on('will-quit', () => unregisterHotkey());

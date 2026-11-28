const { app, Menu, nativeTheme } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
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

/**
 * 清理历史记录遗留数据。
 * 本项目定位为「即开即用、不存储」的轻量工具，不保留任何翻译记录。
 * 升级自早期版本的用户，其本地历史文件会被主动删除。
 */
function purgeLegacyHistory() {
  const dir = app.getPath('userData');
  for (const name of ['lingosnap-history.json', 'lingosnap-history.json.corrupt']) {
    const file = path.join(dir, name);
    try {
      if (fs.existsSync(file)) {
        fs.unlinkSync(file);
        console.log('[privacy] 已删除历史记录文件:', name);
      }
    } catch {
      /* ignore */
    }
  }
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

function onSettingsChanged(next, prev) {
  const res = registerHotkey(pickAndShow);
  if (!res.ok) {
    console.warn('[shortcut]', res.message);
  } else if (res.fallback) {
    console.warn('[shortcut]', res.message);
  }
  nativeTheme.themeSource = next.theme === 'system' ? 'system' : next.theme;
  trayRef?.refresh();

  // 推理参数变了 → 需要重新加载模型才能生效
  if (prev && (prev.threads !== next.threads || prev.gpuLayers !== next.gpuLayers)) {
    console.log('[model] 推理参数已变更，重新加载模型');
    preloadModel();
  }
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
    await localEngine.load(modelPath, {
      threads: settings.threads,
      gpuLayers: settings.gpuLayers,
    });
    console.log('[model] 加载完成');
  } catch (err) {
    console.warn('[model] 预加载失败:', err?.message ?? err);
  }
}

app.whenReady().then(() => {
  const theme = settingsStore.get().theme;
  nativeTheme.themeSource = theme === 'system' ? 'system' : theme;

  purgeLegacyHistory();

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

  // 启动即显示客户端窗口（设置页）。
  // 之前只在「没有模型」时才打开窗口，导致有模型时启动后毫无反馈，
  // 用户只能从托盘双击才能看到界面。
  setTimeout(() => openSettingsWindow(), 300);

  // 后台预加载模型，不阻塞界面
  if (modelManager.listModels().length) {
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

const { app, Menu, nativeTheme } = require('electron');
const { settingsStore } = require('./settings-store');
const { registerIpcHandlers, pickAndShow } = require('./ipc-handlers');
const { registerHotkey, unregisterHotkey } = require('./shortcuts');
const { createTray, openSettingsWindow } = require('./tray');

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
    // 用户快捷键被占用，已改用兜底组合 —— 托盘菜单会显示实际生效的键
    console.warn('[shortcut]', res.message);
  }
  nativeTheme.themeSource = next.theme === 'system' ? 'system' : next.theme;
  trayRef?.refresh();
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

  // 首次运行：没有配置模型 → 打开设置页引导
  if (!settingsStore.get().model) {
    setTimeout(() => openSettingsWindow(), 600);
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
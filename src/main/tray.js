const { BrowserWindow, Tray, Menu, app, nativeImage } = require('electron');
const path = require('node:path');

const SETTINGS_HTML = path.join(__dirname, '../renderer/settings/index.html');
const PRELOAD = path.join(__dirname, '../preload/index.js');

let settingsWin = null;

/** 打开设置窗口（单例复用）。 */
function openSettingsWindow() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show();
    settingsWin.focus();
    return settingsWin;
  }

  settingsWin = new BrowserWindow({
    width: 860,
    height: 640,
    minWidth: 720,
    minHeight: 520,
    show: false,
    title: 'LingoSnap 设置',
    backgroundColor: '#f6f7f9',
    autoHideMenuBar: true,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });

  settingsWin.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) require('electron').shell.openExternal(url);
    return { action: 'deny' };
  });
  settingsWin.webContents.on('will-navigate', (e) => e.preventDefault());

  settingsWin.once('ready-to-show', () => settingsWin.show());
  settingsWin.on('closed', () => {
    settingsWin = null;
  });

  settingsWin.loadFile(SETTINGS_HTML);
  return settingsWin;
}

function getSettingsWindow() {
  return settingsWin;
}

/**
 * 创建托盘图标与菜单。
 * @param {{onPick:Function,onSettings:Function,onQuit:Function}} handlers
 */
function createTray(handlers) {
  const iconPath = path.join(__dirname, '../../build/icon.png');
  let image = nativeImage.createFromPath(iconPath);
  if (!image.isEmpty()) image = image.resize({ width: 18, height: 18 });

  const tray = new Tray(image);
  tray.setToolTip('LingoSnap · 划词翻译');

  const refresh = () => {
    const { settingsStore } = require('./settings-store');
    const { getActiveAccelerator } = require('./shortcuts');
    const s = settingsStore.get();
    const active = getActiveAccelerator();
    const menu = Menu.buildFromTemplate([
      {
        label: `取词翻译 (${active || s.hotkey})`,
        click: () => handlers.onPick(),
      },
      { type: 'separator' },
      {
        label: '设置…',
        accelerator: 'Command+,',
        click: () => handlers.onSettings(),
      },
      {
        label: '退出 LingoSnap',
        click: () => handlers.onQuit(),
      },
    ]);
    tray.setContextMenu(menu);
  };

  refresh();
  tray.on('click', () => handlers.onPick());
  tray.on('double-click', () => handlers.onSettings());

  return { tray, refresh };
}

module.exports = { openSettingsWindow, getSettingsWindow, createTray };

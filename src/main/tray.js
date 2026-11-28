const { BrowserWindow, Tray, Menu, app, nativeImage } = require('electron');
const path = require('node:path');

const SETTINGS_HTML = path.join(__dirname, '../renderer/settings/index.html');
const PRELOAD = path.join(__dirname, '../preload/index.js');

/**
 * 解析应用图标。
 * - 打包后：build/ 被复制到 resources/build 下
 * - 开发模式：项目根目录 build/
 *
 * @param {'png'|'ico'} [ext] 图标格式。
 *   托盘用 PNG（支持透明通道），窗口图标在 Windows 上必须用 ICO，
 *   否则会退回 Electron 默认图标。
 */
function appIconPath(ext = 'png') {
  const file = ext === 'ico' ? 'icon.ico' : 'icon.png';
  return app.isPackaged
    ? path.join(process.resourcesPath, 'build', file)
    : path.join(__dirname, '../../build', file);
}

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
    // 开发模式下窗口默认沿用 Electron 图标，必须显式指定本项目图标
    // Windows 只认 .ico，PNG 会导致退回默认 Electron 图标
    icon: appIconPath(process.platform === 'win32' ? 'ico' : 'png'),
    backgroundColor: '#f6f7f9',
    // 不要自动隐藏菜单栏，否则 Windows 上看不到「文件」菜单
    autoHideMenuBar: false,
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
  let image = nativeImage.createFromPath(appIconPath());
  if (image.isEmpty()) {
    // 兜底：图标缺失时用空图标，避免抛异常导致托盘创建失败
    image = nativeImage.createEmpty();
  } else {
    image = image.resize({ width: 18, height: 18 });
  }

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

  // 单击托盘 → 显示客户端窗口。
  // 之前这里绑定的是「取词翻译」，导致启动后窗口永远不出现，
  // 用户只能靠双击才能看到客户端，交互非常反直觉。
  tray.on('click', () => handlers.onSettings());
  tray.on('double-click', () => handlers.onSettings());

  return { tray, refresh };
}

module.exports = { openSettingsWindow, getSettingsWindow, createTray };

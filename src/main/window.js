const { BrowserWindow, screen } = require('electron');
const path = require('node:path');

const PRELOAD = path.join(__dirname, '../preload/index.js');
const POPUP_HTML = path.join(__dirname, '../renderer/popup/index.html');

const POPUP_WIDTH = 400;
const POPUP_MAX_HEIGHT = 452;

/**
 * 创建译卡窗口。
 * 关键特性：
 * - 无边框、始终置顶、不抢焦点（用户选中文本后焦点应留在原应用）
 * - 透明背景配合 CSS 圆角阴影
 */
function createPopupWindow() {
  const win = new BrowserWindow({
    width: POPUP_WIDTH,
    height: 220,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    // 不抢焦点：用户选中文本后焦点应留在原应用
    focusable: false,
    hasShadow: false,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
    },
  });

  // screen-saver 级别置顶，保证在大部分应用之上
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  // 阻止任何导航与新窗口，保证渲染进程安全
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  win.loadFile(POPUP_HTML);

  return win;
}

/**
 * 计算译卡位置：优先显示在锚点下方，越界则翻转到上方。
 * 使用 nearest display 以正确处理多显示器与不同 DPI 缩放。
 */
function computePopupPosition(anchor, size) {
  const display = screen.getDisplayNearestPoint({ x: anchor.x, y: anchor.y });
  const wa = display.workArea;

  const gap = 14;
  const margin = 8;

  let x = anchor.x - size.width / 2;
  let y = anchor.y + gap;

  // 水平越界 → 贴边
  if (x + size.width > wa.x + wa.width - margin) x = wa.x + wa.width - size.width - margin;
  if (x < wa.x + margin) x = wa.x + margin;

  // 垂直越界 → 翻转到锚点上方
  if (y + size.height > wa.y + wa.height - margin) {
    y = anchor.y - gap - size.height;
  }
  if (y < wa.y + margin) y = wa.y + margin;

  return { x: Math.round(x), y: Math.round(y) };
}

module.exports = { createPopupWindow, computePopupPosition, POPUP_WIDTH, POPUP_MAX_HEIGHT };

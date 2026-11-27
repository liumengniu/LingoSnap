const { BrowserWindow, screen } = require('electron');
const { createPopupWindow, computePopupPosition, POPUP_WIDTH, POPUP_MAX_HEIGHT } = require('./window');
const { settingsStore } = require('./settings-store');
const { IPC } = require('../shared/ipc');

/**
 * 译卡窗口管理器：负责显示、定位、复用与隐藏译卡。
 * 全局只维护一个译卡窗口，重复取词时复用并重置内容。
 */
class PopupManager {
  constructor() {
    this.win = null;
    this.job = null;
    this.ready = false;
    this.pending = null;
  }

  get window() {
    return this.win;
  }

  ensure() {
    if (this.win && !this.win.isDestroyed()) return this.win;

    this.win = createPopupWindow();
    this.win.on('closed', () => {
      this.win = null;
      this.ready = false;
    });
    this.win.webContents.on('did-finish-load', () => {
      this.ready = true;
      if (this.pending) {
        const p = this.pending;
        this.pending = null;
        this.win?.webContents.send(IPC.popupContent, p);
      }
    });
    return this.win;
  }

  /**
   * 显示译卡并投递文本。
   *
   * 窗口高度必须跟随实际内容高度自适应：底部操作栏（含关闭按钮）若被
   * 固定高度裁掉，用户将无法关闭译卡。因此改为由渲染进程上报真实高度。
   */
  show(text) {
    const win = this.ensure();
    this.job?.controller.abort();
    this.job = null;

    if (this.ready) {
      win.webContents.send(IPC.popupContent, { text });
    } else {
      this.pending = { text };
    }

    const cursor = screen.getCursorScreenPoint();
    const size = { width: POPUP_WIDTH, height: 240 };
    const pos = computePopupPosition(cursor, size);

    win.setBounds({ x: pos.x, y: pos.y, width: POPUP_WIDTH, height: size.height });
    win.showInactive();
  }

  /**
   * 渲染进程上报实际内容高度 → 调整窗口尺寸并保持底部操作栏可见。
   * @param {number} contentHeight 译卡内容高度（含操作栏）
   */
  resizeToContent(contentHeight) {
    const win = this.win;
    if (!win || win.isDestroyed()) return;

    // 卡片外还有 body 的内边距（popup.css: body { padding: 4px }）
    const PADDING = 8;
    const height = Math.max(
      120,
      Math.min(POPUP_MAX_HEIGHT + PADDING, Math.ceil(contentHeight) + PADDING)
    );
    const bounds = win.getBounds();

    if (Math.abs(bounds.height - height) < 2) return;

    // 保持底部锚定：窗口变高时向上延伸，避免弹出位置跳动
    const newY = bounds.y + bounds.height - height;
    const pos = computePopupPosition(
      { x: bounds.x + bounds.width / 2, y: newY + height },
      { width: bounds.width, height }
    );

    win.setBounds({ x: pos.x, y: pos.y, width: bounds.width, height });
  }
  hide() {
    this.job?.controller.abort();
    this.job = null;
    if (this.win && !this.win.isDestroyed()) this.win.hide();
  }

  setJob(id, controller) {
    this.job = { id, controller };
  }

  cancelJob(id) {
    if (this.job && this.job.id === id) {
      this.job.controller.abort();
      this.job = null;
      return true;
    }
    return false;
  }

  applyFloatOnTop() {
    const float = settingsStore.get().floatOnTop;
    if (this.win && !this.win.isDestroyed()) {
      this.win.setAlwaysOnTop(float, float ? 'screen-saver' : 'normal');
    }
  }
}

module.exports = { popupManager: new PopupManager() };

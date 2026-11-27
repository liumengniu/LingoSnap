const { BrowserWindow, screen } = require('electron');
const { createPopupWindow, computePopupPosition, POPUP_WIDTH } = require('./window');
const { settingsStore } = require('./settings-store');
const { IPC } = require('../shared/ipc');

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
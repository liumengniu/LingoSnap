const { globalShortcut } = require('electron');
const { settingsStore } = require('./settings-store');

let registered = null;

function registerHotkey(onTrigger) {
  unregisterHotkey();
  let accelerator = settingsStore.get().hotkey;
  if (!accelerator) accelerator = 'Ctrl+Shift+D';
  try {
    const ok = globalShortcut.register(accelerator, onTrigger);
    if (ok) {
      registered = accelerator;
      return { ok: true, accelerator };
    }
    return { ok: false, message: `快捷键 ${accelerator} 注册失败，可能被其他应用占用` };
  } catch (err) {
    return { ok: false, message: `快捷键注册异常：${err?.message ?? err}` };
  }
}

function unregisterHotkey() {
  if (registered) {
    try {
      globalShortcut.unregister(registered);
    } catch {
      /* ignore */
    }
    registered = null;
  }
}

module.exports = { registerHotkey, unregisterHotkey };
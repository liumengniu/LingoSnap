const { globalShortcut } = require('electron');
const { settingsStore } = require('./settings-store');

let registered = null;

/**
 * 兜底快捷键候选（按优先级）。
 * 用户快捷键被其他软件占用时依次尝试，保证应用始终可用。
 */
const FALLBACKS = [
  'CommandOrControl+Shift+E',
  'CommandOrControl+Shift+J',
  'CommandOrControl+Shift+K',
  'CommandOrControl+Shift+G',
];

/**
 * 规范化快捷键字符串为 Electron accelerator 格式。
 *
 * 关键点：跨平台必须使用 CommandOrControl（或 CmdOrCtrl），
 * 单独写 Ctrl 在 macOS 上是非法的，会导致注册静默失败。
 * 用户在设置页录制时写入的是 Ctrl/⌘，这里统一转换。
 */
function normalizeAccelerator(raw) {
  let accel = String(raw || '').trim();
  if (!accel) return '';

  accel = accel.replace(/\bCtrl\b/gi, 'CommandOrControl');
  accel = accel.replace(/\bCmd\b/gi, 'CommandOrControl');
  accel = accel.replace(/\bCmdOrCtrl\b/gi, 'CommandOrControl');
  accel = accel.replace(/\bCommand\b/gi, 'CommandOrControl');
  accel = accel.replace(/\bControl\b/gi, 'CommandOrControl');

  accel = accel.replace(/\bEsc\b/gi, 'Escape');
  accel = accel.replace(/\bDel\b/gi, 'Delete');
  accel = accel.replace(/\bWin\b|\bSuper\b|\bMeta\b/gi, 'Super');

  return accel;
}

/**
 * 注册全局取词快捷键。
 *
 * 用户快捷键若被其他应用占用，会依次尝试兜底组合，
 * 保证译卡功能始终可用（此时会返回实际生效的快捷键）。
 */
function registerHotkey(onTrigger) {
  unregisterHotkey();

  const preferred = normalizeAccelerator(settingsStore.get().hotkey);
  const candidates = [preferred, ...FALLBACKS].filter(Boolean);

  for (const accelerator of candidates) {
    try {
      if (globalShortcut.register(accelerator, onTrigger)) {
        registered = accelerator;
        return {
          ok: true,
          accelerator,
          fallback: accelerator !== preferred,
          message:
            accelerator === preferred
              ? `快捷键 ${accelerator} 已注册`
              : `快捷键 ${preferred} 被占用，已改用 ${accelerator}`,
        };
      }
    } catch {
      /* 尝试下一个候选 */
    }
  }

  return {
    ok: false,
    message: '无法注册取词快捷键，请更换组合键（可在设置页修改）',
  };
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

/** 获取当前实际生效的 accelerator（可能是兜底组合）。 */
function getActiveAccelerator() {
  return registered;
}

module.exports = { registerHotkey, unregisterHotkey, normalizeAccelerator, getActiveAccelerator };

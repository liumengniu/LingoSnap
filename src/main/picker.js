const { clipboard } = require('electron');

/**
 * 取词：读取剪贴板文本。
 *
 * v1 采用「全局快捷键 + 剪贴板」方案（见 docs/PLAN.md ADR-001）：
 * 用户在目标应用中选中文本后触发快捷键，此时剪贴板保存的就是选区内容。
 * 零原生依赖，跨平台无需编译。
 */

/** 归一化剪贴板文本：去除首尾空白、统一换行、压缩多余空行。 */
function normalizeText(raw) {
  if (!raw) return '';
  let text = String(raw).replace(/\r\n/g, '\n');
  // 去掉超过 2 个连续空行
  text = text.replace(/\n{3,}/g, '\n\n');
  return text.trim();
}

/** 读取当前选区文本（通过剪贴板）。 */
function readSelectedText() {
  const raw = clipboard.readText();
  return normalizeText(raw);
}

module.exports = { readSelectedText, normalizeText };
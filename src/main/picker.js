const { clipboard } = require('electron');

/**
 * 取词：读取剪贴板文本。
 *
 * v1 采用「全局快捷键 + 剪贴板」方案（见 docs/PLAN.md ADR-001）：
 * 用户在目标应用中选中文本后触发快捷键，此时剪贴板保存的就是选区内容。
 * 零原生依赖，跨平台无需编译。
 *
 * 注意：Electron 45 起 clipboard.readText() 返回 Promise，
 * 必须 await 才能拿到字符串，否则会得到 "[object Promise]"。
 */

/** 归一化剪贴板文本：去除首尾空白、统一换行、压缩多余空行。 */
function normalizeText(raw) {
  if (!raw) return '';
  const text = String(raw).replace(/\r\n/g, '\n');
  // 去掉超过 2 个连续空行
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * 读取当前选区文本（通过剪贴板）。
 * @returns {Promise<string>} 归一化后的文本；无内容时返回空串
 */
async function readSelectedText() {
  try {
    const raw = await clipboard.readText();
    return normalizeText(raw);
  } catch {
    return '';
  }
}

module.exports = { readSelectedText, normalizeText };

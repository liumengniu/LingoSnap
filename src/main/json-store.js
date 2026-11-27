const { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } = require('node:fs');
const path = require('node:path');
const { app } = require('electron');

/**
 * 极简 JSON 持久化存储。
 *
 * 自研而非引入 electron-store 的原因：
 * - electron-store v12 为纯 ESM，在 CommonJS 主进程中 require 会拿到命名空间对象而非构造器
 * - 需求仅为「读写一个 JSON 对象」，自研 60 行即可，零依赖、无版本兼容负担
 */
class JsonStore {
  /**
   * @param {string} name 文件名（不含扩展名）
   * @param {object} defaults 默认值
   */
  constructor(name, defaults) {
    this.file = path.join(app.getPath('userData'), `${name}.json`);
    this.defaults = defaults;
  }

  /** 原子写入：先写临时文件再改名，避免崩溃导致文件损坏。 */
  writeSync(data) {
    const dir = path.dirname(this.file);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
    renameSync(tmp, this.file);
  }

  read() {
    if (!existsSync(this.file)) return structuredClone(this.defaults);
    try {
      const parsed = JSON.parse(readFileSync(this.file, 'utf-8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
      return structuredClone(this.defaults);
    } catch {
      // 文件损坏 → 回退默认值，并备份坏文件便于排查
      try {
        renameSync(this.file, `${this.file}.corrupt`);
      } catch {
        /* ignore */
      }
      return structuredClone(this.defaults);
    }
  }

  get(key, fallback) {
    const data = this.read();
    return key in data ? data[key] : fallback;
  }

  set(key, value) {
    const data = this.read();
    data[key] = value;
    this.writeSync(data);
    return value;
  }

  delete(key) {
    const data = this.read();
    delete data[key];
    this.writeSync(data);
  }
}

module.exports = { JsonStore };

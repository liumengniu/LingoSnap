const { randomUUID } = require('node:crypto');
const { JsonStore } = require('./json-store');
const { settingsStore } = require('./settings-store');

/**
 * 历史记录存储。条数由 settings.historyLimit 控制。
 * 同源同目标语言的重复条目自动置顶替换。
 */
class HistoryManager {
  constructor() {
    this.store = new JsonStore('lingosnap-history', { entries: [] });
  }

  list() {
    const entries = this.store.get('entries', []);
    return Array.isArray(entries) ? entries : [];
  }

  add(entry) {
    const item = { id: randomUUID(), createdAt: Date.now(), ...entry };
    const entries = [
      item,
      ...this.list().filter((e) => !(e.source === item.source && e.targetLang === item.targetLang)),
    ];
    this.trim(entries);
    this.store.set('entries', entries);
    return item;
  }

  remove(id) {
    this.store.set(
      'entries',
      this.list().filter((e) => e.id !== id)
    );
  }

  clear() {
    this.store.set('entries', []);
  }

  trim(entries) {
    const limit = settingsStore.get().historyLimit;
    if (entries.length > limit) return entries.slice(0, limit);
    return entries;
  }
}

module.exports = { history: new HistoryManager() };

const { JsonStore } = require('./json-store');
const { DEFAULT_SETTINGS, normalizeSettings } = require('../shared/settings');

/**
 * 设置持久化。数据存放在 userData/lingosnap-settings.json。
 * 启动时若磁盘数据缺失或损坏，自动回退到默认设置。
 */
class SettingsStore {
  constructor() {
    this.store = new JsonStore('lingosnap-settings', { settings: DEFAULT_SETTINGS });
  }

  get() {
    try {
      return normalizeSettings(this.store.get('settings'));
    } catch {
      return normalizeSettings(DEFAULT_SETTINGS);
    }
  }

  set(patch) {
    const next = normalizeSettings({ ...this.get(), ...patch });
    this.store.set('settings', next);
    return next;
  }

  reset() {
    this.store.set('settings', DEFAULT_SETTINGS);
    return normalizeSettings(DEFAULT_SETTINGS);
  }
}

module.exports = { settingsStore: new SettingsStore() };

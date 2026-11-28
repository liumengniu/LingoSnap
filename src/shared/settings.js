/** 默认设置与语言表。首次启动与设置缺失时使用。 */

const DEFAULT_SETTINGS = {
  /** 选中的模型文件路径（或文件名，运行时会解析到实际位置） */
  modelPath: '',
  /** 源语言，'auto' 表示自动检测 */
  sourceLang: 'auto',
  /** 目标语言 */
  targetLang: 'zh-CN',
  /** 划词后是否自动翻译 */
  autoTranslate: true,
  /** 取词全局快捷键 */
  hotkey: 'CommandOrControl+Shift+D',
  /** 主题：system / light / dark */
  theme: 'system',
  /** 开机自启 */
  launchAtLogin: false,
  /** 译卡是否置顶 */
  floatOnTop: true,
  /** 朗读语音（留空用系统默认） */
  ttsVoice: '',
  /** 推理线程数（0 = 自动） */
  threads: 0,
  /** GPU 卸载层数：-1 = 全部交给 GPU，0 = 纯 CPU */
  gpuLayers: 0,
};

/** 支持的目标语言列表（用于设置页与译卡快捷切换）。 */
const LANGUAGES = [
  // short 为译卡底部切换按钮上显示的中文简称，统一单字，视觉整齐。
  { code: 'zh-CN', label: '简体中文', short: '中' },
  { code: 'zh-TW', label: '繁體中文', short: '繁' },
  { code: 'en', label: 'English', short: '英' },
  { code: 'ja', label: '日本語', short: '日' },
  { code: 'ko', label: '한국어', short: '韩' },
  { code: 'fr', label: 'Français', short: '法' },
  { code: 'de', label: 'Deutsch', short: '德' },
  { code: 'es', label: 'Español', short: '西' },
  { code: 'ru', label: 'Русский', short: '俄' },
  { code: 'pt', label: 'Português', short: '葡' },
  { code: 'it', label: 'Italiano', short: '意' },
  { code: 'ar', label: 'العربية', short: '阿' },
];

/** 语言码 → 提示词中的语言名称（与模型沟通用中文/英文名）。 */
const LANG_NAMES = {
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
  en: '英语',
  ja: '日语',
  ko: '韩语',
  fr: '法语',
  de: '德语',
  es: '西班牙语',
  ru: '俄语',
  pt: '葡萄牙语',
  it: '意大利语',
  ar: '阿拉伯语',
};

/** 合并用户设置与默认值，并做基本校验。 */
function normalizeSettings(patch) {
  const s = { ...DEFAULT_SETTINGS, ...(patch || {}) };
  s.modelPath = String(s.modelPath || '').trim();
  s.sourceLang = s.sourceLang || 'auto';
  s.targetLang = s.targetLang || 'zh-CN';
  s.theme = ['system', 'light', 'dark'].includes(s.theme) ? s.theme : 'system';
  s.hotkey = String(s.hotkey || DEFAULT_SETTINGS.hotkey);
  s.threads = Math.max(0, Math.min(64, Number(s.threads) || 0));
  s.gpuLayers = Math.max(-1, Math.min(999, Number(s.gpuLayers) || 0));
  s.autoTranslate = Boolean(s.autoTranslate);
  s.floatOnTop = Boolean(s.floatOnTop);
  s.launchAtLogin = Boolean(s.launchAtLogin);

  // 只保留白名单字段：清理旧版本遗留的云端配置（baseUrl / apiKey / model 等）
  const clean = {};
  for (const key of Object.keys(DEFAULT_SETTINGS)) clean[key] = s[key];
  return clean;
}

module.exports = { DEFAULT_SETTINGS, LANGUAGES, LANG_NAMES, normalizeSettings };

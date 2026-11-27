/** 默认设置与语言表。首次启动与设置缺失时使用。 */

const DEFAULT_SETTINGS = {
  /** OpenAI 兼容端点，如 http://127.0.0.1:11434/v1 */
  baseUrl: 'http://127.0.0.1:11434/v1',
  /** 模型名，如 qwen2.5:7b */
  model: '',
  /** 可选 API Key（本地服务一般留空） */
  apiKey: '',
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
  /** 历史记录条数上限 */
  historyLimit: 50,
  /** 译卡是否置顶 */
  floatOnTop: true,
  /** 朗读语音（留空用系统默认） */
  ttsVoice: '',
  /** 请求超时（毫秒） */
  requestTimeoutMs: 30000,
};

/** 支持的目标语言列表（用于设置页与译卡快捷切换）。 */
const LANGUAGES = [
  { code: 'zh-CN', label: '简体中文', short: '中' },
  { code: 'zh-TW', label: '繁體中文', short: '繁' },
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'ja', label: '日本語', short: '日' },
  { code: 'ko', label: '한국어', short: '한' },
  { code: 'fr', label: 'Français', short: 'FR' },
  { code: 'de', label: 'Deutsch', short: 'DE' },
  { code: 'es', label: 'Español', short: 'ES' },
  { code: 'ru', label: 'Русский', short: 'RU' },
  { code: 'pt', label: 'Português', short: 'PT' },
  { code: 'it', label: 'Italiano', short: 'IT' },
  { code: 'ar', label: 'العربية', short: 'AR' },
];

/** 语言码 → 提示词中的语言名称。 */
const LANG_NAMES = {
  'zh-CN': 'Simplified Chinese (简体中文)',
  'zh-TW': 'Traditional Chinese (繁體中文)',
  en: 'English',
  ja: 'Japanese (日本語)',
  ko: 'Korean (한국어)',
  fr: 'French (Français)',
  de: 'German (Deutsch)',
  es: 'Spanish (Español)',
  ru: 'Russian (Русский)',
  pt: 'Portuguese (Português)',
  it: 'Italian (Italiano)',
  ar: 'Arabic (العربية)',
};

/** 合并用户设置与默认值，并做基本校验。 */
function normalizeSettings(patch) {
  const s = { ...DEFAULT_SETTINGS, ...(patch || {}) };
  s.baseUrl = String(s.baseUrl || '').trim().replace(/\/+$/, '');
  s.model = String(s.model || '').trim();
  s.apiKey = String(s.apiKey || '');
  s.sourceLang = s.sourceLang || 'auto';
  s.targetLang = s.targetLang || 'zh-CN';
  s.theme = ['system', 'light', 'dark'].includes(s.theme) ? s.theme : 'system';
  s.historyLimit = Math.max(10, Math.min(500, Number(s.historyLimit) || 50));
  s.requestTimeoutMs = Math.max(5000, Math.min(300000, Number(s.requestTimeoutMs) || 30000));
  s.hotkey = String(s.hotkey || DEFAULT_SETTINGS.hotkey);
  s.autoTranslate = Boolean(s.autoTranslate);
  s.floatOnTop = Boolean(s.floatOnTop);
  s.launchAtLogin = Boolean(s.launchAtLogin);
  return s;
}

module.exports = { DEFAULT_SETTINGS, LANGUAGES, LANG_NAMES, normalizeSettings };


/**
 * 翻译模型适配层。
 *
 * 不同系列的翻译模型对提示词的要求差异很大，不能用同一套模板：
 *
 * - Hy-MT2（腾讯混元）：指令式纯文本提示词即可，
 *   「将以下文本翻译为{target}，注意只需要输出翻译后的结果，不要额外解释：」
 *
 * - TranslateGemma（Google，基于 Gemma 3）：使用官方 Jinja chat template，
 *   必须以结构化消息传入，且必须提供 source_lang_code / target_lang_code
 *   （ISO 639-1 码）。用普通文本提示词会让模型直接报错或胡言乱语。
 *
 * 因此这里按模型类型分派不同的提示词构造方式。
 */

/** TranslateGemma 支持的语言码（ISO 639-1）→ 展示名。 */
const TRANSLATEGEMMA_LANGS = {
  zh: 'zh-CN',
  'zh-TW': 'zh-TW',
  'zh-HK': 'zh-TW',
  en: 'en',
  ja: 'ja',
  ko: 'ko',
  fr: 'fr',
  de: 'de',
  es: 'es',
  ru: 'ru',
  pt: 'pt',
  it: 'it',
  ar: 'ar',
};

/** 目标语言（应用内 code）→ TranslateGemma 语言码。 */
const LANG_CODE_TO_TG = {
  'zh-CN': 'zh',
  'zh-TW': 'zh-TW',
  en: 'en',
  ja: 'ja',
  ko: 'ko',
  fr: 'fr',
  de: 'de',
  es: 'es',
  ru: 'ru',
  pt: 'pt',
  it: 'it',
  ar: 'ar',
};

/**
 * 从模型文件名判断模型系列。
 * @param {string} modelPath 模型路径或文件名
 * @returns {'translategemma'|'hymt2'|'generic'}
 */
function detectModelFamily(modelPath) {
  const name = String(modelPath || '').toLowerCase();
  if (name.includes('translategemma')) return 'translategemma';
  if (name.includes('hy-mt') || name.includes('hymt')) return 'hymt2';
  return 'generic';
}

/**
 * TranslateGemma 的源语言码。
 * 它只接受 ISO 639-1，'auto' 无法表达 —— 用 'en' 作为「自动检测」的占位，
 * 由模型自行判断实际语种（官方模板对源语言描述只是提示性质）。
 * @param {string} sourceLang 应用内源语言 code
 * @returns {string} ISO 639-1 码
 */
function toTgSourceCode(sourceLang) {
  if (!sourceLang || sourceLang === 'auto') return 'en';
  return LANG_CODE_TO_TG[sourceLang] || sourceLang;
}

/**
 * TranslateGemma 的目标语言码。
 * @param {string} targetLang 应用内目标语言 code
 * @returns {string} ISO 639-1 码
 */
function toTgTargetCode(targetLang) {
  return LANG_CODE_TO_TG[targetLang] || targetLang || 'zh';
}

/**
 * 构造 Hy-MT2 风格的指令式提示词。
 *
 * 注意不能使用英文模板 —— 该模型对中文指令的遵循度明显更好。
 *
 * @param {string} text 原文
 * @param {string} targetLang 目标语言名称
 * @param {string} [sourceLang] 源语言名称
 * @returns {string}
 */
function buildHymtPrompt(text, targetLang, sourceLang) {
  const target = targetLang || '简体中文';
  const src = sourceLang && sourceLang !== 'auto' ? `（源语言：${sourceLang}）` : '';
  return `将以下文本翻译为${target}${src}，注意只需要输出翻译后的结果，不要额外解释：\n\n${text}`;
}

/**
 * 构造 TranslateGemma 所需的用户消息 content 结构。
 *
 * 官方模板要求 user 消息的 content 是一个**只有一个元素**的列表，
 * 该元素含 type / source_lang_code / target_lang_code / text。
 *
 * @param {string} text 原文
 * @param {string} sourceLang 应用内源语言 code
 * @param {string} targetLang 应用内目标语言 code
 * @returns {{type:string,source_lang_code:string,target_lang_code:string,text:string}}
 */
function buildTgContent(text, sourceLang, targetLang) {
  return {
    type: 'text',
    source_lang_code: toTgSourceCode(sourceLang),
    target_lang_code: toTgTargetCode(targetLang),
    text: String(text || '').trim(),
  };
}

/**
 * 判断模型是否需要 TranslateGemma 专用提示词。
 * @param {string} modelPath
 * @returns {boolean}
 */
function isTranslateGemma(modelPath) {
  return detectModelFamily(modelPath) === 'translategemma';
}

module.exports = {
  detectModelFamily,
  isTranslateGemma,
  buildHymtPrompt,
  buildTgContent,
  toTgSourceCode,
  toTgTargetCode,
  TRANSLATEGEMMA_LANGS,
  LANG_CODE_TO_TG,
};

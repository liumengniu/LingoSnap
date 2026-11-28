const { localEngine } = require('./local-engine');
const { settingsStore } = require('./settings-store');
const { LANG_NAMES } = require('../shared/settings');
const modelManager = require('./model-manager');
const { isTranslateGemma, toTgSourceCode, toTgTargetCode } = require('./model-adapter');

class TranslateError extends Error {
  constructor(message, hint) {
    super(message);
    this.name = 'TranslateError';
    this.hint = hint;
  }
}

/** 判断文本是否过长需要分段。长文本一次性翻译质量差且易超时。 */
function needsChunking(text) {
  return text.length > 1200;
}

/**
 * 按段落（其次句子）切分文本。
 * 无句读符号的超长文本（如连续英文单词）会退化为按字符硬切，
 * 否则单块过长会超出模型上下文并降低翻译质量。
 */
function splitText(text, maxLen = 1200) {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length > 1) return paragraphs;

  // 单段落 → 按句子切
  const sentences = text.split(/(?<=[.!?。！？\n])\s*/g);
  const chunks = [];
  let buf = '';

  for (const s of sentences) {
    // 单个句子本身超长 → 硬切
    if (s.length > maxLen) {
      if (buf.trim()) {
        chunks.push(buf.trim());
        buf = '';
      }
      for (let i = 0; i < s.length; i += maxLen) {
        chunks.push(s.slice(i, i + maxLen));
      }
      continue;
    }
    if ((buf + s).length > maxLen && buf) {
      chunks.push(buf.trim());
      buf = s;
    } else {
      buf += s;
    }
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks.length ? chunks : [text];
}

/**
 * 翻译文本（本地模型）。
 *
 * @param {string} text 原文
 * @param {object} opts
 * @param {string} opts.sourceLang 源语言（'auto' 表示自动检测）
 * @param {string} opts.targetLang 目标语言代码
 * @param {AbortSignal} opts.signal 取消信号
 * @param {(delta:string)=>void} opts.onChunk 流式回调
 * @returns {Promise<string>} 译文
 */
async function translate(text, opts = {}) {
  const settings = settingsStore.get();
  const sourceLang = opts.sourceLang ?? settings.sourceLang;
  const targetLang = opts.targetLang ?? settings.targetLang;

  if (!text || !text.trim()) {
    throw new TranslateError('没有可翻译的内容');
  }
  if (!settings.modelPath) {
    throw new TranslateError('未选择模型', '请在设置页选择一个本地模型文件');
  }

  // 模型未加载 → 自动加载
  if (!localEngine.isReady) {
    try {
      await localEngine.load(settings.modelPath, {
        threads: settings.threads,
        gpuLayers: settings.gpuLayers,
      });
    } catch (err) {
      throw new TranslateError(
        `模型加载失败：${err?.message ?? err}`,
        '请在设置页确认模型文件完整，或重新下载模型'
      );
    }
  }

  // 目标语言代码 → 模型可理解的语言名称
  const targetName = LANG_NAMES[targetLang] || targetLang;
  const sourceName = sourceLang && sourceLang !== 'auto' ? LANG_NAMES[sourceLang] || sourceLang : null;

  // TranslateGemma 需要 ISO 639-1 语言码而非语言名称，单独准备一份
  const isTg = isTranslateGemma(settings.modelPath);
  const tgTarget = toTgTargetCode(targetLang);
  const tgSource = toTgSourceCode(sourceLang);

  const parts = needsChunking(text) ? splitText(text) : [text];
  let full = '';

  for (let i = 0; i < parts.length; i++) {
    if (i > 0) opts.onChunk?.('\n\n');
    const chunk = await localEngine.translate(parts[i], {
      // TranslateGemma 走 ISO 码路径，其余模型走语言名称路径
      targetLang: isTg ? tgTarget : targetName,
      sourceLang: isTg ? tgSource : sourceName,
      signal: opts.signal,
      onChunk: opts.onChunk,
    });
    full += (full ? '\n\n' : '') + chunk;
  }

  return full;
}

/**
 * 检查模型可用性。
 * @returns {{ok:boolean, message:string, models?:Array}}
 */
async function testProvider() {
  const settings = settingsStore.get();
  const models = modelManager.listModels();

  if (!models.length) {
    return {
      ok: false,
      message: '未找到模型文件。请在设置页下载或手动放入 .gguf 模型。',
    };
  }

  if (!settings.modelPath) {
    return {
      ok: false,
      message: `已发现 ${models.length} 个模型，请先在设置页选择要使用的模型`,
      models: models.map((m) => ({ name: m.name, size: m.size, source: m.source })),
    };
  }

  const resolved = modelManager.resolveModelPath(settings.modelPath);
  if (!resolved) {
    return {
      ok: false,
      message: `模型文件不存在：${settings.modelPath}`,
      models: models.map((m) => ({ name: m.name, size: m.size, source: m.source })),
    };
  }

  try {
    const res = await localEngine.load(settings.modelPath, {
      threads: settings.threads,
      gpuLayers: settings.gpuLayers,
    });
    return {
      ok: true,
      message: res.reused ? '模型已就绪' : '模型加载成功',
      models: models.map((m) => ({ name: m.name, size: m.size, source: m.source })),
    };
  } catch (err) {
    return {
      ok: false,
      message: `模型加载失败：${err?.message ?? err}`,
      models: models.map((m) => ({ name: m.name, size: m.size, source: m.source })),
    };
  }
}

module.exports = { translate, testProvider, TranslateError, splitText, modelManager };

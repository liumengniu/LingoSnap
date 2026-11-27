const path = require('node:path');
const modelManager = require('./model-manager');

/**
 * 本地翻译引擎：基于 node-llama-cpp 在进程内运行 GGUF 模型。
 *
 * 设计要点：
 * - 模型常驻内存，避免每次翻译重复加载（加载 1.8B 模型约需数秒）
 * - 使用 onTextChunk 实现真流式输出，译卡能边生成边显示
 * - 支持 AbortSignal 取消，用户切换语言/关闭窗口时立即中断
 * - 单例队列：同一时刻只跑一个推理，避免 CPU 争抢
 */

class LocalEngine {
  constructor() {
    this.llama = null;
    this.model = null;
    this.context = null;
    this.session = null;
    this.modelPath = null;
    this.loading = null;
    this.busy = false;
    this.progress = null;
  }

  get isReady() {
    return Boolean(this.model && this.context);
  }

  get status() {
    if (this.loading) return { state: 'loading', message: this.progress || '正在加载模型…' };
    if (this.isReady) return { state: 'ready', message: '模型已就绪' };
    return { state: 'idle', message: '模型未加载' };
  }

  /**
   * 加载模型（幂等）。传入不同的模型路径会先卸载旧模型。
   * @param {string} modelPath 模型文件路径或文件名
   */
  async load(modelPath) {
    const resolved = modelManager.resolveModelPath(modelPath);
    if (!resolved) {
      throw new Error(`未找到模型文件：${modelPath}`);
    }
    if (this.modelPath === resolved && this.isReady) {
      return { ok: true, path: resolved, reused: true };
    }
    if (this.loading) await this.loading.catch(() => {});

    this.loading = this._doLoad(resolved);
    try {
      return await this.loading;
    } finally {
      this.loading = null;
    }
  }

  async _doLoad(resolved) {
    await this.dispose();

    this.progress = '正在初始化推理引擎…';
    const llamacpp = await import('node-llama-cpp');

    this.progress = '正在加载模型文件…';
    this.llama = await llamacpp.getLlama();
    this.model = await this.llama.loadModel({ modelPath: resolved });

    this.progress = '正在创建推理上下文…';
    this.context = await this.model.createContext();

    this.session = new llamacpp.LlamaChatSession({
      contextSequence: this.context.getSequence(),
    });

    this.modelPath = resolved;
    this.progress = null;
    return { ok: true, path: resolved, reused: false };
  }

  /**
   * 翻译文本。
   * @param {string} text 原文
   * @param {object} opts
   * @param {string} opts.targetLang 目标语言名称
   * @param {AbortSignal} opts.signal 取消信号
   * @param {(chunk:string)=>void} opts.onChunk 流式回调
   * @returns {Promise<string>} 译文
   */
  async translate(text, opts = {}) {
    if (!this.isReady) {
      throw new Error('模型尚未加载，请先在设置页选择模型');
    }
    const source = String(text || '').trim();
    if (!source) throw new Error('没有可翻译的内容');

    // 同一时刻只允许一个推理任务
    while (this.busy) {
      await new Promise((r) => setTimeout(r, 50));
      if (opts.signal?.aborted) throw new Error('翻译已取消');
    }
    this.busy = true;

    try {
      const prompt = buildPrompt(source, opts.targetLang, opts.sourceLang);

      let full = '';
      const result = await this.session.prompt(prompt, {
        maxTokens: opts.maxTokens ?? 2048,
        temperature: opts.temperature ?? 0.3,
        topP: opts.topP ?? 0.6,
        signal: opts.signal,
        stopOnAbortSignal: false,
        onTextChunk: (chunk) => {
          full += chunk;
          opts.onChunk?.(chunk);
        },
      });

      // onTextChunk 未触发时回退到最终结果
      if (!full && typeof result === 'string') {
        full = result;
        opts.onChunk?.(full);
      }

      return cleanupTranslation(full, source);
    } finally {
      this.busy = false;
    }
  }

  /** 卸载模型，释放内存。 */
  async dispose() {
    try {
      await this.session?.dispose?.();
    } catch {
      /* ignore */
    }
    try {
      await this.context?.dispose?.();
    } catch {
      /* ignore */
    }
    try {
      await this.model?.dispose?.();
    } catch {
      /* ignore */
    }
    this.session = null;
    this.context = null;
    this.model = null;
    this.modelPath = null;
  }
}

/**
 * 构造 Hy-MT2 翻译提示词。
 *
 * Hy-MT2 是腾讯混元的专用翻译模型，用「指令式」提示效果最好：
 *   将以下文本翻译为{target}，注意只需要输出翻译后的结果，不要额外解释：
 *
 * 注意不能使用英文模板 —— 该模型对中文指令的遵循度明显更好。
 */
function buildPrompt(text, targetLang, sourceLang) {
  const target = targetLang || '简体中文';
  const src = sourceLang && sourceLang !== 'auto' ? `（源语言：${sourceLang}）` : '';
  return `将以下文本翻译为${target}${src}，注意只需要输出翻译后的结果，不要额外解释：\n\n${text}`;
}

/**
 * 清理模型输出：
 * - 去掉模型偶尔加的引号包裹
 * - 去掉「译文：」之类的前缀
 * - 若模型回显了原文（未翻译），保留原文而不是空白
 */
function cleanupTranslation(raw, source) {
  let out = String(raw || '').trim();

  // 去掉成对包裹的引号
  out = out.replace(/^["'“”‘’]([\s\S]*)["'“”‘’]$/, '$1').trim();

  // 去掉常见前缀
  out = out.replace(/^(翻译结果|译文|翻译|Translation|Result)\s*[:：]\s*/i, '').trim();

  // 去掉结尾的说明性文字
  out = out.replace(/\n\n+\s*(以上是|希望这|Let me know|Note:|说明[:：]).*$/is, '').trim();

  return out || source;
}

module.exports = { localEngine: new LocalEngine(), buildPrompt, cleanupTranslation };

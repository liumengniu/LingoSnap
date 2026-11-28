const path = require('node:path');
const modelManager = require('./model-manager');
const {
  isTranslateGemma,
  buildHymtPrompt,
  buildTgContent,
  toTgSourceCode,
  toTgTargetCode,
} = require('./model-adapter');

/**
 * 状态变更监听器。
 *
 * 引擎在加载/就绪/失败之间切换时主动通知设置窗口刷新，
 * 否则 UI 会一直停留在「正在加载模型文件…」而实际早已就绪。
 */
const statusListeners = new Set();

/** 注册状态监听器，返回取消函数。 */
function onStatusChange(fn) {
  if (typeof fn !== 'function') return () => {};
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}

/**
 * 向所有监听器广播状态。
 *
 * 注意：不能在此处直接引用模块末尾才赋值的 localEngine 单例
 * （加载过程在赋值之前就可能触发），故由调用方传入状态快照。
 *
 * @param {{state:string,message:string}} snapshot
 */
function emitStatus(snapshot) {
  for (const fn of statusListeners) {
    try {
      fn(snapshot);
    } catch {
      /* 单个监听器出错不应影响其它监听器 */
    }
  }
}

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
    this.completion = null;
    this.chatWrapper = null;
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

  /** 广播当前状态给所有监听器。 */
  notifyStatus() {
    emitStatus(this.status);
  }

  /**
   * 加载模型（幂等）。传入不同的模型路径会先卸载旧模型。
   * @param {string} modelPath 模型文件路径或文件名
   * @param {object} [opts] 运行时参数
   * @param {number} [opts.threads] 推理线程数（0 = 自动）
   * @param {number} [opts.gpuLayers] GPU 卸载层数（-1 = 全部交给 GPU，0 = 纯 CPU）
   */
  async load(modelPath, opts = {}) {
    const resolved = modelManager.resolveModelPath(modelPath);
    if (!resolved) {
      throw new Error(`未找到模型文件：${modelPath}`);
    }
    if (this.modelPath === resolved && this.isReady) {
      return { ok: true, path: resolved, reused: true };
    }
    if (this.loading) await this.loading.catch(() => {});

    this.loading = this._doLoad(resolved, opts);
    try {
      const result = await this.loading;
      return result;
    } finally {
      this.loading = null;
      this.notifyStatus();
    }
  }

  async _doLoad(resolved, opts = {}) {
    await this.dispose();

    const threads = Number(opts.threads) || 0;
    // 默认纯 CPU：不依赖显卡，任何机器都能跑。
    // 用户可在设置页改为 -1（全量 GPU）以获得更快速度。
    const gpuLayers = Number.isFinite(Number(opts.gpuLayers)) ? Number(opts.gpuLayers) : 0;

    this.progress = '正在初始化推理引擎…';
    this.notifyStatus();
    const llamacpp = await import('node-llama-cpp');

    this.progress = '正在加载模型文件…';
    this.notifyStatus();
    this.llama = await llamacpp.getLlama();

    await this._loadModel(resolved, llamacpp, { threads, gpuLayers });

    this.progress = '正在创建推理上下文…';
    this.notifyStatus();

    try {
      this.context = await this.model.createContext(this._contextOptions(threads));
    } catch (err) {
      // 显存被其它程序占满时，模型能加载但 context 放不下。
      // 此时退回纯 CPU 重来一遍 —— 慢一点，但保证能用。
      this.progress = '显存不足，改用 CPU 推理…';
      this.notifyStatus();

      await this._loadModel(resolved, llamacpp, {
        threads,
        gpuLayers: 0,
        ignoreMemorySafetyChecks: true,
      });
      this.context = await this.model.createContext({
        ...this._contextOptions(threads),
        // 纯 CPU 下不受显存限制，跳过预检
        ignoreMemorySafetyChecks: true,
      });
    }

    this.progress = '正在准备对话模板…';
    this.notifyStatus();
    await this._createSession(llamacpp, resolved);

    this.modelPath = resolved;
    this.progress = null;
    this.notifyStatus();
    return { ok: true, path: resolved, reused: false };
  }

  /**
   * 构造上下文创建参数。
   *
   * 关键点：
   * - contextSize 必须显式指定。用「区间」形式让 node-llama-cpp
   *   自动挑选当前显存/内存放得下的规模，而不是直接抛
   *   "A context size of X is too large for the available VRAM"。
   * - 划词翻译的输入很短，2048 已足够；下限 512 足以覆盖绝大多数句子。
   *
   * @param {number} threads
   * @returns {object}
   */
  _contextOptions(threads) {
    const options = {
      contextSize: { min: 512, max: 2048 },
      sequences: 1,
    };
    if (threads > 0) {
      options.threads = threads;
    }
    return options;
  }

  /**
   * 加载模型（可指定 GPU 卸载策略）。
   *
   * gpuLayers 必须显式传入，且**不能传 0**：
   * node-llama-cpp 在 gpuLayers=0 时仍会做显存预检，
   * 在显存紧张的机器上会误报 "Not enough VRAM to fit the model"。
   * 用 'auto' 让它自行决定卸载层数（放不下时自动退到 CPU），
   * 这既更快也更不容易出错。
   *
   * @param {string} resolved 模型路径
   * @param {object} llamacpp node-llama-cpp 模块
   * @param {object} opts
   * @param {number} opts.threads 线程数
   * @param {number} opts.gpuLayers GPU 卸载层数
   * @param {boolean} [opts.ignoreMemorySafetyChecks] 跳过内存预检
   */
  async _loadModel(resolved, llamacpp, opts) {
    const loadOptions = { modelPath: resolved };
    if (opts.threads > 0) loadOptions.threads = opts.threads;

    // GPU 卸载层数语义：
    //  -1 → 全部交给 GPU
    //   0 → 纯 CPU
    //  >0 → 指定层数
    //
    // 注意：纯 CPU 时必须带 ignoreMemorySafetyChecks，
    // 否则 node-llama-cpp 仍会做显存预检并误报
    // "Not enough VRAM to fit the model"（明明一行显存都不用）。
    const gpuLayers = opts.gpuLayers;
    if (gpuLayers === -1) {
      loadOptions.gpuLayers = 'max';
    } else if (gpuLayers === 0) {
      loadOptions.gpuLayers = 0;
      loadOptions.ignoreMemorySafetyChecks = true;
    } else {
      loadOptions.gpuLayers = gpuLayers;
    }

    try {
      this.model = await this.llama.loadModel(loadOptions);
    } catch (err) {
      // GPU 卸载失败时退回纯 CPU
      if (gpuLayers === 0) throw err;
      this.progress = '显存不足，改用 CPU 推理…';
      this.notifyStatus();
      this.model = await this.llama.loadModel({
        modelPath: resolved,
        gpuLayers: 0,
        ignoreMemorySafetyChecks: true,
      });
    }
  }

  /**
   * 创建推理会话。
   *
   * 不同模型系列需要完全不同的调用方式：
   *
   * - TranslateGemma：官方 chat template 强制要求 user 消息的 content
   *   是「只有一个元素」的列表，且元素里必须带 source_lang_code /
   *   target_lang_code。node-llama-cpp 的 ChatSession 会把 content 压成
   *   字符串，无法满足该约束 —— 所以这里自行用 Jinja 渲染模板，
   *   再走 LlamaCompletion 做纯文本续写。
   *
   * - 其他模型（如 Hy-MT2）：直接用 ChatSession + 纯文本提示词。
   */
  async _createSession(llamacpp, resolved) {
    if (isTranslateGemma(resolved)) {
      const template = this.model?.fileInfo?.metadata?.chat_template;
      if (!template) {
        throw new Error('该 GGUF 未内嵌 TranslateGemma 所需的 chat template');
      }

      const { Template } = await import('@huggingface/jinja');
      this.jinjaTemplate = new Template(template);
      this.chatWrapper = null;
      this.session = null;
      this.completion = new llamacpp.LlamaCompletion({
        contextSequence: this.context.getSequence(),
      });
      return;
    }

    this.jinjaTemplate = null;
    this.chatWrapper = null;
    this.completion = null;
    this.session = new llamacpp.LlamaChatSession({
      contextSequence: this.context.getSequence(),
    });
  }

  /**
   * 渲染 TranslateGemma 所需的完整提示词。
   * @param {string} text 原文
   * @param {string} sourceLang 应用内源语言 code
   * @param {string} targetLang 应用内目标语言 code
   * @returns {string}
   */
  _renderTgPrompt(text, sourceLang, targetLang) {
    const content = buildTgContent(text, sourceLang, targetLang);
    return this.jinjaTemplate.render({
      bos_token: '<bos>',
      add_generation_prompt: true,
      messages: [{ role: 'user', content: [content] }],
    });
  }

  /**
   * 翻译文本。
   * @param {string} text 原文
   * @param {object} opts
   * @param {string} opts.targetLang 目标语言（应用内 code 或语言名称）
   * @param {string} [opts.sourceLang] 源语言（应用内 code 或语言名称）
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
      let full = '';

      if (this.jinjaTemplate) {
        // TranslateGemma：自行渲染模板后走 Completion 续写
        const prompt = this._renderTgPrompt(
          source,
          opts.sourceLang,
          opts.targetLang
        );
        const result = await this.completion.generateCompletion(prompt, {
          maxTokens: opts.maxTokens ?? 2048,
          temperature: opts.temperature ?? 0.2,
          topP: opts.topP ?? 0.9,
          signal: opts.signal,
          stopOnAbortSignal: false,
          onTextChunk: (chunk) => {
            full += chunk;
            opts.onChunk?.(chunk);
          },
        });

        if (!full && typeof result === 'string') {
          full = result;
          opts.onChunk?.(full);
        }
      } else {
        // 通用模型（Hy-MT2 等）：ChatSession + 纯文本提示词
        const prompt = buildHymtPrompt(source, opts.targetLang, opts.sourceLang);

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
    this.completion = null;
    this.chatWrapper = null;
    this.jinjaTemplate = null;
    this.context = null;
    this.model = null;
    this.modelPath = null;
  }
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

module.exports = { localEngine: new LocalEngine(), buildHymtPrompt, cleanupTranslation, onStatusChange, emitStatus };

const { settingsStore } = require('./settings-store');
const { LANG_NAMES } = require('../shared/settings');

class TranslateError extends Error {
  constructor(message, hint) {
    super(message);
    this.name = 'TranslateError';
    this.hint = hint;
  }
}

const SYSTEM_PROMPT =
  'You are a professional translator. Translate the user text into the requested target language. ' +
  'Output ONLY the translation, with no explanations, no notes, no quotes, and no preamble. ' +
  'Preserve the original paragraph structure and line breaks. ' +
  'If the source text is already in the target language, return it unchanged.';

/** 构造用户提示词。 */
function buildUserPrompt(text, sourceLang, targetLang) {
  const targetName = LANG_NAMES[targetLang] || targetLang;
  if (sourceLang && sourceLang !== 'auto') {
    const sourceName = LANG_NAMES[sourceLang] || sourceLang;
    return `Translate from ${sourceName} to ${targetName}.\n\n${text}`;
  }
  return (
    `Translate the following text to ${targetName}. ` +
    `Detect the source language automatically.\n\n${text}`
  );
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
 * 调用 OpenAI 兼容的 chat/completions 接口，支持 SSE 流式返回。
 * 兼容 Ollama / LM Studio / llama.cpp server / vLLM / 云端 API。
 */
async function translate(text, opts = {}) {
  const settings = settingsStore.get();
  const sourceLang = opts.sourceLang ?? settings.sourceLang;
  const targetLang = opts.targetLang ?? settings.targetLang;

  if (!settings.baseUrl) {
    throw new TranslateError('未配置模型服务地址', '请在设置页填写 Base URL');
  }
  if (!settings.model) {
    throw new TranslateError('未配置模型名称', '请在设置页填写模型名，例如 qwen2.5:7b');
  }
  if (!text || !text.trim()) {
    throw new TranslateError('没有可翻译的内容');
  }

  const parts = needsChunking(text) ? splitText(text) : [text];
  let full = '';

  for (let i = 0; i < parts.length; i++) {
    if (i > 0) opts.onChunk?.('\n\n');
    const chunk = await translateOnce(parts[i], sourceLang, targetLang, opts);
    full += (full ? '\n\n' : '') + chunk;
  }

  return full;
}

/** 单次翻译请求（一个文本块）。 */
async function translateOnce(text, sourceLang, targetLang, opts) {
  const settings = settingsStore.get();
  const url = `${settings.baseUrl}/chat/completions`;

  const headers = { 'Content-Type': 'application/json' };
  if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`;

  const body = {
    model: settings.model,
    stream: true,
    temperature: 0.3,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: buildUserPrompt(text, sourceLang, targetLang) },
    ],
  };

  // 组合超时与外部取消信号
  const timeoutMs = settings.requestTimeoutMs;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  opts.signal?.addEventListener('abort', onExternalAbort, { once: true });

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (opts.signal?.aborted) throw new TranslateError('翻译已取消');
    if (err?.name === 'AbortError') {
      throw new TranslateError(
        `请求超时（${Math.round(timeoutMs / 1000)}s）`,
        '可在设置页调大超时时间'
      );
    }
    throw new TranslateError(
      `无法连接模型服务：${err?.message ?? err}`,
      `请确认服务已启动，且 Base URL（${settings.baseUrl}）可访问`
    );
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onExternalAbort);
  }

  if (!res.ok) {
    const detail = await safeText(res);
    if (res.status === 401) {
      throw new TranslateError('API Key 无效或缺失', '请在设置页检查 API Key');
    }
    if (res.status === 404) {
      throw new TranslateError(
        `模型「${settings.model}」不存在`,
        '请在设置页填写正确的模型名'
      );
    }
    throw new TranslateError(`模型服务返回 ${res.status}：${detail || res.statusText}`);
  }

  // 非流式响应兜底（某些后端忽略 stream 参数）
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('text/event-stream')) {
    const json = await res.json();
    const out = json?.choices?.[0]?.message?.content ?? json?.message?.content ?? '';
    if (!out) throw new TranslateError('模型未返回内容');
    opts.onChunk?.(out);
    return out;
  }

  return readSSE(res, opts.onChunk);
}

/** 解析 SSE 流，逐块提取 delta。 */
async function readSSE(res, onChunk) {
  const reader = res.body?.getReader();
  if (!reader) throw new TranslateError('模型服务未返回流式响应');

  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';

  const handleLine = (line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    try {
      const json = JSON.parse(payload);
      const delta =
        json?.choices?.[0]?.delta?.content ??
        json?.choices?.[0]?.message?.content ??
        json?.message?.content ??
        '';
      if (delta) {
        full += delta;
        onChunk?.(delta);
      }
    } catch {
      /* 忽略无法解析的心跳/注释行 */
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) handleLine(line);
    }
    if (buffer) handleLine(buffer);
  } catch (err) {
    if (full) return full; // 中断但已有内容，保留部分结果
    throw new TranslateError(`流式响应中断：${err?.message ?? err}`);
  }

  if (!full) throw new TranslateError('模型未返回内容', '请确认所选模型支持对话补全');
  return full;
}

async function safeText(res) {
  try {
    const t = await res.text();
    return t.slice(0, 500);
  } catch {
    return '';
  }
}

/** 测试模型服务连通性，并尝试列出可用模型。 */
async function testProvider() {
  const settings = settingsStore.get();
  if (!settings.baseUrl) return { ok: false, message: '未配置 Base URL' };

  const headers = { 'Content-Type': 'application/json' };
  if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    // 优先列出模型
    const modelsRes = await fetch(`${settings.baseUrl}/models`, { headers, signal: controller.signal });
    let models;
    if (modelsRes.ok) {
      const json = await modelsRes.json();
      const list = json?.data ?? json?.models;
      if (Array.isArray(list)) {
        models = list.map((m) => (typeof m === 'string' ? m : m?.id ?? m?.name)).filter(Boolean);
      }
    }

    if (models && models.length) {
      const hasModel = !settings.model || models.includes(settings.model);
      return {
        ok: true,
        models,
        message: hasModel
          ? `连接成功，可用模型 ${models.length} 个`
          : `连接成功，但未找到模型「${settings.model}」`,
      };
    }

    if (modelsRes.ok) return { ok: true, message: '连接成功' };

    // models 端点不可用 → 尝试一次极小的对话请求
    const chatRes = await fetch(`${settings.baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: settings.model || 'default',
        messages: [{ role: 'user', content: 'hi' }],
        max_tokens: 1,
        stream: false,
      }),
    });

    if (chatRes.ok) return { ok: true, message: '连接成功（模型列表不可用）' };
    return { ok: false, message: `连接失败：HTTP ${chatRes.status}` };
  } catch (err) {
    return { ok: false, message: `连接失败：${err?.message ?? err}` };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { translate, testProvider, TranslateError, splitText };

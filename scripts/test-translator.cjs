// 集成测试：验证翻译服务（SSE 解析）、分段切分、连接检测
const assert = require('node:assert');
const http = require('node:http');
const path = require('node:path');

// 用一个假的 electron 模块，以便在纯 Node 下加载主进程模块
const Module = require('node:module');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  if (request === 'electron') return path.join(__dirname, 'mock-electron.js');
  return origResolve.call(this, request, ...args);
};

const PORT = 11500;
const BASE = `http://127.0.0.1:${PORT}/v1`;

let chatHits = 0;
let lastBody = null;

const server = http.createServer((req, res) => {
  if (req.url === '/v1/models') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: [{ id: 'qwen2.5:7b' }] }));
    return;
  }
  if (req.url === '/v1/chat/completions') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      chatHits++;
      lastBody = JSON.parse(body);
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const chunks = ['Hello', ' ', 'World', '!'];
      let i = 0;
      const t = setInterval(() => {
        if (i < chunks.length) {
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: chunks[i++] } }] })}\n\n`);
        } else {
          res.write('data: [DONE]\n\n');
          res.end();
          clearInterval(t);
        }
      }, 10);
    });
    return;
  }
  res.writeHead(404);
  res.end();
});

server.listen(PORT, async () => {
  const { translate, testProvider, splitText } = require('../src/main/translator.js');
  const { settingsStore } = require('../src/main/settings-store.js');

  settingsStore.set({ baseUrl: BASE, model: 'qwen2.5:7b', apiKey: '' });

  try {
    // 1. 基本流式翻译
    const deltas = [];
    const out = await translate('The quick brown fox', { onChunk: (d) => deltas.push(d) });
    assert.strictEqual(out, 'Hello World!');
    assert.ok(deltas.length > 0, '应有流式增量');
    console.log('✓ 流式翻译:', JSON.stringify(out), '| 增量数:', deltas.length);

    // 2. 请求体结构正确
    assert.strictEqual(lastBody.model, 'qwen2.5:7b');
    assert.strictEqual(lastBody.stream, true);
    assert.strictEqual(lastBody.messages.length, 2);
    assert.match(lastBody.messages[0].content, /translator/i);
    assert.match(lastBody.messages[1].content, /Simplified Chinese/);
    console.log('✓ 请求体结构正确');

    // 3. 指定源语言
    await translate('こんにちは', { sourceLang: 'ja' });
    assert.match(lastBody.messages[1].content, /Japanese/);
    console.log('✓ 指定源语言生效');

    // 4. 长文本分段
    const long = 'x'.repeat(3000);
    const before = chatHits;
    await translate(long);
    assert.ok(
      chatHits - before >= 3,
      `长文本应被切分为多次请求，实际 ${chatHits - before} 次`
    );
    console.log('✓ 长文本切分: 1 次请求 →', chatHits - before, '次');

    // 4b. 有句读的长文本按句子边界切分
    const sentences = 'This is a sentence. '.repeat(120);
    const before2 = chatHits;
    await translate(sentences);
    assert.ok(chatHits - before2 >= 2, '长句群应被切分');
    console.log('✓ 长句群切分: 1 次请求 →', chatHits - before2, '次');

    // 5. splitText 逻辑
    const parts = splitText('A'.repeat(100) + '\n\n' + 'B'.repeat(100));
    assert.strictEqual(parts.length, 2);
    console.log('✓ splitText 按段落切分:', parts.length, '段');

    // 5b. 无句读的超长文本 → 硬切
    const hard = splitText('y'.repeat(3000));
    assert.ok(hard.length >= 3, `无句读长文本应硬切，实际 ${hard.length} 段`);
    assert.ok(
      hard.every((p) => p.length <= 1200),
      '每个分块长度应不超过上限'
    );
    console.log('✓ 无句读长文本硬切:', hard.length, '段, 每段 ≤1200 字符');

    // 6. 连接检测
    const t1 = await testProvider();
    assert.strictEqual(t1.ok, true);
    assert.deepStrictEqual(t1.models, ['qwen2.5:7b']);
    console.log('✓ 连接检测:', t1.message);

    // 7. 未配置模型时的错误
    settingsStore.set({ model: '' });
    await assert.rejects(() => translate('x'), /未配置模型名称/);
    console.log('✓ 未配置模型抛出明确错误');

    // 8. 取消翻译
    settingsStore.set({ model: 'qwen2.5:7b' });
    const ctrl = new AbortController();
    const p = translate('test', { signal: ctrl.signal });
    ctrl.abort();
    await assert.rejects(() => p, /翻译已取消/);
    console.log('✓ 取消翻译生效');

    console.log('\n全部测试通过 ✅');
  } catch (err) {
    console.error('\n测试失败 ❌:', err.message);
    console.error(err.stack);
    process.exitCode = 1;
  } finally {
    server.close();
    setTimeout(() => process.exit(process.exitCode ?? 0), 200);
  }
});

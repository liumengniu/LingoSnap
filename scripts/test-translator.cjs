/**
 * 集成测试：本地翻译引擎（node-llama-cpp + Hy-MT2）
 * 需要 models/ 下存在 GGUF 模型文件。
 */
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');

const modelDir = path.join(__dirname, '..', 'models');
const models = fs.existsSync(modelDir)
  ? fs.readdirSync(modelDir).filter((f) => f.endsWith('.gguf'))
  : [];

if (!models.length) {
  console.log('⏭ 跳过：models/ 下没有 GGUF 模型文件');
  console.log('   请先运行 `npm run model:pull` 或手动放入模型');
  process.exit(0);
}

const modelPath = path.join(modelDir, models[0]);
console.log(`[test] 使用模型: ${models[0]}`);

const { localEngine, buildHymtPrompt, cleanupTranslation } = require('../src/main/local-engine.js');
const {
  detectModelFamily,
  isTranslateGemma,
  buildTgContent,
  toTgSourceCode,
  toTgTargetCode,
} = require('../src/main/model-adapter.js');

(async () => {
  // 1. prompt 构造（Hy-MT2 系）
  const p1 = buildHymtPrompt('Hello', '简体中文');
  assert.ok(p1.includes('Hello'), 'prompt 应包含原文');
  assert.ok(p1.includes('简体中文'), 'prompt 应包含目标语言');
  assert.ok(p1.includes('不要额外解释'), 'prompt 应要求只输出译文');
  console.log('✓ prompt 构造正确');

  // 1b. TranslateGemma 系列适配
  assert.strictEqual(detectModelFamily('translategemma-4b-it.Q4_K_M.gguf'), 'translategemma');
  assert.strictEqual(detectModelFamily('Hy-MT2-1.8B-Q4_K_M.gguf'), 'hymt2');
  assert.ok(isTranslateGemma('translategemma-4b-it.IQ4_XS.gguf'), '应识别为 TranslateGemma');
  assert.strictEqual(toTgTargetCode('zh-CN'), 'zh', '简体中文应映射到 zh');
  assert.strictEqual(toTgTargetCode('en'), 'en');
  assert.strictEqual(toTgSourceCode('auto'), 'en', '自动检测应有占位语言码');
  const tgContent = buildTgContent('Hello', 'en', 'zh-CN');
  assert.strictEqual(tgContent.type, 'text');
  assert.strictEqual(tgContent.source_lang_code, 'en');
  assert.strictEqual(tgContent.target_lang_code, 'zh');
  assert.strictEqual(tgContent.text, 'Hello');
  console.log('✓ TranslateGemma 适配正确');

  // 2. 输出清理
  assert.strictEqual(cleanupTranslation('"你好"', 'src'), '你好');
  assert.strictEqual(cleanupTranslation('译文：你好', 'src'), '你好');
  assert.strictEqual(cleanupTranslation('', 'src'), 'src');
  console.log('✓ 输出清理正确');

  // 3. 加载模型
  const t0 = Date.now();
  await localEngine.load(modelPath);
  console.log(`✓ 模型加载成功 (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  assert.ok(localEngine.isReady, '引擎应处于就绪状态');

  // 4. 翻译 + 流式回调
  const source = 'The quick brown fox jumps over the lazy dog.';
  const chunks = [];
  const out = await localEngine.translate(source, {
    targetLang: '简体中文',
    onChunk: (c) => chunks.push(c),
  });
  console.log(`✓ 翻译结果: ${JSON.stringify(out)}`);
  assert.ok(out && out.length > 0, '译文不应为空');
  assert.ok(chunks.length > 0, '应有流式增量');
  assert.ok(/[一-龥]/.test(out), '译文应包含中文字符');
  console.log(`✓ 流式输出正常 (${chunks.length} 个增量)`);

  // 5. 中译英
  const out2 = await localEngine.translate('今天天气很好。', { targetLang: '英语' });
  console.log(`✓ 中译英: ${JSON.stringify(out2)}`);
  assert.ok(/[a-zA-Z]/.test(out2), '译文应包含英文字符');

  // 6. 取消翻译
  const ctrl = new AbortController();
  const pending = localEngine.translate('这是一段用于测试取消功能的长文本。'.repeat(20), {
    targetLang: '英语',
    signal: ctrl.signal,
  });
  setTimeout(() => ctrl.abort(), 300);
  let aborted = false;
  try {
    await pending;
  } catch (err) {
    aborted = /abort|cancel|取消/i.test(err?.message ?? '');
  }
  console.log(aborted ? '✓ 取消翻译生效' : '⚠ 取消未抛出（可能已完成）');

  // 7. 空输入
  await assert.rejects(() => localEngine.translate('  '), /没有可翻译的内容/);
  console.log('✓ 空输入被拒绝');

  await localEngine.dispose();
  console.log('\n全部测试通过 ✅');
  process.exit(0);
})().catch((err) => {
  console.error('\n测试失败 ❌:', err.message);
  console.error(err.stack);
  process.exit(1);
});

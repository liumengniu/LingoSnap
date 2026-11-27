/**
 * 下载翻译模型到 models/ 目录。
 * 用于 CI 构建（安装包内含模型）与本地开发环境准备。
 *
 * 用法：node scripts/pull-model.mjs [modelId]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const outDir = path.join(root, 'models');

const CATALOG = {
  'q4km': {
    file: 'Hy-MT2-1.8B-Q4_K_M.gguf',
    url: 'https://huggingface.co/tencent/Hy-MT2-1.8B-GGUF/resolve/main/Hy-MT2-1.8B-Q4_K_M.gguf',
  },
  'q6k': {
    file: 'Hy-MT2-1.8B-Q6_K.gguf',
    url: 'https://huggingface.co/tencent/Hy-MT2-1.8B-GGUF/resolve/main/Hy-MT2-1.8B-Q6_K.gguf',
  },
  'q8': {
    file: 'Hy-MT2-1.8B-Q8_0.gguf',
    url: 'https://huggingface.co/tencent/Hy-MT2-1.8B-GGUF/resolve/main/Hy-MT2-1.8B-Q8_0.gguf',
  },
};

const key = process.argv[2] || 'q4km';
const entry = CATALOG[key];
if (!entry) {
  console.error(`[model] 未知模型 id: ${key}（可选：${Object.keys(CATALOG).join(', ')}）`);
  process.exit(1);
}

const dest = path.join(outDir, entry.file);

if (fs.existsSync(dest)) {
  const size = fs.statSync(dest).size;
  console.log(`[model] 已存在，跳过下载: ${entry.file} (${(size / 1024 / 1024).toFixed(1)} MB)`);
  process.exit(0);
}

fs.mkdirSync(outDir, { recursive: true });
const temp = `${dest}.part`;

console.log(`[model] 开始下载: ${entry.file}`);
console.log(`[model] 来源: ${entry.url}`);

const res = await fetch(entry.url, { redirect: 'follow' });
if (!res.ok) {
  console.error(`[model] 下载失败: HTTP ${res.status}`);
  process.exit(1);
}

const total = Number(res.headers.get('content-length')) || 0;
let received = 0;
let lastPercent = -1;

const out = fs.createWriteStream(temp);

for await (const chunk of res.body) {
  received += chunk.length;
  out.write(chunk);

  if (total) {
    const percent = Math.floor((received / total) * 100);
    if (percent - lastPercent >= 5) {
      lastPercent = percent;
      process.stdout.write(
        `\r[model] ${percent}% (${(received / 1024 / 1024).toFixed(0)} / ${(total / 1024 / 1024).toFixed(0)} MB)   `
      );
    }
  }
}

await new Promise((resolve, reject) => {
  out.end(resolve);
  out.on('error', reject);
});

fs.renameSync(temp, dest);
console.log(`\n[model] 完成: ${entry.file} (${(received / 1024 / 1024).toFixed(1)} MB)`);

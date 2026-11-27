/**
 * 使用 esbuild 打包主进程 / 预加载 / 渲染进程。
 * 开发模式：watch + sourcemap；生产模式：minify + tree shaking。
 */
import { build, context } from 'esbuild';
import { existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const watch = process.argv.includes('--watch');
const isProd = !watch && !process.argv.includes('--dev');

/** @type {import('esbuild').BuildOptions} */
const shared = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: !isProd,
  minify: isProd,
  external: ['electron', 'node-llama-cpp', '@node-llama-cpp/*'],
  logLevel: 'info',
  define: {
    'process.env.NODE_ENV': JSON.stringify(isProd ? 'production' : 'development'),
  },
};

const targets = [
  {
    entryPoints: [path.join(root, 'src/main/index.js')],
    outfile: path.join(root, 'dist/main/index.js'),
  },
  {
    entryPoints: [path.join(root, 'src/preload/index.js')],
    outfile: path.join(root, 'dist/preload/index.js'),
  },
  {
    entryPoints: [path.join(root, 'src/renderer/popup/index.js')],
    outfile: path.join(root, 'dist/renderer/popup/index.js'),
  },
  {
    entryPoints: [path.join(root, 'src/renderer/settings/index.js')],
    outfile: path.join(root, 'dist/renderer/settings/index.js'),
  },
];

/** 复制 HTML 与 CSS 静态资源到 dist。 */
function copyStatic() {
  const pairs = [
    ['src/renderer/popup/index.html', 'dist/renderer/popup/index.html'],
    ['src/renderer/popup/popup.css', 'dist/renderer/popup/popup.css'],
    ['src/renderer/settings/index.html', 'dist/renderer/settings/index.html'],
    ['src/renderer/settings/settings.css', 'dist/renderer/settings/settings.css'],
    ['src/renderer/shared.css', 'dist/renderer/shared.css'],
  ];
  for (const [from, to] of pairs) {
    const src = path.join(root, from);
    const dest = path.join(root, to);
    if (!existsSync(src)) {
      console.warn(`[build] skip missing ${from}`);
      continue;
    }
    mkdirSync(path.dirname(dest), { recursive: true });
    copyFileSync(src, dest);
  }
}

if (!existsSync(path.join(root, 'dist'))) mkdirSync(path.join(root, 'dist'), { recursive: true });

if (watch) {
  for (const t of targets) {
    const ctx = await context({ ...shared, ...t });
    await ctx.watch();
  }
  copyStatic();
  console.log('[build] watching...');
} else {
  await Promise.all(targets.map((t) => build({ ...shared, ...t })));
  copyStatic();
  console.log('[build] done');
}


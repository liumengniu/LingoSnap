/** 为测试单独打包 popup-manager（主进程入口已打包成单文件，测试需独立引用）。 */
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));

await build({
  entryPoints: [path.join(root, 'src/main/popup-manager.js')],
  outfile: path.join(root, 'dist/main/popup-manager.js'),
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  external: ['electron', 'node-llama-cpp', '@node-llama-cpp/*'],
  logLevel: 'info',
});

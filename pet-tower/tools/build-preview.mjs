// 打包浏览器预览（只用于本机验证布局，不进小游戏包）。
// 运行：node tools/build-preview.mjs

import { build } from 'esbuild';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

await build({
  entryPoints: [join(root, 'preview', 'main.ts')],
  outfile: join(root, 'preview', 'dist', 'preview.js'),
  bundle: true,
  format: 'iife',
  target: 'es2019',
  platform: 'browser',
  logLevel: 'info',
});

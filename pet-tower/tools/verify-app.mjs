// 应用层断言（状态 / 演出播放器 / 失败战报）跑在 assets 里真正使用的那份代码上。
// 做法与 verify-core 相同：拷到 temp/verify-app 并补回 .ts 后缀（Node 直跑 TS 需要显式扩展名）。
// 依赖 cc 引擎的脚本（UI 后端）不在这里跑，它们由预览构建覆盖。
// 运行：node tools/verify-app.mjs

import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'temp', 'verify-app');

function addTsSuffix(code) {
  return code.replace(/(from\s+['"])(\.{1,2}\/[^'"]+?)(?<!\.ts)(['"])/g, '$1$2.ts$3');
}

function walk(dir, list = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, list);
    else list.push(p);
  }
  return list;
}

/** 依赖 cc 的脚本在 Node 里没有引擎可 import，跳过 */
function needsEngine(code) {
  return /from\s+['"]cc(\/env)?['"]/.test(code);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

function emit(file, from) {
  const rel = file.slice(from.length + 1).split(sep).join('/');
  const code = readFileSync(file, 'utf8');
  // cc 后端有假引擎兜着（见下方 node_modules/cc），照抄；入口 / 平台层依赖真引擎，跳过
  if (rel !== 'ui/backends/cc.ts' && needsEngine(code)) return;
  const to = join(out, 'assets', file.slice(from.length + 1));
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, addTsSuffix(code));
  copied += 1;
}

let copied = 0;
const assetsRoot = join(root, 'assets');
for (const name of readdirSync(assetsRoot)) {
  const from = join(assetsRoot, name);
  if (statSync(from).isDirectory()) {
    if (!['core', 'state', 'battle', 'ui', 'screens'].includes(name)) continue;
    for (const file of walk(from)) emit(file, assetsRoot);
  } else if (name.endsWith('.ts')) {
    emit(from, assetsRoot);
  }
}

const checks = [];
const checkDir = join(root, 'tools', 'checks');
mkdirSync(join(out, 'tools', 'checks'), { recursive: true });
for (const file of walk(checkDir)) {
  const to = join(out, 'tools', 'checks', file.slice(checkDir.length + 1));
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, addTsSuffix(readFileSync(file, 'utf8')));
  if (!file.slice(checkDir.length + 1).includes(sep)) checks.push(to);
}

// 假引擎：让 cc 后端（assets/ui/backends/cc.ts）能在 Node 里跑起来被检查
const fakeDir = join(out, 'node_modules', 'cc');
mkdirSync(fakeDir, { recursive: true });
writeFileSync(join(fakeDir, 'package.json'), JSON.stringify({ name: 'cc', type: 'module', main: 'index.js' }));
copyFileSync(join(checkDir, 'lib', 'fake-cc.mjs'), join(fakeDir, 'index.js'));

console.log(`已载入 ${copied} 个脚本 · ${checks.length} 份断言`);

let failed = 0;
for (const file of checks) {
  console.log(`\n══ ${file.slice(out.length + 1)} ══`);
  const r = spawnSync(process.execPath, [file], { stdio: 'inherit' });
  if (r.status !== 0) failed += 1;
}

console.log(failed === 0 ? '\n应用层：断言全部通过' : `\n有 ${failed} 份断言脚本失败`);
process.exit(failed === 0 ? 0 : 1);

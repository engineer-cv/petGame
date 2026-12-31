// 规则与演出断言跑在「Cocos 工程里真正使用的那份引擎代码」上，而不是 demo 的原件。
// 做法：把 assets/core 拷到 temp/verify-core 并补回 .ts 后缀（Node 直跑 TS 需要显式扩展名），
// 再把 demo 的两条 CLI 断言指到这份副本上执行。
// 运行：node tools/verify-core.mjs

import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const core = join(root, 'assets', 'core');
const out = join(root, 'temp', 'verify-core');
const demoCli = join(root, '..', 'demo', 'src', 'cli');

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

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(core, join(out, 'core'), { recursive: true });
for (const file of walk(join(out, 'core'))) {
  writeFileSync(file, addTsSuffix(readFileSync(file, 'utf8')));
}

// demo 的断言脚本路径：../config → ../core/config，../engine → ../core/engine，../ui/plan → ../core/plan
function retarget(code) {
  return addTsSuffix(code)
    .replace(/from '\.\.\/config\//g, "from '../core/config/")
    .replace(/from '\.\.\/engine\//g, "from '../core/engine/")
    .replace(/from '\.\.\/ui\/plan\.ts'/g, "from '../core/plan.ts'");
}

mkdirSync(join(out, 'cli'), { recursive: true });
for (const name of ['rules.ts', 'playback.ts']) {
  writeFileSync(join(out, 'cli', name), retarget(readFileSync(join(demoCli, name), 'utf8')));
}

let failed = 0;
for (const name of ['rules.ts', 'playback.ts']) {
  console.log(`\n── ${name} ──`);
  const r = spawnSync(process.execPath, [join(out, 'cli', name)], { stdio: 'inherit' });
  if (r.status !== 0) failed += 1;
}

console.log(failed === 0 ? '\n移植后的引擎代码：断言全部通过' : `\n有 ${failed} 条断言脚本失败`);
process.exit(failed === 0 ? 0 : 1);

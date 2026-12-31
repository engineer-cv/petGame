// 把 demo 的战斗引擎与配置表同步进 Cocos 工程（assets/core）。
// 引擎是纯 TS、零依赖，双端共用同一份代码保证规则一致；这里只做两件事：
//   1. 复制文件；
//   2. 把 import 里的相对路径后缀 .ts 去掉（Cocos 的脚本编译按无后缀解析）。
// 运行：node tools/port-core.mjs

import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, '..', 'demo', 'src');
const dest = join(root, 'assets', 'core');

/** [源相对路径, 目标相对路径] */
const FILES = [
  ['engine/types.ts', 'engine/types.ts'],
  ['engine/rng.ts', 'engine/rng.ts'],
  ['engine/status.ts', 'engine/status.ts'],
  ['engine/target.ts', 'engine/target.ts'],
  ['engine/battle.ts', 'engine/battle.ts'],
  ['engine/replay.ts', 'engine/replay.ts'],
  ['config/numbers.ts', 'config/numbers.ts'],
  ['config/pets.ts', 'config/pets.ts'],
  ['config/nodes.ts', 'config/nodes.ts'],
  ['config/team.ts', 'config/team.ts'],
  ['config/enemies.ts', 'config/enemies.ts'],
  ['config/stages.ts', 'config/stages.ts'],
  ['ui/plan.ts', 'plan.ts'],
];

export function stripTsSuffix(code) {
  return code.replace(/(from\s+['"])(\.{1,2}\/[^'"]+?)\.ts(['"])/g, '$1$2$3');
}

rmSync(dest, { recursive: true, force: true });
for (const [from, to] of FILES) {
  const out = join(dest, to);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, stripTsSuffix(readFileSync(join(src, from), 'utf8')));
}

const count = readdirSync(join(dest, 'engine')).length + readdirSync(join(dest, 'config')).length + 1;
console.log(`已同步 ${count} 个文件 → assets/core`);

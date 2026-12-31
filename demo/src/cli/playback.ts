// 演出断言（§10.0 v3.31 验收项）：播放器消费的事件流与引擎输出逐条一致，
// 且每回合演出时长不超过预算。运行：node src/cli/playback.ts

import { NUM } from '../config/numbers.ts';
import { STAGES, buildEnemies } from '../config/stages.ts';
import { DEFAULT_TEAM, buildTeam } from '../config/team.ts';
import type { TeamSlot } from '../config/team.ts';
import { runBattle } from '../engine/battle.ts';
import { assertPlayback, replay } from '../engine/replay.ts';
import { planBeats, roundCosts } from '../ui/plan.ts';

const SEED = 20261221;
const WEAK_TEAM: TeamSlot[] = DEFAULT_TEAM.map((s) => ({ ...s, star: 0, level: 0, nodes: 0 }));

const teams: [string, TeamSlot[]][] = [
  ['默认编队', DEFAULT_TEAM],
  ['裸队', WEAK_TEAM],
];

let failures = 0;
let checked = 0;
let worstRound = { ms: 0, budget: 0, round: 0, level: 0, team: '' };
let maxEvents = 0;

for (const [teamName, team] of teams) {
  for (const stage of STAGES) {
    const result = runBattle({
      allies: buildTeam(team),
      enemies: buildEnemies(stage),
      seed: SEED,
      maxRounds: NUM.MAX_ROUNDS,
    });

    // ① 播放器消费的事件流 vs 引擎输出
    const bad = assertPlayback(result, result.events);
    // ② 播放器回放后的状态 vs 引擎终态（独立路径再验一次）
    const pb = replay(result.initial, result.events);
    const finalOk = result.final.every((f) => JSON.stringify(pb.units.get(f.uid)) === JSON.stringify(f));
    // ③ 每回合演出时长预算
    const costs = roundCosts(planBeats(result.events));
    const over = costs.filter((c) => c.ms > c.budget);

    checked += 1;
    maxEvents = Math.max(maxEvents, result.events.length);
    for (const c of costs) {
      if (c.ms > worstRound.ms) {
        worstRound = { ms: c.ms, budget: c.budget, round: c.round, level: stage.level, team: teamName };
      }
    }

    const problems = [
      ...bad,
      ...(finalOk ? [] : ['回放终态与引擎终态不一致']),
      ...over.map((c) => `第 ${c.round} 回合演出 ${c.ms}ms 超过预算 ${c.budget}ms`),
    ];
    if (problems.length > 0) {
      failures += 1;
      console.log(`✘ ${teamName} · 第 ${stage.level} 层`);
      for (const p of problems) console.log(`    ${p}`);
    }
  }
}

console.log(`\n检查 ${checked} 场战斗 · 单场最多 ${maxEvents} 条事件`);
console.log(
  `最长单回合演出：${worstRound.ms}ms（预算 ${worstRound.budget}ms · ${worstRound.team} · 第 ${worstRound.level} 层 · 第 ${worstRound.round} 回合）`,
);
console.log(failures === 0 ? '演出 = 结算：全部一致' : `不一致 ${failures} 场`);
if (failures > 0) process.exit(1);

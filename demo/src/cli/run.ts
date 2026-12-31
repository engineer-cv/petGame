import { NUM } from '../config/numbers.ts';
import { STAGES, aoeCount, buildEnemies, stageTags } from '../config/stages.ts';
import { DEFAULT_TEAM, buildTeam } from '../config/team.ts';
import type { TeamSlot } from '../config/team.ts';
import { runBattle } from '../engine/battle.ts';
import type { BattleResult } from '../engine/types.ts';

const SEED = 20261221;

/** 未投入的裸队：0 星 / 0 级 / 0 节点，用来走通失败战报路径 */
const WEAK_TEAM: TeamSlot[] = DEFAULT_TEAM.map((s) => ({ ...s, star: 0, level: 0, nodes: 0 }));

function fight(level: number, team: TeamSlot[], seed: number): BattleResult {
  const stage = STAGES.find((s) => s.level === level)!;
  return runBattle({
    allies: buildTeam(team),
    enemies: buildEnemies(stage),
    seed,
    maxRounds: NUM.MAX_ROUNDS,
  });
}

let deterministic = true;
const losses: { team: string; level: number; result: BattleResult }[] = [];

function sweep(title: string, team: TeamSlot[]): void {
  console.log(`\n=== ${title} ===`);
  console.log('层  名称                标签                AOE  结果    回合  存活(我/敌)  校验');
  for (const s of STAGES) {
    const a = fight(s.level, team, SEED);
    const b = fight(s.level, team, SEED);
    const same = a.digest === b.digest && a.win === b.win && a.rounds === b.rounds;
    if (!same) deterministic = false;
    if (!a.win) losses.push({ team: title, level: s.level, result: a });

    const tags = stageTags(s).join('+') || '-';
    const outcome = a.win ? '胜' : a.timeout ? '超时负' : '败';
    console.log(
      `${String(s.level).padStart(2)}  ${s.name.padEnd(10, '　')}  ${tags.padEnd(18)}  ${String(aoeCount(s)).padStart(2)}   ${outcome.padEnd(4)}  ${String(a.rounds).padStart(3)}   ${a.survivors.ally}/${a.survivors.enemy}          ${same ? '一致' : '不一致'}`,
    );
  }
}

sweep('默认编队（5★ / 5 级 / 满节点）', DEFAULT_TEAM);
sweep('裸队（0★ / 0 级 / 0 节点）', WEAK_TEAM);

console.log(`\n确定性（同输入必同输出）：${deterministic ? '通过' : '失败'}`);

for (const { team, level, result } of losses.slice(0, 2)) {
  console.log(`\n── 失败战报 · ${team} · 第 ${level} 层（${result.timeout ? '15 回合超时判负' : '全灭'}）──`);
  console.log('关键回合：');
  for (const e of result.log.filter((x) => x.key)) console.log(`  R${e.round} ${e.actor}：${e.text}`);
  console.log('末 10 条行动：');
  for (const e of result.log.slice(-10)) console.log(`  R${e.round} ${e.actor}：${e.text}`);
}

if (!deterministic) process.exit(1);

// 规则断言：逐条验证引擎是否按 PRD v3.26 结算。
// 运行：node src/cli/rules.ts

import { NUM } from '../config/numbers.ts';
import { ENEMIES, validateStage } from '../config/enemies.ts';
import { emptyUnit } from '../config/pets.ts';
import { STAGES } from '../config/stages.ts';
import { runBattle } from '../engine/battle.ts';
import { applyStatus, maxHpOf } from '../engine/status.ts';
import type { ActiveSkill, Unit } from '../engine/types.ts';

type Check = [string, boolean, string];

const dmgSkill = (name: string, power: number, target: ActiveSkill['target'] = 'single'): ActiveSkill => ({
  id: name,
  name,
  kind: 'damage',
  target,
  power,
  count: target === 'single' ? 1 : 0,
  duration: 0,
});

function mk(uid: string, side: 'ally' | 'enemy', over: Partial<Unit> = {}): Unit {
  return emptyUnit({
    uid,
    name: uid,
    side,
    baseMaxHp: 100000,
    hp: 100000,
    baseAtk: 1,
    speed: 5,
    cd: 99,
    cdBase: 99,
    ...over,
  });
}

function run(allies: Unit[], enemies: Unit[], maxRounds = 1) {
  return runBattle({ allies, enemies, seed: 7, maxRounds });
}

const checks: Check[] = [];
const add = (name: string, ok: boolean, detail = '') => checks.push([name, ok, detail]);

// 1. CD 轮转：15 回合内最多释放 5 次（§3.2）
{
  const a = mk('A', 'ally', { speed: 1, baseAtk: 100, cd: 0, cdBase: NUM.CD_BASE, skill: dmgSkill('测试技能', 100) });
  const e = mk('E', 'enemy', { speed: 9 });
  const r = run([a], [e], 15);
  const rounds = r.log.filter((x) => x.actor === 'A' && x.text.includes('测试技能')).map((x) => x.round);
  add('CD 轮转 = 1/4/7/10/13', rounds.join(',') === '1,4,7,10,13', rounds.join(','));
}

// 2. 递减表：命中 2 目标 → 85%（§4.3）
{
  const a = mk('A', 'ally', { speed: 1, baseAtk: 100, cd: 0, cdBase: 99, skill: dmgSkill('扫射', 100, 'aoe_all') });
  const e1 = mk('E1', 'enemy', { speed: 9, baseMaxHp: 10000, hp: 10000 });
  const e2 = mk('E2', 'enemy', { speed: 9, baseMaxHp: 10000, hp: 10000 });
  run([a], [e1, e2]);
  add('命中 2 目标 → 每目标 85%', e1.hp === 9915 && e2.hp === 9915, `${e1.hp} / ${e2.hp}`);
}

// 3. 嘲讽：单体改指向（§3.4.3）
{
  const a = mk('A', 'ally', { speed: 1, baseAtk: 100, range: 'melee' });
  const e1 = mk('E1', 'enemy', { speed: 9, row: 'front', slot: 1, baseMaxHp: 10000, hp: 10000 });
  const e2 = mk('E2', 'enemy', { speed: 9, row: 'front', slot: 2, baseMaxHp: 10000, hp: 10000 });
  applyStatus(e2, { id: 'taunt', value: 0, duration: 2 }, 'x');
  e2.statuses[0].fresh = false;
  run([a], [e1, e2]);
  add('嘲讽把单体攻击改指向嘲讽者', e1.hp === 10000 && e2.hp === 9900, `${e1.hp} / ${e2.hp}`);
}

// 4. 援护：替换承伤者（§3.4.3）
{
  const a = mk('A', 'ally', { speed: 1, baseAtk: 100, range: 'ranged' });
  const e1 = mk('E1', 'enemy', { speed: 9, row: 'front', slot: 1, baseMaxHp: 10000, hp: 10000 });
  const e2 = mk('E2', 'enemy', { speed: 9, row: 'back', slot: 2, baseMaxHp: 10000, hp: 10000 });
  applyStatus(e1, { id: 'guard', value: 0, duration: 2 }, 'x', { guardTarget: 'E2' });
  e1.statuses[0].fresh = false;
  run([a], [e1, e2]);
  add('援护由援护者代为承受', e1.hp === 9900 && e2.hp === 10000, `${e1.hp} / ${e2.hp}`);
}

// 5. 硬骨：只减单体伤害（§2.6 / §3.4.2）
{
  const single = mk('A1', 'ally', { speed: 1, baseAtk: 100, range: 'melee' });
  const t1 = mk('E1', 'enemy', { speed: 9, baseMaxHp: 10000, hp: 10000, passives: [{ id: 'hardBone', name: '硬骨', x: 20, y: 0 }] });
  run([single], [t1]);

  const aoe = mk('A2', 'ally', { speed: 1, baseAtk: 100, cd: 0, cdBase: 99, skill: dmgSkill('扫射', 100, 'aoe_all') });
  const t2 = mk('E2', 'enemy', { speed: 9, baseMaxHp: 10000, hp: 10000, passives: [{ id: 'hardBone', name: '硬骨', x: 20, y: 0 }] });
  run([aoe], [t2]);
  add('硬骨减单体 20%、不减 AOE', t1.hp === 9920 && t2.hp === 9900, `单体 ${t1.hp} / AOE ${t2.hp}`);
}

// 6. 震慑：下次行动攻击 -Y%（§2.6）
{
  const tank = mk('T', 'ally', { speed: 9, passives: [{ id: 'intimidate', name: '震慑', x: 0, y: 20 }] });
  const e = mk('E', 'enemy', { speed: 1, baseAtk: 100 });
  run([tank], [e], 2);
  add('震慑使攻击者下次行动攻击 -20%', tank.hp === 100000 - 100 - 80, String(tank.hp));
}

// 7. 净化：先进先出、灼烧算 1 个整叠（§3.4.5）
{
  const healer = mk('S', 'ally', {
    speed: 1,
    cd: 0,
    cdBase: 99,
    skill: { id: 'c', name: '抖毛', kind: 'cleanse', target: 'single', power: 0, count: 0, duration: 0, cleanse: 1 },
  });
  const victim = mk('V', 'ally', { speed: 9, slot: 2 });
  applyStatus(victim, { id: 'silence', value: 0, duration: 3 }, 'x');
  applyStatus(victim, { id: 'burn', value: 1, duration: 3, stacks: 3 }, 'x');
  applyStatus(victim, { id: 'atk_down', value: 20, duration: 3 }, 'x');
  for (const s of victim.statuses) s.fresh = false;
  run([healer, victim], [mk('E', 'enemy', { speed: 9 })]);
  const ids = victim.statuses.map((s) => s.id).join(',');
  add('净化先进先出、灼烧整叠算 1 个', ids === 'burn,atk_down', ids);
}

// 8. 20★ 溢出转治疗（§3.4.5）
{
  const healer = mk('S', 'ally', {
    speed: 1,
    cd: 0,
    cdBase: 99,
    skill: {
      id: 'c',
      name: '抖毛',
      kind: 'cleanse',
      target: 'single',
      power: 0,
      count: 0,
      duration: 0,
      cleanse: -1,
      overflowHealPct: NUM.OVERFLOW_HEAL_PCT,
    },
  });
  const victim = mk('V', 'ally', { speed: 9, slot: 2, hp: 50000 });
  applyStatus(victim, { id: 'silence', value: 0, duration: 3 }, 'x');
  applyStatus(victim, { id: 'atk_down', value: 20, duration: 3 }, 'x');
  for (const s of victim.statuses) s.fresh = false;
  run([healer, victim], [mk('E', 'enemy', { speed: 9 })]);
  add('20★ 溢出 2 个 → 治疗 2 × 4% 最大生命', victim.hp === 58000, String(victim.hp));
}

// 9. 治疗上限：溢出作废（§4.5）
{
  const healer = mk('H', 'ally', {
    speed: 1,
    slot: 2,
    baseAtk: 100,
    cd: 0,
    cdBase: 99,
    skill: { id: 'h', name: '治疗', kind: 'heal', target: 'single', power: 100, count: 1, duration: 0 },
  });
  const full = mk('F', 'ally', { speed: 9, slot: 1 });
  const r = run([full, healer], [mk('E', 'enemy', { speed: 9, baseAtk: 0 })]);
  add('满血治疗溢出作废', full.hp === 100000 && !r.log.some((x) => x.text.includes('治疗')), String(full.hp));
}

// 10. 降生命压低最大生命（§3.4.7）
{
  const u = mk('U', 'ally');
  applyStatus(u, { id: 'hp_down', value: 20, duration: 2 }, 'x');
  add('降生命 = 降低最大生命', maxHpOf(u) === 80000, String(maxHpOf(u)));
}

// 11. 拉条：阵营优先重排（§3.3 v2.4）
{
  const border = mk('B', 'ally', {
    speed: 1,
    cd: 0,
    cdBase: 99,
    skill: { id: 'p', name: '号令全队', kind: 'pull', target: 'single', power: 0, count: 0, duration: 1 },
  });
  const a2 = mk('A2', 'ally', { speed: 5 });
  const a3 = mk('A3', 'ally', { speed: 6 });
  const e1 = mk('E1', 'enemy', { speed: 2 });
  const e2 = mk('E2', 'enemy', { speed: 3 });
  const r = run([border, a2, a3], [e1, e2]);
  const order = r.log.map((x) => x.actor).join(',');
  add('拉条后我方未行动单位排到敌方之前', order === 'B,A2,A3,E1,E2', order);
}

// 12. 机警：不会被施加沉默（§2.6）
{
  const border = mk('B', 'ally', { speed: 1, passives: [{ id: 'alert', name: '机警', x: 0, y: 0 }] });
  const ctrl = mk('C', 'enemy', {
    speed: 9,
    cd: 0,
    cdBase: 99,
    skill: { id: 's', name: '封口', kind: 'silence', target: 'single', power: 0, count: 1, duration: 2 },
  });
  const r = run([border], [ctrl]);
  add('机警使沉默落空', r.log.some((x) => x.text.includes('落空')) && border.statuses.length === 0);
}

// 13. 盯住：普攻无视嘲讽（§2.6）
{
  const tabby = mk('T', 'ally', { speed: 1, baseAtk: 100, range: 'ranged', passives: [{ id: 'stare', name: '盯住', x: 0, y: 0 }] });
  const e1 = mk('E1', 'enemy', { speed: 9, row: 'back', slot: 2, baseMaxHp: 10000, hp: 10000 });
  const e2 = mk('E2', 'enemy', { speed: 9, row: 'front', slot: 1, baseMaxHp: 10000, hp: 10000 });
  applyStatus(e2, { id: 'taunt', value: 0, duration: 2 }, 'x');
  e2.statuses[0].fresh = false;
  run([tabby], [e1, e2]);
  add('盯住让普攻无视嘲讽', e1.hp === 9900 && e2.hp === 10000, `${e1.hp} / ${e2.hp}`);
}

// 14. 同名不叠加、刷新移到队尾（§3.4.7 / §3.4.5）
{
  const u = mk('U', 'ally');
  applyStatus(u, { id: 'silence', value: 0, duration: 2 }, 'x');
  applyStatus(u, { id: 'atk_down', value: 20, duration: 2 }, 'x');
  applyStatus(u, { id: 'silence', value: 0, duration: 3 }, 'y');
  const ids = u.statuses.map((s) => s.id).join(',');
  add('同名不叠加且刷新移到队尾', ids === 'atk_down,silence' && u.statuses[1].remaining === 3, ids);
}

// 15. 15 回合超时判负（§4.5）
{
  const r = run([mk('A', 'ally', { speed: 1 })], [mk('E', 'enemy', { speed: 9 })], NUM.MAX_ROUNDS);
  add('15 回合超时判负', r.timeout && !r.win && r.rounds === 15, `${r.rounds} 回合`);
}

// 16. 死亡立即移出战斗（§4.5）
{
  const a = mk('A', 'ally', { speed: 1, baseAtk: 100000 });
  const e = mk('E', 'enemy', { speed: 9, baseMaxHp: 1, hp: 1 });
  const r = run([a], [e]);
  add('死亡单位不再行动', !r.log.some((x) => x.actor === 'E') && r.win);
}

// 17. 控制干扰 demo 改写：敌方全体主动技能 CD +1（§3.1 v3.24）
{
  const a = mk('A', 'ally', { speed: 1, initEnemyCdPlus: 1 });
  const e = mk('E', 'enemy', { speed: 9, cdBase: NUM.CD_BASE });
  run([a], [e]);
  add('控制干扰：敌方 CD 3 → 4', e.cdBase === NUM.CD_BASE + 1, String(e.cdBase));
}

// 18. 削弱敌方 demo 改写：敌方全体最大生命 -X%（§3.1 v3.24）
{
  const a = mk('A', 'ally', { speed: 1, initEnemyMaxHpMinusPct: 20 });
  const e = mk('E', 'enemy', { speed: 9, baseMaxHp: 10000, hp: 10000 });
  run([a], [e]);
  add('削弱敌方：敌方最大生命 -20%', e.baseMaxHp === 8000, String(e.baseMaxHp));
}

// 19. 增益强化 demo 改写：攻击最高的友军伤害 +X%（§3.1 v3.24）
{
  const buffer = mk('B', 'ally', { speed: 1, baseAtk: 10, initAllyTopDmgBonusPct: 30 });
  const top = mk('T', 'ally', { speed: 2, baseAtk: 200 });
  run([buffer, top], [mk('E', 'enemy', { speed: 9, baseAtk: 0 })]);
  add('增益强化：落在攻击最高的友军', top.dmgBonusPct === 30 && buffer.dmgBonusPct === 0, `${top.dmgBonusPct}`);
}

// 20. 边牧 10★ 拉条持续 2 回合：下回合开始时再重排一次（§3.5 v3.24）
{
  const border = mk('B', 'ally', {
    speed: 1,
    cd: 0,
    cdBase: 99,
    skill: { id: 'p', name: '号令全队', kind: 'pull', target: 'single', power: 0, count: 0, duration: 2 },
  });
  const a2 = mk('A2', 'ally', { speed: 5 });
  const e1 = mk('E1', 'enemy', { speed: 2 });
  const r = run([border, a2], [e1], 2);
  const round2 = r.log.filter((x) => x.round === 2).map((x) => x.actor).join(',');
  add('拉条持续 2 回合 → 第 2 回合仍我方先手', round2 === 'B,A2,E1', round2);
}

// 21. 溢出规则：前排未全灭时近战不打到后排（§4.3 溢出时）
{
  const a = mk('A', 'ally', { speed: 1, baseAtk: 100, range: 'melee', basicCount: 2 });
  const e1 = mk('E1', 'enemy', { speed: 9, row: 'front', slot: 1, baseMaxHp: 10000, hp: 10000 });
  const e2 = mk('E2', 'enemy', { speed: 9, row: 'back', slot: 3, baseMaxHp: 10000, hp: 10000 });
  run([a], [e1, e2]);
  add('前排未全灭时近战 2 目标只命中前排 1 人', e1.hp === 9900 && e2.hp === 10000, `${e1.hp} / ${e2.hp}`);
}

// 22. 多段只出现在远程单位（§4.7 v3.26）
{
  const meleeMulti = Object.values(ENEMIES).filter((t) => t.range === 'melee' && (t.basicCount ?? 1) > 2);
  add('无近战多段模板', meleeMulti.length === 0, meleeMulti.map((t) => t.id).join(','));
}

// 23. 20 层编排全部符合 §4.7 硬约束
{
  const bad = STAGES.filter((s) => validateStage(s.units).length > 0);
  add('20 层编排全部合规', bad.length === 0, bad.map((s) => s.level).join(','));
}

// 24. AOE 后排命中 0 = 空放：行动与 CD 照扣、不造成伤害（§4.3 v3.27）
{
  const shooter = mk('E', 'enemy', { speed: 1, cd: 0, cdBase: NUM.CD_BASE, skill: dmgSkill('扫射后排', 100, 'aoe_back') });
  const f1 = mk('F1', 'ally', { speed: 9, row: 'front', slot: 1 });
  const f2 = mk('F2', 'ally', { speed: 9, row: 'front', slot: 2 });
  const r = run([f1, f2], [shooter]);
  add(
    'AOE 后排命中 0 → 空放且 CD 照扣',
    r.log.some((x) => x.text.includes('空放')) && f1.hp === 100000 && f2.hp === 100000 && shooter.cd === NUM.CD_BASE,
    `${f1.hp}/${f2.hp} cd=${shooter.cd}`,
  );
}

let failed = 0;
for (const [name, ok, detail] of checks) {
  if (!ok) failed += 1;
  console.log(`${ok ? '✔' : '✘'} ${name}${detail ? `  ——  ${detail}` : ''}`);
}
console.log(`\n${checks.length - failed}/${checks.length} 条规则通过`);
if (failed > 0) process.exit(1);

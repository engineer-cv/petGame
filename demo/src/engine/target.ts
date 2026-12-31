import { atkOf, statusOf } from './status.ts';
import type { SkillTarget, Unit } from './types.ts';

function alive(list: Unit[]): Unit[] {
  return list.filter((u) => u.alive);
}

function bySlot(list: Unit[]): Unit[] {
  return [...list].sort((a, b) => a.slot - b.slot);
}

/** §4.3 受击规则：近战打前排、远程打后排；该排全灭后才溢出到另一排 */
function singleOrder(actor: Unit, foes: Unit[]): Unit[] {
  const front = bySlot(alive(foes).filter((u) => u.row === 'front'));
  const back = bySlot(alive(foes).filter((u) => u.row === 'back'));
  if (actor.range === 'melee') return front.length > 0 ? front : back;
  return back.length > 0 ? back : front;
}

/** 目标选择阶段：命中数在此确定，不受嘲讽 / 援护影响（§4.3） */
export function selectDamageTargets(
  actor: Unit,
  foes: Unit[],
  target: SkillTarget,
  count: number,
): Unit[] {
  if (target === 'aoe_all') return bySlot(alive(foes));
  if (target === 'aoe_back') return bySlot(alive(foes).filter((u) => u.row === 'back'));
  return singleOrder(actor, foes).slice(0, Math.max(1, count));
}

/** §3.4.3 优先级链：嘲讽改指向 → 援护换承伤者（均只对单体生效） */
export function resolveTaker(
  selected: Unit,
  foes: Unit[],
  ignoreTauntGuard: boolean,
): Unit {
  if (ignoreTauntGuard) return selected;

  let taker = selected;
  const taunters = bySlot(alive(foes).filter((u) => statusOf(u, 'taunt')));
  if (taunters.length > 0) taker = taunters[0];

  const guards = bySlot(alive(foes).filter((u) => statusOf(u, 'guard')?.target === taker.uid));
  if (guards.length > 0) taker = guards[0];
  return taker;
}

/** §4.8 治疗：血量最低的友军（含自身），并列取槽位序号最小；按顺序取前 N 个 */
export function pickLowestHpAllies(team: Unit[]): Unit[] {
  return alive(team).sort((a, b) => a.hp - b.hp || a.slot - b.slot);
}

/** §4.8 护盾 / 援护 / 增益：攻击最高的友军（含自身），并列取槽位序号最小；按顺序取前 N 个 */
export function pickHighestAtkAllies(team: Unit[]): Unit[] {
  return alive(team).sort((a, b) => atkOf(b) - atkOf(a) || a.slot - b.slot);
}

/** §4.8 沉默：对方速度最快的单位，并列取槽位序号最小 */
export function pickFastest(foes: Unit[]): Unit | undefined {
  const list = alive(foes);
  if (list.length === 0) return undefined;
  return [...list].sort((a, b) => a.speed - b.speed || a.slot - b.slot)[0];
}

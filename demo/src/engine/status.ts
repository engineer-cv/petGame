import { NUM } from '../config/numbers.ts';
import type { StatusId, StatusInstance, StatusSpec, Unit } from './types.ts';

export function hasPassive(u: Unit, id: string): boolean {
  return u.passives.some((p) => p.id === id);
}

export function statusOf(u: Unit, id: StatusId): StatusInstance | undefined {
  return u.statuses.find((s) => s.id === id);
}

/** 最大生命：降生命状态压低，状态消失后恢复（§3.4.7） */
export function maxHpOf(u: Unit): number {
  const down = statusOf(u, 'hp_down')?.value ?? 0;
  return Math.max(1, Math.floor((u.baseMaxHp * (100 - down)) / 100));
}

/** 攻击力：降攻击状态 + 震慑（本次行动）+ 拉条期间的攻击加成 */
export function atkOf(u: Unit): number {
  const pct =
    100 - (statusOf(u, 'atk_down')?.value ?? 0) - u.currentAtkPenalty + u.atkBonusPct;
  return Math.max(0, Math.floor((u.baseAtk * Math.max(0, pct)) / 100));
}

/**
 * 施加状态。同名不可叠加：只刷新持续时间并移到队尾（§3.4.7 / §3.4.5）。
 * 灼烧叠加的是层数、不是状态实例；护盾与减益取较强值，不累加。
 */
export function applyStatus(
  u: Unit,
  spec: StatusSpec,
  source: string,
  opts: { burnCap?: number; guardTarget?: string } = {},
): boolean {
  if (spec.id === 'silence' && hasPassive(u, 'alert')) return false;

  const old = statusOf(u, spec.id);
  let stacks = 1;
  let value = spec.value;

  if (spec.id === 'burn') {
    const cap = opts.burnCap ?? NUM.BURN_CAP;
    stacks = Math.min(cap, (old?.stacks ?? 0) + (spec.stacks ?? 1));
    value = Math.max(old?.value ?? 0, spec.value);
  } else if (old) {
    value = Math.max(old.value, spec.value);
  }

  if (old) u.statuses.splice(u.statuses.indexOf(old), 1);
  u.statuses.push({
    id: spec.id,
    source,
    remaining: Math.max(old?.remaining ?? 0, spec.duration),
    stacks,
    value,
    target: opts.guardTarget,
    fresh: true,
  });
  return true;
}

/** 持有者行动结束后：数值 / 控制类 -1，施加当次不递减（§3.4.4） */
export function tickAfterAction(u: Unit): void {
  for (const s of u.statuses) {
    if (s.fresh) {
      s.fresh = false;
      continue;
    }
    if (s.id === 'taunt' || s.id === 'guard' || s.id === 'shield') continue;
    s.remaining -= 1;
  }
  dropExpired(u);
}

/** 回合结束：防护类统一 -1（§3.4.3 / §3.4.4） */
export function tickAtRoundEnd(u: Unit): void {
  for (const s of u.statuses) {
    s.fresh = false;
    if (s.id === 'taunt' || s.id === 'guard' || s.id === 'shield') s.remaining -= 1;
  }
  dropExpired(u);
}

function dropExpired(u: Unit): void {
  u.statuses = u.statuses.filter((s) => s.remaining > 0);
  const cap = maxHpOf(u);
  if (u.hp > cap) u.hp = cap;
}

/** 清除本回合已死亡单位遗留的援护指向 */
export function pruneStatuses(units: Unit[]): void {
  const alive = new Set(units.filter((u) => u.alive).map((u) => u.uid));
  for (const u of units) {
    if (!u.alive) continue;
    u.statuses = u.statuses.filter((s) => s.id !== 'guard' || (s.target && alive.has(s.target)));
  }
}

/**
 * 净化：单位内部先进先出，灼烧算 1 个整叠（§3.4.5）。返回实际清除数。
 */
export function cleanseUnit(u: Unit, count: number): number {
  const negatives = u.statuses.filter((s) => isNegative(s.id));
  const cleared = Math.min(count, negatives.length);
  for (const s of negatives.slice(0, cleared)) {
    u.statuses.splice(u.statuses.indexOf(s), 1);
  }
  return cleared;
}

function isNegative(id: StatusId): boolean {
  return id === 'silence' || id === 'burn' || id === 'atk_down' || id === 'hp_down';
}

import { NUM, decayFor } from '../config/numbers.ts';
import { rollTies } from './rng.ts';
import {
  applyStatus,
  atkOf,
  cleanseUnit,
  hasPassive,
  maxHpOf,
  pruneStatuses,
  statusOf,
  tickAfterAction,
  tickAtRoundEnd,
} from './status.ts';
import {
  pickFastest,
  pickHighestAtkAllies,
  pickLowestHpAllies,
  resolveTaker,
  selectDamageTargets,
} from './target.ts';
import type {
  BattleEvent,
  BattleInput,
  BattleLogEntry,
  BattleResult,
  FirstRoundAction,
  Side,
  StatusSpec,
  Unit,
  UnitSnap,
} from './types.ts';

interface PullState {
  side: Side | null;
  roundsLeft: number;
  atkBonusPct: number;
  sticky: boolean;
}

interface Ctx {
  all: Unit[];
  round: number;
  log: BattleLogEntry[];
  events: BattleEvent[];
  pending: Unit[];
  ties: Map<string, number>;
  pull: PullState;
  pullBonusApplied: number;
  pullBonusSide: Side | null;
  keys: { heal: boolean; silence: boolean; death: boolean };
  firstRound: FirstRoundAction[];
}

export function runBattle(input: BattleInput): BattleResult {
  const all = [...input.allies, ...input.enemies];
  const ctx: Ctx = {
    all,
    round: 0,
    log: [],
    events: [],
    pending: [],
    ties: rollTies(
      all.map((u) => u.uid),
      input.seed,
    ),
    pull: { side: null, roundsLeft: 0, atkBonusPct: 0, sticky: false },
    pullBonusApplied: 0,
    pullBonusSide: null,
    keys: { heal: false, silence: false, death: false },
    firstRound: [],
  };

  applyInitEffects(input.allies, input.enemies);
  const initial = snapAll(all);

  let timeout = false;
  let round = 0;
  while (round < input.maxRounds) {
    round += 1;
    ctx.round = round;
    if (ended(input.allies, input.enemies)) break;

    clearPullBonus(ctx);
    if (ctx.pull.side && ctx.pull.roundsLeft > 0) applyPullBonus(ctx);
    ctx.pending = buildOrder(ctx, input.allies, input.enemies);
    emit(ctx, { type: 'round', round, order: ctx.pending.map((u) => u.uid) });

    while (ctx.pending.length > 0) {
      const actor = ctx.pending.shift()!;
      if (!actor.alive) {
        emit(ctx, { type: 'skip', round, uid: actor.uid });
        continue;
      }
      act(ctx, actor, teamOf(actor, input.allies, input.enemies), foesOf(actor, input.allies, input.enemies));
      pruneStatuses(ctx.all);
      emit(ctx, { type: 'sync', round, units: snapAll(all) });
      if (ended(input.allies, input.enemies)) break;
    }

    for (const u of all) if (u.alive) tickAtRoundEnd(u);
    clearPullBonus(ctx);
    if (ctx.pull.side) {
      ctx.pull.roundsLeft -= 1;
      if (ctx.pull.roundsLeft <= 0) ctx.pull = { side: null, roundsLeft: 0, atkBonusPct: 0, sticky: false };
    }
    emit(ctx, { type: 'sync', round, units: snapAll(all) });
    if (ended(input.allies, input.enemies)) break;
  }

  if (!ended(input.allies, input.enemies)) timeout = true;

  const allyAlive = input.allies.filter((u) => u.alive).length;
  const enemyAlive = input.enemies.filter((u) => u.alive).length;
  const win = enemyAlive === 0 && allyAlive > 0;
  emit(ctx, { type: 'end', round, win, timeout });
  return {
    win,
    timeout,
    rounds: round,
    log: ctx.log,
    survivors: { ally: allyAlive, enemy: enemyAlive },
    digest: digestOf(ctx.log),
    firstRound: ctx.firstRound,
    events: ctx.events,
    eventDigest: digestOfEvents(ctx.events),
    initial,
    final: snapAll(all),
  };
}

// ───────────────────────── 初始化（§3.1 demo 改写的三条常驻参数） ─────────────────────────

function applyInitEffects(allies: Unit[], enemies: Unit[]): void {
  const cdPlus = sum(allies, (u) => u.initEnemyCdPlus);
  const hpMinus = sum(allies, (u) => u.initEnemyMaxHpMinusPct);
  const topBonus = sum(allies, (u) => u.initAllyTopDmgBonusPct);

  for (const e of enemies) {
    e.cdBase += cdPlus;
    if (hpMinus > 0) {
      e.baseMaxHp = Math.max(1, Math.floor((e.baseMaxHp * (100 - hpMinus)) / 100));
      e.hp = Math.min(e.hp, e.baseMaxHp);
    }
  }
  if (topBonus > 0) {
    const top = pickHighestAtkAllies(allies)[0];
    if (top) top.dmgBonusPct += topBonus;
  }
}

function sum(list: Unit[], f: (u: Unit) => number): number {
  return list.reduce((acc, u) => acc + f(u), 0);
}

// ───────────────────────── 排序与拉条 ─────────────────────────

function buildOrder(ctx: Ctx, allies: Unit[], enemies: Unit[]): Unit[] {
  const base = [...allies, ...enemies].filter((u) => u.alive);
  return resort(ctx, base);
}

function resort(ctx: Ctx, list: Unit[]): Unit[] {
  const bySpeed = (a: Unit, b: Unit) =>
    a.speed - b.speed || (ctx.ties.get(a.uid) ?? 0) - (ctx.ties.get(b.uid) ?? 0);
  const sorted = [...list].sort(bySpeed);
  if (!ctx.pull.side) return sorted;
  const first = sorted.filter((u) => u.side === ctx.pull.side);
  const rest = sorted.filter((u) => u.side !== ctx.pull.side);
  return [...first, ...rest];
}

function applyPullBonus(ctx: Ctx): void {
  if (!ctx.pull.side || ctx.pull.atkBonusPct <= 0) return;
  for (const u of ctx.all) {
    if (u.alive && u.side === ctx.pull.side) u.atkBonusPct += ctx.pull.atkBonusPct;
  }
  ctx.pullBonusApplied = ctx.pull.atkBonusPct;
  ctx.pullBonusSide = ctx.pull.side;
}

function clearPullBonus(ctx: Ctx): void {
  if (ctx.pullBonusApplied === 0 || !ctx.pullBonusSide) return;
  for (const u of ctx.all) {
    if (u.side === ctx.pullBonusSide) u.atkBonusPct -= ctx.pullBonusApplied;
  }
  ctx.pullBonusApplied = 0;
  ctx.pullBonusSide = null;
}

// ───────────────────────── 行动 ─────────────────────────

function act(ctx: Ctx, actor: Unit, team: Unit[], foes: Unit[]): void {
  actor.acted = true;
  actor.currentAtkPenalty = actor.nextAtkPenalty;
  actor.nextAtkPenalty = 0;
  const from = ctx.log.length;

  // 事件流：出手单位 + 本次是否释放主动（CD 在行动开始时递减，cd ≤ 1 即释放）
  const silenced = statusOf(actor, 'silence') !== undefined;
  const willCast = actor.cd <= 1 && !silenced;
  emit(ctx, {
    type: 'act',
    round: ctx.round,
    uid: actor.uid,
    cast: willCast,
    label: willCast ? actor.skill.name : '普攻',
    queue: ctx.pending.map((u) => u.uid),
  });

  if (hasPassive(actor, 'warmth')) {
    const target = pickLowestHpAllies(team)[0];
    if (target) heal(ctx, actor, target, Math.floor((maxHpOf(target) * passiveOf(actor, 'warmth').x) / 100), '余温');
  }

  // CD 在行动开始时递减：基准 3 → 第 1/4/7/10/13 回合释放，15 回合最多 5 次（§3.2）
  if (actor.cd > 0) actor.cd -= 1;
  const cast = actor.cd === 0 && !silenced;
  if (cast) {
    castSkill(ctx, actor, team, foes);
    actor.cd = actor.cdBase;
  } else {
    basicAttack(ctx, actor, foes);
  }

  settleBurn(ctx, actor);
  tickAfterAction(actor);
  actor.currentAtkPenalty = 0;

  if (ctx.round === 1) ctx.firstRound.push({ uid: actor.uid, cast, cd: actor.cd });

  // §4.6 战报最小信息集：每条行动带技能 CD 剩余回合
  for (let i = from; i < ctx.log.length; i++) {
    ctx.log[i].text += ` · CD ${actor.cd}`;
  }
}

function castSkill(ctx: Ctx, actor: Unit, team: Unit[], foes: Unit[]): void {
  const s = actor.skill;
  switch (s.kind) {
    case 'damage':
      strike(ctx, actor, foes, s.power, s.count, s.target, s.applies ?? [], true, s.name);
      break;
    case 'heal': {
      const amount = scaled(atkOf(actor), s.power, actor.healPowerPct);
      for (const t of pickLowestHpAllies(team).slice(0, s.count)) heal(ctx, actor, t, amount, s.name);
      break;
    }
    case 'shield': {
      const amount = scaled(atkOf(actor), s.power, actor.shieldPowerPct);
      for (const t of pickHighestAtkAllies(team).slice(0, s.count)) {
        applyStatus(t, { id: 'shield', value: amount, duration: s.duration }, actor.uid);
        note(ctx, actor, `「${s.name}」→ ${t.name} 护盾 ${amount}`);
        emit(ctx, {
          type: 'shield',
          round: ctx.round,
          source: actor.uid,
          target: t.uid,
          label: s.name,
          amount,
          unit: snapOf(t),
        });
      }
      break;
    }
    case 'taunt':
      applyStatus(actor, { id: 'taunt', value: 0, duration: s.duration }, actor.uid);
      note(ctx, actor, `「${s.name}」嘲讽 ${s.duration} 回合`);
      emit(ctx, {
        type: 'status',
        round: ctx.round,
        source: actor.uid,
        target: actor.uid,
        id: 'taunt',
        applied: true,
        unit: snapOf(actor),
      });
      break;
    case 'guard': {
      const t = pickHighestAtkAllies(team).slice(0, s.count)[0];
      if (!t) break;
      applyStatus(actor, { id: 'guard', value: 0, duration: s.duration }, actor.uid, {
        guardTarget: t.uid,
      });
      note(ctx, actor, `「${s.name}」援护 ${t.name} ${s.duration} 回合`);
      emit(ctx, {
        type: 'status',
        round: ctx.round,
        source: actor.uid,
        target: actor.uid,
        id: 'guard',
        applied: true,
        guardTarget: t.uid,
        unit: snapOf(actor),
      });
      break;
    }
    case 'cleanse': {
      const clearAll = s.cleanse === -1;
      // 20★「清除全部」的溢出按名义数量 4 计（§3.4.5 残留等价档：挂满 4 种时 15★ = 20★）
      const nominal = (clearAll ? NUM.CLEANSE_ALL_NOMINAL : (s.cleanse ?? 1)) + actor.cleanseCount;
      for (const t of team.filter((u) => u.alive)) {
        const cleared = cleanseUnit(t, clearAll ? 99 : nominal);
        const overflow = Math.max(0, nominal - cleared);
        if (cleared > 0) {
          note(ctx, actor, `「${s.name}」→ ${t.name} 清除 ${cleared} 个`);
          emit(ctx, {
            type: 'cleanse',
            round: ctx.round,
            source: actor.uid,
            target: t.uid,
            cleared,
            unit: snapOf(t),
          });
        }
        if (s.overflowHealPct && overflow > 0) {
          heal(ctx, actor, t, Math.floor((maxHpOf(t) * s.overflowHealPct * overflow) / 100), '溢出转治疗');
        }
      }
      break;
    }
    case 'silence': {
      const t = pickFastest(foes);
      if (!t) break;
      const applied = applyStatus(t, { id: 'silence', value: 0, duration: s.duration }, actor.uid);
      note(ctx, actor, `「${s.name}」→ ${t.name} ${applied ? '沉默' : '沉默落空（机警）'}`, !ctx.keys.silence);
      ctx.keys.silence = true;
      emit(ctx, {
        type: 'status',
        round: ctx.round,
        source: actor.uid,
        target: t.uid,
        id: 'silence',
        applied,
        unit: snapOf(t),
      });
      break;
    }
    case 'pull':
      applyPull(ctx, actor, s);
      break;
  }
}

function applyPull(ctx: Ctx, actor: Unit, s: Unit['skill']): void {
  if (ctx.pull.side && ctx.pull.side !== actor.side && ctx.pull.sticky) {
    note(ctx, actor, `「${s.name}」被先释放的拉条覆盖失败`);
    emit(ctx, { type: 'miss', round: ctx.round, source: actor.uid, label: s.name });
    return;
  }
  ctx.pull = {
    side: actor.side,
    roundsLeft: s.duration,
    atkBonusPct: s.power + actor.pullBonusPct,
    sticky: actor.awakenTier >= 1,
  };
  clearPullBonus(ctx);
  applyPullBonus(ctx);
  ctx.pending = resort(ctx, ctx.pending.filter((u) => u.alive));
  note(ctx, actor, `「${s.name}」拉条，剩余 ${ctx.pending.length} 个单位重排`);
  emit(ctx, {
    type: 'pull',
    round: ctx.round,
    source: actor.uid,
    side: actor.side,
    rounds: s.duration,
    order: ctx.pending.map((u) => u.uid),
  });
}

function basicAttack(ctx: Ctx, actor: Unit, foes: Unit[]): void {
  const ignore = hasPassive(actor, 'stare');
  strike(ctx, actor, foes, NUM.BASIC_POWER, actor.basicCount, 'single', [], false, '普攻', ignore);
}

// ───────────────────────── 伤害 ─────────────────────────

function strike(
  ctx: Ctx,
  actor: Unit,
  foes: Unit[],
  power: number,
  count: number,
  target: 'single' | 'aoe_back' | 'aoe_all',
  applies: StatusSpec[],
  isSkill: boolean,
  label: string,
  ignoreTauntGuard = false,
): void {
  const selected = selectDamageTargets(actor, foes, target, count);
  if (selected.length === 0) {
    note(ctx, actor, `「${label}」空放（无目标）`);
    emit(ctx, { type: 'miss', round: ctx.round, source: actor.uid, label });
    return;
  }

  const isSingle = target === 'single';
  const base = scaled(
    atkOf(actor),
    power,
    isSkill ? actor.skillPowerPct : actor.basicPowerPct,
  );
  const decay = decayFor(selected.length);
  let intimidatePct = 0;

  for (const sel of selected) {
    const taker = isSingle ? resolveTaker(sel, foes, ignoreTauntGuard) : sel;
    let dmg = Math.floor((base * decay) / 100);

    if (isSingle) {
      if (hasPassive(taker, 'hardBone')) {
        dmg = Math.floor((dmg * (100 - passiveOf(taker, 'hardBone').x)) / 100);
      }
      const taunt = statusOf(taker, 'taunt');
      if (taunt && taker.tauntDrPct > 0) {
        dmg = Math.floor((dmg * (100 - taker.tauntDrPct)) / 100);
      }
      if (hasPassive(taker, 'intimidate')) intimidatePct = passiveOf(taker, 'intimidate').y;
    }

    let bonus = actor.dmgBonusPct;
    if (isSkill && hasPassive(actor, 'finisher')) {
      const p = passiveOf(actor, 'finisher');
      if ((taker.hp * 100) / maxHpOf(taker) < p.x) bonus += p.y;
    }
    if (actor.enrage && (actor.hp * 100) / maxHpOf(actor) < actor.enrage.thresholdPct) {
      bonus += actor.enrage.bonusPct;
    }
    dmg = Math.floor((dmg * (100 + bonus)) / 100);
    dmg = Math.floor((dmg * (100 - taker.dmgReducePct)) / 100);

    const { dealt, absorbed, killed, overkill } = applyDamage(ctx, actor, taker, dmg);
    const parts = [`「${label}」→ ${taker.name} 伤害 ${dealt}`];
    if (killed) parts.push(`击杀（溢出 ${overkill}）`);
    const appliedFlags: boolean[] = [];
    for (const spec of applies) {
      const ok = applyStatus(taker, burnSpec(spec, actor), actor.uid, {
        burnCap: NUM.BURN_CAP + actor.burnCapBonus,
      });
      appliedFlags.push(ok);
      parts.push(`${spec.id}${ok ? '' : '落空'}`);
    }
    note(ctx, actor, parts.join('，'), killed && !ctx.keys.death);
    if (killed) ctx.keys.death = true;

    emit(ctx, {
      type: 'damage',
      round: ctx.round,
      source: actor.uid,
      target: taker.uid,
      label,
      skill: isSkill,
      dealt,
      absorbed,
      killed,
      overkill,
      unit: snapOf(taker),
    });
    applies.forEach((spec, i) => {
      emit(ctx, {
        type: 'status',
        round: ctx.round,
        source: actor.uid,
        target: taker.uid,
        id: spec.id,
        applied: appliedFlags[i],
        unit: snapOf(taker),
      });
    });
    if (killed) {
      emit(ctx, { type: 'death', round: ctx.round, uid: taker.uid, killer: actor.uid });
      gluttonHeal(ctx, actor);
    }
  }

  if (intimidatePct > 0) {
    actor.nextAtkPenalty = Math.max(actor.nextAtkPenalty, intimidatePct);
    emit(ctx, {
      type: 'mark',
      round: ctx.round,
      source: actor.uid,
      target: actor.uid,
      id: 'intimidate',
      value: intimidatePct,
    });
  }
}

function burnSpec(spec: StatusSpec, actor: Unit): StatusSpec {
  if (spec.id !== 'burn') return spec;
  const perStack = Math.floor((atkOf(actor) * (spec.value + actor.burnTickPct)) / 100);
  return { ...spec, value: perStack, stacks: (spec.stacks ?? 1) + actor.burnStacksBonus };
}

function applyDamage(
  ctx: Ctx,
  attacker: Unit,
  taker: Unit,
  dmg: number,
): { dealt: number; absorbed: number; killed: boolean; overkill: number } {
  let rest = dmg;
  let absorbed = 0;
  const shield = statusOf(taker, 'shield');
  if (shield && shield.value > 0) {
    absorbed = Math.min(shield.value, rest);
    shield.value -= absorbed;
    rest -= absorbed;
    if (shield.value <= 0) taker.statuses.splice(taker.statuses.indexOf(shield), 1);
  }
  const before = taker.hp;
  taker.hp -= rest;
  if (taker.hp > 0) return { dealt: dmg, absorbed, killed: false, overkill: 0 };

  taker.hp = 0;
  taker.alive = false;
  taker.statuses = [];
  attacker.kills += 1;
  return { dealt: dmg, absorbed, killed: true, overkill: rest - before };
}

/** 贪嘴：击杀后按最大生命回血（§2.6）。放在伤害 / 死亡事件之后发出，保证演出顺序与结算顺序一致 */
function gluttonHeal(ctx: Ctx, attacker: Unit): void {
  if (!hasPassive(attacker, 'glutton')) return;
  const p = passiveOf(attacker, 'glutton');
  heal(ctx, attacker, attacker, Math.floor((maxHpOf(attacker) * p.x) / 100), '贪嘴');
}

/** 灼烧按 AOE 结算：不吃硬骨 / 震慑 / 嘲讽 / 援护，不参与递减（§3.4.2） */
function settleBurn(ctx: Ctx, holder: Unit): void {
  const burn = statusOf(holder, 'burn');
  if (!burn || !holder.alive) return;
  const raw = burn.stacks * burn.value;
  const dmg = Math.floor((raw * (100 - holder.dmgReducePct)) / 100);
  const source = unitOf(ctx, burn.source);
  const { dealt, absorbed, killed, overkill } = applyDamage(ctx, source, holder, dmg);
  const suffix = killed ? `，击杀（溢出 ${overkill}）` : '';
  note(ctx, holder, `灼烧 ${burn.stacks} 层 → 伤害 ${dmg}${suffix}`, killed && !ctx.keys.death);
  if (killed) ctx.keys.death = true;
  emit(ctx, {
    type: 'burn',
    round: ctx.round,
    source: source.uid,
    target: holder.uid,
    stacks: burn.stacks,
    dealt,
    absorbed,
    killed,
    unit: snapOf(holder),
  });
  if (killed) {
    emit(ctx, { type: 'death', round: ctx.round, uid: holder.uid, killer: source.uid });
    gluttonHeal(ctx, source);
  }
}

function unitOf(ctx: Ctx, uid: string): Unit {
  return ctx.all.find((u) => u.uid === uid) ?? ctx.all[0];
}

// ───────────────────────── 治疗 ─────────────────────────

function heal(ctx: Ctx, actor: Unit, target: Unit, amount: number, label: string): void {
  let value = amount;
  if (hasPassive(actor, 'firstAid')) {
    const p = passiveOf(actor, 'firstAid');
    if ((target.hp * 100) / maxHpOf(target) < p.x) value = Math.floor((value * (100 + p.y)) / 100);
  }
  const cap = maxHpOf(target);
  const before = target.hp;
  target.hp = Math.min(cap, target.hp + value);
  if (target.hp > before) {
    note(ctx, actor, `「${label}」→ ${target.name} 治疗 ${target.hp - before}`, !ctx.keys.heal);
    ctx.keys.heal = true;
    emit(ctx, {
      type: 'heal',
      round: ctx.round,
      source: actor.uid,
      target: target.uid,
      label,
      amount: target.hp - before,
      unit: snapOf(target),
    });
  }
}

// ───────────────────────── 工具 ─────────────────────────

function scaled(atk: number, power: number, pct: number): number {
  return Math.floor((atk * power * (100 + pct)) / 10000);
}

function passiveOf(u: Unit, id: string) {
  return u.passives.find((p) => p.id === id)!;
}

function teamOf(u: Unit, allies: Unit[], enemies: Unit[]): Unit[] {
  return u.side === 'ally' ? allies : enemies;
}

function foesOf(u: Unit, allies: Unit[], enemies: Unit[]): Unit[] {
  return u.side === 'ally' ? enemies : allies;
}

function ended(allies: Unit[], enemies: Unit[]): boolean {
  return !allies.some((u) => u.alive) || !enemies.some((u) => u.alive);
}

function note(ctx: Ctx, actor: Unit, text: string, key = false): void {
  ctx.log.push({ round: ctx.round, actor: actor.name, text, key });
}

function emit(ctx: Ctx, ev: BattleEvent): void {
  ctx.events.push(ev);
}

function snapOf(u: Unit): UnitSnap {
  return {
    uid: u.uid,
    hp: u.hp,
    maxHp: maxHpOf(u),
    alive: u.alive,
    cd: u.cd,
    // 死亡单位的状态无结算意义（§4.5 死亡立即移出战斗），快照不给播放器
    statuses: u.alive
      ? u.statuses.map((s) => ({ id: s.id, remaining: s.remaining, stacks: s.stacks, value: s.value }))
      : [],
  };
}

function snapAll(units: Unit[]): UnitSnap[] {
  return units.map(snapOf);
}

function digestOf(log: BattleLogEntry[]): string {
  let h = 2166136261;
  for (const e of log) {
    const s = `${e.round}|${e.actor}|${e.text}`;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
  }
  return (h >>> 0).toString(16);
}

export function digestOfEvents(events: BattleEvent[]): string {
  let h = 2166136261;
  const s = JSON.stringify(events);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

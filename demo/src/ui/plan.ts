// 演出时长规划（纯函数）：把事件流切成「一拍 = 一次出手」，并按 §4.1 的
// 「每回合 ≤ 2 秒、技能回合可略长」分配每拍时长。×1 / ×4 只改播放速度，
// 不改事件流内容与顺序（§12.1 第 5 条）。

import type { BattleEvent } from '../engine/types.ts';

export const ROUND_BUDGET_MS = 2000;
export const CAST_EXTRA_MS = 400;
export const BEAT_MIN_MS = 180;
export const BEAT_MAX_MS = 900;
/** 定时器漂移 + 重绘开销的余量：规划值必须留出这一段，实测才不越过预算 */
export const ROUND_DRIFT_MS = 80;
/** 战斗结束 → 结算之间的停顿，不计入回合预算 */
export const END_BEAT_MS = 600;

export interface Beat {
  index: number;
  round: number;
  events: BattleEvent[];
  /** ×1 档时长 */
  ms: number;
  fixed: boolean;
}

export function planBeats(events: BattleEvent[]): Beat[] {
  const beats: Beat[] = [];
  let cur: Beat | null = null;
  let banner: BattleEvent[] = [];

  for (const ev of events) {
    if (ev.type === 'round') {
      banner.push(ev);
      continue;
    }
    if (ev.type === 'end') {
      beats.push({ index: beats.length, round: ev.round, events: [ev], ms: END_BEAT_MS, fixed: true });
      continue;
    }
    if (ev.type === 'act') {
      cur = { index: beats.length, round: ev.round, events: [...banner, ev], ms: 0, fixed: false };
      banner = [];
      beats.push(cur);
      continue;
    }
    if (!cur) {
      cur = { index: beats.length, round: ev.round, events: [], ms: 0, fixed: false };
      beats.push(cur);
    }
    cur.events.push(ev);
  }

  const rounds = new Map<number, Beat[]>();
  for (const b of beats) {
    if (b.fixed) continue;
    const list = rounds.get(b.round) ?? [];
    list.push(b);
    rounds.set(b.round, list);
  }
  for (const list of rounds.values()) {
    const casts = list.filter((b) => b.events.some((e) => e.type === 'act' && e.cast)).length;
    const budget = ROUND_BUDGET_MS + (casts > 0 ? CAST_EXTRA_MS : 0);
    const per = Math.min(BEAT_MAX_MS, Math.max(BEAT_MIN_MS, Math.floor((budget - ROUND_DRIFT_MS) / list.length)));
    for (const b of list) b.ms = per;
  }
  return beats;
}

export interface RoundCost {
  round: number;
  beats: number;
  casts: number;
  budget: number;
  ms: number;
}

export function roundCosts(beats: Beat[]): RoundCost[] {
  const map = new Map<number, RoundCost>();
  for (const b of beats) {
    if (b.fixed) continue;
    const c = map.get(b.round) ?? {
      round: b.round,
      beats: 0,
      casts: 0,
      budget: ROUND_BUDGET_MS,
      ms: 0,
    };
    c.beats += 1;
    if (b.events.some((e) => e.type === 'act' && e.cast)) c.casts += 1;
    c.budget = ROUND_BUDGET_MS + (c.casts > 0 ? CAST_EXTRA_MS : 0);
    c.ms += b.ms;
    map.set(b.round, c);
  }
  return [...map.values()].sort((a, b) => a.round - b.round);
}

export function beatMs(beat: Beat, speed: 1 | 4): number {
  return Math.max(1, Math.round(beat.ms / speed));
}

// 演出播放器（§4.1 v3.31）：必播、不可跳过、只有 ×1 / ×4 两档、不做回放。
// 只消费引擎事件流、不参与结算；播完跑一次「演出 = 结算」一致性断言。
// 纯逻辑：由外部按帧调用 tick(dtMs) 推进（小游戏里由组件 update 驱动），因此可在 Node 里直接验证。

import { applyEvent, assertPlayback, createPlayback } from '../core/engine/replay';
import type { Playback } from '../core/engine/replay';
import type { BattleEvent, BattleResult, UnitSnap } from '../core/engine/types';
import { beatMs, planBeats, roundCosts } from '../core/plan';
import type { Beat } from '../core/plan';
import { STATUS_NAME } from '../ui/theme';

export type FloatClass = 'dmg-ally' | 'dmg-enemy' | 'heal' | 'shd' | 'txt';

export interface FloatItem {
  id: number;
  uid: string;
  text: string;
  cls: FloatClass;
  ageMs: number;
  lifeMs: number;
}

export interface OrderEntry {
  uid: string;
  state: 'done' | 'now' | 'todo';
}

export interface MeasuredRound {
  round: number;
  ms: number;
  budget: number;
}

export class PlaybackController {
  readonly result: BattleResult;
  playing = false;
  finished = false;
  speed: 1 | 4 = 1;

  banner = '';
  bannerCast = false;
  roundOrder: OrderEntry[] = [];
  floats: FloatItem[] = [];
  measured: MeasuredRound[] = [];
  assertion: string[] | null = null;

  private readonly beats: Beat[];
  private readonly budgets: Map<number, number>;
  private readonly allyUids: Set<string>;
  private readonly consumed: BattleEvent[] = [];
  private pb: Playback | null = null;
  private index = 0;
  private elapsed = 0;
  private roundClock = 0;
  private floatSeq = 0;

  constructor(result: BattleResult, allyUids: string[], speed: 1 | 4) {
    this.result = result;
    this.speed = speed;
    this.allyUids = new Set(allyUids);
    this.beats = planBeats(result.events);
    this.budgets = new Map(roundCosts(this.beats).map((c) => [c.round, c.budget]));
  }

  get totalEvents(): number {
    return this.result.events.length;
  }

  get consumedCount(): number {
    return this.consumed.length;
  }

  get round(): number {
    return this.pb?.round ?? 0;
  }

  get actor(): string | null {
    return this.pb?.actor ?? null;
  }

  get win(): boolean {
    return this.result.win;
  }

  get timeout(): boolean {
    return this.result.timeout;
  }

  /** 当前进度下的单位快照（播放中 / 播完后都可用） */
  units(): Map<string, UnitSnap> | null {
    return this.pb?.units ?? null;
  }

  worstRound(): MeasuredRound | null {
    return this.measured.reduce<MeasuredRound | null>((acc, m) => (!acc || m.ms > acc.ms ? m : acc), null);
  }

  start(): void {
    this.pb = createPlayback(this.result.initial);
    this.playing = true;
    this.finished = false;
    this.index = 0;
    this.elapsed = 0;
    this.roundClock = 0;
    this.consumed.length = 0;
    this.floats.length = 0;
    this.measured.length = 0;
    this.roundOrder = [];
    this.banner = '';
    this.bannerCast = false;
    this.assertion = null;
  }

  setSpeed(speed: 1 | 4): void {
    this.speed = speed;
  }

  tick(dtMs: number): void {
    if (!this.playing) {
      this.ageFloats(dtMs);
      return;
    }
    this.elapsed += dtMs;
    this.roundClock += dtMs;

    for (let guard = 0; guard < 64 && this.playing; guard += 1) {
      const beat = this.beats[this.index];
      if (!beat) {
        this.finish();
        break;
      }
      const wait = beatMs(beat, this.speed);
      if (this.elapsed < wait) break;
      this.elapsed -= wait;
      this.consume(beat);

      const next = this.beats[this.index + 1];
      const lastOfRound = !next || next.fixed || next.round !== beat.round;
      if (lastOfRound && !beat.fixed) {
        this.measured.push({
          round: beat.round,
          ms: Math.round(this.roundClock),
          budget: this.budgets.get(beat.round) ?? 0,
        });
        // 余下的时间已经属于下一回合的第一拍
        this.roundClock = this.elapsed;
      }
      this.index += 1;
      if (!next) this.finish();
    }

    this.ageFloats(dtMs);
  }

  private finish(): void {
    this.playing = false;
    this.finished = true;
    this.assertion = assertPlayback(this.result, this.consumed);
  }

  private consume(beat: Beat): void {
    for (const ev of beat.events) {
      this.consumed.push(ev);
      if (this.pb) applyEvent(this.pb, ev);
      this.trackOrder(ev);
      this.show(ev, beat);
    }
  }

  /** 事件 → 表现层（只画，不算） */
  private show(ev: BattleEvent, beat: Beat): void {
    switch (ev.type) {
      case 'round':
        this.banner = `第 ${ev.round} 回合`;
        this.bannerCast = false;
        break;
      case 'act':
        this.banner = ev.cast ? `「${ev.label}」` : '';
        this.bannerCast = ev.cast;
        break;
      case 'pull':
        this.banner = `拉条：${ev.side === 'ally' ? '我方' : '敌方'}先手 ${ev.rounds} 回合`;
        this.bannerCast = true;
        break;
      case 'miss':
        this.pushFloat(ev.source, `${ev.label} 空放`, 'txt', beat);
        break;
      case 'damage':
        this.pushFloat(ev.target, `-${ev.dealt}`, this.sideOf(ev.source) === 'ally' ? 'dmg-ally' : 'dmg-enemy', beat);
        if (ev.absorbed > 0) this.pushFloat(ev.target, `护盾 -${ev.absorbed}`, 'shd', beat);
        break;
      case 'burn':
        this.pushFloat(ev.target, `灼烧 -${ev.dealt}`, this.sideOf(ev.source) === 'ally' ? 'dmg-ally' : 'dmg-enemy', beat);
        break;
      case 'heal':
        this.pushFloat(ev.target, `+${ev.amount}`, 'heal', beat);
        break;
      case 'shield':
        this.pushFloat(ev.target, `护盾 +${ev.amount}`, 'shd', beat);
        break;
      case 'status':
        this.pushFloat(ev.target, ev.applied ? STATUS_NAME[ev.id] : `${STATUS_NAME[ev.id]}落空`, 'txt', beat);
        break;
      case 'cleanse':
        this.pushFloat(ev.target, `净化 ×${ev.cleared}`, 'txt', beat);
        break;
      case 'mark':
        this.pushFloat(ev.target, `震慑 -${ev.value}%`, 'txt', beat);
        break;
      case 'death':
        this.pushFloat(ev.uid, '倒下', 'txt', beat);
        break;
      default:
        break;
    }
  }

  private sideOf(uid: string): 'ally' | 'enemy' {
    return this.allyUids.has(uid) ? 'ally' : 'enemy';
  }

  /** 顺序条状态：整回合序列由 round 事件给出，拉条按 pull 事件重排（§3.3） */
  private trackOrder(ev: BattleEvent): void {
    switch (ev.type) {
      case 'round':
        this.roundOrder = ev.order.map((uid) => ({ uid, state: 'todo' as const }));
        break;
      case 'act': {
        const queue = new Set(ev.queue);
        for (const e of this.roundOrder) {
          if (e.uid === ev.uid) e.state = 'now';
          else if (queue.has(e.uid)) e.state = 'todo';
          else e.state = 'done';
        }
        break;
      }
      case 'pull': {
        const pos = new Map(ev.order.map((uid, i) => [uid, i]));
        const rest = this.roundOrder.filter((e) => !pos.has(e.uid));
        const todo = this.roundOrder
          .filter((e) => pos.has(e.uid))
          .sort((a, b) => pos.get(a.uid)! - pos.get(b.uid)!);
        this.roundOrder = [...rest, ...todo];
        break;
      }
      case 'skip':
        for (const e of this.roundOrder) if (e.uid === ev.uid) e.state = 'done';
        break;
      case 'end':
        for (const e of this.roundOrder) if (e.state === 'now') e.state = 'done';
        break;
      default:
        break;
    }
  }

  private pushFloat(uid: string, text: string, cls: FloatClass, beat: Beat): void {
    this.floatSeq += 1;
    this.floats.push({
      id: this.floatSeq,
      uid,
      text,
      cls,
      ageMs: 0,
      lifeMs: Math.max(260, beatMs(beat, this.speed)),
    });
  }

  private ageFloats(dtMs: number): void {
    if (this.floats.length === 0) return;
    for (const f of this.floats) f.ageMs += dtMs;
    this.floats = this.floats.filter((f) => f.ageMs < f.lifeMs);
  }
}

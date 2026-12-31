// 演出播放器的状态机（纯函数、无 DOM）与「演出 = 结算」断言（§4.1 / §12.1 第 5 条）。
// 播放器只做一件事：把事件流里的快照覆盖到状态上，不做任何数值推算——
// 客户端不参与结算（§12.1），因此播放结果必然等于引擎输出。

import { digestOfEvents } from './battle.ts';
import type { BattleEvent, BattleResult, UnitSnap } from './types.ts';

export interface Playback {
  round: number;
  /** 本回合剩余出手队列（顺序条数据源） */
  order: string[];
  actor: string | null;
  units: Map<string, UnitSnap>;
  consumed: number;
  done: boolean;
  win: boolean;
  timeout: boolean;
}

export function createPlayback(initial: UnitSnap[]): Playback {
  return {
    round: 0,
    order: [],
    actor: null,
    units: new Map(initial.map((u) => [u.uid, u])),
    consumed: 0,
    done: false,
    win: false,
    timeout: false,
  };
}

export function applyEvent(pb: Playback, ev: BattleEvent): void {
  pb.consumed += 1;
  switch (ev.type) {
    case 'round':
      pb.round = ev.round;
      pb.order = [...ev.order];
      pb.actor = null;
      break;
    case 'skip':
      pb.order = pb.order.filter((uid) => uid !== ev.uid);
      break;
    case 'act':
      pb.actor = ev.uid;
      pb.order = [...ev.queue];
      break;
    case 'pull':
      pb.order = [...ev.order];
      break;
    case 'damage':
    case 'burn':
    case 'heal':
    case 'shield':
    case 'status':
    case 'cleanse':
      pb.units.set(ev.unit.uid, ev.unit);
      break;
    case 'sync':
      for (const u of ev.units) pb.units.set(u.uid, u);
      break;
    case 'end':
      pb.done = true;
      pb.win = ev.win;
      pb.timeout = ev.timeout;
      break;
    case 'death':
    case 'mark':
    case 'miss':
      break;
  }
}

export function replay(initial: UnitSnap[], events: BattleEvent[]): Playback {
  const pb = createPlayback(initial);
  for (const ev of events) applyEvent(pb, ev);
  return pb;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * 把播放器消费的事件流与引擎输出逐条比对。
 * consumed = 播放器实际消费的事件序列（UI 里由播放器逐条喂进来）。
 * 返回不一致项；空数组 = 演出与结算完全一致。
 */
export function assertPlayback(result: BattleResult, consumed: BattleEvent[]): string[] {
  const bad: string[] = [];
  const at = (i: number): string => `事件 #${i}(${consumed[i]?.type ?? '缺'})`;

  if (consumed.length !== result.events.length) {
    bad.push(`消费条数 ${consumed.length} ≠ 引擎输出 ${result.events.length}`);
  }
  if (digestOfEvents(consumed) !== result.eventDigest) {
    bad.push(`事件流哈希不一致：消费 ${digestOfEvents(consumed)} ≠ 引擎 ${result.eventDigest}`);
  }

  const pb = createPlayback(result.initial);
  let lastKilling: { target: string; killed: boolean } | null = null;

  for (let i = 0; i < consumed.length; i++) {
    const ev = consumed[i];
    const prev = (uid: string): UnitSnap | undefined => pb.units.get(uid);

    switch (ev.type) {
      case 'round':
        if (ev.round !== pb.round + 1) bad.push(`${at(i)} 回合号 ${ev.round} 不连续（上一回合 ${pb.round}）`);
        break;

      case 'act': {
        const expected = pb.order[0];
        if (ev.uid !== expected) bad.push(`${at(i)} 出手单位 ${ev.uid} ≠ 队列首 ${expected ?? '空'}`);
        if (ev.queue.includes(ev.uid)) bad.push(`${at(i)} 出手单位 ${ev.uid} 仍留在自己的队列里`);
        if (ev.round !== pb.round) bad.push(`${at(i)} 回合号 ${ev.round} ≠ 当前回合 ${pb.round}`);
        break;
      }

      case 'damage':
      case 'burn': {
        const before = prev(ev.target);
        if (!before) {
          bad.push(`${at(i)} 目标 ${ev.target} 无前置快照`);
          break;
        }
        const rest = ev.dealt - ev.absorbed;
        const expectHp = Math.max(0, before.hp - rest);
        if (ev.unit.hp !== expectHp) {
          bad.push(`${at(i)} 生命 ${ev.unit.hp} ≠ ${before.hp} − ${rest}（下限 0）`);
        }
        if (ev.unit.hp < 0) bad.push(`${at(i)} 生命为负 ${ev.unit.hp}`);
        if (ev.killed !== (ev.unit.hp === 0)) bad.push(`${at(i)} 击杀标记 ${ev.killed} 与生命 ${ev.unit.hp} 不符`);
        if (ev.killed && ev.type === 'damage') {
          const expectOverkill = Math.max(0, rest - before.hp);
          if (ev.overkill !== expectOverkill) {
            bad.push(`${at(i)} 溢出 ${ev.overkill} ≠ ${expectOverkill}`);
          }
        }
        lastKilling = { target: ev.target, killed: ev.killed };
        break;
      }

      case 'heal': {
        const before = prev(ev.target);
        if (!before) {
          bad.push(`${at(i)} 目标 ${ev.target} 无前置快照`);
          break;
        }
        if (ev.unit.hp - before.hp !== ev.amount) {
          bad.push(`${at(i)} 回血 ${ev.unit.hp - before.hp} ≠ 治疗量 ${ev.amount}`);
        }
        if (ev.unit.hp > ev.unit.maxHp) bad.push(`${at(i)} 生命 ${ev.unit.hp} 超过上限 ${ev.unit.maxHp}`);
        break;
      }

      case 'death':
        if (!lastKilling || !lastKilling.killed || lastKilling.target !== ev.uid) {
          bad.push(`${at(i)} 死亡 ${ev.uid} 之前没有对应的击杀事件`);
        }
        lastKilling = null;
        break;

      case 'end':
        if (ev.win !== result.win) bad.push(`${at(i)} 胜负 ${ev.win} ≠ 引擎 ${result.win}`);
        if (ev.timeout !== result.timeout) bad.push(`${at(i)} 超时 ${ev.timeout} ≠ 引擎 ${result.timeout}`);
        if (ev.round !== result.rounds) bad.push(`${at(i)} 回合数 ${ev.round} ≠ 引擎 ${result.rounds}`);
        break;

      default:
        break;
    }

    applyEvent(pb, ev);

    // 每回合最后一条必须是回合末 sync（§3.4.3 防护类状态在回合末递减）
    const next = consumed[i + 1];
    if ((!next || next.type === 'round' || next.type === 'end') && ev.type !== 'sync' && ev.type !== 'end') {
      bad.push(`${at(i)} 回合收尾事件是 ${ev.type}，应为 sync`);
    }
  }

  if (!pb.done) bad.push('事件流播完仍未收到 end 事件');
  if (pb.round !== result.rounds) bad.push(`播放回合数 ${pb.round} ≠ 引擎 ${result.rounds}`);

  for (const f of result.final) {
    const got = pb.units.get(f.uid);
    if (!got) {
      bad.push(`最终状态缺少单位 ${f.uid}`);
      continue;
    }
    if (!same(got, f)) bad.push(`单位 ${f.uid} 最终状态不一致：播放 ${JSON.stringify(got)} ≠ 引擎 ${JSON.stringify(f)}`);
  }

  return bad;
}

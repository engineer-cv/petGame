// 失败战报数据（§4.6 只保留失败战报 / §5.3 只给方向不给答案）。
// 行数据全部由引擎事件流推导：客户端不参与结算，也不从日志文本里反推数值。

import { STATUS_NAME } from '../ui/theme';
import type { BattleResult, Side, Unit } from '../core/engine/types';

export interface ReportRow {
  round: number;
  actor: string;
  side: Side;
  /** 做了什么（含数值） */
  text: string;
  /** 行动结束后的技能 CD 剩余回合；拿不到时为 null（界面显示 —） */
  cd: number | null;
  key: boolean;
}

export interface ReportKey {
  round: number;
  tag: string;
}

export interface ReportData {
  rows: ReportRow[];
  keys: ReportKey[];
  reasons: string[];
  rounds: number;
  timeout: boolean;
  enemyLeft: number;
}

interface Hit {
  kind: 'dmg' | 'heal' | 'shd';
  name: string;
  value: number;
  absorbed: number;
  overkill: number;
}

interface Draft {
  round: number;
  uid: string;
  head: string;
  hits: Hit[];
  notes: string[];
  key: boolean;
}

export function buildReport(result: BattleResult, units: Unit[]): ReportData {
  const byUid = new Map(units.map((u) => [u.uid, u]));
  const nameOf = (uid: string): string => byUid.get(uid)?.name ?? uid;
  const sideOf = (uid: string): Side => byUid.get(uid)?.side ?? 'enemy';

  /** 每回合结束时的 CD 快照（sync 事件） */
  const cdAt = new Map<number, Map<string, number>>();
  for (const ev of result.events) {
    if (ev.type !== 'sync') continue;
    const m = new Map<string, number>();
    for (const s of ev.units) m.set(s.uid, s.cd);
    cdAt.set(ev.round, m);
  }

  const rows: ReportRow[] = [];
  const keys: ReportKey[] = [];
  const tagged = new Set<string>();
  let cur: Draft | null = null;
  let enemyHeal = 0;
  let firstAllyDown = 0;

  const flush = (): void => {
    if (!cur) return;
    rows.push({
      round: cur.round,
      actor: nameOf(cur.uid),
      side: sideOf(cur.uid),
      text: compose(cur),
      cd: cdAt.get(cur.round)?.get(cur.uid) ?? null,
      key: cur.key,
    });
    cur = null;
  };
  const open = (round: number, uid: string, head: string): Draft => {
    flush();
    cur = { round, uid, head, hits: [], notes: [], key: false };
    return cur;
  };
  const rowFor = (round: number, uid: string, head: string): Draft =>
    cur && cur.round === round && cur.uid === uid ? cur : open(round, uid, head);
  const mark = (round: number, tag: string): void => {
    if (tagged.has(tag)) return;
    tagged.add(tag);
    keys.push({ round, tag });
    if (cur) cur.key = true;
  };

  for (const ev of result.events) {
    switch (ev.type) {
      case 'round':
        flush();
        break;
      case 'skip':
        open(ev.round, ev.uid, '未出手');
        flush();
        break;
      case 'act':
        open(ev.round, ev.uid, ev.cast ? `「${ev.label}」` : '普攻');
        break;
      case 'damage':
      case 'burn': {
        const row = rowFor(ev.round, ev.source, ev.type === 'burn' ? '灼烧' : ev.skill ? ev.label : '普攻');
        row.hits.push({
          kind: 'dmg',
          name: nameOf(ev.target),
          value: ev.dealt,
          absorbed: ev.absorbed,
          overkill: ev.type === 'damage' ? ev.overkill : 0,
        });
        if (ev.killed) mark(ev.round, '第一次致命伤害');
        break;
      }
      case 'heal': {
        const row = rowFor(ev.round, ev.source, `「${ev.label}」`);
        row.hits.push({ kind: 'heal', name: nameOf(ev.target), value: ev.amount, absorbed: 0, overkill: 0 });
        if (sideOf(ev.source) === 'enemy') enemyHeal += ev.amount;
        mark(ev.round, '首次治疗');
        break;
      }
      case 'shield':
        rowFor(ev.round, ev.source, `「${ev.label}」`).hits.push({
          kind: 'shd',
          name: nameOf(ev.target),
          value: ev.amount,
          absorbed: 0,
          overkill: 0,
        });
        break;
      case 'status': {
        const row = rowFor(ev.round, ev.source, '普攻');
        const base = STATUS_NAME[ev.id];
        row.notes.push(ev.applied ? (ev.id === 'burn' ? `${base} ${ev.unit.statuses.find((s) => s.id === 'burn')?.stacks ?? 1} 层` : base) : `${base}落空`);
        if (ev.applied && ev.id === 'silence') mark(ev.round, '首次打断');
        break;
      }
      case 'cleanse':
        rowFor(ev.round, ev.source, '净化').notes.push(`清除 ×${ev.cleared}`);
        break;
      case 'mark':
        rowFor(ev.round, ev.source, '普攻').notes.push(`震慑 -${ev.value}%`);
        break;
      case 'miss':
        rowFor(ev.round, ev.source, `「${ev.label}」`).notes.push('空放');
        break;
      case 'pull':
        rowFor(ev.round, ev.source, '拉条').notes.push(`先手 ${ev.rounds} 回合`);
        break;
      case 'death': {
        const row = rowFor(ev.round, ev.killer, '普攻');
        row.notes.push(`击倒 ${nameOf(ev.uid)}`);
        if (sideOf(ev.uid) === 'ally' && firstAllyDown === 0) firstAllyDown = ev.round;
        mark(ev.round, '击杀回合');
        break;
      }
      default:
        break;
    }
  }
  flush();

  const reasons: string[] = result.timeout
    ? [
        `${result.rounds} 回合内没能清场，敌方还剩 ${result.survivors.enemy} 个单位`,
        '方向：输出够不够、敌方治疗有没有拖住节奏、敌方生命是不是太高',
      ]
    : [`第 ${result.rounds} 回合我方全灭`, '方向：承伤分配（站位）、治疗量、嘲讽 / 援护覆盖、有没有被沉默打断'];
  if (enemyHeal > 0) reasons.push(`敌方治疗累计 ${enemyHeal}，输出没能在治疗窗口内打出击杀`);
  if (firstAllyDown > 0) reasons.push(`我方第 ${firstAllyDown} 回合开始减员，承伤顺序可能需要调整`);

  return {
    rows,
    keys,
    reasons,
    rounds: result.rounds,
    timeout: result.timeout,
    enemyLeft: result.survivors.enemy,
  };
}

/** 一行 = 回合 · 谁 · 做了什么（含数值）；同数值的多个目标合并成「N 人 各 X」 */
function compose(d: Draft): string {
  const out: string[] = [d.head];
  const groups = new Map<string, Hit[]>();
  for (const h of d.hits) {
    const id = `${h.kind}:${h.value}`;
    const list = groups.get(id) ?? [];
    list.push(h);
    groups.set(id, list);
  }
  for (const list of groups.values()) {
    const first = list[0];
    const sign = first.kind === 'dmg' ? '-' : '+';
    const word = first.kind === 'dmg' ? '' : first.kind === 'heal' ? '治疗 ' : '护盾 ';
    if (list.length >= 2) out.push(`→ ${word}${list.length} 人 各 ${sign}${first.value}`);
    else out.push(`→ ${word}${first.name} ${sign}${first.value}`);
    const absorbed = list.reduce((s, h) => s + h.absorbed, 0);
    if (absorbed > 0) out.push(`盾 -${absorbed}`);
    const overkill = list.reduce((s, h) => s + h.overkill, 0);
    if (overkill > 0) out.push(`溢出 ${overkill}`);
  }
  out.push(...d.notes);
  return out.join(' · ');
}

// 屏幕层公用的小工具：关卡摘要 / 单位描述 / 战报分页。

import { ENEMIES } from '../core/config/enemies';
import type { EnemyTemplate } from '../core/config/enemies';
import { PETS } from '../core/config/pets';
import type { PetId } from '../core/config/pets';
import { aoeCount } from '../core/config/stages';
import type { StageDef } from '../core/config/stages';
import type { Unit } from '../core/engine/types';
import { DIRECTION_NAME, TAG_NAME } from '../ui/theme';
import type { ReportRow } from '../battle/report';
import { textWidth, wrapText } from '../ui/text';

export const SEGMENT_NAME = ['段一', '段二'] as const;

export function segmentOf(level: number): string {
  return SEGMENT_NAME[Math.min(1, Math.floor((level - 1) / 10))];
}

/** 敌方标签计数：{ 治疗: 1, 多段: 1, ... } */
export function tagCounts(stage: StageDef): Map<string, number> {
  const map = new Map<string, number>();
  for (const id of stage.units) {
    for (const t of ENEMIES[id].tags) map.set(t, (map.get(t) ?? 0) + 1);
  }
  return map;
}

export function stageChips(stage: StageDef): string[] {
  const out: string[] = [];
  for (const [tag, n] of tagCounts(stage)) out.push(n > 1 ? `${TAG_NAME[tag]} ×${n}` : TAG_NAME[tag]);
  const aoe = aoeCount(stage);
  if (aoe > 0) out.push(`AOE 后排 ×${aoe}`);
  return out;
}

export function stageSummary(stage: StageDef): string {
  const parts = [`敌方 ${stage.units.length} 只`];
  const aoe = aoeCount(stage);
  if (aoe > 0) parts.push(`AOE 后排 ×${aoe}`);
  const heal = tagCounts(stage).get('heal') ?? 0;
  if (heal > 0) parts.push(`治疗 ×${heal}`);
  return parts.join(' · ');
}

export function enemyMeta(t: EnemyTemplate): string {
  const tags = t.tags.map((x) => TAG_NAME[x]).join(' · ');
  return tags === '' ? `${t.skill.name} · ${t.range === 'melee' ? '近战' : '远程'}` : tags;
}

export function petFace(pet: PetId): string {
  return PETS[pet].name.slice(0, 2);
}

export function unitFace(u: Unit): string {
  return u.name.slice(0, 2);
}

/** 出手顺序条上的短名：敌方用标签（爆发 / 治疗…），我方用宠物名 */
export function shortName(u: Unit): string {
  if (u.side === 'enemy' && u.tags.length > 0) return TAG_NAME[u.tags[0]];
  return u.name.slice(0, 3);
}

export function directionLabel(d: string): string {
  return DIRECTION_NAME[d] ?? d;
}

/** 战报一页可用的行高预算（px） */
export const REPORT_BUDGET = 360;

/** 战报行文本折行后占用的高度（11px 正文 + 行距） */
export function reportRowHeight(row: ReportRow, width: number): number {
  const textW = width - 26 - 8 - 40 - 8;
  const lines = wrapText(`${row.actor} ${row.text}`, 11, textW);
  return Math.max(22, lines.length * 16 + 10);
}

/** 从 start 行开始，一页能放下的行数（至少 1 行） */
export function pageSize(rows: readonly ReportRow[], start: number, width: number, budget: number): number {
  let used = 0;
  let n = 0;
  for (let i = start; i < rows.length; i += 1) {
    const h = reportRowHeight(rows[i], width);
    if (used + h > budget && n > 0) break;
    used += h;
    n += 1;
  }
  return n;
}

export function textW(s: string, size: number, num = false): number {
  return textWidth(s, size, num);
}

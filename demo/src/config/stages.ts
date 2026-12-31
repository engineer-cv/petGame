import { ENEMIES, buildEnemy, validateStage } from './enemies.ts';
import type { EnemyTag, Unit } from '../engine/types.ts';

export interface StageDef {
  level: number;
  name: string;
  /** 敌方 5 个模板 id；近战自动站前排、远程自动站后排 */
  units: string[];
  /** 数值缩放（占位） */
  scale: number;
}

export const STAGES: StageDef[] = [
  { level: 1, name: '入门', units: ['tank_taunt', 'dps_burst', 'dps_ranged', 'dps_ranged', 'healer'], scale: 1 },
  { level: 2, name: '多段压制', units: ['tank_taunt', 'tank_guard', 'dps_multi', 'dps_ranged', 'dps_ranged'], scale: 1.05 },
  { level: 3, name: '双奶拖时间', units: ['tank_guard', 'dps_burst', 'dps_ranged', 'healer', 'healer'], scale: 1.1 },
  { level: 4, name: '封口', units: ['tank_taunt', 'dps_burst', 'ctrl', 'dps_ranged', 'healer'], scale: 1.15 },
  { level: 5, name: '架盾', units: ['tank_taunt', 'dps_burst', 'shielder', 'dps_ranged', 'dps_ranged'], scale: 1.2 },
  { level: 6, name: '狂暴', units: ['tank_taunt', 'dps_enrage', 'dps_ranged', 'dps_ranged', 'healer'], scale: 1.25 },
  { level: 7, name: '纵火', units: ['tank_guard', 'tank_guard', 'dps_multi', 'dps_burn', 'healer'], scale: 1.3 },
  { level: 8, name: '挫志', units: ['tank_taunt', 'dps_burst', 'dps_atkdown', 'dps_ranged', 'healer'], scale: 1.35 },
  { level: 9, name: '蚀骨', units: ['tank_taunt', 'dps_burst', 'dps_hpdown', 'dps_ranged', 'healer'], scale: 1.4 },
  { level: 10, name: '段一守关', units: ['tank_guard', 'dps_enrage', 'dps_aoe_back', 'ctrl', 'healer'], scale: 1.5 },

  { level: 11, name: '后排扫射', units: ['tank_taunt', 'tank_guard', 'dps_multi', 'dps_aoe_back', 'healer'], scale: 1.6 },
  { level: 12, name: '全场横扫', units: ['tank_guard', 'dps_burst', 'dps_aoe_all', 'dps_ranged', 'healer'], scale: 1.7 },
  { level: 13, name: '治疗 + 狂暴', units: ['tank_taunt', 'dps_enrage', 'healer', 'healer', 'dps_ranged'], scale: 1.8 },
  { level: 14, name: '控制 + 护盾', units: ['tank_taunt', 'dps_burst', 'ctrl', 'shielder', 'dps_ranged'], scale: 1.9 },
  { level: 15, name: '高爆发 + 控制', units: ['tank_guard', 'dps_burst', 'ctrl', 'dps_ranged', 'healer'], scale: 2 },
  { level: 16, name: '多段 + AOE', units: ['tank_taunt', 'tank_guard', 'dps_multi', 'dps_aoe_all', 'healer'], scale: 2.1 },
  { level: 17, name: '三重负面', units: ['tank_taunt', 'dps_burst', 'ctrl', 'dps_atkdown', 'dps_hpdown'], scale: 2.2 },
  { level: 18, name: '沉默 + 灼烧 + 降攻', units: ['tank_guard', 'tank_guard', 'ctrl', 'dps_burn', 'dps_atkdown'], scale: 2.3 },
  { level: 19, name: '净化队', units: ['tank_taunt', 'dps_enrage', 'purifier', 'dps_aoe_back', 'healer'], scale: 2.4 },
  { level: 20, name: '终局', units: ['tank_guard', 'dps_enrage', 'dps_aoe_all', 'ctrl', 'healer'], scale: 2.6 },
];

export function stageTags(s: StageDef): EnemyTag[] {
  const set = new Set<EnemyTag>();
  for (const id of s.units) for (const t of ENEMIES[id].tags) set.add(t);
  return [...set];
}

/** §4.7 编排字段 ③：该层主动技能为 AOE 的单位数 */
export function aoeCount(s: StageDef): number {
  return s.units.filter((id) => ENEMIES[id].skill.target !== 'single').length;
}

export function buildEnemies(s: StageDef): Unit[] {
  const errors = validateStage(s.units);
  if (errors.length > 0) throw new Error(`第 ${s.level} 层编排违规：${errors.join('；')}`);

  let front = 0;
  let back = 0;
  return s.units.map((id, i) => {
    const t = ENEMIES[id];
    const slot = t.range === 'melee' ? ++front : 2 + ++back;
    return buildEnemy(id, `e${s.level}_${i}`, slot, s.scale);
  });
}

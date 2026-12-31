// 48 个模板节点（12 方向 × 4 节点）—— demo 口径：全部参数化，
// 只挂在已有技能 / 已有状态 / 初始化上，零新增状态、零新增结算点（§3.1 v3.24）。

import { NUM } from './numbers.ts';
import type { DirectionId } from './pets.ts';
import type { Unit } from '../engine/types.ts';

export type NodeKey =
  | 'skillPowerPct'
  | 'basicPowerPct'
  | 'cdReduce'
  | 'burnStacks'
  | 'burnCap'
  | 'burnTickPct'
  | 'healPowerPct'
  | 'shieldPowerPct'
  | 'shieldDuration'
  | 'tauntDuration'
  | 'tauntDrPct'
  | 'dmgReducePct'
  | 'cleanseCount'
  | 'initEnemyCdPlus'
  | 'initEnemyMaxHpMinusPct'
  | 'initAllyTopDmgBonusPct'
  | 'pullBonusPct';

export interface NodeDef {
  label: string;
  effects: Partial<Record<NodeKey, number>>;
  /** demo 冻结（守护援护方向） */
  frozen?: boolean;
}

const n = (label: string, effects: Partial<Record<NodeKey, number>>): NodeDef => ({ label, effects });

export const NODES: Record<DirectionId, NodeDef[]> = {
  // ── 输出 ──
  burst: [
    n('主动技能伤害 +25%', { skillPowerPct: 25 }),
    n('主动技能 CD -1', { cdReduce: 1 }),
    n('主动技能伤害 +25%', { skillPowerPct: 25 }),
    n('主动技能伤害 +50%', { skillPowerPct: 50 }),
  ],
  burn: [
    n('施加灼烧层数 +1', { burnStacks: 1 }),
    n('灼烧层数上限 +2', { burnCap: 2 }),
    n('灼烧每层伤害 +10%', { burnTickPct: 10 }),
    n('施加层数 +2、每层伤害 +10%', { burnStacks: 2, burnTickPct: 10 }),
  ],
  basic: [
    n('普攻伤害 +30%', { basicPowerPct: 30 }),
    n('普攻伤害 +30%', { basicPowerPct: 30 }),
    n('普攻伤害 +40%', { basicPowerPct: 40 }),
    n('普攻伤害 +60%', { basicPowerPct: 60 }),
  ],

  // ── 肉盾 ──
  shield_counter: [
    n('护盾值 +30%', { shieldPowerPct: 30 }),
    n('护盾持续 +1 回合', { shieldDuration: 1 }),
    n('自身受到伤害 -10%', { dmgReducePct: 10 }),
    n('护盾值 +50%、自身减伤再 -10%', { shieldPowerPct: 50, dmgReducePct: 10 }),
  ],
  taunt_tank: [
    n('嘲讽持续 +1 回合', { tauntDuration: 1 }),
    n('嘲讽期间自身减伤 15%', { tauntDrPct: 15 }),
    n('嘲讽期间自身减伤再 15%', { tauntDrPct: 15 }),
    n('嘲讽持续再 +1 回合、减伤再 20%', { tauntDuration: 1, tauntDrPct: 20 }),
  ],
  guard: [
    { label: 'demo 冻结（§3.1：援护无玩家侧来源）', effects: {}, frozen: true },
    { label: 'demo 冻结', effects: {}, frozen: true },
    { label: 'demo 冻结', effects: {}, frozen: true },
    { label: 'demo 冻结', effects: {}, frozen: true },
  ],

  // ── 奶妈 ──
  direct_heal: [
    n('治疗量 +30%', { healPowerPct: 30 }),
    n('治疗量 +30%', { healPowerPct: 30 }),
    n('治疗量 +40%', { healPowerPct: 40 }),
    n('治疗量 +80%', { healPowerPct: 80 }),
  ],
  buff: [
    n('攻击最高的友军伤害 +10%', { initAllyTopDmgBonusPct: 10 }),
    n('攻击最高的友军伤害 +10%', { initAllyTopDmgBonusPct: 10 }),
    n('攻击最高的友军伤害 +15%', { initAllyTopDmgBonusPct: 15 }),
    n('攻击最高的友军伤害 +25%', { initAllyTopDmgBonusPct: 25 }),
  ],
  // ⚠️ 清除数量节点会与萨摩耶 4 档觉醒叠加，数值阶段必须按 §3.4.5 的标定约束重新标定
  cleanse: [
    n('治疗量 +20%', { healPowerPct: 20 }),
    n('净化清除数量 +1', { cleanseCount: 1 }),
    n('治疗量 +30%', { healPowerPct: 30 }),
    n('清除数量再 +1、治疗量 +30%', { cleanseCount: 1, healPowerPct: 30 }),
  ],

  // ── 辅助 ──
  // ⚠️ 4 个节点合计敌方 CD 3 → 7（技能频率 -57%），占位值，数值阶段必须重标
  control: [
    n('敌方全体主动技能 CD +1', { initEnemyCdPlus: 1 }),
    n('敌方全体主动技能 CD +1', { initEnemyCdPlus: 1 }),
    n('敌方全体主动技能 CD +1', { initEnemyCdPlus: 1 }),
    n('敌方全体主动技能 CD +1', { initEnemyCdPlus: 1 }),
  ],
  weaken: [
    n('敌方全体最大生命 -10%', { initEnemyMaxHpMinusPct: 10 }),
    n('敌方全体最大生命 -10%', { initEnemyMaxHpMinusPct: 10 }),
    n('敌方全体最大生命 -10%', { initEnemyMaxHpMinusPct: 10 }),
    n('敌方全体最大生命 -15%', { initEnemyMaxHpMinusPct: 15 }),
  ],
  // ⚠️ 与边牧 15★ / 20★ 的拉条攻击加成叠加属 demo 简化，数值阶段需重标
  tempo: [
    n('拉条期间我方攻击 +8%', { pullBonusPct: 8 }),
    n('拉条期间我方攻击 +8%', { pullBonusPct: 8 }),
    n('拉条期间我方攻击 +8%', { pullBonusPct: 8 }),
    n('拉条期间我方攻击 +16%', { pullBonusPct: 16 }),
  ],
};

export const DIRECTIONS_BY_ROLE = {
  dps: ['burst', 'burn', 'basic'],
  tank: ['shield_counter', 'taunt_tank', 'guard'],
  healer: ['direct_heal', 'buff', 'cleanse'],
  support: ['control', 'weaken', 'tempo'],
} as const;

/** 线性路径 1→2→3→4：只应用前 count 个节点（§3.1） */
export function applyNodes(unit: Unit, direction: DirectionId, count: number): void {
  const list = NODES[direction];
  for (const node of list.slice(0, Math.max(0, Math.min(4, count)))) {
    if (node.frozen) continue;
    for (const [key, value] of Object.entries(node.effects) as [NodeKey, number][]) {
      switch (key) {
        case 'cdReduce':
          unit.cdBase = Math.max(NUM.CD_MIN, unit.cdBase - value);
          break;
        case 'shieldDuration':
        case 'tauntDuration':
          unit.skill = { ...unit.skill, duration: unit.skill.duration + value };
          break;
        case 'burnStacks':
          unit.burnStacksBonus += value;
          break;
        case 'burnCap':
          unit.burnCapBonus += value;
          break;
        default:
          unit[key] += value;
      }
    }
  }
}

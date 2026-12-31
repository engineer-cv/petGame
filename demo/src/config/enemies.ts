import { NUM } from './numbers.ts';
import { emptyUnit } from './pets.ts';
import type { ActiveSkill, EnemyTag, Range, Role, Unit } from '../engine/types.ts';

export interface EnemyTemplate {
  id: string;
  name: string;
  role: Role;
  range: Range;
  speed: number;
  hp: number;
  atk: number;
  tags: EnemyTag[];
  skill: ActiveSkill;
  basicCount?: number;
  enrage?: boolean;
}

const dmg = (
  id: string,
  name: string,
  power: number,
  target: ActiveSkill['target'] = 'single',
  applies: ActiveSkill['applies'] = [],
  count = 1,
): ActiveSkill => ({ id, name, kind: 'damage', target, power, count, duration: 0, applies });

export const ENEMIES: Record<string, EnemyTemplate> = {
  tank_taunt: {
    id: 'tank_taunt',
    name: '嘲讽卫士',
    role: 'tank',
    range: 'melee',
    speed: 5,
    hp: 1600,
    atk: 70,
    tags: [],
    skill: { id: 'etaunt', name: '怒吼', kind: 'taunt', target: 'single', power: 0, count: 0, duration: NUM.TAUNT_DURATION },
  },
  tank_guard: {
    id: 'tank_guard',
    name: '援护卫士',
    role: 'tank',
    range: 'melee',
    speed: 6,
    hp: 1500,
    atk: 70,
    tags: [],
    skill: { id: 'eguard', name: '挡刀', kind: 'guard', target: 'single', power: 0, count: 1, duration: NUM.GUARD_DURATION },
  },
  dps_burst: {
    id: 'dps_burst',
    name: '爆发打手',
    role: 'dps',
    range: 'melee',
    speed: 3,
    hp: 900,
    atk: 130,
    tags: ['burst'],
    skill: dmg('eburst', '重击', 240),
  },
  dps_multi: {
    id: 'dps_multi',
    name: '连击打手',
    role: 'dps',
    range: 'ranged',
    speed: 4,
    hp: 950,
    atk: 70,
    tags: ['multi'],
    basicCount: 3,
    skill: dmg('emulti', '乱舞', 100, 'single', [], 2),
  },
  dps_ranged: {
    id: 'dps_ranged',
    name: '远程射手',
    role: 'dps',
    range: 'ranged',
    speed: 4,
    hp: 800,
    atk: 110,
    tags: [],
    skill: dmg('eshot', '精准射击', 150),
  },
  dps_aoe_back: {
    id: 'dps_aoe_back',
    name: '后排扫射',
    role: 'dps',
    range: 'ranged',
    speed: 4,
    hp: 800,
    atk: 100,
    tags: [],
    skill: dmg('eaoeBack', '扫射后排', 90, 'aoe_back', [], 0),
  },
  dps_aoe_all: {
    id: 'dps_aoe_all',
    name: '全体扫射',
    role: 'dps',
    range: 'ranged',
    speed: 5,
    hp: 850,
    atk: 100,
    tags: [],
    skill: dmg('eaoeAll', '横扫全场', 80, 'aoe_all', [], 0),
  },
  dps_burn: {
    id: 'dps_burn',
    name: '纵火者',
    role: 'dps',
    range: 'ranged',
    speed: 5,
    hp: 800,
    atk: 100,
    tags: [],
    skill: dmg('eburn', '点火', 50, 'aoe_back', [
      { id: 'burn', value: NUM.BURN_TICK_PCT, duration: NUM.BURN_DURATION, stacks: 2 },
    ], 0),
  },
  dps_atkdown: {
    id: 'dps_atkdown',
    name: '挫志者',
    role: 'dps',
    range: 'ranged',
    speed: 4,
    hp: 800,
    atk: 100,
    tags: [],
    skill: dmg('eatkdown', '挫志打击', 110, 'single', [
      { id: 'atk_down', value: NUM.ATK_DOWN_PCT, duration: NUM.ATK_DOWN_DURATION },
    ]),
  },
  dps_hpdown: {
    id: 'dps_hpdown',
    name: '蚀骨者',
    role: 'dps',
    range: 'ranged',
    speed: 4,
    hp: 800,
    atk: 100,
    tags: [],
    skill: dmg('ehpdown', '蚀骨打击', 110, 'single', [
      { id: 'hp_down', value: NUM.HP_DOWN_PCT, duration: NUM.HP_DOWN_DURATION },
    ]),
  },
  dps_enrage: {
    id: 'dps_enrage',
    name: '狂暴打手',
    role: 'dps',
    range: 'melee',
    speed: 3,
    hp: 1100,
    atk: 120,
    tags: ['enrage'],
    enrage: true,
    skill: dmg('eenrage', '嗜血一击', 180),
  },
  healer: {
    id: 'healer',
    name: '敌方奶妈',
    role: 'healer',
    range: 'ranged',
    speed: 7,
    hp: 850,
    atk: 90,
    tags: ['heal'],
    skill: { id: 'eheal', name: '包扎', kind: 'heal', target: 'single', power: 160, count: 1, duration: 0 },
  },
  ctrl: {
    id: 'ctrl',
    name: '控制者',
    role: 'support',
    range: 'ranged',
    speed: 2,
    hp: 800,
    atk: 90,
    tags: ['control'],
    skill: { id: 'esilence', name: '封口', kind: 'silence', target: 'single', power: 0, count: 1, duration: NUM.SILENCE_DURATION },
  },
  purifier: {
    id: 'purifier',
    name: '净化者',
    role: 'support',
    range: 'ranged',
    speed: 8,
    hp: 850,
    atk: 85,
    tags: [],
    skill: { id: 'ecleanse', name: '清创', kind: 'cleanse', target: 'single', power: 0, count: 0, duration: 0, cleanse: 2 },
  },
  shielder: {
    id: 'shielder',
    name: '护盾手',
    role: 'support',
    range: 'ranged',
    speed: 6,
    hp: 900,
    atk: 85,
    tags: ['shield'],
    skill: { id: 'eshield', name: '架盾', kind: 'shield', target: 'single', power: 150, count: 1, duration: NUM.SHIELD_DURATION },
  },
};

export function buildEnemy(templateId: string, uid: string, slot: number, scale: number): Unit {
  const t = ENEMIES[templateId];
  if (!t) throw new Error(`未知敌方模板：${templateId}`);
  const hp = Math.max(1, Math.floor(t.hp * scale));
  return emptyUnit({
    uid,
    name: t.name,
    side: 'enemy',
    row: t.range === 'melee' ? 'front' : 'back',
    slot,
    role: t.role,
    range: t.range,
    speed: t.speed,
    baseMaxHp: hp,
    baseAtk: Math.max(1, Math.floor(t.atk * scale)),
    hp,
    skill: { ...t.skill },
    tags: [...t.tags],
    basicCount: t.basicCount ?? 1,
    enrage: t.enrage
      ? { thresholdPct: NUM.ENRAGE_THRESHOLD_PCT, bonusPct: NUM.ENRAGE_BONUS_PCT }
      : undefined,
  });
}

/** §4.7 敌方职能模板硬约束 */
export function validateStage(templateIds: string[]): string[] {
  const errors: string[] = [];
  const list = templateIds.map((id) => ENEMIES[id]);
  if (list.length !== 5) errors.push(`敌方必须 5 个单位，实际 ${list.length}`);

  const melee = list.filter((t) => t.range === 'melee').length;
  const ranged = list.filter((t) => t.range === 'ranged').length;
  if (melee > 2) errors.push(`近战 ${melee} 个，超过上限 2`);
  if (ranged > 3) errors.push(`远程 ${ranged} 个，超过上限 3`);

  for (const t of list) {
    if (t.role === 'tank' && t.skill.kind !== 'taunt' && t.skill.kind !== 'guard') {
      errors.push(`肉盾「${t.name}」必须带嘲讽或援护`);
    }
    if (t.range === 'melee' && (t.basicCount ?? 1) > 2) {
      errors.push(`近战「${t.name}」普攻目标数 ${t.basicCount}，超过上限 2（多段只出现在远程单位）`);
    }
  }
  return errors;
}

import { NUM } from './numbers.ts';
import type { ActiveSkill, PassiveDef, Role, Range, Row, Unit } from '../engine/types.ts';

export type PetId =
  | 'border'
  | 'husky'
  | 'tabby'
  | 'orange'
  | 'stbernard'
  | 'bulldog'
  | 'ragdoll'
  | 'samoyed';

export type DirectionId =
  | 'burst'
  | 'burn'
  | 'basic'
  | 'shield_counter'
  | 'taunt_tank'
  | 'guard'
  | 'direct_heal'
  | 'buff'
  | 'cleanse'
  | 'control'
  | 'weaken'
  | 'tempo';

export interface PetDef {
  id: PetId;
  name: string;
  role: Role;
  range: Range;
  /** 速度序 1—8，数值越小越快 */
  speed: number;
  atk: number;
  hp: number;
  /** 倾向方向（教学标签，非硬绑定，§2.6） */
  tendency: DirectionId;
  passive: PassiveDef;
  skill: ActiveSkill;
  /** 觉醒 4 档（索引 = 档位 1—4，对应 5★/10★/15★/20★） */
  awaken: {
    name: string;
    /** 伤害 / 治疗 / 护盾倍率（百分比整数，100 = ×1） */
    mult?: number;
    /** 目标数（取最高档，不叠加） */
    count?: number;
    /** 效果持续回合 */
    duration?: number;
    /** 嘲讽期间自身减伤 */
    tauntDrPct?: number;
    /** 灼烧层数加成 */
    burnStacks?: number;
    /** AOE 后排 → 全体 */
    aoeAll?: boolean;
    /** 净化清除数量；-1 = 清除全部 */
    cleanse?: number;
    /** 净化溢出转治疗 */
    overflowHealPct?: number;
    /** 拉条持续回合 */
    pullRounds?: number;
    /** 拉条生效期间我方攻击加成 */
    pullAtkPct?: number;
    /** 拉条不被后释放者覆盖 */
    pullSticky?: boolean;
  }[];
}

const A = (name: string, extra: Partial<PetDef['awaken'][number]> = {}) => ({
  name,
  ...extra,
});

export const PETS: Record<PetId, PetDef> = {
  border: {
    id: 'border',
    name: '边牧',
    role: 'support',
    range: 'ranged',
    speed: 1,
    atk: 90,
    hp: 900,
    tendency: 'tempo',
    passive: { id: 'alert', name: '机警', x: 0, y: 0 },
    skill: { id: 'command', name: '号令全队', kind: 'pull', target: 'single', power: 0, count: 0, duration: 1 },
    awaken: [
      A('真·号令全队', { pullSticky: true }),
      A('极·号令全队', { pullSticky: true, pullRounds: 2 }),
      A('神·号令全队', { pullSticky: true, pullRounds: 2, pullAtkPct: 15 }),
      A('超·号令全队', { pullSticky: true, pullRounds: 3, pullAtkPct: 30 }),
    ],
  },
  husky: {
    id: 'husky',
    name: '哈士奇',
    role: 'dps',
    range: 'melee',
    speed: 2,
    atk: 140,
    hp: 1000,
    tendency: 'burst',
    passive: {
      id: 'finisher',
      name: '补刀',
      x: NUM.PASSIVE.finisherThresholdPct,
      y: NUM.PASSIVE.finisherBonusPct,
    },
    skill: { id: 'bite', name: '撕咬沙发', kind: 'damage', target: 'single', power: 220, count: 1, duration: 0 },
    awaken: [
      A('真·撕咬沙发', { mult: 130, count: 1 }),
      A('极·撕咬沙发', { mult: 130, count: 2 }),
      A('神·撕咬沙发', { mult: 160, count: 2 }),
      A('超·撕咬沙发', { mult: 200, count: 2 }),
    ],
  },
  tabby: {
    id: 'tabby',
    name: '狸花猫',
    role: 'dps',
    range: 'ranged',
    speed: 3,
    atk: 120,
    hp: 850,
    tendency: 'basic',
    passive: { id: 'stare', name: '盯住', x: 0, y: 0 },
    skill: { id: 'pounce', name: '扑击', kind: 'damage', target: 'single', power: 140, count: 1, duration: 0 },
    awaken: [
      A('真·扑击', { mult: 130, count: 1 }),
      A('极·扑击', { mult: 130, count: 2 }),
      A('神·扑击', { mult: 160, count: 2 }),
      A('超·扑击', { mult: 160, count: 3 }),
    ],
  },
  orange: {
    id: 'orange',
    name: '橘猫',
    role: 'dps',
    range: 'ranged',
    speed: 4,
    atk: 110,
    hp: 850,
    tendency: 'burn',
    passive: { id: 'glutton', name: '贪嘴', x: NUM.PASSIVE.gluttonHealPct, y: 0 },
    skill: {
      id: 'roll',
      name: '打滚',
      kind: 'damage',
      target: 'aoe_back',
      power: 60,
      count: 0,
      duration: 0,
      applies: [{ id: 'burn', value: NUM.BURN_TICK_PCT, duration: NUM.BURN_DURATION, stacks: 2 }],
    },
    awaken: [
      A('真·打滚', { mult: 130 }),
      A('极·打滚', { mult: 130, aoeAll: true }),
      A('神·打滚', { mult: 130, aoeAll: true, burnStacks: 2 }),
      A('超·打滚', { mult: 160, aoeAll: true, burnStacks: 4 }),
    ],
  },
  stbernard: {
    id: 'stbernard',
    name: '圣伯纳',
    role: 'tank',
    range: 'melee',
    speed: 5,
    atk: 80,
    hp: 1800,
    tendency: 'taunt_tank',
    passive: { id: 'intimidate', name: '震慑', x: 0, y: NUM.PASSIVE.intimidatePct },
    skill: { id: 'stand', name: '挺身而出', kind: 'taunt', target: 'single', power: 0, count: 0, duration: NUM.TAUNT_DURATION },
    awaken: [
      A('真·挺身而出', { duration: NUM.TAUNT_DURATION + 1 }),
      A('极·挺身而出', { duration: NUM.TAUNT_DURATION + 1, tauntDrPct: 20 }),
      A('神·挺身而出', { duration: NUM.TAUNT_DURATION + 2, tauntDrPct: 20 }),
      A('超·挺身而出', { duration: NUM.TAUNT_DURATION + 2, tauntDrPct: 35 }),
    ],
  },
  bulldog: {
    id: 'bulldog',
    name: '斗牛犬',
    role: 'tank',
    range: 'melee',
    speed: 6,
    atk: 85,
    hp: 1700,
    tendency: 'shield_counter',
    passive: { id: 'hardBone', name: '硬骨', x: NUM.PASSIVE.hardBonePct, y: 0 },
    skill: { id: 'cover', name: '护在身前', kind: 'shield', target: 'single', power: 150, count: 1, duration: NUM.SHIELD_DURATION },
    awaken: [
      A('真·护在身前', { mult: 130, count: 1, duration: NUM.SHIELD_DURATION }),
      A('极·护在身前', { mult: 130, count: 2, duration: NUM.SHIELD_DURATION }),
      A('神·护在身前', { mult: 130, count: 2, duration: NUM.SHIELD_DURATION + 1 }),
      A('超·护在身前', { mult: 130, count: 3, duration: NUM.SHIELD_DURATION + 1 }),
    ],
  },
  ragdoll: {
    id: 'ragdoll',
    name: '布偶猫',
    role: 'healer',
    range: 'ranged',
    speed: 7,
    atk: 100,
    hp: 900,
    tendency: 'direct_heal',
    passive: {
      id: 'firstAid',
      name: '急救',
      x: NUM.PASSIVE.firstAidThresholdPct,
      y: NUM.PASSIVE.firstAidBonusPct,
    },
    skill: { id: 'purr', name: '咕噜安抚', kind: 'heal', target: 'single', power: 160, count: 1, duration: 0 },
    awaken: [
      A('真·咕噜安抚', { mult: 130, count: 1 }),
      A('极·咕噜安抚', { mult: 130, count: 2 }),
      A('神·咕噜安抚', { mult: 160, count: 2 }),
      A('超·咕噜安抚', { mult: 160, count: 3 }),
    ],
  },
  samoyed: {
    id: 'samoyed',
    name: '萨摩耶',
    role: 'healer',
    range: 'ranged',
    speed: 8,
    atk: 95,
    hp: 950,
    tendency: 'cleanse',
    passive: { id: 'warmth', name: '余温', x: NUM.PASSIVE.warmthHealPct, y: 0 },
    skill: { id: 'shake', name: '抖毛', kind: 'cleanse', target: 'single', power: 0, count: 0, duration: 0, cleanse: 1 },
    awaken: [
      A('真·抖毛', { cleanse: 2 }),
      A('极·抖毛', { cleanse: 3 }),
      A('神·抖毛', { cleanse: 4 }),
      A('超·抖毛', { cleanse: -1, overflowHealPct: NUM.OVERFLOW_HEAL_PCT }),
    ],
  },
};

export const PET_ORDER: PetId[] = [
  'border',
  'husky',
  'tabby',
  'orange',
  'stbernard',
  'bulldog',
  'ragdoll',
  'samoyed',
];

/** 星级 → 觉醒档位（0 未觉醒） */
export function tierOf(star: number): number {
  if (star >= 20) return 4;
  if (star >= 15) return 3;
  if (star >= 10) return 2;
  if (star >= 5) return 1;
  return 0;
}

export function emptyUnit(partial: Partial<Unit> & Pick<Unit, 'uid' | 'name' | 'side'>): Unit {
  return {
    row: 'back',
    slot: 1,
    role: 'dps',
    range: 'ranged',
    speed: 1,
    baseMaxHp: 1,
    baseAtk: 1,
    hp: 1,
    skill: { id: 'none', name: '普攻', kind: 'damage', target: 'single', power: 100, count: 1, duration: 0 },
    passives: [],
    tags: [],
    skillPowerPct: 0,
    basicPowerPct: 0,
    basicCount: 1,
    healPowerPct: 0,
    shieldPowerPct: 0,
    atkBonusPct: 0,
    dmgBonusPct: 0,
    dmgReducePct: 0,
    tauntDrPct: 0,
    cleanseCount: 0,
    burnStacksBonus: 0,
    burnCapBonus: 0,
    burnTickPct: 0,
    pullBonusPct: 0,
    cdBase: NUM.CD_BASE,
    cd: 0,
    acted: false,
    alive: true,
    kills: 0,
    statuses: [],
    awakenTier: 0,
    nextAtkPenalty: 0,
    currentAtkPenalty: 0,
    initEnemyCdPlus: 0,
    initEnemyMaxHpMinusPct: 0,
    initAllyTopDmgBonusPct: 0,
    ...partial,
  };
}

export interface PetBuild {
  id: PetId;
  star: number;
  /** 技能等级 0—10 */
  level: number;
  row: Row;
  slot: number;
}

/** 组装一只我方宠物：基础值 × (1 + Σ技能等级加成) × 觉醒倍率（§3.5 v3.24） */
export function buildPet(b: PetBuild, uid: string): Unit {
  const def = PETS[b.id];
  const tier = tierOf(b.star);
  const aw = tier > 0 ? def.awaken[tier - 1] : undefined;

  const levelMult = 100 + NUM.LEVEL_PCT * Math.min(10, Math.max(0, b.level));
  const awakenMult = aw?.mult ?? 100;
  const skill: ActiveSkill = {
    ...def.skill,
    name: aw?.name ?? def.skill.name,
    power: Math.floor((def.skill.power * levelMult * awakenMult) / 10000),
    count: aw?.count ?? def.skill.count,
    duration: aw?.duration ?? def.skill.duration,
    cleanse: aw?.cleanse ?? def.skill.cleanse,
    overflowHealPct: aw?.overflowHealPct,
    target: aw?.aoeAll ? 'aoe_all' : def.skill.target,
  };

  const unit = emptyUnit({
    uid,
    name: def.name,
    side: 'ally',
    row: b.row,
    slot: b.slot,
    role: def.role,
    range: def.range,
    speed: def.speed,
    baseMaxHp: def.hp,
    baseAtk: def.atk,
    hp: def.hp,
    skill,
    passives: [def.passive],
    awakenTier: tier,
  });

  if (aw?.tauntDrPct) unit.tauntDrPct = aw.tauntDrPct;
  if (aw?.burnStacks) unit.burnStacksBonus = aw.burnStacks;
  if (def.skill.kind === 'pull') {
    unit.skill.duration = aw?.pullRounds ?? 1;
    unit.skill.power = aw?.pullAtkPct ?? 0;
  }

  // 减 CD：技能等级 + 模板节点加算，硬下限 2（§3.2）
  const cdReduce = Math.floor(Math.min(10, Math.max(0, b.level)) / NUM.LEVEL_CD_STEP);
  unit.cdBase = Math.max(NUM.CD_MIN, NUM.CD_BASE - cdReduce);
  return unit;
}

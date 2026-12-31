// 宠物爬塔 · 确定性战斗引擎 · 类型定义
// 规则来源：PRD v3.24（§3.2 技能释放 / §3.4 状态 / §4.3 站位与递减 / §4.5 结算 / §4.8 目标规则）

export type Side = 'ally' | 'enemy';
export type Row = 'front' | 'back';
export type Range = 'melee' | 'ranged';
export type Role = 'dps' | 'tank' | 'healer' | 'support';

/** 主动技能的目标范围（§4.7 字段 ②；AOE 前排双方禁用） */
export type SkillTarget = 'single' | 'aoe_back' | 'aoe_all';

/** 主动技能的结算类别 */
export type SkillKind =
  | 'damage'
  | 'heal'
  | 'shield'
  | 'taunt'
  | 'guard'
  | 'cleanse'
  | 'pull'
  | 'silence';

/** 状态种类全集（§3.4.7）。增益在 demo 无来源，故不在引擎内 */
export type StatusId =
  | 'silence'
  | 'burn'
  | 'atk_down'
  | 'hp_down'
  | 'taunt'
  | 'guard'
  | 'shield';

export interface StatusInstance {
  id: StatusId;
  /** 施加者 uid */
  source: string;
  /** 剩余回合 */
  remaining: number;
  /** 灼烧层数；非灼烧恒为 1 */
  stacks: number;
  /** 百分比整数（85 = 85%）；灼烧 = 每层伤害；护盾 = 护盾剩余值 */
  value: number;
  /** 援护保护的目标 uid（仅 guard） */
  target?: string;
  /** 本次行动内施加 / 刷新，持有者本次行动结束时不递减（§3.4.4） */
  fresh: boolean;
}

export interface StatusSpec {
  id: StatusId;
  value: number;
  duration: number;
  /** 灼烧：本次施加的层数 */
  stacks?: number;
}

export interface ActiveSkill {
  id: string;
  name: string;
  kind: SkillKind;
  target: SkillTarget;
  /** 伤害 / 治疗 / 护盾倍率（百分比整数） */
  power: number;
  /** 目标数（单体 = 1，多目标单体由觉醒提升；AOE 与友军向忽略） */
  count: number;
  /** 效果持续回合（嘲讽 / 援护 / 护盾） */
  duration: number;
  /** 伤害类技能附加的负面状态 */
  applies?: StatusSpec[];
  /** 净化基准清除数量（仅 cleanse） */
  cleanse?: number;
  /** 净化溢出转治疗：每超出 1 个 → 治疗 X% 最大生命（仅 20★，§3.4.5） */
  overflowHealPct?: number;
}

export interface PassiveDef {
  id: string;
  name: string;
  x: number;
  y: number;
}

export type EnemyTag = 'burst' | 'multi' | 'heal' | 'control' | 'shield' | 'enrage';

export interface Unit {
  uid: string;
  side: Side;
  row: Row;
  /** 槽位序号 = 承伤优先级（§4.3） */
  slot: number;
  name: string;
  role: Role;
  range: Range;
  /** 速度序：数值越小越快 */
  speed: number;
  baseMaxHp: number;
  baseAtk: number;
  hp: number;
  skill: ActiveSkill;
  passives: PassiveDef[];
  tags: EnemyTag[];

  /** —— 修正参数（加点 / 觉醒 / 技能等级 / 初始化效果，全部为百分比整数） —— */
  skillPowerPct: number;
  basicPowerPct: number;
  basicCount: number;
  healPowerPct: number;
  shieldPowerPct: number;
  atkBonusPct: number;
  dmgBonusPct: number;
  dmgReducePct: number;
  tauntDrPct: number;
  cleanseCount: number;
  burnStacksBonus: number;
  burnCapBonus: number;
  burnTickPct: number;
  /** 节奏调控节点：拉条期间我方攻击加成 */
  pullBonusPct: number;

  cdBase: number;
  cd: number;
  acted: boolean;
  alive: boolean;
  kills: number;
  statuses: StatusInstance[];
  /** 觉醒档位：0 未觉醒 / 1 = 5★ / 2 = 10★ / 3 = 15★ / 4 = 20★ */
  awakenTier: number;

  /** 圣伯纳「震慑」：下次行动攻击 -Y%（不是状态，§3.4.7） */
  nextAtkPenalty: number;
  /** 本次行动生效中的震慑惩罚 */
  currentAtkPenalty: number;
  /** 敌方「狂暴」标签 */
  enrage?: { thresholdPct: number; bonusPct: number };

  /** —— 初始化效果（§3.1 demo 改写：常驻参数、不产生状态） —— */
  initEnemyCdPlus: number;
  initEnemyMaxHpMinusPct: number;
  initAllyTopDmgBonusPct: number;
}

/** 单位在某一时刻的可展示状态快照——播放器只覆盖、不推算（§12.1 第 5 条） */
export interface UnitSnap {
  uid: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  cd: number;
  statuses: { id: StatusId; remaining: number; stacks: number; value: number }[];
}

/**
 * 逐回合事件流（§4.1 / §12.1 第 5 条）：出手单位 / 技能 / 目标 / 数值 /
 * 状态变化 / 死亡 / 空放。演出播放器的唯一输入。
 */
export type BattleEvent =
  | { type: 'round'; round: number; order: string[] }
  | { type: 'skip'; round: number; uid: string }
  | { type: 'act'; round: number; uid: string; cast: boolean; label: string; queue: string[] }
  | {
      type: 'damage';
      round: number;
      source: string;
      target: string;
      label: string;
      skill: boolean;
      dealt: number;
      absorbed: number;
      killed: boolean;
      overkill: number;
      unit: UnitSnap;
    }
  | {
      type: 'burn';
      round: number;
      source: string;
      target: string;
      stacks: number;
      dealt: number;
      absorbed: number;
      killed: boolean;
      unit: UnitSnap;
    }
  | { type: 'heal'; round: number; source: string; target: string; label: string; amount: number; unit: UnitSnap }
  | { type: 'shield'; round: number; source: string; target: string; label: string; amount: number; unit: UnitSnap }
  | {
      type: 'status';
      round: number;
      source: string;
      target: string;
      id: StatusId;
      applied: boolean;
      guardTarget?: string;
      unit: UnitSnap;
    }
  | { type: 'cleanse'; round: number; source: string; target: string; cleared: number; unit: UnitSnap }
  | { type: 'mark'; round: number; source: string; target: string; id: 'intimidate'; value: number }
  | { type: 'miss'; round: number; source: string; label: string }
  | { type: 'pull'; round: number; source: string; side: Side; rounds: number; order: string[] }
  | { type: 'death'; round: number; uid: string; killer: string }
  | { type: 'sync'; round: number; units: UnitSnap[] }
  | { type: 'end'; round: number; win: boolean; timeout: boolean };

export interface BattleLogEntry {
  round: number;
  actor: string;
  text: string;
  /** 关键回合（§4.6：首次治疗 / 首次打断 / 第一次致命伤害 / 击杀回合） */
  key?: boolean;
}

/** 第 1 回合的实际出手记录，供战前顺序条预览（§4.4） */
export interface FirstRoundAction {
  uid: string;
  /** 本次行动是否释放了主动技能（否则为普攻） */
  cast: boolean;
  /** 行动结束后的技能 CD 剩余回合 */
  cd: number;
}

export interface BattleInput {
  allies: Unit[];
  enemies: Unit[];
  /** roll 点种子，仅用于速度相同时的相对顺序（§4.2） */
  seed: number;
  maxRounds: number;
}

export interface BattleResult {
  win: boolean;
  timeout: boolean;
  rounds: number;
  log: BattleLogEntry[];
  survivors: { ally: number; enemy: number };
  /** 确定性校验用：全部日志文本的哈希 */
  digest: string;
  /** 第 1 回合实际出手序列（含拉条重排后的结果） */
  firstRound: FirstRoundAction[];
  /** 逐回合事件流（v3.31） */
  events: BattleEvent[];
  /** 事件流哈希：播放器消费的事件流须与它一致 */
  eventDigest: string;
  /** 开战前快照（含 §3.1 初始化效果结算后的最大生命） */
  initial: UnitSnap[];
  /** 战斗结束快照 */
  final: UnitSnap[];
}

// 占位数值表（§10.0：数值全部用占位值，只保证相对关系成立；平衡不在 demo 阶段做）

export const NUM = {
  MAX_ROUNDS: 15,
  CD_BASE: 3,
  CD_MIN: 2,
  BASIC_POWER: 100,

  /** §4.3 命中目标数递减表；命中数 4 时取不大于它的最大档（demo 口径） */
  DECAY: { 1: 100, 2: 85, 3: 75, 5: 65 } as Record<number, number>,

  BURN_CAP: 5,
  BURN_TICK_PCT: 20,
  BURN_DURATION: 2,

  SILENCE_DURATION: 2,
  ATK_DOWN_PCT: 20,
  ATK_DOWN_DURATION: 2,
  HP_DOWN_PCT: 20,
  HP_DOWN_DURATION: 2,

  TAUNT_DURATION: 2,
  GUARD_DURATION: 2,
  SHIELD_DURATION: 2,

  /** 萨摩耶 20★ 溢出转治疗：每超出 1 个 → 治疗 X% 最大生命（须明显低于「余温」） */
  OVERFLOW_HEAL_PCT: 4,
  /** 20★「清除全部」的名义清除数量——决定溢出个数（§3.4.5 残留等价档） */
  CLEANSE_ALL_NOMINAL: 4,

  /** 技能等级：每级 +5%，每 5 级减 1 CD（与模板节点加算，硬下限 2） */
  LEVEL_PCT: 5,
  LEVEL_CD_STEP: 5,

  /** 8 个被动（§2.6） */
  PASSIVE: {
    finisherThresholdPct: 40,
    finisherBonusPct: 30,
    gluttonHealPct: 15,
    intimidatePct: 20,
    hardBonePct: 20,
    firstAidThresholdPct: 50,
    firstAidBonusPct: 30,
    warmthHealPct: 8,
  },

  /** 敌方「狂暴」标签 */
  ENRAGE_THRESHOLD_PCT: 50,
  ENRAGE_BONUS_PCT: 50,
};

/** §4.3：按实际命中目标数查表 */
export function decayFor(hitCount: number): number {
  let pct = NUM.DECAY[1];
  for (const key of [1, 2, 3, 5]) {
    if (hitCount >= key) pct = NUM.DECAY[key];
  }
  return pct;
}

// 全局状态：编队 / 站位 / 加点 / 星级 / 当前层 / 调试覆盖 + 本地存档。
// 纯逻辑，不依赖引擎；存档通过注入的 KV 接口（平台层提供 wx / tt / localStorage 实现）。

import { DIRECTIONS_BY_ROLE, NODES } from '../core/config/nodes';
import type { NodeKey } from '../core/config/nodes';
import { NUM } from '../core/config/numbers';
import { validateStage } from '../core/config/enemies';
import { PETS, PET_ORDER } from '../core/config/pets';
import type { DirectionId, PetId } from '../core/config/pets';
import { STAGES, buildEnemies } from '../core/config/stages';
import type { StageDef } from '../core/config/stages';
import { DEFAULT_TEAM, buildTeam } from '../core/config/team';
import type { TeamSlot } from '../core/config/team';
import { runBattle } from '../core/engine/battle';
import type { BattleResult, Unit } from '../core/engine/types';

export interface KV {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export interface SlotState {
  pet: PetId;
  direction: DirectionId;
  /** 已解锁节点数 0—4（线性路径） */
  nodes: number;
  star: number;
  level: number;
}

export interface StageOverride {
  units: string[];
  scale: number;
}

export interface Prepared {
  stage: StageDef;
  allies: Unit[];
  enemies: Unit[];
  result: BattleResult;
}

/** 槽位序号 = 承伤优先级（§4.3）：前排 2 + 后排 3 */
export const POSITIONS = [
  { row: 'front', slot: 1 },
  { row: 'front', slot: 2 },
  { row: 'back', slot: 3 },
  { row: 'back', slot: 4 },
  { row: 'back', slot: 5 },
] as const;

export const STARS = [0, 5, 10, 15, 20] as const;
export const MAX_SKILL_LEVEL = 10;

export const PRESETS: { id: string; label: string; slots: TeamSlot[] }[] = [
  { id: 'default', label: '默认编队', slots: DEFAULT_TEAM },
  {
    id: 'weak',
    label: '裸队',
    slots: DEFAULT_TEAM.map((s) => ({ ...s, star: 0, level: 0, nodes: 0 })),
  },
];

const SAVE_KEY = 'pet-tower.save.v1';
const NUM_DEFAULT: typeof NUM = JSON.parse(JSON.stringify(NUM));
const NODES_DEFAULT: typeof NODES = JSON.parse(JSON.stringify(NODES));

export const state = {
  level: 1,
  /** 已通关的最高层；0 = 一层都没过 */
  cleared: 0,
  team: loadPreset('default'),
  selected: 0,
  seed: newSeed(),
  speed: 1 as 1 | 4,
  overrides: new Map<number, StageOverride>(),
};

function newSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

function loadPreset(id: string): SlotState[] {
  const slots = PRESETS.find((p) => p.id === id)!.slots;
  return POSITIONS.map((pos) => {
    const s = slots.find((x) => x.row === pos.row && x.slot === pos.slot)!;
    return { pet: s.pet, direction: s.direction, nodes: s.nodes, star: s.star, level: s.level };
  });
}

export function toSlots(): TeamSlot[] {
  return state.team.map((s, i) => ({ ...s, row: POSITIONS[i].row, slot: POSITIONS[i].slot }));
}

export function stageDef(level: number): StageDef {
  const base = STAGES.find((s) => s.level === level)!;
  const ov = state.overrides.get(level);
  return ov ? { ...base, units: [...ov.units], scale: ov.scale } : base;
}

/** 引擎瞬时结算：战前就算完，开战只是把事件流播一遍（§4.1 演出必播、无回放） */
export function prepare(): Prepared {
  const stage = stageDef(state.level);
  const allies = buildTeam(toSlots());
  const enemies = buildEnemies(stage);
  const result = runBattle({ allies, enemies, seed: state.seed, maxRounds: NUM.MAX_ROUNDS });
  return { stage, allies, enemies, result };
}

export function reroll(): void {
  state.seed = newSeed();
}

export function isFrozen(d: DirectionId): boolean {
  return NODES[d].every((n) => n.frozen);
}

/** 节点参数被调试面板改过（标签文字不会跟着变，界面必须标出来） */
export function nodeEdited(d: DirectionId, i: number): boolean {
  return JSON.stringify(NODES[d][i].effects) !== JSON.stringify(NODES_DEFAULT[d][i].effects);
}

export function allowedDirections(pet: PetId): readonly string[] {
  return DIRECTIONS_BY_ROLE[PETS[pet].role];
}

export function posLabel(i: number): string {
  return `${POSITIONS[i].row === 'front' ? '前排' : '后排'} ${POSITIONS[i].slot}`;
}

// ───────── 编队 / 站位 / 加点 ─────────

export function select(i: number): void {
  state.selected = i;
}

/** 选中槽位换成某只宠物：已在队内则互换站位，否则替换（方向不兼容时回落到倾向方向） */
export function pickPet(pet: PetId): void {
  const from = state.team.findIndex((s) => s.pet === pet);
  if (from === state.selected) return;
  if (from >= 0) {
    const cur = state.team[state.selected];
    state.team[state.selected] = state.team[from];
    state.team[from] = cur;
    return;
  }
  const cur = state.team[state.selected];
  const keep = allowedDirections(pet).includes(cur.direction);
  state.team[state.selected] = {
    ...cur,
    pet,
    direction: keep ? cur.direction : PETS[pet].tendency,
    nodes: keep ? cur.nodes : 0,
  };
}

export function swapSlots(i: number): void {
  if (i === state.selected) return;
  const cur = state.team[state.selected];
  state.team[state.selected] = state.team[i];
  state.team[i] = cur;
}

export function setDirection(direction: DirectionId): void {
  const s = state.team[state.selected];
  if (s.direction === direction) return;
  s.direction = direction;
  s.nodes = 0;
}

/** 线性路径 1→4：点第 k 个节点 = 解锁到 k；再点同一个 = 退回 k-1 */
export function setNodes(k: number): void {
  const s = state.team[state.selected];
  if (isFrozen(s.direction)) return;
  s.nodes = k === s.nodes ? k - 1 : k;
}

export function wash(): void {
  const s = state.team[state.selected];
  if (isFrozen(s.direction)) return;
  s.nodes = 0;
}

export function recommend(i: number): void {
  const s = state.team[i];
  s.direction = PETS[s.pet].tendency;
  s.nodes = 4;
}

export function setStar(i: number, star: number): void {
  state.team[i].star = star;
}

export function setSkillLevel(i: number, level: number): void {
  state.team[i].level = Math.max(0, Math.min(MAX_SKILL_LEVEL, Math.round(level)));
}

export function applyPreset(id: string): void {
  state.team = loadPreset(id);
}

// ───────── 关卡进度 ─────────

export function setStageLevel(level: number): void {
  state.level = Math.max(1, Math.min(STAGES.length, Math.round(level)));
}

export function markCleared(level: number): void {
  state.cleared = Math.max(state.cleared, level);
}

export function canAdvance(): boolean {
  return state.level < STAGES.length;
}

export function nextLevel(): void {
  if (canAdvance()) state.level += 1;
}

export function restart(): void {
  state.level = 1;
  state.cleared = 0;
}

// ───────── 调试面板写入 ─────────

function walkNum(path: string): Record<string, unknown> {
  let cur = NUM as unknown as Record<string, unknown>;
  for (const k of path.split('.').slice(0, -1)) cur = cur[k] as Record<string, unknown>;
  return cur;
}

export function setNum(path: string, value: number): void {
  const keys = path.split('.');
  walkNum(path)[keys[keys.length - 1]] = value;
}

export function getNum(path: string): number {
  const keys = path.split('.');
  return walkNum(path)[keys[keys.length - 1]] as number;
}

export function resetNum(): void {
  for (const k of Object.keys(NUM_DEFAULT)) {
    (NUM as unknown as Record<string, unknown>)[k] = JSON.parse(
      JSON.stringify((NUM_DEFAULT as unknown as Record<string, unknown>)[k]),
    );
  }
}

export function setNodeParam(dir: DirectionId, i: number, key: NodeKey, value: number): void {
  (NODES[dir][i].effects as Record<string, number>)[key] = value;
}

export function resetNodes(): void {
  for (const dir of Object.keys(NODES_DEFAULT) as DirectionId[]) {
    NODES[dir] = JSON.parse(JSON.stringify(NODES_DEFAULT[dir]));
  }
}

/** 改敌方模板：违反 §4.7 硬约束时返回错误文案且不写入 */
export function setEnemyTemplate(slot: number, templateId: string): string {
  const base = stageDef(state.level);
  const units = [...base.units];
  units[slot] = templateId;
  const errors = validateStage(units);
  if (errors.length > 0) return `第 ${state.level} 层编排违规：${errors.join('；')}`;
  state.overrides.set(state.level, { units, scale: base.scale });
  return '';
}

export function setStageScale(scale: number): boolean {
  if (!Number.isFinite(scale) || scale <= 0) return false;
  const base = stageDef(state.level);
  state.overrides.set(state.level, { units: [...base.units], scale });
  return true;
}

// ───────── 存档 ─────────

function validTeam(team: unknown): team is SlotState[] {
  if (!Array.isArray(team) || team.length !== 5) return false;
  return team.every((s) => {
    if (!s || typeof s !== 'object') return false;
    const slot = s as SlotState;
    if (!PET_ORDER.includes(slot.pet)) return false;
    if (!allowedDirections(slot.pet).includes(slot.direction)) return false;
    if (!Number.isInteger(slot.nodes) || slot.nodes < 0 || slot.nodes > 4) return false;
    if (!(STARS as readonly number[]).includes(slot.star)) return false;
    if (!Number.isInteger(slot.level) || slot.level < 0 || slot.level > MAX_SKILL_LEVEL) return false;
    return true;
  });
}

export function save(kv: KV): void {
  kv.set(
    SAVE_KEY,
    JSON.stringify({
      level: state.level,
      cleared: state.cleared,
      team: state.team,
      speed: state.speed,
    }),
  );
}

export function load(kv: KV): void {
  const raw = kv.get(SAVE_KEY);
  if (!raw) return;
  try {
    const data = JSON.parse(raw) as Partial<typeof state>;
    if (validTeam(data.team)) state.team = data.team;
    if (typeof data.level === 'number') setStageLevel(data.level);
    if (typeof data.cleared === 'number') state.cleared = Math.max(0, Math.min(STAGES.length, Math.round(data.cleared)));
    if (data.speed === 1 || data.speed === 4) state.speed = data.speed;
  } catch {
    // 存档损坏：保留默认编队
  }
}

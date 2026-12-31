import { DIRECTIONS_BY_ROLE, applyNodes } from './nodes.ts';
import { PETS, buildPet } from './pets.ts';
import type { DirectionId, PetId } from './pets.ts';
import type { Row, Unit } from '../engine/types.ts';

export interface TeamSlot {
  pet: PetId;
  star: number;
  level: number;
  direction: DirectionId;
  /** 已解锁节点数 0—4（线性路径） */
  nodes: number;
  row: Row;
  slot: number;
}

export function buildTeam(slots: TeamSlot[]): Unit[] {
  const front = slots.filter((s) => s.row === 'front');
  const back = slots.filter((s) => s.row === 'back');
  if (slots.length !== 5 || front.length !== 2 || back.length !== 3) {
    throw new Error('编队必须是 5 只：前排 2 + 后排 3');
  }

  return slots.map((s, i) => {
    const def = PETS[s.pet];
    const allowed = DIRECTIONS_BY_ROLE[def.role] as readonly string[];
    if (!allowed.includes(s.direction)) {
      throw new Error(`${def.name}（${def.role}）不能点 ${s.direction} 方向`);
    }
    const unit = buildPet({ id: s.pet, star: s.star, level: s.level, row: s.row, slot: s.slot }, `a${i}`);
    applyNodes(unit, s.direction, s.nodes);
    return unit;
  });
}

/** demo 默认编队：8 选 5，倾向方向 + 满节点 */
export const DEFAULT_TEAM: TeamSlot[] = [
  { pet: 'stbernard', star: 5, level: 5, direction: 'taunt_tank', nodes: 4, row: 'front', slot: 1 },
  { pet: 'husky', star: 5, level: 5, direction: 'burst', nodes: 4, row: 'front', slot: 2 },
  { pet: 'border', star: 5, level: 5, direction: 'tempo', nodes: 4, row: 'back', slot: 3 },
  { pet: 'orange', star: 5, level: 5, direction: 'burn', nodes: 4, row: 'back', slot: 4 },
  { pet: 'ragdoll', star: 5, level: 5, direction: 'direct_heal', nodes: 4, row: 'back', slot: 5 },
];

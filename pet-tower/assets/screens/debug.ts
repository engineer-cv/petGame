// 调试面板（§10.0 第 4 步）：星级 / 技能等级 / 敌方编排 / 数值表 / 节点参数热改。
// 小游戏没有 DOM 输入框，这里统一用「− 值 +」步进器与左右切换。

import { ENEMIES } from '../core/config/enemies';
import { NODES } from '../core/config/nodes';
import { PETS } from '../core/config/pets';
import type { DirectionId } from '../core/config/pets';
import type { NodeKey } from '../core/config/nodes';
import type { App } from '../app';
import { BW, C, R, SCREEN, SH } from '../ui/theme';
import type { Frame } from '../ui/surface';
import { backdrop, box, button, topbar } from '../ui/kit';

export const NUM_FIELDS: [string, string, number][] = [
  ['MAX_ROUNDS', '回合上限', 1],
  ['CD_BASE', '技能基准 CD', 1],
  ['CD_MIN', 'CD 硬下限', 1],
  ['BASIC_POWER', '普攻倍率', 5],
  ['BURN_CAP', '灼烧层数上限', 1],
  ['CLEANSE_ALL_NOMINAL', '清除全部的名义数量', 1],
  ['LEVEL_PCT', '技能等级每级 +%', 1],
  ['LEVEL_CD_STEP', '每几级减 1 CD', 1],
  ['DECAY.1', '命中 1 目标', 5],
  ['DECAY.2', '命中 2 目标', 5],
  ['DECAY.3', '命中 3 目标', 5],
  ['DECAY.5', '命中 4+ 目标', 5],
  ['ENRAGE_THRESHOLD_PCT', '狂暴触发生命 %', 5],
  ['ENRAGE_BONUS_PCT', '狂暴伤害 +%', 5],
];

const TABS: [string, string][] = [
  ['slot', '编队 / 关卡'],
  ['num', '数值表'],
  ['node', '节点参数'],
];

export function drawDebug(f: Frame, app: App): void {
  const w = SCREEN.w;
  backdrop(f, w, SCREEN.h);
  let y = topbar(f, w, 8, { title: '调试面板', back: 'debug:back' });
  y += 4;

  const tw = (w - 24 - 12) / 3;
  TABS.forEach(([id, label], i) => {
    button(f, `debug:tab:${id}`, 12 + i * (tw + 6), y, tw, 32, label, {
      kind: app.debugTab === id ? 'primary' : 'ghost',
      fontSize: 12,
    });
  });
  y += 42;

  if (app.debugTab === 'slot') drawSlotTab(f, app, y);
  else if (app.debugTab === 'num') drawNumTab(f, app, y);
  else drawNodeTab(f, app, y);

  f.text('改动即时重算当前战斗 · 敌方模板的技能时长取模块加载快照', w / 2, SCREEN.h - 22, {
    size: 10,
    color: C.ink3,
    bold: true,
    align: 'center',
    baseline: 'middle',
  });
}

function stepper(f: Frame, id: string, x: number, y: number, value: string, w = 132): void {
  const bw = 26;
  f.rect(x, y, bw, 24, { grad: ['#ffffff', '#ffeab8'], r: R.sm, stroke: C.ink, bw: BW.small });
  f.text('−', x + bw / 2, y + 12, { size: 14, color: C.ink, bold: true, align: 'center', baseline: 'middle' });
  f.hit(`${id}:-`, x, y, bw, 24);
  f.rect(x + bw + 4, y, w - bw * 2 - 8, 24, { fill: C.paper2, r: R.sm, stroke: C.ink3, bw: BW.small });
  f.text(value, x + w / 2, y + 12, { size: 12, color: C.ink, bold: true, num: true, align: 'center', baseline: 'middle' });
  f.rect(x + w - bw, y, bw, 24, { grad: ['#ffffff', '#ffeab8'], r: R.sm, stroke: C.ink, bw: BW.small });
  f.text('+', x + w - bw / 2, y + 12, { size: 14, color: C.ink, bold: true, align: 'center', baseline: 'middle' });
  f.hit(`${id}:+`, x + w - bw, y, bw, 24);
}

function drawSlotTab(f: Frame, app: App, y: number): void {
  const w = SCREEN.w;
  const slot = app.state.team[app.state.selected];
  const def = PETS[slot.pet];
  const tier = slot.star >= 20 ? 4 : slot.star >= 15 ? 3 : slot.star >= 10 ? 2 : slot.star >= 5 ? 1 : 0;
  const awName = tier > 0 ? def.awaken[tier - 1].name : '未觉醒';

  box(f, 12, y, w - 24, 132, { r: R.lg, fill: C.card, shadow: SH.card });
  f.text(`当前槽位 · ${def.name}（${app.posLabel(app.state.selected)}）`, 24, y + 18, {
    size: 13,
    color: C.ink,
    bold: true,
    baseline: 'middle',
  });
  f.text('星级', 24, y + 48, { size: 12, color: C.ink2, bold: true, baseline: 'middle' });
  stepper(f, 'debug:star', w - 24 - 132, y + 36, `${slot.star}★`);
  f.text('技能等级', 24, y + 82, { size: 12, color: C.ink2, bold: true, baseline: 'middle' });
  stepper(f, 'debug:level', w - 24 - 132, y + 70, `${slot.level} 级`);
  f.text(`觉醒档位 ${tier} · 主动技能「${awName}」`, 24, y + 114, { size: 10, color: C.ink3, bold: true, baseline: 'middle' });
  y += 142;

  const stage = app.stage;
  const ids = Object.keys(ENEMIES);
  box(f, 12, y, w - 24, 292, { r: R.lg, fill: C.card, shadow: SH.card });
  f.text(`敌方编排 · 第 ${stage.level} 层`, 24, y + 18, { size: 13, color: C.ink, bold: true, baseline: 'middle' });
  stage.units.forEach((id, i) => {
    const ry = y + 34 + i * 32;
    const t = ENEMIES[id];
    f.text(`敌方 ${i + 1}`, 24, ry + 12, { size: 11, color: C.ink2, bold: true, baseline: 'middle' });
    const bx = 78;
    const bw = w - 24 - bx;
    f.rect(bx, ry, bw, 24, { fill: C.paper2, r: R.sm, stroke: C.ink3, bw: BW.small });
    f.text('◀', bx + 12, ry + 12, { size: 11, color: C.ink, bold: true, align: 'center', baseline: 'middle' });
    f.hit(`debug:enemy:${i}:-`, bx, ry, 24, 24);
    f.text(`${t.name}（${app.roleName(t.role)}·${t.range === 'melee' ? '近战' : '远程'}）`, bx + bw / 2, ry + 12, {
      size: 11,
      color: C.ink,
      bold: true,
      align: 'center',
      baseline: 'middle',
    });
    f.text('▶', bx + bw - 12, ry + 12, { size: 11, color: C.ink, bold: true, align: 'center', baseline: 'middle' });
    f.hit(`debug:enemy:${i}:+`, bx + bw - 24, ry, 24, 24);
  });
  const sy = y + 34 + 5 * 32 + 4;
  f.text('数值缩放', 24, sy + 12, { size: 11, color: C.ink2, bold: true, baseline: 'middle' });
  stepper(f, 'debug:scale', w - 24 - 132, sy, stage.scale.toFixed(2));
  const hasOverride = app.hasOverride();
  button(f, 'debug:stage-reset', 24, sy + 32, w - 48, 30, '恢复本层编排', { kind: 'ghost', fontSize: 12, disabled: !hasOverride });
  f.text(`可选模板 ${ids.length} 种 · 违反 §4.7 硬约束的编排会被拒绝`, 24, sy + 74, {
    size: 10,
    color: C.ink3,
    bold: true,
    baseline: 'middle',
  });
}

function drawNumTab(f: Frame, app: App, y: number): void {
  const w = SCREEN.w;
  const rows = NUM_FIELDS.length;
  const h = 34 + rows * 30 + 10 + 30 + 12;
  box(f, 12, y, w - 24, h, { r: R.lg, fill: C.card, shadow: SH.card });
  f.text('数值表（占位值，热改即时生效）', 24, y + 18, { size: 13, color: C.ink, bold: true, baseline: 'middle' });
  NUM_FIELDS.forEach(([path, label], i) => {
    const ry = y + 34 + i * 30;
    f.text(label, 24, ry + 12, { size: 11, color: C.ink2, bold: true, baseline: 'middle' });
    stepper(f, `debug:num:${path}`, w - 24 - 132, ry, String(app.getNum(path)));
  });
  button(f, 'debug:num-reset', 24, y + 34 + rows * 30 + 10, w - 48, 30, '恢复默认', { kind: 'ghost', fontSize: 12 });
}

function drawNodeTab(f: Frame, app: App, y: number): void {
  const w = SCREEN.w;
  const slot = app.state.team[app.state.selected];
  const dir = slot.direction as DirectionId;
  const list = NODES[dir];
  const rows = list.reduce((n, node) => n + Math.max(1, Object.keys(node.effects).length), 0);
  const h = 40 + rows * 30 + 16 + 44;
  box(f, 12, y, w - 24, h, { r: R.lg, fill: C.card, shadow: SH.card });
  f.text(`节点参数 · ${app.directionLabel(dir)}`, 24, y + 18, { size: 13, color: C.ink, bold: true, baseline: 'middle' });
  let ry = y + 34;
  list.forEach((node, i) => {
    const entries = Object.entries(node.effects) as [NodeKey, number][];
    if (entries.length === 0) {
      f.text(`${i + 1} · ${node.label}`, 24, ry + 12, { size: 11, color: C.ink3, bold: true, baseline: 'middle' });
      ry += 30;
      return;
    }
    for (const [key, value] of entries) {
      f.text(`${i + 1} · ${key}`, 24, ry + 12, { size: 11, color: C.ink2, bold: true, baseline: 'middle' });
      stepper(f, `debug:node:${dir}:${i}:${key}`, w - 24 - 132, ry, String(value));
      ry += 30;
    }
  });
  button(f, 'debug:node-reset', 24, y + h - 40, w - 48, 30, '恢复默认', { kind: 'ghost', fontSize: 12 });
}

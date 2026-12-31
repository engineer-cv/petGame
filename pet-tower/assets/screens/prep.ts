// BOARD 02 · 备战：出手顺序条（速度值）+ 阵型区（承伤序号）+ 宠物池 + 开战。

import { PETS, PET_ORDER } from '../core/config/pets';
import type { Unit } from '../core/engine/types';
import type { App } from '../app';
import { BW, C, G, R, SCREEN, SH, TAG_NAME } from '../ui/theme';
import type { Frame } from '../ui/surface';
import { backdrop, box, button, chip, divider, roleTag, token, topbar } from '../ui/kit';
import { textWidth } from '../ui/text';
import { aoeCount } from '../core/config/stages';
import { shortName } from './common';

const UNIT_H = 54;
const TILE = 38;
/** 出手顺序条令牌宽度（设计稿 .tok = 26px，10 个单位一行放得下） */
const TOK = 26;

export function drawPrep(f: Frame, app: App): void {
  const w = SCREEN.w;
  const stage = app.stage;
  const units = [...app.prepared.enemies, ...app.prepared.allies];
  backdrop(f, w, SCREEN.h);

  let y = topbar(f, w, 8, {
    title: `第 ${stage.level} 层 · ${stage.name}`,
    back: 'prep:back',
    right: (fr, rx, ry) => {
      const aoe = aoeCount(stage);
      const label = aoe > 0 ? `AOE 后排 ×${aoe}` : '';
      if (label === '') return 0;
      const cw = textWidth(label, 10) + 20;
      chip(fr, rx - cw, ry, label, 'warn');
      return cw;
    },
  });

  // ── 出手顺序条 ──
  const oy = y + 4;
  const oh = 118;
  box(f, 12, oy, w - 24, oh, { r: R.lg, fill: C.card, shadow: SH.card });
  f.text('出手顺序', 24, oy + 18, { size: 13, color: C.ink, bold: true, baseline: 'middle' });
  f.text('速度值越小越先手', w - 24, oy + 18, { size: 10, color: C.ink3, bold: true, align: 'right', baseline: 'middle' });

  const sorted = [...units].sort((a, b) => a.speed - b.speed || (a.side === 'ally' ? -1 : 1));
  const groups: Unit[][] = [];
  for (const u of sorted) {
    const last = groups[groups.length - 1];
    if (last && last[0].speed === u.speed) last.push(u);
    else groups.push([u]);
  }
  let tx = 24;
  const ty = oy + 40;
  for (const g of groups) {
    const gw = g.length * TOK + (g.length - 1) * 2;
    if (g.length > 1) {
      f.rect(tx - 3, ty - 3, gw + 6, 46, { fill: C.card, alpha: 0.55, r: 12, stroke: C.ink3, bw: BW.small, dashed: true });
      const lw = textWidth('同速', 8) + 10;
      f.rect(tx + gw / 2 - lw / 2, ty - 14, lw, 14, { fill: C.paper, r: R.pill, stroke: C.ink3, bw: 1.5 });
      f.text('同速', tx + gw / 2, ty - 7, { size: 8, color: C.ink2, bold: true, align: 'center', baseline: 'middle' });
    }
    g.forEach((u, i) => {
      token(f, tx + i * (TOK + 2), ty, u.speed, shortName(u), u.side === 'enemy');
    });
    tx += gw + (g.length > 1 ? 6 : 0) + 4;
  }
  f.text('绿 = 我方　红 = 敌方　虚线框 = 同速，先后随机', 24, oy + oh - 16, {
    size: 10,
    color: C.ink3,
    bold: true,
    baseline: 'middle',
  });

  // ── 阵型区：上敌下我 ──
  const fy = oy + oh + 10;
  const fh = 14 + 6 + UNIT_H + 6 + UNIT_H + 8 + 16 + 8 + 14 + 6 + UNIT_H + 6 + UNIT_H + 20;
  box(f, 12, fy, w - 24, fh, { r: R.lg, fill: C.card, shadow: SH.card });
  let iy = fy + 10;
  const sideLabel = (label: string, color: string): void => {
    f.text(label, 22, iy + 7, { size: 10, color, bold: true, baseline: 'middle' });
    f.rect(22 + textWidth(label, 10) + 6, iy + 6, w - 44 - textWidth(label, 10) - 6 - 74, 2, { fill: C.line, r: 1 });
    f.text('前排 2 · 后排 3', w - 22, iy + 7, { size: 10, color: C.ink3, bold: true, align: 'right', baseline: 'middle' });
    iy += 14 + 6;
  };

  const drawRow = (list: Unit[], front: boolean, ally: boolean): void => {
    const pad = front ? 26 : 0;
    const gap = 8;
    const inner = w - 24 - 20 - pad * 2;
    const cw = (inner - gap * (list.length - 1)) / list.length;
    list.forEach((u, i) => {
      const ux = 22 + pad + i * (cw + gap);
      drawUnit(f, app, u, ux, iy, cw, UNIT_H, ally ? i : -1);
    });
    iy += UNIT_H + 6;
  };

  const pick = (list: Unit[], front: boolean): Unit[] =>
    list.filter((u) => (front ? u.row === 'front' : u.row === 'back')).sort((a, b) => a.slot - b.slot);

  sideLabel('敌方', C.red);
  drawRow(pick(app.prepared.enemies, true), true, false);
  drawRow(pick(app.prepared.enemies, false), false, false);
  iy += 2;
  divider(f, 22, iy + 8, w - 44, '前排先承伤 · 角标 = 承伤序号');
  iy += 16 + 8;
  sideLabel('我方', C.greenD);
  drawRow(pick(app.prepared.allies, true), true, true);
  drawRow(pick(app.prepared.allies, false), false, true);

  // ── 宠物池 ──
  const py = fy + fh + 10;
  const gap = 3;
  PET_ORDER.forEach((pet, i) => {
    const px = 12 + i * (TILE + gap);
    const inTeam = app.state.team.some((s) => s.pet === pet);
    const sel = app.state.team[app.state.selected].pet === pet;
    if (sel) f.rect(px - 2, py - 2, TILE + 4, TILE + 4, { fill: C.gold, r: 15 });
    if (inTeam) {
      f.rect(px, py + 3, TILE, TILE, { fill: C.ink, r: 13 });
      f.rect(px, py, TILE, TILE, { grad: G.faceAlly, r: 13, stroke: C.ink, bw: BW.small });
    } else {
      f.rect(px, py, TILE, TILE, { fill: C.card, alpha: 0.6, r: 13, stroke: C.ink3, bw: BW.small, dashed: true });
    }
    f.text(PETS[pet].name.slice(0, 2), px + TILE / 2, py + TILE / 2, {
      size: 11,
      color: inTeam ? C.white : C.ink3,
      bold: true,
      align: 'center',
      baseline: 'middle',
      outline: inTeam ? C.ink : undefined,
      outlineW: inTeam ? 1 : 0,
    });
    f.text(PETS[pet].role === 'dps' ? '输出' : PETS[pet].role === 'tank' ? '肉盾' : PETS[pet].role === 'healer' ? '奶妈' : '辅助', px + TILE / 2, py + TILE + 10, {
      size: 9,
      color: inTeam ? C.ink : C.ink3,
      bold: true,
      align: 'center',
      baseline: 'middle',
    });
    f.hit(`prep:pet:${pet}`, px, py, TILE, TILE + 16);
  });

  // ── 当前槽位信息 + 技能树入口 ──
  const by = py + TILE + 24;
  const slot = app.state.team[app.state.selected];
  const def = PETS[slot.pet];
  box(f, 12, by, w - 24, 46, { r: R.lg, fill: C.card, shadow: SH.card });
  f.text(`${def.name} · ${app.posLabel(app.state.selected)} · 速度 ${def.speed}`, 24, by + 16, {
    size: 13,
    color: C.ink,
    bold: true,
    baseline: 'middle',
  });
  f.text(`${app.directionLabel(slot.direction)} ${slot.nodes}/4 · ${slot.star}★ · 技能等级 ${slot.level}`, 24, by + 32, {
    size: 10,
    color: C.ink2,
    baseline: 'middle',
  });
  button(f, 'prep:tree', w - 24 - 74, by + 8, 62, 30, '技能树', { kind: 'primary', fontSize: 12, r: R.sm });

  // ── 开战 ──
  const gy = by + 46 + 10;
  button(f, 'prep:fight', 12, gy, w - 24, 48, '开战', { kind: 'cta', fontSize: 18, r: R.lg });
  f.text('开战 → 演出必播（×1 / ×4）→ 结算', w / 2, gy + 62, {
    size: 10,
    color: C.ink2,
    bold: true,
    align: 'center',
    baseline: 'middle',
  });
  f.text('点阵型选槽位 · 点宠物池替换或互换站位', w / 2, gy + 78, {
    size: 10,
    color: C.ink3,
    bold: true,
    align: 'center',
    baseline: 'middle',
  });
}

function drawUnit(f: Frame, app: App, u: Unit, x: number, y: number, w: number, h: number, index: number): void {
  const ally = u.side === 'ally';
  const sel = ally && index === app.state.selected;
  if (sel) f.rect(x - 2, y - 2, w + 4, h + 4, { fill: C.gold, r: R.md + 2 });
  f.rect(x, y + SH.small, w, h, { fill: C.ink, alpha: 0.88, r: R.md });
  f.rect(x, y, w, h, { grad: ally ? G.unitAlly : G.unitEnemy, r: R.md, stroke: C.ink, bw: BW.base });

  f.circle(x + 1, y + 1, 9, { fill: C.ink });
  f.text(String(u.slot), x + 1, y + 1, { size: 10, color: C.white, bold: true, num: true, align: 'center', baseline: 'middle' });
  const spdW = textWidth(String(u.speed), 10, true) + 10;
  f.rect(x + w - spdW + 5, y - 8, spdW, 16, { fill: C.gold, r: R.pill, stroke: C.ink, bw: BW.small });
  f.text(String(u.speed), x + w - spdW / 2 + 5, y, { size: 10, color: C.ink, bold: true, num: true, align: 'center', baseline: 'middle' });

  const nameSize = w > 120 ? 12 : 11;
  f.text(u.name, x + 8, y + 18, { size: nameSize, color: C.ink, bold: true, baseline: 'middle' });
  roleTag(f, x + 8 + textWidth(u.name, nameSize) + 4, y + 11, u.role, 9);

  const meta = ally ? app.unitMeta(index) : unitMeta(u);
  f.text(meta, x + 8, y + 36, { size: w > 120 ? 10 : 9.5, color: C.ink2, baseline: 'middle' });
  if (ally) f.hit(`prep:unit:${index}`, x, y, w, h);
}

function unitMeta(u: Unit): string {
  const tags = u.tags.map((t) => TAG_NAME[t]).join(' · ');
  return tags === '' ? `${u.skill.name} · ${u.range === 'melee' ? '近战' : '远程'}` : tags;
}

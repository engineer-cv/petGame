// BOARD 03 · 技能树：三条方向并列比较，线性路径 1→4，终极节点橙色描边。

import { NODES } from '../core/config/nodes';
import { PETS, PET_ORDER } from '../core/config/pets';
import type { DirectionId } from '../core/config/pets';
import type { App } from '../app';
import { BW, C, G, R, SCREEN, SH } from '../ui/theme';
import type { Frame } from '../ui/surface';
import { backdrop, bar, box, button, chip, nodeCard, roleTag, tabbar, topbar } from '../ui/kit';
import { textWidth } from '../ui/text';

const TILE = 38;
const NODE_H = 78;

export function drawTree(f: Frame, app: App): void {
  const w = SCREEN.w;
  const slot = app.state.team[app.state.selected];
  const def = PETS[slot.pet];
  backdrop(f, w, SCREEN.h);

  let y = topbar(f, w, 8, {
    title: '技能',
    right: (fr, rx, ry) => roleTag(fr, rx - 34, ry - 2, def.role, 10),
  });

  // ── 宠物切换条 ──
  PET_ORDER.forEach((pet, i) => {
    const px = 12 + i * (TILE + 3);
    const inTeam = app.state.team.some((s) => s.pet === pet);
    const sel = slot.pet === pet;
    if (sel) f.rect(px - 2, y - 2, TILE + 4, TILE + 4, { fill: C.gold, r: 15 });
    if (inTeam) {
      f.rect(px, y + 3, TILE, TILE, { fill: C.ink, r: 13 });
      f.rect(px, y, TILE, TILE, { grad: G.faceAlly, r: 13, stroke: C.ink, bw: BW.small });
    } else {
      f.rect(px, y, TILE, TILE, { fill: C.card, alpha: 0.6, r: 13, stroke: C.ink3, bw: BW.small, dashed: true });
    }
    f.text(PETS[pet].name.slice(0, 2), px + TILE / 2, y + TILE / 2, {
      size: 11,
      color: inTeam ? C.white : C.ink3,
      bold: true,
      align: 'center',
      baseline: 'middle',
      outline: inTeam ? C.ink : undefined,
      outlineW: inTeam ? 1 : 0,
    });
    f.text(app.roleName(PETS[pet].role), px + TILE / 2, y + TILE + 10, {
      size: 9,
      color: inTeam ? C.ink : C.ink3,
      bold: true,
      align: 'center',
      baseline: 'middle',
    });
    f.hit(`tree:pet:${pet}`, px, y, TILE, TILE + 16);
  });
  y += TILE + 24;

  // ── 宠物摘要 ──
  box(f, 12, y, w - 24, 62, { r: R.lg, fill: C.card, shadow: SH.card });
  f.rect(24, y + 8, 46, 46, { grad: G.faceAlly, r: 16, stroke: C.ink, bw: BW.base });
  f.text(def.name.slice(0, 2), 47, y + 31, {
    size: 13,
    color: C.white,
    bold: true,
    align: 'center',
    baseline: 'middle',
    outline: C.ink,
    outlineW: 1,
  });
  f.text(`${def.name} · ${def.range === 'melee' ? '近战' : '远程'} · 速度 ${def.speed}`, 82, y + 22, {
    size: 14,
    color: C.ink,
    bold: true,
    baseline: 'middle',
  });
  f.text(`主动「${def.skill.name}」· 被动「${def.passive.name}」· ${app.posLabel(app.state.selected)}`, 82, y + 42, {
    size: 10,
    color: C.ink2,
    baseline: 'middle',
  });
  y += 72;

  // ── 技能点 ──
  box(f, 12, y, w - 24, 36, { r: R.lg, fill: C.card, shadow: SH.card });
  f.text(`${slot.nodes} / 4`, 24, y + 18, { size: 18, color: C.ink, bold: true, num: true, baseline: 'middle' });
  bar(f, 92, y + 13, w - 24 - 92 - 96, 10, slot.nodes / 4);
  f.text(slot.nodes >= 4 ? '技能点已用完' : `还剩 ${4 - slot.nodes} 点`, w - 24, y + 18, {
    size: 10,
    color: C.ink2,
    bold: true,
    align: 'right',
    baseline: 'middle',
  });
  y += 46;

  // ── 三条方向 ──
  const dirs = app.allowedDirections(slot.pet) as readonly DirectionId[];
  for (const dir of dirs) {
    const list = NODES[dir];
    const frozen = app.isFrozen(dir);
    const active = dir === slot.direction;
    const h = 10 + 20 + 9 + NODE_H + 12;
    box(f, 12, y, w - 24, h, { r: R.lg, fill: C.card, shadow: active ? SH.small : SH.card, alpha: frozen ? 0.6 : 1 });
    f.text(app.directionLabel(dir), 24, y + 20, { size: 13, color: C.ink, bold: true, baseline: 'middle' });
    let hx = 24 + textWidth(app.directionLabel(dir), 13) + 6;
    if (dir === def.tendency) {
      const cw = textWidth('推荐方向', 10) + 16 + 4;
      chip(f, hx, y + 11, '推荐方向', 'ally');
      hx += cw + 6;
    }
    if (frozen) {
      const label = 'demo 冻结';
      const cw = textWidth(label, 10) + 20;
      chip(f, hx, y + 11, label, 'plain');
      hx += cw;
    }
    f.text(`${active ? slot.nodes : 0} / 4`, w - 24, y + 20, {
      size: 11,
      color: C.ink2,
      bold: true,
      num: true,
      align: 'right',
      baseline: 'middle',
    });
    f.hit(`tree:dir:${dir}`, 12, y, w - 24, 34, !frozen);

    const inner = w - 24 - 24 - 18;
    const cw = inner / 4;
    list.forEach((node, i) => {
      const nx = 24 + i * (cw + 6);
      nodeCard(f, `tree:node:${dir}:${i}`, nx, y + 39, cw, NODE_H, i === 3 ? '4 · 终极' : String(i + 1), node.label, {
        lit: active && i < slot.nodes,
        ult: i === 3,
        frozen,
        edited: app.nodeEdited(dir, i),
      });
    });
    y += h + 10;
  }

  // ── 底部操作 ──
  const fy = Math.min(y + 2, SCREEN.h - 62 - 78);
  button(f, 'tree:recommend', 12, fy, (w - 24 - 8) / 2, 40, `推荐加点 · ${app.directionLabel(def.tendency)}`, {
    kind: 'primary',
    fontSize: 12,
  });
  button(f, 'tree:wash', 12 + (w - 24 - 8) / 2 + 8, fy, (w - 24 - 8) / 2, 40, '洗点（免费）', { kind: 'ghost' });
  f.text('洗点免费、不限次数、保留等级 · 换方向会清空已点节点', w / 2, fy + 54, {
    size: 10,
    color: C.ink2,
    bold: true,
    align: 'center',
    baseline: 'middle',
  });

  tabbar(f, w, SCREEN.h, app.tabs());
}

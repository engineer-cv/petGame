// BOARD 01 · 首页（爬塔主界面）：当前层贴纸卡 + 层数轨道 + CTA + 页签。
// 日常四入口 / 心情值 / 徽章 / 无尽挑战在 §10.0 demo 范围外，这里只留调试面板入口。

import { STAGES } from '../core/config/stages';
import type { App } from '../app';
import { BW, C, G, R, SH, SCREEN } from '../ui/theme';
import type { Frame } from '../ui/surface';
import { backdrop, box, button, chip, chipWidth, tabbar, rgba } from '../ui/kit';
import { textWidth } from '../ui/text';
import { segmentOf, stageChips, stageSummary } from './common';

const ROW_H = 42;
const ROW_GAP = 2;

export function drawHome(f: Frame, app: App): void {
  const w = SCREEN.w;
  const stage = app.stage;
  backdrop(f, w, SCREEN.h);

  // ── 头部：头像 + 进度 + 调试入口 ──
  box(f, 16, 10, 40, 40, { r: 14, grad: G.btnPrimary, shadow: SH.small, hi: true });
  f.text('我', 36, 30, { size: 14, color: C.white, bold: true, align: 'center', baseline: 'middle', outline: C.ink, outlineW: 1 });
  f.text('铲屎官', 66, 22, { size: 14, color: C.ink, bold: true, baseline: 'middle' });
  f.text(`试炼塔 · 第 ${stage.level} 层`, 66, 41, { size: 10, color: C.ink2, bold: true, baseline: 'middle' });
  const pillW = textWidth('调试面板', 12) + 22;
  box(f, w - 16 - pillW, 16, pillW, 28, { r: R.pill, grad: G.btn, shadow: SH.small, hi: true });
  f.text('调试面板', w - 16 - pillW / 2, 30, { size: 12, color: C.ink, bold: true, align: 'center', baseline: 'middle' });
  f.hit('home:debug', w - 16 - pillW, 16, pillW, 28);

  // ── 当前层贴纸卡 ──
  const hx = 16;
  const hy = 66;
  const hw = w - 32;
  const hh = 158;
  box(f, hx, hy, hw, hh, { r: R.xl, grad: G.hero, shadow: SH.sticker, hi: true });
  f.text(`TRIAL TOWER · ${segmentOf(stage.level)}`, hx + 14, hy + 22, {
    size: 11,
    color: C.white,
    bold: true,
    num: true,
    spacing: 1.6,
    baseline: 'middle',
    outline: C.ink,
    outlineW: 1,
  });
  const big = `第 ${stage.level} 层`;
  f.text(big, hx + 14, hy + 52, { size: 30, color: C.white, bold: true, baseline: 'middle', outline: C.ink, outlineW: 2 });
  f.text(stage.name, hx + 14 + textWidth(big, 30) + 8, hy + 56, {
    size: 14,
    color: C.white,
    bold: true,
    baseline: 'middle',
    outline: C.ink,
    outlineW: 1,
  });
  f.text(stageSummary(stage), hx + 14, hy + 82, {
    size: 12,
    color: C.white,
    bold: true,
    baseline: 'middle',
    outline: C.ink,
    outlineW: 1,
  });
  const segPct = (((stage.level - 1) % 10) + 1) / 10;
  f.rect(hx + 14, hy + 97, hw - 28, 10, { fill: rgba(C.ink, 0.4), r: R.pill, stroke: C.ink, bw: BW.small });
  f.rect(hx + 16, hy + 99, (hw - 32) * segPct, 6, { grad: [C.white, '#ffe9a8'], r: R.pill });
  let cx = hx + 14;
  for (const label of stageChips(stage)) {
    const cw = chipWidth(label);
    if (cx + cw > hx + hw - 14) break;
    chip(f, cx, hy + 118, label, 'plain', 10, C.white);
    cx += cw + 6;
  }

  // ── 层数轨道：当前层前 1 行 + 后 3 行 ──
  const first = Math.max(1, Math.min(stage.level - 1, STAGES.length - 4));
  const ly = hy + hh + 12;
  const lh = 20 + ROW_H * 5 + ROW_GAP * 4;
  box(f, 16, ly, w - 32, lh, { r: R.lg, fill: C.card, shadow: SH.card });
  for (let i = 0; i < 5; i += 1) {
    const level = first + i;
    const def = STAGES[level - 1];
    const ry = ly + 10 + i * (ROW_H + ROW_GAP);
    const isNow = level === stage.level;
    const isWall = level % 10 === 0;
    const done = level <= app.cleared && !isNow;
    const rx = 28;
    const rw = w - 56;
    if (isNow) {
      f.rect(rx, ry, rw, ROW_H, { grad: G.ladderNow, r: R.sm, stroke: C.ink, bw: BW.base });
    } else if (isWall) {
      f.rect(rx, ry, rw, ROW_H, { grad: G.ladderWall, r: R.sm, stroke: C.orangeD, bw: BW.small, dashed: true });
    }
    f.text(String(level), rx + 8, ry + ROW_H / 2, {
      size: 13,
      color: isNow ? C.ink : C.ink3,
      bold: true,
      num: true,
      baseline: 'middle',
      alpha: done ? 0.6 : 1,
    });
    if (done) f.text('✓', rx + 8 + textWidth(String(level), 13, true) + 3, ry + ROW_H / 2, { size: 11, color: C.greenD, bold: true, baseline: 'middle' });
    let nx = rx + 46;
    f.text(def.name, nx, ry + 15, { size: 12, color: C.ink, bold: true, baseline: 'middle', alpha: done ? 0.6 : 1 });
    nx += textWidth(def.name, 12) + 6;
    if (isWall) {
      const tw = textWidth('破墙', 10) + 12;
      f.rect(nx, ry + 7, tw, 16, { fill: C.red, r: R.pill, stroke: C.ink, bw: 1.5 });
      f.text('破墙', nx + tw / 2, ry + 15, { size: 10, color: C.white, bold: true, align: 'center', baseline: 'middle' });
    }
    f.text(stageSummary(def), rx + 46, ry + 30, { size: 10, color: C.ink3, baseline: 'middle', alpha: done ? 0.6 : 1 });
    if (isNow) {
      const cw = chipWidth('当前');
      chip(f, rx + rw - cw - 8, ry + 12, '当前', 'ally');
    } else if (isWall) {
      const cw = chipWidth('大奖');
      chip(f, rx + rw - cw - 8, ry + 12, '大奖', 'gold');
    }
    f.hit(`home:level:${level}`, rx, ry, rw, ROW_H);
  }

  // ── CTA ──
  const cy = ly + lh + 12;
  button(f, 'home:fight', 16, cy, w - 32, 50, `挑战第 ${stage.level} 层`, { kind: 'cta', fontSize: 18, r: R.lg });
  button(f, 'home:prep', 16, cy + 58, (w - 32 - 8) / 2, 40, '调整编队');
  button(f, 'home:endless', 16 + (w - 32 - 8) / 2 + 8, cy + 58, (w - 32 - 8) / 2, 40, '无尽挑战', { kind: 'ghost' });

  f.text('demo 范围：确定性战斗引擎 · 8 宠物 · 48 节点 · 20 层试炼塔', w / 2, cy + 118, {
    size: 10,
    color: C.ink2,
    bold: true,
    align: 'center',
    baseline: 'middle',
  });
  f.text('养成 / 经济 / 日常 / 分享 / 音频：demo 不含（§10.0）', w / 2, cy + 134, {
    size: 10,
    color: C.ink3,
    bold: true,
    align: 'center',
    baseline: 'middle',
  });

  tabbar(f, w, SCREEN.h, app.tabs());
}

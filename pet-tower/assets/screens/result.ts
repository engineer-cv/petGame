// BOARD 04 / 06 · 结算：胜利只有三件事（胜利 / 哪一层 / 即将进下一层）；失败才留战报。

import { STAGES } from '../core/config/stages';
import type { App } from '../app';
import { BW, C, R, SCREEN, SH } from '../ui/theme';
import type { Frame } from '../ui/surface';
import { backdrop, box, burst, button, chip, ring, topbar } from '../ui/kit';
import { textWidth, wrapText } from '../ui/text';
import { reportRowHeight } from './common';

export function drawWin(f: Frame, app: App): void {
  const w = SCREEN.w;
  const stage = app.stage;
  backdrop(f, w, SCREEN.h);
  const cx = w / 2;

  burst(f, cx, 300, 95);
  f.text('胜利', cx, 300, {
    size: 52,
    color: C.white,
    bold: true,
    align: 'center',
    baseline: 'middle',
    outline: C.ink,
    outlineW: 3,
    rotate: -6,
    spacing: 2,
  });
  f.text(`第 ${stage.level} 层 · ${stage.name}　✓`, cx, 430, {
    size: 15,
    color: C.white,
    bold: true,
    align: 'center',
    baseline: 'middle',
    outline: C.ink,
    outlineW: 2,
  });

  const last = stage.level >= STAGES.length;
  if (last) {
    f.text('20 层已全部通关', cx, 490, { size: 13, color: C.ink, bold: true, align: 'center', baseline: 'middle' });
    button(f, 'win:restart', cx - 70, 520, 140, 42, '从头再打', { kind: 'cta' });
    return;
  }
  const left = Math.max(0, app.winLeft) / 1000;
  ring(f, cx, 490, 28, left.toFixed(1), 1 - Math.max(0, Math.min(1, app.winLeft / app.winTotal)));
  f.text(`即将进入第 ${stage.level + 1} 层`, cx, 540, {
    size: 11,
    color: C.ink2,
    bold: true,
    align: 'center',
    baseline: 'middle',
  });
}

export function drawReport(f: Frame, app: App): void {
  const w = SCREEN.w;
  const rep = app.report;
  const stage = app.stage;
  backdrop(f, w, SCREEN.h);
  if (!rep) return;

  let y = topbar(f, w, 8, {
    title: `第 ${stage.level} 层 · 失败战报`,
    back: 'report:back',
    right: (fr, rx, ry) => {
      const label = rep.timeout ? '超时' : '全灭';
      const cw = textWidth(label, 10) + 20;
      chip(fr, rx - cw, ry, label, 'enemy');
      return cw;
    },
  });
  y += 6;

  // ── 失败原因（只给方向） ──
  const innerW = w - 24 - 24;
  let rh = 10 + 18 + 6;
  const bullets = rep.reasons.map((r) => wrapText(r, 11, innerW - 14));
  for (const lines of bullets) rh += lines.length * 17 + 4;
  rh += 6;
  f.rect(12, y + SH.card, w - 24, rh, { fill: C.red, alpha: 0.5, r: R.md });
  f.rect(12, y, w - 24, rh, { fill: C.redL, r: R.md, stroke: C.red, bw: BW.base });
  f.text('失败原因（方向性）', 24, y + 19, { size: 13, color: C.redD, bold: true, baseline: 'middle' });
  let by = y + 10 + 18 + 6;
  for (const lines of bullets) {
    lines.forEach((line, i) => {
      if (i === 0) f.text('→', 24, by + 8, { size: 11, color: C.red, bold: true, baseline: 'middle' });
      f.text(line, 38, by + 8, { size: 11, color: C.ink, baseline: 'middle' });
      by += 17;
    });
    by += 4;
  }
  y += rh + 8;

  // ── 关键回合 ──
  let kx = 12;
  for (const k of rep.keys) {
    const label = `R${k.round} ${k.tag}`;
    const cw = textWidth(label, 10) + 20;
    if (kx + cw > w - 12) break;
    f.rect(kx, y, cw, 22, { fill: C.gold, r: R.pill, stroke: C.ink, bw: BW.small });
    f.text(label, kx + cw / 2, y + 11, { size: 10, color: C.ink, bold: true, align: 'center', baseline: 'middle' });
    f.hit(`report:key:${k.round}`, kx, y, cw, 22);
    kx += cw + 6;
  }
  y += 30;

  // ── 全部行动（分页） ──
  const footY = SCREEN.h - 62;
  const logH = footY - 8 - y;
  box(f, 12, y, w - 24, logH, { r: R.lg, fill: C.card, shadow: SH.card });
  const rowW = w - 24 - 20;
  const budget = logH - 16 - 30;
  const start = app.reportStart;
  let ry = y + 8;
  for (let i = start; i < rep.rows.length; i += 1) {
    const row = rep.rows[i];
    const h = reportRowHeight(row, rowW);
    if (ry + h > y + 8 + budget) break;
    if (row.key) f.rect(22, ry, rowW, h, { fill: C.goldL, r: 8, stroke: C.goldD, bw: BW.small });
    f.text(`R${row.round}`, 28, ry + 11, { size: 10, color: C.ink3, bold: true, num: true, baseline: 'middle' });
    if (row.key) f.text('★', 28 + textWidth(`R${row.round}`, 10, true) + 2, ry + 11, { size: 9, color: C.orangeD, bold: true, baseline: 'middle' });

    const textX = 62;
    const textW2 = rowW - (textX - 22) - 44;
    const full = `${row.actor} ${row.text}`;
    const lines = wrapText(full, 11, textW2);
    lines.forEach((line, li) => {
      const ly = ry + 11 + li * 16;
      if (li === 0 && line.startsWith(row.actor)) {
        f.text(row.actor, textX, ly, {
          size: 11,
          color: row.side === 'ally' ? C.greenD : C.red,
          bold: true,
          baseline: 'middle',
        });
        const rest = line.slice(row.actor.length);
        if (rest !== '') f.text(rest, textX + textWidth(row.actor, 11), ly, { size: 11, color: C.ink, baseline: 'middle' });
      } else {
        f.text(line, textX, ly, { size: 11, color: C.ink, baseline: 'middle' });
      }
    });
    f.text(row.cd === null ? '—' : `CD ${row.cd}`, w - 22 - 8, ry + 11, {
      size: 10,
      color: C.ink3,
      bold: true,
      num: true,
      align: 'right',
      baseline: 'middle',
    });
    ry += h;
  }

  // 分页条
  const py = y + logH - 26;
  f.line(22, py, w - 22, py, { stroke: C.line, bw: BW.small, dashed: true });
  const pages = app.reportPages();
  const page = app.reportPage();
  const prevOn = page > 0;
  const nextOn = page < pages - 1;
  f.text('◀ 上一页', 30, py + 14, { size: 10, color: prevOn ? C.ink : C.ink3, bold: true, baseline: 'middle' });
  f.hit('report:prev', 22, py, 70, 26, prevOn);
  f.text(`第 ${page + 1} / ${pages} 页 · 共 ${rep.rows.length} 行`, w / 2, py + 14, {
    size: 10,
    color: C.ink2,
    bold: true,
    num: true,
    align: 'center',
    baseline: 'middle',
  });
  f.text('下一页 ▶', w - 30, py + 14, { size: 10, color: nextOn ? C.ink : C.ink3, bold: true, align: 'right', baseline: 'middle' });
  f.hit('report:next', w - 92, py, 70, 26, nextOn);

  // ── 底部操作 ──
  button(f, 'report:prep', 12, footY, (w - 24 - 8) / 2, 44, '调整编队');
  button(f, 'report:retry', 12 + (w - 24 - 8) / 2 + 8, footY, (w - 24 - 8) / 2, 44, '再打一次', { kind: 'cta' });
}

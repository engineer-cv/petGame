// BOARD 08 · 战斗演出：上敌下我、技能横幅、伤害数字四色、只有 ×1 / ×4 两档、没有跳过。

import { NUM } from '../core/config/numbers';
import type { Unit } from '../core/engine/types';
import type { App } from '../app';
import { BW, C, FLOAT, G, R, SCREEN, SH } from '../ui/theme';
import type { Frame } from '../ui/surface';
import { backdrop, box, button, token } from '../ui/kit';
import { shortName } from './common';
import type { FloatClass } from '../battle/playback';

const ACTOR_W = 58;
const FACE = 50;
const ACTOR_H = 78;
const STAGE_Y = 46;
const STAGE_H = 520;
const BANNER_H = 30;

export function drawBattle(f: Frame, app: App): void {
  const w = SCREEN.w;
  const ctl = app.ctl;
  backdrop(f, w, SCREEN.h);
  if (!ctl) return;

  // ── 顶栏：回合 + 必播提示 ──
  const round = Math.max(1, ctl.round);
  const pillW = 96;
  f.rect(12, 10, pillW, 24, { fill: C.gold, r: R.pill, stroke: C.ink, bw: BW.small });
  f.text(`回合 ${round} / ${NUM.MAX_ROUNDS}`, 12 + pillW / 2, 22, {
    size: 11,
    color: C.ink,
    bold: true,
    num: true,
    align: 'center',
    baseline: 'middle',
  });
  f.text('演出必播 · 不可跳过', w - 12, 22, { size: 10, color: C.ink2, bold: true, align: 'right', baseline: 'middle' });

  // ── 舞台 ──
  const sx = 12;
  const sw = w - 24;
  f.rect(sx, STAGE_Y + SH.card, sw, STAGE_H, { fill: C.ink, alpha: 0.88, r: R.xl });
  f.rect(sx, STAGE_Y, sw, STAGE_H, { grad: G.stage, r: R.xl, stroke: C.ink, bw: BW.base });
  const half = (STAGE_H - BANNER_H) / 2;
  const enemyY = STAGE_Y + (half - ACTOR_H) / 2;
  const bannerY = STAGE_Y + half;
  const allyY = bannerY + BANNER_H + (half - ACTOR_H) / 2;
  const snap = ctl.units();

  const drawRow = (list: Unit[], y: number): void => {
    const gap = (sw - 16 - ACTOR_W * list.length) / Math.max(1, list.length - 1);
    list.forEach((u, i) => {
      const x = sx + 8 + i * (ACTOR_W + gap);
      const s = snap?.get(u.uid);
      const alive = s ? s.alive : true;
      const pct = s ? s.hp / Math.max(1, s.maxHp) : 1;
      const acting = ctl.actor === u.uid;
      const alpha = alive ? 1 : 0.4;
      const fy = y - (acting ? 5 : 0);

      f.circle(x + ACTOR_W / 2, y + FACE + 4, 20, { fill: C.ink, alpha: 0.28 * alpha });
      if (acting) f.rect(x + 2, fy - 2, FACE + 4, FACE + 4, { fill: C.gold, r: 18 });
      f.rect(x + 4, fy + SH.small, FACE, FACE, { fill: C.ink, alpha: 0.88 * alpha, r: 16 });
      f.rect(x + 4, fy, FACE, FACE, {
        grad: u.side === 'ally' ? G.faceAlly : G.faceEnemy,
        r: 16,
        stroke: C.ink,
        bw: BW.base,
        alpha,
      });
      f.text(u.name.slice(0, 2), x + 4 + FACE / 2, fy + FACE / 2, {
        size: 11,
        color: C.white,
        bold: true,
        align: 'center',
        baseline: 'middle',
        outline: C.ink,
        outlineW: 1,
        alpha,
      });
      f.circle(x + 6, fy + 2, 8.5, { fill: C.ink, alpha });
      f.text(String(u.slot), x + 6, fy + 2, {
        size: 9,
        color: C.white,
        bold: true,
        num: true,
        align: 'center',
        baseline: 'middle',
        alpha,
      });
      f.text(u.name, x + ACTOR_W / 2, y + FACE + 12, {
        size: 9,
        color: C.ink,
        bold: true,
        align: 'center',
        baseline: 'middle',
        alpha,
      });
      const hpw = 52;
      f.rect(x + (ACTOR_W - hpw) / 2, y + FACE + 20, hpw, 9, { fill: C.hpTrack, r: R.pill, stroke: C.ink, bw: BW.small, alpha });
      if (alive && pct > 0) {
        f.rect(x + (ACTOR_W - hpw) / 2 + 2, y + FACE + 22, (hpw - 4) * Math.min(1, pct), 5, {
          grad: u.side === 'ally' ? G.hpAlly : G.hpEnemy,
          r: R.pill,
        });
      }
    });
  };

  drawRow(app.prepared.enemies, enemyY);
  drawRow(app.prepared.allies, allyY);

  // ── 技能横幅：斜切暗带 + 金字，夹在两排之间 ──
  if (ctl.banner !== '') {
    f.rect(sx - 4, bannerY, sw + 8, BANNER_H, { fill: C.ink, alpha: 0.92 });
    f.text(ctl.banner, w / 2, bannerY + BANNER_H / 2, {
      size: 13,
      color: ctl.bannerCast ? '#ffd83d' : C.white,
      bold: true,
      align: 'center',
      baseline: 'middle',
      outline: C.ink,
      outlineW: 1,
      spacing: 0.8,
    });
  }

  // ── 伤害数字：墨棕描边 + 倾斜，按目标堆叠 ──
  const stack = new Map<string, number>();
  for (const fl of ctl.floats) {
    const idx = stack.get(fl.uid) ?? 0;
    stack.set(fl.uid, idx + 1);
    const u = app.unitByUid(fl.uid);
    if (!u) continue;
    const isAlly = u.side === 'ally';
    const baseY = isAlly ? allyY : enemyY;
    const gap = (sw - 16 - ACTOR_W * 5) / 4;
    const i = (isAlly ? app.prepared.allies : app.prepared.enemies).findIndex((x) => x.uid === fl.uid);
    const ax = sx + 8 + i * (ACTOR_W + gap);
    const rise = Math.min(1, fl.ageMs / Math.max(1, fl.lifeMs)) * 10;
    const txt = fl.cls === 'txt';
    f.text(fl.text, ax + ACTOR_W * 0.62, baseY - 16 - idx * 16 - rise, {
      size: txt ? 12 : 20,
      color: floatColor(fl.cls),
      bold: true,
      num: !txt,
      align: 'center',
      baseline: 'middle',
      outline: txt ? C.white : C.ink,
      outlineW: txt ? 2 : 1.5,
      rotate: txt ? 0 : -8,
      alpha: Math.min(1, (fl.lifeMs - fl.ageMs) / 120),
    });
  }

  // ── 本回合出手顺序条（§4.4） ──
  const oy = STAGE_Y + STAGE_H + 10;
  box(f, 12, oy, sw, 66, { r: R.lg, fill: C.card, shadow: SH.card });
  f.text('本回合出手', 24, oy + 14, { size: 11, color: C.ink2, bold: true, baseline: 'middle' });
  let tx = 24;
  for (const entry of ctl.roundOrder) {
    const u = app.unitByUid(entry.uid);
    if (!u) continue;
    token(f, tx, oy + 22, u.speed, shortName(u), u.side === 'enemy', entry.state === 'now');
    if (entry.state === 'done') f.rect(tx, oy + 22, 26, 44, { fill: C.card, alpha: 0.55, r: 8 });
    tx += 30;
  }

  // ── 底部：只有速度切换 ──
  const fy = oy + 76;
  f.text('演出速度', 16, fy + 20, { size: 11, color: C.ink2, bold: true, baseline: 'middle' });
  button(f, 'battle:speed:1', 84, fy, (w - 96 - 8) / 2, 40, '×1', {
    kind: app.state.speed === 1 ? 'primary' : 'ghost',
    fontSize: 14,
  });
  button(f, 'battle:speed:4', 84 + (w - 96 - 8) / 2 + 8, fy, (w - 96 - 8) / 2, 40, '×4', {
    kind: app.state.speed === 4 ? 'primary' : 'ghost',
    fontSize: 14,
  });

  // ── 演出 = 结算 的现场证据 ──
  const worst = ctl.worstRound();
  f.text(`事件流 ${ctl.consumedCount} / ${ctl.totalEvents} 条`, 16, fy + 58, {
    size: 10,
    color: C.ink2,
    bold: true,
    num: true,
    baseline: 'middle',
  });
  if (worst) {
    f.text(`最长回合演出 ${worst.ms}ms（第 ${worst.round} 回合 · 上限 ${worst.budget}ms）`, w - 16, fy + 58, {
      size: 10,
      color: C.ink2,
      bold: true,
      num: true,
      align: 'right',
      baseline: 'middle',
    });
  }
  if (ctl.assertion) {
    const good = ctl.assertion.length === 0;
    f.text(good ? `演出 = 结算：${ctl.consumedCount} 条事件逐条一致` : `演出 ≠ 结算：${ctl.assertion.slice(0, 2).join('；')}`, 16, fy + 76, {
      size: 11,
      color: good ? C.greenD : C.red,
      bold: true,
      baseline: 'middle',
    });
  }
}

function floatColor(cls: FloatClass): string {
  switch (cls) {
    case 'dmg-ally':
      return FLOAT.dmgAlly;
    case 'dmg-enemy':
      return FLOAT.dmgEnemy;
    case 'heal':
      return FLOAT.heal;
    case 'shd':
      return FLOAT.shield;
    default:
      return FLOAT.text;
  }
}

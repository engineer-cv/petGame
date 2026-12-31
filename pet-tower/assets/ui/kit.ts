// 贴纸组件库（UI 设计稿 v0.2「咸鱼风 · 卡通厚描边」）。
// 全部基于 Frame 图元：厚描边 + 硬阴影 + 顶部高光；语义色只有我方绿 / 敌方红，橙金留给关键决策。

import { BW, C, G, R, ROLE_COLOR, ROLE_NAME, SH } from './theme';
import type { RoleKey } from './theme';
import type { Align, Frame, ShapeOpts, TextOpts } from './surface';
import { textWidth, wrapText } from './text';

export function rgba(hex: string, alpha: number): string {
  const a = Math.max(0, Math.min(255, Math.round(alpha * 255)));
  return `${hex}${a.toString(16).padStart(2, '0')}`;
}

export interface BoxOpts {
  r?: number;
  fill?: string;
  grad?: readonly string[];
  /** 硬阴影向下偏移；0 = 不画 */
  shadow?: number;
  /** 顶部高光条 */
  hi?: boolean;
  bw?: number;
  dashed?: boolean;
  stroke?: string;
  alpha?: number;
}

/** 卡片 / 贴纸底：描边 + 硬阴影 + 高光 */
export function box(f: Frame, x: number, y: number, w: number, h: number, o: BoxOpts = {}): void {
  const r = o.r ?? R.md;
  const bw = o.bw ?? BW.base;
  const stroke = o.stroke ?? C.ink;
  const alpha = o.alpha ?? 1;
  if ((o.shadow ?? 0) > 0) {
    f.rect(x, y + (o.shadow ?? 0), w, h, { fill: stroke, r, alpha: alpha * 0.88 });
  }
  f.rect(x, y, w, h, {
    fill: o.fill,
    grad: o.grad,
    r,
    stroke: bw > 0 ? stroke : undefined,
    bw,
    dashed: o.dashed,
    alpha,
  });
  if (o.hi) {
    const inset = bw + Math.min(r, h / 2) * 0.35;
    const hw = w - inset * 2;
    if (hw > 0) f.rect(x + inset, y + bw, hw, 2, { fill: C.white, alpha: alpha * 0.55, r: 1 });
  }
}

export type BtnKind = 'default' | 'primary' | 'cta' | 'ghost';

export interface BtnOpts {
  kind?: BtnKind;
  fontSize?: number;
  disabled?: boolean;
  r?: number;
}

export function button(
  f: Frame,
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  o: BtnOpts = {},
): void {
  const kind = o.kind ?? 'default';
  const disabled = o.disabled ?? false;
  const size = o.fontSize ?? 14;
  const r = o.r ?? (size <= 12 ? R.sm : R.md);
  const alpha = disabled ? 0.55 : 1;

  if (kind === 'ghost') {
    box(f, x, y, w, h, { r, fill: rgba(C.card, 0.55), bw: BW.small, dashed: true, stroke: C.ink2, alpha });
    f.text(label, x + w / 2, y + h / 2, { size, color: C.ink2, bold: true, align: 'center', baseline: 'middle', alpha });
  } else {
    const grad = kind === 'cta' ? G.btnCta : kind === 'primary' ? G.btnPrimary : G.btn;
    box(f, x, y, w, h, { r, grad, shadow: disabled ? 0 : SH.sticker, hi: true, alpha });
    f.text(label, x + w / 2, y + h / 2, {
      size,
      color: kind === 'default' ? C.ink : C.white,
      bold: true,
      align: 'center',
      baseline: 'middle',
      outline: kind === 'default' ? undefined : C.ink,
      outlineW: kind === 'default' ? 0 : 1,
      alpha,
    });
  }
  f.hit(id, x, y, w, h, !disabled);
}

export type ChipKind = 'plain' | 'enemy' | 'ally' | 'warn' | 'gold' | 'sweep';

export function chipWidth(label: string, size = 10): number {
  return textWidth(label, size, false, 0) + 16 + BW.small * 2;
}

export function chip(
  f: Frame,
  x: number,
  y: number,
  label: string,
  kind: ChipKind = 'plain',
  size = 10,
  fill?: string,
): number {
  const w = chipWidth(label, size);
  const h = size + 8;
  const bg =
    fill ??
    (kind === 'enemy'
      ? C.red
      : kind === 'ally'
        ? C.green
        : kind === 'warn'
          ? C.orange
          : kind === 'gold'
            ? C.gold
            : kind === 'sweep'
              ? C.blueL
              : C.paper2);
  const color = kind === 'enemy' || kind === 'ally' || kind === 'warn' ? C.white : kind === 'sweep' ? C.blueD : C.ink;
  f.rect(x, y, w, h, { fill: bg, r: R.pill, stroke: C.ink, bw: BW.small });
  f.text(label, x + w / 2, y + h / 2, { size, color, bold: true, align: 'center', baseline: 'middle' });
  return w;
}

export function roleTag(f: Frame, x: number, y: number, role: RoleKey, size = 10): number {
  const label = ROLE_NAME[role];
  const w = textWidth(label, size) + 12;
  const h = size + 4;
  f.rect(x, y, w, h, { fill: ROLE_COLOR[role], r: R.pill, stroke: C.ink, bw: 1.5 });
  f.text(label, x + w / 2, y + h / 2, { size, color: C.white, bold: true, align: 'center', baseline: 'middle' });
  return w;
}

export interface BarOpts {
  grad?: readonly string[];
  track?: string;
  bw?: number;
}

export function bar(f: Frame, x: number, y: number, w: number, h: number, pct: number, o: BarOpts = {}): void {
  const bw = o.bw ?? BW.small;
  f.rect(x, y, w, h, { fill: o.track ?? C.barTrack, r: R.pill, stroke: C.ink, bw });
  const inner = Math.max(0, Math.min(1, pct)) * (w - bw * 2);
  if (inner > 0.5) {
    f.rect(x + bw, y + bw, inner, h - bw * 2, { grad: o.grad ?? G.bar, r: R.pill });
    if (inner > 6) f.rect(x + bw + 2, y + bw + 1, inner - 4, 2, { fill: C.white, alpha: 0.5, r: 1 });
  }
}

export function hpbar(f: Frame, x: number, y: number, w: number, h: number, pct: number, enemy: boolean): void {
  bar(f, x, y, w, h, pct, { grad: enemy ? G.hpEnemy : G.hpAlly, track: C.hpTrack });
}

/** 折行文本，返回占用高度 */
export function paragraph(
  f: Frame,
  s: string,
  x: number,
  y: number,
  maxWidth: number,
  o: TextOpts & { lineHeight?: number },
): number {
  const lh = o.lineHeight ?? Math.round(o.size * 1.45);
  const lines = wrapText(s, o.size, maxWidth, o.num);
  lines.forEach((line, i) => {
    f.text(line, x, y + i * lh + lh / 2, { ...o, baseline: 'middle' });
  });
  return lines.length * lh;
}

/** 带文字的分割线（备战阵型区 / 战报分区） */
export function divider(f: Frame, x: number, y: number, w: number, label: string, color = C.ink2): void {
  const tw = textWidth(label, 10);
  f.line(x, y, x + (w - tw) / 2 - 6, y, { stroke: C.line, bw: BW.small });
  f.line(x + (w + tw) / 2 + 6, y, x + w, y, { stroke: C.line, bw: BW.small });
  f.text(label, x + w / 2, y, { size: 10, color, bold: true, align: 'center', baseline: 'middle' });
}

/** 屏幕底：天空渐变 + 网点 */
export function backdrop(f: Frame, w: number, h: number): void {
  f.rect(0, 0, w, h, { grad: G.sky });
  const step = 16;
  for (let y = step / 2; y < h; y += step) {
    for (let x = step / 2; x < w; x += step) {
      f.circle(x, y, 1.2, { fill: C.ink, alpha: 0.06 });
    }
  }
}

export interface TopbarOpts {
  title: string;
  back?: string;
  right?: (f: Frame, x: number, y: number) => number;
}

export function topbar(f: Frame, w: number, y: number, o: TopbarOpts): number {
  const h = 44;
  if (o.back) {
    f.circle(32, y + h / 2, 16, { grad: G.btn, stroke: C.ink, bw: BW.base });
    f.text('‹', 32, y + h / 2 - 1, { size: 16, color: C.ink, bold: true, align: 'center', baseline: 'middle' });
    f.hit(o.back, 14, y + 4, 36, 36);
  }
  f.text(o.title, o.back ? 56 : 16, y + h / 2, {
    size: 17,
    color: C.white,
    bold: true,
    baseline: 'middle',
    outline: C.ink,
    outlineW: 2,
  });
  o.right?.(f, w - 16, y + h / 2 - 9);
  return y + h;
}

export interface TabItem {
  id: string;
  icon: string;
  label: string;
  on?: boolean;
  disabled?: boolean;
}

export function tabbar(f: Frame, w: number, h: number, items: readonly TabItem[]): void {
  const top = h - 62;
  f.rect(0, top, w, 62, { fill: C.card });
  f.line(0, top, w, top, { stroke: C.ink, bw: BW.base });
  const cw = w / items.length;
  items.forEach((it, i) => {
    const cx = cw * i + cw / 2;
    const cy = top + 22;
    if (it.on) {
      f.rect(cx - 14, cy - 14 + 3, 28, 28, { fill: C.ink, r: 10 });
      f.rect(cx - 14, cy - 14, 28, 28, { grad: G.btnPrimary, r: 10, stroke: C.ink, bw: BW.small });
    } else {
      f.rect(cx - 14, cy - 14, 28, 28, {
        fill: C.paper2,
        r: 10,
        stroke: C.ink3,
        bw: BW.small,
        dashed: it.disabled,
      });
    }
    f.text(it.icon, cx, cy, {
      size: 12,
      color: it.on ? C.white : C.ink2,
      bold: true,
      align: 'center',
      baseline: 'middle',
      outline: it.on ? C.ink : undefined,
      outlineW: it.on ? 1 : 0,
    });
    f.text(it.label, cx, cy + 24, {
      size: 10,
      color: it.on ? C.greenD : C.ink3,
      bold: true,
      align: 'center',
      baseline: 'middle',
    });
    f.hit(it.id, cw * i, top, cw, 62, !it.disabled);
  });
}

/** 顺序条上的一个出手令牌：圆里是速度值，下面是名字 */
export function token(f: Frame, x: number, y: number, speed: number, name: string, enemy: boolean, now = false): void {
  if (now) f.circle(x + 13, y + 13, 16, { fill: C.gold });
  f.circle(x + 13, y + 15, 13, { fill: C.ink });
  f.circle(x + 13, y + 13, 13, { grad: enemy ? G.tokenEnemy : G.tokenAlly, stroke: C.ink, bw: BW.small });
  f.text(String(speed), x + 13, y + 13, {
    size: 12,
    color: C.white,
    bold: true,
    num: true,
    align: 'center',
    baseline: 'middle',
    outline: C.ink,
    outlineW: 1,
  });
  f.text(name, x + 13, y + 32, { size: 8, color: C.ink2, bold: true, align: 'center', baseline: 'middle' });
}

/** 技能树节点卡 */
export function nodeCard(
  f: Frame,
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  no: string,
  label: string,
  o: { lit?: boolean; ult?: boolean; frozen?: boolean; edited?: boolean } = {},
): void {
  const r = R.sm;
  if (o.frozen) {
    f.rect(x, y, w, h, { fill: '#f1e3c4', r, stroke: C.ink3, bw: BW.small, dashed: true });
    for (let i = -h; i < w; i += 12) f.line(x + Math.max(0, i), y + h - Math.max(0, -i), x + Math.min(w, i + h), y + Math.max(0, h - (w - i)), { stroke: '#ead8b2', bw: 3 });
  } else if (o.ult) {
    f.rect(x, y, w, h, { grad: G.nodeUlt, r, stroke: C.goldD, bw: BW.small });
  } else if (o.lit) {
    f.rect(x, y, w, h, { grad: G.nodeLit, r, stroke: C.greenD, bw: BW.small });
  } else {
    f.rect(x, y, w, h, { fill: C.paper2, r, stroke: C.ink3, bw: BW.small, dashed: true });
  }
  f.text(no, x + 6, y + 11, {
    size: 10,
    color: o.ult ? C.orangeD : o.lit ? C.greenD : C.ink3,
    bold: true,
    num: true,
    baseline: 'middle',
  });
  if (o.edited) {
    f.circle(x + w - 8, y + 8, 4, { fill: C.orange, stroke: C.ink, bw: 1.5 });
  }
  paragraph(f, label, x + 6, y + 18, w - 12, {
    size: 10,
    color: o.lit ? C.ink : C.ink2,
    bold: o.lit,
    lineHeight: 13,
  });
  f.hit(id, x, y, w, h);
}

/** 胜利星爆（贴纸字底板） */
export function burst(f: Frame, cx: number, cy: number, r: number): void {
  const pts: number[] = [];
  const spikes = 12;
  for (let i = 0; i < spikes * 2; i += 1) {
    const a = (Math.PI * i) / spikes - Math.PI / 2;
    const rad = i % 2 === 0 ? r : r * 0.78;
    pts.push(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
  }
  f.poly(pts.map((v, i) => (i % 2 === 0 ? v + 4 : v + 6)), { fill: C.ink });
  f.poly(pts, { fill: C.gold, stroke: C.ink, bw: BW.base });
}

export function ring(f: Frame, cx: number, cy: number, r: number, label: string, pct: number): void {
  f.circle(cx, cy + SH.small, r, { fill: C.ink, alpha: 0.88 });
  f.circle(cx, cy, r, { grad: G.btn, stroke: C.ink, bw: BW.base });
  const steps = Math.max(1, Math.round(pct * 40));
  for (let i = 0; i < steps; i += 1) {
    const a = -Math.PI / 2 + (Math.PI * 2 * i) / 40;
    f.circle(cx + Math.cos(a) * (r - 7), cy + Math.sin(a) * (r - 7), 2, { fill: C.orange });
  }
  f.text(label, cx, cy, { size: 16, color: C.ink, bold: true, num: true, align: 'center', baseline: 'middle' });
}

export function screenTitle(f: Frame, x: number, y: number, s: string, size = 13): void {
  f.text(s, x, y, { size, color: C.ink, bold: true, baseline: 'middle' });
}

export function alignX(x: number, w: number, align: Align): number {
  return align === 'left' ? x : align === 'right' ? x + w : x + w / 2;
}

export type { ShapeOpts, TextOpts };

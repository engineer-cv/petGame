// Cocos 后端：把 Surface 图元翻译成 Graphics（形状）+ 池化 Label（文字）。
// 引擎能力所限：Graphics 没有渐变 / 虚线 / 裁剪 ——
//   · 渐变 → 自上而下的色带，圆角处按解析内缩，保证不画出圆角外；
//   · 虚线 → 把轮廓拆成折线后按 段长 / 间隔 走一遍；
//   · 半径 ≤ 2px 的圆点 → 方块（省掉曲线细分，视觉差异可忽略）。
// 文字全部在形状层之上，所以屏幕代码必须「先画底板、后画文字」。

import { Color, Graphics, Label, Layers, Node, UIOpacity, UITransform, Vec2 } from 'cc';
import type { ShapeOpts, Surface, TextOpts } from '../surface';
import { FONT, SCREEN } from '../theme';

const W = SCREEN.w;
const H = SCREEN.h;

/** 设计坐标（左上原点、y 向下）→ 节点本地坐标（中心原点、y 向上） */
const px = (x: number): number => x - W / 2;
const py = (y: number): number => H / 2 - y;

const colorCache = new Map<string, Color>();

function parseHex(hex: string): Color {
  const hit = colorCache.get(hex);
  if (hit) return hit;
  const s = hex.charCodeAt(0) === 35 ? hex.slice(1) : hex;
  const c = new Color(
    parseInt(s.slice(0, 2), 16) || 0,
    parseInt(s.slice(2, 4), 16) || 0,
    parseInt(s.slice(4, 6), 16) || 0,
    s.length >= 8 ? parseInt(s.slice(6, 8), 16) || 0 : 255,
  );
  if (colorCache.size > 2048) colorCache.clear();
  colorCache.set(hex, c);
  return c;
}

function colorOf(hex: string, alpha: number): Color {
  const base = parseHex(hex);
  if (alpha >= 1) return base;
  return new Color(base.r, base.g, base.b, Math.round(base.a * Math.max(0, alpha)));
}

const hex2 = (n: number): string => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

function mixHex(a: string, b: string, t: number): string {
  const ca = parseHex(a);
  const cb = parseHex(b);
  const m = (x: number, y: number): number => x + (y - x) * t;
  return `#${hex2(m(ca.r, cb.r))}${hex2(m(ca.g, cb.g))}${hex2(m(ca.b, cb.b))}${hex2(m(ca.a, cb.a))}`;
}

/** 自上而下取色标之间的插值色 */
function sampleGrad(stops: readonly string[], t: number): string {
  if (stops.length === 1) return stops[0];
  const pos = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(pos));
  return mixHex(stops[i], stops[i + 1], pos - i);
}

/** 圆角矩形在距顶边 dy 处左右各要内缩多少 */
function cornerInset(r: number, h: number, dy: number): number {
  if (r <= 0) return 0;
  let d = 0;
  if (dy < r) d = r - dy;
  else if (dy > h - r) d = dy - (h - r);
  if (d <= 0) return 0;
  return r - Math.sqrt(Math.max(0, r * r - d * d));
}

/** 圆角矩形轮廓（设计坐标折线，首尾闭合） */
function roundRectPoints(x: number, y: number, w: number, h: number, r: number): number[] {
  const pts: number[] = [];
  if (r <= 0) {
    pts.push(x, y, x + w, y, x + w, y + h, x, y + h, x, y);
    return pts;
  }
  const seg = 6;
  const arc = (cx: number, cy: number, from: number): void => {
    for (let i = 0; i <= seg; i += 1) {
      const a = from + (Math.PI / 2) * (i / seg);
      pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
  };
  arc(x + r, y + r, Math.PI);
  arc(x + w - r, y + r, Math.PI * 1.5);
  arc(x + w - r, y + h - r, 0);
  arc(x + r, y + h - r, Math.PI * 0.5);
  pts.push(pts[0], pts[1]);
  return pts;
}

function circlePoints(cx: number, cy: number, r: number): number[] {
  const pts: number[] = [];
  const seg = 24;
  for (let i = 0; i <= seg; i += 1) {
    const a = (Math.PI * 2 * i) / seg;
    pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return pts;
}

interface LabelEntry {
  node: Node;
  label: Label;
  opacity: UIOpacity;
  tf: UITransform;
  str: string;
  size: number;
  color: string;
  bold: boolean;
  num: boolean;
  ax: number;
  ay: number;
  outline: string;
  outlineW: number;
  shadow: string;
  rotate: number;
  alpha: number;
  x: number;
  y: number;
}

export class CcSurface implements Surface {
  private readonly g: Graphics;
  private readonly labelRoot: Node;
  private readonly pool: LabelEntry[] = [];
  private used = 0;
  private key = '';
  private hasFill = false;
  private hasStroke = false;

  constructor(parent: Node) {
    const gfxNode = new Node('Gfx');
    gfxNode.layer = Layers.Enum.UI_2D;
    parent.addChild(gfxNode);
    this.g = gfxNode.addComponent(Graphics);

    this.labelRoot = new Node('Labels');
    this.labelRoot.layer = Layers.Enum.UI_2D;
    parent.addChild(this.labelRoot);
  }

  begin(): void {
    this.flush();
    this.g.clear();
    this.used = 0;
  }

  end(): void {
    this.flush();
    for (let i = this.used; i < this.pool.length; i += 1) {
      if (this.pool[i].node.active) this.pool[i].node.active = false;
    }
  }

  // ───────── 形状 ─────────

  rect(x: number, y: number, w: number, h: number, o: ShapeOpts = {}): void {
    if (w <= 0 || h <= 0) return;
    const r = Math.max(0, Math.min(o.r ?? 0, w / 2, h / 2));
    const alpha = o.alpha ?? 1;
    const bw = o.bw ?? 0;
    const stroke = bw > 0 ? o.stroke : undefined;
    const dashed = !!o.dashed;

    if (o.grad && o.grad.length > 0) {
      this.fillGradient(x, y, w, h, r, o.grad, alpha);
    } else if (o.fill) {
      if (stroke && !dashed) {
        this.style(o.fill, stroke, bw, alpha);
        this.pathRoundRect(x, y, w, h, r);
        this.done();
        return;
      }
      this.style(o.fill, undefined, 0, alpha);
      this.pathRoundRect(x, y, w, h, r);
      if (!stroke) return;
      this.flush();
    }

    if (!stroke) return;
    this.style(undefined, stroke, bw, alpha);
    if (dashed) this.dashedPath(roundRectPoints(x, y, w, h, r), bw);
    else this.pathRoundRect(x, y, w, h, r);
    this.done();
  }

  circle(cx: number, cy: number, r: number, o: ShapeOpts = {}): void {
    if (r <= 0) return;
    const alpha = o.alpha ?? 1;
    const bw = o.bw ?? 0;
    const stroke = bw > 0 ? o.stroke : undefined;
    const dashed = !!o.dashed;

    if (o.grad && o.grad.length > 0) {
      this.fillCircleGradient(cx, cy, r, o.grad, alpha);
    } else if (o.fill) {
      if (stroke && !dashed) {
        this.style(o.fill, stroke, bw, alpha);
        this.pathCircle(cx, cy, r);
        this.done();
        return;
      }
      this.style(o.fill, undefined, 0, alpha);
      this.pathCircle(cx, cy, r);
      if (!stroke) return;
      this.flush();
    }

    if (!stroke) return;
    this.style(undefined, stroke, bw, alpha);
    if (dashed) this.dashedPath(circlePoints(cx, cy, r), bw);
    else this.pathCircle(cx, cy, r);
    this.done();
  }

  poly(pts: readonly number[], o: ShapeOpts = {}): void {
    if (pts.length < 6) return;
    const alpha = o.alpha ?? 1;
    const bw = o.bw ?? 0;
    const stroke = bw > 0 ? o.stroke : undefined;
    const fill = o.grad && o.grad.length > 0 ? sampleGrad(o.grad, 0.5) : o.fill;
    if (!fill && !stroke) return;
    this.style(fill, stroke, bw, alpha);
    this.g.moveTo(px(pts[0]), py(pts[1]));
    for (let i = 2; i < pts.length; i += 2) this.g.lineTo(px(pts[i]), py(pts[i + 1]));
    this.g.close();
    this.done();
  }

  line(x1: number, y1: number, x2: number, y2: number, o: ShapeOpts = {}): void {
    const bw = o.bw ?? 0;
    if (bw <= 0 || !o.stroke) return;
    this.style(undefined, o.stroke, bw, o.alpha ?? 1);
    if (o.dashed) {
      this.dashedPath([x1, y1, x2, y2], bw);
      return;
    }
    this.g.moveTo(px(x1), py(y1));
    this.g.lineTo(px(x2), py(y2));
  }

  // ───────── 文字 ─────────

  text(s: string, x: number, y: number, o: TextOpts): void {
    const e = this.entry(this.used);
    this.used += 1;

    const ax = o.align === 'center' ? 0.5 : o.align === 'right' ? 1 : 0;
    const ay = o.baseline === 'top' ? 1 : o.baseline === 'bottom' ? 0 : 0.5;
    const alpha = Math.round(Math.max(0, Math.min(1, o.alpha ?? 1)) * 255);
    const rotate = o.rotate ?? 0;
    const ow = o.outline && (o.outlineW ?? 0) > 0 ? (o.outlineW as number) : 0;
    const outline = ow > 0 ? (o.outline as string) : '';
    const shadow = o.shadow ? `${o.shadow.color}|${o.shadow.dx}|${o.shadow.dy}` : '';

    if (e.x !== x || e.y !== y) {
      e.node.setPosition(px(x), py(y), 0);
      e.x = x;
      e.y = y;
    }
    if (e.ax !== ax || e.ay !== ay) {
      e.tf.setAnchorPoint(ax, ay);
      e.ax = ax;
      e.ay = ay;
    }
    if (e.rotate !== rotate) {
      e.node.setRotationFromEuler(0, 0, -rotate);
      e.rotate = rotate;
    }
    if (e.str !== s) {
      e.label.string = s;
      e.str = s;
    }
    if (e.size !== o.size) {
      e.label.fontSize = o.size;
      e.label.lineHeight = Math.round(o.size * 1.2);
      e.size = o.size;
    }
    const bold = !!o.bold;
    if (e.bold !== bold) {
      e.label.isBold = bold;
      e.bold = bold;
    }
    const num = !!o.num;
    if (e.num !== num) {
      e.label.fontFamily = num ? FONT.num : FONT.cn;
      e.num = num;
    }
    if (e.color !== o.color) {
      e.label.color = parseHex(o.color);
      e.color = o.color;
    }
    if (e.outline !== outline || e.outlineW !== ow) {
      e.label.enableOutline = ow > 0;
      if (ow > 0) {
        e.label.outlineColor = parseHex(outline);
        e.label.outlineWidth = ow;
      }
      e.outline = outline;
      e.outlineW = ow;
    }
    if (e.shadow !== shadow) {
      e.label.enableShadow = shadow !== '';
      if (o.shadow) {
        e.label.shadowColor = parseHex(o.shadow.color);
        e.label.shadowOffset = new Vec2(o.shadow.dx, -o.shadow.dy);
        e.label.shadowBlur = 0;
      }
      e.shadow = shadow;
    }
    if (e.alpha !== alpha) {
      e.opacity.opacity = alpha;
      e.alpha = alpha;
    }
    if (!e.node.active) e.node.active = true;
  }

  // ───────── 内部 ─────────

  private entry(i: number): LabelEntry {
    const hit = this.pool[i];
    if (hit) return hit;
    const node = new Node(`T${i}`);
    node.layer = Layers.Enum.UI_2D;
    const tf = node.addComponent(UITransform);
    const label = node.addComponent(Label);
    label.useSystemFont = true;
    label.cacheMode = Label.CacheMode.NONE;
    label.overflow = Label.Overflow.NONE;
    const opacity = node.addComponent(UIOpacity);
    this.labelRoot.addChild(node);
    const created: LabelEntry = {
      node,
      label,
      opacity,
      tf,
      str: '',
      size: 0,
      color: '',
      bold: false,
      num: false,
      ax: -1,
      ay: -1,
      outline: '',
      outlineW: 0,
      shadow: '',
      rotate: 0,
      alpha: 255,
      x: NaN,
      y: NaN,
    };
    this.pool[i] = created;
    return created;
  }

  /** 样式不变就接着往同一条路径里加（一次 fill / stroke 提交一批） */
  private style(fill: string | undefined, stroke: string | undefined, bw: number, alpha: number): void {
    const key = `${fill ?? ''}|${stroke ?? ''}|${bw}|${alpha}`;
    if (key === this.key) return;
    this.flush();
    this.key = key;
    this.hasFill = fill !== undefined;
    this.hasStroke = stroke !== undefined && bw > 0;
    if (this.hasFill) this.g.fillColor = colorOf(fill as string, alpha);
    if (this.hasStroke) {
      this.g.strokeColor = colorOf(stroke as string, alpha);
      this.g.lineWidth = bw;
    }
  }

  private flush(): void {
    if (this.key === '') return;
    if (this.hasFill) this.g.fill();
    if (this.hasStroke) this.g.stroke();
    this.key = '';
  }

  /**
   * 引擎一次 fill() 会把整批路径的填充先画完、再画整批描边，所以带描边的图元必须各自提交，
   * 否则同批里后一个图元的填充会盖住前一个图元的描边。纯填充 / 纯描边可以放心合批。
   */
  private done(): void {
    if (this.hasFill && this.hasStroke) this.flush();
  }

  private pathRoundRect(x: number, y: number, w: number, h: number, r: number): void {
    if (r <= 0) this.g.rect(px(x), py(y + h), w, h);
    else this.g.roundRect(px(x), py(y + h), w, h, r);
  }

  private pathCircle(cx: number, cy: number, r: number): void {
    if (r <= 2) {
      this.g.rect(px(cx - r), py(cy + r), r * 2, r * 2);
      return;
    }
    this.g.circle(px(cx), py(cy), r);
  }

  private fillGradient(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    grad: readonly string[],
    alpha: number,
  ): void {
    const bands = Math.max(2, Math.min(64, Math.ceil(h / 4)));
    const bh = h / bands;
    for (let i = 0; i < bands; i += 1) {
      const top = i * bh;
      const inset = Math.max(cornerInset(r, h, top), cornerInset(r, h, top + bh));
      const bandW = w - inset * 2;
      if (bandW <= 0.5) continue;
      this.style(sampleGrad(grad, (i + 0.5) / bands), undefined, 0, alpha);
      this.g.rect(px(x + inset), py(y + top + bh), bandW, bh);
    }
  }

  private fillCircleGradient(cx: number, cy: number, r: number, grad: readonly string[], alpha: number): void {
    const bands = Math.max(2, Math.min(48, Math.ceil((r * 2) / 3)));
    const bh = (r * 2) / bands;
    for (let i = 0; i < bands; i += 1) {
      const top = cy - r + i * bh;
      const far = Math.max(Math.abs(top - cy), Math.abs(top + bh - cy));
      const half = Math.sqrt(Math.max(0, r * r - far * far));
      if (half <= 0.5) continue;
      this.style(sampleGrad(grad, (i + 0.5) / bands), undefined, 0, alpha);
      this.g.rect(px(cx - half), py(top + bh), half * 2, bh);
    }
  }

  private dashedPath(pts: readonly number[], bw: number): void {
    const g = this.g;
    const dash = Math.max(3, bw * 2.2);
    const gap = Math.max(2, bw * 1.6);
    let on = true;
    let remain = dash;
    let x0 = px(pts[0]);
    let y0 = py(pts[1]);
    g.moveTo(x0, y0);
    for (let i = 2; i < pts.length; i += 2) {
      const x1 = px(pts[i]);
      const y1 = py(pts[i + 1]);
      let len = Math.hypot(x1 - x0, y1 - y0);
      while (len > 1e-4) {
        const step = Math.min(len, remain);
        const nx = x0 + ((x1 - x0) * step) / len;
        const ny = y0 + ((y1 - y0) * step) / len;
        if (on) g.lineTo(nx, ny);
        x0 = nx;
        y0 = ny;
        len -= step;
        remain -= step;
        if (remain <= 1e-4) {
          on = !on;
          remain = on ? dash : gap;
          if (on) g.moveTo(x0, y0);
        }
      }
    }
  }
}

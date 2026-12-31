// canvas2d 后端：浏览器预览用（与 cc 后端实现同一组图元）。
// 小游戏正式包走 cc 后端；这里保证布局与交互能在本机截图验证。

import type { ShapeOpts, Surface, TextOpts } from '../surface';
import { FONT } from '../theme';

const STACK = `"${FONT.cn}", "PingFang SC", "Microsoft YaHei UI", sans-serif`;
const NUM_STACK = `"${FONT.num}", "DIN Alternate", ${STACK}`;

export class Canvas2dSurface implements Surface {
  private readonly ctx: CanvasRenderingContext2D;

  constructor(
    ctx: CanvasRenderingContext2D,
    private readonly scale = 1,
    private readonly width = 375,
    private readonly height = 812,
  ) {
    this.ctx = ctx;
  }

  begin(): void {
    this.ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    this.ctx.clearRect(0, 0, this.width, this.height);
  }

  end(): void {
    // 立即模式：每帧清空重画，无需 flush
  }

  rect(x: number, y: number, w: number, h: number, o: ShapeOpts = {}): void {
    this.paint(
      () => {
        const r = Math.max(0, Math.min(o.r ?? 0, w / 2, h / 2));
        const c = this.ctx;
        c.beginPath();
        if (r <= 0) {
          c.rect(x, y, w, h);
          return;
        }
        c.moveTo(x + r, y);
        c.arcTo(x + w, y, x + w, y + h, r);
        c.arcTo(x + w, y + h, x, y + h, r);
        c.arcTo(x, y + h, x, y, r);
        c.arcTo(x, y, x + w, y, r);
        c.closePath();
      },
      o,
      y,
      h,
    );
  }

  circle(cx: number, cy: number, r: number, o: ShapeOpts = {}): void {
    this.paint(
      () => {
        this.ctx.beginPath();
        this.ctx.arc(cx, cy, Math.max(0, r), 0, Math.PI * 2);
        this.ctx.closePath();
      },
      o,
      cy - r,
      r * 2,
    );
  }

  poly(pts: readonly number[], o: ShapeOpts = {}): void {
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 1; i < pts.length; i += 2) {
      minY = Math.min(minY, pts[i]);
      maxY = Math.max(maxY, pts[i]);
    }
    this.paint(
      () => {
        const c = this.ctx;
        c.beginPath();
        c.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
        c.closePath();
      },
      o,
      minY,
      maxY - minY,
    );
  }

  line(x1: number, y1: number, x2: number, y2: number, o: ShapeOpts = {}): void {
    const c = this.ctx;
    c.save();
    c.globalAlpha = o.alpha ?? 1;
    c.lineWidth = o.bw ?? 1;
    c.strokeStyle = o.stroke ?? '#000';
    c.lineCap = 'round';
    c.setLineDash(o.dashed ? [4, 3] : []);
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
    c.restore();
  }

  text(s: string, x: number, y: number, o: TextOpts): void {
    if (s === '') return;
    const c = this.ctx;
    c.save();
    c.globalAlpha = o.alpha ?? 1;
    c.font = `${o.bold ? '900' : '500'} ${o.size}px ${o.num ? NUM_STACK : STACK}`;
    c.textAlign = o.align ?? 'left';
    c.textBaseline = o.baseline === 'middle' ? 'middle' : o.baseline === 'bottom' ? 'bottom' : 'top';
    if (o.rotate) {
      c.translate(x, y);
      c.rotate((o.rotate * Math.PI) / 180);
      c.translate(-x, -y);
    }
    if (o.outline && (o.outlineW ?? 0) > 0) {
      c.lineJoin = 'round';
      c.lineWidth = (o.outlineW ?? 1) * 2;
      c.strokeStyle = o.outline;
      c.strokeText(s, x, y);
    }
    if (o.shadow) {
      c.shadowColor = o.shadow.color;
      c.shadowOffsetX = o.shadow.dx * this.scale;
      c.shadowOffsetY = o.shadow.dy * this.scale;
      c.shadowBlur = 0;
    }
    c.fillStyle = o.color;
    c.fillText(s, x, y);
    c.restore();
  }

  private paint(path: () => void, o: ShapeOpts, y: number, h: number): void {
    const c = this.ctx;
    c.save();
    c.globalAlpha = o.alpha ?? 1;
    path();
    if (o.grad && o.grad.length > 0) {
      const stops = o.grad;
      const g = c.createLinearGradient(0, y, 0, y + Math.max(1, h));
      stops.forEach((color, i) => g.addColorStop(stops.length === 1 ? 0 : i / (stops.length - 1), color));
      c.fillStyle = g;
      c.fill();
    } else if (o.fill) {
      c.fillStyle = o.fill;
      c.fill();
    }
    if (o.stroke && (o.bw ?? 1) > 0) {
      c.lineWidth = o.bw ?? 1;
      c.strokeStyle = o.stroke;
      c.lineJoin = 'round';
      c.setLineDash(o.dashed ? [4, 3] : []);
      c.stroke();
    }
    c.restore();
  }
}

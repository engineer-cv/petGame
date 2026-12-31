// 录制后端：把一帧的图元记下来并做健全性检查（NaN / 负尺寸 / 明显越界 / 脏文本）。

import type { ShapeOpts, Surface, TextOpts } from '../../../assets/ui/surface';

export class Recorder implements Surface {
  count = 0;
  readonly texts: string[] = [];
  readonly problems: string[] = [];
  private readonly w: number;
  private readonly h: number;

  constructor(w = 375, h = 812) {
    this.w = w;
    this.h = h;
  }

  begin(): void {}

  end(): void {}

  rect(x: number, y: number, w: number, h: number, o: ShapeOpts = {}): void {
    this.check('rect', [x, y, w, h]);
    if (w < 0 || h < 0) this.problems.push(`rect 负尺寸 ${w}×${h}`);
    this.bounds('rect', x, y, w, h);
    if (o.grad && o.grad.length === 0) this.problems.push('rect 空渐变');
    this.count += 1;
  }

  circle(cx: number, cy: number, r: number, o: ShapeOpts = {}): void {
    this.check('circle', [cx, cy, r]);
    if (r < 0) this.problems.push(`circle 负半径 ${r}`);
    this.bounds('circle', cx - r, cy - r, r * 2, r * 2);
    void o;
    this.count += 1;
  }

  poly(pts: readonly number[], o: ShapeOpts = {}): void {
    this.check('poly', [...pts]);
    if (pts.length < 6 || pts.length % 2 !== 0) this.problems.push(`poly 点数异常 ${pts.length}`);
    void o;
    this.count += 1;
  }

  line(x1: number, y1: number, x2: number, y2: number, o: ShapeOpts = {}): void {
    this.check('line', [x1, y1, x2, y2]);
    void o;
    this.count += 1;
  }

  text(s: string, x: number, y: number, o: TextOpts): void {
    this.check('text', [x, y, o.size]);
    if (s.includes('undefined') || s.includes('NaN') || s.includes('[object')) {
      this.problems.push(`脏文本：${s}`);
    }
    if (!(o.size > 0)) this.problems.push(`字号异常 ${o.size}`);
    this.bounds('text', x - 60, y - 30, 120, 60);
    this.texts.push(s);
    this.count += 1;
  }

  private check(kind: string, nums: number[]): void {
    for (const n of nums) {
      if (!Number.isFinite(n)) {
        this.problems.push(`${kind} 出现非有限数 ${n}`);
        return;
      }
    }
  }

  private bounds(kind: string, x: number, y: number, w: number, h: number): void {
    if (x + w < -80 || y + h < -120 || x > this.w + 80 || y > this.h + 120) {
      this.problems.push(`${kind} 完全越界 (${x.toFixed(0)}, ${y.toFixed(0)}, ${w.toFixed(0)}, ${h.toFixed(0)})`);
    }
  }
}

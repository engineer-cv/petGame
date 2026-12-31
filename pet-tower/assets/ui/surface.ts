// 绘制抽象层：屏幕代码只依赖这一组图元，不直接碰引擎。
// 坐标 = 设计稿 375 × 812，左上角为原点、y 向下；cc / canvas2d 两套后端实现同一组图元。

export type Align = 'left' | 'center' | 'right';
export type Baseline = 'top' | 'middle' | 'bottom';

export interface ShapeOpts {
  fill?: string;
  /** 自上而下的渐变色标；给了就忽略 fill */
  grad?: readonly string[];
  stroke?: string;
  bw?: number;
  /** 圆角（仅 rect） */
  r?: number;
  dashed?: boolean;
  alpha?: number;
}

export interface TextOpts {
  size: number;
  color: string;
  bold?: boolean;
  align?: Align;
  baseline?: Baseline;
  outline?: string;
  outlineW?: number;
  shadow?: { dx: number; dy: number; color: string };
  /** 绕锚点顺时针旋转（度） */
  rotate?: number;
  alpha?: number;
  /** 数字字体（Bahnschrift） */
  num?: boolean;
  spacing?: number;
}

export interface Surface {
  begin(): void;
  rect(x: number, y: number, w: number, h: number, o?: ShapeOpts): void;
  circle(cx: number, cy: number, r: number, o?: ShapeOpts): void;
  /** 扁平点列 [x0, y0, x1, y1, ...] */
  poly(pts: readonly number[], o?: ShapeOpts): void;
  line(x1: number, y1: number, x2: number, y2: number, o?: ShapeOpts): void;
  text(s: string, x: number, y: number, o: TextOpts): void;
  end(): void;
}

export interface Hit {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  enabled: boolean;
}

/** 一帧 = 图元 + 点击热区；热区由 app 统一派发，屏幕代码不接触引擎的输入事件 */
export interface Frame extends Surface {
  hit(id: string, x: number, y: number, w: number, h: number, enabled?: boolean): void;
  hits: Hit[];
}

/** 把热区登记能力叠在任意后端上 */
export function withHits(surface: Surface): Frame {
  const hits: Hit[] = [];
  return {
    begin: () => {
      hits.length = 0;
      surface.begin();
    },
    end: () => surface.end(),
    rect: (x, y, w, h, o) => surface.rect(x, y, w, h, o),
    circle: (cx, cy, r, o) => surface.circle(cx, cy, r, o),
    poly: (pts, o) => surface.poly(pts, o),
    line: (x1, y1, x2, y2, o) => surface.line(x1, y1, x2, y2, o),
    text: (s, x, y, o) => surface.text(s, x, y, o),
    hit: (id, x, y, w, h, enabled = true) => {
      hits.push({ id, x, y, w, h, enabled });
    },
    hits,
  };
}

/** 点击落在哪个热区上（后注册的在上层） */
export function hitAt(hits: readonly Hit[], x: number, y: number): Hit | null {
  for (let i = hits.length - 1; i >= 0; i -= 1) {
    const h = hits[i];
    if (h.enabled && x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
  }
  return null;
}

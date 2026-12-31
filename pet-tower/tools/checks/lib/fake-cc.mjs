// 假引擎：只实现 cc 后端用到的那几个类，并把 Graphics / Label 的每次调用录下来。
// 目的：没装 Cocos Creator 的机器上也能验证 cc 后端自己的数学 —— 坐标映射、
// 渐变色带、虚线分段、标签池，以及一帧的提交次数（圆点必须合批）。
// 由 tools/verify-app.mjs 拷到 temp/verify-app/node_modules/cc。

export class Color {
  constructor(r = 0, g = 0, b = 0, a = 255) {
    this.r = r;
    this.g = g;
    this.b = b;
    this.a = a;
  }
}

export class Vec2 {
  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
  }
}

export class Component {
  constructor() {
    this.node = null;
  }
}

export class Node {
  constructor(name = '') {
    this.name = name;
    this.layer = 0;
    this.active = true;
    this.children = [];
    this.components = [];
    this.position = [0, 0, 0];
    this.scale = [1, 1, 1];
    this.euler = [0, 0, 0];
  }

  addChild(child) {
    this.children.push(child);
    return child;
  }

  addComponent(Ctor) {
    const c = new Ctor();
    c.node = this;
    this.components.push(c);
    return c;
  }

  setPosition(x, y, z = 0) {
    this.position = [x, y, z];
  }

  setScale(x, y, z = 1) {
    this.scale = [x, y, z];
  }

  setRotationFromEuler(x, y, z) {
    this.euler = [x, y, z];
  }
}

export class UITransform extends Component {
  constructor() {
    super();
    this.anchor = [0.5, 0.5];
  }

  setAnchorPoint(x, y) {
    this.anchor = [x, y];
  }
}

export class UIOpacity extends Component {
  constructor() {
    super();
    this.opacity = 255;
  }
}

export class Graphics extends Component {
  constructor() {
    super();
    this.calls = [];
    this.fillColor = null;
    this.strokeColor = null;
    this.lineWidth = 1;
  }

  clear() {
    this.calls.push({ op: 'clear' });
  }

  rect(x, y, w, h) {
    this.calls.push({ op: 'rect', x, y, w, h });
  }

  roundRect(x, y, w, h, r) {
    this.calls.push({ op: 'roundRect', x, y, w, h, r });
  }

  circle(cx, cy, r) {
    this.calls.push({ op: 'circle', cx, cy, r });
  }

  moveTo(x, y) {
    this.calls.push({ op: 'moveTo', x, y });
  }

  lineTo(x, y) {
    this.calls.push({ op: 'lineTo', x, y });
  }

  close() {
    this.calls.push({ op: 'close' });
  }

  fill() {
    this.calls.push({ op: 'fill', fill: this.fillColor, stroke: this.strokeColor, bw: this.lineWidth });
  }

  stroke() {
    this.calls.push({ op: 'stroke', stroke: this.strokeColor, bw: this.lineWidth });
  }
}

export class Label extends Component {
  constructor() {
    super();
    this.string = '';
    this.fontSize = 0;
    this.lineHeight = 0;
    this.isBold = false;
    this.useSystemFont = false;
    this.fontFamily = '';
    this.color = null;
    this.enableOutline = false;
    this.outlineColor = null;
    this.outlineWidth = 0;
    this.enableShadow = false;
    this.shadowColor = null;
    this.shadowOffset = null;
    this.shadowBlur = 0;
    this.cacheMode = -1;
    this.overflow = -1;
  }
}

Label.CacheMode = { NONE: 0 };
Label.Overflow = { NONE: 0 };

export const Layers = { Enum: { UI_2D: 33554432, DEFAULT: 1073741824 } };

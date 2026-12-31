// cc 后端的 Node 冒烟：假引擎把 Graphics / Label 的调用录下来，验证没装 Cocos Creator 时也能查的那部分 ——
// 坐标映射、渐变色带不越出圆角、虚线分段、标签池复用，以及一帧的提交次数（背景圆点必须合批）。
// 运行：node tools/verify-app.mjs

import { Node } from 'cc';
import { CcSurface } from '../../assets/ui/backends/cc';
import { App } from '../../assets/app';
import * as store from '../../assets/state/store';
import { withHits } from '../../assets/ui/surface';
import { SCREEN } from '../../assets/ui/theme';

interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

interface Call {
  op: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  r?: number;
  cx?: number;
  cy?: number;
  fill?: Rgba;
  stroke?: Rgba;
  bw?: number;
}

interface FakeNode {
  name: string;
  active: boolean;
  children: FakeNode[];
  components: unknown[];
  position: number[];
  euler: number[];
}

interface FakeLabel {
  string: string;
  fontSize: number;
  lineHeight: number;
  isBold: boolean;
  fontFamily: string;
  color: Rgba | null;
  enableOutline: boolean;
  outlineWidth: number;
  enableShadow: boolean;
  node: FakeNode;
}

interface FakeAnchor {
  anchor: number[];
}

let failed = 0;
const problems: string[] = [];
const ok = (cond: boolean, msg: string): void => {
  if (cond) return;
  failed += 1;
  console.log(`  ✘ ${msg}`);
};

const root = new Node('Stage');
const surface = new CcSurface(root);
const frame = withHits(surface);
const fakeRoot = root as unknown as FakeNode;
const gfxNode = fakeRoot.children[0];
const labelRoot = fakeRoot.children[1];
const calls = (): Call[] => (gfxNode.components[0] as unknown as { calls: Call[] }).calls;
const labels = (): FakeLabel[] =>
  labelRoot.children
    .filter((n) => n.active)
    .map((n) => n.components[1] as unknown as FakeLabel);
const anchorOf = (i: number): number[] => (labelRoot.children[i].components[0] as unknown as FakeAnchor).anchor;

const snap = (fn: () => void): Call[] => {
  calls().length = 0;
  fn();
  return [...calls()];
};

const finite = (...xs: (number | undefined)[]): boolean => xs.every((v) => typeof v === 'number' && Number.isFinite(v));

/** 圆角矩形（设计坐标）内部判定：到内缩矩形的距离 ≤ 半径 */
const insideRoundRect = (x: number, y: number, w: number, h: number, r: number): boolean => {
  const cx = Math.min(Math.max(x, r), w - r);
  const cy = Math.min(Math.max(y, r), h - r);
  return Math.hypot(x - cx, y - cy) <= r + 1e-6;
};

/** 把一帧的调用整体过一遍：数值有限、尺寸为正、圆角不越界、帧尾不留未提交路径 */
const validate = (tag: string): { fills: number; strokes: number; shapes: number } => {
  let fills = 0;
  let strokes = 0;
  let shapes = 0;
  let pending = 0;
  for (const c of calls()) {
    switch (c.op) {
      case 'rect':
        shapes += 1;
        pending += 1;
        if (!finite(c.x, c.y, c.w, c.h)) problems.push(`${tag}: rect 坐标非有限`);
        else if (!(c.w! > 0 && c.h! > 0)) problems.push(`${tag}: rect 尺寸非正 ${c.w}×${c.h}`);
        break;
      case 'roundRect':
        shapes += 1;
        pending += 1;
        if (!finite(c.x, c.y, c.w, c.h, c.r)) problems.push(`${tag}: roundRect 坐标非有限`);
        else if (!(c.w! > 0 && c.h! > 0)) problems.push(`${tag}: roundRect 尺寸非正 ${c.w}×${c.h}`);
        else if (c.r! < 0 || c.r! > Math.min(c.w!, c.h!) / 2 + 1e-6) problems.push(`${tag}: 圆角越界 r=${c.r} ${c.w}×${c.h}`);
        break;
      case 'circle':
        shapes += 1;
        pending += 1;
        if (!finite(c.cx, c.cy, c.r) || !(c.r! > 0)) problems.push(`${tag}: circle 参数异常`);
        break;
      case 'moveTo':
      case 'lineTo':
        pending += 1;
        if (!finite(c.x, c.y)) problems.push(`${tag}: ${c.op} 坐标非有限`);
        break;
      case 'fill':
        fills += 1;
        pending = 0;
        if (!c.fill || !finite(c.fill.r, c.fill.g, c.fill.b, c.fill.a)) problems.push(`${tag}: fill 缺颜色`);
        break;
      case 'stroke':
        strokes += 1;
        pending = 0;
        if (!c.stroke || !finite(c.stroke.r, c.stroke.g, c.stroke.b, c.stroke.a)) problems.push(`${tag}: stroke 缺颜色`);
        if (!(c.bw! > 0)) problems.push(`${tag}: stroke 线宽非正 ${c.bw}`);
        break;
      default:
        break;
    }
  }
  if (pending > 0) problems.push(`${tag}: 帧尾有 ${pending} 段路径没提交`);
  for (const l of labels()) {
    if (l.string === '') problems.push(`${tag}: 空文本标签`);
    if (!(l.fontSize > 0) || !(l.lineHeight > 0)) problems.push(`${tag}: 字号未设`);
    if (!l.color) problems.push(`${tag}: 文字颜色未设`);
    if (!finite(l.node.position[0], l.node.position[1])) problems.push(`${tag}: 文字位置非有限`);
  }
  return { fills, strokes, shapes };
};

// ───────── 图元 ─────────
console.log('── 图元与坐标映射 ──');

const c1 = snap(() => {
  surface.begin();
  surface.rect(0, 0, SCREEN.w, SCREEN.h, { fill: '#ffffff' });
  surface.end();
});
const r1 = c1.find((c) => c.op === 'rect')!;
ok(
  r1.x === -SCREEN.w / 2 && r1.y === -SCREEN.h / 2 && r1.w === SCREEN.w && r1.h === SCREEN.h,
  '设计坐标应映射到中心原点、y 向上',
);
ok(c1[c1.length - 1].op === 'fill', '帧尾应把路径提交掉');

const c2 = snap(() => {
  surface.begin();
  surface.text('甲', 10, 20, { size: 12, color: '#ffffff', align: 'left', baseline: 'middle' });
  surface.end();
});
ok(c2.length === 1 && c2[0].op === 'clear', '文字不该产生图形调用');
ok(
  labelRoot.children[0].position[0] === 10 - SCREEN.w / 2 && labelRoot.children[0].position[1] === SCREEN.h / 2 - 20,
  '文字位置应映射',
);
ok(anchorOf(0)[0] === 0 && anchorOf(0)[1] === 0.5, '左对齐 + 垂直居中应锚在 (0, 0.5)');
ok(anchorOf(0).length === 2, '锚点应被设置');

snap(() => {
  surface.begin();
  surface.text('乙', 0, 0, { size: 12, color: '#ffffff', align: 'right', baseline: 'bottom', rotate: -8 });
  surface.end();
});
ok(labelRoot.children[0].euler[2] === 8, '设计稿顺时针 -8° 应转成引擎 +8°');
ok(anchorOf(0)[0] === 1 && anchorOf(0)[1] === 0, '右对齐 + 底部基线应锚在 (1, 0)');

const c3 = snap(() => {
  surface.begin();
  surface.rect(0, 0, 100, 100, { grad: ['#ffffff', '#000000'], r: 20 });
  surface.end();
});
const bands = c3.filter((c) => c.op === 'rect');
ok(bands.length >= 2 && bands.length <= 64, `渐变应拆成有限条色带（实得 ${bands.length}）`);
ok(bands[0].w! < 100 && bands[0].w! > 0, '圆角处色带应内缩');
ok(bands[Math.floor(bands.length / 2)].w === 100, '中段色带应满宽');
for (const b of bands) {
  const x = b.x! + SCREEN.w / 2;
  const y = SCREEN.h / 2 - (b.y! + b.h!);
  if (!insideRoundRect(x, y, 100, 100, 20) || !insideRoundRect(x + b.w!, y + b.h!, 100, 100, 20)) {
    problems.push(`渐变色带越出圆角 (${x.toFixed(2)}, ${y.toFixed(2)}, ${b.w}×${b.h})`);
  }
}
ok(
  c3.filter((c) => c.op === 'fill').length === bands.length,
  '每条色带颜色不同，应各自提交一次',
);

const c4 = snap(() => {
  surface.begin();
  surface.rect(0, 0, 100, 100, { stroke: '#2b1a12', bw: 2, dashed: true, r: 10 });
  surface.end();
});
const dashes = c4.filter((c) => c.op === 'lineTo');
ok(dashes.length >= 8, `虚线应拆成多段（实得 ${dashes.length}）`);
ok(c4.some((c) => c.op === 'stroke') && !c4.some((c) => c.op === 'fill'), '虚线只描边不填充');
let pen: Call | null = null;
for (const c of c4) {
  if (c.op === 'moveTo') pen = c;
  else if (c.op === 'lineTo') {
    if (!pen || Math.hypot(c.x! - pen.x!, c.y! - pen.y!) < 1e-6) problems.push('虚线出现零长段');
    pen = c;
  }
}

const c5 = snap(() => {
  surface.begin();
  surface.circle(50, 50, 30, { grad: ['#ffffff', '#000000'] });
  surface.end();
});
const ring = c5.filter((c) => c.op === 'rect');
ok(ring.length >= 2 && ring.every((b) => b.w! > 0 && b.w! <= 60), '圆形渐变色带应内缩在圆内');
for (const b of ring) {
  const x = b.x! + SCREEN.w / 2;
  const y = SCREEN.h / 2 - (b.y! + b.h!);
  if (Math.hypot(x - 50, y - 50) > 30 + 1e-6 || Math.hypot(x + b.w! - 50, y + b.h! - 50) > 30 + 1e-6) {
    problems.push(`圆形色带越出圆 (${x.toFixed(2)}, ${y.toFixed(2)}, ${b.w}×${b.h})`);
  }
}

const c6 = snap(() => {
  surface.begin();
  for (let i = 0; i < 50; i += 1) surface.circle(i * 2, 10, 1.2, { fill: '#2b1a12', alpha: 0.06 });
  surface.end();
});
ok(c6.filter((c) => c.op === 'circle').length === 0, '半径 ≤ 2 的圆点应走矩形');
ok(c6.filter((c) => c.op === 'fill').length === 1, '同色圆点应合批成一次提交');
ok(c6.find((c) => c.op === 'fill')!.fill!.a === Math.round(255 * 0.06), '透明度应折进颜色');

// ───────── 标签池 ─────────
console.log('── 标签池 ──');

snap(() => {
  surface.begin();
  for (let i = 0; i < 3; i += 1) surface.text(`t${i}`, 10, 10 + i * 10, { size: 12, color: '#ffffff' });
  surface.end();
});
ok(labelRoot.children.length === 3 && labels().length === 3, '首帧应建 3 个标签');
snap(() => {
  surface.begin();
  for (let i = 0; i < 5; i += 1) surface.text(`t${i}`, 10, 10 + i * 10, { size: 12, color: '#ffffff' });
  surface.end();
});
ok(labelRoot.children.length === 5 && labels().length === 5, '标签不够时应扩容');
ok(labels()[4].string === 't4', '新标签内容应正确');
snap(() => {
  surface.begin();
  surface.text('only', 10, 10, { size: 12, color: '#ffffff', outline: '#2b1a12', outlineW: 2 });
  surface.end();
});
ok(labelRoot.children.length === 5 && labels().length === 1, '多余的标签应停用而不是销毁');
ok(labels()[0].string === 'only' && labels()[0].enableOutline && labels()[0].outlineWidth === 2, '描边应写进标签');

// ───────── 真实屏幕 ─────────
console.log('── 真实屏幕走 cc 后端 ──');

const app = new App();
const draw = (tag: string): { fills: number; strokes: number; shapes: number } => {
  calls().length = 0;
  app.draw(frame);
  return validate(tag);
};

const home = draw('首页');
ok(home.shapes > 1000, `首页应画满背景圆点（实得 ${home.shapes} 个图元）`);
ok(home.fills <= 300, `同色图元应合批（${home.shapes} 个图元只提交了 ${home.fills} 次）`);

app.tap('home:prep');
draw('备战');
app.tap('prep:tree');
draw('技能树');
app.tap('tab:home');
app.tap('home:debug');
draw('调试·编队');
app.tap('debug:tab:num');
draw('调试·数值');
app.tap('debug:tab:node');
draw('调试·节点');
app.tap('debug:tab:slot');
app.tap('debug:back');
app.tap('home:fight');
app.tap('prep:fight');
let frames = 0;
for (let guard = 0; app.screen === 'battle' && guard < 200000; guard += 1) {
  app.tick(16);
  if (guard % 6 === 0) {
    draw('战斗');
    frames += 1;
  }
}
draw(app.screen === 'win' ? '胜利' : '战报');
ok(app.screen !== 'battle' && frames > 10, '战斗应能演完');

store.applyPreset('weak');
store.setStageLevel(20);
app.tap('home:fight');
app.tap('prep:fight');
for (let guard = 0; app.screen === 'battle' && guard < 200000; guard += 1) app.tick(16);
draw('失败战报');
ok(app.screen === 'report', '裸队打第 20 层应落到失败战报');

for (const p of problems.slice(0, 12)) {
  failed += 1;
  console.log(`  ✘ ${p}`);
}
console.log(
  failed === 0
    ? `cc 后端冒烟：全部通过（战斗 ${frames} 帧 · 首页 ${home.shapes} 图元 / ${home.fills} 次提交）`
    : `cc 后端冒烟：${failed} 处失败`,
);
process.exit(failed === 0 ? 0 : 1);

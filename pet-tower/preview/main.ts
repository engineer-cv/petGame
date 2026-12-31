// 浏览器预览入口：与小游戏共用同一份屏幕代码，只是把绘制后端换成 canvas2d。
// 用途：本机截图验证布局与交互（正式包见 assets/main.ts）。

import { App } from '../assets/app';
import * as store from '../assets/state/store';
import type { KV } from '../assets/state/store';
import { Canvas2dSurface } from '../assets/ui/backends/canvas2d';
import { hitAt, withHits } from '../assets/ui/surface';
import { SCREEN } from '../assets/ui/theme';

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 2));
canvas.width = SCREEN.w * dpr;
canvas.height = SCREEN.h * dpr;

const ctx = canvas.getContext('2d');
if (!ctx) throw new Error('2d context unavailable');

const frame = withHits(new Canvas2dSurface(ctx, dpr, SCREEN.w, SCREEN.h));
const mem = new Map<string, string>();
const kv: KV = {
  get: (k) => mem.get(k) ?? null,
  set: (k, v) => {
    mem.set(k, v);
  },
};
const app = new App(kv);

let last = performance.now();
const loop = (now: number): void => {
  const dt = Math.min(100, now - last);
  last = now;
  app.tick(dt);
  if (app.dirty || app.animating) app.draw(frame);
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);

canvas.addEventListener('pointerdown', (e) => {
  const r = canvas.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width) * SCREEN.w;
  const y = ((e.clientY - r.top) / r.height) * SCREEN.h;
  const hit = hitAt(frame.hits, x, y);
  if (hit) app.tap(hit.id);
});

(window as unknown as { petTower: unknown }).petTower = { app, frame, store, SCREEN };

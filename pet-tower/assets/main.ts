// 入口：场景启动后用代码搭出 Canvas + 相机 + 舞台，再把 App 接到 cc 后端上。
// 项目不手写场景文件 —— 只要在编辑器里建一个空场景并设为启动场景即可。

import {
  Camera,
  Canvas,
  Color,
  Component,
  Director,
  EventTouch,
  Input,
  Layers,
  Node,
  ResolutionPolicy,
  UITransform,
  _decorator,
  director,
  input,
  view,
} from 'cc';
import { App } from './app';
import { CcSurface } from './ui/backends/cc';
import { hitAt, withHits } from './ui/surface';
import type { Frame } from './ui/surface';
import { SCREEN } from './ui/theme';
import { capsuleBottomRatio, fallbackSafeTop, kv } from './platform';

const { ccclass } = _decorator;

let stage: Node | null = null;
let frame: Frame | null = null;
let app: App | null = null;
let scale = 1;
let safe = 0;

@ccclass('PetTowerRoot')
class PetTowerRoot extends Component {
  update(dt: number): void {
    if (!app || !frame) return;
    app.tick(dt * 1000);
    if (app.dirty || app.animating) app.draw(frame);
  }
}

/** 右上角胶囊按钮会盖住顶栏右侧（首页的调试面板入口正好在那儿），所以舞台整体缩到胶囊下面、底边仍贴住屏幕底 */
function layout(): void {
  if (!stage) return;
  const vs = view.getVisibleSize();
  const ratio = capsuleBottomRatio();
  const top = Math.min(72, ratio === null ? fallbackSafeTop : ratio * vs.height);
  const s = Math.min((vs.height - top) / SCREEN.h, vs.width / SCREEN.w);
  if (!Number.isFinite(s) || s <= 0) return;
  safe = top;
  scale = s;
  stage.setScale(s, s, 1);
  stage.setPosition(0, -safe / 2, 0);
}

function onTouch(e: EventTouch): void {
  if (!app || !frame) return;
  const vs = view.getVisibleSize();
  const p = e.getUILocation();
  const dx = (p.x - vs.width / 2) / scale + SCREEN.w / 2;
  const dy = SCREEN.h / 2 - (p.y - vs.height / 2 + safe / 2) / scale;
  const hit = hitAt(frame.hits, dx, dy);
  if (hit) app.tap(hit.id);
}

function boot(): void {
  const scene = director.getScene();
  if (!scene || scene.getChildByName('PetTowerCanvas')) return;

  // 宽度钉死 375、高度跟着机型走：SHOW_ALL 会把可视区锁成设计分辨率并在四周留黑边，
  // FIXED_WIDTH 下 view.getVisibleSize() 才是「屏幕实际露出的世界单位」，layout() 才能把舞台铺满。
  view.setDesignResolutionSize(SCREEN.w, SCREEN.h, ResolutionPolicy.FIXED_WIDTH);

  const canvasNode = new Node('PetTowerCanvas');
  canvasNode.layer = Layers.Enum.UI_2D;
  canvasNode.addComponent(UITransform);
  const canvas = canvasNode.addComponent(Canvas);

  const camNode = new Node('PetTowerCamera');
  camNode.layer = Layers.Enum.UI_2D;
  const cam = camNode.addComponent(Camera);
  cam.projection = Camera.ProjectionType.ORTHO;
  cam.clearFlags = Camera.ClearFlag.SOLID_COLOR;
  cam.clearColor = new Color(0xbf, 0xe6, 0xff, 0xff); // 背景顶色，舞台上方留白与它一致
  cam.visibility = Layers.Enum.UI_2D;
  cam.priority = 10;
  cam.near = 1;
  cam.far = 2000;
  camNode.setPosition(0, 0, 1000);
  canvasNode.addChild(camNode);
  canvas.cameraComponent = cam;
  scene.addChild(canvasNode);

  stage = new Node('Stage');
  stage.layer = Layers.Enum.UI_2D;
  canvasNode.addChild(stage);
  layout();

  frame = withHits(new CcSurface(stage));
  app = new App(kv);
  canvasNode.addComponent(PetTowerRoot);
}

view.on('canvas-resize', layout);
input.on(Input.EventType.TOUCH_END, onTouch);
director.on(Director.EVENT_AFTER_SCENE_LAUNCH, boot);
if (director.getScene()) boot();

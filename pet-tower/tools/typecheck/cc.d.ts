// 仅用于本机类型检查的 cc 引擎声明（工具目录，不进 Cocos 打包）。
// 引擎本体没装，这里只声明本项目用到的那部分 API —— 它能挡住拼写 / 参数个数 / 自身不一致，
// 但不能证明与真实引擎签名完全一致。

declare module 'cc' {
  export class Color {
    r: number;
    g: number;
    b: number;
    a: number;
    constructor(r?: number, g?: number, b?: number, a?: number);
  }

  export class Vec2 {
    x: number;
    y: number;
    constructor(x?: number, y?: number);
  }

  export class Node {
    name: string;
    layer: number;
    active: boolean;
    constructor(name?: string);
    addChild(child: Node): void;
    getChildByName(name: string): Node | null;
    addComponent<T extends Component>(ctor: new (...args: never[]) => T): T;
    setPosition(x: number, y: number, z?: number): void;
    setScale(x: number, y: number, z?: number): void;
    setRotationFromEuler(x: number, y: number, z: number): void;
  }

  export class Component {
    node: Node;
  }

  export class UITransform extends Component {
    setAnchorPoint(x: number, y: number): void;
  }

  export class UIOpacity extends Component {
    opacity: number;
  }

  export class Graphics extends Component {
    fillColor: Color;
    strokeColor: Color;
    lineWidth: number;
    clear(): void;
    rect(x: number, y: number, w: number, h: number): void;
    roundRect(x: number, y: number, w: number, h: number, r: number): void;
    circle(cx: number, cy: number, r: number): void;
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    close(): void;
    fill(): void;
    stroke(): void;
  }

  export class Label extends Component {
    static CacheMode: { readonly NONE: number };
    static Overflow: { readonly NONE: number };
    string: string;
    fontSize: number;
    lineHeight: number;
    isBold: boolean;
    useSystemFont: boolean;
    fontFamily: string;
    color: Color;
    enableOutline: boolean;
    outlineColor: Color;
    outlineWidth: number;
    enableShadow: boolean;
    shadowColor: Color;
    shadowOffset: Vec2;
    shadowBlur: number;
    cacheMode: number;
    overflow: number;
  }

  export class Camera extends Component {
    static ProjectionType: { readonly ORTHO: number };
    static ClearFlag: { readonly SOLID_COLOR: number };
    projection: number;
    clearFlags: number;
    clearColor: Color;
    visibility: number;
    near: number;
    far: number;
    priority: number;
  }

  export class Canvas extends Component {
    cameraComponent: Camera | null;
  }

  export class EventTouch {
    getUILocation(): Vec2;
  }

  export class Input {
    static EventType: { readonly TOUCH_END: string };
  }

  export class Director {
    static EVENT_AFTER_SCENE_LAUNCH: string;
  }

  export enum ResolutionPolicy {
    EXACT_FIT = 0,
    NO_BORDER = 1,
    SHOW_ALL = 2,
    FIXED_HEIGHT = 3,
    FIXED_WIDTH = 4,
  }

  export const Layers: { Enum: { readonly UI_2D: number; readonly DEFAULT: number } };

  export const _decorator: { ccclass(name?: string): ClassDecorator };

  export const director: {
    on(type: string, cb: () => void): void;
    getScene(): Node | null;
  };

  export const input: { on(type: string, cb: (e: EventTouch) => void): void };

  export const view: {
    setDesignResolutionSize(w: number, h: number, policy: ResolutionPolicy): void;
    getVisibleSize(): { width: number; height: number };
    on(type: string, cb: () => void): void;
  };

  export const sys: {
    localStorage: {
      getItem(key: string): string | null;
      setItem(key: string, value: string): void;
    } | null;
  };
}

declare module 'cc/env' {
  export const WECHAT: boolean;
  export const BYTEDANCE: boolean;
  export const MINIGAME: boolean;
}

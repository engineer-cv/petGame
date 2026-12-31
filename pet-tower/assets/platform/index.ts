// 平台层：只回答「存档怎么读写」和「右上角胶囊按钮在哪」。
// §10.0 demo 范围不含分享 / 广告 / 支付，所以这里不提供这些封装。

import { sys } from 'cc';
import { BYTEDANCE, MINIGAME, WECHAT } from 'cc/env';
import type { KV } from '../state/store';

interface WindowInfo {
  windowHeight?: number;
  statusBarHeight?: number;
}

interface MiniApi {
  getStorageSync(key: string): unknown;
  setStorageSync(key: string, value: string): void;
  getMenuButtonBoundingClientRect?(): { top?: number; height?: number; bottom?: number };
  getWindowInfo?(): WindowInfo;
  getSystemInfoSync?(): WindowInfo;
}

declare const wx: MiniApi | undefined;
declare const tt: MiniApi | undefined;

function pickApi(): MiniApi | null {
  if (WECHAT && typeof wx !== 'undefined') return wx;
  if (BYTEDANCE && typeof tt !== 'undefined') return tt;
  return null;
}

const api = pickApi();

export const kv: KV = {
  get(key) {
    if (api) {
      const v = api.getStorageSync(key);
      return typeof v === 'string' && v !== '' ? v : null;
    }
    const ls = sys.localStorage;
    return ls ? ls.getItem(key) : null;
  },
  set(key, value) {
    if (api) {
      api.setStorageSync(key, value);
      return;
    }
    const ls = sys.localStorage;
    if (ls) ls.setItem(key, value);
  },
};

/**
 * 右上角胶囊按钮底边占窗口高度的比例。
 * 拿不到胶囊矩形时退化成「状态栏高度 + 胶囊自身 32 + 上下留白」的估算；连状态栏都拿不到就返回 null，由入口按平台常量兜底。
 */
export function capsuleBottomRatio(): number | null {
  if (!api) return null;
  const info = api.getWindowInfo?.() ?? api.getSystemInfoSync?.();
  const h = info?.windowHeight;
  if (typeof h !== 'number' || !(h > 0)) return null;
  const rect = api.getMenuButtonBoundingClientRect?.();
  const bottom = typeof rect?.bottom === 'number' && rect.bottom > 0 ? rect.bottom : null;
  const px = bottom ?? (typeof info?.statusBarHeight === 'number' ? info.statusBarHeight + 40 : null);
  if (px === null || !(px > 0)) return null;
  const ratio = px / h;
  return Number.isFinite(ratio) ? ratio : null;
}

/** 拿不到任何平台信息时的兜底留白（设计单位）；浏览器构建没有胶囊按钮，所以是 0 */
export const fallbackSafeTop = MINIGAME ? 44 : 0;

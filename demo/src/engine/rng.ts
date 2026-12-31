// roll 点：仅用于速度相同单位的相对顺序（§4.2）。
// 种子由服务端生成、不持久化、不接受客户端指定（§12.1）。

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 为每个单位抽一个固定的 tie-break 值（回合内不再变） */
export function rollTies(uids: string[], seed: number): Map<string, number> {
  const rand = mulberry32(seed);
  const out = new Map<string, number>();
  for (const uid of [...uids].sort()) out.set(uid, Math.floor(rand() * 1000000));
  return out;
}

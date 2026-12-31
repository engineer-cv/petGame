// 文本度量与折行。两套后端共用同一套估算值，保证布局在双端一致
// （cc 的 Label 不暴露测量接口，canvas2d 的 measureText 又依赖本机字体）。

/** 单字符宽度估算（px） */
function charWidth(ch: string, size: number, num: boolean): number {
  const code = ch.charCodeAt(0);
  if (code >= 0x2000) return size; // CJK / 全角标点 / 箭头 / 星号
  if (ch === ' ') return size * 0.3;
  if (code >= 0x30 && code <= 0x39) return size * (num ? 0.54 : 0.56);
  if (code >= 0x41 && code <= 0x5a) return size * 0.64;
  if (code >= 0x61 && code <= 0x7a) return size * 0.55;
  return size * 0.36;
}

export function textWidth(s: string, size: number, num = false, spacing = 0): number {
  let w = 0;
  for (const ch of s) w += charWidth(ch, size, num) + spacing;
  return Math.max(0, w - (s.length > 0 ? spacing : 0));
}

/** 按最大宽度折行；CJK 逐字断行，西文按空格断词 */
export function wrapText(s: string, size: number, maxWidth: number, num = false): string[] {
  const lines: string[] = [];
  for (const para of s.split('\n')) {
    let line = '';
    let width = 0;
    let word = '';
    let wordWidth = 0;
    const flushWord = (): void => {
      if (word === '') return;
      line += word;
      width += wordWidth;
      word = '';
      wordWidth = 0;
    };
    for (const ch of para) {
      const cw = charWidth(ch, size, num);
      const breakable = ch.charCodeAt(0) < 0x2000 && ch !== ' ';
      if (breakable) {
        word += ch;
        wordWidth += cw;
        if (width + wordWidth > maxWidth && line !== '') {
          lines.push(line.trimEnd());
          line = '';
          width = 0;
        }
        continue;
      }
      flushWord();
      if (width + cw > maxWidth && line !== '') {
        lines.push(line.trimEnd());
        line = '';
        width = 0;
      }
      line += ch;
      width += cw;
    }
    flushWord();
    lines.push(line.trimEnd());
  }
  return lines;
}

/** 截断到一行，超出部分用 … */
export function ellipsis(s: string, size: number, maxWidth: number, num = false): string {
  if (textWidth(s, size, num) <= maxWidth) return s;
  let out = '';
  let width = 0;
  for (const ch of s) {
    const cw = charWidth(ch, size, num);
    if (width + cw + size > maxWidth) break;
    out += ch;
    width += cw;
  }
  return `${out}…`;
}

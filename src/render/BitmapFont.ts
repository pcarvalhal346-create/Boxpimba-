import type { DrawOpts, SpriteBatch } from './SpriteBatch';

/** Metrics of the bitmap font in art/sheets/font (small 8×12 cells, big 14×22 cells). */
export const FONT = { advance: 7, lineHeight: 11, bigAdvance: 13, bigLineHeight: 21 } as const;

function glyph(ch: string, big: boolean, batch: SpriteBatch): string | null {
  const code = ch.toUpperCase().charCodeAt(0);
  const name = (big ? 'F' : 'f') + code;
  return batch.atlas.frames[name] ? name : null;
}

export function textWidth(s: string, big = false): number {
  return s.length * (big ? FONT.bigAdvance : FONT.advance) + 1;
}

/** draws text with its top-left at (x, y); align: 0 left, 0.5 centre, 1 right */
export function drawText(
  batch: SpriteBatch,
  s: string,
  x: number,
  y: number,
  big = false,
  align = 0,
  o?: DrawOpts,
): void {
  const adv = big ? FONT.bigAdvance : FONT.advance;
  let cx = Math.round(x - textWidth(s, big) * align);
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (ch !== ' ') {
      const g = glyph(ch, big, batch);
      if (g) batch.draw(g, cx, y, o);
    }
    cx += adv;
  }
}

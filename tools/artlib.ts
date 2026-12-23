/**
 * Shared pixel-art source loader/compositor used by build-art and validate-art.
 *
 * Source format (all hand-authored, see ART_DIRECTION.md):
 *  - art/palette.json                 master palette (name -> #rrggbb)
 *  - art/<group>/<id>/sheet.json      sheet definition: char->colour map, part files, frames, anims
 *  - art/<group>/<id>/*.px            text grids. "@part <name>" starts a part; each following line is a pixel row;
 *                                     '.' (or space) is transparent, any other char is a key of sheet.colors.
 *
 * Frame layer ops are deterministic placements of authored parts plus flat-colour authored shapes
 * (rect/poly/line) used for large flat areas such as the ring mat. Nothing here is procedural.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const ART_DIR = path.join(ROOT, 'art');

export type RGBA = [number, number, number, number];

export interface Part {
  name: string;
  w: number;
  h: number;
  rows: string[];
  file: string;
}

export type LayerOp =
  | {
      part: string;
      at: [number, number];
      flip?: boolean;
      flipY?: boolean;
      remap?: Record<string, string>;
      scale?: number;
    }
  | { rect: [number, number, number, number]; c: string }
  | { poly: [number, number][]; c: string }
  | { line: [number, number, number, number]; c: string }
  | { tile: string; at: [number, number]; count: [number, number]; step: [number, number]; flip?: boolean }
  | { dither: [number, number, number, number]; c: string; phase?: number }
  /** Draw another (usually helper "_name") frame of the same sheet at an offset. */
  | { sub: string; at?: [number, number]; flip?: boolean };

export interface FrameDef {
  cell?: [number, number];
  pivot?: [number, number];
  layers: LayerOp[];
  px?: [number, number, string][];
  outline?: string;
  /** Copy of another frame plus extra layers drawn on top. */
  base?: string;
  shift?: [number, number];
  remap?: Record<string, string>;
}

export interface AnimDef {
  frames: [string, number][];
  loop?: boolean;
  events?: Record<string, number>;
}

export interface SheetDef {
  id: string;
  kind: 'opponent' | 'player' | 'referee' | 'portrait' | 'ui' | 'fx' | 'stage' | 'font' | 'crowd' | 'icon';
  cell: [number, number];
  pivot: [number, number];
  maxColors: number;
  colors: Record<string, string>;
  parts: string[];
  /** imported raster parts (from tools/import-image.ts): name -> png path relative to the sheet */
  pngParts?: Record<string, string>;
  frames: Record<string, FrameDef>;
  anims?: Record<string, AnimDef>;
  /** Do not trim transparent borders (e.g. full-screen backgrounds, font glyph cells). */
  noTrim?: boolean;
  /** Extra outputs: frames exported as standalone PNG files (UI images, icons). */
  export?: Record<string, { frame: string; scale: number; out: string }>;
}

export interface Sheet {
  def: SheetDef;
  dir: string;
  parts: Map<string, Part>;
  rgba: Map<string, RGBA>;
}

export interface Bitmap {
  w: number;
  h: number;
  /** palette char per pixel, '' = transparent */
  px: string[];
}

export function loadPalette(): Record<string, string> {
  const p = JSON.parse(fs.readFileSync(path.join(ART_DIR, 'palette.json'), 'utf8')) as {
    colors: Record<string, string>;
  };
  return p.colors;
}

export function hexToRgba(hex: string): RGBA {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
}

export function findSheets(): string[] {
  const out: string[] = [];
  for (const group of ['fighters', 'sheets']) {
    const g = path.join(ART_DIR, group);
    if (!fs.existsSync(g)) continue;
    for (const id of fs.readdirSync(g).sort()) {
      const f = path.join(g, id, 'sheet.json');
      if (fs.existsSync(f)) out.push(f);
    }
  }
  return out;
}

export function parsePxFile(file: string): Part[] {
  const text = fs.readFileSync(file, 'utf8').replace(/\r/g, '');
  const parts: Part[] = [];
  // "@part name mirror" -> rows are the left half, mirrored (even width);
  // "mirror1" shares the centre column (odd width). Used for symmetric front views.
  const mirrors = new Map<Part, number>();
  let cur: Part | null = null;
  for (const raw of text.split('\n')) {
    if (raw.startsWith('#')) continue;
    if (raw.startsWith('@part ')) {
      const [name, mode] = raw.slice(6).trim().split(/\s+/);
      cur = { name: name!, w: 0, h: 0, rows: [], file };
      mirrors.set(cur, mode === 'mirror' ? 2 : mode === 'mirror1' ? 1 : 0);
      parts.push(cur);
      continue;
    }
    if (!cur) continue;
    const line = raw.replace(/\s+$/, '');
    if (line.length === 0) {
      cur = null;
      continue;
    }
    cur.rows.push(line);
  }
  for (const p of parts) {
    const m = mirrors.get(p) ?? 0;
    if (m) {
      const hw = Math.max(...p.rows.map((r) => r.length));
      p.rows = p.rows.map((r) => {
        const l = r.padEnd(hw, '.');
        const rr = [...l].reverse().join('');
        return l + (m === 1 ? rr.slice(1) : rr);
      });
    }
    p.h = p.rows.length;
    p.w = Math.max(...p.rows.map((r) => r.length));
  }
  return parts;
}

export function loadSheet(sheetFile: string, palette: Record<string, string>): Sheet {
  const def = JSON.parse(fs.readFileSync(sheetFile, 'utf8')) as SheetDef;
  const dir = path.dirname(sheetFile);
  const parts = new Map<string, Part>();
  for (const pf of def.parts) {
    for (const p of parsePxFile(path.join(dir, pf))) {
      if (parts.has(p.name)) throw new Error(`${def.id}: duplicate part "${p.name}"`);
      parts.set(p.name, p);
    }
  }
  const rgba = new Map<string, RGBA>();
  const byHex = new Map<string, string>();
  for (const [ch, name] of Object.entries(def.colors)) {
    const hex = palette[name];
    if (!hex) throw new Error(`${def.id}: colour "${name}" (key '${ch}') not in master palette`);
    rgba.set(ch, hexToRgba(hex));
    if (!byHex.has(hex.toLowerCase())) byHex.set(hex.toLowerCase(), ch);
  }
  for (const [name, rel] of Object.entries(def.pngParts ?? {})) {
    if (parts.has(name)) throw new Error(`${def.id}: duplicate part "${name}"`);
    const png = PNG.sync.read(fs.readFileSync(path.join(dir, rel)));
    const rows: string[] = [];
    for (let y = 0; y < png.height; y++) {
      let row = '';
      for (let x = 0; x < png.width; x++) {
        const i = (y * png.width + x) * 4;
        if (png.data[i + 3]! < 128) {
          row += '.';
          continue;
        }
        const hex = '#' + [0, 1, 2].map((k) => png.data[i + k]!.toString(16).padStart(2, '0')).join('');
        const ch = byHex.get(hex);
        if (!ch) throw new Error(`${def.id}: png part ${name} has colour ${hex} not mapped in sheet.colors`);
        row += ch;
      }
      rows.push(row);
    }
    parts.set(name, { name, w: png.width, h: png.height, rows, file: rel });
  }
  return { def, dir, parts, rgba };
}

function newBitmap(w: number, h: number): Bitmap {
  return { w, h, px: new Array<string>(w * h).fill('') };
}

function put(b: Bitmap, x: number, y: number, c: string): void {
  if (x < 0 || y < 0 || x >= b.w || y >= b.h) return;
  b.px[y * b.w + x] = c === '.' ? '' : c;
}

function drawPart(
  b: Bitmap,
  part: Part,
  ax: number,
  ay: number,
  flip = false,
  flipY = false,
  remap?: Record<string, string>,
  scale = 1,
) {
  for (let y = 0; y < part.h; y++) {
    const row = part.rows[y] ?? '';
    for (let x = 0; x < part.w; x++) {
      let ch = row[x] ?? '.';
      if (ch === '.' || ch === ' ') continue;
      if (remap && remap[ch]) ch = remap[ch]!;
      const dx = flip ? part.w - 1 - x : x;
      const dy = flipY ? part.h - 1 - y : y;
      // integer block scale for chunky title glyphs (authored at 1x, still 1 texel = 1 arena pixel)
      for (let sy = 0; sy < scale; sy++)
        for (let sx = 0; sx < scale; sx++) put(b, ax + dx * scale + sx, ay + dy * scale + sy, ch);
    }
  }
}

function fillPoly(b: Bitmap, pts: [number, number][], c: string) {
  let minY = Infinity,
    maxY = -Infinity;
  for (const [, y] of pts) {
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
    const xs: number[] = [];
    const sy = y + 0.5;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!;
      const bb = pts[(i + 1) % pts.length]!;
      if ((a[1] <= sy && bb[1] > sy) || (bb[1] <= sy && a[1] > sy)) {
        xs.push(a[0] + ((sy - a[1]) / (bb[1] - a[1])) * (bb[0] - a[0]));
      }
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      for (let x = Math.round(xs[i]!); x < Math.round(xs[i + 1]!); x++) put(b, x, y, c);
    }
  }
}

function drawLine(b: Bitmap, x0: number, y0: number, x1: number, y1: number, c: string) {
  const dx = Math.abs(x1 - x0),
    dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1,
    sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    put(b, x0, y0, c);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
}

export function composeFrame(sheet: Sheet, name: string, depth = 0): Bitmap {
  const fd = sheet.def.frames[name];
  if (!fd) throw new Error(`${sheet.def.id}: unknown frame "${name}"`);
  if (depth > 8) throw new Error(`${sheet.def.id}: frame base recursion at "${name}"`);
  const [cw, ch] = fd.cell ?? sheet.def.cell;
  let b = newBitmap(cw, ch);
  if (fd.base) {
    const base = composeFrame(sheet, fd.base, depth + 1);
    const [sx, sy] = fd.shift ?? [0, 0];
    for (let y = 0; y < base.h; y++)
      for (let x = 0; x < base.w; x++) {
        const c = base.px[y * base.w + x]!;
        if (c) put(b, x + sx, y + sy, c);
      }
  }
  for (const op of fd.layers) {
    if ('sub' in op) {
      const sb = composeFrame(sheet, op.sub, depth + 1);
      const [ox, oy] = op.at ?? [0, 0];
      for (let y = 0; y < sb.h; y++)
        for (let x = 0; x < sb.w; x++) {
          const c = sb.px[y * sb.w + x]!;
          if (c) put(b, (op.flip ? sb.w - 1 - x : x) + ox, y + oy, c);
        }
    } else if ('part' in op) {
      const p = sheet.parts.get(op.part);
      if (!p) throw new Error(`${sheet.def.id}/${name}: unknown part "${op.part}"`);
      drawPart(b, p, op.at[0], op.at[1], op.flip, op.flipY, op.remap, op.scale ?? 1);
    } else if ('rect' in op) {
      const [x, y, w, h] = op.rect;
      for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) put(b, xx, yy, op.c);
    } else if ('poly' in op) {
      fillPoly(b, op.poly, op.c);
    } else if ('line' in op) {
      drawLine(b, ...op.line, op.c);
    } else if ('tile' in op) {
      const p = sheet.parts.get(op.tile);
      if (!p) throw new Error(`${sheet.def.id}/${name}: unknown tile part "${op.tile}"`);
      for (let j = 0; j < op.count[1]; j++)
        for (let i = 0; i < op.count[0]; i++)
          drawPart(b, p, op.at[0] + i * op.step[0], op.at[1] + j * op.step[1], op.flip);
    } else if ('dither' in op) {
      const [x, y, w, h] = op.dither;
      const ph = op.phase ?? 0;
      for (let yy = y; yy < y + h; yy++)
        for (let xx = x; xx < x + w; xx++) if ((xx + yy + ph) % 2 === 0) put(b, xx, yy, op.c);
    }
  }
  if (fd.remap) {
    for (let i = 0; i < b.px.length; i++) {
      const c = b.px[i]!;
      if (c && fd.remap[c]) b.px[i] = fd.remap[c]!;
    }
  }
  for (const [x, y, c] of fd.px ?? []) put(b, x, y, c);
  if (fd.outline) b = outline(b, fd.outline);
  return b;
}

/** Outer 1px silhouette outline (equivalent to an editor's "outline" command). */
function outline(b: Bitmap, c: string): Bitmap {
  const o: Bitmap = { w: b.w, h: b.h, px: b.px.slice() };
  for (let y = 0; y < b.h; y++)
    for (let x = 0; x < b.w; x++) {
      if (b.px[y * b.w + x]) continue;
      const n =
        (x > 0 && b.px[y * b.w + x - 1]) ||
        (x < b.w - 1 && b.px[y * b.w + x + 1]) ||
        (y > 0 && b.px[(y - 1) * b.w + x]) ||
        (y < b.h - 1 && b.px[(y + 1) * b.w + x]);
      if (n) o.px[y * b.w + x] = c;
    }
  return o;
}

export function trimBounds(b: Bitmap): { x: number; y: number; w: number; h: number } {
  let x0 = b.w,
    y0 = b.h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < b.h; y++)
    for (let x = 0; x < b.w; x++)
      if (b.px[y * b.w + x]) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
  if (x1 < 0) return { x: 0, y: 0, w: 1, h: 1 };
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/**
 * Imports a painted / AI-generated reference sheet into pixel-art parts (CLAUDE.md VIII.3, option 1):
 *   crop -> binary alpha -> area-average downscale to game resolution -> optional hue recolour
 *   -> quantise to the character's palette subset (master palette) -> orphan-pixel cleanup -> dark selout outline.
 * Output: one PNG per crop in <sheetDir>/imported/, consumed by build-art as "png parts".
 * Every imported frame must still be reviewed in the x4 preview and fixed by hand (px overrides / authored parts).
 *
 * Usage: npm run art:import -- art/fighters/toze/import.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { ROOT, hexToRgba, loadPalette } from './artlib';

interface Recolor {
  /** hue range in degrees (wraps if from > to) */
  hue: [number, number];
  minSat?: number;
  minVal?: number;
  maxVal?: number;
  /** optional source-pixel bounding box (fraction of crop) to restrict the recolour */
  region?: [number, number, number, number];
  toHue: number;
  satScale?: number;
  valScale?: number;
}
interface ImportSpec {
  source: string;
  scale: number;
  alphaThreshold: number;
  palette: string[];
  outlineColor?: string;
  recolor?: Recolor[];
  /** grid: [cols, rows] of the source sheet; crops reference cells by [col,row] */
  grid?: [number, number];
  crops: Record<string, { cell?: [number, number]; box?: [number, number, number, number]; recolor?: Recolor[] }>;
  /**
   * segment: sprites in painted sheets often cross the grid lines (a glove reaching into the next
   * cell). With segment on, connected components are labelled on the whole sheet and each one
   * belongs to the cell holding most of its pixels; crops grow by `margin` source px on every side
   * so overflowing parts are kept and neighbours' parts are excluded.
   */
  segment?: boolean;
  margin?: number;
  outDir: string;
  /** pixels darker than this luminance (0..1) become the outline colour (clean, single dark tone) */
  darkToOutline?: number;
}

const specFile = process.argv[2];
if (!specFile) throw new Error('usage: import-image <spec.json>');
const spec = JSON.parse(fs.readFileSync(specFile, 'utf8')) as ImportSpec;
const master = loadPalette();
const pal = spec.palette.map((n) => {
  const h = master[n];
  if (!h) throw new Error(`palette colour ${n} not in master palette`);
  return { name: n, rgb: hexToRgba(h) };
});
const src = PNG.sync.read(fs.readFileSync(path.join(ROOT, spec.source)));

function rgb2hsv(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    d = mx - mn;
  let h = 0;
  if (d) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, mx ? d / mx : 0, mx];
}
function hsv2rgb(h: number, s: number, v: number): [number, number, number] {
  const c = v * s,
    x = c * (1 - Math.abs(((h / 60) % 2) - 1)),
    m = v - c;
  const [r, g, b] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}
function inHue(h: number, [a, b]: [number, number]) {
  return a <= b ? h >= a && h <= b : h >= a || h <= b;
}
function nearest(r: number, g: number, b: number) {
  let best = pal[0]!,
    bd = Infinity;
  for (const p of pal) {
    // weighted RGB distance (perceptual-ish)
    const dr = r - p.rgb[0],
      dg = g - p.rgb[1],
      db = b - p.rgb[2];
    const rm = (r + p.rgb[0]) / 2;
    const d = (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

// ---- whole-sheet component labelling (segment mode)
let labels: Int32Array | null = null;
let owner: number[] = [];
function labelSheet(cols: number, rows: number): void {
  const W = src.width,
    H = src.height;
  labels = new Int32Array(W * H).fill(-1);
  const counts: Map<number, number>[] = [];
  let next = 0;
  const stack: number[] = [];
  for (let i = 0; i < W * H; i++) {
    if (labels[i] !== -1 || src.data[i * 4 + 3]! < spec.alphaThreshold) continue;
    const id = next++;
    const cc = new Map<number, number>();
    counts.push(cc);
    labels[i] = id;
    stack.push(i);
    while (stack.length) {
      const j = stack.pop()!;
      const x = j % W,
        y = (j / W) | 0;
      const cell =
        Math.min(cols - 1, Math.floor((x / W) * cols)) + Math.min(rows - 1, Math.floor((y / H) * rows)) * cols;
      cc.set(cell, (cc.get(cell) ?? 0) + 1);
      for (const k of [j - 1, j + 1, j - W, j + W]) {
        if (k < 0 || k >= W * H) continue;
        if ((k === j - 1 && x === 0) || (k === j + 1 && x === W - 1)) continue;
        if (labels[k] === -1 && src.data[k * 4 + 3]! >= spec.alphaThreshold) {
          labels[k] = id;
          stack.push(k);
        }
      }
    }
  }
  owner = counts.map((cc) => {
    let best = -1,
      bn = -1;
    for (const [c, n] of cc) if (n > bn) [best, bn] = [c, n];
    return best;
  });
}

/** alpha of an absolute source pixel for a crop owned by `cellIdx` (-1 = no ownership filter) */
function srcIndex(x: number, y: number, cellIdx: number): number {
  if (x < 0 || y < 0 || x >= src.width || y >= src.height) return -1;
  const i = y * src.width + x;
  if (cellIdx >= 0 && labels) {
    const l = labels[i]!;
    if (l < 0 || owner[l] !== cellIdx) return -1;
  }
  return i * 4;
}

function processCrop(name: string, box: [number, number, number, number], extra: Recolor[], cellIdx = -1) {
  const [bx, by, bw, bh] = box;
  // 1) binary alpha bbox inside the crop
  let x0 = bw,
    y0 = bh,
    x1 = -1,
    y1 = -1;
  const A = (x: number, y: number) => {
    const i = srcIndex(bx + x, by + y, cellIdx);
    return i < 0 ? 0 : src.data[i + 3]!;
  };
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++)
      if (A(x, y) >= spec.alphaThreshold) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
  if (x1 < 0) throw new Error(`${name}: empty crop`);
  // keep horizontal frame of reference: output covers the whole crop width so poses stay aligned
  const ow = Math.round(bw * spec.scale),
    oh = Math.round((y1 + 1) * spec.scale);
  const out = new PNG({ width: ow, height: oh });
  out.data.fill(0);
  const recolors = [...(spec.recolor ?? []), ...extra];
  const inv = 1 / spec.scale;
  const idx: (string | null)[] = new Array(ow * oh).fill(null);
  for (let oy = 0; oy < oh; oy++)
    for (let ox = 0; ox < ow; ox++) {
      // area average over the source footprint, alpha-weighted
      let r = 0,
        g = 0,
        b = 0,
        wsum = 0,
        cover = 0,
        n = 0;
      const sx0 = Math.floor(ox * inv),
        sx1 = Math.floor((ox + 1) * inv),
        sy0 = Math.floor(oy * inv),
        sy1 = Math.floor((oy + 1) * inv);
      for (let sy = sy0; sy < Math.max(sy1, sy0 + 1); sy++)
        for (let sx = sx0; sx < Math.max(sx1, sx0 + 1); sx++) {
          if (sx >= bw || sy >= bh) continue;
          n++;
          const i = srcIndex(bx + sx, by + sy, cellIdx);
          const a = i < 0 ? 0 : src.data[i + 3]!;
          if (a < spec.alphaThreshold) continue;
          cover++;
          r += src.data[i]!;
          g += src.data[i + 1]!;
          b += src.data[i + 2]!;
          wsum++;
        }
      if (!wsum || cover / n < 0.5) continue;
      r /= wsum;
      g /= wsum;
      b /= wsum;
      const [h, s, v] = rgb2hsv(r, g, b);
      const fx = (ox * inv) / bw,
        fy = (oy * inv) / bh;
      for (const rc of recolors) {
        if (!inHue(h, rc.hue)) continue;
        if (s < (rc.minSat ?? 0) || v < (rc.minVal ?? 0) || v > (rc.maxVal ?? 1)) continue;
        if (rc.region && (fx < rc.region[0] || fy < rc.region[1] || fx > rc.region[2] || fy > rc.region[3])) continue;
        [r, g, b] = hsv2rgb(rc.toHue, Math.min(1, s * (rc.satScale ?? 1)), Math.min(1, v * (rc.valScale ?? 1)));
        break;
      }
      const lum = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
      idx[oy * ow + ox] =
        spec.darkToOutline !== undefined && lum < spec.darkToOutline && spec.outlineColor
          ? spec.outlineColor
          : nearest(r, g, b).name;
    }
  // 1b) remove connected components touching the output border: they are fragments of neighbouring cells
  {
    const seen = new Uint8Array(ow * oh);
    const comps: { px: number[]; touches: boolean }[] = [];
    for (let i = 0; i < ow * oh; i++) {
      if (seen[i] || idx[i] === null) continue;
      const comp: number[] = [];
      let touches = false;
      const stack = [i];
      seen[i] = 1;
      while (stack.length) {
        const j = stack.pop()!;
        comp.push(j);
        const x = j % ow,
          y = (j / ow) | 0;
        if (x === 0 || x === ow - 1 || y === 0) touches = true;
        for (const [nx, ny] of [
          [x - 1, y],
          [x + 1, y],
          [x, y - 1],
          [x, y + 1],
        ] as const) {
          if (nx < 0 || ny < 0 || nx >= ow || ny >= oh) continue;
          const k = ny * ow + nx;
          if (!seen[k] && idx[k] !== null) {
            seen[k] = 1;
            stack.push(k);
          }
        }
      }
      comps.push({ px: comp, touches });
    }
    // the largest component is the character itself and is always kept
    const largest = comps.reduce((a, b) => (b.px.length > a.px.length ? b : a), comps[0]!);
    let feet = 0;
    for (const j of largest.px) feet = Math.max(feet, (j / ow) | 0);
    const below = (c: { px: number[] }) => c.px.every((j) => ((j / ow) | 0) > feet - 6);
    for (const c of comps)
      if (c !== largest && (c.touches || c.px.length < 6 || below(c))) for (const j of c.px) idx[j] = null;
  }
  // 2) orphan cleanup: a pixel unlike all 4 neighbours takes the most common neighbour colour
  const get = (x: number, y: number) => (x < 0 || y < 0 || x >= ow || y >= oh ? null : idx[y * ow + x]!);
  const copy = idx.slice();
  for (let y = 0; y < oh; y++)
    for (let x = 0; x < ow; x++) {
      const c = get(x, y);
      const nb = [get(x - 1, y), get(x + 1, y), get(x, y - 1), get(x, y + 1)];
      if (c === null) {
        // fill single-pixel holes
        if (nb.every((q) => q !== null)) copy[y * ow + x] = nb[0]!;
        continue;
      }
      if (nb.filter((q) => q === null).length >= 3) {
        copy[y * ow + x] = null; // stray speck
        continue;
      }
      if (nb.some((q) => q === c)) continue;
      const count = new Map<string, number>();
      for (const q of nb) if (q) count.set(q, (count.get(q) ?? 0) + 1);
      let bestC = c,
        bestN = 0;
      for (const [k, v] of count)
        if (v > bestN) {
          bestN = v;
          bestC = k;
        }
      copy[y * ow + x] = bestC;
    }
  // 3) silhouette outline (selout): boundary pixels become the outline colour
  if (spec.outlineColor)
    for (let y = 0; y < oh; y++)
      for (let x = 0; x < ow; x++) {
        if (copy[y * ow + x] === null) continue;
        const edge = [
          [x - 1, y],
          [x + 1, y],
          [x, y - 1],
          [x, y + 1],
        ].some(([a, b]) => a! < 0 || b! < 0 || a! >= ow || b! >= oh || copy[b! * ow + a!] === null);
        if (edge) idx[y * ow + x] = spec.outlineColor;
        else idx[y * ow + x] = copy[y * ow + x]!;
      }
  else for (let i = 0; i < idx.length; i++) idx[i] = copy[i]!;
  for (let i = 0; i < idx.length; i++) {
    const c = idx[i];
    if (!c) continue;
    const p = pal.find((q) => q.name === c)!;
    out.data[i * 4] = p.rgb[0];
    out.data[i * 4 + 1] = p.rgb[1];
    out.data[i * 4 + 2] = p.rgb[2];
    out.data[i * 4 + 3] = 255;
  }
  const dir = path.join(path.dirname(specFile!), spec.outDir);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}.png`), PNG.sync.write(out));
  console.log(`  ${name}: ${ow}x${oh}`);
}

if (spec.segment && spec.grid) labelSheet(spec.grid[0], spec.grid[1]);
for (const [name, c] of Object.entries(spec.crops)) {
  let box = c.box;
  let cellIdx = -1;
  if (!box && c.cell && spec.grid) {
    const cw = src.width / spec.grid[0],
      ch = src.height / spec.grid[1];
    const m = spec.segment ? (spec.margin ?? 0) : 0;
    box = [
      Math.round(c.cell[0] * cw) - m,
      Math.round(c.cell[1] * ch) - m,
      Math.round(cw) + 2 * m,
      Math.round(ch) + 2 * m,
    ];
    if (spec.segment) cellIdx = c.cell[0] + c.cell[1] * spec.grid[0];
  }
  if (!box) throw new Error(`${name}: needs box or cell`);
  processCrop(name, box, c.recolor ?? [], cellIdx);
}

/**
 * Compiles hand-authored pixel art sources into texture atlases (assets/atlases/<id>.png|.json)
 * and x4 contact-sheet previews (art/previews/<id>.png) for visual review.
 *
 * Usage: npm run art:build [-- <sheetId> ...]
 */
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { ART_DIR, ROOT, Bitmap, Sheet, composeFrame, findSheets, loadPalette, loadSheet, trimBounds } from './artlib';

const PAD = 2;
const PREVIEW_SCALE = 4;

export interface AtlasFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  /** trim offset inside the logical cell */
  ox: number;
  oy: number;
  /** logical cell size */
  cw: number;
  ch: number;
  /** pivot inside the logical cell */
  pvx: number;
  pvy: number;
}

interface Placed {
  name: string;
  bmp: Bitmap;
  trim: { x: number; y: number; w: number; h: number };
  x: number;
  y: number;
}

function pack(items: Placed[]): { w: number; h: number } {
  const sorted = [...items].sort((a, b) => b.trim.h - a.trim.h || b.trim.w - a.trim.w);
  const widths = [128, 256, 512, 1024, 2048];
  for (const W of widths) {
    let x = PAD,
      y = PAD,
      rowH = 0,
      ok = true;
    for (const it of sorted) {
      if (it.trim.w + PAD * 2 > W) {
        ok = false;
        break;
      }
      if (x + it.trim.w + PAD > W) {
        x = PAD;
        y += rowH + PAD;
        rowH = 0;
      }
      it.x = x;
      it.y = y;
      x += it.trim.w + PAD;
      rowH = Math.max(rowH, it.trim.h);
    }
    const usedH = y + rowH + PAD;
    if (!ok) continue;
    let H = 64;
    while (H < usedH) H *= 2;
    if (H <= W * 2 && H <= 2048) return { w: W, h: H };
  }
  throw new Error('atlas exceeds 2048x2048');
}

function setPx(png: PNG, x: number, y: number, c: [number, number, number, number]) {
  if (x < 0 || y < 0 || x >= png.width || y >= png.height) return;
  const i = (y * png.width + x) * 4;
  png.data[i] = c[0];
  png.data[i + 1] = c[1];
  png.data[i + 2] = c[2];
  png.data[i + 3] = c[3];
}

function buildSheet(sheet: Sheet): void {
  const { def } = sheet;
  const items: Placed[] = [];
  for (const name of Object.keys(def.frames)) {
    if (name.startsWith('_')) continue; // helper frames are only used via "sub"
    const bmp = composeFrame(sheet, name);
    const trim = def.noTrim ? { x: 0, y: 0, w: bmp.w, h: bmp.h } : trimBounds(bmp);
    items.push({ name, bmp, trim, x: 0, y: 0 });
  }
  const size = pack(items);
  const png = new PNG({ width: size.w, height: size.h });
  png.data.fill(0);
  const frames: Record<string, AtlasFrame> = {};
  for (const it of items) {
    const { bmp, trim } = it;
    for (let y = -1; y <= trim.h; y++)
      for (let x = -1; x <= trim.w; x++) {
        // 1px extrude of edge pixels into the padding (anti-bleeding)
        const sx = Math.min(Math.max(x, 0), trim.w - 1) + trim.x;
        const sy = Math.min(Math.max(y, 0), trim.h - 1) + trim.y;
        const c = bmp.px[sy * bmp.w + sx];
        if (!c) continue;
        const col = sheet.rgba.get(c);
        if (!col) throw new Error(`${def.id}/${it.name}: char '${c}' has no colour mapping`);
        setPx(png, it.x + x, it.y + y, col);
      }
    const fd = def.frames[it.name]!;
    const pivot = fd.pivot ?? def.pivot;
    frames[it.name] = {
      x: it.x,
      y: it.y,
      w: trim.w,
      h: trim.h,
      ox: trim.x,
      oy: trim.y,
      cw: bmp.w,
      ch: bmp.h,
      pvx: pivot[0],
      pvy: pivot[1],
    };
  }
  const outDir = path.join(ROOT, 'assets', 'atlases');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, `${def.id}.png`), PNG.sync.write(png));
  fs.writeFileSync(
    path.join(outDir, `${def.id}.json`),
    JSON.stringify(
      { id: def.id, image: `${def.id}.png`, size: [size.w, size.h], frames, anims: def.anims ?? {} },
      null,
      1,
    ),
  );

  // exports (UI images / icons)
  for (const [key, ex] of Object.entries(def.export ?? {})) {
    const bmp = composeFrame(sheet, ex.frame);
    const out = new PNG({ width: bmp.w * ex.scale, height: bmp.h * ex.scale });
    out.data.fill(0);
    for (let y = 0; y < out.height; y++)
      for (let x = 0; x < out.width; x++) {
        const c = bmp.px[Math.floor(y / ex.scale) * bmp.w + Math.floor(x / ex.scale)];
        if (c) setPx(out, x, y, sheet.rgba.get(c)!);
      }
    const op = path.join(ROOT, ex.out);
    fs.mkdirSync(path.dirname(op), { recursive: true });
    fs.writeFileSync(op, PNG.sync.write(out));
    console.log(`  export ${key} -> ${ex.out}`);
  }

  writePreview(sheet, items);
  console.log(`✔ ${def.id}: ${items.length} frames, atlas ${size.w}x${size.h}`);
}

function writePreview(sheet: Sheet, items: Placed[]) {
  const S = PREVIEW_SCALE;
  const maxW = 2400;
  const gap = 4;
  // layout cells left-to-right in definition order
  let x = gap,
    y = gap,
    rowH = 0,
    W = 0;
  const pos: [number, number][] = [];
  for (const it of items) {
    const w = it.bmp.w * S,
      h = it.bmp.h * S;
    if (x + w + gap > maxW && x > gap) {
      x = gap;
      y += rowH + gap;
      rowH = 0;
    }
    pos.push([x, y]);
    x += w + gap;
    rowH = Math.max(rowH, h);
    W = Math.max(W, x);
  }
  const H = y + rowH + gap;
  const png = new PNG({ width: W, height: H });
  for (let i = 0; i < W * H; i++) {
    png.data[i * 4] = 40;
    png.data[i * 4 + 1] = 32;
    png.data[i * 4 + 2] = 48;
    png.data[i * 4 + 3] = 255;
  }
  items.forEach((it, idx) => {
    const [px, py] = pos[idx]!;
    for (let yy = 0; yy < it.bmp.h * S; yy++)
      for (let xx = 0; xx < it.bmp.w * S; xx++) {
        const c = it.bmp.px[Math.floor(yy / S) * it.bmp.w + Math.floor(xx / S)];
        const checker = (Math.floor(xx / 8) + Math.floor(yy / 8)) % 2 ? 120 : 140;
        setPx(png, px + xx, py + yy, c ? sheet.rgba.get(c)! : [checker, checker + 8, checker, 255]);
      }
  });
  fs.writeFileSync(path.join(ART_DIR, 'previews', `${sheet.def.id}.png`), PNG.sync.write(png));
  console.log(`  preview order: ${items.map((i, n) => `${n}:${i.name}`).join(' ')}`);
}

const only = process.argv.slice(2);
const palette = loadPalette();
for (const f of findSheets()) {
  const sheet = loadSheet(f, palette);
  if (only.length && !only.includes(sheet.def.id)) continue;
  buildSheet(sheet);
}

/**
 * Validates art sources and built atlases (CLAUDE.md VIII.3):
 * cell sizes per kind, pivots inside cells, colours in master palette, colour count limit,
 * no semi-transparent pixels, every animation frame exists, atlas frames do not overlap and atlas is up to date.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { ROOT, composeFrame, findSheets, loadPalette, loadSheet } from './artlib';

const KIND_CELLS: Partial<Record<string, [number, number]>> = {
  opponent: [128, 128],
  player: [128, 128],
  referee: [48, 96],
  portrait: [64, 64],
};

const errors: string[] = [];
const err = (m: string) => errors.push(m);
const palette = loadPalette();
let frames = 0;

for (const file of findSheets()) {
  const sheet = loadSheet(file, palette);
  const { def } = sheet;
  const expect = KIND_CELLS[def.kind];
  if (expect && (def.cell[0] !== expect[0] || def.cell[1] !== expect[1]))
    err(`${def.id}: default cell ${def.cell} != ${expect} for kind ${def.kind}`);
  const usedChars = new Set<string>();
  for (const [name, fd] of Object.entries(def.frames)) {
    const bmp = composeFrame(sheet, name);
    for (const c of bmp.px) if (c) usedChars.add(c);
    if (name.startsWith('_')) continue;
    frames++;
    const pv = fd.pivot ?? def.pivot;
    if (pv[0] < 0 || pv[1] < 0 || pv[0] > bmp.w || pv[1] > bmp.h) err(`${def.id}/${name}: pivot ${pv} outside cell`);
    for (const c of bmp.px) if (c && !sheet.rgba.has(c)) err(`${def.id}/${name}: char '${c}' not mapped`);
  }
  const colours = new Set([...usedChars].map((c) => def.colors[c]));
  if (colours.size > def.maxColors) err(`${def.id}: uses ${colours.size} colours > limit ${def.maxColors}`);
  for (const [an, a] of Object.entries(def.anims ?? {}))
    for (const [fn, dur] of a.frames) {
      if (!def.frames[fn]) err(`${def.id}: anim ${an} references missing frame ${fn}`);
      if (!(dur > 0)) err(`${def.id}: anim ${an} has non-positive duration`);
    }

  // built atlas checks
  const dir = path.join(ROOT, 'assets', 'atlases');
  const pngFile = path.join(dir, `${def.id}.png`);
  const jsonFile = path.join(dir, `${def.id}.json`);
  if (!fs.existsSync(pngFile) || !fs.existsSync(jsonFile)) {
    err(`${def.id}: atlas not built (run npm run art:build)`);
    continue;
  }
  const png = PNG.sync.read(fs.readFileSync(pngFile));
  const atlas = JSON.parse(fs.readFileSync(jsonFile, 'utf8')) as {
    frames: Record<string, { x: number; y: number; w: number; h: number }>;
  };
  const allowed = new Set(
    Object.values(def.colors).map((n) => {
      const h = palette[n]!;
      return h.toLowerCase();
    }),
  );
  for (let i = 0; i < png.width * png.height; i++) {
    const a = png.data[i * 4 + 3]!;
    if (a !== 0 && a !== 255) {
      err(`${def.id}: semi-transparent pixel in atlas`);
      break;
    }
    if (a === 255) {
      const hex =
        '#' +
        [0, 1, 2].map((k) => png.data[i * 4 + k]!.toString(16).padStart(2, '0')).join('');
      if (!allowed.has(hex)) {
        err(`${def.id}: atlas colour ${hex} not in sheet palette`);
        break;
      }
    }
  }
  const rects = Object.entries(atlas.frames);
  for (const name of Object.keys(def.frames))
    if (!name.startsWith('_') && !atlas.frames[name]) err(`${def.id}: frame ${name} missing from atlas (stale build?)`);
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const [na, a] = rects[i]!;
      const [nb, b] = rects[j]!;
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)
        err(`${def.id}: atlas overlap ${na} / ${nb}`);
    }
}

if (errors.length) {
  console.error(errors.map((e) => '✖ ' + e).join('\n'));
  process.exit(1);
}
console.log(`art:check OK — ${frames} frames validated`);

/**
 * App icons (CLAUDE.md VIII.2): a 64×64 pixel-art composition built from existing atlas frames
 * (Kiko's victory pose over a ring-light backdrop), scaled up with nearest neighbour only.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { ROOT } from './artlib';

interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
  ox: number;
  oy: number;
  cw: number;
  ch: number;
  pvx: number;
  pvy: number;
}

function loadAtlas(id: string): { png: PNG; frames: Record<string, Frame> } {
  const dir = path.join(ROOT, 'assets/atlases');
  const json = JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8')) as { frames: Record<string, Frame> };
  return { png: PNG.sync.read(fs.readFileSync(path.join(dir, `${id}.png`))), frames: json.frames };
}

const S = 64;
const img = new PNG({ width: S, height: S });
const put = (x: number, y: number, r: number, g: number, b: number): void => {
  if (x < 0 || y < 0 || x >= S || y >= S) return;
  const i = (y * S + x) * 4;
  img.data[i] = r;
  img.data[i + 1] = g;
  img.data[i + 2] = b;
  img.data[i + 3] = 255;
};
// backdrop: purple night with a gold spotlight disc and ring ropes (palette colours)
for (let y = 0; y < S; y++)
  for (let x = 0; x < S; x++) {
    const d = Math.hypot(x - 32, y - 30);
    if (d < 24) put(x, y, 0x68, 0x30, 0xa0);
    else put(x, y, 0x28, 0x20, 0x3c);
  }
for (let x = 0; x < S; x++) {
  put(x, 44, 0xd0, 0x28, 0x28);
  put(x, 50, 0xf8, 0xf8, 0xf8);
}
for (let y = 56; y < S; y++) for (let x = 0; x < S; x++) put(x, y, 0x30, 0x50, 0xc8);

// Kiko's victory pose, downscaled 2:1 by picking opaque pixels (keeps hard edges)
const kiko = loadAtlas('kiko');
const f = kiko.frames['victory']!;
const scale = 2;
const left = 32 - Math.round((f.pvx - f.ox) / scale);
const top = 62 - Math.round((f.pvy - f.oy) / scale);
for (let y = 0; y < Math.ceil(f.h / scale); y++)
  for (let x = 0; x < Math.ceil(f.w / scale); x++) {
    let hit = -1;
    // prefer the darkest opaque pixel in the 2×2 block so the outline survives
    let best = 1e9;
    for (let dy = 0; dy < scale; dy++)
      for (let dx = 0; dx < scale; dx++) {
        const sx = f.x + x * scale + dx,
          sy = f.y + y * scale + dy;
        if (sx >= f.x + f.w || sy >= f.y + f.h) continue;
        const i = (sy * kiko.png.width + sx) * 4;
        if (kiko.png.data[i + 3]! < 128) continue;
        const lum = kiko.png.data[i]! + kiko.png.data[i + 1]! + kiko.png.data[i + 2]!;
        const edge = dx === 0 && dy === 0 ? 0 : 1;
        if (lum + edge * 40 < best) {
          best = lum + edge * 40;
          hit = i;
        }
      }
    if (hit >= 0) put(left + x, top + y, kiko.png.data[hit]!, kiko.png.data[hit + 1]!, kiko.png.data[hit + 2]!);
  }

function scaled(size: number, pad: number): PNG {
  const out = new PNG({ width: size, height: size });
  const inner = size - pad * 2;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const sx = Math.min(S - 1, Math.max(0, Math.floor(((x - pad) / inner) * S)));
      const sy = Math.min(S - 1, Math.max(0, Math.floor(((y - pad) / inner) * S)));
      const inside = x >= pad && y >= pad && x < size - pad && y < size - pad;
      const i = (sy * S + sx) * 4,
        o = (y * size + x) * 4;
      if (inside) {
        out.data[o] = img.data[i]!;
        out.data[o + 1] = img.data[i + 1]!;
        out.data[o + 2] = img.data[i + 2]!;
      } else {
        out.data[o] = 0x28;
        out.data[o + 1] = 0x20;
        out.data[o + 2] = 0x3c;
      }
      out.data[o + 3] = 255;
    }
  return out;
}
const dir = path.join(ROOT, 'public/icons');
fs.mkdirSync(dir, { recursive: true });
const write = (name: string, png: PNG): void => fs.writeFileSync(path.join(dir, name), PNG.sync.write(png));
write('icon-192.png', scaled(192, 0));
write('icon-512.png', scaled(512, 0));
write('icon-maskable-512.png', scaled(512, 64)); // safe zone: content inside the central 80%
write('apple-touch-icon.png', scaled(180, 0));
write('icon-1024.png', scaled(1024, 0));
console.log('icons written to public/icons');

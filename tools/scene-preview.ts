/**
 * Composes built atlas frames into a 256x240 arena mock-up (x3) for art review.
 * Usage: tsx tools/scene-preview.ts out.png "sheet:frame:x:y" ...   (x,y = pivot position in arena px)
 */
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { ROOT } from './artlib';

const [out, ...specs] = process.argv.slice(2);
if (!out) throw new Error('usage: scene-preview out.png sheet:frame:x:y ...');
const W = Number(process.env.SCENE_W ?? 400),
  H = Number(process.env.SCENE_H ?? 180),
  S = 3;
const canvas = new PNG({ width: W * S, height: H * S });
const atlases = new Map<string, { png: PNG; json: { frames: Record<string, Record<string, number>> } }>();
function atlas(id: string) {
  let a = atlases.get(id);
  if (!a) {
    const dir = path.join(ROOT, 'assets', 'atlases');
    a = {
      png: PNG.sync.read(fs.readFileSync(path.join(dir, `${id}.png`))),
      json: JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8')),
    };
    atlases.set(id, a);
  }
  return a;
}
for (const spec of specs) {
  const [id, frame, xs, ys, flip] = spec.split(':');
  const a = atlas(id!);
  const f = a.json.frames[frame!];
  if (!f) throw new Error(`no frame ${spec}`);
  const x0 = Number(xs) - f.pvx! + f.ox!;
  const y0 = Number(ys) - f.pvy! + f.oy!;
  for (let y = 0; y < f.h!; y++)
    for (let x = 0; x < f.w!; x++) {
      const si = ((f.y! + y) * a.png.width + f.x! + x) * 4;
      if (a.png.data[si + 3]! < 128) continue;
      const dxp = flip ? f.w! - 1 - x : x;
      for (let sy = 0; sy < S; sy++)
        for (let sx = 0; sx < S; sx++) {
          const px = (x0 + dxp) * S + sx,
            py = (y0 + y) * S + sy;
          if (px < 0 || py < 0 || px >= W * S || py >= H * S) continue;
          const di = (py * W * S + px) * 4;
          for (let c = 0; c < 4; c++) canvas.data[di + c] = a.png.data[si + c]!;
        }
    }
}
fs.writeFileSync(out, PNG.sync.write(canvas));
console.log('wrote', out);

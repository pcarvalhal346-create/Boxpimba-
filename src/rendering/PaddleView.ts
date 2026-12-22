import { Group } from 'three';
import { PADDLE } from '../config/gameplay';
import { ELEMENTS, type Element } from '../elements/elements';
import { damp } from '../utils/math';
import { CrystalMesh } from './crystal';
import { Decal, type Decals } from './Decals';
import { facetGeometry, gem, loft, octagon } from './facets';
import { partsFor, type Part, type PartShape } from './paddleParts';

export const GLYPH: Readonly<Record<Element, number>> = { ice: Decal.ice, fire: Decal.fire, energy: Decal.energy };
const HULL = 0x7b88bd;
const PLAIN = 0xcfd9ff;

export interface PaddleLook { x: number; y: number; width: number; zones: readonly Element[]; disabled: readonly number[]; stacks?: ReadonlyMap<string, number>;
  /** Element on a paddle without zones */
  carried?: Element | null }

const MAX_PARTS = 40;
/** Seconds an added part takes to grow, and the pause before it starts */
const GROW = 0.7;
const GROW_DELAY = 0.45;

/** Three (or five) cut crystals set in a dark hull. Rebuilt only when the zones or the width change. */
export class PaddleView extends Group {
  private zones: CrystalMesh[] = [];
  private hull: CrystalMesh | null = null;
  private key = '';
  private flash: number[] = [];
  private dim: number[] = [];
  private recoil = 0;
  private lean = 0;
  private lastX = 0;
  private parts: Part[] = [];
  private readonly born = new Map<string, number>();
  private stackKey = '';
  private fired = 0;
  private readonly shapes: Readonly<Record<PartShape, CrystalMesh>> = {
    blade: new CrystalMesh(facetGeometry(loft([
      { pts: [[1, 0], [0.55, 0.45], [0, 1], [-0.55, 0.45], [-1, 0], [0, -0.12]], z: 0 }, { pts: [[0.2, 0.06], [0.12, 0.4], [0, 0.8], [-0.12, 0.4], [-0.2, 0.06], [0, 0]], z: 0.12 },
    ])), MAX_PARTS),
    barrel: new CrystalMesh(facetGeometry(loft([
      { pts: octagon(1, 1, 0.35), z: 0 }, { pts: octagon(1, 1, 0.35), z: 0.1 }, { pts: octagon(0.5, 0.86, 0.2), z: 0.2 },
    ])), MAX_PARTS),
    gem: new CrystalMesh(facetGeometry(gem([1, 1, 0.6, 0], [0.92, 0.92, 0.55, 0.07], [0.45, 0.45, 0.26, 0.17])), MAX_PARTS),
  };
  private charge = 0;

  constructor() {
    super();
    this.shapes.barrel.edge = 0.6;
    this.add(...Object.values(this.shapes));
  }

  /** Guns recoil when they shoot */
  fire(): void {
    this.fired = 1;
  }
  /** Everything the upgrades have added, drawn below and beside the zones */
  private drawParts(p: PaddleLook, decals: Decals, y: number, dt: number, time: number, scale: number, angle: number): void {
    const key = p.stacks ? [...p.stacks].join() : '';
    if (key !== this.stackKey) {
      this.stackKey = key;
      this.parts = partsFor(p.stacks ?? new Map());
      const live = new Set(this.parts.map((q) => q.key));
      for (const k of this.born.keys()) if (!live.has(k)) this.born.delete(k);
    }
    this.fired *= 1 - damp(14, dt);
    const n: Record<PartShape, number> = { blade: 0, barrel: 0, gem: 0 };
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    this.parts.forEach((q, i) => {
      if (n[q.shape] >= MAX_PARTS) return;
      const age = this.born.get(q.key) ?? -GROW_DELAY;
      if (age < GROW) this.born.set(q.key, age + dt);
      const k = Math.min(1, Math.max(0, age / GROW));
      const pop = k <= 0 ? 0.001 : 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2);
      let ox = q.u * (p.width / 2);
      let oy = q.y;
      let spin = q.spin;
      let s = pop;
      if (q.motion === 'recoil') oy -= this.fired * 0.12;
      else if (q.motion === 'orbit') {
        ox += Math.cos(time * 2.6 + i * 2.1) * 0.13;
        oy += Math.sin(time * 2.6 + i * 2.1) * 0.05;
      } else if (q.motion === 'breathe') s *= 1 + Math.sin(time * 2.4 + i) * 0.05;
      else spin -= this.lean * 1.6 * Math.sign(q.u || 1) * (q.shape === 'blade' ? 1 : 0);
      const x = p.x + (ox * cos - oy * sin) * scale;
      const py = y + (ox * sin + oy * cos) * scale;
      const m = this.shapes[q.shape];
      m.place(n[q.shape], x, py, q.z * scale, q.sx * s * scale, q.sy * s * scale, scale * Math.max(0.01, Math.min(1, s)), spin + angle);
      m.paint(n[q.shape]++, q.color, 0, 0, k > 0 && k < 1 ? (1 - k) * 0.9 : 0, 0, i * 0.29, 0, q.glow);
      if (k > 0 && k < 1) decals.draw(Decal.halo, x, py, 0.3, 0.9 * scale, 0.9 * scale, q.color, 1.3 * (1 - k));
    });
    for (const shape of ['blade', 'barrel', 'gem'] as const) this.shapes[shape].commit(n[shape]);
  }

  private build(width: number, zones: readonly (Element | null)[]): void {
    this.clearParts();
    const n = zones.length;
    const hw = width / 2;
    const hh = PADDLE.height / 2;
    const w = width / n;
    const gap = 0.022;
    zones.forEach((_, i) => {
      const x0 = -hw + i * w + (i ? gap : 0);
      const x1 = x0 + w - (i ? gap : 0) - (i < n - 1 ? gap : 0);
      const cx = (x0 + x1) / 2;
      const half = (x1 - x0) / 2;
      const left = i === 0 ? 0.15 : 0.012;
      const right = i === n - 1 ? 0.15 : 0.012;
      // Outline with bevels only on the paddle's outer ends
      const shape = (inset: number, insetY: number): [number, number][] => {
        const a = half - inset;
        const b = hh - insetY;
        return [[a, -b + right], [a, b - right], [a - right, b], [-a + left, b], [-a, b - left], [-a, -b + left], [-a + left, -b], [a - right, -b]];
      };
      const mesh = new CrystalMesh(facetGeometry(loft([{ pts: shape(0, 0), z: 0.06 }, { pts: shape(0, 0), z: 0.2 }, { pts: shape(0.05, 0.085), z: 0.32 }])), 1);
      mesh.userData.cx = cx;
      this.zones.push(mesh);
      this.add(mesh);
    });
    const hull = (g: number, h: number, drop: number): [number, number][] =>
      [[hw + g, -hh + 0.04 - drop], [hw + g + 0.1, 0], [hw + g - 0.06, hh * 0.55], [-hw - g + 0.06, hh * 0.55], [-hw - g - 0.1, 0], [-hw - g, -hh + 0.04 - drop], [-hw * 0.45, -hh - h], [hw * 0.45, -hh - h]];
    this.hull = new CrystalMesh(facetGeometry(loft([{ pts: hull(0.06, 0.2, 0.02), z: -0.05 }, { pts: hull(0.06, 0.2, 0.02), z: 0.08 }, { pts: hull(-0.02, 0.1, -0.04), z: 0.15 }])), 1);
    this.hull.edge = 0.25;
    this.add(this.hull);
    this.flash = zones.map(() => 0);
    this.dim = zones.map(() => 0);
  }
  private clearParts(): void {
    for (const z of this.zones) z.release();
    this.hull?.release();
    this.zones = [];
    this.hull = null;
  }

  hit(zone: number, perfect: boolean): void {
    this.flash[zone] = perfect ? 1 : 0.55;
    this.recoil = perfect ? 1 : 0.7;
  }

  /** Forgets which parts were already shown, so a new run or a resumed one starts clean */
  resetParts(stacks: ReadonlyMap<string, number>): void {
    this.stackKey = '';
    this.born.clear();
    for (const q of partsFor(stacks)) this.born.set(q.key, GROW);
  }

  update(p: PaddleLook, decals: Decals, dt: number, time: number, scale = 1, spin = 0): void {
    const zones = p.zones.length ? p.zones : [p.carried ?? null];
    const key = `${p.width.toFixed(3)}|${p.zones.join()}`;
    if (key !== this.key) {
      this.key = key;
      this.build(p.width, zones);
      this.lastX = p.x;
    }
    this.recoil *= 1 - damp(13, dt);
    const speed = dt > 0 ? (p.x - this.lastX) / dt : 0;
    this.lastX = p.x;
    this.lean += (Math.max(-1, Math.min(1, speed / 22)) * -0.075 - this.lean) * damp(16, dt);
    this.charge += dt;

    const y = p.y - this.recoil * 0.11 + Math.sin(time * 2.2) * 0.012;
    const cos = Math.cos(this.lean + spin);
    const sin = Math.sin(this.lean + spin);
    const wave = this.recoil * 0.05;
    this.zones.forEach((m, i) => {
      const cx = m.userData.cx as number;
      const id = zones[i] ?? null;
      const color = id ? ELEMENTS[id].color : PLAIN;
      this.flash[i]! *= 1 - damp(9, dt);
      const off = (p.disabled[i] ?? 0) > 0;
      this.dim[i]! += ((off ? 1 : 0) - this.dim[i]!) * damp(12, dt);
      const px = p.x + cx * cos * scale;
      const py = y + cx * sin * scale;
      const f = this.flash[i]!;
      m.place(0, px, py - f * wave, f * 0.06, scale * (1 + f * 0.02), scale * (1 + f * 0.1), scale, this.lean + spin);
      const flicker = off ? (Math.sin(time * 40) > 0.86 ? 0.55 : 1) : 0;
      m.paint(0, color, 0, 0, f * 0.55, 0, i * 0.37, 0, (id ? 0.3 : 0.05) + 0.08 * Math.sin(time * 3 + i), Math.max(this.dim[i]! * flicker, 0));
      m.commit(1);
      const lit = 1 - this.dim[i]!;
      const g = 0.115 * scale;
      if (id) decals.draw(GLYPH[id], px, py, 0.36 * scale, g, g, 0xffffff, (0.5 + f * 1.4) * lit);
      decals.draw(Decal.halo, px, py - 0.02, 0.05, (p.width / zones.length) * 0.75 * scale, 0.55 * scale, color, ((id ? 0.2 : 0.08) + f * 0.9) * lit);
    });
    this.hull!.place(0, p.x, y, 0, scale, scale, scale, this.lean + spin);
    this.hull!.paint(0, HULL, 0, 0, this.recoil * 0.12);
    this.hull!.commit(1);
    this.drawParts(p, decals, y, dt, time, scale, this.lean + spin);
  }
}

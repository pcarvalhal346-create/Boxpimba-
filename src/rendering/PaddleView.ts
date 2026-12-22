import { Group } from 'three';
import { PADDLE } from '../config/gameplay';
import { ELEMENTS, type Element } from '../elements/elements';
import { damp } from '../utils/math';
import { CrystalMesh } from './crystal';
import { Decal, type Decals } from './Decals';
import { facetGeometry, loft } from './facets';

export const GLYPH: Readonly<Record<Element, number>> = { ice: Decal.ice, fire: Decal.fire, energy: Decal.energy };
const HULL = 0x7b88bd;

export interface PaddleLook { x: number; y: number; width: number; zones: readonly Element[]; disabled: readonly number[] }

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
  private charge = 0;

  private build(width: number, zones: readonly Element[]): void {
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

  update(p: PaddleLook, decals: Decals, dt: number, time: number, scale = 1, spin = 0): void {
    const key = `${p.width.toFixed(3)}|${p.zones.join()}`;
    if (key !== this.key) {
      this.key = key;
      this.build(p.width, p.zones);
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
      const e = ELEMENTS[p.zones[i]!];
      this.flash[i]! *= 1 - damp(9, dt);
      const off = (p.disabled[i] ?? 0) > 0;
      this.dim[i]! += ((off ? 1 : 0) - this.dim[i]!) * damp(12, dt);
      const px = p.x + cx * cos * scale;
      const py = y + cx * sin * scale;
      const f = this.flash[i]!;
      m.place(0, px, py - f * wave, f * 0.06, scale * (1 + f * 0.02), scale * (1 + f * 0.1), scale, this.lean + spin);
      const flicker = off ? (Math.sin(time * 40) > 0.86 ? 0.55 : 1) : 0;
      m.paint(0, e.color, 0, 0, f * 0.55, 0, i * 0.37, 0, 0.3 + 0.08 * Math.sin(time * 3 + i), Math.max(this.dim[i]! * flicker, 0));
      m.commit(1);
      const lit = 1 - this.dim[i]!;
      const g = 0.115 * scale;
      decals.draw(GLYPH[p.zones[i]!], px, py, 0.36 * scale, g, g, 0xffffff, (0.5 + f * 1.4) * lit);
      decals.draw(Decal.halo, px, py - 0.02, 0.05, (p.width / p.zones.length) * 0.75 * scale, 0.55 * scale, e.color, (0.2 + f * 0.9) * lit);
    });
    this.hull!.place(0, p.x, y, 0, scale, scale, scale, this.lean + spin);
    this.hull!.paint(0, HULL, 0, 0, this.recoil * 0.12);
    this.hull!.commit(1);
  }
}

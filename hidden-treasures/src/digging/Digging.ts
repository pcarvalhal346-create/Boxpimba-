import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/math';
import { MAX_HOLES, type Terrain } from '../world/Terrain';
import { byId } from '../treasures/catalog';
import { addDirt, buildTreasure } from '../treasures/models';
import type { Buried } from '../treasures/spawner';

export const HOLE_R = 0.48;
export const STEP = 0.18;
export const MAX_STAGES = 6;
/** how far off the mark the digger may be and still uncover the object */
export const REACH = 0.66;

const SEG = 18;
const wobble = (i: number, k: number): number => 1 + 0.09 * Math.sin(i * 1.9 + k) + 0.06 * Math.sin(i * 3.3 + k * 2);

export class Hole {
  readonly mesh: THREE.Mesh;
  readonly find = new THREE.Group();
  x = 0;
  y = 0;
  z = 0;
  stages = 0;
  /** drawn depth, eased towards the dug one */
  shown = 0;
  target: Buried | null = null;
  active = false;
  age = 0;
  closing = false;
  private readonly rim = new Float32Array(SEG * 4);

  constructor(readonly index: number) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEG * 5 + 1) * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array((SEG * 5 + 1) * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((SEG * 5 + 1) * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const idx: number[] = [];
    for (let r = 0; r < 4; r++) for (let i = 0; i < SEG; i++) { const a = r * SEG + i, b = r * SEG + ((i + 1) % SEG); idx.push(a, b, a + SEG, b, b + SEG, a + SEG); }
    for (let i = 0; i < SEG; i++) idx.push(4 * SEG + i, 4 * SEG + ((i + 1) % SEG), 5 * SEG);
    // rings run counter-clockwise seen from above
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2]!, idx[i + 1]!];
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
  }

  open(x: number, z: number, t: Terrain, soil: string): void {
    Object.assign(this, { x, z, y: t.height(x, z), stages: 0, shown: 0, target: null, active: true, age: 0, closing: false });
    this.mesh.visible = true;
    this.find.clear();
    const c = new THREE.Color(), top = new THREE.Color(soil), deep = new THREE.Color(soil).multiplyScalar(0.42).lerp(new THREE.Color('#5a3d28'), 0.35);
    const col = this.mesh.geometry.getAttribute('color');
    for (let r = 0; r < 5; r++)
      for (let i = 0; i < SEG; i++) {
        c.copy(top).lerp(deep, [0, 0.12, 0.22, 0.72, 0.9][r]!).multiplyScalar(1 + 0.06 * Math.sin(i * 7 + r));
        col.setXYZ(r * SEG + i, c.r, c.g, c.b);
        if (r < 4) {
          const a = (i / SEG) * 6.2832, rad = HOLE_R * [1.62, 1.24, 0.98, 0.98][r]! * wobble(i, this.index);
          this.rim[r * SEG + i] = t.height(x + Math.cos(a) * rad, z + Math.sin(a) * rad);
        }
      }
    col.setXYZ(5 * SEG, deep.r, deep.g, deep.b);
    col.needsUpdate = true;
  }

  get dug(): number {
    return this.stages * STEP;
  }

  shape(): void {
    const p = this.mesh.geometry.getAttribute('position'), d = this.shown, k = clamp(d / 0.18, 0, 1), lip = 0.05 * k + 0.05 * clamp(d, 0, 1);
    for (let i = 0; i < SEG; i++) {
      const a = (i / SEG) * 6.2832, w = wobble(i, this.index), cx = Math.cos(a), sz = Math.sin(a);
      const put = (r: number, rad: number, y: number): void => void p.setXYZ(r * SEG + i, this.x + cx * HOLE_R * rad * w, y, this.z + sz * HOLE_R * rad * w);
      put(0, 1.62, this.rim[i]! - 0.015);
      put(1, 1.24, this.rim[SEG + i]! + lip * (1 + 0.5 * Math.sin(i * 2.3 + this.index)));
      put(2, 0.98, this.rim[2 * SEG + i]! + lip * 0.35);
      put(3, 0.84, this.y - d * 0.72);
      put(4, 0.52, this.y - d * 0.98);
    }
    p.setXYZ(5 * SEG, this.x, this.y - d * 1.02, this.z);
    p.needsUpdate = true;
  }
}

/** Opens, deepens and quietly refills holes. The terrain shader cuts the surface away above each bowl. */
export class Digging {
  readonly group = new THREE.Group();
  readonly holes = Array.from({ length: MAX_HOLES }, (_, i) => new Hole(i));

  constructor(private readonly terrain: Terrain) {
    for (const h of this.holes) this.group.add(h.mesh, h.find);
  }

  at(x: number, z: number, r = HOLE_R * 1.15): Hole | null {
    let best: Hole | null = null, bd = r;
    for (const h of this.holes) {
      const d = Math.hypot(h.x - x, h.z - z);
      if (h.active && !h.closing && d < bd) [best, bd] = [h, d];
    }
    return best;
  }

  /** one shovelful. Uses the hole under the aim or starts a new one, recycling the oldest */
  dig(x: number, z: number, soil: string, buried: readonly Buried[]): { hole: Hole; state: 'more' | 'found' | 'bottom' } {
    let hole = this.at(x, z);
    if (!hole) {
      hole = this.holes.find((h) => !h.active) ?? this.holes.filter((h) => !this.exposed(h)).sort((a, b) => b.age - a.age)[0] ?? this.holes[0]!;
      hole.open(x, z, this.terrain, soil);
    }
    if (this.exposed(hole)) return { hole, state: 'found' };
    if (hole.stages >= MAX_STAGES) return { hole, state: 'bottom' };
    hole.stages++;
    hole.age = 0;
    if (!hole.target) {
      let bd = REACH;
      for (const b of buried) {
        const d = Math.hypot(b.x - hole.x, b.z - hole.z);
        if (d < bd && b.depth <= hole.dug + STEP * 0.6 && !this.holes.some((h) => h.active && h.target === b)) [hole.target, bd] = [b, d];
      }
      if (hole.target) this.place(hole, hole.target);
    }
    return { hole, state: this.exposed(hole) ? 'found' : hole.stages >= MAX_STAGES ? 'bottom' : 'more' };
  }

  exposed(h: Hole): boolean {
    return h.active && h.target !== null && h.dug >= h.target.depth - 0.02;
  }

  private place(h: Hole, b: Buried): void {
    const g = buildTreasure(byId(b.def), b.condition);
    addDirt(g);
    g.scale.setScalar(0.15);
    // lying back in the soil, tilted so it catches the light
    g.rotation.set(-1.1, b.uid, 0.25);
    h.find.add(g);
    const d = Math.hypot(b.x - h.x, b.z - h.z), k = d > 0 ? Math.min(0.13, d) / d : 0;
    h.find.position.set(h.x + (b.x - h.x) * k, 0, h.z + (b.z - h.z) * k);
  }

  clear(h: Hole): void {
    h.target = null;
    h.find.clear();
  }

  update(dt: number, px: number, pz: number): void {
    for (const h of this.holes) {
      const cut = this.terrain.holes.value[h.index]!;
      if (!h.active) continue;
      h.age += dt;
      // empty holes fill themselves in once the player has moved on
      if (!h.target && h.age > 25 && Math.hypot(h.x - px, h.z - pz) > 14) h.closing = true;
      const before = h.shown;
      h.shown = damp(h.shown, h.closing ? 0 : h.dug, h.closing ? 1.2 : 7, dt);
      if (h.closing && h.shown < 0.015) {
        h.active = false;
        h.mesh.visible = false;
        cut.z = 0;
        continue;
      }
      if (Math.abs(before - h.shown) > 1e-5) h.shape();
      cut.set(h.x, h.z, h.shown > 0.02 ? HOLE_R * 1.02 : 0);
      if (h.target) {
        // half sunk while there is still soil on top, then sitting clear of it
        const bare = this.exposed(h) ? 1 : 0;
        h.find.position.y = damp(h.find.position.y || h.y - h.shown, h.y - h.shown + lerp(-0.05, 0.075, bare), 9, dt);
      }
    }
  }
}

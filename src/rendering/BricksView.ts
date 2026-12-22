import { Group, type ShaderMaterial } from 'three';
import { BALL_Z, type BiomeLook } from '../config/visuals';
import { POWER } from '../config/powers';
import { BRICKS, type Brick, type BrickType } from '../entities/brick';
import { damp } from '../utils/math';
import { CrystalMesh } from './crystal';
import { facetGeometry, gem, type P3 } from './facets';
import { crystalMaterial } from './crystal';
import { glassMaterial } from './glass';

/** Each type has its own cut, so it can be told apart by silhouette as well as by colour. */
const CUTS: Readonly<Record<BrickType, () => P3[][]>> = {
  shard: () => gem([0.49, 0.25, 0.09, 0], [0.49, 0.25, 0.09, 0.14], [0.37, 0.13, 0.05, 0.3]),
  prism: () => gem([0.49, 0.25, 0.05, 0], [0.49, 0.25, 0.05, 0.14], [0.36, 0.012, 0.005, 0.46]),
  bastion: () => gem([0.49, 0.25, 0.12, 0], [0.49, 0.25, 0.12, 0.22], [0.42, 0.185, 0.09, 0.27], [0.42, 0.185, 0.09, 0.4], [0.3, 0.08, 0.04, 0.5]),
  monolith: () => gem([0.49, 0.25, 0.02, 0], [0.49, 0.25, 0.02, 0.42], [0.45, 0.21, 0.02, 0.5]),
  volatile: () => gem([0.49, 0.25, 0.24, 0], [0.49, 0.25, 0.24, 0.12], [0.03, 0.03, 0.02, 0.5]),
  living: () => gem([0.49, 0.25, 0.18, 0], [0.45, 0.22, 0.16, 0.24], [0.3, 0.13, 0.1, 0.4], [0.1, 0.05, 0.04, 0.46]),
  phase: () => gem([0.49, 0.25, 0.02, 0], [0.49, 0.25, 0.02, 0.24], [0.4, 0.16, 0.02, 0.24], [0.33, 0.1, 0.02, 0.08]),
  ember: () => gem([0.49, 0.25, 0.14, 0], [0.34, 0.16, 0.1, 0.42], [0.22, 0.08, 0.05, 0.42], [0.14, 0.04, 0.03, 0.2]),
  drifter: () => gem([0.49, 0.22, 0.21, 0], [0.49, 0.22, 0.21, 0.18], [0.2, 0.14, 0.08, 0.4]),
};
/** Convex stand-ins used when a brick breaks: two cuts have a hollow top, which can't be sliced cleanly */
export const SOLIDS: typeof CUTS = {
  ...CUTS,
  phase: () => gem([0.49, 0.25, 0.02, 0], [0.49, 0.25, 0.02, 0.24]),
  ember: () => gem([0.49, 0.25, 0.14, 0], [0.34, 0.16, 0.1, 0.42]),
};
const EMISSIVE: Partial<Record<BrickType, number>> = { volatile: 0.55, ember: 0.7, phase: 0.25, living: 0.3 };
const TYPES = Object.keys(CUTS) as BrickType[];
const CAPACITY = 88;

interface Fx { flash: number; squash: number; frost: number; burn: number; damage: number; ghost: number; born: number }
const newFx = (born: number): Fx => ({ flash: 0, squash: 0, frost: 0, burn: 0, damage: 0, ghost: 0, born });

export class BricksView extends Group {
  private readonly meshes = new Map<BrickType, CrystalMesh>();
  private readonly fx = new Map<number, Fx>();
  private readonly counts = new Map<BrickType, number>();
  private readonly glass = new Map<BrickType, ShaderMaterial>();
  private now = 0;

  constructor() {
    super();
    for (const t of TYPES) {
      const m = new CrystalMesh(facetGeometry(CUTS[t]()), CAPACITY);
      this.meshes.set(t, m);
      this.add(m);
    }
  }
  /** Swaps the opaque look for traced glass. Materials are made once and kept. */
  setGlass(on: boolean): void {
    for (const [t, m] of this.meshes) {
      if (on && !this.glass.has(t)) this.glass.set(t, glassMaterial(SOLIDS[t]()));
      m.material = on ? this.glass.get(t)! : crystalMaterial();
    }
  }
  reset(): void {
    this.fx.clear();
  }
  hit(b: Brick, strength: number): void {
    const f = this.fx.get(b.id);
    if (!f) return;
    f.flash = Math.max(f.flash, strength);
    f.squash = 1;
  }

  update(bricks: readonly Brick[], look: BiomeLook, dt: number, collapse: number, hole: { x: number; y: number; time: number } | null = null): void {
    this.now += dt;
    for (const t of TYPES) this.counts.set(t, 0);
    for (const b of bricks) {
      let f = this.fx.get(b.id);
      if (!f) {
        // Rows pop in one after another when a level starts
        f = newFx(this.now + b.row * 0.045 + Math.abs(b.x) * 0.02);
        this.fx.set(b.id, f);
      }
      if (!b.alive) {
        f.born = this.now;
        continue;
      }
      const mesh = this.meshes.get(b.type)!;
      const i = this.counts.get(b.type)!;
      if (i >= CAPACITY) continue;
      this.counts.set(b.type, i + 1);

      f.flash *= 1 - damp(16, dt);
      f.squash *= 1 - damp(11, dt);
      f.frost += ((b.frozen > 0 ? 1 : 0) - f.frost) * damp(b.frozen > 0 ? 14 : 5, dt);
      f.burn += ((b.burn > 0 ? 1 : 0) - f.burn) * damp(8, dt);
      f.damage += ((b.maxHp - b.hp) / b.maxHp - f.damage) * damp(18, dt);
      f.ghost += ((b.ghost ? 1 : 0) - f.ghost) * damp(9, dt);

      const age = Math.min(1, Math.max(0, (this.now - f.born) / 0.32));
      // Ease-out-back entrance
      const pop = age <= 0 ? 0.001 : 1 + 2.4 * Math.pow(age - 1, 3) + 1.4 * Math.pow(age - 1, 2);
      const s = Math.max(0.001, pop) * (1 - collapse);
      const wobble = f.squash * Math.sin(f.squash * 14) * 0.1;
      const lift = b.type === 'phase' || b.type === 'drifter' ? 0.05 + Math.sin(this.now * 2 + b.id) * 0.03 : 0;
      // Only for show: the simulation keeps bricks where they are until the hole bursts
      let px = b.x;
      let py = b.y;
      if (hole) {
        const d = Math.hypot(hole.x - b.x, hole.y - b.y);
        if (d < POWER.holeRadius) {
          const k = Math.pow(1 - hole.time / POWER.holeTime, 2);
          px += (hole.x - b.x) * k * 0.4 + Math.sin(this.now * 50 + b.id) * 0.02 * k;
          py += (hole.y - b.y) * k * 0.4;
        }
      }
      mesh.place(i, px, py + f.squash * 0.035, lift - f.squash * 0.1, s * (1 + wobble), s * (1 - wobble), s * (1 - f.squash * 0.16));
      const def = BRICKS[b.type];
      let glow = EMISSIVE[b.type] ?? 0;
      if (b.type === 'volatile') glow *= 0.7 + 0.5 * Math.sin(this.now * 7 + b.id);
      mesh.paint(i, look.bricks[b.type]!, def.armored ? 0 : f.damage, f.frost, f.flash, f.ghost, (b.id * 0.618) % 1, f.burn, glow);
    }
    for (const t of TYPES) this.meshes.get(t)!.commit(this.counts.get(t)!);
  }
  static readonly hitHeight = BALL_Z;
}

import { Group, IcosahedronGeometry, OctahedronGeometry } from 'three';
import type { Boss } from '../bosses/Boss';
import type { Helios } from '../bosses/Helios';
import type { Leviathan } from '../bosses/Leviathan';
import { ELEMENTS } from '../elements/elements';
import { damp } from '../utils/math';
import { CrystalMesh } from './crystal';
import { Decal, type Decals } from './Decals';
import { facetGeometry, gem, loft, regular, trianglesOf, type P3 } from './facets';
import { GLYPH } from './PaddleView';

const shift = (faces: P3[][], x: number, y: number, z = 0): P3[][] => faces.map((f) => f.map((p) => [p[0] + x, p[1] + y, p[2] + z] as const));

/** Shared by the three models: entrance, death and hit reactions */
abstract class Model extends Group {
  protected flash: number[] = [];
  protected scaleIn: number[] = [];
  abstract draw(b: Boss, decals: Decals, dt: number, time: number, enter: number, death: number): void;

  hit(key: number): void {
    this.flash[key] = 1;
  }
  /** Flash and appear/disappear scale per collision part */
  protected animate(b: Boss, dt: number): void {
    for (const p of b.parts) {
      this.flash[p.key] = (this.flash[p.key] ?? 0) * (1 - damp(12, dt));
      const s = this.scaleIn[p.key] ?? 0;
      this.scaleIn[p.key] = s + ((p.active ? 1 : 0) - s) * damp(p.active ? 7 : 22, dt);
    }
  }
  protected mesh(faces: P3[][], capacity: number): CrystalMesh {
    const m = new CrystalMesh(facetGeometry(faces), capacity);
    m.edge = 0.6;
    this.add(m);
    return m;
  }
  release(): void {
    for (const c of [...this.children]) if (c instanceof CrystalMesh) c.release();
    this.removeFromParent();
  }
}

class PrismarchModel extends Model {
  private readonly core = this.mesh(trianglesOf(new IcosahedronGeometry(1, 0), [0.8, 1.05, 0.8]), 1);
  private readonly crown = this.mesh(gem([0.14, 0.42, 0.13, 0], [0.14, 0.42, 0.13, 0.08], [0.012, 0.3, 0.005, 0.26]), 8);
  private readonly shields = this.mesh(gem([0.2, 0.42, 0.16, 0], [0.2, 0.42, 0.16, 0.16], [0.1, 0.24, 0.07, 0.34], [0.02, 0.1, 0.01, 0.42]), 6);

  draw(b: Boss, d: Decals, dt: number, time: number, enter: number, death: number): void {
    this.animate(b, dt);
    const rage = b.phase === 2;
    const y = b.y + (1 - enter) * 6;
    const jitter = death * Math.sin(time * 60) * 0.08;
    const core = b.parts[0]!;
    const cs = 0.6 * (1 + Math.sin(time * 3) * 0.025) * (1 - death * death);
    this.core.place(0, b.x + jitter, y, 0.45, cs, cs, cs, time * 0.5, time * 0.8);
    this.core.paint(0, rage ? 0xff3d8a : 0xc9b8ff, (1 - b.hp / b.maxHp) * 0.8, b.chilled > 0 ? 0.6 : 0, this.flash[core.key]! + death * 0.6, 0, 0.2, 0, 0.45);
    this.core.commit(1);
    for (let i = 0; i < 8; i++) {
      const a = -time * 0.35 + (i / 8) * Math.PI * 2;
      const r = 0.92 + Math.sin(time * 2 + i) * 0.03 + death * 2.5;
      const s = Math.max(0.001, enter * (1 - death));
      this.crown.place(i, b.x + Math.cos(a) * r, y + Math.sin(a) * r, 0.05, s * 0.8, s * 0.8, s, a - Math.PI / 2);
      this.crown.paint(i, 0x6f6aa8, 0, 0, 0, 0, i * 0.3);
    }
    this.crown.commit(8);
    b.parts.slice(1).forEach((p, i) => {
      const a = Math.atan2(p.y - b.y, p.x - b.x);
      const s = Math.max(0.001, this.scaleIn[p.key]! * enter * (1 - death));
      const grow = 1 + (1 - enter) * 2 + death * 1.6;
      this.shields.place(i, b.x + (p.x - b.x) * grow, y + (p.y - b.y) * grow, 0.1, s, s, s, a);
      this.shields.paint(i, rage ? 0xe04a92 : 0x35c9bd, 1 - p.hp / p.maxHp, b.chilled > 0 ? 0.75 : 0, this.flash[p.key]!, 0, i * 0.37, 0, 0.15);
    });
    this.shields.commit(6);
    d.draw(Decal.halo, b.x, y, 0.1, 2.1, 2.1, rage ? 0xff3d8a : 0x9d86ff, 0.34 * enter * (1 + death * 2));
    d.draw(Decal.ring, b.x, y, 0.05, 1.8, 1.8, rage ? 0xff3d8a : 0x6fd8ff, 0.22 * enter * (1 - death), 0, 24);
  }
}

class LeviathanModel extends Model {
  private readonly skull = this.mesh([
    ...loft([
      { pts: [[0.42, -0.1], [0.52, 0.22], [0.3, 0.55], [-0.3, 0.55], [-0.52, 0.22], [-0.42, -0.1]], z: 0.1 },
      { pts: [[0.4, -0.08], [0.48, 0.22], [0.27, 0.5], [-0.27, 0.5], [-0.48, 0.22], [-0.4, -0.08]], z: 0.42 },
      { pts: [[0.12, 0.0], [0.17, 0.2], [0.1, 0.4], [-0.1, 0.4], [-0.17, 0.2], [-0.12, 0.0]], z: 0.78 },
    ]),
    ...shift(gem([0.08, 0.34, 0.07, 0], [0.012, 0.3, 0.005, 0.3]), 0.36, 0.56, 0.3),
    ...shift(gem([0.08, 0.34, 0.07, 0], [0.012, 0.3, 0.005, 0.3]), -0.36, 0.56, 0.3),
  ], 1);
  private readonly jaws = this.mesh(loft([
    { pts: [[0.17, -0.42], [0.2, 0.16], [0.02, 0.26], [-0.16, 0.1], [-0.12, -0.3], [0.02, -0.5]], z: 0.05 },
    { pts: [[0.14, -0.38], [0.16, 0.12], [0.02, 0.2], [-0.12, 0.08], [-0.08, -0.26], [0.02, -0.45]], z: 0.36 },
    { pts: [[0.05, -0.2], [0.06, 0.04], [0.01, 0.08], [-0.04, 0.03], [-0.02, -0.14], [0.01, -0.26]], z: 0.5 },
  ]), 2);
  private readonly body = this.mesh([
    ...loft([{ pts: regular(6, 1), z: 0 }, { pts: regular(6, 1), z: 0.4 }, { pts: regular(6, 0.55, 0.2), z: 0.95 }, { pts: regular(6, 0.12, 0.4), z: 1.4 }]),
    ...shift(gem([0.4, 0.14, 0.12, 0], [0.36, 0.02, 0.01, 0.4]), 1.15, 0),
    ...shift(gem([0.4, 0.14, 0.12, 0], [0.36, 0.02, 0.01, 0.4]), -1.15, 0),
  ], 6);
  private heading = 0;

  draw(b: Boss, d: Decals, dt: number, time: number, enter: number, death: number): void {
    this.animate(b, dt);
    const l = b as Leviathan;
    const rage = b.phase === 2;
    const y = (1 - enter) * 7;
    const neck = l.body[0]!;
    const want = Math.max(-0.5, Math.min(0.5, (l.head.x - neck.x) * 0.55));
    this.heading += (want - this.heading) * damp(8, dt);
    const s = 1.18 * (1 - death * death);
    const chill = b.chilled > 0 ? 0.55 : 0;
    const hx = l.head.x + death * Math.sin(time * 50) * 0.08;
    const hy = l.head.y + y;
    const tone = rage ? 0x2f8fd0 : 0x3fa7b5;
    this.skull.place(0, hx, hy, 0.1, s, s, s, this.heading);
    this.skull.paint(0, tone, (1 - b.hp / b.maxHp) * 0.8, chill, this.flash[0]! * 0.8 + death * 0.5, 0, 0.4, 0, 0.08);
    this.skull.commit(1);
    const open = l.jaw;
    [1, -1].forEach((side, i) => {
      const x = hx + side * (0.2 + open * 0.24) * s + Math.sin(this.heading) * 0.35;
      this.jaws.place(i, x, hy - 0.32 * s - open * 0.05, 0.12, s * side, s, s, side * (0.05 + open * 0.55) + this.heading);
      this.jaws.paint(i, tone, 0, chill, this.flash[0]! * 0.6, 0, i * 0.5);
    });
    this.jaws.commit(2);
    // The throat is the weak point: it only glows when it can be hurt
    d.draw(Decal.halo, hx, hy - 0.3, 0.7, 0.75, 0.75, 0x7dffe0, open * (0.9 + 0.3 * Math.sin(time * 14)) * enter);
    if (open > 0.3 && death === 0) d.draw(Decal.ring, hx, hy - 0.1, 0.6, 1.25 - (time % 0.7) * 0.7, 1.25 - (time % 0.7) * 0.7, 0x7dffe0, 0.55 * open, 0, 12);
    for (const side of [1, -1]) d.draw(Decal.halo, hx + side * 0.27, hy + 0.2, 0.7, 0.16, 0.12, rage ? 0xff5a6a : 0xeaffff, 1.4 * enter * (1 - death));

    l.body.forEach((p, i) => {
      const prev = i === 0 ? l.head : l.body[i - 1]!;
      const a = Math.atan2(prev.y - p.y, prev.x - p.x) - Math.PI / 2;
      // Broken segments stay as a thin spine so the serpent still reads as one creature
      const k = 0.35 + 0.65 * this.scaleIn[p.key]!;
      const size = Math.max(0.001, p.r * k * (1 - Math.max(0, death * 1.6 - i * 0.1)));
      this.body.place(i, p.x, p.y + y * (1 + i * 0.12), 0, size, size, size * 0.75, a);
      this.body.paint(i, rage ? 0x2c78c0 : 0x2f8fa0, p.active ? 1 - p.hp / p.maxHp : 0, chill, this.flash[p.key]!, 0, i * 0.23, 0, p.active ? 0.12 : 0, p.active ? 0 : 0.7);
    });
    this.body.commit(l.body.length);
  }
}

class HeliosModel extends Model {
  private readonly core = this.mesh(trianglesOf(new IcosahedronGeometry(1, 1), [1, 1, 0.8]), 1);
  private readonly plates = this.mesh(loft([
    { pts: [[0.5, -0.28], [0.62, 0.3], [-0.62, 0.3], [-0.5, -0.28]], z: 0 },
    { pts: [[0.5, -0.28], [0.62, 0.3], [-0.62, 0.3], [-0.5, -0.28]], z: 0.24 },
    { pts: [[0.32, -0.14], [0.4, 0.17], [-0.4, 0.17], [-0.32, -0.14]], z: 0.4 },
  ]), 6);
  private readonly rays = this.mesh(gem([0.13, 0.5, 0.12, 0], [0.13, 0.5, 0.12, 0.1], [0.012, 0.36, 0.005, 0.3]), 12);
  private readonly pylons = this.mesh([
    ...gem([0.46, 0.46, 0.2, 0], [0.46, 0.46, 0.2, 0.22], [0.27, 0.27, 0.12, 0.5], [0.2, 0.2, 0.09, 0.5], [0.03, 0.03, 0.01, 1.1]),
  ], 3);
  private readonly shards = this.mesh(trianglesOf(new OctahedronGeometry(1), [0.5, 1.2, 0.5]), 9);
  private open = 0;

  draw(b: Boss, d: Decals, dt: number, time: number, enter: number, death: number): void {
    this.animate(b, dt);
    const h = b as Helios;
    const rage = b.phase === 2;
    this.open += ((h.exposed ? 1 : 0) - this.open) * damp(6, dt);
    const y = b.y + (1 - enter) * 6;
    const x = b.x + death * Math.sin(time * 55) * 0.1;
    const hot = rage ? 0xff5a2a : 0xffb03a;
    const cs = 0.62 * (1 + Math.sin(time * 4) * 0.03 * (1 + this.open)) * (1 - death * death);
    this.core.place(0, x, y, 0.35, cs, cs, cs, time * 0.3, time * 0.5);
    this.core.paint(0, hot, (1 - b.hp / b.maxHp) * 0.7, b.chilled > 0 ? 0.4 : 0, this.flash[0]! * 0.7 + death * 0.6, 0, 0.1, 0, 0.35 + this.open * 0.9);
    this.core.commit(1);
    // Stone mask: six plates that slide apart when the seal breaks
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + time * 0.15;
      const r = 0.62 + this.open * 0.5 + death * 2;
      const s = Math.max(0.001, 0.78 * (1 - death));
      this.plates.place(i, x + Math.cos(a) * r, y + Math.sin(a) * r, 0.42 - this.open * 0.35, s, s, s, a - Math.PI / 2);
      this.plates.paint(i, 0x8a5a3c, 0, b.chilled > 0 ? 0.6 : 0, this.flash[0]! * 0.5, 0, i * 0.3);
    }
    this.plates.commit(6);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - time * 0.22;
      const r = 1.5 + this.open * 0.25 + (i % 2) * 0.16 + death * 2.6;
      const s = Math.max(0.001, enter * (1 - death) * (i % 2 ? 0.75 : 1));
      this.rays.place(i, x + Math.cos(a) * r, y + Math.sin(a) * r, 0, s, s, s, a - Math.PI / 2);
      this.rays.paint(i, rage ? 0xd8492a : 0xc9893a, 0, 0, 0, 0, i * 0.2, 0, 0.12 + this.open * 0.3);
    }
    this.rays.commit(12);
    d.draw(Decal.halo, x, y, 0.1, 2.4, 2.4, hot, (0.28 + this.open * 0.5 + death) * enter);

    h.pylons.forEach((p, i) => {
      const e = ELEMENTS[p.lock ?? 'ice'];
      const s = Math.max(0.001, this.scaleIn[p.key]! * enter * (1 - death) * 0.95);
      const py = p.y - (1 - enter) * 4;
      this.pylons.place(i, p.x, py, 0, s, s, s, Math.PI / 4 + Math.sin(time * 0.5 + i) * 0.1);
      this.pylons.paint(i, e.color, 1 - p.hp / p.maxHp, 0, this.flash[p.key]!, 0, i * 0.4, 0, 0.12);
      if (p.active) {
        d.draw(GLYPH[p.lock ?? 'ice'], p.x, py + 0.95, 0.9, 0.2, 0.2, 0xffffff, 1.1 * enter * (1 - death));
        d.draw(Decal.halo, p.x, py + 0.95, 0.85, 0.5, 0.5, e.color, 0.7 * enter);
      }
      for (let k = 0; k < 3; k++) {
        const a = time * 1.6 + (k / 3) * Math.PI * 2;
        this.shards.place(i * 3 + k, p.x + Math.cos(a) * 0.62, py + Math.sin(a) * 0.62, 0.3, 0.07 * s, 0.07 * s, 0.07 * s, a);
        this.shards.paint(i * 3 + k, e.color, 0, 0, 0, 0, 0, 0, 0.6);
      }
    });
    this.pylons.commit(3);
    this.shards.commit(9);
  }
}

const MODELS: Readonly<Record<string, () => Model>> = {
  prismarca: () => new PrismarchModel(),
  leviata: () => new LeviathanModel(),
  helios: () => new HeliosModel(),
};

export class BossView extends Group {
  private model: Model | null = null;
  private boss: Boss | null = null;
  private death = 0;
  dying = false;

  show(boss: Boss | null): void {
    if (boss === this.boss) return;
    this.model?.release();
    this.model = null;
    this.boss = boss;
    this.death = 0;
    this.dying = false;
    if (boss) {
      this.model = MODELS[boss.info.id]!();
      this.add(this.model);
    }
  }
  hitAt(x: number, y: number): void {
    const b = this.boss;
    if (!b) return;
    for (const p of b.parts) if (Math.hypot(p.x - x, p.y - y) < 0.05) this.model?.hit(p.key);
  }
  /** `enter` 0..1 during the entrance */
  update(decals: Decals, dt: number, time: number, enter: number): void {
    if (!this.model || !this.boss) return;
    if (this.dying) this.death = Math.min(1, this.death + dt / 1.9);
    this.model.visible = this.death < 1;
    if (this.model.visible) this.model.draw(this.boss, decals, dt, time, enter, this.death);
  }
}

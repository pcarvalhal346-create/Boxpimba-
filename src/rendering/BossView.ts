import { Group, IcosahedronGeometry, OctahedronGeometry } from 'three';
import type { Boss } from '../bosses/Boss';
import type { Helios } from '../bosses/Helios';
import type { Leviathan } from '../bosses/Leviathan';
import { ELEMENTS } from '../elements/elements';
import { damp } from '../utils/math';
import { GlassMesh } from './glass';
import { Decal, type Decals } from './Decals';
import { gem, loft, regular, trianglesOf, type P3 } from './facets';
import { GLYPH } from './PaddleView';

const shift = (faces: P3[][], x: number, y: number, z = 0): P3[][] => faces.map((f) => f.map((p) => [p[0] + x, p[1] + y, p[2] + z] as const));

/** Ornaments fall off in this order-breaking stride, so damage never looks like a clock running down */
const scatter = (i: number, n: number, stride: number): number => (((i * stride) % n) + 1) / (n + 1);
export type OnShed = (x: number, y: number, dx: number, dy: number, hex: number) => void;

/** Shared by the three models: entrance, death, hit reactions and pieces lost as health drops */
abstract class Model extends Group {
  protected flash: number[] = [];
  protected scaleIn: number[] = [];
  /** Called when a piece breaks off */
  onShed: OnShed = () => {};
  /** Per ornament: 1 = in place, fading to 0 once lost */
  private readonly kept: number[] = [];
  private readonly lost: boolean[] = [];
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
  /**
   * Keeps ornament `k` until the boss has lost `at` of its health, then throws it off away from the body and
   * leaves a flickering wound behind. Returns the scale to draw the ornament with.
   */
  protected ornament(b: Boss, d: Decals, k: number, at: number, x: number, y: number, hex: number, wound: number, dt: number, time: number): number {
    const gone = 1 - b.hp / b.maxHp >= at;
    if (gone && !this.lost[k]) {
      this.lost[k] = true;
      if (b.hp > 0) {
        const len = Math.hypot(x - b.x, y - b.y) || 1;
        this.onShed(x, y, (x - b.x) / len, (y - b.y) / len, hex);
      }
    }
    const s = this.kept[k] ?? 1;
    this.kept[k] = s + ((gone ? 0 : 1) - s) * damp(30, dt);
    if (gone && b.hp > 0) {
      const f = 0.55 + 0.45 * Math.sin(time * (7 + (k % 5)) + k * 1.7);
      d.draw(Decal.halo, b.x + (x - b.x) * 0.82, b.y + (y - b.y) * 0.82, 0.5, 0.36, 0.36, wound, 0.5 + 0.6 * f);
    }
    return this.kept[k]!;
  }
  protected mesh(faces: P3[][], capacity: number, inside = faces): GlassMesh {
    const m = new GlassMesh(faces, capacity, inside);
    m.edge = 0.6;
    this.add(m);
    return m;
  }
  release(): void {
    for (const c of [...this.children]) if (c instanceof GlassMesh) c.release();
    this.removeFromParent();
  }
}

class PrismarchModel extends Model {
  private readonly core = this.mesh(trianglesOf(new IcosahedronGeometry(1, 0), [0.8, 1.05, 0.8]), 1);
  private readonly crown = this.mesh(gem([0.14, 0.42, 0.13, 0], [0.14, 0.42, 0.13, 0.08], [0.012, 0.3, 0.005, 0.26]), 12);
  private readonly shields = this.mesh(gem([0.2, 0.42, 0.16, 0], [0.2, 0.42, 0.16, 0.16], [0.1, 0.24, 0.07, 0.34], [0.02, 0.1, 0.01, 0.42]), 6);

  draw(b: Boss, d: Decals, dt: number, time: number, enter: number, death: number): void {
    this.animate(b, dt);
    const rage = b.phase === 2;
    const y = b.y + (1 - enter) * 6;
    const jitter = death * Math.sin(time * 60) * 0.08;
    const core = b.parts[0]!;
    const cs = 0.86 * (1 + Math.sin(time * 3) * 0.025) * (1 - death * death);
    this.core.place(0, b.x + jitter, y, 0.45, cs, cs, cs, time * 0.5, time * 0.8);
    this.core.paint(0, rage ? 0xff3d8a : 0xc9b8ff, (1 - b.hp / b.maxHp) * 1, b.chilled > 0 ? 0.6 : 0, this.flash[core.key]! + death * 0.6, 0, 0.2, 0, 0.45);
    this.core.commit(1);
    // Two rings of spires around the core; they snap off one by one
    for (let i = 0; i < 12; i++) {
      const long = i % 2 === 0;
      const a = -time * 0.35 + (i / 12) * Math.PI * 2;
      const r = (long ? 1.42 : 1.2) + Math.sin(time * 2 + i) * 0.03 + death * 2.5;
      const px = b.x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      const hex = long ? 0x8a80d0 : 0x5f5a9c;
      const s = Math.max(0.001, enter * (1 - death) * this.ornament(b, d, i, scatter(i, 12, 5), px, py, hex, rage ? 0xff5a9a : 0xb9a6ff, dt, time));
      this.crown.place(i, px, py, 0.05, s * 1.05, s * (long ? 1.05 : 0.7), s * 1.2, a - Math.PI / 2);
      this.crown.paint(i, hex, 0, 0, 0, 0, i * 0.3, 0, 0.12);
    }
    this.crown.commit(12);
    b.parts.slice(1).forEach((p, i) => {
      const a = Math.atan2(p.y - b.y, p.x - b.x);
      const s = Math.max(0.001, this.scaleIn[p.key]! * enter * (1 - death));
      const grow = 1 + (1 - enter) * 2 + death * 1.6;
      this.shields.place(i, b.x + (p.x - b.x) * grow, y + (p.y - b.y) * grow, 0.1, s * 1.42, s * 1.42, s * 1.3, a);
      this.shields.paint(i, rage ? 0xe04a92 : 0x35c9bd, 1 - p.hp / p.maxHp, b.chilled > 0 ? 0.75 : 0, this.flash[p.key]!, 0, i * 0.37, 0, 0.15);
    });
    this.shields.commit(6);
    d.draw(Decal.halo, b.x, y, 0.1, 3, 3, rage ? 0xff3d8a : 0x9d86ff, 0.34 * enter * (1 + death * 2));
    d.draw(Decal.ring, b.x, y, 0.05, 2.6, 2.6, rage ? 0xff3d8a : 0x6fd8ff, 0.22 * enter * (1 - death), 0, 30);
  }
}

class LeviathanModel extends Model {
  private readonly skull = this.mesh([
    ...loft([
      { pts: [[0.42, -0.1], [0.52, 0.22], [0.3, 0.55], [-0.3, 0.55], [-0.52, 0.22], [-0.42, -0.1]], z: 0.1 },
      { pts: [[0.4, -0.08], [0.48, 0.22], [0.27, 0.5], [-0.27, 0.5], [-0.48, 0.22], [-0.4, -0.08]], z: 0.42 },
      { pts: [[0.12, 0.0], [0.17, 0.2], [0.1, 0.4], [-0.1, 0.4], [-0.17, 0.2], [-0.12, 0.0]], z: 0.78 },
    ]),
  ], 1);
  /** Horns and back spines: a slanted blade rooted at its base */
  private readonly spines = this.mesh(loft([
    { pts: [[0.16, 0], [0.13, 0.3], [0, 1], [-0.13, 0.3], [-0.16, 0]], z: 0 },
    { pts: [[0.13, 0.03], [0.1, 0.3], [0, 0.86], [-0.1, 0.3], [-0.13, 0.03]], z: 0.12 },
    { pts: [[0.03, 0.1], [0.02, 0.28], [0, 0.55], [-0.02, 0.28], [-0.03, 0.1]], z: 0.26 },
  ]), 6 + 9);
  private readonly jaws = this.mesh(loft([
    { pts: [[0.17, -0.42], [0.2, 0.16], [0.02, 0.26], [-0.16, 0.1], [-0.12, -0.3], [0.02, -0.5]], z: 0.05 },
    { pts: [[0.14, -0.38], [0.16, 0.12], [0.02, 0.2], [-0.12, 0.08], [-0.08, -0.26], [0.02, -0.45]], z: 0.36 },
    { pts: [[0.05, -0.2], [0.06, 0.04], [0.01, 0.08], [-0.04, 0.03], [-0.02, -0.14], [0.01, -0.26]], z: 0.5 },
  ]), 2);
  private readonly body = this.mesh([
    ...loft([{ pts: regular(6, 1), z: 0 }, { pts: regular(6, 1), z: 0.4 }, { pts: regular(6, 0.55, 0.2), z: 0.95 }, { pts: regular(6, 0.12, 0.4), z: 1.4 }]),
    ...shift(gem([0.4, 0.14, 0.12, 0], [0.36, 0.02, 0.01, 0.4]), 1.15, 0),
    ...shift(gem([0.4, 0.14, 0.12, 0], [0.36, 0.02, 0.01, 0.4]), -1.15, 0),
  ], 9);
  private heading = 0;

  draw(b: Boss, d: Decals, dt: number, time: number, enter: number, death: number): void {
    this.animate(b, dt);
    const l = b as Leviathan;
    const rage = b.phase === 2;
    const y = (1 - enter) * 7;
    const neck = l.body[0]!;
    const want = Math.max(-0.5, Math.min(0.5, (l.head.x - neck.x) * 0.55));
    this.heading += (want - this.heading) * damp(8, dt);
    const s = 1.78 * (1 - death * death);
    const chill = b.chilled > 0 ? 0.55 : 0;
    const hx = l.head.x + death * Math.sin(time * 50) * 0.08;
    const hy = l.head.y + y;
    const tone = rage ? 0x2f8fd0 : 0x3fa7b5;
    this.skull.place(0, hx, hy, 0.1, s, s, s, this.heading);
    this.skull.paint(0, tone, (1 - b.hp / b.maxHp) * 0.8, chill, this.flash[0]! * 0.8 + death * 0.5, 0, 0.4, 0, 0.08);
    this.skull.commit(1);
    const open = l.jaw;
    [1, -1].forEach((side, i) => {
      const x = hx + side * (0.2 + open * 0.24) * s + Math.sin(this.heading) * 0.5;
      this.jaws.place(i, x, hy - 0.32 * s - open * 0.05, 0.12, s * side, s, s, side * (0.05 + open * 0.55) + this.heading);
      this.jaws.paint(i, tone, 0, chill, this.flash[0]! * 0.6, 0, i * 0.5);
    });
    this.jaws.commit(2);
    // Head-dress: two great horns, two brow blades and two cheek blades
    const cos = Math.cos(this.heading);
    const sin = Math.sin(this.heading);
    ([[0.34, 0.42, 0.95, -0.42, 0.3], [-0.34, 0.42, 0.95, 0.42, 0.75], [0.16, 0.48, 0.6, -0.12, 0.6], [-0.16, 0.48, 0.6, 0.12, 0.15], [0.48, 0.12, 0.6, -1.15, 0.45], [-0.48, 0.12, 0.6, 1.15, 0.9]] as const)
      .forEach(([ox, oy, len, tilt, at], i) => {
        const x = hx + (ox * cos - oy * sin) * s;
        const py = hy + (ox * sin + oy * cos) * s;
        const k = Math.max(0.001, s * this.ornament(b, d, i, at, x, py, 0x8fd6dc, rage ? 0xff6a7c : 0x7dffe0, dt, time));
        this.spines.place(i, x, py, 0.4, k * 0.8, k * len, k, tilt + this.heading);
        this.spines.paint(i, 0x8fc9d2, 0, chill, this.flash[0]! * 0.6, 0, i * 0.21, 0, 0.1);
      });
    // The throat is the weak point: it only glows when it can be hurt
    d.draw(Decal.halo, hx, hy - 0.45, 0.9, 1.1, 1.1, 0x7dffe0, open * (0.9 + 0.3 * Math.sin(time * 14)) * enter);
    if (open > 0.3 && death === 0) d.draw(Decal.ring, hx, hy - 0.1, 0.6, 1.8 - (time % 0.7), 1.8 - (time % 0.7), 0x7dffe0, 0.55 * open, 0, 12);
    for (const side of [1, -1]) d.draw(Decal.halo, hx + (side * 0.27 * cos - 0.17 * sin) * s, hy + (side * 0.27 * sin + 0.17 * cos) * s, 1, 0.24, 0.17, rage ? 0xff5a6a : 0xeaffff, 1.4 * enter * (1 - death));

    l.body.forEach((p, i) => {
      const prev = i === 0 ? l.head : l.body[i - 1]!;
      const a = Math.atan2(prev.y - p.y, prev.x - p.x) - Math.PI / 2;
      // Broken segments stay as a thin spine so the serpent still reads as one creature
      const k = 0.35 + 0.65 * this.scaleIn[p.key]!;
      const size = Math.max(0.001, p.r * k * (1 - Math.max(0, death * 1.6 - i * 0.1)));
      this.body.place(i, p.x, p.y + y * (1 + i * 0.12), 0, size, size, size * 0.75, a);
      this.body.paint(i, rage ? 0x2c78c0 : 0x2f8fa0, p.active ? 1 - p.hp / p.maxHp : 0, chill, this.flash[p.key]!, 0, i * 0.23, 0, p.active ? 0.12 : 0, p.active ? 0 : 0.7);
      const back = Math.max(0.001, size * 1.15 * (p.active ? 1 : 0.6));
      this.spines.place(6 + i, p.x, p.y + y * (1 + i * 0.12), size * 0.72, back * 0.9, back, back, a + Math.PI);
      this.spines.paint(6 + i, 0x8fc9d2, 0, chill, this.flash[p.key]!, 0, i * 0.17, 0, 0.1, p.active ? 0 : 0.7);
    });
    this.spines.commit(6 + l.body.length);
    this.body.commit(l.body.length);
  }
}

class HeliosModel extends Model {
  // Eighty faces outside, twenty inside: tracing them all would cost too much
  private readonly core = this.mesh(trianglesOf(new IcosahedronGeometry(1, 1), [1, 1, 0.8]), 1, trianglesOf(new IcosahedronGeometry(1.12, 0), [1, 1, 0.8]));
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
    const hot = rage ? 0xff4256 : 0xffdf9a;
    const cs = 0.88 * (1 + Math.sin(time * 4) * 0.03 * (1 + this.open)) * (1 - death * death);
    this.core.place(0, x, y, 0.35, cs, cs, cs, time * 0.3, time * 0.5);
    this.core.paint(0, hot, 1 - b.hp / b.maxHp, b.chilled > 0 ? 0.4 : 0, this.flash[0]! * 0.7 + death * 0.6, 0, 0.1, 0, 0.35 + this.open * 0.9);
    this.core.commit(1);
    // Stone mask: six plates that slide apart when the seal breaks
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + time * 0.15;
      const r = 0.88 + this.open * 0.6 + death * 2;
      const s = Math.max(0.001, 1.1 * (1 - death));
      this.plates.place(i, x + Math.cos(a) * r, y + Math.sin(a) * r, 0.42 - this.open * 0.35, s, s, s, a - Math.PI / 2);
      this.plates.paint(i, 0x8d8398, (1 - b.hp / b.maxHp) * 0.9, b.chilled > 0 ? 0.6 : 0, this.flash[0]! * 0.5, 0, i * 0.3);
    }
    this.plates.commit(6);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - time * 0.22;
      const r = 2.05 + this.open * 0.3 + (i % 2) * 0.2 + death * 2.6;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      const hex = rage ? 0xc23a4c : 0xd8b04a;
      const s = Math.max(0.001, enter * (1 - death) * (i % 2 ? 0.95 : 1.35) * this.ornament(b, d, i, scatter(i, 12, 7), px, py, hex, hot, dt, time));
      this.rays.place(i, px, py, 0, s, s, s, a - Math.PI / 2);
      this.rays.paint(i, hex, 0, 0, 0, 0, i * 0.2, 0, 0.12 + this.open * 0.3);
    }
    this.rays.commit(12);
    d.draw(Decal.halo, x, y, 0.1, 3.3, 3.3, hot, (0.22 + this.open * 0.5 + death) * enter);

    h.pylons.forEach((p, i) => {
      const e = ELEMENTS[p.lock ?? 'ice'];
      const s = Math.max(0.001, this.scaleIn[p.key]! * enter * (1 - death) * 1.27);
      const py = p.y - (1 - enter) * 4;
      this.pylons.place(i, p.x, py, 0, s, s, s, Math.PI / 4 + Math.sin(time * 0.5 + i) * 0.1);
      this.pylons.paint(i, e.color, 1 - p.hp / p.maxHp, 0, this.flash[p.key]!, 0, i * 0.4, 0, 0.12);
      if (p.active) {
        d.draw(GLYPH[p.lock ?? 'ice'], p.x, py + 1.2, 1.1, 0.27, 0.27, 0xffffff, 1.1 * enter * (1 - death));
        d.draw(Decal.halo, p.x, py + 1.2, 1.05, 0.65, 0.65, e.color, 0.7 * enter);
      }
      for (let k = 0; k < 3; k++) {
        const a = time * 1.6 + (k / 3) * Math.PI * 2;
        this.shards.place(i * 3 + k, p.x + Math.cos(a) * 0.82, py + Math.sin(a) * 0.82, 0.3, 0.07 * s, 0.07 * s, 0.07 * s, a);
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

/** Colours of the wreck, those of the second phase: heart, then the rest of the body */
const WRECK: Readonly<Record<string, readonly [number, number]>> = {
  prismarca: [0xff3d8a, 0xe04a92],
  leviata: [0x2f8fd0, 0x2c78c0],
  helios: [0xff4256, 0x8d8398],
};
const SHAFTS = [ELEMENTS.fire.color, 0xffffff, ELEMENTS.ice.color, 0xffffff, ELEMENTS.energy.color];
const SHAFT_COUNT = 13;
const heartOf = (b: Boss): number => WRECK[b.info.id]![0];
export interface Wreck { x: number; y: number; r: number; hex: number; heart: boolean }

export class BossView extends Group {
  private model: Model | null = null;
  private boss: Boss | null = null;
  /** 0..1 while the light breaks out of a beaten boss */
  charge = 0;
  /** Seconds since it burst; negative = still whole */
  private burst = -1;
  onShed: OnShed = () => {};

  show(boss: Boss | null): void {
    if (boss === this.boss) return;
    this.model?.release();
    this.model = null;
    this.boss = boss;
    this.charge = 0;
    this.burst = -1;
    if (boss) {
      this.model = MODELS[boss.info.id]!();
      this.model.onShed = (...a) => this.onShed(...a);
      this.add(this.model);
    }
  }
  hitAt(x: number, y: number): void {
    const b = this.boss;
    if (!b) return;
    for (const p of b.parts) if (Math.hypot(p.x - x, p.y - y) < 0.05) this.model?.hit(p.key);
  }
  /** Takes the model away and says where its pieces should start */
  explode(): Wreck[] {
    const b = this.boss;
    if (!b || this.burst >= 0) return [];
    this.burst = 0;
    const [heart, rest] = WRECK[b.info.id]!;
    return b.parts.filter((p, i) => i === 0 || p.active || p.role === 'shield')
      .map((p) => ({ x: p.x, y: p.y, r: p.r, hex: p === b.parts[0] ? heart : rest, heart: p === b.parts[0] }));
  }
  /** `enter` 0..1 during the entrance */
  update(decals: Decals, dt: number, time: number, enter: number): void {
    const b = this.boss;
    if (!this.model || !b) return;
    this.model.visible = this.burst < 0;
    if (this.burst >= 0) {
      this.burst += dt;
      const k = 1 - this.burst / 0.55;
      if (k > 0) decals.draw(Decal.halo, b.x, b.y, 0.8, 4.5 - k, 4.5 - k, heartOf(b), 0.9 * k * k);
      return;
    }
    this.model.draw(b, decals, dt, time, enter, this.charge * 0.22);
    if (this.charge > 0) this.leak(b, decals);
  }
  /** Shafts of light find their way out one after another */
  private leak(b: Boss, d: Decals): void {
    d.draw(Decal.halo, b.x, b.y, 0.8, 1.2 + this.charge * 1.6, 1.2 + this.charge * 1.6, 0xffffff, 0.3 + this.charge * 1.3);
    for (let i = 0; i < SHAFT_COUNT; i++) {
      const k = Math.min(1, Math.max(0, (this.charge - (i / SHAFT_COUNT) * 0.75) / 0.25));
      if (k <= 0) continue;
      // The golden angle keeps neighbours from appearing in order
      const a = i * 2.39996 + this.charge * 0.35;
      const len = (3.4 + ((i * 7) % 5) * 0.7) * (1 - Math.pow(1 - k, 3));
      d.line(Decal.shaft, b.x, b.y, b.x + Math.cos(a) * len, b.y + Math.sin(a) * len, 0.75, 0.34, SHAFTS[i % SHAFTS.length]!, 1.5 * k);
    }
  }
}

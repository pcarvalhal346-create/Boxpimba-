import type { Element } from '../elements/elements';
import type { DamageCause } from '../gameplay/events';
import type { World } from '../gameplay/World';
import { elementsOf } from '../upgrades/stats';
import { Boss, type BossPart } from './Boss';

const PYLONS = 3;
const POSITIONS: readonly [number, number][] = [[-2.95, 2.65], [2.95, 2.65], [0, 1.15]];

/**
 * Solar Ruins. A sealed sun held shut by three obelisks, each tuned to an element. One strike with the
 * right element breaks an obelisk; anything else barely chips it. With all three down the sun opens.
 */
export class Helios extends Boss {
  readonly core: BossPart;
  readonly pylons: BossPart[] = [];
  open = 0;
  private attack = 4;
  private shift = 6;
  private volley = 0;

  constructor() {
    super({
      id: 'helios', name: 'Hélios Partido', title: 'Último sol das Solar Ruins',
      hint: 'Parte cada obelisco com o elemento que ele mostra. Depois ataca o núcleo.', relic: 'relic_sun',
    }, 18);
    this.y = 4.4;
    this.core = this.part('armor', 1.15);
    for (let i = 0; i < PYLONS; i++) this.pylons.push(this.part('pylon', 0.56, 5, 'ice'));
    this.exposed = false;
  }

  pose(): void {
    this.core.x = this.x;
    this.core.y = this.y;
    this.pylons.forEach((p, i) => {
      const [x, y] = POSITIONS[i]!;
      p.x = x + Math.sin(this.time * 0.6 + i * 2.1) * (this.phase === 2 ? 0.65 : 0.35);
      p.y = y + Math.cos(this.time * 0.8 + i) * 0.2;
    });
    if (this.time === 0) this.pylons.forEach((p, i) => { p.lock = (['ice', 'fire', 'energy'] as const)[i]!; });
  }

  /** Locks only ever ask for elements this paddle can produce */
  private tune(w: World, offset: number): void {
    const zones = [...new Set(elementsOf(w.stats))];
    this.pylons.forEach((p, i) => { p.lock = zones[(i + offset) % zones.length]!; });
  }

  update(dt: number, w: World): void {
    if (this.volley === 0) {
      this.volley = 1;
      this.tune(w, 0);
    }
    this.x = this.exposed ? this.x * (1 - dt) : Math.sin(this.time * 0.35) * 0.6;
    if (this.exposed && (this.open -= dt) <= 0) {
      this.exposed = false;
      this.core.role = 'armor';
      this.tune(w, ++this.volley);
      for (const p of this.pylons) {
        p.active = true;
        // Every reopening leaves the obelisks weaker, so a long fight always converges
        p.maxHp = Math.max(2, p.maxHp - 1);
        p.hp = p.maxHp;
      }
    }
    if (this.phase === 2 && !this.exposed && (this.shift -= dt) <= 0) {
      this.shift = 7;
      this.tune(w, ++this.volley);
    }
    if ((this.attack -= dt) <= 0) {
      this.attack = this.phase === 2 ? 3.8 : 5;
      if (this.volley++ % 2) w.telegraph('beam', w.paddle.x, 1, 1.2);
      else {
        for (const side of this.phase === 2 ? [-1, 0, 1] : [-1, 1]) w.spawnHazard('orb', this.x, this.y - 1.3, side * 1.9, -3.4);
      }
    }
    this.pose();
  }

  onPhase(w: World): void {
    for (const c of [1, 6]) w.spawnBrick('volatile', c, 8);
  }

  override hit(w: World, part: BossPart, amount: number, cause: DamageCause, element: Element | null): void {
    if (part.role === 'pylon') {
      const match = element === part.lock;
      this.damagePart(w, part, match ? (cause === 'ball' ? 5 : 2) : Math.min(1, amount), element);
      return;
    }
    super.hit(w, part, cause === 'ball' ? amount : Math.min(1, amount), cause, element);
  }

  protected override onPartBroken(): void {
    if (this.pylons.some((p) => p.active)) return;
    this.exposed = true;
    this.core.role = 'weak';
    this.open = 9;
  }
}

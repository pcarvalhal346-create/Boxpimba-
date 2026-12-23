import type { Element } from '../elements/elements';
import type { DamageCause } from '../gameplay/events';
import type { World } from '../gameplay/World';
import { Boss, type BossPart } from './Boss';

const SEGMENTS = 9;
const DELAY = 0.5;

/**
 * Frozen Abyss. A serpent whose armoured head only opens to inhale, dragging the ball towards it.
 * Fire melts the armour open; energy conducts through the body into the head; ice slows it down.
 */
export class Leviathan extends Boss {
  readonly head: BossPart;
  readonly body: BossPart[] = [];
  /** 0 closed … 1 wide open */
  jaw = 0;
  private cycle = 0;
  private melted = 0;
  private attack = 3;

  constructor() {
    super({
      id: 'leviata', name: 'Leviatã', title: 'Fome do Frozen Abyss',
      hint: 'Acerta na boca quando inspira. O fogo derrete a armadura.', relic: 'relic_abyss',
    }, 30);
    this.head = this.part('armor', 0.92);
    for (let i = 0; i < SEGMENTS; i++) this.body.push(this.part('shield', 0.66 - i * 0.035, 2));
  }

  private path(t: number): [number, number] {
    const s = this.phase === 2 ? 0.72 : 0.5;
    return [Math.sin(t * s) * 3, 4.1 + Math.sin(t * s * 2 + 0.6) * 1.25];
  }

  pose(): void {
    [this.x, this.y] = this.path(this.time);
    this.head.x = this.x;
    this.head.y = this.y;
    this.body.forEach((b, i) => { [b.x, b.y] = this.path(this.time - (i + 1.2) * DELAY); });
  }

  update(dt: number, w: World): void {
    const period = this.phase === 2 ? 6 : 7;
    this.cycle = (this.cycle + dt) % period;
    if (this.melted > 0) this.melted -= dt;
    const inhaling = this.cycle > period - 3.2;
    const open = inhaling || this.melted > 0;
    this.jaw += ((open ? 1 : 0) - this.jaw) * Math.min(1, dt * 6);
    this.exposed = this.jaw > 0.5;
    this.head.role = this.exposed ? 'weak' : 'armor';

    if (inhaling) {
      for (const b of w.balls) {
        if (b.held || b.vy < 0) continue;
        const dx = this.head.x - b.x;
        const d = Math.hypot(dx, this.head.y - b.y);
        if (d < 4.5) b.vx += (dx / d) * 11 * dt;
      }
    }
    if ((this.attack -= dt) <= 0) {
      this.attack = this.phase === 2 ? 3.4 : 4.6;
      const n = this.phase === 2 ? 3 : 2;
      for (let i = 0; i < n; i++) w.telegraph('icicle', w.paddle.x + (i - (n - 1) / 2) * 1.7, 0.5, 1 + i * 0.18);
    }
    this.pose();
  }

  onPhase(w: World): void {
    for (const c of [0, 2, 5, 7]) w.spawnBrick('living', c, 9);
  }

  override hit(w: World, part: BossPart, amount: number, cause: DamageCause, element: Element | null): void {
    if (part === this.head && element === 'fire' && !this.exposed) {
      this.melted = 3;
      this.ping(w, part, element);
      return;
    }
    if (part !== this.head && element === 'energy' && (cause === 'ball' || cause === 'light')) this.hurt(w, 1, this.head, element);
    super.hit(w, part, part === this.head && cause !== 'ball' ? Math.min(1, amount) : amount, cause, element);
  }

  protected override onPartBroken(w: World, part: BossPart): void {
    this.hurt(w, 2, part, null);
  }
}

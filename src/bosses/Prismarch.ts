import type { Element } from '../elements/elements';
import type { DamageCause } from '../gameplay/events';
import type { World } from '../gameplay/World';
import { Boss, type BossPart } from './Boss';

const SHIELDS = 6;
// Close enough for a plain fire hit on a shield to splash onto the core
const ORBIT = 1.95;
/** Keeps a gap wider than the ball between the orbit and the walls */
const SWAY = 1.4;

/**
 * Crystal Nexus. A core behind six orbiting shields.
 * Ice slows the orbit so gaps can be aimed at; fire splashes past shields onto the core;
 * energy arcs between shields and wears them all down.
 */
export class Prismarch extends Boss {
  private readonly core: BossPart;
  private readonly shields: BossPart[] = [];
  private spin = 0;
  private attack = 4;
  private blink = 6;
  private anchor = 0;

  constructor() {
    super({
      id: 'prismarca', name: 'Prismarca', title: 'Guardiã do Crystal Nexus',
      hint: 'Passa a bola entre os escudos. O gelo abranda a órbita.', relic: 'relic_nexus',
    }, 22);
    this.y = 4.2;
    this.core = this.part('weak', 0.8);
    for (let i = 0; i < SHIELDS; i++) this.shields.push(this.part('shield', 0.52, 2));
  }

  pose(): void {
    this.core.x = this.x;
    this.core.y = this.y;
    this.shields.forEach((s, i) => {
      const a = this.spin + (i / SHIELDS) * Math.PI * 2;
      s.x = this.x + Math.cos(a) * ORBIT;
      s.y = this.y + Math.sin(a) * ORBIT;
    });
  }

  update(dt: number, w: World): void {
    const angry = this.phase === 2;
    this.spin += dt * (angry ? -1.25 : 0.75);
    if (angry) {
      // Glides to a new anchor every few seconds instead of swaying
      if ((this.blink -= dt) <= 0) {
        this.blink = 5;
        this.anchor = this.anchor > 0 ? -SWAY : this.anchor < 0 ? 0 : SWAY;
      }
      this.x += (this.anchor - this.x) * Math.min(1, dt * 3);
    } else this.x = Math.sin(this.time * 0.45) * SWAY;

    for (const s of this.shields) {
      if (s.active) continue;
      s.timer += dt;
      const clear = w.balls.every((b) => Math.hypot(b.x - s.x, b.y - s.y) > 0.8);
      if (s.timer > (angry ? 8 : 11) && clear) {
        s.timer = 0;
        s.active = true;
        s.hp = s.maxHp;
      }
    }
    if ((this.attack -= dt) <= 0) {
      this.attack = angry ? 4.2 : 5.5;
      w.telegraph('beam', w.paddle.x, 0.9, 1.15);
      if (angry) w.telegraph('beam', w.paddle.x > 0 ? w.paddle.x - 2.6 : w.paddle.x + 2.6, 0.9, 1.5);
    }
    this.pose();
  }

  onPhase(w: World): void {
    for (const [c, r] of [[1, 8], [6, 8], [0, 7], [7, 7]] as const) w.spawnBrick('phase', c, r);
  }

  override hit(w: World, part: BossPart, amount: number, cause: DamageCause, element: Element | null): void {
    // Indirect hits on the core are worth less, so aiming through the gaps stays the best plan
    super.hit(w, part, part === this.core && cause !== 'ball' ? Math.min(1, amount) : amount, cause, element);
  }
}

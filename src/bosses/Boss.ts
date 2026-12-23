import { GRID, LIGHT } from '../config/gameplay';
import type { Element } from '../elements/elements';
import type { DamageCause } from '../gameplay/events';
import type { World } from '../gameplay/World';

/** weak: damages the boss. shield/pylon: has its own hp. armor: only deflects. */
export type PartRole = 'weak' | 'shield' | 'pylon' | 'armor';

export interface BossPart {
  readonly key: number;
  role: PartRole;
  x: number;
  y: number;
  r: number;
  /** Collides and can be targeted */
  active: boolean;
  hp: number;
  maxHp: number;
  /** Pylons: the element that breaks them */
  lock: Element | null;
  timer: number;
}

export interface BossInfo {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  /** One-line hint shown on arrival */
  readonly hint: string;
  readonly relic: string;
}

export abstract class Boss {
  x = 0;
  y = 3.6;
  phase = 1;
  time = 0;
  /** Seconds of ice slow left */
  chilled = 0;
  /** The core/weak point can be hurt right now */
  exposed = true;
  readonly parts: BossPart[] = [];
  hp: number;
  private prismIn: number = LIGHT.bossFirst;
  private prismWave = 0;

  protected constructor(readonly info: BossInfo, readonly maxHp: number) {
    this.hp = maxHp;
  }

  protected part(role: PartRole, r: number, hp = 1, lock: Element | null = null): BossPart {
    const p: BossPart = { key: this.parts.length, role, x: this.x, y: this.y, r, active: true, hp, maxHp: hp, lock, timer: 0 };
    this.parts.push(p);
    return p;
  }

  /** Lays parts out before the fight starts */
  abstract pose(): void;
  abstract update(dt: number, w: World): void;
  /** Called once per phase change */
  abstract onPhase(w: World): void;

  step(dt: number, w: World): void {
    if (this.chilled > 0) this.chilled -= dt;
    const slowed = dt * (this.chilled > 0 ? 0.35 : 1);
    this.time += slowed;
    this.update(slowed, w);
    if (w.level.light) this.offerPrisms(dt, w);
  }

  /** Pairs of prisms under the boss: hitting one turns the ball's light against it */
  private offerPrisms(dt: number, w: World): void {
    if (w.bricks.some((b) => b.alive && b.type === 'prism') || (this.prismIn -= dt) > 0) return;
    const col = [2, 1, 3][this.prismWave % 3]!;
    for (const c of [col, GRID.cols - 1 - col]) w.spawnBrick('prism', c, LIGHT.bossRow);
    // A ball in the way can block both: try again on the next step
    if (!w.bricks.some((b) => b.alive && b.type === 'prism')) return;
    this.prismIn = LIGHT.bossEvery;
    this.prismWave++;
  }

  /** Default reactions; bosses override to add their own elemental rules. */
  hit(w: World, part: BossPart, amount: number, _cause: DamageCause, element: Element | null): void {
    if (part.role === 'weak') this.hurt(w, amount, part, element);
    else if (part.role === 'armor') this.ping(w, part, element);
    else this.damagePart(w, part, amount, element);
  }

  protected ping(w: World, part: BossPart, element: Element | null): void {
    w.emit({ type: 'bossHit', x: part.x, y: part.y, weak: false, amount: 0, element });
  }

  protected damagePart(w: World, part: BossPart, amount: number, element: Element | null): void {
    part.hp -= amount;
    if (part.hp <= 0) {
      part.active = false;
      w.emit({ type: 'bossPartBroken', x: part.x, y: part.y });
      if (w.level.capsules > 0) w.powers.bossDrop(part.x, part.y);
      this.onPartBroken(w, part);
    } else this.ping(w, part, element);
  }
  protected onPartBroken(_w: World, _part: BossPart): void {}

  protected hurt(w: World, amount: number, part: BossPart, element: Element | null): void {
    if (this.hp <= 0) return;
    const before = this.hp;
    // A phase change can't be skipped by one huge hit
    const half = this.maxHp / 2;
    this.hp = this.phase === 1 && before > half ? Math.max(half, before - amount) : Math.max(0, before - amount);
    w.emit({ type: 'bossHit', x: part.x, y: part.y, weak: true, amount: before - this.hp, element });
    if (this.phase === 1 && this.hp <= half) {
      this.phase = 2;
      w.emit({ type: 'bossPhase', phase: 2, x: this.x, y: this.y });
      this.onPhase(w);
    }
  }
}

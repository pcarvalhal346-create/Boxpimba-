import { ARENA } from '../config/gameplay';
import { POWER, POWERS, POWER_IDS, type PowerId } from '../config/powers';
import { ELEMENT_IDS, type Element } from '../elements/elements';
import { BRICKS, type Brick } from '../entities/brick';
import type { BossPart } from '../bosses/Boss';
import { clamp } from '../utils/math';
import { Rng } from '../utils/rng';
import type { World } from './World';

export interface Capsule { id: PowerId; x: number; y: number }
export interface Missile { x: number; y: number; angle: number; target: Brick | BossPart; delay: number; life: number }
export interface Hole { x: number; y: number; time: number }

const isElement = (id: PowerId): id is Element => (ELEMENT_IDS as readonly string[]).includes(id);

/**
 * Temporary powers that fall from marked bricks and from bosses. They live here and never touch `Stats`:
 * a power is something the World asks about, so nothing can be left behind when it ends.
 */
export class PowerUps {
  readonly capsules: Capsule[] = [];
  readonly missiles: Missile[] = [];
  /** Seconds left of each timed power, oldest first */
  readonly active = new Map<PowerId, number>();
  hole: Hole | null = null;
  /** Where the laser stops this step, or null while it is off */
  laserY: number | null = null;
  private rng: Rng;
  private gun = 0;
  private side = 1;
  private cut = 0;
  private sinceDrop = 0;

  constructor(private readonly w: World, private readonly seed: number) {
    this.rng = Rng.stream(seed, 'powers');
  }

  on(id: PowerId): boolean {
    return this.active.has(id);
  }
  /** Element a plain paddle is carrying */
  get element(): Element | null {
    for (const e of ELEMENT_IDS) if (this.active.has(e)) return e;
    return null;
  }
  get widthScale(): number {
    return this.on('wide') ? POWER.wideScale : this.on('unstable') ? POWER.narrowScale : 1;
  }
  get timeScale(): number {
    return this.on('slow') ? POWER.slowScale : 1;
  }
  private get plain(): boolean {
    return this.w.stats.zones.length === 0;
  }

  /** Chooses which bricks carry a capsule. Marks are visible from the start, so they are a choice, not luck. */
  startLevel(count: number, bricks: readonly Brick[], stage: number): void {
    this.clear();
    this.sinceDrop = 0;
    this.rng = Rng.stream(this.seed, `powers:${stage}`);
    if (count <= 0) return;
    const spots = bricks.filter((b) => BRICKS[b.type].required && b.type !== 'drifter');
    const mark = (id: PowerId, low: boolean): void => {
      if (!spots.length) return;
      const b = this.rng.weighted(spots, (k) => (low ? 1 + k.row * k.row : 1));
      b.capsule = id;
      spots.splice(spots.indexOf(b), 1);
    };
    // A plain paddle has no other source of elements: one of each low down, plus spares
    if (this.plain) {
      for (const e of this.rng.shuffle([...ELEMENT_IDS])) mark(e, true);
      for (let i = 0; i < 2; i++) mark(this.rng.pick(ELEMENT_IDS), false);
    }
    const used: PowerId[] = [];
    for (let i = 0; i < (this.plain ? count - 1 : count); i++) {
      // The very first level always shows what a capsule is with the most readable one
      const id = stage === 0 && i === 0 ? 'guns' : this.draw(used);
      used.push(id);
      mark(id, stage === 0 && i === 0);
    }
  }
  private draw(skip: readonly PowerId[]): PowerId {
    const options = POWER_IDS.filter((p) => POWERS[p].weight > 0 && !skip.includes(p) && !(p === 'magnet' && this.w.stats.magnet));
    return this.rng.weighted(options, (p) => POWERS[p].weight);
  }

  drop(id: PowerId, x: number, y: number): void {
    this.capsules.push({ id, x: clamp(x, ARENA.left + 0.5, ARENA.right - 0.5), y });
    this.w.emit({ type: 'capsuleDropped', id, x, y });
  }
  /** Always something good */
  reward(x: number, y: number): void {
    if (this.w.level.capsules > 0) this.drop(this.draw(['unstable']), x, y);
  }
  /** A broken boss part, or a long wait, lets one go */
  bossDrop(x: number, y: number): void {
    const hurry = this.plain ? 0.6 : 1;
    if (this.sinceDrop < POWER.bossGap * hurry) return;
    this.sinceDrop = 0;
    if (this.plain && (!this.element || this.rng.chance(0.4))) {
      // What the boss asks for right now, when it asks for something
      const locks = this.w.boss?.parts.filter((p) => p.active && p.lock).map((p) => p.lock!) ?? [];
      this.drop(this.rng.pick(locks.length ? locks : ELEMENT_IDS), x, y);
    } else this.drop(this.draw([]), x, y);
  }

  /** Everything ends: new level, life lost, level cleared */
  clear(): void {
    this.capsules.length = this.missiles.length = 0;
    this.active.clear();
    this.hole = null;
    this.laserY = null;
    this.w.fitPaddle();
  }

  take(id: PowerId): void {
    const { w } = this;
    const def = POWERS[id];
    w.score += id === 'unstable' ? Math.round(POWER.unstableScore * (1 + w.level.stage / 4)) : POWER.catchScore;
    if (id === 'unstable') w.loot += 2;
    if (def.duration > 0) {
      if (isElement(id)) for (const e of ELEMENT_IDS) this.active.delete(e);
      if (id === 'wide') this.active.delete('unstable');
      if (id === 'unstable') this.active.delete('wide');
      // Refreshing a power also makes it the newest one
      this.active.delete(id);
      this.active.set(id, def.duration);
      const good = [...this.active.keys()].filter((k) => !isElement(k) && k !== 'unstable');
      if (good.length > POWER.maxActive) this.end(good[0]!);
    }
    w.fitPaddle();
    w.emit({ type: 'powerUp', id, x: w.paddle.x, y: w.paddle.y });
    if (id === 'multi') w.splitBall();
    else if (id === 'shield') w.addBarrier(1);
    else if (id === 'missiles') this.launch();
    else if (id === 'hole') this.collapse();
    else if (id === 'overload') w.charge(null);
    else if (isElement(id)) w.charge(id);
    else if (id === 'guns') this.gun = 0;
    else if (id === 'laser') this.cut = 0;
  }
  private end(id: PowerId): void {
    this.active.delete(id);
    if (id === 'laser') this.laserY = null;
    this.w.fitPaddle();
    this.w.emit({ type: 'powerEnded', id });
  }

  step(dt: number): void {
    const { w } = this;
    for (const [id, t] of this.active) {
      if (t <= dt) this.end(id);
      else this.active.set(id, t - dt);
    }
    if (w.boss && w.level.capsules > 0) {
      this.sinceDrop += dt;
      if (this.sinceDrop > POWER.bossWait * (this.plain ? 0.6 : 1)) this.bossDrop(w.boss.x, w.boss.y - 0.8);
    }
    if (!w.boss && this.plain && w.level.capsules > 0) {
      // A plain paddle never runs dry for good: some bricks are hopeless without an element
      this.sinceDrop = this.element || this.capsules.some((c) => isElement(c.id)) ? 0 : this.sinceDrop + dt;
      if (this.sinceDrop > POWER.refill) {
        this.sinceDrop = 0;
        this.drop(this.rng.pick(ELEMENT_IDS), this.rng.range(ARENA.left + 1, ARENA.right - 1), ARENA.top);
      }
    }
    this.fall(dt);
    if (this.on('guns')) this.shoot(dt);
    if (this.on('laser')) this.slice(dt);
    this.fly(dt);
    if (this.hole && (this.hole.time -= dt) <= 0) {
      const { x, y } = this.hole;
      this.hole = null;
      w.emit({ type: 'holeBurst', x, y });
      w.crush(x, y, POWER.holeRadius, POWER.holeDamage);
    }
  }

  private fall(dt: number): void {
    const p = this.w.paddle;
    for (let i = this.capsules.length - 1; i >= 0; i--) {
      const c = this.capsules[i]!;
      c.y -= POWER.fall * dt;
      const caught = Math.abs(c.x - p.x) < p.width / 2 + POWER.radius && Math.abs(c.y - p.y) < p.height / 2 + POWER.radius;
      if (!caught && c.y > ARENA.bottom - 0.4) continue;
      this.capsules.splice(i, 1);
      if (caught) this.take(c.id);
    }
  }

  private shoot(dt: number): void {
    const { w } = this;
    if ((this.gun -= dt) > 0) return;
    this.gun = POWER.gunPeriod;
    this.side = -this.side;
    // A paddle that was just struck can't fire
    if (w.paddle.disabled.length === 1 && w.paddle.disabled[0]! > 0) return;
    w.fireShard(w.paddle.x + this.side * (w.paddle.width / 2 - 0.18), w.paddle.y + 0.35, 0, w.lastZone, true);
  }

  /** Cuts from the bottom up: whatever is lowest in the beam blocks the rest */
  private slice(dt: number): void {
    const { w } = this;
    const t = w.lowestAbove(w.paddle.x, POWER.laserHalfWidth, w.paddle.y);
    this.laserY = t ? t.y : ARENA.top;
    if ((this.cut -= dt) > 0) return;
    this.cut = POWER.laserPeriod;
    if (!t) return;
    w.emit({ type: 'laserCut', x: w.paddle.x, y: t.y });
    w.damageTarget(t, 'type' in t ? 1 : 0.25, 'projectile', null, 1);
  }

  private launch(): void {
    const { w } = this;
    const taken = new Set<object>();
    for (let i = 0; i < 3; i++) {
      const target = w.strongestTarget(taken) ?? w.strongestTarget();
      if (!target) return;
      taken.add(target);
      this.missiles.push({ x: w.paddle.x + (i - 1) * 0.7, y: w.paddle.y + 0.3, angle: (i - 1) * 0.7, target, delay: i * 0.13, life: 4 });
    }
  }
  private fly(dt: number): void {
    const { w } = this;
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i]!;
      if (m.delay > 0) {
        m.x = w.paddle.x + Math.sign(m.angle) * 0.7;
        if ((m.delay -= dt) <= 0) w.emit({ type: 'missileFired', x: m.x, y: m.y });
        continue;
      }
      const lost = 'alive' in m.target ? !m.target.alive : !m.target.active;
      if (lost) {
        const next = w.strongestTarget();
        if (!next) { this.missiles.splice(i, 1); continue; }
        m.target = next;
      }
      const dx = m.target.x - m.x;
      const dy = m.target.y - m.y;
      const d = Math.hypot(dx, dy);
      const turn = Math.atan2(Math.sin(Math.atan2(dx, dy) - m.angle), Math.cos(Math.atan2(dx, dy) - m.angle));
      // The turn rate grows as it ages, so it can never circle its target for ever
      const rate = (5 + (4 - m.life) * 9) * dt;
      m.angle += clamp(turn, -rate, rate);
      m.x += Math.sin(m.angle) * POWER.missileSpeed * dt;
      m.y += Math.cos(m.angle) * POWER.missileSpeed * dt;
      m.life -= dt;
      if (d < 0.45 || m.life <= 0) {
        this.missiles.splice(i, 1);
        if (d >= 0.45) continue;
        w.damageTarget(m.target, POWER.missileDamage, 'projectile', null, 4);
        w.queueExplosion(m.x, m.y, 0.8, 1, 4, 0);
      }
    }
  }

  /** Opens where it can swallow the most */
  private collapse(): void {
    const { w } = this;
    let best: { x: number; y: number } | null = w.boss;
    let most = -1;
    for (const b of w.bricks) {
      if (!b.alive) continue;
      let n = 0;
      for (const k of w.bricks) if (k.alive && Math.hypot(k.x - b.x, k.y - b.y) <= POWER.holeRadius) n += Math.min(3, k.hp);
      if (n > most && !w.boss) { most = n; best = b; }
    }
    if (!best) return;
    this.hole = { x: best.x, y: best.y, time: POWER.holeTime };
    w.emit({ type: 'holeOpened', x: best.x, y: best.y });
  }
}

import { ARENA, BALL } from '../config/gameplay';
import { POWER } from '../config/powers';
import { clamp } from '../utils/math';
import type { SimInput, World } from './World';

/**
 * Scripted player: predicts where the lowest descending ball lands and picks a paddle offset that aims
 * at something useful. `skill` 0..1 adds aiming error. Drives the attract screen and the balance tests.
 */
export class Bot {
  private goal = 0;
  private aim = 0;
  private trackedVy = 1;
  private jitter = 0;

  constructor(private readonly random: () => number, private readonly skill = 1) {}

  think(w: World, out: SimInput): void {
    out.action = (w.phase === 'serve' && w.phaseTime > 0.4) || (w.phase === 'playing' && w.balls.some((b) => b.held && b.holdTimer < 0.6));
    let ball = null;
    let soonest = Infinity;
    for (const b of w.balls) {
      if (b.held || b.vy >= 0) continue;
      const t = (b.y - w.paddle.y) / -b.vy;
      if (t >= 0 && t < soonest) { soonest = t; ball = b; }
    }
    if (!ball) {
      this.trackedVy = 1;
      out.targetX = this.capsuleX(w, 9) ?? (w.balls[0] ? w.balls[0].x * 0.6 : 0);
      return;
    }
    if (this.trackedVy > 0) {
      this.trackedVy = -1;
      this.aim = this.chooseOffset(w);
      this.jitter = (this.random() - 0.5) * (1 - this.skill) * 3.4;
    }
    // Fold the straight-line landing point back into the arena to account for wall bounces
    const lo = ARENA.left + BALL.radius;
    const span = ARENA.right - ARENA.left - BALL.radius * 2;
    let x = (ball.x + ball.vx * soonest - lo) % (span * 2);
    if (x < 0) x += span * 2;
    if (x > span) x = span * 2 - x;
    // Time to spare: fetch a capsule first
    if (soonest > 0.55) {
      const c = this.capsuleX(w, soonest - 0.3);
      if (c !== null) {
        out.targetX = c;
        return;
      }
    }
    this.goal = lo + x - this.aim * (w.paddle.width / 2) + this.jitter;
    out.targetX = clamp(this.goal, ARENA.left, ARENA.right);
  }

  /** Lowest good capsule that lands within `time` seconds */
  private capsuleX(w: World, time: number): number | null {
    let best: { x: number; y: number } | null = null;
    for (const c of w.powers.capsules) if (c.id !== 'unstable' && (!best || c.y < best.y)) best = c;
    return best && (best.y - w.paddle.y) / POWER.fall < time ? best.x : null;
  }

  private chooseOffset(w: World): number {
    const zones = w.stats.zones;
    if (!zones.length) return (this.random() - 0.5) * 1.5;
    const locks = w.boss?.parts.filter((p) => p.active && p.lock).map((p) => p.lock) ?? [];
    const wanted = zones.map((z, i) => ({ z, i })).filter(({ z, i }) => w.paddle.disabled[i]! <= 0 && (!locks.length || locks.includes(z)));
    const pick = wanted.length ? wanted[Math.floor(this.random() * wanted.length)]!.i : Math.floor(this.random() * zones.length);
    return ((pick + 0.5 + (this.random() - 0.5) * 0.6) / zones.length) * 2 - 1;
  }
}

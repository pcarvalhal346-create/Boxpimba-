import { SIM_DT } from '../../src/core/GameLoop';
import { ELEMENTS, type Element } from '../../src/elements/elements';
import type { Brick } from '../../src/entities/brick';
import type { GameEvent } from '../../src/gameplay/events';
import { World } from '../../src/gameplay/World';
import { levelFromRows } from '../../src/levels/generator';
import type { LevelSpec } from '../../src/levels/types';
import { Build } from '../../src/upgrades/Build';
import { upgradeById } from '../../src/upgrades/catalog';

/** Grants upgrades directly, ignoring prerequisites, to test each one in isolation */
export function makeBuild(upgrades: Record<string, number> = {}, paddle = 'prisma', ball = 'fotao'): Build {
  const b = new Build(paddle, ball);
  for (const [id, n] of Object.entries(upgrades)) {
    if (!upgradeById.has(id)) throw new Error(id);
    b.stacks.set(id, n);
  }
  (b as unknown as { stats: unknown }).stats = (b as unknown as { compute(): unknown }).compute();
  return b;
}
export function makeWorld(rows: string[], upgrades: Record<string, number> = {}, extra: Partial<LevelSpec> = {}, build?: Build): World {
  const w = new World(build ?? makeBuild(upgrades), 7, levelFromRows(rows, extra));
  w.events.length = 0;
  return w;
}
export const at = (w: World, col: number, row: number): Brick =>
  w.bricks.find((b) => b.row === row && Math.abs(b.x - (col - 3.5) * 1.08) < 0.05)!;

export function run(w: World, seconds: number, targetX: number | null = null, action = false): GameEvent[] {
  const out: GameEvent[] = [];
  const n = Math.round(seconds / SIM_DT);
  for (let i = 0; i < n; i++) {
    w.step(SIM_DT, { targetX, action: action && i === 0 });
    out.push(...w.events.splice(0));
  }
  return out;
}
/** Places the ball right under a brick, travelling straight up, then plays until just after impact. */
export function shoot(w: World, target: { x: number; y: number }, element: Element | null = null, seconds = 0.06, power = 0): GameEvent[] {
  if (w.phase === 'serve') run(w, SIM_DT, null, true);
  const b = w.balls[0]!;
  Object.assign(b, {
    held: false, x: target.x, y: target.y - 0.6, vx: 0, vy: b.speed, element, lastElement: element,
    charges: element ? ELEMENTS[element].charges : 0, power, lastHitId: -1, spectrum: false,
  });
  const ev = run(w, seconds);
  // Park the ball so it doesn't interfere with what is measured next
  Object.assign(b, { x: -4.2, y: -2, vx: 0, vy: b.speed });
  return ev;
}
/** Drops the ball on the paddle at `offset` (-1..1). */
export function drop(w: World, offset: number): GameEvent[] {
  if (w.phase === 'serve') run(w, SIM_DT, null, true);
  const b = w.balls[0]!;
  const p = w.paddle;
  Object.assign(b, { held: false, x: p.x + (offset * p.width) / 2, y: p.y + 0.6, vx: 0, vy: -b.speed });
  return run(w, 0.06);
}
export const types = (ev: GameEvent[]): string[] => ev.map((e) => e.type);
export const count = (ev: GameEvent[], type: GameEvent['type']): number => ev.filter((e) => e.type === type).length;

import { describe, expect, it } from 'vitest';
import { ARENA } from '../../src/config/gameplay';
import { POWER, POWERS, POWER_IDS, type PowerId } from '../../src/config/powers';
import { SIM_DT } from '../../src/core/GameLoop';
import { BRICKS } from '../../src/entities/brick';
import { World } from '../../src/gameplay/World';
import { generateLevel } from '../../src/levels/generator';
import { Build } from '../../src/upgrades/Build';
import { at, count, drop, makeBuild, makeWorld, run, shoot, types } from './helpers';

const WALL = ['33333333', '33333333', '33333333'];
/** A world in play with its ball parked out of the way */
function ready(rows = WALL, paddle = 'prisma', extra = {}): World {
  const w = makeWorld(rows, {}, extra, makeBuild({}, paddle));
  run(w, SIM_DT, null, true);
  park(w);
  return w;
}
const park = (w: World): void => { Object.assign(w.balls[0]!, { x: -4.2, y: -4, vx: 0, vy: w.balls[0]!.speed }); };
const hp = (w: World): number => w.bricks.reduce((n, b) => n + (b.alive ? b.hp : 0), 0);

describe('capsules', () => {
  it('are marked from the start, on bricks that must be broken, the same way for the same seed', () => {
    const marks = (seed: number, stage: number, paddle = 'prisma'): string[] =>
      new World(new Build(paddle), seed, generateLevel(seed, stage)).bricks.filter((b) => b.capsule).map((b) => `${b.capsule}@${b.x.toFixed(2)},${b.row}`);
    for (let seed = 0; seed < 30; seed++) for (const stage of [0, 1, 5, 10]) {
      expect(marks(seed, stage)).toHaveLength(stage ? 3 : 2);
      expect(marks(seed, stage)).toEqual(marks(seed, stage));
      const w = new World(new Build(), seed, generateLevel(seed, stage));
      for (const b of w.bricks) if (b.capsule) expect(BRICKS[b.type].required).toBe(true);
      expect(marks(seed, stage, 'classica').map((m) => m.split('@')[0])).toEqual(expect.arrayContaining(['ice', 'fire', 'energy']));
    }
    expect(marks(3, 0).join()).toContain('guns');
  });
  it('fall from the broken brick and work when caught', () => {
    const w = ready(['...1....', '.......1']);
    const b = at(w, 3, 0);
    b.capsule = 'wide';
    w.damageBrick(b, 1, 'ball', null);
    expect(w.powers.capsules).toHaveLength(1);
    // Skip most of the fall, or the parked ball would be lost first
    w.powers.capsules[0]!.y = -4;
    const ev = run(w, 1, b.x);
    expect(count(ev, 'powerUp')).toBe(1);
    expect(w.powers.on('wide')).toBe(true);
  });
  it('do nothing when missed', () => {
    const w = ready();
    w.powers.drop('wide', 3.5, 0);
    expect(types(run(w, 4, -3))).not.toContain('powerUp');
    expect(w.powers.capsules).toHaveLength(0);
  });
  it('keep two good powers at most, dropping the oldest', () => {
    const w = ready();
    for (const id of ['wide', 'slow', 'giant'] as const) w.powers.take(id);
    expect([...w.powers.active.keys()]).toEqual(['slow', 'giant']);
    w.powers.take('unstable');
    expect(w.powers.active.size).toBe(3);
  });
  it('never change the build, and leave nothing behind', () => {
    const w = ready();
    const before = JSON.stringify(w.stats);
    const width = w.paddle.width;
    for (const id of POWER_IDS) { w.powers.take(id); run(w, 0.3); if (w.phase !== 'playing') break; park(w); }
    w.powers.clear();
    run(w, SIM_DT);
    expect(JSON.stringify(w.stats)).toBe(before);
    expect(w.paddle.width).toBe(width);
    expect(w.balls[0]!.radius).toBe(w.balls[0]!.baseRadius);
  });
  it('end when a life is lost', () => {
    const w = ready();
    w.powers.take('wide');
    w.powers.drop('slow', 0, 0);
    Object.assign(w.balls[0]!, { x: 4, y: ARENA.bottom + 0.3, vx: 0, vy: -8 });
    run(w, 0.3, -4);
    expect(w.phase).toBe('serve');
    expect([w.powers.active.size, w.powers.capsules.length]).toEqual([0, 0]);
  });
});

describe('each power', () => {
  it('has a name, a text and a limit', () => {
    for (const id of POWER_IDS) {
      expect(POWERS[id].name.length).toBeGreaterThan(2);
      expect(POWERS[id].text.length).toBeGreaterThan(10);
      const w = ready();
      w.powers.take(id);
      park(w);
      let t = 0;
      for (; t < 20 && w.powers.on(id); t += 0.1) { park(w); run(w, 0.1); }
      expect(Math.abs(t - POWERS[id].duration)).toBeLessThan(0.25);
    }
  });
  it('guns fire on their own and carry the last zone', () => {
    const w = ready();
    drop(w, -0.66);
    park(w);
    w.powers.take('guns');
    const ev = run(w, 1.5, 0);
    expect(count(ev, 'shardFired')).toBeGreaterThanOrEqual(3);
    expect(count(ev, 'freeze')).toBeGreaterThan(0);
  });
  it('the laser cuts the lowest brick first and is stopped by a monolith', () => {
    const w = ready();
    w.powers.take('laser');
    run(w, 0.6, 0.54);
    expect(at(w, 4, 2).hp).toBeLessThan(3);
    expect(at(w, 4, 0).hp).toBe(3);
    const m = ready(['11111111', 'MMMMMMMM']);
    m.powers.take('laser');
    run(m, 2, 0);
    expect(m.requiredLeft).toBe(8);
  });
  it('missiles always land, wherever they start', () => {
    for (const x of [-3, 0, 3]) {
      const w = ready();
      run(w, 0.2, x);
      park(w);
      const before = hp(w);
      w.powers.take('missiles');
      run(w, 2, x);
      expect(before - hp(w)).toBeGreaterThanOrEqual(9);
      expect(w.powers.missiles).toHaveLength(0);
    }
  });
  it('multiball adds two real balls', () => {
    const w = ready();
    w.powers.take('multi');
    expect(w.balls).toHaveLength(3);
    expect(w.balls.every((b) => b.ttl === Infinity)).toBe(true);
  });
  it('the giant ball ploughs through what it breaks', () => {
    const w = ready(['...1....', '...1....', '...1....', '1.......']);
    w.powers.take('giant');
    shoot(w, at(w, 3, 2), null, 0.35);
    expect(w.requiredLeft).toBe(1);
  });
  it('a wide paddle stays inside the arena', () => {
    const w = ready();
    run(w, 0.3, 9);
    w.powers.take('wide');
    expect(w.paddle.x + w.paddle.width / 2).toBeLessThanOrEqual(ARENA.right + 1e-9);
    w.powers.take('unstable');
    expect(w.paddle.width).toBeCloseTo(w.stats.paddleWidth * POWER.narrowScale);
  });
  it('the magnet holds the ball until released', () => {
    const w = ready();
    w.powers.take('magnet');
    drop(w, 0.3);
    expect(w.balls[0]!.held).toBe(true);
    run(w, 0.1, null, true);
    expect(w.balls[0]!.held).toBe(false);
  });
  it('slow time halves the ball but not the paddle', () => {
    const w = ready();
    w.powers.take('slow');
    const b = w.balls[0]!;
    const y = b.y;
    run(w, 0.2, 3);
    expect(b.y - y).toBeCloseTo(b.speed * 0.2 * POWER.slowScale, 1);
    expect(w.paddle.x).toBeCloseTo(3);
  });
  it('the shield saves one ball', () => {
    const w = ready();
    w.powers.take('shield');
    Object.assign(w.balls[0]!, { x: 4, y: ARENA.bottom + 0.3, vx: 0, vy: -8 });
    expect(types(run(w, 0.3, -4))).toContain('barrier');
    expect(w.lives).toBe(3);
  });
  it('overload triggers the three elements in one hit', () => {
    const w = ready();
    w.powers.take('overload');
    drop(w, 0);
    expect(w.balls[0]!.spectrum).toBe(true);
    const b = w.balls[0]!;
    Object.assign(b, { x: at(w, 3, 2).x, y: at(w, 3, 2).y - 0.6, vx: 0, vy: b.speed });
    expect(types(run(w, 0.15))).toEqual(expect.arrayContaining(['explosion', 'chain', 'freeze']));
  });
  it('the black hole crushes what surrounds it', () => {
    const w = ready();
    w.powers.take('hole');
    const ev = run(w, POWER.holeTime + 0.1);
    expect(count(ev, 'brickDestroyed')).toBeGreaterThan(4);
  });
  it('the unstable capsule pays and shrinks', () => {
    const w = ready();
    w.powers.take('unstable');
    expect(w.score).toBeGreaterThanOrEqual(POWER.unstableScore);
    expect(w.paddle.width).toBeLessThan(w.stats.paddleWidth);
  });
});

describe('plain paddle', () => {
  it('gives no element until a capsule brings one, then gives it everywhere', () => {
    const w = ready(WALL, 'classica');
    drop(w, 0.7);
    expect(w.balls[0]!.element).toBeNull();
    for (const e of ['ice', 'fire', 'energy'] as const) {
      w.powers.take(e as PowerId);
      for (const x of [-0.8, 0, 0.8]) { drop(w, x); expect(w.balls[0]!.element).toBe(e); }
    }
    expect(w.powers.active.size).toBe(1);
  });
  it('is never left without elements for good', () => {
    const w = ready(WALL, 'classica', { capsules: 1 });
    for (const b of w.bricks) b.capsule = null;
    let seen = false;
    for (let t = 0; t < POWER.refill + 1 && !seen; t += 0.1) { park(w); seen = run(w, 0.1).some((e) => e.type === 'capsuleDropped'); }
    expect(seen).toBe(true);
  });
  it('is offered elemental upgrades', () => {
    const b = new Build('classica');
    b.add('deep_frost');
    expect(b.level('deep_frost')).toBe(1);
  });
});

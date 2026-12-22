import { describe, expect, it } from 'vitest';
import { SIM_DT } from '../../src/core/GameLoop';
import { ARENA, BALL, GRID } from '../../src/config/gameplay';
import { newHit, sweepBox, sweepCircle } from '../../src/physics/sweep';
import { Bot } from '../../src/gameplay/Bot';
import { World } from '../../src/gameplay/World';
import { TOTAL_STAGES, generateLevel } from '../../src/levels/generator';
import { Rng } from '../../src/utils/rng';
import { at, makeBuild, makeWorld, run, types } from './helpers';

describe('sweep', () => {
  const h = newHit();
  it('finds the exact moment a face is touched, however fast the ball', () => {
    expect(sweepBox(0, -100, 0, 200, 0.5, 0, 0, 1, 1, h)).toBe(true);
    expect(h.t * 200 - 100).toBeCloseTo(-1.5);
    expect([h.nx, h.ny]).toEqual([0, -1]);
  });
  it('treats corners as round', () => {
    expect(sweepBox(-1.45, -3, 0, 6, 0.5, 0, 0, 1, 1, h)).toBe(true);
    expect(h.nx).toBeLessThan(0);
    expect(Math.hypot(h.nx, h.ny)).toBeCloseTo(1);
    // Passes through the grown box's corner without touching the rounded one
    expect(sweepBox(-1.5, -1.45, 0.05, -0.05, 0.5, 0, 0, 1, 1, h)).toBe(false);
  });
  it('ignores contacts the ball is already leaving', () => {
    expect(sweepBox(0, -1.4, 0, -1, 0.5, 0, 0, 1, 1, h)).toBe(false);
    expect(sweepCircle(0, -1.4, 0, -1, 0.5, 0, 0, 1, h)).toBe(false);
  });
  it('a ball resting on a side is only stopped by moving into that side', () => {
    const x = -1 - 0.5;
    expect(sweepBox(x, 0.2, -1, 3, 0.5, 0, 0, 1, 1, h)).toBe(false);
    expect(sweepBox(x, 0.2, 0, 3, 0.5, 0, 0, 1, 1, h)).toBe(false);
    expect(sweepBox(x, 0.2, 1, 3, 0.5, 0, 0, 1, 1, h)).toBe(true);
    expect([h.nx, Math.abs(h.ny)]).toEqual([-1, 0]);
  });
  it('agrees with brute-force stepping over random shots', () => {
    const g = new Rng(3);
    for (let i = 0; i < 3000; i++) {
      const [px, py, dx, dy] = [g.range(-3, 3), g.range(-3, 3), g.range(-6, 6), g.range(-6, 6)];
      const dist = (x: number, y: number) => Math.hypot(Math.max(Math.abs(x) - 1, 0), Math.max(Math.abs(y) - 0.5, 0));
      if (dist(px, py) < 0.31) continue;
      let brute = 2;
      for (let k = 0; k <= 2000; k++) if (dist(px + (dx * k) / 2000, py + (dy * k) / 2000) < 0.3) { brute = k / 2000; break; }
      const got = sweepBox(px, py, dx, dy, 0.3, 0, 0, 1, 0.5, h);
      if (brute <= 1) { expect(got).toBe(true); expect(Math.abs(h.t - brute)).toBeLessThan(0.002); }
      else if (got) expect(dist(px + dx * h.t, py + dy * h.t)).toBeGreaterThan(0.2999);
    }
  });
});

describe('ball', () => {
  it('a wall of bricks reflects like a flat surface, seams included', () => {
    const w = makeWorld(['33333333']);
    for (let x = -3.6; x <= 3.6; x += 0.04) {
      run(w, SIM_DT, null, w.phase === 'serve');
      const b = w.balls[0]!;
      w.bricks.forEach((k) => (k.hp = 3));
      Object.assign(b, { x, y: w.bricks[0]!.y - 0.7, vx: 0, vy: b.speed, element: null, idleBounces: 0, lastHitId: -1 });
      run(w, 0.06);
      expect(Math.abs(b.vx), `x=${x}`).toBeLessThan(1e-9);
      expect(b.vy).toBeCloseTo(-b.speed);
      expect(w.bricks.reduce((s, k) => s + (3 - k.hp), 0), 'exactly one hit').toBe(1);
    }
  });
  it('is never stopped or duplicated by extreme speed', () => {
    const w = makeWorld(['11111111'], {}, { speed: 13 });
    run(w, SIM_DT, null, true);
    const b = w.balls[0]!;
    b.speed = 400; // more than three units per step: any discrete check would tunnel
    Object.assign(b, { x: at(w, 3, 0).x, y: 3, vx: 0, vy: 400 });
    run(w, SIM_DT);
    expect(w.bricks.filter((k) => !k.alive)).toHaveLength(1);
    expect(b.vy).toBeLessThan(0);
  });
  it('leaves concave corners from any angle', () => {
    for (let k = 0; k < 720; k++) {
      const w = makeWorld(['33333333', '333..333', '333..333', '3......3']);
      w.practice = true;
      run(w, SIM_DT, null, true);
      const b = w.balls[0]!;
      const a = (k / 720) * Math.PI * 2;
      Object.assign(b, { x: 0.02, y: at(w, 2, 2).y, vx: Math.sin(a) * b.speed, vy: Math.cos(a) * b.speed });
      const seen = new Set<string>();
      for (let i = 0; i < 60; i++) { run(w, SIM_DT); seen.add(`${b.x.toFixed(3)},${b.y.toFixed(3)}`); }
      expect(seen.size, `angle ${k}`).toBeGreaterThan(55);
    }
  });
  it('never gets stuck in a flat trajectory', () => {
    const w = makeWorld(['1.......']);
    run(w, SIM_DT, null, true);
    const b = w.balls[0]!;
    Object.assign(b, { x: 0, y: 0, vx: b.speed, vy: 0.0001 });
    run(w, SIM_DT);
    expect(Math.abs(b.vy)).toBeGreaterThanOrEqual(b.speed * BALL.minVertical - 1e-6);
  });
  it('escapes a closed loop between indestructible surfaces', () => {
    const w = makeWorld(['...1....', '........', '........', '........', '...M....']);
    run(w, SIM_DT, null, true);
    const b = w.balls[0]!;
    const m = at(w, 3, 4);
    // Vertical loop between the monolith's top and the ceiling
    at(w, 3, 0).alive = false;
    w.requiredLeft = 1;
    Object.assign(b, { x: m.x, y: m.y + 1, vx: 0, vy: b.speed });
    run(w, 12);
    expect(w.phase === 'serve' || Math.abs(b.x - m.x) > 0.7).toBe(true);
  });
  it('a paddle moving into the side of a low ball does not teleport it upwards', () => {
    const w = makeWorld(['1.......']);
    run(w, SIM_DT, null, true);
    const b = w.balls[0]!;
    Object.assign(b, { x: 3, y: w.paddle.y - 0.1, vx: 0, vy: -b.speed });
    const ev = run(w, 0.1, 3);
    expect(types(ev)).not.toContain('paddleHit');
  });
});

it('soak: invariants hold on every generated stage with a full build', () => {
  const build = makeBuild({ twin: 1, orbit: 2, fork: 2, embers: 2, splinters: 2, chain_reaction: 2, fission: 2, cannons: 2, magnet: 1 });
  for (let stage = 0; stage < TOTAL_STAGES; stage++) {
    const g = new Rng(stage + 1);
    const w = new World(build, stage + 5, generateLevel(stage + 5, stage));
    const bot = new Bot(() => g.next(), 0.8);
    const input = { targetX: null, action: false };
    for (let i = 0; i < 120 * 40 && w.phase !== 'over'; i++) {
      bot.think(w, input);
      w.step(SIM_DT, input);
      w.events.length = 0;
      expect(w.requiredLeft).toBeGreaterThanOrEqual(0);
      for (const b of w.balls) {
        if (!Number.isFinite(b.x + b.y + b.vx + b.vy)) throw new Error('NaN');
        if (b.x < ARENA.left + b.radius - 1e-6 || b.x > ARENA.right - b.radius + 1e-6 || b.y > ARENA.top - b.radius + 1e-6) throw new Error(`out of bounds ${b.x},${b.y}`);
        if (b.held || w.phase !== 'playing') continue;
        if (Math.abs(Math.hypot(b.vx, b.vy) - b.speed) > 1e-6) throw new Error('speed drift');
        for (const k of w.bricks) {
          if (k.alive && !k.ghost && k.type !== 'drifter' && Math.abs(b.x - k.x) < GRID.brickW / 2 - 0.05 && Math.abs(b.y - k.y) < GRID.brickH / 2 - 0.05) {
            throw new Error(`inside brick ${k.type} stage ${stage}`);
          }
        }
      }
    }
  }
});

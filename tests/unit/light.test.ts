import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/gameplay/events';
import { ARENA } from '../../src/config/gameplay';
import { Rng } from '../../src/utils/rng';
import { SIM_DT } from '../../src/core/GameLoop';
import { Bot } from '../../src/gameplay/Bot';
import { World } from '../../src/gameplay/World';
import { validateLevel } from '../../src/levels/generator';
import { lightLevel } from '../../src/levels/lab';
import { gemPlanes } from '../../src/rendering/glass';
import { SOLIDS } from '../../src/rendering/BricksView';
import { Build } from '../../src/upgrades/Build';
import { at, count, makeWorld, shoot } from './helpers';

const split = (ev: GameEvent[]): Extract<GameEvent, { type: 'lightSplit' }> => ev.find((e) => e.type === 'lightSplit') as never;

describe('light that splits', () => {
  it('leaves a prism as three rays, one per element, away from the ball', () => {
    const w = makeWorld(['33333333', '........', '........', '...2....'], {}, { light: true });
    const e = split(shoot(w, at(w, 3, 3)));
    expect(e.rays.map((r) => r.element)).toEqual(['fire', 'ice', 'energy']);
    for (const r of e.rays) expect(r.points.at(-1)![1]).toBeGreaterThan(e.y);
    // Fire and energy hurt what they touch, ice freezes it
    expect(w.bricks.filter((b) => b.row === 0 && b.hp < 3)).toHaveLength(2);
    expect(w.bricks.filter((b) => b.row === 0 && b.frozen > 0)).toHaveLength(1);
  });
  it('crosses further prisms and always ends inside the arena', () => {
    const w = makeWorld(['22222222', '22222222', '22222222', '22222222'], {}, { light: true });
    const e = split(shoot(w, at(w, 4, 3)));
    expect(Math.max(...e.rays.map((r) => r.points.length))).toBeGreaterThan(2);
    for (const r of e.rays) for (const [x, y] of r.points) {
      expect(Math.abs(x)).toBeLessThanOrEqual(ARENA.right + 1e-6);
      expect(y).toBeLessThanOrEqual(ARENA.top + 1e-6);
      expect(y).toBeGreaterThanOrEqual(ARENA.bottom - 1e-6);
    }
  });
  it('only happens in light levels, and only on prisms', () => {
    const off = makeWorld(['...2....', '1.......']);
    expect(count(shoot(off, at(off, 3, 0)), 'lightSplit')).toBe(0);
    const on = makeWorld(['...3....', '1.......'], {}, { light: true });
    expect(count(shoot(on, at(on, 3, 0)), 'lightSplit')).toBe(0);
  });
  it('the trial level is valid and can be finished', () => {
    expect(validateLevel(lightLevel())).toEqual([]);
    for (let s = 0; s < 5; s++) {
      const w = new World(new Build(), s, lightLevel());
      const rng = Rng.stream(s, 'bot');
      const bot = new Bot(() => rng.next());
      const input = { targetX: null, action: false };
      while (w.phase !== 'cleared' && w.time < 200) { w.lives = 5; bot.think(w, input); w.step(SIM_DT, input); w.events.length = 0; }
      expect(w.phase).toBe('cleared');
    }
  });
});

describe('gem planes', () => {
  it('enclose every cut and close it from below', () => {
    for (const [type, faces] of Object.entries(SOLIDS)) {
      const planes = gemPlanes(faces());
      expect(planes.length, type).toBeLessThan(48);
      for (const p of planes) {
        expect(Math.hypot(p.x, p.y, p.z)).toBeCloseTo(1);
        expect(p.w).toBeGreaterThan(0); // the middle of the base is inside
      }
      // From inside, every direction meets a wall
      for (let i = 0; i < 60; i++) {
        const z = 1 - (2 * (i + 0.5)) / 60;
        const a = i * 2.4;
        const r = Math.sqrt(1 - z * z);
        const t = Math.min(...planes.map((p) => { const k = p.x * Math.cos(a) * r + p.y * Math.sin(a) * r + p.z * z; return k > 1e-3 ? (p.w - p.z * 0.05) / k : Infinity; }));
        expect(t, type).toBeLessThan(1.5);
      }
    }
  });
});

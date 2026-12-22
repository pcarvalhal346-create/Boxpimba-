import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/gameplay/events';
import { ARENA } from '../../src/config/gameplay';
import { generateLevel } from '../../src/levels/generator';
import { IcosahedronGeometry } from 'three';
import { gem, trianglesOf } from '../../src/rendering/facets';
import { gemPlanes } from '../../src/rendering/glass';
import { SOLIDS } from '../../src/rendering/BricksView';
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
  it('stops at pillars', () => {
    const w = makeWorld(['11111111', '........', '........', '........', '...2....'], {}, { light: true, pillars: [] });
    const from = at(w, 3, 4);
    w.level.pillars.push({ x: from.x, y: from.y + 1.2, r: 0.4 });
    const ice = split(shoot(w, from)).rays[1]!;
    expect(ice.points.at(-1)![1]).toBeLessThan(from.y + 0.9);
  });
  it('is on in every level of a run', () => {
    for (let stage = 0; stage < 12; stage++) expect(generateLevel(3, stage).light).toBe(true);
  });
});

describe('gem planes', () => {
  it('keep a closed solid as it is and follow one that is off centre', () => {
    expect(gemPlanes(trianglesOf(new IcosahedronGeometry(1, 0)))).toHaveLength(20);
    const moved = gemPlanes(gem([0.4, 0.2, 0.05, 0], [0.3, 0.1, 0.05, 0.3]).map((f) => f.map((p) => [p[0] + 3, p[1] + 5, p[2]] as const)));
    for (const p of moved) expect(p.w - p.x * 3 - p.y * 5 - p.z * 0.05).toBeGreaterThan(0);
  });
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

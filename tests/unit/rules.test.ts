import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SIM_DT } from '../../src/core/GameLoop';
import { ARENA } from '../../src/config/gameplay';
import { ELEMENTS, zoneAt } from '../../src/elements/elements';
import { SPECIAL } from '../../src/entities/brick';
import { Bot } from '../../src/gameplay/Bot';
import { World } from '../../src/gameplay/World';
import { generateLevel } from '../../src/levels/generator';
import { Rng } from '../../src/utils/rng';
import { at, count, drop, makeBuild, makeWorld, run, shoot, types } from './helpers';

describe('paddle', () => {
  it('maps zones left to right', () => {
    expect([-1, -0.5, 0, 0.5, 1].map((o) => zoneAt(o, 3).index)).toEqual([0, 0, 1, 2, 2]);
    expect(zoneAt(0, 3).centre).toBe(0);
  });
  it.each([[-0.66, 'ice', -1], [0, 'fire', 0], [0.66, 'energy', 1]] as const)('bounce at %f gives %s', (offset, element, dir) => {
    const w = makeWorld(['1.......']);
    const ev = drop(w, offset);
    const b = w.balls[0]!;
    expect(b.element).toBe(element);
    expect(b.vy).toBeGreaterThan(0);
    expect(Math.sign(Math.round(b.vx))).toBe(dir);
    expect(ev.find((e) => e.type === 'paddleHit')).toMatchObject({ perfect: true });
    expect(b.charges).toBe(ELEMENTS[element].charges + 1);
  });
  it('a sloppy bounce gives fewer charges than a perfect one', () => {
    const w = makeWorld(['1.......']);
    drop(w, 0.28);
    expect(w.balls[0]!.charges).toBe(ELEMENTS.fire.charges);
    expect(w.balls[0]!.power).toBe(0);
  });
  it('stays inside the arena and reaches the finger almost instantly', () => {
    const w = makeWorld(['1.......']);
    run(w, 0.05, 99);
    expect(w.paddle.x + w.paddle.width / 2).toBeCloseTo(ARENA.right);
  });
});

describe('elements', () => {
  it('neutral hit only hurts the brick it touches', () => {
    const w = makeWorld(['33333333']);
    shoot(w, at(w, 3, 0));
    expect(w.bricks.map((b) => b.hp)).toEqual([3, 3, 3, 2, 3, 3, 3, 3]);
  });
  it('ice freezes the target and its direct neighbours; frozen bricks shatter in one hit', () => {
    const w = makeWorld(['.333....', '.333....']);
    shoot(w, at(w, 2, 1), 'ice');
    expect(w.bricks.filter((b) => b.frozen > 0)).toHaveLength(4);
    expect(at(w, 2, 1).hp).toBe(2);
    const ev = shoot(w, at(w, 2, 1));
    expect(ev.find((e) => e.type === 'brickDestroyed')).toMatchObject({ shattered: true });
  });
  it('fire damages the blast radius', () => {
    const w = makeWorld(['33333333', '33333333']);
    const ev = shoot(w, at(w, 3, 1), 'fire');
    expect(ev.find((e) => e.type === 'explosion')).toMatchObject({ thermal: false });
    expect(w.bricks.filter((b) => b.hp === 2)).toHaveLength(6);
  });
  it('fire on frozen causes a bigger thermal shock', () => {
    const w = makeWorld(['33333333', '33333333']);
    at(w, 3, 1).frozen = 5;
    const ev = shoot(w, at(w, 3, 1), 'fire');
    expect(ev.find((e) => e.type === 'explosion')).toMatchObject({ thermal: true });
    expect(at(w, 4, 1).hp).toBe(1);
  });
  it('energy jumps between distinct bricks (one extra jump in the Nexus)', () => {
    const w = makeWorld(['33333333', '33333333']);
    const ev = shoot(w, at(w, 3, 1), 'energy', 0.4);
    expect(count(ev, 'chain')).toBe(4);
    const abyss = makeWorld(['33333333', '33333333'], {}, { biome: 'abyss' });
    expect(count(shoot(abyss, at(abyss, 3, 1), 'energy', 0.4), 'chain')).toBe(3);
  });
  it('charges run out', () => {
    const w = makeWorld(['33333333']);
    run(w, SIM_DT, null, true);
    w.balls[0]!.charges = 1;
    const b = at(w, 3, 0);
    shoot(w, b, 'fire');
    expect(w.balls[0]!.charges).toBe(1);
    Object.assign(w.balls[0]!, { x: b.x, y: b.y - 0.6, vx: 0, vy: w.balls[0]!.speed });
    expect(types(run(w, 0.06))).toContain('elementSpent');
    expect(w.balls[0]!.element).toBeNull();
  });
});

describe('special bricks', () => {
  it('monoliths only break when frozen and are optional', () => {
    const w = makeWorld(['1..M....']);
    expect(w.requiredLeft).toBe(1);
    expect(types(shoot(w, at(w, 3, 0), null, 0.06, 9))).toContain('brickBlocked');
    shoot(w, at(w, 3, 0), 'ice');
    shoot(w, at(w, 3, 0));
    expect(at(w, 3, 0).alive).toBe(false);
    expect(w.requiredLeft).toBe(1);
  });
  it('volatile explodes', () => {
    const w = makeWorld(['.3V3....']);
    shoot(w, at(w, 2, 0), null, 0.2);
    expect(at(w, 1, 0).hp).toBe(2);
    expect(at(w, 3, 0).hp).toBe(2);
  });
  it('living ice regrows unless frozen, and fire doubles damage', () => {
    const w = makeWorld(['.L.....1']);
    shoot(w, at(w, 1, 0));
    expect(at(w, 1, 0).hp).toBe(2);
    run(w, SPECIAL.livingRegen + 0.1);
    expect(at(w, 1, 0).hp).toBe(3);
    shoot(w, at(w, 1, 0), 'fire');
    expect(at(w, 1, 0).hp).toBe(1);
  });
  it('phase bricks let the ball through while intangible', () => {
    const w = makeWorld(['1..F....']);
    const f = at(w, 3, 0);
    f.ghost = true;
    f.timer = 1;
    shoot(w, f, null, 0.1);
    expect(f.alive).toBe(true);
    f.ghost = false;
    shoot(w, f);
    expect(f.alive).toBe(false);
  });
  it('ice solidifies a phase brick, so permanent ice can never make it untouchable', () => {
    const w = makeWorld(['1..F....'], { absolute_zero: 1 });
    const f = at(w, 3, 0);
    f.ghost = true;
    w.freeze(f);
    expect([f.ghost, f.frozen]).toEqual([false, Infinity]);
    shoot(w, f);
    expect(f.alive).toBe(false);
  });
  it('embers drop a hazard that darkens the zone it hits', () => {
    const w = makeWorld(['3..B....']);
    shoot(w, at(w, 3, 0), null, 0.06, 5);
    expect(w.hazards[0]!.alive).toBe(true);
    w.balls[0]!.speed = 1;
    const ev = run(w, 3, at(w, 3, 0).x);
    expect(types(ev)).toContain('zoneDisabled');
    expect(w.paddle.disabled[1]).toBeGreaterThan(0);
    drop(w, 0);
    expect(w.balls[0]!.element).toBeNull();
  });
  it('drifters patrol without leaving the arena', () => {
    const w = makeWorld(['1.......', '...D....']);
    const d = w.bricks[1]!;
    let lo = 9;
    let hi = -9;
    for (let i = 0; i < 1500; i++) { w.step(SIM_DT, { targetX: null, action: false }); lo = Math.min(lo, d.x); hi = Math.max(hi, d.x); }
    expect(lo).toBeGreaterThan(ARENA.left);
    expect(hi).toBeLessThan(ARENA.right);
    expect(hi - lo).toBeGreaterThan(6);
  });
});

describe('arena features', () => {
  it('portals move the ball across and keep its velocity', () => {
    const w = makeWorld(['1.......'], {}, { portals: [{ x: -3, y: 0 }, { x: 3, y: 1 }] });
    run(w, SIM_DT, null, true);
    const b = w.balls[0]!;
    Object.assign(b, { x: -3, y: -0.6, vx: 0, vy: b.speed });
    expect(types(run(w, 0.05))).toContain('portal');
    expect(b.x).toBeCloseTo(3);
    expect(b.vy).toBeCloseTo(b.speed);
  });
  it('the small sun ignites a neutral ball', () => {
    const w = makeWorld(['1.......'], {}, { well: { x: 0, y: 0, r: 1.9 } });
    run(w, SIM_DT, null, true);
    Object.assign(w.balls[0]!, { x: 0.3, y: -0.8, vx: 0, vy: w.balls[0]!.speed });
    run(w, 0.05);
    expect(w.balls[0]!.element).toBe('fire');
  });
  it('the current bends the path', () => {
    const w = makeWorld(['1.......'], {}, { current: 4 });
    run(w, SIM_DT, null, true);
    Object.assign(w.balls[0]!, { x: 0, y: -4, vx: 0, vy: w.balls[0]!.speed });
    w.time = 2;
    run(w, 0.5);
    expect(Math.abs(w.balls[0]!.x)).toBeGreaterThan(0.2);
  });
});

describe('flow', () => {
  it('losing every life ends the run', () => {
    const w = makeWorld(['1.......']);
    const all: string[] = [];
    for (let i = 0; i < 3; i++) {
      run(w, SIM_DT, null, true);
      Object.assign(w.balls[0]!, { x: 4, y: -7, vx: 0, vy: -8 });
      all.push(...types(run(w, 0.3)));
    }
    expect(all.filter((t) => t === 'lifeLost')).toHaveLength(3);
    expect(all).toContain('runOver');
    expect(w.phase).toBe('over');
  });
  it('clearing the last required brick finishes the level even with a monolith left', () => {
    const w = makeWorld(['1..M....']);
    const ev = shoot(w, at(w, 0, 0));
    expect(types(ev)).toContain('levelCleared');
    expect(types(run(w, 2))).toContain('levelDone');
  });
  it('is deterministic', () => {
    const play = () => {
      const g = new Rng(5);
      const w = new World(makeBuild({ fork: 1, fission: 1 }), 42, generateLevel(42, 4));
      const bot = new Bot(() => g.next(), 0.7);
      const input = { targetX: null, action: false };
      for (let i = 0; i < 6000; i++) { bot.think(w, input); w.step(SIM_DT, input); w.events.length = 0; }
      return JSON.stringify([w.score, w.lives, w.balls, w.bricks]);
    };
    expect(play()).toBe(play());
  });
  it('simulation layers never touch three.js, the DOM or real time', () => {
    for (const dir of ['config', 'physics', 'elements', 'entities', 'upgrades', 'levels', 'bosses', 'gameplay', 'meta', 'utils']) {
      for (const f of readdirSync(`src/${dir}`)) {
        const src = readFileSync(`src/${dir}/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
        expect(src, `${dir}/${f}`).not.toMatch(/from 'three|\bwindow\.|\bdocument\.|performance\.|Date\.now|Math\.random|from '\.\.\/(rendering|ui|audio|effects|input)/);
      }
    }
  });
});

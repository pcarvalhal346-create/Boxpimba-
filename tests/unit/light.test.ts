import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/gameplay/events';
import { BRICKS } from '../../src/entities/brick';
import { ARENA } from '../../src/config/gameplay';
import { generateLevel } from '../../src/levels/generator';
import { IcosahedronGeometry } from 'three';
import { gem, trianglesOf } from '../../src/rendering/facets';
import { gemPlanes } from '../../src/rendering/glass';
import { SOLIDS } from '../../src/rendering/BricksView';
import { SIM_DT } from '../../src/core/GameLoop';
import { Bot } from '../../src/gameplay/Bot';
import type { LightAim } from '../../src/gameplay/events';
import { World } from '../../src/gameplay/World';
import { Rng } from '../../src/utils/rng';
import { at, count, makeBuild, makeWorld, run, shoot } from './helpers';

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
  it('bounces off mirrors, which stay whole', () => {
    const w = makeWorld(['...R....', '........', '........', '...2....'], {}, { light: true });
    const e = split(shoot(w, at(w, 3, 3)));
    const ice = e.rays[1]!;
    expect(ice.mirrored).toBe(true);
    expect(ice.points).toHaveLength(3);
    expect(ice.points[2]![1]).toBeLessThan(ice.points[1]![1]);
    expect(at(w, 3, 0).alive).toBe(true);
  });
  it('is not trapped for ever between two mirrors', () => {
    const w = makeWorld(['...R....', '........', '...2....', '........', '...R....'], {}, { light: true });
    const b = at(w, 3, 2);
    const ice = split(shoot(w, { x: b.x, y: b.y })).rays[1]!;
    expect(ice.points.length).toBeLessThan(10);
  });
  it('seals open only with a ray of their colour, and always pay', () => {
    for (const [key, opens] of [['i', true], ['f', false], ['e', false]] as const) {
      const w = makeWorld([`...${key}....`, '........', '........', '........', '...2....'], {}, { light: true, capsules: 1 });
      const loot = w.loot;
      const ev = shoot(w, at(w, 3, 4));
      expect(count(ev, 'sealOpened'), key).toBe(opens ? 1 : 0);
      expect(at(w, 3, 0).alive).toBe(!opens);
      if (opens) {
        expect(w.loot).toBeGreaterThan(loot);
        expect(w.powers.capsules).toHaveLength(1);
        expect(w.powers.capsules[0]!.id).not.toBe('unstable');
      }
    }
  });
  it('nothing else opens a seal: ball, ice, explosions', () => {
    const w = makeWorld(['...i....', '3.......']);
    const s = at(w, 3, 0);
    for (const e of ['ice', 'fire', 'energy'] as const) shoot(w, s, e, 0.3);
    w.crush(s.x, s.y, 2, 99);
    expect(s.alive).toBe(true);
    expect(s.frozen).toBe(0);
  });
  it('mirrors and seals are never required, nor under a brick that is', () => {
    let mirrors = 0;
    let seals = 0;
    for (let seed = 0; seed < 300; seed++) for (const stage of [0, 1, 2, 4, 6, 8, 10]) {
      const l = generateLevel(seed, stage);
      for (const b of l.bricks) {
        if (b.type !== 'mirror' && b.type !== 'seal') continue;
        if (b.type === 'mirror') mirrors++; else seals++;
        expect(stage).toBeGreaterThan(0);
        expect(b.key !== undefined).toBe(b.type === 'seal');
        expect(l.bricks.filter((k) => k.col === b.col && k.row < b.row && BRICKS[k.type].required)).toEqual([]);
      }
      if (stage) expect(l.bricks.some((b) => b.type === 'prism'), `${seed}/${stage}`).toBe(true);
    }
    expect(mirrors).toBeGreaterThan(1500);
    expect(seals).toBeGreaterThan(1500);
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

describe('light aim', () => {
  /** Plays generated levels with the bot, asking for the preview along the way */
  const play = (seed: number, stage: number, seconds: number, each: (w: World) => void, after: (w: World, ev: GameEvent[]) => void = () => {}): World => {
    const w = new World(makeBuild(), seed, generateLevel(seed, stage));
    const rng = Rng.stream(seed, 'bot');
    const bot = new Bot(() => rng.next(), 0.9);
    const input = { targetX: null as number | null, action: false };
    for (let t = 0; t < seconds && w.phase !== 'over'; t += SIM_DT) {
      bot.think(w, input);
      each(w);
      w.step(SIM_DT, input);
      after(w, w.events.splice(0));
    }
    return w;
  };
  it('never changes the game it looks at', () => {
    for (const stage of [1, 3, 5, 9, 11]) {
      const picture = (w: World): string => JSON.stringify([w.score, w.loot, w.lives, w.balls, w.bricks, w.boss?.hp, w.combo]);
      const plain = play(5, stage, 12, () => {});
      const watched = play(5, stage, 12, (w) => { w.previewLight(); });
      expect(picture(watched), `stage ${stage}`).toBe(picture(plain));
    }
  });
  it('shows the split that then happens', () => {
    let splits = 0;
    let right = 0;
    for (let seed = 0; seed < 24; seed++) {
      let last: LightAim | null = null;
      play(seed, [1, 2, 5, 9][seed % 4]!, 14, (w) => { last = w.balls.length === 1 ? w.previewLight() : null; }, (_, ev) => {
        const e = ev.find((k) => k.type === 'lightSplit');
        if (e?.type !== 'lightSplit' || !last) return;
        splits++;
        const [x, y] = last.rays[1]!.points[1]!;
        const [rx, ry] = e.rays[1]!.points[1]!;
        if (Math.hypot(x - rx, y - ry) < 0.3) right++;
      });
    }
    expect(splits).toBeGreaterThan(25);
    expect(right / splits).toBeGreaterThan(0.9);
  });
  it('follows the paddle while the ball comes down, and marks the seal it would open', () => {
    const w = makeWorld(['...i....', '........', '........', '...2....'], {}, { light: true });
    run(w, SIM_DT, null, true);
    const p = at(w, 3, 3);
    Object.assign(w.balls[0]!, { held: false, x: p.x, y: -3, vx: 0, vy: -w.balls[0]!.speed });
    w.paddle.x = p.x;
    const straight = w.previewLight()!;
    expect(straight.pending).toBe(true);
    expect(straight.opens).toEqual([at(w, 3, 0)]);
    expect(at(w, 3, 0).key).toBe('ice');
    w.paddle.x = p.x - 0.03;
    const turned = w.previewLight()!;
    expect(turned.rays[1]!.points[1]![0]).toBeGreaterThan(straight.rays[1]!.points[1]![0]);
    w.paddle.x = p.x - 3.2;
    expect(w.previewLight(), 'no paddle under the ball, no shot').toBeNull();
  });
  it('stays quiet without prisms or in the tutorial', () => {
    expect(makeWorld(['11111111'], {}, { light: true }).previewLight()).toBeNull();
    const w = makeWorld(['22222222', '22222222']);
    expect(w.previewLight()).toBeNull();
  });
});

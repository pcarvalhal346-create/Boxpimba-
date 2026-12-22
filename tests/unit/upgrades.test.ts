import { describe, expect, it } from 'vitest';
import { SIM_DT } from '../../src/core/GameLoop';
import { Run } from '../../src/gameplay/Run';
import type { World } from '../../src/gameplay/World';
import { BALLS, PADDLES } from '../../src/upgrades/loadout';
import { BASE_POOL, UPGRADES } from '../../src/upgrades/catalog';
import { Build, offerUpgrades } from '../../src/upgrades/Build';
import { at, count, drop, makeBuild, makeWorld, run, shoot, types } from './helpers';

const FULL = ['33333333', '33333333', '33333333'];
const frozen = (w: World) => w.bricks.filter((b) => b.alive && b.frozen > 0).length;
const lose = (w: World) => {
  if (w.phase === 'serve') run(w, SIM_DT, null, true);
  Object.assign(w.balls[0]!, { x: 4.2, y: -7.2, vx: 0, vy: -8, held: false });
  return run(w, 0.25);
};

/** One behavioural check per upgrade. The first test below makes sure none is missing. */
const CHECKS: Record<string, () => void> = {
  deep_frost: () => {
    for (const [n, expected] of [[0, 4], [1, 6], [2, 15]] as const) {
      const w = makeWorld(FULL, n ? { deep_frost: n } : {});
      shoot(w, at(w, 3, 2), 'ice');
      expect(frozen(w)).toBe(expected);
    }
  },
  splinters: () => {
    const w = makeWorld(['1.......', '...3....'], { splinters: 2 });
    at(w, 3, 1).frozen = 5;
    expect(count(shoot(w, at(w, 3, 1)), 'shardFired')).toBe(5);
  },
  absolute_zero: () => {
    const w = makeWorld(FULL, { absolute_zero: 1 });
    shoot(w, at(w, 0, 2), 'ice');
    run(w, 1);
    expect(at(w, 0, 2).frozen).toBe(Infinity);
    shoot(w, at(w, 0, 2));
    expect(at(w, 2, 2).frozen + at(w, 1, 2).frozen).toBe(Infinity);
  },
  superconductor: () => {
    const plain = makeWorld(['1'.repeat(8), '1'.repeat(8)], {});
    const w = makeWorld(['1'.repeat(8), '1'.repeat(8)], { superconductor: 1 });
    for (const k of [plain, w]) {
      k.bricks.forEach((b) => (b.frozen = 9));
      shoot(k, at(k, 0, 1), 'energy', 1.4);
    }
    expect(plain.requiredLeft).toBe(11);
    expect(w.requiredLeft).toBe(0);
  },
  embers: () => {
    const w = makeWorld(FULL, { embers: 1 });
    shoot(w, at(w, 3, 2), 'fire');
    expect(at(w, 4, 2).hp).toBe(2);
    run(w, 1.1);
    expect(at(w, 4, 2).hp).toBe(1);
    run(w, 2);
    expect(at(w, 4, 2).hp).toBe(1);
  },
  chain_reaction: () => {
    const row = ['11111111'];
    const a = makeWorld(row);
    const b = makeWorld(row, { chain_reaction: 2 });
    for (const w of [a, b]) shoot(w, at(w, 4, 0), 'fire', 0.5);
    expect(a.requiredLeft).toBe(5);
    expect(b.requiredLeft).toBe(5); // 0.85 reach does not cross a full cell sideways…
    const c = makeWorld(['1', '1', '1', '1', '1'].map(() => '...1...1'), { chain_reaction: 2 });
    shoot(c, at(c, 3, 4), 'fire', 0.5);
    expect(c.bricks.filter((k) => k.alive && Math.abs(k.x - at(c, 3, 4).x) < 0.1)).toHaveLength(0);
  },
  meteor: () => {
    const w = makeWorld(['3......1', '........', '........', '1.......'], { meteor: 1 });
    run(w, SIM_DT, null, true);
    const t = at(w, 7, 0);
    Object.assign(w.balls[0]!, { x: t.x, y: t.y - 0.6, vx: 0, vy: w.balls[0]!.speed, element: 'fire', charges: 1 });
    const ev = run(w, 0.6);
    expect(ev.some((e) => e.type === 'upgradeProc' && e.id === 'meteor')).toBe(true);
    expect(at(w, 0, 0).alive).toBe(false);
  },
  geyser: () => {
    const w = makeWorld(['...3....', '........', '........', '........', '........', '...3...1'], { geyser: 1 });
    at(w, 3, 5).frozen = 5;
    shoot(w, at(w, 3, 5), 'fire');
    expect(at(w, 3, 0).hp).toBe(1);
  },
  fork: () => {
    const w = makeWorld(FULL, { fork: 2 });
    expect(count(shoot(w, at(w, 3, 2), 'energy', 0.6), 'chain')).toBe(12);
  },
  capacitor: () => {
    const w = makeWorld(['3.......', '.1111111', '.1111111'], { capacitor: 1 });
    w.bricks.filter((b) => b.type === 'shard').slice(0, 9).forEach((b) => w.damageBrick(b, 1, 'ball', null));
    expect(at(w, 0, 0).hp).toBe(1);
  },
  arc: () => {
    const w = makeWorld(['1..3....'], { arc: 2 });
    run(w, SIM_DT, null, true);
    const t = at(w, 3, 0);
    for (let i = 0; i < 60; i++) {
      Object.assign(w.balls[0]!, { x: t.x, y: t.y - 1.2, vx: 0, vy: 1, element: 'energy', charges: 2 });
      run(w, SIM_DT);
    }
    expect(t.hp).toBe(2);
  },
  plasma: () => {
    const w = makeWorld(FULL, { plasma: 1 });
    expect(types(shoot(w, at(w, 3, 2), 'energy', 0.6))).toContain('explosion');
  },
  wings: () => {
    const w = makeWorld(FULL, { wings: 2 });
    expect(w.paddle.width).toBeCloseTo(3.2);
  },
  cannons: () => {
    const w = makeWorld(FULL, { cannons: 1 });
    expect(count(drop(w, 0), 'shardFired')).toBe(2);
    expect(count(drop(w, 0.3), 'shardFired')).toBe(0);
    const hp = () => w.bricks.reduce((s, b) => s + b.hp, 0);
    const before = hp();
    drop(w, 0);
    Object.assign(w.balls[0]!, { x: 4.2, y: -3 });
    run(w, 0.9);
    expect(hp()).toBeLessThan(before);
  },
  magnet: () => {
    const w = makeWorld(FULL, { magnet: 1 });
    drop(w, 0.66);
    const b = w.balls[0]!;
    expect(b.held).toBe(true);
    run(w, 0.2, 2);
    expect(b.x).toBeGreaterThan(2);
    run(w, SIM_DT, null, true);
    expect(b.held).toBe(false);
    expect(b.element).toBe('energy');
    drop(w, 0);
    run(w, 1);
    expect(b.held).toBe(false);
  },
  spectrum: () => {
    const w = makeWorld(FULL, { spectrum: 1 });
    drop(w, 0);
    expect(w.balls[0]!.spectrum).toBe(true);
    const t = at(w, 3, 2);
    Object.assign(w.balls[0]!, { x: t.x, y: t.y - 0.6, vx: 0, vy: w.balls[0]!.speed });
    const ev = types(run(w, 0.3));
    expect(ev).toEqual(expect.arrayContaining(['freeze', 'explosion', 'chain']));
    drop(w, 0.3);
    expect(w.balls[0]!.spectrum).toBe(false);
  },
  twin: () => {
    const w = makeWorld(FULL, { twin: 2 });
    expect(w.balls).toHaveLength(3);
    run(w, SIM_DT, null, true);
    Object.assign(w.balls[0]!, { x: 4.2, y: -7.4, vx: 0, vy: -8 });
    run(w, 0.2);
    expect(w.balls).toHaveLength(2);
    expect(w.lives).toBe(3);
  },
  pierce: () => {
    const w = makeWorld(['1..1....', '...1....', '...1....'], { pierce: 1 });
    drop(w, 0);
    const t = at(w, 3, 2);
    Object.assign(w.balls[0]!, { x: t.x, y: t.y - 0.6, vx: 0, vy: w.balls[0]!.speed, element: null });
    run(w, 0.2);
    expect([2, 1, 0].map((r) => at(w, 3, r).alive)).toEqual([false, false, true]);
  },
  fission: () => {
    const w = makeWorld(['11111111', '11111111', '1.......'], { fission: 1 });
    run(w, SIM_DT, null, true);
    w.bricks.slice(0, 12).forEach((b) => w.damageBrick(b, 1, 'ball', null));
    expect(w.balls).toHaveLength(2);
    w.balls.forEach((b) => Object.assign(b, { y: -3, vy: 5 }));
    w.balls[1]!.ttl = 0.05;
    run(w, 0.1);
    expect(w.balls).toHaveLength(1);
  },
  orbit: () => {
    const bend = (n: number) => {
      const w = makeWorld(['.......1'], n ? { orbit: n } : {});
      run(w, SIM_DT, null, true);
      Object.assign(w.balls[0]!, { x: 0, y: -4, vx: 0, vy: w.balls[0]!.speed });
      run(w, 0.6);
      return w.balls[0]!.x;
    };
    expect(bend(0)).toBeCloseTo(0);
    expect(bend(2)).toBeGreaterThan(bend(1));
    expect(bend(1)).toBeGreaterThan(0.1);
  },
  light_net: () => {
    const w = makeWorld(FULL, { light_net: 1 });
    expect(types(lose(w))).toContain('barrier');
    expect(w.lives).toBe(3);
    lose(w);
    expect(w.lives).toBe(2);
  },
  phoenix: () => {
    const w = makeWorld(FULL, { phoenix: 1 });
    w.lives = 1;
    expect(types(lose(w))).toContain('revive');
    expect(w.lives).toBe(1);
    expect(types(lose(w))).toContain('runOver');
  },
  time_lens: () => {
    const fall = (n: number) => {
      const w = makeWorld(FULL, n ? { time_lens: n } : {});
      run(w, SIM_DT, null, true);
      Object.assign(w.balls[0]!, { x: 4, y: -2, vx: 0, vy: -w.balls[0]!.speed });
      run(w, 0.2);
      return -2 - w.balls[0]!.y;
    };
    expect(fall(2) / fall(0)).toBeCloseTo(0.64);
  },
  harvest: () => {
    const w = makeWorld(FULL, { harvest: 1 });
    for (let i = 0; i < 5; i++) drop(w, 0);
    expect(w.barriers).toBe(1);
    for (let i = 0; i < 10; i++) drop(w, 0);
    expect(w.lives).toBe(4);
  },
  ricochet: () => {
    const w = makeWorld(FULL, { ricochet: 1 });
    run(w, SIM_DT, null, true);
    Object.assign(w.balls[0]!, { x: 4.2, y: -2, vx: 7, vy: 4 });
    run(w, 0.1);
    expect(w.balls[0]!.power).toBe(1);
  },
  blizzard: () => {
    expect(frozen(makeWorld(FULL, { blizzard: 1 }))).toBe(5);
    expect(frozen(makeWorld(FULL, { blizzard: 2 }))).toBe(10);
  },
  storm: () => {
    const w = makeWorld(['3333....', '11111111', '1111....'], { storm: 1 });
    w.bricks.filter((b) => b.type === 'shard').slice(0, 10).forEach((b) => w.damageBrick(b, 1, 'ball', null));
    expect(count(w.events, 'chain')).toBe(3);
  },
  sunburst: () => {
    const w = makeWorld(FULL, { sunburst: 1 });
    drop(w, 0);
    expect(shoot(w, at(w, 3, 2), 'fire').find((e) => e.type === 'explosion')).toMatchObject({ radius: 2.5 });
    expect(shoot(w, at(w, 0, 2), 'fire').find((e) => e.type === 'explosion')).toMatchObject({ radius: 1.25 });
  },
  echo: () => {
    const w = makeWorld(FULL, { echo: 1 });
    for (let i = 0; i < 3; i++) drop(w, 0.5);
    expect(w.balls).toHaveLength(1);
    drop(w, 0.5);
    expect(w.balls).toHaveLength(2);
    expect(Math.sign(w.balls[1]!.vx)).toBe(-Math.sign(w.balls[0]!.vx));
  },
  mirror: () => {
    const w = makeWorld(FULL, { mirror: 1, light_net: 1 });
    lose(w);
    expect(w.balls[0]!.spectrum).toBe(true);
    expect(w.balls[0]!.element).not.toBeNull();
  },
  relic_nexus: () => {
    const w = makeWorld(FULL, { relic_nexus: 1 });
    run(w, SIM_DT, null, true);
    Object.assign(w.balls[0]!, { element: null, lastElement: 'fire', neutralTime: 0, x: -4.2, y: -4, vx: 0, vy: 1, speed: 1 });
    run(w, 1);
    expect(w.balls[0]!.element).toBeNull();
    run(w, 0.7);
    expect(w.balls[0]!.element).toBe('fire');
  },
  relic_abyss: () => {
    const w = makeWorld(FULL, { relic_abyss: 1 });
    expect(w.barriers).toBe(1);
    w.barriers = 0;
    lose(w);
    expect(frozen(w)).toBe(24);
  },
  lens: () => {
    for (const n of [0, 1, 2]) {
      const w = makeWorld(['...3....', '...3....', '...3....', '........', '........', '...2....'], n ? { lens: n } : {}, { light: true });
      shoot(w, at(w, 3, 5));
      expect(frozen(w)).toBe(1 + n);
    }
  },
  light_feedback: () => {
    const w = makeWorld(['...2....', '3.......'], { light_feedback: 1 }, { light: true });
    shoot(w, at(w, 3, 0));
    expect(w.balls[0]!.element).not.toBeNull();
    expect(w.balls[0]!.charges).toBe(1);
  },
  white_ray: () => {
    const w = makeWorld(['3......3', '........', '...2....'], { white_ray: 1 }, { light: true });
    const e = shoot(w, at(w, 3, 2)).find((k) => k.type === 'lightSplit');
    expect(e?.type === 'lightSplit' && e.rays.map((r) => r.element)).toEqual(['fire', 'ice', null, 'energy']);
  },
  light_hall: () => {
    const corners = (n: number): number => {
      const w = makeWorld(['3.......', '...2....'], n ? { light_hall: n } : {}, { light: true });
      const e = shoot(w, at(w, 3, 1)).find((k) => k.type === 'lightSplit');
      return e?.type === 'lightSplit' ? e.rays[1]!.points.length : 0;
    };
    expect([corners(0), corners(1)]).toEqual([2, 3]);
  },
  rainbow: () => {
    const w = makeWorld(['33333333', '........', '........', '........', '........', '........', '...2....'], { rainbow: 1 }, { light: true });
    const ev = shoot(w, at(w, 3, 6), null, 0.4);
    expect(count(ev, 'explosion')).toBe(1);
    expect(count(ev, 'chain')).toBeGreaterThan(0);
    expect(count(ev, 'freeze')).toBeGreaterThan(1);
  },
  relic_sun: () => {
    const w = makeWorld(FULL, { relic_sun: 1 });
    const radii = [1, 2, 3, 4].map(() => {
      w.bricks.forEach((b) => Object.assign(b, { hp: 3, alive: true }));
      const e = shoot(w, at(w, 3, 2), 'fire').find((k) => k.type === 'explosion');
      return e?.type === 'explosion' ? e.radius : 0;
    });
    expect(radii).toEqual([1.25, 1.25, 2.5, 1.25]);
  },
};

describe('upgrades', () => {
  it('has 28 base upgrades, four per category, and a check for every one', () => {
    expect(BASE_POOL).toHaveLength(28);
    for (const c of ['fire', 'ice', 'energy', 'paddle', 'ball', 'defense', 'light']) {
      expect(UPGRADES.filter((u) => !u.unlock && u.category === c), c).toHaveLength(4);
    }
    expect(Object.keys(CHECKS).sort()).toEqual(UPGRADES.map((u) => u.id).sort());
  });
  it.each(Object.entries(CHECKS))('%s works', (_id, check) => check());

  it('every prerequisite exists and every upgrade is obtainable', () => {
    for (const u of UPGRADES) {
      for (const r of u.requires ?? []) expect(UPGRADES.some((k) => k.id === r)).toBe(true);
      const b = new Build();
      for (let pass = 0; pass < 3; pass++) for (const k of UPGRADES) if (k.id !== u.id && b.available(k)) b.add(k.id);
      expect(b.available(u), u.id).toBe(true);
    }
  });
  it('enforces limits, prerequisites and synergies', () => {
    const b = new Build();
    expect(() => b.add('absolute_zero')).toThrow();
    expect(() => b.add('superconductor')).toThrow();
    b.add('deep_frost');
    b.add('absolute_zero');
    expect(() => b.add('absolute_zero')).toThrow();
    b.add('fork');
    b.add('superconductor');
    expect(b.stats.energy.freeThroughIce).toBe(true);
  });
  it('never offers elements the paddle cannot make', () => {
    const b = new Build('glaciar');
    for (let s = 0; s < 60; s++) for (const o of offerUpgrades(b, BASE_POOL, s, 1, 3)) expect(o.needsElements ?? []).not.toContain('fire');
  });
});

describe('offers', () => {
  it('are distinct, seeded and respect rarity', () => {
    const b = new Build();
    const tally: Record<string, number> = { common: 0, rare: 0, epic: 0, legendary: 0 };
    for (let s = 0; s < 3000; s++) {
      const o = offerUpgrades(b, BASE_POOL, s, 0, 3);
      expect(new Set(o.map((u) => u.id)).size).toBe(3);
      expect(offerUpgrades(b, BASE_POOL, s, 0, 3).map((u) => u.id)).toEqual(o.map((u) => u.id));
      tally[o[0]!.rarity]!++;
    }
    expect(tally.common).toBeGreaterThan(tally.rare!);
    expect(tally.rare).toBeGreaterThan(tally.epic!);
  });
  it('a new run starts with an empty build', () => {
    const config = { seed: 9, paddle: 'prisma', ball: 'fotao', pool: BASE_POOL };
    const a = new Run(config);
    a.completeStage();
    expect(a.offer).toHaveLength(3);
    a.choose(a.offer[0]!.id);
    expect(a.build.stacks.size).toBe(1);
    expect(a.stage).toBe(1);
    expect(() => a.choose('wings')).toThrow();
    expect(new Run(config).build.stacks.size).toBe(0);
  });
  it('stats are rebuilt, never accumulated', () => {
    const b = new Build();
    b.add('wings');
    b.add('orbit');
    b.add('orbit');
    expect(b.stats.paddleWidth).toBeCloseTo(2.9);
    expect(b.stats.homing).toBeCloseTo(0.9);
  });
});

describe('loadout', () => {
  it('every paddle and ball gives playable stats', () => {
    for (const p of PADDLES) for (const b of BALLS) {
      const s = new Build(p.id, b.id).stats;
      expect(Math.min(...Object.values(s.charges))).toBeGreaterThanOrEqual(1);
      expect(s.paddleWidth).toBeGreaterThan(1.8);
      expect(s.ice.duration).toBeGreaterThan(2);
    }
  });
  it('abissal freezes the whole row and solar burns in a cross', () => {
    const a = makeWorld(FULL, {}, {}, makeBuild({}, 'prisma', 'abissal'));
    shoot(a, at(a, 0, 2), 'ice');
    expect(a.bricks.filter((b) => b.row === 2 && b.frozen > 0)).toHaveLength(8);
    const s = makeWorld(FULL, {}, {}, makeBuild({}, 'prisma', 'solar'));
    shoot(s, at(s, 3, 2), 'fire');
    expect(at(s, 0, 2).hp).toBe(2);
    expect(at(s, 2, 1).hp).toBe(3);
  });
  it('vendaval grows along the chain', () => {
    const w = makeWorld(FULL, {}, {}, makeBuild({}, 'prisma', 'vendaval'));
    shoot(w, at(w, 3, 2), 'energy', 0.6);
    expect(w.bricks.some((b) => !b.alive)).toBe(true);
  });
});

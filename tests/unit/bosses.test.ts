import { describe, expect, it } from 'vitest';
import type { Element } from '../../src/elements/elements';
import type { Helios } from '../../src/bosses/Helios';
import type { Leviathan } from '../../src/bosses/Leviathan';
import type { World } from '../../src/gameplay/World';
import { ARENA, BALL, GRID, LIGHT } from '../../src/config/gameplay';
import { BossView } from '../../src/rendering/BossView';
import type { Decals } from '../../src/rendering/Decals';
import { count, makeWorld, run, shoot, types } from './helpers';

const fight = (boss: string): World => {
  const w = makeWorld([], {}, { boss });
  run(w, 2.7);
  expect(w.phase).toBe('serve');
  run(w, 1 / 120, null, true);
  Object.assign(w.balls[0]!, { x: -4.2, y: -5, vx: 0, vy: 1, speed: 1 });
  return w;
};
/** Places the ball touching a part, on the side facing the player */
const strike = (w: World, part: { x: number; y: number; r: number }, element: Element | null = null) => {
  const b = w.balls[0]!;
  Object.assign(b, { x: part.x, y: part.y - part.r - b.radius - 0.02, vx: 0, vy: 9, speed: 9, element, charges: 3, power: 0, lastHitId: -99 });
  const ev = run(w, 0.02);
  Object.assign(b, { x: -4.2, y: -5, vx: 0, vy: 1, speed: 1 });
  return ev;
};
const parts = (w: World, role: string) => w.boss!.parts.filter((p) => p.active && p.role === role);

describe.each(['prismarca', 'leviata', 'helios'])('%s', (id) => {
  it('has an entrance, announces attacks before they land, and a second phase', () => {
    const w = makeWorld([], {}, { boss: id });
    expect(w.phase).toBe('intro');
    w.step(1 / 120, { targetX: null, action: true });
    expect(w.phase, 'too early to skip').toBe('intro');
    run(w, 0.6);
    run(w, 1 / 120, null, true);
    expect(w.phase, 'skippable').toBe('serve');
    run(w, 1 / 120, null, true);
    Object.assign(w.balls[0]!, { x: -4.2, y: -5, vx: 0, vy: 0.2, speed: 0.2 });
    const ev = types(run(w, 14));
    const warn = ev.indexOf('telegraph');
    expect(warn).toBeGreaterThanOrEqual(0);
    expect(ev.indexOf('beam') === -1 || ev.indexOf('beam') > warn).toBe(true);
    const target = w.boss!.parts[0]!;
    target.role = 'weak';
    (w.boss as unknown as { hurt(...a: unknown[]): void }).hurt(w, 999, target, null);
    expect(w.boss!.phase).toBe(2);
    expect(w.boss!.hp, 'phase change cannot be skipped').toBe(w.boss!.maxHp / 2);
    (w.boss as unknown as { hurt(...a: unknown[]): void }).hurt(w, 999, target, null);
    const end = types(run(w, 3));
    expect(end).toEqual(expect.arrayContaining(['bossDefeated', 'levelDone']));
  });
});

describe.each(['prismarca', 'leviata', 'helios'])('%s body', (id) => {
  it.each([1, 2])('never leaves a gap by the walls too narrow for the ball (phase %i)', (phase) => {
    const w = fight(id);
    w.boss!.phase = phase;
    for (let i = 0; i < 120 * 60; i++) {
      w.boss!.step(1 / 120, w);
      for (const p of w.boss!.parts) {
        const gap = Math.min(ARENA.right - p.x - p.r, p.x - p.r - ARENA.left, ARENA.top - p.y - p.r);
        expect(gap).toBeGreaterThan(BALL.radius * 2);
      }
    }
  });
  it('sheds its ornaments one by one as health drops, never on arrival', () => {
    const w = fight(id);
    const view = new BossView();
    const decals = { draw: () => {} } as unknown as Decals;
    let shed = 0;
    view.onShed = () => { shed++; };
    view.show(w.boss);
    const settle = () => { for (let i = 0; i < 10; i++) view.update(decals, 1 / 60, i / 60, 1); };
    settle();
    expect(shed).toBe(0);
    const counts = [0.7, 0.4, 0.05].map((k) => { w.boss!.hp = w.boss!.maxHp * k; settle(); return shed; });
    expect(counts[0]).toBeGreaterThan(0);
    expect(counts[1]).toBeGreaterThan(counts[0]!);
    expect(counts[2]).toBeGreaterThan(counts[1]!);
    settle();
    expect(shed, 'each piece falls once').toBe(counts[2]);
  });
});

describe.each(['prismarca', 'leviata', 'helios'])('%s end', (id) => {
  it('leaks light, bursts once into pieces inside the arena, and a new boss starts whole', () => {
    const w = fight(id);
    const view = new BossView();
    const lines: number[] = [];
    const decals = { draw: () => {}, line: (kind: number) => lines.push(kind) } as unknown as Decals;
    view.show(w.boss);
    view.update(decals, 1 / 60, 0, 1);
    expect(lines).toHaveLength(0);
    view.charge = 1;
    view.update(decals, 1 / 60, 0, 1);
    expect(lines.length).toBeGreaterThan(8);
    const wreck = view.explode();
    expect(wreck.filter((p) => p.heart)).toHaveLength(1);
    expect(wreck.length).toBeGreaterThan(1);
    for (const p of wreck) expect(Math.abs(p.x)).toBeLessThan(ARENA.right);
    expect(view.explode()).toHaveLength(0);
    view.show(fight(id).boss);
    expect(view.charge).toBe(0);
    expect(view.explode().length).toBeGreaterThan(0);
  });
});

describe('prismarca', () => {
  it('shields absorb hits and grow back; the core takes damage', () => {
    const w = fight('prismarca');
    const s = parts(w, 'shield')[4]!;
    strike(w, s);
    strike(w, s);
    expect(s.active).toBe(false);
    expect(w.boss!.hp).toBe(w.boss!.maxHp);
    run(w, 11.5);
    expect(s.active).toBe(true);
  });
  it('ice slows the orbit, fire splashes onto the core, energy arcs across shields', () => {
    const w = fight('prismarca');
    const shield = parts(w, 'shield')[4]!;
    strike(w, shield, 'ice');
    expect(w.boss!.chilled).toBeGreaterThan(2);
    const hp = w.boss!.hp;
    strike(w, parts(w, 'shield')[4]!, 'fire');
    expect(w.boss!.hp).toBeLessThan(hp);
    const w2 = fight('prismarca');
    strike(w2, parts(w2, 'shield')[4]!, 'energy');
    run(w2, 0.5);
    expect(w2.boss!.parts.filter((p) => p.role === 'shield' && p.hp < p.maxHp).length).toBeGreaterThan(1);
  });
});
describe('leviata', () => {
  it('head only opens while inhaling or when melted by fire', () => {
    const w = fight('leviata');
    const l = w.boss as Leviathan;
    strike(w, l.head);
    expect(l.hp).toBe(l.maxHp);
    strike(w, l.head, 'fire');
    run(w, 0.4);
    expect(l.exposed).toBe(true);
    strike(w, l.head);
    expect(l.hp).toBeLessThan(l.maxHp);
  });
  it('energy conducts through the body into the head', () => {
    const w = fight('leviata');
    const l = w.boss as Leviathan;
    strike(w, l.body[2]!, 'energy');
    expect(l.hp).toBeLessThan(l.maxHp);
  });
});
describe('helios', () => {
  it('the matching element breaks an obelisk at once; the wrong one barely chips it', () => {
    const w = fight('helios');
    run(w, 0.05);
    const h = w.boss as Helios;
    const p = h.pylons[0]!;
    const wrong = (['ice', 'fire', 'energy'] as const).find((e) => e !== p.lock)!;
    w.balls[0]!.power = 0;
    strike(w, p, wrong);
    expect(p.hp).toBeGreaterThanOrEqual(p.maxHp - 2);
    strike(w, h.core);
    expect(h.hp).toBe(h.maxHp);
    for (const k of h.pylons) strike(w, k, k.lock);
    expect(h.exposed).toBe(true);
    strike(w, h.core);
    expect(h.hp).toBeLessThan(h.maxHp);
    run(w, 13); // 9 s, stretched by the lingering ice slow
    expect(h.exposed).toBe(false);
  });
  it('only asks for elements the equipped paddle has', async () => {
    const { makeBuild } = await import('./helpers');
    const w = makeWorld([], {}, { boss: 'helios' }, makeBuild({}, 'glaciar'));
    run(w, 2.7);
    run(w, 1 / 120, null, true);
    Object.assign(w.balls[0]!, { x: -4.2, y: -5, vx: 0, vy: 0.2, speed: 0.2 });
    run(w, 1);
    for (const p of (w.boss as Helios).pylons) expect(['ice', 'energy']).toContain(p.lock);
  });
});

describe('light against bosses', () => {
  /** A fight with one prism right under the given part, everything else out of the way */
  const aim = (id: string, part: number, dx = 0) => {
    const w = makeWorld([], {}, { boss: id, light: true });
    run(w, 2.7);
    run(w, 1 / 120, null, true);
    run(w, 0.05);
    const boss = w.boss!;
    const p = boss.parts[part]!;
    for (const o of boss.parts) if (o !== p) o.active = false;
    // The middle ray is ice and goes straight up
    w.spawnBrick('prism', 3, LIGHT.bossRow);
    const prism = w.bricks.find((b) => b.alive && b.type === 'prism')!;
    Object.assign(boss, { update: () => {} });
    Object.assign(p, { x: prism.x + dx, y: 3.5 });
    return { w, p, prism, boss };
  };
  it.each(['prismarca', 'leviata', 'helios'])('%s: prisms come in pairs, clear of every part, and return once spent', (id) => {
    const w = makeWorld([], {}, { boss: id, light: true });
    run(w, 2.7);
    run(w, 1 / 120, null, true);
    const park = () => Object.assign(w.balls[0]!, { x: -4.2, y: -5, vx: 0, vy: 0.1, speed: 0.1 });
    const prisms = () => w.bricks.filter((b) => b.alive && b.type === 'prism');
    park();
    run(w, LIGHT.bossFirst + 0.1);
    expect(prisms()).toHaveLength(2);
    for (let i = 0; i < 60 * 120; i++) {
      w.boss!.step(1 / 120, w);
      for (const p of w.boss!.parts) for (const b of prisms()) {
        const dx = Math.max(0, Math.abs(p.x - b.x) - GRID.brickW / 2);
        const dy = Math.max(0, Math.abs(p.y - b.y) - GRID.brickH / 2);
        expect(Math.hypot(dx, dy) - p.r).toBeGreaterThan(BALL.radius * 2);
      }
    }
    expect(prisms(), 'never more than a pair').toHaveLength(2);
    for (const b of prisms()) w.damageBrick(b, 9, 'ball', null, 0);
    park();
    run(w, LIGHT.bossEvery - 1);
    expect(prisms()).toHaveLength(0);
    park();
    run(w, 1.2);
    expect(prisms()).toHaveLength(2);
  });
  it('a ray hurts the core it reaches, and ice slows the boss', () => {
    const { w, prism, boss } = aim('prismarca', 0);
    const ev = shoot(w, prism);
    expect(count(ev, 'lightSplit')).toBe(1);
    expect(boss.hp).toBe(boss.maxHp - 1);
    expect(boss.chilled).toBeGreaterThan(2);
  });
  it('the ray of the right colour cracks an obelisk faster than any other', () => {
    const lose = (lock: Element) => {
      const { w, p, prism } = aim('helios', 1);
      Object.assign(p, { lock, hp: 5 });
      shoot(w, prism);
      return 5 - p.hp;
    };
    expect(lose('ice')).toBe(2);
    expect(lose('fire')).toBe(1);
  });
  it('a closed jaw stops ice but fire light melts it', () => {
    const ice = aim('leviata', 0);
    expect(count(shoot(ice.w, ice.prism), 'lightSplit')).toBe(1);
    expect(ice.boss.hp).toBe(ice.boss.maxHp);
    // Fire is the outer ray on the left
    const { w, prism, boss } = aim('leviata', 0, -1.5);
    expect(count(shoot(w, prism), 'lightSplit')).toBe(1);
    delete (boss as { update?: unknown }).update;
    run(w, 0.4);
    expect(boss.exposed).toBe(true);
    delete (ice.boss as { update?: unknown }).update;
    run(ice.w, 0.4);
    expect(ice.boss.exposed, 'ice does not').toBe(false);
  });
  it('the tutorial-style world without light gets no prisms', () => {
    const w = fight('prismarca');
    run(w, 6);
    expect(w.bricks.some((b) => b.type === 'prism')).toBe(false);
  });
});

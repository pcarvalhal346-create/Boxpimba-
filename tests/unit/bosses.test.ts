import { describe, expect, it } from 'vitest';
import type { Element } from '../../src/elements/elements';
import type { Helios } from '../../src/bosses/Helios';
import type { Leviathan } from '../../src/bosses/Leviathan';
import type { World } from '../../src/gameplay/World';
import { ARENA, BALL } from '../../src/config/gameplay';
import { BossView } from '../../src/rendering/BossView';
import type { Decals } from '../../src/rendering/Decals';
import { makeWorld, run, types } from './helpers';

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

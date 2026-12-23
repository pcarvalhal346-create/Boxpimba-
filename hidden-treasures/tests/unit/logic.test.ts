import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/math';
import { beepInterval, centred, depthEstimate, read, response } from '../../src/detection/detection';
import { Economy, TRACKS } from '../../src/economy/upgrades';
import { Inventory } from '../../src/inventory/Inventory';
import { freshSave, parseSave } from '../../src/save/save';
import { CATALOG, CATEGORIES, RARITIES, priceOf } from '../../src/treasures/catalog';
import { POPULATION, Spawner } from '../../src/treasures/spawner';
import { CABIN, RUINS, START, TRAILS, ZONES, rawHeight, zoneAt } from '../../src/world/layout';

const basic = { range: 1.5, gain: 1, noise: 0.16, maxDepth: 0.48 };
const buried = { uid: 3, def: 'vintem', x: 10, z: 10, depth: 0.3, condition: 0.5 };

describe('catalogue', () => {
  it('has at least 20 objects, six rarities and unique ids', () => {
    expect(CATALOG.length).toBeGreaterThanOrEqual(20);
    expect(new Set(CATALOG.map((d) => d.id)).size).toBe(CATALOG.length);
    for (const r of RARITIES) expect(CATALOG.some((d) => d.rarity === r)).toBe(true);
    for (const c of Object.keys(CATEGORIES)) expect(CATALOG.some((d) => d.category === c)).toBe(true);
  });
  it('is worth more in better condition', () => {
    for (const d of CATALOG) expect(priceOf(d, 0.9)).toBeGreaterThan(priceOf(d, 0.1));
  });
});

describe('detection', () => {
  it('gets stronger and beeps faster as the coil approaches', () => {
    let last = -1,
      gap = 99;
    for (const d of [1.4, 1, 0.6, 0.3, 0]) {
      const r = read([buried], 10 + d, 10, basic).strength;
      expect(r).toBeGreaterThan(last);
      expect(beepInterval(r)).toBeLessThan(gap);
      last = r;
      gap = beepInterval(r);
    }
  });
  it('misses what is too far or too deep until the detector improves', () => {
    expect(read([buried], 12, 10, basic).target).toBeNull();
    const deep = { ...buried, depth: 0.9 };
    expect(response(deep, 10, 10, basic)).toBe(0);
    expect(response(deep, 10, 10, { ...basic, maxDepth: 1.12 })).toBeGreaterThan(0.3);
  });
  it('says when the coil is on the spot, even for faint deep objects', () => {
    const deep = { ...buried, depth: 0.5 };
    const over = read([deep], 10, 10, basic);
    expect(over.strength).toBeLessThan(0.5);
    expect(centred(over, basic)).toBe(1);
    expect(centred(read([deep], 10.8, 10, basic), basic)).toBeLessThan(0.5);
  });
  it('delivers the amplification the shop promises', () => {
    const half = (gain: number): number => response({ ...buried, depth: 0.1 }, 10 + basic.range / 2, 10, { ...basic, gain });
    for (const g of TRACKS.find((t) => t.id === 'sensibilidade')!.levels) expect(half(g) / half(1)).toBeCloseTo(g, 5);
  });
  it('makes every depth level reach objects the previous one could not', () => {
    const s = new Spawner(new Rng(7), (x, z) => rawHeight(x, z) > 0.12);
    s.fill();
    const seen = TRACKS.find((t) => t.id === 'profundidade')!.levels.map((m) => s.buried.filter((b) => response(b, b.x, b.z, { ...basic, maxDepth: m }) > 0).length);
    for (let i = 1; i < 4; i++) expect(seen[i]).toBeGreaterThan(seen[i - 1]!);
    expect(seen[0]! / POPULATION).toBeGreaterThan(0.65);
    expect(seen[3]).toBe(POPULATION);
  });
  it('never beeps faster than about seven times a second', () => expect(beepInterval(1)).toBeGreaterThan(0.13));
  it('estimates depth roughly', () => {
    expect(depthEstimate(buried, 0.16) % 5).toBe(0);
    expect(Math.abs(depthEstimate(buried, 0.015) - 30)).toBeLessThanOrEqual(5);
  });
});

describe('spawner', () => {
  it('fills the coast, respects forbidden spots and never repeats a uid', () => {
    const s = new Spawner(new Rng(7), (x, z) => rawHeight(x, z) > 0.12);
    s.fill();
    expect(s.buried.length).toBe(POPULATION);
    expect(new Set(s.buried.map((b) => b.uid)).size).toBe(POPULATION);
    for (const b of s.buried) expect(rawHeight(b.x, b.z)).toBeGreaterThan(0.12);
    for (const z of Object.keys(ZONES)) expect(s.buried.some((b) => zoneAt(b.x, b.z).id === z)).toBe(true);
    const gone = s.take(s.buried[0]!.uid)!;
    s.fill({ x: gone.x, z: gone.z });
    expect(s.buried.length).toBe(POPULATION);
    expect(Math.hypot(s.buried.at(-1)!.x - gone.x, s.buried.at(-1)!.z - gone.z)).toBeGreaterThan(25);
    // the ruins rest while they are being searched, then fill up again
    const old = s.buried.filter((b) => zoneAt(b.x, b.z).id === 'ruinas');
    for (const b of old) s.take(b.uid);
    s.fill(RUINS);
    expect(s.buried.length).toBe(POPULATION - old.length);
    s.fill(START);
    expect(s.buried.length).toBe(POPULATION);
  });
});

describe('inventory and economy', () => {
  it('limits the backpack and never loses objects when moving', () => {
    const e = new Economy();
    const inv = new Inventory(() => e.value('mochila'));
    for (let i = 0; i < 8; i++) expect(inv.collect('vintem', 0.5, 0.2, 'Praia', i)!.isNew).toBe(i === 0);
    expect(inv.collect('vintem', 0.5, 0.2, 'Praia', 9)).toBeNull();
    const uid = inv.items.mochila[0]!.uid;
    expect(inv.move(uid, 'armazem')).toBe(true);
    expect(inv.items.mochila.length + inv.items.armazem.length).toBe(8);
    expect(inv.restore(uid)).toBe(true);
    expect(inv.restore(uid)).toBe(false);
    expect(inv.sell(uid)).toBeGreaterThan(0);
    expect(inv.sell(uid)).toBe(0);
    expect(inv.book.vintem!.count).toBe(8);
  });
  it('buys upgrades up to the last level and never goes into debt', () => {
    const e = new Economy();
    expect(e.buy('pa')).toBe(false);
    e.money = 1e6;
    for (const t of TRACKS) {
      for (const _ of t.costs) expect(e.buy(t.id)).toBe(true);
      expect(e.buy(t.id)).toBe(false);
      expect(e.value(t.id)).toBe(t.levels.at(-1));
    }
  });
});

describe('save', () => {
  it('round-trips and survives garbage', () => {
    const s = freshSave();
    s.money = 42;
    s.items.mochila.push({ uid: 1, def: 'vintem', condition: 0.4, depth: 0.2, restored: false, zone: 'Praia', found: 1 });
    expect(parseSave(JSON.stringify(s))).toEqual(s);
    expect(parseSave('{broken')).toEqual(freshSave());
    expect(parseSave('{"version":1,"money":"x","items":{"mochila":[{"def":"nope"}]}}')).toEqual(freshSave());
  });
});

describe('coast layout', () => {
  it('keeps trails walkable and above water', () => {
    for (const t of TRAILS)
      for (let i = 0; i < t.length - 1; i++) {
        const [a, b] = [t[i]!, t[i + 1]!];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        let prev = rawHeight(a[0], a[1]);
        for (let s = 1; s <= len; s++) {
          const h = rawHeight(a[0] + ((b[0] - a[0]) * s) / len, a[1] + ((b[1] - a[1]) * s) / len);
          expect(h).toBeGreaterThan(0.1);
          expect(Math.abs(h - prev)).toBeLessThan(0.9);
          prev = h;
        }
      }
    expect(rawHeight(START.x, START.z)).toBeGreaterThan(2);
    expect(rawHeight(CABIN.x, CABIN.z)).toBeCloseTo(CABIN.ground, 1);
  });
});

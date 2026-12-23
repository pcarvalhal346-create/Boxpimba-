import { describe, expect, it } from 'vitest';
import { Fight } from '../../src/combat/Fight';
import { TOZE } from '../../src/data/fighters/toze';
import { defendBot, mashBot, perfectBot, runFight } from './bots';

describe('Tozé — bot validation (CLAUDE.md VII.4)', () => {
  it('perfect bot wins by KO/TKO within the fight', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const f = runFight(new Fight(TOZE, { seed }), perfectBot);
      expect(f.result?.winner, `seed ${seed}`).toBe('player');
      expect(['KO', 'TKO']).toContain(f.result?.method);
    }
  });

  it('defend-only bot does not win', () => {
    for (const seed of [1, 2, 3]) {
      const f = runFight(new Fight(TOZE, { seed }), defendBot);
      expect(f.result?.winner).not.toBe('player');
    }
  });

  it('mashing is punished: exhausts stamina and triggers punish attacks', () => {
    const f = runFight(new Fight(TOZE, { seed: 9 }), mashBot, 3);
    expect(f.stats.knockdownsTaken + (f.result?.winner === 'opponent' ? 1 : 0)).toBeGreaterThan(0);
    expect(f.stats.landed / Math.max(1, f.stats.thrown)).toBeLessThan(0.35);
  });

  it('mashing bot loses most fights (opponent 1 may be lenient, but not this lenient)', () => {
    let wins = 0;
    for (let s = 1; s <= 10; s++)
      if (runFight(new Fight(TOZE, { seed: s }), mashBot, s * 13).result?.winner === 'player') wins++;
    expect(wins).toBeLessThanOrEqual(3);
  });

  it('is deterministic: same seed + same inputs => same state hash', () => {
    const a = runFight(new Fight(TOZE, { seed: 42 }), mashBot, 5, 3000);
    const b = runFight(new Fight(TOZE, { seed: 42 }), mashBot, 5, 3000);
    expect(a.hashState()).toBe(b.hashState());
    const c = runFight(new Fight(TOZE, { seed: 43 }), mashBot, 5, 3000);
    expect(c.hashState()).not.toBe(a.hashState());
  });

  it('secret instant knockdown (uppercut during taunt) is reachable', () => {
    const f = runFight(new Fight(TOZE, { seed: 11 }), perfectBot);
    const all = [f];
    for (let s = 12; s < 20 && !all.some((x) => x.stats.instantKOs.length); s++)
      all.push(runFight(new Fight(TOZE, { seed: s }), perfectBot));
    expect(all.some((x) => x.stats.instantKOs.includes('toze_sniff'))).toBe(true);
  });
});

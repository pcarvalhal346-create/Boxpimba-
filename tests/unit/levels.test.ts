import { describe, expect, it } from 'vitest';
import { BRICKS } from '../../src/entities/brick';
import { BIOMES } from '../../src/levels/biomes';
import { TOTAL_STAGES, generateLevel, levelFromRows, stageInfo, validateLevel } from '../../src/levels/generator';

const STAGES = [...Array(TOTAL_STAGES).keys()];
const toughness = (stage: number) => {
  let sum = 0;
  for (let s = 0; s < 200; s++) sum += generateLevel(s, stage).bricks.filter((b) => BRICKS[b.type].required).reduce((a, b) => a + BRICKS[b.type].hp + b.bonusHp, 0);
  return sum / 200;
};

describe('level generation', () => {
  it('is reproducible from its seed', () => {
    for (const s of STAGES) expect(generateLevel(123, s)).toEqual(generateLevel(123, s));
    expect(generateLevel(1, 4)).not.toEqual(generateLevel(2, 4));
  });
  it('2000 seeds × every stage are valid and solvable', () => {
    for (let seed = 0; seed < 2000; seed++) for (const s of STAGES) {
      const issues = validateLevel(generateLevel(seed, s));
      if (issues.length) throw new Error(`seed ${seed} stage ${s}: ${issues.join('; ')}`);
    }
  });
  it('the validator actually catches sealed bricks', () => {
    expect(validateLevel(levelFromRows(['1MMMMMMM', 'M.......']))).toEqual(expect.arrayContaining([expect.stringContaining('unreachable')]));
    expect(validateLevel(levelFromRows(['1.MM....', 'M.......']))).toEqual([]);
  });
  it('formations are mirrored (drifters aside) and have a sensible size', () => {
    for (let seed = 0; seed < 200; seed++) for (const s of STAGES) {
      const l = generateLevel(seed, s);
      if (l.boss) continue;
      const set = new Set(l.bricks.map((b) => `${b.col},${b.row},${b.type}`));
      for (const b of l.bricks) if (b.type !== 'drifter') expect(set.has(`${7 - b.col},${b.row},${b.type}`)).toBe(true);
      expect(l.bricks.length).toBeGreaterThanOrEqual(14);
      expect(l.bricks.length).toBeLessThanOrEqual(65);
    }
  });
  it('difficulty rises with the stage', () => {
    const t = [0, 2, 5, 9].map(toughness);
    expect(t).toEqual([...t].sort((a, b) => a - b));
    expect(t[3]! / t[0]!).toBeGreaterThan(1.6);
  });
  it('each biome has its own specials, feature and boss', () => {
    const seen: Record<string, Set<string>> = {};
    for (let seed = 0; seed < 150; seed++) for (const s of STAGES) {
      const l = generateLevel(seed, s);
      const set = (seen[l.biome] ??= new Set());
      l.bricks.forEach((b) => set.add(b.type));
      if (l.portals) set.add('portals');
      if (l.current) set.add('current');
      if (l.well) set.add('well');
      if (l.boss) set.add(l.boss);
    }
    expect([...seen.nexus!]).toEqual(expect.arrayContaining(['phase', 'portals', 'prismarca']));
    expect([...seen.abyss!]).toEqual(expect.arrayContaining(['living', 'current', 'leviata']));
    expect([...seen.solar!]).toEqual(expect.arrayContaining(['ember', 'well', 'helios']));
    expect(seen.nexus!.has('living') || seen.nexus!.has('ember')).toBe(false);
  });
  it('a run visits three biomes and ends each with a boss', () => {
    expect(STAGES.map((s) => stageInfo(s).isBoss).filter(Boolean)).toHaveLength(BIOMES.length);
    expect(new Set(STAGES.map((s) => stageInfo(s).biome.id)).size).toBe(3);
  });
});

import { describe, expect, it } from 'vitest';
import type { P3 } from '../../src/rendering/facets';
import { SOLIDS } from '../../src/rendering/BricksView';
import { shatter } from '../../src/rendering/fracture';
import { PADDLE_PARTS, partsFor } from '../../src/rendering/paddleParts';
import { UPGRADES } from '../../src/upgrades/catalog';

/** Signed volume; only right if every face points outwards. Open bottoms (z = 0) add nothing. */
const volume = (faces: readonly (readonly P3[])[]): number => {
  let v = 0;
  for (const f of faces) for (let i = 1; i < f.length - 1; i++) {
    const [a, b, c] = [f[0]!, f[i]!, f[i + 1]!];
    v += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return v;
};

describe('fracture', () => {
  it.each(Object.entries(SOLIDS))('%s breaks into solid pieces that add up to the whole', (_type, make) => {
    const solid = make();
    const pieces = shatter(solid, 7, 11);
    expect(pieces.length).toBeGreaterThanOrEqual(5);
    const parts = pieces.map(volume);
    for (const v of parts) expect(v).toBeGreaterThan(0);
    expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(volume(solid), 3);
  });
});

describe('evolving paddle', () => {
  it('every upgrade is visible on the paddle', () => {
    expect(UPGRADES.filter((u) => !PADDLE_PARTS[u.id]).map((u) => u.id)).toEqual([]);
    for (const u of UPGRADES) expect(partsFor(new Map([[u.id, u.max]])).length).toBeGreaterThan(0);
  });
  it('parts never rise above the hitting surface, except the cannons', () => {
    for (const u of UPGRADES) {
      if (u.id === 'cannons') continue;
      for (const p of partsFor(new Map([[u.id, u.max]]))) expect(p.y).toBeLessThan(0);
    }
  });
});

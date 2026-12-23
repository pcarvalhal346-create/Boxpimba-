import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { TOZE } from '../../src/data/fighters/toze';

const FIGHTERS = [TOZE];

describe('static fighter data validation', () => {
  it('every attack can be avoided by at least one action', () => {
    for (const f of FIGHTERS)
      for (const a of Object.values(f.attacks)) {
        const usable = a.avoid.filter((x) => !(x === 'block' && a.guardBreak));
        expect(usable.length, `${f.id}.${a.id}`).toBeGreaterThan(0);
      }
  });
  it('patterns only reference existing attacks; punish attack exists', () => {
    for (const f of FIGHTERS) {
      expect(f.attacks[f.punishAttack]).toBeDefined();
      for (const p of f.phases)
        for (const pat of p.patterns)
          for (const s of pat.steps) if (s.kind === 'attack') expect(f.attacks[s.id]).toBeDefined();
    }
  });
  it('animations referenced by attacks exist in the fighter atlas', () => {
    for (const f of FIGHTERS) {
      const atlas = JSON.parse(fs.readFileSync(path.resolve('assets/atlases', `${f.atlas}.json`), 'utf8'));
      for (const a of Object.values(f.attacks)) {
        expect(atlas.anims[a.tellAnim], `${a.tellAnim}`).toBeDefined();
        expect(atlas.anims[a.anim], `${a.anim}`).toBeDefined();
      }
      for (const k of [
        'idle',
        'block',
        'recover',
        'taunt',
        'hurt_head',
        'hurt_body',
        'stunned',
        'down',
        'getup',
        'victory',
      ])
        expect(atlas.anims[k], k).toBeDefined();
    }
  });
});

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

function walk(dir: string): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

describe('architecture: simulation is pure (CLAUDE.md III.3.1)', () => {
  const files = ['src/core', 'src/combat', 'src/ai', 'src/data']
    .flatMap((d) => walk(d))
    .filter((f) => f.endsWith('.ts'));
  it('has simulation files', () => expect(files.length).toBeGreaterThan(5));
  for (const f of files)
    it(`${f} has no three/DOM/real-time access`, () => {
      const src = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      expect(src).not.toMatch(/from ['"]three/);
      expect(src).not.toMatch(/from ['"]\.\.\/(render|audio|ui|input|platform|effects|animation)\//);
      expect(src).not.toMatch(/\b(window|document|localStorage|requestAnimationFrame|AudioContext|navigator)\./);
      expect(src).not.toMatch(/\bperformance\.now|Date\.now|Math\.random/);
    });
});

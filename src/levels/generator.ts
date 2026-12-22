import { ARENA, BALL, GRID, RUN, cellX, cellY } from '../config/gameplay';
import { ELEMENT_IDS, type Element } from '../elements/elements';
import { BRICKS, type BrickType } from '../entities/brick';
import { Rng } from '../utils/rng';
import { BIOMES } from './biomes';
import type { BiomeId, BrickSpec, LevelSpec } from './types';

type Cell = BrickType | null;
/** Half-width formation: c = 0 is the outer column, c = 3 touches the centre line. Mirrored later. */
type Pattern = (c: number, r: number, rows: number) => boolean;

interface NamedPattern { readonly id: string; readonly biomes: readonly BiomeId[]; readonly make: (rng: Rng) => Pattern }

export const PATTERNS: readonly NamedPattern[] = [
  { id: 'gem', biomes: ['nexus', 'solar'], make: () => (c, r, n) => Math.abs(r - (n - 1) / 2) <= c + 1 },
  { id: 'rosette', biomes: ['nexus'], make: (g) => { const k = g.int(2, 3); return (c, r, n) => (Math.round(Math.hypot(3.5 - c, (r - (n - 1) / 2) * 1.1)) % k) !== 0; } },
  { id: 'lattice', biomes: ['nexus', 'abyss'], make: (g) => { const o = g.int(0, 1); return (c, r) => (c + r + o) % 2 === 0 || r % 3 === 0; } },
  { id: 'canyon', biomes: ['nexus', 'abyss'], make: (g) => { const w = g.int(2, 3); return (c, r) => c < w || r === 0; } },
  { id: 'waves', biomes: ['abyss'], make: (g) => { const p = g.range(0, 3); return (c, r) => Math.sin(c * 1.1 + p + r * 1.6) > -0.35; } },
  { id: 'ribs', biomes: ['abyss'], make: () => (c, r) => r % 2 === 0 || c === 3 },
  { id: 'shoal', biomes: ['abyss'], make: (g) => { const s = g.int(1, 3); return (c, r) => (c * 2 + r * s) % 5 !== 0; } },
  { id: 'colonnade', biomes: ['solar'], make: (g) => { const o = g.int(0, 1); return (c, r, n) => c % 2 === o || r === 0 || r === n - 1; } },
  { id: 'arch', biomes: ['solar', 'nexus'], make: () => (c, r, n) => r < 2 || c < 1 || (c === 1 && r < n - 2) || (c === 3 && r === n - 1) },
  { id: 'sundial', biomes: ['solar'], make: (g) => { const o = g.int(0, 2); return (c, r) => (Math.floor(Math.atan2(r + 0.5, 3.5 - c) * 4) + o) % 2 === 0 || r === 0; } },
  { id: 'steps', biomes: ['solar', 'abyss'], make: (g) => { const up = g.chance(0.5); return (c, r, n) => r <= (up ? c : 3 - c) + n - 5; } },
];

const isObstacle = (c: Cell): boolean => c !== null && BRICKS[c].armored === true;

/**
 * Cells the ball can get to, treating destructible bricks as passable (they will be destroyed) and
 * armoured ones as walls (the player might never have ice). Movement is 4-connected: a diagonal gap
 * between bricks is narrower than the ball.
 */
export function reachable(cells: readonly (readonly Cell[])[]): boolean[][] {
  const seen = cells.map((row) => row.map(() => false));
  const queue: [number, number][] = [];
  const visit = (r: number, c: number): void => {
    if (r < 0 || r >= cells.length || c < 0 || c >= GRID.cols || seen[r]![c] || isObstacle(cells[r]![c]!)) return;
    seen[r]![c] = true;
    queue.push([r, c]);
  };
  for (let c = 0; c < GRID.cols; c++) visit(cells.length - 1, c);
  while (queue.length) {
    const [r, c] = queue.pop()!;
    visit(r - 1, c);
    visit(r + 1, c);
    visit(r, c - 1);
    visit(r, c + 1);
  }
  return seen;
}

/** Problems that would make a level unfair; an empty list means the level is valid. */
export function validateLevel(level: LevelSpec): string[] {
  const issues: string[] = [];
  const cells: Cell[][] = Array.from({ length: GRID.rows + 1 }, () => new Array<Cell>(GRID.cols).fill(null));
  for (const b of level.bricks) {
    if (b.col < 0 || b.col >= GRID.cols || b.row < 0 || b.row >= GRID.rows) issues.push(`out of grid ${b.col},${b.row}`);
    else if (cells[b.row]![b.col]) issues.push(`overlap ${b.col},${b.row}`);
    else cells[b.row]![b.col] = b.type;
  }
  const seen = reachable(cells);
  for (const b of level.bricks) {
    if (BRICKS[b.type].required && !seen[b.row]?.[b.col]) issues.push(`unreachable ${b.type} ${b.col},${b.row}`);
  }
  if (!level.boss && !level.bricks.some((b) => BRICKS[b.type].required)) issues.push('nothing to destroy');
  const gap = BALL.radius * 2 + 0.2;
  for (const p of level.pillars) {
    if (p.x - p.r - ARENA.left < gap || ARENA.right - p.x - p.r < gap) issues.push('pillar blocks the side');
    for (const b of level.bricks) {
      const dx = Math.max(0, Math.abs(p.x - cellX(b.col)) - GRID.brickW / 2);
      const dy = Math.max(0, Math.abs(p.y - cellY(b.row)) - GRID.brickH / 2);
      if (Math.hypot(dx, dy) < p.r + gap) issues.push('pillar too close to a brick');
    }
    if (p.y < -2.6) issues.push('pillar too close to the paddle');
  }
  return issues;
}

export const stageInfo = (stage: number): { biome: (typeof BIOMES)[number]; index: number; isBoss: boolean } => {
  const biome = BIOMES[Math.floor(stage / RUN.stagesPerBiome) % BIOMES.length]!;
  const index = stage % RUN.stagesPerBiome;
  return { biome, index, isBoss: index === RUN.stagesPerBiome - 1 };
};
export const TOTAL_STAGES = BIOMES.length * RUN.stagesPerBiome;

/** Deterministic: the same seed and stage always give the same level. */
export function generateLevel(seed: number, stage: number): LevelSpec {
  const { biome, index, isBoss } = stageInfo(stage);
  const rng = Rng.stream(seed, `level:${stage}`);
  const speed = Math.min(BALL.maxSpeed - 2, (BALL.baseSpeed + stage * BALL.speedPerStage) * biome.speed);
  const level: LevelSpec = {
    name: '', biome: biome.id, stage, speed, bricks: [], pillars: [], portals: null, well: null,
    current: 0, capsules: 2, boss: null, light: true, modifier: null,
  };

  if (isBoss) {
    level.boss = biome.boss;
    level.name = 'Confronto';
    return level;
  }

  // Names are shuffled per seed so the three levels of a biome never share one
  level.name = Rng.stream(seed, `names:${biome.id}`).shuffle([...biome.levelNames])[index]!;
  const rowCount = Math.min(GRID.rows - 2, 5 + Math.floor((stage + index) / 4) + rng.int(0, 1));
  const options = PATTERNS.filter((p) => p.biomes.includes(biome.id));
  // One pattern per level within the biome, drawn without repetition
  const order = Rng.stream(seed, `patterns:${biome.id}`).shuffle([...options]);
  const pattern = order[index % order.length]!.make(rng);

  const half: Cell[][] = [];
  for (let r = 0; r < rowCount; r++) half.push([0, 1, 2, 3].map((c) => (pattern(c, r, rowCount) ? 'shard' : null)));
  const filled = (): [number, number][] =>
    half.flatMap((row, r) => row.flatMap((c, i) => (c === 'shard' ? [[r, i] as [number, number]] : [])));

  // Difficulty 1: toughness. Harder bricks go mostly to the back, so progress feels natural.
  // Capped: specials replace what is left of the plain bricks.
  const budget = Math.round(filled().length * Math.min(0.78, 0.32 + stage * 0.095));
  for (let i = 0; i < budget; i++) {
    const list = filled();
    if (!list.length) break;
    const [r, c] = rng.weighted(list, ([row]) => 1 + (rowCount - row));
    half[r]![c] = rng.chance(Math.min(0.6, 0.2 + stage * 0.08)) ? 'bastion' : 'prism';
  }
  // Difficulty 2: behaviour. The first level of a run stays plain on purpose.
  const specials = stage === 0 ? 0 : Math.min(6, 1 + Math.floor(stage / 2));
  for (let i = 0; i < specials; i++) {
    const list = filled();
    if (!list.length) break;
    const [r, c] = rng.pick(list);
    const [type] = rng.weighted(biome.specials.filter(([t]) => t !== 'drifter'), ([, w]) => w);
    half[r]![c] = type;
  }
  // Difficulty 3: positioning. Armoured bricks shield what is above them.
  const monoliths = stage < 2 ? 0 : Math.min(3, 1 + Math.floor(stage / 5));
  for (let i = 0; i < monoliths; i++) {
    const list = half.flatMap((row, r) => row.flatMap((c, k) => (c && r >= rowCount - 3 ? [[r, k] as [number, number]] : [])));
    if (!list.length) break;
    const [r, c] = rng.pick(list);
    half[r]![c] = 'monolith';
  }

  // Difficulty 4, or help for whoever uses it: things that only matter to light. Mirrors go to the back,
  // where they send rays down into the formation again. Never under a brick that must be broken: they would shield it.
  const clear = (r: number, c: number): boolean => half.slice(0, r).every((row) => row[c] === null || isObstacle(row[c]!));
  const swap = (type: BrickType, count: number, weight: (r: number, c: number) => number): void => {
    for (let i = 0; i < count; i++) {
      const list = half.flatMap((row, r) => row.flatMap((c, k) => ((c === 'shard' || c === 'bastion') && (type === 'prism' || clear(r, k)) ? [[r, k] as [number, number]] : [])));
      if (!list.length) return;
      const [r, c] = rng.weighted(list, ([y, x]) => weight(y, x));
      half[r]![c] = type;
    }
  };
  if (stage > 0) {
    swap('prism', Math.max(0, 3 - half.flat().filter((c) => c === 'prism').length), (r) => 1 + r * r);
    swap('mirror', stage < 6 ? 1 : 2, (r) => 1 / (1 + r * r));
    swap('seal', 1, (r) => 1 / (1 + r));
  }
  const keys = half.map((row) => row.map((c) => (c === 'seal' ? rng.pick(ELEMENT_IDS) : null)));

  const cells: Cell[][] = half.map((row) => [...row, ...[...row].reverse()]);
  // A free row under the formation gives drifters room and guarantees an entry line for the ball
  cells.push(new Array<Cell>(GRID.cols).fill(null));
  repair(cells);

  const drifterWeight = biome.specials.find(([t]) => t === 'drifter')?.[1] ?? 0;
  if (stage >= 3 && rng.chance(0.25 + drifterWeight * 0.15)) cells[rowCount]![rng.int(0, 7)] = 'drifter';

  const bonus = stage >= 8 ? 1 : 0;
  cells.forEach((row, r) => row.forEach((type, col) => {
    if (!type) return;
    const tough = type === 'prism' || type === 'bastion';
    level.bricks.push({ type, col, row: r, bonusHp: tough ? bonus : 0, ...(type === 'seal' && { key: keys[r]![Math.min(col, GRID.cols - 1 - col)]! }) } satisfies BrickSpec);
  }));

  // Arena features live in the open space between the formation and the paddle
  const floorY = cellY(rowCount) - GRID.cellH / 2;
  const notes: string[] = [];
  if (index > 0) {
    if (biome.feature === 'portals') {
      const y = Math.min(floorY - 0.7, rng.range(-1.2, 0.2));
      level.portals = [{ x: -3.7, y }, { x: 3.7, y: Math.min(floorY - 0.7, y + rng.range(0, 0.8)) }];
    } else if (biome.feature === 'current') level.current = 3.2 + stage * 0.12;
    else level.well = { x: rng.pick([-1.6, 0, 1.6]), y: Math.min(floorY - 1.2, -0.9), r: 1.9 };
    notes.push(biome.featureText);
  }
  if (stage >= 2 && rng.chance(0.55) && !level.well) {
    const y = Math.min(floorY - 0.95, rng.range(-1.9, -0.6));
    const x = rng.range(1.2, 2.4);
    level.pillars.push({ x: -x, y, r: 0.32 }, { x, y, r: 0.32 });
    if (!level.portals && rng.chance(0.4)) level.pillars.push({ x: 0, y: y - 0.7 < -2.5 ? -2.5 : y - 0.7, r: 0.32 });
  }
  level.modifier = notes[0] ?? null;
  return level;
}

/** Opens armoured walls, lowest first, until every required brick can be reached. */
function repair(cells: Cell[][]): void {
  for (;;) {
    const seen = reachable(cells);
    const sealed = cells.some((row, r) => row.some((c, k) => c !== null && BRICKS[c].required && !seen[r]![k]));
    if (!sealed) return;
    let opened = false;
    for (let r = cells.length - 1; r >= 0 && !opened; r--) {
      for (let c = 0; c < GRID.cols / 2; c++) {
        if (isObstacle(cells[r]![c]!)) {
          cells[r]![c] = cells[r]![GRID.cols - 1 - c] = 'prism';
          opened = true;
          break;
        }
      }
    }
    if (!opened) return;
  }
}

/** Builds a level from text rows: 1 2 3 = shard/prism/bastion, M V L F B D = specials, R = mirror, i f e = seals. For tests and the tutorial. */
export function levelFromRows(rows: readonly string[], extra: Partial<LevelSpec> = {}): LevelSpec {
  const map: Readonly<Record<string, BrickType>> = {
    '1': 'shard', '2': 'prism', '3': 'bastion', M: 'monolith', V: 'volatile', L: 'living', F: 'phase', B: 'ember', D: 'drifter',
    R: 'mirror', i: 'seal', f: 'seal', e: 'seal',
  };
  const keys: Readonly<Record<string, Element>> = { i: 'ice', f: 'fire', e: 'energy' };
  const bricks: BrickSpec[] = [];
  rows.forEach((line, row) => [...line].forEach((ch, col) => {
    const type = map[ch];
    if (type) bricks.push({ type, col, row, bonusHp: 0, ...(keys[ch] && { key: keys[ch] }) });
  }));
  return {
    name: 'Ensaio', biome: 'nexus', stage: 0, speed: BALL.baseSpeed, bricks, pillars: [], portals: null, well: null,
    current: 0, capsules: 0, boss: null, modifier: null, ...extra,
  };
}

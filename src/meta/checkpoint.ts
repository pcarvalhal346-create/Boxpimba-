import type { RunCheckpoint } from '../gameplay/Run';
import { RULES } from '../config/gameplay';
import { TOTAL_STAGES } from '../levels/generator';
import { BOSS_INFO } from '../bosses';
import { UPGRADES } from '../upgrades/catalog';
import { BALLS, PADDLES } from '../upgrades/loadout';
import type { TextStorage } from './profile';

export const RUN_KEY = 'prism-rift.run';
const VERSION = 1;
const finite = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const TOTALS = ['bricks', 'perfects', 'paddleHits', 'bestCombo', 'livesLost', 'shatters', 'explosions', 'chains', 'thermals', 'bosses'] as const;

/** All or nothing: a run that can't be trusted in full is dropped rather than half restored. */
export function parseCheckpoint(text: string | null): RunCheckpoint | null {
  if (!text) return null;
  try {
    const raw = JSON.parse(text) as { version?: unknown; run?: RunCheckpoint } | null;
    const r = raw?.run;
    if (raw?.version !== VERSION || !r) return null;
    const { config: c } = r;
    const known = (id: unknown): boolean => UPGRADES.some((u) => u.id === id);
    const ok =
      finite(c.seed, 0, 0xffffffff) && PADDLES.some((p) => p.id === c.paddle) && BALLS.some((b) => b.id === c.ball) && c.pool.every(known) &&
      Number.isInteger(r.stage) && finite(r.stage, 0, TOTAL_STAGES - 1) && typeof r.choosing === 'boolean' &&
      finite(r.score, 0, 1e9) && Number.isInteger(r.lives) && finite(r.lives, 1, RULES.maxLives) && finite(r.loot, 0, 1e6) && finite(r.time, 0, 1e7) &&
      r.upgrades.every(([id, n]) => { const u = UPGRADES.find((k) => k.id === id); return !!u && Number.isInteger(n) && n >= 1 && n <= u.max; }) &&
      r.bosses.every((id) => BOSS_INFO.some((b) => b.id === id)) && r.memory.every((m) => typeof m === 'string') &&
      TOTALS.every((k) => finite(r.totals[k], 0, 1e9));
    return ok ? r : null;
  } catch {
    return null;
  }
}

/** The run in progress, saved at the start of every stage so closing the app never costs more than one level. */
export class CheckpointStore {
  current: RunCheckpoint | null = null;
  constructor(private readonly storage: TextStorage | null) {
    try {
      this.current = parseCheckpoint(storage?.getItem(RUN_KEY) ?? null);
    } catch { /* storage blocked: nothing to resume */ }
  }
  set(run: RunCheckpoint | null): void {
    this.current = run;
    try {
      this.storage?.setItem(RUN_KEY, run ? JSON.stringify({ version: VERSION, run }) : '');
    } catch { /* quota or private mode: the run still plays, it just can't be resumed */ }
  }
}

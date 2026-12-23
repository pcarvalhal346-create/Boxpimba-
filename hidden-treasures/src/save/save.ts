import { startLevels, type Levels } from '../economy/upgrades';
import type { Discovery, Item, LogLine, Place } from '../inventory/Inventory';
import { CATALOG } from '../treasures/catalog';
import type { Buried } from '../treasures/spawner';

export const SAVE_KEY = 'hidden-treasures.save';
export interface Settings {
  volume: number;
  ambience: number;
  effects: number;
  sensitivity: number;
  headBob: boolean;
}
export interface SaveData {
  version: 1;
  money: number;
  levels: Levels;
  items: Record<Place, Item[]>;
  book: Record<string, Discovery>;
  log: LogLine[];
  buried: Buried[];
  player: { x: number; z: number; yaw: number } | null;
  guide: number;
  settings: Settings;
}
export const freshSave = (): SaveData => ({
  version: 1,
  money: 0,
  levels: startLevels(),
  items: { mochila: [], armazem: [], estante: [] },
  book: {},
  log: [],
  buried: [],
  player: null,
  guide: 0,
  settings: { volume: 0.8, ambience: 0.7, effects: 0.8, sensitivity: 1, headBob: true },
});

const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, d: number, a: number, b: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d);
const known = new Set(CATALOG.map((d) => d.id));
const list = <T>(v: unknown, keep: (x: Record<string, unknown>) => boolean): T[] => (Array.isArray(v) ? v.filter((x) => obj(x) && keep(x)) : []) as T[];
const hasDef = (x: Record<string, unknown>): boolean => typeof x.def === 'string' && known.has(x.def);

/** accepts whatever is in storage and always returns something playable */
export function parseSave(raw: string | null): SaveData {
  const s = freshSave();
  if (!raw) return s;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return s;
  }
  if (!obj(v) || v.version !== 1) return s;
  s.money = Math.floor(num(v.money, 0, 0, 1e9));
  if (obj(v.levels)) for (const k of Object.keys(s.levels) as (keyof Levels)[]) s.levels[k] = Math.floor(num(v.levels[k], 0, 0, 3));
  const item = (x: Record<string, unknown>): boolean => hasDef(x) && typeof x.uid === 'number' && typeof x.condition === 'number';
  if (obj(v.items)) for (const p of ['mochila', 'armazem', 'estante'] as const) s.items[p] = list<Item>(v.items[p], (x) => item(x) && typeof x.depth === 'number');
  if (obj(v.book)) for (const [k, d] of Object.entries(v.book)) if (known.has(k) && obj(d) && typeof d.count === 'number') s.book[k] = d as unknown as Discovery;
  s.log = list<LogLine>(v.log, (x) => hasDef(x) && typeof x.at === 'number');
  s.buried = list<Buried>(v.buried, (x) => item(x) && typeof x.x === 'number' && typeof x.z === 'number' && typeof x.depth === 'number');
  if (obj(v.player) && ['x', 'z', 'yaw'].every((k) => Number.isFinite((v.player as Record<string, unknown>)[k]))) s.player = v.player as unknown as SaveData['player'];
  s.guide = num(v.guide, 0, 0, 99);
  if (obj(v.settings)) {
    const c = v.settings;
    s.settings = {
      volume: num(c.volume, 0.8, 0, 1),
      ambience: num(c.ambience, 0.7, 0, 1),
      effects: num(c.effects, 0.8, 0, 1),
      sensitivity: num(c.sensitivity, 1, 0.2, 3),
      headBob: c.headBob !== false,
    };
  }
  return s;
}

export function readStorage(): SaveData {
  try {
    return parseSave(localStorage.getItem(SAVE_KEY));
  } catch {
    return freshSave();
  }
}
export function writeStorage(s: SaveData): boolean {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

import type { RunSummary } from '../gameplay/Run';
import { BALLS, PADDLES } from '../upgrades/loadout';
import { BASE_POOL, UPGRADES } from '../upgrades/catalog';
import { BOSS_INFO } from '../bosses';
import { ACHIEVEMENTS, type Achievement } from './achievements';

export const SAVE_VERSION = 1;
export const SAVE_KEY = 'prism-rift.save';

export type QualitySetting = 'auto' | 'high' | 'medium' | 'low';
export interface Settings {
  quality: QualitySetting;
  sound: number;
  music: number;
  shake: boolean;
  haptics: boolean;
  /** Shows where split light would go */
  aim: boolean;
  /** Finger travel to paddle travel ratio */
  sensitivity: number;
}
export interface LifetimeStats {
  runs: number; wins: number; seconds: number; bricks: number; perfects: number; paddleHits: number;
  bestCombo: number; bestScore: number; shatters: number; explosions: number; chains: number; bosses: number; shardsEarned: number;
}
export interface BestRun { score: number; stage: number; won: boolean; seconds: number; paddle: string; ball: string; seed: number; at: number }

export interface Profile {
  version: number;
  shards: number;
  paddles: string[];
  balls: string[];
  /** Bought or won upgrades, on top of the base pool */
  upgrades: string[];
  paddle: string;
  ball: string;
  achievements: string[];
  paddleWins: string[];
  stats: LifetimeStats;
  best: BestRun[];
  tutorialDone: boolean;
  settings: Settings;
}

export const defaultProfile = (): Profile => ({
  version: SAVE_VERSION,
  shards: 0,
  paddles: ['prisma', 'classica'],
  balls: ['fotao'],
  upgrades: [],
  paddle: 'prisma',
  ball: 'fotao',
  achievements: [],
  paddleWins: [],
  stats: {
    runs: 0, wins: 0, seconds: 0, bricks: 0, perfects: 0, paddleHits: 0, bestCombo: 0, bestScore: 0, shatters: 0,
    explosions: 0, chains: 0, bosses: 0, shardsEarned: 0,
  },
  best: [],
  tutorialDone: false,
  settings: { quality: 'auto', sound: 0.8, music: 0.5, shake: true, haptics: true, aim: true, sensitivity: 1.25 },
});

// ───────────────────────── validation: anything may be in storage, only sane values come out

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : {});
const num = (v: unknown, fallback: number, lo = 0, hi = 1e9): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const ids = (v: unknown, allowed: readonly string[], always: readonly string[] = []): string[] => {
  const list = Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && allowed.includes(x)) : [];
  return [...new Set([...always, ...list])];
};

/** version -> function that upgrades a save from that version to the next one */
const MIGRATIONS: Readonly<Record<number, (old: Raw) => Raw>> = {};

export function parseProfile(text: string | null): { profile: Profile; status: 'new' | 'ok' | 'repaired' | 'corrupt' | 'newer' } {
  const base = defaultProfile();
  if (!text) return { profile: base, status: 'new' };
  let raw: Raw;
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return { profile: base, status: 'corrupt' };
    raw = parsed as Raw;
  } catch {
    return { profile: base, status: 'corrupt' };
  }
  let version = num(raw.version, 0);
  if (version > SAVE_VERSION) return { profile: base, status: 'newer' };
  if (version < 1) return { profile: base, status: 'corrupt' };
  while (version < SAVE_VERSION) raw = MIGRATIONS[version++]!(raw);

  const s = obj(raw.settings);
  const st = obj(raw.stats);
  const paddles = ids(raw.paddles, PADDLES.map((p) => p.id), base.paddles);
  const balls = ids(raw.balls, BALLS.map((b) => b.id), base.balls);
  const profile: Profile = {
    version: SAVE_VERSION,
    shards: Math.floor(num(raw.shards, 0)),
    paddles,
    balls,
    upgrades: ids(raw.upgrades, UPGRADES.filter((u) => u.unlock).map((u) => u.id)),
    paddle: paddles.includes(raw.paddle as string) ? (raw.paddle as string) : base.paddle,
    ball: balls.includes(raw.ball as string) ? (raw.ball as string) : base.ball,
    achievements: ids(raw.achievements, ACHIEVEMENTS.map((a) => a.id)),
    paddleWins: ids(raw.paddleWins, PADDLES.map((p) => p.id)),
    stats: Object.fromEntries(Object.keys(base.stats).map((k) => [k, num(st[k], 0)])) as unknown as LifetimeStats,
    best: (Array.isArray(raw.best) ? raw.best : []).map(obj).filter((b) => typeof b.score === 'number').slice(0, 10).map((b) => ({
      score: num(b.score, 0), stage: num(b.stage, 0, 0, 99), won: bool(b.won, false), seconds: num(b.seconds, 0),
      paddle: PADDLES.some((p) => p.id === b.paddle) ? (b.paddle as string) : 'prisma',
      ball: BALLS.some((p) => p.id === b.ball) ? (b.ball as string) : 'fotao',
      seed: num(b.seed, 0, 0, 0xffffffff), at: num(b.at, 0, 0, 1e15),
    })),
    tutorialDone: bool(raw.tutorialDone, false),
    settings: {
      quality: (['auto', 'high', 'medium', 'low'] as const).find((q) => q === s.quality) ?? 'auto',
      sound: num(s.sound, base.settings.sound, 0, 1),
      music: num(s.music, base.settings.music, 0, 1),
      shake: bool(s.shake, true),
      haptics: bool(s.haptics, true),
      aim: bool(s.aim, base.settings.aim),
      sensitivity: num(s.sensitivity, base.settings.sensitivity, 0.8, 2),
    },
  };
  return { profile, status: JSON.stringify(profile) === JSON.stringify(raw) ? 'ok' : 'repaired' };
}

export interface TextStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Loads and saves the profile. Unreadable data is kept aside, never silently destroyed. */
export class ProfileStore {
  profile: Profile;
  readonly status: ReturnType<typeof parseProfile>['status'];
  /** False when the browser refuses to store data (private mode, quota) */
  persistent = true;

  constructor(private readonly storage: TextStorage | null) {
    let text: string | null = null;
    try {
      text = storage?.getItem(SAVE_KEY) ?? null;
    } catch {
      this.persistent = false;
    }
    const { profile, status } = parseProfile(text);
    this.profile = profile;
    this.status = status;
    if (text && (status === 'corrupt' || status === 'newer')) this.write(`${SAVE_KEY}.backup`, text);
  }
  save(): void {
    this.write(SAVE_KEY, JSON.stringify(this.profile));
  }
  reset(): void {
    const { settings } = this.profile;
    this.profile = { ...defaultProfile(), settings };
    this.save();
  }
  private write(key: string, value: string): void {
    try {
      if (!this.storage) throw new Error('no storage');
      this.storage.setItem(key, value);
      this.persistent = true;
    } catch {
      this.persistent = false;
    }
  }
}

// ───────────────────────── progression rules

export interface RunRewards {
  shards: number;
  achievements: Achievement[];
  /** Names of items unlocked by beating bosses for the first time */
  unlocked: string[];
  newBest: boolean;
}

export const upgradePool = (p: Profile): string[] => [...BASE_POOL, ...p.upgrades];

export function recordRun(p: Profile, r: RunSummary, now: number): RunRewards {
  const s = p.stats;
  s.runs++;
  if (r.won) s.wins++;
  s.seconds += r.seconds;
  s.bricks += r.totals.bricks;
  s.perfects += r.totals.perfects;
  s.paddleHits += r.totals.paddleHits;
  s.shatters += r.totals.shatters;
  s.explosions += r.totals.explosions;
  s.chains += r.totals.chains;
  s.bosses += r.bossesDefeated.length;
  s.bestCombo = Math.max(s.bestCombo, r.totals.bestCombo);
  const newBest = r.score > s.bestScore;
  s.bestScore = Math.max(s.bestScore, r.score);
  if (r.won && !p.paddleWins.includes(r.paddle)) p.paddleWins.push(r.paddle);

  p.best.push({ score: r.score, stage: r.stage, won: r.won, seconds: r.seconds, paddle: r.paddle, ball: r.ball, seed: r.seed, at: now });
  p.best.sort((a, b) => b.score - a.score);
  p.best.length = Math.min(10, p.best.length);

  const unlocked: string[] = [];
  for (const id of r.bossesDefeated) {
    for (const item of PADDLES) if (item.boss === id && !p.paddles.includes(item.id)) { p.paddles.push(item.id); unlocked.push(`Plataforma ${item.name}`); }
    for (const item of BALLS) if (item.boss === id && !p.balls.includes(item.id)) { p.balls.push(item.id); unlocked.push(`Bola ${item.name}`); }
    const relic = BOSS_INFO.find((b) => b.id === id)?.relic;
    if (relic && !p.upgrades.includes(relic)) {
      p.upgrades.push(relic);
      unlocked.push(`Relíquia ${UPGRADES.find((u) => u.id === relic)!.name}`);
    }
  }
  const achievements = ACHIEVEMENTS.filter((a) => !p.achievements.includes(a.id) && a.done(p, r));
  for (const a of achievements) p.achievements.push(a.id);
  const shards = r.loot + achievements.reduce((sum, a) => sum + a.reward, 0);
  p.shards += shards;
  s.shardsEarned += shards;
  return { shards, achievements, unlocked, newBest };
}

export type ShopKind = 'paddles' | 'balls' | 'upgrades';
export function price(kind: ShopKind, id: string): number | null {
  if (kind === 'upgrades') return UPGRADES.find((u) => u.id === id)?.unlock?.cost ?? null;
  const item = (kind === 'paddles' ? PADDLES : BALLS).find((i) => i.id === id);
  return item && !item.boss ? item.cost : null;
}
/** Returns false, changing nothing, if the item is unknown, owned, boss-only or too expensive. */
export function buy(p: Profile, kind: ShopKind, id: string): boolean {
  const cost = price(kind, id);
  if (cost === null || p[kind].includes(id) || p.shards < cost) return false;
  p.shards -= cost;
  p[kind].push(id);
  return true;
}

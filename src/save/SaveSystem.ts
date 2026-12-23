import type { KeyValueStorage } from '../platform/Storage';

/** Versioned save (CLAUDE.md X.5). Corrupt saves are backed up to boxpimba.save.bak and reset safely. */
export const SAVE_KEY = 'boxpimba.save';
export const SAVE_VERSION = 1;

export interface Settings {
  music: number;
  sfx: number;
  crowd: number;
  haptics: boolean;
  lefty: boolean;
  reduceMotion: boolean;
  controlsScale: number;
  controlsOpacity: number;
}
export interface OpponentRecord {
  wins: number;
  losses: number;
  bestKoSeconds: number | null;
  bestScore: number;
  perfect: boolean;
  maxStars: number;
}
export interface SaveData {
  version: number;
  progress: { unlocked: string[]; beaten: string[] };
  records: Record<string, OpponentRecord>;
  stats: {
    fights: number;
    wins: number;
    losses: number;
    ko: number;
    tko: number;
    decisions: number;
    thrown: number;
    landed: number;
    counters: number;
    starsGained: number;
    starsUsed: number;
    knockdownsDealt: number;
    knockdownsTaken: number;
    playSeconds: number;
  };
  trophies: string[];
  secrets: string[];
  settings: Settings;
  tutorialOffered: boolean;
}

export function defaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    progress: { unlocked: ['toze'], beaten: [] },
    records: {},
    stats: {
      fights: 0,
      wins: 0,
      losses: 0,
      ko: 0,
      tko: 0,
      decisions: 0,
      thrown: 0,
      landed: 0,
      counters: 0,
      starsGained: 0,
      starsUsed: 0,
      knockdownsDealt: 0,
      knockdownsTaken: 0,
      playSeconds: 0,
    },
    trophies: [],
    secrets: [],
    settings: {
      music: 0.7,
      sfx: 0.9,
      crowd: 0.6,
      haptics: true,
      lefty: false,
      reduceMotion: false,
      controlsScale: 1,
      controlsOpacity: 0.85,
    },
    tutorialOffered: false,
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** type guard for a v1 save; unknown extra fields are tolerated */
export function isSaveV1(v: unknown): v is SaveData {
  if (!isObj(v) || v.version !== 1) return false;
  const p = v.progress,
    s = v.stats,
    st = v.settings;
  if (!isObj(p) || !isStrArr(p.unlocked) || !isStrArr(p.beaten)) return false;
  if (!isObj(v.records) || !isObj(s) || !isObj(st)) return false;
  if (!isStrArr(v.trophies) || !isStrArr(v.secrets)) return false;
  for (const k of Object.keys(defaultSave().stats)) if (!isNum(s[k])) return false;
  if (!isNum(st.music) || !isNum(st.sfx) || !isNum(st.crowd) || !isNum(st.controlsScale) || !isNum(st.controlsOpacity))
    return false;
  if (typeof st.haptics !== 'boolean' || typeof st.lefty !== 'boolean' || typeof st.reduceMotion !== 'boolean')
    return false;
  return true;
}

/** migrations from older versions go here: (old) => newer. v1 is the first version. */
const MIGRATIONS: Record<number, (s: Record<string, unknown>) => Record<string, unknown>> = {};

export function migrate(raw: unknown): SaveData | null {
  let v = raw;
  for (let guard = 0; guard < 16 && isObj(v) && isNum(v.version) && v.version < SAVE_VERSION; guard++) {
    const m = MIGRATIONS[v.version];
    if (!m) return null;
    v = m(v);
  }
  return isSaveV1(v) ? v : null;
}

export class SaveSystem {
  data: SaveData;
  /** true when a corrupt save was found and reset this session */
  recovered = false;

  constructor(private readonly storage: KeyValueStorage) {
    this.data = this.load();
  }

  private load(): SaveData {
    const raw = this.storage.get(SAVE_KEY);
    if (raw === null) return defaultSave();
    try {
      const m = migrate(JSON.parse(raw));
      if (m) return m;
    } catch {
      /* fall through */
    }
    this.storage.set(`${SAVE_KEY}.bak`, raw);
    this.recovered = true;
    return defaultSave();
  }

  save(): boolean {
    return this.storage.set(SAVE_KEY, JSON.stringify(this.data));
  }

  reset(): void {
    this.data = defaultSave();
    this.data.tutorialOffered = true;
    this.save();
  }

  record(id: string): OpponentRecord {
    let r = this.data.records[id];
    if (!r) {
      r = { wins: 0, losses: 0, bestKoSeconds: null, bestScore: 0, perfect: false, maxStars: 0 };
      this.data.records[id] = r;
    }
    return r;
  }
}

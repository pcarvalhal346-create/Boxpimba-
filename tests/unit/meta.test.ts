import { describe, expect, it } from 'vitest';
import { Run, type RunSummary } from '../../src/gameplay/Run';
import { CheckpointStore, RUN_KEY, parseCheckpoint } from '../../src/meta/checkpoint';
import { ACHIEVEMENTS } from '../../src/meta/achievements';
import { ProfileStore, SAVE_KEY, buy, defaultProfile, parseProfile, recordRun, upgradePool } from '../../src/meta/profile';
import { BASE_POOL } from '../../src/upgrades/catalog';

const summary = (over: Partial<RunSummary> = {}, totals: Partial<RunSummary['totals']> = {}): RunSummary => ({
  seed: 1, won: false, score: 1000, stage: 4, seconds: 200, loot: 50, paddle: 'prisma', ball: 'fotao', upgrades: [], bossesDefeated: [],
  totals: { bricks: 100, perfects: 5, paddleHits: 40, bestCombo: 6, livesLost: 3, shatters: 0, explosions: 0, chains: 0, thermals: 0, bosses: 0, ...totals }, ...over,
});
class Memory {
  data = new Map<string, string>();
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { this.data.set(k, v); }
}

describe('save', () => {
  it('round-trips', () => {
    const m = new Memory();
    const a = new ProfileStore(m);
    expect(a.status).toBe('new');
    recordRun(a.profile, summary({ bossesDefeated: ['prismarca'] }), 123);
    a.save();
    const b = new ProfileStore(m);
    expect(b.status).toBe('ok');
    expect(b.profile).toEqual(a.profile);
  });
  it('survives corrupt data and keeps a backup', () => {
    for (const bad of ['{oops', '[]', '42', 'null', '{"version":0}']) {
      const m = new Memory();
      m.setItem(SAVE_KEY, bad);
      const s = new ProfileStore(m);
      expect(s.status).toBe('corrupt');
      expect(s.profile).toEqual(defaultProfile());
      expect(m.getItem(`${SAVE_KEY}.backup`)).toBe(bad);
    }
  });
  it('does not misread saves from a newer version', () => {
    const m = new Memory();
    m.setItem(SAVE_KEY, JSON.stringify({ version: 99, shards: 5 }));
    expect(new ProfileStore(m).status).toBe('newer');
    expect(m.getItem(`${SAVE_KEY}.backup`)).toContain('99');
  });
  it('repairs invalid fields one by one', () => {
    const { profile, status } = parseProfile(JSON.stringify({
      version: 1, shards: -50, paddles: ['hack', 'forja', 'forja', 7], paddle: 'nope', ball: 'solar', stats: { runs: 'x', wins: null, bricks: 12 },
      best: [{ score: 9, paddle: '??' }, 'junk', null], settings: { quality: 'ultra', sound: 9, sensitivity: null },
    }));
    expect(status).toBe('repaired');
    expect(profile.shards).toBe(0);
    expect(profile.paddles).toEqual(['prisma', 'classica', 'forja']);
    expect([profile.paddle, profile.ball]).toEqual(['prisma', 'fotao']);
    expect([profile.stats.runs, profile.stats.bricks]).toEqual([0, 12]);
    expect(profile.best).toHaveLength(1);
    expect(profile.settings).toMatchObject({ quality: 'auto', sound: 1, sensitivity: 1.25 });
  });
  it('keeps working when storage is blocked', () => {
    const s = new ProfileStore({ getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } });
    s.save();
    expect(s.persistent).toBe(false);
    expect(s.profile.paddle).toBe('prisma');
  });
});

describe('progression', () => {
  it('pays loot plus achievements once, keeps the ten best runs', () => {
    const p = defaultProfile();
    const first = recordRun(p, summary(), 1);
    expect(first.achievements.map((a) => a.id)).toEqual(['first_run']);
    expect(p.shards).toBe(70);
    expect(recordRun(p, summary(), 2).shards).toBe(50);
    for (let i = 0; i < 15; i++) recordRun(p, summary({ score: i * 100 }), i);
    expect(p.best).toHaveLength(10);
    expect(p.best[0]!.score).toBe(1400);
  });
  it('bosses unlock their exclusive items once', () => {
    const p = defaultProfile();
    expect(recordRun(p, summary({ bossesDefeated: ['prismarca', 'leviata', 'helios'] }), 1).unlocked).toHaveLength(6);
    expect(p.paddles).toContain('nexus');
    expect(p.balls).toEqual(expect.arrayContaining(['abissal', 'solar']));
    expect(recordRun(p, summary({ bossesDefeated: ['prismarca'] }), 1).unlocked).toHaveLength(0);
  });
  it('the shop checks price, ownership and boss exclusives', () => {
    const p = defaultProfile();
    expect(buy(p, 'paddles', 'forja')).toBe(false);
    p.shards = 400;
    expect(buy(p, 'paddles', 'forja')).toBe(true);
    expect(buy(p, 'paddles', 'forja')).toBe(false);
    expect(buy(p, 'paddles', 'nexus')).toBe(false);
    expect(buy(p, 'upgrades', 'relic_sun')).toBe(false);
    expect(buy(p, 'upgrades', 'storm')).toBe(true);
    expect(p.shards).toBe(400 - 180 - 130);
    expect(upgradePool(p)).toHaveLength(BASE_POOL.length + 1);
  });
  it('every achievement can be earned', () => {
    const p = defaultProfile();
    p.stats.bricks = 5000;
    p.paddleWins = ['prisma', 'forja', 'glaciar'];
    const r = summary(
      { won: true, seconds: 500, bossesDefeated: ['prismarca', 'leviata', 'helios'], upgrades: [['spectrum', 1], ['wings', 3], ['fork', 2], ['orbit', 2]] },
      { bestCombo: 30, perfects: 50, thermals: 12, shatters: 70, livesLost: 0 },
    );
    expect(recordRun(p, r, 1).achievements).toHaveLength(ACHIEVEMENTS.length);
  });
});

describe('run checkpoint', () => {
  const config = { seed: 77, paddle: 'forja', ball: 'cometa', pool: BASE_POOL };
  /** Fast-forwards a run to its nth upgrade choice */
  const advance = (stages: number): Run => {
    const run = new Run(config);
    for (let i = 0; i < stages; i++) {
      run.completeStage();
      run.choose(run.offer[0]!.id);
    }
    return run;
  };
  it('restores the same stage, build and level', () => {
    const a = advance(5);
    Object.assign(a.world, { score: 4321, lives: 2, loot: 88, time: 300 });
    a.world.totals.bricks = 99;
    const m = new Memory();
    new CheckpointStore(m).set(a.checkpoint());
    const b = Run.restore(new CheckpointStore(m).current!);
    expect(b.checkpoint()).toEqual(a.checkpoint());
    expect(b.build.stats).toEqual(a.build.stats);
    expect(b.world.level).toEqual(a.world.level);
    expect(b.world.paddle.width).toBe(a.world.paddle.width);
  });
  it('restores a pending choice with the same three cards, boss relic included', () => {
    const a = advance(3);
    a.completeStage();
    const b = Run.restore(a.checkpoint());
    expect(b.state).toBe('choosing');
    expect(b.offer.map((o) => o.id)).toEqual(a.offer.map((o) => o.id));
    expect(b.offer.some((o) => o.id === 'relic_nexus')).toBe(true);
    b.choose(b.offer[0]!.id);
    expect(b.stage).toBe(4);
  });
  it('drops tampered or damaged checkpoints', () => {
    const good = { version: 1, run: advance(2).checkpoint() };
    expect(parseCheckpoint(JSON.stringify(good))).not.toBeNull();
    for (const bad of [{ stage: 99 }, { lives: 0 }, { upgrades: [['nope', 1]] }, { upgrades: [['wings', 40]] }, { totals: {} }, { config: null }, { score: null }]) {
      expect(parseCheckpoint(JSON.stringify({ ...good, run: { ...good.run, ...bad } }))).toBeNull();
    }
    for (const bad of ['', '{', 'null', '7']) expect(parseCheckpoint(bad)).toBeNull();
    const m = new Memory();
    m.setItem(RUN_KEY, 'garbage');
    expect(new CheckpointStore(m).current).toBeNull();
  });
});

import { RUN } from '../config/gameplay';
import { BOSS_INFO } from '../bosses';
import { TOTAL_STAGES, generateLevel, stageInfo } from '../levels/generator';
import { Build, offerUpgrades } from '../upgrades/Build';
import type { UpgradeDef } from '../upgrades/types';
import { World } from './World';

export interface RunConfig {
  seed: number;
  paddle: string;
  ball: string;
  /** Upgrade ids that may be offered */
  pool: readonly string[];
}
export interface RunSummary {
  seed: number;
  won: boolean;
  score: number;
  stage: number;
  seconds: number;
  loot: number;
  paddle: string;
  ball: string;
  upgrades: [string, number][];
  bossesDefeated: string[];
  totals: World['totals'];
}

/** Everything needed to rebuild a run at the start of a stage. Levels and offers come back from the seed. */
export interface RunCheckpoint {
  config: RunConfig;
  stage: number;
  /** The stage was already cleared and an upgrade is waiting to be picked */
  choosing: boolean;
  score: number;
  lives: number;
  loot: number;
  time: number;
  upgrades: [string, number][];
  bosses: string[];
  memory: string[];
  totals: World['totals'];
}

/** One playthrough: sequence of stages, upgrade choices and the build that dies with it. */
export class Run {
  readonly build: Build;
  readonly world: World;
  stage = 0;
  offer: UpgradeDef[] = [];
  readonly bossesDefeated: string[] = [];
  state: 'playing' | 'choosing' | 'won' | 'lost' = 'playing';

  constructor(readonly config: RunConfig) {
    this.build = new Build(config.paddle, config.ball);
    this.world = new World(this.build, config.seed, generateLevel(config.seed, 0));
  }

  /** Take it right after a stage starts or an offer appears, never in the middle of a level. */
  checkpoint(): RunCheckpoint {
    const w = this.world;
    return {
      config: { ...this.config, pool: [...this.config.pool] }, stage: this.stage, choosing: this.state === 'choosing', score: w.score, lives: w.lives,
      loot: w.loot, time: w.time, upgrades: [...this.build.stacks], bosses: [...this.bossesDefeated], memory: [...w.runMemory], totals: { ...w.totals },
    };
  }
  static restore(c: RunCheckpoint): Run {
    const run = new Run(c.config);
    const w = run.world;
    for (const [id, n] of c.upgrades) for (let i = 0; i < n; i++) run.build.add(id);
    Object.assign(w.totals, c.totals);
    Object.assign(w, { score: c.score, lives: c.lives, loot: c.loot, time: c.time });
    for (const m of c.memory) w.runMemory.add(m);
    run.bossesDefeated.push(...c.bosses);
    run.stage = c.stage;
    w.events.length = 0;
    w.loadLevel(generateLevel(c.config.seed, c.stage));
    if (c.choosing) {
      run.offer = run.makeOffer();
      run.state = 'choosing';
    }
    return run;
  }

  /** Call when the world reports `levelDone`. */
  completeStage(): void {
    if (this.world.boss) this.bossesDefeated.push(this.world.boss.info.id);
    if (this.stage + 1 >= TOTAL_STAGES) {
      this.state = 'won';
      return;
    }
    this.offer = this.makeOffer();
    if (this.offer.length) this.state = 'choosing';
    else this.next();
  }

  private makeOffer(): UpgradeDef[] {
    const { config, build, stage } = this;
    // Boss reward: its relic is always one of the three
    const relicId = this.world.boss ? BOSS_INFO.find((b) => b.id === this.world.boss!.info.id)?.relic : undefined;
    const base = offerUpgrades(build, config.pool.filter((id) => id !== relicId), config.seed, stage, RUN.choices);
    if (relicId && build.level(relicId) === 0) {
      const [relic] = offerUpgrades(build, [relicId], config.seed, stage, 1);
      if (relic) return [relic, ...base.slice(0, RUN.choices - 1)];
    }
    return base;
  }

  choose(id: string): void {
    if (this.state !== 'choosing' || !this.offer.some((o) => o.id === id)) throw new Error(`Not on offer: ${id}`);
    this.build.add(id);
    this.next();
  }

  private next(): void {
    this.offer = [];
    this.stage++;
    this.state = 'playing';
    this.world.loadLevel(generateLevel(this.config.seed, this.stage));
  }

  get biomeName(): string {
    return stageInfo(this.stage).biome.name;
  }

  summary(won: boolean): RunSummary {
    const w = this.world;
    return {
      seed: this.config.seed, won, score: Math.round(w.score), stage: this.stage + (won ? 1 : 0), seconds: Math.round(w.time), loot: w.loot,
      paddle: this.config.paddle, ball: this.config.ball, upgrades: [...this.build.stacks], bossesDefeated: [...this.bossesDefeated], totals: { ...w.totals },
    };
  }
}

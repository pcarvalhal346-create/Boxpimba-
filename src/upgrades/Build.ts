import { Rng } from '../utils/rng';
import { UPGRADES, upgradeById } from './catalog';
import { ballById, paddleById } from './loadout';
import { baseStats, elementsOf, type Stats } from './stats';
import { RARITIES, type Category, type Hooks, type UpgradeDef } from './types';

/** The player's build for one run: loadout plus upgrade stacks. Discarded when the run ends. */
export class Build {
  readonly stacks = new Map<string, number>();
  stats: Stats;

  constructor(readonly paddleId = 'prisma', readonly ballId = 'fotao') {
    this.stats = this.compute();
  }

  level(id: string): number {
    return this.stacks.get(id) ?? 0;
  }

  add(id: string): void {
    const def = upgradeById.get(id);
    if (!def) throw new Error(`Unknown upgrade: ${id}`);
    if (!this.available(def)) throw new Error(`Upgrade not available: ${id}`);
    this.stacks.set(id, this.level(id) + 1);
    this.stats = this.compute();
  }

  has(category: Category): boolean {
    for (const id of this.stacks.keys()) if (upgradeById.get(id)!.category === category) return true;
    return false;
  }

  available(def: UpgradeDef): boolean {
    if (this.level(def.id) >= def.max) return false;
    if (def.requires?.some((r) => this.level(r) === 0)) return false;
    if (def.requiresCategories?.some((c) => !this.has(c))) return false;
    if (def.needsElements?.some((e) => !elementsOf(this.stats).includes(e))) return false;
    return true;
  }

  /** Calls one hook on every owned upgrade that implements it, in catalogue order */
  each<K extends keyof Hooks>(name: K, call: (fn: NonNullable<Hooks[K]>, n: number) => void): void {
    if (!this.stacks.size) return;
    for (const def of UPGRADES) {
      const fn = def.hooks?.[name];
      if (!fn) continue;
      const n = this.stacks.get(def.id);
      if (n) call(fn as NonNullable<Hooks[K]>, n);
    }
  }

  private compute(): Stats {
    const s = baseStats();
    const paddle = paddleById(this.paddleId);
    s.zones = paddle.zones;
    paddle.apply(s);
    ballById(this.ballId).apply(s);
    for (const def of UPGRADES) {
      const n = this.stacks.get(def.id);
      if (n && def.apply) def.apply(s, n);
    }
    return s;
  }
}

/**
 * Draws distinct upgrades the build can take, weighted by rarity. Same seed, stage, pool and build
 * always give the same offer. Synergies whose conditions are met are favoured, so builds come together.
 */
export function offerUpgrades(build: Build, pool: readonly string[], seed: number, stage: number, count: number, reroll = 0): UpgradeDef[] {
  const rng = Rng.stream(seed, `offer:${stage}:${reroll}`);
  const options = UPGRADES.filter((u) => pool.includes(u.id) && build.available(u));
  const out: UpgradeDef[] = [];
  while (out.length < count && options.length) {
    const picked = rng.weighted(options, (u) => {
      const r = RARITIES[u.rarity];
      let w = Math.max(1, r.weight + r.weightPerStage * stage);
      // Rarity weight is shared by the options of that rarity, so pool size doesn't skew the odds
      w /= options.filter((o) => o.rarity === u.rarity).length;
      if (u.synergy) w *= 2;
      // Avoid three offers of the same colour
      if (out.some((o) => o.category === u.category)) w *= 0.35;
      return w;
    });
    out.push(picked);
    options.splice(options.indexOf(picked), 1);
  }
  return out;
}

import type { Ball } from '../entities/ball';
import type { Brick } from '../entities/brick';
import type { Element } from '../elements/elements';
import type { World } from '../gameplay/World';
import type { DamageCause } from '../gameplay/events';
import type { Stats } from './stats';

export type Category = 'fire' | 'ice' | 'energy' | 'paddle' | 'ball' | 'defense' | 'light';
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';

export const CATEGORY_NAMES: Readonly<Record<Category, string>> = {
  fire: 'Fogo', ice: 'Gelo', energy: 'Energia', paddle: 'Plataforma', ball: 'Bola', defense: 'Defesa', light: 'Luz',
};
export const RARITIES: Readonly<Record<Rarity, { name: string; weight: number; weightPerStage: number }>> = {
  common: { name: 'Comum', weight: 60, weightPerStage: -2 },
  rare: { name: 'Rara', weight: 28, weightPerStage: 0.5 },
  epic: { name: 'Épica', weight: 9, weightPerStage: 1.2 },
  legendary: { name: 'Lendária', weight: 2.5, weightPerStage: 0.6 },
};

export interface PaddleHitInfo {
  element: Element | null;
  perfect: boolean;
  offset: number;
}

/** Behaviour hooks. `n` is the number of stacks owned (always >= 1 when called). */
export interface Hooks {
  onLevelStart?(w: World, n: number): void;
  onPaddleHit?(w: World, ball: Ball, info: PaddleHitInfo, n: number): void;
  onWallHit?(w: World, ball: Ball, n: number): void;
  onBrickDestroyed?(w: World, brick: Brick, info: { cause: DamageCause; shattered: boolean; gen: number }, n: number): void;
  onBrickBurned?(w: World, brick: Brick, n: number): void;
  onExplosion?(w: World, x: number, y: number, info: { thermal: boolean; gen: number }, n: number): void;
  onChainEnd?(w: World, x: number, y: number, n: number): void;
  onElementSpent?(w: World, ball: Ball, element: Element, n: number): void;
  /** The ball hit a prism and its light came out as rays */
  onLightSplit?(w: World, ball: Ball, n: number): void;
  onBarrier?(w: World, ball: Ball, n: number): void;
  onBallLost?(w: World, n: number): void;
  /** Return true to cancel the end of the run */
  onLastLife?(w: World, n: number): boolean;
  onStep?(w: World, dt: number, n: number): void;
}

export interface UpgradeDef {
  readonly id: string;
  readonly name: string;
  readonly category: Category;
  readonly rarity: Rarity;
  readonly max: number;
  describe(next: number): string;
  /** All of these upgrades must be owned */
  readonly requires?: readonly string[];
  /** At least one upgrade from each of these categories must be owned */
  readonly requiresCategories?: readonly Category[];
  /** Elements the paddle must be able to produce for the upgrade to make sense */
  readonly needsElements?: readonly Element[];
  readonly synergy?: boolean;
  /** Not in the base pool: bought with shards (cost) or won from a boss */
  readonly unlock?: { cost?: number; boss?: string };
  apply?(s: Stats, n: number): void;
  readonly hooks?: Hooks;
}

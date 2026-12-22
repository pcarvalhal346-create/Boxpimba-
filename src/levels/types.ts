import type { Element } from '../elements/elements';
import type { BrickType } from '../entities/brick';

export type BiomeId = 'nexus' | 'abyss' | 'solar';

export interface BrickSpec {
  type: BrickType;
  col: number;
  row: number;
  bonusHp: number;
  /** Seals only */
  key?: Element;
}
export interface Vec { x: number; y: number }
export interface LevelSpec {
  name: string;
  biome: BiomeId;
  /** 0-based position in the run */
  stage: number;
  speed: number;
  bricks: BrickSpec[];
  /** Indestructible crystal pillars */
  pillars: (Vec & { r: number })[];
  portals: [Vec, Vec] | null;
  /** Small sun that bends and ignites passing balls */
  well: (Vec & { r: number }) | null;
  /** Strength of the sideways current, 0 = none */
  current: number;
  /** How many capsules fall in this level; 0 turns them off, bosses included */
  capsules: number;
  /** Prisms split the ball's light into the three elements */
  light?: boolean;
  boss: string | null;
  /** Shown to the player when the level starts */
  modifier: string | null;
}

import { cellX, cellY } from '../config/gameplay';
import type { Element } from '../elements/elements';
import type { PowerId } from '../config/powers';

export type BrickType =
  | 'shard' | 'prism' | 'bastion' | 'monolith' // the four base types
  | 'volatile' | 'living' | 'phase' | 'ember' | 'drifter' // specials
  | 'mirror' | 'seal'; // play with light

export interface BrickDef {
  readonly name: string;
  readonly hp: number;
  readonly score: number;
  /** Must be destroyed to finish the level */
  readonly required: boolean;
  /** Only a frozen brick of this type can be broken */
  readonly armored?: boolean;
  readonly special?: boolean;
}
export const BRICKS: Readonly<Record<BrickType, BrickDef>> = {
  shard: { name: 'Lasca', hp: 1, score: 10, required: true },
  prism: { name: 'Prisma', hp: 2, score: 25, required: true },
  bastion: { name: 'Bastião', hp: 3, score: 45, required: true },
  monolith: { name: 'Monólito', hp: 1, score: 120, required: false, armored: true },
  volatile: { name: 'Volátil', hp: 1, score: 30, required: true, special: true },
  living: { name: 'Gelo Vivo', hp: 3, score: 60, required: true, special: true },
  phase: { name: 'Fase', hp: 1, score: 40, required: true, special: true },
  ember: { name: 'Brasa', hp: 2, score: 50, required: true, special: true },
  drifter: { name: 'Sentinela', hp: 2, score: 70, required: true, special: true },
  mirror: { name: 'Espelho', hp: 1, score: 80, required: false, armored: true },
  seal: { name: 'Cristal-alvo', hp: 1, score: 200, required: false, armored: true },
};

export const SPECIAL = {
  volatileRadius: 1.25,
  livingRegen: 4.5,
  phaseSolid: 2.6,
  phaseGhost: 1.5,
  drifterSpeed: 1.5,
  emberFall: 4.6,
} as const;

export interface Brick {
  id: number;
  type: BrickType;
  x: number;
  y: number;
  row: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  frozen: number;
  /** Remaining burn ticks and time to the next one */
  burn: number;
  burnTimer: number;
  /** Phase bricks: true while intangible */
  ghost: boolean;
  timer: number;
  vx: number;
  /** Power it lets go when it breaks */
  capsule: PowerId | null;
  /** Seals: only a ray of this element opens it */
  key: Element | null;
}

export function makeBrick(id: number, type: BrickType, col: number, row: number, bonusHp = 0, key: Element | null = null): Brick {
  const hp = BRICKS[type].hp + bonusHp;
  return {
    id, type, x: cellX(col), y: cellY(row), row, hp, maxHp: hp, alive: true, frozen: 0, burn: 0, burnTimer: 0,
    ghost: false,
    // Column-based offset makes phase bricks ripple instead of blinking together
    timer: type === 'phase' ? SPECIAL.phaseSolid * (0.4 + 0.15 * ((col + row) % 5)) : SPECIAL.livingRegen,
    vx: type === 'drifter' ? SPECIAL.drifterSpeed * (col < 4 ? 1 : -1) : 0,
    capsule: null, key,
  };
}

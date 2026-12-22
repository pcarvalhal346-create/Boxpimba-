import { ELEMENTS } from '../elements/elements';
import type { Brick, BrickType } from '../entities/brick';
import type { BiomeId } from '../levels/types';

export interface QualityLevel {
  readonly id: 'high' | 'medium' | 'low';
  /** Upper bound for devicePixelRatio */
  readonly dpr: number;
  /** false = render straight to the screen */
  readonly post: boolean;
  readonly msaa: number;
  readonly distortion: boolean;
  /** Multiplier on particle and debris counts */
  readonly particles: number;
  readonly ambient: number;
  /** Size of the floor reflection relative to the screen; 0 = none */
  readonly reflection: number;
  /** Internal reflections traced in the glass; 0 = plain crystal. Needs `post`. */
  readonly glass: number;
}
export const QUALITY: Readonly<Record<QualityLevel['id'], QualityLevel>> = {
  high: { id: 'high', dpr: 2, post: true, msaa: 4, distortion: true, particles: 1, ambient: 90, reflection: 0.5, glass: 4 },
  medium: { id: 'medium', dpr: 1.5, post: true, msaa: 0, distortion: false, particles: 0.65, ambient: 50, reflection: 0.3, glass: 3 },
  low: { id: 'low', dpr: 1.25, post: false, msaa: 0, distortion: false, particles: 0.35, ambient: 0, reflection: 0, glass: 0 },
};
/** What automatic quality tries, in order. Glass is given up before resolution and light. */
export const AUTO_STEPS: readonly QualityLevel[] = [QUALITY.high, QUALITY.medium, { ...QUALITY.medium, glass: 0 }, QUALITY.low];

export interface BiomeLook {
  readonly index: number;
  readonly bricks: Readonly<Partial<Record<BrickType, number>>>;
  /** Procedural studio light reflected by every crystal */
  readonly envHigh: number;
  readonly envLow: number;
  readonly key: number;
  readonly floor: number;
  readonly line: number;
  readonly rail: number;
  readonly ambient: number;
  /** World units per second; positive rises */
  readonly ambientDrift: number;
}
/** Prisms split light, so they must be recognised at once: the same pink in every biome */
const COMMON: Partial<Record<BrickType, number>> = { prism: 0xe250b4, monolith: 0x343a52, mirror: 0xb4c0e4, seal: 0xffffff, volatile: 0xff2f4d, drifter: 0xb9e35a };
export const LOOKS: Readonly<Record<BiomeId, BiomeLook>> = {
  nexus: {
    index: 0,
    bricks: { ...COMMON, shard: 0x14a39a, bastion: 0xcfbd96, phase: 0x7dffc8, living: 0x8cf5ff, ember: 0xff6a2a },
    envHigh: 0x8fa8ff, envLow: 0x1a1038, key: 0xfff4ff, floor: 0x0a0b1c, line: 0x3a4a86, rail: 0x47558f, ambient: 0x9fb4ff, ambientDrift: 0.12,
  },
  abyss: {
    index: 1,
    bricks: { ...COMMON, shard: 0x2c63d8, bastion: 0xd9c48f, phase: 0x9ad0ff, living: 0x66ffd9, ember: 0xff6a2a },
    envHigh: 0x8fe4f2, envLow: 0x03202e, key: 0xeaffff, floor: 0x04131c, line: 0x1f5a6c, rail: 0x3b7688, ambient: 0xd8f6ff, ambientDrift: -0.45,
  },
  solar: {
    index: 2,
    // Gold, rose and ivory against a cold night: red and orange are left for what burns or explodes
    bricks: { ...COMMON, shard: 0xd3a416, bastion: 0xe4d9c6, phase: 0xf2f0a0, living: 0x8cf5ff, ember: 0xff4a12 },
    envHigh: 0xffe9cc, envLow: 0x121030, key: 0xfff6e6, floor: 0x0b0a1a, line: 0x4d456f, rail: 0x7d7079, ambient: 0xffd694, ambientDrift: 0.7,
  },
};
/** Seals wear the colour of the ray that opens them */
export const brickColor = (look: BiomeLook, b: Pick<Brick, 'type' | 'key'>): number => (b.key ? ELEMENTS[b.key].color : look.bricks[b.type]!);
/** Camera pitch: seen from the player's side of the table, enough to read volume without distorting aim */
export const CAMERA_TILT = (23 * Math.PI) / 180;
/** Reflections are stretched downwards: a true mirror image would hide almost entirely under each brick */
export const REFLECTION_DEPTH = 1.9;
export const BALL_Z = 0.26;

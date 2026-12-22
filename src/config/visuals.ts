import type { BrickType } from '../entities/brick';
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
}
export const QUALITY: Readonly<Record<QualityLevel['id'], QualityLevel>> = {
  high: { id: 'high', dpr: 2, post: true, msaa: 4, distortion: true, particles: 1, ambient: 90, reflection: 0.5 },
  medium: { id: 'medium', dpr: 1.5, post: true, msaa: 0, distortion: false, particles: 0.65, ambient: 50, reflection: 0.3 },
  low: { id: 'low', dpr: 1.25, post: false, msaa: 0, distortion: false, particles: 0.35, ambient: 0, reflection: 0 },
};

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
const COMMON: Partial<Record<BrickType, number>> = { monolith: 0x343a52, volatile: 0xff2f4d, drifter: 0xb9e35a };
export const LOOKS: Readonly<Record<BiomeId, BiomeLook>> = {
  nexus: {
    index: 0,
    bricks: { ...COMMON, shard: 0x14a39a, prism: 0xd9468f, bastion: 0xcfbd96, phase: 0x7dffc8, living: 0x8cf5ff, ember: 0xff6a2a },
    envHigh: 0x8fa8ff, envLow: 0x1a1038, key: 0xfff4ff, floor: 0x0a0b1c, line: 0x3a4a86, rail: 0x47558f, ambient: 0x9fb4ff, ambientDrift: 0.12,
  },
  abyss: {
    index: 1,
    bricks: { ...COMMON, shard: 0x2c63d8, prism: 0x46b4cf, bastion: 0x93bdd6, phase: 0x9ad0ff, living: 0x66ffd9, ember: 0xff6a2a },
    envHigh: 0x8fe4f2, envLow: 0x03202e, key: 0xeaffff, floor: 0x04131c, line: 0x1f5a6c, rail: 0x3b7688, ambient: 0xd8f6ff, ambientDrift: -0.45,
  },
  solar: {
    index: 2,
    bricks: { ...COMMON, shard: 0xcf8a2c, prism: 0xc2412f, bastion: 0xd8b271, phase: 0xffd36a, living: 0x8cf5ff, ember: 0xff4a12 },
    envHigh: 0xffc98a, envLow: 0x2a0d12, key: 0xfff3dc, floor: 0x160a0c, line: 0x71402a, rail: 0x86583a, ambient: 0xffa14a, ambientDrift: 0.7,
  },
};
/** Camera pitch: seen from the player's side of the table, enough to read volume without distorting aim */
export const CAMERA_TILT = (23 * Math.PI) / 180;
/** Reflections are stretched downwards: a true mirror image would hide almost entirely under each brick */
export const REFLECTION_DEPTH = 1.9;
export const BALL_Z = 0.26;

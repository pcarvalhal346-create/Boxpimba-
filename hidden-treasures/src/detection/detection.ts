import { clamp } from '../core/math';
import type { Buried } from '../treasures/spawner';

export interface DetectorStats {
  range: number;
  gain: number;
  noise: number;
  maxDepth: number;
}
export interface Reading {
  /** 0..1, already includes a little instrument noise */
  strength: number;
  target: Buried | null;
}

/** clean response of one object to a coil at (x, z) */
export function response(b: Buried, x: number, z: number, s: DetectorStats): number {
  const d = Math.hypot(b.x - x, b.z - z);
  if (d >= s.range || b.depth > s.maxDepth * 1.15) return 0;
  const k = b.depth / s.maxDepth;
  // objects past the rated depth fade out instead of vanishing abruptly
  const depthLoss = k <= 1 ? 1 - 0.6 * k * k : 0.4 * (1 - (k - 1) / 0.15);
  const near = 1 - d / s.range;
  // `gain` is literal: halfway to the edge of the range the signal is that many times stronger
  return clamp(near ** (1.7 - Math.log2(s.gain)) * depthLoss, 0, 1);
}

/** strongest target under the coil. `jitter` in -1..1 is supplied by the caller, so this stays testable */
export function read(list: readonly Buried[], x: number, z: number, s: DetectorStats, jitter = 0): Reading {
  let best = 0;
  let target: Buried | null = null;
  for (const b of list) {
    const r = response(b, x, z, s);
    if (r > best) {
      best = r;
      target = b;
    }
  }
  if (best < 0.045) return { strength: 0, target: null };
  return { strength: clamp(best * (1 + jitter * s.noise), 0, 1), target };
}

/**
 * How centred the coil is, 0..1, whatever the depth. A deep object is faint even from straight above,
 * so judging by strength alone would never tell the player that this is the spot.
 */
export function centred(r: Reading, s: DetectorStats): number {
  return r.target ? clamp(r.strength / response(r.target, r.target.x, r.target.z, s), 0, 1) : 0;
}

/** seconds between two beeps: slow ticks far away, about seven a second right on top */
export const beepInterval = (strength: number): number => 0.14 + 0.98 * (1 - strength) ** 2.1;

/** the depth readout is deliberately rough: 5 cm steps plus an error that better filters shrink */
export function depthEstimate(b: Buried, noise: number): number {
  const wobble = Math.sin(b.uid * 12.9898) * noise * 1.2;
  return Math.max(5, Math.round((b.depth * (1 + wobble) * 100) / 5) * 5);
}

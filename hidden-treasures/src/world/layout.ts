/**
 * The shape of the coast, with no rendering in it: heights, trails and zones.
 * x runs along the shore, -z points out to sea, +z inland. Sea level is y = 0.
 */
import { clamp, fbm, lerp, noise, smoothstep } from '../core/math';

export const CABIN: Readonly<Record<'x' | 'z' | 'w' | 'd' | 'floor' | 'ground', number>> = { x: -14, z: 36, w: 8, d: 6.6, floor: 4.72, ground: 4.35 };
export const RUINS = { x: 84, z: -30 } as const;
export const LIGHTHOUSE = { x: 99, z: -47 } as const;
export const BOUNDS = { minX: -108, maxX: 106, maxZ: 96 } as const;
export const START = { x: -10, z: 21, yaw: 0.06 } as const;

type P = readonly [number, number];
export const TRAILS: readonly (readonly P[])[] = [
  [[-14, 31], [-12, 20], [-5, 9], [-7, -5], [-2, -21]],
  [[-12, 20], [14, 27], [40, 19], [62, 5], [78, -14], [83, -26]],
  [[-14, 29], [-32, 31], [-54, 42], [-76, 58]],
];
/** boardwalk section of the first trail, across the dunes */
export const BOARDWALK: readonly P[] = [[-12, 20], [-5, 9], [-7, -5]];

export function trailDistance(x: number, z: number): number {
  let best = 1e9;
  for (const t of TRAILS)
    for (let i = 0; i < t.length - 1; i++) {
      const [ax, az] = t[i]!,
        [bx, bz] = t[i + 1]!;
      const dx = bx - ax,
        dz = bz - az;
      const k = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
      best = Math.min(best, Math.hypot(x - ax - dx * k, z - az - dz * k));
    }
  return best;
}

/** distance inland from the waterline, following the curve of the bay */
export function inland(x: number, z: number): number {
  return z + 42 + 8 * Math.sin(x * 0.028 + 0.6) + 3 * Math.sin(x * 0.071);
}

export function headland(x: number, z: number): number {
  const edge = 3.2 * noise(x * 0.11, z * 0.11);
  return smoothstep(52, 84, x) * smoothstep(-65, -58, z + edge) * (1 - smoothstep(111, 119, x + edge)) * (1 - smoothstep(0, 45, z));
}

/** continuous height; the game itself samples the triangulated version in Terrain */
export function rawHeight(x: number, z: number): number {
  const d = inland(x, z);
  const trail = trailDistance(x, z);
  let h: number;
  if (d < 0) h = Math.max(-7, d * 0.075);
  else if (d < 36) h = d * 0.05;
  else if (d < 68) h = 1.8 + ((d - 36) / 32) * 2.4;
  else h = 4.2 + Math.min(5, (d - 68) * 0.04);

  const band = smoothstep(24, 40, d) * (1 - smoothstep(60, 74, d));
  const ridge = 1 - Math.abs(noise(x * 0.05 + 3, z * 0.075));
  h += band * 3.4 * ridge ** 2 * smoothstep(1.2, 9, trail);
  h += smoothstep(66, 92, d) * 2.4 * fbm(x * 0.03, z * 0.03, 3);
  h += smoothstep(1, 8, d) * 0.16 * noise(x * 0.33, z * 0.33);
  // hills that close the view inland
  h += smoothstep(20, 60, d) * smoothstep(98, 165, Math.max(Math.abs(x), z)) * (9 + 6 * noise(x * 0.03, z * 0.03));

  const hl = headland(x, z);
  if (hl > 0) h = lerp(h, 9.6 + 1.3 * noise(x * 0.07, z * 0.07) * smoothstep(1, 6, trail), hl);

  const flat = (cx: number, cz: number, y: number, r0: number, r1: number): void => {
    h = lerp(h, y, 1 - smoothstep(r0, r1, Math.hypot(x - cx, z - cz)));
  };
  flat(CABIN.x, CABIN.z, CABIN.ground, 7.5, 17);
  flat(RUINS.x, RUINS.z, 9.8, 8, 16);
  flat(LIGHTHOUSE.x, LIGHTHOUSE.z, 9.8, 4, 9);
  return h;
}

export type ZoneId = 'mare' | 'praia' | 'dunas' | 'prado' | 'pinhal' | 'promontorio' | 'ruinas';
export interface Zone {
  id: ZoneId;
  name: string;
  hint: string;
  /** how many objects are buried here when the zone is full */
  density: number;
  /** odds per rarity: comum, incomum, raro, épico, lendário, mítico */
  odds: readonly number[];
}
export const ZONES: Record<ZoneId, Zone> = {
  mare: { id: 'mare', name: 'Linha de Maré', hint: 'O mar traz e leva: muita coisa miúda.', density: 20, odds: [62, 27, 9, 2, 0, 0] },
  praia: { id: 'praia', name: 'Praia da Vela Mansa', hint: 'Objetos perdidos por quem cá veio a banhos.', density: 34, odds: [58, 30, 10, 2, 0, 0] },
  dunas: { id: 'dunas', name: 'Dunas do Estorno', hint: 'A areia guarda bem o que engole.', density: 24, odds: [40, 34, 18, 7, 1, 0] },
  prado: { id: 'prado', name: 'Prado dos Tojos', hint: 'Terra de lavoura e de velhas romarias.', density: 20, odds: [38, 34, 20, 7, 1, 0] },
  pinhal: { id: 'pinhal', name: 'Pinhal Velho', hint: 'Por aqui passava a estrada real.', density: 14, odds: [24, 34, 26, 12, 3.5, 0.5] },
  promontorio: { id: 'promontorio', name: 'Promontório do Farol', hint: 'Faroleiros, vigias e naufrágios.', density: 12, odds: [18, 32, 30, 15, 4, 1] },
  ruinas: { id: 'ruinas', name: 'Ruínas da Atalaia', hint: 'O lugar mais antigo da costa.', density: 11, odds: [6, 20, 34, 26, 11, 3] },
};

export function zoneAt(x: number, z: number): Zone {
  if (Math.hypot(x - RUINS.x, z - RUINS.z) < 15) return ZONES.ruinas;
  const d = inland(x, z);
  if (headland(x, z) > 0.45) return ZONES.promontorio;
  if (d < 9) return ZONES.mare;
  if (d < 34) return ZONES.praia;
  if (d < 68) return ZONES.dunas;
  return x < -34 ? ZONES.pinhal : ZONES.prado;
}

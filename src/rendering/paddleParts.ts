import { ELEMENTS } from '../elements/elements';

/** blade: fins, spikes, feathers. barrel: cannons, emitters. gem: cores, beads, lenses. */
export type PartShape = 'blade' | 'barrel' | 'gem';
export interface Part {
  readonly key: string;
  readonly shape: PartShape;
  /** Position relative to the paddle; x is a fraction of its half width */
  readonly u: number;
  readonly y: number;
  readonly z: number;
  readonly sx: number;
  readonly sy: number;
  readonly spin: number;
  readonly color: number;
  readonly glow: number;
  /** barrel: kicks when firing. orbit: circles its mount. breathe: slow swell */
  readonly motion?: 'recoil' | 'orbit' | 'breathe';
}
type Make = (n: number) => Omit<Part, 'key'>[];

const ICE = ELEMENTS.ice.color;
const FIRE = ELEMENTS.fire.color;
const ENERGY = ELEMENTS.energy.color;
const STEEL = 0x8d9ad0;
const PEARL = 0xe6ebff;
const GOLD = 0xf2c14e;
const MINT = 0x5de0b4;
const PINK = 0xe250b4;

const both = (u: number, p: Omit<Part, 'u' | 'key'>): Omit<Part, 'key'>[] => [{ ...p, u: -u, spin: -p.spin }, { ...p, u }];
/** A row of spikes under the hull. Everything hangs below the hitting surface, so the hitbox stays honest. */
const spikes = (u: number, color: number, base = 0.3): Make => (n) =>
  both(u, { shape: 'blade', y: -0.33, z: 0.06, sx: 0.11 + n * 0.015, sy: base + n * 0.09, spin: Math.PI + u * 0.42, color, glow: 0.35 });
const gem = (u: number, y: number, size: number, color: number, glow: number, motion: Part['motion'] = 'breathe'): Omit<Part, 'key'> =>
  ({ shape: 'gem', u, y, z: 0.2, sx: size, sy: size, spin: 0, color, glow, motion });

/** What each upgrade adds to the paddle. Anything missing here simply isn't shown. */
export const PADDLE_PARTS: Readonly<Record<string, Make>> = {
  // Ice grows from the outer edge
  deep_frost: spikes(0.86, ICE), splinters: spikes(0.74, ICE, 0.22), blizzard: spikes(0.95, ICE, 0.2),
  absolute_zero: () => both(0.8, { shape: 'blade', y: -0.38, z: 0.12, sx: 0.2, sy: 0.62, spin: Math.PI + 0.55, color: 0xbfeaff, glow: 0.7 }),
  // Fire burns in the middle, like an engine
  embers: spikes(0.14, FIRE), chain_reaction: spikes(0.26, FIRE, 0.22), sunburst: spikes(0.05, FIRE, 0.3),
  meteor: () => [{ shape: 'blade', u: 0, y: -0.42, z: 0.12, sx: 0.24, sy: 0.62, spin: Math.PI, color: 0xffb04a, glow: 0.8, motion: 'breathe' }],
  // Energy runs between the two
  fork: spikes(0.5, ENERGY), capacitor: () => both(0.4, { ...gem(0, -0.36, 0.1, ENERGY, 0.9), spin: 0 }), arc: spikes(0.6, ENERGY, 0.2),
  storm: () => both(0.52, { ...gem(0, -0.46, 0.11, 0xc9a8ff, 1.1), spin: 0 }),
  // Synergies carry the colours of both parents
  superconductor: () => [gem(-0.66, -0.42, 0.11, ICE, 1), gem(0.66, -0.42, 0.11, ENERGY, 1)],
  geyser: () => [gem(-0.2, -0.45, 0.11, ICE, 1), gem(0.2, -0.45, 0.11, FIRE, 1)],
  plasma: () => [gem(-0.33, -0.48, 0.11, FIRE, 1), gem(0.33, -0.48, 0.11, ENERGY, 1)],
  // Paddle
  wings: (n) => Array.from({ length: n }, (_, i) =>
    both(0.98, { shape: 'blade', y: -0.12 - i * 0.12, z: 0.1 - i * 0.03, sx: 0.13, sy: 0.55 - i * 0.09, spin: Math.PI * 0.62 + i * 0.22, color: PEARL, glow: 0.12 })).flat(),
  cannons: (n) => both(0.97, { shape: 'barrel', y: 0.06, z: 0.24, sx: 0.1 + n * 0.02, sy: 0.24 + n * 0.05, spin: 0, color: STEEL, glow: 0.1, motion: 'recoil' }),
  magnet: () => both(0.36, { shape: 'barrel', y: -0.33, z: 0.1, sx: 0.12, sy: 0.2, spin: 0.35, color: 0xff6f8f, glow: 0.4 }),
  spectrum: () => [{ ...gem(0, -0.36, 0.19, 0xffffff, 1) }],
  echo: () => both(0.7, { ...gem(0, -0.3, 0.08, PEARL, 0.7, 'orbit'), spin: 0 }),
  // Ball: satellites in orbit under the hull
  twin: (n) => Array.from({ length: n * 2 }, (_, i) => gem((i % 2 ? 1 : -1) * (0.1 + 0.12 * Math.floor(i / 2)), -0.6, 0.07, MINT, 1, 'orbit')),
  pierce: () => [{ shape: 'blade', u: 0, y: -0.3, z: 0.24, sx: 0.12, sy: 0.3, spin: Math.PI, color: MINT, glow: 0.6 }],
  fission: () => both(0.18, { ...gem(0, -0.58, 0.06, MINT, 1, 'orbit'), spin: 0 }), orbit: () => [gem(0, -0.62, 0.075, MINT, 1, 'orbit')],
  ricochet: () => both(0.9, { ...gem(0, -0.28, 0.07, MINT, 0.9), spin: 0 }),
  // Defence: gold plating low on the hull
  light_net: (n) => both(0.45, { shape: 'barrel', y: -0.3, z: 0.02, sx: 0.1 + n * 0.03, sy: 0.1, spin: Math.PI / 2, color: GOLD, glow: 0.25 }),
  mirror: () => both(0.55, { shape: 'barrel', y: -0.4, z: 0, sx: 0.08, sy: 0.12, spin: Math.PI / 2, color: 0xfff0c0, glow: 0.5 }),
  phoenix: () => [...both(0.3, { shape: 'blade', y: -0.44, z: 0, sx: 0.12, sy: 0.55, spin: Math.PI + 0.5, color: GOLD, glow: 0.6 }), ...both(0.12, { shape: 'blade', y: -0.48, z: 0, sx: 0.12, sy: 0.62, spin: Math.PI + 0.16, color: 0xff9a40, glow: 0.6 })],
  time_lens: () => both(0.6, { ...gem(0, -0.34, 0.1, GOLD, 0.7), spin: 0 }), harvest: () => [gem(0, -0.5, 0.09, GOLD, 0.9)],
  // Light: pink lenses on the flanks
  lens: (n) => both(0.68, { ...gem(0, -0.4, 0.08 + n * 0.02, PINK, 0.8), spin: 0 }), light_feedback: () => both(0.46, { ...gem(0, -0.54, 0.07, PINK, 1, 'orbit'), spin: 0 }),
  white_ray: () => [{ shape: 'blade', u: 0, y: -0.36, z: 0.18, sx: 0.09, sy: 0.5, spin: Math.PI, color: 0xffffff, glow: 0.9 }],
  light_hall: (n) => both(0.92, { shape: 'barrel', y: -0.4, z: 0.02, sx: 0.07, sy: 0.12 + n * 0.05, spin: 0.5, color: 0xf6d5ec, glow: 0.4 }),
  rainbow: () => [ICE, FIRE, ENERGY].map((c, i) => ({ ...gem((i - 1) * 0.12, -0.62, 0.1, c, 1.2) })),
  // Relics: one large stone each
  relic_nexus: () => [gem(0, -0.32, 0.17, 0xc9b8ff, 1.2)], relic_abyss: () => both(0.84, { ...gem(0, -0.36, 0.14, 0x7dffe0, 1.2), spin: 0 }), relic_sun: () => both(0.24, { ...gem(0, -0.36, 0.14, 0xffb03a, 1.3), spin: 0 }),
};

/** Every part owned, with a key that changes when its upgrade gains a level so the growth can be animated */
export function partsFor(stacks: ReadonlyMap<string, number>): Part[] {
  return [...stacks].flatMap(([id, n]) => (PADDLE_PARTS[id]?.(n) ?? []).map((p, i) => ({ ...p, key: `${id}:${n}:${i}` })));
}

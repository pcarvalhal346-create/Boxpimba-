import { BALL, PADDLE, RULES } from '../config/gameplay';
import { ELEMENTS, ELEMENT_IDS, type Element } from '../elements/elements';

/** Everything a build can change. Rebuilt from scratch whenever the build changes, so nothing leaks between runs. */
export interface Stats {
  paddleWidth: number;
  zones: readonly Element[];
  perfectWindow: number;
  perfectCharges: number;
  magnet: boolean;
  ballRadius: number;
  speedMul: number;
  damage: number;
  pierce: number;
  homing: number;
  /** Extra balls served with the first one */
  extraBalls: number;
  charges: Record<Element, number>;
  ice: { duration: number; reach: number; permanent: boolean; wholeRow: boolean };
  fire: { radius: number; damage: number; thermalRadius: number; thermalDamage: number; cross: boolean };
  energy: { jumps: number; range: number; forks: number; damage: number; surge: boolean; freeThroughIce: boolean };
  /** Rays that leave a prism. fourth: a white one joins. pass: ordinary bricks each ray goes through. walls: bounces off the arena. full: rays do everything a charged ball does. */
  light: { fourth: boolean; pass: number; walls: number; full: boolean };
  barriers: number;
  /** Ball time dilation near the paddle, 0..1 */
  slowZone: number;
}

/** Elements a paddle can put on the ball. One without zones gets them from capsules, so any of the three. */
export const elementsOf = (s: Stats): readonly Element[] => (s.zones.length ? s.zones : ELEMENT_IDS);

export const baseStats = (): Stats => ({
  paddleWidth: PADDLE.width,
  zones: ['ice', 'fire', 'energy'],
  perfectWindow: RULES.perfectWindow,
  perfectCharges: RULES.perfectCharges,
  magnet: false,
  ballRadius: BALL.radius,
  speedMul: 1,
  damage: 1,
  pierce: 0,
  homing: 0,
  extraBalls: 0,
  charges: { ice: ELEMENTS.ice.charges, fire: ELEMENTS.fire.charges, energy: ELEMENTS.energy.charges },
  ice: { duration: 7, reach: 1, permanent: false, wholeRow: false },
  fire: { radius: 1.25, damage: 1, thermalRadius: 1.9, thermalDamage: 2, cross: false },
  energy: { jumps: 3, range: 2.7, forks: 1, damage: 1, surge: false, freeThroughIce: false },
  light: { fourth: false, pass: 0, walls: 0, full: false },
  barriers: 0,
  slowZone: 0,
});

import type { Element } from '../elements/elements';

export interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  radius: number;
  /** Radius without temporary powers */
  baseRadius: number;
  element: Element | null;
  /** Last element carried; used by effects that re-ignite the ball */
  lastElement: Element | null;
  charges: number;
  /** All three elements trigger at once */
  spectrum: boolean;
  /** Bonus damage for the next strike */
  power: number;
  /** Bricks it may still destroy without bouncing */
  pierce: number;
  /** Seconds left for temporary balls; Infinity for real ones */
  ttl: number;
  /** Resting on the paddle at `offset`; `holdTimer` auto-releases (Infinity = wait for the player) */
  held: boolean;
  offset: number;
  holdTimer: number;
  portalCooldown: number;
  idleBounces: number;
  neutralTime: number;
  lastHitId: number;
  lastHitTime: number;
}
export function makeBall(id: number, radius: number, speed: number): Ball {
  return {
    id, x: 0, y: 0, vx: 0, vy: 0, speed, radius, baseRadius: radius, element: null, lastElement: null, charges: 0, spectrum: false,
    power: 0, pierce: 0, ttl: Infinity, held: false, offset: 0, holdTimer: Infinity, portalCooldown: 0,
    idleBounces: 0, neutralTime: 0, lastHitId: -1, lastHitTime: -1,
  };
}

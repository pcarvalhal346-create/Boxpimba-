import type { Element } from '../elements/elements';
import type { PowerId } from '../config/powers';
import type { Brick } from '../entities/brick';

/** Where light would go if the ball kept its course. A picture for the player: computing it changes nothing. */
export interface LightAim {
  /** The ball's way to the prism, from where the player can still change it */
  path: [number, number][];
  rays: LightRay[];
  /** Seals that would open */
  opens: Brick[];
  /** The shot has not left the paddle yet */
  pending: boolean;
}

/** light: a ray touching a boss */
export type DamageCause = 'ball' | 'light' | 'explosion' | 'chain' | 'burn' | 'projectile';

/** `element` null = white light */
export interface LightRay { element: Element | null; points: [number, number][]; mirrored: boolean }

/** One-way messages from the simulation to rendering, audio, haptics and UI. */
export type GameEvent =
  | { type: 'launch'; x: number; y: number }
  | { type: 'wallHit'; x: number; y: number; nx: number; ny: number }
  | { type: 'obstacleHit'; x: number; y: number; index: number }
  | { type: 'portal'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'paddleHit'; x: number; y: number; element: Element | null; perfect: boolean; zone: number }
  | { type: 'brickHit'; brick: Brick; cause: DamageCause; element: Element | null }
  | { type: 'brickBlocked'; brick: Brick; x: number; y: number }
  | { type: 'brickDestroyed'; brick: Brick; cause: DamageCause; element: Element | null; shattered: boolean; points: number }
  /** Appeared in the middle of a level */
  | { type: 'brickSpawned'; brick: Brick }
  | { type: 'freeze'; brick: Brick }
  | { type: 'explosion'; x: number; y: number; radius: number; thermal: boolean; cross: boolean }
  | { type: 'chain'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'elementSpent'; x: number; y: number }
  | { type: 'ballSpawn'; x: number; y: number }
  | { type: 'ballLost'; x: number; last: boolean }
  | { type: 'barrier'; x: number }
  | { type: 'lifeLost'; lives: number }
  | { type: 'lifeGained'; lives: number }
  | { type: 'revive' }
  | { type: 'shardFired'; x: number; y: number }
  | { type: 'upgradeProc'; id: string; x: number; y: number }
  | { type: 'capsuleDropped'; id: PowerId; x: number; y: number }
  | { type: 'powerUp'; id: PowerId; x: number; y: number }
  | { type: 'powerEnded'; id: PowerId }
  | { type: 'laserCut'; x: number; y: number }
  | { type: 'missileFired'; x: number; y: number }
  | { type: 'holeOpened'; x: number; y: number }
  | { type: 'holeBurst'; x: number; y: number }
  /** The light bends at every prism and bounces off every mirror on the way */
  | { type: 'lightSplit'; x: number; y: number; rays: LightRay[] }
  | { type: 'sealOpened'; x: number; y: number; element: Element }
  | { type: 'telegraph'; x: number; duration: number }
  | { type: 'beam'; x: number; width: number }
  | { type: 'zoneDisabled'; zone: number; x: number }
  | { type: 'hazardGone'; x: number; y: number }
  | { type: 'bossHit'; x: number; y: number; weak: boolean; amount: number; element: Element | null }
  | { type: 'bossPhase'; phase: number; x: number; y: number }
  | { type: 'bossPartBroken'; x: number; y: number }
  | { type: 'bossIntro'; name: string; title: string }
  | { type: 'bossDefeated'; id: string; x: number; y: number }
  | { type: 'levelStarted'; name: string }
  | { type: 'levelCleared' }
  | { type: 'levelDone' }
  | { type: 'runOver' };

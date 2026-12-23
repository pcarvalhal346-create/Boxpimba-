/** Gameplay tuning. World units; origin is the arena centre, +y points away from the player. */
export const ARENA = { left: -4.5, right: 4.5, top: 7.4, bottom: -7.6 } as const;

export const GRID = {
  cols: 8,
  rows: 10,
  cellW: 1.08,
  cellH: 0.6,
  brickW: 0.98,
  brickH: 0.5,
  topY: 6.3,
} as const;
export const cellX = (col: number): number => (col - (GRID.cols - 1) / 2) * GRID.cellW;
export const cellY = (row: number): number => GRID.topY - row * GRID.cellH;

export const PADDLE = {
  width: 2.6,
  height: 0.38,
  y: -5.9,
  /** High on purpose: the paddle must feel glued to the finger */
  maxSpeed: 90,
  zoneDisable: 3.5,
} as const;

export const BALL = {
  radius: 0.17,
  baseSpeed: 8.2,
  speedPerStage: 0.32,
  speedPerPaddleHit: 0.07,
  maxSpeed: 13.5,
  /** Deflection from vertical at the very edge of the paddle */
  maxBounceAngle: (60 * Math.PI) / 180,
  /** Minimum |vy| as a fraction of speed: rules out endless horizontal rallies */
  minVertical: 0.26,
  launchAngle: 0.28,
  /** Bounces without touching paddle or damaging anything before the path is nudged */
  stallBounces: 14,
  stallNudge: 0.16,
  max: 10,
} as const;

export const RULES = {
  lives: 3,
  maxLives: 5,
  comboStep: 0.1,
  clearDelay: 1.3,
  /** Fraction of a zone's half-width, around its centre, that counts as a perfect bounce */
  perfectWindow: 0.34,
  perfectCharges: 1,
  perfectPower: 1,
  /** Seconds without damage, with few targets left, before the ball starts seeking them */
  assistDelay: 7,
  assistTargets: 4,
  assistTurn: 1.3,
} as const;

/** What happens when the ball hits a prism in levels with `light` */
export const LIGHT = {
  /** Angle between neighbouring rays */
  spread: 0.4,
  /** Extra turn at each further prism */
  bend: 0.22,
  /** Prisms one ray may cross */
  maxCrossings: 3,
  /** Mirrors one ray may bounce off */
  maxMirrors: 5,
  /** How wide of a seal a ray of its colour may pass and still open it */
  sealReach: 0.25,
  /** Fragments inside a seal */
  sealLoot: 3,
  /** The preview follows the ball for aimSteps * aimStep seconds */
  aimStep: 1 / 60,
  aimSteps: 150,
  /** Boss fights: seconds before the first pair of prisms, and between the last one breaking and the next pair */
  bossFirst: 3,
  bossEvery: 8,
  /** Below every boss part, so the ball meets a prism first and only light goes on */
  bossRow: 11,
  /** Most charges light can put on a ball */
  maxCharges: 5,
} as const;

export const RUN = { stagesPerBiome: 4, choices: 3 } as const;

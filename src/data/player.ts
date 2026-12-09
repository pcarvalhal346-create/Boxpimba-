/** Player tuning (CLAUDE.md VI.1 / VI.2). Frames at 60 Hz. */
export const PLAYER = {
  maxHealth: 100,
  maxStamina: 20,
  /** stamina needed to stop being exhausted */
  exhaustedRecoverTo: 6,
  staminaRegenFrames: 60,
  maxStars: 3,
  inputBufferFrames: 6,
  /** two block presses within this window = duck */
  duckDoubleTapFrames: 12,

  jab: { antic: 4, active: 2, recovery: 10, damage: 3, alternateBonus: 2 },
  body: { antic: 6, active: 2, recovery: 12, damage: 3 },
  upper: { antic: 14, active: 3, recovery: 26, damage: [0, 12, 22, 35] as const },
  dodge: { antic: 3, active: 18, recovery: 8 },
  block: { antic: 2, recovery: 4 },
  duck: { antic: 3, active: 20, recovery: 10 },
  blockedPunchExtraRecovery: 8,
  counterMultiplier: 1.5,
  hurtFrames: 22,

  stamina: { punchBlocked: 1, punchWhiffed: 1, hitTaken: 3, blockedHit: 1 },

  /** taps needed to get up after knockdown #1, #2, #3 */
  getUpTaps: [14, 20, 28],
  /** anti-mashing: N blocked punches inside window => opponent punish attack */
  mash: { count: 3, window: 90 },

  score: { hit: 10, counter: 30, star: 20, upperPerStar: 50, knockdown: 100, knockedDown: -50 },
} as const;

/** Round / match rules (CLAUDE.md VI.5). */
export const RULES = {
  rounds: 3,
  /** displayed round clock in seconds */
  roundClockSeconds: 180,
  /** displayed clock runs this many times faster than real time */
  clockSpeed: 2,
  countIntervalFrames: 45,
  tkoKnockdownsPerRound: 3,
  betweenRoundsFrames: 480,
  betweenRoundsMinFrames: 45,
  /** player regains this fraction of lost health between rounds */
  playerRegenBetweenRounds: 0.2,
  /** coach "Incentivo", once per fight */
  incentiveHealth: 40,
  introFrames: 150,
  roundEndFrames: 120,
  knockdownFreezeFrames: 40,
  koCelebrationFrames: 150,
} as const;

/** Hitstop per event (CLAUDE.md VI.6). Pure simulation — identical on every quality level. */
export const HITSTOP = { jab: 3, body: 4, counter: 6, upper: 10, playerHit: 5, block: 2, knockdown: 18 } as const;

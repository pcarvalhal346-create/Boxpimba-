/** Data contracts for fighters (CLAUDE.md VI.4 / VII.1). All times in 60 Hz simulation frames. */

export type Zone = 'head' | 'body';
export type AvoidAction = 'dodgeLeft' | 'dodgeRight' | 'block' | 'duck';
export type PunchKind = 'jabL' | 'jabR' | 'bodyL' | 'bodyR' | 'upper';

export interface OpponentAttack {
  id: string;
  /** animation keys in the fighter atlas */
  tellAnim: string;
  anim: string;
  tell: { frames: number; sfx?: string; flash?: 'red' | 'white' | 'gold'; fake?: boolean };
  active: number;
  recovery: number;
  target: 'high' | 'mid' | 'low';
  damage: number;
  chipOnBlock: number;
  avoid: AvoidAction[];
  guardBreak?: boolean;
  knockdownOnHit?: boolean;
  /** frames (relative to the start of the tell) during which a player punch interrupts the attack */
  counterWindow?: { from: number; to: number; zones: Zone[]; starReward?: boolean; instantKnockdown?: boolean };
  /** frames the opponent stays open after the attack is avoided */
  punishWindow: number;
}

export type PatternStep =
  | { kind: 'wait'; min: number; max: number }
  | { kind: 'attack'; id: string }
  | { kind: 'taunt'; frames: number }
  | { kind: 'open'; frames: number };

export interface Pattern {
  weight: number;
  steps: PatternStep[];
}

export interface Phase {
  id: string;
  /** enters when health% <= healthBelow (100 = always) and round >= minRound */
  healthBelow: number;
  minRound: number;
  /** tell length multiplier (<1 = faster) */
  tellScale: number;
  patterns: Pattern[];
  /** palette tint while in this phase (render only) */
  tint?: 'angry';
}

export interface InstantKO {
  id: string;
  description: string;
  /** opponent state in which it triggers */
  when: 'taunting' | 'counter';
  attackId?: string;
  punch: PunchKind | 'anyBody' | 'anyHead' | 'upper';
}

export interface FighterData {
  id: string;
  name: string;
  nickname: string;
  origin: string;
  age: number;
  weightKg: number;
  record: { w: number; l: number; ko: number };
  circuit: 'menor' | 'maior' | 'mundial' | 'final';
  maxHealth: number;
  /** fraction of lost health regained between rounds */
  healthRegenBetweenRounds: number;
  /** count (1..10) at which the opponent gets up for knockdown #1,#2,#3 (11 = stays down) */
  getUpCount: number[];
  /** health restored on getting up (fraction of max) per knockdown */
  getUpHealth: number[];
  flurry: { stunFrames: number; maxHits: number };
  vulnerability: { head: number; body: number };
  reactionFrames: number;
  /** attack used to punish button mashing (3 blocked punches in 90 frames) */
  punishAttack: string;
  attacks: Record<string, OpponentAttack>;
  phases: Phase[];
  instantKnockdowns: InstantKO[];
  canWinByDecision: boolean;
  /** quotes and coach tips live in strings.pt-PT.ts under fighters[id] (all player-facing text in one place) */
  atlas: string;
  music?: string;
}

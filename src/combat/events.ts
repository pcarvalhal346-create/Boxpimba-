/**
 * Simulation events (CLAUDE.md III.3.4). A fixed pool of mutable records is reused every step,
 * so emitting events never allocates. Consumers must read them during the same step.
 */
export const enum Who {
  Player = 0,
  Opponent = 1,
}

export type SimEventType =
  | 'PunchThrown'
  | 'PunchLanded'
  | 'PunchBlocked'
  | 'PunchWhiffed'
  | 'Counter'
  | 'StarGained'
  | 'StarLost'
  | 'StarWindow'
  | 'StarUppercut'
  | 'OppTell'
  | 'OppAttack'
  | 'OppTaunt'
  | 'PlayerHit'
  | 'PlayerBlocked'
  | 'Dodged'
  | 'Exhausted'
  | 'Recovered'
  | 'HitStop'
  | 'Knockdown'
  | 'CountTick'
  | 'GetUp'
  | 'GetUpTap'
  | 'KO'
  | 'TKO'
  | 'RoundStart'
  | 'RoundEnd'
  | 'Bell'
  | 'Decision'
  | 'FightOver'
  | 'Incentive'
  | 'PhaseChange'
  | 'MashPunish';

export interface SimEvent {
  type: SimEventType;
  who: Who;
  /** generic numeric payloads (damage, count, stars, frames...) */
  a: number;
  b: number;
  /** generic string payload (punch kind, attack id, zone...) */
  s: string;
}

export class EventQueue {
  readonly items: SimEvent[];
  length = 0;
  constructor(capacity = 64) {
    this.items = [];
    for (let i = 0; i < capacity; i++) this.items.push({ type: 'Bell', who: Who.Player, a: 0, b: 0, s: '' });
  }
  reset(): void {
    this.length = 0;
  }
  push(type: SimEventType, who: Who, a = 0, b = 0, s = ''): void {
    if (this.length >= this.items.length) return; // capacity is far above what one step can produce
    const e = this.items[this.length++]!;
    e.type = type;
    e.who = who;
    e.a = a;
    e.b = b;
    e.s = s;
  }
}

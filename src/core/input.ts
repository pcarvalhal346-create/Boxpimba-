/** Logical buttons. Bit flags so one InputFrame is two integers (no allocation per step). */
export const Btn = {
  DodgeL: 1 << 0,
  DodgeR: 1 << 1,
  Block: 1 << 2,
  JabL: 1 << 3,
  JabR: 1 << 4,
  BodyL: 1 << 5,
  BodyR: 1 << 6,
  Upper: 1 << 7,
  /** pause / skip are UI-level, but "Skip" is consumed by the sim between rounds */
  Skip: 1 << 8,
  /** coach "Incentivo" between rounds (recorded as input so replays stay deterministic) */
  Incentive: 1 << 9,
} as const;
export type BtnId = keyof typeof Btn;
export const ALL_BUTTONS = Object.keys(Btn) as BtnId[];

export interface InputFrame {
  /** buttons that went down since the previous simulation step */
  pressed: number;
  /** buttons currently held */
  held: number;
}
export function emptyInput(): InputFrame {
  return { pressed: 0, held: 0 };
}

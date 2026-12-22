export type Element = 'ice' | 'fire' | 'energy';
export const ELEMENT_IDS: readonly Element[] = ['ice', 'fire', 'energy'];

export interface ElementDef {
  readonly name: string;
  readonly color: number;
  /** Brick strikes that trigger the effect before the ball turns neutral */
  readonly charges: number;
}
export const ELEMENTS: Readonly<Record<Element, ElementDef>> = {
  ice: { name: 'Gelo', color: 0x4cc9ff, charges: 3 },
  fire: { name: 'Fogo', color: 0xff7a1f, charges: 2 },
  energy: { name: 'Energia', color: 0x9b5cff, charges: 2 },
};
export const NEUTRAL_COLOR = 0xe9efff;

/** offset: -1 (left edge) .. 1 (right edge). `centre` is 0 at the zone's middle and 1 at its border. */
export function zoneAt(offset: number, count: number): { index: number; centre: number } {
  const p = ((offset + 1) / 2) * count;
  const index = Math.min(count - 1, Math.max(0, Math.floor(p)));
  return { index, centre: Math.min(1, Math.abs(p - index - 0.5) * 2) };
}

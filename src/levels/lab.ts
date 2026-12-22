import { levelFromRows } from './generator';
import type { LevelSpec } from './types';

/** Trial level for the refractive crystal and for light that splits. Not part of a run. */
export const lightLevel = (): LevelSpec => levelFromRows([
  '..2112..',
  '.132231.',
  '13.11.31',
  '2.1221.2',
  '.1.33.1.',
  '1.2..2.1',
], { name: 'Luz Partida', speed: 7.6, light: true });

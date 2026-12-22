import type { BossInfo, Boss } from './Boss';
import { Helios } from './Helios';
import { Leviathan } from './Leviathan';
import { Prismarch } from './Prismarch';

/** Register a new boss here; levels refer to it by id. */
const REGISTRY: Readonly<Record<string, () => Boss>> = {
  prismarca: () => new Prismarch(),
  leviata: () => new Leviathan(),
  helios: () => new Helios(),
};
export function createBoss(id: string): Boss {
  const make = REGISTRY[id];
  if (!make) throw new Error(`Unknown boss: ${id}`);
  return make();
}
export const BOSS_INFO: readonly BossInfo[] = Object.values(REGISTRY).map((make) => make().info);

import { Rng, lerp } from '../core/math';
import { BOUNDS, CABIN, RUINS, ZONES, trailDistance, zoneAt, type ZoneId } from '../world/layout';
import { CATALOG, RARITIES, RARITY, type TreasureDef } from './catalog';

export interface Buried {
  uid: number;
  def: string;
  x: number;
  z: number;
  depth: number;
  condition: number;
}

export const POPULATION = Object.values(ZONES).reduce((n, z) => n + z.density, 0);

/** ground rules the world supplies: is this a sensible place to bury something? */
export type SpotTest = (x: number, z: number) => boolean;

export function chooseTreasure(zone: ZoneId, rng: Rng): TreasureDef {
  const rarity = RARITIES[rng.weighted(ZONES[zone].odds)]!;
  const pool = CATALOG.filter((d) => d.rarity === rarity);
  return pool[rng.weighted(pool.map((d) => (d.likes.includes(zone) ? 4 : 1)))]!;
}

export class Spawner {
  readonly buried: Buried[] = [];
  private nextUid = 1;

  constructor(
    private readonly rng: Rng,
    private readonly ok: SpotTest,
  ) {}

  restore(list: readonly Buried[]): void {
    this.buried.length = 0;
    for (const b of list) this.buried.push({ ...b });
    this.nextUid = this.buried.reduce((m, b) => Math.max(m, b.uid), 0) + 1;
  }

  /**
   * Tops every zone up. Nothing appears near the player, so a small zone rests while someone is
   * searching it and is full again after they have been elsewhere.
   */
  fill(avoid?: { x: number; z: number }): void {
    for (const id of Object.keys(ZONES) as ZoneId[]) {
      const ruins = id === 'ruinas';
      if (ruins && avoid && Math.hypot(RUINS.x - avoid.x, RUINS.z - avoid.z) < 38) continue;
      let missing = ZONES[id].density - this.buried.filter((b) => zoneAt(b.x, b.z).id === id).length;
      for (let g = 0; missing > 0 && g < 9000; g++) {
        const x = ruins ? RUINS.x + this.rng.range(-15, 15) : this.rng.range(BOUNDS.minX + 3, BOUNDS.maxX - 3);
        const z = ruins ? RUINS.z + this.rng.range(-15, 15) : this.rng.range(-62, BOUNDS.maxZ - 4);
        if (zoneAt(x, z).id !== id || (avoid && Math.hypot(x - avoid.x, z - avoid.z) < 25)) continue;
        if (Math.hypot(x - CABIN.x, z - CABIN.z) < 9 || trailDistance(x, z) < 1.4 || !this.ok(x, z)) continue;
        if (this.buried.some((b) => Math.hypot(b.x - x, b.z - z) < (ruins ? 2.8 : 4))) continue;
        this.add(chooseTreasure(id, this.rng), x, z);
        missing--;
      }
    }
  }

  add(def: TreasureDef, x: number, z: number, depth?: number): Buried {
    const [a, b] = RARITY[def.rarity].depth;
    const item: Buried = {
      uid: this.nextUid++,
      def: def.id,
      x,
      z,
      depth: depth ?? lerp(a, b, this.rng.next()),
      condition: Math.round((0.12 + 0.68 * this.rng.next()) * 100) / 100,
    };
    this.buried.push(item);
    return item;
  }

  take(uid: number): Buried | null {
    const i = this.buried.findIndex((b) => b.uid === uid);
    return i < 0 ? null : this.buried.splice(i, 1)[0]!;
  }
}

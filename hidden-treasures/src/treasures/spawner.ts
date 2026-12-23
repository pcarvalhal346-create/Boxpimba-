import { Rng, lerp } from '../core/math';
import { BOUNDS, CABIN, ZONES, trailDistance, zoneAt, type ZoneId } from '../world/layout';
import { CATALOG, RARITIES, RARITY, type TreasureDef } from './catalog';

export interface Buried {
  uid: number;
  def: string;
  x: number;
  z: number;
  depth: number;
  condition: number;
}

export const POPULATION = 130;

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

  /** tops the coast up; `avoid` keeps new objects from appearing under the player's feet */
  fill(avoid?: { x: number; z: number }): void {
    const ids = Object.keys(ZONES) as ZoneId[];
    let guard = 0;
    while (this.buried.length < POPULATION && guard++ < 60000) {
      const x = this.rng.range(BOUNDS.minX + 3, BOUNDS.maxX - 3),
        z = this.rng.range(-62, BOUNDS.maxZ - 4);
      const zone = zoneAt(x, z);
      // accept by zone share so small zones are not starved by their area
      const quota = (ZONES[zone.id].density / ids.reduce((s, i) => s + ZONES[i].density, 0)) * POPULATION;
      if (this.buried.filter((b) => zoneAt(b.x, b.z).id === zone.id).length >= Math.ceil(quota)) continue;
      if (Math.hypot(x - CABIN.x, z - CABIN.z) < 9 || trailDistance(x, z) < 1.4 || !this.ok(x, z)) continue;
      if (avoid && Math.hypot(x - avoid.x, z - avoid.z) < 25) continue;
      if (this.buried.some((b) => Math.hypot(b.x - x, b.z - z) < 4)) continue;
      this.add(chooseTreasure(zone.id, this.rng), x, z);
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

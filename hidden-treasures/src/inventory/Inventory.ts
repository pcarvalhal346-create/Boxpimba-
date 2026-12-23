import { byId, priceOf, type Category, type Rarity } from '../treasures/catalog';

export interface Item {
  uid: number;
  def: string;
  condition: number;
  /** metres below the surface when it was found */
  depth: number;
  restored: boolean;
  zone: string;
  /** epoch ms */
  found: number;
}
export type Place = 'mochila' | 'armazem' | 'estante';
export interface Discovery {
  count: number;
  first: number;
  best: number;
  zone: string;
}
export interface LogLine {
  def: string;
  condition: number;
  zone: string;
  at: number;
}
export const SHELF_SLOTS = 12;

/** Backpack, chest and shelves, plus the collection book that remembers every find. */
export class Inventory {
  items: Record<Place, Item[]> = { mochila: [], armazem: [], estante: [] };
  book: Record<string, Discovery> = {};
  log: LogLine[] = [];
  private nextUid = 1;

  constructor(private readonly capacity: () => number) {}

  load(items: Record<Place, Item[]>, book: Record<string, Discovery>, log: LogLine[]): void {
    this.items = items;
    this.book = book;
    this.log = log;
    this.nextUid = Object.values(items).flat().reduce((m, i) => Math.max(m, i.uid), 0) + 1;
  }
  get full(): boolean {
    return this.items.mochila.length >= this.capacity();
  }

  /** returns null when there is no room; `isNew` is true for a first discovery */
  collect(def: string, condition: number, depth: number, zone: string, at: number): { item: Item; isNew: boolean } | null {
    if (this.full) return null;
    const item: Item = { uid: this.nextUid++, def, condition, depth, restored: false, zone, found: at };
    this.items.mochila.push(item);
    const d = this.book[def];
    if (d) {
      d.count++;
      d.best = Math.max(d.best, condition);
    } else this.book[def] = { count: 1, first: at, best: condition, zone };
    this.log.unshift({ def, condition, zone, at });
    this.log.length = Math.min(this.log.length, 60);
    return { item, isNew: !d };
  }

  find(uid: number): { item: Item; place: Place } | null {
    for (const place of ['mochila', 'armazem', 'estante'] as const) {
      const item = this.items[place].find((i) => i.uid === uid);
      if (item) return { item, place };
    }
    return null;
  }

  move(uid: number, to: Place): boolean {
    const hit = this.find(uid);
    if (!hit || hit.place === to) return false;
    if (to === 'mochila' && this.full) return false;
    if (to === 'estante' && this.items.estante.length >= SHELF_SLOTS) return false;
    this.items[hit.place] = this.items[hit.place].filter((i) => i.uid !== uid);
    this.items[to].push(hit.item);
    return true;
  }

  /** removes the object and returns what it is worth (0 if it does not exist) */
  sell(uid: number): number {
    const hit = this.find(uid);
    if (!hit) return 0;
    this.items[hit.place] = this.items[hit.place].filter((i) => i.uid !== uid);
    return priceOf(byId(hit.item.def), hit.item.condition);
  }

  restore(uid: number): boolean {
    const hit = this.find(uid);
    if (!hit || hit.item.restored) return false;
    hit.item.condition = Math.min(1, Math.round((hit.item.condition + 0.3) * 100) / 100);
    hit.item.restored = true;
    const d = this.book[hit.item.def];
    if (d) d.best = Math.max(d.best, hit.item.condition);
    return true;
  }

  static filter(items: readonly Item[], category: Category | '', rarity: Rarity | ''): Item[] {
    return items.filter((i) => {
      const d = byId(i.def);
      return (!category || d.category === category) && (!rarity || d.rarity === rarity);
    });
  }
}

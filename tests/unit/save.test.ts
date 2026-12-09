import { describe, expect, it } from 'vitest';
import { SAVE_KEY, SaveSystem, defaultSave, isSaveV1, migrate } from '../../src/save/SaveSystem';
import type { KeyValueStorage } from '../../src/platform/Storage';

class MemStorage implements KeyValueStorage {
  m = new Map<string, string>();
  get(k: string) {
    return this.m.get(k) ?? null;
  }
  set(k: string, v: string) {
    this.m.set(k, v);
    return true;
  }
  remove(k: string) {
    this.m.delete(k);
  }
}

describe('SaveSystem', () => {
  it('starts with defaults when nothing is stored', () => {
    const s = new SaveSystem(new MemStorage());
    expect(s.data).toEqual(defaultSave());
    expect(s.recovered).toBe(false);
  });

  it('round-trips through storage', () => {
    const st = new MemStorage();
    const a = new SaveSystem(st);
    a.data.settings.lefty = true;
    a.record('toze').wins = 2;
    a.save();
    const b = new SaveSystem(st);
    expect(b.data.settings.lefty).toBe(true);
    expect(b.data.records.toze?.wins).toBe(2);
  });

  it('backs up a corrupt save and resets safely', () => {
    const st = new MemStorage();
    st.set(SAVE_KEY, '{"version":1,"progress":42}');
    const s = new SaveSystem(st);
    expect(s.recovered).toBe(true);
    expect(st.get(`${SAVE_KEY}.bak`)).toBe('{"version":1,"progress":42}');
    expect(s.data).toEqual(defaultSave());
  });

  it('rejects unknown future/past versions without a migration', () => {
    expect(migrate({ ...defaultSave(), version: 0 })).toBeNull();
    expect(migrate({ ...defaultSave(), version: 99 })).toBeNull();
    expect(isSaveV1(defaultSave())).toBe(true);
  });
});

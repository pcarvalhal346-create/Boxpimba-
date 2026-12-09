/** Storage adapter (CLAUDE.md X.5): LocalStorage now, @capacitor/preferences later. */
export interface KeyValueStorage {
  get(key: string): string | null;
  set(key: string, value: string): boolean;
  remove(key: string): void;
}

export class WebStorage implements KeyValueStorage {
  private readonly mem = new Map<string, string>();
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return this.mem.get(key) ?? null;
    }
  }
  set(key: string, value: string): boolean {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      // quota / private mode: keep it for this session at least
      this.mem.set(key, value);
      return false;
    }
  }
  remove(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      this.mem.delete(key);
    }
  }
}

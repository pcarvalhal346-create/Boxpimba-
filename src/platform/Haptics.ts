/** Haptics adapter (CLAUDE.md IX.2). iOS Safari has no Vibration API: calls are silently ignored there. */
export interface Haptics {
  impact(level: 'light' | 'medium' | 'heavy'): void;
  pattern(ms: number[]): void;
  enabled: boolean;
}

export class WebHaptics implements Haptics {
  enabled = true;
  intensity = 1;
  private readonly can = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  impact(level: 'light' | 'medium' | 'heavy'): void {
    this.pattern([level === 'light' ? 10 : level === 'medium' ? 25 : 40]);
  }
  pattern(ms: number[]): void {
    if (!this.enabled || !this.can) return;
    try {
      navigator.vibrate(ms.map((v, i) => (i % 2 === 0 ? Math.round(v * this.intensity) : v)));
    } catch {
      /* some browsers throw without user activation */
    }
  }
}

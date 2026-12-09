/**
 * Lifecycle adapter (CLAUDE.md IV.3): pause instantly when hidden, wake lock while fighting,
 * fullscreen where supported, orientation lock attempt, viewport height fallback.
 */
export class Lifecycle {
  private wakeLock: WakeLockSentinel | null = null;
  private wantWake = false;
  onHide: (() => void) | null = null;
  onShow: (() => void) | null = null;
  onResize: (() => void) | null = null;
  private resizeQueued = false;

  constructor() {
    const hide = (): void => this.onHide?.();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') hide();
      else {
        this.onShow?.();
        if (this.wantWake) void this.acquireWake();
      }
    });
    window.addEventListener('pagehide', hide);
    window.addEventListener('blur', hide);
    document.addEventListener('freeze', hide);
    const queue = (): void => {
      if (this.resizeQueued) return;
      this.resizeQueued = true;
      requestAnimationFrame(() => {
        this.resizeQueued = false;
        this.updateVh();
        this.onResize?.();
      });
    };
    window.addEventListener('resize', queue);
    window.addEventListener('orientationchange', queue);
    window.visualViewport?.addEventListener('resize', queue);
    // block browser gestures that fight the game
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault());
    this.updateVh();
  }

  private updateVh(): void {
    const h = window.visualViewport?.height ?? window.innerHeight;
    document.documentElement.style.setProperty('--vh', `${h}px`);
  }

  get isTouchPhone(): boolean {
    return matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900;
  }

  async enterCombat(): Promise<void> {
    this.wantWake = true;
    await this.acquireWake();
    const el = document.documentElement;
    if (this.isTouchPhone && !document.fullscreenElement && el.requestFullscreen) {
      try {
        await el.requestFullscreen({ navigationUI: 'hide' });
      } catch {
        /* not allowed (iOS Safari): the PWA install path covers it */
      }
    }
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    if (o?.lock) {
      try {
        await o.lock('landscape');
      } catch {
        /* only works in installed PWAs / fullscreen on Android */
      }
    }
  }

  leaveCombat(): void {
    this.wantWake = false;
    void this.wakeLock?.release().catch(() => undefined);
    this.wakeLock = null;
  }

  private async acquireWake(): Promise<void> {
    if (!('wakeLock' in navigator) || this.wakeLock) return;
    try {
      this.wakeLock = await navigator.wakeLock.request('screen');
      this.wakeLock.addEventListener('release', () => (this.wakeLock = null));
    } catch {
      /* battery saver, unsupported */
    }
  }
}

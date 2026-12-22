import { ARENA } from '../config/gameplay';
import type { SimInput } from '../gameplay/World';
import { clamp } from '../utils/math';

export interface InputContext {
  /** Client x in CSS pixels -> arena x */
  toArenaX(clientX: number): number;
  unitsPerPixel(): number;
  paddle(): { x: number; width: number };
  enabled(): boolean;
}
const KEY_SPEED = 12.5;
const TAP_MS = 260;
const TAP_PX = 12;

/**
 * Touch drags are relative: the finger can rest anywhere and never hides the paddle.
 * A mouse points directly at the position. Keyboard: arrows or A/D, space to launch.
 */
export class Input {
  readonly state: SimInput = { targetX: null, action: false };
  sensitivity = 1.25;
  private drag: { id: number; lastX: number; startX: number; startY: number; at: number; travel: number } | null = null;
  private readonly keys = new Set<string>();
  private readonly taps = new Map<number, { x: number; y: number; at: number }>();

  constructor(private readonly surface: HTMLElement, private readonly ctx: InputContext, private readonly onBack: () => void) {
    surface.addEventListener('pointerdown', this.down);
    surface.addEventListener('pointermove', this.move);
    surface.addEventListener('pointerup', this.up);
    surface.addEventListener('pointercancel', this.cancel);
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', this.keydown);
    addEventListener('keyup', (e) => this.keys.delete(e.code));
  }

  /** Forget held keys and fingers: called on pause, focus loss and level change */
  reset(): void {
    this.keys.clear();
    this.taps.clear();
    this.drag = null;
    this.state.targetX = null;
    this.state.action = false;
  }
  /** Advances keyboard movement; call once per simulation step */
  update(dt: number): void {
    const dir = (this.keys.has('ArrowRight') || this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('ArrowLeft') || this.keys.has('KeyA') ? 1 : 0);
    if (dir) this.aim(this.ctx.paddle().x + dir * KEY_SPEED * dt);
  }
  consumeAction(): void {
    this.state.action = false;
  }
  private aim(x: number): void {
    const half = this.ctx.paddle().width / 2;
    // Clamped here too, so reversing at a wall responds at once instead of unwinding overshoot
    this.state.targetX = clamp(x, ARENA.left + half, ARENA.right - half);
  }

  private readonly down = (e: PointerEvent): void => {
    if (!this.ctx.enabled()) return;
    e.preventDefault();
    if (e.pointerType === 'mouse') {
      if (e.button === 0) this.state.action = true;
      return;
    }
    this.taps.set(e.pointerId, { x: e.clientX, y: e.clientY, at: e.timeStamp });
    if (this.drag) return;
    try {
      this.surface.setPointerCapture(e.pointerId);
    } catch { /* pointer already gone */ }
    this.drag = { id: e.pointerId, lastX: e.clientX, startX: e.clientX, startY: e.clientY, at: e.timeStamp, travel: 0 };
    if (this.state.targetX === null) this.aim(this.ctx.paddle().x);
  };
  private readonly move = (e: PointerEvent): void => {
    if (!this.ctx.enabled()) return;
    if (e.pointerType === 'mouse') {
      this.aim(this.ctx.toArenaX(e.clientX));
      return;
    }
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    this.aim((this.state.targetX ?? this.ctx.paddle().x) + (e.clientX - d.lastX) * this.ctx.unitsPerPixel() * this.sensitivity);
    d.lastX = e.clientX;
  };
  private readonly up = (e: PointerEvent): void => {
    const t = this.taps.get(e.pointerId);
    this.taps.delete(e.pointerId);
    if (this.drag?.id === e.pointerId) this.drag = null;
    if (t && this.ctx.enabled() && e.timeStamp - t.at < TAP_MS && Math.hypot(e.clientX - t.x, e.clientY - t.y) < TAP_PX) this.state.action = true;
  };
  private readonly cancel = (e: PointerEvent): void => {
    this.taps.delete(e.pointerId);
    if (this.drag?.id === e.pointerId) this.drag = null;
  };
  private readonly keydown = (e: KeyboardEvent): void => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat) this.onBack();
      return;
    }
    if (!this.ctx.enabled()) return;
    if (e.code === 'Space' || e.code === 'ArrowUp') {
      if (!e.repeat) this.state.action = true;
      e.preventDefault();
    } else {
      this.keys.add(e.code);
      if (e.code.startsWith('Arrow')) e.preventDefault();
    }
  };
}

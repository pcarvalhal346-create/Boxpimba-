/** Keyboard, mouse (pointer lock, with drag as fallback) and touch, reduced to one small state. */
export type Command = 'interact' | 'tool1' | 'tool2' | 'toolNext' | 'bag' | 'book' | 'escape' | 'click';

const KEYS: Record<string, Command> = { KeyE: 'interact', Digit1: 'tool1', Digit2: 'tool2', KeyQ: 'toolNext', KeyI: 'bag', Tab: 'bag', KeyJ: 'book', Escape: 'escape' };

export class Controls {
  sensitivity = 1;
  /** true while the game, and not a menu, should react to looking and moving */
  playing = false;
  /** pointer lock refused by the page (embedded viewers): dragging looks around instead */
  dragLook = false;
  touch = false;
  onCommand: (c: Command) => void = () => {};
  onUnlock: () => void = () => {};
  onLockChange: (locked: boolean) => void = () => {};
  onTouch: () => void = () => {};

  private readonly down = new Set<string>();
  private mouse = false;
  private held = false;
  private everLocked = false;
  private unlockedAt = -1e4;
  private lx = 0;
  private ly = 0;
  private readonly fingers = new Map<number, { kind: 'move' | 'look'; x: number; y: number; dx: number; dy: number }>();

  constructor(private readonly canvas: HTMLElement) {
    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      const cmd = KEYS[e.code];
      if (this.playing && (e.code === 'Tab' || e.code === 'Space')) e.preventDefault();
      // leaving pointer lock with Esc already opened the pause menu
      if (cmd === 'escape' && performance.now() - this.unlockedAt < 300) return;
      if (!e.repeat && cmd) {
        if (e.code === 'Tab') e.preventDefault();
        this.onCommand(cmd);
      }
      this.down.add(e.code);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.release());
    document.addEventListener('pointerlockchange', () => {
      const on = this.locked;
      if (on) {
        this.everLocked = true;
        this.dragLook = false;
      } else this.mouse = false;
      this.onLockChange(on);
      if (!on && this.playing) {
        this.unlockedAt = performance.now();
        this.onUnlock();
      }
    });
    document.addEventListener('pointerlockerror', () => this.refused());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.playing) return;
      if (e.pointerType === 'touch') return this.finger(e);
      this.touch = false;
      if (this.dragLook) {
        canvas.setPointerCapture(e.pointerId);
        if (e.button === 0) this.mouse = true;
        else this.held = true;
      } else if (!this.locked) this.lock();
      else if (e.button === 0) {
        this.mouse = true;
        this.onCommand('click');
      }
    });
    addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch') this.fingers.delete(e.pointerId);
      else if (e.button === 0) this.mouse = false;
      else this.held = false;
    });
    addEventListener('pointercancel', (e) => this.fingers.delete(e.pointerId));
    addEventListener('pointermove', (e) => {
      const f = this.fingers.get(e.pointerId);
      if (f) {
        const dx = e.clientX - f.x, dy = e.clientY - f.y;
        if (f.kind === 'look') {
          this.lx += dx * 2.1;
          this.ly += dy * 2.1;
          f.x = e.clientX;
          f.y = e.clientY;
        } else [f.dx, f.dy] = [dx, dy];
      } else if (e.pointerType !== 'touch' && this.playing && (this.locked || (this.dragLook && (this.mouse || this.held)))) {
        // some browsers report one huge jump right after locking
        if (Math.abs(e.movementX) + Math.abs(e.movementY) > 600) return;
        this.lx += e.movementX;
        this.ly += e.movementY;
      }
    });
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }
  lock(): void {
    if (this.touch || this.locked || this.dragLook) return;
    try {
      const r = this.canvas.requestPointerLock() as unknown;
      if (r instanceof Promise) r.catch(() => this.refused());
    } catch {
      this.refused();
    }
  }
  unlock(): void {
    this.release();
    if (this.locked) document.exitPointerLock();
  }
  release(): void {
    this.down.clear();
    this.mouse = this.held = false;
    this.fingers.clear();
    this.lx = this.ly = 0;
  }
  /** a refusal after an earlier success is only the browser's cool-down; the next click retries */
  private refused(): void {
    if (!this.everLocked) this.dragLook = true;
    this.onLockChange(false);
  }
  private finger(e: PointerEvent): void {
    this.touch = true;
    this.onTouch();
    const left = e.clientX < innerWidth * 0.42 && ![...this.fingers.values()].some((f) => f.kind === 'move');
    this.fingers.set(e.pointerId, { kind: left ? 'move' : 'look', x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
  }
  /** on-screen action button */
  hold(on: boolean): void {
    this.held = on;
  }

  /** drains accumulated look movement, in radians */
  look(out: { x: number; y: number }): void {
    const k = 0.0021 * this.sensitivity;
    out.x = this.lx * k;
    out.y = this.ly * k;
    this.lx = this.ly = 0;
  }
  move(out: { x: number; z: number; run: boolean }): void {
    const d = (a: string, b: string): number => (this.down.has(a) || this.down.has(b) ? 1 : 0);
    out.x = d('KeyD', 'ArrowRight') - d('KeyA', 'ArrowLeft');
    out.z = d('KeyS', 'ArrowDown') - d('KeyW', 'ArrowUp');
    out.run = this.down.has('ShiftLeft') || this.down.has('ShiftRight');
    for (const f of this.fingers.values())
      if (f.kind === 'move') {
        out.x = Math.max(-1, Math.min(1, f.dx / 55));
        out.z = Math.max(-1, Math.min(1, f.dy / 55));
        out.run = Math.hypot(f.dx, f.dy) > 100;
      }
    const l = Math.hypot(out.x, out.z);
    if (l > 1) {
      out.x /= l;
      out.z /= l;
    }
  }
  /** the "use tool" button. While dragging to look, the mouse is busy, so F or Space do it */
  get primary(): boolean {
    return this.playing && ((this.mouse && !this.dragLook) || (this.held && this.touch) || this.down.has('KeyF') || this.down.has('Space'));
  }
}

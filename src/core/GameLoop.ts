/** Physics rate. Fixed, so the ball behaves the same on 60, 90 and 120 Hz screens. */
export const SIM_DT = 1 / 120;
const MAX_STEPS = 12;

export interface LoopHandlers {
  step(dt: number): void;
  /** `alpha` (0..1) is how far we are into the next simulation step, for interpolation */
  render(frameDt: number, alpha: number): void;
}

export class GameLoop {
  private acc = 0;
  private last = 0;
  private raf = 0;
  private hold = 0;
  private lastDraw = 0;
  running = false;
  /** 1 = real time; below 1 for cinematic slow motion */
  timeScale = 1;
  simulate = true;
  /** 0 = every refresh. Menus use a lower rate to save battery. */
  maxFps = 0;

  constructor(private readonly h: LoopHandlers) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = this.lastDraw = performance.now();
    this.acc = 0;
    this.raf = requestAnimationFrame(this.frame);
  }
  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }
  /** Freezes the simulation briefly to sell an impact. Input keeps being read. */
  hitStop(seconds: number): void {
    this.hold = Math.max(this.hold, seconds);
  }

  private readonly frame = (now: number): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    if (this.maxFps && now - this.lastDraw < 1000 / this.maxFps - 2) return;
    this.lastDraw = now;
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (this.hold > 0) this.hold -= dt;
    else if (this.simulate) {
      this.acc += dt * this.timeScale;
      let n = 0;
      while (this.acc >= SIM_DT && n < MAX_STEPS) {
        this.h.step(SIM_DT);
        this.acc -= SIM_DT;
        n++;
      }
      if (n === MAX_STEPS) this.acc = 0;
    }
    this.h.render(dt, this.acc / SIM_DT);
  };
}

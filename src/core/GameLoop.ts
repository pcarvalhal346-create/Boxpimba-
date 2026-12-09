/**
 * Fixed-timestep loop (CLAUDE.md III.4). Simulation always advances at 60 Hz; render runs at display rate.
 * Platform timing (rAF, clock) is injected so this module stays DOM-free and testable.
 */
export const STEP_MS = 1000 / 60;
export const MAX_STEPS_PER_FRAME = 5;

export interface LoopHooks {
  step(): void;
  render(alpha: number, stepsThisFrame: number): void;
}
export interface LoopPlatform {
  now(): number;
  request(cb: (t: number) => void): number;
  cancel(id: number): void;
}

export class GameLoop {
  private acc = 0;
  private last = 0;
  private rafId = 0;
  running = false;
  /** simulation speed multiplier (test hook only; 1 in production) */
  speed = 1;

  constructor(
    private readonly hooks: LoopHooks,
    private readonly platform: LoopPlatform,
  ) {}

  private readonly frame = (now: number): void => {
    if (!this.running) return;
    this.acc += Math.min(now - this.last, 250) * this.speed;
    this.last = now;
    let steps = 0;
    const max = MAX_STEPS_PER_FRAME * Math.max(1, Math.ceil(this.speed));
    while (this.acc >= STEP_MS && steps < max) {
      this.hooks.step();
      this.acc -= STEP_MS;
      steps++;
    }
    if (steps === max) this.acc = 0; // drop backlog instead of spiralling
    this.hooks.render(this.acc / STEP_MS, steps);
    this.rafId = this.platform.request(this.frame);
  };

  start(): void {
    if (this.running) return;
    this.running = true;
    this.acc = 0;
    this.last = this.platform.now();
    this.rafId = this.platform.request(this.frame);
  }

  stop(): void {
    this.running = false;
    this.platform.cancel(this.rafId);
  }
}

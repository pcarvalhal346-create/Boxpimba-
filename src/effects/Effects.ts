import type { SpriteBatch } from '../render/SpriteBatch';

/**
 * Pooled particles and screen effects (CLAUDE.md VIII.1, VI.6). Purely cosmetic: uses its own
 * tiny RNG so it never touches the simulation's random stream.
 */
interface Particle {
  alive: boolean;
  frames: readonly string[];
  frameDur: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  age: number;
  life: number;
  flip: boolean;
}

const POOL = 96;

export class Effects {
  private readonly ps: Particle[] = [];
  private seed = 12345;
  shakeFrames = 0;
  shakeAmp = 0;
  shakeX = 0;
  shakeY = 0;
  flashFrames = 0;
  flashR = 1;
  flashG = 1;
  flashB = 1;
  reduceMotion = false;
  /** 0..1 particle density from PerformanceManager */
  density = 1;

  constructor() {
    for (let i = 0; i < POOL; i++)
      this.ps.push({
        alive: false,
        frames: [],
        frameDur: 1,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        g: 0,
        age: 0,
        life: 0,
        flip: false,
      });
  }

  rand(): number {
    // xorshift32, cosmetic only
    let s = this.seed;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.seed = s >>> 0;
    return this.seed / 4294967296;
  }

  spawn(
    frames: readonly string[],
    frameDur: number,
    x: number,
    y: number,
    vx = 0,
    vy = 0,
    g = 0,
    life = 0,
    flip = false,
  ): void {
    for (const p of this.ps) {
      if (p.alive) continue;
      p.alive = true;
      p.frames = frames;
      p.frameDur = frameDur;
      p.x = x;
      p.y = y;
      p.vx = vx;
      p.vy = vy;
      p.g = g;
      p.age = 0;
      p.life = life || frames.length * frameDur;
      p.flip = flip;
      return;
    }
  }

  shake(amp: number, frames: number): void {
    if (this.reduceMotion) return;
    if (amp >= this.shakeAmp || this.shakeFrames <= 0) {
      this.shakeAmp = amp;
      this.shakeFrames = frames;
    }
  }

  flash(frames: number, r = 1, g = 1, b = 1): void {
    this.flashFrames = Math.max(this.flashFrames, frames);
    this.flashR = r;
    this.flashG = g;
    this.flashB = b;
  }

  sweat(x: number, y: number, n: number, dir: number): void {
    const count = Math.max(1, Math.round(n * this.density));
    for (let i = 0; i < count; i++)
      this.spawn(
        SWEAT,
        30,
        x,
        y,
        dir * (0.4 + this.rand() * 0.9),
        -0.8 - this.rand() * 1.1,
        0.09,
        26 + this.rand() * 10,
      );
  }

  /** advance one 60 Hz tick */
  tick(): void {
    for (const p of this.ps) {
      if (!p.alive) continue;
      p.age++;
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.g;
      if (p.age >= p.life) p.alive = false;
    }
    if (this.shakeFrames > 0) {
      this.shakeFrames--;
      const a = Math.max(1, Math.round(this.shakeAmp * (this.shakeFrames / 8 + 0.5)));
      this.shakeX = Math.round((this.rand() * 2 - 1) * a);
      this.shakeY = Math.round((this.rand() * 2 - 1) * a);
      if (this.shakeFrames === 0) this.shakeX = this.shakeY = this.shakeAmp = 0;
    }
    if (this.flashFrames > 0) this.flashFrames--;
  }

  draw(batch: SpriteBatch, ox: number, oy: number): void {
    for (const p of this.ps) {
      if (!p.alive) continue;
      const i = Math.min(p.frames.length - 1, Math.floor(p.age / p.frameDur));
      batch.draw(p.frames[i]!, p.x + ox, p.y + oy, p.flip ? FLIP : undefined);
    }
  }

  clear(): void {
    for (const p of this.ps) p.alive = false;
    this.shakeFrames = this.flashFrames = 0;
    this.shakeX = this.shakeY = 0;
  }
}

const FLIP = { flipX: true };
export const HIT = ['hit0', 'hit1', 'hit2'] as const;
export const BLOCK = ['block0', 'block1'] as const;
export const SPARKLE = ['sparkle0', 'sparkle1', 'sparkle0', 'sparkle1', 'sparkle0', 'sparkle1'] as const;
export const DUST = ['dust0', 'dust1'] as const;
export const SWEAT = ['sweat'] as const;
export const STAR = ['star'] as const;

import { describe, expect, it } from 'vitest';
import { SeededRandom } from '../../src/core/SeededRandom';
import { GameLoop, STEP_MS } from '../../src/core/GameLoop';

describe('SeededRandom', () => {
  it('is reproducible', () => {
    const a = new SeededRandom(5),
      b = new SeededRandom(5);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });
  it('int stays in range', () => {
    const r = new SeededRandom(1);
    for (let i = 0; i < 1000; i++) {
      const v = r.int(3, 7);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(7);
    }
  });
});

describe('GameLoop fixed timestep', () => {
  function drive(fps: number, seconds: number) {
    let t = 0,
      steps = 0,
      renders = 0;
    let cb: ((t: number) => void) | null = null;
    const loop = new GameLoop(
      { step: () => steps++, render: () => renders++ },
      { now: () => t, request: (f) => ((cb = f), 1), cancel: () => {} },
    );
    loop.start();
    for (let i = 0; i < fps * seconds; i++) {
      t += 1000 / fps;
      cb!(t);
    }
    return { steps, renders };
  }
  it('runs 60 sim steps per second at 120 Hz display', () =>
    expect(Math.abs(drive(120, 2).steps - 120)).toBeLessThanOrEqual(1));
  it('runs 60 sim steps per second at 30 Hz display', () =>
    expect(Math.abs(drive(30, 2).steps - 120)).toBeLessThanOrEqual(1));
  it('caps catch-up after a long pause', () => {
    let t = 0,
      steps = 0,
      cb: ((t: number) => void) | null = null;
    const loop = new GameLoop(
      { step: () => steps++, render: () => {} },
      { now: () => t, request: (f) => ((cb = f), 1), cancel: () => {} },
    );
    loop.start();
    t += 5000;
    cb!(t);
    expect(steps).toBeLessThanOrEqual(5);
    expect(STEP_MS).toBeCloseTo(16.667, 2);
  });
});

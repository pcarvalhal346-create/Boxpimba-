import { describe, expect, it } from 'vitest';
import { BANK, RATE, ambience, wavDataUri } from '../../src/audio/synth';

describe('synthesised audio', () => {
  it.each(Object.entries(BANK))('%s is audible, clean and ends in silence', (_id, make) => {
    const { data } = make();
    let peak = 0;
    let energy = 0;
    for (const v of data) {
      expect(Number.isFinite(v)).toBe(true);
      peak = Math.max(peak, Math.abs(v));
      energy += v * v;
    }
    expect(peak).toBeGreaterThan(0.2);
    expect(peak).toBeLessThanOrEqual(0.95);
    expect(Math.sqrt(energy / data.length)).toBeGreaterThan(0.01);
    expect(Math.abs(data[data.length - 1]!)).toBeLessThan(0.02);
  });
  it('the three elements sound clearly different: zero-crossing rates are far apart', () => {
    const rate = (id: 'ice' | 'fire' | 'energy'): number => {
      const d = BANK[id]().data.subarray(0, RATE * 0.15);
      let n = 0;
      for (let i = 1; i < d.length; i++) if (d[i]! * d[i - 1]! < 0) n++;
      return n / 0.15 / 2;
    };
    const [ice, fire, energy] = [rate('ice'), rate('fire'), rate('energy')];
    expect(ice).toBeGreaterThan(energy * 1.2);
    expect(energy).toBeGreaterThan(fire * 1.2);
  });
  it('ambient loops have no click at the seam', () => {
    const { data } = ambience([110, 164.8, 246.9], 1);
    let step = 0;
    for (let i = 1; i < 4000; i++) step = Math.max(step, Math.abs(data[i]! - data[i - 1]!));
    expect(Math.abs(data[0]! - data[data.length - 1]!)).toBeLessThanOrEqual(step * 1.5);
  });
  it('writes a valid WAV header', () => {
    const bytes = Buffer.from(wavDataUri(new Float32Array(100)).split(',')[1]!, 'base64');
    expect(bytes.toString('ascii', 0, 4)).toBe('RIFF');
    expect(bytes.readUInt32LE(24)).toBe(RATE);
    expect(bytes.length).toBe(244);
  });
});

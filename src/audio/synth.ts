/** Tiny offline synthesiser: every sound in the game is computed here, no audio files. */
export const RATE = 22050;
const TAU = Math.PI * 2;

export class Clip {
  readonly data: Float32Array;
  constructor(readonly seconds: number) {
    this.data = new Float32Array(Math.floor(seconds * RATE));
  }
  /** Sine with exponential decay; `f1` slides the pitch, `fm` adds a metallic edge */
  tone(f0: number, o: { at?: number; decay?: number; gain?: number; f1?: number; slide?: number; fm?: number; ratio?: number; attack?: number } = {}): this {
    const { at = 0, decay = 0.2, gain = 0.5, f1 = f0, slide = 0.1, fm = 0, ratio = 2.76, attack = 0.002 } = o;
    let phase = 0;
    let mod = 0;
    for (let i = Math.floor(at * RATE), t = 0; i < this.data.length; i++, t += 1 / RATE) {
      const f = f1 + (f0 - f1) * Math.exp(-t / slide);
      phase += (TAU * f) / RATE;
      mod += (TAU * f * ratio) / RATE;
      const env = Math.min(1, t / attack) * Math.exp(-t / decay);
      if (t > 0.02 && env < 0.0004) break;
      this.data[i]! += Math.sin(phase + Math.sin(mod) * fm * env) * env * gain;
    }
    return this;
  }
  /** Noise through a sweeping band-pass filter */
  noise(f0: number, o: { at?: number; decay?: number; gain?: number; f1?: number; q?: number; attack?: number } = {}): this {
    const { at = 0, decay = 0.15, gain = 0.5, f1 = f0, q = 0.7, attack = 0.002 } = o;
    let low = 0;
    let band = 0;
    let seed = 1234567;
    for (let i = Math.floor(at * RATE), t = 0; i < this.data.length; i++, t += 1 / RATE) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const n = seed / 0x3fffffff - 1;
      const f = f1 + (f0 - f1) * Math.exp(-t / (decay * 0.8));
      const k = 2 * Math.sin((Math.PI * Math.min(f, RATE / 6.5)) / RATE);
      low += k * band;
      band += k * (n - low - q * band);
      const env = Math.min(1, t / attack) * Math.exp(-t / decay);
      if (t > 0.02 && env < 0.0004) break;
      this.data[i]! += band * env * gain;
    }
    return this;
  }
  /** Short feedback echo that gives glassy sounds some space */
  echo(time: number, amount: number): this {
    const d = Math.floor(time * RATE);
    for (let i = d; i < this.data.length; i++) this.data[i]! += this.data[i - d]! * amount;
    return this;
  }
  finish(peak = 0.85): this {
    let max = 0;
    for (const v of this.data) max = Math.max(max, Math.abs(v));
    const g = max > 0 ? peak / max : 1;
    const fade = Math.min(this.data.length, Math.floor(0.012 * RATE));
    for (let i = 0; i < this.data.length; i++) this.data[i]! *= g * Math.min(1, (this.data.length - i) / fade);
    return this;
  }
}

export function wavDataUri(samples: Float32Array): string {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(bytes.buffer);
  const text = (o: number, s: string): void => { for (let i = 0; i < s.length; i++) bytes[o + i] = s.charCodeAt(i); };
  text(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i]!)) * 32767, true);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:audio/wav;base64,${btoa(s)}`;
}

// ───────────────────────── sound bank

const chord = (c: Clip, notes: readonly number[], step: number, decay: number, gain = 0.3, fm = 0.6): Clip => {
  notes.forEach((f, i) => c.tone(f, { at: i * step, decay, gain, fm, ratio: 2 }));
  return c;
};

export const BANK = {
  // Ball and paddle. Each element speaks differently: ice = glass, fire = thump + breath, energy = electric chirp
  wall: () => new Clip(0.12).tone(520, { decay: 0.03, gain: 0.5, fm: 0.8 }).finish(0.3),
  ice: () => new Clip(0.5).tone(1480, { decay: 0.16, fm: 0.9, ratio: 3.51 }).tone(2217, { decay: 0.1, gain: 0.25, at: 0.012 }).noise(3200, { decay: 0.02, gain: 0.3 }).echo(0.071, 0.25).finish(0.55),
  fire: () => new Clip(0.42).tone(210, { f1: 88, slide: 0.05, decay: 0.12, gain: 0.9 }).noise(500, { f1: 1800, decay: 0.12, gain: 0.55 }).finish(0.68),
  energy: () => new Clip(0.36).tone(430, { f1: 980, slide: 0.03, decay: 0.1, fm: 3.2, ratio: 1.41 }).noise(3000, { decay: 0.03, gain: 0.3, q: 0.3 }).finish(0.5),
  neutral: () => new Clip(0.22).tone(360, { decay: 0.07, fm: 0.7 }).finish(0.5),
  perfect: () => chord(new Clip(0.6), [1318, 1976, 2637], 0.035, 0.16, 0.3, 0.4).echo(0.09, 0.3).finish(0.5),
  launch: () => new Clip(0.4).tone(300, { f1: 900, slide: 0.12, decay: 0.12, fm: 0.5 }).noise(800, { f1: 3200, decay: 0.12, gain: 0.3 }).finish(0.5),
  portal: () => new Clip(0.5).tone(900, { f1: 260, slide: 0.08, decay: 0.14, fm: 1.6, ratio: 1.01 }).echo(0.06, 0.4).finish(0.42),
  // Bricks
  hit: () => new Clip(0.16).tone(880, { decay: 0.04, fm: 1.1 }).noise(2400, { decay: 0.02, gain: 0.35 }).finish(0.4),
  clank: () => new Clip(0.3).tone(260, { decay: 0.08, fm: 2.4, ratio: 1.73 }).tone(1210, { decay: 0.04, gain: 0.2 }).finish(0.5),
  smash: () => new Clip(0.45).tone(1046, { decay: 0.09, fm: 0.9, ratio: 2.4 }).noise(3300, { f1: 2100, decay: 0.07, gain: 0.7, q: 0.4 }).tone(1568, { at: 0.03, decay: 0.07, gain: 0.25 }).finish(0.55),
  freeze: () => new Clip(0.5).noise(1400, { f1: 3300, decay: 0.12, gain: 0.35, q: 0.2, attack: 0.03 }).tone(2350, { decay: 0.15, gain: 0.25, fm: 0.4, at: 0.05 }).finish(0.34),
  shatter: () => { const c = new Clip(0.7); [2093, 2637, 3136, 2489, 3520].forEach((f, i) => c.tone(f, { at: i * 0.022, decay: 0.09, gain: 0.25, fm: 0.8 })); return c.noise(3300, { decay: 0.12, gain: 0.7, q: 0.3 }).echo(0.05, 0.22).finish(0.58); },
  explosion: () => new Clip(0.8).tone(120, { f1: 42, slide: 0.08, decay: 0.24, gain: 1 }).noise(1200, { f1: 160, decay: 0.22, gain: 0.9 }).finish(0.8),
  thermal: () => new Clip(1).tone(150, { f1: 38, slide: 0.1, decay: 0.32, gain: 1 }).noise(3200, { f1: 260, decay: 0.3, gain: 0.8 }).tone(2637, { decay: 0.2, gain: 0.2, fm: 1 }).finish(0.88),
  chain: () => { const c = new Clip(0.4); for (let i = 0; i < 7; i++) c.noise(1500 + ((i * 977) % 1900), { at: i * 0.024, decay: 0.014, gain: 0.7, q: 0.2 }); return c.tone(1250, { f1: 320, slide: 0.05, decay: 0.09, gain: 0.3, fm: 3, ratio: 1.37 }).finish(0.5); },
  // Powers
  capsule: () => new Clip(0.4).tone(988, { decay: 0.06, fm: 0.5 }).tone(1319, { at: 0.06, decay: 0.09, gain: 0.5, fm: 0.4 }).finish(0.38),
  power: () => chord(new Clip(0.7), [523, 784, 1047, 1568], 0.035, 0.16).tone(260, { f1: 1040, slide: 0.12, decay: 0.16, gain: 0.35, fm: 0.8 }).echo(0.08, 0.2).finish(0.6),
  prism: () => { const c = new Clip(0.9); [1047, 1319, 1760].forEach((f, i) => c.tone(f, { at: 0.02 + i * 0.045, decay: 0.2, gain: 0.35, fm: 0.5, ratio: 2 })); return c.echo(0.09, 0.28).finish(0.45); },
  laser: () => new Clip(0.22).tone(1500, { f1: 900, slide: 0.05, decay: 0.07, fm: 2.2, ratio: 0.5 }).noise(3000, { decay: 0.03, gain: 0.3 }).finish(0.34),
  hole: () => new Clip(1.3).tone(220, { f1: 38, slide: 0.5, decay: 0.5, gain: 0.9, fm: 2.4, ratio: 0.51, attack: 0.1 }).noise(2400, { f1: 200, decay: 0.45, gain: 0.4, attack: 0.3 }).finish(0.7),
  // Danger
  barrier: () => new Clip(0.6).tone(660, { decay: 0.16, fm: 1.2, ratio: 1.5 }).tone(990, { at: 0.04, decay: 0.16, gain: 0.3 }).finish(0.55),
  lose: () => new Clip(1).tone(392, { f1: 98, slide: 0.25, decay: 0.32, gain: 0.7, fm: 0.8, ratio: 1.01 }).noise(500, { f1: 120, decay: 0.3, gain: 0.35 }).finish(0.7),
  life: () => chord(new Clip(0.8), [784, 988, 1319], 0.07, 0.2).finish(0.5),
  warn: () => new Clip(0.5).tone(740, { decay: 0.1, fm: 0.5 }).tone(740, { at: 0.17, decay: 0.1, fm: 0.5 }).finish(0.42),
  beam: () => new Clip(0.7).tone(170, { f1: 110, slide: 0.2, decay: 0.22, gain: 0.8, fm: 4, ratio: 0.5 }).noise(900, { decay: 0.2, gain: 0.4 }).finish(0.62),
  dark: () => new Clip(0.5).tone(300, { f1: 70, slide: 0.06, decay: 0.16, fm: 2, ratio: 0.51 }).finish(0.6),
  // Bosses
  bossHit: () => new Clip(0.4).tone(190, { f1: 95, slide: 0.04, decay: 0.11, gain: 0.9, fm: 1.6 }).tone(1400, { decay: 0.05, gain: 0.3, fm: 1.2 }).noise(2000, { decay: 0.04, gain: 0.4 }).finish(0.72),
  bossIn: () => new Clip(2.2).tone(55, { f1: 82, slide: 0.8, decay: 0.75, gain: 0.8, fm: 1.6, ratio: 1.005, attack: 0.25 }).noise(200, { f1: 1200, decay: 0.7, gain: 0.3, attack: 0.5 }).finish(0.75),
  bossPhase: () => new Clip(1.2).tone(98, { decay: 0.4, gain: 0.8, fm: 3, ratio: 1.41 }).noise(2600, { f1: 300, decay: 0.3, gain: 0.5 }).finish(0.8),
  bossDown: () => { const c = new Clip(2.4).tone(160, { f1: 30, slide: 0.4, decay: 0.7, gain: 1 }).noise(3000, { f1: 160, decay: 0.7, gain: 0.7 }); [523, 659, 784, 1046].forEach((f, i) => c.tone(f, { at: 0.55 + i * 0.12, decay: 0.45, gain: 0.25, fm: 0.4, ratio: 2 })); return c.finish(0.9); },
  // Interface
  tap: () => new Clip(0.1).tone(1180, { decay: 0.02, fm: 0.4 }).finish(0.24),
  pick: () => chord(new Clip(0.9), [523, 784, 1046, 1568], 0.05, 0.22).echo(0.11, 0.25).finish(0.55),
  unlock: () => chord(new Clip(1.1), [659, 988, 1319, 1976], 0.08, 0.26).echo(0.13, 0.3).finish(0.55),
  clear: () => chord(new Clip(1.2), [523, 659, 784, 1046], 0.075, 0.3).echo(0.15, 0.25).finish(0.55),
  victory: () => chord(new Clip(2.4), [392, 523, 659, 784, 1046, 1319], 0.13, 0.6).echo(0.26, 0.3).finish(0.65),
  defeat: () => chord(new Clip(2), [392, 330, 262, 196], 0.2, 0.42, 0.35, 0.9).finish(0.55),
} as const satisfies Record<string, () => Clip>;
export type SoundId = keyof typeof BANK;

/** Seamless ambient loop: every partial completes a whole number of cycles in the clip. */
export function ambience(notes: readonly number[], shimmer: number): Clip {
  const L = 12;
  const c = new Clip(L);
  const n = c.data.length;
  const whole = (f: number): number => Math.round(f * L) / L;
  notes.forEach((f, k) => {
    for (const [mult, gain] of [[1, 0.5], [1.004, 0.4], [2, 0.12], [3, 0.05 * shimmer]] as const) {
      const w = (TAU * whole(f * mult)) / RATE;
      const lfo = (TAU * (1 + (k % 3))) / n;
      const phase = k * 1.7;
      for (let i = 0; i < n; i++) c.data[i]! += Math.sin(w * i + phase) * gain * (0.6 + 0.4 * Math.sin(lfo * i + phase));
    }
  });
  let max = 0;
  for (const v of c.data) max = Math.max(max, Math.abs(v));
  for (let i = 0; i < n; i++) c.data[i]! *= 0.5 / max;
  return c;
}

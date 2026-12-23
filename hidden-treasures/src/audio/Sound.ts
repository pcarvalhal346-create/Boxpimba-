import { clamp } from '../core/math';
import type { Rarity } from '../treasures/catalog';
import type { Surface } from '../world/World';

/** Every sound is made here from noise and oscillators. Nothing exists until the first click. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private amb!: GainNode;
  private fx!: GainNode;
  private echo!: GainNode;
  private noise!: AudioBuffer;
  private sea!: GainNode;
  private seaTone!: BiquadFilterNode;
  private wash!: GainNode;
  private wind!: GainNode;
  private windTone!: BiquadFilterNode;
  private levels = { volume: 0.8, ambience: 0.7, effects: 0.8 };
  private gull = 6;

  start(): void {
    if (this.ctx) return void this.ctx.resume();
    let c: AudioContext;
    try {
      c = this.ctx = new AudioContext();
    } catch {
      return; // no audio device: the detector's screen and lights still tell everything
    }
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    comp.connect(c.destination);
    this.master = this.bus(comp);
    this.amb = this.bus(this.master);
    this.fx = this.bus(this.master);
    // brown-ish noise, looped
    this.noise = c.createBuffer(1, c.sampleRate * 6, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // a small room of echoes for the discovery chime
    this.echo = c.createGain();
    this.echo.gain.value = 0.32;
    for (const [t, g] of [[0.21, 0.42], [0.34, 0.34]] as const) {
      const dl = c.createDelay(1), fb = c.createGain(), lp = c.createBiquadFilter();
      dl.delayTime.value = t;
      fb.gain.value = g;
      lp.frequency.value = 2600;
      this.echo.connect(dl).connect(lp).connect(fb).connect(dl);
      lp.connect(this.fx);
    }
    const loop = (type: BiquadFilterType, f: number, q: number, rate: number): [GainNode, BiquadFilterNode] => {
      const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.noise;
      s.loop = true;
      s.playbackRate.value = rate;
      fl.type = type;
      fl.frequency.value = f;
      fl.Q.value = q;
      g.gain.value = 0;
      s.connect(fl).connect(g).connect(this.amb);
      s.start(0, Math.random() * 5);
      return [g, fl];
    };
    [this.sea, this.seaTone] = loop('lowpass', 420, 0.4, 0.45);
    [this.wash] = loop('bandpass', 2300, 0.5, 0.8);
    [this.wind, this.windTone] = loop('bandpass', 380, 0.9, 0.6);
    this.setLevels(this.levels);
  }
  suspend(): void {
    void this.ctx?.suspend();
  }
  setLevels(l: { volume: number; ambience: number; effects: number }): void {
    this.levels = l;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(l.volume ** 1.5, t, 0.03);
    this.amb.gain.setTargetAtTime(l.ambience ** 1.5, t, 0.03);
    this.fx.gain.setTargetAtTime(l.effects ** 1.5, t, 0.03);
  }

  /** `shore` metres to the waterline, `height` above the sea, `indoors` 0..1 */
  ambience(time: number, dt: number, shore: number, height: number, indoors: number): void {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime, near = 1 / (1 + Math.max(0, shore) * 0.045), room = 1 - indoors * 0.6;
    const roll = 0.55 + 0.45 * Math.sin(time * 0.55 - 0.7), hiss = Math.max(0, Math.sin(time * 0.55 + 0.5)) ** 2;
    this.sea.gain.setTargetAtTime((0.12 + 0.62 * near * (0.45 + 0.55 * roll)) * room, t, 0.15);
    this.seaTone.frequency.setTargetAtTime((260 + 520 * near * roll) * room, t, 0.2);
    this.wash.gain.setTargetAtTime(0.13 * near * near * (0.2 + hiss) * room * room, t, 0.12);
    const gust = 0.5 + 0.3 * Math.sin(time * 0.37) + 0.2 * Math.sin(time * 0.91 + 2);
    this.wind.gain.setTargetAtTime((0.05 + 0.02 * clamp(height, 0, 10)) * gust * room, t, 0.3);
    this.windTone.frequency.setTargetAtTime(300 + 320 * gust, t, 0.4);
    if ((this.gull -= dt) < 0) {
      this.gull = 9 + Math.random() * 16;
      if (indoors < 0.5) this.cry();
    }
  }

  step(s: Surface, run: boolean): void {
    const v = (run ? 1.25 : 1) * (0.85 + Math.random() * 0.3), r = 0.9 + Math.random() * 0.2;
    if (s === 'areia') {
      this.hush('lowpass', 1100 * r, 0.42 * v, 0.02, 0.16);
      this.hush('bandpass', 2600 * r, 0.06 * v, 0.03, 0.09, 0.02);
    }
    else if (s === 'molhada') {
      this.hush('bandpass', 620 * r, 0.4 * v, 0.008, 0.12);
      this.hush('highpass', 3400, 0.05 * v, 0.02, 0.08);
    } else if (s === 'relva') {
      this.hush('bandpass', 1700 * r, 0.22 * v, 0.015, 0.11);
      this.hush('highpass', 4200 * r, 0.06 * v, 0.03, 0.09, 0.03);
    } else if (s === 'agua') {
      this.hush('bandpass', 900 * r, 0.34 * v, 0.03, 0.28);
      this.tone('sine', 420 * r, 760 * r, 0.03, 0.09, 0.05);
    } else {
      this.tone('sine', 118 * r, 74, 0.2 * v, 0.11);
      this.hush('bandpass', 480 * r, 0.09 * v, 0.003, 0.06);
    }
  }
  /** detector signal; the pitch follows the metal once the detector can tell metals apart */
  beep(strength: number, id: number | null): void {
    const f = (id === null ? 560 : 300 + id * 7) * (1 + 0.26 * strength), l = 0.05 + 0.03 * (1 - strength);
    this.tone('triangle', f, f, 0.1 + 0.13 * strength, l, 0, 0.004);
    this.tone('sine', f * 2, f * 2, 0.035 + 0.03 * strength, l, 0, 0.004);
  }
  digIn(): void {
    this.hush('bandpass', 1400, 0.3, 0.012, 0.17);
    this.hush('lowpass', 320, 0.42, 0.01, 0.2);
    this.tone('sine', 130, 62, 0.22, 0.13);
  }
  digOut(): void {
    this.hush('bandpass', 850, 0.16, 0.06, 0.2);
    for (let i = 0; i < 7; i++) this.hush('bandpass', 1500 + Math.random() * 2200, 0.055, 0.002, 0.035, 0.2 + Math.random() * 0.33);
  }
  clink(): void {
    for (const [f, g] of [[2140, 0.07], [3310, 0.045], [5230, 0.03]] as const) this.tone('sine', f, f * 0.995, g, 0.5, 0, 0.002, true);
  }
  discover(r: Rarity): void {
    const k = ['comum', 'incomum', 'raro', 'epico', 'lendario', 'mitico'].indexOf(r);
    // a rising pentatonic phrase, one note longer for each rarity
    const scale = [392, 440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66];
    for (let i = 0; i < 3 + k; i++) {
      const f = scale[i + (k > 2 ? 1 : 0)]!, at = i * 0.105;
      this.tone('triangle', f, f, 0.11, 0.9, at, 0.008, true);
      this.tone('sine', f * 2, f * 2, 0.04, 0.6, at, 0.008, true);
      this.tone('sine', f * 3.01, f * 3, 0.012, 0.3, at, 0.004, true);
    }
    const end = (3 + k) * 0.105;
    for (const f of [196, 293.66, 392]) this.tone('sine', f, f, 0.055, 1.7, end - 0.1, 0.18, true);
  }
  coins(): void {
    for (let i = 0; i < 5; i++) this.tone('sine', 1900 + Math.random() * 1500, 1800, 0.05, 0.16, i * 0.055, 0.002, true);
  }
  upgrade(): void {
    [440, 554.37, 659.25].forEach((f, i) => this.tone('triangle', f, f, 0.1, 0.45, i * 0.09, 0.006, true));
  }
  click(): void {
    this.tone('sine', 620, 480, 0.06, 0.05);
  }
  deny(): void {
    this.tone('sine', 260, 210, 0.09, 0.14);
  }
  paper(): void {
    this.hush('highpass', 2400, 0.07, 0.05, 0.13);
    this.hush('bandpass', 1300, 0.05, 0.03, 0.1, 0.08);
  }
  wood(): void {
    this.tone('sine', 190, 120, 0.16, 0.09);
    this.hush('bandpass', 700, 0.08, 0.004, 0.06);
  }
  brush(): void {
    this.hush('bandpass', 3000 + Math.random() * 900, 0.05, 0.03, 0.08);
  }
  flag(): void {
    this.hush('lowpass', 700, 0.22, 0.005, 0.1);
    this.tone('sine', 300, 180, 0.1, 0.08);
  }

  private bus(to: AudioNode): GainNode {
    const g = this.ctx!.createGain();
    g.gain.value = 0;
    g.connect(to);
    return g;
  }
  private tone(type: OscillatorType, f0: number, f1: number, gain: number, len: number, delay = 0, attack = 0.005, wet = false): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + len);
    o.connect(g).connect(this.fx);
    if (wet) g.connect(this.echo);
    o.start(t);
    o.stop(t + attack + len + 0.02);
  }
  private hush(type: BiquadFilterType, f: number, gain: number, attack: number, len: number, delay = 0): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const t = c.currentTime + delay, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise;
    fl.type = type;
    fl.frequency.value = f;
    fl.Q.value = 0.8;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + len);
    s.connect(fl).connect(g).connect(this.fx);
    s.start(t, Math.random() * 5);
    s.stop(t + attack + len + 0.02);
  }
  private cry(): void {
    const c = this.ctx!;
    if (c.state !== 'running') return;
    const pan = c.createStereoPanner(), out = c.createGain();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    out.gain.value = 0.02 + Math.random() * 0.02;
    out.connect(pan).connect(this.amb);
    const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const t = c.currentTime + i * 0.34, o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
      o.type = 'sawtooth';
      f.type = 'bandpass';
      f.frequency.value = 1700;
      f.Q.value = 2.5;
      o.frequency.setValueAtTime(880, t);
      o.frequency.linearRampToValueAtTime(1420, t + 0.07);
      o.frequency.linearRampToValueAtTime(960, t + 0.27);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1, t + 0.05);
      g.gain.linearRampToValueAtTime(0, t + 0.28);
      o.connect(f).connect(g).connect(out);
      o.start(t);
      o.stop(t + 0.3);
    }
    setTimeout(() => pan.disconnect(), n * 340 + 500);
  }
}

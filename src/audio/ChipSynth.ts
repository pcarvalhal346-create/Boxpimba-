/**
 * 8-bit console-style synthesiser (CLAUDE.md IX.1): 2 pulse channels (duty 12.5/25/50/75 %),
 * triangle, noise (kick/snare/hat voices). Songs are tracker data (assets/music/*.json) and are
 * pre-rendered once to AudioBuffers with OfflineAudioContext, so combat costs ~no CPU.
 */
export interface Song {
  id: string;
  bpm: number;
  /** rows per beat (4 = sixteenth notes) */
  rpb: number;
  loop: boolean;
  /** pulse duty per channel (0.125 | 0.25 | 0.5 | 0.75) */
  duty: [number, number];
  vol: { p1: number; p2: number; tri: number; noise: number };
  patterns: Record<string, { p1?: string; p2?: string; tri?: string; noise?: string }>;
  order: string[];
}

const NOTE: Record<string, number> = {
  C: 0,
  'C#': 1,
  D: 2,
  'D#': 3,
  E: 4,
  F: 5,
  'F#': 6,
  G: 7,
  'G#': 8,
  A: 9,
  'A#': 10,
  B: 11,
};

export function noteHz(tok: string): number {
  const m = /^([A-G]#?)(-?\d)$/.exec(tok);
  if (!m) return 0;
  const midi = (Number(m[2]) + 1) * 12 + NOTE[m[1]!]!;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function pulseWave(ctx: BaseAudioContext, duty: number): PeriodicWave {
  const n = 64;
  const real = new Float32Array(n),
    imag = new Float32Array(n);
  for (let k = 1; k < n; k++) real[k] = (2 * Math.sin(k * Math.PI * duty)) / (k * Math.PI);
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

/** NES-like 4-bit stepped triangle, built as a periodic wave so it keeps its slightly gritty tone */
function triWave(ctx: BaseAudioContext): PeriodicWave {
  const n = 32;
  const real = new Float32Array(n),
    imag = new Float32Array(n);
  for (let k = 1; k < n; k += 2) imag[k] = (8 / (Math.PI * Math.PI * k * k)) * (((k - 1) / 2) % 2 ? -1 : 1);
  return ctx.createPeriodicWave(real, imag);
}

export function noiseBuffer(ctx: BaseAudioContext, seconds: number, short = false): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  // 15-bit LFSR like the console noise channel; "short" mode uses the 6-bit tap (metallic)
  let reg = 1;
  const period = 8;
  let v = 0;
  for (let i = 0; i < len; i++) {
    if (i % period === 0) {
      const bit = (reg ^ (reg >> (short ? 6 : 1))) & 1;
      reg = (reg >> 1) | (bit << 14);
      v = reg & 1 ? 0.8 : -0.8;
    }
    d[i] = v;
  }
  return buf;
}

function tokens(s: string | undefined): string[] {
  return s ? s.trim().split(/\s+/) : [];
}

export async function renderSong(song: Song, sampleRate = 44100): Promise<AudioBuffer> {
  const rowSec = 60 / song.bpm / song.rpb;
  let rows = 0;
  for (const name of song.order) {
    const p = song.patterns[name];
    if (!p) throw new Error(`pattern ${name} missing in ${song.id}`);
    rows += Math.max(tokens(p.p1).length, tokens(p.p2).length, tokens(p.tri).length, tokens(p.noise).length);
  }
  const tail = song.loop ? 0 : 0.6;
  const ctx = new OfflineAudioContext(1, Math.ceil((rows * rowSec + tail) * sampleRate), sampleRate);
  const master = ctx.createGain();
  master.gain.value = 0.8;
  master.connect(ctx.destination);
  const waves = [pulseWave(ctx, song.duty[0]), pulseWave(ctx, song.duty[1])];
  const tri = triWave(ctx);
  const noiseL = noiseBuffer(ctx, 1);
  const noiseS = noiseBuffer(ctx, 1, true);

  const tone = (wave: PeriodicWave, hz: number, t0: number, dur: number, vol: number, decay: boolean): void => {
    const o = ctx.createOscillator();
    o.setPeriodicWave(wave);
    o.frequency.value = hz;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.004);
    if (decay) g.gain.setTargetAtTime(vol * 0.55, t0 + 0.02, 0.12);
    g.gain.setValueAtTime(decay ? vol * 0.55 : vol, Math.max(t0 + 0.005, t0 + dur - 0.02));
    g.gain.linearRampToValueAtTime(0, t0 + dur);
    o.connect(g).connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.01);
  };
  const drum = (kind: string, t0: number, vol: number): void => {
    if (kind === 'k') {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(160, t0);
      o.frequency.exponentialRampToValueAtTime(40, t0 + 0.12);
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol * 0.9, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
      o.connect(g).connect(master);
      o.start(t0);
      o.stop(t0 + 0.15);
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = kind === 'h' ? noiseS : noiseL;
    const f = ctx.createBiquadFilter();
    f.type = kind === 'h' ? 'highpass' : 'bandpass';
    f.frequency.value = kind === 'h' ? 7000 : 1800;
    const g = ctx.createGain();
    const len = kind === 'h' ? 0.04 : kind === 'o' ? 0.18 : 0.12;
    g.gain.setValueAtTime(vol * (kind === 'h' ? 0.45 : 0.8), t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + len);
    src.connect(f).connect(g).connect(master);
    src.start(t0, ((t0 * 7919) % 0.8) + 0.01);
    src.stop(t0 + len + 0.01);
  };

  let row0 = 0;
  for (const name of song.order) {
    const p = song.patterns[name]!;
    const chans: [string, string[]][] = [
      ['p1', tokens(p.p1)],
      ['p2', tokens(p.p2)],
      ['tri', tokens(p.tri)],
      ['noise', tokens(p.noise)],
    ];
    let len = 0;
    for (const [ch, toks] of chans) {
      len = Math.max(len, toks.length);
      for (let i = 0; i < toks.length; i++) {
        const tok = toks[i]!;
        if (tok === '.' || tok === '-') continue;
        const t0 = (row0 + i) * rowSec;
        if (ch === 'noise') {
          drum(tok, t0, song.vol.noise);
          continue;
        }
        // note length: until the next non-sustain token
        let j = i + 1;
        while (j < toks.length && toks[j] === '.') j++;
        const dur = (j - i) * rowSec * 0.95;
        const hz = noteHz(tok);
        if (!hz) continue;
        if (ch === 'tri') tone(tri, hz, t0, dur, song.vol.tri, false);
        else tone(waves[ch === 'p1' ? 0 : 1]!, hz, t0, dur, ch === 'p1' ? song.vol.p1 : song.vol.p2, true);
      }
    }
    row0 += len;
  }
  return ctx.startRendering();
}

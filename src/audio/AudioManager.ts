import { noiseBuffer, renderSong, type Song } from './ChipSynth';

const sfxUrls = import.meta.glob<string>('../../assets/sfx/*.wav', { eager: true, import: 'default', query: '?url' });
const songs = import.meta.glob<Song>('../../assets/music/*.json', { eager: true, import: 'default' });

export type Bus = 'music' | 'sfx' | 'crowd';
const MAX_VOICES = 12;

/**
 * Web Audio mixer (CLAUDE.md IX.1): music / sfx / crowd buses with independent volume, light
 * master compressor, a voice limit for one-shots, and unlock on the first user gesture.
 */
export class AudioManager {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private buses!: Record<Bus, GainNode>;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly music = new Map<string, AudioBuffer>();
  private musicSrc: AudioBufferSourceNode | null = null;
  private musicId = '';
  private crowdGain: GainNode | null = null;
  private crowdFilter: BiquadFilterNode | null = null;
  private voices = 0;
  private readonly vol: Record<Bus, number> = { music: 0.7, sfx: 0.9, crowd: 0.6 };
  private wantMusic = '';
  ready = false;

  /** must be called from inside a user gesture handler */
  async unlock(): Promise<void> {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor({ latencyHint: 'interactive' });
      const c = this.ctx;
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 3;
      this.master = c.createGain();
      this.master.connect(comp).connect(c.destination);
      this.buses = { music: c.createGain(), sfx: c.createGain(), crowd: c.createGain() };
      for (const b of ['music', 'sfx', 'crowd'] as Bus[]) {
        this.buses[b].gain.value = this.vol[b];
        this.buses[b].connect(this.master);
      }
      // a silent buffer started inside the gesture unlocks iOS
      const s = c.createBufferSource();
      s.buffer = c.createBuffer(1, 1, 22050);
      s.connect(c.destination);
      s.start();
      void this.loadAll();
    }
    if (this.ctx.state !== 'running') {
      try {
        await this.ctx.resume();
      } catch {
        /* resumed on the next gesture */
      }
    }
  }

  private async loadAll(): Promise<void> {
    const c = this.ctx!;
    await Promise.all(
      Object.entries(sfxUrls).map(async ([path, url]) => {
        const name = path.split('/').pop()!.replace('.wav', '');
        try {
          const data = await (await fetch(url)).arrayBuffer();
          this.buffers.set(name, await c.decodeAudioData(data));
        } catch {
          /* a missing sfx must never break the game */
        }
      }),
    );
    this.startCrowd();
    // pre-render tracker songs once (OfflineAudioContext) — cheap at play time, robust on iOS
    for (const song of Object.values(songs)) {
      try {
        this.music.set(song.id, await renderSong(song, c.sampleRate));
      } catch {
        /* keep going without this track */
      }
      if (this.wantMusic === song.id) this.playMusic(song.id);
    }
    this.ready = true;
  }

  suspend(): void {
    void this.ctx?.suspend();
  }
  resume(): void {
    if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
  }

  setVolume(bus: Bus, v: number): void {
    this.vol[bus] = v;
    if (this.ctx) this.buses[bus].gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  play(name: string, gain = 1, rate = 1): void {
    const c = this.ctx;
    const buf = this.buffers.get(name);
    if (!c || !buf || c.state !== 'running' || this.voices >= MAX_VOICES) return;
    const s = c.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = rate;
    const g = c.createGain();
    g.gain.value = gain;
    s.connect(g).connect(this.buses.sfx);
    this.voices++;
    s.onended = () => this.voices--;
    s.start();
  }

  /** short synthesised chip blips for sounds without a sample (tells, count beeps, bell, whoosh) */
  blip(kind: 'tell_low' | 'tell_high' | 'count' | 'bell' | 'whoosh' | 'whiff' | 'tap', pitch = 0): void {
    const c = this.ctx;
    if (!c || c.state !== 'running' || this.voices >= MAX_VOICES) return;
    const t = c.currentTime;
    const out = c.createGain();
    out.connect(this.buses.sfx);
    this.voices++;
    let end = 0.2;
    if (kind === 'bell') {
      for (const [f, v] of [
        [1320, 0.25],
        [2640, 0.08],
        [3960, 0.05],
      ] as const) {
        const o = c.createOscillator();
        o.type = 'sine';
        o.frequency.value = f;
        const g = c.createGain();
        g.gain.setValueAtTime(v, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
        o.connect(g).connect(out);
        o.start(t);
        o.stop(t + 1.25);
      }
      end = 1.3;
    } else if (kind === 'whoosh' || kind === 'whiff') {
      const s = c.createBufferSource();
      s.buffer = noiseBuffer(c, 0.25);
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 2;
      f.frequency.setValueAtTime(kind === 'whoosh' ? 600 : 1200, t);
      f.frequency.exponentialRampToValueAtTime(kind === 'whoosh' ? 2400 : 400, t + 0.18);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      s.connect(f).connect(g).connect(out);
      s.start(t);
      s.stop(t + 0.25);
      end = 0.25;
    } else {
      const o = c.createOscillator();
      o.type = 'square';
      const g = c.createGain();
      let f0 = 440,
        f1 = 440,
        d = 0.08,
        v = 0.12;
      if (kind === 'tell_low') [f0, f1, d] = [220, 165, 0.09];
      if (kind === 'tell_high') [f0, f1, d, v] = [330, 660, 0.14, 0.14];
      if (kind === 'count') [f0, f1, d] = [440 * Math.pow(2, pitch / 12), 440 * Math.pow(2, pitch / 12), 0.12];
      if (kind === 'tap') [f0, f1, d, v] = [880, 990, 0.03, 0.06];
      o.frequency.setValueAtTime(f0, t);
      o.frequency.linearRampToValueAtTime(f1, t + d);
      g.gain.setValueAtTime(v, t);
      g.gain.setValueAtTime(v, t + d * 0.8);
      g.gain.linearRampToValueAtTime(0, t + d);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + d + 0.01);
      end = d + 0.02;
    }
    setTimeout(
      () => {
        this.voices--;
        out.disconnect();
      },
      end * 1000 + 50,
    );
  }

  playMusic(id: string): void {
    this.wantMusic = id;
    const c = this.ctx;
    if (!c) return;
    if (this.musicId === id && this.musicSrc) return;
    this.stopMusic();
    const buf = this.music.get(id);
    if (!buf) return; // will start when rendering finishes
    const s = c.createBufferSource();
    s.buffer = buf;
    s.loop = (Object.values(songs).find((x) => x.id === id)?.loop ?? true) as boolean;
    s.connect(this.buses.music);
    s.start();
    this.musicSrc = s;
    this.musicId = id;
  }

  stopMusic(): void {
    this.wantMusic = this.wantMusic && this.musicSrc ? '' : this.wantMusic;
    if (this.musicSrc) {
      try {
        this.musicSrc.stop();
      } catch {
        /* already stopped */
      }
      this.musicSrc.disconnect();
    }
    this.musicSrc = null;
    this.musicId = '';
  }

  /** continuous filtered crowd murmur (procedural noise is allowed for crowd audio, CLAUDE.md II.2) */
  private startCrowd(): void {
    const c = this.ctx!;
    const len = c.sampleRate * 3;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) {
      b = 0.985 * b + 0.15 * (Math.random() * 2 - 1); // brownish noise
      d[i] = b;
    }
    const s = c.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    this.crowdFilter = c.createBiquadFilter();
    this.crowdFilter.type = 'bandpass';
    this.crowdFilter.frequency.value = 500;
    this.crowdFilter.Q.value = 0.7;
    this.crowdGain = c.createGain();
    this.crowdGain.gain.value = 0;
    s.connect(this.crowdFilter).connect(this.crowdGain).connect(this.buses.crowd);
    s.start();
  }

  /** crowd level 0 (silent) .. 1 (murmur) .. 3 (roar) */
  crowd(level: number, attack = 0.15): void {
    const c = this.ctx;
    if (!c || !this.crowdGain || !this.crowdFilter) return;
    this.crowdGain.gain.setTargetAtTime(0.25 * level, c.currentTime, attack);
    this.crowdFilter.frequency.setTargetAtTime(450 + level * 250, c.currentTime, attack);
    if (level > 1) this.crowdGain.gain.setTargetAtTime(0.25, c.currentTime + 0.8, 0.6);
  }
}

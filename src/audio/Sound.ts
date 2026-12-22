import { Howl, Howler } from 'howler';
import type { BiomeId } from '../levels/types';
import { BANK, RATE, ambience, wavDataUri, type SoundId } from './synth';

const PADS: Readonly<Record<BiomeId, readonly [readonly number[], number]>> = {
  nexus: [[110, 164.8, 246.9, 277.2], 1],
  abyss: [[82.4, 123.5, 185, 220], 0.4],
  solar: [[98, 146.8, 174.6, 233.1], 1.6],
};

export class Sound {
  private bank: Howl | null = null;
  private readonly pads = new Map<BiomeId, Howl>();
  private playing: BiomeId | null = null;
  private readonly last = new Map<SoundId, number>();
  private volume = 0.8;
  private music = 0.5;

  /** Synthesises everything into one sprite sheet. About 0.1 s of work, done once while idle. */
  prepare(): void {
    if (this.bank) return;
    const ids = Object.keys(BANK) as SoundId[];
    const clips = ids.map((id) => BANK[id]());
    const gap = Math.floor(RATE * 0.05);
    const all = new Float32Array(clips.reduce((n, c) => n + c.data.length + gap, 0));
    const sprite: Record<string, [number, number]> = {};
    let o = 0;
    clips.forEach((c, i) => {
      all.set(c.data, o);
      sprite[ids[i]!] = [(o / RATE) * 1000, (c.data.length / RATE) * 1000];
      o += c.data.length + gap;
    });
    this.bank = new Howl({ src: [wavDataUri(all)], sprite, format: ['wav'], pool: 14, volume: this.volume });
  }
  setVolumes(sound: number, music: number): void {
    this.volume = sound;
    this.music = music;
    this.bank?.volume(sound);
    for (const [id, h] of this.pads) if (id === this.playing) h.volume(music * 0.55);
    if (music === 0) this.stopPads();
    else if (this.playing) this.ambience(this.playing);
  }
  play(id: SoundId, rate = 1, gain = 1): void {
    if (!this.bank || this.volume <= 0) return;
    // The same sound twice within a few milliseconds only gets louder and muddier
    const now = performance.now();
    if (now - (this.last.get(id) ?? -1e9) < 34) return;
    this.last.set(id, now);
    const h = this.bank.play(id);
    this.bank.rate(rate, h);
    if (gain !== 1) this.bank.volume(this.volume * gain, h);
  }
  ambience(id: BiomeId): void {
    const changed = this.playing !== id;
    this.playing = id;
    if (this.music <= 0) return;
    let h = this.pads.get(id);
    if (!h) {
      const [notes, shimmer] = PADS[id];
      h = new Howl({ src: [wavDataUri(ambience(notes, shimmer).data)], format: ['wav'], loop: true, volume: 0 });
      this.pads.set(id, h);
    }
    if (changed) for (const [other, p] of this.pads) if (other !== id && p.playing()) { p.fade(p.volume(), 0, 900); p.once('fade', () => { if (this.playing !== other) p.stop(); }); }
    if (!h.playing()) {
      h.play();
      h.fade(0, this.music * 0.55, 1600);
    }
  }
  private stopPads(): void {
    for (const p of this.pads.values()) p.stop();
  }
  /** Silences everything while the app is in the background */
  suspend(hidden: boolean): void {
    Howler.mute(hidden);
    const ctx = Howler.ctx as AudioContext | null;
    if (!ctx) return;
    if (hidden) void ctx.suspend().catch(() => {});
    else void ctx.resume().catch(() => {});
  }
}

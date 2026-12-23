import { Sound } from '../audio/Sound';
import { Director } from '../effects/Director';
import { Run } from '../gameplay/Run';
import type { World } from '../gameplay/World';
import { Input } from '../input/Input';
import { stageInfo } from '../levels/generator';
import { CheckpointStore } from '../meta/checkpoint';
import { ProfileStore, recordRun, upgradePool, type Profile } from '../meta/profile';
import { AUTO_STEPS, QUALITY, type QualityLevel } from '../config/visuals';
import { GameView } from '../rendering/GameView';
import { Renderer } from '../rendering/Renderer';
import { Tutorial } from '../ui/Tutorial';
import { Ui, type UiHost } from '../ui/Ui';
import { el } from '../ui/dom';
import { GameLoop, SIM_DT } from './GameLoop';

type Mode = 'menu' | 'run' | 'tutorial' | 'showcase';
const HUD_HEIGHT = 92;

const storage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** Wires simulation, view, input and interface together. The only file that knows about all of them. */
export class Game implements UiHost {
  readonly store = new ProfileStore(storage());
  readonly checkpoints = new CheckpointStore(storage());
  readonly loop: GameLoop;
  readonly renderer: Renderer;
  readonly view: GameView;
  readonly director: Director;
  readonly sound = new Sound();
  readonly input: Input;
  readonly ui: Ui;
  run: Run | null = null;
  mode: Mode = 'menu';
  paused = false;
  private lesson: Tutorial | null = null;
  private ending = 0;
  private hidden = false;
  /** Index into AUTO_STEPS */
  private autoStep: number;
  /** Running average while playing, seconds */
  private frameTime = 0;
  private slowFrames = 0;
  private frames = 0;
  private readonly probe = document.createElement('div');

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.view = new GameView(() => this.renderer);
    this.renderer = new Renderer(canvas, this.view.scene);
    this.loop = new GameLoop({ step: (dt) => this.tick(dt), render: (dt, a) => this.render(dt, a) });
    this.director = new Director(this.view, this.renderer, this.sound, this.loop);
    const modest = (navigator.hardwareConcurrency || 8) <= 4 || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
    this.autoStep = modest ? 1 : 0;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches && this.store.status === 'new') this.profile.settings.shake = false;

    // Safe-area insets are only available to CSS: read them back through a hidden element
    this.probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:var(--st);padding-bottom:var(--sb)';
    document.body.append(this.probe);

    this.input = new Input(canvas, {
      toArenaX: (x) => this.renderer.toArenaX(x),
      unitsPerPixel: () => this.renderer.unitsPerPixel,
      paddle: () => this.world?.paddle ?? { x: 0, width: 2.6 },
      enabled: () => !this.paused && (this.mode === 'run' ? this.run!.state === 'playing' : this.mode === 'tutorial'),
    }, () => this.back());
    this.ui = new Ui(uiRoot, this);

    this.settingsChanged();
    this.resize();
    addEventListener('resize', () => this.resize());
    window.visualViewport?.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => this.background(document.hidden));
    addEventListener('pagehide', () => this.background(true));
    addEventListener('pageshow', () => this.background(document.hidden));
    addEventListener('blur', () => { if (!document.hidden) this.pause(); });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.pause(); this.loop.stop(); });
    canvas.addEventListener('webglcontextrestored', () => { this.view.arena.bakeSky(this.renderer.gl); if (!this.hidden) this.loop.start(); });

    const idle = (window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 300))) as (f: () => void) => void;
    idle(() => { this.sound.prepare(); this.sound.setVolumes(this.profile.settings.sound, this.profile.settings.music); });
    this.menu();
    this.loop.start();
  }

  get profile(): Profile {
    return this.store.profile;
  }
  get persistent(): boolean {
    return this.store.persistent;
  }
  get hasCheckpoint(): boolean {
    return this.checkpoints.current !== null;
  }
  get world(): World | null {
    return this.mode === 'run' ? this.run?.world ?? null : this.mode === 'tutorial' ? this.lesson?.world ?? null : null;
  }

  // ───────────────────────── frame

  /** One simulation step */
  tick(dt: number): void {
    const w = this.world;
    if (!w) return;
    this.input.update(dt);
    if (this.lesson && !this.lesson.canLaunch) this.input.consumeAction();
    w.step(dt, this.input.state);
    this.input.consumeAction();
    this.lesson?.update(dt);
    this.drain(w);
    if (this.ending > 0 && (this.ending -= dt) <= 0) this.finish(false);
  }

  private drain(w: World): void {
    // Handlers can start a new level and queue more events, so index instead of iterating a copy
    for (let i = 0; i < w.events.length; i++) {
      const e = w.events[i]!;
      this.director.handle(e, w);
      this.lesson?.event(e);
      if (this.mode !== 'run') continue;
      if (e.type === 'powerUp') this.ui.hud.power(e.id);
      else if (e.type === 'freeze') this.ui.hud.explainIce();
      else if (e.type === 'lightSplit') {
        this.ui.hud.explainLight();
        if (e.rays.some((r) => r.mirrored)) this.ui.hud.explainMirror();
      } else if (e.type === 'brickSpawned' && w.boss && e.brick.type === 'prism') this.ui.hud.explainBossLight();
      else if (e.type === 'brickBlocked' && e.brick.key) this.ui.hud.explainSeal();
      if (e.type === 'levelStarted' && !w.boss) {
        const info = stageInfo(this.run!.stage);
        this.ui.hud.announce(e.name, w.level.modifier ?? info.biome.name, 2.6);
      } else if (e.type === 'bossIntro') {
        this.ui.hud.announce(e.name, w.boss!.info.hint, 3.4, true);
      } else if (e.type === 'runOver') this.ending = 1.1;
      else if (e.type === 'levelDone') {
        w.events.length = 0;
        this.stageDone();
        return;
      }
    }
    w.events.length = 0;
  }

  private render(dt: number, alpha: number): void {
    const live = !this.paused;
    const w = this.world;
    this.director.update(live ? dt : 0, live && this.mode === 'run');
    // Slow motion slows the pieces in the air too, not just the simulation
    this.view.update(w, live ? dt * this.loop.timeScale : 0, live ? alpha * SIM_DT : 0);
    if (this.mode === 'run' && w) this.ui.hud.update(w, this.run!.stage, this.profile.stats.runs === 0, dt);
    if (this.mode === 'run' && live && this.view.aiming) this.ui.hud.explainAim();
    this.renderer.render(dt, this.view.reflection);
    this.watchSpeed(dt);
  }

  /** Auto quality: steps down when the device clearly can't keep up. Never back up, to avoid flickering between levels. */
  private watchSpeed(dt: number): void {
    if (this.mode === 'run' && !this.paused) this.frameTime += (dt - this.frameTime) * (this.frameTime ? 0.02 : 1);
    if (this.profile.settings.quality !== 'auto' || this.loop.maxFps || this.paused) return;
    this.frames++;
    if (dt > 1 / 48) this.slowFrames++;
    if (this.frames < 150) return;
    if (this.slowFrames > 60 && this.autoStep < AUTO_STEPS.length - 1) {
      this.autoStep++;
      this.applyQuality();
    }
    this.frames = this.slowFrames = 0;
  }

  // ───────────────────────── flow

  private enter(mode: Mode): void {
    this.mode = mode;
    this.paused = false;
    this.ending = 0;
    this.loop.simulate = true;
    this.input.reset();
    this.director.reset();
    this.loop.maxFps = mode === 'run' || mode === 'tutorial' ? 0 : 40;
    this.frames = this.slowFrames = 0;
    if (mode !== 'tutorial') {
      this.lesson?.root.remove();
      this.lesson = null;
      this.ui.root.querySelector('.skip')?.remove();
    }
    this.ui.hud.show(mode === 'run');
  }

  menu(): void {
    this.run = null;
    this.view.setBiome('nexus');
    this.view.presentHero();
    this.enter('menu');
    this.ui.menu();
    this.sound.ambience('nexus');
  }
  play(): void {
    if (!this.profile.tutorialDone) {
      this.tutorial();
      return;
    }
    const old = this.checkpoints.current;
    if (old) {
      // The abandoned run still pays out what it earned
      recordRun(this.profile, Run.restore(old).summary(false), Date.now());
      this.store.save();
    }
    const p = this.profile;
    this.begin(new Run({ seed: crypto.getRandomValues(new Uint32Array(1))[0]!, paddle: p.paddle, ball: p.ball, pool: upgradePool(p) }));
  }
  resumeSaved(): void {
    const c = this.checkpoints.current;
    if (c) this.begin(Run.restore(c));
  }
  begin(run: Run): void {
    this.run = run;
    this.view.present(null);
    this.enter('run');
    this.ui.close();
    this.ui.hud.reset(run.world.score);
    this.view.paddle.resetParts(run.build.stacks);
    this.sound.ambience(run.world.level.biome);
    if (run.state === 'choosing') {
      run.world.events.length = 0;
      this.view.startLevel(run.world);
      this.offer();
    } else {
      this.checkpoints.set(run.checkpoint());
      this.drain(run.world);
    }
  }
  private stageDone(): void {
    const run = this.run!;
    run.completeStage();
    if (run.state === 'won') {
      this.finish(true);
      return;
    }
    this.checkpoints.set(run.checkpoint());
    if (run.state === 'choosing') this.offer();
    else this.nextStage();
  }
  private offer(): void {
    this.input.reset();
    this.loop.simulate = false;
    this.loop.maxFps = 30;
    this.ui.hud.show(false);
    this.ui.choose(this.run!);
  }
  choose(id: string): void {
    const run = this.run;
    if (!run || run.state !== 'choosing') return;
    run.choose(id);
    this.nextStage();
  }
  private nextStage(): void {
    const run = this.run!;
    this.ui.close();
    this.ui.hud.show(true);
    this.input.reset();
    this.director.reset();
    this.loop.simulate = !this.paused;
    this.loop.maxFps = 0;
    this.checkpoints.set(run.checkpoint());
    this.sound.ambience(run.world.level.biome);
    this.drain(run.world);
  }
  private finish(won: boolean): void {
    const run = this.run;
    if (!run) return;
    this.ending = 0;
    const summary = run.summary(won);
    const rewards = recordRun(this.profile, summary, Date.now());
    this.store.save();
    this.checkpoints.set(null);
    this.sound.play(won ? 'victory' : 'defeat');
    this.run = null;
    this.view.presentHero();
    this.enter('menu');
    this.ui.result(summary, rewards);
  }
  abandon(): void {
    this.finish(false);
  }

  tutorial(): void {
    this.run = null;
    this.view.present(null);
    this.lesson?.root.remove();
    this.ui.root.querySelector('.skip')?.remove();
    const first = !this.profile.tutorialDone;
    const done = (): void => {
      this.profile.tutorialDone = true;
      this.store.save();
      if (first) this.play();
      else this.menu();
    };
    this.lesson = new Tutorial(done);
    this.enter('tutorial');
    this.ui.close();
    this.ui.root.append(this.lesson.root, el('button', { class: 'link skip', 'data-id': 'skip', click: done }, first ? 'Saltar' : 'Sair'));
    this.drain(this.lesson.world);
  }

  pause(): void {
    if (this.mode !== 'run' || this.paused || !this.run) return;
    // An upgrade choice is already a pause; only an explicit back press opens the menu over it
    this.paused = true;
    this.loop.simulate = false;
    // Nothing moves behind the pause menu
    this.loop.maxFps = 10;
    this.input.reset();
    this.ui.hud.show(false);
    this.ui.pause();
  }
  unpause(): void {
    if (!this.paused || !this.run) return;
    this.paused = false;
    this.loop.maxFps = 0;
    this.input.reset();
    if (this.run.state === 'choosing') {
      this.offer();
      return;
    }
    this.loop.simulate = true;
    this.ui.close();
    this.ui.hud.show(true);
  }
  /** Escape and the Android back button. Returns false when the app should close. */
  back(): boolean {
    if (this.mode === 'tutorial') {
      this.menu();
      return true;
    }
    if (this.ui.goBack()) return true;
    if (this.mode === 'run') {
      this.pause();
      return true;
    }
    return false;
  }

  /** App hidden or shown again: stops everything, saves, and waits for the player to resume */
  background(hidden: boolean): void {
    if (this.hidden === hidden) return;
    this.hidden = hidden;
    this.sound.suspend(hidden);
    if (hidden) {
      if (this.run?.state === 'playing') this.pause();
      this.input.reset();
      this.store.save();
      this.loop.stop();
    } else if (!this.renderer.gl.getContext().isContextLost()) this.loop.start();
  }

  // ───────────────────────── UiHost services

  present(item: Parameters<GameView['present']>[0]): void {
    this.mode = item ? 'showcase' : 'menu';
    if (item) this.view.present(item);
    else this.view.presentHero();
  }
  blip(id: 'tap' | 'pick' | 'unlock'): void {
    this.sound.play(id);
  }
  save(): void {
    this.store.save();
  }
  resetProgress(): void {
    this.store.reset();
    this.checkpoints.set(null);
  }
  settingsChanged(): void {
    const s = this.profile.settings;
    this.director.shakeOn = s.shake;
    this.director.hapticsOn = s.haptics;
    this.view.aimOn = s.aim;
    this.input.sensitivity = s.sensitivity;
    this.sound.setVolumes(s.sound, s.music);
    this.applyQuality();
  }
  /** What is really being drawn and how fast it ran while playing; fps 0 = not measured yet */
  get graphics(): { id: QualityLevel['id']; glass: boolean; fps: number } {
    return { id: this.quality.id, glass: this.quality.glass > 0, fps: this.frameTime ? Math.round(1 / this.frameTime) : 0 };
  }
  private get quality(): QualityLevel {
    const s = this.profile.settings.quality;
    return s === 'auto' ? AUTO_STEPS[this.autoStep]! : QUALITY[s];
  }
  private applyQuality(): void {
    const q = this.quality;
    this.renderer.setQuality(q);
    this.view.setQuality(q, this.renderer.pixelRatio);
    this.connectMirror();
    this.view.setGlass(this.renderer.setGlass(q.glass));
    this.renderer.warmUp();
    this.director.particles = q.particles;
  }
  private connectMirror(): void {
    const { gl, mirror } = this.renderer;
    this.view.arena.setMirror(mirror?.texture ?? null, gl.domElement.width, gl.domElement.height);
  }
  private resize(): void {
    const css = getComputedStyle(this.probe);
    const px = (v: string): number => parseFloat(v) || 0;
    this.renderer.resize(innerWidth, innerHeight, { top: px(css.paddingTop) + HUD_HEIGHT, bottom: px(css.paddingBottom) });
    this.view.arena.resize(this.renderer.aspect);
    this.connectMirror();
    // Between the title and the buttons, whatever the screen's shape
    this.view.hero.y = this.renderer.toArenaY(innerHeight * 0.55);
  }
}

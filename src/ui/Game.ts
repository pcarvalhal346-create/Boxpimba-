import { Fight } from '../combat/Fight';
import type { SimEvent } from '../combat/events';
import type { FighterData } from '../combat/types';
import { GameLoop } from '../core/GameLoop';
import { Btn, emptyInput } from '../core/input';
import { TOZE } from '../data/fighters/toze';
import { STR, FIGHTER_TEXT } from '../data/strings.pt-PT';
import { AudioManager } from '../audio/AudioManager';
import { TouchInputManager } from '../input/TouchInputManager';
import { WebHaptics } from '../platform/Haptics';
import { Lifecycle } from '../platform/Lifecycle';
import { WebStorage } from '../platform/Storage';
import { SaveSystem } from '../save/SaveSystem';
import { AtlasStore } from '../render/Atlas';
import { FightView } from '../render/FightView';
import { Renderer } from '../render/Renderer';
import { button, h } from './dom';

type Screen =
  'loading' | 'splash' | 'menu' | 'prefight' | 'fight' | 'pause' | 'between' | 'result' | 'settings' | 'credits';

export interface TestHooks {
  game: Game;
  fight: () => Fight | null;
  setSpeed: (s: number) => void;
  press: (bits: number) => void;
  screen: () => Screen;
  stepFrames: (n: number, bits?: number) => void;
}

/**
 * Screen flow + glue between simulation, renderer, audio, input and save (CLAUDE.md X.1).
 * The simulation never knows about any of this: the Game only feeds InputFrames and reacts to events.
 */
export class Game {
  readonly renderer: Renderer;
  readonly atlases = new AtlasStore();
  readonly audio = new AudioManager();
  readonly haptics = new WebHaptics();
  readonly life = new Lifecycle();
  readonly save = new SaveSystem(new WebStorage());
  readonly input: TouchInputManager;
  private view: FightView | null = null;
  fight: Fight | null = null;
  private opponent: FighterData = TOZE;
  private readonly frameInput = emptyInput();
  private readonly loop: GameLoop;
  screen: Screen = 'loading';
  private readonly ui: HTMLElement;
  private overlay: HTMLElement | null = null;
  private readonly pauseBtn: HTMLButtonElement;
  private overTimer = 0;
  private renderTick = 0;
  private seed = 1;
  private fightStartMs = 0;
  private settingsReturn: Screen = 'menu';
  deferredInstall: (Event & { prompt?: () => Promise<void> }) | null = null;

  constructor(
    private readonly root: HTMLElement,
    canvas: HTMLCanvasElement,
    private readonly testMode: boolean,
    debug: boolean,
  ) {
    this.renderer = new Renderer(canvas);
    this.ui = root.querySelector('#ui')!;
    this.input = new TouchInputManager(this.ui, debug || testMode);
    this.input.setVisible(false);
    this.pauseBtn = h('button', { id: 'pauseBtn', type: 'button', 'aria-label': STR.controls.pause }, 'II');
    this.pauseBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.pause();
    });
    this.pauseBtn.classList.add('hidden');
    this.ui.appendChild(this.pauseBtn);
    const rotate = h(
      'div',
      { id: 'rotate' },
      h('div', { class: 'phone' }),
      h('div', {}, STR.rotate),
      h('div', { class: 'subtitle' }, STR.rotateHint),
    );
    document.body.appendChild(rotate);
    document.body.classList.add('need-landscape');

    this.loop = new GameLoop(
      { step: () => this.step(), render: () => this.render() },
      {
        now: () => performance.now(),
        request: (cb) => requestAnimationFrame(cb),
        cancel: (id) => cancelAnimationFrame(id),
      },
    );
    this.life.onHide = () => {
      if (this.screen === 'fight') this.pause();
      this.audio.suspend();
      this.input.releaseAll();
      this.save.save();
      this.loop.stop();
    };
    this.life.onShow = () => {
      // never resume a fight on its own: the pause menu is showing; audio resumes on the next gesture
      if (this.screen !== 'loading') this.loop.start();
    };
    this.life.onResize = () => this.layout();
    window.addEventListener('pointerdown', () => this.audio.resume(), { capture: true });
    canvas.addEventListener('webglcontextrestored', () => this.atlases.restore());
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredInstall = e;
    });
    this.applySettings();
  }

  async boot(): Promise<void> {
    this.show(
      h(
        'div',
        { class: 'screen' },
        h('h1', { class: 'logo' }, STR.title),
        h('div', { class: 'subtitle blink' }, STR.loading),
      ),
    );
    await this.atlases.loadAll();
    this.view = new FightView(this.renderer, this.atlases, this.opponent.atlas);
    this.view.setOpponentName(this.opponent.name.split(' ')[0]!);
    this.layout();
    this.loop.start();
    this.splash();
  }

  private safeProbe: HTMLElement | null = null;
  /** safe-area insets in CSS px (notch, home indicator, rounded corners) */
  private safeInsets(): { t: number; r: number; b: number; l: number } {
    if (!this.safeProbe) {
      this.safeProbe = h('div', {
        style:
          'position:fixed;inset:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)',
      });
      document.body.appendChild(this.safeProbe);
    }
    const cs = getComputedStyle(this.safeProbe);
    return {
      t: parseFloat(cs.paddingTop) || 0,
      r: parseFloat(cs.paddingRight) || 0,
      b: parseFloat(cs.paddingBottom) || 0,
      l: parseFloat(cs.paddingLeft) || 0,
    };
  }

  layout(): void {
    const W = this.root.clientWidth,
      H = this.root.clientHeight;
    const sa = this.safeInsets();
    // the arena (HUD included) stays inside the safe area; the bottom inset only holds the apron
    const w = W - sa.l - sa.r,
      hgt = H - sa.t;
    const l = this.renderer.resize(w, hgt);
    l.left += sa.l;
    l.top += sa.t;
    this.renderer.canvas.style.left = `${l.left}px`;
    this.renderer.canvas.style.top = `${l.top}px`;
    // control size scales with the shorter side so thumbs reach on 360-px-tall phones
    const btn = Math.max(52, Math.min(80, Math.round(hgt * 0.165)));
    document.documentElement.style.setProperty('--btn', `${btn}px`);
    // pause button sits just under the HUD, top-right over the crowd: never over fighters or HUD text
    this.pauseBtn.style.top = `${l.top + Math.round(28 * l.scale)}px`;
    this.pauseBtn.style.right = `${Math.max(8, W - (l.left + l.cssW) + 6)}px`;
  }

  applySettings(): void {
    const s = this.save.data.settings;
    this.audio.setVolume('music', s.music);
    this.audio.setVolume('sfx', s.sfx);
    this.audio.setVolume('crowd', s.crowd);
    this.haptics.enabled = s.haptics;
    this.input.setLefty(s.lefty);
    if (this.view) this.view.effects.reduceMotion = s.reduceMotion;
    const st = document.documentElement.style;
    st.setProperty('--ctl-scale', String(s.controlsScale));
    st.setProperty('--ctl-opacity', String(s.controlsOpacity));
  }

  // ------------------------------------------------------------------ loop ----
  private step(): void {
    const f = this.fight;
    if (this.screen === 'fight' || this.screen === 'between' || (this.screen === 'result' && f)) {
      if (f && this.screen !== 'result') {
        this.input.sampleInto(this.frameInput);
        f.step(this.frameInput);
        for (let i = 0; i < f.events.length; i++) this.onEvent(f.events.items[i]!, f);
        this.syncPhaseUi(f);
      }
      this.view?.tick(f);
    } else if (this.screen !== 'pause') this.view?.tick(null);
  }

  private render(): void {
    if (!this.view) return;
    // menus at 30 FPS, pause = static frame already on screen (CLAUDE.md XI)
    this.renderTick++;
    const fighting = this.screen === 'fight' || this.screen === 'between';
    if (this.screen === 'pause') return;
    if (!fighting && this.renderTick % 2 === 1) return;
    this.view.showHud = !!this.fight;
    this.view.draw(this.fight);
    this.renderer.render();
    if (this.fight) this.input.setStars(this.fight.stars, this.fight.stars > 0 && !this.fight.exhausted);
  }

  // ------------------------------------------------------------------ events → feedback ----
  private onEvent(e: SimEvent, f: Fight): void {
    this.view?.onEvent(e, f);
    const a = this.audio,
      hp = this.haptics;
    switch (e.type) {
      case 'PunchThrown':
        a.blip('whiff');
        break;
      case 'PunchLanded':
        if (e.s === 'upper') {
          a.play('hit_star', 1, 1 - e.a * 0.002);
          hp.pattern([30, 30, 60]);
        } else if (e.b) {
          a.play('hit_counter');
          hp.pattern([25]);
        } else {
          a.play(e.s.startsWith('body') ? 'hit_body' : 'hit_light');
          hp.pattern([e.s.startsWith('body') ? 15 : 10]);
        }
        a.crowd(e.b ? 2.2 : 1.4);
        break;
      case 'PunchBlocked':
      case 'PlayerBlocked':
        a.play('block');
        hp.pattern([5]);
        break;
      case 'PlayerHit':
        a.play('hurt');
        hp.pattern([40]);
        a.crowd(1.6);
        break;
      case 'Dodged':
        a.blip('whoosh');
        break;
      case 'OppTell':
        a.blip(f.attack?.tell.sfx === 'tell_high' ? 'tell_high' : 'tell_low');
        break;
      case 'StarGained':
        a.play('star_gain');
        break;
      case 'StarLost':
        a.play('star_lost');
        break;
      case 'StarWindow':
        a.blip('tap');
        break;
      case 'Exhausted':
        a.play('exhausted');
        break;
      case 'Knockdown':
        a.play('knockdown');
        a.crowd(3, 0.05);
        hp.pattern([60, 40, 120]);
        break;
      case 'CountTick':
        a.blip('count', e.a);
        break;
      case 'GetUpTap':
        a.blip('tap');
        break;
      case 'Bell':
        a.blip('bell');
        break;
      case 'RoundStart':
        a.crowd(1);
        break;
      case 'FightOver': {
        const win = f.result?.winner === 'player';
        a.playMusic(win ? 'victory' : 'defeat');
        a.crowd(win ? 3 : 1.5, 0.05);
        this.overTimer = 1;
        this.recordResult(f);
        break;
      }
      case 'Incentive':
        a.play('unlock');
        break;
      default:
        break;
    }
  }

  private syncPhaseUi(f: Fight): void {
    if (f.phase === 'between' && this.screen === 'fight') this.showBetween(f);
    else if (f.phase !== 'between' && this.screen === 'between') {
      this.closeOverlay();
      this.screen = 'fight';
      this.input.setVisible(true);
      this.pauseBtn.classList.remove('hidden');
      this.audio.playMusic(this.opponent.music ?? 'fight_menor');
    }
    if (this.overTimer > 0 && ++this.overTimer > 200 && this.screen === 'fight') this.showResult(f);
  }

  // ------------------------------------------------------------------ screens ----
  private show(el: HTMLElement): void {
    this.closeOverlay();
    this.overlay = el;
    this.ui.appendChild(el);
  }
  private closeOverlay(): void {
    this.overlay?.remove();
    this.overlay = null;
  }

  splash(): void {
    this.screen = 'splash';
    const el = h(
      'div',
      { class: 'screen overlay', 'data-screen': 'splash' },
      h('h1', { class: 'logo' }, STR.title),
      h('div', { class: 'subtitle' }, STR.tagline),
      h('div', { class: 'subtitle blink', style: 'color: var(--white); margin-top: 18px' }, STR.tapToStart),
    );
    el.addEventListener(
      'pointerup',
      () => {
        void this.audio.unlock();
        this.audio.play('ui_confirm');
        this.menu();
      },
      { once: true },
    );
    this.show(el);
  }

  menu(): void {
    this.endFight();
    this.screen = 'menu';
    this.audio.playMusic('menu');
    this.audio.crowd(0.8);
    const items = h(
      'div',
      { class: 'col' },
      button(STR.menu.fight, () => this.ui_go(() => this.prefight()), 'gold', 'menu-fight'),
      button(STR.menu.settings, () => this.ui_go(() => this.settings('menu')), '', 'menu-settings'),
      button(STR.menu.credits, () => this.ui_go(() => this.credits()), '', 'menu-credits'),
    );
    this.show(
      h('div', { class: 'screen overlay', 'data-screen': 'menu' }, h('h1', { class: 'logo' }, STR.title), items),
    );
  }

  private ui_go(fn: () => void): void {
    this.audio.play('ui_confirm');
    fn();
  }
  private ui_back(fn: () => void): void {
    this.audio.play('ui_back');
    fn();
  }

  /** CSS sprite of an atlas frame (a real PNG texture, no runtime drawing) */
  private portrait(atlasId: string, frame: string, size: number, flip = false): HTMLElement {
    const a = this.atlases.get(atlasId);
    const f = a.frames[frame]!;
    const scale = Math.floor(size / Math.max(f.w, f.h)) || 1;
    const el = h('div', { class: 'portrait pix' });
    const s = el.style;
    s.width = `${f.w * scale}px`;
    s.height = `${f.h * scale}px`;
    s.backgroundImage = `url(${this.atlases.imageUrl(atlasId)})`;
    s.backgroundSize = `${a.width * scale}px ${a.height * scale}px`;
    s.backgroundPosition = `-${f.x * scale}px -${f.y * scale}px`;
    if (flip) s.transform = 'scaleX(-1)';
    return el;
  }

  prefight(): void {
    this.screen = 'prefight';
    const d = this.opponent;
    const txt = FIGHTER_TEXT[d.id]!;
    const P = STR.prefight;
    const quote = txt.intro[this.seed % txt.intro.length]!;
    const poster = h(
      'div',
      { class: 'panel poster', 'data-screen': 'prefight' },
      h('div', { class: 'portrait-frame' }, this.portrait(d.atlas, 'taunt', 150, true)),
      h(
        'div',
        {},
        h('h2', {}, d.name),
        h('div', { class: 'nick' }, `«${d.nickname}»`),
        h(
          'dl',
          {},
          h('dt', {}, P.origin),
          h('dd', {}, d.origin),
          h('dt', {}, P.age),
          h('dd', {}, P.years(d.age)),
          h('dt', {}, P.weight),
          h('dd', {}, P.kg(d.weightKg)),
          h('dt', {}, P.record),
          h('dd', {}, P.rec(d.record.w, d.record.l, d.record.ko)),
          h('dt', {}, P.rank),
          h('dd', {}, txt.rank),
        ),
        h('p', { class: 'quote' }, quote),
      ),
    );
    this.show(
      h(
        'div',
        { class: 'screen overlay' },
        poster,
        h(
          'div',
          { class: 'row' },
          button(STR.menu.back, () => this.ui_back(() => this.menu()), 'small', 'prefight-back'),
          button(P.go, () => this.ui_go(() => this.startFight()), 'gold', 'prefight-go'),
        ),
      ),
    );
  }

  startFight(): void {
    this.closeOverlay();
    this.seed = (this.seed * 1103515245 + 12345 + Date.now()) >>> 0;
    if (this.testMode) this.seed = 1234;
    this.fight = new Fight(this.opponent, { seed: this.seed });
    this.view?.effects.clear();
    this.view?.showBanner('', 0);
    this.overTimer = 0;
    this.fightStartMs = performance.now();
    this.screen = 'fight';
    this.input.releaseAll();
    this.input.setVisible(true);
    this.pauseBtn.classList.remove('hidden');
    this.audio.playMusic(this.opponent.music ?? 'fight_menor');
    this.audio.crowd(1.2);
    void this.life.enterCombat();
  }

  private endFight(): void {
    this.fight = null;
    this.input.setVisible(false);
    this.pauseBtn.classList.add('hidden');
    this.life.leaveCombat();
  }

  pause(): void {
    if (this.screen !== 'fight' && this.screen !== 'between') return;
    if (this.fight?.phase === 'over') return;
    const prev = this.screen;
    this.screen = 'pause';
    this.input.setVisible(false);
    this.audio.play('pause_in');
    this.audio.stopMusic();
    const P = STR.pause;
    this.show(
      h(
        'div',
        { class: 'screen overlay', 'data-screen': 'pause' },
        h('h2', { class: 'result-title lose' }, P.title),
        h(
          'div',
          { class: 'col' },
          button(P.resume, () => this.resume(prev), 'gold', 'pause-resume'),
          button(P.restart, () => this.ui_go(() => this.startFight()), '', 'pause-restart'),
          button(P.settings, () => this.ui_go(() => this.settings('pause')), '', 'pause-settings'),
          button(P.quit, () => this.ui_back(() => this.menu()), 'red', 'pause-quit'),
        ),
      ),
    );
  }

  private resume(prev: Screen): void {
    this.audio.play('pause_out');
    this.closeOverlay();
    this.screen = prev === 'between' ? 'fight' : prev;
    this.input.setVisible(true);
    this.audio.playMusic(this.opponent.music ?? 'fight_menor');
  }

  private showBetween(f: Fight): void {
    this.screen = 'between';
    this.input.setVisible(false);
    this.pauseBtn.classList.add('hidden');
    this.audio.stopMusic();
    const txt = FIGHTER_TEXT[this.opponent.id]!;
    const B = STR.between;
    const tip = this.coachTip(f);
    const quote = txt.betweenRounds[(f.round - 1) % txt.betweenRounds.length]!;
    const healthPct = Math.round(f.pHealth);
    const hp = h('div', { class: 'subtitle' }, `${B.health}: ${healthPct}%`);
    const incentive = button(
      B.incentive,
      () => {
        this.input.inject(Btn.Incentive);
        incentive.disabled = true;
        incentive.textContent = B.incentiveUsed;
        setTimeout(() => (hp.textContent = `${B.health}: ${Math.round(this.fight?.pHealth ?? 0)}%`), 50);
      },
      'small',
      'between-incentive',
    );
    if (f.incentiveUsed) {
      incentive.disabled = true;
      incentive.textContent = B.incentiveUsed;
    }
    this.show(
      h(
        'div',
        { class: 'screen overlay', 'data-screen': 'between' },
        h('h2', { class: 'result-title lose', style: 'font-size: 18px' }, B.title(f.round)),
        h('div', { class: 'panel coach' }, h('div', {}, h('div', { class: 'who' }, B.coach), h('div', {}, tip))),
        h('p', { class: 'quote' }, quote),
        hp,
        h(
          'div',
          { class: 'row' },
          incentive,
          button(B.next(f.round + 1), () => this.input.inject(Btn.Skip), 'gold', 'between-next'),
        ),
      ),
    );
  }

  /** contextual tip: reacts to how the round went (CLAUDE.md VI.5) */
  private coachTip(f: Fight): string {
    const tips = FIGHTER_TEXT[this.opponent.id]!.coachTips;
    const s = f.stats;
    if (s.thrown > 12 && s.landed / Math.max(1, s.thrown) < 0.35) return tips[5] ?? tips[0]!;
    if (s.starsGained === 0) return tips[3] ?? tips[0]!;
    if (s.instantKOs.length === 0 && s.starsGained > 0) return tips[4] ?? tips[0]!;
    return tips[(f.round + s.counters) % tips.length]!;
  }

  private recordResult(f: Fight): void {
    const d = this.save.data;
    const r = this.save.record(this.opponent.id);
    const res = f.result!;
    const st = d.stats;
    st.fights++;
    if (res.winner === 'player') {
      st.wins++;
      r.wins++;
      if (!d.progress.beaten.includes(this.opponent.id)) d.progress.beaten.push(this.opponent.id);
    } else if (res.winner === 'opponent') {
      st.losses++;
      r.losses++;
    }
    if (res.winner === 'player' && res.method === 'KO') st.ko++;
    if (res.winner === 'player' && res.method === 'TKO') st.tko++;
    if (res.method === 'DEC') st.decisions++;
    const s = f.stats;
    st.thrown += s.thrown;
    st.landed += s.landed;
    st.counters += s.counters;
    st.starsGained += s.starsGained;
    st.starsUsed += s.starsUsed;
    st.knockdownsDealt += s.knockdownsDealt;
    st.knockdownsTaken += s.knockdownsTaken;
    st.playSeconds += Math.round((performance.now() - this.fightStartMs) / 1000);
    const secs = Math.round(f.frame / 60);
    let newRecord = false;
    if (res.winner === 'player' && (res.method === 'KO' || res.method === 'TKO')) {
      if (r.bestKoSeconds === null || secs < r.bestKoSeconds) {
        newRecord = r.bestKoSeconds !== null;
        r.bestKoSeconds = secs;
      }
    }
    if (f.score.player > r.bestScore) r.bestScore = f.score.player;
    if (res.winner === 'player' && s.damageTaken === 0) r.perfect = true;
    r.maxStars = Math.max(r.maxStars, s.starsGained);
    for (const id of s.instantKOs) if (!d.secrets.includes(id)) d.secrets.push(id);
    this.lastNewRecord = newRecord;
    this.save.save();
  }
  private lastNewRecord = false;

  private showResult(f: Fight): void {
    this.screen = 'result';
    this.input.setVisible(false);
    this.pauseBtn.classList.add('hidden');
    this.life.leaveCombat();
    const R = STR.result;
    const res = f.result!;
    const win = res.winner === 'player';
    const s = f.stats;
    const secs = Math.round(f.frame / 60);
    const rows: [string, string][] = [
      [R.score, String(Math.max(0, f.score.player))],
      [R.time, `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`],
      [R.landed, `${s.landed}/${s.thrown}`],
      [R.accuracy, `${Math.round((s.landed / Math.max(1, s.thrown)) * 100)}%`],
      [R.counters, String(s.counters)],
      [R.stars, String(s.starsGained)],
      [R.knockdowns, String(s.knockdownsDealt)],
      [R.damage, String(s.damageTaken)],
    ];
    const stats = h('div', { class: 'stats' });
    for (const [k, v] of rows) stats.append(h('span', {}, k), h('span', {}, v));
    const txt = FIGHTER_TEXT[this.opponent.id]!;
    const lines = win ? txt.lose : txt.win;
    const extra: HTMLElement[] = [];
    if (s.instantKOs.length) extra.push(h('div', { class: 'subtitle', style: 'color: var(--gold)' }, `★ ${R.secret}`));
    if (this.lastNewRecord) extra.push(h('div', { class: 'subtitle blink', style: 'color: var(--gold)' }, R.record));
    const title = res.winner === 'draw' ? R.draw : win ? R.win : R.lose;
    this.show(
      h(
        'div',
        { class: 'screen overlay', 'data-screen': 'result' },
        h('h2', { class: `result-title ${win ? 'win' : 'lose'}` }, title),
        h('div', { class: 'subtitle' }, R.method[res.method] ?? ''),
        ...extra,
        h(
          'div',
          { class: 'row', style: 'align-items: flex-start' },
          h('div', { class: 'panel' }, stats),
          h(
            'div',
            { class: 'panel', style: 'max-width: 300px' },
            win
              ? h('p', { class: 'quote' }, lines[secs % lines.length]!)
              : h(
                  'div',
                  { class: 'coach' },
                  h('div', {}, h('div', { class: 'who' }, R.coachSays), h('div', {}, this.coachTip(f))),
                ),
          ),
        ),
        h(
          'div',
          { class: 'row' },
          button(R.menu, () => this.ui_back(() => this.menu()), 'small', 'result-menu'),
          button(R.rematch, () => this.ui_go(() => this.startFight()), 'gold', 'result-rematch'),
        ),
      ),
    );
  }

  settings(from: Screen): void {
    this.settingsReturn = from;
    this.screen = 'settings';
    const S = STR.settings;
    const st = this.save.data.settings;
    const commit = (): void => {
      this.applySettings();
      this.save.save();
    };
    const range = (
      label: string,
      key: 'music' | 'sfx' | 'crowd' | 'controlsScale' | 'controlsOpacity',
      min: number,
      max: number,
      testId: string,
    ) => {
      const inp = h('input', {
        type: 'range',
        min: String(min),
        max: String(max),
        step: '0.05',
        'data-testid': testId,
      });
      inp.value = String(st[key]);
      inp.addEventListener('input', () => {
        st[key] = Number(inp.value);
        commit();
      });
      return h('label', { class: 'opt' }, h('span', {}, label), inp);
    };
    const check = (label: string, key: 'haptics' | 'lefty' | 'reduceMotion', testId: string) => {
      const inp = h('input', { type: 'checkbox', 'data-testid': testId });
      inp.checked = st[key];
      inp.addEventListener('change', () => {
        st[key] = inp.checked;
        if (key === 'haptics' && inp.checked) this.haptics.pattern([20]);
        commit();
      });
      return h('label', { class: 'opt' }, h('span', {}, label), inp);
    };
    // two-tap confirmation inside the page (window.confirm is blocked in embedded viewers)
    let armedReset = false;
    const reset = button(
      S.reset,
      () => {
        if (!armedReset) {
          armedReset = true;
          reset.textContent = S.resetConfirm;
          return;
        }
        this.save.reset();
        this.applySettings();
        this.settings(from);
      },
      'red small',
      'settings-reset',
    );
    const extras: HTMLElement[] = [];
    if (this.deferredInstall?.prompt) {
      extras.push(button(S.install, () => void this.deferredInstall?.prompt?.(), 'small', 'settings-install'));
    } else if (/iPhone|iPad/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches) {
      extras.push(h('div', { class: 'subtitle' }, S.iosInstall));
    }
    this.show(
      h(
        'div',
        {
          class: 'screen overlay',
          'data-screen': 'settings',
          style: 'justify-content: flex-start; overflow-y: auto; touch-action: pan-y',
        },
        h('h2', { class: 'result-title lose', style: 'font-size: 18px' }, S.title),
        h(
          'div',
          { class: 'panel col' },
          range(S.music, 'music', 0, 1, 'set-music'),
          range(S.sfx, 'sfx', 0, 1, 'set-sfx'),
          range(S.crowd, 'crowd', 0, 1, 'set-crowd'),
          check(S.haptics, 'haptics', 'set-haptics'),
          check(S.lefty, 'lefty', 'set-lefty'),
          check(S.reduceMotion, 'reduceMotion', 'set-reduce'),
          range(S.controlsSize, 'controlsScale', 0.8, 1.4, 'set-ctlscale'),
          range(S.controlsOpacity, 'controlsOpacity', 0.3, 1, 'set-ctlopacity'),
        ),
        ...extras,
        h(
          'div',
          { class: 'row' },
          reset,
          button(
            S.back,
            () => this.ui_back(() => (from === 'pause' ? this.pauseBack() : this.menu())),
            'gold',
            'settings-back',
          ),
        ),
      ),
    );
  }

  private pauseBack(): void {
    this.screen = 'fight';
    this.pause();
  }

  credits(): void {
    this.screen = 'credits';
    const C = STR.credits;
    this.show(
      h(
        'div',
        { class: 'screen overlay', 'data-screen': 'credits' },
        h('h2', { class: 'result-title lose', style: 'font-size: 18px' }, C.title),
        h(
          'div',
          { class: 'panel col', style: 'align-items: flex-start; gap: 8px; font-size: 9px; line-height: 1.6' },
          ...C.lines.map((l) => h('div', {}, l)),
        ),
        button(STR.menu.back, () => this.ui_back(() => this.menu()), 'gold', 'credits-back'),
      ),
    );
  }

  /** "new version" toast — never during a fight (CLAUDE.md XII) */
  notifyUpdate(apply: () => void): void {
    const showToast = (): void => {
      if (this.screen === 'fight' || this.screen === 'between' || this.screen === 'pause') {
        setTimeout(showToast, 5000);
        return;
      }
      const toast = h('div', { class: 'toast', 'data-testid': 'update-toast' }, STR.newVersion, ' ');
      toast.append(button(STR.reload, apply, 'small gold'));
      this.ui.appendChild(toast);
    };
    showToast();
  }

  testHooks(): TestHooks {
    return {
      game: this,
      fight: () => this.fight,
      setSpeed: (s) => (this.loop.speed = s),
      press: (bits) => this.input.inject(bits),
      screen: () => this.screen,
      stepFrames: (n, bits = 0) => {
        for (let i = 0; i < n; i++) {
          if (bits && i === 0) this.input.inject(bits);
          this.step();
        }
      },
    };
  }
}

import type { World } from '../gameplay/World';
import { POWERS, type PowerId } from '../config/powers';
import { TOTAL_STAGES } from '../levels/generator';
import { RUN } from '../config/gameplay';
import { el, fmt, icon } from './dom';

/** In-game overlay. Only writes to the DOM when a value actually changed. */
export class Hud {
  readonly root: HTMLElement;
  private readonly score = el('div', { class: 'score num', 'data-id': 'score' }, '0');
  private readonly combo = el('div', { class: 'combo num' });
  private readonly lives = el('div', { class: 'lives', role: 'img' });
  private readonly path = el('div', { class: 'path', 'aria-hidden': 'true' });
  private readonly bossName = el('span');
  private readonly bossHp = el('div');
  private readonly bossBar = el('div', { class: 'bossbar' }, this.bossName, this.bossHp);
  private readonly bannerTitle = el('b');
  private readonly bannerText = el('span');
  private readonly banner = el('div', { class: 'banner', 'aria-live': 'polite' }, this.bannerTitle, this.bannerText);
  private readonly hint = el('div', { class: 'hint' }, 'Arrasta para mover, toca para lançar');
  private readonly powers = el('div', { class: 'powers' });
  private readonly toastName = el('b');
  private readonly toastText = el('span');
  private readonly toast = el('div', { class: 'toast', 'aria-live': 'polite' }, this.toastName, this.toastText);
  private readonly explained = new Set<string>();
  private powerKey = '';
  private toastTimer = 0;
  private shown = 0;
  private last = { score: -1, lives: -1, combo: -1, stage: -1, progress: -1, boss: '', hp: -1, hint: false };
  private timer = 0;

  constructor(onPause: () => void) {
    for (let i = 0; i < TOTAL_STAGES; i++) this.path.append(el('i', { class: (i + 1) % RUN.stagesPerBiome === 0 ? 'boss' : null }));
    this.root = el('div', { class: 'hud' },
      el('div', { class: 'bar' }, this.score, this.combo, this.lives,
        el('button', { class: 'round', 'aria-label': 'Pausa', 'data-id': 'pause', click: onPause }, icon('pause'))),
      this.path, this.bossBar, this.banner, this.powers, this.toast, this.hint);
  }
  show(on: boolean): void {
    this.root.classList.toggle('on', on);
    this.root.inert = !on;
    if (!on) this.clearBanner();
  }
  reset(score = 0): void {
    this.bossBar.classList.remove('on');
    this.shown = score;
    this.last = { score: -1, lives: -1, combo: -1, stage: -1, progress: -1, boss: '', hp: -1, hint: false };
    this.clearBanner();
  }
  clearBanner(): void {
    clearTimeout(this.timer);
    clearTimeout(this.toastTimer);
    this.toast.classList.remove('on');
    this.banner.classList.remove('on');
  }
  announce(title: string, text: string, seconds: number, boss = false): void {
    this.bannerTitle.textContent = title;
    this.bannerText.textContent = text;
    this.banner.className = `banner on${boss ? ' boss' : ''}`;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.banner.classList.remove('on'), seconds * 1000);
  }

  /** Names a power as it is caught. The first time in each session it also says what it does. */
  power(id: PowerId): void {
    this.note(id, POWERS[id].name, POWERS[id].text, POWERS[id].color);
  }
  /** Freezing is the least obvious element, so it gets explained the first time it happens */
  explainIce(): void {
    if (!this.explained.has('ice')) this.note('ice', 'Congelado', 'Parte-se com um só toque, por mais duro que seja.', POWERS.ice.color);
  }
  explainLight(): void {
    if (!this.explained.has('light')) this.note('light', 'Luz dividida', 'Acertar num bloco cor-de-rosa parte a luz da bola em três raios: fogo, gelo e energia.', 0xe6ebff);
  }
  explainAim(): void {
    if (this.explained.has('aim') || this.toast.classList.contains('on')) return;
    this.note('aim', 'Mira da luz', 'Os tracejados mostram para onde vão os raios. Move a plataforma para os apontar.', 0xe6ebff);
  }
  explainBossLight(): void {
    if (!this.explained.has('bossLight')) this.note('bossLight', 'Vira a luz contra ele', 'Acerta nos blocos cor-de-rosa: os três raios atingem o boss.', 0xe250b4);
  }
  explainSeal(): void {
    if (!this.explained.has('seal')) this.note('seal', 'Cristal-alvo', 'Só abre com um raio da cor do símbolo. Acerta num bloco cor-de-rosa para lançar raios.', 0xe6ebff);
  }
  explainMirror(): void {
    if (!this.explained.has('mirror')) this.note('mirror', 'Espelho', 'Os raios de luz fazem ricochete nele, tal como a bola.', 0xe6ebff);
  }
  private note(key: string, name: string, text: string, color: number): void {
    const first = !this.explained.has(key);
    this.explained.add(key);
    this.toastName.textContent = name;
    this.toastText.textContent = first ? text : '';
    this.toast.style.setProperty('--k', `#${color.toString(16).padStart(6, '0')}`);
    this.toast.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('on'), first ? 3600 : 1300);
  }
  private drawPowers(w: World): void {
    const { active } = w.powers;
    const key = [...active.keys()].join();
    if (key !== this.powerKey) {
      this.powerKey = key;
      this.powers.replaceChildren(...[...active.keys()].map((id) => el('div', { '--k': `#${POWERS[id].color.toString(16).padStart(6, '0')}`, 'aria-label': POWERS[id].name, role: 'img' }, icon(id), el('i'))));
    }
    let i = 0;
    for (const [id, t] of active) (this.powers.children[i++] as HTMLElement).style.setProperty('--t', (t / POWERS[id].duration).toFixed(2));
  }

  update(w: World, stage: number, firstRun: boolean, dt: number): void {
    const l = this.last;
    this.drawPowers(w);
    this.shown += (w.score - this.shown) * Math.min(1, dt * 9);
    const score = Math.round(Math.abs(w.score - this.shown) < 1.5 ? w.score : this.shown);
    if (score !== l.score) this.score.textContent = fmt((l.score = score));
    if (w.combo !== l.combo) {
      l.combo = w.combo;
      this.combo.classList.toggle('on', w.combo >= 3);
      if (w.combo >= 3) this.combo.textContent = `Combo ${w.combo}`;
    }
    if (w.lives !== l.lives) {
      l.lives = w.lives;
      const slots = Math.max(3, w.lives);
      this.lives.replaceChildren(...Array.from({ length: slots }, (_, i) => icon('life', i < w.lives ? '' : 'lost')));
      this.lives.setAttribute('aria-label', `${w.lives} vidas`);
    }
    const progress = w.boss ? 1 - w.boss.hp / w.boss.maxHp : w.requiredTotal ? 1 - w.requiredLeft / w.requiredTotal : 0;
    if (stage !== l.stage || Math.abs(progress - l.progress) > 0.004) {
      [...this.path.children].forEach((c, i) => {
        if (stage !== l.stage || i === stage) (c as HTMLElement).style.setProperty('--p', i < stage ? '1' : i === stage ? progress.toFixed(3) : '0');
      });
      l.stage = stage;
      l.progress = progress;
    }
    const boss = w.boss && w.phase !== 'intro' ? w.boss.info.name : '';
    if (boss !== l.boss) {
      l.boss = boss;
      if (boss) this.bossName.textContent = boss;
      this.bossBar.classList.toggle('on', !!boss);
    }
    if (w.boss && w.boss.hp !== l.hp) this.bossHp.style.setProperty('--hp', String(Math.max(0, (l.hp = w.boss.hp) / w.boss.maxHp)));
    const hint = w.phase === 'serve' && (firstRun ? w.phaseTime > 0.6 : w.phaseTime > 3);
    if (hint !== l.hint) this.hint.classList.toggle('on', (l.hint = hint));
  }
}

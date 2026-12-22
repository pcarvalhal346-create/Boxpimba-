import type { QualityLevel } from '../config/visuals';
import type { GameEvent } from '../gameplay/events';
import { World } from '../gameplay/World';
import { lightLevel } from '../levels/lab';
import { Build } from '../upgrades/Build';
import { el } from './dom';

const QUALITY_NAMES: Readonly<Record<QualityLevel['id'], string>> = { high: 'Alta', medium: 'Média', low: 'Baixa' };

/** Endless trial of a look: compare it with the current one and read the real frame rate of the device. */
export class Lab {
  world!: World;
  glass = true;
  private round = 0;
  private time = 0;
  private frames = 0;
  private readonly rate = el('span', { class: 'num', 'data-id': 'rate' }, '…');
  readonly root: HTMLElement;

  constructor(leave: () => void, setGlass: (on: boolean) => void) {
    this.restart();
    const pick = (on: boolean): void => {
      this.glass = on;
      for (const b of seg.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.id === (on ? 'glass-new' : 'glass-old')));
      setGlass(on);
    };
    const seg = el('div', { class: 'seg', role: 'group', 'aria-label': 'Cristal' },
      el('button', { 'data-id': 'glass-new', 'aria-pressed': 'true', click: () => pick(true) }, 'Cristal novo'),
      el('button', { 'data-id': 'glass-old', 'aria-pressed': 'false', click: () => pick(false) }, 'Atual'));
    this.root = el('div', { class: 'lab' }, el('div', { class: 'lab-top' }, this.rate, el('button', { class: 'link', 'data-id': 'leave-lab', click: leave }, 'Sair')), seg);
  }
  private restart(): void {
    this.world = new World(new Build('prisma', 'fotao'), 21 + this.round++, lightLevel());
    this.world.lives = 5;
  }
  /** True when the level started over */
  event(e: GameEvent): boolean {
    if (e.type === 'lifeLost') this.world.lives = 5;
    if (e.type !== 'levelDone' && e.type !== 'runOver') return false;
    this.restart();
    return true;
  }
  frame(dt: number, q: QualityLevel): void {
    this.time += dt;
    this.frames++;
    if (this.time < 1) return;
    this.rate.textContent = `${Math.round(this.frames / this.time)} imagens/s · ${QUALITY_NAMES[q.id]}${this.glass && !q.post ? ' (sem cristal novo)' : ''}`;
    this.time = this.frames = 0;
  }
}

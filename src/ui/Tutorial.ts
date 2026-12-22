import type { Element } from '../elements/elements';
import type { GameEvent } from '../gameplay/events';
import { World } from '../gameplay/World';
import { levelFromRows } from '../levels/generator';
import { Build } from '../upgrades/Build';
import { el, icon } from './dom';

interface Step { title: string; text: string; goals?: readonly Element[] }
const STEPS: readonly Step[] = [
  { title: 'Arrasta para mover', text: 'O dedo pode estar em qualquer ponto do ecrã. A plataforma acompanha o movimento.' },
  { title: 'Toca para lançar', text: 'Um toque rápido solta a bola.' },
  { title: 'Cada zona é um elemento', text: 'Gelo congela, fogo explode, energia salta de bloco em bloco. Apanha a bola com as três zonas.', goals: ['ice', 'fire', 'energy'] },
  { title: 'Acerta no centro da zona', text: 'Um ressalto perfeito, mesmo sobre o símbolo, dá mais uma carga e mais dano.' },
  { title: 'Fogo sobre gelo', text: 'Congela um bloco e acerta-lhe com fogo: o choque térmico parte tudo à volta.' },
  { title: 'Estás pronto', text: 'Entre níveis escolhes melhorias. Combina-as à tua maneira.' },
];

/** Hands-on lesson: every step ends when the player has done the thing, not when they have read about it. */
export class Tutorial {
  readonly world: World;
  readonly root = el('div', { class: 'lesson', 'aria-live': 'polite', 'data-id': 'lesson' });
  step = 0;
  private readonly seen = new Set<Element>();
  private travelled = 0;
  private lastX = 0;
  private perfects = 0;
  private wait = 0;
  private stuck = 0;
  private finished = false;

  constructor(private readonly onDone: () => void) {
    this.world = new World(new Build('prisma', 'fotao'), 7, levelFromRows(['........', '........', '.221122.', '.211112.', '..1111..'], { name: 'Treino', speed: 6.4 }));
    this.world.practice = true;
    this.draw();
  }
  private draw(): void {
    const s = STEPS[this.step]!;
    this.root.replaceChildren(el('b', {}, s.title), el('p', {}, s.text), s.goals ? el('div', { class: 'goals' }, s.goals.map((g) => icon(g, `${g} g-${g}`))) : '');
    this.root.classList.remove('swap');
    void this.root.offsetWidth;
    this.root.classList.add('swap');
    this.stuck = 0;
  }
  private advance(): void {
    if (this.wait > 0 || this.step >= STEPS.length - 1) return;
    this.wait = 0.55;
  }
  event(e: GameEvent): void {
    if (e.type === 'launch' && this.step === 1) this.advance();
    if (e.type === 'paddleHit' && e.element) {
      if (this.step === 2 && !this.seen.has(e.element)) {
        this.seen.add(e.element);
        this.root.querySelector(`.g-${e.element}`)?.classList.add('done');
        if (this.seen.size === 3) this.advance();
      }
      if (this.step === 3 && e.perfect && ++this.perfects >= 1) this.advance();
    }
    if (e.type === 'explosion' && e.thermal && this.step === 4) this.advance();
  }
  /** Launching is blocked until the player has learnt to move */
  get canLaunch(): boolean {
    return this.step > 0;
  }
  update(dt: number): void {
    const x = this.world.paddle.x;
    this.travelled += Math.abs(x - this.lastX);
    this.lastX = x;
    if (this.step === 0 && this.travelled > 5) this.advance();
    this.stuck += dt;
    // The combo step needs some luck: don't hold anyone hostage
    if (this.step === 4 && this.stuck > 25) this.advance();
    if (this.wait > 0 && (this.wait -= dt) <= 0) {
      this.step++;
      this.draw();
    }
    if (this.step === STEPS.length - 1 && this.stuck > 2.6 && !this.finished) {
      this.finished = true;
      this.onDone();
    }
  }
}

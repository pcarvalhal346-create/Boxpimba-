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
  { title: 'Cada zona é um elemento', text: 'Azul é gelo, laranja é fogo, violeta é energia. Apanha a bola com as três zonas.', goals: ['ice', 'fire', 'energy'] },
  { title: 'Acerta no centro da zona', text: 'Um ressalto perfeito, mesmo sobre o símbolo, dá mais uma carga e mais dano.' },
  { title: 'O gelo torna os blocos frágeis', text: 'Estes blocos precisam de três golpes. Congela-os com a zona azul: passam a partir-se com um só toque.' },
  { title: 'Fogo sobre gelo', text: 'Acerta com fogo num bloco congelado: o choque térmico rebenta tudo à volta.' },
  { title: 'Apanha as cápsulas', text: 'Os blocos com um símbolo largam um poder. Verde-lima ajuda, vermelho atrapalha.' },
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
  private resupply = 0.6;

  constructor(private readonly onDone: () => void) {
    this.world = new World(new Build('prisma', 'fotao'), 7, levelFromRows(['........', '........', '.331133.', '.333333.', '..2332..'], { name: 'Treino', speed: 6.4 }));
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
    if (e.type === 'brickDestroyed' && e.shattered && this.step === 4) this.advance();
    if (e.type === 'explosion' && e.thermal && this.step === 5) this.advance();
    if (e.type === 'powerUp' && this.step === 6) this.advance();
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
    // These steps need some luck: don't hold anyone hostage
    if (this.step >= 4 && this.step <= 6 && this.stuck > 25) this.advance();
    if (this.step === 6 && (this.resupply -= dt) <= 0) {
      this.resupply = 6;
      this.world.powers.drop('guns', this.world.paddle.x > 0 ? -2 : 2, 3.4);
    }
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

import type { Element } from '../elements/elements';
import type { Stats } from './stats';

/** Starting equipment. Every option trades something away: new styles, not straight power. */
export interface PaddleDef {
  readonly id: string;
  readonly name: string;
  readonly trait: string;
  readonly tradeoff: string;
  readonly zones: readonly Element[];
  readonly cost: number;
  /** Set when the item is won from a boss rather than bought */
  readonly boss?: string;
  apply(s: Stats): void;
}
export interface BallDef {
  readonly id: string;
  readonly name: string;
  readonly trait: string;
  readonly tradeoff: string;
  readonly color: number;
  readonly cost: number;
  readonly boss?: string;
  apply(s: Stats): void;
}

export const PADDLES: readonly PaddleDef[] = [
  {
    id: 'prisma', name: 'Prisma', trait: 'Três zonas iguais: gelo, fogo e energia.', tradeoff: 'Equilibrada.',
    zones: ['ice', 'fire', 'energy'], cost: 0, apply: () => {},
  },
  {
    id: 'classica', name: 'Clássica', trait: 'Barra simples, sem zonas. O gelo, o fogo e a energia caem em cápsulas.',
    tradeoff: 'Mais estreita, e começa sem elementos.', zones: [], cost: 0, apply: (s) => { s.paddleWidth -= 0.55; },
  },
  {
    id: 'glaciar', name: 'Glaciar', trait: 'Gelo nos dois extremos, energia ao centro. O gelo dura mais.',
    tradeoff: 'Não tem fogo.', zones: ['ice', 'energy', 'ice'], cost: 140,
    apply: (s) => { s.ice.duration += 3; },
  },
  {
    id: 'forja', name: 'Forja', trait: 'Fogo nos dois extremos, gelo ao centro. Explosões mais largas.',
    tradeoff: 'Mais estreita e sem energia.', zones: ['fire', 'ice', 'fire'], cost: 180,
    apply: (s) => { s.fire.radius += 0.3; s.paddleWidth -= 0.35; },
  },
  {
    id: 'dinamo', name: 'Dínamo', trait: 'Energia nos dois extremos. Cada raio salta mais uma vez.',
    tradeoff: 'A bola é mais rápida e não há gelo.', zones: ['energy', 'fire', 'energy'], cost: 180,
    apply: (s) => { s.energy.jumps += 1; s.speedMul *= 1.1; },
  },
  {
    id: 'nexus', name: 'Nexus', trait: 'Cinco zonas estreitas. Um ressalto perfeito dá mais duas cargas.',
    tradeoff: 'Cada zona guarda menos uma carga.', zones: ['ice', 'fire', 'energy', 'fire', 'ice'], cost: 0, boss: 'prismarca',
    apply: (s) => {
      s.perfectCharges += 2;
      for (const e of ['ice', 'fire', 'energy'] as const) s.charges[e] = Math.max(1, s.charges[e] - 1);
    },
  },
];

export const BALLS: readonly BallDef[] = [
  { id: 'fotao', name: 'Fotão', trait: 'Leve e previsível.', tradeoff: 'Equilibrada.', color: 0xe9efff, cost: 0, apply: () => {} },
  {
    id: 'cometa', name: 'Cometa', trait: 'Grande. Atravessa o primeiro bloco que destruir em cada lançamento.',
    tradeoff: 'Menos uma carga de gelo.', color: 0xbfd6ff, cost: 160,
    apply: (s) => { s.ballRadius += 0.06; s.pierce += 1; s.speedMul *= 0.95; s.charges.ice -= 1; },
  },
  {
    id: 'gemeos', name: 'Gémeos', trait: 'Começas cada lançamento com duas bolas.',
    tradeoff: 'Todos os elementos têm menos uma carga.', color: 0xffd9f0, cost: 200,
    apply: (s) => {
      s.extraBalls += 1;
      s.ballRadius -= 0.025;
      for (const e of ['ice', 'fire', 'energy'] as const) s.charges[e] = Math.max(1, s.charges[e] - 1);
    },
  },
  {
    id: 'vendaval', name: 'Vendaval', trait: 'Energia Ascendente: cada salto do raio causa mais dano do que o anterior.',
    tradeoff: 'O raio tem menos alcance.', color: 0xd8c4ff, cost: 220,
    apply: (s) => { s.energy.surge = true; s.energy.range -= 0.7; },
  },
  {
    id: 'abissal', name: 'Abissal', trait: 'Frio Negro: o gelo congela toda a fila de uma vez.',
    tradeoff: 'O congelamento dura menos.', color: 0x9fe8ff, cost: 0, boss: 'leviata',
    apply: (s) => { s.ice.wholeRow = true; s.ice.duration -= 2.5; },
  },
  {
    id: 'solar', name: 'Solar', trait: 'Chama Viva: o fogo percorre a fila e a coluna em cruz.',
    tradeoff: 'Só uma carga de fogo.', color: 0xffe2b0, cost: 0, boss: 'helios',
    apply: (s) => { s.fire.cross = true; s.charges.fire = 1; },
  },
];
export const paddleById = (id: string): PaddleDef => PADDLES.find((p) => p.id === id) ?? PADDLES[0]!;
export const ballById = (id: string): BallDef => BALLS.find((b) => b.id === id) ?? BALLS[0]!;

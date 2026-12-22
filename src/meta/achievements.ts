import type { RunSummary } from '../gameplay/Run';
import type { Profile } from './profile';

export interface Achievement {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  readonly reward: number;
  /** Evaluated after a run has been added to the profile */
  readonly done: (p: Profile, r: RunSummary) => boolean;
}
const stacks = (r: RunSummary, id: string): number => r.upgrades.find(([k]) => k === id)?.[1] ?? 0;

export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'first_run', name: 'Primeira Fenda', text: 'Termina uma partida.', reward: 20, done: (p) => p.stats.runs >= 1 },
  { id: 'nexus', name: 'Quebra-Prismas', text: 'Derrota a Prismarca.', reward: 40, done: (_p, r) => r.bossesDefeated.includes('prismarca') },
  { id: 'abyss', name: 'Para lá do Gelo', text: 'Derrota o Leviatã.', reward: 60, done: (_p, r) => r.bossesDefeated.includes('leviata') },
  { id: 'solar', name: 'Último Pôr do Sol', text: 'Derrota o Hélios Partido.', reward: 80, done: (_p, r) => r.bossesDefeated.includes('helios') },
  { id: 'combo', name: 'Ressonância', text: 'Faz um combo de 25.', reward: 40, done: (_p, r) => r.totals.bestCombo >= 25 },
  { id: 'perfect', name: 'Mão Firme', text: 'Consegue 40 ressaltos perfeitos numa partida.', reward: 40, done: (_p, r) => r.totals.perfects >= 40 },
  { id: 'thermal', name: 'Contraste Térmico', text: 'Provoca 10 choques térmicos numa partida.', reward: 40, done: (_p, r) => r.totals.thermals >= 10 },
  { id: 'shatter', name: 'Inverno Quebrado', text: 'Estilhaça 60 blocos congelados numa partida.', reward: 40, done: (_p, r) => r.totals.shatters >= 60 },
  { id: 'unbroken', name: 'Intocável', text: 'Vence um boss sem perder nenhuma vida na partida.', reward: 70, done: (_p, r) => r.bossesDefeated.length > 0 && r.totals.livesLost === 0 },
  { id: 'deep', name: 'Construtor', text: 'Junta 8 melhorias numa só partida.', reward: 40, done: (_p, r) => r.upgrades.reduce((a, [, n]) => a + n, 0) >= 8 },
  { id: 'spectrum', name: 'Luz Branca', text: 'Joga com o Espectro.', reward: 50, done: (_p, r) => stacks(r, 'spectrum') > 0 },
  { id: 'swift', name: 'À Velocidade da Luz', text: 'Vence uma partida em menos de 10 minutos.', reward: 90, done: (_p, r) => r.won && r.seconds < 600 },
  { id: 'bricks', name: 'Pó de Estrelas', text: 'Destrói 2000 blocos no total.', reward: 80, done: (p) => p.stats.bricks >= 2000 },
  { id: 'variety', name: 'Todas as Facetas', text: 'Vence com três plataformas diferentes.', reward: 120, done: (p) => p.paddleWins.length >= 3 },
];

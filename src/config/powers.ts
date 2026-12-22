import type { Element } from '../elements/elements';

export type PowerId =
  | 'guns' | 'laser' | 'missiles' | 'multi' | 'giant' | 'wide' | 'magnet' | 'slow' | 'shield' | 'overload' | 'hole' | 'unstable'
  | Element;

export interface PowerDef {
  readonly name: string;
  readonly text: string;
  /** Seconds it lasts; 0 = happens at once */
  readonly duration: number;
  readonly weight: number;
  readonly color: number;
}
/** One colour for everything worth catching: cyan, orange and violet belong to the elements, red to danger */
const GOOD = 0xb6ff3a;

export const POWERS: Readonly<Record<PowerId, PowerDef>> = {
  guns: { name: 'Tiros', text: 'A plataforma dispara sozinha, com o elemento da última zona usada.', duration: 8, weight: 3, color: GOOD },
  laser: { name: 'Laser', text: 'Um feixe contínuo corta os blocos por cima da plataforma.', duration: 5, weight: 2, color: GOOD },
  missiles: { name: 'Mísseis', text: 'Três mísseis procuram os blocos mais resistentes.', duration: 0, weight: 2.5, color: GOOD },
  multi: { name: 'Multibola', text: 'A bola divide-se em três.', duration: 0, weight: 2.5, color: GOOD },
  giant: { name: 'Bola gigante', text: 'A bola cresce e atravessa os blocos que parte.', duration: 9, weight: 2, color: GOOD },
  wide: { name: 'Barra larga', text: 'A plataforma cresce, e cada zona também.', duration: 14, weight: 2, color: GOOD },
  magnet: { name: 'Íman', text: 'A bola cola-se à plataforma. Aponta e toca para a soltar.', duration: 12, weight: 1.5, color: GOOD },
  slow: { name: 'Tempo lento', text: 'Tudo abranda, menos a plataforma.', duration: 7, weight: 2, color: GOOD },
  shield: { name: 'Escudo', text: 'Uma rede salva a próxima bola perdida.', duration: 0, weight: 1.2, color: GOOD },
  overload: { name: 'Sobrecarga', text: 'A bola leva gelo, fogo e energia ao mesmo tempo.', duration: 8, weight: 1, color: GOOD },
  hole: { name: 'Buraco negro', text: 'Puxa os blocos para um ponto e rebenta-os.', duration: 0, weight: 1.5, color: GOOD },
  unstable: { name: 'Cápsula instável', text: 'Vale muitos pontos, mas encolhe a plataforma.', duration: 8, weight: 1.2, color: 0xff3b57 },
  ice: { name: 'Gelo', text: 'A bola congela blocos. Congelado, qualquer bloco parte-se com um só toque.', duration: 14, weight: 0, color: 0x4cc9ff },
  fire: { name: 'Fogo', text: 'A bola explode e atinge os blocos à volta.', duration: 14, weight: 0, color: 0xff7a1f },
  energy: { name: 'Energia', text: 'A bola lança raios que saltam de bloco em bloco.', duration: 14, weight: 0, color: 0x9b5cff },
};
export const POWER_IDS = Object.keys(POWERS) as PowerId[];

export const POWER = {
  fall: 2.5,
  radius: 0.3,
  /** Good timed powers that can run together. The element of a plain paddle has its own slot. */
  maxActive: 2,
  gunPeriod: 0.4,
  laserPeriod: 0.25,
  laserHalfWidth: 0.42,
  missileSpeed: 11,
  missileDamage: 3,
  giantScale: 1.55,
  giantMax: 0.27,
  wideScale: 1.4,
  narrowScale: 0.7,
  slowScale: 0.5,
  holeRadius: 1.75,
  holeTime: 1.3,
  holeDamage: 3,
  catchScore: 50,
  unstableScore: 600,
  /** Seconds between capsules dropped by a boss: shortest gap, and longest wait */
  bossGap: 13,
  bossWait: 21,
  /** Seconds a plain paddle goes without an element before one falls from the top */
  refill: 20,
} as const;

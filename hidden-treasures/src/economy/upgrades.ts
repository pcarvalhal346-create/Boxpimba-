export type TrackId = 'alcance' | 'sensibilidade' | 'precisao' | 'profundidade' | 'metais' | 'pa' | 'mochila';
export interface Track {
  id: TrackId;
  name: string;
  about: string;
  levels: readonly number[];
  costs: readonly number[];
  show: (v: number) => string;
}
const dec = (v: number): string => String(v).replace('.', ',');
export const TRACKS: readonly Track[] = [
  { id: 'alcance', name: 'Bobina larga', about: 'Sente objetos mais longe da bobina.', levels: [1.5, 2, 2.6, 3.3], costs: [70, 210, 560], show: (v) => `${dec(v)} m` },
  { id: 'sensibilidade', name: 'Amplificador', about: 'Sinal mais forte à distância: localizas mais depressa.', levels: [1, 1.25, 1.55, 1.9], costs: [60, 190, 480], show: (v) => `×${dec(v)}` },
  { id: 'precisao', name: 'Filtro de ruído', about: 'Leituras mais estáveis e profundidade mais certa.', levels: [0.16, 0.1, 0.05, 0.015], costs: [50, 160, 420], show: (v) => `±${Math.round(v * 100)}%` },
  { id: 'profundidade', name: 'Oscilador grave', about: 'Alcança objetos enterrados mais fundo.', levels: [0.48, 0.62, 0.76, 0.94], costs: [60, 200, 560], show: (v) => `${Math.round(v * 100)} cm` },
  { id: 'metais', name: 'Discriminador', about: 'Distingue famílias de metal e, por fim, o metal.', levels: [0, 1, 2, 3], costs: [80, 220, 520], show: (v) => ['não distingue', 'ferroso ou não', 'família', 'metal exato'][v]! },
  { id: 'pa', name: 'Pá temperada', about: 'Escava mais depressa.', levels: [1, 1.35, 1.75, 2.3], costs: [45, 150, 390], show: (v) => `×${dec(v)}` },
  { id: 'mochila', name: 'Mochila', about: 'Mais espaço para o passeio.', levels: [8, 12, 18, 26], costs: [55, 170, 450], show: (v) => `${v} lugares` },
];

export type Levels = Record<TrackId, number>;
export const startLevels = (): Levels => ({ alcance: 0, sensibilidade: 0, precisao: 0, profundidade: 0, metais: 0, pa: 0, mochila: 0 });

export class Economy {
  money = 0;
  levels: Levels = startLevels();

  value(id: TrackId): number {
    return TRACKS.find((t) => t.id === id)!.levels[this.levels[id]]!;
  }
  nextCost(id: TrackId): number | null {
    return TRACKS.find((t) => t.id === id)!.costs[this.levels[id]] ?? null;
  }
  buy(id: TrackId): boolean {
    const cost = this.nextCost(id);
    if (cost === null || cost > this.money) return false;
    this.money -= cost;
    this.levels[id]++;
    return true;
  }
}

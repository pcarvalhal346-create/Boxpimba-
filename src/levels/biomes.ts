import type { BrickType } from '../entities/brick';
import type { BiomeId } from './types';

export interface BiomeDef {
  readonly id: BiomeId;
  readonly name: string;
  readonly boss: string;
  /** Special bricks and their relative frequency */
  readonly specials: readonly (readonly [BrickType, number])[];
  readonly speed: number;
  /** Arena feature this biome introduces, and what the player is told */
  readonly feature: 'portals' | 'current' | 'well';
  readonly featureText: string;
  readonly levelNames: readonly string[];
}

export const BIOMES: readonly BiomeDef[] = [
  {
    id: 'nexus', name: 'Crystal Nexus', boss: 'prismarca', speed: 1,
    specials: [['phase', 5], ['volatile', 2], ['drifter', 1]],
    feature: 'portals', featureText: 'Portais ligam os dois lados da arena.',
    levelNames: ['Limiar', 'Geometria Viva', 'Sala dos Ecos', 'Rosácea', 'Fio de Luz'],
  },
  {
    id: 'abyss', name: 'Frozen Abyss', boss: 'leviata', speed: 0.96,
    specials: [['living', 5], ['drifter', 2], ['phase', 1]],
    feature: 'current', featureText: 'A corrente empurra a bola de um lado para o outro.',
    levelNames: ['Plataforma Continental', 'Cardume de Vidro', 'Fossa Silenciosa', 'Pressão', 'Neve Marinha'],
  },
  {
    id: 'solar', name: 'Solar Ruins', boss: 'helios', speed: 1.06,
    specials: [['ember', 4], ['volatile', 4], ['drifter', 1]],
    feature: 'well', featureText: 'O sol menor curva a bola e incendeia-a.',
    levelNames: ['Átrio Queimado', 'Relógio de Sol', 'Colunata', 'Eclipse', 'Cinza Dourada'],
  },
];
export const biomeById = (id: BiomeId): BiomeDef => BIOMES.find((b) => b.id === id)!;

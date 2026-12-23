/** Everything that can be found. People, places and prices belong to the made-up coast of Vela Mansa. */
import type { ZoneId } from '../world/layout';

export const RARITIES = ['comum', 'incomum', 'raro', 'epico', 'lendario', 'mitico'] as const;
export type Rarity = (typeof RARITIES)[number];
export const RARITY: Record<Rarity, { name: string; color: string; depth: readonly [number, number] }> = {
  comum: { name: 'Comum', color: '#7d8a86', depth: [0.1, 0.36] },
  incomum: { name: 'Incomum', color: '#4f8f6b', depth: [0.14, 0.44] },
  raro: { name: 'Raro', color: '#3576a8', depth: [0.22, 0.6] },
  epico: { name: 'Épico', color: '#7d55a3', depth: [0.34, 0.76] },
  lendario: { name: 'Lendário', color: '#c27a1c', depth: [0.46, 0.92] },
  mitico: { name: 'Mítico', color: '#c2456a', depth: [0.62, 1.04] },
};

export type Metal = 'ferro' | 'aluminio' | 'latao' | 'cobre' | 'bronze' | 'prata' | 'ouro';
/** `id` is the number shown on the detector (like a real target ID), `family` the coarse reading */
export const METALS: Record<Metal, { name: string; family: string; id: number; color: string; rust: string; rough: number }> = {
  ferro: { name: 'Ferro', family: 'Ferroso', id: 12, color: '#7b7f86', rust: '#8a4a2b', rough: 0.55 },
  aluminio: { name: 'Alumínio', family: 'Leve', id: 34, color: '#ccd2d6', rust: '#8d918e', rough: 0.42 },
  latao: { name: 'Latão', family: 'Liga', id: 52, color: '#d9b256', rust: '#6f6a3f', rough: 0.34 },
  bronze: { name: 'Bronze', family: 'Liga', id: 58, color: '#b98546', rust: '#4f7a66', rough: 0.4 },
  cobre: { name: 'Cobre', family: 'Condutor', id: 70, color: '#cf7a4f', rust: '#4f8f7c', rough: 0.36 },
  prata: { name: 'Prata', family: 'Condutor', id: 86, color: '#e4e8ec', rust: '#5a5a5e', rough: 0.24 },
  ouro: { name: 'Ouro', family: 'Nobre', id: 94, color: '#f2c14a', rust: '#a27a35', rough: 0.2 },
};

export const CATEGORIES = {
  moeda: 'Moedas',
  joia: 'Joias',
  medalha: 'Medalhas',
  vestuario: 'Botões e fivelas',
  chave: 'Chaves',
  ferragem: 'Ferragens',
  relogio: 'Relógios',
  amuleto: 'Amuletos',
  artefacto: 'Artefactos',
} as const;
export type Category = keyof typeof CATEGORIES;

export type ModelKind =
  | 'coin' | 'ring' | 'medal' | 'button' | 'key' | 'horseshoe' | 'watch' | 'bracelet' | 'amulet'
  | 'cap' | 'buckle' | 'bell' | 'compass' | 'fish' | 'astrolabe' | 'crown' | 'spoon' | 'swallow';

export interface TreasureDef {
  id: string;
  name: string;
  category: Category;
  rarity: Rarity;
  metal: Metal;
  /** grams */
  weight: number;
  /** price in mint state, in "velas", the local coin */
  value: number;
  model: ModelKind;
  /** picks a variation inside the model builder */
  variant: number;
  gem?: string;
  description: string;
  /** zones where it turns up more often */
  likes: readonly ZoneId[];
}

const t = (
  id: string, name: string, category: Category, rarity: Rarity, metal: Metal, weight: number, value: number,
  model: ModelKind, variant: number, likes: readonly ZoneId[], description: string, gem?: string,
): TreasureDef => ({ id, name, category, rarity, metal, weight, value, model, variant, likes, description, ...(gem ? { gem } : {}) });

export const CATALOG: readonly TreasureDef[] = [
  t('carica', 'Carica de Gasosa Marés', 'ferragem', 'comum', 'aluminio', 3, 6, 'cap', 0, ['mare', 'praia'],
    'A Gasosa Marés fechou há quarenta verões, mas ainda há quem jure que sabia a limão e a sal.'),
  t('vintem', 'Vintém da Ribeira', 'moeda', 'comum', 'cobre', 6, 10, 'coin', 0, ['mare', 'praia'],
    'Pagava a travessia do rio. Os barqueiros atiravam um à água por cada viagem sem sustos.'),
  t('botao-marujo', 'Botão de Marujo', 'vestuario', 'comum', 'latao', 4, 9, 'button', 0, ['praia', 'mare'],
    'Tem uma âncora gravada. Os marujos de Vela Mansa cosiam sempre um a mais, por dentro, para o regresso.'),
  t('chave-barraca', 'Chave de Barraca de Praia', 'chave', 'comum', 'ferro', 28, 11, 'key', 0, ['praia', 'dunas'],
    'Abria a barraca número sete. A barraca foi-se com o vento em 1931; a chave ficou à espera.'),
  t('colher', 'Colher de Farnel', 'ferragem', 'comum', 'aluminio', 22, 8, 'spoon', 0, ['prado', 'pinhal'],
    'Dobrada no cabo, de tanto raspar o fundo da panela de arroz.'),
  t('ferradura', 'Ferradura de Almocreve', 'ferragem', 'comum', 'ferro', 340, 14, 'horseshoe', 0, ['prado', 'pinhal'],
    'De uma mula com fama de teimosa. Pendura-se com as pontas para cima, para a sorte não cair.'),
  t('meia-vela', 'Meia Vela de Prata', 'moeda', 'incomum', 'prata', 7, 26, 'coin', 1, ['praia', 'dunas'],
    'A primeira moeda cunhada na vila. O desenho saiu torto e o povo gostou mais assim.'),
  t('fivela', 'Fivela de Peregrino', 'vestuario', 'incomum', 'bronze', 41, 24, 'buckle', 0, ['prado', 'pinhal'],
    'Os romeiros da Senhora da Bruma deixavam a fivela no caminho e voltavam de cinto atado com corda.'),
  t('chocalho', 'Chocalho da Serra Baixa', 'ferragem', 'incomum', 'latao', 180, 28, 'bell', 0, ['prado'],
    'Ainda toca. Diz-se que cada rebanho tinha a sua nota e que o vale, ao fim do dia, soava a música.'),
  t('alianca', 'Aliança do Areal', 'joia', 'incomum', 'prata', 4, 34, 'ring', 0, ['mare', 'praia'],
    'Por dentro lê-se «até à próxima maré». Não se sabe se foi perdida ou devolvida ao mar.'),
  t('botao-banda', 'Botão da Banda Filarmónica', 'vestuario', 'incomum', 'latao', 6, 22, 'button', 1, ['prado', 'dunas'],
    'Da farda do bombardino. A banda tocava de costas para o mar para o som chegar à serra.'),
  t('medalha-regata', 'Medalha da Regata das Traineiras', 'medalha', 'incomum', 'bronze', 35, 36, 'medal', 0, ['praia', 'mare'],
    'Segundo lugar, 1924. O primeiro lugar foi desclassificado por levar a sogra a remar.'),
  t('sardinha', 'Sardinha de Votos', 'amuleto', 'incomum', 'cobre', 19, 30, 'fish', 0, ['mare', 'praia'],
    'Pedia-se um desejo e enterrava-se na areia. Quem a encontra fica com o desejo por cumprir.'),
  t('chave-farol', 'Chave do Farol Velho', 'chave', 'raro', 'latao', 64, 74, 'key', 1, ['promontorio'],
    'O farol já mudou de fechadura três vezes. O faroleiro nunca admitiu ter perdido nenhuma.'),
  t('pulseira-sal', 'Pulseira da Salineira', 'joia', 'raro', 'prata', 31, 82, 'bracelet', 0, ['mare', 'dunas'],
    'Contas em forma de cristal de sal, uma por cada safra. Tem dezanove.'),
  t('relogio-bolso', 'Relógio do Chefe da Estação', 'relogio', 'raro', 'prata', 96, 96, 'watch', 0, ['pinhal', 'prado'],
    'Parado às 5 e 40. O comboio de Vela Mansa chegava sempre às 5 e 41.'),
  t('real-sereia', 'Real da Sereia', 'moeda', 'raro', 'prata', 14, 88, 'coin', 2, ['dunas', 'promontorio'],
    'Cunhado para pagar à sereia que guiou a frota de regresso. Nunca foi levantado.'),
  t('bussola', 'Bússola do Contrabandista', 'artefacto', 'raro', 'latao', 118, 104, 'compass', 0, ['promontorio', 'dunas'],
    'Não aponta para norte: aponta para a enseada onde o café chegava de noite.'),
  t('anel-azul', 'Anel do Azul Profundo', 'joia', 'epico', 'ouro', 9, 215, 'ring', 1, ['dunas', 'ruinas'],
    'A pedra muda de tom com a hora. Ao fim da tarde fica igualzinha ao mar.', '#2f6fb5'),
  t('andorinha', 'Andorinha de Torna-Viagem', 'amuleto', 'epico', 'prata', 27, 190, 'swallow', 0, ['pinhal', 'promontorio'],
    'Oferecia-se aos que partiam. As andorinhas voltam sempre ao mesmo beiral.'),
  t('medalha-bruma', 'Medalha da Noite da Bruma', 'medalha', 'epico', 'ouro', 44, 240, 'medal', 1, ['promontorio', 'ruinas'],
    'Dada às mulheres que acenderam fogueiras na falésia e trouxeram onze barcos a casa.'),
  t('pulseira-moura', 'Pulseira da Moura Adormecida', 'joia', 'epico', 'ouro', 52, 265, 'bracelet', 1, ['ruinas', 'pinhal'],
    'A lenda diz que a moura dorme sob a atalaia e só acorda se lhe devolverem a pulseira. Sem pressa.', '#3f9c82'),
  t('astrolabio', 'Astrolábio de Mestra Iria', 'artefacto', 'lendario', 'bronze', 420, 560, 'astrolabe', 0, ['promontorio', 'ruinas'],
    'Mestra Iria cartografou a costa sem nunca sair da vila. Os pilotos vinham perguntar-lhe o caminho.'),
  t('dobrao-aurelia', 'Dobrão da Rainha Aurélia', 'moeda', 'lendario', 'ouro', 27, 490, 'coin', 3, ['ruinas', 'pinhal'],
    'Só se cunharam doze. A rainha usava-os para jogar às damas com a cozinheira.'),
  t('relogio-mares', 'Relógio das Marés', 'relogio', 'lendario', 'ouro', 110, 640, 'watch', 1, ['ruinas', 'promontorio'],
    'Tem três ponteiros: horas, minutos e mar. O terceiro ainda anda.'),
  t('coroa-espuma', 'Coroa de Espuma', 'artefacto', 'mitico', 'ouro', 380, 1650, 'crown', 0, ['ruinas'],
    'Da Rainha Aurélia, que a trocou por um barco e um cesto de figos. Dizem que nunca se arrependeu.', '#e58aa0'),
  t('olho-atlantico', 'Olho do Atlântico', 'amuleto', 'mitico', 'prata', 73, 1420, 'amulet', 0, ['promontorio', 'pinhal', 'ruinas'],
    'Ninguém sabe quem o fez. Encostado ao ouvido, ouve-se o mar; e, se houver paciência, uma resposta.', '#4fb7b0'),
];

export const byId = (id: string): TreasureDef => {
  const d = CATALOG.find((x) => x.id === id);
  if (!d) throw new Error(`unknown treasure ${id}`);
  return d;
};

export function conditionName(c: number): string {
  return c < 0.25 ? 'Muito gasto' : c < 0.45 ? 'Gasto' : c < 0.65 ? 'Razoável' : c < 0.85 ? 'Bom' : 'Excelente';
}
/** estimated price of one specific object */
export function priceOf(def: TreasureDef, condition: number): number {
  return Math.max(1, Math.round(def.value * (0.45 + 0.6 * condition)));
}

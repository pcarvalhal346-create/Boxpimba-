import { LIGHT } from '../config/gameplay';
import { elementsOf } from './stats';
import type { Hooks, UpgradeDef } from './types';

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** 28 base upgrades (4 per category), 7 unlockable ones and 3 boss relics. */
export const UPGRADES: readonly UpgradeDef[] = [
  // ───────────── Gelo
  {
    id: 'deep_frost', name: 'Geada Profunda', category: 'ice', rarity: 'common', max: 2, needsElements: ['ice'],
    describe: (n) => (n === 1 ? 'O gelo alastra também aos blocos na diagonal.' : 'O gelo alastra a dois blocos de distância.'),
    apply: (s, n) => { s.ice.reach = 1 + n; },
  },
  {
    id: 'splinters', name: 'Estilhaços', category: 'ice', rarity: 'rare', max: 2, needsElements: ['ice'],
    describe: (n) => `Um bloco congelado que se parte dispara ${1 + n * 2} lâminas de gelo.`,
    hooks: {
      onBrickDestroyed: (w, b, i, n) => {
        // Splinters breaking other frozen bricks would never end; one generation is enough
        if (!i.shattered || i.cause === 'projectile') return;
        const count = 1 + n * 2;
        for (let k = 0; k < count; k++) w.fireShard(b.x, b.y, ((k + 0.5) / count - 0.5) * 2.6, 'ice');
      },
    },
  },
  {
    id: 'absolute_zero', name: 'Zero Absoluto', category: 'ice', rarity: 'legendary', max: 1, requires: ['deep_frost'], needsElements: ['ice'],
    describe: () => 'O gelo nunca derrete e, quando um bloco congelado se parte, congela os vizinhos.',
    apply: (s) => { s.ice.permanent = true; },
    hooks: { onBrickDestroyed: (w, b, i) => { if (i.shattered) w.freezeAround(b.x, b.y, 1); } },
  },
  {
    id: 'superconductor', name: 'Supercondutor', category: 'ice', rarity: 'epic', max: 1, synergy: true,
    requiresCategories: ['ice', 'energy'], needsElements: ['ice', 'energy'],
    describe: () => 'Saltar para um bloco congelado não gasta o raio. Gelo e energia partem tudo em cadeia.',
    apply: (s) => { s.energy.freeThroughIce = true; },
  },
  // ───────────── Fogo
  {
    id: 'embers', name: 'Rescaldo', category: 'fire', rarity: 'common', max: 3, needsElements: ['fire'],
    describe: (n) => `Os blocos que resistem a uma explosão ficam a arder e sofrem ${plural(n, 'dano', 'danos')} ao longo do tempo.`,
    hooks: { onExplosion: (w, x, y, _i, n) => w.burnAround(x, y, w.stats.fire.radius + 0.1, n) },
  },
  {
    id: 'chain_reaction', name: 'Reação em Cadeia', category: 'fire', rarity: 'rare', max: 2, needsElements: ['fire'],
    describe: (n) => `Os blocos destruídos por explosões também explodem, até ${plural(n, 'geração', 'gerações')}.`,
    hooks: {
      onBrickDestroyed: (w, b, i, n) => {
        if (i.cause === 'explosion' && i.gen < n) w.queueExplosion(b.x, b.y, 0.85, 1, i.gen + 1, 0.09);
      },
    },
  },
  {
    id: 'meteor', name: 'Meteoro', category: 'fire', rarity: 'legendary', max: 1, requires: ['embers'], needsElements: ['fire'],
    describe: () => 'Quando gastas a última carga de fogo, cai um meteoro no bloco mais resistente.',
    hooks: {
      onElementSpent: (w, _b, element) => {
        if (element !== 'fire') return;
        const t = w.strongestTarget();
        if (!t) return;
        w.queueExplosion(t.x, t.y, 1.5, 3, 9, 0.35);
        w.emit({ type: 'upgradeProc', id: 'meteor', x: t.x, y: t.y });
      },
    },
  },
  {
    id: 'geyser', name: 'Géiser', category: 'fire', rarity: 'epic', max: 1, synergy: true,
    requiresCategories: ['fire', 'ice'], needsElements: ['fire', 'ice'],
    describe: () => 'Um choque térmico liberta vapor que atinge toda a coluna acima e abaixo.',
    hooks: {
      onExplosion: (w, x, y, i) => {
        if (!i.thermal) return;
        w.damageColumn(x, 0.6, 2, y);
        w.emit({ type: 'upgradeProc', id: 'geyser', x, y });
      },
    },
  },
  // ───────────── Energia
  {
    id: 'fork', name: 'Bifurcação', category: 'energy', rarity: 'common', max: 2, needsElements: ['energy'],
    describe: (n) => `O raio divide-se em ${n + 1} ramos à partida.`,
    apply: (s, n) => { s.energy.forks = 1 + n; },
  },
  {
    id: 'capacitor', name: 'Condensador', category: 'energy', rarity: 'rare', max: 2,
    describe: (n) => `Por cada ${n === 1 ? 9 : 6} blocos destruídos, cai um relâmpago no bloco mais resistente.`,
    hooks: {
      onBrickDestroyed: (w, _b, i, n) => {
        if (i.gen >= 8) return; // its own kills don't recharge it
        if (w.count('capacitor') >= (n === 1 ? 9 : 6)) {
          w.resetCount('capacitor');
          w.lightningStrike(2);
        }
      },
    },
  },
  {
    id: 'arc', name: 'Arco Voltaico', category: 'energy', rarity: 'rare', max: 2, needsElements: ['energy'],
    describe: (n) => `Enquanto a bola levar energia, eletrocuta blocos próximos (alcance ${n === 1 ? 'curto' : 'longo'}).`,
    hooks: {
      onStep: (w, dt, n) => {
        if (!w.every('arc', dt, 0.4)) return;
        for (const b of w.balls) if (!b.held && (b.element === 'energy' || b.spectrum)) w.zapNearest(b.x, b.y, 0.9 + n * 0.45);
      },
    },
  },
  {
    id: 'plasma', name: 'Plasma', category: 'energy', rarity: 'epic', max: 1, synergy: true,
    requiresCategories: ['energy', 'fire'], needsElements: ['energy', 'fire'],
    describe: () => 'O último bloco atingido por cada raio explode.',
    hooks: { onChainEnd: (w, x, y) => w.queueExplosion(x, y, 1.15, 1, 2, 0.06) },
  },
  // ───────────── Plataforma
  {
    id: 'wings', name: 'Asas de Prisma', category: 'paddle', rarity: 'common', max: 3,
    describe: () => 'A plataforma cresce e o centro perfeito de cada zona também.',
    apply: (s, n) => { s.paddleWidth += 0.3 * n; s.perfectWindow += 0.05 * n; },
  },
  {
    id: 'cannons', name: 'Canhões Gémeos', category: 'paddle', rarity: 'rare', max: 2,
    describe: (n) => (n === 1 ? 'Cada ressalto perfeito dispara dois projéteis dos extremos.' : 'Todos os ressaltos disparam os canhões.'),
    hooks: {
      onPaddleHit: (w, _b, i, n) => {
        if (!i.perfect && n < 2) return;
        const half = w.paddle.width / 2 - 0.1;
        w.fireShard(w.paddle.x - half, w.paddle.y + 0.3, 0, i.element);
        w.fireShard(w.paddle.x + half, w.paddle.y + 0.3, 0, i.element);
      },
    },
  },
  {
    id: 'magnet', name: 'Íman de Fase', category: 'paddle', rarity: 'epic', max: 1,
    describe: () => 'A bola fica presa à plataforma por um instante. Aponta e toca para a soltar.',
    apply: (s) => { s.magnet = true; },
  },
  {
    id: 'spectrum', name: 'Espectro', category: 'paddle', rarity: 'legendary', max: 1, synergy: true,
    requiresCategories: ['ice', 'fire', 'energy'],
    describe: () => 'Um ressalto perfeito dá à bola os três elementos ao mesmo tempo.',
    hooks: {
      onPaddleHit: (_w, b, i) => {
        if (i.perfect && b.element) b.spectrum = true;
      },
    },
  },
  // ───────────── Bola
  {
    id: 'twin', name: 'Bola Gémea', category: 'ball', rarity: 'epic', max: 2,
    describe: (n) => `Cada lançamento leva mais ${plural(n, 'bola', 'bolas')}.`,
    apply: (s, n) => { s.extraBalls += n; },
  },
  {
    id: 'pierce', name: 'Perfurante', category: 'ball', rarity: 'rare', max: 3,
    describe: (n) => `Depois de cada ressalto na plataforma, atravessa ${plural(n, 'bloco que destrua', 'blocos que destrua')}.`,
    apply: (s, n) => { s.pierce += n; },
  },
  {
    id: 'fission', name: 'Fissão', category: 'ball', rarity: 'rare', max: 2,
    describe: (n) => `Por cada ${n === 1 ? 12 : 8} blocos destruídos, a bola liberta um fragmento durante 9 segundos.`,
    hooks: {
      onBrickDestroyed: (w, b, _i, n) => {
        if (w.count('fission') >= (n === 1 ? 12 : 8)) {
          w.resetCount('fission');
          w.spawnFragment(b.x, b.y, 9);
        }
      },
    },
  },
  {
    id: 'orbit', name: 'Trajetória Curva', category: 'ball', rarity: 'common', max: 2,
    describe: (n) => `A bola curva ${n === 1 ? 'ligeiramente' : 'com força'} na direção dos blocos quando sobe.`,
    apply: (s, n) => { s.homing += 0.45 * n; },
  },
  // ───────────── Defesa
  {
    id: 'light_net', name: 'Rede de Luz', category: 'defense', rarity: 'common', max: 3,
    describe: (n) => `Uma barreira salva a bola ${plural(n, 'vez', 'vezes')} por nível.`,
    apply: (s, n) => { s.barriers += n; },
  },
  {
    id: 'phoenix', name: 'Fénix', category: 'defense', rarity: 'epic', max: 1,
    describe: () => 'Uma vez por partida, a derrota transforma-se numa vaga de fogo e voltas com uma vida.',
    hooks: {
      onLastLife: (w) => {
        if (w.runMemory.has('phoenix')) return false;
        w.runMemory.add('phoenix');
        for (let k = 0; k < 4; k++) w.queueExplosion(-3.3 + k * 2.2, 2.6, 1.8, 2, 9, 0.1 + k * 0.12);
        return true;
      },
    },
  },
  {
    id: 'time_lens', name: 'Lente Temporal', category: 'defense', rarity: 'common', max: 2,
    describe: (n) => `A bola abranda ${n * 18}% ao aproximar-se da plataforma. Mais tempo para escolher a zona.`,
    apply: (s, n) => { s.slowZone = 0.18 * n; },
  },
  {
    id: 'harvest', name: 'Colheita', category: 'defense', rarity: 'rare', max: 1,
    describe: () => 'Cinco ressaltos perfeitos seguidos recuperam a Rede de Luz. Quinze dão uma vida.',
    hooks: {
      onPaddleHit: (w, _b, i) => {
        if (!i.perfect) { w.resetCount('harvest'); return; }
        const c = w.count('harvest');
        if (c === 15) { w.resetCount('harvest'); w.gainLife(); }
        else if (c % 5 === 0) w.addBarrier(1);
      },
    },
  },
  // ───────────── Luz
  {
    id: 'lens', name: 'Lente', category: 'light', rarity: 'common', max: 2,
    describe: (n) => `Cada raio de luz atravessa mais ${plural(n, 'bloco', 'blocos')} antes de parar.`,
    apply: (s, n) => { s.light.pass = n; },
  },
  {
    id: 'light_feedback', name: 'Retorno de Luz', category: 'light', rarity: 'common', max: 1,
    describe: () => 'Quando a luz se divide, a bola ganha uma carga. Se vier neutra, recebe um elemento.',
    hooks: {
      onLightSplit: (w, b) => {
        const all = elementsOf(w.stats);
        b.element ??= b.lastElement = all[w.count('light_feedback') % all.length]!;
        b.charges = Math.min(Math.max(b.charges, LIGHT.maxCharges), b.charges + 1);
      },
    },
  },
  {
    id: 'white_ray', name: 'Quarto Raio', category: 'light', rarity: 'rare', max: 1,
    describe: () => 'A luz divide-se em quatro. O raio branco abre qualquer cristal-alvo.',
    apply: (s) => { s.light.fourth = true; },
  },
  {
    id: 'light_hall', name: 'Sala de Espelhos', category: 'light', rarity: 'rare', max: 2,
    describe: (n) => `Os raios ressaltam nas paredes da arena ${plural(n, 'vez', 'vezes')}.`,
    apply: (s, n) => { s.light.walls = n; },
  },

  // ───────────── Desbloqueáveis com fragmentos
  {
    id: 'ricochet', name: 'Ricochete', category: 'ball', rarity: 'rare', max: 1, unlock: { cost: 90 },
    describe: () => 'Cada parede tocada soma 1 de dano ao impacto seguinte, até 3.',
    hooks: { onWallHit: (_w, b) => { b.power = Math.min(3, b.power + 1); } },
  },
  {
    id: 'blizzard', name: 'Nevasca', category: 'ice', rarity: 'rare', max: 2, unlock: { cost: 90 },
    describe: (n) => `Cada nível começa com ${n * 5} blocos congelados.`,
    hooks: { onLevelStart: (w, n) => w.freezeRandom(n * 5) },
  },
  {
    id: 'storm', name: 'Tempestade', category: 'energy', rarity: 'epic', max: 1, unlock: { cost: 130 },
    describe: () => 'Cada combo de 10 desencadeia três relâmpagos.',
    hooks: {
      onBrickDestroyed: (w, _b, i) => {
        if (i.gen < 8 && w.combo > 0 && w.combo % 10 === 0) for (let k = 0; k < 3; k++) w.lightningStrike(1);
      },
    },
  },
  {
    id: 'sunburst', name: 'Clarão', category: 'fire', rarity: 'epic', max: 1, needsElements: ['fire'], unlock: { cost: 130 },
    describe: () => 'Um ressalto perfeito na zona de fogo faz explodir o próprio ar: a explosão seguinte tem o dobro do raio.',
    hooks: { onPaddleHit: (w, _b, i) => { if (i.perfect && i.element === 'fire') w.empowerExplosion(); } },
  },
  {
    id: 'echo', name: 'Eco', category: 'paddle', rarity: 'rare', max: 1, unlock: { cost: 110 },
    describe: () => 'Cada quarto ressalto lança uma bola fantasma simétrica durante 5 segundos.',
    hooks: {
      onPaddleHit: (w, b) => {
        if (w.count('echo') >= 4) { w.resetCount('echo'); w.spawnEcho(b, 5); }
      },
    },
  },
  {
    id: 'mirror', name: 'Rede Espelhada', category: 'defense', rarity: 'rare', max: 1, requires: ['light_net'], unlock: { cost: 100 },
    describe: () => 'Quando a Rede de Luz salva a bola, devolve-a com os três elementos.',
    hooks: {
      onBarrier: (w, b) => {
        b.element = b.element ?? elementsOf(w.stats)[0]!;
        b.charges = Math.max(b.charges, 2);
        b.spectrum = true;
      },
    },
  },
  {
    id: 'rainbow', name: 'Arco-Íris', category: 'light', rarity: 'legendary', max: 1, unlock: { cost: 150 },
    describe: () => 'Os raios ganham a força do elemento: o fogo explode, o gelo alastra e a energia salta de bloco em bloco.',
    apply: (s) => { s.light.full = true; },
  },

  // ───────────── Relíquias dos bosses
  {
    id: 'relic_nexus', name: 'Olho da Prismarca', category: 'energy', rarity: 'legendary', max: 1, unlock: { boss: 'prismarca' },
    describe: () => 'A bola nunca fica neutra por muito tempo: recupera uma carga do último elemento ao fim de 1,5 segundos.',
    hooks: {
      onStep: (w) => {
        for (const b of w.balls) {
          if (!b.element && b.lastElement && !b.held && b.neutralTime > 1.5) {
            b.element = b.lastElement;
            b.charges = 1;
          }
        }
      },
    },
  },
  {
    id: 'relic_abyss', name: 'Lágrima Abissal', category: 'ice', rarity: 'legendary', max: 1, unlock: { boss: 'leviata' },
    describe: () => 'Perder uma vida congela o campo inteiro. Ganhas uma barreira em cada nível.',
    apply: (s) => { s.barriers += 1; },
    hooks: { onBallLost: (w) => w.freezeRandom(999) },
  },
  {
    id: 'relic_sun', name: 'Coroa Solar', category: 'fire', rarity: 'legendary', max: 1, unlock: { boss: 'helios' },
    describe: () => 'Cada terceira explosão torna-se uma nova com o dobro do alcance.',
    hooks: {
      onExplosion: (w, _x, _y, i) => {
        if (i.gen === 0 && w.count('relic_sun') % 3 === 2) w.empowerExplosion();
      },
    },
  },
];

export const upgradeById: ReadonlyMap<string, UpgradeDef> = new Map(UPGRADES.map((u) => [u.id, u]));
export const BASE_POOL: readonly string[] = UPGRADES.filter((u) => !u.unlock).map((u) => u.id);
export type HookName = keyof Hooks;

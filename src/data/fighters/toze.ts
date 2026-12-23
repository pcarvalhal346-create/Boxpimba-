import type { FighterData } from '../../combat/types';

/**
 * Opponent 1 — Tozé "Bitoque" Marques. Tutorial-grade puzzle: teaches dodging and countering.
 * Strategy (GAME_DESIGN.md): dodge the slow jab and hit back during the recovery; duck/dodge the
 * "Panelada" hook and punish the long recovery; punch him while he sniffs the air (taunt) for a star.
 * Secret: a star uppercut during the taunt is an instant knockdown.
 */
export const TOZE: FighterData = {
  id: 'toze',
  name: 'Tozé Marques',
  nickname: 'Bitoque',
  origin: 'Lisboa, Portugal',
  age: 44,
  weightKg: 118,
  record: { w: 9, l: 21, ko: 3 },
  circuit: 'menor',
  maxHealth: 96,
  healthRegenBetweenRounds: 0.25,
  getUpCount: [4, 7, 11],
  getUpHealth: [0.55, 0.35, 0.2],
  flurry: { stunFrames: 70, maxHits: 4 },
  vulnerability: { head: 1, body: 1.1 },
  reactionFrames: 14,
  punishAttack: 'punish',
  attacks: {
    jab: {
      id: 'jab',
      tellAnim: 'tell_jab',
      anim: 'jab',
      tell: { frames: 34, sfx: 'tell_low' },
      active: 6,
      recovery: 18,
      target: 'high',
      damage: 9,
      chipOnBlock: 1,
      avoid: ['dodgeLeft', 'dodgeRight', 'block'],
      counterWindow: { from: 14, to: 28, zones: ['head', 'body'] },
      punishWindow: 50,
    },
    panelada: {
      id: 'panelada',
      tellAnim: 'tell_panelada',
      anim: 'panelada',
      tell: { frames: 48, sfx: 'tell_high', flash: 'red' },
      active: 8,
      recovery: 26,
      target: 'high',
      damage: 18,
      chipOnBlock: 0,
      avoid: ['duck', 'dodgeLeft', 'dodgeRight'],
      guardBreak: true,
      counterWindow: { from: 26, to: 42, zones: ['body'], starReward: true },
      punishWindow: 70,
    },
    punish: {
      id: 'punish',
      tellAnim: 'tell_jab',
      anim: 'jab',
      tell: { frames: 14, sfx: 'tell_low' },
      active: 6,
      recovery: 16,
      target: 'high',
      damage: 11,
      chipOnBlock: 2,
      avoid: ['dodgeLeft', 'dodgeRight', 'block'],
      punishWindow: 36,
    },
  },
  phases: [
    {
      id: 'calmo',
      healthBelow: 100,
      minRound: 1,
      tellScale: 1,
      patterns: [
        {
          weight: 4,
          steps: [
            { kind: 'wait', min: 50, max: 90 },
            { kind: 'attack', id: 'jab' },
          ],
        },
        {
          weight: 2,
          steps: [
            { kind: 'wait', min: 60, max: 100 },
            { kind: 'attack', id: 'panelada' },
          ],
        },
        {
          weight: 2,
          steps: [
            { kind: 'wait', min: 40, max: 70 },
            { kind: 'taunt', frames: 110 },
          ],
        },
      ],
    },
    {
      id: 'irritado',
      healthBelow: 40,
      minRound: 1,
      tellScale: 0.8,
      tint: 'angry',
      patterns: [
        {
          weight: 4,
          steps: [
            { kind: 'wait', min: 30, max: 60 },
            { kind: 'attack', id: 'jab' },
            { kind: 'wait', min: 4, max: 8 },
            { kind: 'attack', id: 'jab' },
          ],
        },
        {
          weight: 3,
          steps: [
            { kind: 'wait', min: 40, max: 70 },
            { kind: 'attack', id: 'panelada' },
          ],
        },
        {
          weight: 1,
          steps: [
            { kind: 'wait', min: 30, max: 50 },
            { kind: 'taunt', frames: 90 },
          ],
        },
      ],
    },
  ],
  instantKnockdowns: [
    {
      id: 'toze_sniff',
      description: 'Uppercut ★ durante a pose de cheirar o petisco',
      when: 'taunting',
      punch: 'upper',
    },
  ],
  canWinByDecision: true,
  atlas: 'toze',
  music: 'fight_menor',
};

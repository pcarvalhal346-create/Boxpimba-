import { Btn, type InputFrame } from '../../src/core/input';
import { SeededRandom } from '../../src/core/SeededRandom';
import { Fight } from '../../src/combat/Fight';
import { PLAYER } from '../../src/data/player';

export type Bot = (f: Fight, rng: SeededRandom) => number;

/** Knows the pattern rules: dodges late in every tell, punishes every opening, uppercuts taunts. */
export const perfectBot: Bot = (f) => {
  if (f.phase === 'playerDown') return f.frame % 2 ? Btn.JabL : 0;
  if (f.phase === 'between') return f.frame % 30 === 0 ? Btn.Skip : 0;
  if (f.phase !== 'fight' || f.pState !== 'idle') return 0;
  if (f.oState === 'tell' && f.attack) {
    const cw = f.attack.counterWindow;
    if (cw?.starReward && f.stars < 3) {
      const scale = f.tellFrames / f.attack.tell.frames;
      const t = f.oTimer + PLAYER.body.antic;
      if (t >= Math.ceil(cw.from * scale) + 1 && t <= Math.floor(cw.to * scale)) return Btn.BodyL;
    }
    const left = f.tellFrames - f.oTimer;
    return left <= PLAYER.dodge.antic + 4 ? Btn.DodgeL : 0;
  }
  // save stars for the taunt: star uppercut during the pose is the secret instant knockdown
  if (f.oState === 'taunt') return f.stars > 0 ? Btn.Upper : f.frame % 2 ? Btn.BodyL : Btn.BodyR;
  if (f.oState === 'recover' || f.oState === 'hurt' || f.oState === 'stunned')
    return f.stars >= 3 ? Btn.Upper : f.frame % 2 ? Btn.JabL : Btn.JabR;
  return 0;
};

/** Presses random buttons several times per second, no reading of the opponent. */
export const mashBot: Bot = (f, rng) => {
  if (f.phase === 'between') return Btn.Skip;
  if (rng.next() < 0.25) {
    const opts = [Btn.JabL, Btn.JabR, Btn.BodyL, Btn.BodyR, Btn.JabL, Btn.JabR, Btn.DodgeL, Btn.Block];
    return opts[rng.int(0, opts.length - 1)]!;
  }
  return 0;
};

/** Only defends (dodges every tell), never attacks. */
export const defendBot: Bot = (f) => {
  if (f.phase === 'playerDown') return f.frame % 2 ? Btn.JabL : 0;
  if (f.phase === 'between') return f.frame % 30 === 0 ? Btn.Skip : 0;
  if (f.phase !== 'fight' || f.pState !== 'idle') return 0;
  if (f.oState === 'tell' && f.tellFrames - f.oTimer <= PLAYER.dodge.antic + 4) return Btn.DodgeL;
  return 0;
};

export function runFight(fight: Fight, bot: Bot, botSeed = 7, maxFrames = 60 * 60 * 10) {
  const rng = new SeededRandom(botSeed);
  const input: InputFrame = { pressed: 0, held: 0 };
  let prevHeld = 0;
  for (let i = 0; i < maxFrames && fight.phase !== 'over'; i++) {
    const held = bot(fight, rng);
    input.pressed = held & ~prevHeld;
    input.held = held;
    prevHeld = held;
    fight.step(input);
  }
  return fight;
}

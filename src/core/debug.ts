import { Bot } from '../gameplay/Bot';
import { Run, type RunCheckpoint } from '../gameplay/Run';
import { UPGRADES } from '../upgrades/catalog';
import type { Game } from './Game';

/** Loaded only with ?debug: lets tests drive the real game quickly and lets us inspect any stage. */
export function expose(game: Game): void {
  const bot = new Bot(Math.random, 1);
  const input = game.input;
  const update = input.update.bind(input);
  const api = {
    game,
    autopilot: false,
    /** Advances the game without waiting for real time; stops early if `until` becomes true */
    advance(seconds: number, until?: () => boolean): boolean {
      for (let t = 0; t < seconds; t += 1 / 60) {
        if (until?.()) return true;
        if (game.loop.simulate) for (let i = 0; i < 2; i++) game.tick(1 / 120);
      }
      return until?.() ?? false;
    },
    /** Starts a run at any stage with any build */
    goto(stage: number, upgrades: RunCheckpoint['upgrades'] = [], seed = 5): void {
      const base = new Run({ seed, paddle: game.profile.paddle, ball: game.profile.ball, pool: UPGRADES.map((u) => u.id) }).checkpoint();
      game.begin(Run.restore({ ...base, stage, upgrades }));
    },
  };
  input.update = (dt) => {
    update(dt);
    if (api.autopilot && game.world) bot.think(game.world, input.state);
  };
  Object.assign(window, { __prism: api });
}

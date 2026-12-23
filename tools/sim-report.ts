/** Balance report: runs bot fights headless and prints outcomes (used for tuning, see GAME_DESIGN.md). */
import { Fight } from '../src/combat/Fight';
import { TOZE } from '../src/data/fighters/toze';
import { defendBot, mashBot, perfectBot, runFight } from '../tests/sim/bots';
for (const [n, b] of [
  ['perfect', perfectBot],
  ['mash', mashBot],
  ['defend', defendBot],
] as const)
  for (const s of [1, 2, 3, 4]) {
    const f = runFight(new Fight(TOZE, { seed: s }), b, s);
    console.log(
      n.padEnd(8),
      s,
      `${f.result?.winner}/${f.result?.method}`,
      `R${f.round} ${f.clockSeconds}s`,
      'kd',
      f.kdTotal,
      JSON.stringify({
        thrown: f.stats.thrown,
        landed: f.stats.landed,
        ctr: f.stats.counters,
        stars: f.stats.starsGained,
        iko: f.stats.instantKOs.length,
      }),
      f.score,
    );
  }

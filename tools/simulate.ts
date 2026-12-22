/** Balance report: bots play whole runs headlessly. Usage: npm run sim -- [runs] */
import { SIM_DT } from '../src/core/GameLoop';
import { Bot } from '../src/gameplay/Bot';
import { Run } from '../src/gameplay/Run';
import { stageInfo } from '../src/levels/generator';
import { BASE_POOL } from '../src/upgrades/catalog';
import { Rng } from '../src/utils/rng';

export function playRun(seed: number, skill: number, paddle = 'prisma', ball = 'fotao', immortal = false) {
  const rng = Rng.stream(seed, 'bot');
  const run = new Run({ seed, paddle, ball, pool: BASE_POOL });
  const bot = new Bot(() => rng.next(), skill);
  const input = { targetX: null, action: false };
  const times: number[] = [];
  let start = 0;
  let stuck = false;
  while (run.state === 'playing') {
    if (immortal) run.world.lives = 3;
    bot.think(run.world, input);
    run.world.step(SIM_DT, input);
    for (const e of run.world.events.splice(0)) {
      if (e.type === 'runOver') run.state = 'lost';
      if (e.type === 'levelDone') {
        times.push(run.world.time - start);
        start = run.world.time;
        run.completeStage();
        if (run.state === ('choosing' as string)) run.choose(rng.pick(run.offer).id);
      }
    }
    if (run.world.time - start > 400) { stuck = true; break; }
  }
  return { run, times, stuck };
}

if (process.argv[1]?.endsWith('simulate.ts')) {
  // Each mode is independent, so they can run in parallel processes
  const [mode = 'pace', count = '40', paddle = 'prisma', ball = 'fotao'] = process.argv.slice(2);
  const n = Number(count);
  if (mode === 'pace') {
    const all = [...Array(n).keys()].map((s) => playRun(s + 500, 0.85, paddle, ball, true));
    for (let s = 0; s < 12; s++) {
      const t = all.map((r) => r.times[s]).filter((x) => x !== undefined).sort((a, b) => a - b);
      if (t.length) console.log(`stage ${s + 1} ${stageInfo(s).biome.id}${stageInfo(s).isBoss ? ' BOSS' : ''}: median ${t[t.length >> 1]!.toFixed(0)}s  p90 ${t[Math.floor(t.length * 0.9)]!.toFixed(0)}s  n=${t.length}`);
    }
    console.log('stuck', all.filter((r) => r.stuck).map((r) => [r.run.config.seed, r.run.stage + 1]));
  } else {
    const runs = [...Array(n).keys()].map((s) => playRun(s + 1, Number(mode), paddle, ball));
    const stages = runs.map((r) => r.run.stage).sort((a, b) => a - b);
    const loot = runs.reduce((a, r) => a + r.run.world.loot, 0) / n;
    console.log(`skill ${mode} ${paddle}/${ball}: won ${runs.filter((r) => r.run.state === 'won').length}/${n}, median stage ${stages[n >> 1]! + 1}, loot ${loot.toFixed(0)}, stuck ${runs.filter((r) => r.stuck).length}`);
  }
}

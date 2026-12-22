// Performance audit of the production build (npm run build && npm run preview). CPU cost is real; GPU cost is not,
// because headless Chromium renders in software: measure frame rate on a device.
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';
const local = '/opt/pw-browsers/chromium';
const browser = await chromium.launch({ executablePath: existsSync(local) ? local : undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
await page.addInitScript(() => localStorage.setItem('prism-rift.save', JSON.stringify({ version: 1, tutorialDone: true, settings: { quality: 'high', sound: 0, music: 0 } })));
const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
const t0 = Date.now();
await page.goto('http://localhost:4173/?debug');
await page.waitForFunction(() => window.__prism);
console.log('load to interactive, CPU slowed 4x:', Date.now() - t0, 'ms');
const rows = await page.evaluate(() => {
  const p = window.__prism;
  const g = p.game;
  g.loop.stop();
  p.autopilot = true;
  const gl = g.renderer.gl;
  const out = {};
  const build = [['embers', 3], ['chain_reaction', 2], ['twin', 2], ['cannons', 2], ['splinters', 2], ['fork', 2]];
  for (const q of ['low', 'medium', 'high']) {
    g.profile.settings.quality = q; g.settingsChanged();
    for (const stage of [2, 7, 10, 11]) {
      p.goto(stage, build);
      const r = { calls: 0, triangles: 0 };
      // Worst frame over ten seconds of busy play
      for (let i = 0; i < 40; i++) {
        p.advance(0.25);
        g.view.update(g.world, 1 / 60, 0);
        g.renderer.render(1 / 60, g.view.reflection);
        r.calls = Math.max(r.calls, gl.info.render.calls);
        r.triangles = Math.max(r.triangles, gl.info.render.triangles);
      }
      out[`${q} stage ${stage + 1}`] = { calls: r.calls, triangles: r.triangles, textures: gl.info.memory.textures, geometries: gl.info.memory.geometries, programs: gl.info.programs.length };
    }
  }
  return out;
});
console.table(rows);
const cpu = await page.evaluate(() => {
  const p = window.__prism; const g = p.game; const out = {};
  const stat = (a) => { a.sort((x, y) => x - y); return `median ${a[a.length >> 1].toFixed(2)} ms, p99 ${a[Math.floor(a.length * 0.99)].toFixed(2)} ms`; };
  p.goto(10, [['embers', 3], ['chain_reaction', 2], ['twin', 2], ['cannons', 2], ['splinters', 2], ['fork', 2]]);
  p.advance(3);
  const sim = [], view = [], heaps = [];
  for (let round = 0; round < 6; round++) {
    for (let i = 0; i < 1500; i++) {
      if (g.run?.state === 'choosing') g.choose(g.run.offer[0].id);
      if (g.mode !== 'run') p.goto(10);
      let t = performance.now(); g.tick(1 / 120); g.tick(1 / 120); sim.push(performance.now() - t);
      t = performance.now(); g.director.update(1 / 60, true); g.view.update(g.world, 1 / 60, 0); view.push(performance.now() - t);
    }
    globalThis.gc?.();
    heaps.push((performance.memory.usedJSHeapSize / 1048576).toFixed(1));
  }
  out.simulation = stat(sim); out.sceneUpdate = stat(view);
  out.heapAfterEach25sOfPlay = `${heaps.join(', ')} MB`;
  return out;
});
console.log('CPU per 60 Hz frame, slowed 4x:', cpu);
await browser.close();

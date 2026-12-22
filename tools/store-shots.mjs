// Portrait 1080x1920 screenshots for the store listing, taken from the real game. Needs `npm run dev` on port 5173.
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';
const local = '/opt/pw-browsers/chromium';
const browser = await chromium.launch({ executablePath: existsSync(local) ? local : undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const shots = [['1-nexus', 1, 7, 5], ['2-abyss', 5, 6, 9], ['3-solar', 9, 6, 8], ['4-boss', 11, 9, 5], ['5-upgrade', 2, 0, 4]];
await Promise.all(shots.map(async ([name, stage, seconds, seed]) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3 });
  await page.addInitScript(() => localStorage.setItem('prism-rift.save', JSON.stringify({ version: 1, tutorialDone: true, stats: { runs: 3 }, settings: { quality: 'high' } })));
  await page.goto('http://localhost:5173/?debug');
  await page.waitForFunction(() => window.__prism);
  await page.evaluate(([st, sec, sd]) => {
    const p = window.__prism; const g = p.game;
    g.loop.stop();
    g.renderer.setQuality({ id: 'store', dpr: 3, post: true, msaa: 4, distortion: true, particles: 1, ambient: 90, reflection: 0.5 });
    g.connectMirror();
    p.autopilot = true;
    p.goto(st, [['embers', 1], ['deep_frost', 1], ['fork', 1], ['wings', 1], ['cannons', 1]], sd);
    if (!sec) { g.stageDone(); }
    for (let i = 0; i < Math.max(1, sec) * 60; i++) { if (g.loop.simulate) { g.tick(1 / 120); g.tick(1 / 120); } g.director.update(1 / 60, true); g.view.update(g.world, 1 / 60, 0); g.ui.hud.update(g.world, g.run.stage, false, 1 / 60); }
    g.ui.hud.clearBanner();
    g.renderer.render(1 / 60, g.view.reflection);
  }, [stage, seconds, seed]);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `store/screenshot-${name}.png` });
  await page.close();
}));
await browser.close();

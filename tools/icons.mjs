// Renders app icons and the store feature graphic from the game's own scene. Needs `npm run dev` on port 5173.
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const local = '/opt/pw-browsers/chromium';
const browser = await chromium.launch({ executablePath: existsSync(local) ? local : undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function shoot(path, width, height, spanUnits, scale, logo = false) {
  const page = await browser.newPage({ viewport: { width: width / scale, height: height / scale }, deviceScaleFactor: scale });
  await page.addInitScript(() => localStorage.setItem('prism-rift.save', JSON.stringify({ version: 1, settings: { quality: 'high' } })));
  await page.goto('http://localhost:5173/?debug');
  await page.waitForFunction(() => window.__prism);
  await page.evaluate(([span, showLogo]) => {
    const { game: g } = window.__prism;
    g.loop.stop();
    document.querySelector('#ui').style.display = 'none';
    // Frame the prism: `span` world units across the short side
    const r = g.renderer;
    r.resize = () => {};
    const upp = span / Math.min(innerWidth, innerHeight);
    r.base = { l: (-innerWidth * upp) / 2, r: (innerWidth * upp) / 2, t: (innerHeight * upp) / 2, b: (-innerHeight * upp) / 2 };
    g.view.hero.x = showLogo ? span * 0.55 : 0;
    g.view.hero.y = 0.05;
    g.view.time = 0.4;
    for (let i = 0; i < 120; i++) { r.setShake(0, 0); g.view.update(null, 1 / 60, 0); }
    g.view.hero.chips.scale.setScalar(0);
    r.setShake(0, 0);
    r.render(1 / 60);
    if (showLogo) {
      const d = document.createElement('div');
      d.innerHTML = '<div style="position:fixed;left:7%;top:50%;transform:translateY(-50%);font:800 104px/0.92 Oxanium;letter-spacing:-.045em;color:#f1f3ff">PRISM<br>RIFT</div>';
      document.body.append(d);
    }
  }, [spanUnits, logo]);
  await page.waitForTimeout(400);
  await page.screenshot({ path });
  await page.close();
}
await mkdir('public/icons', { recursive: true });
await mkdir('store', { recursive: true });
await shoot('public/icons/icon-192.png', 192, 192, 4.3, 1);
await shoot('public/icons/icon-512.png', 512, 512, 4.3, 1);
await shoot('public/icons/maskable-512.png', 512, 512, 5.8, 1);
await shoot('store/icon-512.png', 512, 512, 4.3, 1);
await shoot('store/adaptive-1024.png', 1024, 1024, 6.4, 2);
await shoot('store/feature-1024x500.png', 1024, 500, 4.6, 1, true);
await browser.close();

// Renders app icons and the store feature graphic from the game's own scene. Needs `npm run dev` on port 5173.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const local = '/opt/pw-browsers/chromium';
const browser = await chromium.launch({ executablePath: existsSync(local) ? local : undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function shoot(path, width, height, spanUnits, scale, logo = false, noPrism = false) {
  const page = await browser.newPage({ viewport: { width: width / scale, height: height / scale }, deviceScaleFactor: scale });
  await page.addInitScript(() => localStorage.setItem('prism-rift.save', JSON.stringify({ version: 1, settings: { quality: 'high' } })));
  await page.goto('http://localhost:5173/?debug');
  await page.waitForFunction(() => window.__prism);
  await page.evaluate(([span, showLogo, bare]) => {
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
    if (bare) g.view.hero.prism.scale.setScalar(0);
    r.setShake(0, 0);
    r.render(1 / 60);
    if (showLogo) {
      const d = document.createElement('div');
      d.innerHTML = '<div style="position:fixed;left:7%;top:50%;transform:translateY(-50%);font:800 104px/0.92 Oxanium;letter-spacing:-.045em;color:#f1f3ff">PRISM<br>RIFT</div>';
      document.body.append(d);
    }
  }, [spanUnits, logo, noPrism]);
  await page.waitForTimeout(400);
  await page.screenshot({ path });
  await page.close();
}
/** The prism alone on a transparent background: rendered over black and over white, alpha is the difference */
async function cutout(size, span) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.addInitScript(() => localStorage.setItem('prism-rift.save', JSON.stringify({ version: 1, settings: { quality: 'low' } })));
  await page.goto('http://localhost:5173/?debug');
  await page.waitForFunction(() => window.__prism);
  const url = await page.evaluate(([n, s]) => {
    const { game: g } = window.__prism;
    g.loop.stop();
    const r = g.renderer;
    r.base = { l: -s / 2, r: s / 2, t: s / 2, b: -s / 2 };
    g.view.hero.x = 0;
    g.view.hero.y = 0.05;
    g.view.time = 0.4;
    for (let i = 0; i < 120; i++) g.view.update(null, 1 / 60, 0);
    g.view.arena.visible = g.view.hero.light.visible = false;
    g.view.hero.chips.scale.setScalar(0);
    r.setShake(0, 0);
    r.gl.setPixelRatio(4);
    const grab = (color) => {
      r.gl.setClearColor(color);
      r.render(1 / 60);
      const c = document.createElement('canvas');
      c.width = c.height = n;
      const x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(r.gl.domElement, 0, 0, n, n);
      return { c, x, d: x.getImageData(0, 0, n, n) };
    };
    const black = grab(0x000000);
    const white = grab(0xffffff);
    for (let i = 0; i < black.d.data.length; i += 4) {
      const a = 255 - (white.d.data[i + 1] - black.d.data[i + 1]);
      for (let k = 0; k < 3; k++) black.d.data[i + k] = a ? Math.min(255, (black.d.data[i + k] * 255) / a) : 0;
      black.d.data[i + 3] = a;
    }
    black.x.putImageData(black.d, 0, 0);
    return black.c.toDataURL('image/png');
  }, [size, span]);
  await page.close();
  return Buffer.from(url.split(',')[1], 'base64');
}
await mkdir('public/icons', { recursive: true });
await mkdir('store', { recursive: true });
await shoot('public/icons/icon-192.png', 192, 192, 4.3, 1);
await shoot('public/icons/icon-512.png', 512, 512, 4.3, 1);
await shoot('public/icons/maskable-512.png', 512, 512, 5.8, 1);
await shoot('store/icon-512.png', 512, 512, 4.3, 1);
// Android adaptive icon: 432 px = 108 dp at xxxhdpi, artwork inside the central 66 dp
const res = 'android/app/src/main/res/mipmap-xxxhdpi';
await mkdir(res, { recursive: true });
await shoot(`${res}/ic_launcher_background.png`, 432, 432, 7, 1, false, true);
await writeFile(`${res}/ic_launcher_foreground.png`, await cutout(432, 7));
await shoot('store/feature-1024x500.png', 1024, 500, 4.6, 1, true);
await browser.close();

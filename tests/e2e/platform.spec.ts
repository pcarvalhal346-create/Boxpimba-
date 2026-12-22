import { expect, id, open, ready, screen, tap, test } from './helpers';

test('pauses and goes quiet in the background, never resumes by itself', async ({ page }) => {
  await open(page);
  await tap(page, 'play');
  const hide = (hidden: boolean) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await hide(true);
  expect(await page.evaluate(() => [window.__prism.game.paused, window.__prism.game.loop.running])).toEqual([true, false]);
  await hide(false);
  expect(await page.evaluate(() => [window.__prism.game.paused, window.__prism.game.loop.running])).toEqual([true, true]);
  await screen(page, 'pause');
  const t = await page.evaluate(() => window.__prism.game.world!.time);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.__prism.game.world!.time)).toBe(t);
  await tap(page, 'continue');
  await expect.poll(() => page.evaluate(() => window.__prism.game.world!.time)).toBeGreaterThan(t);
});

test('losing window focus pauses too', async ({ page }) => {
  await open(page);
  await tap(page, 'play');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await screen(page, 'pause');
});

test('works with no network after the first visit', async ({ page, context }) => {
  await open(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).length))).reduce((a, b) => a + b, 0) >= 7);
  await context.setOffline(true);
  await page.reload();
  await ready(page);
  await tap(page, 'play');
  await expect(page.locator('.hud.on')).toBeVisible();
  expect(await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].some((f) => f.family.includes('Oxanium') && f.status === 'loaded'); })).toBe(true);
});

test('makes no request to any other server', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => { if (!/^(http:\/\/localhost:4173|data:|blob:)/.test(r.url())) outside.push(r.url()); });
  await open(page);
  await tap(page, 'play');
  await page.waitForTimeout(500);
  expect(outside).toEqual([]);
});

test('starts with a damaged save and keeps a copy of it', async ({ page }) => {
  await open(page, '{"version":1,"shards":');
  await screen(page, 'menu');
  expect(await page.evaluate(() => localStorage.getItem('prism-rift.save.backup'))).toBe('{"version":1,"shards":');
});

test('erasing progress needs two taps', async ({ page }) => {
  await open(page);
  await tap(page, 'settings');
  await tap(page, 'reset');
  expect(await page.evaluate(() => window.__prism.game.profile.shards)).toBe(500);
  await tap(page, 'reset');
  await screen(page, 'menu');
  await expect(page.locator(id('shards'))).toHaveText('0');
});

test('GPU memory stays flat across levels, quality changes and menus', async ({ page }) => {
  await open(page);
  const measure = () => page.evaluate(async () => {
    const { game: g } = window.__prism;
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    for (const stage of [0, 3, 5, 7, 9, 11]) { window.__prism.goto(stage); await frame(); }
    for (const q of ['high', 'medium', 'low'] as const) { g.profile.settings.quality = q; g.settingsChanged(); await frame(); }
    for (const paddle of ['forja', 'nexus', 'prisma']) { g.present({ paddle, ball: 'cometa', kind: 'paddle' }); await frame(); }
    g.menu();
    await frame();
    return { ...g.renderer.gl.info.memory, programs: g.renderer.gl.info.programs!.length };
  });
  const a = await measure();
  await measure();
  await measure();
  const b = await measure();
  expect(b).toEqual(a);
});

test('the floor mirrors the scene, except in low quality', async ({ page }) => {
  await open(page, { version: 1, tutorialDone: true, settings: { quality: 'high', sound: 0, music: 0 } });
  await page.evaluate(() => window.__prism.goto(2));
  await page.waitForTimeout(2500); // bricks grow in at the start of a level
  const lit = await page.evaluate(() => {
    const { gl, mirror } = window.__prism.game.renderer;
    const px = new Uint16Array(mirror!.width * mirror!.height * 4);
    gl.readRenderTargetPixels(mirror!, 0, 0, mirror!.width, mirror!.height, px);
    let n = 0;
    // 0x3000 is 0.125 in half float
    for (let i = 0; i < px.length; i += 4) if (Math.max(px[i]!, px[i + 1]!, px[i + 2]!) > 0x3000) n++;
    return n / (px.length / 4);
  });
  expect(lit).toBeGreaterThan(0.01);
  expect(lit).toBeLessThan(0.5);
  const low = await page.evaluate(() => {
    const { game: g } = window.__prism;
    g.profile.settings.quality = 'low';
    g.settingsChanged();
    return g.renderer.mirror;
  });
  expect(low).toBeNull();
});

test('compiles its shaders before play, not during it', async ({ page }) => {
  await open(page, { version: 1, tutorialDone: true, settings: { quality: 'medium', sound: 0, music: 0 } });
  await page.waitForTimeout(500);
  const count = () => page.evaluate(() => window.__prism.game.renderer.gl.info.programs!.length);
  const before = await count();
  await page.evaluate(async () => {
    window.__prism.autopilot = true;
    window.__prism.goto(8, [['embers', 1]]);
    for (let i = 0; i < 12; i++) { window.__prism.advance(1); await new Promise((r) => requestAnimationFrame(r)); }
  });
  expect(await count()).toBe(before);
});

test('inside the Android app no service worker is registered', async ({ page }) => {
  await page.addInitScript(() => Object.assign(window, { Capacitor: { isNativePlatform: () => true } }));
  await open(page);
  await page.waitForTimeout(500);
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
});

test('survives losing the WebGL context', async ({ page }) => {
  await open(page);
  await tap(page, 'play');
  const state = await page.evaluate(async () => {
    const { game: g } = window.__prism;
    const ext = g.renderer.gl.getContext().getExtension('WEBGL_lose_context')!;
    ext.loseContext();
    await new Promise((r) => setTimeout(r, 200));
    const lost = [g.paused, g.loop.running];
    ext.restoreContext();
    await new Promise((r) => setTimeout(r, 600));
    return { lost, running: g.loop.running, calls: g.renderer.gl.info.render.calls };
  });
  expect(state.lost).toEqual([true, false]);
  expect(state.running).toBe(true);
  expect(state.calls).toBeGreaterThan(3);
});

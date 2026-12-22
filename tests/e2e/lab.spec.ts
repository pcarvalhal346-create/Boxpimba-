import { expect, id, open, screen, tap, test } from './helpers';

test('the crystal trial opens, compares both looks, keeps memory flat and leaves the game as it was', async ({ page }) => {
  await open(page, { version: 1, tutorialDone: true, settings: { quality: 'medium', sound: 0, music: 0 } });
  const lab = async (): Promise<unknown> => {
    await tap(page, 'lab');
    await expect(page.locator(id('rate'))).toContainText('imagens/s', { timeout: 15_000 });
    const programs = () => page.evaluate(() => window.__prism.game.renderer.gl.info.programs!.length);
    const before = await programs();
    await page.evaluate(async () => {
      window.__prism.autopilot = true;
      for (let i = 0; i < 8; i++) { window.__prism.advance(1); await new Promise((r) => requestAnimationFrame(r)); }
      window.__prism.autopilot = false;
    });
    expect(await programs()).toBe(before);
    await page.locator(id('glass-old')).tap();
    await expect(page.locator(id('glass-old'))).toHaveAttribute('aria-pressed', 'true');
    await page.locator(id('glass-new')).tap();
    await page.locator(id('leave-lab')).tap();
    await screen(page, 'menu');
    await expect(page.locator('.lab')).toHaveCount(0);
    await page.waitForTimeout(400);
    return page.evaluate(() => window.__prism.game.renderer.gl.info.memory);
  };
  const first = await lab();
  expect(await lab()).toEqual(first);
  expect(await page.evaluate(() => [window.__prism.game.profile.stats.runs, window.__prism.game.hasCheckpoint])).toEqual([0, false]);
});

test('the crystal trial falls back to the current look in low quality', async ({ page }) => {
  await open(page);
  await tap(page, 'lab');
  await expect(page.locator(id('rate'))).toContainText('sem cristal novo', { timeout: 15_000 });
});

import { expect, test } from '@playwright/test';
import { boot, startFight, T } from './helpers';

test.describe('PWA', () => {
  test.beforeEach(({ page: _page }, info) => {
    test.skip(info.project.name !== 'pixel7-land', 'PWA checks run once');
  });

  test('manifest is valid and icons exist', async ({ page, request }) => {
    await page.goto('/');
    const href = await page.locator('link[rel=manifest]').getAttribute('href');
    const res = await request.get(new URL(href!, page.url()).toString());
    expect(res.ok()).toBe(true);
    const m = (await res.json()) as {
      display: string;
      orientation: string;
      icons: { src: string; purpose?: string }[];
      start_url: string;
    };
    expect(m.display).toBe('standalone');
    expect(m.orientation).toBe('landscape');
    expect(m.start_url).toBe('./');
    expect(m.icons.some((i) => i.purpose === 'maskable')).toBe(true);
    for (const i of m.icons) expect((await request.get(new URL(i.src, page.url()).toString())).ok()).toBe(true);
  });

  test('service worker precaches everything and the game runs offline', async ({ page, context }) => {
    await page.goto('/?test=1');
    await page.waitForFunction(
      () => navigator.serviceWorker.controller !== null || navigator.serviceWorker.ready.then(() => true),
      undefined,
      { timeout: 15_000 },
    );
    await page.evaluate(() => navigator.serviceWorker.ready);
    // wait until install finished (precache done) and the page is controlled
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 15_000 });
    await context.setOffline(true);
    await page.reload();
    await boot(page);
    await startFight(page);
    expect(await page.evaluate(`${T}.screen()`)).toBe('fight');
    await context.setOffline(false);
  });
});

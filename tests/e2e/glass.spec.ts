import { expect, id, open, tap, test } from './helpers';

test('settings say which crystal is in use', async ({ page }) => {
  await open(page, { version: 1, tutorialDone: true, settings: { quality: 'medium', sound: 0, music: 0 } });
  await tap(page, 'settings');
  await expect(page.locator(id('graphics'))).toContainText('Média, cristal verdadeiro');
  await page.locator(id('q-low')).tap();
  await expect(page.locator(id('graphics'))).toContainText('Baixa, cristal simples');
});

test('automatic quality gives up glass before resolution when the device is slow', async ({ page }) => {
  await open(page, { version: 1, tutorialDone: true, settings: { quality: 'auto', sound: 0, music: 0 } });
  const seen = await page.evaluate(() => {
    window.__prism.goto(1);
    const g = window.__prism.game as unknown as { loop: { stop(): void }; autoStep: number; watchSpeed(dt: number): void; graphics: { id: string; glass: boolean; fps: number } };
    g.loop.stop();
    g.autoStep = 0;
    const out: string[] = [];
    for (let i = 0; i < 4; i++) {
      for (let k = 0; k < 150; k++) g.watchSpeed(1 / 30);
      out.push(`${g.graphics.id} ${g.graphics.glass}`);
    }
    return [...out, g.graphics.fps];
  });
  expect(seen.slice(0, 4)).toEqual(['medium true', 'medium false', 'low false', 'low false']);
  expect(seen[4]).toBeLessThan(40);
});

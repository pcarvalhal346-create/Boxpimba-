import type { Page } from '@playwright/test';
import { SAVE, drag, expect, id, open, screen, tap, test } from './helpers';

/** Every visible control is big enough for a finger and inside the screen; nothing scrolls sideways */
async function checkLayout(page: Page): Promise<void> {
  await page.waitForTimeout(650);
  const bad = await page.evaluate(() => {
    const out: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth) out.push('horizontal scroll');
    for (const b of document.querySelectorAll<HTMLElement>('section.on button')) {
      const r = b.getBoundingClientRect();
      const scrollable = b.closest('.scroll, .choose');
      const name = b.dataset.id ?? b.dataset.upgrade ?? b.textContent;
      if (r.height < 47.5 || r.width < 44) out.push(`${name}: ${Math.round(r.width)}x${Math.round(r.height)}`);
      if (r.left < -0.5 || r.right > innerWidth + 0.5) out.push(`${name}: off the side`);
      if (!scrollable && (r.top < 0 || r.bottom > innerHeight + 0.5)) out.push(`${name}: off the top or bottom`);
    }
    for (const t of document.querySelectorAll<HTMLElement>('section.on b, section.on p, section.on h2, section.on h3, section.on dd')) {
      if (t.scrollWidth > t.clientWidth + 2 && t.clientWidth > 0) out.push(`text overflow: ${t.textContent}`);
    }
    return out;
  });
  expect(bad).toEqual([]);
}

for (const [name, width, height] of [['phone', 390, 844], ['small phone', 320, 568], ['tablet', 820, 1180], ['landscape', 844, 390]] as const) {
  test(`all screens by touch: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    await screen(page, 'menu');
    await checkLayout(page);

    await tap(page, 'equip-paddle');
    await screen(page, 'equip');
    await checkLayout(page);
    await tap(page, 'next');
    await expect(page.locator(id('item-name'))).toHaveText('Clássica');
    await checkLayout(page);
    await tap(page, 'next');
    await expect(page.locator(id('item-name'))).toHaveText('Glaciar');
    await tap(page, 'tab-ball');
    await expect(page.locator('section.on').locator(id('item-name'))).toHaveText('Fotão');
    await tap(page, 'back');

    await tap(page, 'progress');
    await screen(page, 'progress');
    await checkLayout(page);
    await tap(page, 'tab-achievements');
    await expect(page.getByText('Primeira Fenda')).toBeVisible();
    await checkLayout(page);
    await tap(page, 'tab-guide');
    await expect(page.getByText('Buraco negro')).toBeAttached();
    await checkLayout(page);
    await tap(page, 'back');

    await tap(page, 'stats');
    await screen(page, 'stats');
    await checkLayout(page);
    await tap(page, 'back');

    await tap(page, 'settings');
    await screen(page, 'settings');
    await checkLayout(page);
    await tap(page, 'licences');
    await screen(page, 'licences');
    await tap(page, 'back');
    await tap(page, 'back');

    await tap(page, 'play');
    await expect(page.locator('.hud.on')).toBeVisible();
    await tap(page, 'pause');
    await screen(page, 'pause');
    await checkLayout(page);
    await tap(page, 'pause-guide');
    await screen(page, 'guide');
    await checkLayout(page);
    await tap(page, 'back');
    await tap(page, 'pause-settings');
    await screen(page, 'settings');
    await tap(page, 'back');
    await screen(page, 'pause');
    await tap(page, 'continue');
    await expect(page.locator('.hud.on')).toBeVisible();

    await page.evaluate(() => { window.__prism.goto(3, [['wings', 2], ['embers', 1]]); (window.__prism.game as unknown as { stageDone(): void }).stageDone(); });
    await screen(page, 'choose');
    await checkLayout(page);
    await page.locator('section.on [data-upgrade]').last().tap();
    await expect(page.locator('.hud.on')).toBeVisible();
    expect(await page.evaluate(() => window.__prism.game.run?.stage)).toBe(4);

    await tap(page, 'pause');
    await tap(page, 'abandon');
    await screen(page, 'pause');
    await tap(page, 'abandon');
    await screen(page, 'result');
    await checkLayout(page);
    await tap(page, 'to-menu');
    await screen(page, 'menu');
  });
}

test('buys and equips a paddle, and keeps it after a reload', async ({ page }) => {
  await open(page);
  await tap(page, 'equip-paddle');
  await screen(page, 'equip');
  await page.waitForTimeout(400);
  await drag(page, [300, 300], [120, 300]);
  await expect(page.locator(id('item-name'))).toHaveText('Clássica');
  await drag(page, [300, 300], [120, 300]);
  await expect(page.locator(id('item-name'))).toHaveText('Glaciar');
  await tap(page, 'buy');
  await expect(page.locator(id('equipped'))).toBeVisible();
  await page.reload();
  await page.waitForFunction(() => '__prism' in window);
  await expect(page.locator(id('equip-paddle'))).toContainText('Glaciar');
  await expect(page.locator(id('shards'))).toHaveText(String(SAVE.shards - 140));
});

test('settings apply at once and persist', async ({ page }) => {
  await open(page);
  await tap(page, 'settings');
  for (const q of ['q-high', 'q-medium', 'q-low', 'q-auto']) await tap(page, q);
  await tap(page, 'shake');
  await page.reload();
  await page.waitForFunction(() => '__prism' in window);
  expect(await page.evaluate(() => window.__prism.game.profile.settings)).toMatchObject({ quality: 'auto', shake: false });
});

test('Escape walks back through menus and never gets stuck', async ({ page }) => {
  await open(page);
  await tap(page, 'settings');
  await tap(page, 'licences');
  await page.keyboard.press('Escape');
  await screen(page, 'settings');
  await page.keyboard.press('Escape');
  await screen(page, 'menu');
  await page.keyboard.press('Escape');
  await screen(page, 'menu');
  await tap(page, 'play');
  await page.keyboard.press('Escape');
  await screen(page, 'pause');
  await page.keyboard.press('Escape');
  await expect(page.locator('.hud.on')).toBeVisible();
});

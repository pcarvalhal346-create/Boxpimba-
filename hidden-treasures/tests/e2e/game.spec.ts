import { expect, test, type Page } from '@playwright/test';
import type { Game } from '../../src/Game';

declare global {
  interface Window { __HT__: Game }
}
const SHOTS = 'tests/screenshots';
let problems: string[] = [];

test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text());
  });
});
test.afterEach(() => expect(problems).toEqual([]));

async function boot(page: Page, start = true): Promise<void> {
  await page.goto('/?test=1');
  await page.waitForFunction(() => !!window.__HT__);
  if (!start) return;
  await page.click('#start');
  await page.waitForFunction(() => window.__HT__.mode === 'play' && (window.__HT__.controls.locked || window.__HT__.controls.dragLook));
}
/** moves game time along without waiting for software rendering */
const run = (page: Page, seconds: number): Promise<void> => page.evaluate((s) => { for (let i = 0; i < s * 60; i++) window.__HT__.advance(1 / 60); }, seconds);
const shot = (page: Page, name: string): Promise<unknown> => page.waitForTimeout(500).then(() => page.screenshot({ path: `${SHOTS}/${name}.png` }));

test('full loop: hear, mark, dig, collect, sell, upgrade, reload', async ({ page }) => {
  await boot(page);
  await page.keyboard.down('KeyW');
  await run(page, 1.6);
  await page.keyboard.up('KeyW');
  expect(await page.evaluate(() => window.__HT__.guide)).toBeGreaterThanOrEqual(1);

  // stand so that the steady coil passes over the first object, then hunt for the peak
  const peak = await page.evaluate(() => {
    const g = window.__HT__, b = g.spawner.buried.find((x) => x.def === 'meia-vela' && Math.abs(x.depth - 0.24) < 0.001)!;
    const at = (d: number): number => {
      g.player.spawn(b.x, b.z + 1.9 + d, 0);
      g.player.pitch = -0.45;
      for (let i = 0; i < 50; i++) g.advance(1 / 60);
      return g.reading.strength;
    };
    return { far: at(3), mid: at(0.9), near: at(0.1) };
  });
  expect(peak.far).toBe(0);
  expect(peak.near).toBeGreaterThan(peak.mid);
  await page.mouse.down();
  await run(page, 1);
  await shot(page, '02-signal');
  await expect(page.locator('#prompt')).toContainText('Marcar');
  await page.keyboard.press('KeyE');
  await page.mouse.up();
  await run(page, 0.3);
  expect(await page.evaluate(() => !!window.__HT__.flag)).toBe(true);

  await page.keyboard.press('Digit2');
  await page.evaluate(() => {
    const g = window.__HT__, f = g.flag!, p = g.player;
    p.pitch = -Math.atan2(1.64, Math.hypot(f.x - p.x, f.z - p.z));
    p.yaw = Math.atan2(p.x - f.x, p.z - f.z);
  });
  await run(page, 0.6);
  await shot(page, '03-flag');
  await page.keyboard.down('KeyF');
  await run(page, 0.42);
  await shot(page, '04-digging');
  await run(page, 2.6);
  await page.keyboard.up('KeyF');
  await run(page, 1.2);
  await expect(page.locator('#prompt')).toContainText('Apanhar');
  await shot(page, '05-exposed');
  await page.keyboard.press('KeyE');
  await expect(page.locator('#inspect')).toContainText('Meia Vela de Prata');
  await page.waitForTimeout(2200);
  await shot(page, '06-found');
  await page.click('[data-act="done"]');
  expect(await page.evaluate(() => [window.__HT__.mode, window.__HT__.inv.items.mochila.length])).toEqual(['play', 1]);

  // counter: sell, then buy
  await page.evaluate(() => { const g = window.__HT__; g.eco.money = 100; g.player.spawn(-12.6, 34.65, -Math.PI / 2); g.player.pitch = -0.45; });
  await run(page, 0.3);
  await expect(page.locator('#prompt')).toContainText('Vender');
  await page.keyboard.press('KeyE');
  await shot(page, '07-sell');
  await page.click('[data-act="sell"]');
  expect(await page.evaluate(() => window.__HT__.eco.money)).toBeGreaterThan(100);
  await page.click('[data-id="equipamento"]');
  await shot(page, '08-shop');
  await page.click('[data-act="buy"][data-id="pa"]');
  expect(await page.evaluate(() => window.__HT__.eco.levels.pa)).toBe(1);
  await page.keyboard.press('Escape');
  const before = await page.evaluate(() => [window.__HT__.eco.money, window.__HT__.spawner.buried.length, window.__HT__.inv.log.length]);
  await page.reload();
  await page.waitForFunction(() => !!window.__HT__);
  expect(await page.evaluate(() => [window.__HT__.eco.money, window.__HT__.spawner.buried.length, window.__HT__.inv.log.length])).toEqual(before);
  await expect(page.locator('#start')).toHaveText('Continuar o passeio');
});

test('cabin: chest, shelves, restoration, journal, filters, full backpack', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    const g = window.__HT__;
    for (const d of ['astrolabio', 'anel-azul', 'relogio-mares', 'coroa-espuma', 'ferradura', 'bussola', 'andorinha', 'chave-farol']) g.inv.collect(d, 0.5, 0.4, 'Ruínas da Atalaia', 1.75e12);
    g.eco.levels.mochila = 1;
    for (const d of ['olho-atlantico', 'medalha-bruma', 'pulseira-moura', 'sardinha']) g.inv.collect(d, 0.7, 0.55, 'Pinhal Velho', 1.75e12);
  });
  const go = async (x: number, z: number, yaw: number, text: string, pitch = -0.4): Promise<void> => {
    await page.evaluate(([x, z, y, p]) => { const g = window.__HT__; g.player.spawn(x!, z!, y!); g.player.pitch = p!; }, [x, z, yaw, pitch]);
    await run(page, 0.2);
    await expect(page.locator('#prompt')).toContainText(text);
    await page.keyboard.press('KeyE');
    await expect(page.locator('#panel')).toBeVisible();
  };
  await go(-13.9, 37.2, Math.PI, 'Estantes', -0.2);
  for (let i = 0; i < 7; i++) await page.click('[data-act="estante"]');
  await page.click('[data-act="close"]');
  await page.evaluate(() => { const g = window.__HT__; g.player.spawn(-13.9, 36.6, Math.PI); g.player.pitch = -0.2; });
  await run(page, 0.2);
  await shot(page, '09-shelves');
  await go(-17.1, 37, Math.PI, 'armazém', -0.7);
  await page.click('[data-act="armazem"]');
  expect(await page.evaluate(() => window.__HT__.inv.items.armazem.length)).toBe(1);
  await page.click('[data-act="close"]');

  await go(-12.6, 34.65, -Math.PI / 2, 'Vender');
  await page.selectOption('#frar', 'incomum');
  await page.evaluate(() => { const g = window.__HT__; for (let i = 0; i < 2; i++) g.inv.collect('fivela', 0.5, 0.3, 'Prado dos Tojos', 1.75e12); });
  await page.selectOption('#frar', '');
  await page.selectOption('#frar', 'incomum');
  await shot(page, '14-sell-many');
  await page.click('[data-act="sellall"]');
  expect(await page.evaluate(() => window.__HT__.eco.money)).toBe(0);
  await page.click('[data-act="sellall"]');
  expect(await page.evaluate(() => { const g = window.__HT__; return [g.eco.money > 0, g.inv.items.armazem.length, g.inv.items.mochila.some((i) => i.def === 'fivela')]; })).toEqual([true, 1, false]);
  await page.evaluate(() => window.__HT__.inv.collect('sardinha', 0.7, 0.55, 'Pinhal Velho', 1.75e12));
  await page.click('[data-act="close"]');

  await go(-16.2, 34.5, Math.PI / 2, 'restauro');
  await page.click('[data-act="clean"]');
  await page.mouse.move(300, 300);
  await page.mouse.down();
  for (let i = 0; i < 12; i++) await page.mouse.move(i % 2 ? 250 : 520, 260 + i * 12, { steps: 3 });
  await page.mouse.up();
  await expect(page.locator('#inspect .hint')).toContainText('Como novo');
  await shot(page, '10-restored');
  await page.click('[data-act="done"]');
  await expect(page.locator('#panel')).toBeVisible();
  await page.click('[data-act="close"]');

  await go(-10.9, 37.2, Math.PI, 'diário', -0.6);
  await shot(page, '11-journal');
  await page.click('[data-id="registo"]');
  await expect(page.locator('.log li')).toHaveCount(15);
  await page.click('[data-act="close"]');

  await page.keyboard.press('KeyI');
  const n = await page.locator('.grid img').count();
  expect(n).toBe(4);
  await page.selectOption('#frar', 'mitico');
  expect(await page.locator('.grid img').count()).toBeLessThan(n);
  await page.selectOption('#frar', '');
  await shot(page, '12-backpack');
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => { const g = window.__HT__; while (g.inv.collect('vintem', 0.3, 0.2, 'Praia', 1)); return g.inv.items.mochila.length; })).toBe(12);
});

test('collisions keep the player on the map, out of walls and never stuck', async ({ page }) => {
  await boot(page, false);
  const bad = await page.evaluate(() => {
    const g = window.__HT__, w = g.world, p = g.player, out: string[] = [];
    for (let k = 0; k < 160; k++) {
      const a = k * 2.399;
      if (k % 20 === 0) p.spawn(-10, 21, 0);
      const x0 = p.x, z0 = p.z;
      p.yaw = a;
      for (let i = 0; i < 420; i++) {
        p.step(1 / 60, 0, -1, true);
        if (!w.walkable(p.x, p.z, 9) || w.colliders.hits(p.x, p.z, 0.29)) out.push(`${p.x.toFixed(1)},${p.z.toFixed(1)}`);
      }
      // after any walk there must be some way to keep moving
      let free = false;
      const [x, z] = [p.x, p.z];
      for (let t = 0; t < 8 && !free; t++) {
        p.yaw = (t * Math.PI) / 4;
        for (let i = 0; i < 30; i++) p.step(1 / 60, 0, -1, false);
        free = Math.hypot(p.x - x, p.z - z) > 0.8;
      }
      if (!free) out.push(`stuck at ${x.toFixed(1)},${z.toFixed(1)} from ${x0.toFixed(1)},${z0.toFixed(1)}`);
    }
    return out.slice(0, 5);
  });
  expect(bad).toEqual([]);
});

test('pause, settings and looking around', async ({ page }) => {
  await boot(page, false);
  await expect(page.locator('#fade')).toHaveCSS('opacity', '0', { timeout: 20_000 });
  await shot(page, '01-title');
  await page.click('#start');
  await page.waitForFunction(() => window.__HT__.mode === 'play');
  await page.waitForTimeout(300);
  const yaw = await page.evaluate(() => window.__HT__.player.yaw);
  await page.mouse.move(700, 300);
  await page.mouse.move(760, 300, { steps: 4 });
  await run(page, 0.1);
  if (await page.evaluate(() => window.__HT__.controls.locked)) expect(await page.evaluate(() => window.__HT__.player.yaw)).not.toBe(yaw);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__HT__.mode === 'panel');
  await page.locator('[data-set="sensitivity"]').fill('2');
  await page.locator('[data-set="headBob"]').uncheck();
  expect(await page.evaluate(() => [window.__HT__.settings.sensitivity, window.__HT__.settings.headBob])).toEqual([2, false]);
  await shot(page, '13-pause');
  await page.click('[data-act="close"]');
  expect(await page.evaluate(() => window.__HT__.mode)).toBe('play');
});

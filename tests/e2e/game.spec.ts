import { expect, test } from '@playwright/test';
import { boot, shot, startFight, step, T, tap, until } from './helpers';

const B = { DodgeL: 1, Block: 4, JabL: 8, BodyL: 32, Upper: 128 };

test.describe('BOXPIMBA', () => {
  test('menus: every button works', async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await boot(page);
    await shot(page, info.project.name, '01-menu');
    await tap(page, 'menu-settings');
    await expect(page.locator('[data-screen=settings]')).toBeVisible();
    await shot(page, info.project.name, '02-settings');
    await tap(page, 'settings-back');
    await tap(page, 'menu-credits');
    await expect(page.locator('[data-screen=credits]')).toBeVisible();
    await shot(page, info.project.name, '03-credits');
    await tap(page, 'credits-back');
    await tap(page, 'menu-fight');
    await expect(page.locator('[data-screen=prefight]')).toBeVisible();
    await shot(page, info.project.name, '04-prefight');
    await tap(page, 'prefight-back');
    await expect(page.locator('[data-screen=menu]')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('full fight: tells, hits, knockdown, between rounds, KO, result, rematch', async ({ page }, info) => {
    const p = info.project.name;
    await boot(page);
    await startFight(page);
    await page.evaluate(`${T}.setSpeed(0); ${T}.fight().opts.infiniteHealth = true;`);
    await until(page, `f.phase==='fight'`);
    await step(page, 20);
    await shot(page, p, '10-fight-start');
    expect(await until(page, `f.oState==='tell' && f.oTimer>=10`)).toBeGreaterThanOrEqual(0);
    await shot(page, p, '11-tell');
    // dodge late in the tell, then counter in the recovery window
    await until(page, `f.oState==='tell' && f.oTimer>=f.tellFrames-5`);
    await step(page, 1, B.DodgeL);
    expect(await until(page, `f.oState==='recover' && f.pState==='idle'`, 0, 80)).toBeGreaterThanOrEqual(0);
    await step(page, 1, B.JabL);
    expect(await until(page, `f.stats.landed>=1`, 0, 30)).toBeGreaterThanOrEqual(0);
    await step(page, 1);
    await shot(page, p, '12-impact');
    // knockdown + count
    await page.evaluate(`${T}.fight().oHealth = 2`);
    await until(page, `(f.oState==='recover'||f.oState==='taunt'||f.oState==='stunned') && f.pState==='idle'`, 0, 8000);
    await page.evaluate(`${T}.fight().stamina = 20; ${T}.fight().exhausted = false;`);
    await step(page, 1, B.BodyL);
    expect(await until(page, `f.phase==='oppDown'`, 0, 60)).toBeGreaterThanOrEqual(0);
    await until(page, `f.count>=2`);
    await shot(page, p, '13-knockdown-count');
    await until(page, `f.phase==='fight'`, 0, 2000);
    // end of round -> between-rounds screen
    await page.evaluate(`${T}.fight().clock = ${T}.fight().roundFrames - 2`);
    expect(await until(page, `f.phase==='between'`, 0, 400)).toBeGreaterThanOrEqual(0);
    await step(page, 1);
    await expect(page.locator('[data-screen=between]')).toBeVisible();
    await shot(page, p, '14-between');
    await tap(page, 'between-incentive');
    await step(page, 50);
    await tap(page, 'between-next');
    expect(await until(page, `f.phase==='fight' && f.round===2`, 0, 600)).toBeGreaterThanOrEqual(0);
    // KO
    await page.evaluate(`${T}.fight().oHealth = 1; ${T}.fight().kdTotal.opp = 2; ${T}.fight().kdRound.opp = 2;`);
    const w = await until(page, `(f.oState==='recover'||f.oState==='taunt'||f.oState==='stunned') && f.pState==='idle'`, 0, 8000);
    // infinite health keeps the bot alive but not its stamina: refill so it may punch
    await page.evaluate(`${T}.fight().stamina = 20; ${T}.fight().exhausted = false;`);
    const dbg: string = await page.evaluate(`JSON.stringify({w:${w}, o:${T}.fight().oState, p:${T}.fight().pState, ph:${T}.fight().phase})`);
    await step(page, 1, B.JabL);
    expect(await until(page, `f.phase==='over'`, 0, 1500), dbg).toBeGreaterThanOrEqual(0);
    await step(page, 30);
    await shot(page, p, '15-ko');
    await step(page, 200);
    await expect(page.locator('[data-screen=result]')).toBeVisible();
    await shot(page, p, '16-result');
    expect(await page.evaluate(`${T}.fight().result.winner`)).toBe('player');
    await tap(page, 'result-rematch');
    expect(await page.evaluate(`${T}.screen()`)).toBe('fight');
  });

  test('multitouch: block and punch at the same time (defence has priority)', async ({ page }) => {
    await boot(page);
    await startFight(page);
    await page.evaluate(`${T}.setSpeed(0)`);
    await until(page, `f.phase==='fight'`);
    await step(page, 2);
    const box = async (btn: number) => {
      const r = await page.locator(`.ctl[data-btn="${btn}"]`).boundingBox();
      return { x: r!.x + r!.width / 2, y: r!.y + r!.height / 2 };
    };
    const a = await box(B.Block),
      b = await box(B.JabL);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: a.x, y: a.y, id: 1 },
        { x: b.x, y: b.y, id: 2 },
      ],
    });
    await page.waitForTimeout(50);
    await step(page, 3);
    expect(await page.evaluate(`${T}.fight().pState`)).toBe('block');
    // the guard is held while the finger stays down
    await step(page, 20);
    expect(await page.evaluate(`${T}.fight().pState`)).toBe('block');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(50);
    await step(page, 3);
    expect(await page.evaluate(`${T}.fight().pState`)).not.toBe('block');
  });

  test('input latency: pointerdown reaches the simulation on the next step', async ({ page }) => {
    await boot(page);
    await startFight(page);
    await page.evaluate(`${T}.setSpeed(1)`);
    await page.waitForFunction(`${T}.fight().phase === 'fight' && ${T}.fight().pState === 'idle'`, undefined, { timeout: 10_000 });
    const ms = await page.evaluate(`new Promise((resolve) => {
      const el = document.querySelector('.ctl[data-btn="${B.Block}"]').parentElement;
      const r = document.querySelector('.ctl[data-btn="${B.Block}"]').getBoundingClientRect();
      const t0 = performance.now();
      el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, clientX: r.x + r.width/2, clientY: r.y + r.height/2, bubbles: true, cancelable: true }));
      const poll = () => { if (${T}.fight().pState === 'block') resolve(performance.now() - t0); else requestAnimationFrame(poll); };
      requestAnimationFrame(poll);
    })`);
    console.log(`[latency] pointerdown -> sim state: ${Math.round(Number(ms))} ms`);
    expect(Number(ms)).toBeLessThan(60);
  });

  test('pauses on visibilitychange and never resumes by itself', async ({ page }) => {
    await boot(page);
    await startFight(page);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(await page.evaluate(`${T}.screen()`)).toBe('pause');
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(200);
    expect(await page.evaluate(`${T}.screen()`)).toBe('pause');
    await expect(page.locator('[data-screen=pause]')).toBeVisible();
    await tap(page, 'pause-resume');
    expect(await page.evaluate(`${T}.screen()`)).toBe('fight');
  });

  test('settings persist after reload; corrupt save is backed up', async ({ page }) => {
    await boot(page);
    await tap(page, 'menu-settings');
    await page.getByTestId('set-lefty').check();
    await page.reload();
    await page.waitForSelector('[data-screen=splash]');
    const s = await page.evaluate(() => JSON.parse(localStorage.getItem('boxpimba.save') ?? '{}'));
    expect(s.settings.lefty).toBe(true);
    // corrupt the save before the game scripts run (a normal reload would re-save on pagehide)
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('corrupted')) {
        sessionStorage.setItem('corrupted', '1');
        localStorage.setItem('boxpimba.save', '{broken');
      }
    });
    await page.reload();
    await page.waitForSelector('[data-screen=splash]');
    const bak = await page.evaluate(() => localStorage.getItem('boxpimba.save.bak'));
    expect(bak).toBe('{broken');
  });
});

test('portrait phone shows the rotate overlay', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto('/?test=1');
  await expect(page.locator('#rotate')).toBeVisible();
  await page.screenshot({ path: 'tests/screenshots/portrait/rotate.png' });
  await ctx.close();
});

import { drag, expect, id, open, ready, screen, tap, test } from './helpers';

test('first launch teaches by doing, with real gestures, then starts a run', async ({ page }) => {
  await open(page, { version: 1, settings: { quality: 'low', sound: 0 } });
  await tap(page, 'play');
  const lesson = page.locator(id('lesson'));
  await expect(lesson).toContainText('Arrasta');
  await page.touchscreen.tap(200, 700);
  expect(await page.evaluate(() => window.__prism.game.world!.phase)).toBe('serve');
  await drag(page, [195, 760], [330, 760]);
  await drag(page, [330, 760], [60, 760]);
  await expect(lesson).toContainText('Toca');
  await page.touchscreen.tap(200, 700);
  await expect(lesson).toContainText('elemento');
  await page.evaluate(() => { window.__prism.autopilot = true; window.__prism.advance(240, () => window.__prism.game.mode === 'run'); });
  expect(await page.evaluate(() => [window.__prism.game.mode, window.__prism.game.profile.tutorialDone])).toEqual(['run', true]);
});

test('dragging moves the paddle one to one with the finger, from anywhere', async ({ page }) => {
  await open(page, { version: 1, tutorialDone: true, settings: { quality: 'low', sensitivity: 1, sound: 0 } });
  await tap(page, 'play');
  await page.waitForTimeout(300);
  const x = (): Promise<number> => page.evaluate(() => { const g = window.__prism.game; return g.renderer.toScreen(g.world!.paddle.x, 0).x; });
  const before = await x();
  await drag(page, [100, 500], [160, 500]);
  await expect.poll(async () => Math.abs((await x()) - before - 60)).toBeLessThan(2);
  // Overshooting the wall must not leave slack when the finger turns back
  await drag(page, [100, 780], [389, 780]);
  await page.waitForTimeout(150);
  const wall = await x();
  await drag(page, [380, 780], [350, 780]);
  await expect.poll(async () => Math.abs((await x()) - wall + 30)).toBeLessThan(2);
});

test('the paddle stays above the finger zone on tall phones', async ({ page }) => {
  for (const [w, h] of [[360, 800], [390, 844], [412, 915]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await open(page);
    const y = await page.evaluate(() => { const r = window.__prism.game.renderer; return innerHeight - r.toScreen(0, -5.9).y; });
    expect(y).toBeGreaterThan(110);
  }
});

test('plays a level, picks an upgrade by touch, and resumes the run after the app is killed', async ({ page }) => {
  await open(page);
  await tap(page, 'play');
  const cleared = await page.evaluate(() => {
    window.__prism.autopilot = true;
    return window.__prism.advance(600, () => window.__prism.game.run?.state === 'choosing');
  });
  expect(cleared).toBe(true);
  await screen(page, 'choose');
  const cards = page.locator('section.on [data-upgrade]');
  await expect(cards).toHaveCount(3);
  const offered = await cards.evaluateAll((l) => l.map((c) => (c as HTMLElement).dataset.upgrade));

  // Killed while choosing: same three cards
  await page.reload();
  await ready(page);
  await tap(page, 'resume');
  await screen(page, 'choose');
  expect(await cards.evaluateAll((l) => l.map((c) => (c as HTMLElement).dataset.upgrade))).toEqual(offered);
  await page.waitForTimeout(500);
  await cards.first().tap();
  await expect.poll(() => page.evaluate(() => window.__prism.game.run?.stage)).toBe(1);

  // Killed mid-level: back to the start of that level with the build intact
  await page.reload();
  await ready(page);
  await tap(page, 'resume');
  expect(await page.evaluate(() => { const r = window.__prism.game.run!; return [r.stage, r.build.level([...r.build.stacks.keys()][0]!)]; })).toEqual([1, 1]);
});

test('a whole run reaches victory and unlocks boss rewards', async ({ page }) => {
  await open(page);
  await tap(page, 'play');
  const outcome = await page.evaluate(() => {
    const p = window.__prism;
    p.autopilot = true;
    // Extra lives only so that luck never decides this test
    for (let i = 0; i < 40 && p.game.mode === 'run'; i++) {
      const run = p.game.run!;
      if (run.state === 'choosing') p.game.choose(run.offer[0]!.id);
      else { run.world.lives = 5; p.advance(120, () => p.game.mode !== 'run' || run.state === 'choosing'); }
    }
    return { wins: p.game.profile.stats.wins, paddles: p.game.profile.paddles, balls: p.game.profile.balls, saved: p.game.hasCheckpoint };
  });
  expect(outcome.wins).toBe(1);
  expect(outcome.paddles).toContain('nexus');
  expect(outcome.balls).toEqual(expect.arrayContaining(['abissal', 'solar']));
  expect(outcome.saved).toBe(false);
  await screen(page, 'result');
  await expect(page.locator(id('outcome'))).toHaveText('A fenda abriu-se');
});

test('losing every life ends in the defeat screen and pays out', async ({ page }) => {
  await open(page);
  await tap(page, 'play');
  await page.evaluate(() => {
    const p = window.__prism;
    // Nobody at the paddle
    for (let i = 0; i < 8 && p.game.mode === 'run'; i++) { p.game.input.state.action = true; p.game.input.state.targetX = -3; p.advance(40, () => p.game.mode !== 'run' || p.game.world!.phase === 'serve'); p.advance(0.5); }
  });
  await screen(page, 'result');
  await expect(page.locator(id('outcome'))).toHaveText('A luz apagou-se');
  expect(await page.evaluate(() => window.__prism.game.profile.best.length)).toBe(1);
});

test('catching a capsule shows its name and its timer, and both go away', async ({ page }) => {
  await open(page);
  await tap(page, 'play');
  await page.evaluate(() => {
    const p = window.__prism;
    p.autopilot = true;
    p.advance(20, () => p.game.world!.phase === 'playing');
    const w = p.game.world!;
    w.powers.drop('wide', w.paddle.x, w.paddle.y + 0.4);
    p.advance(0.1);
  });
  await expect(page.locator('.toast.on')).toContainText('Barra larga');
  await expect(page.locator('.powers > div')).toHaveCount(1);
  await page.evaluate(() => { window.__prism.game.world!.powers.clear(); });
  await expect(page.locator('.powers > div')).toHaveCount(0);
});

test('the plain paddle plays a whole level', async ({ page }) => {
  await open(page, { version: 1, tutorialDone: true, paddle: 'classica', settings: { quality: 'low', sound: 0 } });
  await tap(page, 'play');
  const cleared = await page.evaluate(() => {
    const p = window.__prism;
    p.autopilot = true;
    return p.advance(400, () => { if (p.game.world) p.game.world.lives = 3; return p.game.run?.state === 'choosing'; });
  });
  expect(cleared).toBe(true);
});

test('a boss ends in slow motion and a close-up, then hands the screen back untouched', async ({ page }) => {
  await open(page);
  const width = (): Promise<number> => page.evaluate(() => { const c = window.__prism.game.renderer.camera; return c.right - c.left; });
  const full = await width();
  await page.evaluate(() => {
    const p = window.__prism;
    p.goto(3);
    p.autopilot = true;
    p.advance(30, () => p.game.world!.phase === 'playing');
    p.game.world!.boss!.phase = 2;
    p.game.world!.boss!.hp = 0;
  });
  await expect.poll(() => page.evaluate(() => window.__prism.game.loop.timeScale)).toBeLessThan(0.5);
  await expect.poll(width).toBeLessThan(full * 0.8);
  await screen(page, 'choose');
  await expect.poll(() => page.evaluate(() => window.__prism.game.loop.timeScale)).toBeGreaterThan(0.95);
  await page.locator('section.on [data-upgrade]').first().tap();
  await expect.poll(() => page.evaluate(() => window.__prism.game.run!.stage)).toBe(4);
  await expect.poll(async () => Math.abs((await width()) - full)).toBeLessThan(0.01);
});

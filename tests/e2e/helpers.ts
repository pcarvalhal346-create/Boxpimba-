import type { Page } from '@playwright/test';

export const T = 'window.__BOXPIMBA_TEST__';

export async function boot(page: Page): Promise<void> {
  await page.goto('/?test=1');
  await page.waitForSelector('[data-screen=splash]');
  await page.locator('[data-screen=splash]').dispatchEvent('pointerup');
  await page.waitForSelector('[data-screen=menu]');
}

export async function startFight(page: Page): Promise<void> {
  await page.getByTestId('menu-fight').dispatchEvent('pointerdown');
  await page.getByTestId('menu-fight').dispatchEvent('pointerup');
  await page.waitForSelector('[data-screen=prefight]');
  await tap(page, 'prefight-go');
  await page.waitForFunction(`${T}.screen() === 'fight'`);
}

/** our buttons react on pointerdown+pointerup (no 300 ms click) */
export async function tap(page: Page, testId: string): Promise<void> {
  const el = page.getByTestId(testId);
  await el.dispatchEvent('pointerdown');
  await el.dispatchEvent('pointerup');
}

/** advance the simulation synchronously until a JS condition on `f` (the Fight) holds */
export async function until(page: Page, cond: string, bits = 0, max = 4000): Promise<number> {
  return page.evaluate(
    `(() => { const t=${T}; for (let i=0;i<${max};i++){ const f=t.fight(); if (!f) return -2; if (${cond}) return i; t.stepFrames(1, i===0?${bits}:0); } return -1; })()`,
  );
}

export async function step(page: Page, n: number, bits = 0): Promise<void> {
  await page.evaluate(`${T}.stepFrames(${n}, ${bits})`);
}

export async function shot(page: Page, project: string, name: string): Promise<void> {
  await page.waitForTimeout(350); // let rAF draw + CSS screen-in (steps) finish
  await page.screenshot({ path: `tests/screenshots/${project}/${name}.png` });
}

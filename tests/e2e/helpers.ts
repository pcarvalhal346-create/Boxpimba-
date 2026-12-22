import { expect, test as base, type Page } from '@playwright/test';
import type { Game } from '../../src/core/Game';

export const SAVE = { version: 1, tutorialDone: true, shards: 500, settings: { quality: 'low', sound: 0, music: 0 } };

/** Fails any test that logs an error or throws */
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
    await use(page);
    expect(problems).toEqual([]);
  },
});
export { expect };

/** Opens the game with a given save, once: later reloads keep whatever the game stored */
export async function open(page: Page, save: object | string | null = SAVE): Promise<void> {
  await page.addInitScript((s) => {
    if (s !== null && !localStorage.getItem('seeded')) {
      localStorage.setItem('prism-rift.save', s);
      localStorage.setItem('seeded', '1');
    }
  }, typeof save === 'string' || save === null ? save : JSON.stringify(save));
  await page.goto('/?debug');
  await ready(page);
}
export const ready = async (page: Page): Promise<void> => { await page.waitForFunction(() => '__prism' in window); };
export const id = (name: string): string => `[data-id="${name}"]`;
export const screen = (page: Page, name: string) => expect(page.locator(`[data-screen="${name}"].on`)).toBeVisible();

export async function tap(page: Page, name: string): Promise<void> {
  await page.locator(`section.on ${id(name)}, ${id(name)}.skip, .hud ${id(name)}`).first().tap();
}

/** A real one-finger drag through the browser's touch pipeline */
export async function drag(page: Page, from: [number, number], to: [number, number], steps = 12): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const at = (k: number): { x: number; y: number }[] => [{ x: from[0] + (to[0] - from[0]) * k, y: from[1] + (to[1] - from[1]) * k }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let i = 1; i <= steps; i++) {
    // Human speed: an instantaneous drag counts as a fling, and Chrome swallows the tap that follows one
    await page.waitForTimeout(16);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / steps) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
  await page.waitForTimeout(150);
}

export interface Api {
  autopilot: boolean;
  advance(seconds: number, until?: () => boolean): boolean;
  goto(stage: number, upgrades?: [string, number][], seed?: number): void;
  game: Game;
}
declare global {
  interface Window { __prism: Api }
}

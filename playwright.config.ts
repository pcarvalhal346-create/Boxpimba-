import { defineConfig } from '@playwright/test';

/**
 * Landscape mobile profiles (CLAUDE.md XIII.3 + Adenda 1). WebKit is not installed in this
 * environment: iPhone profiles are Chromium viewport emulation (limitation logged in TESTING.md).
 */
const phone = (width: number, height: number, dpr: number) => ({
  viewport: { width, height },
  deviceScaleFactor: dpr,
  isMobile: true,
  hasTouch: true,
});

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  fullyParallel: false,
  workers: 2,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4173', trace: 'off' },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    { name: 'pixel7-land', use: phone(915, 412, 1) },
    { name: 'iphone15-land', use: phone(852, 393, 1) },
    { name: 'iphonese-land', use: phone(667, 375, 1) },
    { name: 'galaxys9-land', use: phone(740, 360, 1) },
    { name: 'tablet-land', use: phone(1180, 820, 1) },
  ],
});

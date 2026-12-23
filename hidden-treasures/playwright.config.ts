import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

// a browser that is already on the machine wins over Playwright's own download
const system = '/opt/pw-browsers/chromium';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  workers: 2,
  fullyParallel: true,
  use: {
    baseURL: 'http://localhost:4190',
    viewport: { width: 1280, height: 720 },
    // software rendering: fine for behaviour and pictures, meaningless for frame rate
    launchOptions: { ...(existsSync(system) ? { executablePath: system } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: { command: 'npm run build && npx vite preview --port 4190 --strictPort', port: 4190, reuseExistingServer: true },
});

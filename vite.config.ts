import { defineConfig } from 'vite';

// base './' keeps the build server-agnostic (static hosting / Capacitor, CLAUDE.md XII).
export default defineConfig({
  base: './',
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  server: { host: true },
});

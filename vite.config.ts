import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Relative base: works on any static host path and inside a Capacitor webview
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      // Registered by hand in main.ts, and never inside the Android app
      injectRegister: null,
      includeAssets: ['icons/*.png'],
      workbox: { globPatterns: ['**/*.{js,css,html,png,woff2,webmanifest}'] },
      manifest: {
        name: 'PRISM RIFT',
        short_name: 'PRISM RIFT',
        description: 'Brick breaker roguelite de cristal e néon.',
        lang: 'pt-PT',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#05040d',
        theme_color: '#05040d',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { testTimeout: 30_000, include: ['tests/unit/**/*.test.ts'] },
});

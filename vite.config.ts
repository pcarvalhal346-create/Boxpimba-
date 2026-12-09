import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { version: string };

/**
 * Own Service Worker (CLAUDE.md XII): after the build, every emitted file is listed in a
 * precache manifest; the cache name derives from package.json version + a hash of the file list,
 * so a new build always gets a fresh cache and old caches are deleted on activate.
 */
function serviceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'boxpimba-sw',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      const files: string[] = [];
      const walk = (dir: string): void => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const p = path.join(dir, e.name);
          if (e.isDirectory()) walk(p);
          else if (e.name !== 'sw.js') files.push(path.relative(outDir, p).split(path.sep).join('/'));
        }
      };
      walk(outDir);
      files.sort();
      let h = 2166136261;
      for (const ch of files.join('|')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
      const src = fs
        .readFileSync('src/platform/sw-template.js', 'utf8')
        .replace('__CACHE__', `boxpimba-${pkg.version}-${h.toString(36)}`)
        .replace('__FILES__', JSON.stringify(['./', ...files]));
      fs.writeFileSync(path.join(outDir, 'sw.js'), src);
    },
  };
}

// base './' keeps the build server-agnostic (static hosting / Capacitor, CLAUDE.md XII).
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  server: { host: true },
  plugins: [serviceWorker()],
});

// Packs dist/ into one self-contained HTML file, for hosts that only take a single page. Usage: node tools/single-file.mjs out.html
import { readFileSync, writeFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL(`../dist/${p}`, import.meta.url));
const data = (p, type) => `data:${type};base64,${read(p).toString('base64')}`;
let html = read('index.html').toString();
const js = html.match(/assets\/index-[^"]+\.js/)[0];
const css = html.match(/assets\/index-[^"]+\.css/)[0];
const style = read(css).toString().replace(/url\((?:\.\/)?([^)]+\.woff2)\)/g, (_, f) => `url(${data(`assets/${f}`, 'font/woff2')})`);
const about = 'PRISM RIFT, jogo de partir blocos de cristal em 3D com melhorias entre níveis. Arrasta um dedo para mover a plataforma; a zona onde a bola bate dá-lhe gelo, fogo ou energia. Aspeto cósmico, escuro e cristalino. Brick breaker, breakout, arkanoid, roguelite.';
html = html
  .replace(/<script type="module"[^>]*><\/script>/, '')
  .replace(/<link rel="(stylesheet|manifest|modulepreload)"[^>]*>/g, '')
  .replace(/href="\.\/icons\/icon-192\.png"/g, () => `href="${data('icons/icon-192.png', 'image/png')}"`)
  .replace('</title>', () => `</title>\n    <meta name="claude:search" content="${about}" />`)
  .replace('</head>', () => `<style>${style}</style></head>`)
  .replace('</body>', () => `<script type="module">${read(js).toString().replace(/<\/script/g, '<\\/script')}</script></body>`);
writeFileSync(process.argv[2], html);

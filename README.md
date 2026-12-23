# BOXPIMBA

Jogo de boxe arcade em pixel art para smartphones (landscape). Three.js + TypeScript, sem motor de jogo.
Regras do projeto: [CLAUDE.md](CLAUDE.md). Estado: [PROGRESS.md](PROGRESS.md).

## Requisitos
Node 20+ e npm.

## Comandos
```bash
npm install
npm run dev          # servidor de desenvolvimento (abre no telemóvel pela rede local)
npm run build        # build estático em dist/
npm run preview      # serve o build
npm run check        # typecheck + lint + testes + validação de arte + build
npm run test         # Vitest (unidade + simulação)
npm run test:e2e     # Playwright (perfis landscape, capturas em tests/screenshots/)
npm run art:build    # compila a arte (art/) para atlas (assets/atlases/)
npm run art:check    # valida os atlas
npm run art:import -- art/fighters/<id>/import.json   # converte folhas pintadas em pixel art
```
Parâmetros de URL: `?debug=1` (teclado: setas, A/S/Z/X, espaço, Enter) · `?test=1` (hooks `window.__BOXPIMBA_TEST__`).

## Controlos (telemóvel na horizontal)
Polegar esquerdo: ◀ ▶ esquivas, ▼ guarda (dois toques = agachar). Polegar direito: JAB E/D (cabeça), CORPO E/D.
Centro: ★ UPPER (precisa de estrelas). Modo canhoto nas definições.

## Deploy estático
`npm run build` e publicar `dist/` em qualquer alojamento estático (base relativa `./`).
PWA: manifest + Service Worker gerado no build (`dist/sw.js`); funciona offline após a primeira visita. Ícones: `npx tsx tools/build-icons.ts`.

## Capacitor (futuro)
O build não depende de servidor. Quando for altura: `npm i -D @capacitor/cli && npx cap init BOXPIMBA pt.boxpimba.app --web-dir=dist`,
`npx cap add android`, `npx cap add ios`, `npm run build && npx cap sync`. Os acessos nativos ficam atrás de `src/platform/`.

## Outros projetos neste repositório

- [`hidden-treasures/`](hidden-treasures/README.md): cozy game 3D de caça ao tesouro, independente do BOXPIMBA.

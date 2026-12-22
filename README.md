# PRISM RIFT

Brick breaker roguelite de cristal. A plataforma tem três zonas (gelo, fogo e energia) e o sítio onde apanhas a bola decide o que ela faz a seguir. Doze níveis gerados por semente, três biomas, três bosses, 38 melhorias.

Joga-se com um dedo, sem ligação à internet. Tudo o que se vê e ouve é gerado por código: não há modelos, texturas nem ficheiros de som.

## Correr

Requer Node 22 ou superior (24 para os comandos de Android).

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # versão final em dist/
npm run preview    # serve dist/ em http://localhost:4173
```

## Controlos

| | Mover | Lançar | Pausa |
| --- | --- | --- | --- |
| Toque | arrastar em qualquer ponto | toque rápido | botão ou Voltar |
| Rato | mover | clicar | botão |
| Teclado | setas ou A/D | espaço | Esc ou P |

## Testar

```bash
npm run check                         # tipos, lint, unitários, build
npm run build && npm run test:e2e     # interface por toque, offline, segundo plano, partida completa
```

Os testes ponta a ponta usam Chromium: `npx playwright install chromium` se ainda não o tiveres.

## Documentos

- [GAME_DESIGN.md](GAME_DESIGN.md): regras, números e razões
- [ROADMAP.md](ROADMAP.md): estado, limitações e o que falta validar
- [docs/ANDROID.md](docs/ANDROID.md): compilar no Android Studio e requisitos do Google Play
- [docs/PRIVACIDADE.md](docs/PRIVACIDADE.md): rascunho da política de privacidade
- [CLAUDE.md](CLAUDE.md): regras do código
- [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt): licenças de terceiros, também visíveis no jogo

## Tecnologia

three 0.187 (MIT), postprocessing 6.39 (Zlib), Howler 2.2 (MIT), Capacitor 9 (MIT), tipo de letra Oxanium (OFL 1.1).

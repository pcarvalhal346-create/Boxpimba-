# PRISM RIFT

Brick breaker roguelite original, em 3D, para browser e Android (Capacitor). Three.js + TypeScript strict + Vite, sem React nem motor de física.
Interface e documentação em português de Portugal; código e comentários em inglês.

## Comandos

| Comando | Para quê |
| --- | --- |
| `npm run dev` | servidor local; `?debug` expõe `window.__prism` (`goto`, `advance`, `autopilot`, `game`) |
| `npm run check` | tipos, lint, testes unitários e build |
| `npm run test:e2e` | Playwright contra a build de produção (correr `npm run build` antes) |
| `npm run sim -- pace 40` | simulações de equilíbrio com o bot |
| `node tools/perf.mjs` | auditoria de desempenho (precisa de `npm run preview`) |
| `npm run icons`, `node tools/store-shots.mjs` | ícones e imagens da loja (precisam de `npm run dev`) |
| `node tools/single-file.mjs saida.html` | junta `dist/` num só ficheiro HTML, para testar no iPhone |
| `npm run android:sync` | build e cópia para `android/` (Node 24+) |

## Regras de arquitetura

- **A simulação é pura e determinista.** `config physics elements entities upgrades levels bosses gameplay meta utils` não importam three, DOM, relógio nem `Math.random`. Um teste verifica-o.
- A simulação comunica por `world.events`. `effects/Director.ts` traduz cada evento em luz, som, câmara e vibração. O render lê o estado e nunca o altera.
- Só `core/Game.ts` conhece todas as camadas.
- Passo fixo de 120 Hz e colisão contínua (`physics/sweep.ts`). Não trocar por sub-passos: já causaram bolas fora da arena.
- Aleatoriedade apenas por `Rng.stream(seed, rótulo)`. Efeitos visuais podem usar `Math.random`.
- `Build` recalcula `Stats` do zero a cada melhoria. Uma melhoria nunca altera `Stats` a meio do nível.

## Render

- Todos os cristais partilham um programa (`rendering/crystal.ts`). Usar `CrystalMesh`, não criar materiais por objeto.
- A geometria vem de `facetGeometry`: o atributo `aEdge` guarda a distância às arestas. Limitar sempre a `max(0, …)` no shader (o MSAA extrapola).
- Formas luminosas por frame: `Decals`. Efeitos de disparo único: `effects/bursts.ts`, animados na GPU.
- Reflexos: `Renderer` desenha `GameView.standing` virado ao contrário para `mirror`, que o chão lê. O que assenta no chão entra em `standing`; brilhos e fundo ficam de fora. Quem chamar `renderer.render` à mão tem de passar `view.reflection`.
- Vidro (`rendering/glass.ts`): blocos, bosses, zonas e joias da plataforma e o prisma do menu são `GlassMesh`. Cada um traça a luz dentro dos planos do seu sólido e lê `Renderer.back`, a imagem sem o que está na camada `FRONT_LAYER`. Um sólido com mais de 48 faces precisa de um `inside` mais simples. `QualityLevel.glass` é o número de reflexões internas; 0 usa o cristal simples. Exige pós-processamento, logo não existe na qualidade baixa. A qualidade automática segue `AUTO_STEPS` e larga o vidro antes da resolução.
- Luz dividida: `LevelSpec.light` está ligado em todos os níveis gerados e desligado no tutorial. Um Prisma atingido pela bola lança três raios (`World.splitLight`, `castRay`): Prismas desviam, Espelhos refletem, pilares param. Nos bosses, `Boss.offerPrisms` põe pares de Prismas em `LIGHT.bossRow`, abaixo de todas as peças; os raios ferem com a causa `light` (`World.lightBoss`). O Prisma é cor-de-rosa em todos os biomas, para se reconhecer.
- Mira da luz: `World.previewLight` segue uma cópia da bola e não altera nada (um teste compara as partidas com e sem ela). Usa `firstContact`, `steer` e `fan`, os mesmos do jogo: ao mudar a física da bola, manter estas funções sem efeitos secundários.
- Fim de um boss: `Director.playFinale`, em segundos reais. A câmara lenta abranda também o tempo do render. `Renderer.setFocus` aproxima a câmara sem mudar o mapeamento do toque.
- Cristal-alvo (`seal`): tem `key`, o elemento do raio que o abre; nada mais o parte ou congela. Espelhos e alvos são opcionais (`armored`) e o gerador nunca os põe por baixo de um bloco obrigatório, porque já deixaram partidas presas. A cor de um bloco pede-se a `brickColor`.
- Fratura: `rendering/fracture.ts` corta cada sólido em pedaços de Voronoi. Um tipo de bloco novo precisa de um sólido **convexo** em `SOLIDS`.
- O bloom apanha só o que passa de 1.0 em HDR. Para algo não brilhar, baixar a emissão, não o bloom.
- Ciano, laranja e violeta estão reservados aos três elementos; verde-lima é das cápsulas boas. Cada zona tem também um símbolo, para não depender da cor.

## Como acrescentar

- **Melhoria:** entrada em `upgrades/catalog.ts`, um teste em `tests/unit/upgrades.test.ts` e a sua peça em `rendering/paddleParts.ts`, sempre abaixo da superfície de ressalto.
- **Boss:** classe em `bosses/`, registo em `bosses/index.ts`, modelo em `rendering/BossView.ts` (peças que se soltam com `ornament`). Mudar tamanhos altera a dificuldade: comparar com `npm run sim -- pace 40`. Os testes exigem folga para a bola junto às paredes.
- **Bioma:** `levels/biomes.ts`, aspeto em `config/visuals.ts`, fundo em `ArenaView.ts`, ambiente em `audio/Sound.ts`.
- **Cápsula:** entrada em `config/powers.ts`, símbolo em `config/icons.ts`, efeito em `gameplay/PowerUps.ts`, aspeto em `rendering/PowersView.ts`, teste em `tests/unit/powers.test.ts`. Nunca mexe em `Stats`: o `World` pergunta a `powers`. Uma plataforma pode não ter zonas: usar `elementsOf(stats)`.
- **Formato de gravação:** subir `SAVE_VERSION` e escrever a migração. Nunca mudar o significado de um campo existente.

## Limites

- three está fixo em 0.187.0 porque postprocessing 6.39 exige `<0.188`.
- Sem pagamentos, publicidade, contas ou servidores. O jogo não faz pedidos de rede.
- Não publicar a app: esse passo é do autor.
- Não declarar algo concluído sem o testar. O que falta validar está em `ROADMAP.md`.

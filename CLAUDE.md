# CLAUDE.md — BOXPIMBA

> Fonte central e permanente de instruções do projeto. Lê este ficheiro **inteiro** no início de cada sessão,
> antes de escrever qualquer linha de código. Em caso de conflito entre este ficheiro e qualquer outro documento
> do repositório, prevalece este ficheiro. Alterações às regras aqui definidas só com pedido explícito do utilizador.

**BOXPIMBA** (título de trabalho) é um jogo de boxe arcade para smartphones, sucessor espiritual do
*Mike Tyson's Punch-Out!!* (NES, Nintendo, 1987). Mobile First, orientação vertical, Three.js + TypeScript,
pixel art de 8 bits, combate como puzzle de observação, reflexos e reconhecimento de padrões.

Idioma do jogo e da documentação: **Português de Portugal** (pt-PT). Código, identificadores e mensagens de commit em inglês.

---

## ADENDA 1 — 2026-12-09 (pedido explícito do utilizador; prevalece sobre as secções indicadas)

1. **Orientação e perspetiva** (substitui IV.1, V.1 disposição, VIII.1 resolução/perspetiva, VIII.2 células de lutadores):
   o combate é **lado a lado em vista lateral, com o telemóvel na horizontal (landscape)**. O Kiko está à esquerda virado
   para a direita; o adversário à direita (sprite espelhado). Resolução virtual da arena: **altura 180 px, largura 320–400 px**
   (consoante o aspeto do ecrã), HUD integrado nos ~26 px superiores. Em retrato num telemóvel mostra-se o overlay
   "Roda o dispositivo". Controlos: cluster de defesa no polegar esquerdo, socos no polegar direito, uppercut ★ ao centro-baixo;
   os botões sobrepõem apenas os cantos inferiores (chão/apron), nunca o corpo dos lutadores.
2. **Sprites dos lutadores**: o utilizador forneceu folhas de sprites pintadas (`art/sources/user_*.png`), que são a base
   oficial do Kiko e do Tozé. São convertidas pela pipeline VIII.3 opção 1 (`tools/import-image.ts`: redução por média de área,
   quantização à paleta mestre, limpeza, selout) e revistas em preview. Célula de lutador: 128×128, pivô (64,127).
   O cabelo do Kiko é recolorido para castanho (evitar semelhança com personagens existentes).
3. Tudo o resto do CLAUDE.md mantém-se (mecânicas, simulação pura, determinismo, testes, honestidade).

---

## Índice

- Parte I — Análise do original (o que estudar, o que preservar, o que reinventar)
- Parte II — Regras inegociáveis
- Parte III — Stack e arquitetura
- Parte IV — Plataforma e experiência mobile
- Parte V — Controlos táteis
- Parte VI — Sistema de combate (especificação)
- Parte VII — Adversários e IA
- Parte VIII — Direção artística e pipeline de assets
- Parte IX — Áudio e háptica
- Parte X — Conteúdo, progressão e interface
- Parte XI — Desempenho
- Parte XII — PWA e Capacitor
- Parte XIII — Testes e validação
- Parte XIV — Processo de trabalho autónomo
- Parte XV — Definição de "concluído"
- Anexo A — Prompt de arranque

---

# PARTE I — ANÁLISE DO ORIGINAL

Estudo de referência. Serve para compreender **porque é que o jogo funciona**, não para o copiar.

## I.1 Estrutura geral

- Protagonista jovem e franzino, peso-pluma, a subir no ranking contra adversários gigantes e caricaturais.
- Três circuitos (Menor, Maior, Mundial), cada um com 3–6 combates e um título; depois um "combate de sonho" contra o campeão.
- No Circuito Mundial reaparecem adversários anteriores em versões revistas, com padrões novos.
- Progresso guardado por *password*. Derrotas acumuladas levam a *game over*; perder uma defesa de título faz descer no ranking.
- Ecrã pré-combate com retrato do adversário, origem, recorde (V-D-KO), ranking e uma frase provocatória.
- Entre rondas: o treinador dá uma dica (frequentemente uma pista real sobre o adversário) e o adversário provoca.
  Uma vez por combate, o jogador pode receber o "incentivo" do treinador para recuperar energia.
- Montagem de treino (corrida pela cidade atrás do treinador de bicicleta) entre circuitos — reforça narrativa sem texto.

## I.2 Mecânicas de combate

- **Perspetiva**: câmara atrás do jogador, adversário de frente e enorme. O jogador é pequeno e desenhado para não tapar o
  adversário — a leitura do corpo do adversário é **a** mecânica central.
- **Ataques do jogador**: soco esquerdo/direito, à cabeça (cima + botão) ou ao corpo (botão sozinho). Uppercut especial
  com estrelas (Start).
- **Defesa**: esquiva lateral (esquerda/direita), bloqueio (baixo), agachar (baixo duas vezes) para certos golpes.
  Cada ataque inimigo só pode ser evitado de certas formas — o jogador tem de aprender qual.
- **Corações (resistência ofensiva)**: cada soco bloqueado/falhado e cada golpe sofrido gasta corações. A zero, o jogador
  fica exausto (cor alterada) e não pode atacar — só esquivar — até recuperar alguns. É o principal **anti-mashing**.
- **Estrelas**: ganham-se ao acertar em momentos específicos (contra-ataque numa janela de vulnerabilidade ou durante
  uma provocação). Máximo 3. Perde-se uma estrela ao ser atingido. O uppercut gasta-as; mais estrelas = mais dano.
- **Barras de energia**: jogador e adversário. A zero → knockdown. Contagem do árbitro até 10.
  O jogador levanta-se carregando botões rapidamente; cada knockdown torna o levantar mais difícil.
- **Regras de vitória**: KO (não se levanta até 10), TKO (3 knockdowns na mesma ronda), decisão por pontos após 3 rondas.
  Contra o campeão final não é possível vencer por decisão.
- **Rondas**: relógio de 3:00 que corre mais depressa do que o tempo real. Pontos acumulam por golpes, contra-ataques e knockdowns.
- **Janelas de vulnerabilidade**: após falhar um ataque, durante provocações, ao recuperar de um golpe, ao baixar a guarda.
  Atacar fora destas janelas resulta em bloqueio e frequentemente num contra-ataque.
- **Flurry**: após um contra-ataque certeiro o adversário fica atordoado por breves instantes, permitindo uma sequência
  de socos rápidos — premeia o *timing*, não o volume.
- **Golpes "instantâneos"**: certos ataques especiais podem ser interrompidos com um soco preciso (ex.: um soco ao corpo
  no fotograma certo durante uma investida), causando knockdown imediato — recompensa máxima por domínio do padrão.

## I.3 Inteligência artificial

- IA **determinística e baseada em padrões**, não reativa a cada input. Cada adversário tem sequências fixas por ronda
  e por nível de energia, com alguma aleatoriedade controlada entre opções predefinidas.
- **Telegrafia** ("tells"): cada golpe tem uma antecipação visual distinta — sobrancelhas, piscar de olhos, mudança de cor,
  tremer, recuar, som específico. O mesmo adversário usa tells diferentes para golpes diferentes.
- **Fintas** e tells falsos em adversários mais avançados; ritmo variável para quebrar memorização superficial.
- **Fases**: o padrão muda com a ronda, com a energia restante ou após um knockdown (fúria, desespero, novos golpes).
- Cada adversário é um **puzzle diferente**: um ensina esquiva, outro ensina bloqueio, outro ensina contra-ataque ao corpo,
  outro exige reconhecer um sinal sonoro, outro exige paciência perante uma guarda fechada.

## I.4 Dificuldade e progressão

- Curva clara: o primeiro adversário quase não ataca e serve de tutorial implícito; os últimos exigem reflexos de poucos
  fotogramas e memorização total.
- Dificuldade vem de: janelas mais curtas, tells mais subtis, mais variedade de golpes, golpes que derrubam com um só impacto,
  fintas, fases e menor tolerância a erros — **não** apenas de mais vida ou mais dano.
- A repetição é rápida e justa: o jogador perde por erro próprio identificável e sabe o que fazer melhor.

## I.5 Direção artística e animação

- Adversários grandes, legíveis, caricaturas nacionais exageradas com silhuetas inconfundíveis.
- Poucos fotogramas por animação, mas com poses-chave extremas (antecipação exagerada, impacto claro, recuperação legível).
- Paleta limitada, cores chapadas, contornos escuros, nenhum gradiente.
- Ringue com perspetiva frontal, cordas em primeiro plano/fundo, público em silhueta com flashes de máquinas fotográficas.
- Árbitro com personalidade (entra para contar, separa, levanta o braço do vencedor).
- HUD no topo: pontos, energia de ambos, corações, estrelas, ronda e relógio — tudo legível num relance.

## I.6 Interface e ritmo

- Menos de 5 segundos entre "perder" e "voltar a tentar".
- Texto mínimo, sempre com personalidade.
- Música curta e enérgica em loop; jingles distintos para entrada, knockdown, vitória e derrota.

## I.7 O que preservar e o que reinventar

| Preservar (sensação)                                           | Reinventar (identidade própria)                                  |
|----------------------------------------------------------------|------------------------------------------------------------------|
| Câmara atrás do jogador, adversário gigante de frente          | Todas as personagens, nomes, histórias e visuais                 |
| Combate como puzzle de padrões e tells                         | Controlos pensados de raiz para dois polegares em vertical       |
| Recurso ofensivo limitado que pune mashing                     | Sistema de "Fôlego" e "Estrelas" com regras próprias             |
| Estrelas ganhas por contra-ataque preciso                      | Mecânicas de adversário novas (ritmo sonoro, clones, guarda alta/baixa…) |
| KO / TKO / decisão / contagem / rondas                         | Rondas mais curtas adequadas a sessões mobile                     |
| Circuitos e campeão final                                      | Progressão com troféus, recordes e estatísticas modernas          |
| Retrato pré-combate, dicas entre rondas                        | Treinador, árbitro e público originais; música original           |

---

# PARTE II — REGRAS INEGOCIÁVEIS

## II.1 Propriedade intelectual

- **Proibido** usar ou imitar de perto: nomes "Punch-Out!!", "Mike Tyson", "Little Mac", "Doc Louis", nomes de qualquer
  adversário original, o árbitro do original (ou qualquer sósia de personagens Nintendo), logótipos, sprites, músicas,
  melodias reconhecíveis, efeitos sonoros, fontes ou ecrãs do original.
- Não decalcar poses fotograma-a-fotograma do original. As poses devem nascer do design de cada personagem novo.
- Não usar recursos de terceiros sem licença compatível (CC0, CC-BY, OFL, MIT). Toda a origem e licença vai para `ASSETS.md`.
- Caricaturas de nacionalidade: exageradas mas **respeitosas** — personalidade vem de profissão, temperamento e estilo
  de luta, nunca de estereótipos ofensivos.

## II.2 Qualidade

- Nada de jogos genéricos. Nada de placeholders na versão final. Nada de botões sem funcionalidade. Nada de funcionalidades
  incompletas: se não estiver terminado, não aparece no menu (feature flag desligada) e fica registado em `PROGRESS.md`.
- Nada de personagens feitas com formas geométricas primitivas, modelos 3D genéricos ou emojis.
- **Nada de personagens desenhadas em runtime com Canvas 2D.** O `<canvas>` é exclusivamente a superfície WebGL 2 do Three.js.
  (Ferramentas de *build* em Node podem escrever PNG — ver Parte VIII — mas o jogo carrega sempre texturas PNG reais.)
- Geração procedural mínima: permitida apenas para partículas, ruído de público em áudio e variações subtis de animação do público.
- Não é um "jogo moderno com filtro retro": a arte é nativamente pixel art em resolução virtual baixa.
- Qualidade visual nunca é sacrificada pela velocidade de desenvolvimento.

## II.3 Honestidade

- Nunca declarar como concluído algo que não foi executado, testado e visualmente verificado.
- Nunca esconder erros, testes falhados, limitações de ferramentas ou funcionalidades em falta. Registar tudo em `PROGRESS.md`
  e `TESTING.md`.
- Distinguir sempre: testado em emulador/Playwright vs testado em dispositivo físico. Sem dispositivo físico disponível,
  escrever explicitamente "não testado em dispositivo físico".
- Compilar não é concluir.

## II.4 Proibições técnicas

- Proibido: Unity, Godot, Phaser, PixiJS, Babylon, Kaboom ou qualquer outro motor/framework de jogo.
- Proibido: frameworks de UI pesados (React, Vue, Angular). UI em HTML + CSS + TypeScript simples.
- Proibido: publicidade, microtransações, analytics de terceiros, pedidos de rede em runtime além do próprio site/SW.
- Proibido: joysticks virtuais.

---

# PARTE III — STACK E ARQUITETURA

## III.1 Stack obrigatória

| Área            | Tecnologia                                                                 |
|-----------------|----------------------------------------------------------------------------|
| Render          | Three.js (WebGL 2, `WebGLRenderer`), câmara ortográfica                    |
| Linguagem       | TypeScript `strict: true`, `noUncheckedIndexedAccess: true`                |
| Build           | Vite                                                                       |
| UI / controlos  | HTML + CSS (custom properties, `env(safe-area-inset-*)`)                   |
| Áudio           | Web Audio API                                                              |
| Persistência    | LocalStorage (via adaptador de armazenamento)                              |
| PWA             | `vite-plugin-pwa` (Workbox) ou Service Worker próprio, manifest            |
| Testes          | Vitest (unidade/simulação), Playwright (browser, mobile, screenshots)      |
| Qualidade       | ESLint + Prettier, `tsc --noEmit` no CI local                              |
| Futuro nativo   | Capacitor (apenas preparação arquitetural; não é dependência de runtime)   |
| Ferramentas art | Scripts Node em `tools/` (ex.: `pngjs`) para compilar fontes de pixel art em PNG/atlas |

Dependências de runtime permitidas: `three`. Tudo o resto em runtime é código próprio. Dependências de desenvolvimento
livres desde que justificadas.

## III.2 Estrutura de diretórios

```
/
├─ CLAUDE.md  TASKS.md  PROGRESS.md  GAME_DESIGN.md  ART_DIRECTION.md  ASSETS.md  TESTING.md  README.md
├─ index.html
├─ vite.config.ts  tsconfig.json  vitest.config.ts  playwright.config.ts  .eslintrc.cjs
├─ public/
│  ├─ icons/                 # ícones PWA (192, 512, maskable, apple-touch-icon)
│  └─ manifest.webmanifest   # (ou gerado pelo plugin)
├─ art/                      # FONTES de arte (não servidas): paletas, grelhas de píxeis, partes, previews
│  ├─ palette.json
│  ├─ fighters/<id>/...      # fontes por pugilista
│  └─ previews/              # PNG ampliados ×4 para revisão visual (gitignored ou commitados conforme ASSETS.md)
├─ assets/                   # recursos FINAIS servidos (PNG, JSON de atlas, fontes, música em dados)
│  ├─ atlases/<id>.png|.json
│  ├─ ui/  fonts/  music/  sfx/
├─ tools/                    # scripts de build de assets (Node, TypeScript), validadores de spritesheets
├─ src/
│  ├─ main.ts                # bootstrap
│  ├─ core/                  # GameLoop (timestep fixo), Clock, SeededRandom, EventBus, tipos base
│  ├─ combat/                # SIMULAÇÃO PURA: Fighter, Player, Moves, Hitbox lógica, Rules, Scoring, Round, Referee lógico
│  ├─ ai/                    # FSM genérica, executor de padrões, comportamentos
│  ├─ data/
│  │  ├─ fighters/<id>.ts    # dados de cada adversário (frame data, padrões, fases, textos, assets)
│  │  ├─ player.ts  circuits.ts  trophies.ts  strings.pt-PT.ts
│  ├─ render/                # Renderer, SceneManager, SpriteBatch/atlas, Camera, efeitos, upscale pass
│  ├─ animation/             # AnimationManager: clips por fotogramas, eventos, mapeamento estado→clip
│  ├─ effects/               # EffectsManager: pools de partículas, flashes, shake, suor, estrelas, atordoamento
│  ├─ input/                 # TouchInputManager (Pointer Events), layout de botões, mapeamento canhoto
│  ├─ audio/                 # AudioManager, sintetizador chip, sequenciador, mixer (música/SFX)
│  ├─ ui/                    # UIManager, ecrãs HTML, HUD de menus, transições
│  ├─ save/                  # SaveSystem: esquema versionado, migrações, validação
│  ├─ platform/              # Lifecycle, Haptics, Storage, Fullscreen, WakeLock, Orientation (adaptadores)
│  ├─ perf/                  # PerformanceManager: medição, níveis de qualidade, DPR
│  └─ debug/                 # ferramentas de debug (apenas em dev/test, removidas em produção)
└─ tests/
   ├─ unit/                  # Vitest
   ├─ sim/                   # simulações de combate completas com bots
   ├─ e2e/                   # Playwright
   └─ screenshots/           # capturas de referência e de revisão
```

## III.3 Princípios arquiteturais

1. **Separação total simulação/render.** `src/combat`, `src/ai`, `src/core` e `src/data` **não podem** importar `three`,
   nem aceder a `window`, `document`, DOM, áudio ou tempo real. Impor com regra ESLint `no-restricted-imports` e com um
   teste Vitest que analisa os imports. A simulação recebe `InputFrame` e produz `SimState` + eventos.
2. **Determinismo.** Timestep fixo 60 Hz, aritmética de inteiros/fixed onde relevante, `SeededRandom` (ex.: mulberry32)
   com seed por combate. O mesmo seed + mesma sequência de inputs ⇒ mesmo resultado. Permite replays e testes.
3. **Orientado a dados.** Pugilistas, golpes, padrões, fases, textos, animações e assets definidos em `src/data`.
   Adicionar um pugilista = adicionar um ficheiro de dados + atlas, sem tocar no motor de combate.
   Todos os tempos em **fotogramas de simulação (60/s)**.
4. **Eventos.** A simulação emite eventos tipados (`PunchLanded`, `Blocked`, `Dodged`, `StarGained`, `Knockdown`,
   `CountTick`, `RoundEnd`, `HitStop`…). Render, áudio, háptica e UI apenas **reagem** a eventos e leem o estado.
5. **Zero alocações no loop.** Pools para eventos, partículas e vetores; arrays pré-alocados; sem closures criadas por frame.
6. **Adaptadores de plataforma.** Haptics, Storage, Lifecycle e Share atrás de interfaces (`PlatformHaptics`, etc.)
   com implementação Web agora e Capacitor no futuro.

## III.4 Game loop

```ts
// Esqueleto obrigatório (src/core/GameLoop.ts)
const STEP_MS = 1000 / 60;
const MAX_STEPS_PER_FRAME = 5;          // evita espiral da morte após pausas
let acc = 0, last = performance.now();
function frame(now: number) {
  acc += Math.min(now - last, 250); last = now;
  let steps = 0;
  while (acc >= STEP_MS && steps < MAX_STEPS_PER_FRAME) {
    input.sampleInto(inputFrame);       // consome todos os eventos de pointer acumulados
    sim.step(inputFrame);               // lógica 60 Hz
    acc -= STEP_MS; steps++;
  }
  renderer.render(sim.state, acc / STEP_MS); // alpha para interpolação visual quando útil
  rafId = requestAnimationFrame(frame);
}
```

- Em 120 Hz o render corre a 120 e a simulação continua a 60. Em 30 Hz a simulação faz 2 passos por frame.
- Hitstop é **lógica de simulação** (congela fighters N fotogramas), deterministicamente, e nunca depende da qualidade gráfica.
- Em pausa/fundo: `cancelAnimationFrame`, sem trabalho de GPU.

---

# PARTE IV — PLATAFORMA E EXPERIÊNCIA MOBILE

## IV.1 Layout vertical (Portrait)

```
┌──────────────────────────┐  ← safe-area-inset-top
│  ARENA 256×240 (WebGL)   │  HUD pixel-art integrado nos 40 px superiores da arena
│  escala = largura/256    │  (pontos, energia, fôlego, estrelas, ronda, relógio)
│  (máx. ~52% da altura)   │
├──────────────────────────┤
│ ZONA DE CONTROLOS (HTML) │  ≈ 45% da altura, nunca sobrepõe a arena
│  [Esq] [Dir]   ★  [J-E][J-D]
│     [Bloq]    ★★★ [C-E][C-D]
└──────────────────────────┘  ← safe-area-inset-bottom (home indicator)
```

- A arena é renderizada num `WebGLRenderTarget` de **256×240** com `NearestFilter` e depois ampliada para o ecrã.
  Escala inteira quando possível (tablets); em escalas não inteiras usar *sharp-bilinear* (pré-escala inteira com nearest
  + passo final bilinear) para evitar píxeis irregulares sem borrar.
- A arena encosta ao topo (abaixo da safe area); os controlos ocupam o resto. **Os dedos nunca tapam o adversário.**
- Ecrãs muito altos (20:9+): espaço extra vai para a zona de controlos/rodapé decorativo, nunca para esticar a arena.
- Ecrãs curtos (iPhone SE, 16:9): controlos compactos validados por screenshot.
- Em landscape num telemóvel: overlay pixel-art "Roda o dispositivo" + pausa automática. Tentar
  `screen.orientation.lock('portrait')` quando suportado (PWA instalada/Android).

## IV.2 Requisitos do documento HTML

- `<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">`
- CSS global: `touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent; overscroll-behavior: none;` em `html, body` e na zona de jogo.
- `height: 100dvh` (com fallback calculado em JS via `visualViewport` para iOS antigo).
- Paddings com `env(safe-area-inset-*)` — notch, Dynamic Island, home indicator, cantos arredondados.
- Bloquear `contextmenu`, `gesturestart` (iOS pinch), duplo toque para zoom, *pull-to-refresh*.
- `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style="black-translucent"`, `theme-color`.

## IV.3 Ecrã completo, foco e ciclo de vida (`src/platform/Lifecycle.ts`)

- Fullscreen API ao entrar em combate quando suportada (Android Chrome). Em iOS Safari, recomendar instalação PWA (standalone).
- Screen Wake Lock API durante combate; libertar em menus e pausa; readquirir ao regressar.
- `visibilitychange` (hidden), `pagehide`, `blur`, `freeze`: pausar combate **imediatamente**, suspender `AudioContext`,
  parar `requestAnimationFrame`, gravar estado de progresso.
- Ao regressar: mostrar menu de pausa (nunca retomar combate sozinho), `audioContext.resume()` no próximo gesto,
  revalidar wake lock e dimensões.
- `webglcontextlost` / `webglcontextrestored`: pausar, recriar texturas/materiais a partir do AssetManager, retomar.
- Chamada telefónica/alarme/Siri: tratado pelos mesmos eventos — testar via Playwright emulando visibilidade.
- `resize` / `orientationchange` / `visualViewport.resize`: recalcular layout com debounce de 1 frame.

## IV.4 Offline

Após o primeiro carregamento completo, o jogo funciona inteiramente offline (Service Worker com precache de todos os assets).

---

# PARTE V — CONTROLOS TÁTEIS

## V.1 Mapa de botões (destro, por omissão)

| Zona               | Botão                 | Ação                                                                |
|--------------------|-----------------------|---------------------------------------------------------------------|
| Inferior esquerda  | `ESQUIVA ◀`           | Esquiva para a esquerda                                             |
| Inferior esquerda  | `ESQUIVA ▶`           | Esquiva para a direita                                              |
| Inferior esquerda  | `BLOQUEIO`            | Manter = guarda; duplo toque rápido = agachar (golpes altos)        |
| Inferior direita   | `JAB E` / `JAB D`     | Soco à cabeça com a mão esquerda / direita                          |
| Inferior direita   | `CORPO E` / `CORPO D` | Soco ao corpo com a mão esquerda / direita                          |
| Central inferior   | `★ UPPERCUT`          | Uppercut de estrelas; mostra 0–3 estrelas; desativado sem estrelas   |

- Disposição direita em grelha 2×2 (cabeça em cima, corpo em baixo), esquerda em "triângulo" (esquivas em cima, bloqueio em baixo, centrado).
- Modo canhoto: espelha as zonas esquerda/direita (a semântica E/D dos socos mantém-se).
- Personalização: tamanho (80%–140%), opacidade, posição de cada cluster arrastável num editor de layout com pré-visualização,
  repor predefinições. Guardado no save.

## V.2 Implementação (`src/input/TouchInputManager.ts`)

- **Pointer Events** exclusivamente (`pointerdown/move/up/cancel`, `lostpointercapture`). Cada contacto gerido pelo
  respetivo `pointerId` num `Map<number, ButtonId>` pré-alocado. `setPointerCapture` no `pointerdown`.
- `preventDefault()` em `pointerdown` na zona de controlos. `{ passive: false }` onde necessário.
- Hit-testing próprio por retângulos/áreas (não depender de `:active`): áreas táteis **≥ 64×64 CSS px**, maiores que o
  desenho visível do botão; espaçamento entre alvos ≥ 8 px.
- Arrastar o dedo para outro botão do mesmo cluster transfere o *press* (útil para esquiva→esquiva); arrastar para fora da área
  liberta.
- Estados por botão: `pressed` (frame em que foi premido), `held`, `released`. Os eventos são colocados numa fila com o
  timestamp e consumidos no **próximo passo de simulação** — sem atrasos artificiais, sem debounce.
- **Buffer de input**: um comando premido durante a recuperação do jogador fica guardado até 6 fotogramas e executa-se
  no primeiro fotograma livre (não é atraso: é tolerância). Valor em `src/data/player.ts`.
- Multitouch: bloquear e socar em simultâneo, esquivar e premir uppercut em simultâneo são suportados; regras de prioridade
  definidas na simulação (defesa > ataque no mesmo fotograma).
- Feedback visual imediato (classe CSS aplicada no próprio handler, `transform: scale(.94)` + brilho), sem esperar pelo loop.
- Feedback háptico opcional (Parte IX).
- Teclado apenas como ferramenta de desenvolvimento/testes (`?debug=1`), nunca como interface principal.
- Latência alvo: input → primeira mudança visível ≤ 1 passo de simulação + 1 frame (≈ 33 ms a 60 Hz). Medir e registar em `TESTING.md`.

---

# PARTE VI — SISTEMA DE COMBATE

Todos os valores abaixo são **valores iniciais** de afinação em fotogramas (60/s); vivem em `src/data` e são ajustados por
playtesting e documentados em `GAME_DESIGN.md`.

## VI.1 Recursos do jogador

| Recurso     | Descrição                                                                                       |
|-------------|-------------------------------------------------------------------------------------------------|
| **Energia** | Barra 0–100. Sofrer golpes reduz. A 0 → knockdown. Recupera parcialmente entre rondas.          |
| **Fôlego**  | 0–20 pontos (ícones de luva no HUD). Soco bloqueado: −1. Soco que falha (no ar): −1. Golpe sofrido: −3. Golpe bloqueado pelo jogador: −1. A 0 → **Exausto**: não pode atacar até recuperar 6 pontos (recupera +1 por esquiva bem-sucedida e +1 a cada 60 fotogramas sem ser atingido). Repõe no início de cada ronda. |
| **Estrelas**| 0–3. Ganha-se em contra-ataques nas janelas marcadas pelo adversário. Perde-se 1 ao ser atingido. |

## VI.2 Movimentos do jogador (fases: antecipação / ativo / recuperação)

| Movimento         | Antec. | Ativo | Recup. | Notas                                                                 |
|-------------------|-------:|------:|-------:|-----------------------------------------------------------------------|
| Jab E / D         |      4 |     2 |     10 | Dano base 3. Se bloqueado: recup. +8 (punição).                       |
| Corpo E / D       |      6 |     2 |     12 | Dano base 3. Alguns adversários só são vulneráveis ao corpo.          |
| Uppercut ★1/★2/★3 |     14 |     3 |     26 | Dano 12/22/35. Imparável apenas em janelas de vulnerabilidade; caso contrário pode ser bloqueado. |
| Esquiva E / D     |      3 |    18 |      8 | Invulnerável a golpes do lado/tipo correto durante o ativo. Esquiva bem-sucedida abre janela de contra-ataque. |
| Bloqueio          |      2 | manter|      4 | Reduz dano a 0–25% conforme o golpe; alguns golpes quebram a guarda.  |
| Agachar           |      3 |    20 |     10 | Evita golpes altos (ganchos largos); vulnerável a golpes baixos.       |

- Alternância esquerda/direita em jabs é mais rápida (−2 fotogramas de antecipação) do que repetir a mesma mão: premeia ritmo, não spam.
- Durante a recuperação o jogador está vulnerável — falhar é perigoso.

## VI.3 Interação de golpes

Cada golpe do jogador ao chegar ao fotograma ativo é resolvido contra o estado do adversário:

1. Adversário em **janela de vulnerabilidade** (estado `Open`, `Stunned`, `Recovering`, `Taunting`) e zona correta (cabeça/corpo) → **acerta**.
2. Adversário com guarda na zona atacada → **bloqueado** (Fôlego −1, recuperação +8, conta para anti-mashing).
3. Adversário em ataque, durante a antecipação e com `interruptibleBy` a incluir esse golpe → **contra-ataque** (dano ×1.5, pode dar estrela, pode causar knockdown instantâneo se o golpe o permitir).
4. Adversário em esquiva/contra-guarda própria → **falha** (Fôlego −1) e o adversário pode ripostar.

**Flurry**: após contra-ataque certeiro o adversário entra em `Stunned` (N fotogramas definidos por adversário) e aceita
até K golpes seguidos (K por adversário, ex.: 3–8). Golpes extra para além de K são bloqueados automaticamente.

**Anti-mashing (obrigatório)**: 3 socos bloqueados em 90 fotogramas ⇒ o adversário executa o seu contra-ataque punitivo
garantido (definido nos dados). Mashing também esvazia o Fôlego. Testes de simulação provam que um bot que carrega
botões aleatoriamente **perde** contra todos os adversários exceto, eventualmente, o primeiro.

## VI.4 Ataques do adversário (frame data em dados)

```ts
interface OpponentAttack {
  id: string;
  tell: { frames: number; anim: string; sfx?: string; flash?: PaletteFlash; fake?: boolean };
  active: number; recovery: number;
  target: 'high' | 'mid' | 'low';
  damage: number; chipOnBlock: number;          // dano mesmo quando bloqueado
  avoid: Array<'dodgeLeft' | 'dodgeRight' | 'block' | 'duck'>;
  guardBreak?: boolean;                          // bloqueio não serve
  knockdownOnHit?: boolean;                      // golpe que derruba de uma vez
  counterWindow?: { from: number; to: number; zones: Zone[]; starReward?: boolean; instantKnockdown?: boolean };
  punishWindow: number;                          // fotogramas abertos após falhar
}
```

- Cada ataque tem antecipação legível (pose + som + opcional *palette flash*), impacto e recuperação.
- Esquivar/bloquear com sucesso transita o adversário para `Recovering` com `punishWindow` fotogramas → é aí que o jogador ataca.
- **Sinal de estrela**: quando um contra-ataque concede estrela, o adversário mostra um brilho de 2 fotogramas (sparkle) no
  início da janela — consistente em todo o jogo (aprendido no tutorial).

## VI.5 Knockdowns, contagem e vitória

- Energia do adversário a 0 (ou golpe `instantKnockdown`) ⇒ knockdown. Árbitro entra e conta 1–10 (um número a cada 45 fotogramas).
- Levantar do adversário: determinado por dados (`getUpCount[knockdownIndex]`, com variação seedada), energia recuperada ao levantar decresce a cada queda.
- Levantar do jogador: toques rápidos em qualquer botão enchem uma barra; necessidade aumenta a cada queda (ex.: 14/20/28 toques). Ao levantar recupera energia proporcional à rapidez.
- **KO**: não se levanta até 10. **TKO**: 3 knockdowns na mesma ronda. **Decisão**: após a última ronda, por pontos
  (golpes, contra-ataques, estrelas, knockdowns, penalização por knockdowns sofridos). O campeão final **não** pode ser vencido por decisão.
- **Rondas**: 3 rondas. Relógio de jogo 3:00 a correr ×2 (90 s reais por ronda) — sessões curtas. Configurável nos dados.
- **Entre rondas** (≈ 8 s, saltável): energia +20% do perdido, dica do treinador (contextual ao adversário e ao desempenho),
  frase do adversário. Uma vez por combate: botão "Incentivo" do treinador (+energia significativa).
- Pontuação acumulada e mostrada no HUD; ecrã final com contagem animada.

## VI.6 Feedback de impacto

| Evento               | Hitstop (sim) | Shake (render) | Flash          | Som                 | Háptica      |
|----------------------|--------------:|---------------:|----------------|---------------------|--------------|
| Jab acerta           |       3 f     |  1 px, 4 f     | branco 2 f     | `hit_light`         | 10 ms        |
| Corpo acerta         |       4 f     |  1 px, 5 f     | branco 2 f     | `hit_body`          | 15 ms        |
| Contra-ataque        |       6 f     |  2 px, 6 f     | branco 3 f + estrela | `hit_counter` | 25 ms        |
| Uppercut ★           |      10 f     |  3 px, 10 f    | ecrã inteiro 2 f | `hit_star`        | [30,30,60]   |
| Jogador atingido     |       5 f     |  2 px, 6 f     | vermelho 3 f (paleta) | `hurt`       | 40 ms        |
| Bloqueio             |       2 f     |  —             | —              | `block`             | 5 ms         |
| Knockdown            |      18 f     |  4 px, 16 f    | branco 4 f     | `knockdown` + público | [60,40,120] |

Shake sempre em píxeis inteiros da arena, desativável ("Reduzir movimento"). Hitstop é idêntico em todos os níveis de qualidade.

---

# PARTE VII — ADVERSÁRIOS E INTELIGÊNCIA ARTIFICIAL

## VII.1 Modelo de IA

- FSM hierárquica genérica (`src/ai/StateMachine.ts`) com estados base: `Intro`, `Idle`, `Guard(high|low)`, `Tell`,
  `Attack`, `Recovering`, `Stunned`, `Taunting`, `Hurt`, `KnockedDown`, `GettingUp`, `Victory`, `Defeat`, `BetweenRounds`.
- Por cima, um **executor de padrões**: cada adversário define `phases[]`; cada fase define condições de entrada
  (ronda, energia %, nº de knockdowns, tempo) e uma lista de **padrões** (sequências de ações com pesos e condições).
  A escolha entre padrões usa o `SeededRandom` — variação controlada, nunca caos.
- Reações: tempo de reação próprio (`reactionFrames`), probabilidade de bloquear jabs repetidos (`guardLearning`),
  contra-ataque ao ser bloqueado (`punishOnBlock`), resposta a mashing.
- A IA **não lê** inputs futuros nem reage ao input no mesmo fotograma; reage com `reactionFrames` de atraso (justiça).

```ts
interface FighterData {
  id: string; name: string; nickname: string; origin: string; age: number; weightKg: number;
  record: { w: number; l: number; ko: number };
  circuit: 'menor' | 'maior' | 'mundial' | 'final';
  maxHealth: number; healthRegenBetweenRounds: number;
  getUpCount: number[]; flurry: { stunFrames: number; maxHits: number };
  vulnerability: { head: number; body: number };      // multiplicadores
  reactionFrames: number;
  attacks: Record<string, OpponentAttack>;
  phases: Phase[];                                    // padrões por fase
  instantKnockdowns: InstantKO[];                     // segredos exploráveis
  quotes: { intro: string[]; betweenRounds: string[]; win: string[]; lose: string[] };
  coachTips: string[];
  anims: Record<AnimKey, AnimClip>;                   // referências ao atlas
  palette: string;                                    // id de paleta
  music?: string;
}
```

## VII.2 Elenco (originais; nomes de trabalho, podem ser refinados em `GAME_DESIGN.md` mantendo as mecânicas)

Cada adversário ensina/testa **uma competência principal** diferente. Nenhum é reskin de outro.

### Circuito Menor
1. **Tozé "Bitoque" Marques** — Lisboa, Portugal. Cozinheiro de tasca, confiante e lento. Silhueta: barriga redonda,
   avental-calção, bigode farfalhudo, chapéu de cozinheiro que perde ao cair.
   *Mecânica*: **provocação** — pára para cheirar um petisco imaginário/fazer pose; socar durante a provocação dá estrela.
   Golpes: jab lento (esquiva), "Panelada" (gancho largo, só agachar ou esquiva). Ensina: esquivar e contra-atacar.
   Fase 2 (<40%): fica irritado, combinação de 2 jabs. Segredo: uppercut durante a pose = knockdown instantâneo.
2. **Brigitte "Baguette" Lavoie** — Quebeque, Canadá. Lenhadora teatral. Silhueta: alta, ombros largos, camisa xadrez, tranças.
   *Mecânica*: **fintas** — tells falsos (ombro que recua sem golpe). Atacar na finta ⇒ bloqueia e ripostas.
   Ensina: esperar pelo compromisso real do golpe (o tell verdadeiro tem 2 fotogramas extra de "torção" do tronco).
3. **Olaf Isfjell** — Tromsø, Noruega. Pescador gigante e paciente. Silhueta: enorme, gorro, barba gelada.
   *Mecânica*: **guarda alta/baixa** — alterna guarda; só a zona descoberta é vulnerável. Ao trocar de guarda há 6 fotogramas
   abertos em ambas. Golpe "Arpão" (empurrão frontal) só se evita com bloqueio. Ensina: ler a guarda e escolher cabeça/corpo.
   Final do circuito: título do Circuito Menor.

### Circuito Maior
4. **Zé Ginga Batista** — Salvador, Brasil. Capoeirista convertido ao boxe. Silhueta: magro, elástico, calças largas.
   *Mecânica*: **ritmo sonoro** — balança ao compasso da música; ataques caem sempre no tempo forte. Tell principal é **áudio**
   (berimbau chiptune) + discreto visual (opção de acessibilidade reforça o visual). Ensina: ritmo e antecipação.
5. **Madame Mirage (Esmeralda Vance)** — Las Vegas, EUA. Ilusionista. Silhueta: cartola, capa curta, luvas brilhantes.
   *Mecânica*: **duplos** — cria 2 imagens; só a verdadeira tem sombra no chão e gota de suor. Golpear a falsa = falha
   e punição. Ataque "Cartas no Ar" (série de 4 golpes alternados com esquivas lado a lado). Ensina: discriminação visual.
6. **Rolo "Compressor" Bakare** — Lagos, Nigéria. Ex-estivador, tanque. Silhueta: tronco imenso, pescoço inexistente.
   *Mecânica*: **fadiga** — barra de cansaço visível (suor crescente). Enquanto fresco, absorve socos sem flinch (super-armor).
   Fazê-lo falhar golpes cansa-o; exausto, fica `Open` 90 fotogramas. Investida "Contentor" — soco ao corpo no fotograma
   exato do arranque = knockdown instantâneo. Ensina: paciência e gestão de fadiga do adversário.
   Final: título do Circuito Maior.

### Circuito Mundial
7. **Sir Reginald Pumphrey III** — Londres, Reino Unido. Aristocrata contra-golpeador. Silhueta: monóculo, bigode encerado, calções às riscas.
   *Mecânica*: **parry** — postura de contra-guarda (monóculo a brilhar); socar ⇒ riposta imediata forte. Só ataca depois de
   limpar o monóculo (janela) ou após o seu contra falhar. Ensina: não atacar por reflexo; disciplina.
8. **Yuna "Relâmpago" Park** — Seul, Coreia do Sul. Velocista, ex-taekwondo. Silhueta: baixa, rabo-de-cavalo alto, faixa na cabeça.
   *Mecânica*: **combos de ritmo variável** — sequências de 3–6 golpes alternando lado, com pausas de duração variável;
   tells de 6–10 fotogramas. Fase 3: troca a ordem das sequências memorizadas. Ensina: reflexo puro e reconhecimento de padrões.
9. **Bruno "Maremoto" Vasconcelos** — Funchal, Madeira. Ex-campeão em declínio, imponente. Silhueta: cabelo grisalho em
   onda, tatuagem de âncora, cinto antigo.
   *Mecânica*: **maré de poder** — onda nos calções enche ao longo do tempo; cheia ⇒ "Vaga de Fundo" (golpe que derruba de uma vez,
   tell longo mas evitável só com esquiva para o lado indicado pelo pé que avança). Atingi-lo no corpo esvazia a maré.
   Fase de fúria após primeiro knockdown. Ensina: gestão de prioridades. Final: título Mundial.

### Combate Final
10. **Viktor "O Imperador" Krall** — campeão do mundo invicto. Silhueta: atarracado, pescoço de touro, robe dourado na entrada.
    *Mecânica*: **teste final** — primeiros 60 s: uppercuts que derrubam de uma vez com tell mínimo (8 fotogramas, piscar de olho);
    depois combina guarda alta/baixa, fintas, parry e combos. Ronda 3: "modo imperial" com padrões novos. Só vence por KO/TKO.

Cada adversário inclui ainda: animações de entrada, idle, guarda, tells (uma por golpe), ataques, ser atingido (cabeça/corpo),
atordoado, bloquear, knockdown, levantar, vitória, derrota; retrato para ecrã pré-combate; ≥ 3 frases para cada momento;
≥ 3 dicas do treinador; perfil (origem, idade, peso, recorde); estratégia documentada em `GAME_DESIGN.md`.

## VII.3 Elenco de apoio

- **Jogador**: **Kiko Rocha**, 18 anos, do Porto, peso-pluma. Vista de costas; ténis, calções verdes/brancos, cabelo curto.
  Desenhado menor que o adversário, com contorno escuro, posicionado em baixo para nunca ocultar a cara/tronco do adversário.
- **Treinador**: **Mestre Albano**, ex-pugilista de bairro com boné e apito. Retratos (normal, alegre, preocupado).
  Aparece no tutorial, entre rondas, na montagem de treino.
- **Árbitro**: **Sr. Fausto**, alto e magro, laço, careca lustrosa. Animações: entrar, contar (dedos 1–10), separar, levantar braço, "FIGHT!".
- **Público**: 3 camadas parallax, 6+ tipos de silhueta, animações de aplauso/salto, flashes de câmaras.

## VII.4 Validação de cada adversário

Para cada adversário existem testes de simulação:
- Bot "perfeito" (script com conhecimento do padrão) vence por KO dentro do tempo.
- Bot "mashing" perde (exceção possível: adversário 1).
- Bot "só defende" não vence (empate por pontos ou derrota).
- Todos os ataques são evitáveis por pelo menos uma ação (teste estático sobre os dados).
- Todos os segredos de knockdown instantâneo são alcançáveis.

---

# PARTE VIII — DIREÇÃO ARTÍSTICA E PIPELINE DE ASSETS

(Detalhar e manter em `ART_DIRECTION.md`.)

## VIII.1 Regras visuais

- **Resolução virtual da arena: 256×240.** Toda a arte da arena desenhada a 1 píxel lógico = 1 texel. Sem rotações nem escalas
  fracionárias de sprites; posições sempre arredondadas a píxel inteiro.
- Paleta mestre em `art/palette.json`: ~48 cores inspiradas no hardware de 8 bits (cores chapadas, saturação NES), original.
  Cada personagem usa no máximo **12 cores** + transparência; sem gradientes; sem anti-aliasing; contorno 1 px escuro
  (selout permitido); *dithering* ordenado apenas em sombras de cenário.
- Perspetiva frontal; jogador de costas; câmara ortográfica fixa (`OrthographicCamera(0,256,240,0)`), sem rotação.
- 2.5D: camadas em profundidade (Z) — público fundo → luzes → cordas traseiras → lona do ringue (plano com textura em perspetiva
  pré-desenhada) → árbitro → adversário → jogador → cordas dianteiras → efeitos → HUD. Parallax subtil de 1–2 px no shake.
- Texturas: PNG com transparência, `magFilter = minFilter = NearestFilter`, `generateMipmaps = false`, `colorSpace = SRGBColorSpace`.
- Animações expressivas: poses-chave exageradas, 2–6 fotogramas por ação, *smear frames* no impacto, *squash* no corpo atingido,
  suor que voa, dentes/olhos a reagir. Cada tell tem uma pose **inconfundível**.
- Efeitos estilo 8 bits: paletas trocadas para flash (shader de palette swap/tint em uniform), estrelas de 4 pontas,
  espirais de atordoamento, gotas de suor, poeira de knockdown, flashes de câmaras do público. Sem bloom, sem blur.
- Menus com identidade própria: molduras pixel-art (9-slice), cartazes de combate estilo poster de boxe dos anos 80,
  cores fortes, animação de entrada.
- Tipografia: fonte bitmap própria 8×8 (e 8×16 para títulos) desenhada em `art/fonts/` → atlas PNG para o HUD/arena;
  para UI HTML, uma fonte pixel com licença OFL **auto-alojada** (ex.: "Press Start 2P" ou "Silkscreen") ou a mesma
  fonte própria convertida — documentar a escolha em `ASSETS.md`.
- Opcional: overlay de scanlines muito subtil (desligado por omissão).

## VIII.2 Dimensões e pivôs (padrão)

| Tipo                 | Célula (px) | Pivô                   | Notas                                         |
|----------------------|-------------|------------------------|-----------------------------------------------|
| Adversário           | 96×128      | centro inferior (pés)  | linha de chão comum y=0 dentro da célula      |
| Jogador              | 48×72       | centro inferior        |                                               |
| Árbitro              | 48×96       | centro inferior        |                                               |
| Retrato              | 64×64       | —                      | ecrã pré-combate, diálogos                    |
| Público (tile)       | 32×24       | —                      | animação 2–4 fotogramas                       |
| Ícones UI            | 16×16       | —                      | ampliados por CSS com `image-rendering: pixelated` |
| Ícones app           | 1024 fonte  | —                      | arte pixel ampliada por nearest para 192/512/maskable/180 |

Atlas por personagem ≤ 2048×2048 (alvo 1024×1024), *padding* 2 px com *extrude* para evitar bleeding. JSON de atlas com
frames, pivôs, durações e eventos (ex.: `impact` no fotograma ativo).

## VIII.3 Pipeline de produção

Este ambiente pode não ter ferramentas de geração de imagem. Ordem de preferência:

1. **Verificar ferramentas disponíveis** no início (ToolSearch / registos MCP) por geradores de imagem ou editores de pixel art.
   Se existir: gerar conceito/base, depois **obrigatoriamente** reduzir para a resolução alvo com nearest, quantizar para a paleta
   mestre, limpar píxel a píxel (contornos, ruído, orfãos) e validar com o validador.
2. **Autoria direta de pixel art em código-fonte de arte** (via padrão quando não há gerador): ficheiros `art/**/*.px`
   — grelhas de texto em que cada carácter é um índice da paleta da personagem — escritos à mão pelo Claude como pixel artist.
   Para eficiência, usar **partes reutilizáveis** desenhadas à mão (cabeça, tronco, braços em várias poses, luvas, pernas)
   e composições por fotograma definidas em `art/fighters/<id>/frames.json` (posição de cada parte + overrides píxel a píxel).
   Um script `tools/build-art.ts` compõe e exporta PNG/atlas. Isto **não** é geração procedural: cada píxel é autoral.
   Cada fotograma final é revisto em preview ampliado ×4 (`art/previews/`), aberto com a ferramenta de leitura de imagens,
   e corrigido à mão (expressões, ajustes de silhueta) até ter qualidade publicável.
3. Recursos de terceiros apenas com licença compatível (CC0/CC-BY/OFL), registados em `ASSETS.md`, e nunca para personagens principais.

`tools/validate-art.ts` (corre em `npm run art:check` e no CI local) verifica: dimensões de célula, pivô dentro da célula,
cores ∈ paleta da personagem, nº de cores ≤ limite, píxeis semi-transparentes = proibidos, frames referenciados existem,
atlas sem overlap.

## VIII.4 Catálogo (`ASSETS.md`)

Uma linha por asset: caminho, tipo, dimensões, nº de fotogramas/animações, paleta, origem (autoria própria / ferramenta X /
terceiro), licença, estado (`final` / `em revisão` / `em falta`). **Nunca** marcar `final` sem preview revisto.
Se uma ferramenta não existe para produzir algo, documentar a limitação e a alternativa adotada.

Lista mínima a produzir: sprites e animações do jogador, 10 adversários, árbitro, treinador (retratos), público, ringue
(lona, cordas, postes, holofotes), cenário de fundo por circuito (3 variações de iluminação/decoração + final), retratos
dos adversários, ícones de UI, fontes, efeitos (impacto, suor, estrelas, atordoamento, poeira, flashes), transições
(íris/cortina pixel), troféus (bronze/prata/ouro + ícones de conquistas), cinturões de circuito, splash, logótipo, ícones da app.

---

# PARTE IX — ÁUDIO E HÁPTICA

## IX.1 Áudio (`src/audio`)

- Toda a música e SFX **originais**, em estilo chiptune de 8 bits.
- Implementar um **sintetizador estilo consola de 8 bits**: 2 canais *pulse* (duty 12.5/25/50/75%, envelope de volume,
  sweep), 1 canal *triangle*, 1 canal *noise* (modos longo/curto), mais 1 canal de percussão opcional. `PeriodicWave` para pulse.
- Músicas escritas como **dados de tracker** (`assets/music/*.json`: padrões, ordens, instrumentos, BPM) compostas pelo
  Claude como compositor — melodias originais e memoráveis. **Pré-renderizadas** para `AudioBuffer` via `OfflineAudioContext`
  no carregamento (cache em memória) para custo de CPU mínimo durante o combate e robustez no iOS.
- Faixas obrigatórias: menu principal, ecrã pré-combate, combate (circuito menor, maior, mundial, final — variações),
  entre rondas, vitória, derrota, campeão/título, tutorial/treino, créditos. Tema de entrada curto por adversário (jingle).
- SFX obrigatórios: jab, corpo, contra, uppercut ★ (por nível), bloqueio, esquiva (whoosh), falhar, jogador atingido,
  knockdown, campainha (início/fim de ronda), contagem (bip por número + jingle "KO"), público (murmúrio contínuo filtrado,
  "ooh", aplauso, vaia), estrela ganha, estrela perdida, Fôlego esgotado, navegação de menu (mover, confirmar, voltar), desbloqueio, troféu.
- Contagem do árbitro: números em ecrã grandes + bip tonal ascendente. Sem vozes sintetizadas de terceiros
  (limitação documentada); vozes chip ("FIGHT!", "KO!") apenas se produzidas com qualidade.
- Mixer: canais Música / Efeitos / Público com volume independente e *mute* individual; compressor leve no master.
- SFX sincronizados com eventos da simulação (o evento `impact` aciona o som no mesmo frame de render).
- **Autoplay**: `AudioContext` criado/retomado apenas após o primeiro gesto ("Toca para começar" no splash). iOS: tratar
  `interrupted` state, retomar no gesto seguinte; testar com o interruptor de silêncio documentado como limitação.
- Pool de `AudioBufferSourceNode` reutilizável; limite de vozes simultâneas (ex.: 12) com prioridade.

## IX.2 Háptica (`src/platform/Haptics.ts`)

- Interface `Haptics { impact(level: 'light'|'medium'|'heavy'); pattern(ms: number[]) }`.
- Implementação Web: `navigator.vibrate` quando disponível (Android). **iOS Safari não suporta a Vibration API** —
  documentar; implementação Capacitor (`@capacitor/haptics`) prevista no adaptador futuro.
- Opção nas definições: ligar/desligar, intensidade (fraca/normal/forte). Nos menus, vibrar apenas ao ganhar troféus; no combate, apenas nos eventos relevantes da tabela VI.6.

---

# PARTE X — CONTEÚDO, PROGRESSÃO E INTERFACE

## X.1 Fluxo de ecrãs

```
Splash (logo + "Toca para começar", desbloqueia áudio)
 └─ Menu principal animado (ringue ao fundo, público, título pixel art)
     ├─ Carreira → Mapa de circuitos → Ecrã pré-combate (retrato, perfil, frase) → Combate → Resultado
     │            └─ após título de circuito: cutscene curta (montagem de treino / entrega de cinturão)
     ├─ Treino → escolher adversário desbloqueado → opções (ronda única, energia infinita, mostrar janelas)
     ├─ Tutorial interativo (lições com Mestre Albano)
     ├─ Recordes e Estatísticas
     ├─ Troféus
     ├─ Definições (áudio, háptica, controlos, canhoto, editor de layout, reduzir movimento, scanlines, qualidade, apagar progresso)
     └─ Créditos
Combate: Menu de pausa (continuar, reiniciar combate, definições, desistir) — pausa por botão ⏸ no canto superior (safe area)
Resultado: Vitória (pontos, tempo, estatísticas, troféus novos, continuar) / Derrota (dica do treinador, REVANCHE IMEDIATA, sair)
```

Transições pixel-art (íris, cortina de linhas) ≤ 400 ms. Do toque em "Revanche" ao início do combate: ≤ 3 s.

## X.2 Tutorial interativo

Lições sequenciais, cada uma só avança quando o jogador executa corretamente: (1) jab cabeça, (2) corpo, (3) esquivar,
(4) bloquear e agachar, (5) janela de contra-ataque, (6) ganhar estrela pelo brilho, (7) uppercut ★, (8) Fôlego e mashing,
(9) levantar após knockdown, (10) mini-combate. Usa Tozé (adversário 1) em modo de lição scriptado + Mestre Albano em caixa
de diálogo. Pode ser repetido; oferecido automaticamente na primeira execução (saltável).

## X.3 Carreira

- Circuito Menor (1–3) → Maior (4–6) → Mundial (7–9) → Combate Final (10). Ordem linear; derrotar um adversário desbloqueia o seguinte.
- Cada circuito concluído atribui cinturão (exibido no menu e no perfil).
- Derrota: revanche imediata ilimitada; o recorde (V-D) da carreira é registado. Sem *game over* punitivo.
- Após vencer o campeão: créditos + modo "Defesa do Título" (combate contra adversários do Mundial com padrões +1 de fase)
  **apenas se implementado e testado completo**; caso contrário não aparece.

## X.4 Progressão, recordes, estatísticas e troféus

- Recordes por adversário: melhor tempo de KO, melhor pontuação, combate perfeito (sem dano), estrelas máximas.
- Estatísticas globais: combates, V/D, KO/TKO/decisões, socos lançados/acertados/precisão, contra-ataques, estrelas ganhas/usadas,
  knockdowns dados/sofridos, tempo total de jogo.
- Troféus (≥ 24), ex.: primeiro KO, KO em menos de 30 s, vencer sem ser atingido, uppercut ★★★, todos os knockdowns instantâneos
  secretos (um por adversário), cada cinturão, vencer o campeão, 100 contra-ataques, completar tutorial, etc.
  Definidos em `src/data/trophies.ts`, avaliados por eventos.

## X.5 Gravação (`src/save`)

- Chave `boxpimba.save` com `{ version, progress, records, stats, trophies, settings, controlsLayout }`.
- Esquema versionado com migrações; validação por *type guards*; save corrompido ⇒ cópia em `boxpimba.save.bak` e reinício seguro.
- Gravação automática: fim de combate, alteração de definições, desbloqueios, ao perder foco.
- Escrita protegida por `try/catch` (quota, modo privado). Adaptador `Storage` para futura troca por `@capacitor/preferences`.

## X.6 HUD de combate (in-arena, 40 px superiores)

Pontos · energia do jogador e do adversário (barras segmentadas) · Fôlego (número + ícone) · Estrelas (0–3) · Ronda · Relógio.
Indicador de estrelas também no botão central de uppercut. Legível a 1.5× de escala — verificar por screenshot.

---

# PARTE XI — DESEMPENHO

- Objetivo: 60 FPS estáveis em equipamentos médios (referência: iPhone 11, Android médio 2021). Orçamento: ≤ 8 ms CPU/frame,
  ≤ 30 draw calls em combate, ≤ 150 MB memória, carregamento inicial ≤ 3 s em 4G após cache ≤ 1 s.
- Arena renderizada a 256×240 → custo de fill-rate mínimo; o passo de upscale é o único a resolução do ecrã.
- `devicePixelRatio` limitado a 2 (1.5 em qualidade baixa) para o canvas; `antialias: false`, `powerPreference: 'high-performance'`
  apenas em combate se medido como benéfico, caso contrário `default`.
- Texture atlases por personagem + atlas comum (efeitos, HUD, fonte). Sprites por **SpriteBatch próprio** (`BufferGeometry`
  dinâmica ou `InstancedMesh` com atributos de UV) — um draw call por atlas/camada.
- Object pooling para partículas, eventos e sons. Nada de `new` no loop.
- Carregamento progressivo: núcleo + menu primeiro; adversário seguinte pré-carregado durante o ecrã pré-combate;
  `texture.dispose()` / `geometry.dispose()` para atlases que deixam de ser necessários (manter só o atual e o seguinte).
- Sem sombras dinâmicas, sem luzes em tempo real (materiais `MeshBasicMaterial`/`ShaderMaterial` simples), sem pós-processamento
  além do upscale (e scanlines opcionais no mesmo passe).
- `PerformanceManager`: média móvel do frame time; se > 18 ms durante 2 s ⇒ baixar nível (menos animação de público, menos
  partículas, DPR menor); se estável < 12 ms durante 10 s ⇒ subir. **Nunca** altera simulação, tempos, hitstop ou dificuldade.
- Menus a 30 FPS (renderização apenas quando há animação); fundo/pausa ⇒ 0 FPS.
- Bateria/aquecimento: evitar trabalho redundante, não renderizar frames idênticos, sem `setInterval` ativos em segundo plano.

---

# PARTE XII — PWA E CAPACITOR

- `manifest.webmanifest`: `name`, `short_name`, `display: "standalone"` (+ `display_override: ["fullscreen","standalone"]`),
  `orientation: "portrait"`, `background_color`, `theme_color`, `start_url: "./"`, `scope: "./"`, ícones 192/512 + maskable,
  `apple-touch-icon` 180.
- Service Worker: precache de todos os assets de build (hash nos nomes), estratégia cache-first, versão da cache derivada da
  versão do `package.json`; limpeza de caches antigas no `activate`; aviso discreto "Nova versão disponível — reiniciar" (nunca a meio de um combate).
- Instalação: capturar `beforeinstallprompt` (Android) e mostrar opção "Instalar" nas definições; em iOS, ecrã de instruções
  "Partilhar → Adicionar ao ecrã principal".
- **Capacitor-ready**: `base: './'` no Vite; sem dependência de servidor; sem APIs exclusivas de browser sem *fallback*;
  todos os acessos nativos atrás dos adaptadores em `src/platform`. `README.md` documenta `npx cap init/add android/add ios`.
  Não adicionar Capacitor como dependência de runtime nesta fase.

---

# PARTE XIII — TESTES E VALIDAÇÃO

## XIII.1 Scripts npm obrigatórios

`dev`, `build`, `preview`, `typecheck`, `lint`, `test` (Vitest), `test:sim` (simulações de combate com bots),
`test:e2e` (Playwright), `art:build`, `art:check`, `check` (= typecheck + lint + test + art:check + build).

## XIII.2 Unidade e simulação (Vitest)

- Timestep fixo, buffer de input, resolução de golpes (todas as combinações estado×golpe), Fôlego/exaustão, estrelas
  (ganho/perda/uso), hitstop, knockdown/contagem/TKO/KO/decisão, pontuação, relógio de ronda.
- FSM genérica e executor de padrões; fases de cada adversário.
- Determinismo: mesmo seed + mesmos inputs ⇒ hash de estado idêntico.
- Bots de simulação por adversário (VII.4). Combates simulados correm sem render a ≫ tempo real.
- Save: migrações, corrupção, valores por omissão. Progressão: desbloqueios, troféus.
- Teste de arquitetura: módulos de simulação sem imports de `three`/DOM.
- Validação estática de dados: todos os ataques evitáveis, animações referenciadas existem no atlas.

## XIII.3 Browser (Playwright)

- Projetos: `Pixel 7` (Chromium), `iPhone 15` e `iPhone SE` (WebKit se instalado; caso contrário emulação de viewport em
  Chromium e **registar a limitação**), `Galaxy S9+`/ecrã estreito 360×740, tablet portrait, e um teste de landscape (overlay).
- Ambiente cloud: Chromium pré-instalado — **não** correr `playwright install`; se WebKit não estiver disponível, documentar.
- Testes: arranque, desbloqueio de áudio, navegação em todos os menus e botões (nenhum botão morto), tutorial completo,
  combate completo via *hooks* de teste (`window.__BOXPIMBA_TEST__` apenas com `?test=1` em build de teste: seed, velocidade,
  estado, injeção de inputs), multitouch (dois `pointerId` simultâneos via CDP `Input.dispatchTouchEvent`), pausa em
  `visibilitychange`, recuperação, persistência após reload, funcionamento offline (`context.setOffline(true)` após SW ativo),
  manifest válido e SW registado.
- Capturas de ecrã em cada ecrã e em momentos de combate (tell, impacto, knockdown, HUD) para todos os perfis de dispositivo,
  em `tests/screenshots/<device>/`. **Abrir e analisar visualmente** as capturas e corrigir problemas de composição,
  alinhamento, escala, legibilidade, safe areas e sobreposição dos controlos.
- Latência: medir tempo entre `pointerdown` e mudança de estado/render; registar em `TESTING.md`.
- Desempenho: medir frame time em emulação com CPU throttling 4× (CDP) e registar.

## XIII.4 `TESTING.md`

Tabela por execução: data, commit, tipo (unidade / simulação / Playwright-emulação / dispositivo físico), dispositivo/perfil,
resultado, problemas encontrados, correções. Secção fixa "Não testado em dispositivo físico" enquanto aplicável, com
checklist manual para o utilizador executar em iOS Safari e Android Chrome (instalação PWA, offline, áudio após chamada, háptica).

---

# PARTE XIV — PROCESSO DE TRABALHO AUTÓNOMO

## XIV.1 Papéis

Assumes simultaneamente: game director, game designer, programador sénior Three.js, mobile game developer, technical artist,
pixel artist (via pipeline da Parte VIII), UI/UX designer, sound designer/compositor chiptune, performance engineer e QA tester.
Decide e executa; não te limites a planos. Quando uma decisão de design não estiver especificada, decide com base na Parte I
e regista em `GAME_DESIGN.md`.

## XIV.2 Ficheiros de documentação (criar e manter)

| Ficheiro           | Conteúdo                                                                                       |
|--------------------|-----------------------------------------------------------------------------------------------|
| `CLAUDE.md`        | Este ficheiro — regras permanentes                                                             |
| `TASKS.md`         | Tarefas por fase com checkboxes; cada tarefa com critério de aceitação                          |
| `PROGRESS.md`      | Estado real: feito, em curso, bloqueado, limitações, decisões, próximos passos (datado)         |
| `GAME_DESIGN.md`   | Mecânicas, frame data afinada, cada adversário (padrões, fases, estratégia de vitória), progressão |
| `ART_DIRECTION.md` | Paleta, proporções, regras de animação, guia por personagem, exemplos aprovados                 |
| `ASSETS.md`        | Catálogo completo de recursos (VIII.4)                                                          |
| `TESTING.md`       | Resultados de testes (XIII.4)                                                                   |
| `README.md`        | Requisitos, instalação, execução, testes, build, deploy estático, PWA, empacotamento Capacitor  |

## XIV.3 Protocolo de sessão

1. Ler `CLAUDE.md`, `PROGRESS.md`, `TASKS.md`. Correr `npm run check` para conhecer o estado real.
2. Escolher a próxima tarefa da fase atual. Não saltar fases.
3. Implementar → correr testes → build → Playwright + screenshots → **ver** as screenshots → corrigir → repetir.
4. Atualizar `TASKS.md`, `PROGRESS.md`, `TESTING.md`, `ASSETS.md` conforme aplicável.
5. Commit pequeno e descritivo por unidade de trabalho concluída; push para o branch de desenvolvimento definido na sessão.
6. Nunca terminar uma sessão com o build partido; se impossível, documentar o motivo em `PROGRESS.md`.

## XIV.4 Fases

- **Fase 0 — Fundação**: projeto Vite+TS+Three, ESLint/Prettier, Vitest/Playwright configurados, estrutura de pastas, documentos
  iniciais, game loop de timestep fixo, layout portrait com safe areas, render target 256×240 + upscale, TouchInputManager,
  Lifecycle, SaveSystem base, AudioManager base com unlock, pipeline de arte (`build-art`, `validate-art`, paleta, fonte bitmap).
- **Fase 1 — Vertical slice (obrigatória antes de expandir)**: um combate **completo e polido** contra Tozé "Bitoque" Marques:
  arte final do jogador, Tozé, árbitro, ringue, público e HUD; todas as mecânicas do jogador; IA com fases; tells, estrela,
  segredo; knockdowns, contagem, TKO/KO/decisão; 3 rondas; entre rondas; hitstop/shake/flash/partículas; música de combate e
  SFX; háptica; pausa; ecrãs de vitória/derrota com revanche. Testes de simulação e Playwright com screenshots revistas.
  **Critério de saída**: o combate é divertido, legível e justo; mashing é punido; 60 FPS em emulação com throttling;
  controlos confortáveis em 360×740 e 430×932; nenhum placeholder. Registar avaliação honesta em `PROGRESS.md`.
- **Fase 2 — Estrutura de jogo**: splash, menu principal animado, definições completas, editor de layout, canhoto, tutorial,
  ecrã pré-combate, mapa de carreira, save completo, PWA (manifest, SW, ícones, offline).
- **Fase 3 — Circuito Menor completo** (adversários 2–3) + cinturão + cutscene.
- **Fase 4 — Circuito Maior** (4–6). **Fase 5 — Circuito Mundial** (7–9). **Fase 6 — Combate Final** (10) + créditos.
- **Fase 7 — Meta-jogo**: modo treino, recordes, estatísticas, troféus.
- **Fase 8 — Polimento e QA**: afinação de dificuldade por simulação + revisão, acessibilidade, desempenho, todas as screenshots
  em todos os perfis, auditoria de botões mortos e textos, revisão de licenças, README de publicação.

Cada adversário novo segue o mesmo ciclo: design em `GAME_DESIGN.md` → arte (preview revisto) → dados → testes de simulação →
integração → screenshots → afinação.

## XIV.5 Convenções de código

- TypeScript estrito, sem `any` (exceto fronteiras justificadas com comentário). Sem `// @ts-ignore`.
- Nomes de ficheiros: `PascalCase.ts` para classes, `camelCase.ts` para módulos de funções/dados.
- Funções puras na simulação; estado mutável contido em objetos pré-alocados.
- Comentários explicam o *porquê*. Constantes de afinação nos dados, nunca números mágicos espalhados.
- Textos visíveis ao jogador apenas em `src/data/strings.pt-PT.ts` (estrutura pronta para outras línguas).
- Commits em inglês, imperativo, com âmbito: `combat: add counter window resolution`.

---

# PARTE XV — DEFINIÇÃO DE "CONCLUÍDO"

Uma funcionalidade só está concluída quando:
- [ ] Está implementada sem placeholders e acessível pela UI (ou é interna e coberta por testes).
- [ ] `npm run check` passa (typecheck, lint, testes, validação de arte, build).
- [ ] Tem testes unitários/simulação quando contém lógica.
- [ ] Foi verificada no browser via Playwright em pelo menos 2 perfis mobile, com screenshots **vistas** e problemas corrigidos.
- [ ] Mantém 60 FPS em emulação (ou a regressão está documentada).
- [ ] Documentação atualizada (`TASKS`, `PROGRESS`, `TESTING`, `ASSETS`, `GAME_DESIGN` conforme aplicável).

O **projeto** está concluído quando: 10 adversários completos e distintos, 3 circuitos + final, tutorial, treino, recordes,
estatísticas, troféus, definições, PWA offline instalável, todos os testes verdes, todas as screenshots revistas, nenhum
botão sem função, nenhum asset em falta ou placeholder, e `PROGRESS.md` sem pendentes críticos — com as limitações
(ex.: falta de teste em dispositivo físico) explicitamente declaradas.

---

# ANEXO A — PROMPT DE ARRANQUE

Prompt único para iniciar (e retomar) o desenvolvimento autónomo:

> Lê o CLAUDE.md na íntegra e segue-o como fonte central de instruções. Verifica o estado atual do repositório
> (PROGRESS.md, TASKS.md, `npm run check`). Se o projeto ainda não existe, cria todos os ficheiros de documentação e executa
> a Fase 0 e depois a Fase 1 (vertical slice). Continua autonomamente pelas fases seguintes, implementando, testando com
> Vitest e Playwright, analisando as capturas de ecrã e corrigindo, fazendo commits e push regulares. Não pares em planos,
> não declares nada concluído sem verificação e regista com honestidade todas as limitações em PROGRESS.md e TESTING.md.

# PROGRESS — BOXPIMBA

## 2026-12-09 — Vertical slice jogável (Tozé), landscape

### Feito (verificado)
- **Decisão do utilizador (Adenda 1 do CLAUDE.md):** combate lado a lado em landscape; sprites pintadas fornecidas pelo
  utilizador são a base oficial do Kiko e do Tozé; cabelo do Kiko recolorido para castanho.
- Simulação pura e determinística (`src/combat`, `src/ai`, `src/data`) com 29 testes Vitest (unidade, simulação, arquitetura, save).
- Renderer Three.js: render target 320–400×180, upscale sharp-bilinear (ou inteiro quando ≥ 92% do espaço), SpriteBatch
  próprio (1 draw call por atlas; 7 draw calls por frame em combate), texturas PNG com NearestFilter, sem gestão de cor.
- Vista de combate (`src/render/FightView.ts`): poses por estado, deslocamentos de impacto, flash de paleta (tell da
  Panelada a vermelho, impacto a branco, jogador atingido a vermelho), shake inteiro, faíscas, bloqueio, suor, estrelas
  a orbitar quando atordoado, poeira no knockdown, flashes de câmaras no público, público a festejar.
- HUD in-arena em fonte bitmap própria; letreiros; barra de "levanta-te" quando o Kiko cai.
- Controlos táteis landscape: defesa no polegar esquerdo, socos (2×2) no direito, ★ UPPER ao centro com indicador de estrelas.
- Áudio: sintetizador chip (2 pulse, triângulo, ruído LFSR) com músicas originais em dados de tracker pré-renderizadas
  via OfflineAudioContext; SFX CC0; murmúrio de público procedural; bips de contagem, sino, whoosh sintetizados.
- Fluxo: splash → menu → cartaz pré-combate → combate → pausa / entre rondas → resultado → revanche/menu; definições; créditos.
- Playwright: 35 testes verdes em 5 perfis landscape (Chromium) + teste de retrato; capturas em `tests/screenshots/`, revistas.

### Avaliação honesta do vertical slice
- O combate lê-se bem: tells distintos (jab com pose de carregar, Panelada com flash vermelho), impactos claros, HUD legível.
- O bot "mashing" perde sempre por TKO; o "só defesa" empata a zeros; o bot perfeito vence por KO/TKO na 1.ª ronda.
- **Não é ainda "polido" no sentido do CLAUDE.md**: as folhas fornecidas têm uma pose por ação, por isso antecipação,
  ativo e recuperação partilham a mesma imagem (há deslocamentos e flashes a compensar). Falta o árbitro.
- Diversão e conforto dos controlos **não verificados em dispositivo físico**.

### Limitações / pendentes
- **Não testado em dispositivo físico.** WebKit não está instalado: perfis iPhone são emulação de viewport em Chromium.
- Desempenho medido só em headless (rAF fixo a 60 Hz): 300 frames com CPU 4× mais lento, p95 16,8 ms, sem quedas visíveis.
  Não substitui medição num telemóvel real.
- SFX escolhidos pelo nome/duração sem audição; música composta sem audição (render offline). Requer revisão por ouvido humano.
- Árbitro, tutorial, PWA/offline, editor de layout, retratos dedicados: por fazer (não aparecem no menu).
- Fullscreen/orientation lock só funcionam em Android/PWA; iOS Safari não tem Vibration API (háptica ignorada).
- Cartaz pré-combate usa um fotograma do atlas como retrato (não há retrato 64×64 dedicado).

### Atualização (mesma data)
- PWA: manifest, ícones pixel art (192/512/maskable/180), Service Worker próprio com precache e cache-first, aviso de nova versão fora do combate; teste offline em Playwright verde.
- Corrigidos sprites cortados (luvas/cabeças que atravessavam a grelha da folha original) — `tools/import-image.ts` modo `segment`.

### Próximos passos
1. Árbitro Sr. Fausto (arte pixel + entrar/contar/levantar braço) e poses extra de antecipação para o Tozé.
2. Fase 2: tutorial, editor de layout, mapa de carreira.
3. Fase 3: Brigitte "Baguette" Lavoie (fintas).

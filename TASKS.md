# TASKS — BOXPIMBA

Legenda: [x] feito e verificado · [~] parcial (ver PROGRESS.md) · [ ] por fazer.
Critério de aceitação geral: Parte XV do CLAUDE.md.

## Fase 0 — Fundação
- [x] Vite + TS estrito + Three.js; ESLint/Prettier; Vitest; Playwright — `npm run check` verde
- [x] Documentos iniciais (este ficheiro, PROGRESS, GAME_DESIGN, ART_DIRECTION, ASSETS, TESTING, README)
- [x] GameLoop de timestep fixo 60 Hz (teste a 120/30 Hz e limite de recuperação)
- [x] Layout landscape com safe areas; overlay "Roda o telemóvel" em retrato (Adenda 1)
- [x] Render target de baixa resolução (altura 180, largura 320–400) + upscale sharp-bilinear / inteiro
- [x] TouchInputManager (Pointer Events, multitouch, transferência por deslize, áreas táteis > desenho)
- [x] Lifecycle (pausa em hidden/pagehide/blur, wake lock, fullscreen, tentativa de lock landscape)
- [x] SaveSystem versionado com backup de save corrompido (testes unitários)
- [x] AudioManager (desbloqueio no gesto, mixer música/efeitos/público, limite de vozes)
- [x] Pipeline de arte (`art:build`, `art:check`, `art:import`, paleta mestre, fonte bitmap)

## Fase 1 — Vertical slice (Tozé)
- [x] Simulação completa: socos, esquivas, bloqueio, agachar, Fôlego, estrelas, uppercut, contra-ataques, flurry, anti-mashing
- [x] Knockdowns, contagem, levantar a tocar, KO/TKO/decisão, 3 rondas, entre rondas, incentivo
- [x] IA por padrões com fases (calmo / irritado), tells, sinal de estrela, segredo (uppercut na provocação)
- [x] Testes de simulação: bot perfeito vence, mashing perde, só-defesa não vence, determinismo, segredo alcançável
- [x] Arte do Kiko e do Tozé (folhas do utilizador importadas), ringue, público, HUD, fonte, efeitos
- [x] Render do combate: mapeamento estado→pose, hitstop (sim), shake, flash, faíscas, suor, estrelas, poeira, flashes de câmaras
- [x] HUD in-arena (energia, Fôlego, estrelas, ronda, relógio, pontos) e letreiros (RONDA, LUTA!, contagem, K.O.)
- [x] Música chiptune original (menu, combate, vitória, derrota) + SFX + público + háptica
- [x] Pausa, entre rondas com dica contextual, resultado com estatísticas e revanche imediata
- [x] Playwright em 5 perfis landscape + retrato, capturas revistas
- [ ] Árbitro Sr. Fausto (arte + animações) — em falta (contagem só por números no ecrã)
- [ ] Mais fotogramas por golpe (as folhas fornecidas têm 1 pose por ação; antecipação/impacto/recuperação partilham poses)
- [ ] Revisão auditiva dos SFX (escolhidos sem os ouvir — ver ASSETS.md)
- [ ] Teste em dispositivo físico (iOS Safari, Android Chrome)

## Fase 2 — Estrutura de jogo
- [~] Splash, menu, definições (volumes, vibração, canhoto, reduzir movimento, tamanho/opacidade dos botões), créditos
- [ ] Editor de layout dos controlos (arrastar clusters)
- [ ] Tutorial interativo (10 lições com Mestre Albano)
- [ ] Mapa de carreira, cinturões
- [x] PWA: manifest, Service Worker (precache, offline), ícones, aviso de nova versão (instalação real não testada em dispositivo)
- [ ] Retratos 64×64 dedicados (hoje o cartaz usa um fotograma do atlas)

## Fases 3–8
- [ ] Circuito Menor (Brigitte, Olaf) · Maior (Zé Ginga, Madame Mirage, Rolo) · Mundial (Sir Reginald, Yuna, Bruno) · Final (Viktor)
- [ ] Treino, recordes, estatísticas, troféus (≥ 24)
- [ ] Polimento, acessibilidade, desempenho, auditoria de licenças

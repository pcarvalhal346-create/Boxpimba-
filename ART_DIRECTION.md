# ART DIRECTION — BOXPIMBA

## Regras
- Arena: altura 180 px, largura 320–400 px (Adenda 1); 1 píxel lógico = 1 texel; posições inteiras; sem rotações.
- Paleta mestre `art/palette.json` (48 cores originais estilo 8 bits); ≤ 12 cores por lutador; sem semi-transparência;
  contorno escuro 1 px (selout permitido). Sem gradientes nas personagens.
- Lutadores: célula 128×128, pivô (64,127) nos pés; os dois sprites olham para a direita na fonte; o adversário é
  espelhado em runtime. Pés no y=169 da arena; centros a ±46 px do meio.
- Camadas: fundo/luzes → público (parallax de meio píxel no shake) → ringue → sombras → adversário → Kiko → efeitos → HUD → letreiros.
- Flash de paleta por sprite (mistura para cor chapada): impacto branco, jogador atingido vermelho, tell da Panelada vermelho.

## Pipeline
1. Folhas pintadas do utilizador (`art/sources/user_*.png`) → `tools/import-image.ts` (redução por média de área,
   recolor por matiz, quantização à paleta, limpeza de órfãos, contorno) → `art/fighters/<id>/imported/*.png`.
2. Arte autoral em `.px` (ringue, público, fonte, efeitos) → `tools/build-art.ts` → atlas PNG+JSON em `assets/atlases/`.
3. `tools/validate-art.ts` (`npm run art:check`) valida células, pivôs, cores, alfa binário, animações e sobreposição.
4. Revisão visual: previews ×4 em `art/previews/` e capturas Playwright.

## Guia por personagem
- **Kiko Rocha**: calções e luvas verdes, ténis brancos, cabelo castanho (recolorido), corpo magro e enérgico.
- **Tozé**: careca, bigode farfalhudo, barriga, calções azuis, luvas vermelhas. O chapéu de cozinheiro foi retirado
  (flutuava nas poses de braços no ar).
- HUD: faixa escura de 26 px, barras segmentadas (4 px por segmento), luva = Fôlego, estrelas de 4 pontas.

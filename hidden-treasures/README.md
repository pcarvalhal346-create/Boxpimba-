# Hidden Treasures

Um *cozy game* de caça ao tesouro em primeira pessoa, passado numa costa portuguesa inventada: a Praia da Vela Mansa.
Three.js + TypeScript + Vite. Modelos, texturas, terreno, céu e sons são todos gerados por código; não há um único asset externo.

O projeto é independente do BOXPIMBA, com o qual partilha apenas o repositório.

## Correr

```bash
cd hidden-treasures
npm install
npm run dev        # desenvolvimento
npm run check      # testes unitários + tipos + build
npm run test:e2e   # testes no browser (Playwright, Chromium)
npm run preview    # serve o build de dist/
```

`dist/` é estático e usa caminhos relativos: pode ser alojado em qualquer pasta. Precisa de WebGL 2.

## Controlos

| Tecla | Ação |
|---|---|
| W A S D / setas | andar |
| Shift | correr |
| Rato | olhar (clica no jogo para prender o ponteiro) |
| 1, 2 / Q | detetor, pá / trocar |
| Botão do rato, F ou Espaço | detetor: segurar a bobina à frente · pá: escavar |
| E | marcar o sítio, apanhar, usar os móveis da cabana |
| I ou Tab / J | mochila / diário |
| Esc | pausa e definições |

Se a página não puder prender o ponteiro (por exemplo, dentro de uma moldura), arrasta-se com o rato para olhar e usa-se F.
Em ecrã tátil há botões e arrasta-se: lado esquerdo anda, lado direito olha.

## Como se joga

1. O detetor varre sozinho. Quanto mais perto a **bobina** passa do objeto, mais depressa apita e mais sobe o arco no ecrã.
2. Segura a bobina à frente, procura o ponto mais forte e marca-o com **E**.
3. Com a pá, escava por etapas até o objeto ficar à vista. Se o buraco chegar ao fundo sem nada, tenta um pouco ao lado.
4. Na cabana: vender e melhorar o equipamento, restaurar, guardar, expor e ler o diário.

Não há tempo limite, vida nem perdas. As zonas têm probabilidades diferentes: a praia dá coisas miúdas, as ruínas e o
promontório as mais raras, muitas vezes fundas de mais para o detetor inicial. Cada zona
volta a encher-se com o tempo, mas nunca perto do jogador: as ruínas só recuperam depois de te afastares.

## Arquitetura

```
src/
  Game.ts          liga os sistemas, modos de jogo e ciclo por fotograma
  core/            matemática e RNG com semente, Mesher (geometria colorida fundida), partículas em pool
  world/           layout (alturas, trilhos e zonas, sem render), Terrain, Ocean, Sky, Flora, Landmarks, Cabin, Colliders
  player/          Controls (teclado, rato, toque) e Player (física a 60 Hz fixos, com interpolação)
  tools/           Detector (com ecrã funcional) e Shovel
  detection/       intensidade do sinal, cadência dos apitos, estimativa de profundidade
  digging/         buracos em pool
  treasures/       catálogo, distribuição no mapa, modelos 3D, vitrina de inspeção
  inventory/  economy/  save/  audio/  ui/
tests/unit         regras, sem browser
tests/e2e          jogo real no Chromium
```

- **Buracos**: o shader do terreno descarta os fragmentos dentro do círculo e uma malha própria desenha a cova. O terreno nunca é reconstruído.
- **Vegetação**: `InstancedMesh` por célula de 34 m, com *culling* por câmara e por distância.
- **Sombras**: um só mapa que segue o jogador em passos fixos. Se os fotogramas passarem de 21 ms, a resolução baixa sozinha.
- **Gravação**: `localStorage`, chave `hidden-treasures.save`, validada campo a campo na leitura.

Para juntar um tesouro, acrescenta-se uma linha a `src/treasures/catalog.ts` e, se o formato for novo, uma função em `models.ts`.

## Estado e limitações conhecidas

- **60 FPS por confirmar.** Só foi testado no Chromium com render por software, onde a taxa de fotogramas não diz nada sobre uma
  placa gráfica. Medido: lógica ≈ 0,1 ms por fotograma, 145–220 *draw calls* e 0,3–0,75 M triângulos por fotograma, sombras incluídas.
- Não testado em Firefox, Safari nem em telemóveis físicos. O modo tátil foi verificado apenas em emulação.
- O som foi verificado quanto a erros, não de ouvido: a mistura e os volumes podem pedir afinação.
- Preços e raridades foram afinados com um jogador automático (sessões de 90 minutos simulados), não com pessoas.
- O jogador não salta nem nada; a água funda e as encostas íngremes travam-no.
- Só ficam 8 buracos abertos em simultâneo; os vazios fecham-se sozinhos depois de o jogador se afastar.

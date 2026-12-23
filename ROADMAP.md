# Estado e próximos passos

## Feito

- [x] Simulação determinista com colisão contínua
- [x] 38 melhorias, geração de níveis validada, três biomas, três bosses
- [x] Progressão, conquistas, estatísticas, gravação versionada e retoma da partida
- [x] Render, efeitos, som sintetizado e interface por toque
- [x] Tutorial interativo
- [x] Funcionamento offline, pausa automática, três níveis gráficos e modo automático
- [x] Reflexos no chão, fratura dos blocos e plataforma que evolui com as melhorias
- [x] 12 cápsulas de poder, 3 de elemento e plataforma Clássica
- [x] Guia de elementos e cápsulas (Progressão e Pausa)
- [x] Cristal refrativo em blocos, bosses, plataforma e menu; luz que se divide nos Prismas
- [x] Espelhos, cristais-alvo e cinco melhorias de luz
- [x] Prismas nos combates com bosses, para virar a luz contra eles
- [x] Mira da luz e momento final dos bosses
- [x] Projeto Android configurado; APK de teste e AAB (sem assinatura) compilados pela linha de comandos

## Por validar

Tudo foi testado em Chromium com ecrã e toque emulados e gráficos por software. Falta:

- [ ] **Taxa de fotogramas em telefones reais.** O custo de CPU foi medido, o de GPU não. Experimentar um modelo modesto e confirmar que o modo automático desce de nível quando deve. O cristal refrativo custa mais 40 a 60 % por fotograma em gráficos por software; quase tudo vem da imagem extra do fundo, não das reflexões internas. As Definições mostram as imagens por segundo. Primeiros candidatos a reduzir: `glass` e `reflection` em `config/visuals.ts`.
- [ ] **Som.** As formas de onda foram verificadas por medição; ninguém as ouviu. Ouvir em coluna de telefone e auscultadores e afinar volumes.
- [ ] **Toque e vibração** num dispositivo: latência, sensibilidade, gestos junto às margens.
- [ ] **App Android:** o APK compila mas nunca foi instalado. Arranque, botão Voltar, chamadas recebidas, morte do processo, recortes de ecrã, cópia de segurança.
- [ ] **Consumo de bateria** e aquecimento em sessões de 20 minutos.
- [ ] **Dificuldade com pessoas.** O equilíbrio foi feito com um bot. Comparar zonas com a plataforma Clássica.
- [ ] Safari e Firefox.
- [ ] TalkBack e tamanho de letra aumentado.

## Limitações conhecidas

- Uma partida interrompida recomeça no início do nível, não no ponto exato.
- Sem suporte para comando.
- Só em português.
- Em paisagem num telefone a arena fica pequena; o jogo foi pensado para retrato.
- three não pode subir para 0.188 enquanto o postprocessing não o aceitar.
- `./gradlew lintDebug` rebenta com um erro interno da ferramenta (`Index 24 out of bounds`) ao escrever o relatório. O relatório parcial tem 0 erros e 12 avisos.
- `npm audit` acusa vulnerabilidades transitivas em ferramentas de build (Capacitor CLI e Workbox). Nenhuma vai na app: `npm audit --omit=dev` dá zero.

## A seguir

1. Sessões de teste em telefones e afinação de som, dificuldade e desempenho
2. Teste fechado no Google Play
3. Inglês
4. Partida diária com semente partilhada
5. Quarto bioma

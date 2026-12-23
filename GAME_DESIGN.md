# Desenho do jogo

## Ideia central

Num brick breaker clássico, o ponto de contacto decide só o ângulo. Aqui decide também o **elemento**. Cada receção é uma escolha entre apontar bem e carregar bem, e as melhorias mudam o valor dessa escolha ao longo da partida.

## Elementos

| Zona | Efeito | Leitura |
| --- | --- | --- |
| Gelo | congela o bloco e os vizinhos; um bloco congelado perde a armadura e parte-se ao golpe seguinte, seja qual for a resistência | rasto liso, som de vidro |
| Fogo | explode em área | rasto ondulante, som grave |
| Energia | o raio salta entre blocos | rasto elétrico, som sintético |

Fogo sobre gelo provoca **choque térmico**, uma explosão maior. As cargas gastam-se em cada impacto; sem cargas a bola fica neutra, o que obriga a voltar à plataforma com intenção.

**Ressalto perfeito:** apanhar a bola no centro de uma zona dá mais uma carga e mais um de dano. É a recompensa por precisão que existe desde o primeiro segundo e nunca deixa de contar.

## Cápsulas

Alguns blocos têm um símbolo visível desde o início do nível. Ao partirem, largam uma cápsula que cai devagar; é preciso ir buscá-la com a plataforma. A marca torna-a uma escolha: vale a pena desviar a bola para aquele bloco? E apanhá-la custa atenção à bola.

| Cápsula | Efeito | Duração |
| --- | --- | --- |
| Tiros | a plataforma dispara sozinha, com o elemento da última zona usada | 8 s |
| Laser | feixe que corta de baixo para cima; um Monólito trava-o | 5 s |
| Mísseis | três, dirigidos aos blocos mais resistentes | imediato |
| Multibola | a bola divide-se em três | imediato |
| Bola gigante | atravessa os blocos que parte | 9 s |
| Barra larga | plataforma e zonas 40 % maiores | 14 s |
| Íman | a bola cola-se à plataforma | 12 s |
| Tempo lento | tudo a metade da velocidade, menos a plataforma | 7 s |
| Escudo | uma rede salva a próxima bola | até usar |
| Sobrecarga | os três elementos ao mesmo tempo | 8 s |
| Buraco negro | puxa e esmaga os blocos à volta | imediato |
| Instável (vermelha) | muitos pontos, plataforma 30 % mais estreita | 8 s |

Regras: no máximo duas boas ativas (a mais antiga sai), tudo acaba ao perder uma vida ou ao mudar de nível, e nunca alteram a build. Os bosses largam-nas quando perdem peças. Verde-lima é sempre bom, vermelho é sempre risco.

**Plataforma Clássica:** barra simples, sem zonas. O elemento vem só das cápsulas de gelo, fogo e energia (14 s cada) e aplica-se a toda a barra. Se passar 20 s sem elemento, cai uma do topo.

## Luz dividida

Quando a bola acerta num Prisma (cor-de-rosa), a luz sai do outro lado em três raios: fogo e energia tiram um ponto ao primeiro bloco que encontram, gelo congela-o. Um raio que apanhe outro Prisma atravessa-o e muda de ângulo, até três vezes. Os pilares param os raios. Só a bola divide a luz: um raio não cria outros.

A partir do segundo nível há peças feitas para a luz, sempre opcionais:

- **Espelhos:** refletem os raios como refletem a bola. Só se partem congelados. Ficam quase sempre no topo, para devolverem a luz à formação.
- **Cristais-alvo:** mostram um elemento e só abrem com o raio dessa cor, que não precisa de acertar em cheio. Dão uma cápsula boa e 3 fragmentos. Um bot que não aponta abre cerca de 27 %.

A categoria de melhorias **Luz** junta-lhes Lente (atravessa blocos), Retorno de Luz (carrega a bola), Quarto Raio (branco, abre qualquer alvo), Sala de Espelhos (ressalta nas paredes) e, por fragmentos, Arco-Íris (raios com o efeito completo do elemento).

Em troca dos raios há mais blocos duros, menos uma cápsula por nível e bola um pouco mais rápida.

## Partida

Três biomas, cada um com três níveis e um boss: 12 etapas. Entre etapas escolhe-se uma de três melhorias. A build desaparece no fim. Vidas: 3, até 5.

O estado é guardado no início de cada nível e em cada escolha. Fechar a app custa, no máximo, um nível.

### Biomas

| Bioma | Mecânica | Blocos próprios | Boss |
| --- | --- | --- | --- |
| Crystal Nexus | portais entre os dois lados | fase (alternam entre sólido e intangível) | Prismarca |
| Frozen Abyss | corrente lateral que muda de sentido | vivos | Leviatã |
| Solar Ruins | sol que curva e incendeia a bola | brasa e voláteis | Hélios Partido |

O gerador valida cada nível: tudo o que é obrigatório destruir tem de ser alcançável. Os testes cobrem 2000 sementes nas 12 etapas.

### Bosses

- **Prismarca:** seis escudos em órbita. O gelo abranda-os e abre o caminho até ao núcleo.
- **Leviatã:** só é vulnerável quando abre a boca para inspirar. O fogo derrete a armadura.
- **Hélios Partido:** três obeliscos, cada um quebrado pelo elemento que mostra; depois o núcleo fica exposto.

Durante o combate aparecem pares de Prismas por baixo do boss (os primeiros aos 3 s, os seguintes 8 s depois de se gastarem). Cada raio tira um ponto ao que atinge e respeita as regras do boss: o gelo abranda-o, o fogo derrete a armadura do Leviatã, a energia conduz-se pelo corpo até à cabeça e a cor certa parte os obeliscos mais depressa. As melhorias de luz também contam aqui.

Todos têm duas fases e ataques anunciados. Os ataques não tiram vidas: **apagam uma zona da plataforma** durante 3,5 s. Isto mantém a bola como única ameaça de morte e ataca aquilo que interessa neste jogo, a escolha de elemento.

## Melhorias

28 de origem, 7 desbloqueáveis e 3 relíquias, em sete categorias e quatro raridades, com acumulação, pré-requisitos e sinergias. Regra de seleção: uma melhoria tem de mudar uma decisão ou criar uma interação. Percentagens simples ficam de fora.

## Progressão permanente

Horizontal. Os fragmentos ganham-se a jogar e compram estilos, não potência: cada plataforma e cada bola têm uma contrapartida. Os bosses oferecem equipamento exclusivo. Há 14 conquistas. Sem pagamentos nem publicidade.

## Ajudas discretas

- Com quatro blocos ou menos e 7 s sem acertar, a bola curva ligeiramente para eles. Evita o pior momento do género.
- **Mira da luz:** se o ressalto que se prepara levar a bola a um Prisma, tracejados mostram para onde sairá cada raio, e um anel marca o cristal-alvo que vai abrir. Muda enquanto se move a plataforma. Só aparece quando há um Prisma no caminho e desliga-se nas Definições.
- Após 14 ressaltos sem efeito, o trajeto é desviado. Não há ciclos infinitos.
- A bola nunca fica quase horizontal.

## Sensação

Os efeitos seguem uma escala: ressalto, bloco, explosão, choque térmico, fase de boss, morte de boss. Só os últimos usam tremor forte e câmara lenta. As pausas de impacto vão de 12 a 80 ms e nunca bloqueiam o input. O fim de um boss é o ponto mais alto: a câmara aproxima-se, a luz sai por fendas durante 1,25 s e o corpo rebenta em centenas de pedaços. Sem clarão branco, e sem movimento de câmara para quem desligou o tremor. O combo ouve-se: cada bloco do combo soa um quarto de tom acima do anterior.

## Direção de arte

A imagem de base é um prisma a decompor luz branca em três cores. Daí vem o resto: cristais lapidados (cada tipo de bloco com o seu corte), luz que vem da bola, interface em planos cortados. O branco é a cor da interface e as três cores vivas pertencem aos elementos.

## Equilíbrio medido com o bot

Percentagem de vitórias por nível de perícia simulada, 60 a 200 partidas cada:

| Perícia | Prisma (zonas) | Clássica |
| --- | --- | --- |
| 0,45 | 19 % | 20 % |
| 0,55 | 49 % | 51 % |
| 0,70 | 100 % | 100 % |

Um nível demora 19 a 54 s e um boss 52 a 77 s (medianas, conforme a plataforma). O bot não é uma pessoa: estes números servem para comparar alterações, não para prever jogadores.

## Leitura visual

- **Fratura:** cada bloco parte-se nos pedaços do seu próprio corte. Seguem a direção do golpe, ressaltam no vidro e desaparecem em pouco mais de um segundo. Não têm colisão.
- **Reflexos:** o chão devolve blocos, bola, estilhaços e plataforma, esbatidos e deslocados para baixo. A imagem refletida é sempre mais fraca do que a real, para a bola não se confundir. Desligados na qualidade baixa.
- **Plataforma que evolui:** cada melhoria acrescenta uma peça. Gelo cresce nas pontas, fogo ao centro, energia entre os dois; sinergias são pares de gemas com as cores dos dois elementos. Só os canhões sobem acima da superfície de ressalto. As peças não alteram a colisão.
- **Bosses:** ocupam cerca de metade da largura da arena e perdem espigões, chifres ou raios à medida que perdem vida, deixando feridas a brilhar. A barra de vida confirma o que o corpo já mostra. As peças que caem não têm colisão.
- **Solar Ruins:** noite fria com blocos de ouro, rosa e marfim. Vermelho e laranja ficam só para o que arde ou explode.

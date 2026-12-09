# GAME DESIGN — BOXPIMBA

Fonte das regras: CLAUDE.md (Partes I, VI, VII). Este ficheiro regista os valores **afinados** e decisões tomadas.
Todos os tempos em fotogramas de simulação (60/s). Valores vivem em `src/data/player.ts` e `src/data/fighters/*.ts`.

## Perspetiva (Adenda 1)
Vista lateral, Kiko à esquerda, adversário à direita. A leitura do corpo do adversário continua a ser a mecânica central:
os tells são poses inconfundíveis + som + flash de paleta.

## Jogador (Kiko Rocha)
| Movimento | Antec. | Ativo | Recup. | Notas |
|---|---:|---:|---:|---|
| Jab E/D | 4 (2 se alternar mãos < 40 f) | 2 | 10 | dano 3; bloqueado: +8 recup., Fôlego −1 |
| Corpo E/D | 6 | 2 | 12 | dano 3 |
| Uppercut ★ | 14 | 3 | 26 | dano 12/22/35 por 1/2/3 estrelas; gasta todas |
| Esquiva E/D | 3 | 18 | 8 | evita golpes cujo `avoid` inclui o lado |
| Guarda | 2 | manter | 4 | dano reduzido ao `chipOnBlock` |
| Agachar (2× guarda em ≤ 12 f) | 3 | 20 | 10 | evita golpes altos largos |

Fôlego 0–20 (−1 bloqueado/falhado, −3 atingido), exausto até 6. Buffer de input 6 f. Defesa tem prioridade no mesmo fotograma.
Levantar: 14/20/28 toques. Anti-mashing: 3 socos bloqueados em 90 f ⇒ ataque punitivo garantido.

## Regras
3 rondas; relógio 3:00 a ×2 (90 s reais); contagem 1 número/45 f; TKO com 3 quedas na ronda; entre rondas 8 s
(saltável após 45 f), energia +20% do perdido, incentivo +40 uma vez por combate. Pontos: golpe 10, contra 30,
estrela 20, uppercut 50/estrela, queda provocada 100, queda sofrida −50.

## 1. Tozé "Bitoque" Marques (Circuito Menor)
- Energia 96; levanta-se às contagens 4/7/11 (±1); flurry 70 f / 4 golpes; corpo ×1.1.
- **Jab**: tell 34 f (pose de carregar o braço + bip grave); evitar: esquivas ou guarda; contra-ataque 14–28 f.
- **Panelada**: tell 48 f com flash vermelho + bip agudo; quebra a guarda; evitar: agachar ou esquivar;
  soco **ao corpo** em 26–42 f do tell = contra-ataque + estrela (brilho de 2 f marca o início da janela).
- **Provocação** (cheirar o petisco, 110 f): qualquer golpe acerta, o primeiro dá estrela.
- **Segredo**: uppercut ★ durante a provocação ⇒ knockdown instantâneo.
- Fase "irritado" (< 40%): tells ×0.8, jab duplo, tinta avermelhada.
- **Estratégia**: esquivar tarde no jab e responder na recuperação; agachar a Panelada ou contra-atacar ao corpo para
  ganhar estrelas; guardar 3 estrelas para a provocação.
- Validação (sim): bot perfeito vence por KO/TKO na 1.ª ronda (46–69 s de jogo); mashing perde 4/4 por TKO; só-defesa empata.

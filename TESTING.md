# TESTING — BOXPIMBA

| Data | Commit | Tipo | Dispositivo/perfil | Resultado | Problemas encontrados | Correções |
|---|---|---|---|---|---|---|
| 2026-12-09 | (vertical slice) | unidade + simulação (Vitest) | Node | 29/29 | bot perfeito não chegava ao segredo | bot passou a ganhar estrelas com contra-ataques à Panelada |
| 2026-12-09 | (vertical slice) | Playwright-emulação (Chromium) | Pixel 7 915×412, iPhone 15 852×393, iPhone SE 667×375, Galaxy S9+ 740×360, tablet 1180×820 | 35/35 | arena preta (culling + cor dupla); botões a tapar o Tozé no SE; UI do tablet sobre os lutadores; reticências sem glifo | DoubleSide + sem gestão de cor; lutadores a ±46 px e botões compactos com margem tátil; arena encostada ao topo; "..." |
| 2026-12-09 | (PWA + arte) | Playwright-emulação | 5 perfis landscape + PWA (manifest, SW, offline) | 37/37 (+8 PWA ignorados noutros perfis) | luva do Tozé cortada no `down` (relatado pelo utilizador); também `upper`, `hurt`, `victory` de ambos cortados no topo: a folha original não respeita a grelha | importador segmenta componentes na folha inteira e atribui-os à célula dona; margem de 140 px; todos os fotogramas verificados sem tocar nas bordas |
| 2026-12-09 | (vertical slice) | Playwright-emulação | retrato 390×844 | overlay "Roda o telemóvel" visível | — | — |

## Medições
- **Latência** pointerdown → estado da simulação: 5–9 ms (Chromium headless, 5 perfis). Alvo ≤ 33 ms.
- **Desempenho**: Pixel 7 emulado, CPU 4× mais lenta (CDP), 300 frames em combate: média 16,6 ms, p95 16,8 ms, máx. 16,8 ms
  (headless, rAF limitado a 60 Hz; GPU por software). 7 draw calls por frame.
- Multitouch (CDP `Input.dispatchTouchEvent`, 2 contactos: guarda + jab): a guarda tem prioridade e mantém-se enquanto o dedo está pousado.

## Não testado em dispositivo físico
Nada foi testado num telemóvel real. WebKit não está instalado: iPhone = emulação de viewport em Chromium.
Checklist manual para o utilizador:
- [ ] iOS Safari: tocar para começar ⇒ som; música e SFX; rodar para horizontal; botões confortáveis; home indicator não tapa botões.
- [ ] iOS: receber chamada/Siri a meio do combate ⇒ pausa; ao voltar o som retoma no toque seguinte.
- [ ] Android Chrome: fullscreen ao entrar no combate; vibração nos impactos; wake lock (ecrã não apaga).
- [ ] Dois polegares ao mesmo tempo (guarda + soco, esquiva + uppercut).
- [ ] Ouvir todos os SFX e as 4 músicas (escolhidos/compostos sem audição).
- [ ] 60 FPS estáveis em equipamento médio.

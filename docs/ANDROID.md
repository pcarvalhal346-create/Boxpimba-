# Android

O projeto em `android/` foi criado com o Capacitor 9.2. Mínimo Android 8 (API 26), alvo API 37.

## Compilar

Precisas de Node 24 e Android Studio 2026.1.4 ou superior (mínimos do Capacitor 9), com a plataforma API 37 instalada no SDK Manager.

```bash
npm install
npm run android:sync     # compila o jogo e copia-o para android/
npm run android:open     # abre o Android Studio
```

No Android Studio, esperar pela sincronização do Gradle, ligar um telefone com depuração USB e carregar em Run. Repetir `npm run android:sync` sempre que o código do jogo mudar.

Pela linha de comandos, com `ANDROID_HOME` definido e JDK 21: `cd android && ./gradlew assembleDebug bundleRelease`. Verificado com a plataforma 37.0 e as build-tools 37.0.0. O APK de teste fica com cerca de 5 MB e não contém bibliotecas nativas (`.so`), por isso a exigência de páginas de 16 KB não obriga a nada. O AAB sai sem assinatura.

Se o npm 12 bloquear scripts de instalação, `npx cap doctor` diz quais aprovar.

## Pacote para o Google Play

1. **Confirmar o identificador** `com.prismrift.game` (em `capacitor.config.ts`, `android/app/build.gradle`, `strings.xml` e na pasta do `MainActivity`). Não pode ser alterado depois do primeiro envio.
2. Subir `versionCode` e `versionName` em `android/app/build.gradle`. Cada envio exige um `versionCode` maior.
3. Build, Generate Signed App Bundle, Android App Bundle, criar ou escolher a chave, variante `release`.
4. Guardar a chave e as palavras-passe fora do repositório, com cópia. O `.gitignore` já exclui `*.jks` e `*.keystore`.

## Configuração feita

- Retrato e ecrã inteiro. Desde o Android 16, ecrãs grandes podem ignorar a orientação pedida; a interface adapta-se.
- Botão Voltar: recua nos menus, pausa a partida, minimiza no menu principal.
- Pausa automática, som suspenso e gravação ao passar a segundo plano.
- Service worker desligado dentro da app, para que uma atualização nunca mostre ficheiros antigos.
- Ícone adaptativo em camadas, com versão monocromática.
- Sem bibliotecas nativas próprias.

## Requisitos do Google Play

Consultado a 22 de dezembro de 2026. As páginas marcadas com † estavam inacessíveis a partir deste ambiente e foram lidas só através de resultados de pesquisa: **confirmar na fonte antes de submeter**.

| Requisito | Estado |
| --- | --- |
| [Alvo API 36 ou superior](https://developer.android.com/google/play/requirements/target-sdk), obrigatório desde 31/08/2026 | cumprido (37) |
| [Páginas de memória de 16 KB](https://developer.android.com/guide/practices/page-sizes) para apps com código nativo | sem `.so` conhecidos; confirmar com Build, Analyze APK |
| [Verificação de programador](https://developer.android.com/developer-verification), em expansão global em 2027 | tratada pela Play Console |
| [Teste fechado](https://support.google.com/googleplay/android-developer/answer/14151465)† com 12 testadores durante 14 dias seguidos, em contas pessoais criadas depois de 13/11/2023 | por fazer |
| [Segurança dos dados](https://support.google.com/googleplay/android-developer/answer/10787469)†: formulário e política de privacidade, mesmo sem recolha de dados | rascunho em `docs/PRIVACIDADE.md`; falta alojar e preencher |
| [Imagens da loja](https://support.google.com/googleplay/android-developer/answer/9866151)†: ícone 512×512, imagem 1024×500, capturas de pelo menos 1080×1920 | em `store/` |
| Questionário de classificação etária e público-alvo | por fazer na Play Console; regras não consultadas |

Nada foi publicado nem enviado.

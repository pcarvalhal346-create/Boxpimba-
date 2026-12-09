import './styles.css';
import { Game } from './ui/Game';
import { registerServiceWorker } from './platform/Pwa';

const params = new URLSearchParams(location.search);
const testMode = params.get('test') === '1';
const debug = params.get('debug') === '1';

const root = document.getElementById('app')!;
const canvas = document.getElementById('arena') as HTMLCanvasElement;
const game = new Game(root, canvas, testMode, debug);

if (testMode) {
  // test hooks only exist with ?test=1 (CLAUDE.md XIII.3)
  (window as unknown as { __BOXPIMBA_TEST__: unknown }).__BOXPIMBA_TEST__ = game.testHooks();
}

void game.boot().catch((err: unknown) => {
  console.error(err);
  root.querySelector('#ui')!.textContent = 'Erro ao carregar o jogo.';
});

registerServiceWorker((apply) => game.notifyUpdate(apply));

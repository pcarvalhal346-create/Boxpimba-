import './ui/style.css';
import { Game } from './core/Game';
import { el } from './ui/dom';
import { registerSW } from 'virtual:pwa-register';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

try {
  const game = new Game(canvas, ui);
  if ('Capacitor' in window && (window.Capacitor as { isNativePlatform?: () => boolean }).isNativePlatform?.()) {
    // The APK already ships every file: a service worker would only risk serving stale ones after an update
    void import('./core/android').then((m) => m.connect(game));
  } else if (window.self === window.top) registerSW({ immediate: true }); // embedded pages may not register one
  // Test and profiling hook: only with ?debug in the address
  if (new URLSearchParams(location.search).has('debug')) void import('./core/debug').then((m) => m.expose(game));
} catch (error) {
  console.error(error);
  ui.replaceChildren(el('div', { class: 'fatal', role: 'alert' }, el('h2', {}, 'PRISM RIFT não arrancou'),
    el('p', { class: 'note' }, 'Este dispositivo ou navegador não disponibiliza WebGL 2. Atualiza o navegador ou ativa a aceleração gráfica.')));
}

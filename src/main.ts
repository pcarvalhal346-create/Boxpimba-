import './ui/style.css';
import { Game } from './core/Game';
import { el } from './ui/dom';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

try {
  const game = new Game(canvas, ui);
  // Test and profiling hook: only with ?debug in the address
  if (new URLSearchParams(location.search).has('debug')) void import('./core/debug').then((m) => m.expose(game));
} catch (error) {
  console.error(error);
  ui.replaceChildren(el('div', { class: 'fatal', role: 'alert' }, el('h2', {}, 'PRISM RIFT não arrancou'),
    el('p', { class: 'note' }, 'Este dispositivo ou navegador não disponibiliza WebGL 2. Atualiza o navegador ou ativa a aceleração gráfica.')));
}

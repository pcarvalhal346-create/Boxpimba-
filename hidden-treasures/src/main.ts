import './ui/style.css';
import { Game } from './Game';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const root = document.querySelector<HTMLElement>('#ui')!;
try {
  const game = new Game(canvas, root);
  // handle for the automated browser tests
  if (new URLSearchParams(location.search).has('test')) Object.assign(window, { __HT__: game });
} catch (e) {
  console.error(e);
  root.innerHTML = '<section id="title"><div class="mark"><h1>Hidden Treasures</h1><p class="lead">Este dispositivo não conseguiu abrir a vista 3D. Confirma que o browser tem a aceleração gráfica (WebGL 2) ligada.</p></div></section>';
}

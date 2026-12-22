import { App } from '@capacitor/app';
import type { Game } from './Game';

/** Android-only wiring, loaded on demand inside the Capacitor app. */
export async function connect(game: Game): Promise<void> {
  await App.addListener('backButton', () => {
    if (!game.back()) void App.minimizeApp();
  });
  // Complements visibilitychange, which some WebViews deliver late
  await App.addListener('appStateChange', ({ isActive }) => game.background(!isActive || document.hidden));
}

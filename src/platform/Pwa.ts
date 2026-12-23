/** Service Worker registration + discreet update notice (CLAUDE.md XII). */
export function registerServiceWorker(onUpdate: (apply: () => void) => void): void {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  let reloading = false;
  // the very first install claims the page too: only an *update* (old controller replaced) reloads
  const hadController = navigator.serviceWorker.controller !== null;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !hadController) return;
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker
    .register('./sw.js')
    .then((reg) => {
      const notify = (w: ServiceWorker): void => onUpdate(() => w.postMessage('skipWaiting'));
      if (reg.waiting && navigator.serviceWorker.controller) notify(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) notify(w);
        });
      });
    })
    .catch(() => {
      /* sandboxed viewers (embedded pages) refuse service workers: the game still runs online */
    });
}

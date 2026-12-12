/**
 * Registers the service worker (production only) and reports when an update
 * is waiting. The update is applied only when the user asks for it.
 */
export interface UpdateHandle {
  apply: () => void;
}

export function registerServiceWorker(onUpdateReady: (handle: UpdateHandle) => void): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  // The first install also fires 'controllerchange' (clients.claim): no reload
  // then. Afterwards, a controller change means the user accepted an update in
  // this tab or in another one: every open tab reloads, so none keeps running
  // old code whose files are no longer cached.
  let hadController = navigator.serviceWorker.controller !== null;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true;
      return;
    }
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });

  const offer = (worker: ServiceWorker): void => {
    onUpdateReady({
      apply: () => {
        // ServiceWorker.postMessage has no targetOrigin (same-origin by design).
        // oxlint-disable-next-line unicorn/require-post-message-target-origin
        worker.postMessage({ type: 'SKIP_WAITING' });
      },
    });
  };

  window.addEventListener('load', () => {
    void watchRegistration(offer);
  });
}

async function watchRegistration(offer: (worker: ServiceWorker) => void): Promise<void> {
  try {
    const reg = await navigator.serviceWorker.register(new URL('sw.js', document.baseURI), { scope: './' });
    const watch = (worker: ServiceWorker | null): void => {
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker);
      });
    };
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    // An update may already be installing when register() resolves.
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
  } catch (err: unknown) {
    console.error('Service worker registration failed', err);
  }
}

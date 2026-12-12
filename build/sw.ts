import { createHash } from 'node:crypto';

/**
 * Builds the service worker source. Hand-written (no Workbox): it precaches
 * every built file, serves them cache-first, and never forces an update.
 */
export function cacheVersion(files: ReadonlyArray<{ path: string; bytes: Uint8Array }>): string {
  const h = createHash('sha256');
  for (const f of files.toSorted((a, b) => (a.path < b.path ? -1 : 1))) {
    h.update(f.path);
    h.update('\0');
    h.update(f.bytes);
  }
  return h.digest('hex').slice(0, 16);
}

export function buildServiceWorker(paths: readonly string[], version: string): string {
  const files = paths.toSorted().map((p) => `./${p}`);
  return `/* Clap service worker — generated at build time. */
const CACHE = ${JSON.stringify(`clap-${version}`)};
const FILES = ${JSON.stringify(files, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
  // No skipWaiting() here: an update is offered to the user, never imposed.
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('clap-') && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    const index = new URL('./index.html', self.registration.scope).href;
    event.respondWith(caches.match(index, { ignoreVary: true }).then((hit) => hit || fetch(request)));
    return;
  }
  // ignoreVary: module scripts carry an Origin header (crossorigin) that the
  // precache requests did not have; the files are our own, so Vary can be ignored.
  event.respondWith(caches.match(request, { ignoreVary: true }).then((hit) => hit || fetch(request)));
});
`;
}

/**
 * Runs texture exports in a worker; if workers are unavailable, encodes on
 * this thread instead (slower, same files).
 */
import type { Resource } from '../core/engine/contract.ts';
import { MAP_DATA, textureFiles, type ExportedFile, type TextureMap } from '../app/textureFiles.ts';
import type { ExportRequest, ExportResult } from './exportProtocol.ts';

/**
 * An export that has not answered by then is given up: a phone can stop a
 * worker that runs out of memory without any error event.
 */
const EXPORT_TIMEOUT_MS = 120_000;

let worker: Worker | null | undefined;
let nextId = 1;
const pending = new Map<number, { resolve: (f: ExportedFile) => void; reject: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL('./export.worker.ts', import.meta.url), { type: 'module' });
    worker.addEventListener('message', (e: MessageEvent<ExportResult>) => {
      const job = pending.get(e.data.id);
      if (!job) return;
      pending.delete(e.data.id);
      if ('file' in e.data) job.resolve(e.data.file);
      else job.reject(new Error(e.data.error));
    });
    worker.addEventListener('error', () => {
      const failed = worker;
      worker = null;
      failed?.terminate();
      rejectAll('Export impossible dans un worker.');
    });
    worker.addEventListener('messageerror', () => rejectAll('Export illisible.'));
  } catch {
    worker = null;
  }
  return worker;
}

function rejectAll(message: string): void {
  for (const [, job] of pending) job.reject(new Error(message));
  pending.clear();
}

export function exportTexture(resource: Resource, maps: TextureMap[], base: string): Promise<ExportedFile> {
  const w = getWorker();
  if (!w) return textureFiles(resource, maps, base);
  return new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => {
      if (!pending.has(id)) return;
      // The worker may be gone or stuck: a new one is made next time.
      worker?.terminate();
      worker = undefined;
      rejectAll('L’export n’a pas répondu (mémoire insuffisante ?). Essayez une taille plus petite ou une seule carte.');
    }, EXPORT_TIMEOUT_MS);
    pending.set(id, {
      resolve: (f) => {
        clearTimeout(timer);
        resolve(f);
      },
      reject: (e) => {
        clearTimeout(timer);
        reject(e);
      },
    });
    // Only the maps asked for are copied to the worker (a 2048 px texture
    // holds 64 MB, one map 16 MB).
    const keys = new Set(maps.map((m) => MAP_DATA[m]));
    const data = Object.fromEntries(Object.entries(resource.data).filter(([k]) => keys.has(k)));
    w.postMessage({ id, resource: { ...resource, data }, maps, base } satisfies ExportRequest, []);
  });
}

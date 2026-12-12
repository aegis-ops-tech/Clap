/**
 * Runs texture exports in a worker; if workers are unavailable, encodes on
 * this thread instead (slower, same files).
 */
import type { Resource } from '../core/engine/contract.ts';
import { textureFiles, type ExportedFile, type TextureMap } from '../app/textureFiles.ts';
import type { ExportRequest, ExportResult } from './exportProtocol.ts';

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
      for (const [, job] of pending) job.reject(new Error('Export impossible dans un worker.'));
      pending.clear();
    });
  } catch {
    worker = null;
  }
  return worker;
}

export function exportTexture(resource: Resource, maps: TextureMap[], base: string): Promise<ExportedFile> {
  const w = getWorker();
  if (!w) return textureFiles(resource, maps, base);
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    w.postMessage({ id, resource, maps, base } satisfies ExportRequest, []);
  });
}

/// <reference lib="webworker" />
/** Encodes texture PNGs (and the .zip) off the interface thread. */
import { textureFiles } from '../app/textureFiles.ts';
import type { ExportRequest, ExportResult } from './exportProtocol.ts';

declare const self: DedicatedWorkerGlobalScope;

self.addEventListener('message', (e: MessageEvent<ExportRequest>) => {
  const { id, resource, maps, base } = e.data;
  textureFiles(resource, maps, base).then(
    (file) => self.postMessage({ id, file } satisfies ExportResult, [file.bytes.buffer]),
    (err: unknown) => self.postMessage({ id, error: err instanceof Error ? err.message : String(err) } satisfies ExportResult, []),
  );
});

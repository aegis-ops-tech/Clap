/// <reference lib="webworker" />
import { createHandler } from './handler.ts';
import type { ToWorker } from './protocol.ts';

declare const self: DedicatedWorkerGlobalScope;

const handle = createHandler(
  (message, transfer = []) => self.postMessage(message, transfer),
  () => performance.now(),
);

self.addEventListener('message', (event: MessageEvent<ToWorker>) => {
  void handle(event.data);
});

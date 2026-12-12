/**
 * Worker-side message handling, separated from the Worker global so unit
 * tests can drive it directly.
 */
import { ModuleError, CancelledError } from '../core/engine/contract.ts';
import { contentHash } from '../core/engine/resource.ts';
import { runModule } from '../core/engine/runner.ts';
import { transferables, type FromWorker, type SerializedError, type ToWorker } from './protocol.ts';
import { findModule } from './registry.ts';

export type Post = (message: FromWorker, transfer?: Transferable[]) => void;

/** Elapsed-time source, injected so the handler itself never reads the clock. */
export type Clock = () => number;

export function serializeError(e: unknown): SerializedError {
  if (e instanceof ModuleError) return { name: e.name, message: e.message, code: e.code };
  if (e instanceof CancelledError) return { name: e.name, message: e.message };
  if (e instanceof Error) return { name: e.name, message: e.message };
  return { name: 'Error', message: String(e) };
}

export function createHandler(post: Post, clock: Clock): (message: ToWorker) => Promise<void> {
  const running = new Map<number, AbortController>();
  return async (message) => {
    if (message.type === 'cancel') {
      running.get(message.jobId)?.abort();
      return;
    }
    const { jobId } = message;
    const controller = new AbortController();
    running.set(jobId, controller);
    const start = clock();
    try {
      const def = findModule(message.moduleId);
      if (!def) throw new ModuleError('unknown-module', `Module inconnu : « ${message.moduleId} ».`);
      const resource = await runModule(def, message.seed, message.settings, message.inputs, {
        signal: controller.signal,
        onProgress: (fraction) => post({ type: 'progress', jobId, fraction }),
      });
      const ms = clock() - start;
      const hash = await contentHash(resource);
      post({ type: 'done', jobId, resource, contentHash: hash, ms }, transferables(resource));
    } catch (e) {
      post({ type: 'error', jobId, error: serializeError(e) });
    } finally {
      running.delete(jobId);
    }
  };
}

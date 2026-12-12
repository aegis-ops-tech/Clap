/**
 * Pool of module workers (SPEC § 3.3): queue, progress, cancellation.
 * A cancelled job rejects at once; if its worker does not confirm within
 * `killAfterMs`, the worker is terminated and replaced.
 */
import { CancelledError, ModuleError, type Resource } from '../core/engine/contract.ts';
import type { FromWorker, SerializedError, ToWorker } from './protocol.ts';

/** What the pool needs from a worker (a real Worker fits). */
export interface WorkerLike {
  postMessage(message: ToWorker): void;
  terminate(): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<FromWorker>) => void): void;
  addEventListener(type: 'error', listener: (event: ErrorEvent) => void): void;
}

export interface JobOptions {
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
}

export interface JobResult {
  resource: Resource;
  /** Fingerprint of the content, computed in the worker. */
  contentHash: string;
  /** Time spent in the worker, in milliseconds. */
  ms: number;
}

interface Job {
  id: number;
  request: ToWorker & { type: 'run' };
  options: JobOptions;
  resolve: (r: JobResult) => void;
  reject: (e: unknown) => void;
  settled: boolean;
  /** Removes the abort listener once the job is over. */
  detach: () => void;
}

interface Slot {
  worker: WorkerLike;
  job: Job | null;
  killTimer: ReturnType<typeof setTimeout> | null;
}

export function defaultPoolSize(hardwareConcurrency: number | undefined): number {
  const n = (hardwareConcurrency ?? 2) - 1;
  return Math.max(1, Math.min(4, n));
}

export function deserializeError(e: SerializedError): Error {
  if (e.name === 'CancelledError') return new CancelledError();
  if (e.name === 'ModuleError') return new ModuleError(e.code ?? 'module', e.message);
  const err = new Error(e.message);
  err.name = e.name;
  return err;
}

export class WorkerPool {
  private readonly slots: Slot[] = [];
  private readonly queue: Job[] = [];
  private nextId = 1;
  private disposed = false;

  private readonly createWorker: () => WorkerLike;
  readonly size: number;
  private readonly killAfterMs: number;

  constructor(createWorker: () => WorkerLike, size: number, killAfterMs = 500) {
    this.createWorker = createWorker;
    this.size = size;
    this.killAfterMs = killAfterMs;
  }

  /** Number of workers currently created (they start lazily). */
  get workerCount(): number {
    return this.slots.length;
  }

  run(moduleId: string, seed: number, settings: Record<string, unknown>, inputs: Record<string, Resource> = {}, options: JobOptions = {}): Promise<JobResult> {
    if (this.disposed) return Promise.reject(new Error('WorkerPool disposed'));
    return new Promise<JobResult>((resolve, reject) => {
      const id = this.nextId++;
      const job: Job = {
        id,
        request: { type: 'run', jobId: id, moduleId, seed: seed >>> 0, settings, inputs },
        options,
        resolve,
        reject,
        settled: false,
        detach: () => undefined,
      };
      if (options.signal?.aborted) {
        reject(new CancelledError());
        return;
      }
      const signal = options.signal;
      if (signal) {
        const onAbort = (): void => this.cancel(job);
        signal.addEventListener('abort', onAbort, { once: true });
        job.detach = () => signal.removeEventListener('abort', onAbort);
      }
      this.queue.push(job);
      this.pump();
    });
  }

  dispose(): void {
    this.disposed = true;
    for (const job of this.queue.splice(0)) this.settle(job, () => job.reject(new CancelledError()));
    for (const slot of this.slots.splice(0)) {
      if (slot.job) this.settle(slot.job, () => slot.job?.reject(new CancelledError()));
      if (slot.killTimer) clearTimeout(slot.killTimer);
      slot.worker.terminate();
    }
  }

  private settle(job: Job, fn: () => void): void {
    if (job.settled) return;
    job.settled = true;
    job.detach();
    fn();
  }

  private cancel(job: Job): void {
    this.settle(job, () => job.reject(new CancelledError()));
    const queued = this.queue.indexOf(job);
    if (queued >= 0) {
      this.queue.splice(queued, 1);
      return;
    }
    const slot = this.slots.find((s) => s.job === job);
    if (!slot) return;
    // A dedicated worker's postMessage takes no target origin.
    // oxlint-disable-next-line unicorn/require-post-message-target-origin
    slot.worker.postMessage({ type: 'cancel', jobId: job.id });
    slot.killTimer = setTimeout(() => this.replace(slot), this.killAfterMs);
  }

  /** Terminates a stuck worker and frees its slot with a fresh one. */
  private replace(slot: Slot): void {
    const index = this.slots.indexOf(slot);
    slot.worker.terminate();
    if (slot.killTimer) clearTimeout(slot.killTimer);
    if (index >= 0) this.slots.splice(index, 1);
    this.pump();
  }

  private spawn(): Slot {
    const slot: Slot = { worker: this.createWorker(), job: null, killTimer: null };
    slot.worker.addEventListener('message', (event) => this.onMessage(slot, event.data));
    slot.worker.addEventListener('error', (event) => {
      event.preventDefault?.();
      const job = slot.job;
      slot.job = null;
      if (job) this.settle(job, () => job.reject(new Error(`Le calcul a échoué dans le worker : ${event.message}`)));
      this.replace(slot);
    });
    this.slots.push(slot);
    return slot;
  }

  private onMessage(slot: Slot, message: FromWorker): void {
    const job = slot.job;
    if (!job || job.id !== message.jobId) return;
    if (message.type === 'progress') {
      if (!job.settled) job.options.onProgress?.(message.fraction);
      return;
    }
    slot.job = null;
    if (slot.killTimer) {
      clearTimeout(slot.killTimer);
      slot.killTimer = null;
    }
    if (message.type === 'done') this.settle(job, () => job.resolve({ resource: message.resource, contentHash: message.contentHash, ms: message.ms }));
    else this.settle(job, () => job.reject(deserializeError(message.error)));
    this.pump();
  }

  private pump(): void {
    if (this.disposed) return;
    while (this.queue.length > 0) {
      let slot = this.slots.find((s) => s.job === null && s.killTimer === null);
      if (!slot && this.slots.length < this.size) slot = this.spawn();
      if (!slot) return;
      const job = this.queue.shift() as Job;
      slot.job = job;
      // oxlint-disable-next-line unicorn/require-post-message-target-origin
      slot.worker.postMessage(job.request);
    }
  }
}

let shared: WorkerPool | null = null;

/** The app-wide pool of module workers. */
export function modulePool(): WorkerPool {
  shared ??= new WorkerPool(
    () => new Worker(new URL('./module.worker.ts', import.meta.url), { type: 'module', name: 'clap-module' }) as WorkerLike,
    defaultPoolSize(globalThis.navigator?.hardwareConcurrency),
  );
  return shared;
}

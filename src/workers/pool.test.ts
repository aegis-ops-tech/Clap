import { afterEach, describe, expect, it } from 'vitest';
import { CancelledError, ModuleError } from '../core/engine/contract.ts';
import { contentHash } from '../core/engine/resource.ts';
import { runModule } from '../core/engine/runner.ts';
import { testNoise } from '../modules/test-noise/module.ts';
import { TEST_NOISE_REFERENCE } from '../modules/test-noise/reference.ts';
import { createHandler } from './handler.ts';
import { defaultPoolSize, WorkerPool, type WorkerLike } from './pool.ts';
import type { FromWorker, ToWorker } from './protocol.ts';

/** In-process stand-in for a Worker, running the real handler asynchronously. */
class FakeWorker implements WorkerLike {
  private listener: ((event: MessageEvent<FromWorker>) => void) | null = null;
  terminated = false;
  readonly ignoreCancel: boolean;
  private readonly handle;

  constructor(ignoreCancel = false) {
    this.ignoreCancel = ignoreCancel;
    let t = 0;
    this.handle = createHandler(
      (message) => {
        if (!this.terminated) setTimeout(() => this.listener?.({ data: message } as MessageEvent<FromWorker>), 0);
      },
      () => (t += 1),
    );
  }

  postMessage(message: ToWorker): void {
    if (message.type === 'cancel' && this.ignoreCancel) return;
    setTimeout(() => void this.handle(message), 0);
  }

  addEventListener(type: 'message' | 'error', listener: (event: never) => void): void {
    if (type === 'message') this.listener = listener as (event: MessageEvent<FromWorker>) => void;
  }

  terminate(): void {
    this.terminated = true;
  }
}

let pool: WorkerPool | null = null;
afterEach(() => pool?.dispose());

describe('defaultPoolSize', () => {
  it('keeps one core for the interface, between 1 and 4 workers', () => {
    expect(defaultPoolSize(undefined)).toBe(1);
    expect(defaultPoolSize(1)).toBe(1);
    expect(defaultPoolSize(4)).toBe(3);
    expect(defaultPoolSize(16)).toBe(4);
  });
});

describe('WorkerPool', () => {
  it('gives the same fingerprint as the main thread, with progress', async () => {
    pool = new WorkerPool(() => new FakeWorker(), 2);
    const progress: number[] = [];
    const { resource, contentHash: workerHash } = await pool.run('test.noise', TEST_NOISE_REFERENCE.seed, { ...TEST_NOISE_REFERENCE.settings }, {}, {
      onProgress: (f) => progress.push(f),
    });
    const local = await runModule(testNoise, TEST_NOISE_REFERENCE.seed, TEST_NOISE_REFERENCE.settings);
    expect(resource.key).toBe(TEST_NOISE_REFERENCE.key);
    expect(await contentHash(resource)).toBe(await contentHash(local));
    expect(workerHash).toBe(TEST_NOISE_REFERENCE.content);
    expect(progress.at(-1)).toBe(1);
  });

  it('queues beyond its size and runs everything', async () => {
    const created: FakeWorker[] = [];
    pool = new WorkerPool(() => {
      const w = new FakeWorker();
      created.push(w);
      return w;
    }, 2);
    const results = await Promise.all([1, 2, 3, 4, 5].map((s) => pool!.run('test.noise', s, { size: 64, octaves: 1 })));
    expect(created.length).toBe(2);
    expect(new Set(results.map((r) => r.resource.key)).size).toBe(5);
  });

  it('cancels a running job, then keeps working', async () => {
    pool = new WorkerPool(() => new FakeWorker(), 1);
    const controller = new AbortController();
    const job = pool.run('test.noise', 1, { size: 1024, octaves: 8 }, {}, {
      signal: controller.signal,
      onProgress: (f) => {
        if (f > 0.05) controller.abort();
      },
    });
    await expect(job).rejects.toBeInstanceOf(CancelledError);
    const next = await pool.run('test.noise', 2, { size: 64 });
    expect(next.resource.kind).toBe('noise-field');
  });

  it('terminates and replaces a worker that ignores cancellation', async () => {
    const created: FakeWorker[] = [];
    pool = new WorkerPool(() => {
      const w = new FakeWorker(true);
      created.push(w);
      return w;
    }, 1, 20);
    const controller = new AbortController();
    const job = pool.run('test.noise', 1, { size: 512, octaves: 6 }, {}, { signal: controller.signal });
    const queued = pool.run('test.noise', 2, { size: 64, octaves: 1 });
    controller.abort();
    await expect(job).rejects.toBeInstanceOf(CancelledError);
    const r = await queued;
    expect(r.resource.kind).toBe('noise-field');
    expect(created.length).toBe(2);
    expect(created[0]?.terminated).toBe(true);
  });

  it('removes a queued job when cancelled before it starts', async () => {
    pool = new WorkerPool(() => new FakeWorker(), 1);
    const first = pool.run('test.noise', 1, { size: 64 });
    const controller = new AbortController();
    const second = pool.run('test.noise', 2, { size: 64 }, {}, { signal: controller.signal });
    controller.abort();
    await expect(second).rejects.toBeInstanceOf(CancelledError);
    await expect(first).resolves.toBeTruthy();
    const pre = new AbortController();
    pre.abort();
    await expect(pool.run('test.noise', 3, {}, {}, { signal: pre.signal })).rejects.toBeInstanceOf(CancelledError);
  });

  it('turns an unknown module into a typed French error', async () => {
    pool = new WorkerPool(() => new FakeWorker(), 1);
    const err = await pool.run('nope', 1, {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ModuleError);
    expect((err as ModuleError).message).toContain('Module inconnu');
  });
});

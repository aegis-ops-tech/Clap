import { describe, expect, it } from 'vitest';
import { CancelledError } from '../../core/engine/contract.ts';
import { contentHash } from '../../core/engine/resource.ts';
import { runModule } from '../../core/engine/runner.ts';
import { Rng } from '../../core/rng/rng.ts';
import { testNoise } from './module.ts';
import { TEST_NOISE_REFERENCE } from './reference.ts';

const REFERENCE = TEST_NOISE_REFERENCE;

describe('test.noise module', () => {
  it('is deterministic and reports progress up to 1', async () => {
    const steps: number[] = [];
    const a = await runModule(testNoise, REFERENCE.seed, REFERENCE.settings, {}, { onProgress: (f) => steps.push(f) });
    const b = await runModule(testNoise, REFERENCE.seed, { octaves: 3, size: 64 });
    expect(a.key).toBe(REFERENCE.key);
    expect(await contentHash(a)).toBe(REFERENCE.content);
    expect(a.key).toBe(b.key);
    expect(await contentHash(a)).toBe(await contentHash(b));
    expect(steps.at(-1)).toBe(1);
    expect(steps.length).toBeLessThanOrEqual(101);
    expect(a.data['values']?.length).toBe(64 * 64);
  });

  it('keeps values finite and in range for many seeds and kinds', async () => {
    const seeds = new Rng(0x5eed);
    for (const kind of ['value', 'gradient', 'simplex', 'worley']) {
      for (let i = 0; i < 12; i++) {
        const r = await runModule(testNoise, seeds.u32(), { size: 64, kind, octaves: 1 + seeds.int(10), cells: 1 + seeds.int(32), tileable: seeds.bool() });
        for (const v of r.data['values'] ?? []) {
          expect(Number.isFinite(v)).toBe(true);
          expect(Math.abs(v)).toBeLessThanOrEqual(1.0001);
        }
      }
    }
  }, 60_000);

  it('tiles: the left column continues the right one', async () => {
    const r = await runModule(testNoise, 5, { size: 64, cells: 4, octaves: 2 });
    const v = r.data['values'] as Float32Array;
    let edge = 0;
    let inner = 0;
    for (let y = 0; y < 64; y++) {
      edge += Math.abs((v[y * 64] as number) - (v[y * 64 + 63] as number));
      inner += Math.abs((v[y * 64 + 31] as number) - (v[y * 64 + 32] as number));
    }
    expect(edge).toBeLessThan(inner * 3);
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    const run = runModule(testNoise, 1, { size: 1024 }, {}, {
      signal: controller.signal,
      onProgress: (f) => {
        if (f > 0.1) controller.abort();
      },
    });
    await expect(run).rejects.toBeInstanceOf(CancelledError);
  });
});

import { describe, expect, it } from 'vitest';
import type { Resource } from '../../core/engine/contract.ts';
import { finish, viewSteps } from './reduce.ts';
import { previewSteps } from './viewer.ts';

function count<T>(g: Generator<void, T>): { steps: number; value: T } {
  let steps = 0;
  for (;;) {
    const s = g.next();
    if (s.done) return { steps, value: s.value };
    steps++;
  }
}

describe('stepped reductions for the interface', () => {
  it('reduces a 2048 px map for the canvas in many short steps, same result as one go', () => {
    const n = 2048;
    const albedo = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) albedo.set([i % 256, (i >> 8) % 256, 7, 255], i * 4);
    const r = { kind: 'texture', meta: { width: n, height: n }, data: { albedo } } as unknown as Resource;
    const { steps, value } = count(viewSteps(r, 'albedo', 256));
    expect(steps).toBeGreaterThanOrEqual(63);
    expect(value).toEqual(finish(viewSteps(r, 'albedo', 256)));
    // Box filter of 8 × 8: blue stays 7, alpha 255.
    expect([value[2], value[3]]).toEqual([7, 255]);
  });

  it('halves a 2048 px map for the GPU in steps, and flips the rows', () => {
    const n = 2048;
    const src = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) src.fill(y < n / 2 ? 10 : 200, y * n * 4, (y + 1) * n * 4);
    const { steps, value } = count(previewSteps(src, n));
    expect(steps).toBeGreaterThan(8);
    expect(value.size).toBe(1024);
    // Top of the image (10) ends at the bottom of the texture.
    expect(value.data[0]).toBe(200);
    expect(value.data[value.data.length - 1]).toBe(10);
    const small = count(previewSteps(new Uint8Array(512 * 512 * 4), 512));
    expect(small.value.size).toBe(512);
    expect(small.steps).toBe(0);
  });
});

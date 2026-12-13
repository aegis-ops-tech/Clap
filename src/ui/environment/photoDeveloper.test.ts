import { describe, expect, it } from 'vitest';
import { PhotoSum, toFloats } from './photoDeveloper.ts';

describe('photo developer', () => {
  it('reads half floats and sums frames into a PNG', async () => {
    // 1 in half float is 0x3c00, 0.5 is 0x3800.
    expect([...toFloats(new Uint16Array([0x3c00, 0x3800]))]).toEqual([1, 0.5]);
    const sum = new PhotoSum();
    sum.handle({ type: 'start', width: 2, height: 1 });
    sum.handle({ type: 'add', data: new Float32Array([0.2, 0.2, 0.2, 1, 0, 0, 0, 1]) });
    sum.handle({ type: 'add', data: new Uint16Array([0x3c00, 0x3c00, 0x3c00, 0x3c00, 0, 0, 0, 0x3c00]) });
    const png = await sum.develop(2, false);
    expect([...png.subarray(1, 4)].map((c) => String.fromCodePoint(c)).join('')).toBe('PNG');
    // Width 2, height 1 in the IHDR chunk.
    const view = new DataView(png.buffer, png.byteOffset);
    expect(view.getUint32(16)).toBe(2);
    expect(view.getUint32(20)).toBe(1);
  });
});

describe('abortable', () => {
  it('gives the result, or stops at once when aborted', async () => {
    const { abortable } = await import('./photoDeveloper.ts');
    await expect(abortable(Promise.resolve(3))).resolves.toBe(3);
    const c = new AbortController();
    const never = new Promise<number>(() => undefined);
    const p = abortable(never, c.signal);
    c.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    await expect(abortable(Promise.resolve(1), c.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});

import { describe, expect, it } from 'vitest';
import { contentHash, resourceKey } from '../engine/resource.ts';
import { sha256 } from './sha256.ts';

describe('sha256', () => {
  it('matches the FIPS 180-2 test vector', async () => {
    expect(await sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('resourceKey', () => {
  it('ignores key order and reacts to every input', async () => {
    const k = await resourceKey('noise.test', 1, 42, { a: 1, b: 2 }, { src: 'x' });
    expect(await resourceKey('noise.test', 1, 42, { b: 2, a: 1 }, { src: 'x' })).toBe(k);
    const variants = await Promise.all([
      resourceKey('noise.other', 1, 42, { a: 1, b: 2 }, { src: 'x' }),
      resourceKey('noise.test', 2, 42, { a: 1, b: 2 }, { src: 'x' }),
      resourceKey('noise.test', 1, 43, { a: 1, b: 2 }, { src: 'x' }),
      resourceKey('noise.test', 1, 42, { a: 1, b: 3 }, { src: 'x' }),
      resourceKey('noise.test', 1, 42, { a: 1, b: 2 }, { src: 'y' }),
    ]);
    expect(new Set([k, ...variants]).size).toBe(6);
  });
});

describe('contentHash', () => {
  it('depends on bytes, array type and meta, not on views', async () => {
    const base = { kind: 'noise-field', format: 1, meta: { w: 2 }, data: { v: Float32Array.of(1, 2) } } as const;
    const h = await contentHash(base);
    const buf = new Float32Array([9, 1, 2, 9]);
    expect(await contentHash({ ...base, data: { v: buf.subarray(1, 3) } })).toBe(h);
    expect(await contentHash({ ...base, data: { v: Float32Array.of(1, 3) } })).not.toBe(h);
    expect(await contentHash({ ...base, meta: { w: 3 } })).not.toBe(h);
    const asInt = new Int32Array(Float32Array.of(1, 2).buffer);
    expect(await contentHash({ ...base, data: { v: asInt } })).not.toBe(h);
  });
});

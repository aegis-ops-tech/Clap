import { describe, expect, it } from 'vitest';
import type { Resource } from '../core/engine/contract.ts';
import { contentHash } from '../core/engine/resource.ts';
import { BlobResourceCache, deserializeResource, serializeResource } from './resourceCache.ts';
import { MemoryBlobStore } from './stores.ts';

const res: Resource = {
  kind: 'noise-field',
  format: 1,
  key: 'k1',
  meta: { width: 3, label: 'été' },
  data: { a: Float32Array.of(1.5, -2, 3), b: Uint8Array.of(1, 2, 3, 4, 5), c: Float64Array.of(Math.PI) },
};

describe('resource cache', () => {
  it('round-trips a resource byte for byte', async () => {
    const back = deserializeResource(serializeResource(res));
    expect(back.key).toBe('k1');
    expect(await contentHash(back)).toBe(await contentHash(res));
    const unaligned = new Uint8Array(serializeResource(res).length + 1);
    unaligned.set(serializeResource(res), 1);
    expect(await contentHash(deserializeResource(unaligned.subarray(1)))).toBe(await contentHash(res));
  });

  it('stores, finds and clears cached resources', async () => {
    const blobs = new MemoryBlobStore();
    await blobs.put('files/x', Uint8Array.of(1));
    const cache = new BlobResourceCache(blobs);
    expect(await cache.get('k1')).toBeUndefined();
    await cache.set(res);
    expect((await cache.get('k1'))?.meta).toEqual(res.meta);
    expect(await cache.clear()).toBe(1);
    expect(await cache.get('k1')).toBeUndefined();
    expect(await blobs.keys()).toEqual(['files/x']);
  });

  it('drops a corrupted entry instead of failing', async () => {
    const blobs = new MemoryBlobStore();
    await blobs.put('cache/k1', Uint8Array.of(255, 255, 0, 0, 1));
    expect(await new BlobResourceCache(blobs).get('k1')).toBeUndefined();
    expect(await blobs.keys()).toEqual([]);
  });
});

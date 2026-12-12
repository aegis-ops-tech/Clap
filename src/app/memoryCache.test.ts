import { describe, expect, it } from 'vitest';
import type { Resource } from '../core/engine/contract.ts';
import { MemoryCache } from './memoryCache.ts';

const res = (key: string, bytes: number): Resource => ({ kind: 'texture', format: 1, key, meta: {}, data: { a: new Uint8Array(bytes) } });

describe('MemoryCache', () => {
  it('keeps the most recently used resources within its byte budget', () => {
    const c = new MemoryCache(100);
    c.set(res('a', 40));
    c.set(res('b', 40));
    expect(c.get('a')?.key).toBe('a'); // a is now the most recent
    c.set(res('c', 40)); // over budget: b (least recent) goes
    expect(c.get('b')).toBeUndefined();
    expect(c.get('a')?.key).toBe('a');
    expect(c.get('c')?.key).toBe('c');
    expect(c.usedBytes).toBe(80);
  });

  it('ignores a resource bigger than the whole budget', () => {
    const c = new MemoryCache(10);
    c.set(res('big', 11));
    expect(c.size).toBe(0);
  });
});
